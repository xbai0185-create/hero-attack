import type { ElementType, HeroDef } from '../types/game';
import { HERO_POOL } from './constants';
import type { Player } from '../objects/Player';

export const ELEMENT_ORDER: readonly ElementType[] = ['fire', 'ice', 'lightning', 'earth'] as const;

export const ELEMENT_META: Record<ElementType, { name: string; color: number; hex: string }> = {
  fire: { name: '火', color: 0xef4444, hex: '#f87171' },
  ice: { name: '冰', color: 0x38bdf8, hex: '#38bdf8' },
  lightning: { name: '雷', color: 0xa855f7, hex: '#c084fc' },
  earth: { name: '土', color: 0xeab308, hex: '#facc15' }
};

/** 英雄差异化被动与主动技能集中配置 */
export const HERO_PASSIVE_CONFIG = {
  /** 科技天才：快速充能 + 护盾碎裂易伤窗口 */
  tech_genius: {
    shieldRegenDelay: 2.6,
    shieldRegenRate: 3.5,
    techAtkSpdBonus: 0.10,
    brokenShieldDmgTakenMult: 1.15
  },
  /** 元素法师 · 伊迪斯：元素共鸣 + 主动技能元素大轮盘 */
  edis: {
    elementUnlockLevels: [2, 4, 6] as readonly number[],
    wheelMinElements: 3,
    resonanceMax: 100,
    resonancePerHit: 8,
    arcWeaponResonanceMult: 1.45,
    exclusiveMatchResonanceMult: 1.5,
    teslaLightningDmgMult: 1.25,
    /** 四元素共鸣爆发参数 */
    fireRadius: 175,
    fireDmgRatio: 1.4,
    fireBurnSec: 3.0,
    fireBurnDpsRatio: 0.45,
    iceRadius: 195,
    iceDmgRatio: 1.15,
    iceSlowSec: 2.6,
    iceSlowMult: 0.55,
    lightningTargets: 5,
    lightningRange: 250,
    lightningDmgRatio: 1.25,
    earthRadius: 185,
    earthDmgRatio: 1.3,
    earthKnockback: 380,
    /** 主动技能：元素大轮盘 */
    wheelDuration: 6.0,
    wheelCooldown: 18.0,
    wheelSwitchInterval: 1.5,
    wheelResonanceMult: 1.8,
    wheelPulseRadiusRatio: 0.78,
    wheelPulseDmgRatio: 0.72,
    wheelFinalRadiusRatio: 1.42,
    wheelFinalDmgRatio: 1.95
  }
} as const;

export function getHeroDef(heroId?: string): HeroDef {
  return HERO_POOL.find(h => h.id === heroId) ?? HERO_POOL[0];
}

export function applyHeroProfile(player: Player, heroId?: string): HeroDef {
  const hero = getHeroDef(heroId);
  player.characterId = hero.id;
  player.stats = {
    ...hero.stats,
    hp: hero.stats.maxHp,
    shield: hero.stats.maxShield
  };
  if (hero.id === 'tech_genius') {
    player.shieldRegenDelayCfg = HERO_PASSIVE_CONFIG.tech_genius.shieldRegenDelay;
    player.shieldRegenRate = HERO_PASSIVE_CONFIG.tech_genius.shieldRegenRate;
  } else {
    player.shieldRegenDelayCfg = 4.2;
    player.shieldRegenRate = 2.6;
  }
  player.bodyColor = hero.colors.body;
  player.bootColor = hero.colors.boot;
  player.visorColor = hero.colors.visor;
  player.resetElementState();
  return hero;
}
