export type GamePhase = 'TITLE' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export type BrickKind = 'STANDARD' | 'ARMORED' | 'EXPLOSIVE' | 'PRISM' | 'INDESTRUCTIBLE';

export type PowerUpKind = 'MULTIBALL' | 'LASER' | 'WIDE' | 'PIERCE' | 'SHIELD' | 'LIFE';

export interface Brick {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  kind: BrickKind;
  color: string;
  glow: string;
  points: number;
  hitFlash: number;
  spawnAnim: number;
}

export interface BallTrailPoint {
  x: number;
  y: number;
}

export interface Ball {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  speed: number;
  stuckToPaddle: boolean;
  stuckOffset: number;
  pierce: boolean;
  trail: BallTrailPoint[];
}

export interface Paddle {
  x: number;
  y: number;
  w: number;
  baseW: number;
  h: number;
  vx: number;
  targetX: number | null;
  scaleX: number;
  scaleY: number;
  laserCooldown: number;
  hitFlash: number;
  invulnTimer: number;
}

export interface LaserBolt {
  x: number;
  y: number;
  vy: number;
  w: number;
  h: number;
  active: boolean;
}

export interface PowerUpDrop {
  id: number;
  x: number;
  y: number;
  vy: number;
  w: number;
  h: number;
  kind: PowerUpKind;
  pulse: number;
}

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  drag: number;
  shape: 'square' | 'spark' | 'ring';
}

export interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  lineWidth: number;
}

export interface FloatingCallout {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export type BossArchetype = 'AEGIS_PRISM' | 'VORTEX_HYDRA' | 'SINGULARITY_CORE';

export interface BossProjectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  kind: 'BOLT' | 'ORB';
}

export interface BossBeamTelegraph {
  x: number;
  width: number;
  timer: number;
  windupDuration: number;
  fireDuration: number;
  firing: boolean;
}

export interface BossShieldOrb {
  angle: number;
  orbitRx: number;
  orbitRy: number;
  radius: number;
  x: number;
  y: number;
}

export interface BossEntity {
  archetype: BossArchetype;
  name: string;
  tier: number;
  x: number;
  y: number;
  baseY: number;
  w: number;
  h: number;
  vx: number;
  hp: number;
  maxHp: number;
  phase: 1 | 2 | 3;
  hitFlash: number;
  time: number;
  attackCooldown: number;
  windupTimer: number;
  windupKind: 'NONE' | 'VOLLEY' | 'BEAM' | 'SUMMON';
  nextMilestoneHp: number;
  shields: BossShieldOrb[];
  projectiles: BossProjectile[];
  beam: BossBeamTelegraph | null;
  defeatedTimer: number;
}

export interface ActivePowerUpTimers {
  laser: number;
  wide: number;
  pierce: number;
  shieldCharges: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  score: number;
  highScore: number;
  stage: number;
  stageName: string;
  isBossStage: boolean;
  lives: number;
  combo: number;
  maxCombo: number;
  ballsCount: number;
  bricksBroken: number;
  bossesDefeated: number;
  timers: ActivePowerUpTimers;
  boss: {
    name: string;
    hp: number;
    maxHp: number;
    phase: 1 | 2 | 3;
  } | null;
  stageBanner: {
    title: string;
    subtitle: string;
    isBoss: boolean;
  } | null;
}

export interface LeaderboardEntry {
  id: string;
  initials: string;
  score: number;
  stage: number;
  bossesDefeated: number;
  maxCombo: number;
  date: string;
}

export interface PowerUpMeta {
  kind: PowerUpKind;
  glyph: string;
  label: string;
  color: string;
  glow: string;
}

export const POWERUP_META: Record<PowerUpKind, PowerUpMeta> = {
  MULTIBALL: {
    kind: 'MULTIBALL',
    glyph: 'M',
    label: 'Multi-Ball',
    color: '#34D399',
    glow: 'rgba(52, 211, 153, 0.55)',
  },
  LASER: {
    kind: 'LASER',
    glyph: 'L',
    label: 'Twin Lasers',
    color: '#F59E0B',
    glow: 'rgba(245, 158, 11, 0.55)',
  },
  WIDE: {
    kind: 'WIDE',
    glyph: 'W',
    label: 'Wide Paddle',
    color: '#22D3EE',
    glow: 'rgba(34, 211, 238, 0.55)',
  },
  PIERCE: {
    kind: 'PIERCE',
    glyph: 'P',
    label: 'Plasma Pierce',
    color: '#F43F8E',
    glow: 'rgba(244, 63, 142, 0.55)',
  },
  SHIELD: {
    kind: 'SHIELD',
    glyph: 'S',
    label: 'Floor Shield',
    color: '#A78BFA',
    glow: 'rgba(167, 139, 250, 0.55)',
  },
  LIFE: {
    kind: 'LIFE',
    glyph: '+1',
    label: 'Extra Life',
    color: '#F8FAFC',
    glow: 'rgba(248, 250, 252, 0.6)',
  },
};
