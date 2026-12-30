import type { HeroDef } from '../types/game';
import { HERO_POOL } from './constants';
import type { Player } from '../objects/Player';

/** 5 位可爱豆子英雄被动与主动技能集中配置 */
export const HERO_PASSIVE_CONFIG = {
  /** 科技天才：快速充能 + 护盾碎裂易伤 + 主动技「哨戒炮塔阵」 */
  tech_genius: {
    shieldRegenDelay: 2.6,
    shieldRegenRate: 3.5,
    techAtkSpdBonus: 0.10,
    brokenShieldDmgTakenMult: 1.15,
    activeCooldown: 13.5,
    activeShieldRestore: 14,
    activeOverclockSec: 4.0,
    activeKnockbackRadius: 175,
    turretDuration: 6.5,
    turretFireInterval: 0.34,
    turretFireIntervalUpgraded: 0.24,
    turretRange: 380,
    turretDmgBase: 16
  },
  /** 奇异豆博士：金色法阵自动格挡反击 + 主动技「时间回溯」 */
  mystic_doc: {
    barrierCd: 7.5,
    barrierCdUpgraded: 5.8,
    barrierPulseRadius: 195,
    barrierPulseDmgBase: 26,
    barrierKnockback: 360,
    activeCooldown: 16.0,
    activeCooldownUpgraded: 12.5,
    activeHeal: 12,
    activeFreezeRadius: 250,
    activeFreezeSec: 2.2
  },
  /** 雷霆小战神：移动蓄电触发落雷 + 主动技「雷霆砸地」 */
  thunder_bean: {
    chargePerMoveSec: 32,
    boltRadius: 135,
    boltDmgBase: 36,
    boltKnockback: 260,
    activeCooldown: 13.0,
    hammerSlamDuration: 1.15,
    slamRadius: 225,
    slamDmgBase: 42,
    slamKnockback: 400
  },
  /** 重炮铁憨憨：停步架炮增伤 + 主动技「全弹发射」 */
  heavy_cannon: {
    turretDelay: 0.50,
    turretDelayUpgraded: 0.35,
    turretDmgMult: 1.25,
    turretAtkSpdBonus: 0.18,
    activeCooldown: 12.5,
    salvoCount: 8,
    salvoDmgBase: 30,
    salvoSplash: 82
  },
  /** 霜晶企鹅豆：移动留霜减速 + 主动技「极寒新星」 */
  frost_penguin: {
    trailSpawnInterval: 0.22,
    trailRadius: 46,
    trailDuration: 2.2,
    trailSlowMult: 0.60,
    chillDmgBonus: 1.24,
    activeCooldown: 12.0,
    novaRadius: 245,
    novaFreezeSec: 2.0,
    novaSpeedSec: 3.0,
    novaDmgBase: 24
  },
  /** 泡泡收藏家：自动吸收弹幕凝泡 + 抵消近身攻击 + 主动技「泡泡大爆仓」 */
  bubble_keeper: {
    scanInterval: 0.5,
    absorbRadius: 65,
    absorbRadiusUpgraded: 90,
    bulletsPerBubble: 3,
    maxBubbles: 3,
    maxBubblesUpgraded: 5,
    passiveFallbackSec: 5.0,
    bubbleBonusDmg: 10,
    blockInvulnSec: 0.6,
    activeCooldown: 14.0,
    activeRadius: 210,
    activeBaseDmg: 36,
    activePerBubbleDmg: 8,
    activeFreezeSec: 3.0,
    chainRadius: 65,
    chainDmg: 24
  },
  /** 影子戏法师：影子替身吸仇恨 + 主动技「千影乱舞」 */
  shadow_trickster: {
    decoyInterval: 7.5,
    decoyDuration: 2.0,
    decoyDurationUpgraded: 3.0,
    decoyAggroRadius: 260,
    decoyExplodeRadius: 110,
    decoyExplodeDmg: 24,
    activeCooldown: 11.5,
    cloneCount: 4,
    cloneCountUpgraded: 6,
    cloneMinRadius: 85,
    cloneSpreadRadius: 170,
    cloneDuration: 2.4,
    cloneFireInterval: 0.8,
    cloneFireIntervalUpgraded: 0.5,
    cloneShotDmg: 12,
    cloneShotDmgUpgraded: 10,
    cloneExplodeRadius: 75,
    cloneExplodeDmg: 16,
    activeSpeedMult: 1.2
  },
  /** 磁铁矿工豆：环绕磁化铁屑 + 主动技「磁暴吸尘器」 */
  magnet_miner: {
    scrapInterval: 0.5,
    maxScraps: 3,
    maxScrapsUpgraded: 4,
    scrapDuration: 4.0,
    scrapOrbitRadius: 96,
    scrapHitCd: 0.42,
    scrapDmg: 5,
    vortexScrapMult: 2.5,
    magnetizeSec: 2.0,
    magnetizeDmgMult: 1.15,
    magnetizeDmgMultUpgraded: 1.20,
    activeCooldown: 12.5,
    vortexRadius: 210,
    vortexDuration: 2.0,
    reflectedDmg: 8,
    endBlastDmg: 30,
    endBlastKnockback: 420
  },
  /** 爆米花灶神：拾取齿轮抛爆米花 + 主动技「爆锅大出炉」 */
  popcorn_chef: {
    armorGainMult: 0.8,
    gearsPerTrigger: 3,
    gearsPerTriggerUpgraded: 2,
    triggerCooldown: 0.25,
    popcornCount: 3,
    popcornSplash: 65,
    popcornDmg: 14,
    potHeatPerStack: 0.04,
    potHeatMaxStacks: 3,
    potHeatDuration: 3.0,
    activeCooldown: 12.5,
    waveRadius: 195,
    waveRadiusUpgraded: 235,
    waveDmg: 36,
    salvoCount: 10,
    salvoCountUpgraded: 14,
    salvoSplash: 75,
    salvoDmg: 18,
    burnSec: 2.0,
    burnDps: 6,
    goldenDropChance: 0.25,
    goldenDropCd: 1.2,
    goldenHeal: 2,
    goldenCdReduce: 1.0
  },
  /** 星穹小魔女：暴击/命中蓄星坠流星 + 主动技「引力小黑洞」 */
  star_seer: {
    hitPerStar: 6,
    starGainCd: 0.6,
    starsNeeded: 4,
    starsNeededUpgraded: 3,
    meteorRadius: 95,
    meteorDmg: 24,
    activeCooldown: 19.0,
    bhDuration: 2.4,
    bhRadius: 290,
    bhRadiusUpgraded: 315,
    bhDps: 14,
    bhCollapseDmg: 64,
    bhVulnSec: 2.0,
    bhVulnMult: 1.10,
    tier3HitThreshold: 5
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
  player.resetHeroState();
  return hero;
}
