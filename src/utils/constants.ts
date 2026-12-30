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
  WeaponTag,
  WeaponTier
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
export const MAX_ENEMIES_HARD_CAP = 300;
export const MAX_ENEMIES_ENDLESS_CAP = 300;
export const MAX_ENEMIES_COOP4_CAP = 550;

export function getHardEnemyCap(_wave: number, playerCount = 1): number {
  const pc = Math.min(4, Math.max(1, Math.round(playerCount)));
  if (pc <= 1) return MAX_ENEMIES_HARD_CAP;
  if (pc >= 4) return MAX_ENEMIES_COOP4_CAP;
  return Math.round(MAX_ENEMIES_HARD_CAP + ((pc - 1) / 3) * (MAX_ENEMIES_COOP4_CAP - MAX_ENEMIES_HARD_CAP));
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

/** 波次允许合成的武器最高阶位（防止前期跳阶过快） */
export function getMaxMergeTier(wave: number): WeaponTier {
  if (wave <= 3) return 2;
  if (wave <= 6) return 3;
  if (wave <= 10) return 4;
  if (wave <= 15) return 6;
  return MAX_WEAPON_TIER;
}

/** 商店武器直购阶位权重表 [tier, weight]（单人/联机统一） */
export function getWeaponShopTierTable(wave: number): Array<[WeaponTier, number]> {
  if (wave <= 3) return [[1, 95], [2, 5]];
  if (wave <= 6) return [[1, 55], [2, 45]];
  if (wave <= 10) return [[1, 20], [2, 48], [3, 32]];
  if (wave <= 15) return [[2, 22], [3, 40], [4, 30], [5, 8]];
  if (wave <= 20) return [[3, 18], [4, 34], [5, 32], [6, 16]];
  if (wave <= 30) return [[4, 12], [5, 22], [6, 26], [7, 20], [8, 13], [9, 5], [10, 2]];
  return [[5, 10], [6, 18], [7, 24], [8, 22], [9, 16], [10, 10]];
}

/** 按武器基础价格与范围估算商店解锁波次（保证每位英雄 W1 都有基础武器可刷） */
export function getWeaponMinWave(def: { basePrice: number; splash?: number }): number {
  if (def.basePrice >= 28 || (def.splash ?? 0) >= 120) return 7;
  if (def.basePrice >= 26) return 5;
  if (def.basePrice >= 24) return 3;
  return 1;
}

/** 商店武器价格（提高高阶直购溢价，避免直购远低于合成成本） */
export function getWeaponShopPrice(basePrice: number, tier: WeaponTier, wave: number): number {
  return Math.floor((basePrice * Math.pow(1.78, tier - 1) + wave * 1.8) * (1 + wave * 0.04));
}

/** 中后期打怪齿币掉落倍率（W1-W10 保持 1.0，W11+ 平缓补偿） */
export function getLateWaveRewardMult(wave: number): number {
  if (wave <= 10) return 1;
  return Math.min(2.2, 1 + (wave - 10) * 0.04);
}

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

/** 角色池（5 位无手短脚头身一体可爱豆子英雄） */
export const HERO_POOL: HeroDef[] = [
  {
    id: 'tech_genius',
    name: '科技天才',
    subtitle: 'MK-IV 装甲豆子',
    unlocked: true,
    tags: ['科技', '护盾', '平衡'],
    perks: ['科技/无人机 +10% 攻速', '护盾快速充能（3.5/秒）', '主动技：哨戒炮塔阵'],
    desc: '高射速模块化装甲豆子，护盾充能快且适配浮游武器与科技流派；按 E 可在原地部署自动激光哨戒炮压制怪群并回盾震退！',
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
    activeSkillName: '哨戒炮塔阵',
    activeSkillDesc: '按 E 在原地部署 1 座 MK-IV 自动激光哨戒炮（持续 6.5s，高频锁敌射击），同时恢复 14 护盾并震开周围敌人（冷却 13.5s）。',
    weaknessName: '护盾依赖',
    weaknessDesc: '护盾归零期间承受伤害提高 15%，适合靠走位与炮塔火力保盾输出。',
    buildHint: '浮游无人机 / 掌心激光炮 / 双持脉冲枪',
    coreUpgrades: [
      { tier: 1, name: '双联伺服 I', desc: '哨戒炮射速提升，最大护盾 +10', cost: 28, stats: { maxShield: 10 } },
      { tier: 2, name: '双炮阵列 II', desc: 'E 技能同时部署 2 座哨戒炮，伤害 +10% / 攻速 +10%', cost: 52, stats: { dmgPct: 10, atkSpd: 10 } },
      { tier: 3, name: '穿甲镭射核 III', desc: '哨戒炮光束可穿透敌人，最大护盾 +15 / 暴击 +10%', cost: 85, stats: { maxShield: 15, crit: 10 } }
    ],
    colors: { body: 0xff4757, boot: 0xd93848, visor: 0xffcb47 }
  },
  {
    id: 'mystic_doc',
    name: '奇异豆博士',
    subtitle: '至尊秘法小豆子',
    unlocked: true,
    tags: ['法师', '控场', '弹反'],
    perks: ['金色法阵自动格挡反击', '主动技：时间回溯', '高护盾/幸运 · 低血低甲'],
    desc: '头身一体的深蓝法袍小豆子，身披红色高领魔浮斗篷，两侧悬浮金色曼陀罗法阵。靠法阵格挡反击与时间回溯打出高上限控场。',
    accentHex: '#f59e0b',
    isMage: true,
    startWeapon: 'arc',
    shopTags: ['穿透', '雷电', '极寒'],
    stats: {
      hp: 55,
      maxHp: 55,
      shield: 28,
      maxShield: 28,
      baseSpeed: 250,
      speedPct: 0,
      dmgPct: 15,
      atkSpd: 28,
      crit: 12,
      armor: -1,
      dodge: 5,
      lifesteal: 0,
      pickup: 110,
      harvesting: 4,
      luck: 15
    },
    passiveName: '金色法阵',
    passiveDesc: '每 7 秒自动凝聚 1 层金色法阵（上限 1 层），受击时消耗法阵完全格挡此次伤害并释放击退奥术脉冲。',
    activeSkillName: '时间回溯',
    activeSkillDesc: '按 E 触发时间回溯：恢复 10 点生命与全部护盾，并冻结周围敌人 2.4 秒（冷却 16s）。',
    weaknessName: '脆皮施法者',
    weaknessDesc: '生命较低（55）、护甲 -1，法阵与回溯冷却期间需要小心走位。',
    buildHint: '电弧法杖 / 磁轨穿甲炮 / 极寒脉冲枪',
    coreUpgrades: [
      { tier: 1, name: '阿戈摩托印记 I', desc: '法阵凝聚时间缩短至 5.5 秒，护盾 +10', cost: 30, stats: { maxShield: 10 } },
      { tier: 2, name: '镜像法阵强化 II', desc: '伤害 +12%，法阵反击范围与伤害提升', cost: 56, stats: { dmgPct: 12 } },
      { tier: 3, name: '时间宝石觉醒 III', desc: '幸运 +12，暴击 +10%，回溯冷却缩短并增强冻结', cost: 90, stats: { luck: 12, crit: 10 } }
    ],
    colors: { body: 0x1e3a8a, boot: 0x78350f, visor: 0x10b981 }
  },
  {
    id: 'thunder_bean',
    name: '雷霆小战神',
    subtitle: '蓄雷奔跑小豆子',
    unlocked: true,
    tags: ['雷电', '震荡', '机动'],
    perks: ['移动蓄电触发落雷', '主动技：雷霆砸地', '高血高伤 · 低攻速低闪避'],
    desc: '戴着双翼头盔、身旁悬浮迷你雷神锤的银灰豆子。越跑越强，靠不断走位攒满静电劈出连锁落雷！',
    accentHex: '#38bdf8',
    startWeapon: 'baton',
    shopTags: ['雷电', '震荡'],
    stats: {
      hp: 78,
      maxHp: 78,
      shield: 18,
      maxShield: 18,
      baseSpeed: 258,
      speedPct: 0,
      dmgPct: 18,
      atkSpd: 12,
      crit: 10,
      armor: 2,
      dodge: 0,
      lifesteal: 0,
      pickup: 105,
      harvesting: 0,
      luck: 4
    },
    passiveName: '静电落雷',
    passiveDesc: '持续移动积攒静电，满层（100%）时下一次命中触发范围落雷并击退敌人。',
    activeSkillName: '雷霆砸地',
    activeSkillDesc: '按 E 释放大范围雷霆冲击波，震伤并击飞周围敌人（冷却 11s）。',
    weaknessName: '好动战神',
    weaknessDesc: '基础攻速偏慢且无闪避，站桩输出吃亏，必须保持移动。',
    buildHint: '脉冲护盾 / 磁轨穿甲炮 / 震爆榴弹筒',
    coreUpgrades: [
      { tier: 1, name: '雷云蓄能 I', desc: '移动蓄电速度 +35%，最大生命 +10', cost: 28, stats: { maxHp: 10 } },
      { tier: 2, name: '风暴之锤 II', desc: '伤害 +14%，落雷伤害与范围提高', cost: 54, stats: { dmgPct: 14 } },
      { tier: 3, name: '雷神威压 III', desc: '护甲 +3，暴击 +12%，砸地附带强力震荡', cost: 88, stats: { armor: 3, crit: 12 } }
    ],
    colors: { body: 0x64748b, boot: 0x991b1b, visor: 0x38bdf8 }
  },
  {
    id: 'heavy_cannon',
    name: '重炮铁憨憨',
    subtitle: '双肩火炮重装豆',
    unlocked: true,
    tags: ['爆破', '震荡', '坦克'],
    perks: ['停步架炮高额增伤', '主动技：全弹发射', '极高血甲 · 移速慢'],
    desc: '略胖一圈的橄榄绿装甲豆子，头顶单眼雷达灯、两侧挂着双联肩炮。停下来架炮瞬间化身移动炮台！',
    accentHex: '#84cc16',
    startWeapon: 'grenade',
    shopTags: ['爆破', '震荡', '科技'],
    stats: {
      hp: 92,
      maxHp: 92,
      shield: 22,
      maxShield: 22,
      baseSpeed: 222,
      speedPct: 0,
      dmgPct: 20,
      atkSpd: 8,
      crit: 5,
      armor: 4,
      dodge: 0,
      lifesteal: 0,
      pickup: 95,
      harvesting: 4,
      luck: 0
    },
    passiveName: '火力架炮',
    passiveDesc: '停步或慢移超过 0.55 秒进入架炮模式（脚下亮起黄圈），期间伤害 +22%、攻速 +18%。',
    activeSkillName: '全弹发射',
    activeSkillDesc: '按 E 向四周倾泻 8 发爆破微弹，强力清场解围（冷却 12s）。',
    weaknessName: '笨重堡垒',
    weaknessDesc: '基础移速偏慢（222）且无闪避，需要靠炮火提前清空贴脸怪。',
    buildHint: '震爆榴弹筒 / 追踪微导弹 / 聚焦镭射仪',
    coreUpgrades: [
      { tier: 1, name: '液压支架 I', desc: '架炮进入速度加快，护甲 +2', cost: 28, stats: { armor: 2 } },
      { tier: 2, name: '重装火控 II', desc: '最大生命 +18，伤害 +12%', cost: 54, stats: { maxHp: 18, dmgPct: 12 } },
      { tier: 3, name: '全弹齐射 III', desc: '全弹发射 +4 发，护甲 +3，爆破火力拉满', cost: 88, stats: { armor: 3, dmgPct: 10 } }
    ],
    colors: { body: 0x4d7c0f, boot: 0x334155, visor: 0xfacc15 }
  },
  {
    id: 'frost_penguin',
    name: '霜晶企鹅豆',
    subtitle: '滑冰拖尾寒霜豆',
    unlocked: true,
    tags: ['极寒', '穿透', '高机动'],
    perks: ['移动留霜减速敌人', '主动技：极寒新星', '高移速高暴击 · 低伤低甲'],
    desc: '蓝白肚皮、橘色小鸭掌、戴毛球冰晶帽的圆润企鹅豆。走过之处留下减速冰痕，风筝拉扯手感极爽！',
    accentHex: '#7dd3fc',
    startWeapon: 'cryo_beam',
    shopTags: ['极寒', '穿透'],
    stats: {
      hp: 60,
      maxHp: 60,
      shield: 20,
      maxShield: 20,
      baseSpeed: 276,
      speedPct: 0,
      dmgPct: 5,
      atkSpd: 22,
      crit: 16,
      armor: -1,
      dodge: 12,
      lifesteal: 0,
      pickup: 115,
      harvesting: 6,
      luck: 10
    },
    passiveName: '寒霜拖尾',
    passiveDesc: '移动时在脚下留下减速冰痕；命中减速或冻结敌人时伤害提高 20%。',
    activeSkillName: '极寒新星',
    activeSkillDesc: '按 E 释放极寒冰环冻结周围敌人 2 秒，自身移速 +35% 持续 3 秒（冷却 12s）。',
    weaknessName: '轻盈脆弱',
    weaknessDesc: '护甲 -1、基础伤害加成较低，需要借助冰控和暴击持续拉扯输出。',
    buildHint: '极寒脉冲枪 / 冰晶冲击锤 / 浮游无人机',
    coreUpgrades: [
      { tier: 1, name: '加厚冰刃 I', desc: '冰痕持续时间延长，闪避 +6%', cost: 28, stats: { dodge: 6 } },
      { tier: 2, name: '极光加速 II', desc: '移速 +10%，暴击 +10%', cost: 54, stats: { speedPct: 10, crit: 10 } },
      { tier: 3, name: '绝对零度 III', desc: '极寒新星附加高额碎冰伤害，伤害 +15%', cost: 88, stats: { dmgPct: 15, luck: 8 } }
    ],
    colors: { body: 0x0284c7, boot: 0xf97316, visor: 0xe0f2fe }
  },
  {
    id: 'bubble_keeper',
    name: '泡泡收藏家',
    subtitle: '收容泡泡的小豆子',
    unlocked: true,
    tags: ['奥术', '震荡', '科技'],
    perks: ['吸收弹幕凝结能量泡泡', '泡泡抵消近身攻击并增伤', '主动技：泡泡大爆仓'],
    desc: '把泡泡当成宝贝的收藏癖豆子，自动把周围敌方弹幕装进泡泡并转化为护体能量；无弹幕时也会定期自动凝泡。',
    accentHex: '#e879f9',
    startWeapon: 'bubble_orb',
    shopTags: ['奥术', '震荡', '科技'],
    stats: {
      hp: 62,
      maxHp: 62,
      shield: 30,
      maxShield: 30,
      baseSpeed: 248,
      speedPct: 0,
      dmgPct: -12,
      atkSpd: 0,
      crit: 5,
      armor: 0,
      dodge: 5,
      lifesteal: 0,
      pickup: 115,
      harvesting: 4,
      luck: 12
    },
    passiveName: '泡泡收容',
    passiveDesc: '每 0.5 秒吸收 65px 内普通敌方弹幕（每 3 发凝 1 颗泡泡，上限 3 颗；无弹幕每 5 秒自动凝 1 颗）。泡泡使下次攻击 +10 伤害，也可优先抵消 1 次攻击。',
    activeSkillName: '泡泡大爆仓',
    activeSkillDesc: '按 E 释放所有储存泡泡，对半径 210px 造成 36 + 8×泡泡数 伤害，并把普通敌人包裹定身 3 秒（冷却 14s）。',
    weaknessName: '收藏癖偏弱',
    weaknessDesc: '基础伤害 -12%、基础攻速偏慢，适合靠泡泡收容与爆仓打节奏。',
    buildHint: '幻泡法球 / 秘法星环书 / 引力锚枪',
    coreUpgrades: [
      { tier: 1, name: '加厚泡泡 I', desc: '吸收范围 65px→90px，最大护盾 +10', cost: 30, stats: { maxShield: 10 } },
      { tier: 2, name: '收藏狂热 II', desc: '泡泡上限 3→5 颗，E 技能增伤上限同步提升，伤害 +8%', cost: 56, stats: { dmgPct: 8 } },
      { tier: 3, name: '泡泡连锁 III', desc: 'E 释放后每颗泡泡额外引爆半径 65px 小型爆炸，暴击 +8%', cost: 88, stats: { crit: 8 } }
    ],
    colors: { body: 0xd8b4fe, boot: 0xfefce8, visor: 0x38bdf8 }
  },
  {
    id: 'shadow_trickster',
    name: '影子戏法师',
    subtitle: '胆小却爱骗人的豆',
    unlocked: true,
    tags: ['奥术', '雷电', '穿透'],
    perks: ['自动生成影子替身吸仇恨', '高闪避高暴击 · 残影位移', '主动技：千影乱舞'],
    desc: '胆子很小但特别会骗人的豆子，总能让敌人攻击不存在的自己。替身与分身消失时会炸出暗影波纹。',
    accentHex: '#a855f7',
    startWeapon: 'shadow_dagger',
    shopTags: ['奥术', '雷电', '穿透'],
    stats: {
      hp: 48,
      maxHp: 48,
      shield: 18,
      maxShield: 18,
      baseSpeed: 268,
      speedPct: 0,
      dmgPct: -10,
      atkSpd: 22,
      crit: 16,
      armor: -1,
      dodge: 15,
      lifesteal: 0,
      pickup: 105,
      harvesting: 0,
      luck: 8
    },
    passiveName: '影子替身',
    passiveDesc: '每 7.5 秒在当前位置生成 1 个影子替身（持续 2 秒），吸引 260px 内普通敌人优先攻击，消失时爆炸造成 24 点范围伤害。',
    activeSkillName: '千影乱舞',
    activeSkillDesc: '按 E 召唤 4 个影子分身持续 2.4 秒，齐射暗影攻击并在消失时爆炸，期间移速 +20%（冷却 11.5s）。',
    weaknessName: '玻璃魔术师',
    weaknessDesc: '基础生命较低（48）、基础伤害 -10%，需靠替身与走位规避集火。',
    buildHint: '影刃双匕 / 空间折跃刃 / 弹跳棱镜',
    coreUpgrades: [
      { tier: 1, name: '双重幻影 I', desc: '被动替身持续 2s→3s，闪避 +6%', cost: 28, stats: { dodge: 6 } },
      { tier: 2, name: '真假难辨 II', desc: 'E 技能分身 4→6 个，暴击 +8%', cost: 54, stats: { crit: 8 } },
      { tier: 3, name: '影子军团 III', desc: '分身攻频大幅提升，攻击速度 +12%', cost: 88, stats: { atkSpd: 12 } }
    ],
    colors: { body: 0x4c1d95, boot: 0x18181b, visor: 0x22d3ee }
  },
  {
    id: 'magnet_miner',
    name: '磁铁矿工豆',
    subtitle: '回收废铁的小矿工',
    unlocked: true,
    tags: ['震荡', '穿透', '科技'],
    perks: ['外圈铁屑环绕攻击', '高拾取高护甲 · 吸弹吸金', '主动技：磁暴吸尘器'],
    desc: '戴矿灯的小磁铁矿工，专吸废铁、金币和敌方弹幕回收。靠磁力场把敌人与弹幕一锅端并转化为铁屑反击！',
    accentHex: '#facc15',
    startWeapon: 'magnet_hammer',
    shopTags: ['震荡', '穿透', '科技'],
    stats: {
      hp: 78,
      maxHp: 78,
      shield: 22,
      maxShield: 22,
      baseSpeed: 236,
      speedPct: 0,
      dmgPct: 5,
      atkSpd: 14,
      crit: 6,
      armor: 4,
      dodge: 0,
      lifesteal: 0,
      pickup: 150,
      harvesting: 10,
      luck: 4,
      weaponRangePct: -12
    },
    passiveName: '磁化铁屑',
    passiveDesc: '每 0.5 秒生成 1 枚铁屑在武器外圈环绕（上限 3 枚），触敌造成 5 伤害并磁化 2 秒（易伤）。',
    activeSkillName: '磁暴吸尘器',
    activeSkillDesc: '按 E 开启半径 210px 磁力场持续 2 秒，吸引敌人与金币（期间铁屑伤害 ×2.5 且免撞伤）并把弹幕转为铁屑反弹，结束爆震强推敌人（冷却 12.5s）。',
    weaknessName: '短手回收',
    weaknessDesc: '基础移速偏慢、普通攻击射程 -12%。',
    buildHint: '磁力重锤 / 震荡矿钻 / 链锯滚轮',
    coreUpgrades: [
      { tier: 1, name: '扩充磁袋 I', desc: '铁屑上限 3→4 枚，护甲 +2', cost: 28, stats: { armor: 2 } },
      { tier: 2, name: '强力线圈 II', desc: '磁暴半径 +20%，拾取范围 +25', cost: 54, stats: { pickup: 25 } },
      { tier: 3, name: '磁极追踪 III', desc: '磁暴命中敌人受全伤害 +20% 且铁屑自动追踪', cost: 86, stats: { dmgPct: 8 } }
    ],
    colors: { body: 0x6b7280, boot: 0xeab308, visor: 0xef4444 }
  },
  {
    id: 'popcorn_chef',
    name: '爆米花灶神',
    subtitle: '锅气十足爆米花桶',
    unlocked: true,
    tags: ['爆破', '震荡'],
    perks: ['拾取齿轮朝怪抛射爆米花', '高移速高收获 · 锅气加速', '主动技：爆锅大出炉'],
    desc: '电影院里不小心打翻黄油锅、干脆顶着厨师帽出来营业的爆米花桶豆。边跑边捡齿轮边炸满场焦糖爆米花！',
    accentHex: '#f97316',
    startWeapon: 'thermal_pan',
    shopTags: ['爆破', '震荡'],
    stats: {
      hp: 52,
      maxHp: 52,
      shield: 18,
      maxShield: 18,
      baseSpeed: 265,
      speedPct: 0,
      dmgPct: 5,
      atkSpd: 18,
      crit: 8,
      armor: -1,
      dodge: 4,
      lifesteal: 0,
      pickup: 115,
      harvesting: 14,
      luck: 6,
      armorGainMult: 0.8
    },
    passiveName: '满锅咔嚓',
    passiveDesc: '每拾取 3 颗齿轮（gear，内置冷却 0.25s），朝附近怪物抛射 3 粒爆米花（65px、14 伤轻击退），并叠 1 层锅气（移速 +4%，上限 3 层持续 3s）。',
    activeSkillName: '爆锅大出炉',
    activeSkillDesc: '按 E 引爆 195px 黄油热浪（36 伤强击退），并朝怪物抛射 10 颗高温爆米花造成 18 伤与 2 秒灼烧（冷却 12.5s）。',
    weaknessName: '纸桶脆皮',
    weaknessDesc: '基础生命较低（52），正护甲减伤收益 ×0.8，容错较低需持续跑位。',
    buildHint: '焦糖平底锅 / 双截火棒 / 震爆榴弹筒',
    coreUpgrades: [
      { tier: 1, name: '快火翻锅 I', desc: '触发阈值 3→2 颗齿轮，爆米花伤害 +20%', cost: 28, stats: { harvesting: 6 } },
      { tier: 2, name: '大锅加料 II', desc: '热浪半径扩至 235px，抛射增至 14 颗，伤害 +10%', cost: 54, stats: { dmgPct: 10 } },
      { tier: 3, name: '黄金焦糖 III', desc: '满锅咔嚓 25% 掉黄金焦糖米花（回 2 血并减 1s 主动 CD）', cost: 88, stats: { luck: 8 } }
    ],
    colors: { body: 0xfff3c4, boot: 0xe65100, visor: 0x3e2723 }
  },
  {
    id: 'star_seer',
    name: '星穹小魔女',
    subtitle: '迷糊占星大帽豆',
    unlocked: true,
    tags: ['奥术', '穿透'],
    perks: ['暴击或命中蓄星坠流星', '高暴击高幸运 · 黑洞聚怪', '主动技：引力小黑洞'],
    desc: '偷戴了大一号尖帽子、打架只会摇流星和黑洞乱吸一通的迷糊占星豆。靠暴击频率砸出漫天奥术流星！',
    accentHex: '#ffd54f',
    isMage: true,
    startWeapon: 'star_wand',
    shopTags: ['奥术', '穿透'],
    stats: {
      hp: 56,
      maxHp: 56,
      shield: 24,
      maxShield: 24,
      baseSpeed: 252,
      speedPct: 0,
      dmgPct: 8,
      atkSpd: 5,
      crit: 18,
      armor: -1,
      dodge: 5,
      lifesteal: 0,
      pickup: 110,
      harvesting: 4,
      luck: 14,
      meleeDmgPct: -20
    },
    passiveName: '星屑蓄落',
    passiveDesc: '暴击或累计 6 次命中（内置 CD 0.6s）点亮 1 颗星点；集满 4 颗召唤小流星砸向最高血敌人（95px、24 奥术伤害）。',
    activeSkillName: '引力小黑洞',
    activeSkillDesc: '按 E 朝怪最密集处抛出黑洞持续 2.4s（290px 聚怪并每秒 14 伤），坍缩爆炸造成 64 伤并挂 2s 易伤（冷却 19s）。',
    weaknessName: '偏科远战',
    weaknessDesc: '基础攻速偏慢；近战武器伤害 -20%。',
    buildHint: '星屑魔杖 / 弹跳棱镜 / 引力锚枪',
    coreUpgrades: [
      { tier: 1, name: '星轨加速 I', desc: '所需星点 4→3 颗，流星伤害 +20%', cost: 30, stats: { crit: 6 } },
      { tier: 2, name: '黑洞扩张 II', desc: '黑洞吸附 +25%、半径 315px 并弹 4 颗星弹，暴击 +8%', cost: 56, stats: { crit: 8 } },
      { tier: 3, name: '群星坠落 III', desc: '坍缩命中 ≥5 敌补满 3 星屑并追加 2 颗大流星（不触发蓄星）', cost: 90, stats: { dmgPct: 10, luck: 8 } }
    ],
    colors: { body: 0x2c387e, boot: 0x9575cd, visor: 0xffe082 }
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
  /** 性能护栏（W16+ / W25+ 高密度连锁与联机优化，已为华丽武器特效适度放宽上限） */
  caps: {
    maxParticles: 340,
    maxLightnings: 54,
    maxBeams: 36,
    maxSlashes: 36,
    maxKillRings: 36,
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
  '极寒': { color: '#38bdf8', bonus: '减速&碎冰' },
  '奥术': { color: '#c084fc', bonus: '主动CD&法术' }
};

export const WEAPON_DEFS: Record<WeaponId, WeaponDef> = {
  repulsor: {
    id: 'repulsor',
    name: '掌心激光炮',
    category: 'ranged',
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
    category: 'ranged',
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
    category: 'ranged',
    tags: ['科技', '穿透'],
    desc: '自动追击残血；III阶斩杀增伤，IV阶击杀过载连射',
    baseDmg: 7,
    cooldown: 0.24,
    range: 420,
    speed: 760,
    basePrice: 22,
    color: 0x38bdf8,
    hexColor: '#38bdf8',
    drone: true,
    exclusiveHero: 'tech_genius'
  },
  arc: {
    id: 'arc',
    name: '电弧法杖',
    category: 'ranged',
    tags: ['雷电', '奥术'],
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
    category: 'melee',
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
    category: 'ranged',
    tags: ['穿透', '雷电'],
    desc: '高速直线贯穿整排敌人，专切后排支援怪',
    baseDmg: 34,
    cooldown: 1.35,
    range: 560,
    speed: 980,
    basePrice: 28,
    color: 0x4ade80,
    hexColor: '#4ade80',
    exclusiveHero: 'heavy_cannon'
  },
  grenade: {
    id: 'grenade',
    name: '震爆榴弹筒',
    category: 'ranged',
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
    knockback: 300,
    exclusiveHero: 'heavy_cannon'
  },
  cryo_beam: {
    id: 'cryo_beam',
    name: '极寒脉冲枪',
    category: 'ranged',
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
    category: 'melee',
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
    isStaff: true,
    exclusiveHero: 'thunder_bean'
  },
  frost_nova: {
    id: 'frost_nova',
    name: '冰晶冲击锤',
    category: 'melee',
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
    knockback: 320,
    exclusiveHero: 'frost_penguin'
  },
  laser: {
    id: 'laser',
    name: '聚焦镭射仪',
    category: 'ranged',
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
  // ── 新增远程武器（7 把） ──
  bubble_orb: {
    id: 'bubble_orb',
    name: '幻泡法球',
    category: 'ranged',
    tags: ['奥术', '震荡'],
    desc: '缓速大泡泡沿途吞掉 1 发普通敌弹，爆开轻击退',
    baseDmg: 17,
    cooldown: 0.92,
    range: 410,
    speed: 290,
    basePrice: 22,
    color: 0xe879f9,
    hexColor: '#e879f9',
    splash: 58,
    knockback: 220,
    exclusiveHero: 'bubble_keeper'
  },
  star_wand: {
    id: 'star_wand',
    name: '星屑魔杖',
    category: 'ranged',
    tags: ['奥术', '穿透'],
    desc: '弧线星屑弹可穿透 1 敌并留下微小星尘溅射',
    baseDmg: 14,
    cooldown: 0.56,
    range: 450,
    speed: 540,
    basePrice: 22,
    color: 0xfde047,
    hexColor: '#fde047',
    isStaff: true,
    exclusiveHero: 'star_seer'
  },
  boomerang_disc: {
    id: 'boomerang_disc',
    name: '回旋光镖',
    category: 'ranged',
    tags: ['穿透', '科技'],
    desc: '飞出后自动回旋归位，往返双段贯穿切敌',
    baseDmg: 16,
    cooldown: 0.96,
    range: 430,
    speed: 620,
    basePrice: 24,
    color: 0x2dd4bf,
    hexColor: '#2dd4bf'
  },
  ricochet_prism: {
    id: 'ricochet_prism',
    name: '弹跳棱镜',
    category: 'ranged',
    tags: ['奥术', '雷电'],
    desc: '折射棱镜最多在 4 名敌人间弹跳，每跳 +12% 伤害',
    baseDmg: 15,
    cooldown: 0.86,
    range: 440,
    speed: 650,
    basePrice: 25,
    color: 0xc084fc,
    hexColor: '#c084fc',
    exclusiveHero: 'star_seer'
  },
  gravity_anchor: {
    id: 'gravity_anchor',
    name: '引力锚枪',
    category: 'ranged',
    tags: ['震荡', '奥术'],
    desc: '钉地展开 2.2s 引力锚点聚怪，结束时爆震引爆',
    baseDmg: 22,
    cooldown: 1.95,
    range: 420,
    speed: 0,
    basePrice: 29,
    color: 0x818cf8,
    hexColor: '#818cf8',
    splash: 135,
    knockback: 260,
    exclusiveHero: 'star_seer'
  },
  prism_scatter: {
    id: 'prism_scatter',
    name: '棱镜散弹炮',
    category: 'ranged',
    tags: ['爆破', '穿透'],
    desc: '近距扇形喷出 6 粒棱镜散弹，附带强击退',
    baseDmg: 7,
    cooldown: 0.92,
    range: 310,
    speed: 720,
    basePrice: 24,
    color: 0xf472b6,
    hexColor: '#f472b6',
    knockback: 310
  },
  orbital_beacon: {
    id: 'orbital_beacon',
    name: '轨道信标',
    category: 'ranged',
    tags: ['雷电', '爆破'],
    desc: '锁定怪群投下信标，0.65s 延迟后引来垂直天基轰击',
    baseDmg: 38,
    cooldown: 1.65,
    range: 510,
    speed: 0,
    basePrice: 30,
    color: 0xfbbf24,
    hexColor: '#fbbf24',
    splash: 105,
    knockback: 240
  },
  // ── 新增近战武器（12 把） ──
  shadow_dagger: {
    id: 'shadow_dagger',
    name: '影刃双匕',
    category: 'melee',
    tags: ['奥术', '穿透'],
    desc: '极快扇形双匕连斩，暴击触发额外暗影背刺切击',
    baseDmg: 12,
    cooldown: 0.34,
    range: 145,
    speed: 0,
    basePrice: 20,
    color: 0xa855f7,
    hexColor: '#a855f7',
    melee: true,
    knockback: 110,
    exclusiveHero: 'shadow_trickster'
  },
  arcane_book: {
    id: 'arcane_book',
    name: '秘法星环书',
    category: 'melee',
    tags: ['奥术', '震荡'],
    desc: '周期释放双层扩距奥术符文环，震开贴身怪群',
    baseDmg: 18,
    cooldown: 0.95,
    range: 215,
    speed: 0,
    basePrice: 24,
    color: 0xd8b4fe,
    hexColor: '#d8b4fe',
    melee: true,
    knockback: 340,
    isStaff: true,
    exclusiveHero: 'mystic_doc'
  },
  plasma_blade: {
    id: 'plasma_blade',
    name: '等离子光剑',
    category: 'melee',
    tags: ['科技', '穿透'],
    desc: '大弧面光刃横扫，对重甲/盾兵/Boss 额外 +40% 伤',
    baseDmg: 23,
    cooldown: 0.62,
    range: 185,
    speed: 0,
    basePrice: 23,
    color: 0x06b6d4,
    hexColor: '#06b6d4',
    melee: true,
    knockback: 190
  },
  thermal_pan: {
    id: 'thermal_pan',
    name: '焦糖平底锅',
    category: 'melee',
    tags: ['爆破', '震荡'],
    desc: '沉重拍击强力击飞并附加 2 秒高温焦糖灼烧',
    baseDmg: 21,
    cooldown: 0.78,
    range: 165,
    speed: 0,
    basePrice: 21,
    color: 0xf97316,
    hexColor: '#f97316',
    melee: true,
    knockback: 420,
    exclusiveHero: 'popcorn_chef'
  },
  magnet_hammer: {
    id: 'magnet_hammer',
    name: '磁力重锤',
    category: 'melee',
    tags: ['震荡', '科技'],
    desc: '近推远拉把怪定在 96px 安全外圈（短时强减速）并挂 2s 易伤',
    baseDmg: 25,
    cooldown: 0.88,
    range: 205,
    speed: 0,
    basePrice: 25,
    color: 0xeab308,
    hexColor: '#eab308',
    melee: true,
    knockback: 0,
    exclusiveHero: 'magnet_miner'
  },
  spark_whip: {
    id: 'spark_whip',
    name: '静电电鞭',
    category: 'melee',
    tags: ['雷电', '穿透'],
    desc: '中距离直线鞭击贯穿最多 3 敌并施加感电',
    baseDmg: 17,
    cooldown: 0.54,
    range: 255,
    speed: 0,
    basePrice: 22,
    color: 0xfde047,
    hexColor: '#fde047',
    melee: true,
    knockback: 150,
    exclusiveHero: 'thunder_bean'
  },
  shock_drill: {
    id: 'shock_drill',
    name: '震荡矿钻',
    category: 'melee',
    tags: ['震荡', '爆破'],
    desc: '高速前向窄幅连续突刺，破甲易伤并击退敌人',
    baseDmg: 11,
    cooldown: 0.28,
    range: 160,
    speed: 0,
    basePrice: 23,
    color: 0xfb923c,
    hexColor: '#fb923c',
    melee: true,
    knockback: 230,
    exclusiveHero: 'magnet_miner'
  },
  buzzsaw_yo: {
    id: 'buzzsaw_yo',
    name: '链锯滚轮',
    category: 'melee',
    tags: ['科技', '震荡'],
    desc: '在前方定点高速旋锯绞磨怪群并持续减速',
    baseDmg: 10,
    cooldown: 0.30,
    range: 210,
    speed: 0,
    basePrice: 24,
    color: 0x94a3b8,
    hexColor: '#94a3b8',
    melee: true,
    knockback: 80,
    exclusiveHero: 'magnet_miner'
  },
  ice_lance_sweep: {
    id: 'ice_lance_sweep',
    name: '极寒地刺',
    category: 'melee',
    tags: ['极寒', '穿透'],
    desc: '直线依次隆起冰刺浪涌，贯穿减速并冻结怪群',
    baseDmg: 19,
    cooldown: 0.82,
    range: 250,
    speed: 0,
    basePrice: 25,
    color: 0x7dd3fc,
    hexColor: '#7dd3fc',
    melee: true,
    knockback: 160,
    exclusiveHero: 'frost_penguin'
  },
  aegis_tether: {
    id: 'aegis_tether',
    name: '磁浮飞盾',
    category: 'melee',
    tags: ['震荡', '极寒'],
    desc: '扇形重盾拍击并顺带清除前方最多 2 发敌弹',
    baseDmg: 18,
    cooldown: 0.68,
    range: 175,
    speed: 0,
    basePrice: 24,
    color: 0x38bdf8,
    hexColor: '#38bdf8',
    melee: true,
    knockback: 360
  },
  flame_nunchaku: {
    id: 'flame_nunchaku',
    name: '双截火棒',
    category: 'melee',
    tags: ['爆破', '雷电'],
    desc: '三段节奏连击，第 3 击爆发 360° 烈焰旋风灼烧',
    baseDmg: 14,
    cooldown: 0.36,
    range: 170,
    speed: 0,
    basePrice: 23,
    color: 0xef4444,
    hexColor: '#ef4444',
    melee: true,
    knockback: 140
  },
  void_blink_blade: {
    id: 'void_blink_blade',
    name: '空间折跃刃',
    category: 'melee',
    tags: ['奥术', '穿透'],
    desc: '无视距离直切目标背后，交叉释放空间 X 字斩',
    baseDmg: 27,
    cooldown: 0.84,
    range: 340,
    speed: 0,
    basePrice: 28,
    color: 0xc084fc,
    hexColor: '#c084fc',
    melee: true,
    knockback: 160,
    exclusiveHero: 'shadow_trickster'
  },
  // ── 新增 10 把通用武器（5 远程 + 5 近战） ──
  acid_sprayer: {
    id: 'acid_sprayer',
    name: '酸液喷罐',
    category: 'ranged',
    tags: ['穿透', '震荡'],
    desc: '近距扇形喷射 3 团蚀甲酸液，挂 2s 易伤并减速',
    baseDmg: 9,
    cooldown: 0.72,
    range: 290,
    speed: 440,
    basePrice: 21,
    color: 0x84cc16,
    hexColor: '#84cc16',
    knockback: 90
  },
  meteor_sling: {
    id: 'meteor_sling',
    name: '流星弹弓',
    category: 'ranged',
    tags: ['爆破', '奥术'],
    desc: '抛射炽热陨石，大范围爆裂并留下 2s 灼烧',
    baseDmg: 24,
    cooldown: 1.38,
    range: 460,
    speed: 360,
    basePrice: 26,
    color: 0xf97316,
    hexColor: '#f97316',
    splash: 95,
    knockback: 260
  },
  twin_smg: {
    id: 'twin_smg',
    name: '双持脉冲枪',
    category: 'ranged',
    tags: ['科技', '爆破'],
    desc: '极快双发微散射连突，弹幕压制力极强',
    baseDmg: 6,
    cooldown: 0.22,
    range: 380,
    speed: 740,
    basePrice: 22,
    color: 0x38bdf8,
    hexColor: '#38bdf8',
    knockback: 70
  },
  shuriken_fan: {
    id: 'shuriken_fan',
    name: '折纸飞镖',
    category: 'ranged',
    tags: ['穿透', '极寒'],
    desc: '扇形齐射 3 枚冰折纸镖，贯穿 2 敌并减速',
    baseDmg: 10,
    cooldown: 0.68,
    range: 420,
    speed: 680,
    basePrice: 22,
    color: 0x7dd3fc,
    hexColor: '#7dd3fc',
    knockback: 80
  },
  sonic_cannon: {
    id: 'sonic_cannon',
    name: '声波共鸣炮',
    category: 'ranged',
    tags: ['震荡', '雷电'],
    desc: '发射粗壮穿透声波走廊，强力震退整排敌人',
    baseDmg: 19,
    cooldown: 1.04,
    range: 430,
    speed: 0,
    basePrice: 25,
    color: 0xa3e635,
    hexColor: '#a3e635',
    knockback: 380
  },
  spear_thrust: {
    id: 'spear_thrust',
    name: '长柄战矛',
    category: 'melee',
    tags: ['穿透', '震荡'],
    desc: '超长直线突刺，一次性贯穿整条通道敌人',
    baseDmg: 22,
    cooldown: 0.72,
    range: 270,
    speed: 0,
    basePrice: 22,
    color: 0xe2e8f0,
    hexColor: '#e2e8f0',
    melee: true,
    knockback: 220
  },
  scythe_reap: {
    id: 'scythe_reap',
    name: '暗影镰刀',
    category: 'melee',
    tags: ['奥术', '穿透'],
    desc: '大弧面横扫收割，对 40% 血以下敌人 +35% 斩杀伤',
    baseDmg: 24,
    cooldown: 0.78,
    range: 205,
    speed: 0,
    basePrice: 25,
    color: 0x9333ea,
    hexColor: '#9333ea',
    melee: true,
    knockback: 180
  },
  frost_ring: {
    id: 'frost_ring',
    name: '极寒环刃',
    category: 'melee',
    tags: ['极寒', '科技'],
    desc: '释放冰刃环震击四周并冻结快怪 2 秒',
    baseDmg: 16,
    cooldown: 0.86,
    range: 200,
    speed: 0,
    basePrice: 23,
    color: 0x0ea5e9,
    hexColor: '#0ea5e9',
    melee: true,
    knockback: 210
  },
  quake_gauntlet: {
    id: 'quake_gauntlet',
    name: '裂地拳套',
    category: 'melee',
    tags: ['震荡', '爆破'],
    desc: '重拳击退并引发小范围二段震荡爆裂',
    baseDmg: 26,
    cooldown: 0.88,
    range: 165,
    speed: 0,
    basePrice: 24,
    color: 0xf59e0b,
    hexColor: '#f59e0b',
    melee: true,
    knockback: 420
  },
  thunder_fan: {
    id: 'thunder_fan',
    name: '雷光折扇',
    category: 'melee',
    tags: ['雷电', '奥术'],
    desc: '挥出 3 道扇形闪电弧，感电并击退前方怪群',
    baseDmg: 15,
    cooldown: 0.64,
    range: 225,
    speed: 0,
    basePrice: 23,
    color: 0xfacc15,
    hexColor: '#facc15',
    melee: true,
    knockback: 170
  },
  flare_pistol: {
    id: 'flare_pistol',
    name: '信号焰铳',
    category: 'ranged',
    tags: ['爆破', '奥术'],
    desc: '发射高热信号焰弹，命中引发小范围爆燃并灼烧目标',
    baseDmg: 17,
    cooldown: 0.78,
    range: 440,
    speed: 450,
    basePrice: 21,
    color: 0xf97316,
    hexColor: '#f97316',
    splash: 62
  },
  rail_needle: {
    id: 'rail_needle',
    name: '磁针连弩',
    category: 'ranged',
    tags: ['穿透', '科技'],
    desc: '高速发射穿透磁针，贯穿多敌且射速极快',
    baseDmg: 14,
    cooldown: 0.42,
    range: 520,
    speed: 780,
    basePrice: 24,
    color: 0x22d3ee,
    hexColor: '#22d3ee'
  },
  frost_dart: {
    id: 'frost_dart',
    name: '寒霜吹箭',
    category: 'ranged',
    tags: ['极寒', '穿透'],
    desc: '扇形连射 3 枚穿透冰箭，附带明显减速',
    baseDmg: 10,
    cooldown: 0.62,
    range: 450,
    speed: 620,
    basePrice: 22,
    color: 0x38bdf8,
    hexColor: '#38bdf8'
  },
  spark_orb: {
    id: 'spark_orb',
    name: '电弧球枪',
    category: 'ranged',
    tags: ['雷电', '科技'],
    desc: '放出缓慢漂浮的电弧球，命中触发感电并小范围溅射',
    baseDmg: 18,
    cooldown: 0.85,
    range: 430,
    speed: 310,
    basePrice: 23,
    color: 0xfacc15,
    hexColor: '#facc15',
    splash: 56
  },
  vortex_sling: {
    id: 'vortex_sling',
    name: '旋风弹弓',
    category: 'ranged',
    tags: ['震荡', '奥术'],
    desc: '发射弧线回旋风石，往返穿透敌人并轻微击退',
    baseDmg: 15,
    cooldown: 0.72,
    range: 430,
    speed: 440,
    basePrice: 22,
    color: 0xc084fc,
    hexColor: '#c084fc',
    knockback: 180
  },
  chain_whip: {
    id: 'chain_whip',
    name: '裂空钢鞭',
    category: 'melee',
    tags: ['震荡', '穿透'],
    desc: '长距钢鞭横扫前方扇形，击退并穿透整排敌群',
    baseDmg: 16,
    cooldown: 0.62,
    range: 245,
    speed: 0,
    basePrice: 22,
    color: 0xfb923c,
    hexColor: '#fb923c',
    melee: true,
    knockback: 260
  },
  ice_axe: {
    id: 'ice_axe',
    name: '凛冬冰斧',
    category: 'melee',
    tags: ['极寒', '爆破'],
    desc: '重型冰斧横劈造成高额冰伤并冻结减速附近怪物',
    baseDmg: 24,
    cooldown: 0.82,
    range: 195,
    speed: 0,
    basePrice: 25,
    color: 0x7dd3fc,
    hexColor: '#7dd3fc',
    melee: true,
    knockback: 210
  },
  void_sickle: {
    id: 'void_sickle',
    name: '幽影双镰',
    category: 'melee',
    tags: ['奥术', '雷电'],
    desc: '高速奥术弧刃双斩，附带感电与高爆发手感',
    baseDmg: 18,
    cooldown: 0.5,
    range: 185,
    speed: 0,
    basePrice: 24,
    color: 0xa855f7,
    hexColor: '#a855f7',
    melee: true,
    knockback: 110
  },
  ram_hammer: {
    id: 'ram_hammer',
    name: '冲城战锤',
    category: 'melee',
    tags: ['震荡', '爆破'],
    desc: '蓄力重砸前方引发震荡冲击波，强力击退并破甲',
    baseDmg: 29,
    cooldown: 0.98,
    range: 200,
    speed: 0,
    basePrice: 26,
    color: 0xef4444,
    hexColor: '#ef4444',
    melee: true,
    knockback: 460
  },
  // ── 英雄专属新增武器（32 把；叠加 18 把转专属共 50 把，每英雄严格 5 把） ──
  micro_pod: {
    id: 'micro_pod',
    name: '微型导弹巢',
    category: 'ranged',
    tags: ['爆破', '科技'],
    desc: '【科技天才专属】齐射 2 枚追踪微型爆破弹',
    baseDmg: 14,
    cooldown: 0.92,
    range: 460,
    speed: 380,
    basePrice: 24,
    color: 0xf97316,
    hexColor: '#f97316',
    splash: 70,
    exclusiveHero: 'tech_genius'
  },
  holo_lure: {
    id: 'holo_lure',
    name: '全息诱饵机',
    category: 'ranged',
    tags: ['科技', '奥术'],
    desc: '【科技天才专属】放出全息脉冲减速并激光点射',
    baseDmg: 13,
    cooldown: 0.72,
    range: 420,
    speed: 620,
    basePrice: 23,
    color: 0x22d3ee,
    hexColor: '#22d3ee',
    exclusiveHero: 'tech_genius'
  },
  mag_chainsaw: {
    id: 'mag_chainsaw',
    name: '磁能电锯炮',
    category: 'melee',
    tags: ['科技', '震荡'],
    desc: '【科技天才专属】前方高频锯割并撕裂护甲',
    baseDmg: 12,
    cooldown: 0.28,
    range: 170,
    speed: 0,
    basePrice: 25,
    color: 0x38bdf8,
    hexColor: '#38bdf8',
    melee: true,
    knockback: 180,
    exclusiveHero: 'tech_genius'
  },
  sat_cannon: {
    id: 'sat_cannon',
    name: '卫星轨道炮',
    category: 'ranged',
    tags: ['科技', '穿透'],
    desc: '【科技天才专属】锁定怪群召来垂直穿甲轨道激光',
    baseDmg: 42,
    cooldown: 1.75,
    range: 520,
    speed: 0,
    basePrice: 30,
    color: 0x06b6d4,
    hexColor: '#06b6d4',
    splash: 110,
    exclusiveHero: 'tech_genius'
  },
  time_hourglass: {
    id: 'time_hourglass',
    name: '时间沙漏',
    category: 'ranged',
    tags: ['奥术', '极寒'],
    desc: '【奇异豆博士专属】在目标点展开强减速时滞圈',
    baseDmg: 18,
    cooldown: 1.25,
    range: 430,
    speed: 0,
    basePrice: 26,
    color: 0xfbbf24,
    hexColor: '#fbbf24',
    splash: 115,
    isStaff: true,
    exclusiveHero: 'mystic_doc'
  },
  mandala_shield: {
    id: 'mandala_shield',
    name: '曼陀罗护盾',
    category: 'melee',
    tags: ['奥术', '震荡'],
    desc: '【奇异豆博士专属】金色法阵拍击并消除前方 2 发敌弹',
    baseDmg: 20,
    cooldown: 0.72,
    range: 185,
    speed: 0,
    basePrice: 24,
    color: 0xf59e0b,
    hexColor: '#f59e0b',
    melee: true,
    knockback: 360,
    isStaff: true,
    exclusiveHero: 'mystic_doc'
  },
  portal_seal: {
    id: 'portal_seal',
    name: '传送法印',
    category: 'ranged',
    tags: ['奥术', '穿透'],
    desc: '【奇异豆博士专属】在敌人脚下直接开启延迟奥术爆印',
    baseDmg: 34,
    cooldown: 1.45,
    range: 490,
    speed: 0,
    basePrice: 28,
    color: 0xa855f7,
    hexColor: '#a855f7',
    splash: 95,
    isStaff: true,
    exclusiveHero: 'mystic_doc'
  },
  dim_mirror: {
    id: 'dim_mirror',
    name: '维度镜面',
    category: 'ranged',
    tags: ['奥术', '雷电'],
    desc: '【奇异豆博士专属】折射光线在 4 敌间弹跳并递增伤害',
    baseDmg: 16,
    cooldown: 0.84,
    range: 440,
    speed: 680,
    basePrice: 26,
    color: 0xc084fc,
    hexColor: '#c084fc',
    isStaff: true,
    exclusiveHero: 'mystic_doc'
  },
  mjolnir_throw: {
    id: 'mjolnir_throw',
    name: '雷神回旋锤',
    category: 'ranged',
    tags: ['雷电', '穿透'],
    desc: '【雷霆小战神专属】掷出雷锤自动回旋贯穿并感电',
    baseDmg: 21,
    cooldown: 0.92,
    range: 430,
    speed: 640,
    basePrice: 26,
    color: 0xfacc15,
    hexColor: '#facc15',
    exclusiveHero: 'thunder_bean'
  },
  storm_halberd: {
    id: 'storm_halberd',
    name: '引雷长戟',
    category: 'melee',
    tags: ['雷电', '震荡'],
    desc: '【雷霆小战神专属】超长直线雷戟贯穿感电并震退',
    baseDmg: 24,
    cooldown: 0.74,
    range: 265,
    speed: 0,
    basePrice: 25,
    color: 0x60a5fa,
    hexColor: '#60a5fa',
    melee: true,
    knockback: 240,
    exclusiveHero: 'thunder_bean'
  },
  cloud_drum: {
    id: 'cloud_drum',
    name: '云爆战鼓',
    category: 'melee',
    tags: ['雷电', '爆破'],
    desc: '【雷霆小战神专属】击鼓释放 360° 雷暴震荡环',
    baseDmg: 23,
    cooldown: 0.95,
    range: 245,
    speed: 0,
    basePrice: 27,
    color: 0xfde047,
    hexColor: '#fde047',
    melee: true,
    knockback: 310,
    exclusiveHero: 'thunder_bean'
  },
  mortar_pack: {
    id: 'mortar_pack',
    name: '迫击炮背包',
    category: 'ranged',
    tags: ['爆破', '震荡'],
    desc: '【重炮铁憨憨专属】延迟重型迫击炮轰击怪堆',
    baseDmg: 44,
    cooldown: 1.75,
    range: 520,
    speed: 0,
    basePrice: 29,
    color: 0xef4444,
    hexColor: '#ef4444',
    splash: 120,
    knockback: 320,
    exclusiveHero: 'heavy_cannon'
  },
  twin_gatling: {
    id: 'twin_gatling',
    name: '双管加特林',
    category: 'ranged',
    tags: ['科技', '爆破'],
    desc: '【重炮铁憨憨专属】双管重型高速连射压制弹幕',
    baseDmg: 8,
    cooldown: 0.24,
    range: 410,
    speed: 740,
    basePrice: 26,
    color: 0xfb923c,
    hexColor: '#fb923c',
    knockback: 110,
    exclusiveHero: 'heavy_cannon'
  },
  siege_shield_gun: {
    id: 'siege_shield_gun',
    name: '盾构重炮',
    category: 'ranged',
    tags: ['震荡', '穿透'],
    desc: '【重炮铁憨憨专属】近距广角 6 发强击退冲击散弹',
    baseDmg: 9,
    cooldown: 0.96,
    range: 320,
    speed: 700,
    basePrice: 25,
    color: 0xf97316,
    hexColor: '#f97316',
    knockback: 360,
    exclusiveHero: 'heavy_cannon'
  },
  fish_boomerang: {
    id: 'fish_boomerang',
    name: '冰滑回旋鱼',
    category: 'ranged',
    tags: ['极寒', '穿透'],
    desc: '【霜晶企鹅豆专属】掷出冻鱼回旋往返贯穿并减速',
    baseDmg: 17,
    cooldown: 0.88,
    range: 420,
    speed: 600,
    basePrice: 23,
    color: 0x38bdf8,
    hexColor: '#38bdf8',
    exclusiveHero: 'frost_penguin'
  },
  blizzard_cannon: {
    id: 'blizzard_cannon',
    name: '企鹅暴风雪炮',
    category: 'ranged',
    tags: ['极寒', '爆破'],
    desc: '【霜晶企鹅豆专属】扇形喷射 4 枚碎冰弹大面积减速',
    baseDmg: 11,
    cooldown: 0.88,
    range: 370,
    speed: 620,
    basePrice: 25,
    color: 0x7dd3fc,
    hexColor: '#7dd3fc',
    exclusiveHero: 'frost_penguin'
  },
  glacier_slide: {
    id: 'glacier_slide',
    name: '冰川滑铲盾',
    category: 'melee',
    tags: ['极寒', '震荡'],
    desc: '【霜晶企鹅豆专属】重盾寒气撞击冻结并击退贴脸怪',
    baseDmg: 21,
    cooldown: 0.72,
    range: 185,
    speed: 0,
    basePrice: 24,
    color: 0x0ea5e9,
    hexColor: '#0ea5e9',
    melee: true,
    knockback: 360,
    exclusiveHero: 'frost_penguin'
  },
  bubble_gatling: {
    id: 'bubble_gatling',
    name: '连环吹泡枪',
    category: 'ranged',
    tags: ['奥术', '科技'],
    desc: '【泡泡收藏家专属】极快喷射连串小泡泡弹',
    baseDmg: 7,
    cooldown: 0.25,
    range: 380,
    speed: 440,
    basePrice: 22,
    color: 0xe879f9,
    hexColor: '#e879f9',
    exclusiveHero: 'bubble_keeper'
  },
  glue_bubble: {
    id: 'glue_bubble',
    name: '胶水泡泡炮',
    category: 'ranged',
    tags: ['震荡', '奥术'],
    desc: '【泡泡收藏家专属】黏稠巨泡爆裂后强力减速周围怪',
    baseDmg: 18,
    cooldown: 1.05,
    range: 410,
    speed: 310,
    basePrice: 24,
    color: 0xd8b4fe,
    hexColor: '#d8b4fe',
    splash: 95,
    exclusiveHero: 'bubble_keeper'
  },
  reflect_bubble: {
    id: 'reflect_bubble',
    name: '反射巨泡',
    category: 'melee',
    tags: ['奥术', '震荡'],
    desc: '【泡泡收藏家专属】撑开气泡环震退并清除 2 发敌弹',
    baseDmg: 18,
    cooldown: 0.76,
    range: 190,
    speed: 0,
    basePrice: 25,
    color: 0xf0abfc,
    hexColor: '#f0abfc',
    melee: true,
    knockback: 340,
    exclusiveHero: 'bubble_keeper'
  },
  bubble_net: {
    id: 'bubble_net',
    name: '泡泡捕捉网',
    category: 'ranged',
    tags: ['奥术', '穿透'],
    desc: '【泡泡收藏家专属】大泡泡沿途吞弹并短暂定身普通怪',
    baseDmg: 16,
    cooldown: 1.15,
    range: 420,
    speed: 330,
    basePrice: 26,
    color: 0xc084fc,
    hexColor: '#c084fc',
    exclusiveHero: 'bubble_keeper'
  },
  shadow_needle: {
    id: 'shadow_needle',
    name: '影线飞针',
    category: 'ranged',
    tags: ['奥术', '穿透'],
    desc: '【影子戏法师专属】高速直线贯穿 2 敌的暗影银针',
    baseDmg: 14,
    cooldown: 0.44,
    range: 450,
    speed: 820,
    basePrice: 23,
    color: 0xa855f7,
    hexColor: '#a855f7',
    exclusiveHero: 'shadow_trickster'
  },
  clone_shuriken: {
    id: 'clone_shuriken',
    name: '分身手里剑',
    category: 'ranged',
    tags: ['穿透', '雷电'],
    desc: '【影子戏法师专属】扇形甩出 3 枚贯穿暗影手里剑',
    baseDmg: 11,
    cooldown: 0.66,
    range: 410,
    speed: 680,
    basePrice: 24,
    color: 0x9333ea,
    hexColor: '#9333ea',
    exclusiveHero: 'shadow_trickster'
  },
  curtain_blade: {
    id: 'curtain_blade',
    name: '幕布披风刃',
    category: 'melee',
    tags: ['奥术', '震荡'],
    desc: '【影子戏法师专属】大弧面暗影横扫，暴击触发背刺斩',
    baseDmg: 22,
    cooldown: 0.62,
    range: 195,
    speed: 0,
    basePrice: 25,
    color: 0x7e22ce,
    hexColor: '#7e22ce',
    melee: true,
    knockback: 210,
    exclusiveHero: 'shadow_trickster'
  },
  scrap_catapult: {
    id: 'scrap_catapult',
    name: '废铁投石机',
    category: 'ranged',
    tags: ['震荡', '爆破'],
    desc: '【磁铁矿工豆专属】抛射重铁块爆裂并破甲易伤',
    baseDmg: 25,
    cooldown: 1.24,
    range: 440,
    speed: 380,
    basePrice: 25,
    color: 0xeab308,
    hexColor: '#eab308',
    splash: 92,
    knockback: 280,
    exclusiveHero: 'magnet_miner'
  },
  polar_disc: {
    id: 'polar_disc',
    name: '极性磁轨镖',
    category: 'ranged',
    tags: ['穿透', '科技'],
    desc: '【磁铁矿工豆专属】高速磁力回旋镖往返切割敌人',
    baseDmg: 18,
    cooldown: 0.90,
    range: 430,
    speed: 650,
    basePrice: 26,
    color: 0x2dd4bf,
    hexColor: '#2dd4bf',
    exclusiveHero: 'magnet_miner'
  },
  butter_flamer: {
    id: 'butter_flamer',
    name: '黄油喷火枪',
    category: 'ranged',
    tags: ['爆破', '穿透'],
    desc: '【爆米花灶神专属】扇形喷出 3 团热油火焰附带灼烧',
    baseDmg: 10,
    cooldown: 0.62,
    range: 310,
    speed: 480,
    basePrice: 23,
    color: 0xf97316,
    hexColor: '#f97316',
    exclusiveHero: 'popcorn_chef'
  },
  caramel_mixer: {
    id: 'caramel_mixer',
    name: '焦糖搅拌机',
    category: 'melee',
    tags: ['爆破', '震荡'],
    desc: '【爆米花灶神专属】360° 甩出焦糖热浪击退并灼烧',
    baseDmg: 19,
    cooldown: 0.86,
    range: 205,
    speed: 0,
    basePrice: 24,
    color: 0xf59e0b,
    hexColor: '#f59e0b',
    melee: true,
    knockback: 310,
    exclusiveHero: 'popcorn_chef'
  },
  popcorn_mortar: {
    id: 'popcorn_mortar',
    name: '爆米花迫击桶',
    category: 'ranged',
    tags: ['爆破', '奥术'],
    desc: '【爆米花灶神专属】延迟爆开黄金爆米花轰炸怪群',
    baseDmg: 39,
    cooldown: 1.58,
    range: 480,
    speed: 0,
    basePrice: 27,
    color: 0xfacc15,
    hexColor: '#facc15',
    splash: 108,
    knockback: 260,
    exclusiveHero: 'popcorn_chef'
  },
  griddle_spatula: {
    id: 'griddle_spatula',
    name: '铁板甩飞铲',
    category: 'melee',
    tags: ['震荡', '爆破'],
    desc: '【爆米花灶神专属】超大击飞力铁铲拍飞并灼烧怪群',
    baseDmg: 24,
    cooldown: 0.78,
    range: 175,
    speed: 0,
    basePrice: 24,
    color: 0xfb923c,
    hexColor: '#fb923c',
    melee: true,
    knockback: 460,
    exclusiveHero: 'popcorn_chef'
  },
  astro_compass: {
    id: 'astro_compass',
    name: '占星罗盘炮',
    category: 'ranged',
    tags: ['奥术', '科技'],
    desc: '【星穹小魔女专属】弧线星轨弹贯穿 1 敌并迸裂星尘',
    baseDmg: 16,
    cooldown: 0.56,
    range: 460,
    speed: 580,
    basePrice: 24,
    color: 0xffd54f,
    hexColor: '#ffd54f',
    isStaff: true,
    exclusiveHero: 'star_seer'
  },
  crescent_staff: {
    id: 'crescent_staff',
    name: '新月陨星杖',
    category: 'ranged',
    tags: ['奥术', '爆破'],
    desc: '【星穹小魔女专属】召唤延迟新月流星砸击怪群中心',
    baseDmg: 41,
    cooldown: 1.62,
    range: 500,
    speed: 0,
    basePrice: 28,
    color: 0xfde047,
    hexColor: '#fde047',
    splash: 112,
    isStaff: true,
    exclusiveHero: 'star_seer'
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
