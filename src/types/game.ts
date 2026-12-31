export type SceneKey = 'BootScene' | 'MenuScene' | 'GameScene' | 'GameOverScene';

export type WeaponId =
  | 'repulsor'
  | 'missile'
  | 'drone'
  | 'arc'
  | 'baton'
  | 'railgun'
  | 'grenade'
  | 'cryo_beam'
  | 'tesla_coil'
  | 'frost_nova'
  | 'laser'
  // New Ranged (7)
  | 'bubble_orb'
  | 'star_wand'
  | 'boomerang_disc'
  | 'ricochet_prism'
  | 'gravity_anchor'
  | 'prism_scatter'
  | 'orbital_beacon'
  // New Melee (12)
  | 'shadow_dagger'
  | 'arcane_book'
  | 'plasma_blade'
  | 'thermal_pan'
  | 'magnet_hammer'
  | 'spark_whip'
  | 'shock_drill'
  | 'buzzsaw_yo'
  | 'ice_lance_sweep'
  | 'aegis_tether'
  | 'flame_nunchaku'
  | 'void_blink_blade'
  // New Common Ranged (5)
  | 'acid_sprayer'
  | 'meteor_sling'
  | 'twin_smg'
  | 'shuriken_fan'
  | 'sonic_cannon'
  // New Common Melee (5)
  | 'spear_thrust'
  | 'scythe_reap'
  | 'frost_ring'
  | 'quake_gauntlet'
  | 'thunder_fan'
  // New Common Batch 2 (9: 5 ranged + 4 melee)
  | 'flare_pistol'
  | 'rail_needle'
  | 'frost_dart'
  | 'spark_orb'
  | 'vortex_sling'
  | 'chain_whip'
  | 'ice_axe'
  | 'void_sickle'
  | 'ram_hammer'
  // ── Hero Exclusive Additions (32 new; +18 converted = 50 exclusive, 5 per hero) ──
  // tech_genius (+4)
  | 'micro_pod'
  | 'holo_lure'
  | 'mag_chainsaw'
  | 'sat_cannon'
  // mystic_doc (+4)
  | 'time_hourglass'
  | 'mandala_shield'
  | 'portal_seal'
  | 'dim_mirror'
  // thunder_bean (+3)
  | 'mjolnir_throw'
  | 'storm_halberd'
  | 'cloud_drum'
  // heavy_cannon (+3)
  | 'mortar_pack'
  | 'twin_gatling'
  | 'siege_shield_gun'
  // frost_penguin (+3)
  | 'fish_boomerang'
  | 'blizzard_cannon'
  | 'glacier_slide'
  // bubble_keeper (+4)
  | 'bubble_gatling'
  | 'glue_bubble'
  | 'reflect_bubble'
  | 'bubble_net'
  // shadow_trickster (+3)
  | 'shadow_needle'
  | 'clone_shuriken'
  | 'curtain_blade'
  // magnet_miner (+2)
  | 'scrap_catapult'
  | 'polar_disc'
  // popcorn_chef (+4)
  | 'butter_flamer'
  | 'caramel_mixer'
  | 'popcorn_mortar'
  | 'griddle_spatula'
  // star_seer (+2)
  | 'astro_compass'
  | 'crescent_staff';
export type WeaponTag = '科技' | '雷电' | '震荡' | '爆破' | '穿透' | '极寒' | '奥术';
export type WeaponTier = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
export type EnemyKind = 'chaser' | 'dasher' | 'tank' | 'shooter' | 'bomber' | 'shielder' | 'boss';
export type PickupKind = 'gear' | 'heal';

export type ButtonVariant = 'primary' | 'secondary' | 'warning' | 'info' | 'ghost' | 'danger';
export type DifficultyId = 'baby' | 'easy' | 'normal' | 'hard' | 'hell';

export type BossTier = 'mid' | 'final';

export interface DifficultyDef {
  id: DifficultyId;
  name: string;
  desc: string;
  colorHex: string;
  borderColor: number;
  note?: string;
  hpMult: number;
  dmgMult: number;
  speedMult: number;
  spawnMult: number;
  bossCdMult: number;
}

export interface BossChapterDef {
  id: string;
  name: string;
  subtitle: string;
  midBossName: string;
  finalBossName: string;
  color: number;
  hexColor: string;
  tags: string[];
  desc: string;
  unlocked: boolean;
}

export type ElementType = 'fire' | 'ice' | 'lightning' | 'earth';

export type ShopTab = 'upgrade' | 'weapons' | 'modules' | 'bag';

export interface HeroCoreUpgradeTier {
  tier: 1 | 2 | 3;
  name: string;
  desc: string;
  cost: number;
  stats?: StatDelta;
}

export interface HeroDef {
  id: string;
  name: string;
  subtitle: string;
  unlocked: boolean;
  tags: string[];
  perks: string[];
  desc: string;
  accentHex: string;
  isMage?: boolean;
  startWeapon: WeaponId;
  shopTags?: WeaponTag[];
  stats: PlayerStats;
  passiveName: string;
  passiveDesc: string;
  activeSkillName?: string;
  activeSkillDesc?: string;
  weaknessName: string;
  weaknessDesc: string;
  buildHint: string;
  coreUpgrades?: HeroCoreUpgradeTier[];
  colors: {
    body: number;
    boot: number;
    visor: number;
  };
}

export interface GameSettings {
  muted: boolean;
  volume: number; // 0..1
  shakeScale: number; // 0..2 multiplier on top of SHAKE_DEFAULT
  highQuality: boolean; // 默认 false：关闭时 1× 流畅，开启时按设备上限提升分辨率
  showJoystick: boolean; // 默认 true：手机端显示左半屏浮动摇杆；关闭时以角色为中心点移动
}

export interface ItemDetailPayload {
  kind: 'weapon' | 'item' | 'module';
  iconId: string;
  name: string;
  tier: WeaponTier;
  tags?: WeaponTag[];
  statsText: string;
  desc: string;
  accentColor: number;
  price?: number;
  badgeLabel?: string;
  badgeColorHex?: string;
  extraText?: string;
}

export interface PlayerStats {
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  baseSpeed: number;
  speedPct: number;
  dmgPct: number;
  atkSpd: number;
  crit: number;
  armor: number;
  dodge: number;
  lifesteal: number;
  pickup: number;
  harvesting: number;
  luck: number;
  /** 全局武器射程百分比修正（如 -12 表示 -12%） */
  weaponRangePct?: number;
  /** 近战武器伤害百分比修正（如 -20 表示 -20%） */
  meleeDmgPct?: number;
  /** 正护甲减伤收益倍率（默认 1，如 0.8 表示八折） */
  armorGainMult?: number;
}

export interface StatDelta {
  maxHp?: number;
  maxShield?: number;
  speedPct?: number;
  dmgPct?: number;
  atkSpd?: number;
  crit?: number;
  armor?: number;
  dodge?: number;
  lifesteal?: number;
  pickup?: number;
  harvesting?: number;
  luck?: number;
}

export interface WeaponDef {
  id: WeaponId;
  name: string;
  category?: 'melee' | 'ranged';
  tags: WeaponTag[];
  desc: string;
  baseDmg: number;
  cooldown: number;
  range: number;
  speed: number;
  basePrice: number;
  color: number;
  hexColor: string;
  splash?: number;
  melee?: boolean;
  knockback?: number;
  isStaff?: boolean;
  drone?: boolean;
  reactiveShield?: boolean;
  /** 仅限特定英雄在商店/掉落中出现的专属武器 */
  exclusiveHero?: string;
  /** 元素属性（用于与伊迪斯元素共鸣联动） */
  element?: ElementType;
}

export type ModuleId =
  | 'mod_hunter'
  | 'mod_chain'
  | 'mod_blast'
  | 'mod_pierce'
  | 'mod_overload'
  | 'mod_cryo';

export type ModuleRarity = 'uncommon' | 'rare' | 'epic';

export interface ModuleDef {
  id: ModuleId;
  name: string;
  rarity: ModuleRarity;
  rarityLabel: string;
  price: number;
  color: number;
  hexColor: string;
  description: string;
  triggerCondition: string;
  cooldownSec: number;
  triggerLimit: string;
  exclusiveGroup?: string;
  synergyTags: string[];
  compatibleTags?: WeaponTag[];
  compatibleWeapons?: WeaponId[];
  excludeWeapons?: WeaponId[];
  balanceConfig: Record<string, number>;
}

export interface ModuleSynergyDef {
  id: string;
  name: string;
  required: [ModuleId, ModuleId];
  color: string;
  description: string;
}

export interface EquippedWeapon {
  defId: WeaponId;
  tier: WeaponTier;
  cd: number;
  angle: number;
  kick: number;
  x: number;
  y: number;
  /** Phase 1: 无人机目标缓存与节流计时 */
  droneScanCd?: number;
  droneTargetX?: number;
  droneTargetY?: number;
  droneHasTarget?: boolean;
  /** Phase 1: 无人机击杀过载 / 脉冲护盾周期震荡 */
  overdriveTimer?: number;
  passivePulseCd?: number;
  /** Phase 2: 武器模块槽、模块冷却与攻击计数 */
  modules?: ModuleId[];
  moduleCds?: Partial<Record<ModuleId, number>>;
  attackCount?: number;
}

export interface ItemDef {
  id: string;
  name: string;
  tier: 1 | 2 | 3;
  price: number;
  desc: string;
  stats: StatDelta;
}

export interface LevelUpOption {
  name: string;
  desc: string;
  stats: StatDelta;
}

export interface ShopOffer {
  kind: 'weapon' | 'item' | 'module';
  defId?: WeaponId;
  tier?: WeaponTier;
  item?: ItemDef;
  moduleId?: ModuleId;
  price: number;
  locked: boolean;
  bought: boolean;
}

export interface ShakeConfig {
  shakeMultiplier: number;
  maxShake: number;
  decayPerSec: number;
  hit: number;
  crit: number;
  kill: number;
  boom: number;
  hurt: number;
  bossKill: number;
}

export interface FeelConfig {
  hitStop: {
    enabled: boolean;
    hitMs: number;
    critMs: number;
    killMs: number;
    bossKillMs: number;
    cooldownMs: number;
  };
  knockback: {
    bullet: number;
    melee: number;
    arc: number;
    splash: number;
    easeDecay: number;
    tankResist: number;
    bossResist: number;
  };
  visual: {
    enemyFlashSec: number;
    playerFlashSec: number;
    squashScale: number;
    squashDecay: number;
  };
  particles: {
    hitCount: number;
    critCount: number;
    killCount: number;
    boomCount: number;
    bossKillCount: number;
    hitSpeed: number;
    boomSpeed: number;
  };
  audio: {
    masterVol: number;
    hitNoiseDur: number;
    hitFilterFreq: number;
    hitToneStart: number;
    hitToneEnd: number;
    boomNoiseDur: number;
    boomFilterFreq: number;
    boomToneStart: number;
    boomToneEnd: number;
  };
}

export interface DevConfig {
  enemyHpMult: number;
  bossHpMult: number;
}

export interface GameOverData {
  win: boolean;
  wave: number;
  level: number;
  kills: number;
  gears: number;
  endless: boolean;
  difficulty?: DifficultyId;
  heroId?: string;
  bestWave?: number;
  isNewRecord?: boolean;
}

export interface GameEvents {
  onWaveFinished?: (wave: number) => void;
  onGameOver?: (data: GameOverData) => void;
}
