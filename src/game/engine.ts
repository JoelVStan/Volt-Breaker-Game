import { arcadeAudio } from './audio';
import { getHighScore } from './leaderboard';
import {
  buildStage,
  createBossMinionRow,
  isBossStageNumber,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './levels';
import {
  ActivePowerUpTimers,
  Ball,
  BossEntity,
  Brick,
  FloatingCallout,
  GamePhase,
  HudSnapshot,
  LaserBolt,
  Paddle,
  Particle,
  POWERUP_META,
  PowerUpDrop,
  PowerUpKind,
  Shockwave,
} from './types';

const PADDLE_Y = WORLD_HEIGHT - 46;
const PADDLE_BASE_W = 128;
const PADDLE_WIDE_W = 184;
const PADDLE_H = 15;
const BALL_RADIUS = 7.5;
const MAX_BALLS = 12;
const MAX_PARTICLES = 280;
const SHIELD_Y = WORLD_HEIGHT - 16;

interface InputState {
  left: boolean;
  right: boolean;
  actionHeld: boolean;
  pointerDown: boolean;
  actionBufferTimer: number;
}

export class VoltBreakerEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onHudUpdate: (snapshot: HudSnapshot) => void;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private hudSyncAccum = 0;

  // Viewport transform (maps WORLD_WIDTH x WORLD_HEIGHT into full canvas)
  private viewW = WORLD_WIDTH;
  private viewH = WORLD_HEIGHT;
  private scale = 1;
  private offsetX = 0;
  private offsetY = 0;
  private dpr = 1;
  private prefersReducedMotion = false;

  // Core game state
  private phase: GamePhase = 'TITLE';
  private isPracticeMode = false;
  private score = 0;
  private highScore = 0;
  private stage = 1;
  private stageName = 'Neon Cascade';
  private lives = 3;
  private combo = 0;
  private maxCombo = 0;
  private comboDecayTimer = 0;
  private bricksBroken = 0;
  private bossesDefeated = 0;

  // Entities
  private paddle: Paddle;
  private balls: Ball[] = [];
  private bricks: Brick[] = [];
  private boss: BossEntity | null = null;
  private lasers: LaserBolt[] = [];
  private drops: PowerUpDrop[] = [];
  private particles: Particle[] = [];
  private shockwaves: Shockwave[] = [];
  private callouts: FloatingCallout[] = [];

  private nextBallId = 1;
  private nextDropId = 1;

  // Power-up timers
  private timers: ActivePowerUpTimers = {
    laser: 0,
    wide: 0,
    pierce: 0,
    shieldCharges: 0,
  };

  // Feel & pacing
  private hitstopTimer = 0;
  private shakeIntensity = 0;
  private screenFlashAlpha = 0;
  private screenFlashColor = '#FFFFFF';
  private stageTransitionTimer = 0;
  private stageBannerTimer = 0;
  private stageBanner: { title: string; subtitle: string; isBoss: boolean } | null = null;
  private worldTime = 0;
  private starfield: { x: number; y: number; size: number; speed: number; alpha: number }[] = [];

  // Input state
  private input: InputState = {
    left: false,
    right: false,
    actionHeld: false,
    pointerDown: false,
    actionBufferTimer: 0,
  };

  constructor(canvas: HTMLCanvasElement, onHudUpdate: (snapshot: HudSnapshot) => void) {
    this.canvas = canvas;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) {
      throw new Error('Could not initialize 2D rendering context');
    }
    this.ctx = context;
    this.onHudUpdate = onHudUpdate;

    this.prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.highScore = getHighScore();

    // Initialize particle pool
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 2,
        life: 0,
        maxLife: 1,
        color: '#22D3EE',
        drag: 0.96,
        shape: 'square',
      });
    }

    // Subtle background ambient dust/stars
    for (let i = 0; i < 48; i++) {
      this.starfield.push({
        x: Math.random() * WORLD_WIDTH,
        y: Math.random() * WORLD_HEIGHT,
        size: 1 + Math.random() * 1.6,
        speed: 8 + Math.random() * 18,
        alpha: 0.14 + Math.random() * 0.25,
      });
    }

    this.paddle = this.createDefaultPaddle();
    this.setupAttractMode();
    this.resize();
    this.bindEvents();
    this.pushHudSnapshot();
  }

  private createDefaultPaddle(): Paddle {
    return {
      x: WORLD_WIDTH / 2,
      y: PADDLE_Y,
      w: PADDLE_BASE_W,
      baseW: PADDLE_BASE_W,
      h: PADDLE_H,
      vx: 0,
      targetX: null,
      scaleX: 1,
      scaleY: 1,
      laserCooldown: 0,
      hitFlash: 0,
      invulnTimer: 0,
    };
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);

      this.update(dt);
      this.render();

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.unbindEvents();
  }

  public isPracticeRun(): boolean {
    return this.isPracticeMode;
  }

  public refreshHighScore(): void {
    this.highScore = Math.max(this.highScore, getHighScore());
    this.pushHudSnapshot();
  }

  public startNewGame(startStage = 1, practice = false): void {
    arcadeAudio.unlock();
    arcadeAudio.playUiClick();

    this.isPracticeMode = practice;
    this.phase = 'PLAYING';
    this.score = 0;
    this.highScore = getHighScore();
    this.lives = 3;
    this.combo = 0;
    this.maxCombo = 0;
    this.comboDecayTimer = 0;
    this.bricksBroken = 0;
    this.bossesDefeated = 0;
    this.timers = { laser: 0, wide: 0, pierce: 0, shieldCharges: 0 };
    this.lasers = [];
    this.drops = [];
    this.shockwaves = [];
    this.callouts = [];
    this.clearParticles();
    this.paddle = this.createDefaultPaddle();
    this.hitstopTimer = 0;
    this.shakeIntensity = 0;
    this.stageTransitionTimer = 0;

    this.loadStage(startStage, true);
    this.pushHudSnapshot();
  }

  public returnToTitle(): void {
    arcadeAudio.playUiClick();
    this.phase = 'TITLE';
    this.isPracticeMode = false;
    this.highScore = getHighScore();
    this.setupAttractMode();
    this.pushHudSnapshot();
  }

  public togglePause(): void {
    if (this.phase === 'PLAYING') {
      this.phase = 'PAUSED';
      this.clearHeldInputs();
      arcadeAudio.playUiClick();
      this.pushHudSnapshot();
    } else if (this.phase === 'PAUSED') {
      this.phase = 'PLAYING';
      this.lastTimestamp = performance.now();
      arcadeAudio.playUiClick();
      this.pushHudSnapshot();
    }
  }

  public getPhase(): GamePhase {
    return this.phase;
  }

  private setupAttractMode(): void {
    this.stage = 1;
    this.timers = { laser: 999, wide: 0, pierce: 0, shieldCharges: 2 };
    this.lasers = [];
    this.drops = [];
    this.shockwaves = [];
    this.callouts = [];
    this.clearParticles();
    this.paddle = this.createDefaultPaddle();
    this.paddle.w = 148;
    const blueprint = buildStage(2);
    this.stageName = blueprint.name;
    this.bricks = blueprint.bricks;
    this.boss = null;
    this.stageBanner = null;
    this.stageBannerTimer = 0;

    // Launch two lively balls immediately for the attract backdrop
    const speed = 500;
    this.balls = [
      {
        id: this.nextBallId++,
        x: WORLD_WIDTH * 0.42,
        y: PADDLE_Y - 120,
        vx: speed * 0.56,
        vy: -speed * 0.83,
        radius: BALL_RADIUS,
        speed,
        stuckToPaddle: false,
        stuckOffset: 0,
        pierce: false,
        trail: [],
      },
      {
        id: this.nextBallId++,
        x: WORLD_WIDTH * 0.58,
        y: PADDLE_Y - 170,
        vx: -speed * 0.62,
        vy: -speed * 0.78,
        radius: BALL_RADIUS,
        speed,
        stuckToPaddle: false,
        stuckOffset: 0,
        pierce: false,
        trail: [],
      },
    ];
  }

  private loadStage(stageNum: number, resetPaddle = false): void {
    this.stage = stageNum;
    const blueprint = buildStage(stageNum);
    this.stageName = blueprint.name;
    this.bricks = blueprint.bricks;
    this.boss = blueprint.boss;
    this.lasers = [];
    this.drops = [];
    this.combo = 0;

    if (resetPaddle) {
      this.paddle.x = WORLD_WIDTH / 2;
      this.paddle.vx = 0;
      this.paddle.targetX = null;
      this.paddle.invulnTimer = 0;
    }

    this.spawnDockedBall();

    this.stageBanner = {
      title: blueprint.isBoss ? `BOSS · STAGE ${stageNum}` : `STAGE ${stageNum}`,
      subtitle: blueprint.name,
      isBoss: blueprint.isBoss,
    };
    this.stageBannerTimer = blueprint.isBoss ? 2.6 : 1.85;

    if (blueprint.isBoss && this.phase === 'PLAYING') {
      arcadeAudio.playBossAlarm();
      this.addShake(9);
    }
  }

  private getBaseBallSpeed(): number {
    return Math.min(730, 515 + (this.stage - 1) * 18);
  }

  private spawnDockedBall(): void {
    const speed = this.getBaseBallSpeed();
    this.balls = [
      {
        id: this.nextBallId++,
        x: this.paddle.x,
        y: this.paddle.y - this.paddle.h / 2 - BALL_RADIUS - 2,
        vx: 0,
        vy: -speed,
        radius: BALL_RADIUS,
        speed,
        stuckToPaddle: true,
        stuckOffset: 0,
        pierce: this.timers.pierce > 0,
        trail: [],
      },
    ];
  }

  private clearParticles(): void {
    for (let i = 0; i < this.particles.length; i++) {
      this.particles[i].active = false;
    }
  }

  private clearHeldInputs(): void {
    this.input.left = false;
    this.input.right = false;
    this.input.actionHeld = false;
    this.input.pointerDown = false;
    this.input.actionBufferTimer = 0;
  }

  // Event listeners
  private handleResize = (): void => {
    this.resize();
  };

  private handleBlur = (): void => {
    this.clearHeldInputs();
    if (this.phase === 'PLAYING') {
      this.phase = 'PAUSED';
      this.pushHudSnapshot();
    }
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    // Allow typing inside inputs (like arcade initials)
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
      return;
    }

    if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      this.input.left = true;
      this.paddle.targetX = null;
    } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      this.input.right = true;
      this.paddle.targetX = null;
    } else if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      if (this.phase === 'PLAYING') {
        e.preventDefault();
        arcadeAudio.unlock();
        if (!this.input.actionHeld) {
          this.input.actionBufferTimer = 0.14;
        }
        this.input.actionHeld = true;
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      this.input.left = false;
    } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      this.input.right = false;
    } else if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      this.input.actionHeld = false;
    }
  };

  private clientToWorldX(clientX: number): number {
    const rect = this.canvas.getBoundingClientRect();
    const canvasX = clientX - rect.left;
    return (canvasX - this.offsetX) / this.scale;
  }

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.phase !== 'PLAYING') return;
    this.paddle.targetX = this.clientToWorldX(e.clientX);
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.phase !== 'PLAYING') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    arcadeAudio.unlock();
    this.paddle.targetX = this.clientToWorldX(e.clientX);
    this.input.pointerDown = true;
    this.input.actionBufferTimer = 0.14;
  };

  private handlePointerUp = (): void => {
    this.input.pointerDown = false;
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointerup', this.handlePointerUp);
  }

  private unbindEvents(): void {
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointerup', this.handlePointerUp);
  }

  public resize(): void {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.viewW = Math.max(320, rect.width);
    this.viewH = Math.max(320, rect.height);

    this.canvas.width = Math.round(this.viewW * this.dpr);
    this.canvas.height = Math.round(this.viewH * this.dpr);

    // Reserve top 54px for perimeter HUD during play so playfield is never occluded
    const topSafe = 54;
    const bottomSafe = 14;
    const sideSafe = 16;
    const availW = Math.max(200, this.viewW - sideSafe * 2);
    const availH = Math.max(200, this.viewH - topSafe - bottomSafe);

    this.scale = Math.min(availW / WORLD_WIDTH, availH / WORLD_HEIGHT);
    this.offsetX = (this.viewW - WORLD_WIDTH * this.scale) / 2;
    this.offsetY = topSafe + (availH - WORLD_HEIGHT * this.scale) / 2;
  }

  // Juice helpers
  private addShake(amount: number): void {
    if (this.prefersReducedMotion) return;
    this.shakeIntensity = Math.min(20, Math.max(this.shakeIntensity, amount));
  }

  private addHitstop(seconds: number): void {
    if (this.prefersReducedMotion || this.phase === 'TITLE') return;
    this.hitstopTimer = Math.max(this.hitstopTimer, seconds);
  }

  private triggerScreenFlash(color: string, alpha: number): void {
    if (this.prefersReducedMotion) return;
    this.screenFlashColor = color;
    this.screenFlashAlpha = Math.max(this.screenFlashAlpha, alpha);
  }

  private emitParticles(
    x: number,
    y: number,
    color: string,
    count: number,
    speedMin = 70,
    speedMax = 290,
    shape: 'square' | 'spark' = 'square'
  ): void {
    let spawned = 0;
    for (let i = 0; i < this.particles.length && spawned < count; i++) {
      const p = this.particles[i];
      if (p.active) continue;
      const angle = Math.random() * Math.PI * 2;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * spd;
      p.vy = Math.sin(angle) * spd;
      p.size = shape === 'spark' ? 2.2 + Math.random() * 2.5 : 3 + Math.random() * 4.2;
      p.maxLife = 0.26 + Math.random() * 0.36;
      p.life = p.maxLife;
      p.color = color;
      p.drag = shape === 'spark' ? 0.94 : 0.965;
      p.shape = shape;
      spawned++;
    }
  }

  private emitShockwave(x: number, y: number, color: string, maxRadius: number, lineWidth = 2.5): void {
    this.shockwaves.push({
      x,
      y,
      radius: 8,
      maxRadius,
      life: 0.34,
      maxLife: 0.34,
      color,
      lineWidth,
    });
  }

  private emitCallout(x: number, y: number, text: string, color: string, scale = 1): void {
    if (this.phase === 'TITLE') return;
    this.callouts.push({
      x: Math.max(76, Math.min(WORLD_WIDTH - 76, x)),
      y,
      vy: -56,
      text,
      color,
      life: 0.95,
      maxLife: 0.95,
      scale,
    });
  }

  // Main update loop
  private update(dt: number): void {
    this.worldTime += dt;

    // Update starfield subtly even when paused
    for (let i = 0; i < this.starfield.length; i++) {
      const s = this.starfield[i];
      s.y += s.speed * dt;
      if (s.y > WORLD_HEIGHT) {
        s.y = -4;
        s.x = Math.random() * WORLD_WIDTH;
      }
    }

    if (this.phase === 'PAUSED' || this.phase === 'GAME_OVER') {
      this.updateEffects(dt * 0.5);
      return;
    }

    // Decay screen shake & flash even during hitstop
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 36);
    this.screenFlashAlpha = Math.max(0, this.screenFlashAlpha - dt * 2.8);

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.updateEffects(dt * 0.25);
      return;
    }

    if (this.stageBannerTimer > 0) {
      this.stageBannerTimer = Math.max(0, this.stageBannerTimer - dt);
      if (this.stageBannerTimer === 0) {
        this.stageBanner = null;
        this.pushHudSnapshot();
      }
    }

    // Stage transition delay (between clearing stage and loading next)
    if (this.stageTransitionTimer > 0) {
      this.stageTransitionTimer = Math.max(0, this.stageTransitionTimer - dt);
      this.updatePaddle(dt);
      this.updateEffects(dt);
      if (this.stageTransitionTimer === 0) {
        this.loadStage(this.stage + 1, false);
        this.pushHudSnapshot();
      }
      return;
    }

    // Combo decay timer
    if (this.combo > 0) {
      this.comboDecayTimer -= dt;
      if (this.comboDecayTimer <= 0) {
        this.combo = 0;
      }
    }

    // Update power-up timers
    if (this.phase === 'PLAYING') {
      this.updateTimers(dt);
    }

    // Input buffer decay
    if (this.input.actionBufferTimer > 0) {
      this.input.actionBufferTimer = Math.max(0, this.input.actionBufferTimer - dt);
    }

    // Update paddle (AI in TITLE attract mode, player in PLAYING)
    if (this.phase === 'TITLE') {
      this.updateAttractAi(dt);
    } else {
      this.updatePaddle(dt);
    }

    // Handle launch & twin laser fire
    this.handleActions(dt);

    // Update bricks entrance & flash
    for (let i = 0; i < this.bricks.length; i++) {
      const b = this.bricks[i];
      if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt * 5.5);
      if (b.spawnAnim > 0) b.spawnAnim = Math.max(0, b.spawnAnim - dt * 2.8);
    }

    // Sub-stepped ball simulation for crisp anti-tunneling collisions
    const subSteps = 3;
    const subDt = dt / subSteps;
    for (let s = 0; s < subSteps; s++) {
      this.updateBallsStep(subDt);
    }

    // Update lasers, power-up drops, boss, and particles
    this.updateLasers(dt);
    this.updateDrops(dt);
    if (this.boss) {
      this.updateBoss(dt);
    }
    this.updateEffects(dt);

    // Check stage completion
    this.checkStageClear();

    // Periodic HUD sync (15 Hz max when timers/combos tick)
    this.hudSyncAccum += dt;
    if (this.hudSyncAccum >= 0.08) {
      this.hudSyncAccum = 0;
      this.pushHudSnapshot();
    }
  }

  private updateTimers(dt: number): void {
    if (this.timers.laser > 0) {
      this.timers.laser = Math.max(0, this.timers.laser - dt);
    }
    if (this.timers.wide > 0) {
      this.timers.wide = Math.max(0, this.timers.wide - dt);
    }
    if (this.timers.pierce > 0) {
      this.timers.pierce = Math.max(0, this.timers.pierce - dt);
      if (this.timers.pierce === 0) {
        for (const ball of this.balls) {
          ball.pierce = false;
        }
      }
    }

    const desiredW = this.timers.wide > 0 ? PADDLE_WIDE_W : this.paddle.baseW;
    this.paddle.w += (desiredW - this.paddle.w) * Math.min(1, dt * 11);
  }

  private updatePaddle(dt: number): void {
    const prevX = this.paddle.x;
    const halfW = this.paddle.w / 2;
    const minX = halfW + 10;
    const maxX = WORLD_WIDTH - halfW - 10;

    const moveDir = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);
    if (moveDir !== 0) {
      const keyboardSpeed = 890;
      this.paddle.x += moveDir * keyboardSpeed * dt;
    } else if (this.paddle.targetX !== null) {
      const clampedTarget = Math.max(minX, Math.min(maxX, this.paddle.targetX));
      // Ultra-responsive tracking with subtle smoothing to avoid jitter
      const follow = 1 - Math.exp(-36 * dt);
      this.paddle.x += (clampedTarget - this.paddle.x) * follow;
    }

    this.paddle.x = Math.max(minX, Math.min(maxX, this.paddle.x));
    this.paddle.vx = dt > 0 ? (this.paddle.x - prevX) / dt : 0;

    // Recover squash & stretch spring
    this.paddle.scaleX += (1 - this.paddle.scaleX) * Math.min(1, dt * 16);
    this.paddle.scaleY += (1 - this.paddle.scaleY) * Math.min(1, dt * 16);
    if (this.paddle.laserCooldown > 0) {
      this.paddle.laserCooldown = Math.max(0, this.paddle.laserCooldown - dt);
    }
    if (this.paddle.hitFlash > 0) {
      this.paddle.hitFlash = Math.max(0, this.paddle.hitFlash - dt * 5);
    }
    if (this.paddle.invulnTimer > 0) {
      this.paddle.invulnTimer = Math.max(0, this.paddle.invulnTimer - dt);
    }
  }

  private updateAttractAi(dt: number): void {
    // Track lowest descending ball or closest power-up for lively attract background
    let targetX = WORLD_WIDTH / 2 + Math.sin(this.worldTime * 0.9) * 180;
    let lowestBall: Ball | null = null;
    for (const ball of this.balls) {
      if (ball.vy > 0 && (!lowestBall || ball.y > lowestBall.y)) {
        lowestBall = ball;
      }
    }
    if (lowestBall) {
      targetX = lowestBall.x + Math.sin(this.worldTime * 2.3) * 24;
    } else if (this.drops.length > 0) {
      targetX = this.drops[0].x;
    }

    const prevX = this.paddle.x;
    const halfW = this.paddle.w / 2;
    const clamped = Math.max(halfW + 12, Math.min(WORLD_WIDTH - halfW - 12, targetX));
    this.paddle.x += (clamped - this.paddle.x) * Math.min(1, dt * 9.5);
    this.paddle.vx = dt > 0 ? (this.paddle.x - prevX) / dt : 0;
    this.paddle.scaleX += (1 - this.paddle.scaleX) * Math.min(1, dt * 16);
    this.paddle.scaleY += (1 - this.paddle.scaleY) * Math.min(1, dt * 16);
    this.paddle.laserCooldown = Math.max(0, this.paddle.laserCooldown - dt);

    // Fire lasers occasionally in attract mode
    if (this.paddle.laserCooldown <= 0 && Math.sin(this.worldTime * 3.1) > 0.72) {
      this.fireTwinLasers(true);
    }

    // Keep attract mode endlessly stocked with balls & bricks
    if (this.balls.length === 0) {
      this.setupAttractMode();
    }
    const destructibleLeft = this.bricks.some((b) => b.kind !== 'INDESTRUCTIBLE');
    if (!destructibleLeft) {
      const nextBlueprint = buildStage(((this.stage) % 4) + 1);
      this.stage = nextBlueprint.stage;
      this.bricks = nextBlueprint.bricks;
    }
  }

  private handleActions(_dt: number): void {
    if (this.phase !== 'PLAYING') return;

    const wantAction =
      this.input.actionHeld || this.input.pointerDown || this.input.actionBufferTimer > 0;

    if (!wantAction) return;

    // 1. Launch any docked ball
    let launchedAny = false;
    for (const ball of this.balls) {
      if (ball.stuckToPaddle) {
        ball.stuckToPaddle = false;
        const aimAngle = Math.max(-0.42, Math.min(0.42, this.paddle.vx / 1300));
        ball.vx = Math.sin(aimAngle) * ball.speed;
        ball.vy = -Math.cos(aimAngle) * ball.speed;
        launchedAny = true;
      }
    }

    if (launchedAny) {
      this.input.actionBufferTimer = 0;
      this.paddle.scaleX = 1.12;
      this.paddle.scaleY = 0.84;
      arcadeAudio.playPaddleHit(1.2);
      this.emitParticles(this.paddle.x, this.paddle.y - 12, '#22D3EE', 10, 60, 180, 'spark');
      return;
    }

    // 2. Fire twin lasers if laser power-up is active
    if (this.timers.laser > 0 && this.paddle.laserCooldown <= 0) {
      this.fireTwinLasers(false);
      this.input.actionBufferTimer = 0;
    }
  }

  private fireTwinLasers(silent: boolean): void {
    const offset = this.paddle.w / 2 - 11;
    const muzzleY = this.paddle.y - this.paddle.h / 2 - 8;
    this.lasers.push(
      { x: this.paddle.x - offset, y: muzzleY, vy: -980, w: 4, h: 18, active: true },
      { x: this.paddle.x + offset, y: muzzleY, vy: -980, w: 4, h: 18, active: true }
    );
    this.paddle.laserCooldown = 0.19;
    this.paddle.scaleY = 0.88;
    this.paddle.scaleX = 1.04;

    if (!silent) {
      arcadeAudio.playLaserFire();
      this.addShake(1.6);
    }
    this.emitParticles(this.paddle.x - offset, muzzleY, '#F59E0B', 3, 40, 110, 'spark');
    this.emitParticles(this.paddle.x + offset, muzzleY, '#F59E0B', 3, 40, 110, 'spark');
  }

  private updateBallsStep(dt: number): void {
    const survivingBalls: Ball[] = [];

    for (let i = 0; i < this.balls.length; i++) {
      const ball = this.balls[i];

      if (ball.stuckToPaddle) {
        ball.x = this.paddle.x + ball.stuckOffset;
        ball.y = this.paddle.y - this.paddle.h / 2 - ball.radius - 2;
        ball.trail = [];
        survivingBalls.push(ball);
        continue;
      }

      // Record trail
      ball.trail.push({ x: ball.x, y: ball.y });
      if (ball.trail.length > 10) {
        ball.trail.shift();
      }

      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;

      // Arena walls
      if (ball.x - ball.radius < 8) {
        ball.x = 8 + ball.radius;
        ball.vx = Math.abs(ball.vx);
        this.onWallBounce(ball.x, ball.y);
      } else if (ball.x + ball.radius > WORLD_WIDTH - 8) {
        ball.x = WORLD_WIDTH - 8 - ball.radius;
        ball.vx = -Math.abs(ball.vx);
        this.onWallBounce(ball.x, ball.y);
      }

      if (ball.y - ball.radius < 8) {
        ball.y = 8 + ball.radius;
        ball.vy = Math.abs(ball.vy);
        this.onWallBounce(ball.x, ball.y);
      }

      // Paddle collision
      if (ball.vy > 0) {
        const pLeft = this.paddle.x - this.paddle.w / 2 - ball.radius * 0.45;
        const pRight = this.paddle.x + this.paddle.w / 2 + ball.radius * 0.45;
        const pTop = this.paddle.y - this.paddle.h / 2;
        const pBottom = this.paddle.y + this.paddle.h / 2;

        if (
          ball.x >= pLeft &&
          ball.x <= pRight &&
          ball.y + ball.radius >= pTop &&
          ball.y - ball.radius <= pBottom
        ) {
          const rel = Math.max(-1, Math.min(1, (ball.x - this.paddle.x) / (this.paddle.w / 2)));
          const maxAngle = (64 * Math.PI) / 180;
          // Blend positional deflection + subtle English from paddle horizontal movement
          const spin = Math.max(-0.22, Math.min(0.22, this.paddle.vx / 2200));
          const angle = Math.max(-maxAngle, Math.min(maxAngle, rel * maxAngle + spin));

          // Slight dynamic rally speed boost up to cap
          ball.speed = Math.min(this.getBaseBallSpeed() + 135, ball.speed + 5);
          ball.vx = Math.sin(angle) * ball.speed;
          ball.vy = -Math.cos(angle) * ball.speed;
          ball.y = pTop - ball.radius - 0.5;

          this.paddle.scaleX = 1.15;
          this.paddle.scaleY = 0.78;
          this.paddle.hitFlash = 0.9;

          if (this.phase === 'PLAYING') {
            arcadeAudio.playPaddleHit(ball.speed / 600);
            this.addShake(2.4);
          }
          this.emitParticles(ball.x, pTop, '#22D3EE', 9, 60, 200, 'spark');
          this.emitShockwave(ball.x, pTop, '#22D3EE', 34, 1.8);
        }
      }

      // Brick collisions
      this.resolveBallBricks(ball);

      // Boss & boss shield collisions
      if (this.boss && this.boss.hp > 0) {
        this.resolveBallBoss(ball, this.boss);
      }

      // Enforce minimum vertical component to prevent horizontal soft-locks
      this.normalizeBallSpeed(ball);

      // Bottom floor / shield check
      if (ball.y + ball.radius >= SHIELD_Y && this.timers.shieldCharges > 0) {
        ball.y = SHIELD_Y - ball.radius - 1;
        ball.vy = -Math.abs(ball.vy);
        if (this.phase === 'PLAYING') {
          this.timers.shieldCharges = Math.max(0, this.timers.shieldCharges - 1);
          arcadeAudio.playShieldSave();
          this.addShake(4.5);
          this.emitCallout(ball.x, SHIELD_Y - 18, 'SHIELD SAVE', '#A78BFA', 0.95);
        }
        this.emitShockwave(ball.x, SHIELD_Y, '#A78BFA', 64, 2.4);
        this.emitParticles(ball.x, SHIELD_Y, '#A78BFA', 16, 80, 260, 'spark');
      }

      if (ball.y - ball.radius > WORLD_HEIGHT + 24) {
        // Ball lost below arena
        continue;
      }

      survivingBalls.push(ball);
    }

    this.balls = survivingBalls;

    // Handle losing the last ball during active gameplay
    if (this.phase === 'PLAYING' && this.balls.length === 0 && this.stageTransitionTimer <= 0) {
      this.onLoseLife();
    }
  }

  private normalizeBallSpeed(ball: Ball): void {
    const currentMag = Math.hypot(ball.vx, ball.vy);
    if (currentMag < 0.001) return;
    let nx = ball.vx / currentMag;
    let ny = ball.vy / currentMag;

    const minVertical = 0.25;
    if (Math.abs(ny) < minVertical) {
      ny = ny >= 0 ? minVertical : -minVertical;
      const signX = nx >= 0 ? 1 : -1;
      nx = signX * Math.sqrt(1 - ny * ny);
    }

    ball.vx = nx * ball.speed;
    ball.vy = ny * ball.speed;
  }

  private onWallBounce(x: number, y: number): void {
    if (this.phase === 'PLAYING') {
      arcadeAudio.playWallBounce();
      this.addShake(1.1);
    }
    this.emitParticles(x, y, '#64748B', 4, 40, 120, 'spark');
  }

  private resolveBallBricks(ball: Ball): void {
    for (let i = this.bricks.length - 1; i >= 0; i--) {
      const b = this.bricks[i];
      const closestX = Math.max(b.x, Math.min(ball.x, b.x + b.w));
      const closestY = Math.max(b.y, Math.min(ball.y, b.y + b.h));
      const dx = ball.x - closestX;
      const dy = ball.y - closestY;
      const distSq = dx * dx + dy * dy;

      if (distSq <= ball.radius * ball.radius) {
        const shouldBounce = !ball.pierce || b.kind === 'INDESTRUCTIBLE';

        if (shouldBounce) {
          // Determine primary collision axis via overlap depth
          const overlapLeft = ball.x + ball.radius - b.x;
          const overlapRight = b.x + b.w - (ball.x - ball.radius);
          const overlapTop = ball.y + ball.radius - b.y;
          const overlapBottom = b.y + b.h - (ball.y - ball.radius);
          const minOverlapX = Math.min(overlapLeft, overlapRight);
          const minOverlapY = Math.min(overlapTop, overlapBottom);

          if (minOverlapX < minOverlapY) {
            ball.vx = overlapLeft < overlapRight ? -Math.abs(ball.vx) : Math.abs(ball.vx);
            ball.x += overlapLeft < overlapRight ? -minOverlapX : minOverlapX;
          } else {
            ball.vy = overlapTop < overlapBottom ? -Math.abs(ball.vy) : Math.abs(ball.vy);
            ball.y += overlapTop < overlapBottom ? -minOverlapY : minOverlapY;
          }
        }

        this.damageBrick(i, ball.pierce ? 3 : 1, ball.pierce);
        if (shouldBounce) {
          break; // Resolve one brick rebound per substep for crisp reflection
        }
      }
    }
  }

  private damageBrick(index: number, damage: number, forceBreakIndestructible = false): void {
    const b = this.bricks[index];
    if (!b) return;

    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;

    if (b.kind === 'INDESTRUCTIBLE' && !forceBreakIndestructible) {
      b.hitFlash = 1;
      if (this.phase === 'PLAYING') {
        arcadeAudio.playArmorHit(true);
        this.addShake(2.2);
      }
      this.emitParticles(cx, cy, '#94A3B8', 6, 60, 170, 'spark');
      return;
    }

    b.hp -= damage;
    b.hitFlash = 1;

    if (b.hp > 0) {
      if (this.phase === 'PLAYING') {
        arcadeAudio.playArmorHit(false);
        this.addShake(3.2);
      }
      this.emitParticles(cx, cy, '#E2E8F0', 8, 70, 210, 'spark');
      return;
    }

    // Brick destroyed!
    this.bricks.splice(index, 1);

    if (this.phase === 'PLAYING') {
      this.bricksBroken++;
      this.combo++;
      this.comboDecayTimer = 2.6;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;

      const mult = 1 + Math.min(4, Math.floor((this.combo - 1) / 4) * 0.5);
      const pts = Math.round(b.points * mult);
      this.addScore(pts);

      if (b.kind === 'EXPLOSIVE') {
        arcadeAudio.playExplosion(false);
        this.addShake(11);
        this.addHitstop(0.045);
        this.triggerScreenFlash('#F59E0B', 0.18);
        this.emitShockwave(cx, cy, '#F59E0B', 135, 3.5);
        this.emitParticles(cx, cy, '#F59E0B', 26, 110, 380, 'square');
        this.emitParticles(cx, cy, '#FEF3C7', 14, 130, 340, 'spark');
        this.emitCallout(cx, cy, `BLAST +${pts}`, '#F59E0B', 1.15);
        this.detonateNeighbors(cx, cy, 128);
      } else {
        arcadeAudio.playBrickBreak(this.combo, b.kind === 'PRISM');
        this.addShake(b.kind === 'PRISM' ? 5.2 : b.maxHp > 1 ? 4.8 : 2.6);
        this.emitShockwave(cx, cy, b.color, b.kind === 'PRISM' ? 68 : 42, 2);
        this.emitParticles(cx, cy, b.color, b.kind === 'PRISM' ? 18 : 11, 70, 260, 'square');
        if (this.combo >= 6 && this.combo % 4 === 0) {
          this.emitCallout(cx, cy, `${this.combo}× COMBO`, '#22D3EE', 1.1);
        } else if (b.kind === 'PRISM') {
          this.emitCallout(cx, cy, `+${pts}`, '#34D399', 1.0);
        }
      }

      // Power-up drop chance (guaranteed on PRISM bricks, generous 21% on standard)
      if (b.kind === 'PRISM') {
        this.spawnPowerUp(cx, cy, Math.random() < 0.54 ? 'MULTIBALL' : 'LASER');
      } else if (Math.random() < 0.21) {
        this.spawnPowerUp(cx, cy);
      }
    } else {
      // Attract mode visuals
      this.emitShockwave(cx, cy, b.color, 44, 2);
      this.emitParticles(cx, cy, b.color, 10, 70, 220, 'square');
      if (Math.random() < 0.22) {
        this.spawnPowerUp(cx, cy, Math.random() < 0.6 ? 'MULTIBALL' : 'LASER');
      }
    }
  }

  private detonateNeighbors(cx: number, cy: number, radius: number): void {
    const rSq = radius * radius;
    for (let i = this.bricks.length - 1; i >= 0; i--) {
      const n = this.bricks[i];
      const ncx = n.x + n.w / 2;
      const ncy = n.y + n.h / 2;
      const dx = ncx - cx;
      const dy = ncy - cy;
      if (dx * dx + dy * dy <= rSq) {
        this.damageBrick(i, 4, true);
      }
    }
    if (this.boss && this.boss.hp > 0) {
      const dx = this.boss.x - cx;
      const dy = this.boss.y - cy;
      if (Math.hypot(dx, dy) <= radius + this.boss.w * 0.45) {
        this.damageBoss(3, cx, cy);
      }
    }
  }

  private spawnPowerUp(x: number, y: number, forcedKind?: PowerUpKind): void {
    let kind: PowerUpKind;
    if (forcedKind) {
      kind = forcedKind;
    } else {
      const roll = Math.random();
      if (roll < 0.30) kind = 'MULTIBALL';
      else if (roll < 0.58) kind = 'LASER';
      else if (roll < 0.74) kind = 'WIDE';
      else if (roll < 0.87) kind = 'PIERCE';
      else if (roll < 0.96) kind = 'SHIELD';
      else kind = this.lives < 5 ? 'LIFE' : 'MULTIBALL';
    }

    this.drops.push({
      id: this.nextDropId++,
      x,
      y,
      vy: 168,
      w: 36,
      h: 22,
      kind,
      pulse: 0,
    });
  }

  private updateDrops(dt: number): void {
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.y += d.vy * dt;
      d.pulse += dt * 6;

      // Catch check against paddle
      const pLeft = this.paddle.x - this.paddle.w / 2 - d.w / 2;
      const pRight = this.paddle.x + this.paddle.w / 2 + d.w / 2;
      const pTop = this.paddle.y - this.paddle.h / 2 - d.h / 2;
      const pBottom = this.paddle.y + this.paddle.h / 2 + d.h / 2;

      if (d.x >= pLeft && d.x <= pRight && d.y >= pTop && d.y <= pBottom) {
        this.collectPowerUp(d);
        this.drops.splice(i, 1);
        continue;
      }

      if (d.y > WORLD_HEIGHT + 30) {
        this.drops.splice(i, 1);
      }
    }
  }

  private collectPowerUp(drop: PowerUpDrop): void {
    const meta = POWERUP_META[drop.kind];
    if (this.phase === 'PLAYING') {
      arcadeAudio.playPowerUp();
      this.addScore(250);
      this.addShake(3.2);
    }

    this.paddle.scaleX = 1.16;
    this.paddle.scaleY = 0.82;
    this.emitShockwave(drop.x, this.paddle.y, meta.color, 64, 2.6);
    this.emitParticles(drop.x, this.paddle.y, meta.color, 18, 90, 260, 'spark');

    switch (drop.kind) {
      case 'MULTIBALL': {
        const snapshot = [...this.balls];
        for (const source of snapshot) {
          if (source.stuckToPaddle) {
            source.stuckToPaddle = false;
            source.vx = 0;
            source.vy = -source.speed;
          }
          const baseAngle = Math.atan2(source.vx, -source.vy);
          const offsets = [-0.34, 0.34];
          for (const delta of offsets) {
            if (this.balls.length >= MAX_BALLS) break;
            const a = baseAngle + delta;
            this.balls.push({
              id: this.nextBallId++,
              x: source.x,
              y: source.y,
              vx: Math.sin(a) * source.speed,
              vy: -Math.cos(a) * source.speed,
              radius: BALL_RADIUS,
              speed: source.speed,
              stuckToPaddle: false,
              stuckOffset: 0,
              pierce: this.timers.pierce > 0,
              trail: [],
            });
          }
        }
        this.emitCallout(this.paddle.x, this.paddle.y - 26, 'MULTI-BALL ×3', meta.color, 1.15);
        break;
      }
      case 'LASER': {
        this.timers.laser = Math.min(20, this.timers.laser + 12);
        this.emitCallout(this.paddle.x, this.paddle.y - 26, 'TWIN LASERS', meta.color, 1.15);
        break;
      }
      case 'WIDE': {
        this.timers.wide = Math.min(22, this.timers.wide + 14);
        this.emitCallout(this.paddle.x, this.paddle.y - 26, 'WIDE PADDLE', meta.color, 1.1);
        break;
      }
      case 'PIERCE': {
        this.timers.pierce = Math.min(14, this.timers.pierce + 8);
        for (const ball of this.balls) {
          ball.pierce = true;
        }
        this.emitCallout(this.paddle.x, this.paddle.y - 26, 'PLASMA PIERCE', meta.color, 1.15);
        break;
      }
      case 'SHIELD': {
        this.timers.shieldCharges = Math.min(3, this.timers.shieldCharges + 2);
        this.emitCallout(this.paddle.x, this.paddle.y - 26, 'FLOOR SHIELD', meta.color, 1.1);
        break;
      }
      case 'LIFE': {
        this.lives = Math.min(5, this.lives + 1);
        this.emitCallout(this.paddle.x, this.paddle.y - 26, '+1 EXTRA LIFE', meta.color, 1.2);
        break;
      }
    }

    this.pushHudSnapshot();
  }

  private updateLasers(dt: number): void {
    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const bolt = this.lasers[i];
      bolt.y += bolt.vy * dt;

      if (bolt.y + bolt.h < 0) {
        this.lasers.splice(i, 1);
        continue;
      }

      // Check brick hits
      let hit = false;
      for (let bIdx = this.bricks.length - 1; bIdx >= 0; bIdx--) {
        const b = this.bricks[bIdx];
        if (
          bolt.x + bolt.w / 2 >= b.x &&
          bolt.x - bolt.w / 2 <= b.x + b.w &&
          bolt.y <= b.y + b.h &&
          bolt.y + bolt.h >= b.y
        ) {
          this.damageBrick(bIdx, 1, false);
          this.emitParticles(bolt.x, bolt.y, '#F59E0B', 5, 60, 170, 'spark');
          hit = true;
          break;
        }
      }

      // Check boss hits
      if (!hit && this.boss && this.boss.hp > 0) {
        const boss = this.boss;
        // Shield intercept
        for (const sh of boss.shields) {
          if (Math.hypot(bolt.x - sh.x, bolt.y - sh.y) <= sh.radius + 4) {
            this.emitParticles(bolt.x, bolt.y, '#38BDF8', 6, 70, 180, 'spark');
            hit = true;
            break;
          }
        }
        if (
          !hit &&
          bolt.x >= boss.x - boss.w / 2 &&
          bolt.x <= boss.x + boss.w / 2 &&
          bolt.y <= boss.y + boss.h / 2 &&
          bolt.y + bolt.h >= boss.y - boss.h / 2
        ) {
          this.damageBoss(1, bolt.x, bolt.y);
          hit = true;
        }
      }

      if (hit) {
        this.lasers.splice(i, 1);
      }
    }
  }

  // Boss collision & state machine
  private resolveBallBoss(ball: Ball, boss: BossEntity): void {
    // 1. Orbiting shield bumpers deflect the ball cleanly
    for (const sh of boss.shields) {
      const dx = ball.x - sh.x;
      const dy = ball.y - sh.y;
      const minDist = ball.radius + sh.radius;
      const dist = Math.hypot(dx, dy);
      if (dist < minDist && dist > 0.001) {
        const nx = dx / dist;
        const ny = dy / dist;
        ball.x = sh.x + nx * (minDist + 1);
        ball.y = sh.y + ny * (minDist + 1);
        const dot = ball.vx * nx + ball.vy * ny;
        if (dot < 0) {
          ball.vx -= 2 * dot * nx;
          ball.vy -= 2 * dot * ny;
        }
        arcadeAudio.playArmorHit(true);
        this.addShake(3);
        this.emitParticles(sh.x + nx * sh.radius, sh.y + ny * sh.radius, '#38BDF8', 8, 80, 220, 'spark');
        return;
      }
    }

    // 2. Boss main chassis collision
    const left = boss.x - boss.w / 2;
    const right = boss.x + boss.w / 2;
    const top = boss.y - boss.h / 2;
    const bottom = boss.y + boss.h / 2;

    const closestX = Math.max(left, Math.min(ball.x, right));
    const closestY = Math.max(top, Math.min(ball.y, bottom));
    const dx = ball.x - closestX;
    const dy = ball.y - closestY;

    if (dx * dx + dy * dy <= ball.radius * ball.radius) {
      const overlapLeft = ball.x + ball.radius - left;
      const overlapRight = right - (ball.x - ball.radius);
      const overlapTop = ball.y + ball.radius - top;
      const overlapBottom = bottom - (ball.y - ball.radius);
      const minOverlapX = Math.min(overlapLeft, overlapRight);
      const minOverlapY = Math.min(overlapTop, overlapBottom);

      if (minOverlapX < minOverlapY) {
        ball.vx = overlapLeft < overlapRight ? -Math.abs(ball.vx) : Math.abs(ball.vx);
        ball.x += overlapLeft < overlapRight ? -minOverlapX - 1 : minOverlapX + 1;
      } else {
        ball.vy = overlapTop < overlapBottom ? -Math.abs(ball.vy) : Math.abs(ball.vy);
        ball.y += overlapTop < overlapBottom ? -minOverlapY - 1 : minOverlapY + 1;
      }

      // Direct ball hit deals 2 dmg (3 with pierce)
      this.damageBoss(ball.pierce ? 3 : 2, closestX, closestY);
    }
  }

  private damageBoss(amount: number, hitX: number, hitY: number): void {
    const boss = this.boss;
    if (!boss || boss.hp <= 0) return;

    boss.hp = Math.max(0, boss.hp - amount);
    boss.hitFlash = 1;

    this.combo++;
    this.comboDecayTimer = 2.8;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    this.addScore(180 * amount);

    arcadeAudio.playBossHit();
    this.addShake(amount >= 2 ? 5.5 : 3);
    this.emitParticles(hitX, hitY, '#F43F8E', 12, 90, 280, 'spark');
    this.emitShockwave(hitX, hitY, '#F43F8E', 48, 2.2);

    // Drop helpful Multi-Ball / Twin Laser power-ups at every 20% HP milestone
    if (boss.hp > 0 && boss.hp <= boss.nextMilestoneHp) {
      boss.nextMilestoneHp -= Math.max(4, Math.floor(boss.maxHp * 0.2));
      this.spawnPowerUp(boss.x, boss.y + boss.h / 2, Math.random() < 0.5 ? 'LASER' : 'MULTIBALL');
    }

    // Phase transitions
    const ratio = boss.hp / boss.maxHp;
    if (boss.phase === 1 && ratio <= 0.65 && boss.hp > 0) {
      boss.phase = 2;
      this.onBossPhaseShift(boss);
    } else if (boss.phase === 2 && ratio <= 0.32 && boss.hp > 0) {
      boss.phase = 3;
      this.onBossPhaseShift(boss);
    }

    // Boss defeated!
    if (boss.hp <= 0) {
      boss.defeatedTimer = 1.4;
      boss.projectiles = [];
      boss.beam = null;
      this.bossesDefeated++;
      const bonus = 5000 * boss.tier;
      this.addScore(bonus);
      this.lives = Math.min(5, this.lives + 1);
      arcadeAudio.playExplosion(true);
      this.addHitstop(0.07);
      this.addShake(18);
      this.triggerScreenFlash('#F43F8E', 0.32);
      this.emitShockwave(boss.x, boss.y, '#F43F8E', 240, 5);
      this.emitShockwave(boss.x, boss.y, '#22D3EE', 170, 3.5);
      this.emitParticles(boss.x, boss.y, '#F43F8E', 55, 110, 460, 'square');
      this.emitParticles(boss.x, boss.y, '#FACC15', 35, 130, 420, 'spark');
      this.emitCallout(boss.x, boss.y - 14, `BOSS DESTROYED +${bonus.toLocaleString()}`, '#FACC15', 1.3);
      this.emitCallout(boss.x, boss.y + 20, '+1 EXTRA LIFE', '#34D399', 1.1);
      // Clear remaining vanguard bricks cleanly
      this.bricks = [];
    }

    this.pushHudSnapshot();
  }

  private onBossPhaseShift(boss: BossEntity): void {
    arcadeAudio.playExplosion(false);
    this.addHitstop(0.05);
    this.addShake(11);
    this.triggerScreenFlash('#F43F8E', 0.2);
    this.emitShockwave(boss.x, boss.y, '#FACC15', 160, 4);
    this.emitParticles(boss.x, boss.y, '#FACC15', 30, 100, 360, 'spark');
    this.emitCallout(boss.x, boss.y - boss.h / 2 - 14, `PHASE ${boss.phase} OVERDRIVE`, '#FACC15', 1.25);

    // Summon a crisp reinforcement row of energy cells on phase 2 if arena is sparse
    if (boss.phase === 2 && this.bricks.length < 4) {
      this.bricks.push(...createBossMinionRow(this.stage, 282));
    }
  }

  private updateBoss(dt: number): void {
    const boss = this.boss;
    if (!boss) return;

    if (boss.hp <= 0) {
      boss.defeatedTimer -= dt;
      if (Math.random() < dt * 16) {
        const rx = boss.x + (Math.random() - 0.5) * boss.w;
        const ry = boss.y + (Math.random() - 0.5) * boss.h;
        this.emitParticles(rx, ry, '#F59E0B', 8, 60, 220, 'spark');
        this.emitShockwave(rx, ry, '#F43F8E', 55, 2);
      }
      if (boss.defeatedTimer <= 0) {
        this.boss = null;
      }
      return;
    }

    boss.time += dt;
    if (boss.hitFlash > 0) boss.hitFlash = Math.max(0, boss.hitFlash - dt * 6);

    // Movement pattern by archetype + phase speed multiplier
    const speedMult = boss.phase === 1 ? 1 : boss.phase === 2 ? 1.28 : 1.56;
    const margin = boss.w / 2 + 54;

    if (boss.archetype === 'AEGIS_PRISM') {
      boss.x += boss.vx * speedMult * dt;
      if (boss.x < margin) {
        boss.x = margin;
        boss.vx = Math.abs(boss.vx);
      } else if (boss.x > WORLD_WIDTH - margin) {
        boss.x = WORLD_WIDTH - margin;
        boss.vx = -Math.abs(boss.vx);
      }
      boss.y = boss.baseY + Math.sin(boss.time * 2.1) * 14;
    } else if (boss.archetype === 'VORTEX_HYDRA') {
      // Smooth Lissajous figure-8 glide
      const spanX = WORLD_WIDTH / 2 - margin;
      boss.x = WORLD_WIDTH / 2 + Math.sin(boss.time * 1.1 * speedMult) * spanX;
      boss.y = boss.baseY + Math.sin(boss.time * 2.2 * speedMult) * 32;
    } else {
      // SINGULARITY CORE: sweeping prowler with tighter weave
      const spanX = WORLD_WIDTH / 2 - margin;
      boss.x = WORLD_WIDTH / 2 + Math.sin(boss.time * 0.95 * speedMult) * spanX;
      boss.y = boss.baseY + Math.cos(boss.time * 1.9 * speedMult) * 26;
    }

    // Orbit shields
    const orbitSpeed = (boss.archetype === 'SINGULARITY_CORE' ? 2.1 : 1.55) * speedMult;
    for (const sh of boss.shields) {
      sh.angle += orbitSpeed * dt;
      sh.x = boss.x + Math.cos(sh.angle) * sh.orbitRx;
      sh.y = boss.y + Math.sin(sh.angle) * sh.orbitRy;
    }

    // Attack scheduling with explicit telegraphs
    if (boss.windupTimer > 0) {
      boss.windupTimer -= dt;
      if (boss.windupTimer <= 0) {
        this.executeBossAttack(boss);
        boss.windupKind = 'NONE';
      }
    } else {
      boss.attackCooldown -= dt;
      if (boss.attackCooldown <= 0 && !boss.beam) {
        const useBeam =
          boss.archetype !== 'AEGIS_PRISM' &&
          (boss.phase >= 2 || Math.random() < 0.45);

        if (useBeam) {
          boss.windupKind = 'BEAM';
          boss.windupTimer = 0.2;
          boss.beam = {
            x: Math.max(90, Math.min(WORLD_WIDTH - 90, this.paddle.x)),
            width: boss.phase === 3 ? 64 : 52,
            timer: 0,
            windupDuration: 0.92,
            fireDuration: 0.55,
            firing: false,
          };
          arcadeAudio.playBossTelegraph();
          boss.attackCooldown = boss.phase === 3 ? 2.4 : 3.2;
        } else {
          boss.windupKind = 'VOLLEY';
          boss.windupTimer = 0.62;
          arcadeAudio.playBossTelegraph();
          boss.attackCooldown = boss.phase === 3 ? 1.85 : boss.phase === 2 ? 2.4 : 2.95;
        }
      }
    }

    // Update active beam telegraph / firing
    if (boss.beam) {
      boss.beam.timer += dt;
      if (!boss.beam.firing) {
        // Gentle tracking during first half of windup, then lock lane so player can dodge cleanly
        if (boss.beam.timer < boss.beam.windupDuration * 0.52) {
          boss.beam.x += (this.paddle.x - boss.beam.x) * Math.min(1, dt * 4.5);
        }
        if (boss.beam.timer >= boss.beam.windupDuration) {
          boss.beam.firing = true;
          boss.beam.timer = 0;
          arcadeAudio.playExplosion(false);
          this.addShake(7);
        }
      } else {
        // Check paddle hit inside beam lane
        const halfBeam = boss.beam.width / 2;
        const paddleLeft = this.paddle.x - this.paddle.w / 2;
        const paddleRight = this.paddle.x + this.paddle.w / 2;
        if (paddleRight >= boss.beam.x - halfBeam && paddleLeft <= boss.beam.x + halfBeam) {
          this.onPaddleHitByBoss(this.paddle.x, this.paddle.y);
        }
        if (boss.beam.timer >= boss.beam.fireDuration) {
          boss.beam = null;
        }
      }
    }

    // Update boss projectiles
    for (let i = boss.projectiles.length - 1; i >= 0; i--) {
      const p = boss.projectiles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      // Hit paddle check
      const pLeft = this.paddle.x - this.paddle.w / 2;
      const pRight = this.paddle.x + this.paddle.w / 2;
      const pTop = this.paddle.y - this.paddle.h / 2;
      const pBottom = this.paddle.y + this.paddle.h / 2;
      if (
        p.x + p.radius >= pLeft &&
        p.x - p.radius <= pRight &&
        p.y + p.radius >= pTop &&
        p.y - p.radius <= pBottom
      ) {
        boss.projectiles.splice(i, 1);
        this.onPaddleHitByBoss(p.x, p.y);
        continue;
      }

      if (p.y > WORLD_HEIGHT + 24 || p.x < -20 || p.x > WORLD_WIDTH + 20) {
        boss.projectiles.splice(i, 1);
      }
    }
  }

  private executeBossAttack(boss: BossEntity): void {
    if (boss.windupKind !== 'VOLLEY') return;

    const muzzleY = boss.y + boss.h / 2 + 6;
    const baseSpeed = 305 + boss.tier * 24 + boss.phase * 28;

    if (boss.archetype === 'AEGIS_PRISM') {
      // Twin aimed plasma bolts from wing cannons
      const wings = [-boss.w * 0.34, boss.w * 0.34];
      for (const offset of wings) {
        const sx = boss.x + offset;
        const angle = Math.atan2(this.paddle.x - sx, this.paddle.y - muzzleY);
        const clamped = Math.max(-0.45, Math.min(0.45, angle));
        boss.projectiles.push({
          x: sx,
          y: muzzleY,
          vx: Math.sin(clamped) * baseSpeed,
          vy: Math.cos(clamped) * baseSpeed,
          radius: 7,
          color: '#FB923C',
          kind: 'BOLT',
        });
      }
    } else if (boss.archetype === 'VORTEX_HYDRA') {
      // 3-way (or 5-way in phase 3) fan spread
      const count = boss.phase === 3 ? 5 : 3;
      const spread = boss.phase === 3 ? 0.65 : 0.45;
      for (let i = 0; i < count; i++) {
        const frac = (i / (count - 1)) * 2 - 1;
        const angle = frac * spread;
        boss.projectiles.push({
          x: boss.x + frac * 34,
          y: muzzleY,
          vx: Math.sin(angle) * baseSpeed,
          vy: Math.cos(angle) * baseSpeed,
          radius: 8,
          color: '#F43F8E',
          kind: 'ORB',
        });
      }
    } else {
      // SINGULARITY CORE: alternating aimed center + radial side orbs
      const count = boss.phase === 3 ? 5 : 4;
      for (let i = 0; i < count; i++) {
        const frac = (i / (count - 1)) * 2 - 1;
        const angle = frac * 0.56;
        boss.projectiles.push({
          x: boss.x,
          y: muzzleY,
          vx: Math.sin(angle) * (baseSpeed * 1.04),
          vy: Math.cos(angle) * (baseSpeed * 1.04),
          radius: 8.5,
          color: '#E879F9',
          kind: 'ORB',
        });
      }
    }

    arcadeAudio.playLaserFire();
    this.emitParticles(boss.x, muzzleY, '#FB923C', 10, 60, 180, 'spark');
  }

  private onPaddleHitByBoss(hitX: number, hitY: number): void {
    if (this.paddle.invulnTimer > 0) return;

    // Floor shield absorbs boss hazard cleanly!
    if (this.timers.shieldCharges > 0) {
      this.timers.shieldCharges--;
      this.paddle.invulnTimer = 0.9;
      arcadeAudio.playShieldSave();
      this.addShake(6);
      this.emitShockwave(hitX, hitY, '#A78BFA', 75, 3);
      this.emitCallout(hitX, hitY - 22, 'SHIELD BLOCKED', '#A78BFA', 1.05);
      this.pushHudSnapshot();
      return;
    }

    this.paddle.invulnTimer = 1.65;
    this.paddle.hitFlash = 1;
    this.combo = 0;
    this.lives--;
    arcadeAudio.playLifeLost();
    this.addHitstop(0.055);
    this.addShake(14);
    this.triggerScreenFlash('#F43F5E', 0.28);
    this.emitParticles(hitX, hitY, '#F43F5E', 28, 90, 320, 'square');
    this.emitCallout(hitX, hitY - 22, 'HULL HIT!', '#F43F5E', 1.15);

    if (this.lives <= 0) {
      this.triggerGameOver();
    } else {
      this.pushHudSnapshot();
    }
  }

  private onLoseLife(): void {
    this.lives--;
    this.combo = 0;
    this.timers.laser = Math.min(this.timers.laser, 4);
    this.timers.pierce = 0;
    arcadeAudio.playLifeLost();
    this.addShake(13);
    this.triggerScreenFlash('#F43F5E', 0.25);

    if (this.lives <= 0) {
      this.triggerGameOver();
      return;
    }

    this.spawnDockedBall();
    this.emitCallout(this.paddle.x, this.paddle.y - 34, `${this.lives} ${this.lives === 1 ? 'LIFE' : 'LIVES'} LEFT`, '#F43F5E', 1.05);
    this.pushHudSnapshot();
  }

  private triggerGameOver(): void {
    this.phase = 'GAME_OVER';
    this.clearHeldInputs();
    this.highScore = Math.max(this.highScore, this.score);
    this.pushHudSnapshot();
  }

  private checkStageClear(): void {
    if (this.phase !== 'PLAYING' || this.stageTransitionTimer > 0) return;

    if (isBossStageNumber(this.stage)) {
      if (this.boss === null) {
        this.onStageComplete();
      }
      return;
    }

    const anyDestructible = this.bricks.some((b) => b.kind !== 'INDESTRUCTIBLE');
    if (!anyDestructible) {
      this.onStageComplete();
    }
  }

  private onStageComplete(): void {
    const clearBonus = 1000 + this.stage * 250;
    this.addScore(clearBonus);
    arcadeAudio.playStageClear();
    this.triggerScreenFlash('#22D3EE', 0.16);
    this.emitCallout(
      WORLD_WIDTH / 2,
      WORLD_HEIGHT * 0.45,
      `STAGE ${this.stage} CLEAR +${clearBonus.toLocaleString()}`,
      '#34D399',
      1.3
    );
    this.stageTransitionTimer = 1.45;
    this.drops = [];
    this.lasers = [];
    this.pushHudSnapshot();
  }

  private addScore(points: number): void {
    this.score += points;
    if (this.score > this.highScore) {
      this.highScore = this.score;
    }
  }

  private updateEffects(dt: number): void {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const damp = Math.pow(p.drag, dt * 60);
      p.vx *= damp;
      p.vy *= damp;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
      }
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.life -= dt;
      const progress = 1 - Math.max(0, s.life / s.maxLife);
      // Ease-out cubic expansion
      const eased = 1 - Math.pow(1 - progress, 3);
      s.radius = 8 + (s.maxRadius - 8) * eased;
      if (s.life <= 0) {
        this.shockwaves.splice(i, 1);
      }
    }

    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.y += c.vy * dt;
      c.vy *= Math.pow(0.94, dt * 60);
      c.life -= dt;
      if (c.life <= 0) {
        this.callouts.splice(i, 1);
      }
    }
  }

  private pushHudSnapshot(): void {
    this.onHudUpdate({
      phase: this.phase,
      score: this.score,
      highScore: this.highScore,
      stage: this.stage,
      stageName: this.stageName,
      isBossStage: isBossStageNumber(this.stage),
      lives: this.lives,
      combo: this.combo,
      maxCombo: this.maxCombo,
      ballsCount: this.balls.length,
      bricksBroken: this.bricksBroken,
      bossesDefeated: this.bossesDefeated,
      timers: { ...this.timers },
      boss:
        this.boss && this.boss.hp > 0
          ? {
              name: this.boss.name,
              hp: this.boss.hp,
              maxHp: this.boss.maxHp,
              phase: this.boss.phase,
            }
          : null,
      stageBanner: this.stageBanner,
    });
  }

  // ==================== RENDERER ====================
  private render(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // 1. Full-viewport deep obsidian backdrop
    ctx.fillStyle = '#060912';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Subtle radial arena ambient glow behind the playfield
    const cx = this.offsetX + (WORLD_WIDTH * this.scale) / 2;
    const cy = this.offsetY + (WORLD_HEIGHT * this.scale) / 2;
    const bgGrad = ctx.createRadialGradient(
      cx,
      cy * 0.85,
      40,
      cx,
      cy,
      Math.max(this.viewW, this.viewH) * 0.72
    );
    bgGrad.addColorStop(0, isBossStageNumber(this.stage) && this.phase === 'PLAYING' ? '#170B1E' : '#0B1326');
    bgGrad.addColorStop(1, '#050810');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // 2. Transform into logical playfield coordinates with decaying camera shake
    const shakeX = this.shakeIntensity > 0 ? (Math.random() - 0.5) * 2 * this.shakeIntensity : 0;
    const shakeY = this.shakeIntensity > 0 ? (Math.random() - 0.5) * 2 * this.shakeIntensity : 0;

    ctx.translate(this.offsetX + shakeX * this.scale, this.offsetY + shakeY * this.scale);
    ctx.scale(this.scale, this.scale);

    this.drawPlayfieldBackground(ctx);
    this.drawFloorShield(ctx);
    this.drawBricks(ctx);

    if (this.boss) {
      this.drawBoss(ctx, this.boss);
    }

    this.drawDrops(ctx);
    this.drawLasers(ctx);
    this.drawPaddle(ctx);
    this.drawBalls(ctx);
    this.drawShockwaves(ctx);
    this.drawParticles(ctx);
    this.drawCallouts(ctx);

    // Screen hit flash inside arena
    if (this.screenFlashAlpha > 0.005) {
      ctx.fillStyle = this.screenFlashColor;
      ctx.globalAlpha = this.screenFlashAlpha;
      ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
      ctx.globalAlpha = 1;
    }

    // Subtle dimming overlay during TITLE so SVG lockup has calm 40% contrast
    if (this.phase === 'TITLE') {
      const scrim = ctx.createRadialGradient(
        WORLD_WIDTH / 2,
        WORLD_HEIGHT * 0.48,
        80,
        WORLD_WIDTH / 2,
        WORLD_HEIGHT * 0.48,
        WORLD_WIDTH * 0.68
      );
      scrim.addColorStop(0, 'rgba(6, 9, 18, 0.72)');
      scrim.addColorStop(1, 'rgba(6, 9, 18, 0.48)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    }

    ctx.restore();
  }

  private drawPlayfieldBackground(ctx: CanvasRenderingContext2D): void {
    // Playfield base surface
    ctx.fillStyle = '#080D1A';
    ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    // Crisp subtle technical grid (high discipline, low visual noise)
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.045)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const step = 48;
    for (let x = step; x < WORLD_WIDTH; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, WORLD_HEIGHT);
    }
    for (let y = step; y < WORLD_HEIGHT; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(WORLD_WIDTH, y);
    }
    ctx.stroke();

    // Ambient starfield motes
    for (let i = 0; i < this.starfield.length; i++) {
      const s = this.starfield[i];
      ctx.fillStyle = `rgba(148, 163, 184, ${s.alpha})`;
      ctx.fillRect(s.x, s.y, s.size, s.size);
    }

    // Neon cabinet border rails (left, top, right — open bottom pit)
    const accent = isBossStageNumber(this.stage) && this.phase === 'PLAYING' ? '#F43F8E' : '#22D3EE';
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(4, WORLD_HEIGHT);
    ctx.lineTo(4, 4);
    ctx.lineTo(WORLD_WIDTH - 4, 4);
    ctx.lineTo(WORLD_WIDTH - 4, WORLD_HEIGHT);
    ctx.stroke();

    // Inner glowing accent rail
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.42;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(8, WORLD_HEIGHT - 4);
    ctx.lineTo(8, 8);
    ctx.lineTo(WORLD_WIDTH - 8, 8);
    ctx.lineTo(WORLD_WIDTH - 8, WORLD_HEIGHT - 4);
    ctx.stroke();
    ctx.restore();
  }

  private drawFloorShield(ctx: CanvasRenderingContext2D): void {
    if (this.timers.shieldCharges <= 0) return;

    const pulse = 0.72 + Math.sin(this.worldTime * 8) * 0.25;
    ctx.save();
    ctx.strokeStyle = '#A78BFA';
    ctx.shadowColor = '#A78BFA';
    ctx.shadowBlur = 14;
    ctx.lineWidth = 3;
    ctx.globalAlpha = pulse;
    ctx.beginPath();
    ctx.moveTo(12, SHIELD_Y);
    ctx.lineTo(WORLD_WIDTH - 12, SHIELD_Y);
    ctx.stroke();

    ctx.strokeStyle = '#EDE9FE';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(12, SHIELD_Y);
    ctx.lineTo(WORLD_WIDTH - 12, SHIELD_Y);
    ctx.stroke();
    ctx.restore();
  }

  private drawBricks(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < this.bricks.length; i++) {
      const b = this.bricks[i];
      const enterScale = b.spawnAnim > 0 ? Math.max(0.05, 1 - Math.min(1, b.spawnAnim) * 0.55) : 1;
      const alpha = b.spawnAnim > 0 ? Math.max(0, 1 - Math.min(1, b.spawnAnim) * 0.85) : 1;

      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(cx, cy);
      ctx.scale(enterScale, enterScale);

      const hw = b.w / 2;
      const hh = b.h / 2;
      const r = 4;

      // Subtle outer glow for special bricks
      if (b.kind === 'EXPLOSIVE' || b.kind === 'PRISM') {
        ctx.shadowColor = b.color;
        ctx.shadowBlur = 10 + Math.sin(this.worldTime * 7 + b.id) * 4;
      }

      // Fill body
      ctx.beginPath();
      ctx.roundRect(-hw, -hh, b.w, b.h, r);
      if (b.hitFlash > 0.15) {
        ctx.fillStyle = '#FFFFFF';
      } else if (b.kind === 'INDESTRUCTIBLE') {
        ctx.fillStyle = '#1E293B';
      } else if (b.kind === 'ARMORED') {
        ctx.fillStyle = '#334155';
      } else {
        ctx.fillStyle = b.color;
      }
      ctx.fill();

      // Inner dark glass bevel so neon bricks look architectural, not flat blobs
      if (b.hitFlash <= 0.15 && b.kind !== 'INDESTRUCTIBLE') {
        ctx.fillStyle = 'rgba(6, 9, 18, 0.42)';
        ctx.beginPath();
        ctx.roundRect(-hw + 2.5, -hh + 2.5, b.w - 5, b.h - 5, 2.5);
        ctx.fill();

        // Top specular highlight
        ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
        ctx.fillRect(-hw + 4, -hh + 2.5, b.w - 8, 2.2);
      }

      // Crisp outline
      ctx.shadowBlur = 0;
      ctx.strokeStyle = b.hitFlash > 0.15 ? '#FFFFFF' : b.color;
      ctx.lineWidth = b.kind === 'ARMORED' || b.kind === 'INDESTRUCTIBLE' ? 2 : 1.5;
      ctx.beginPath();
      ctx.roundRect(-hw, -hh, b.w, b.h, r);
      ctx.stroke();

      // Archetype interior glyphs (non-hue-only affordances!)
      if (b.kind === 'EXPLOSIVE') {
        // Pulsing diamond core
        ctx.fillStyle = '#FEF3C7';
        ctx.beginPath();
        ctx.moveTo(0, -6);
        ctx.lineTo(6, 0);
        ctx.lineTo(0, 6);
        ctx.lineTo(-6, 0);
        ctx.closePath();
        ctx.fill();
      } else if (b.kind === 'PRISM') {
        // Horizontal prism glint bars
        ctx.fillStyle = '#ECFDF5';
        ctx.fillRect(-10, -2, 20, 4);
      } else if (b.kind === 'ARMORED') {
        // HP pips & crack marks
        const pipSpacing = 8;
        const startX = -((b.maxHp - 1) * pipSpacing) / 2;
        for (let p = 0; p < b.maxHp; p++) {
          ctx.fillStyle = p < b.hp ? '#E2E8F0' : 'rgba(15, 23, 42, 0.8)';
          ctx.fillRect(startX + p * pipSpacing - 2, -2.5, 4, 5);
        }
        if (b.hp < b.maxHp) {
          ctx.strokeStyle = '#94A3B8';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(-hw + 8, -hh + 3);
          ctx.lineTo(-4, 2);
          ctx.lineTo(6, hh - 3);
          ctx.stroke();
        }
      } else if (b.kind === 'INDESTRUCTIBLE') {
        // Diagonal riveted steel pattern
        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-hw + 6, hh - 5);
        ctx.lineTo(-hw + 14, -hh + 5);
        ctx.moveTo(hw - 14, hh - 5);
        ctx.lineTo(hw - 6, -hh + 5);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  private drawBoss(ctx: CanvasRenderingContext2D, boss: BossEntity): void {
    // 1. Draw beam telegraph or active laser beam first (behind boss hull)
    if (boss.beam) {
      const beam = boss.beam;
      const halfW = beam.width / 2;
      ctx.save();
      if (!beam.firing) {
        const progress = Math.min(1, beam.timer / beam.windupDuration);
        const pulse = 0.25 + Math.sin(this.worldTime * 34) * 0.14;
        // Warning lane fill
        ctx.fillStyle = `rgba(244, 63, 142, ${0.08 + progress * 0.16})`;
        ctx.fillRect(beam.x - halfW, boss.y, beam.width, WORLD_HEIGHT - boss.y);

        // Converging telegraph lines
        const shrink = halfW * (1 - progress * 0.85);
        ctx.strokeStyle = `rgba(244, 63, 142, ${0.45 + pulse})`;
        ctx.setLineDash([8, 6]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(beam.x - halfW, boss.y);
        ctx.lineTo(beam.x - halfW, WORLD_HEIGHT);
        ctx.moveTo(beam.x + halfW, boss.y);
        ctx.lineTo(beam.x + halfW, WORLD_HEIGHT);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(beam.x - shrink, boss.y);
        ctx.lineTo(beam.x - shrink, WORLD_HEIGHT);
        ctx.moveTo(beam.x + shrink, boss.y);
        ctx.lineTo(beam.x + shrink, WORLD_HEIGHT);
        ctx.stroke();
      } else {
        // Active blazing beam!
        ctx.fillStyle = 'rgba(244, 63, 142, 0.36)';
        ctx.fillRect(beam.x - halfW, boss.y, beam.width, WORLD_HEIGHT - boss.y);
        ctx.fillStyle = '#F43F8E';
        ctx.fillRect(beam.x - halfW * 0.62, boss.y, beam.width * 0.62, WORLD_HEIGHT - boss.y);
        ctx.fillStyle = '#FFF1F2';
        ctx.fillRect(beam.x - halfW * 0.26, boss.y, beam.width * 0.26, WORLD_HEIGHT - boss.y);
      }
      ctx.restore();
    }

    // 2. Draw boss volley telegraph sightlines during windup
    if (boss.hp > 0 && boss.windupKind === 'VOLLEY' && boss.windupTimer > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(251, 146, 60, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 6]);
      const muzzleY = boss.y + boss.h / 2 + 6;
      if (boss.archetype === 'AEGIS_PRISM') {
        for (const offset of [-boss.w * 0.34, boss.w * 0.34]) {
          ctx.beginPath();
          ctx.moveTo(boss.x + offset, muzzleY);
          ctx.lineTo(this.paddle.x, this.paddle.y);
          ctx.stroke();
        }
      } else {
        ctx.beginPath();
        ctx.arc(boss.x, muzzleY, 12 + boss.windupTimer * 28, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. Draw boss chassis
    if (boss.hp > 0) {
      ctx.save();
      ctx.translate(boss.x, boss.y);
      const hw = boss.w / 2;
      const hh = boss.h / 2;

      const phaseColor =
        boss.phase === 3 ? '#FB7185' : boss.phase === 2 ? '#F59E0B' : '#F43F8E';

      ctx.shadowColor = phaseColor;
      ctx.shadowBlur = 18;

      // Distinct geometric silhouette per archetype
      ctx.beginPath();
      if (boss.archetype === 'AEGIS_PRISM') {
        ctx.moveTo(-hw + 22, -hh);
        ctx.lineTo(hw - 22, -hh);
        ctx.lineTo(hw, 0);
        ctx.lineTo(hw - 28, hh);
        ctx.lineTo(-hw + 28, hh);
        ctx.lineTo(-hw, 0);
        ctx.closePath();
      } else if (boss.archetype === 'VORTEX_HYDRA') {
        ctx.moveTo(-hw, -hh + 14);
        ctx.lineTo(-hw * 0.45, -hh);
        ctx.lineTo(hw * 0.45, -hh);
        ctx.lineTo(hw, -hh + 14);
        ctx.lineTo(hw - 16, hh);
        ctx.lineTo(hw * 0.35, hh - 10);
        ctx.lineTo(-hw * 0.35, hh - 10);
        ctx.lineTo(-hw + 16, hh);
        ctx.closePath();
      } else {
        // SINGULARITY CORE octagon
        const cut = 26;
        ctx.moveTo(-hw + cut, -hh);
        ctx.lineTo(hw - cut, -hh);
        ctx.lineTo(hw, -hh + cut);
        ctx.lineTo(hw, hh - cut);
        ctx.lineTo(hw - cut, hh);
        ctx.lineTo(-hw + cut, hh);
        ctx.lineTo(-hw, hh - cut);
        ctx.lineTo(-hw, -hh + cut);
        ctx.closePath();
      }

      ctx.fillStyle = boss.hitFlash > 0.2 ? '#FFFFFF' : '#131024';
      ctx.fill();
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = boss.hitFlash > 0.2 ? '#FFFFFF' : phaseColor;
      ctx.stroke();

      // Inner pulsing reactor core
      ctx.shadowBlur = 14;
      const coreR = 14 + Math.sin(this.worldTime * 9) * 3;
      ctx.beginPath();
      ctx.arc(0, 0, coreR, 0, Math.PI * 2);
      ctx.fillStyle = boss.hitFlash > 0.2 ? '#FFFFFF' : phaseColor;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(0, 0, coreR * 0.48, 0, Math.PI * 2);
      ctx.fillStyle = '#FFF1F2';
      ctx.fill();

      // Wing accent vents
      ctx.shadowBlur = 0;
      ctx.fillStyle = phaseColor;
      ctx.fillRect(-hw * 0.65, -4, 24, 8);
      ctx.fillRect(hw * 0.65 - 24, -4, 24, 8);

      ctx.restore();

      // 4. Draw orbiting shield bumpers
      for (const sh of boss.shields) {
        ctx.save();
        ctx.translate(sh.x, sh.y);
        ctx.shadowColor = '#38BDF8';
        ctx.shadowBlur = 12;
        ctx.fillStyle = '#0F172A';
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, sh.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#BAE6FD';
        ctx.beginPath();
        ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 5. Draw boss projectiles
    for (const p of boss.projectiles) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 12;
      if (p.kind === 'BOLT') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.roundRect(-4, -10, 8, 20, 4);
        ctx.fill();
        ctx.fillStyle = '#FFF7ED';
        ctx.fillRect(-1.5, -7, 3, 14);
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFF1F2';
        ctx.beginPath();
        ctx.arc(0, 0, p.radius * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawDrops(ctx: CanvasRenderingContext2D): void {
    for (const d of this.drops) {
      const meta = POWERUP_META[d.kind];
      const pulse = 1 + Math.sin(d.pulse) * 0.06;

      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.scale(pulse, pulse);
      ctx.shadowColor = meta.color;
      ctx.shadowBlur = 12;

      const hw = d.w / 2;
      const hh = d.h / 2;

      // Chamfered hexagon arcade capsule
      ctx.beginPath();
      ctx.moveTo(-hw + 6, -hh);
      ctx.lineTo(hw - 6, -hh);
      ctx.lineTo(hw, 0);
      ctx.lineTo(hw - 6, hh);
      ctx.lineTo(-hw + 6, hh);
      ctx.lineTo(-hw, 0);
      ctx.closePath();

      ctx.fillStyle = '#0B1222';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = meta.color;
      ctx.stroke();

      // Letter glyph (clear non-color-only affordance)
      ctx.shadowBlur = 0;
      ctx.fillStyle = meta.color;
      ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(meta.glyph, 0, 0.5);

      ctx.restore();
    }
  }

  private drawLasers(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    for (const bolt of this.lasers) {
      ctx.shadowColor = '#F59E0B';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#F59E0B';
      ctx.fillRect(bolt.x - bolt.w / 2, bolt.y, bolt.w, bolt.h);
      ctx.fillStyle = '#FEF3C7';
      ctx.fillRect(bolt.x - 1, bolt.y + 1, 2, bolt.h - 2);
    }
    ctx.restore();
  }

  private drawPaddle(ctx: CanvasRenderingContext2D): void {
    const p = this.paddle;
    // Blink subtly during invulnerability frames
    if (p.invulnTimer > 0 && Math.floor(p.invulnTimer * 16) % 2 === 0) {
      return;
    }

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(p.scaleX, p.scaleY);

    const hw = p.w / 2;
    const hh = p.h / 2;
    const laserActive = this.timers.laser > 0;
    const primary = p.hitFlash > 0.25 ? '#FFFFFF' : laserActive ? '#F59E0B' : '#22D3EE';

    // Twin laser emitter pods when active
    if (laserActive) {
      ctx.shadowColor = '#F59E0B';
      ctx.shadowBlur = 12;
      ctx.fillStyle = '#F59E0B';
      ctx.fillRect(-hw + 7, -hh - 8, 7, 10);
      ctx.fillRect(hw - 14, -hh - 8, 7, 10);
      ctx.fillStyle = '#FEF3C7';
      ctx.fillRect(-hw + 9, -hh - 10, 3, 5);
      ctx.fillRect(hw - 12, -hh - 10, 3, 5);
    }

    // Paddle hull
    ctx.shadowColor = primary;
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.roundRect(-hw, -hh, p.w, p.h, 7);
    ctx.fillStyle = '#0D172B';
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = primary;
    ctx.stroke();

    // Inner bright core bar
    ctx.shadowBlur = 0;
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.roundRect(-hw + 14, -2.5, p.w - 28, 5, 2.5);
    ctx.fill();

    // Specular edge ticks
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(-hw + 4, -hh + 3, 4, p.h - 6);
    ctx.fillRect(hw - 8, -hh + 3, 4, p.h - 6);

    ctx.restore();

    // Launch sightline if a ball is docked
    if (this.phase === 'PLAYING') {
      const docked = this.balls.find((b) => b.stuckToPaddle);
      if (docked) {
        const aimAngle = Math.max(-0.42, Math.min(0.42, this.paddle.vx / 1300));
        ctx.save();
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.45)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([5, 6]);
        ctx.beginPath();
        ctx.moveTo(docked.x, docked.y - docked.radius);
        ctx.lineTo(
          docked.x + Math.sin(aimAngle) * 115,
          docked.y - docked.radius - Math.cos(aimAngle) * 115
        );
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  private drawBalls(ctx: CanvasRenderingContext2D): void {
    for (const ball of this.balls) {
      const coreColor = ball.pierce ? '#F43F8E' : '#22D3EE';

      // Smooth motion trail
      for (let t = 0; t < ball.trail.length; t++) {
        const pt = ball.trail[t];
        const frac = (t + 1) / (ball.trail.length + 1);
        ctx.fillStyle = coreColor;
        ctx.globalAlpha = frac * 0.36;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, ball.radius * frac * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Glowing outer shell + hot white center
      ctx.save();
      ctx.shadowColor = coreColor;
      ctx.shadowBlur = ball.pierce ? 18 : 13;
      ctx.fillStyle = coreColor;
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.radius * 0.56, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawShockwaves(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    for (const s of this.shockwaves) {
      const alpha = Math.max(0, s.life / s.maxLife);
      ctx.strokeStyle = s.color;
      ctx.globalAlpha = alpha * 0.85;
      ctx.lineWidth = s.lineWidth * alpha;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      if (p.shape === 'spark') {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.4 + alpha * 0.6), 0, Math.PI * 2);
        ctx.fill();
      } else {
        const s = p.size * (0.45 + alpha * 0.55);
        ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
      }
    }
    ctx.restore();
  }

  private drawCallouts(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const c of this.callouts) {
      const alpha = Math.min(1, (c.life / c.maxLife) * 1.6);
      ctx.globalAlpha = alpha;
      ctx.font = `700 ${Math.round(14 * c.scale)}px "Chakra Petch", sans-serif`;
      ctx.fillStyle = '#060912';
      ctx.fillText(c.text, c.x + 1.5, c.y + 1.5);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, c.x, c.y);
    }
    ctx.restore();
  }
}
