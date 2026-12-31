import * as Phaser from 'phaser';
import type { EquippedWeapon, ModuleId, WeaponId, WeaponTag, WeaponTier } from '../types/game';
import { MAX_WEAPON_TIER, MAX_WEAPONS, PHASE1_CONFIG, TIER_COLORS, WEAPON_DEFS } from '../utils/constants';
import { BAKED_TEX } from '../utils/bakedTextures';
import type { SpritePool } from '../utils/spritePool';
import { getEquipBlockReason, getModuleSalvageValue, MAX_MODULE_SLOTS } from '../utils/modules';

export interface PlayerBullet {
  defId: WeaponId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  dmg: number;
  isCrit: boolean;
  color: number;
  hexColor: string;
  r: number;
  life: number;
  homing: boolean;
  splash: number;
  pierce: number;
  hitSet: Set<object>;
  /** Phase 1/2: 导弹碎甲易伤倍率 / 掌心炮穿透溅射 / 子母微弹标记 / 武器引用 / 过载标记 */
  shredMult?: number;
  pierceSplash?: number;
  isCluster?: boolean;
  isOverloaded?: boolean;
  weaponRef?: EquippedWeapon;
  weaponTier?: number;
  /** 30武器扩展：回旋 / 弹跳棱镜 / 吞弹泡泡 / 弧线星屑 / 命中附加状态 */
  boomerang?: boolean;
  boomerangReturning?: boolean;
  bouncesLeft?: number;
  bounceDmgMult?: number;
  swallowBullets?: number;
  curveRate?: number;
  burnDps?: number;
  slowSec?: number;
  shockSec?: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: number;
  life: number;
  maxLife: number;
  shape?: 'circle' | 'spark' | 'ring' | 'star';
  drag?: number;
  grow?: number;
  angle?: number;
}

export interface LightningFx {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
}

export interface SlashFx {
  x: number;
  y: number;
  angle: number;
  range: number;
  life: number;
  maxLife: number;
  color: number;
}

export interface BeamFx {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  color: number;
  life: number;
  maxLife: number;
}

/**
 * 6 槽浮游武器系统（支持同款同阶自动二合一升星、标签羁绊与特效）
 */
export class WeaponSystem {
  public equipped: EquippedWeapon[] = [];
  /** Phase 2: 玩家已拥有但尚未装配的武器模块库存 */
  public moduleInventory: ModuleId[] = [];
  public bullets: PlayerBullet[] = [];
  public particles: Particle[] = [];
  public lightnings: LightningFx[] = [];
  public slashes: SlashFx[] = [];
  public beams: BeamFx[] = [];
  private readonly boltPtsX = new Float64Array(6);
  private readonly boltPtsY = new Float64Array(6);

  public reset(startWeapon: WeaponId = 'repulsor'): void {
    this.equipped = [{ defId: startWeapon, tier: 1, cd: 0, angle: 0, kick: 0, x: 0, y: 0, modules: [] }];
    this.moduleInventory = [];
    this.bullets = [];
    this.particles = [];
    this.lightnings = [];
    this.slashes = [];
    this.beams = [];
  }

  public clearProjectiles(): void {
    this.bullets = [];
    this.lightnings = [];
    this.slashes = [];
    this.beams = [];
  }

  public getTagCounts(): Record<WeaponTag, number> {
    const counts: Record<WeaponTag, number> = {
      '科技': 0,
      '雷电': 0,
      '震荡': 0,
      '爆破': 0,
      '穿透': 0,
      '极寒': 0,
      '奥术': 0
    };
    for (const w of this.equipped) {
      for (const t of WEAPON_DEFS[w.defId].tags) {
        counts[t] += 1;
      }
    }
    return counts;
  }

  public canBuy(defId: WeaponId, tier: WeaponTier, maxMergeTier: WeaponTier = MAX_WEAPON_TIER): boolean {
    if (this.equipped.length < MAX_WEAPONS) return true;
    return tier < Math.min(MAX_WEAPON_TIER, maxMergeTier) && this.equipped.some(w => w.defId === defId && w.tier === tier);
  }

  public addWeapon(defId: WeaponId, tier: WeaponTier, maxMergeTier: WeaponTier = MAX_WEAPON_TIER): 'merged' | 'added' | 'full' {
    const mergeCap = Math.min(MAX_WEAPON_TIER, maxMergeTier);
    if (tier < mergeCap) {
      const idx = this.equipped.findIndex(w => w.defId === defId && w.tier === tier);
      if (idx !== -1) {
        // 单次购买最多合成 1 阶，取消自动连锁跳阶
        this.equipped[idx].tier = Math.min(mergeCap, tier + 1) as WeaponTier;
        return 'merged';
      }
    }
    if (this.equipped.length >= MAX_WEAPONS) return 'full';
    this.equipped.push({ defId, tier, cd: 0, angle: 0, kick: 0, x: 0, y: 0 });
    return 'added';
  }

  public canMergeAt(index: number, maxMergeTier: WeaponTier = MAX_WEAPON_TIER): boolean {
    const w = this.equipped[index];
    const mergeCap = Math.min(MAX_WEAPON_TIER, maxMergeTier);
    if (!w || w.tier >= mergeCap) return false;
    return this.equipped.some((other, j) => j !== index && other.defId === w.defId && other.tier === w.tier);
  }

  public mergeAt(index: number, maxMergeTier: WeaponTier = MAX_WEAPON_TIER): boolean {
    const w = this.equipped[index];
    const mergeCap = Math.min(MAX_WEAPON_TIER, maxMergeTier);
    if (!w || w.tier >= mergeCap) return false;
    const otherIdx = this.equipped.findIndex((other, j) => j !== index && other.defId === w.defId && other.tier === w.tier);
    if (otherIdx === -1) return false;
    const other = this.equipped[otherIdx];
    w.tier = Math.min(mergeCap, w.tier + 1) as WeaponTier;
    // 合并时保留主武器模块，副武器多余模块自动退回模块库避免丢失
    const otherMods = other.modules ?? [];
    if (!w.modules) w.modules = [];
    for (const m of otherMods) {
      if (w.modules.length < MAX_MODULE_SLOTS && !getEquipBlockReason(w, m)) {
        w.modules.push(m);
      } else {
        this.moduleInventory.push(m);
      }
    }
    this.equipped.splice(otherIdx, 1);
    return true;
  }

  public getSellValue(index: number): number {
    const w = this.equipped[index];
    if (!w) return 0;
    const def = WEAPON_DEFS[w.defId];
    return Math.max(4, Math.floor(def.basePrice * Math.pow(1.45, w.tier - 1) * 0.45));
  }

  public sellAt(index: number): number {
    const val = this.getSellValue(index);
    if (val <= 0) return 0;
    const w = this.equipped[index];
    // 回收武器时，其已装配的模块自动卸下退回库存，避免玩家误删资产
    if (w?.modules && w.modules.length > 0) {
      this.moduleInventory.push(...w.modules);
      w.modules = [];
    }
    this.equipped.splice(index, 1);
    return val;
  }

  public addModule(moduleId: ModuleId): void {
    this.moduleInventory.push(moduleId);
  }

  public equipModule(weaponIdx: number, inventoryIdx: number, replaceSlotIdx?: number): string | null {
    const w = this.equipped[weaponIdx];
    const modId = this.moduleInventory[inventoryIdx];
    if (!w || !modId) return '武器或模块不存在';
    const block = getEquipBlockReason(w, modId, replaceSlotIdx);
    if (block) return block;
    if (!w.modules) w.modules = [];
    this.moduleInventory.splice(inventoryIdx, 1);
    if (replaceSlotIdx !== undefined && w.modules[replaceSlotIdx]) {
      const removed = w.modules[replaceSlotIdx];
      w.modules[replaceSlotIdx] = modId;
      this.moduleInventory.push(removed);
    } else {
      w.modules.push(modId);
    }
    return null;
  }

  public unequipModule(weaponIdx: number, slotIdx: number): ModuleId | null {
    const w = this.equipped[weaponIdx];
    if (!w?.modules || !w.modules[slotIdx]) return null;
    const [removed] = w.modules.splice(slotIdx, 1);
    this.moduleInventory.push(removed);
    return removed;
  }

  public salvageModule(inventoryIdx: number): number {
    const modId = this.moduleInventory[inventoryIdx];
    if (!modId) return 0;
    this.moduleInventory.splice(inventoryIdx, 1);
    return getModuleSalvageValue(modId);
  }

  public spawnParticles(
    x: number,
    y: number,
    color: number,
    count = 8,
    speed = 180,
    dirAngle: number | null = null,
    spread = Math.PI * 2
  ): void {
    const budget = PHASE1_CONFIG.caps.maxParticles - this.particles.length;
    if (budget <= 0) return;
    const actualCount = Math.min(count, budget);
    for (let i = 0; i < actualCount; i++) {
      const a = dirAngle === null ? Math.random() * Math.PI * 2 : dirAngle + (Math.random() - 0.5) * spread;
      const sp = (0.45 + Math.random() * 0.95) * speed;
      const life = 0.22 + Math.random() * 0.28;
      const roll = Math.random();
      const shape: Particle['shape'] = roll < 0.42 ? 'spark' : (roll < 0.58 ? 'star' : 'circle');
      this.particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        r: shape === 'star' ? (3.5 + Math.random() * 4) : (2.6 + Math.random() * 4.2),
        color: i % 5 === 0 ? 0xffffff : color,
        life,
        maxLife: life,
        shape,
        drag: shape === 'spark' ? 4.2 : 2.8,
        angle: a
      });
    }
  }

  public spawnShockwave(x: number, y: number, color: number, maxRadius = 64, life = 0.24): void {
    if (this.particles.length >= PHASE1_CONFIG.caps.maxParticles) return;
    this.particles.push({
      x, y,
      vx: 0, vy: 0,
      r: Math.max(6, maxRadius * 0.22),
      color,
      life,
      maxLife: life,
      shape: 'ring',
      grow: maxRadius * 0.78 / Math.max(0.05, life)
    });
  }

  public spawnMuzzleFlash(x: number, y: number, angle: number, color: number, size = 14): void {
    const budget = PHASE1_CONFIG.caps.maxParticles - this.particles.length;
    if (budget <= 0) return;
    // 主星芒闪光
    this.particles.push({
      x, y,
      vx: Math.cos(angle) * 28,
      vy: Math.sin(angle) * 28,
      r: size * 0.72,
      color: 0xffffff,
      life: 0.09,
      maxLife: 0.09,
      shape: 'star',
      angle
    });
    if (budget >= 2) {
      this.particles.push({
        x, y,
        vx: 0, vy: 0,
        r: size * 0.35,
        color,
        life: 0.13,
        maxLife: 0.13,
        shape: 'ring',
        grow: size * 9.5
      });
    }
    const sparkCount = Math.min(3, Math.max(0, budget - 2));
    for (let i = 0; i < sparkCount; i++) {
      const a = angle + (Math.random() - 0.5) * 0.9;
      const sp = 160 + Math.random() * 140;
      this.particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        r: 2.6 + Math.random() * 2.2,
        color,
        life: 0.14 + Math.random() * 0.08,
        maxLife: 0.22,
        shape: 'spark',
        drag: 6,
        angle: a
      });
    }
  }

  public updateFx(dt: number): void {
    const particles = this.particles;
    let pw = 0;
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.drag) {
        const damp = Math.max(0, 1 - p.drag * dt);
        p.vx *= damp;
        p.vy *= damp;
      }
      if (p.grow) {
        p.r += p.grow * dt;
      }
      p.life -= dt;
      if (p.life > 0) particles[pw++] = p;
    }
    particles.length = pw;

    const lightnings = this.lightnings;
    let lw = 0;
    for (let i = 0; i < lightnings.length; i++) {
      const l = lightnings[i];
      l.life -= dt;
      if (l.life > 0) lightnings[lw++] = l;
    }
    lightnings.length = lw;
    if (lightnings.length > PHASE1_CONFIG.caps.maxLightnings) {
      lightnings.splice(0, lightnings.length - PHASE1_CONFIG.caps.maxLightnings);
    }

    const slashes = this.slashes;
    let sw = 0;
    for (let i = 0; i < slashes.length; i++) {
      const s = slashes[i];
      s.life -= dt;
      if (s.life > 0) slashes[sw++] = s;
    }
    slashes.length = sw;
    if (slashes.length > PHASE1_CONFIG.caps.maxSlashes) {
      slashes.splice(0, slashes.length - PHASE1_CONFIG.caps.maxSlashes);
    }

    const beams = this.beams;
    let bw = 0;
    for (let i = 0; i < beams.length; i++) {
      const b = beams[i];
      b.life -= dt;
      if (b.life > 0) beams[bw++] = b;
    }
    beams.length = bw;
    if (beams.length > PHASE1_CONFIG.caps.maxBeams) {
      beams.splice(0, beams.length - PHASE1_CONFIG.caps.maxBeams);
    }
  }

  public drawWeapons(g: Phaser.GameObjects.Graphics): void {
    const t = performance.now() * 0.001;
    for (const w of this.equipped) {
      const kx = Math.cos(w.angle) * (-w.kick * 9.8);
      const ky = Math.sin(w.angle) * (-w.kick * 9.8);
      const wx = w.x + kx;
      const wy = w.y + ky;
      const def = WEAPON_DEFS[w.defId];
      // 武器环境光晕 + 开火/挥砍瞬间的后坐力爆闪
      const haloR = (w.tier >= 3 ? 20 : 15) + w.kick * 16 + Math.sin(t * 5 + wx * 0.03) * 2;
      g.fillStyle(def.color, 0.1 + w.kick * 0.28);
      g.fillCircle(wx, wy, haloR);
      if (w.kick > 0.12) {
        g.fillStyle(0xffffff, w.kick * 0.35);
        g.fillCircle(wx + Math.cos(w.angle) * 14, wy + Math.sin(w.angle) * 14, 11 * w.kick);
      }
      drawWeaponShape(g, w.defId, wx, wy, w.angle, 1.35, TIER_COLORS[w.tier], t, w.kick);
    }
  }

  public drawBulletsAndFx(
    g: Phaser.GameObjects.Graphics,
    fxPool?: SpritePool,
    viewX = 0,
    viewY = 0,
    viewW = 1280,
    viewH = 720
  ): void {
    const useCull = Boolean(fxPool);
    const vLeft = viewX - 120;
    const vRight = viewX + viewW + 120;
    const vTop = viewY - 120;
    const vBottom = viewY + viewH + 120;
    const nowT = performance.now() * 0.001;
    const drawStar4 = (cx: number, cy: number, outerR: number, innerR: number, rot: number, color: number, alpha: number): void => {
      g.fillStyle(color, alpha);
      g.beginPath();
      for (let i = 0; i < 8; i++) {
        const rr = i % 2 === 0 ? outerR : innerR;
        const aa = rot + (i * Math.PI) / 4;
        const sx = cx + Math.cos(aa) * rr;
        const sy = cy + Math.sin(aa) * rr;
        if (i === 0) g.moveTo(sx, sy);
        else g.lineTo(sx, sy);
      }
      g.closePath();
      g.fillPath();
    };

    // 聚焦镭射 / 轨道炮光束（宽外层光晕 + 脉动中层 + 白炽内芯 + 炮口星芒 + 末端冲击环）
    for (const b of this.beams) {
      if (useCull) {
        const minX = b.x1 < b.x2 ? b.x1 : b.x2;
        const maxX = b.x1 > b.x2 ? b.x1 : b.x2;
        const minY = b.y1 < b.y2 ? b.y1 : b.y2;
        const maxY = b.y1 > b.y2 ? b.y1 : b.y2;
        if (maxX < vLeft - 60 || minX > vRight + 60 || maxY < vTop - 60 || minY > vBottom + 60) continue;
      }
      const a = Math.max(0, b.life / b.maxLife);
      const pulse = 0.88 + Math.sin(nowT * 52 + b.x1 * 0.05) * 0.16;
      const dx = b.x2 - b.x1;
      const dy = b.y2 - b.y1;
      const len = Math.hypot(dx, dy) || 1;
      const ang = Math.atan2(dy, dx);
      const nx = -dy / len;
      const ny = dx / len;

      g.lineStyle(b.width * 3.1 * a * pulse, b.color, a * 0.22);
      g.lineBetween(b.x1, b.y1, b.x2, b.y2);
      g.lineStyle(b.width * 1.45 * a * pulse, b.color, a * 0.88);
      g.lineBetween(b.x1, b.y1, b.x2, b.y2);
      g.lineStyle(Math.max(1.8, b.width * 0.52 * a), 0xffffff, a);
      g.lineBetween(b.x1, b.y1, b.x2, b.y2);

      // 沿光束缠绕的螺旋能量丝
      g.lineStyle(Math.max(1.2, b.width * 0.24 * a), 0xe0f2fe, a * 0.72);
      g.beginPath();
      const segs = 10;
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const amp = Math.sin(u * Math.PI) * b.width * 0.85 * a;
        const wave = Math.sin(u * 14 - nowT * 28) * amp;
        const wx = b.x1 + dx * u + nx * wave;
        const wy = b.y1 + dy * u + ny * wave;
        if (i === 0) g.moveTo(wx, wy);
        else g.lineTo(wx, wy);
      }
      g.strokePath();

      // 炮口星芒 + 末端冲击波
      g.fillStyle(b.color, a * 0.45);
      g.fillCircle(b.x1, b.y1, b.width * 1.7 * a);
      drawStar4(b.x1, b.y1, b.width * 2.1 * a, b.width * 0.5 * a, ang + nowT * 6, 0xffffff, a * 0.95);

      g.lineStyle(Math.max(1.5, 3 * a), b.color, a * 0.75);
      g.strokeCircle(b.x2, b.y2, b.width * (1.2 + (1 - a) * 2.2));
      drawStar4(b.x2, b.y2, b.width * 1.9 * a, b.width * 0.45 * a, -nowT * 8, 0xffffff, a * 0.9);
    }

    // 近战新月斩击（外层彩光 + 中层刃弧 + 内层白炽锋芒 + 拖影副弧 + 刀光星芒）
    for (const s of this.slashes) {
      if (useCull) {
        const pad = s.range + 40;
        if (s.x < vLeft - pad || s.x > vRight + pad || s.y < vTop - pad || s.y > vBottom + pad) continue;
      }
      const a = Math.max(0, s.life / s.maxLife);
      const ease = 1 - a;
      const rMain = s.range * (0.62 + ease * 0.22);
      const startA = s.angle - 0.98;
      const endA = s.angle + 0.98;

      // 宽柔光外弧
      g.lineStyle(22 * a, s.color, a * 0.26);
      g.beginPath();
      g.arc(s.x, s.y, rMain, startA - 0.08, endA + 0.08, false);
      g.strokePath();

      // 主彩色刃弧
      g.lineStyle(11.5 * a, s.color, a * 0.9);
      g.beginPath();
      g.arc(s.x, s.y, rMain, startA, endA, false);
      g.strokePath();

      // 白炽锋芒内刃
      g.lineStyle(Math.max(1.8, 4.2 * a), 0xffffff, a * 0.98);
      g.beginPath();
      g.arc(s.x, s.y, rMain + 2, startA + 0.14, endA - 0.14, false);
      g.strokePath();

      // 拖影副弧（增加速度感与层次）
      g.lineStyle(4.5 * a, s.color, a * 0.45);
      g.beginPath();
      g.arc(s.x, s.y, Math.max(8, rMain - 13), startA + 0.18, endA - 0.18, false);
      g.strokePath();

      // 斩击尖端高光星芒
      const tipA = s.angle + (ease - 0.5) * 1.4;
      const tx = s.x + Math.cos(tipA) * rMain;
      const ty = s.y + Math.sin(tipA) * rMain;
      drawStar4(tx, ty, 11 * a, 2.8 * a, tipA, 0xffffff, a * 0.95);
    }

    // 闪电链（5段锯齿主电弧 + 外层琥珀辉光 + 白炽电芯 + 分叉副电弧 + 首尾电环）
    const ptsX = this.boltPtsX;
    const ptsY = this.boltPtsY;
    for (const l of this.lightnings) {
      if (useCull) {
        const minX = l.x1 < l.x2 ? l.x1 : l.x2;
        const maxX = l.x1 > l.x2 ? l.x1 : l.x2;
        const minY = l.y1 < l.y2 ? l.y1 : l.y2;
        const maxY = l.y1 > l.y2 ? l.y1 : l.y2;
        if (maxX < vLeft - 50 || minX > vRight + 50 || maxY < vTop - 50 || minY > vBottom + 50) continue;
      }
      const alpha = Math.max(0, l.life / 0.16);
      const dx = l.x2 - l.x1;
      const dy = l.y2 - l.y1;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const segs = 5;
      ptsX[0] = l.x1;
      ptsY[0] = l.y1;
      for (let i = 1; i < segs; i++) {
        const u = i / segs;
        const jitter = (Math.random() - 0.5) * 26;
        ptsX[i] = l.x1 + dx * u + nx * jitter;
        ptsY[i] = l.y1 + dy * u + ny * jitter;
      }
      ptsX[segs] = l.x2;
      ptsY[segs] = l.y2;

      const tracePts = (width: number, color: number, a: number): void => {
        g.lineStyle(width, color, a);
        g.beginPath();
        g.moveTo(ptsX[0], ptsY[0]);
        for (let i = 1; i <= segs; i++) g.lineTo(ptsX[i], ptsY[i]);
        g.strokePath();
      };
      tracePts(10, 0xfacc15, alpha * 0.25);
      tracePts(4.4, 0xfde047, alpha * 0.95);
      tracePts(1.8, 0xffffff, alpha);

      // 分叉副电弧（从中间节点分出）
      const midIdx = 2;
      const midX = ptsX[midIdx];
      const midY = ptsY[midIdx];
      const branchAng = Math.atan2(dy, dx) + (Math.random() > 0.5 ? 0.65 : -0.65);
      const branchLen = Math.min(48, len * 0.34);
      const bx1 = midX + Math.cos(branchAng) * branchLen * 0.55 + (Math.random() - 0.5) * 10;
      const by1 = midY + Math.sin(branchAng) * branchLen * 0.55 + (Math.random() - 0.5) * 10;
      const bx2 = midX + Math.cos(branchAng) * branchLen;
      const by2 = midY + Math.sin(branchAng) * branchLen;
      g.lineStyle(2.2, 0xfef08a, alpha * 0.72);
      g.beginPath();
      g.moveTo(midX, midY);
      g.lineTo(bx1, by1);
      g.lineTo(bx2, by2);
      g.strokePath();

      // 起点与命中点电爆光环
      g.fillStyle(0xfef08a, alpha * 0.85);
      g.fillCircle(l.x2, l.y2, 7 * alpha);
      g.lineStyle(2 * alpha, 0xfde047, alpha * 0.7);
      g.strokeCircle(l.x2, l.y2, 13 * (1 - alpha * 0.4));
      drawStar4(l.x2, l.y2, 10 * alpha, 2.5 * alpha, nowT * 10, 0xffffff, alpha);
    }

    // 玩家子弹（动态彗星拖尾 + 武器系专属矢量造型 + 暴击金芒）
    for (const b of this.bullets) {
      if (useCull && (b.x < vLeft || b.x > vRight || b.y < vTop || b.y > vBottom)) continue;
      const ang = Math.atan2(b.vy, b.vx);
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const nx = -sa;
      const ny = ca;
      const spd = Math.hypot(b.vx, b.vy);
      const trailLen = Math.min(34, Math.max(10, spd * 0.052));

      if (b.defId === 'missile') {
        const sc = b.isCluster ? 0.78 : (b.isOverloaded ? 1.24 : 1);
        const flicker = 0.85 + Math.sin(nowT * 45 + b.x * 0.1) * 0.25;
        const mpt = (fwd: number, side = 0): [number, number] => [
          b.x + ca * (fwd * sc) + nx * (side * sc),
          b.y + sa * (fwd * sc) + ny * (side * sc)
        ];
        // 长烟光尾迹
        g.lineStyle(5.5 * sc, b.isOverloaded ? 0xc084fc : 0xfb923c, 0.24);
        g.lineBetween(b.x - ca * 8 * sc, b.y - sa * 8 * sc, b.x - ca * 32 * sc, b.y - sa * 32 * sc);
        // 尾焰（外层橙光 + 内层亮黄）
        g.fillStyle(b.isOverloaded ? 0xc084fc : 0xf97316, 0.82);
        g.fillTriangle(...mpt(-5, -3.5), ...mpt(-5, 3.5), ...mpt(-18 * flicker, 0));
        g.fillStyle(0xfef08a, 0.95);
        g.fillTriangle(...mpt(-5, -1.7), ...mpt(-5, 1.7), ...mpt(-11.5 * flicker, 0));
        // 尾翼
        g.fillStyle(0x475569, 1);
        g.fillTriangle(...mpt(-5.5, -2.5), ...mpt(-2, -2.5), ...mpt(-6.5, -5.2));
        g.fillTriangle(...mpt(-5.5, 2.5), ...mpt(-2, 2.5), ...mpt(-6.5, 5.2));
        // 白色弹体
        g.fillStyle(0xf8fafc, 1);
        g.fillTriangle(...mpt(10, 0), ...mpt(-5.5, -3.8), ...mpt(-5.5, 3.8));
        // 彩色导引头鼻锥
        g.fillStyle(b.isOverloaded ? 0xc084fc : b.color, 1);
        g.fillTriangle(...mpt(10, 0), ...mpt(3.5, -2.4), ...mpt(3.5, 2.4));
        g.fillStyle(0xffffff, 0.95);
        g.fillCircle(...mpt(8.2, 0), 1.4 * sc);
        continue;
      }

      const id = b.defId;
      // 通用暴击光晕
      if (b.isCrit) {
        g.fillStyle(0xfef08a, 0.28);
        g.fillCircle(b.x, b.y, b.r * 2.15);
      }

      // 泡泡系：虹彩半透明气泡 + 月牙高光
      if (id === 'bubble_orb' || id === 'bubble_gatling' || id === 'glue_bubble' || id === 'reflect_bubble' || id === 'bubble_net') {
        g.fillStyle(b.color, 0.24);
        g.fillCircle(b.x, b.y, b.r * 1.45);
        g.fillStyle(b.color, 0.42);
        g.fillCircle(b.x, b.y, b.r * 1.08);
        g.lineStyle(Math.max(1.5, b.r * 0.22), id === 'reflect_bubble' ? 0xf5d0fe : 0xe0f2fe, 0.9);
        g.strokeCircle(b.x, b.y, b.r * 1.06);
        g.fillStyle(0xffffff, 0.9);
        g.fillCircle(b.x - b.r * 0.34, b.y - b.r * 0.34, Math.max(1.4, b.r * 0.28));
        continue;
      }

      // 旋转飞镖/锯片/圆盘/回旋鱼系
      if (id === 'shuriken_fan' || id === 'clone_shuriken' || id === 'buzzsaw_yo' || id === 'polar_disc' || id === 'fish_boomerang' || id === 'vortex_sling') {
        const spin = nowT * 18 + b.r;
        g.lineStyle(b.r * 0.9, b.color, 0.24);
        g.lineBetween(b.x, b.y, b.x - ca * trailLen * 0.9, b.y - sa * trailLen * 0.9);
        drawStar4(b.x, b.y, b.r * 1.7, b.r * 0.55, spin, b.color, 0.96);
        drawStar4(b.x, b.y, b.r * 1.0, b.r * 0.3, -spin, 0xffffff, 0.95);
        continue;
      }

      // 星穹/奥术/棱镜/沙漏系
      if (id === 'star_wand' || id === 'crescent_staff' || id === 'astro_compass' || id === 'ricochet_prism' || id === 'arcane_book' || id === 'portal_seal' || id === 'dim_mirror' || id === 'time_hourglass') {
        g.lineStyle(b.r * 1.05, b.color, 0.28);
        g.lineBetween(b.x, b.y, b.x - ca * trailLen * 1.1, b.y - sa * trailLen * 1.1);
        g.lineStyle(Math.max(1.2, b.r * 0.35), 0xffffff, 0.72);
        g.lineBetween(b.x, b.y, b.x - ca * trailLen * 0.55, b.y - sa * trailLen * 0.55);
        drawStar4(b.x, b.y, b.r * 1.85, b.r * 0.62, nowT * 8 + b.x * 0.02, b.color, 0.92);
        drawStar4(b.x, b.y, b.r * 1.05, b.r * 0.34, nowT * 8 + Math.PI / 4, 0xffffff, 0.98);
        continue;
      }

      // 爆破/火焰/陨石/焦糖/酸液系
      if (id === 'grenade' || id === 'mortar_pack' || id === 'popcorn_mortar' || id === 'butter_flamer' || id === 'meteor_sling' || id === 'caramel_mixer' || id === 'acid_sprayer' || id === 'flare_pistol' || id === 'spark_orb') {
        const flicker = 0.9 + Math.sin(nowT * 36 + b.y * 0.08) * 0.16;
        g.lineStyle(b.r * 1.5, b.color, 0.26);
        g.lineBetween(b.x, b.y, b.x - ca * trailLen, b.y - sa * trailLen);
        g.fillStyle(b.color, 0.35);
        g.fillCircle(b.x, b.y, b.r * 1.8 * flicker);
        g.fillStyle(b.color, 1);
        g.fillCircle(b.x, b.y, b.r * 1.12);
        g.fillStyle(0xfef08a, 0.95);
        g.fillCircle(b.x + ca * b.r * 0.18, b.y + sa * b.r * 0.18, b.r * 0.58);
        g.fillStyle(0xffffff, 0.9);
        g.fillCircle(b.x + ca * b.r * 0.28, b.y + sa * b.r * 0.28, b.r * 0.26);
        continue;
      }

      // 极寒冰晶系
      if (id === 'frost_nova' || id === 'blizzard_cannon' || id === 'glacier_slide' || id === 'frost_dart') {
        g.lineStyle(b.r * 1.0, 0x7dd3fc, 0.3);
        g.lineBetween(b.x, b.y, b.x - ca * trailLen, b.y - sa * trailLen);
        g.fillStyle(0x38bdf8, 0.95);
        g.fillTriangle(
          b.x + ca * b.r * 1.8, b.y + sa * b.r * 1.8,
          b.x + nx * b.r * 0.85, b.y + ny * b.r * 0.85,
          b.x - ca * b.r * 1.2, b.y - sa * b.r * 1.2
        );
        g.fillTriangle(
          b.x + ca * b.r * 1.8, b.y + sa * b.r * 1.8,
          b.x - nx * b.r * 0.85, b.y - ny * b.r * 0.85,
          b.x - ca * b.r * 1.2, b.y - sa * b.r * 1.2
        );
        g.fillStyle(0xffffff, 0.95);
        g.fillCircle(b.x + ca * b.r * 0.4, b.y + sa * b.r * 0.4, b.r * 0.42);
        continue;
      }

      // 科技/雷电/影针/能量弹通用流光弹道
      g.lineStyle(b.r * 1.25, b.color, 0.26);
      g.lineBetween(b.x, b.y, b.x - ca * trailLen, b.y - sa * trailLen);
      g.lineStyle(Math.max(1.2, b.r * 0.48), 0xffffff, 0.72);
      g.lineBetween(b.x, b.y, b.x - ca * trailLen * 0.52, b.y - sa * trailLen * 0.52);

      if (fxPool) {
        const sc = (b.r / 6.5) * 0.5;
        fxPool.draw(BAKED_TEX.bulletGlow, b.x - viewX, b.y - viewY, sc, sc, 1, b.color, ang);
      } else {
        g.fillStyle(b.color, 0.3);
        g.fillCircle(b.x, b.y, b.r * 1.85);
        g.fillStyle(b.color, 1);
        g.fillTriangle(
          b.x + ca * b.r * 1.6, b.y + sa * b.r * 1.6,
          b.x - ca * b.r * 0.9 + nx * b.r * 0.9, b.y - sa * b.r * 0.9 + ny * b.r * 0.9,
          b.x - ca * b.r * 0.9 - nx * b.r * 0.9, b.y - sa * b.r * 0.9 - ny * b.r * 0.9
        );
        g.fillStyle(0xffffff, 1);
        g.fillCircle(b.x + ca * b.r * 0.2, b.y + sa * b.r * 0.2, b.r * 0.48);
      }
    }

    // 多形态粒子（圆点 / 拖尾火花 / 扩散光环 / 闪耀星芒）
    for (const p of this.particles) {
      if (useCull && (p.x < vLeft || p.x > vRight || p.y < vTop || p.y > vBottom)) continue;
      const alpha = Math.max(0, p.life / p.maxLife);
      if (p.shape === 'ring') {
        g.lineStyle(Math.max(1.2, 3.8 * alpha), p.color, alpha * 0.85);
        g.strokeCircle(p.x, p.y, p.r);
      } else if (p.shape === 'star') {
        drawStar4(p.x, p.y, p.r * (0.7 + alpha * 0.9), p.r * 0.3 * alpha, p.angle ?? 0, p.color, alpha);
      } else if (p.shape === 'spark') {
        const ang = Math.atan2(p.vy, p.vx);
        const len = Math.max(4, Math.hypot(p.vx, p.vy) * 0.045 * (0.6 + alpha * 0.6));
        g.lineStyle(Math.max(1.2, p.r * 0.65 * alpha), p.color, alpha);
        g.lineBetween(p.x, p.y, p.x - Math.cos(ang) * len, p.y - Math.sin(ang) * len);
      } else if (fxPool) {
        const sc = (p.r / 5.5) * 0.5;
        fxPool.draw(BAKED_TEX.particleDot, p.x - viewX, p.y - viewY, sc, sc, alpha, p.color, 0);
      } else {
        g.fillStyle(p.color, alpha * 0.35);
        g.fillCircle(p.x, p.y, p.r * 1.45);
        g.fillStyle(p.color, alpha);
        g.fillCircle(p.x, p.y, p.r);
      }
    }
  }
}

/**
 * 统一绘制 11 把武器的高辨识度矢量造型（造型与实际机制强关联，局内战斗与商店/背包卡片共用）
 */
export function drawWeaponShape(
  g: Phaser.GameObjects.Graphics,
  defId: WeaponId,
  wx: number,
  wy: number,
  angle: number,
  scale = 1,
  tierColor = 0xd4d4d8,
  animT = 0,
  kick = 0
): void {
  const def = WEAPON_DEFS[defId];
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const px = -sin;
  const py = cos;
  const s = (v: number): number => v * scale;
  const lw = (v: number): number => Math.max(1.2, v * scale);
  const pt = (fwd: number, side = 0): [number, number] => [
    wx + cos * s(fwd) + px * s(side),
    wy + sin * s(fwd) + py * s(side)
  ];

  switch (defId) {
    case 'drone': {
      // 浮游无人机：后掠隐身三角机身 + 双侧涵道旋翼 + 前置索敌光学眼（体现自动追击残血）
      const bob = animT > 0 ? Math.sin(animT * 7 + wx * 0.05) * s(2) : 0;
      const dy = wy + bob;
      const dpt = (fwd: number, side = 0): [number, number] => [
        wx + cos * s(fwd) + px * s(side),
        dy + sin * s(fwd) + py * s(side)
      ];
      // 底部悬浮蓝光
      g.fillStyle(0x38bdf8, 0.2);
      g.fillCircle(wx, dy + s(3), s(14));
      // 尾翼喷射微光
      const [tlx, tly] = dpt(-13, 0);
      g.fillStyle(0x38bdf8, 0.55);
      g.fillTriangle(
        ...dpt(-9, -3.5),
        ...dpt(-9, 3.5),
        tlx + cos * -s(3),
        tly + sin * -s(3)
      );
      // 旋翼连接臂
      g.lineStyle(lw(2.6), 0x475569, 1);
      g.lineBetween(...dpt(-1, -13), ...dpt(-1, 13));
      // 双侧涵道旋翼环 + 旋转桨叶
      for (const side of [-13.5, 13.5]) {
        const [rx, ry] = dpt(-1, side);
        g.fillStyle(0x0f172a, 0.92);
        g.fillCircle(rx, ry, s(5.2));
        g.lineStyle(lw(1.8), 0x38bdf8, 0.9);
        g.strokeCircle(rx, ry, s(5.2));
        const spin = animT > 0 ? animT * 20 : 0.6;
        g.lineStyle(lw(1.3), 0xe0f2fe, 0.9);
        g.lineBetween(
          rx - Math.cos(spin) * s(3.8),
          ry - Math.sin(spin) * s(3.8),
          rx + Math.cos(spin) * s(3.8),
          ry + Math.sin(spin) * s(3.8)
        );
      }
      // 主机身（锐利三角翼）
      g.fillStyle(0x0f172a, 0.96);
      g.lineStyle(lw(2.2), tierColor, 1);
      g.beginPath();
      g.moveTo(...dpt(15, 0));
      g.lineTo(...dpt(2, 9));
      g.lineTo(...dpt(-9, 10.5));
      g.lineTo(...dpt(-6, 0));
      g.lineTo(...dpt(-9, -10.5));
      g.lineTo(...dpt(2, -9));
      g.closePath();
      g.fillPath();
      g.strokePath();
      // 机身装甲高光线
      g.lineStyle(lw(1.2), 0x94a3b8, 0.6);
      g.lineBetween(...dpt(9, 0), ...dpt(-5, 0));
      // 前置锁定光学眼（红/蓝双层；开火瞬间锁定闪烁）
      const [ex, ey] = dpt(6.5, 0);
      g.fillStyle(kick > 0.25 ? 0xf87171 : 0x38bdf8, 1);
      g.fillCircle(ex, ey, s(3.6 + kick * 1.2));
      g.fillStyle(0xffffff, 1);
      g.fillCircle(ex + cos * s(0.8), ey + sin * s(0.8), s(1.6 + kick * 0.6));
      if (kick > 0.05) {
        g.lineStyle(lw(2.2), 0x38bdf8, Math.min(1, kick));
        g.lineBetween(...dpt(14, 0), ...dpt(24 + kick * 6, 0));
      }
      break;
    }
    case 'arc': {
      // 电弧法杖：握把护环石墨杖身 + 音叉双爪避雷叉 + 跳跃闪电弧与脉冲电球（体现链式闪电感电）
      const pulse = animT > 0 ? Math.sin(animT * 18) * s(1.4) : 0;
      // 杖身
      g.lineStyle(lw(4.4), 0x334155, 1);
      g.lineBetween(...pt(-17, 0), ...pt(8, 0));
      // 尾端配重尖锥
      g.fillStyle(0x64748b, 1);
      g.fillTriangle(...pt(-20, 0), ...pt(-14, -3), ...pt(-14, 3));
      // 金色握把与导流环
      g.lineStyle(lw(2.8), 0xfacc15, 0.95);
      for (const off of [-9, -3, 6]) {
        g.lineBetween(...pt(off, -3.8), ...pt(off, 3.8));
      }
      // Y 字音叉放电爪（双折角）
      g.lineStyle(lw(2.6), tierColor, 1);
      g.beginPath();
      g.moveTo(...pt(7, 0));
      g.lineTo(...pt(12, 6.5));
      g.lineTo(...pt(21, 5.5));
      g.strokePath();
      g.beginPath();
      g.moveTo(...pt(7, 0));
      g.lineTo(...pt(12, -6.5));
      g.lineTo(...pt(21, -5.5));
      g.strokePath();
      // 音叉爪尖小电弧
      g.lineStyle(lw(1.5), 0xfef08a, 0.95);
      g.beginPath();
      g.moveTo(...pt(20.5, -5.2));
      g.lineTo(...pt(17.5, -1.2));
      g.lineTo(...pt(20.5, 1.5));
      g.lineTo(...pt(20.5, 5.2));
      g.strokePath();
      // 中心悬空黄电球（放电瞬间扩大闪烁）
      const [ox, oy] = pt(16.5, 0);
      g.fillStyle(0xfacc15, Math.min(0.85, 0.32 + kick * 0.45));
      g.fillCircle(ox, oy, s(7.5 + kick * 5) + pulse);
      g.fillStyle(0xfef08a, 1);
      g.fillCircle(ox, oy, s(3.8 + kick * 1.8));
      g.fillStyle(0xffffff, 1);
      g.fillCircle(ox, oy, s(1.6 + kick * 1.2));
      if (kick > 0.08) {
        g.lineStyle(lw(1.8), 0xffffff, Math.min(1, kick));
        g.lineBetween(...pt(21, -5.5), ...pt(28, -9));
        g.lineBetween(...pt(21, 5.5), ...pt(28, 9));
        g.lineBetween(...pt(20, 0), ...pt(29, (Math.sin(animT * 60) > 0 ? 3 : -3)));
      }
      break;
    }
    case 'tesla_coil': {
      // 雷暴法杖：重型粗柄 + 三层铜质特斯拉线圈与散热翼 + 巨型玻璃雷暴球（体现大范围雷暴）
      const pulse = animT > 0 ? Math.sin(animT * 12) * s(1.2) : 0;
      // 粗柄钢杆
      g.lineStyle(lw(6.2), 0x1e293b, 1);
      g.lineBetween(...pt(-18, 0), ...pt(8, 0));
      // 底部厚重底座
      g.fillStyle(0x475569, 1);
      g.fillCircle(...pt(-17, 0), s(4.2));
      // 三层铜色特斯拉感应线圈 + 两侧高压翼片
      g.lineStyle(lw(2.6), kick > 0.2 ? 0xfef08a : 0xf59e0b, 1);
      for (const [off, w] of [[-4, 6.2], [0.5, 7.6], [5, 8.8]] as const) {
        g.lineBetween(...pt(off, -w), ...pt(off, w));
      }
      g.lineStyle(lw(1.6), 0xfde047, 0.85);
      g.lineBetween(...pt(5, -10.5), ...pt(9, -12.5));
      g.lineBetween(...pt(5, 10.5), ...pt(9, 12.5));
      // 巨型玻璃雷暴穹顶球（触发雷暴时向外爆发闪电辐条）
      const [ox, oy] = pt(16, 0);
      g.fillStyle(0x3b82f6, Math.min(0.8, 0.25 + kick * 0.4));
      g.fillCircle(ox, oy, s(12.2 + kick * 7) + pulse);
      g.fillStyle(0x1d4ed8, 0.42);
      g.lineStyle(lw(2.6), kick > 0.3 ? 0xe0f2fe : tierColor, 1);
      g.fillCircle(ox, oy, s(10 + kick * 1.5));
      g.strokeCircle(ox, oy, s(10 + kick * 1.5));
      // 球内电弧叉
      g.lineStyle(lw(1.6), 0x93c5fd, 0.95);
      g.lineBetween(...pt(16, 0), ...pt(21, -5));
      g.lineBetween(...pt(16, 0), ...pt(21, 5));
      g.lineBetween(...pt(16, 0), ...pt(12, 6));
      if (kick > 0.08) {
        g.lineStyle(lw(2), 0xffffff, Math.min(1, kick));
        for (let i = 0; i < 4; i++) {
          const a = animT * 20 + i * (Math.PI / 2);
          g.lineBetween(
            ox + Math.cos(a) * s(10),
            oy + Math.sin(a) * s(10),
            ox + Math.cos(a + 0.15) * s(17 + kick * 5),
            oy + Math.sin(a + 0.15) * s(17 + kick * 5)
          );
        }
      }
      // 白炽核心与玻璃高光
      g.fillStyle(0xffffff, 0.95);
      g.fillCircle(ox, oy, s(3.2 + kick * 1.8));
      g.fillStyle(0xe0f2fe, 0.75);
      g.fillCircle(ox + cos * s(3.5) - px * s(3.5), oy + sin * s(3.5) - py * s(3.5), s(2));
      break;
    }
    case 'baton': {
      // 脉冲护盾：重装甲弧形发生器脊骨 + 双层橙色力场盾面 + 外扩震荡波（体现受击反震脉冲）
      const shieldR = s(17.5);
      // 外层脉冲柔光弧
      g.lineStyle(lw(8.5), 0xfb923c, Math.min(0.95, 0.22 + kick * 0.5));
      g.beginPath();
      g.arc(wx, wy, shieldR + s(1.5), angle - 1.12, angle + 1.12, false);
      g.strokePath();
      if (kick > 0.05) {
        // 击发时外扩震荡波弧
        const waveR = shieldR + s((1 - kick) * 20 + 4);
        g.lineStyle(lw(3.2), 0xfed7aa, Math.min(1, kick));
        g.beginPath();
        g.arc(wx, wy, waveR, angle - 1.18, angle + 1.18, false);
        g.strokePath();
      }
      // 内侧深灰护盾握架脊骨
      g.lineStyle(lw(3.8), 0x334155, 1);
      g.beginPath();
      g.arc(wx, wy, shieldR - s(3.5), angle - 0.85, angle + 0.85, false);
      g.strokePath();
      // 主力场盾面
      g.lineStyle(lw(3.4), kick > 0.35 ? 0xffffff : tierColor, 1);
      g.beginPath();
      g.arc(wx, wy, shieldR, angle - 1.05, angle + 1.05, false);
      g.strokePath();
      // 盾面亮白高光内弧
      g.lineStyle(lw(1.5), 0xffedd5, 0.85);
      g.beginPath();
      g.arc(wx, wy, shieldR - s(0.8), angle - 0.68, angle + 0.68, false);
      g.strokePath();
      // 上下能量锚点
      g.fillStyle(0xf97316, 1);
      for (const aOff of [-0.95, 0.95]) {
        g.fillCircle(wx + Math.cos(angle + aOff) * shieldR, wy + Math.sin(angle + aOff) * shieldR, s(2.8));
      }
      // 中央反震脉冲发生核
      const [cx, cy] = pt(shieldR / scale, 0);
      g.fillStyle(0xfb923c, Math.min(0.95, 0.5 + kick * 0.4));
      g.fillCircle(cx, cy, s(6 + kick * 3));
      g.fillStyle(0xffffff, 1);
      g.fillCircle(cx, cy, s(2.8 + kick * 1.2));
      break;
    }
    case 'missile': {
      // 追踪微导弹：发射时 2 枚微导弹依次离巢喷焰飞出 -> 空舱回填补弹动画
      const k = Math.min(1, Math.max(0, kick));
      // 尾部喷口
      g.fillStyle(0x475569, 1);
      g.fillRect(wx - cos * s(13) - s(2.5), wy - sin * s(13) - s(2.5), s(5), s(5));
      // 装甲发射巢主体
      g.fillStyle(0x1f2937, 0.98);
      g.lineStyle(lw(2.3), tierColor, 1);
      g.beginPath();
      g.moveTo(...pt(-11, -10.5));
      g.lineTo(...pt(9, -11.5));
      g.lineTo(...pt(9, 11.5));
      g.lineTo(...pt(-11, 10.5));
      g.closePath();
      g.fillPath();
      g.strokePath();
      // 巢体中间分舱隔线与橙色警示带
      g.lineStyle(lw(1.6), 0x475569, 0.9);
      g.lineBetween(...pt(-11, 0), ...pt(9, 0));
      g.lineStyle(lw(2.8), 0xf97316, 0.9);
      g.lineBetween(...pt(-2, -10.5), ...pt(-2, 10.5));

      // 发射阶段：前段(k > 0.42)显示空舱与尾部反冲焰（真实导弹子弹已从双舱口射出）；后段(0 < k <= 0.42)新弹滑入补装
      if (k > 0.42) {
        const backAlpha = (k - 0.42) / 0.58;
        for (const side of [-5.5, 5.5]) {
          // 尾部反冲尾焰喷出
          g.fillStyle(0xf97316, 0.72 * backAlpha);
          g.fillTriangle(
            ...pt(-11.5, side - 3.2),
            ...pt(-11.5, side + 3.2),
            ...pt(-11.5 - 10 * backAlpha, side)
          );
          // 发射舱口空洞余烟
          g.fillStyle(0x09090b, 0.92);
          g.fillCircle(...pt(8.5, side), s(3.4));
          g.fillStyle(0xfdba74, 0.65 * backAlpha);
          g.fillCircle(...pt(9.5, side), s(2.4 * backAlpha));
        }
      } else {
        // 待机或补弹阶段
        const reloadProg = k > 0 ? 1 - k / 0.42 : 1; // 0 -> 1 滑回就位
        const tipFwd = 10 + reloadProg * 6;
        const baseFwd = 2 + reloadProg * 6;
        // 尾部微弱点火光
        g.fillStyle(0xfdba74, 0.75);
        g.fillCircle(...pt(-11.5, -5.5), s(2.6));
        g.fillCircle(...pt(-11.5, 5.5), s(2.6));
        // 两枚露头圆锥追踪弹头（白弹体 + 橙红导引头）
        for (const side of [-5.5, 5.5]) {
          if (reloadProg < 0.95) {
            g.fillStyle(0x09090b, 0.85);
            g.fillCircle(...pt(8.5, side), s(3.3));
          }
          g.fillStyle(0xe2e8f0, 1);
          g.fillTriangle(...pt(tipFwd, side), ...pt(baseFwd, side - 3.6), ...pt(baseFwd, side + 3.6));
          g.fillStyle(0xf97316, 1);
          g.fillTriangle(...pt(tipFwd, side), ...pt(tipFwd - 4, side - 1.9), ...pt(tipFwd - 4, side + 1.9));
          g.fillStyle(0xfef08a, 1);
          g.fillCircle(...pt(tipFwd - 0.8, side), s(1.1));
        }
      }
      break;
    }
    case 'railgun': {
      // 磁轨穿甲炮：重型后置电容仓 + 超长双平行电磁导轨 + 导轨线圈卡箍 + 绿光加速缝
      // 后置重型蓄能电容仓
      g.fillStyle(0x0f172a, 0.98);
      g.lineStyle(lw(2.2), tierColor, 1);
      g.beginPath();
      g.moveTo(...pt(-14, -7.5));
      g.lineTo(...pt(-1, -7.5));
      g.lineTo(...pt(2, -5.5));
      g.lineTo(...pt(2, 5.5));
      g.lineTo(...pt(-1, 7.5));
      g.lineTo(...pt(-14, 7.5));
      g.closePath();
      g.fillPath();
      g.strokePath();
      // 电容仓内部绿色电池条
      for (const off of [-10.5, -6.5, -2.5]) {
        g.lineStyle(lw(2.2), kick > 0.3 ? 0xffffff : 0x4ade80, 0.95);
        g.lineBetween(...pt(off, -4), ...pt(off, 4));
      }
      // 双长平行电磁导轨（外钢灰）
      g.lineStyle(lw(3.8), 0x475569, 1);
      g.lineBetween(...pt(-1, 4.8), ...pt(22, 4.8));
      g.lineBetween(...pt(-1, -4.8), ...pt(22, -4.8));
      // 导轨内侧金属高光
      g.lineStyle(lw(1.2), 0xcbd5e1, 0.7);
      g.lineBetween(...pt(1, 3.6), ...pt(21, 3.6));
      g.lineBetween(...pt(1, -3.6), ...pt(21, -3.6));
      // 导轨加速卡箍
      g.lineStyle(lw(1.8), 0x94a3b8, 0.95);
      for (const off of [6, 12, 17.5]) {
        g.lineBetween(...pt(off, -6.2), ...pt(off, 6.2));
      }
      // 中央贯穿亮绿电磁加速槽
      g.lineStyle(lw(2.6 + kick * 2.2), 0x4ade80, 1);
      g.lineBetween(...pt(-2, 0), ...pt(21, 0));
      g.lineStyle(lw(1.1 + kick * 1.2), 0xffffff, 0.95);
      g.lineBetween(...pt(10, 0), ...pt(22 + kick * 8, 0));
      // 枪口穿甲聚焦点 / 击发爆闪
      g.fillStyle(0x4ade80, Math.min(0.95, 0.45 + kick * 0.45));
      g.fillCircle(...pt(22, 0), s(4.2 + kick * 5));
      if (kick > 0.1) {
        g.fillStyle(0xffffff, Math.min(1, kick));
        g.fillCircle(...pt(22.5, 0), s(3 + kick * 2.2));
      }
      break;
    }
    case 'grenade': {
      // 震爆榴弹筒：工业厚重后托 + 6孔转轮弹鼓（红弹底） + 粗短广口爆破炮管 + 警示环
      // 后托握把
      g.fillStyle(0x27272a, 1);
      g.fillTriangle(...pt(-14, -4), ...pt(-6, -5.5), ...pt(-6, 5.5));
      // 粗短大口径炮管
      g.lineStyle(lw(10.5), 0x27272a, 1);
      g.lineBetween(...pt(-4, 0), ...pt(14.5, 0));
      // 炮口爆破焰光（开火瞬间）
      if (kick > 0.1) {
        const blast = Math.min(1, kick);
        g.fillStyle(0xef4444, 0.75 * blast);
        g.fillTriangle(...pt(14.5, -6.5), ...pt(14.5, 6.5), ...pt(14.5 + 15 * blast, 0));
        g.fillStyle(0xfef08a, 0.9 * blast);
        g.fillCircle(...pt(16.5, 0), s(4.5 * blast));
      }
      // 炮口加粗消焰喇叭环
      g.lineStyle(lw(2.8), 0x52525b, 1);
      g.lineBetween(...pt(14.5, -7), ...pt(14.5, 7));
      // 红橙爆破警示箍
      g.lineStyle(lw(3.2), 0xef4444, 1);
      g.lineBetween(...pt(9.5, -5.8), ...pt(9.5, 5.8));
      g.lineStyle(lw(1.6), 0xf59e0b, 0.95);
      g.lineBetween(...pt(6.5, -5.4), ...pt(6.5, 5.4));
      // 大号转轮弹鼓（开火时随 kick 旋转一格）
      const [dx, dy] = pt(-2.5, 0);
      g.fillStyle(0x18181b, 1);
      g.lineStyle(lw(2.4), tierColor, 1);
      g.fillCircle(dx, dy, s(9.8));
      g.strokeCircle(dx, dy, s(9.8));
      const drumRot = kick > 0 ? (1 - kick) * (Math.PI / 3) : 0;
      for (let i = 0; i < 6; i++) {
        const a = angle + drumRot + (Math.PI * 2 / 6) * i;
        const cx = dx + Math.cos(a) * s(5.2);
        const cy = dy + Math.sin(a) * s(5.2);
        g.fillStyle(i % 2 === 0 ? 0xef4444 : 0xf97316, 0.95);
        g.fillCircle(cx, cy, s(2));
      }
      g.fillStyle(0x71717a, 1);
      g.fillCircle(dx, dy, s(2.2));
      break;
    }
    case 'cryo_beam': {
      // 极寒脉冲枪：后挂加压玻璃液氮罐 + 金属冷媒调压阀 + 双管极寒喷射管（体现高频减速）
      // 双管液氮枪管
      g.lineStyle(lw(3.2), 0x38bdf8, 1);
      g.lineBetween(...pt(-1, 3.2), ...pt(17.5, 3.2));
      g.lineBetween(...pt(-1, -3.2), ...pt(17.5, -3.2));
      // 枪管中段散热冰蓝翅片
      g.lineStyle(lw(2), 0xe0f2fe, 0.95);
      for (const off of [5, 10, 14.5]) {
        g.lineBetween(...pt(off, -5.2), ...pt(off, 5.2));
      }
      // 金属调压阀颈部
      g.lineStyle(lw(4), 0x475569, 1);
      g.lineBetween(...pt(-1, -6), ...pt(-1, 6));
      // 加压冰蓝冷媒玻璃罐
      const [tx, ty] = pt(-8.5, 0);
      g.fillStyle(kick > 0.25 ? 0x38bdf8 : 0x0284c7, 0.85);
      g.lineStyle(lw(2.2), tierColor, 1);
      g.fillCircle(tx, ty, s(7.6));
      g.strokeCircle(tx, ty, s(7.6));
      // 玻璃罐高光与冰晶泡
      g.fillStyle(0xbae6fd, 0.9);
      g.fillCircle(tx + cos * s(2) - px * s(2.5), ty + sin * s(2) - py * s(2.5), s(2.4));
      g.fillStyle(0xffffff, 0.95);
      g.fillCircle(tx - cos * s(1.5) + px * s(2), ty - sin * s(1.5) + py * s(2), s(1.2));
      // 枪口极寒寒气尖点与喷射冰雾锥
      if (kick > 0.1) {
        g.fillStyle(0xe0f2fe, 0.72 * Math.min(1, kick));
        g.fillTriangle(...pt(17.5, -3.5), ...pt(17.5, 3.5), ...pt(17.5 + 12 * kick, 0));
      }
      g.fillStyle(0xe0f2fe, 0.95);
      g.fillCircle(...pt(18, 0), s(2.6 + kick * 1.8));
      break;
    }
    case 'frost_nova': {
      // 冰晶冲击锤：包铁长锤柄 + 锻钢套环 + 多面切面巨型冰晶锤头与震荡寒芒（360° 圆形 PBAoE）
      // 锤柄
      g.lineStyle(lw(4.4), 0x475569, 1);
      g.lineBetween(...pt(-15, 0), ...pt(10, 0));
      // 握把绑带
      g.lineStyle(lw(2), 0x94a3b8, 0.9);
      for (const off of [-12, -8, -4]) {
        g.lineBetween(...pt(off, -2.5), ...pt(off, 2.5));
      }
      // 锤头底座铁箍
      g.lineStyle(lw(4.2), 0x334155, 1);
      g.lineBetween(...pt(6, -6.5), ...pt(6, 6.5));
      // 锤击瞬间冰霜爆闪光圈
      if (kick > 0.08) {
        const [hx, hy] = pt(14.5, 0);
        g.fillStyle(0x7dd3fc, 0.36 * Math.min(1, kick));
        g.fillCircle(hx, hy, s(15 + (1 - kick) * 14));
      }
      // 巨型多面切面冰晶锤头
      g.fillStyle(kick > 0.45 ? 0xe0f2fe : 0x38bdf8, 0.94);
      g.lineStyle(lw(2.3), tierColor, 1);
      g.beginPath();
      g.moveTo(...pt(7, -11.5));
      g.lineTo(...pt(14, -14)); // 上尖冰刺
      g.lineTo(...pt(19.5, -8.5));
      g.lineTo(...pt(22.5, 0)); // 前尖重击面
      g.lineTo(...pt(19.5, 8.5));
      g.lineTo(...pt(14, 14)); // 下尖冰刺
      g.lineTo(...pt(7, 11.5));
      g.lineTo(...pt(8.5, 0));
      g.closePath();
      g.fillPath();
      g.strokePath();
      // 锤头切面高光折射
      g.fillStyle(0xe0f2fe, 0.85);
      g.beginPath();
      g.moveTo(...pt(10, -8));
      g.lineTo(...pt(18, -6));
      g.lineTo(...pt(20.5, 0));
      g.lineTo(...pt(13.5, 0));
      g.closePath();
      g.fillPath();
      // 内部冰晶亮核
      g.fillStyle(0xffffff, 0.95);
      g.fillCircle(...pt(14.5, 0), s(2.8 + kick * 1.6));
      break;
    }
    case 'laser': {
      // 聚焦镭射仪：三角光学发射舱 + 三片聚焦镜爪 + 绯红蓄能棱镜（体现持续贯穿切割光束）
      const pulse = animT > 0 ? Math.sin(animT * 16) * s(1.1) : 0;
      // 三角光学底盘
      g.fillStyle(0x1f2937, 0.98);
      g.lineStyle(lw(2.2), tierColor, 1);
      g.beginPath();
      g.moveTo(...pt(-12, -10));
      g.lineTo(...pt(10, -4.5));
      g.lineTo(...pt(10, 4.5));
      g.lineTo(...pt(-12, 10));
      g.closePath();
      g.fillPath();
      g.strokePath();
      // 机身内部绯红光导管
      g.lineStyle(lw(2.2 + kick * 1.6), kick > 0.3 ? 0xfda4af : 0xf43f5e, 0.95);
      g.lineBetween(...pt(-8, 0), ...pt(10, 0));
      // 尾端散热格栅
      g.lineStyle(lw(1.8), 0x64748b, 0.9);
      g.lineBetween(...pt(-9, -6.5), ...pt(-9, 6.5));
      // 三爪光学聚焦钳（向焦点收束）
      g.lineStyle(lw(2.2), 0x94a3b8, 1);
      g.lineBetween(...pt(6, 7.5), ...pt(18.5, 3.2));
      g.lineBetween(...pt(6, -7.5), ...pt(18.5, -3.2));
      // 前置焦距环
      g.lineStyle(lw(1.8), 0xfb7185, 0.9);
      g.lineBetween(...pt(11.5, -5.2), ...pt(11.5, 5.2));
      // 聚焦点白炽绯红晶核
      const [fx, fy] = pt(16, 0);
      g.fillStyle(0xf43f5e, Math.min(0.9, 0.36 + kick * 0.45));
      g.fillCircle(fx, fy, s(6.2 + kick * 3.8) + pulse);
      g.fillStyle(0xfda4af, 0.95);
      g.fillCircle(fx, fy, s(3.2 + kick * 1.4));
      g.fillStyle(0xffffff, 1);
      g.fillCircle(fx, fy, s(1.6 + kick * 1.0));
      break;
    }
    default: {
      // repulsor 掌心激光炮：银白装甲圆掌环 + 后掠散热翼 + 同心青光聚能瞳 + 双叉发射口（体现高速能量弹）
      const pulse = animT > 0 ? Math.sin(animT * 14) * s(0.9) : 0;
      // 两侧后掠散热翼
      g.fillStyle(0x475569, 1);
      g.fillTriangle(...pt(-4, 10), ...pt(7, 13.5), ...pt(1, 7));
      g.fillTriangle(...pt(-4, -10), ...pt(7, -13.5), ...pt(1, -7));
      // 主体装甲圆掌基座
      g.fillStyle(0xf8fafc, 1);
      g.lineStyle(lw(2.6), tierColor, 1);
      g.fillCircle(wx, wy, s(11));
      g.strokeCircle(wx, wy, s(11));
      // 内圈金属机械环
      g.lineStyle(lw(1.8), 0x334155, 0.85);
      g.strokeCircle(wx, wy, s(7.6));
      // 双叉前导流发射口
      g.lineStyle(lw(2.6), 0x64748b, 1);
      g.lineBetween(...pt(7, 4.2), ...pt(17.5, 3.2));
      g.lineBetween(...pt(7, -4.2), ...pt(17.5, -3.2));
      // 青色高能聚能核心
      g.fillStyle(def.color, Math.min(0.9, 0.35 + kick * 0.45));
      g.fillCircle(wx, wy, s(6.8 + kick * 2.5) + pulse);
      g.fillStyle(def.color, 1);
      g.fillCircle(wx, wy, s(4.8 + kick * 1.2));
      g.fillStyle(0xffffff, 1);
      g.fillCircle(wx, wy, s(2.2 + kick * 0.8));
      // 前向发射能量束尖点 / 炮口闪光
      g.lineStyle(lw(3 + kick * 2), def.color, 1);
      g.lineBetween(...pt(5, 0), ...pt(18.5 + kick * 8, 0));
      g.fillStyle(0xffffff, 0.95);
      g.fillCircle(...pt(18.5, 0), s(2 + kick * 3));
      if (kick > 0.1) {
        g.lineStyle(lw(1.8), 0x67e8f9, Math.min(1, kick));
        g.strokeCircle(...pt(18.5, 0), s(4 + (1 - kick) * 7));
      }
      break;
    }
    case 'bubble_orb': {
      // 幻泡法球：环形托架 + 幻彩大泡泡
      const [bx, by] = pt(10, 0);
      g.lineStyle(lw(3.2), 0x475569, 1);
      g.lineBetween(...pt(-12, 0), ...pt(2, 0));
      g.fillStyle(0xe879f9, 0.25);
      g.lineStyle(lw(2.4), tierColor, 1);
      g.fillCircle(bx, by, s(10.5 + kick * 2.5));
      g.strokeCircle(bx, by, s(10.5 + kick * 2.5));
      g.fillStyle(0xffffff, 0.85);
      g.fillCircle(bx - cos * s(3) - px * s(3), by - sin * s(3) - py * s(3), s(2.8));
      break;
    }
    case 'star_wand': {
      // 星屑魔杖：纤细金柄 + 四芒星尖
      g.lineStyle(lw(3.4), 0x7c3aed, 1);
      g.lineBetween(...pt(-16, 0), ...pt(10, 0));
      const [sx, sy] = pt(15, 0);
      g.fillStyle(0xfde047, 1);
      g.lineStyle(lw(1.8), tierColor, 1);
      g.fillCircle(sx, sy, s(5.5 + kick * 2));
      g.lineStyle(lw(2.2), 0xffffff, 0.95);
      g.lineBetween(...pt(15, -9 - kick * 3), ...pt(15, 9 + kick * 3));
      g.lineBetween(...pt(6 - kick * 3, 0), ...pt(24 + kick * 3, 0));
      break;
    }
    case 'boomerang_disc': {
      // 回旋光镖：弯月双翼回旋镖
      g.fillStyle(0x0f172a, 0.92);
      g.lineStyle(lw(3), tierColor, 1);
      g.beginPath();
      g.arc(wx, wy, s(13), angle - 1.1, angle + 1.1, false);
      g.strokePath();
      g.fillStyle(0x2dd4bf, 0.95);
      g.fillCircle(...pt(13, 0), s(3.2 + kick * 1.5));
      g.fillCircle(...pt(5, -10.5), s(2.4));
      g.fillCircle(...pt(5, 10.5), s(2.4));
      break;
    }
    case 'ricochet_prism': {
      // 弹跳棱镜：悬空折射菱晶
      g.fillStyle(0xc084fc, 0.45);
      g.lineStyle(lw(2.4), tierColor, 1);
      g.beginPath();
      g.moveTo(...pt(17, 0));
      g.lineTo(...pt(2, -10));
      g.lineTo(...pt(-11, 0));
      g.lineTo(...pt(2, 10));
      g.closePath();
      g.fillPath();
      g.strokePath();
      g.fillStyle(0xffffff, 0.95);
      g.fillCircle(...pt(3, 0), s(3.2 + kick * 1.5));
      break;
    }
    case 'gravity_anchor': {
      // 引力锚枪：重型铁锚炮口 + 紫蓝引力核
      g.lineStyle(lw(4), 0x334155, 1);
      g.lineBetween(...pt(-12, 0), ...pt(14, 0));
      g.lineStyle(lw(2.8), tierColor, 1);
      g.lineBetween(...pt(8, -9), ...pt(16, -4));
      g.lineBetween(...pt(8, 9), ...pt(16, 4));
      g.fillStyle(0x818cf8, 0.85);
      g.fillCircle(...pt(14, 0), s(5 + kick * 2.5));
      break;
    }
    case 'prism_scatter': {
      // 棱镜散弹炮：宽喇叭散射口
      g.fillStyle(0x1f2937, 0.96);
      g.lineStyle(lw(2.2), tierColor, 1);
      g.beginPath();
      g.moveTo(...pt(-12, -5));
      g.lineTo(...pt(12, -11));
      g.lineTo(...pt(12, 11));
      g.lineTo(...pt(-12, 5));
      g.closePath();
      g.fillPath();
      g.strokePath();
      g.fillStyle(0xf472b6, 0.95);
      g.fillCircle(...pt(11, -5), s(2.4));
      g.fillCircle(...pt(11, 0), s(2.6));
      g.fillCircle(...pt(11, 5), s(2.4));
      break;
    }
    case 'orbital_beacon': {
      // 轨道信标：卫星雷达碟 + 天基信号灯
      g.fillStyle(0x1e293b, 0.95);
      g.lineStyle(lw(2.4), tierColor, 1);
      g.fillCircle(wx, wy, s(9.5));
      g.strokeCircle(wx, wy, s(9.5));
      g.lineStyle(lw(2.2), 0xfbbf24, 1);
      g.lineBetween(...pt(-10, -8), ...pt(10, 8));
      g.fillStyle(kick > 0.2 ? 0xffffff : 0xfbbf24, 1);
      g.fillCircle(...pt(0, 0), s(3.8 + kick * 2));
      break;
    }
    case 'shadow_dagger': {
      // 影刃双匕：交叉弯弧紫刃
      g.fillStyle(0x1e1b4b, 0.96);
      g.lineStyle(lw(2.2), tierColor, 1);
      g.beginPath();
      g.moveTo(...pt(-8, -4));
      g.lineTo(...pt(16, -2));
      g.lineTo(...pt(6, -7.5));
      g.closePath();
      g.fillPath();
      g.strokePath();
      g.beginPath();
      g.moveTo(...pt(-8, 4));
      g.lineTo(...pt(16, 2));
      g.lineTo(...pt(6, 7.5));
      g.closePath();
      g.fillPath();
      g.strokePath();
      break;
    }
    case 'arcane_book': {
      // 秘法星环书：翻开的魔法书页 + 符文光环
      g.fillStyle(0x4c1d95, 0.95);
      g.lineStyle(lw(2.2), tierColor, 1);
      g.beginPath();
      g.moveTo(...pt(-9, -11));
      g.lineTo(...pt(9, -8));
      g.lineTo(...pt(9, 8));
      g.lineTo(...pt(-9, 11));
      g.closePath();
      g.fillPath();
      g.strokePath();
      g.lineStyle(lw(1.6), 0xfef08a, 0.95);
      g.lineBetween(...pt(-6, 0), ...pt(7, 0));
      g.strokeCircle(wx, wy, s(12.5 + kick * 3));
      break;
    }
    case 'plasma_blade': {
      // 等离子光剑：银白剑柄 + 耀眼青蓝光刃
      g.lineStyle(lw(5.5), 0x334155, 1);
      g.lineBetween(...pt(-16, 0), ...pt(-4, 0));
      g.lineStyle(lw(5.2), 0x06b6d4, 0.55);
      g.lineBetween(...pt(-4, 0), ...pt(22, 0));
      g.lineStyle(lw(2.4), 0xffffff, 0.98);
      g.lineBetween(...pt(-3, 0), ...pt(21, 0));
      g.lineStyle(lw(3), tierColor, 1);
      g.lineBetween(...pt(-4, -5.5), ...pt(-4, 5.5));
      break;
    }
    case 'thermal_pan': {
      // 焦糖平底锅：长柄 + 橙红锅底
      g.lineStyle(lw(3.8), 0x475569, 1);
      g.lineBetween(...pt(-16, 0), ...pt(2, 0));
      const [pxc, pyc] = pt(10, 0);
      g.fillStyle(0x27272a, 0.98);
      g.lineStyle(lw(2.6), tierColor, 1);
      g.fillCircle(pxc, pyc, s(10.5));
      g.strokeCircle(pxc, pyc, s(10.5));
      g.fillStyle(0xf97316, 0.55);
      g.fillCircle(pxc, pyc, s(6 + kick * 2));
      break;
    }
    case 'magnet_hammer': {
      // 磁力重锤：U型红蓝磁头重锤
      g.lineStyle(lw(4), 0x475569, 1);
      g.lineBetween(...pt(-16, 0), ...pt(8, 0));
      g.fillStyle(0xef4444, 0.95);
      g.fillRect(pt(6, -11)[0] - s(4), pt(6, -11)[1] - s(4), s(9), s(9));
      g.fillStyle(0x3b82f6, 0.95);
      g.fillRect(pt(6, 11)[0] - s(4), pt(6, 11)[1] - s(4), s(9), s(9));
      g.lineStyle(lw(3.2), tierColor, 1);
      g.lineBetween(...pt(8, -11), ...pt(8, 11));
      break;
    }
    case 'spark_whip': {
      // 静电电鞭：波浪闪电鞭
      g.lineStyle(lw(2.8), tierColor, 1);
      g.beginPath();
      g.moveTo(...pt(-14, 0));
      g.lineTo(...pt(-4, -5));
      g.lineTo(...pt(6, 5));
      g.lineTo(...pt(16, -4));
      g.lineTo(...pt(22, 0));
      g.strokePath();
      g.fillStyle(0xffffff, 1);
      g.fillCircle(...pt(22, 0), s(2.5 + kick * 1.5));
      break;
    }
    case 'shock_drill': {
      // 震荡矿钻：螺旋锥形钻头
      g.fillStyle(0x475569, 1);
      g.lineStyle(lw(2.2), tierColor, 1);
      g.beginPath();
      g.moveTo(...pt(-10, -8));
      g.lineTo(...pt(20, 0));
      g.lineTo(...pt(-10, 8));
      g.closePath();
      g.fillPath();
      g.strokePath();
      g.lineStyle(lw(1.8), 0xfb923c, 0.95);
      g.lineBetween(...pt(-4, -6), ...pt(-4, 6));
      g.lineBetween(...pt(4, -4.5), ...pt(4, 4.5));
      g.lineBetween(...pt(11, -2.5), ...pt(11, 2.5));
      break;
    }
    case 'buzzsaw_yo': {
      // 链锯滚轮：带齿圆锯片
      const [sx, sy] = pt(7, 0);
      g.lineStyle(lw(2.2), 0x475569, 1);
      g.lineBetween(...pt(-12, 0), ...pt(7, 0));
      g.fillStyle(0x64748b, 0.95);
      g.lineStyle(lw(2), tierColor, 1);
      g.fillCircle(sx, sy, s(10));
      g.strokeCircle(sx, sy, s(10));
      const rot = animT * 10;
      for (let i = 0; i < 6; i++) {
        const a = rot + (i * Math.PI) / 3;
        g.fillStyle(0xe2e8f0, 1);
        g.fillCircle(sx + Math.cos(a) * s(10), sy + Math.sin(a) * s(10), s(2));
      }
      g.fillStyle(0x0f172a, 1);
      g.fillCircle(sx, sy, s(3.2));
      break;
    }
    case 'ice_lance_sweep': {
      // 极寒地刺：锐利冰矛
      g.fillStyle(0x38bdf8, 0.9);
      g.lineStyle(lw(2), 0xe0f2fe, 1);
      g.beginPath();
      g.moveTo(...pt(-14, 0));
      g.lineTo(...pt(2, -6.5));
      g.lineTo(...pt(22, 0));
      g.lineTo(...pt(2, 6.5));
      g.closePath();
      g.fillPath();
      g.strokePath();
      break;
    }
    case 'aegis_tether': {
      // 磁浮飞盾：菱形冰蓝能量盾
      g.fillStyle(0x0284c7, 0.72);
      g.lineStyle(lw(2.6), tierColor, 1);
      g.beginPath();
      g.moveTo(...pt(14, 0));
      g.lineTo(...pt(4, -12));
      g.lineTo(...pt(-6, 0));
      g.lineTo(...pt(4, 12));
      g.closePath();
      g.fillPath();
      g.strokePath();
      break;
    }
    case 'flame_nunchaku': {
      // 双截火棒：铁链连接的双段燃棒
      g.lineStyle(lw(4.6), 0xef4444, 1);
      g.lineBetween(...pt(-14, -4), ...pt(-2, -4));
      g.lineBetween(...pt(4, 4), ...pt(16, 4));
      g.lineStyle(lw(1.8), 0xfef08a, 1);
      g.lineBetween(...pt(-2, -4), ...pt(4, 4));
      g.fillStyle(0xf97316, 0.9);
      g.fillCircle(...pt(16, 4), s(3.2 + kick * 1.8));
      break;
    }
    case 'void_blink_blade': {
      // 空间折跃刃：紫白新月光刃
      g.fillStyle(0x581c87, 0.92);
      g.lineStyle(lw(2.6), tierColor, 1);
      g.beginPath();
      g.moveTo(...pt(-12, -2));
      g.lineTo(...pt(19, -5));
      g.lineTo(...pt(12, 3));
      g.lineTo(...pt(-10, 4));
      g.closePath();
      g.fillPath();
      g.strokePath();
      g.fillStyle(0xf5d0fe, 1);
      g.fillCircle(...pt(14, -1), s(2.5 + kick * 1.5));
      break;
    }
    case 'acid_sprayer': {
      // 酸液喷罐：亮绿加压喷罐
      g.fillStyle(0x3f6212, 0.95);
      g.lineStyle(lw(2.2), tierColor, 1);
      g.fillCircle(...pt(-4, 0), s(8.5));
      g.strokeCircle(...pt(-4, 0), s(8.5));
      g.lineStyle(lw(3.4), 0x84cc16, 1);
      g.lineBetween(...pt(3, 0), ...pt(16, 0));
      g.fillStyle(0xbef264, 0.95);
      g.fillCircle(...pt(17, 0), s(3 + kick * 1.8));
      break;
    }
    case 'meteor_sling': {
      // 流星弹弓：Y形弹弓与燃烧陨石
      g.lineStyle(lw(3.4), 0x78350f, 1);
      g.lineBetween(...pt(-12, 0), ...pt(-2, 0));
      g.lineBetween(...pt(-2, 0), ...pt(9, -9));
      g.lineBetween(...pt(-2, 0), ...pt(9, 9));
      g.fillStyle(0xf97316, 0.95);
      g.fillCircle(...pt(11, 0), s(5.6 + kick * 2));
      g.fillStyle(0xfef08a, 1);
      g.fillCircle(...pt(12.5, 0), s(2.6));
      break;
    }
    case 'twin_smg': {
      // 双持脉冲枪：双平行轻型微冲
      g.lineStyle(lw(4.2), 0x334155, 1);
      g.lineBetween(...pt(-10, -5), ...pt(14, -5));
      g.lineBetween(...pt(-10, 5), ...pt(14, 5));
      g.lineStyle(lw(2), tierColor, 1);
      g.lineBetween(...pt(10, -5), ...pt(18 + kick * 3, -5));
      g.lineBetween(...pt(10, 5), ...pt(18 + kick * 3, 5));
      break;
    }
    case 'shuriken_fan': {
      // 折纸飞镖：冰蓝四叶星镖
      const rot = animT * 8;
      g.fillStyle(0x0284c7, 0.9);
      g.lineStyle(lw(1.8), 0xe0f2fe, 1);
      for (let i = 0; i < 4; i++) {
        const a = rot + (i * Math.PI) / 2;
        g.fillTriangle(
          wx, wy,
          wx + Math.cos(a - 0.25) * s(7), wy + Math.sin(a - 0.25) * s(7),
          wx + Math.cos(a) * s(15), wy + Math.sin(a) * s(15)
        );
      }
      g.fillStyle(0xffffff, 1);
      g.fillCircle(wx, wy, s(2.5));
      break;
    }
    case 'sonic_cannon': {
      // 声波共鸣炮：同心喇叭发射口
      g.fillStyle(0x1f2937, 0.95);
      g.lineStyle(lw(2.4), tierColor, 1);
      g.beginPath();
      g.moveTo(...pt(-12, -5));
      g.lineTo(...pt(11, -12));
      g.lineTo(...pt(11, 12));
      g.lineTo(...pt(-12, 5));
      g.closePath();
      g.fillPath();
      g.strokePath();
      g.lineStyle(lw(2), 0xd9f99d, 0.9);
      g.beginPath();
      g.arc(wx + cos * s(10), wy + sin * s(10), s(7 + kick * 5), angle - 0.9, angle + 0.9, false);
      g.strokePath();
      break;
    }
    case 'spear_thrust': {
      // 长柄战矛：超长银枪头
      g.lineStyle(lw(3.4), 0x475569, 1);
      g.lineBetween(...pt(-18, 0), ...pt(10, 0));
      g.fillStyle(0xe2e8f0, 1);
      g.lineStyle(lw(1.8), tierColor, 1);
      g.fillTriangle(...pt(24, 0), ...pt(8, -5.5), ...pt(8, 5.5));
      break;
    }
    case 'scythe_reap': {
      // 暗影镰刀：弯弧紫刃长镰
      g.lineStyle(lw(3.4), 0x334155, 1);
      g.lineBetween(...pt(-16, 4), ...pt(12, -2));
      g.lineStyle(lw(3.8), tierColor, 1);
      g.beginPath();
      g.arc(wx + cos * s(6), wy + sin * s(6), s(13), angle - 1.5, angle + 0.45, false);
      g.strokePath();
      break;
    }
    case 'frost_ring': {
      // 极寒环刃：冰晶轮环
      g.lineStyle(lw(3.2), tierColor, 1);
      g.strokeCircle(wx, wy, s(11 + kick * 3));
      g.lineStyle(lw(1.6), 0xe0f2fe, 0.9);
      g.strokeCircle(wx, wy, s(6.5));
      g.fillStyle(0x38bdf8, 0.95);
      for (let i = 0; i < 4; i++) {
        const a = animT * 5 + (i * Math.PI) / 2;
        g.fillCircle(wx + Math.cos(a) * s(11), wy + Math.sin(a) * s(11), s(2.4));
      }
      break;
    }
    case 'quake_gauntlet': {
      // 裂地拳套：粗重琥珀铁拳
      g.fillStyle(0x78350f, 0.96);
      g.lineStyle(lw(2.4), tierColor, 1);
      g.fillRoundedRect(wx - s(10), wy - s(9), s(22), s(18), s(5));
      g.strokeRoundedRect(wx - s(10), wy - s(9), s(22), s(18), s(5));
      g.fillStyle(0xfbbf24, 1);
      g.fillCircle(...pt(10, -4), s(2.6));
      g.fillCircle(...pt(10, 4), s(2.6));
      break;
    }
    case 'flare_pistol': {
      // 信号焰铳：短粗宽口信号枪 + 亮橙焰芯
      g.fillStyle(0x334155, 1);
      g.fillRect(...pt(-9, -4.5), s(12), s(9));
      g.fillStyle(0xf97316, 1);
      g.fillTriangle(...pt(3, -5), ...pt(14, -7.5), ...pt(14, 7.5));
      g.fillTriangle(...pt(3, -5), ...pt(14, 7.5), ...pt(3, 5));
      g.fillStyle(0xfef08a, 0.95);
      g.fillCircle(...pt(12, 0), s(3.2));
      g.lineStyle(lw(1.6), tierColor, 0.9);
      g.strokeCircle(...pt(12, 0), s(5.2));
      break;
    }
    case 'rail_needle': {
      // 磁针连弩：双轨流线弩臂 + 青色发光磁针
      g.lineStyle(lw(2.2), 0x475569, 1);
      g.lineBetween(...pt(2, -11), ...pt(9, -3));
      g.lineBetween(...pt(2, 11), ...pt(9, 3));
      g.lineStyle(lw(1.4), 0x22d3ee, 0.9);
      g.lineBetween(...pt(2, -11), ...pt(-6, 0));
      g.lineBetween(...pt(2, 11), ...pt(-6, 0));
      g.fillStyle(0x1e293b, 1);
      g.fillTriangle(...pt(-10, -3), ...pt(14, 0), ...pt(-10, 3));
      g.fillStyle(0x67e8f9, 1);
      g.fillTriangle(...pt(16, 0), ...pt(4, -2), ...pt(4, 2));
      g.fillStyle(tierColor, 0.9);
      g.fillCircle(...pt(-3, 0), s(2.4));
      break;
    }
    case 'frost_dart': {
      // 寒霜吹箭：细长冰晶吹管 + 冰蓝尾翼飞镖
      g.lineStyle(lw(3.4), 0x0c4a6e, 1);
      g.lineBetween(...pt(-13, 0), ...pt(11, 0));
      g.lineStyle(lw(1.8), 0x7dd3fc, 0.95);
      g.lineBetween(...pt(-11, 0), ...pt(10, 0));
      g.fillStyle(0x38bdf8, 1);
      g.fillTriangle(...pt(16, 0), ...pt(8, -4), ...pt(8, 4));
      g.fillStyle(0xe0f2fe, 1);
      g.fillCircle(...pt(12, 0), s(2.2));
      g.fillStyle(tierColor, 0.9);
      g.fillCircle(...pt(-12, 0), s(2.8));
      break;
    }
    case 'spark_orb': {
      // 电弧球枪：圆碟发射器托举亮黄电球
      g.fillStyle(0x1e293b, 1);
      g.fillRect(...pt(-12, -3.5), s(14), s(7));
      g.lineStyle(lw(2.4), 0x38bdf8, 0.95);
      g.strokeCircle(...pt(7, 0), s(6.5));
      g.fillStyle(0xfacc15, 0.95);
      g.fillCircle(...pt(7, 0), s(4.2));
      g.fillStyle(0xffffff, 1);
      g.fillCircle(...pt(7, 0), s(2.0));
      break;
    }
    case 'vortex_sling': {
      // 旋风弹弓：Y形弹弓叉 + 紫色旋风皮筋
      g.lineStyle(lw(3.2), 0x78350f, 1);
      g.lineBetween(...pt(-12, 0), ...pt(-2, 0));
      g.lineBetween(...pt(-2, 0), ...pt(8, -8));
      g.lineBetween(...pt(-2, 0), ...pt(8, 8));
      g.lineStyle(lw(1.6), 0xc084fc, 0.95);
      g.lineBetween(...pt(8, -8), ...pt(-5, 0));
      g.lineBetween(...pt(8, 8), ...pt(-5, 0));
      g.fillStyle(0xe879f9, 0.95);
      g.fillCircle(...pt(4, 0), s(3.8));
      g.lineStyle(lw(1.2), tierColor, 0.8);
      g.strokeCircle(...pt(4, 0), s(5.6));
      break;
    }
    case 'chain_whip': {
      // 裂空钢鞭：握柄 + 节节弯折带刺钢链
      g.fillStyle(0x475569, 1);
      g.fillRect(...pt(-12, -3), s(10), s(6));
      g.lineStyle(lw(2.4), 0xfb923c, 0.95);
      g.beginPath();
      g.moveTo(...pt(-2, 0));
      g.lineTo(...pt(4, -5));
      g.lineTo(...pt(10, 4));
      g.lineTo(...pt(16, -2));
      g.strokePath();
      g.fillStyle(0xfef08a, 1);
      g.fillCircle(...pt(16, -2), s(3.1));
      break;
    }
    case 'ice_axe': {
      // 凛冬冰斧：深色长柄 + 双刃锯齿冰斧头
      g.lineStyle(lw(3), 0x334155, 1);
      g.lineBetween(...pt(-13, 0), ...pt(10, 0));
      g.fillStyle(0x38bdf8, 1);
      g.fillTriangle(...pt(2, 0), ...pt(11, -12), ...pt(15, 0));
      g.fillTriangle(...pt(2, 0), ...pt(11, 12), ...pt(15, 0));
      g.fillStyle(0xe0f2fe, 0.95);
      g.fillTriangle(...pt(6, 0), ...pt(11, -7), ...pt(13, 0));
      g.fillTriangle(...pt(6, 0), ...pt(11, 7), ...pt(13, 0));
      g.lineStyle(lw(1.4), tierColor, 0.9);
      g.strokeCircle(...pt(4, 0), s(3));
      break;
    }
    case 'void_sickle': {
      // 幽影双镰：弯弧紫光镰刃 + 金色挂环
      g.lineStyle(lw(2.6), 0x4c1d95, 1);
      g.lineBetween(...pt(-12, 0), ...pt(6, 0));
      g.fillStyle(0xa855f7, 0.95);
      g.fillTriangle(...pt(6, 0), ...pt(13, -10), ...pt(2, -11));
      g.fillTriangle(...pt(6, 0), ...pt(13, 10), ...pt(2, 11));
      g.fillStyle(0xf5d0fe, 0.95);
      g.fillCircle(...pt(6, 0), s(2.8));
      break;
    }
    case 'ram_hammer': {
      // 冲城战锤：厚重赤铜带刺锤头
      g.lineStyle(lw(3.6), 0x451a03, 1);
      g.lineBetween(...pt(-14, 0), ...pt(7, 0));
      g.fillStyle(0xb91c1c, 1);
      g.fillRect(...pt(4, -10), s(11), s(20));
      g.fillStyle(0xf59e0b, 1);
      g.fillTriangle(...pt(15, -6), ...pt(19, -3), ...pt(15, 0));
      g.fillTriangle(...pt(15, 0), ...pt(19, 3), ...pt(15, 6));
      g.lineStyle(lw(1.5), tierColor, 0.9);
      g.strokeRect(...pt(4, -10), s(11), s(20));
      break;
    }
    case 'thunder_fan': {
      // 雷光折扇：三折金电扇骨
      g.fillStyle(0xfacc15, 0.35);
      g.lineStyle(lw(2.2), tierColor, 1);
      g.beginPath();
      g.moveTo(...pt(-10, 0));
      g.lineTo(...pt(14, -12));
      g.lineTo(...pt(18, 0));
      g.lineTo(...pt(14, 12));
      g.closePath();
      g.fillPath();
      g.strokePath();
      g.lineStyle(lw(1.6), 0xffffff, 0.9);
      g.lineBetween(...pt(-10, 0), ...pt(15, 0));
      break;
    }
    case 'micro_pod': case 'mortar_pack': case 'popcorn_mortar': {
      g.fillStyle(0x1f2937, 0.96); g.lineStyle(lw(2.2), tierColor, 1);
      g.fillRoundedRect(wx - s(11), wy - s(10), s(22), s(20), s(4));
      g.strokeRoundedRect(wx - s(11), wy - s(10), s(22), s(20), s(4));
      g.fillStyle(def.color, 1);
      g.fillCircle(...pt(4, -4), s(2.8)); g.fillCircle(...pt(4, 4), s(2.8));
      g.fillCircle(...pt(-4, 0), s(2.6));
      break;
    }
    case 'holo_lure': case 'sat_cannon': case 'portal_seal': case 'astro_compass': {
      g.fillStyle(0x0f172a, 0.92); g.lineStyle(lw(2.2), tierColor, 1);
      g.strokeCircle(wx, wy, s(10.5 + kick * 2));
      g.fillStyle(def.color, 0.8); g.fillCircle(wx, wy, s(5));
      g.lineStyle(lw(2), 0xffffff, 0.9);
      g.lineBetween(...pt(-13, 0), ...pt(13, 0));
      g.lineBetween(...pt(0, -13), ...pt(0, 13));
      break;
    }
    case 'mag_chainsaw': {
      g.fillStyle(0x334155, 1); g.lineStyle(lw(2.2), tierColor, 1);
      g.beginPath(); g.moveTo(...pt(-12, -5)); g.lineTo(...pt(18, -4)); g.lineTo(...pt(21, 0)); g.lineTo(...pt(18, 4)); g.lineTo(...pt(-12, 5)); g.closePath(); g.fillPath(); g.strokePath();
      g.fillStyle(def.color, 1);
      for (const ox of [-2, 4, 10, 15]) { g.fillCircle(...pt(ox, -5.5), s(1.8)); g.fillCircle(...pt(ox, 5.5), s(1.8)); }
      break;
    }
    case 'time_hourglass': {
      g.lineStyle(lw(2.4), tierColor, 1);
      g.beginPath(); g.moveTo(...pt(-8, -11)); g.lineTo(...pt(8, -11)); g.lineTo(...pt(-8, 11)); g.lineTo(...pt(8, 11)); g.closePath(); g.strokePath();
      g.fillStyle(def.color, 0.75); g.fillCircle(...pt(0, -4), s(3.4)); g.fillCircle(...pt(0, 5), s(3.4));
      break;
    }
    case 'mandala_shield': case 'reflect_bubble': case 'glacier_slide': {
      g.fillStyle(def.color, 0.35); g.lineStyle(lw(2.6), tierColor, 1);
      g.fillCircle(wx, wy, s(12 + kick * 2)); g.strokeCircle(wx, wy, s(12 + kick * 2));
      g.lineStyle(lw(1.6), 0xffffff, 0.9); g.strokeCircle(wx, wy, s(7.5));
      break;
    }
    case 'dim_mirror': {
      g.fillStyle(def.color, 0.38); g.lineStyle(lw(2.4), tierColor, 1);
      g.beginPath(); g.moveTo(...pt(15, 0)); g.lineTo(...pt(0, -12)); g.lineTo(...pt(-10, 0)); g.lineTo(...pt(0, 12)); g.closePath(); g.fillPath(); g.strokePath();
      g.fillStyle(0xffffff, 0.9); g.fillCircle(...pt(2, 0), s(3));
      break;
    }
    case 'mjolnir_throw': case 'fish_boomerang': case 'polar_disc': {
      g.fillStyle(0x1e293b, 0.95); g.lineStyle(lw(2.4), tierColor, 1);
      g.lineBetween(...pt(-14, 0), ...pt(6, 0));
      g.fillStyle(def.color, 0.95);
      g.fillRoundedRect(pt(6, 0)[0] - s(6), pt(6, 0)[1] - s(9), s(12), s(18), s(3));
      g.strokeRoundedRect(pt(6, 0)[0] - s(6), pt(6, 0)[1] - s(9), s(12), s(18), s(3));
      break;
    }
    case 'storm_halberd': {
      g.lineStyle(lw(3.4), 0x475569, 1); g.lineBetween(...pt(-18, 0), ...pt(10, 0));
      g.fillStyle(def.color, 1); g.fillTriangle(...pt(24, 0), ...pt(8, -8), ...pt(8, 8));
      break;
    }
    case 'cloud_drum': case 'caramel_mixer': {
      g.fillStyle(0x1f2937, 0.95); g.lineStyle(lw(2.8), tierColor, 1);
      g.fillCircle(wx, wy, s(11.5)); g.strokeCircle(wx, wy, s(11.5));
      g.fillStyle(def.color, 0.85); g.fillCircle(wx, wy, s(6 + kick * 2));
      break;
    }
    case 'twin_gatling': case 'bubble_gatling': {
      g.lineStyle(lw(3.6), 0x334155, 1);
      g.lineBetween(...pt(-12, -5), ...pt(16, -5)); g.lineBetween(...pt(-12, 0), ...pt(18, 0)); g.lineBetween(...pt(-12, 5), ...pt(16, 5));
      g.fillStyle(def.color, 1); g.fillCircle(...pt(18, 0), s(3 + kick * 1.5));
      break;
    }
    case 'siege_shield_gun': case 'blizzard_cannon': case 'butter_flamer': {
      g.fillStyle(0x1f2937, 0.95); g.lineStyle(lw(2.4), tierColor, 1);
      g.beginPath(); g.moveTo(...pt(-12, -5)); g.lineTo(...pt(13, -11)); g.lineTo(...pt(13, 11)); g.lineTo(...pt(-12, 5)); g.closePath(); g.fillPath(); g.strokePath();
      g.fillStyle(def.color, 0.95); g.fillCircle(...pt(12, 0), s(4.2));
      break;
    }
    case 'glue_bubble': case 'bubble_net': {
      g.fillStyle(def.color, 0.3); g.lineStyle(lw(2.4), tierColor, 1);
      g.fillCircle(...pt(6, 0), s(11 + kick * 2)); g.strokeCircle(...pt(6, 0), s(11 + kick * 2));
      g.fillStyle(0xffffff, 0.85); g.fillCircle(...pt(3, -3), s(2.5));
      break;
    }
    case 'shadow_needle': {
      g.lineStyle(lw(2.6), tierColor, 1); g.lineBetween(...pt(-14, 0), ...pt(21, 0));
      g.fillStyle(0xf5d0fe, 1); g.fillTriangle(...pt(24, 0), ...pt(13, -3), ...pt(13, 3));
      break;
    }
    case 'clone_shuriken': {
      const rot = animT * 10;
      g.fillStyle(def.color, 0.92);
      for (let i = 0; i < 4; i++) {
        const a = rot + (i * Math.PI) / 2;
        g.fillTriangle(wx, wy, wx + Math.cos(a - 0.3) * s(6), wy + Math.sin(a - 0.3) * s(6), wx + Math.cos(a) * s(14), wy + Math.sin(a) * s(14));
      }
      break;
    }
    case 'curtain_blade': case 'griddle_spatula': {
      g.lineStyle(lw(3.4), 0x334155, 1); g.lineBetween(...pt(-15, 0), ...pt(4, 0));
      g.fillStyle(def.color, 0.95); g.lineStyle(lw(2), tierColor, 1);
      g.fillRoundedRect(pt(4, 0)[0] - s(2), pt(4, 0)[1] - s(8), s(16), s(16), s(3));
      g.strokeRoundedRect(pt(4, 0)[0] - s(2), pt(4, 0)[1] - s(8), s(16), s(16), s(3));
      break;
    }
    case 'scrap_catapult': {
      g.lineStyle(lw(3.6), 0x475569, 1); g.lineBetween(...pt(-12, 4), ...pt(12, -8));
      g.fillStyle(def.color, 1); g.fillCircle(...pt(12, -8), s(5.2 + kick * 2));
      break;
    }
    case 'crescent_staff': {
      g.lineStyle(lw(3.2), 0x6d28d9, 1); g.lineBetween(...pt(-16, 0), ...pt(10, 0));
      g.lineStyle(lw(3.4), def.color, 1);
      g.beginPath(); g.arc(wx + cos * s(13), wy + sin * s(13), s(8), angle - 1.3, angle + 1.3, false); g.strokePath();
      break;
    }
  }
}
