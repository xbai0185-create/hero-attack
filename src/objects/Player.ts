import * as Phaser from 'phaser';
import type { PlayerStats, StatDelta } from '../types/game';
import { clamp, FEEL_CONFIG, INITIAL_PLAYER_STATS } from '../utils/constants';

/**
 * 玩家实体类（全员统一为无手、短脚、头身一体可爱豆子骨架，通过独立配件与浮游物区分轮廓）
 * - tech_genius: 科技天才（红金装甲豆子 + 蓝眼护目镜 + 方舟反应堆）
 * - mystic_doc: 奇异豆博士（深蓝法袍豆子 + 高领红披风 + 阿戈摩托绿眼 + 金色曼陀罗法阵）
 * - thunder_bean: 雷霆小战神（银灰战甲豆子 + 双翼维京头盔 + 悬浮迷你雷神锤）
 * - heavy_cannon: 重炮铁憨憨（宽体橄榄绿重装豆子 + 单眼雷达灯 + 双联肩炮）
 * - frost_penguin: 霜晶企鹅豆（蓝白企鹅豆子 + 橘色小鸭掌 + 毛球冰晶帽 + 飘逸围巾）
 */
export class Player {
  public x: number;
  public y: number;
  public readonly r = 27.4;
  public stats: PlayerStats;
  public invuln = 0;
  public hurtFlash = 0;
  public squash = 0;
  public walkPhase = 0;
  public shieldRegenDelay = 0;
  public shieldRegenDelayCfg = 4.2;
  public shieldRegenRate = 2.6;
  public lifestealCd = 0;
  public characterId = 'tech_genius';
  public facing: 1 | -1 = 1;
  /** 可选主色覆盖 */
  public bodyColor?: number;
  public bootColor?: number;
  public visorColor?: number;

  // === 统一英雄主动/被动运行时状态 ===
  /** 主动技能冷却（按 E 触发） */
  public activeCd = 0;
  /** 主动技能短暂增益计时（科技天才超载 / 企鹅豆加速） */
  public activeBuffTimer = 0;
  /** 奇异豆博士：金色法阵充能层数（0 或 1）与冷却计时 */
  public mysticBarrierReady = true;
  public mysticBarrierTimer = 0;
  /** 雷霆小战神：移动蓄电进度（0..100）与雷神锤砸地动画计时 */
  public staticCharge = 0;
  public hammerSlamTimer = 0;
  /** 重炮铁憨憨：停步架炮计时与状态 */
  public turretStandTime = 0;
  public turretActive = false;
  /** 霜晶企鹅豆：生成冰痕冷却 */
  public frostTrailTimer = 0;
  /** 泡泡收藏家：弹幕吸收进度、当前能量泡泡、扫描与保底计时、水波纹计时 */
  public bubbleProgress = 0;
  public bubbleCount = 0;
  public bubbleScanTimer = 0;
  public bubbleFallbackTimer = 0;
  public bubbleRippleTimer = 0;
  /** 影子戏法师：被动替身计时 */
  public shadowDecoyTimer = 0;
  /** 磁铁矿工豆：环绕铁屑数量与生成计时、磁暴剩余时间 */
  public magnetScrapCount = 0;
  public magnetScrapTimer = 0;
  public magnetVortexTimer = 0;
  /** 爆米花灶神：拾取齿轮计数、内置冷却、锅气层数与时间、黄金米花冷却 */
  public popcornGearCount = 0;
  public popcornCd = 0;
  public potHeatStacks = 0;
  public potHeatTimer = 0;
  public goldenDropCd = 0;
  /** 星穹小魔女：当前星点、命中计数、内置冷却 */
  public starStacks = 0;
  public starHitCount = 0;
  public starGainCd = 0;
  /** 角色专属升级阶数（0..3，在商店「角色升级」页签购买） */
  public coreUpgradeLevel = 0;

  constructor(x?: number, y?: number) {
    this.x = x ?? 0;
    this.y = y ?? 0;
    this.stats = { ...INITIAL_PLAYER_STATS };
  }

  public reset(): void {
    this.x = 0;
    this.y = 0;
    this.stats = { ...INITIAL_PLAYER_STATS };
    this.invuln = 0.8;
    this.hurtFlash = 0;
    this.squash = 0;
    this.walkPhase = 0;
    this.shieldRegenDelay = 0;
    this.lifestealCd = 0;
    this.coreUpgradeLevel = 0;
    this.resetHeroState();
  }

  public resetForWave(): void {
    this.x = 0;
    this.y = 0;
    this.stats.shield = this.stats.maxShield;
    this.invuln = 0.8;
    this.hurtFlash = 0;
    this.squash = 0;
    this.shieldRegenDelay = 0;
    this.turretStandTime = 0;
    this.turretActive = false;
    if (this.characterId === 'mystic_doc') {
      this.mysticBarrierReady = true;
      this.mysticBarrierTimer = 0;
    }
  }

  public resetHeroState(): void {
    this.activeCd = 0;
    this.activeBuffTimer = 0;
    this.mysticBarrierReady = true;
    this.mysticBarrierTimer = 0;
    this.staticCharge = 0;
    this.hammerSlamTimer = 0;
    this.turretStandTime = 0;
    this.turretActive = false;
    this.frostTrailTimer = 0;
    this.bubbleProgress = 0;
    this.bubbleCount = 0;
    this.bubbleScanTimer = 0;
    this.bubbleFallbackTimer = 0;
    this.bubbleRippleTimer = 0;
    this.shadowDecoyTimer = 2.0;
    this.magnetScrapCount = 0;
    this.magnetScrapTimer = 0;
    this.magnetVortexTimer = 0;
    this.popcornGearCount = 0;
    this.popcornCd = 0;
    this.potHeatStacks = 0;
    this.potHeatTimer = 0;
    this.goldenDropCd = 0;
    this.starStacks = 0;
    this.starHitCount = 0;
    this.starGainCd = 0;
  }

  public applyDelta(delta: StatDelta): void {
    if (delta.maxHp) {
      this.stats.maxHp = Math.max(20, this.stats.maxHp + delta.maxHp);
      this.stats.hp = delta.maxHp > 0
        ? Math.min(this.stats.maxHp, this.stats.hp + delta.maxHp)
        : Math.min(this.stats.maxHp, this.stats.hp);
    }
    if (delta.maxShield) {
      this.stats.maxShield = Math.max(0, this.stats.maxShield + delta.maxShield);
      this.stats.shield = Math.min(this.stats.maxShield, this.stats.shield + Math.max(0, delta.maxShield));
    }
    const keys: Array<Exclude<keyof StatDelta, 'maxHp' | 'maxShield'>> = [
      'speedPct', 'dmgPct', 'atkSpd', 'crit', 'armor', 'dodge', 'lifesteal', 'pickup', 'harvesting', 'luck'
    ];
    for (const k of keys) {
      const v = delta[k];
      if (v) this.stats[k] += v;
    }
    this.stats.dodge = clamp(this.stats.dodge, 0, 60);
  }

  public update(dt: number, moveX: number, moveY: number): void {
    if (this.invuln > 0) this.invuln = Math.max(0, this.invuln - dt);
    if (this.hurtFlash > 0) this.hurtFlash = Math.max(0, this.hurtFlash - dt);
    if (this.squash > 0) this.squash = Math.max(0, this.squash - dt * FEEL_CONFIG.visual.squashDecay);
    if (this.lifestealCd > 0) this.lifestealCd = Math.max(0, this.lifestealCd - dt);
    if (this.activeCd > 0) this.activeCd = Math.max(0, this.activeCd - dt);
    if (this.activeBuffTimer > 0) this.activeBuffTimer = Math.max(0, this.activeBuffTimer - dt);
    if (this.hammerSlamTimer > 0) this.hammerSlamTimer = Math.max(0, this.hammerSlamTimer - dt);
    if (this.bubbleRippleTimer > 0) this.bubbleRippleTimer = Math.max(0, this.bubbleRippleTimer - dt);
    if (this.magnetVortexTimer > 0) this.magnetVortexTimer = Math.max(0, this.magnetVortexTimer - dt);
    if (this.popcornCd > 0) this.popcornCd = Math.max(0, this.popcornCd - dt);
    if (this.goldenDropCd > 0) this.goldenDropCd = Math.max(0, this.goldenDropCd - dt);
    if (this.starGainCd > 0) this.starGainCd = Math.max(0, this.starGainCd - dt);
    if (this.potHeatTimer > 0) {
      this.potHeatTimer = Math.max(0, this.potHeatTimer - dt);
      if (this.potHeatTimer <= 0) this.potHeatStacks = 0;
    }

    if (this.shieldRegenDelay > 0) {
      this.shieldRegenDelay = Math.max(0, this.shieldRegenDelay - dt);
    } else if (this.stats.shield < this.stats.maxShield) {
      this.stats.shield = Math.min(this.stats.maxShield, this.stats.shield + this.shieldRegenRate * dt);
    }

    const len = Math.hypot(moveX, moveY);
    let nx = moveX;
    let ny = moveY;
    if (len > 1) {
      nx /= len;
      ny /= len;
    }
    const heroSpeedMult = this.characterId === 'frost_penguin' && this.activeBuffTimer > 0
      ? 1.35
      : this.characterId === 'shadow_trickster' && this.activeBuffTimer > 0
        ? 1.2
        : this.characterId === 'popcorn_chef' && this.potHeatStacks > 0
          ? 1 + this.potHeatStacks * 0.04
          : 1.0;
    const spd = this.stats.baseSpeed * Math.max(0.55, 1 + this.stats.speedPct / 100) * heroSpeedMult;
    this.x += nx * spd * dt;
    this.y += ny * spd * dt;

    if (len > 0.08) this.walkPhase += dt * 13;
    else this.walkPhase = 0;
    if (Math.abs(nx) > 0.05) this.facing = nx < 0 ? -1 : 1;
  }

  public draw(g: Phaser.GameObjects.Graphics, animT: number): void {
    switch (this.characterId) {
      case 'mystic_doc':
        this.drawMysticDoc(g, animT);
        break;
      case 'thunder_bean':
        this.drawThunderBean(g, animT);
        break;
      case 'heavy_cannon':
        this.drawHeavyCannon(g, animT);
        break;
      case 'frost_penguin':
        this.drawFrostPenguin(g, animT);
        break;
      case 'bubble_keeper':
        this.drawBubbleKeeper(g, animT);
        break;
      case 'shadow_trickster':
        this.drawShadowTrickster(g, animT);
        break;
      case 'magnet_miner':
        this.drawMagnetMiner(g, animT);
        break;
      case 'popcorn_chef':
        this.drawPopcornChef(g, animT);
        break;
      case 'star_seer':
        this.drawStarSeer(g, animT);
        break;
      default:
        this.drawTechGenius(g, animT);
        break;
    }
  }

  private drawShieldRing(g: Phaser.GameObjects.Graphics, animT: number, brokenWarn = false): void {
    if (this.stats.shield > 0) {
      const alpha = 0.28 + Math.sin(animT * 4) * 0.08;
      g.fillStyle(0x22d3ee, 0.06);
      g.fillCircle(this.x, this.y, this.r + 12);
      g.lineStyle(3.0, 0x22d3ee, alpha);
      g.strokeCircle(this.x, this.y, this.r + 12);
    } else if (brokenWarn && this.stats.maxShield > 0) {
      const warnAlpha = 0.18 + Math.sin(animT * 10) * 0.12;
      g.lineStyle(2, 0xef4444, warnAlpha);
      g.strokeCircle(this.x, this.y, this.r + 10);
    }
  }

  private drawShadow(g: Phaser.GameObjects.Graphics, k: number, widthMult = 1.75): void {
    g.fillStyle(0x2a3347, 0.16);
    g.fillEllipse(this.x, this.y + this.r + 6 * k, this.r * widthMult, 13 * k);
  }

  /** 科技天才：可爱风红金装甲豆子 */
  private drawTechGenius(g: Phaser.GameObjects.Graphics, animT: number): void {
    const k = this.r / 22;
    const bounce = Math.abs(Math.sin(this.walkPhase)) * 4 * k;
    const fOff = Math.sin(this.walkPhase) * 4 * k;
    const sq = this.squash;
    const rx = this.r * (1 + sq * 0.45);
    const ry = this.r * (1 - sq * 0.35);
    const cx = this.x;
    const cy = this.y - bounce;
    const faceOff = this.facing * 2 * k;

    this.drawShieldRing(g, animT, true);
    if (this.activeBuffTimer > 0) {
      g.lineStyle(2.6, 0xf97316, 0.45 + Math.sin(animT * 14) * 0.25);
      g.strokeCircle(this.x, this.y, this.r + 16);
    }
    this.drawShadow(g, k);

    // 短靴
    g.fillStyle(this.bootColor ?? 0xd93848, 1);
    g.fillEllipse(cx - 8 * k, cy + ry - 2 * k + fOff * 0.4, 14 * k, 10 * k);
    g.fillEllipse(cx + 8 * k, cy + ry - 2 * k - fOff * 0.4, 14 * k, 10 * k);

    // 圆润身体
    const flash = this.hurtFlash > 0;
    g.fillStyle(flash ? 0xffffff : (this.bodyColor ?? 0xff4757), 1);
    g.lineStyle(3.2, 0x2a3347, 1);
    g.fillRoundedRect(cx - rx, cy - ry, rx * 2, ry * 2.02, rx * 0.88);
    g.strokeRoundedRect(cx - rx, cy - ry, rx * 2, ry * 2.02, rx * 0.88);
    if (flash) return;

    // 面甲
    g.fillStyle(this.visorColor ?? 0xffcb47, 1);
    g.lineStyle(2.2, 0x334155, 0.85);
    g.fillRoundedRect(cx - rx * 0.68 + faceOff * 0.4, cy - ry * 0.58, rx * 1.36, ry * 0.96, 11 * k);
    g.strokeRoundedRect(cx - rx * 0.68 + faceOff * 0.4, cy - ry * 0.58, rx * 1.36, ry * 0.96, 11 * k);

    // 护目镜与发光眼
    g.fillStyle(0x1e293b, 1);
    g.fillRoundedRect(cx - rx * 0.55 + faceOff * 0.6, cy - ry * 0.25, rx * 1.1, ry * 0.42, 7 * k);
    const eyeH = (this.invuln > 0.25 ? 4 : 6.5) * k;
    g.fillStyle(0x67e8f9, 1);
    g.fillEllipse(cx - 7 * k + faceOff, cy - ry * 0.04, 9 * k, eyeH);
    g.fillEllipse(cx + 7 * k + faceOff, cy - ry * 0.04, 9 * k, eyeH);
    g.fillStyle(0xffffff, 1);
    g.fillCircle(cx - 8.5 * k + faceOff, cy - ry * 0.09, 1.5 * k);
    g.fillCircle(cx + 5.5 * k + faceOff, cy - ry * 0.09, 1.5 * k);

    // 胸口方舟反应堆
    g.fillStyle(0x0ea5e9, 1);
    g.fillCircle(cx + faceOff * 0.3, cy + ry * 0.56, 6.5 * k);
    g.fillStyle(0xe0f7ff, 1);
    g.fillCircle(cx + faceOff * 0.3, cy + ry * 0.56, 3.6 * k);

    // 高光
    g.fillStyle(0xffffff, 0.42);
    g.fillEllipse(cx - 8 * k, cy - ry * 0.72, 13 * k, 6 * k);
  }

  /** 奇异豆博士：无手短脚深蓝法袍豆子 + 高领红披风 + 阿戈摩托绿眼 + 悬浮金色曼陀罗法阵 */
  private drawMysticDoc(g: Phaser.GameObjects.Graphics, animT: number): void {
    const k = this.r / 22;
    const bounce = Math.abs(Math.sin(this.walkPhase)) * 3.5 * k;
    const fOff = Math.sin(this.walkPhase) * 3.8 * k;
    const sq = this.squash;
    const rx = this.r * (1 + sq * 0.4);
    const ry = this.r * (1 - sq * 0.32);
    const cx = this.x;
    const cy = this.y - bounce;
    const faceOff = this.facing * 2 * k;
    const flash = this.hurtFlash > 0;

    this.drawShieldRing(g, animT);
    this.drawShadow(g, k, 1.85);

    // 背后魔浮红色斗篷（大立领 + 飘逸下摆）
    const capeWave = Math.sin(animT * 5) * 3 * k;
    g.fillStyle(0xb91c1c, 1);
    g.lineStyle(2.8, 0x450a0a, 1);
    g.beginPath();
    g.moveTo(cx - rx * 1.16, cy - ry * 0.85);
    g.lineTo(cx - rx * 0.65, cy - ry * 1.16);
    g.lineTo(cx + rx * 0.65, cy - ry * 1.16);
    g.lineTo(cx + rx * 1.16, cy - ry * 0.85);
    g.lineTo(cx + rx * 1.24 + capeWave * 0.5, cy + ry * 0.92);
    g.lineTo(cx + capeWave, cy + ry * 0.72);
    g.lineTo(cx - rx * 1.24 + capeWave * 0.5, cy + ry * 0.92);
    g.closePath();
    g.fillPath();
    g.strokePath();
    // 披风金边
    g.lineStyle(1.8, 0xfbbf24, 0.85);
    g.lineBetween(cx - rx * 1.1, cy - ry * 0.8, cx - rx * 0.62, cy - ry * 1.1);
    g.lineBetween(cx + rx * 1.1, cy - ry * 0.8, cx + rx * 0.62, cy - ry * 1.1);

    // 短棕靴
    g.fillStyle(this.bootColor ?? 0x78350f, 1);
    g.fillEllipse(cx - 8 * k, cy + ry - 1.5 * k + fOff * 0.4, 13 * k, 9.5 * k);
    g.fillEllipse(cx + 8 * k, cy + ry - 1.5 * k - fOff * 0.4, 13 * k, 9.5 * k);

    // 圆润深蓝法袍豆子身体（头身一体）
    g.fillStyle(flash ? 0xffffff : (this.bodyColor ?? 0x1e3a8a), 1);
    g.lineStyle(3.2, 0x0f172a, 1);
    g.fillRoundedRect(cx - rx, cy - ry, rx * 2, ry * 2.02, rx * 0.88);
    g.strokeRoundedRect(cx - rx, cy - ry, rx * 2, ry * 2.02, rx * 0.88);

    if (!flash) {
      // 深色小发帽 + 标志性双侧银白鬓角
      g.fillStyle(0x1e293b, 1);
      g.fillEllipse(cx, cy - ry * 0.72, rx * 1.38, ry * 0.62);
      g.fillStyle(0xe2e8f0, 1);
      g.fillEllipse(cx - rx * 0.62, cy - ry * 0.56, 8 * k, 5.5 * k);
      g.fillEllipse(cx + rx * 0.62, cy - ry * 0.56, 8 * k, 5.5 * k);

      // Q版脸部
      g.fillStyle(0xfde6d2, 1);
      g.lineStyle(2.0, 0x334155, 0.75);
      g.fillRoundedRect(cx - rx * 0.62 + faceOff * 0.4, cy - ry * 0.48, rx * 1.24, ry * 0.76, 10 * k);
      g.strokeRoundedRect(cx - rx * 0.62 + faceOff * 0.4, cy - ry * 0.48, rx * 1.24, ry * 0.76, 10 * k);

      // 眼睛与标志性小山羊胡
      g.fillStyle(0x0f172a, 1);
      g.fillCircle(cx - 6.5 * k + faceOff, cy - ry * 0.14, 3.0 * k);
      g.fillCircle(cx + 6.5 * k + faceOff, cy - ry * 0.14, 3.0 * k);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(cx - 7.5 * k + faceOff, cy - ry * 0.18, 1.1 * k);
      g.fillCircle(cx + 5.5 * k + faceOff, cy - ry * 0.18, 1.1 * k);
      // 可爱小胡子
      g.lineStyle(2.0, 0x1e293b, 0.9);
      g.lineBetween(cx - 3.5 * k + faceOff, cy + ry * 0.12, cx + 3.5 * k + faceOff, cy + ry * 0.12);
      g.fillStyle(0x1e293b, 1);
      g.fillCircle(cx + faceOff, cy + ry * 0.18, 2.0 * k);

      // 胸口交叉法袍带 + 阿戈摩托之眼（发光绿宝石）
      g.lineStyle(2.4, 0xfbbf24, 0.9);
      g.lineBetween(cx - rx * 0.55, cy + ry * 0.28, cx + rx * 0.55, cy + ry * 0.85);
      g.fillStyle(0xd97706, 1);
      g.fillEllipse(cx + faceOff * 0.3, cy + ry * 0.55, 13 * k, 8.5 * k);
      g.fillStyle(0x10b981, 1);
      g.fillCircle(cx + faceOff * 0.3, cy + ry * 0.55, 4.2 * k);
      g.fillStyle(0xd1fae5, 1);
      g.fillCircle(cx + faceOff * 0.3 - 1 * k, cy + ry * 0.55 - 1 * k, 1.5 * k);
    }

    // 两侧悬浮金色曼陀罗法阵（法阵就绪时高亮旋转；冷却中绘制细金色凝聚进度弧）
    if (this.mysticBarrierReady) {
      for (const side of [-1, 1] as const) {
        const mx = cx + side * (rx + 12 * k);
        const my = cy + Math.sin(animT * 4 + side) * 4 * k;
        const mr = 9.5 * k;
        g.lineStyle(2.2, 0xfbbf24, 0.92);
        g.strokeCircle(mx, my, mr);
        const a = animT * 3.4 * side;
        const px = Math.cos(a) * (mr * 0.72);
        const py = Math.sin(a) * (mr * 0.72);
        g.lineStyle(1.4, 0xfef08a, 0.85);
        g.lineBetween(mx - px, my - py, mx + px, my + py);
        g.lineBetween(mx + py, my - px, mx - py, my + px);
      }
    } else if (this.mysticBarrierTimer > 0) {
      const maxCd = this.coreUpgradeLevel >= 1 ? 5.5 : 7.0;
      const pct = clamp(1 - this.mysticBarrierTimer / maxCd, 0, 1);
      g.lineStyle(2.4, 0xfbbf24, 0.48);
      g.beginPath();
      g.arc(this.x, this.y, this.r + 15, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
      g.strokePath();
    }
  }

  /** 雷霆小战神：无手短脚银灰战甲豆子 + 双翼头盔 + 悬浮迷你雷神锤 */
  private drawThunderBean(g: Phaser.GameObjects.Graphics, animT: number): void {
    const k = this.r / 22;
    const bounce = Math.abs(Math.sin(this.walkPhase)) * 4.5 * k;
    const fOff = Math.sin(this.walkPhase) * 4.2 * k;
    const sq = this.squash;
    const rx = this.r * (1 + sq * 0.42);
    const ry = this.r * (1 - sq * 0.34);
    const cx = this.x;
    const cy = this.y - bounce;
    const faceOff = this.facing * 2 * k;
    const flash = this.hurtFlash > 0;

    this.drawShieldRing(g, animT);
    // 蓄电进度弧（满 100% 时闪亮全环提示下一击落雷）
    if (this.staticCharge > 5) {
      const pct = clamp(this.staticCharge / 100, 0, 1);
      g.lineStyle(this.staticCharge >= 100 ? 3.2 : 2.4, 0x38bdf8, this.staticCharge >= 100 ? 0.8 + Math.sin(animT * 14) * 0.2 : 0.65);
      g.beginPath();
      g.arc(this.x, this.y, this.r + 14, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
      g.strokePath();
    }
    this.drawShadow(g, k);

    // 背后暗红短披风
    const capeWave = Math.sin(animT * 6) * 2.5 * k;
    g.fillStyle(0x991b1b, 1);
    g.lineStyle(2.4, 0x450a0a, 1);
    g.fillRoundedRect(cx - rx * 0.92 + capeWave * 0.3, cy - ry * 0.25, rx * 1.84, ry * 1.15, 8 * k);
    g.strokeRoundedRect(cx - rx * 0.92 + capeWave * 0.3, cy - ry * 0.25, rx * 1.84, ry * 1.15, 8 * k);

    // 短靴
    g.fillStyle(this.bootColor ?? 0x991b1b, 1);
    g.fillEllipse(cx - 8 * k, cy + ry - 1.5 * k + fOff * 0.4, 14 * k, 10 * k);
    g.fillEllipse(cx + 8 * k, cy + ry - 1.5 * k - fOff * 0.4, 14 * k, 10 * k);

    // 圆润银灰战甲豆子
    g.fillStyle(flash ? 0xffffff : (this.bodyColor ?? 0x64748b), 1);
    g.lineStyle(3.2, 0x1e293b, 1);
    g.fillRoundedRect(cx - rx, cy - ry, rx * 2, ry * 2.02, rx * 0.88);
    g.strokeRoundedRect(cx - rx, cy - ry, rx * 2, ry * 2.02, rx * 0.88);

    if (!flash) {
      // 双翼维京头盔
      g.fillStyle(0xcbd5e1, 1);
      g.lineStyle(2.2, 0x334155, 1);
      g.fillEllipse(cx, cy - ry * 0.72, rx * 1.52, ry * 0.65);
      g.strokeEllipse(cx, cy - ry * 0.72, rx * 1.52, ry * 0.65);
      // 两侧小银翼
      for (const side of [-1, 1] as const) {
        g.fillStyle(0xf8fafc, 1);
        g.beginPath();
        g.moveTo(cx + side * rx * 0.78, cy - ry * 0.75);
        g.lineTo(cx + side * rx * 1.28, cy - ry * 1.18);
        g.lineTo(cx + side * rx * 1.05, cy - ry * 0.56);
        g.closePath();
        g.fillPath();
        g.strokePath();
      }

      // 脸部与电眼
      g.fillStyle(0xfee2c5, 1);
      g.fillRoundedRect(cx - rx * 0.62 + faceOff * 0.4, cy - ry * 0.42, rx * 1.24, ry * 0.7, 9 * k);
      g.fillStyle(0x38bdf8, 1);
      g.fillEllipse(cx - 7 * k + faceOff, cy - ry * 0.08, 8 * k, 5.5 * k);
      g.fillEllipse(cx + 7 * k + faceOff, cy - ry * 0.08, 8 * k, 5.5 * k);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(cx - 8 * k + faceOff, cy - ry * 0.11, 1.6 * k);
      g.fillCircle(cx + 6 * k + faceOff, cy - ry * 0.11, 1.6 * k);

      // 胸甲6枚银圆扣
      g.fillStyle(0xe2e8f0, 1);
      for (const rowY of [0.36, 0.66]) {
        g.fillCircle(cx - 7.5 * k, cy + ry * rowY, 3.2 * k);
        g.fillCircle(cx + 7.5 * k, cy + ry * rowY, 3.2 * k);
      }
    }

    // 悬浮绕身迷你雷神锤（技能期间：高举蓄力放大 → 轰然砸地 → 持续余震电弧与双重光环）
    if (this.hammerSlamTimer > 0) {
      const dur = 1.15;
      const p = clamp(1 - this.hammerSlamTimer / dur, 0, 1);
      const impactX = cx + this.facing * (rx + 18 * k);
      const impactY = cy + ry + 2 * k;
      const topX = cx + this.facing * (rx * 0.4);
      const topY = cy - ry - 26 * k;

      let hx: number;
      let hy: number;
      let hScale: number;
      if (p < 0.22) {
        const upT = p / 0.22;
        hx = topX;
        hy = topY - Math.sin(upT * Math.PI * 0.5) * 12 * k;
        hScale = 1.2 + upT * 0.8;
      } else if (p < 0.36) {
        const downT = (p - 0.22) / 0.14;
        const eased = downT * downT;
        hx = topX + (impactX - topX) * eased;
        hy = topY + (impactY - topY) * eased;
        hScale = 2.0;
      } else {
        const holdT = (p - 0.36) / 0.64;
        hx = impactX;
        hy = impactY - Math.sin(holdT * Math.PI * 3) * 2.5 * k * (1 - holdT);
        hScale = 2.0 - holdT * 0.72;
      }

      // 砸地雷电拖尾轨迹
      const trailAlpha = clamp((1 - p) * 1.4, 0, 1);
      if (p >= 0.20) {
        g.lineStyle(5.5 * k, 0x38bdf8, 0.72 * trailAlpha);
        g.lineBetween(topX, topY, hx, hy);
        g.lineStyle(2.4 * k, 0xf0f9ff, 0.92 * trailAlpha);
        g.lineBetween(topX, topY, hx, hy);
      }

      // 落点双重雷电冲击环与持续十字电弧火花
      if (p >= 0.34) {
        const impP = clamp((p - 0.34) / 0.66, 0, 1);
        const impR = (20 + impP * 68) * k;
        const impA = (1 - impP) * 0.92;
        g.lineStyle(4.2 * k, 0x38bdf8, impA);
        g.strokeCircle(impactX, impactY, impR);
        // 内层余震脉动电环
        const innerR = (14 + ((impP * 2.1) % 1) * 34) * k;
        g.lineStyle(2.4 * k, 0xbae6fd, impA * 0.75);
        g.strokeCircle(impactX, impactY, innerR);
        // 十字电弧火花
        g.lineStyle(2.6 * k, 0xe0f2fe, impA);
        const sp = impR * 0.8;
        g.lineBetween(impactX - sp, impactY, impactX + sp, impactY);
        g.lineBetween(impactX, impactY - sp * 0.68, impactX, impactY + sp * 0.68);
      }

      // 发光放大版雷神锤本体
      g.fillStyle(0x38bdf8, 0.38 * trailAlpha);
      g.fillCircle(hx, hy, 17 * k * hScale);
      g.fillStyle(0x78350f, 1);
      g.fillRect(hx - 2.0 * k * hScale, hy + 2.5 * k * hScale, 4.0 * k * hScale, 10 * k * hScale);
      g.fillStyle(0xbae6fd, 1);
      g.lineStyle(2.0, 0x0c4a6e, 1);
      g.fillRoundedRect(hx - 8 * k * hScale, hy - 5.5 * k * hScale, 16 * k * hScale, 9 * k * hScale, 2.5 * k);
      g.strokeRoundedRect(hx - 8 * k * hScale, hy - 5.5 * k * hScale, 16 * k * hScale, 9 * k * hScale, 2.5 * k);
    } else {
      const ha = animT * 2.8;
      const hx = cx + Math.cos(ha) * (rx + 15 * k);
      const hy = cy + Math.sin(ha) * 9 * k - 3 * k;
      g.fillStyle(0x78350f, 1);
      g.fillRect(hx - 1.8 * k, hy + 2 * k, 3.6 * k, 9 * k);
      g.fillStyle(this.staticCharge >= 100 ? 0x38bdf8 : 0x94a3b8, 1);
      g.lineStyle(1.8, 0x1e293b, 1);
      g.fillRoundedRect(hx - 7 * k, hy - 5 * k, 14 * k, 8 * k, 2 * k);
      g.strokeRoundedRect(hx - 7 * k, hy - 5 * k, 14 * k, 8 * k, 2 * k);
    }
  }

  /** 重炮铁憨憨：宽体橄榄绿无手短脚重装豆子 + 单眼雷达灯 + 双联肩炮 */
  private drawHeavyCannon(g: Phaser.GameObjects.Graphics, animT: number): void {
    const k = this.r / 22;
    const bounce = this.turretActive ? 0 : Math.abs(Math.sin(this.walkPhase)) * 2.6 * k;
    const fOff = this.turretActive ? 0 : Math.sin(this.walkPhase) * 3.0 * k;
    const sq = this.squash;
    const rx = this.r * 1.12 * (1 + sq * 0.38);
    const ry = this.r * 0.98 * (1 - sq * 0.28);
    const cx = this.x;
    const cy = this.y - bounce;
    const faceOff = this.facing * 2 * k;
    const flash = this.hurtFlash > 0;

    // 架炮黄色蓄力收紧环 / 稳固锁定圈
    if (this.turretActive) {
      g.lineStyle(3.2, 0xfacc15, 0.58 + Math.sin(animT * 8) * 0.2);
      g.strokeCircle(this.x, this.y, this.r + 17);
    } else if (this.turretStandTime > 0.08) {
      const delay = this.coreUpgradeLevel >= 1 ? 0.35 : 0.55;
      const pct = clamp(this.turretStandTime / delay, 0, 1);
      g.lineStyle(2.2, 0xfacc15, 0.45);
      g.strokeCircle(this.x, this.y, this.r + 28 - pct * 11);
    }
    this.drawShieldRing(g, animT);
    this.drawShadow(g, k, 2.0);

    // 两侧双联装肩炮（固定在身体两侧，无手）
    for (const side of [-1, 1] as const) {
      const px = cx + side * (rx + 4 * k);
      const py = cy - ry * 0.12;
      g.fillStyle(0x334155, 1);
      g.lineStyle(2.0, 0x0f172a, 1);
      g.fillRoundedRect(px - 6 * k, py - 10 * k, 12 * k, 20 * k, 3 * k);
      g.strokeRoundedRect(px - 6 * k, py - 10 * k, 12 * k, 20 * k, 3 * k);
      g.fillStyle(this.turretActive ? 0xfacc15 : 0xf97316, 1);
      g.fillCircle(px, py - 5 * k, 3.0 * k);
    }

    // 粗短履带灰靴
    g.fillStyle(this.bootColor ?? 0x334155, 1);
    g.fillRoundedRect(cx - 16 * k, cy + ry - 5 * k + fOff * 0.3, 13 * k, 10 * k, 4 * k);
    g.fillRoundedRect(cx + 3 * k, cy + ry - 5 * k - fOff * 0.3, 13 * k, 10 * k, 4 * k);

    // 略胖的方圆橄榄绿豆子主体
    g.fillStyle(flash ? 0xffffff : (this.bodyColor ?? 0x4d7c0f), 1);
    g.lineStyle(3.4, 0x1e293b, 1);
    g.fillRoundedRect(cx - rx, cy - ry, rx * 2, ry * 2.02, rx * 0.72);
    g.strokeRoundedRect(cx - rx, cy - ry, rx * 2, ry * 2.02, rx * 0.72);

    if (!flash) {
      // 头顶迷你天线雷达
      g.lineStyle(2.5, 0x334155, 1);
      g.lineBetween(cx + rx * 0.45, cy - ry * 0.92, cx + rx * 0.62, cy - ry * 1.26);
      g.fillStyle(this.turretActive ? 0xfacc15 : 0xef4444, 1);
      g.fillCircle(cx + rx * 0.62, cy - ry * 1.26, 3.5 * k);

      // 单眼琥珀雷达探照灯
      g.fillStyle(0x1e293b, 1);
      g.fillRoundedRect(cx - rx * 0.65 + faceOff * 0.4, cy - ry * 0.36, rx * 1.3, ry * 0.52, 8 * k);
      g.fillStyle(this.visorColor ?? 0xfacc15, 1);
      g.fillCircle(cx + faceOff * 1.3, cy - ry * 0.1, 8.2 * k);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(cx + faceOff * 1.3 - 2.2 * k, cy - ry * 0.1 - 2.2 * k, 2.2 * k);

      // 胸前暗金装甲条
      g.fillStyle(0xd97706, 0.92);
      g.fillRoundedRect(cx - rx * 0.52, cy + ry * 0.38, rx * 1.04, 7 * k, 3 * k);
    }
  }

  /** 霜晶企鹅豆：蓝白肚皮圆豆子 + 橘色小鸭掌 + 毛球针织帽 + 飘逸浅蓝围巾 */
  private drawFrostPenguin(g: Phaser.GameObjects.Graphics, animT: number): void {
    const k = this.r / 22;
    const bounce = Math.abs(Math.sin(this.walkPhase)) * 4.5 * k;
    const fOff = Math.sin(this.walkPhase) * 4.8 * k;
    const sq = this.squash;
    const rx = this.r * (1 + sq * 0.45);
    const ry = this.r * (1 - sq * 0.35);
    const cx = this.x;
    const cy = this.y - bounce;
    const faceOff = this.facing * 2.2 * k;
    const flash = this.hurtFlash > 0;

    this.drawShieldRing(g, animT);
    if (this.activeBuffTimer > 0) {
      g.lineStyle(2.8, 0x38bdf8, 0.5 + Math.sin(animT * 12) * 0.25);
      g.strokeCircle(this.x, this.y, this.r + 15);
    }
    this.drawShadow(g, k);

    // 橘色小鸭掌短脚
    g.fillStyle(this.bootColor ?? 0xf97316, 1);
    g.lineStyle(2.0, 0x7c2d12, 0.8);
    g.fillEllipse(cx - 8.5 * k, cy + ry - 1 * k + fOff * 0.45, 14.5 * k, 9 * k);
    g.strokeEllipse(cx - 8.5 * k, cy + ry - 1 * k + fOff * 0.45, 14.5 * k, 9 * k);
    g.fillEllipse(cx + 8.5 * k, cy + ry - 1 * k - fOff * 0.45, 14.5 * k, 9 * k);
    g.strokeEllipse(cx + 8.5 * k, cy + ry - 1 * k - fOff * 0.45, 14.5 * k, 9 * k);

    // 圆润冰蓝企鹅豆子身体
    g.fillStyle(flash ? 0xffffff : (this.bodyColor ?? 0x0284c7), 1);
    g.lineStyle(3.2, 0x0c4a6e, 1);
    g.fillRoundedRect(cx - rx, cy - ry, rx * 2, ry * 2.02, rx * 0.92);
    g.strokeRoundedRect(cx - rx, cy - ry, rx * 2, ry * 2.02, rx * 0.92);

    if (!flash) {
      // 白色圆肚皮与脸颊一体
      g.fillStyle(0xf0f9ff, 1);
      g.fillEllipse(cx + faceOff * 0.3, cy + ry * 0.14, rx * 1.48, ry * 1.45);

      // 黑亮圆眼 + 橘色小扁嘴
      g.fillStyle(0x0f172a, 1);
      g.fillCircle(cx - 7 * k + faceOff, cy - ry * 0.1, 3.6 * k);
      g.fillCircle(cx + 7 * k + faceOff, cy - ry * 0.1, 3.6 * k);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(cx - 8 * k + faceOff, cy - ry * 0.15, 1.3 * k);
      g.fillCircle(cx + 6 * k + faceOff, cy - ry * 0.15, 1.3 * k);
      g.fillStyle(0xfb923c, 1);
      g.fillEllipse(cx + faceOff, cy + ry * 0.08, 9 * k, 5.2 * k);

      // 飘逸浅蓝围巾
      const sw = Math.sin(animT * 6) * 3 * k;
      g.fillStyle(0x38bdf8, 1);
      g.lineStyle(1.8, 0x0369a1, 1);
      g.fillRoundedRect(cx - rx * 0.95, cy + ry * 0.22, rx * 1.9, 8 * k, 4 * k);
      g.strokeRoundedRect(cx - rx * 0.95, cy + ry * 0.22, rx * 1.9, 8 * k, 4 * k);
      g.fillRoundedRect(cx - this.facing * rx * 0.92 + sw * 0.5, cy + ry * 0.28, 9 * k, 15 * k, 4 * k);

      // 头顶冰蓝毛球针织帽
      g.fillStyle(0x38bdf8, 1);
      g.lineStyle(2.2, 0x0c4a6e, 1);
      g.fillEllipse(cx, cy - ry * 0.82, rx * 1.48, ry * 0.56);
      g.strokeEllipse(cx, cy - ry * 0.82, rx * 1.48, ry * 0.56);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(cx, cy - ry * 1.2, 6.2 * k);
      g.strokeCircle(cx, cy - ry * 1.2, 6.2 * k);
    }
  }

  /** 泡泡收藏家：粉紫豆子 + 奶白鞋 + 湖蓝眼 + 泡泡头罩 + 小泡泡瓶 + 环绕透明/金色泡泡 */
  private drawBubbleKeeper(g: Phaser.GameObjects.Graphics, animT: number): void {
    const k = this.r / 22;
    const bounce = Math.abs(Math.sin(this.walkPhase)) * 4 * k;
    const fOff = Math.sin(this.walkPhase) * 3.8 * k;
    const sq = this.squash;
    const rx = this.r * (1 + sq * 0.42);
    const ry = this.r * (1 - sq * 0.34);
    const cx = this.x;
    const cy = this.y - bounce;
    const faceOff = this.facing * 2 * k;
    const flash = this.hurtFlash > 0;

    this.drawShieldRing(g, animT);
    if (this.bubbleRippleTimer > 0) {
      const p = 1 - this.bubbleRippleTimer / 0.35;
      g.lineStyle(2.6, 0x7dd3fc, (1 - p) * 0.85);
      g.strokeCircle(cx, cy, this.r + 12 + p * 28);
    }
    this.drawShadow(g, k);

    // 背后小型泡泡瓶
    g.fillStyle(0x93c5fd, 0.85);
    g.lineStyle(2.0, 0x3b82f6, 0.9);
    g.fillRoundedRect(cx - this.facing * (rx + 2 * k) - 6 * k, cy - ry * 0.25, 12 * k, 18 * k, 5 * k);
    g.strokeRoundedRect(cx - this.facing * (rx + 2 * k) - 6 * k, cy - ry * 0.25, 12 * k, 18 * k, 5 * k);
    g.fillStyle(0xfefce8, 1);
    g.fillRoundedRect(cx - this.facing * (rx + 2 * k) - 4 * k, cy - ry * 0.42, 8 * k, 5 * k, 2 * k);

    // 奶白短鞋
    g.fillStyle(this.bootColor ?? 0xfefce8, 1);
    g.lineStyle(1.8, 0x6b21a8, 0.7);
    g.fillEllipse(cx - 8 * k, cy + ry - 1.5 * k + fOff * 0.4, 13.5 * k, 9.5 * k);
    g.strokeEllipse(cx - 8 * k, cy + ry - 1.5 * k + fOff * 0.4, 13.5 * k, 9.5 * k);
    g.fillEllipse(cx + 8 * k, cy + ry - 1.5 * k - fOff * 0.4, 13.5 * k, 9.5 * k);
    g.strokeEllipse(cx + 8 * k, cy + ry - 1.5 * k - fOff * 0.4, 13.5 * k, 9.5 * k);

    // 粉紫豆身
    g.fillStyle(flash ? 0xffffff : (this.bodyColor ?? 0xd8b4fe), 1);
    g.lineStyle(3.2, 0x581c87, 1);
    g.fillRoundedRect(cx - rx, cy - ry, rx * 2, ry * 2.02, rx * 0.9);
    g.strokeRoundedRect(cx - rx, cy - ry, rx * 2, ry * 2.02, rx * 0.9);

    if (!flash) {
      g.fillStyle(this.visorColor ?? 0x38bdf8, 1);
      g.fillCircle(cx - 7 * k + faceOff, cy - ry * 0.08, 4.4 * k);
      g.fillCircle(cx + 7 * k + faceOff, cy - ry * 0.08, 4.4 * k);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(cx - 8.2 * k + faceOff, cy - ry * 0.14, 1.7 * k);
      g.fillCircle(cx + 5.8 * k + faceOff, cy - ry * 0.14, 1.7 * k);
      // 透明泡泡头罩
      g.fillStyle(0xe0f2fe, 0.22);
      g.lineStyle(2.2, 0xbae6fd, 0.8);
      g.fillCircle(cx, cy - ry * 0.12, rx * 1.18);
      g.strokeCircle(cx, cy - ry * 0.12, rx * 1.18);
      g.fillStyle(0xffffff, 0.65);
      g.fillEllipse(cx - 9 * k, cy - ry * 0.72, 10 * k, 4.5 * k);
    }

    const maxShow = this.coreUpgradeLevel >= 2 ? 5 : 3;
    const isFull = this.bubbleCount >= maxShow;
    for (let i = 0; i < Math.max(3, this.bubbleCount); i++) {
      const filled = i < this.bubbleCount;
      const a = animT * 2.1 + (Math.PI * 2 * i) / Math.max(3, this.bubbleCount);
      const bx = cx + Math.cos(a) * (rx + 18 * k);
      const by = cy + Math.sin(a) * 10 * k + Math.sin(animT * 4 + i) * 3 * k;
      const br = (filled ? 7.5 : 4.5) * k;
      g.fillStyle(isFull && filled ? 0xfacc15 : 0xbae6fd, filled ? 0.55 : 0.16);
      g.lineStyle(1.8, isFull && filled ? 0xfef08a : 0xe879f9, filled ? 0.95 : 0.38);
      g.fillCircle(bx, by, br);
      g.strokeCircle(bx, by, br);
      if (filled) {
        g.fillStyle(0xffffff, 0.85);
        g.fillCircle(bx - br * 0.3, by - br * 0.3, br * 0.25);
      }
    }
  }

  /** 影子戏法师：深紫豆子 + 黑鞋 + 荧光青眼 + 星星魔术帽 + 短披风 + 影子球 */
  private drawShadowTrickster(g: Phaser.GameObjects.Graphics, animT: number): void {
    const k = this.r / 22;
    const bounce = Math.abs(Math.sin(this.walkPhase)) * 4.2 * k;
    const fOff = Math.sin(this.walkPhase) * 4 * k;
    const sq = this.squash;
    const rx = this.r * (1 + sq * 0.42);
    const ry = this.r * (1 - sq * 0.34);
    const cx = this.x;
    const cy = this.y - bounce;
    const faceOff = this.facing * 2.2 * k;
    const flash = this.hurtFlash > 0;

    if (this.walkPhase > 0) {
      g.fillStyle(0x6b21a8, 0.25);
      g.fillRoundedRect(cx - this.facing * 12 * k - rx * 0.9, cy - ry * 0.9, rx * 1.8, ry * 1.8, rx * 0.8);
    }
    this.drawShieldRing(g, animT);
    this.drawShadow(g, k);

    const wave = Math.sin(animT * 6) * 2.5 * k;
    g.fillStyle(0x581c87, 1);
    g.lineStyle(2.0, 0x1e1b4b, 1);
    g.fillRoundedRect(cx - rx * 1.05 + wave * 0.4, cy - ry * 0.15, rx * 2.1, ry * 1.05, 8 * k);
    g.strokeRoundedRect(cx - rx * 1.05 + wave * 0.4, cy - ry * 0.15, rx * 2.1, ry * 1.05, 8 * k);

    g.fillStyle(this.bootColor ?? 0x18181b, 1);
    g.fillEllipse(cx - 8 * k, cy + ry - 1.5 * k + fOff * 0.4, 13.5 * k, 9.5 * k);
    g.fillEllipse(cx + 8 * k, cy + ry - 1.5 * k - fOff * 0.4, 13.5 * k, 9.5 * k);

    g.fillStyle(flash ? 0xffffff : (this.bodyColor ?? 0x4c1d95), 1);
    g.lineStyle(3.2, 0x1e1b4b, 1);
    g.fillRoundedRect(cx - rx, cy - ry, rx * 2, ry * 2.02, rx * 0.88);
    g.strokeRoundedRect(cx - rx, cy - ry, rx * 2, ry * 2.02, rx * 0.88);

    if (!flash) {
      g.fillStyle(this.visorColor ?? 0x22d3ee, 1);
      g.fillEllipse(cx - 7 * k + faceOff, cy - ry * 0.08, 8.2 * k, 5.2 * k);
      g.fillEllipse(cx + 7 * k + faceOff, cy - ry * 0.08, 8.2 * k, 5.2 * k);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(cx - 8 * k + faceOff, cy - ry * 0.12, 1.3 * k);
      g.fillCircle(cx + 6 * k + faceOff, cy - ry * 0.12, 1.3 * k);

      g.fillStyle(0x3b0764, 1);
      g.lineStyle(2.0, 0x1e1b4b, 1);
      g.fillEllipse(cx, cy - ry * 0.85, rx * 1.65, ry * 0.42);
      g.strokeEllipse(cx, cy - ry * 0.85, rx * 1.65, ry * 0.42);
      g.fillRoundedRect(cx - rx * 0.56, cy - ry * 1.55, rx * 1.12, ry * 0.78, 5 * k);
      g.strokeRoundedRect(cx - rx * 0.56, cy - ry * 1.55, rx * 1.12, ry * 0.78, 5 * k);
      g.fillStyle(0xfacc15, 1);
      g.fillCircle(cx + 2 * k, cy - ry * 1.2, 3.2 * k);
    }

    const sa = animT * 3.1;
    const sx = cx + Math.cos(sa) * (rx + 15 * k);
    const sy = cy + Math.sin(sa) * 9 * k;
    g.fillStyle(0x1e1b4b, 0.92);
    g.lineStyle(2.0, 0xc084fc, 0.9);
    g.fillCircle(sx, sy, 6.8 * k);
    g.strokeCircle(sx, sy, 6.8 * k);
  }

  /** 磁铁矿工豆：紫灰豆子 + 安全黄鞋 + 红护目镜 + 矿工帽圆灯 + U形磁铁背包 + 环绕铁屑 */
  private drawMagnetMiner(g: Phaser.GameObjects.Graphics, animT: number): void {
    const k = this.r / 22;
    const bounce = Math.abs(Math.sin(this.walkPhase)) * 3.6 * k;
    const fOff = Math.sin(this.walkPhase) * 3.4 * k;
    const sq = this.squash;
    const rx = this.r * 1.04 * (1 + sq * 0.4);
    const ry = this.r * (1 - sq * 0.32);
    const cx = this.x;
    const cy = this.y - bounce;
    const faceOff = this.facing * 2 * k;
    const flash = this.hurtFlash > 0;

    if (this.magnetVortexTimer > 0) {
      g.lineStyle(3.0, 0xc084fc, 0.55 + Math.sin(animT * 12) * 0.2);
      g.strokeCircle(this.x, this.y, 44 * k + Math.sin(animT * 10) * 6 * k);
    }
    this.drawShieldRing(g, animT);
    this.drawShadow(g, k, 1.85);

    const bx = cx - this.facing * (rx + 5 * k);
    g.lineStyle(4.5 * k, 0xef4444, 1);
    g.beginPath();
    g.arc(bx, cy + 2 * k, 9 * k, Math.PI * 0.5, Math.PI * 1.5, this.facing > 0);
    g.strokePath();

    g.fillStyle(this.bootColor ?? 0xeab308, 1);
    g.lineStyle(1.8, 0x422006, 0.8);
    g.fillEllipse(cx - 8.5 * k, cy + ry - 1.5 * k + fOff * 0.35, 14 * k, 9.5 * k);
    g.strokeEllipse(cx - 8.5 * k, cy + ry - 1.5 * k + fOff * 0.35, 14 * k, 9.5 * k);
    g.fillEllipse(cx + 8.5 * k, cy + ry - 1.5 * k - fOff * 0.35, 14 * k, 9.5 * k);
    g.strokeEllipse(cx + 8.5 * k, cy + ry - 1.5 * k - fOff * 0.35, 14 * k, 9.5 * k);

    g.fillStyle(flash ? 0xffffff : (this.bodyColor ?? 0x6b7280), 1);
    g.lineStyle(3.2, 0x1f2937, 1);
    g.fillRoundedRect(cx - rx, cy - ry, rx * 2, ry * 2.02, rx * 0.84);
    g.strokeRoundedRect(cx - rx, cy - ry, rx * 2, ry * 2.02, rx * 0.84);

    if (!flash) {
      g.fillStyle(0x1f2937, 1);
      g.fillRoundedRect(cx - rx * 0.65 + faceOff * 0.4, cy - ry * 0.28, rx * 1.3, ry * 0.46, 7 * k);
      g.fillStyle(this.visorColor ?? 0xef4444, 1);
      g.fillCircle(cx - 7 * k + faceOff, cy - ry * 0.05, 5.2 * k);
      g.fillCircle(cx + 7 * k + faceOff, cy - ry * 0.05, 5.2 * k);
      g.fillStyle(0xffffff, 0.8);
      g.fillCircle(cx - 8.5 * k + faceOff, cy - ry * 0.12, 1.4 * k);
      g.fillCircle(cx + 5.5 * k + faceOff, cy - ry * 0.12, 1.4 * k);

      g.fillStyle(0xeab308, 1);
      g.lineStyle(2.2, 0x422006, 1);
      g.fillEllipse(cx, cy - ry * 0.78, rx * 1.62, ry * 0.62);
      g.strokeEllipse(cx, cy - ry * 0.78, rx * 1.62, ry * 0.62);
      g.fillStyle(0xfef08a, 1);
      g.fillCircle(cx + faceOff * 0.8, cy - ry * 0.88, 5.0 * k);
      g.strokeCircle(cx + faceOff * 0.8, cy - ry * 0.88, 5.0 * k);
    }
  }

  /** 爆米花灶神：奶油黄爆米花桶豆 + 焦糖橘鞋 + 云朵厨师帽 + 红围巾 + 迷你爆米花 */
  private drawPopcornChef(g: Phaser.GameObjects.Graphics, animT: number): void {
    const k = this.r / 22;
    const bounce = Math.abs(Math.sin(this.walkPhase)) * 4.5 * k;
    const fOff = Math.sin(this.walkPhase) * 4.2 * k;
    const sq = this.squash;
    const rx = this.r * (1 + sq * 0.44);
    const ry = this.r * (1 - sq * 0.34);
    const cx = this.x;
    const cy = this.y - bounce;
    const faceOff = this.facing * 2 * k;
    const flash = this.hurtFlash > 0;

    this.drawShieldRing(g, animT);
    this.drawShadow(g, k);

    g.fillStyle(this.bootColor ?? 0xe65100, 1);
    g.fillEllipse(cx - 8 * k, cy + ry - 1.5 * k + fOff * 0.45, 14 * k, 9.5 * k);
    g.fillEllipse(cx + 8 * k, cy + ry - 1.5 * k - fOff * 0.45, 14 * k, 9.5 * k);

    g.fillStyle(flash ? 0xffffff : (this.bodyColor ?? 0xfff3c4), 1);
    g.lineStyle(3.2, 0x7c2d12, 1);
    g.fillRoundedRect(cx - rx, cy - ry, rx * 2, ry * 2.02, rx * 0.86);
    g.strokeRoundedRect(cx - rx, cy - ry, rx * 2, ry * 2.02, rx * 0.86);

    if (!flash) {
      g.fillStyle(0xd32f2f, 1);
      g.fillRoundedRect(cx - rx * 0.9, cy + ry * 0.16, rx * 1.8, ry * 0.78, 8 * k);
      g.fillStyle(0xffffff, 1);
      for (const sx of [-0.48, 0, 0.48]) {
        g.fillRect(cx + rx * sx - 3.5 * k, cy + ry * 0.18, 7 * k, ry * 0.72);
      }
      g.fillStyle(0xd32f2f, 1);
      g.fillTriangle(cx - 9 * k, cy + ry * 0.16, cx + 9 * k, cy + ry * 0.16, cx, cy + ry * 0.44);

      g.fillStyle(0x3e2723, 1);
      g.fillCircle(cx - 7 * k + faceOff, cy - ry * 0.14, 4.0 * k);
      g.fillCircle(cx + 7 * k + faceOff, cy - ry * 0.14, 4.0 * k);
      g.fillStyle(0xff9800, 1);
      g.fillCircle(cx - 6.2 * k + faceOff, cy - ry * 0.18, 1.8 * k);
      g.fillCircle(cx + 7.8 * k + faceOff, cy - ry * 0.18, 1.8 * k);

      g.fillStyle(0xffffff, 1);
      g.lineStyle(2.0, 0x9ca3af, 1);
      g.fillCircle(cx - 10 * k, cy - ry * 0.98, 8.5 * k);
      g.strokeCircle(cx - 10 * k, cy - ry * 0.98, 8.5 * k);
      g.fillCircle(cx + 10 * k, cy - ry * 0.98, 8.5 * k);
      g.strokeCircle(cx + 10 * k, cy - ry * 0.98, 8.5 * k);
      g.fillCircle(cx, cy - ry * 1.15, 10.5 * k);
      g.strokeCircle(cx, cy - ry * 1.15, 10.5 * k);
      g.fillRoundedRect(cx - rx * 0.56, cy - ry * 0.92, rx * 1.12, 8 * k, 3 * k);
      g.strokeRoundedRect(cx - rx * 0.56, cy - ry * 0.92, rx * 1.12, 8 * k, 3 * k);
    }

    const needed = this.coreUpgradeLevel >= 1 ? 2 : 3;
    for (let i = 0; i < needed; i++) {
      const filled = i < this.popcornGearCount;
      g.fillStyle(filled ? 0xf59e0b : 0x78350f, filled ? 0.95 : 0.35);
      g.fillCircle(cx + (i - (needed - 1) / 2) * 11 * k, cy + ry + 13 * k, 3.6 * k);
    }

    const pa = animT * 2.7;
    const px = cx + Math.cos(pa) * (rx + 15 * k);
    const py = cy + Math.sin(pa) * 9 * k;
    g.fillStyle(0xffffff, 1);
    g.fillCircle(px - 3 * k, py, 3.5 * k);
    g.fillCircle(px + 3 * k, py, 3.5 * k);
    g.fillCircle(px, py - 3 * k, 3.5 * k);
    g.fillStyle(0xfacc15, 1);
    g.fillCircle(px, py, 2.2 * k);
  }

  /** 星穹小魔女：暮色靛蓝豆 + 淡紫金尖靴 + 超大尖巫帽 + 弯月披风 + 4 颗星点轨槽 */
  private drawStarSeer(g: Phaser.GameObjects.Graphics, animT: number): void {
    const k = this.r / 22;
    const bounce = Math.abs(Math.sin(this.walkPhase)) * 4 * k;
    const fOff = Math.sin(this.walkPhase) * 3.8 * k;
    const sq = this.squash;
    const rx = this.r * (1 + sq * 0.42);
    const ry = this.r * (1 - sq * 0.34);
    const cx = this.x;
    const cy = this.y - bounce;
    const faceOff = this.facing * 2 * k;
    const flash = this.hurtFlash > 0;

    this.drawShieldRing(g, animT);
    this.drawShadow(g, k);

    g.fillStyle(0xb39ddb, 1);
    g.lineStyle(2.0, 0x311b92, 1);
    g.fillRoundedRect(cx - rx * 1.06, cy - ry * 0.25, rx * 2.12, ry * 1.15, 10 * k);
    g.strokeRoundedRect(cx - rx * 1.06, cy - ry * 0.25, rx * 2.12, ry * 1.15, 10 * k);

    g.fillStyle(this.bootColor ?? 0x9575cd, 1);
    g.fillEllipse(cx - 8 * k, cy + ry - 1.5 * k + fOff * 0.4, 13.5 * k, 9.5 * k);
    g.fillEllipse(cx + 8 * k, cy + ry - 1.5 * k - fOff * 0.4, 13.5 * k, 9.5 * k);
    g.fillStyle(0xffd54f, 1);
    g.fillCircle(cx - 8 * k + this.facing * 3.5 * k, cy + ry - 1.5 * k + fOff * 0.4, 2.8 * k);
    g.fillCircle(cx + 8 * k + this.facing * 3.5 * k, cy + ry - 1.5 * k - fOff * 0.4, 2.8 * k);

    g.fillStyle(flash ? 0xffffff : (this.bodyColor ?? 0x2c387e), 1);
    g.lineStyle(3.2, 0x1a237e, 1);
    g.fillRoundedRect(cx - rx, cy - ry, rx * 2, ry * 2.02, rx * 0.88);
    g.strokeRoundedRect(cx - rx, cy - ry, rx * 2, ry * 2.02, rx * 0.88);

    if (!flash) {
      g.fillStyle(this.visorColor ?? 0xffe082, 1);
      g.fillEllipse(cx - 7 * k + faceOff, cy - ry * 0.08, 8.2 * k, 5.2 * k);
      g.fillEllipse(cx + 7 * k + faceOff, cy - ry * 0.08, 8.2 * k, 5.2 * k);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(cx - 7.8 * k + faceOff, cy - ry * 0.12, 1.4 * k);
      g.fillCircle(cx + 6.2 * k + faceOff, cy - ry * 0.12, 1.4 * k);

      g.fillStyle(0x283593, 1);
      g.lineStyle(2.2, 0x1a237e, 1);
      g.fillEllipse(cx, cy - ry * 0.78, rx * 2.15, ry * 0.56);
      g.strokeEllipse(cx, cy - ry * 0.78, rx * 2.15, ry * 0.56);
      g.fillStyle(0x3f51b5, 1);
      g.fillTriangle(cx - rx * 0.88, cy - ry * 0.82, cx + rx * 0.88, cy - ry * 0.82, cx - this.facing * 6 * k, cy - ry * 1.98);
      g.strokeTriangle(cx - rx * 0.88, cy - ry * 0.82, cx + rx * 0.88, cy - ry * 0.82, cx - this.facing * 6 * k, cy - ry * 1.98);
      g.fillStyle(0xffd54f, 1);
      g.fillCircle(cx + this.facing * 6 * k, cy - ry * 1.12, 4.2 * k);
    }

    const needed = this.coreUpgradeLevel >= 1 ? 3 : 4;
    for (let i = 0; i < needed; i++) {
      const a = animT * 2.2 + (Math.PI * 2 * i) / needed;
      const sx = cx + Math.cos(a) * (rx + 16 * k);
      const sy = cy + Math.sin(a) * (rx * 0.72 + 7 * k);
      const lit = i < this.starStacks;
      g.fillStyle(lit ? 0xffd54f : 0x311b92, lit ? 1 : 0.45);
      g.lineStyle(1.4, lit ? 0xffffff : 0x7e57c2, 0.9);
      g.fillCircle(sx, sy, (lit ? 5.2 : 3.6) * k);
      g.strokeCircle(sx, sy, (lit ? 5.2 : 3.6) * k);
    }
  }
}
