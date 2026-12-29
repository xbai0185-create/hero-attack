import * as Phaser from 'phaser';
import type { ElementType, PlayerStats, StatDelta } from '../types/game';
import { clamp, FEEL_CONFIG, INITIAL_PLAYER_STATS } from '../utils/constants';
import { ELEMENT_META, ELEMENT_ORDER } from '../utils/heroes';

/**
 * 玩家实体类（支持每位英雄独立轮廓绘制）
 * - tech_genius: 科技天才（可爱风红金装甲豆子）
 * - edis: 元素法师 · 伊迪斯（深蓝紫长袍悬浮法师 + 背后四元素核心 + 胸口旋转法阵 + 元素法杖）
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

  // 伊迪斯 · 元素共鸣与主动技能「元素大轮盘」运行时状态
  public unlockedElements: ElementType[] = ['fire'];
  public currentElement: ElementType = 'fire';
  public resonance = 0;
  public wheelTimer = 0;
  public wheelCd = 0;
  public wheelStepTimer = 0;
  public wheelElementGain: Record<ElementType, number> = { fire: 0, ice: 0, lightning: 0, earth: 0 };
  public elementOrbitTarget = 0;
  public elementOrbitCur = 0;
  public elementBurstFlash = 0;
  public elementBurstColor = 0xef4444;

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
    this.resetElementState();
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

  public resetElementState(): void {
    this.unlockedElements = ['fire'];
    this.currentElement = 'fire';
    this.resonance = 0;
    this.wheelTimer = 0;
    this.wheelCd = 0;
    this.wheelStepTimer = 0;
    this.wheelElementGain = { fire: 0, ice: 0, lightning: 0, earth: 0 };
    this.elementOrbitTarget = 0;
    this.elementOrbitCur = 0;
    this.elementBurstFlash = 0;
  }

  public unlockElement(el: ElementType): boolean {
    if (this.unlockedElements.includes(el)) return false;
    this.unlockedElements.push(el);
    this.currentElement = el;
    this.elementOrbitTarget -= (Math.PI * 2) / Math.max(1, this.unlockedElements.length);
    return true;
  }

  public cycleElement(): ElementType {
    const list = this.unlockedElements.length > 0 ? this.unlockedElements : ELEMENT_ORDER;
    if (list.length <= 1) return this.currentElement;
    const idx = list.indexOf(this.currentElement);
    const nextIdx = (idx + 1) % list.length;
    this.currentElement = list[nextIdx];
    this.elementOrbitTarget -= (Math.PI * 2) / list.length;
    return this.currentElement;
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
    if (this.wheelCd > 0) this.wheelCd = Math.max(0, this.wheelCd - dt);
    if (this.elementBurstFlash > 0) this.elementBurstFlash = Math.max(0, this.elementBurstFlash - dt * 2.4);

    // 平滑重排元素核心
    const diff = this.elementOrbitTarget - this.elementOrbitCur;
    this.elementOrbitCur += diff * Math.min(1, dt * 10);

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
    const spd = this.stats.baseSpeed * Math.max(0.55, 1 + this.stats.speedPct / 100);
    this.x += nx * spd * dt;
    this.y += ny * spd * dt;

    if (len > 0.08) this.walkPhase += dt * 13;
    else this.walkPhase = 0;
    if (Math.abs(nx) > 0.05) this.facing = nx < 0 ? -1 : 1;
  }

  public draw(g: Phaser.GameObjects.Graphics, animT: number): void {
    if (this.characterId === 'edis') {
      this.drawEdis(g, animT);
      return;
    }
    this.drawTechGenius(g, animT);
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

    // 能量护盾光圈（科技天才护盾破裂时显示微弱红色警告圈）
    if (this.stats.shield > 0) {
      const alpha = 0.28 + Math.sin(animT * 4) * 0.08;
      g.fillStyle(0x22d3ee, 0.07);
      g.fillCircle(this.x, this.y, this.r + 12);
      g.lineStyle(3.2, 0x22d3ee, alpha);
      g.strokeCircle(this.x, this.y, this.r + 12);
    } else if (this.stats.maxShield > 0) {
      const warnAlpha = 0.18 + Math.sin(animT * 10) * 0.12;
      g.lineStyle(2, 0xef4444, warnAlpha);
      g.strokeCircle(this.x, this.y, this.r + 10);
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

  /** 元素法师 · 伊迪斯：修长悬浮深蓝紫长袍法师 + 背后四元素核心 + 胸口旋转法阵 + 元素水晶法杖 */
  private drawEdis(g: Phaser.GameObjects.Graphics, animT: number): void {
    const k = this.r / 22;
    const hover = Math.sin(animT * 3.2) * 3.8 * k;
    const cx = this.x;
    const cy = this.y - 4 * k + hover;
    const sq = this.squash;
    const sx = 1 + sq * 0.28;
    const sy = 1 - sq * 0.22;
    const flash = this.hurtFlash > 0;
    const activeMeta = ELEMENT_META[this.currentElement];
    const wheelActive = this.wheelTimer > 0;

    // 地面柔影（悬浮感）
    g.fillStyle(0x1e1b4b, 0.24);
    g.fillEllipse(this.x, this.y + this.r + 7 * k, this.r * 1.45, 10 * k);

    // 主动技能「元素大轮盘」背景巨型旋转法阵
    if (wheelActive) {
      const wr = 52 * k;
      g.fillStyle(activeMeta.color, 0.08 + Math.sin(animT * 10) * 0.04);
      g.fillCircle(cx, cy, wr);
      g.lineStyle(3, 0xe2e8f0, 0.55);
      g.strokeCircle(cx, cy, wr);
      g.lineStyle(2, activeMeta.color, 0.85);
      g.strokeCircle(cx, cy, wr - 7 * k);
      const wheelRot = animT * 3.2;
      for (let i = 0; i < 4; i++) {
        const el = ELEMENT_ORDER[i];
        const a = wheelRot + i * (Math.PI / 2);
        const rx = cx + Math.cos(a) * wr;
        const ry = cy + Math.sin(a) * wr;
        g.fillStyle(ELEMENT_META[el].color, 0.92);
        g.fillCircle(rx, ry, (el === this.currentElement ? 7 : 5) * k);
      }
    }

    // 能量护盾光圈（带当前元素色调微光）
    if (this.stats.shield > 0) {
      const alpha = 0.26 + Math.sin(animT * 4) * 0.08;
      g.lineStyle(2.6, activeMeta.color, alpha);
      g.strokeCircle(this.x, this.y, this.r + 12);
    }

    // 背后悬浮已解锁的元素核心（切换元素时平滑重新排列，当前元素明亮放大）
    const orbitEls = this.unlockedElements.length > 0 ? this.unlockedElements : [this.currentElement];
    for (let i = 0; i < orbitEls.length; i++) {
      const el = orbitEls[i];
      const meta = ELEMENT_META[el];
      const isCur = el === this.currentElement;
      const baseAngle = -Math.PI / 2 + (i * Math.PI * 2) / orbitEls.length + this.elementOrbitCur;
      const orbitR = (isCur ? 35 : 29) * k;
      const ox = cx + Math.cos(baseAngle) * orbitR;
      const oy = cy - 4 * k + Math.sin(baseAngle) * (orbitR * 0.78);
      if (isCur) {
        g.fillStyle(meta.color, 0.28 + Math.sin(animT * 9) * 0.1);
        g.fillCircle(ox, oy, 11 * k);
        g.fillStyle(meta.color, 1);
        g.fillCircle(ox, oy, 6.2 * k);
        g.fillStyle(0xffffff, 0.95);
        g.fillCircle(ox, oy, 2.6 * k);
      } else {
        g.fillStyle(meta.color, 0.52);
        g.fillCircle(ox, oy, 4.2 * k);
        g.lineStyle(1, 0xe2e8f0, 0.35);
        g.strokeCircle(ox, oy, 4.2 * k);
      }
    }

    // 银白色宽大肩披
    g.fillStyle(flash ? 0xffffff : 0xcbd5e1, 1);
    g.lineStyle(2, 0x1e1b4b, 0.9);
    g.fillTriangle(
      cx, cy - 11 * k * sy,
      cx - 19 * k * sx, cy + 4 * k * sy,
      cx + 19 * k * sx, cy + 4 * k * sy
    );
    g.strokeTriangle(
      cx, cy - 11 * k * sy,
      cx - 19 * k * sx, cy + 4 * k * sy,
      cx + 19 * k * sx, cy + 4 * k * sy
    );

    // 修长深蓝紫色法师长袍主体（上窄下宽，呈现优雅悬浮长袍剪影）
    const robeCol = flash ? 0xffffff : (this.bodyColor ?? 0x3b2f6e);
    g.fillStyle(robeCol, 1);
    g.lineStyle(2.4, 0x1e1b4b, 1);
    g.fillTriangle(
      cx, cy - 14 * k * sy,
      cx - 16 * k * sx, cy + 25 * k * sy,
      cx + 16 * k * sx, cy + 25 * k * sy
    );
    g.strokeTriangle(
      cx, cy - 14 * k * sy,
      cx - 16 * k * sx, cy + 25 * k * sy,
      cx + 16 * k * sx, cy + 25 * k * sy
    );
    // 银白色长袍中线镶边
    if (!flash) {
      g.lineStyle(2.2, 0xe2e8f0, 0.9);
      g.lineBetween(cx, cy - 6 * k, cx, cy + 24 * k);
      g.lineBetween(cx - 14 * k * sx, cy + 23 * k * sy, cx + 14 * k * sx, cy + 23 * k * sy);
    }

    // 头部与尖顶兜帽轮廓
    const headY = cy - 16 * k * sy;
    g.fillStyle(flash ? 0xffffff : robeCol, 1);
    g.lineStyle(2.2, 0x1e1b4b, 1);
    g.fillCircle(cx, headY, 9.5 * k);
    g.strokeCircle(cx, headY, 9.5 * k);
    // 银白发饰/光环冠
    if (!flash) {
      g.fillStyle(0xf8fafc, 1);
      g.fillCircle(cx + this.facing * 2.5 * k, headY + 1 * k, 5.2 * k);
      g.fillStyle(activeMeta.color, 1);
      g.fillCircle(cx + this.facing * 4.2 * k, headY + 0.5 * k, 1.8 * k);
      g.lineStyle(1.8, 0xe2e8f0, 0.9);
      g.strokeEllipse(cx, headY - 10 * k, 16 * k, 4.5 * k);
    }

    // （已按需求移除胸口周围不断旋转的四元素小法阵）

    // 手持元素水晶法杖（随朝向在身侧）
    const sxStaff = cx + this.facing * 18 * k;
    const syTop = cy - 22 * k;
    const syBot = cy + 16 * k;
    g.lineStyle(2.8, 0xcbd5e1, 1);
    g.lineBetween(sxStaff, syBot, sxStaff, syTop);
    // 杖顶元素水晶（发光菱形）
    g.fillStyle(activeMeta.color, 0.35 + Math.sin(animT * 7) * 0.12);
    g.fillCircle(sxStaff, syTop - 2 * k, 8.5 * k);
    g.fillStyle(activeMeta.color, 1);
    g.fillTriangle(sxStaff, syTop - 9 * k, sxStaff - 4.5 * k, syTop - 2 * k, sxStaff + 4.5 * k, syTop - 2 * k);
    g.fillTriangle(sxStaff, syTop + 5 * k, sxStaff - 4.5 * k, syTop - 2 * k, sxStaff + 4.5 * k, syTop - 2 * k);
    g.fillStyle(0xffffff, 0.9);
    g.fillCircle(sxStaff - 1 * k, syTop - 3 * k, 1.6 * k);

    // 共鸣触发瞬间的元素法阵扩散闪光
    if (this.elementBurstFlash > 0) {
      const f = this.elementBurstFlash;
      g.lineStyle(3.5, this.elementBurstColor, f);
      g.strokeCircle(cx, cy, (22 + (1 - f) * 58) * k);
    }
  }
}
