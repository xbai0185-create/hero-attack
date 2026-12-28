import type {
  EquippedWeapon,
  ModuleDef,
  ModuleId,
  ModuleSynergyDef,
  WeaponId
} from '../types/game';
import { WEAPON_DEFS } from './constants';

export const MAX_MODULE_SLOTS = 2;

export const MODULE_IDS: ModuleId[] = [
  'mod_hunter',
  'mod_chain',
  'mod_blast',
  'mod_pierce',
  'mod_overload',
  'mod_cryo'
];

export const MODULE_DEFS: Record<ModuleId, ModuleDef> = {
  mod_hunter: {
    id: 'mod_hunter',
    name: '猎杀校准器',
    rarity: 'rare',
    rarityLabel: '稀有',
    price: 26,
    color: 0xf43f5e,
    hexColor: '#fb7185',
    description: '优先锁定低血量目标；对血量≤45%的敌人伤害 +32%',
    triggerCondition: '攻击目标血量 ≤ 阈值',
    cooldownSec: 0,
    triggerLimit: '常驻索敌 / 单目标独立结算',
    exclusiveGroup: 'targeting',
    synergyTags: ['猎杀', '补刀'],
    excludeWeapons: ['baton'],
    balanceConfig: {
      hpThreshold: 0.45,
      dmgMult: 1.32,
      synergyHpThreshold: 0.60,
      synergySlowBonus: 1.22
    }
  },
  mod_chain: {
    id: 'mod_chain',
    name: '电弧导流器',
    rarity: 'rare',
    rarityLabel: '稀有',
    price: 28,
    color: 0xfacc15,
    hexColor: '#fde047',
    description: '命中时传导小型闪电链（最多2跳，48%伤，感电2s）',
    triggerCondition: '武器直接命中（冷却 0.8s）',
    cooldownSec: 0.8,
    triggerLimit: '最多 2 跳 · 不递归触发',
    exclusiveGroup: 'onhit_arc',
    synergyTags: ['雷电', '传导'],
    compatibleTags: ['科技', '雷电', '穿透'],
    balanceConfig: {
      maxJumps: 2,
      jumpRange: 165,
      dmgRatio: 0.48,
      shockDuration: 2.0
    }
  },
  mod_blast: {
    id: 'mod_blast',
    name: '爆裂聚能芯',
    rarity: 'epic',
    rarityLabel: '史诗',
    price: 34,
    color: 0xf97316,
    hexColor: '#fb923c',
    description: '击杀目标触发有限爆破（半径78，45%伤，计入连锁上限）',
    triggerCondition: '直接击杀（冷却 0.45s）',
    cooldownSec: 0.45,
    triggerLimit: '深度上限 1 · 共享每秒爆破预算',
    exclusiveGroup: 'onkill_boom',
    synergyTags: ['爆破', '清屏'],
    compatibleTags: ['爆破', '科技', '震荡'],
    balanceConfig: {
      radius: 78,
      dmgRatio: 0.45,
      synergyShockBonus: 1.25,
      synergyShockExtend: 1.0
    }
  },
  mod_pierce: {
    id: 'mod_pierce',
    name: '相位穿甲棱镜',
    rarity: 'rare',
    rarityLabel: '稀有',
    price: 25,
    color: 0x4ade80,
    hexColor: '#4ade80',
    description: '弹道穿透数 +2，且贯穿伤害提升 +18%',
    triggerCondition: '发射弹道时生效',
    cooldownSec: 0,
    triggerLimit: '仅限弹道类远程武器',
    exclusiveGroup: 'projectile_mod',
    synergyTags: ['穿透', '弹道'],
    compatibleWeapons: ['repulsor', 'railgun', 'drone', 'cryo_beam'],
    balanceConfig: {
      pierceAdd: 2,
      dmgMult: 1.18
    }
  },
  mod_overload: {
    id: 'mod_overload',
    name: '过载电容',
    rarity: 'epic',
    rarityLabel: '史诗',
    price: 32,
    color: 0xc084fc,
    hexColor: '#c084fc',
    description: '每第4次攻击过载爆发（+75%伤），随后冷却 +30%',
    triggerCondition: '累计每 4 次攻击触发',
    cooldownSec: 0,
    triggerLimit: '高爆发与空窗期取舍',
    exclusiveGroup: 'tempo_mod',
    synergyTags: ['过载', '爆发'],
    excludeWeapons: ['baton'],
    balanceConfig: {
      everyN: 4,
      dmgMult: 1.75,
      cooldownPenalty: 1.30,
      synergyPierceAdd: 2,
      synergyCooldownPenalty: 1.15
    }
  },
  mod_cryo: {
    id: 'mod_cryo',
    name: '极寒减速阀',
    rarity: 'uncommon',
    rarityLabel: '精良',
    price: 20,
    color: 0x38bdf8,
    hexColor: '#38bdf8',
    description: '命中减速 35%（持续2.2s）；Boss 减速减半为 18%',
    triggerCondition: '武器命中时施加',
    cooldownSec: 0,
    triggerLimit: 'Boss 抗性 50% · 不可叠加冻结',
    exclusiveGroup: 'control_mod',
    synergyTags: ['极寒', '控制'],
    balanceConfig: {
      slowMult: 0.65,
      bossSlowMult: 0.82,
      duration: 2.2
    }
  }
};

export const MODULE_SYNERGIES: ModuleSynergyDef[] = [
  {
    id: 'syn_arc_blast',
    name: '雷爆共振',
    required: ['mod_chain', 'mod_blast'],
    color: '#fde047',
    description: '聚能爆破对感电目标伤害 +25% 并延长感电 1s'
  },
  {
    id: 'syn_cryo_hunter',
    name: '极寒猎杀',
    required: ['mod_cryo', 'mod_hunter'],
    color: '#38bdf8',
    description: '猎杀阈值放宽至 60% 血量，且对减速目标额外 +22% 伤'
  },
  {
    id: 'syn_pierce_overload',
    name: '穿甲过载',
    required: ['mod_pierce', 'mod_overload'],
    color: '#c084fc',
    description: '过载爆发额外 +2 穿透，且过载后冷却惩罚降至 +15%'
  }
];

export function isModuleCompatibleWithWeapon(moduleId: ModuleId, weaponId: WeaponId): boolean {
  const mod = MODULE_DEFS[moduleId];
  const wep = WEAPON_DEFS[weaponId];
  if (mod.excludeWeapons?.includes(weaponId)) return false;
  if (mod.compatibleWeapons && !mod.compatibleWeapons.includes(weaponId)) return false;
  if (mod.compatibleTags && !mod.compatibleTags.some(t => wep.tags.includes(t))) return false;
  return true;
}

export function getModuleCompatibilityText(moduleId: ModuleId): string {
  const mod = MODULE_DEFS[moduleId];
  if (mod.compatibleWeapons && mod.compatibleWeapons.length > 0) {
    return `仅限：${mod.compatibleWeapons.map(id => WEAPON_DEFS[id].name).join('/')}`;
  }
  if (mod.compatibleTags && mod.compatibleTags.length > 0) {
    return `标签：${mod.compatibleTags.map(t => `[${t}]`).join(' ')}`;
  }
  if (mod.excludeWeapons && mod.excludeWeapons.length > 0) {
    return `通用（不含${mod.excludeWeapons.map(id => WEAPON_DEFS[id].name).join('/')}）`;
  }
  return '通用（所有武器）';
}

export function getEquipBlockReason(
  weapon: EquippedWeapon,
  moduleId: ModuleId,
  replaceSlotIdx?: number
): string | null {
  const mod = MODULE_DEFS[moduleId];
  if (!isModuleCompatibleWithWeapon(moduleId, weapon.defId)) {
    return `不兼容：${WEAPON_DEFS[weapon.defId].name}`;
  }
  const equipped = weapon.modules ?? [];
  for (let i = 0; i < equipped.length; i++) {
    if (replaceSlotIdx !== undefined && i === replaceSlotIdx) continue;
    const otherId = equipped[i];
    if (otherId === moduleId) return '该武器已装配此模块';
    const otherDef = MODULE_DEFS[otherId];
    if (mod.exclusiveGroup && otherDef.exclusiveGroup === mod.exclusiveGroup) {
      return `与 [${otherDef.name}] 互斥`;
    }
  }
  if (replaceSlotIdx === undefined && equipped.length >= MAX_MODULE_SLOTS) {
    return `槽位已满 (${MAX_MODULE_SLOTS}/${MAX_MODULE_SLOTS})`;
  }
  return null;
}

export function getActiveSynergiesForWeapon(modules?: ModuleId[]): ModuleSynergyDef[] {
  if (!modules || modules.length < 2) return [];
  const set = new Set(modules);
  return MODULE_SYNERGIES.filter(s => set.has(s.required[0]) && set.has(s.required[1]));
}

export function getSynergyPreview(existing: ModuleId[], candidate: ModuleId): ModuleSynergyDef | null {
  const set = new Set(existing);
  set.add(candidate);
  for (const s of MODULE_SYNERGIES) {
    if (set.has(s.required[0]) && set.has(s.required[1])) return s;
  }
  return null;
}

export function getModuleSalvageValue(moduleId: ModuleId): number {
  return Math.max(8, Math.floor(MODULE_DEFS[moduleId].price * 0.5));
}

export function getModuleShopPrice(moduleId: ModuleId, wave: number): number {
  const base = MODULE_DEFS[moduleId].price;
  return Math.floor(base * (1 + Math.max(0, wave - 1) * 0.06));
}

export function getRandomModuleId(wave: number, luck = 0): ModuleId {
  // 波次稀有度几率表 [rarity, weight]，每组合计 100（开局 W1-W3 不掉落史诗模块）
  let table: Array<[ModuleDef['rarity'], number]>;
  if (wave <= 3) table = [['uncommon', 80], ['rare', 20]];
  else if (wave <= 6) table = [['uncommon', 45], ['rare', 45], ['epic', 10]];
  else if (wave <= 10) table = [['uncommon', 25], ['rare', 50], ['epic', 25]];
  else if (wave <= 15) table = [['uncommon', 15], ['rare', 45], ['epic', 40]];
  else table = [['uncommon', 10], ['rare', 40], ['epic', 50]];

  const roll = Math.random() * 100;
  let acc = 0;
  let pickedRarity: ModuleDef['rarity'] = table[0][0];
  let pickedIdx = 0;
  for (let i = 0; i < table.length; i++) {
    acc += table[i][1];
    if (roll < acc) {
      pickedRarity = table[i][0];
      pickedIdx = i;
      break;
    }
  }

  // 幸运值小幅升阶微调（最多升 1 档，且不超过当前波次开放的最高稀有度）
  const luckChance = Math.min(35, Math.max(0, luck) * 0.4);
  if (pickedIdx < table.length - 1 && Math.random() * 100 < luckChance) {
    pickedRarity = table[pickedIdx + 1][0];
  }

  const candidates = MODULE_IDS.filter(id => MODULE_DEFS[id].rarity === pickedRarity);
  if (candidates.length === 0) return 'mod_cryo';
  return candidates[Math.floor(Math.random() * candidates.length)];
}

export function hasModule(weapon: EquippedWeapon | undefined, moduleId: ModuleId): boolean {
  return Boolean(weapon?.modules?.includes(moduleId));
}
