import type {
  BossChapterDef,
  DevConfig,
  DifficultyDef,
  FeelConfig,
  GameSettings,
  HeroDef,
  ItemDef,
  LevelUpOption,
  PlayerStats,
  ShakeConfig,
  WeaponDef,
  WeaponId,
  WeaponTag
} from '../types/game';

/** 16:9 横屏逻辑分辨率 */
export const GAME_WIDTH = 1280;
export const GAME_HEIGHT = 720;

/** 战斗场地参考尺寸（用于初始 HUD 与默认视口） */
export const ARENA_RECT = {
  x: 18,
  y: 18,
  w: 1244,
  h: 684
} as const;

/** 圆形作战区安全半径与毒圈参数（地图范围 +20%） */
export const WORLD_SAFE_HALF_W = 2160;
export const WORLD_SAFE_HALF_H = 1440;
export const WORLD_POISON_RADIUS = 1800;
export const WORLD_WARN_BAND = 260;
export const MAX_ENEMIES_HARD_CAP = 320;
export const MAX_ENEMIES_ENDLESS_CAP = 480;

export function getHardEnemyCap(wave: number): number {
  if (wave <= 20) return MAX_ENEMIES_HARD_CAP;
  return Math.min(MAX_ENEMIES_ENDLESS_CAP, MAX_ENEMIES_HARD_CAP + (wave - 20) * 20);
}

export const MAX_DT = 0.05;
export const MAX_WAVE = 20;
export const MAX_WEAPONS = 6;

export const MAX_WEAPON_TIER = 10 as const;
export const TIER_NAMES = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'] as const;
export const TIER_MULT = [0, 1.0, 1.28, 1.64, 2.1, 2.68, 3.45, 4.4, 5.65, 7.25, 9.2] as const;
export const TIER_COLORS = [0x52525b, 0x9ca3af, 0x4ade80, 0x38bdf8, 0xa855f7, 0xfbbf24, 0xf87171, 0x2dd4bf, 0xf472b6, 0xfb923c, 0xf8fafc] as const;
export const TIER_HEX = ['#71717a', '#9ca3af', '#4ade80', '#38bdf8', '#a855f7', '#fbbf24', '#f87171', '#2dd4bf', '#f472b6', '#fb923c', '#f8fafc'] as const;
export const TIER_LABELS = ['', '普通', '精良', '稀有', '史诗', '传说', '神话', '圣物', '星耀', '霸主', '至尊'] as const;

/** 方案 A：Brotato 布局骨架 + DRG:S 锐利暗黑皮肤 */
export const UI_THEME = {
  font: '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", system-ui, sans-serif',
  bgDeep: 0x111214,
  bgArena: 0x18191c,
  bgGrid: 0x24262b,
  panel: 0x0d0e10,
  panelInner: 0x060708,
  panelElevated: 0x17191d,
  border: 0x2d3038,
  borderStrong: 0x4b505c,
  borderDark: 0x000000,
  accentOrange: 0xf59e0b,
  accentOrangeHex: '#fbbf24',
  accentYellow: 0xfbbf24,
  accentYellowHex: '#fde047',
  accentCyan: 0x38bdf8,
  accentCyanHex: '#38bdf8',
  accentPurple: 0xa855f7,
  accentPurpleHex: '#c084fc',
  accentRed: 0xef4444,
  accentRedHex: '#f87171',
  accentGreen: 0x22c55e,
  accentGreenHex: '#4ade80',
  textPrimary: '#f4f4f5',
  textSecondary: '#a1a1aa',
  textMuted: '#63666f',
  textDark: '#09090b',
  backdrop: 0x050607
} as const;

export const SETTINGS_KEY = 'hero_attack_v2_settings';
export const BEST_WAVE_KEY = 'hero_attack_v2_best_wave';

export const DEFAULT_SETTINGS: GameSettings = {
  muted: false,
  volume: 0.9,
  shakeScale: 1.0,
  highQuality: false,
  showJoystick: true
};

/** 角色池（当前已定稿 2 位默认解锁英雄：科技天才 / 元素法师 · 伊迪斯） */
export const HERO_POOL: HeroDef[] = [
  {
    id: 'tech_genius',
    name: '科技天才',
    subtitle: 'MK-IV 装甲单元',
    unlocked: true,
    tags: ['科技', '护盾', '平衡'],
    perks: ['科技/无人机 +10% 攻速', '护盾快速充能（3.5/秒）', '护盾碎裂期间承伤 +15%'],
    desc: '高射速模块化装甲豆子，护盾充能快且适配浮游武器与科技流派；但护盾破裂后需要迅速拉扯规避伤害。',
    accentHex: '#f97316',
    startWeapon: 'repulsor',
    shopTags: ['科技', '穿透'],
    stats: {
      hp: 65,
      maxHp: 65,
      shield: 20,
      maxShield: 20,
      baseSpeed: 255,
      speedPct: 0,
      dmgPct: 0,
      atkSpd: 25,
      crit: 5,
      armor: 0,
      dodge: 0,
      lifesteal: 0,
      pickup: 105,
      harvesting: 0,
      luck: 0
    },
    passiveName: '快速充能',
    passiveDesc: '护盾延迟缩短至 2.6 秒、每秒恢复 3.5 点，且「科技」标签与无人机额外 +10% 攻速。',
    weaknessName: '护盾依赖',
    weaknessDesc: '护盾归零期间承受伤害提高 15%，适合靠走位保盾输出。',
    buildHint: '浮游无人机 / 掌心激光炮 / 聚焦镭射仪',
    colors: { body: 0xff4757, boot: 0xd93848, visor: 0xffcb47 }
  },
  {
    id: 'edis',
    name: '元素法师 · 伊迪斯',
    subtitle: '掌控四大元素的全能法师',
    unlocked: true,
    tags: ['法师', '元素', '范围伤害'],
    perks: ['四元素共鸣爆发', '主动技：元素大轮盘', '高伤害/攻速/暴击 · 低血低甲'],
    desc: '掌控四大元素、通过元素共鸣引发连锁爆发的全能法师。可手动切换主元素（Q），主动开启元素大轮盘（E）触发连续轮转爆发。',
    accentHex: '#c084fc',
    isMage: true,
    startWeapon: 'arc',
    shopTags: ['雷电', '极寒', '爆破'],
    stats: {
      hp: 55,
      maxHp: 55,
      shield: 20,
      maxShield: 20,
      baseSpeed: 250,
      speedPct: 0,
      dmgPct: 20,
      atkSpd: 35,
      crit: 15,
      armor: -1,
      dodge: 3,
      lifesteal: 0,
      pickup: 110,
      harvesting: 5,
      luck: 12
    },
    passiveName: '元素共鸣',
    passiveDesc: '攻击积累当前元素共鸣（按 Q 切换火/冰/雷/土），满 100 自动爆发：火灼烧、冰减速、雷连锁、土震荡；电弧法杖积攒更快，雷暴法杖雷伤提高。',
    activeSkillName: '元素大轮盘',
    activeSkillDesc: '按 E 召唤四元素轮盘（持续 6s / 冷却 18s），每 1.5s 自动切换元素并释放冲击，期间共鸣加速 80%；结束时按共鸣最高的元素释放强化法阵爆发。',
    weaknessName: '脆皮施法者',
    weaknessDesc: '生命较低（55）、护甲 -1、缺乏近战防御，需要持续攻击积累共鸣。',
    buildHint: '电弧法杖 / 雷暴法杖 / 极寒脉冲枪',
    colors: { body: 0x3b2f6e, boot: 0xcbd5e1, visor: 0xf8fafc }
  }
];

/** 5 档难度配置（当前游戏手感 = 宝宝难度 1.0x，其余难度向上递增） */
export const DIFFICULTY_POOL: DifficultyDef[] = [
  {
    id: 'baby',
    name: '宝宝难度',
    desc: '当前版本的轻松数值，适合熟悉操作与武器搭配。',
    colorHex: '#4ade80',
    borderColor: 0x22c55e,
    note: '当前数值 · 1.0×',
    hpMult: 1.0,
    dmgMult: 1.0,
    speedMult: 1.0,
    spawnMult: 1.0,
    bossCdMult: 1.0
  },
  {
    id: 'easy',
    name: '简单',
    desc: '略微提升怪物血量与压迫感（1.2× 血量）。',
    colorHex: '#38bdf8',
    borderColor: 0x38bdf8,
    hpMult: 1.2,
    dmgMult: 1.1,
    speedMult: 1.04,
    spawnMult: 1.08,
    bossCdMult: 0.92
  },
  {
    id: 'normal',
    name: '普通',
    desc: '标准 20 波闯关体验，需要合理搭配羁绊（1.45× 血量）。',
    colorHex: '#fbbf24',
    borderColor: 0xfbbf24,
    hpMult: 1.45,
    dmgMult: 1.25,
    speedMult: 1.08,
    spawnMult: 1.18,
    bossCdMult: 0.85
  },
  {
    id: 'hard',
    name: '困难',
    desc: '高频弹幕与强力 Boss，考验走位与合成节奏（1.8× 血量）。',
    colorHex: '#fb923c',
    borderColor: 0xf97316,
    hpMult: 1.8,
    dmgMult: 1.45,
    speedMult: 1.12,
    spawnMult: 1.3,
    bossCdMult: 0.78
  },
  {
    id: 'hell',
    name: '地狱',
    desc: '极限高压试炼，仅推荐高阶玩家挑战（2.3× 血量）。',
    colorHex: '#f87171',
    borderColor: 0xef4444,
    hpMult: 2.3,
    dmgMult: 1.75,
    speedMult: 1.16,
    spawnMult: 1.42,
    bossCdMult: 0.7
  }
];

export function getDifficultyDef(id?: string): DifficultyDef {
  return DIFFICULTY_POOL.find(d => d.id === id) ?? DIFFICULTY_POOL[0];
}

/** Boss 章节卡片（每张卡片对应 20 个关卡：第 10 关为继承型小 Boss，第 20 关为最终 Boss） */
export const BOSS_CHAPTERS: BossChapterDef[] = [
  {
    id: 'ultron',
    name: '超级奥创丸',
    subtitle: '第 1 章 · 机械防线',
    midBossName: '奥创雏形',
    finalBossName: '超级奥创丸',
    color: 0xf59e0b,
    hexColor: '#fbbf24',
    tags: ['机械', '弹幕'],
    desc: '第 10 关迎战继承部分能力的奥创雏形，第 20 关决战完全体超级奥创丸。',
    unlocked: true
  },
  {
    id: 'tesla',
    name: '雷霆泰坦',
    subtitle: '第 2 章 · 高压核心',
    midBossName: '脉冲哨兵',
    finalBossName: '雷霆泰坦',
    color: 0x38bdf8,
    hexColor: '#38bdf8',
    tags: ['雷电', '连锁'],
    desc: '第 10 关遭遇脉冲哨兵，第 20 关挑战掌控雷暴矩阵的雷霆泰坦。',
    unlocked: false
  },
  {
    id: 'prism',
    name: '棱镜裁决者',
    subtitle: '第 3 章 · 折射矩阵',
    midBossName: '折射核心',
    finalBossName: '棱镜裁决者',
    color: 0xa855f7,
    hexColor: '#c084fc',
    tags: ['激光', '分裂'],
    desc: '第 10 关击破折射核心，第 20 关面对多角度光束压制的棱镜裁决者。',
    unlocked: false
  },
  {
    id: 'obsidian',
    name: '黑曜巨像',
    subtitle: '第 4 章 · 重装熔炉',
    midBossName: '碎甲卫士',
    finalBossName: '黑曜巨像',
    color: 0xef4444,
    hexColor: '#f87171',
    tags: ['重甲', '冲击'],
    desc: '第 10 关阻截碎甲卫士，第 20 关迎战超高护甲的黑曜巨像。',
    unlocked: false
  }
];

/** 开发者默认配置 */
export const DEV_DEFAULT: DevConfig = {
  enemyHpMult: 1.0,
  bossHpMult: 1.0
};

/** 用户已调定的干脆档屏幕震动默认参数 */
export const SHAKE_DEFAULT: ShakeConfig = {
  shakeMultiplier: 1.1,
  maxShake: 4,
  decayPerSec: 80,
  hit: 1.1,
  crit: 1.7,
  kill: 1.4,
  boom: 2.8,
  hurt: 3.2,
  bossKill: 4.8
};

/** 集中管理打击感（Game Feel）参数 */
export const FEEL_CONFIG: FeelConfig = {
  hitStop: {
    enabled: true,
    hitMs: 40,
    critMs: 40,
    killMs: 48,
    bossKillMs: 90,
    cooldownMs: 85
  },
  knockback: {
    bullet: 195,
    melee: 350,
    arc: 120,
    splash: 270,
    easeDecay: 0.008,
    tankResist: 0.35,
    bossResist: 0.08
  },
  visual: {
    enemyFlashSec: 0.11,
    playerFlashSec: 0.16,
    squashScale: 0.28,
    squashDecay: 3.8
  },
  particles: {
    hitCount: 7,
    critCount: 12,
    killCount: 14,
    boomCount: 22,
    bossKillCount: 36,
    hitSpeed: 210,
    boomSpeed: 270
  },
  audio: {
    masterVol: 0.9,
    hitNoiseDur: 0.045,
    hitFilterFreq: 1850,
    hitToneStart: 290,
    hitToneEnd: 74,
    boomNoiseDur: 0.25,
    boomFilterFreq: 540,
    boomToneStart: 150,
    boomToneEnd: 34
  }
};

/** Phase 1 核心战斗重做配置（集中管理所有流派、机制怪与性能护栏） */
export const PHASE1_CONFIG = {
  /** 雷电连锁流 */
  arc: {
    shockDuration: 3.2,
    shockLightningMult: 1.25,
    shockOtherMult: 1.12,
    shieldBreakerMult: 1.4,
    maxChainJumps: 10,
    baseChainRange: 225,
    tier7ChainRange: 265,
    deathChainTier: 4,
    deathChainTargets: 2,
    deathChainRadius: 170,
    deathChainDmgRatio: 0.72
  },
  /** 爆破清屏流 & 任务 D 连锁引爆 */
  blast: {
    shredDuration: 4.0,
    shredTier3Mult: 1.22,
    shredTier7Mult: 1.35,
    clusterTier: 7,
    killBlastChance: 0.36,
    killBlastRadius: 102,
    killBlastDmgRatio: 0.58,
    killBlastMaxDepth: 1,
    killBlastMaxPerSec: 16,
    maxExplosionDmgCap: 2200
  },
  /** 无人机召唤流 */
  drone: {
    targetScanInterval: 0.12,
    executeTier: 3,
    executeHpRatioT3: 0.30,
    executeMultT3: 1.38,
    executeHpRatioT7: 0.38,
    executeMultT7: 1.60,
    overdriveTier: 4,
    overdriveDuration: 2.5,
    overdriveAtkMult: 1.40
  },
  /** 掌心激光炮 / 脉冲护盾质变 */
  repulsor: {
    pierceSplashTier: 3,
    pierceSplashRadius: 52,
    pierceSplashRatio: 0.45,
    dualShotTier: 7
  },
  baton: {
    passivePulseTier: 3,
    passivePulseCd: 2.6,
    passivePulseCdT7: 1.9
  },
  /** 机制怪：自爆电容怪 */
  bomber: {
    minWave: 4,
    triggerDist: 76,
    fuseDuration: 0.45,
    deathFuseDuration: 0.40,
    blastRadius: 108,
    playerDmgMult: 1.55,
    enemyFriendlyBase: 36,
    enemyFriendlyHpRatio: 1.25
  },
  /** 机制怪：护盾支援怪 */
  shielder: {
    minWave: 5,
    auraRadius: 160,
    nonLightningDmgMult: 0.65,
    scanInterval: 0.2
  },
  /** 性能护栏（W16+ / W25+ 高密度连锁与联机优化） */
  caps: {
    maxParticles: 180,
    maxLightnings: 36,
    maxBeams: 24,
    maxSlashes: 24,
    maxKillRings: 24,
    maxFloatTexts: 32,
    maxNewFloatTextsPerFrame: 4
  }
} as const;

export const INITIAL_PLAYER_STATS: PlayerStats = {
  hp: 65,
  maxHp: 65,
  shield: 20,
  maxShield: 20,
  baseSpeed: 255,
  speedPct: 0,
  dmgPct: 0,
  atkSpd: 25,
  crit: 5,
  armor: 0,
  dodge: 0,
  lifesteal: 0,
  pickup: 105,
  harvesting: 0,
  luck: 0
};

export const TAG_INFO: Record<WeaponTag, { color: string; bonus: string }> = {
  '科技': { color: '#22d3ee', bonus: '攻速' },
  '雷电': { color: '#facc15', bonus: '弹跳与破盾' },
  '震荡': { color: '#fb923c', bonus: '护甲&击退' },
  '爆破': { color: '#ef4444', bonus: '爆炸范围' },
  '穿透': { color: '#4ade80', bonus: '穿透数' },
  '极寒': { color: '#38bdf8', bonus: '减速&碎冰' }
};

export const WEAPON_DEFS: Record<WeaponId, WeaponDef> = {
  repulsor: {
    id: 'repulsor',
    name: '掌心激光炮',
    tags: ['科技', '穿透'],
    desc: '高速能量弹；III阶穿透迸裂，VII阶双发齐射',
    baseDmg: 11,
    cooldown: 0.48,
    range: 420,
    speed: 680,
    basePrice: 18,
    color: 0x22d3ee,
    hexColor: '#22d3ee'
  },
  missile: {
    id: 'missile',
    name: '追踪微导弹',
    tags: ['爆破', '科技'],
    desc: '追踪爆破；III阶碎甲易伤，VII阶追加子母微弹',
    baseDmg: 18,
    cooldown: 1.08,
    range: 480,
    speed: 350,
    basePrice: 24,
    color: 0xf97316,
    hexColor: '#f97316',
    splash: 82
  },
  drone: {
    id: 'drone',
    name: '浮游无人机',
    tags: ['科技', '穿透'],
    desc: '自动追击残血；III阶斩杀增伤，IV阶击杀过载连射',
    baseDmg: 7,
    cooldown: 0.24,
    range: 420,
    speed: 760,
    basePrice: 22,
    color: 0x38bdf8,
    hexColor: '#38bdf8',
    drone: true
  },
  arc: {
    id: 'arc',
    name: '电弧法杖',
    tags: ['雷电', '科技'],
    desc: '闪电链感电破盾；IV阶击杀二次传导（非法师 60% 伤）',
    baseDmg: 15,
    cooldown: 0.82,
    range: 410,
    speed: 560,
    basePrice: 22,
    color: 0xfacc15,
    hexColor: '#facc15',
    isStaff: true
  },
  baton: {
    id: 'baton',
    name: '脉冲护盾',
    tags: ['震荡', '科技'],
    desc: '受击反震脉冲；III阶起周期自动释放震荡环',
    baseDmg: 24,
    cooldown: 0.6,
    range: 210,
    speed: 0,
    basePrice: 19,
    color: 0xfb923c,
    hexColor: '#fb923c',
    melee: true,
    knockback: 380,
    reactiveShield: true
  },
  railgun: {
    id: 'railgun',
    name: '磁轨穿甲炮',
    tags: ['穿透', '雷电'],
    desc: '高速直线贯穿整排敌人，专切后排支援怪',
    baseDmg: 34,
    cooldown: 1.35,
    range: 560,
    speed: 980,
    basePrice: 28,
    color: 0x4ade80,
    hexColor: '#4ade80'
  },
  grenade: {
    id: 'grenade',
    name: '震爆榴弹筒',
    tags: ['爆破', '震荡'],
    desc: '大范围工业爆破并强力击退，专炸重甲怪堆',
    baseDmg: 26,
    cooldown: 1.25,
    range: 440,
    speed: 420,
    basePrice: 26,
    color: 0xef4444,
    hexColor: '#ef4444',
    splash: 112,
    knockback: 300
  },
  cryo_beam: {
    id: 'cryo_beam',
    name: '极寒脉冲枪',
    tags: ['极寒', '科技'],
    desc: '高频极寒光弹，快速压制并减速快怪',
    baseDmg: 9,
    cooldown: 0.38,
    range: 390,
    speed: 690,
    basePrice: 20,
    color: 0x38bdf8,
    hexColor: '#38bdf8'
  },
  tesla_coil: {
    id: 'tesla_coil',
    name: '雷暴法杖',
    tags: ['雷电', '爆破'],
    desc: '球顶特斯拉法杖，释放超大范围雷暴（非法师 60% 伤）',
    baseDmg: 22,
    cooldown: 1.08,
    range: 280,
    speed: 0,
    basePrice: 26,
    color: 0x60a5fa,
    hexColor: '#60a5fa',
    melee: true,
    splash: 280,
    knockback: 280,
    isStaff: true
  },
  frost_nova: {
    id: 'frost_nova',
    name: '冰晶冲击锤',
    tags: ['极寒', '震荡'],
    desc: '近战冰霜重击，冻结并大范围击退怪群',
    baseDmg: 22,
    cooldown: 0.92,
    range: 195,
    speed: 0,
    basePrice: 24,
    color: 0x7dd3fc,
    hexColor: '#7dd3fc',
    melee: true,
    knockback: 320
  },
  laser: {
    id: 'laser',
    name: '聚焦镭射仪',
    tags: ['科技', '穿透'],
    desc: '高频贯穿光束，直线切割整排敌人',
    baseDmg: 8,
    cooldown: 0.14,
    range: 490,
    speed: 0,
    basePrice: 25,
    color: 0xf43f5e,
    hexColor: '#f43f5e'
  },
  fire_orb: {
    id: 'fire_orb',
    name: '烈焰星核',
    tags: ['爆破', '科技'],
    desc: '伊迪斯专属：发射爆裂火球并灼烧敌人，火元素下共鸣效率 +50%',
    baseDmg: 22,
    cooldown: 0.92,
    range: 450,
    speed: 440,
    basePrice: 24,
    color: 0xef4444,
    hexColor: '#f87171',
    splash: 92,
    isStaff: true,
    exclusiveHero: 'edis',
    element: 'fire'
  },
  frost_shard: {
    id: 'frost_shard',
    name: '霜晶飞刃',
    tags: ['极寒', '穿透'],
    desc: '伊迪斯专属：穿透冰晶刃并减速敌人，冰元素下共鸣效率 +50%',
    baseDmg: 14,
    cooldown: 0.56,
    range: 430,
    speed: 690,
    basePrice: 23,
    color: 0x38bdf8,
    hexColor: '#38bdf8',
    isStaff: true,
    exclusiveHero: 'edis',
    element: 'ice'
  },
  storm_bolt: {
    id: 'storm_bolt',
    name: '苍雷法印',
    tags: ['雷电', '穿透'],
    desc: '伊迪斯专属：高速高爆雷弹附加感电，雷元素下共鸣效率 +50%',
    baseDmg: 18,
    cooldown: 0.68,
    range: 470,
    speed: 780,
    basePrice: 25,
    color: 0xa855f7,
    hexColor: '#c084fc',
    isStaff: true,
    exclusiveHero: 'edis',
    element: 'lightning'
  },
  terra_spike: {
    id: 'terra_spike',
    name: '岩核震锥',
    tags: ['震荡', '爆破'],
    desc: '伊迪斯专属：近战大范围地刺震荡并强力击退，土元素下共鸣效率 +50%',
    baseDmg: 26,
    cooldown: 0.98,
    range: 225,
    speed: 0,
    basePrice: 24,
    color: 0xeab308,
    hexColor: '#facc15',
    melee: true,
    splash: 225,
    knockback: 390,
    isStaff: true,
    exclusiveHero: 'edis',
    element: 'earth'
  }
};

export const ITEM_POOL: ItemDef[] = [
  { id: 'arc_core', name: '迷你反应堆', tier: 2, price: 24, desc: '+15%伤害 +10%攻速 -4生命', stats: { dmgPct: 15, atkSpd: 10, maxHp: -4 } },
  { id: 'titan_plate', name: '纳米护甲片', tier: 2, price: 22, desc: '+12护盾 +2护甲 -3%移速', stats: { maxShield: 12, armor: 2, speedPct: -3 } },
  { id: 'jet_boots', name: '火箭小靴子', tier: 1, price: 16, desc: '+12%移速 +6%闪避', stats: { speedPct: 12, dodge: 6 } },
  { id: 'target_chip', name: '瞄准芯片', tier: 2, price: 20, desc: '+10%暴击 +8%伤害', stats: { crit: 10, dmgPct: 8 } },
  { id: 'battery', name: '超级充电宝', tier: 1, price: 15, desc: '+10生命 +10护盾', stats: { maxHp: 10, maxShield: 10 } },
  { id: 'magnet', name: '吸金小磁铁', tier: 1, price: 14, desc: '+50拾取范围 +8收获', stats: { pickup: 50, harvesting: 8 } },
  { id: 'overclock', name: '超频散热扇', tier: 3, price: 32, desc: '+22%攻速 +10%暴击 -1护甲', stats: { atkSpd: 22, crit: 10, armor: -1 } },
  { id: 'piggy', name: '齿轮存钱罐', tier: 2, price: 22, desc: '+15收获 +12幸运 -5%伤害', stats: { harvesting: 15, luck: 12, dmgPct: -5 } },
  { id: 'lifesteal', name: '修复纳米虫', tier: 2, price: 24, desc: '+8%吸血 +6生命', stats: { lifesteal: 8, maxHp: 6 } },
  { id: 'clover', name: '幸运涂装', tier: 1, price: 16, desc: '+18幸运 +5%闪避', stats: { luck: 18, dodge: 5 } },
  { id: 'heavy_core', name: '重装动力炉', tier: 3, price: 35, desc: '+28%伤害 +2护甲 -8%移速', stats: { dmgPct: 28, armor: 2, speedPct: -8 } },
  { id: 'repair_kit', name: '快充胶带', tier: 1, price: 15, desc: '+12生命 +4收获', stats: { maxHp: 12, harvesting: 4 } }
];

export const LEVELUP_POOL: LevelUpOption[] = [
  { name: '火力增幅', desc: '+12% 伤害', stats: { dmgPct: 12 } },
  { name: '极速充能', desc: '+14% 攻击速度', stats: { atkSpd: 14 } },
  { name: '装甲加固', desc: '+14 最大生命', stats: { maxHp: 14 } },
  { name: '护盾扩容', desc: '+15 最大护盾 · +1 护甲', stats: { maxShield: 15, armor: 1 } },
  { name: '推进器升级', desc: '+10% 移速 · +6% 闪避', stats: { speedPct: 10, dodge: 6 } },
  { name: '幸运核心', desc: '+15 幸运 · +10 收获', stats: { luck: 15, harvesting: 10 } },
  { name: '暴击校准', desc: '+10% 暴击率', stats: { crit: 10 } },
  { name: '纳米吸血', desc: '+6% 生命窃取 · +8 生命', stats: { lifesteal: 6, maxHp: 8 } },
  { name: '迷你反应堆', desc: '+15% 伤害 · +10% 攻速', stats: { dmgPct: 15, atkSpd: 10 } },
  { name: '纳米护甲片', desc: '+12 护盾 · +2 护甲', stats: { maxShield: 12, armor: 2 } },
  { name: '瞄准芯片', desc: '+10% 暴击 · +8% 伤害', stats: { crit: 10, dmgPct: 8 } },
  { name: '超频散热扇', desc: '+20% 攻速 · +8% 暴击', stats: { atkSpd: 20, crit: 8 } },
  { name: '吸金磁铁', desc: '+50 拾取范围 · +8 收获', stats: { pickup: 50, harvesting: 8 } },
  { name: '超级充电宝', desc: '+10 生命 · +10 护盾', stats: { maxHp: 10, maxShield: 10 } }
];

export function getWaveDuration(wave: number): number {
  if (wave === 1) return 20;
  if (wave === 2) return 22;
  if (wave === 3) return 25;
  if (wave <= 5) return 30;
  if (wave <= 7) return 32;
  if (wave <= 9) return 35;
  if (wave === 10) return 45;
  if (wave <= 15) return 35;
  if (wave <= 19) return 40;
  if (wave === 20) return 60;
  if (wave % 10 === 0) return 60;
  if (wave % 5 === 0) return 50;
  return 40;
}

export interface WaveSpawnConfig {
  maxEnemies: number;
  interval: number;
  packSize: number;
}

const WAVE_SPAWN_TABLE: Record<number, WaveSpawnConfig> = {
  1:  { maxEnemies: 15,  interval: 1.15, packSize: 2 },
  2:  { maxEnemies: 20,  interval: 1.05, packSize: 2 },
  3:  { maxEnemies: 25,  interval: 0.88, packSize: 3 },
  4:  { maxEnemies: 30,  interval: 0.82, packSize: 3 },
  5:  { maxEnemies: 40,  interval: 0.74, packSize: 4 },
  6:  { maxEnemies: 55,  interval: 0.62, packSize: 4 },
  7:  { maxEnemies: 70,  interval: 0.50, packSize: 5 },
  8:  { maxEnemies: 85,  interval: 0.44, packSize: 6 },
  9:  { maxEnemies: 100, interval: 0.38, packSize: 7 },
  10: { maxEnemies: 100, interval: 0.65, packSize: 5 },
  11: { maxEnemies: 120, interval: 0.40, packSize: 7 },
  12: { maxEnemies: 140, interval: 0.36, packSize: 8 },
  13: { maxEnemies: 160, interval: 0.30, packSize: 9 },
  14: { maxEnemies: 180, interval: 0.27, packSize: 10 },
  15: { maxEnemies: 200, interval: 0.22, packSize: 12 },
  16: { maxEnemies: 230, interval: 0.20, packSize: 13 },
  17: { maxEnemies: 260, interval: 0.18, packSize: 15 },
  18: { maxEnemies: 300, interval: 0.16, packSize: 16 },
  19: { maxEnemies: 350, interval: 0.14, packSize: 18 },
  20: { maxEnemies: 350, interval: 0.38, packSize: 10 }
};

export function getWaveSpawnConfig(wave: number): WaveSpawnConfig {
  return WAVE_SPAWN_TABLE[wave] ?? { maxEnemies: MAX_ENEMIES_HARD_CAP, interval: 0.14, packSize: 18 };
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}
