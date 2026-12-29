import type { EquippedWeapon, LevelUpOption, PlayerStats, ShopOffer, WeaponId, WeaponTier } from './game';

export interface SyncedWeaponState {
  defId: WeaponId;
  tier: WeaponTier;
  x: number;
  y: number;
  angle: number;
  kick: number;
}

export interface PlayerVisualState {
  playerId: string;
  seat: number;
  characterId: string;
  x: number;
  y: number;
  facing: number; // 1 = 右, -1 = 左
  walkPhase: number;
  hurtFlash: number;
  isAlive: boolean;
}

export interface MultiplayerPlayerState {
  playerId: string;
  playerName: string;
  seat: number;
  characterId: string;
  color: number;

  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;

  xp: number;
  nextXp: number;
  level: number;
  pendingLevelUps: number;
  gears: number;
  kills: number;

  stats: PlayerStats;
  weapons: EquippedWeapon[];
  shopOffers: Array<ShopOffer | null>;
  rerollCost: number;
  rerollCount: number;
  levelUpOptions: LevelUpOption[];
  pickedUpgrades: string[];

  isAlive: boolean;
  isReady: boolean;
  downed: boolean;
  reviveProgress: number;

  position: {
    x: number;
    y: number;
  };
  facing: number;
}

export interface DamageEvent {
  attackerId: string;
  targetId: string;
  damage: number;
  weaponId: string;
  eventId: string;
}
