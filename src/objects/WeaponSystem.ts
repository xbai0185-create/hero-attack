import * as Phaser from 'phaser';
import type { EquippedWeapon, ModuleId, WeaponId, WeaponTag, WeaponTier } from '../types/game';
import { MAX_WEAPON_TIER, MAX_WEAPONS, PHASE1_CONFIG, TIER_COLORS, WEAPON_DEFS } from '../utils/constants';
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
      '极寒': 0
    };
    for (const w of this.equipped) {
      for (const t of WEAPON_DEFS[w.defId].tags) {
        counts[t] += 1;
      }
    }
    return counts;
  }

  public canBuy(defId: WeaponId, tier: WeaponTier): boolean {
    if (this.equipped.length < MAX_WEAPONS) return true;
    return tier < MAX_WEAPON_TIER && this.equipped.some(w => w.defId === defId && w.tier === tier);
  }

  public addWeapon(defId: WeaponId, tier: WeaponTier): 'merged' | 'added' | 'full' {
    if (tier < MAX_WEAPON_TIER) {
      const idx = this.equipped.findIndex(w => w.defId === defId && w.tier === tier);
      if (idx !== -1) {
        const nextTier = Math.min(MAX_WEAPON_TIER, tier + 1) as WeaponTier;
        this.equipped[idx].tier = nextTier;
        // 连锁升星检查
        if (nextTier < MAX_WEAPON_TIER) {
          const idx2 = this.equipped.findIndex((w, j) => j !== idx && w.defId === defId && w.tier === nextTier);
          if (idx2 !== -1) {
            this.equipped.splice(idx2, 1);
            const target = this.equipped.find(w => w.defId === defId && w.tier === nextTier);
            if (target) target.tier = Math.min(MAX_WEAPON_TIER, nextTier + 1) as WeaponTier;
          }
        }
        return 'merged';
      }
    }
    if (this.equipped.length >= MAX_WEAPONS) return 'full';
    this.equipped.push({ defId, tier, cd: 0, angle: 0, kick: 0, x: 0, y: 0 });
    return 'added';
  }

  public canMergeAt(index: number): boolean {
    const w = this.equipped[index];
    if (!w || w.tier >= MAX_WEAPON_TIER) return false;
    return this.equipped.some((other, j) => j !== index && other.defId === w.defId && other.tier === w.tier);
  }

  public mergeAt(index: number): boolean {
    const w = this.equipped[index];
    if (!w || w.tier >= MAX_WEAPON_TIER) return false;
    const otherIdx = this.equipped.findIndex((other, j) => j !== index && other.defId === w.defId && other.tier === w.tier);
    if (otherIdx === -1) return false;
    const other = this.equipped[otherIdx];
    w.tier = Math.min(MAX_WEAPON_TIER, w.tier + 1) as WeaponTier;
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
    return Math.max(4, Math.floor(def.basePrice * Math.pow(1.65, w.tier - 1) * 0.5));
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
      const sp = (0.45 + Math.random() * 0.85) * speed;
      const life = 0.2 + Math.random() * 0.24;
      this.particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        r: 2.8 + Math.random() * 4,
        color,
        life,
        maxLife: life
      });
    }
  }

  public updateFx(dt: number): void {
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
    }
    this.particles = this.particles.filter(p => p.life > 0);

    for (const l of this.lightnings) l.life -= dt;
    this.lightnings = this.lightnings.filter(l => l.life > 0).slice(-PHASE1_CONFIG.caps.maxLightnings);

    for (const s of this.slashes) s.life -= dt;
    this.slashes = this.slashes.filter(s => s.life > 0).slice(-PHASE1_CONFIG.caps.maxSlashes);

    for (const b of this.beams) b.life -= dt;
    this.beams = this.beams.filter(b => b.life > 0).slice(-PHASE1_CONFIG.caps.maxBeams);
  }

  public drawWeapons(g: Phaser.GameObjects.Graphics): void {
    const t = performance.now() * 0.001;
    for (const w of this.equipped) {
      const kx = Math.cos(w.angle) * (-w.kick * 9.8);
      const ky = Math.sin(w.angle) * (-w.kick * 9.8);
      drawWeaponShape(g, w.defId, w.x + kx, w.y + ky, w.angle, 1.35, TIER_COLORS[w.tier], t, w.kick);
    }
  }

  public drawBulletsAndFx(g: Phaser.GameObjects.Graphics): void {
    // 聚焦镭射光束（外层柔光 + 中层彩色 + 白炽内芯）
    for (const b of this.beams) {
      const a = Math.max(0, b.life / b.maxLife);
      g.lineStyle(b.width * 2.4 * a, b.color, a * 0.28);
      g.lineBetween(b.x1, b.y1, b.x2, b.y2);
      g.lineStyle(b.width * 1.2 * a, b.color, a * 0.85);
      g.lineBetween(b.x1, b.y1, b.x2, b.y2);
      g.lineStyle(Math.max(1.5, b.width * 0.48 * a), 0xffffff, a);
      g.lineBetween(b.x1, b.y1, b.x2, b.y2);
      g.fillStyle(b.color, a * 0.45);
      g.fillCircle(b.x1, b.y1, b.width * 1.25 * a);
      g.fillStyle(0xffffff, a * 0.9);
      g.fillCircle(b.x1, b.y1, b.width * 0.5 * a);
    }

    // 近战冲击波
    for (const s of this.slashes) {
      const a = Math.max(0, s.life / s.maxLife);
      g.lineStyle(12 * a, s.color, a * 0.85);
      g.beginPath();
      g.arc(s.x, s.y, s.range * 0.65, s.angle - 0.85, s.angle + 0.85, false);
      g.strokePath();
    }

    // 闪电链（外层琥珀辉光 + 3 段锯齿亮芯，连锁传导清晰可读）
    for (const l of this.lightnings) {
      const alpha = Math.max(0, l.life / 0.16);
      const dx = l.x2 - l.x1;
      const dy = l.y2 - l.y1;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const j1 = (Math.random() - 0.5) * 20;
      const j2 = (Math.random() - 0.5) * 20;
      const p1x = l.x1 + dx * 0.33 + nx * j1;
      const p1y = l.y1 + dy * 0.33 + ny * j1;
      const p2x = l.x1 + dx * 0.66 + nx * j2;
      const p2y = l.y1 + dy * 0.66 + ny * j2;

      g.lineStyle(7, 0xfacc15, alpha * 0.32);
      g.beginPath();
      g.moveTo(l.x1, l.y1);
      g.lineTo(p1x, p1y);
      g.lineTo(p2x, p2y);
      g.lineTo(l.x2, l.y2);
      g.strokePath();

      g.lineStyle(3.2, 0xfde047, alpha);
      g.beginPath();
      g.moveTo(l.x1, l.y1);
      g.lineTo(p1x, p1y);
      g.lineTo(p2x, p2y);
      g.lineTo(l.x2, l.y2);
      g.strokePath();

      g.lineStyle(1.4, 0xffffff, alpha);
      g.beginPath();
      g.moveTo(l.x1, l.y1);
      g.lineTo(p1x, p1y);
      g.lineTo(p2x, p2y);
      g.lineTo(l.x2, l.y2);
      g.strokePath();

      g.fillStyle(0xfef08a, alpha * 0.9);
      g.fillCircle(l.x2, l.y2, 5.5 * alpha);
    }

    // 玩家子弹（追踪微导弹绘制为真实带尾焰的锥形导弹实体）
    const nowT = performance.now() * 0.001;
    for (const b of this.bullets) {
      if (b.defId === 'missile') {
        const ang = Math.atan2(b.vy, b.vx);
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const nx = -sa;
        const ny = ca;
        const sc = b.isCluster ? 0.78 : (b.isOverloaded ? 1.22 : 1);
        const flicker = 0.85 + Math.sin(nowT * 45 + b.x * 0.1) * 0.25;
        const mpt = (fwd: number, side = 0): [number, number] => [
          b.x + ca * (fwd * sc) + nx * (side * sc),
          b.y + sa * (fwd * sc) + ny * (side * sc)
        ];
        // 尾焰（外层橙光 + 内层亮黄）
        g.fillStyle(b.isOverloaded ? 0xc084fc : 0xf97316, 0.75);
        g.fillTriangle(...mpt(-5, -3.2), ...mpt(-5, 3.2), ...mpt(-16 * flicker, 0));
        g.fillStyle(0xfef08a, 0.92);
        g.fillTriangle(...mpt(-5, -1.6), ...mpt(-5, 1.6), ...mpt(-10.5 * flicker, 0));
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
        // 导引头高光点
        g.fillStyle(0xffffff, 0.95);
        g.fillCircle(...mpt(8.2, 0), 1.3 * sc);
        continue;
      }
      g.fillStyle(b.color, 0.25);
      g.fillCircle(b.x, b.y, b.r * 1.7);
      g.fillStyle(b.color, 1);
      g.fillCircle(b.x, b.y, b.r);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(b.x, b.y, b.r * 0.45);
    }

    // 粒子
    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      g.fillStyle(p.color, alpha);
      g.fillCircle(p.x, p.y, p.r);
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
  }
}
