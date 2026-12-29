import * as Phaser from 'phaser';
import type { PlayerStats, StatDelta } from '../types/game';
import { clamp, FEEL_CONFIG, INITIAL_PLAYER_STATS } from '../utils/constants';

/**
 * 玩家实体类（可爱风红金科技天才装甲豆子）
 * 仅依赖 phaser / utils / types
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
  public lifestealCd = 0;
  public characterId = 'tech_genius';
  public facing: 1 | -1 = 1;
  /** 可选装甲主色覆盖（单人/房主默认红金；联机队友按槽位区分主题色） */
  public bodyColor?: number;
  public bootColor?: number;
  public visorColor?: number;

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
  }

  public resetForWave(): void {
    this.x = 0;
    this.y = 0;
    this.stats.shield = this.stats.maxShield;
    this.invuln = 0.8;
    this.hurtFlash = 0;
    this.squash = 0;
    this.shieldRegenDelay = 0;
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

    if (this.shieldRegenDelay > 0) {
      this.shieldRegenDelay = Math.max(0, this.shieldRegenDelay - dt);
    } else if (this.stats.shield < this.stats.maxShield) {
      this.stats.shield = Math.min(this.stats.maxShield, this.stats.shield + 2.6 * dt);
    }

    const len = Math.hypot(moveX, moveY);
    let nx = moveX;
    let ny = moveY;
    if (len > 1) {
      nx /= len;
      ny /= len;
    }
    const spd = this.stats.baseSpeed * Math.max(0.55, 1 + this.stats.speedPct / 100);
    this.x += nx * spd * dt;
    this.y += ny * spd * dt;

    if (len > 0.08) this.walkPhase += dt * 13;
    else this.walkPhase = 0;
    if (Math.abs(nx) > 0.05) this.facing = nx < 0 ? -1 : 1;
  }

  public draw(g: Phaser.GameObjects.Graphics, animT: number): void {
    const k = this.r / 22;
    const bounce = Math.abs(Math.sin(this.walkPhase)) * 4 * k;
    const fOff = Math.sin(this.walkPhase) * 4 * k;
    const sq = this.squash;
    const rx = this.r * (1 + sq * 0.45);
    const ry = this.r * (1 - sq * 0.35);
    const cx = this.x;
    const cy = this.y - bounce;
    const faceOff = this.facing * 2 * k;

    // 能量护盾光圈
    if (this.stats.shield > 0) {
      const alpha = 0.28 + Math.sin(animT * 4) * 0.08;
      g.fillStyle(0x22d3ee, 0.07);
      g.fillCircle(this.x, this.y, this.r + 12);
      g.lineStyle(3.2, 0x22d3ee, alpha);
      g.strokeCircle(this.x, this.y, this.r + 12);
    }

    // 地面柔影
    g.fillStyle(0x2a3347, 0.14);
    g.fillEllipse(this.x, this.y + this.r + 6 * k, this.r * 1.75, 13 * k);

    // 战靴
    g.fillStyle(this.bootColor ?? 0xd93848, 1);
    g.fillEllipse(cx - 8 * k, cy + ry - 2 * k + fOff * 0.4, 14 * k, 10 * k);
    g.fillEllipse(cx + 8 * k, cy + ry - 2 * k - fOff * 0.4, 14 * k, 10 * k);

    // 圆润装甲身体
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

    // 深色护目镜与发光眼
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

    // 头盔高光
    g.fillStyle(0xffffff, 0.42);
    g.fillEllipse(cx - 8 * k, cy - ry * 0.72, 13 * k, 6 * k);
  }
}
