import { UI_THEME } from './constants';

export type BattleEventId =
  | 'energy_storm'
  | 'supply_drop'
  | 'elite_invasion'
  | 'reactor_meltdown'
  | 'resource_frenzy';

export type BattleEventPhase = 'warning' | 'active';

export type BattleEventZoneKind = 'storm' | 'supply' | 'reactor';

export interface BattleEventZone {
  x: number;
  y: number;
  r: number;
  kind: BattleEventZoneKind;
  active: boolean;
  /** 补给点占领进度 0..1 */
  progress?: number;
  /** 落雷等短时预警倒计时（秒） */
  ttl?: number;
  maxTtl?: number;
}

export interface BattleEventDef {
  id: BattleEventId;
  name: string;
  shortDesc: string;
  riskText: string;
  rewardText: string;
  waveRange: [number, number];
  warningDuration: number;
  duration: number;
  accentColor: number;
  accentHex: string;
}

export interface ActiveBattleEvent {
  id: BattleEventId;
  phase: BattleEventPhase;
  timer: number;
  maxTimer: number;
  zones: BattleEventZone[];
  /** 补给/精英入侵等目标进度 */
  goalDone: number;
  goalTotal: number;
  /** 是否已完成事件目标奖励 */
  completed: boolean;
  /** 周期性威胁触发计时器（如能量风暴落雷、反应堆扣血 tick） */
  tickTimer: number;
  /** 精英入侵追踪的目标敌人 netId 列表 */
  trackedEnemyIds?: number[];
}

export interface BattleEventModifiers {
  atkSpdBonus: number;
  dmgPctBonus: number;
  gearDropMult: number;
  spawnRateMult: number;
}

export const NEUTRAL_EVENT_MODIFIERS: BattleEventModifiers = {
  atkSpdBonus: 0,
  dmgPctBonus: 0,
  gearDropMult: 1,
  spawnRateMult: 1
};

export const BATTLE_EVENT_CONFIG = {
  minWave: 3,
  /** 20 波标准流程最多触发次数；无尽模式按冷却周期持续轮换 */
  maxEventsStandardRun: 4,
  /** 无尽模式两次事件间至少间隔的波次 */
  endlessWaveCooldown: 2,
  /** 每波满足条件时的触发概率 */
  triggerChance: 0.48,
  /** 波次开始后随机延迟多少秒触发（避免一开波就撞事件） */
  triggerDelayMin: 5.5,
  triggerDelayMax: 11.5,
  /** 能量风暴落雷频率与伤害 */
  stormStrikeInterval: 1.55,
  stormStrikeWarn: 1.25,
  stormStrikeRadius: 78,
  stormStrikeBaseDmg: 10,
  /** 反应堆失控区域参数 */
  reactorZoneCount: 3,
  reactorZoneRadius: 118,
  reactorTickSec: 0.65,
  reactorBaseDmg: 8,
  /** 机械补给参数 */
  supplyRadius: 96,
  supplyCaptureSec: 3.0
} as const;

export const BATTLE_EVENT_DEFS: Record<BattleEventId, BattleEventDef> = {
  energy_storm: {
    id: 'energy_storm',
    name: '能量风暴',
    shortDesc: '攻速 +35% · 伤害 +20%',
    riskText: '躲避落雷预警圈',
    rewardText: '高额输出窗口',
    waveRange: [3, 999],
    warningDuration: 3.0,
    duration: 16.0,
    accentColor: 0x38bdf8,
    accentHex: UI_THEME.accentCyanHex
  },
  supply_drop: {
    id: 'supply_drop',
    name: '机械补给',
    shortDesc: '进圈占领 3 秒领取空投',
    riskText: '需要走位守圈',
    rewardText: '齿轮 + 回血 + 模块',
    waveRange: [3, 999],
    warningDuration: 2.5,
    duration: 18.0,
    accentColor: 0x4ade80,
    accentHex: UI_THEME.accentGreenHex
  },
  elite_invasion: {
    id: 'elite_invasion',
    name: '精英入侵',
    shortDesc: '限时击败来袭精英小队',
    riskText: '高压精英围攻',
    rewardText: '大量齿轮 + 模块',
    waveRange: [4, 999],
    warningDuration: 3.2,
    duration: 22.0,
    accentColor: 0xf97316,
    accentHex: UI_THEME.accentOrangeHex
  },
  reactor_meltdown: {
    id: 'reactor_meltdown',
    name: '反应堆失控',
    shortDesc: '避开红色辐射过热区',
    riskText: '圈内持续掉血',
    rewardText: '存活获齿轮补贴',
    waveRange: [5, 999],
    warningDuration: 3.5,
    duration: 15.0,
    accentColor: 0xf87171,
    accentHex: UI_THEME.accentRedHex
  },
  resource_frenzy: {
    id: 'resource_frenzy',
    name: '资源狂潮',
    shortDesc: '齿轮收益 +75% · 刷怪加速',
    riskText: '怪潮压力 +35%',
    rewardText: '快速发育收割',
    waveRange: [3, 999],
    warningDuration: 2.5,
    duration: 17.0,
    accentColor: 0xfacc15,
    accentHex: UI_THEME.accentYellowHex
  }
};

export const BATTLE_EVENT_IDS: BattleEventId[] = [
  'energy_storm',
  'supply_drop',
  'elite_invasion',
  'reactor_meltdown',
  'resource_frenzy'
];

export function pickNextEventId(wave: number, lastEventId: BattleEventId | null): BattleEventId | null {
  const candidates = BATTLE_EVENT_IDS.filter(id => {
    const def = BATTLE_EVENT_DEFS[id];
    if (wave < def.waveRange[0] || wave > def.waveRange[1]) return false;
    if (id === lastEventId) return false;
    return true;
  });
  if (candidates.length === 0) return null;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

export function getBattleEventModifiers(ev: ActiveBattleEvent | null): BattleEventModifiers {
  if (!ev || ev.phase !== 'active') return NEUTRAL_EVENT_MODIFIERS;
  switch (ev.id) {
    case 'energy_storm':
      return { atkSpdBonus: 35, dmgPctBonus: 20, gearDropMult: 1, spawnRateMult: 1 };
    case 'resource_frenzy':
      return { atkSpdBonus: 0, dmgPctBonus: 0, gearDropMult: 1.75, spawnRateMult: 1.35 };
    default:
      return NEUTRAL_EVENT_MODIFIERS;
  }
}

export function isBossWaveNumber(wave: number): boolean {
  return wave === 10 || wave === 20 || (wave > 20 && wave % 5 === 0);
}
