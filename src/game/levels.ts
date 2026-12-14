import { BossArchetype, BossEntity, Brick, BrickKind } from './types';

export const WORLD_WIDTH = 960;
export const WORLD_HEIGHT = 720;

export interface StageBlueprint {
  stage: number;
  name: string;
  isBoss: boolean;
  bricks: Brick[];
  boss: BossEntity | null;
}

const NEON_ROWS = [
  { color: '#F43F8E', glow: 'rgba(244, 63, 142, 0.55)', points: 160 }, // Magenta
  { color: '#FB923C', glow: 'rgba(251, 146, 60, 0.55)', points: 140 }, // Solar Orange
  { color: '#FACC15', glow: 'rgba(250, 204, 21, 0.55)', points: 120 }, // Amber Gold
  { color: '#34D399', glow: 'rgba(52, 211, 153, 0.55)', points: 110 }, // Emerald
  { color: '#22D3EE', glow: 'rgba(34, 211, 238, 0.55)', points: 100 }, // Electric Cyan
  { color: '#818CF8', glow: 'rgba(129, 140, 248, 0.55)', points: 100 }, // Indigo
];

/**
 * Pattern legend (12 columns):
 * '.' = empty
 * '1' = standard neon brick (row palette)
 * 'A' = armored brick (2-3 HP)
 * 'E' = explosive neon charge (3x3 blast)
 * 'P' = prism bonus brick (guaranteed power-up)
 * 'X' = indestructible steel bumper
 */
const STAGE_TEMPLATES: { name: string; grid: string[] }[] = [
  {
    name: 'Neon Cascade',
    grid: [
      '..111PP111..',
      '.1111111111.',
      '111E1111E111',
      '.111A11A111.',
      '..11111111..',
    ],
  },
  {
    name: 'Prism Chevron',
    grid: [
      '111..PP..111',
      '.11A1111A11.',
      '..11E11E11..',
      '.1111AA1111.',
      '11P111111P11',
      '..11111111..',
    ],
  },
  {
    name: 'Twin Reactors',
    grid: [
      '.AAA....AAA.',
      'A1E1A..A1E1A',
      'A1P1A..A1P1A',
      'A111A11A111A',
      '.1111EE1111.',
      '..11111111..',
    ],
  },
  {
    name: 'Citadel Gates',
    grid: [
      '11A11PP11A11',
      '1A1E1AA1E1A1',
      '111111111111',
      'X.A11EE11A.X',
      '..11P11P11..',
      '.1111111111.',
    ],
  },
  // Stage 6 (after Boss 1)
  {
    name: 'Diamond Matrix',
    grid: [
      '....1PP1....',
      '...1A11A1...',
      '..1A1EE1A1..',
      '.1111AA1111.',
      '..1P1111P1..',
      '...11A111...',
      '....1111....',
    ],
  },
  // Stage 7
  {
    name: 'Volt Corridor',
    grid: [
      'A11A1PP1A11A',
      '1E111AA111E1',
      '111X1111X111',
      '1P111EE111P1',
      'A1111AA1111A',
      '..11111111..',
    ],
  },
  // Stage 8
  {
    name: 'Shockwave Grid',
    grid: [
      'AA11E11E11AA',
      '1P1A1111A1P1',
      '11E11PP11E11',
      '1A111AA111A1',
      '111X1EE1X111',
      '.1111111111.',
    ],
  },
  // Stage 9
  {
    name: 'Obsidian Vault',
    grid: [
      'AAAP1AA1PAAA',
      'A1E111111E1A',
      'A11A1PP1A11A',
      'X.11E11E11.X',
      '.A111AA111A.',
      '..11P11P11..',
    ],
  },
  // Stage 11
  {
    name: 'Hyperion Rings',
    grid: [
      '.AA11PP11AA.',
      'A11E1AA1E11A',
      '11A111111A11',
      '1P1X1EE1X1P1',
      'A1111AA1111A',
      '.11E1111E11.',
      '..11111111..',
    ],
  },
  // Stage 12
  {
    name: 'Plasma Bastion',
    grid: [
      'AAA1EPPE1AAA',
      'A111AAAA111A',
      '11E111111E11',
      'X1A1P11P1A1X',
      '.1111EE1111.',
      '..A111111A..',
    ],
  },
  // Stage 13
  {
    name: 'Ion Spire',
    grid: [
      '...AAPAA....',
      '..A11E11A...',
      '.A1P1AA1P1A.',
      'A111E11E111A',
      '11X11PP11X11',
      '111A1111A111',
      '.1111111111.',
    ],
  },
  // Stage 14
  {
    name: 'Singularity Approach',
    grid: [
      'A1A1EPPE1A1A',
      '1P1AA11AA1P1',
      'A1E11AA11E1A',
      'X11A1PP1A11X',
      '.A11E11E11A.',
      '..111AA111..',
    ],
  },
];

let nextBrickId = 1;

export function allocateBrickId(): number {
  return nextBrickId++;
}

export function isBossStageNumber(stage: number): boolean {
  return stage > 0 && stage % 5 === 0;
}

export function createBossForStage(stage: number): BossEntity {
  const tier = Math.max(1, Math.floor(stage / 5));
  const cycle = (tier - 1) % 3;
  const archetypes: { archetype: BossArchetype; name: string; w: number; h: number }[] = [
    { archetype: 'AEGIS_PRISM', name: 'AEGIS PRISM', w: 196, h: 66 },
    { archetype: 'VORTEX_HYDRA', name: 'VORTEX HYDRA', w: 224, h: 72 },
    { archetype: 'SINGULARITY_CORE', name: 'SINGULARITY CORE', w: 184, h: 86 },
  ];

  const spec = archetypes[cycle];
  const maxHp = 28 + (tier - 1) * 14;
  const shieldCount = cycle === 0 ? 2 : cycle === 1 ? 2 : 3;
  const shields = Array.from({ length: shieldCount }, (_, idx) => {
    const angle = (idx / shieldCount) * Math.PI * 2;
    return {
      angle,
      orbitRx: spec.w * 0.64,
      orbitRy: spec.h * 0.78,
      radius: 13,
      x: WORLD_WIDTH / 2 + Math.cos(angle) * spec.w * 0.64,
      y: 158 + Math.sin(angle) * spec.h * 0.78,
    };
  });

  return {
    archetype: spec.archetype,
    name: tier > 3 ? `${spec.name} MK-${tier}` : spec.name,
    tier,
    x: WORLD_WIDTH / 2,
    y: 162,
    baseY: 162,
    w: spec.w,
    h: spec.h,
    vx: 155 + (tier - 1) * 26,
    hp: maxHp,
    maxHp,
    phase: 1,
    hitFlash: 0,
    time: 0,
    attackCooldown: 1.9,
    windupTimer: 0,
    windupKind: 'NONE',
    nextMilestoneHp: Math.floor(maxHp * 0.8),
    shields,
    projectiles: [],
    beam: null,
    defeatedTimer: 0,
  };
}

export function createBossMinionRow(stage: number, y: number): Brick[] {
  const cols = 8;
  const marginX = 112;
  const gap = 10;
  const totalW = WORLD_WIDTH - marginX * 2;
  const brickW = (totalW - gap * (cols - 1)) / cols;
  const brickH = 22;
  const bricks: Brick[] = [];

  for (let c = 0; c < cols; c++) {
    const isPrism = c === 1 || c === cols - 2;
    const isExplosive = c === 3 || c === 4;
    const kind: BrickKind = isPrism ? 'PRISM' : isExplosive ? 'EXPLOSIVE' : 'STANDARD';
    bricks.push({
      id: allocateBrickId(),
      x: marginX + c * (brickW + gap),
      y,
      w: brickW,
      h: brickH,
      hp: 1,
      maxHp: 1,
      kind,
      color: isPrism ? '#34D399' : isExplosive ? '#F59E0B' : '#22D3EE',
      glow: isPrism
        ? 'rgba(52, 211, 153, 0.55)'
        : isExplosive
        ? 'rgba(245, 158, 11, 0.55)'
        : 'rgba(34, 211, 238, 0.5)',
      points: 120 + stage * 10,
      hitFlash: 0,
      spawnAnim: 1,
    });
  }

  return bricks;
}

export function buildStage(stage: number): StageBlueprint {
  if (isBossStageNumber(stage)) {
    const boss = createBossForStage(stage);
    // Give the boss an initial thin vanguard of 6 energy cells + 2 prism power-up cells
    const vanguard: Brick[] = [];
    const cols = 8;
    const marginX = 120;
    const gap = 12;
    const totalW = WORLD_WIDTH - marginX * 2;
    const brickW = (totalW - gap * (cols - 1)) / cols;
    const brickH = 22;
    const rowY = 266;

    for (let c = 0; c < cols; c++) {
      if (c === 3 || c === 4) continue; // Clear central lane directly to boss core
      const isPrism = c === 2 || c === 5;
      const isArmored = c === 0 || c === 7;
      vanguard.push({
        id: allocateBrickId(),
        x: marginX + c * (brickW + gap),
        y: rowY,
        w: brickW,
        h: brickH,
        hp: isArmored ? 2 : 1,
        maxHp: isArmored ? 2 : 1,
        kind: isPrism ? 'PRISM' : isArmored ? 'ARMORED' : 'STANDARD',
        color: isPrism ? '#34D399' : isArmored ? '#94A3B8' : '#F43F8E',
        glow: isPrism
          ? 'rgba(52, 211, 153, 0.6)'
          : isArmored
          ? 'rgba(148, 163, 184, 0.4)'
          : 'rgba(244, 63, 142, 0.5)',
        points: isPrism ? 220 : 150,
        hitFlash: 0,
        spawnAnim: 1,
      });
    }

    return {
      stage,
      name: boss.name,
      isBoss: true,
      bricks: vanguard,
      boss,
    };
  }

  // Non-boss stage index (skipping multiples of 5)
  const nonBossIndex = stage - 1 - Math.floor((stage - 1) / 5);
  const template = STAGE_TEMPLATES[nonBossIndex % STAGE_TEMPLATES.length];
  const loopTier = Math.floor(nonBossIndex / STAGE_TEMPLATES.length);

  const cols = 12;
  const marginX = 56;
  const topY = 92;
  const gapX = 8;
  const gapY = 9;
  const brickW = (WORLD_WIDTH - marginX * 2 - gapX * (cols - 1)) / cols;
  const brickH = 26;

  const bricks: Brick[] = [];

  template.grid.forEach((rowStr, r) => {
    const rowStyle = NEON_ROWS[r % NEON_ROWS.length];
    for (let c = 0; c < Math.min(cols, rowStr.length); c++) {
      const ch = rowStr[c];
      if (ch === '.') continue;

      let kind: BrickKind = 'STANDARD';
      let hp = 1;
      let color = rowStyle.color;
      let glow = rowStyle.glow;
      let points = rowStyle.points + stage * 10;

      if (ch === 'A') {
        kind = 'ARMORED';
        hp = Math.min(4, 2 + Math.floor((stage - 1) / 6) + loopTier);
        color = '#CBD5E1';
        glow = 'rgba(203, 213, 225, 0.45)';
        points = 220 + stage * 15;
      } else if (ch === 'E') {
        kind = 'EXPLOSIVE';
        hp = 1;
        color = '#F59E0B';
        glow = 'rgba(245, 158, 11, 0.65)';
        points = 200 + stage * 15;
      } else if (ch === 'P') {
        kind = 'PRISM';
        hp = 1;
        color = '#34D399';
        glow = 'rgba(52, 211, 153, 0.65)';
        points = 260 + stage * 20;
      } else if (ch === 'X') {
        kind = 'INDESTRUCTIBLE';
        hp = 999;
        color = '#475569';
        glow = 'rgba(100, 116, 139, 0.35)';
        points = 0;
      } else if (loopTier > 0 && r === 0) {
        kind = 'ARMORED';
        hp = 2;
      }

      bricks.push({
        id: allocateBrickId(),
        x: marginX + c * (brickW + gapX),
        y: topY + r * (brickH + gapY),
        w: brickW,
        h: brickH,
        hp,
        maxHp: hp,
        kind,
        color,
        glow,
        points,
        hitFlash: 0,
        spawnAnim: 1 + r * 0.14 + c * 0.03,
      });
    }
  });

  return {
    stage,
    name: loopTier > 0 ? `${template.name} +${loopTier}` : template.name,
    isBoss: false,
    bricks,
    boss: null,
  };
}
