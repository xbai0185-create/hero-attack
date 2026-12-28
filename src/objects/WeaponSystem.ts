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

  public reset(): void {
    this.equipped = [{ defId: 'repulsor', tier: 1, cd: 0, angle: 0, kick: 0, x: 0, y: 0, modules: [] }];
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
      const kx = Math.cos(w.angle) * (-w.kick * 8);
      const ky = Math.sin(w.angle) * (-w.kick * 8);
      drawWeaponShape(g, w.defId, w.x + kx, w.y + ky, w.angle, 1, TIER_COLORS[w.tier], t, w.kick);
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

    // 玩家子弹
    for (const b of this.bullets) {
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
 * 统一绘制 10 把武器的独特矢量造型（局内战斗与商店/背包卡片共用，确保图标完全一致）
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

  switch (defId) {
    case 'drone': {
      // 独立菱形飞行无人机 + 双侧旋翼 + 底部蓝光推进
      const bob = animT > 0 ? Math.sin(animT * 7 + wx * 0.05) * s(2) : 0;
      const dy = wy + bob;
      g.fillStyle(0x38bdf8, 0.22);
      g.fillCircle(wx, dy + s(4), s(13));
      g.fillStyle(0x0f172a, 0.92);
      g.lineStyle(lw(2.5), tierColor, 1);
      g.beginPath();
      g.moveTo(wx + cos * s(14), dy + sin * s(14));
      g.lineTo(wx + px * s(11), dy + py * s(11));
      g.lineTo(wx - cos * s(10), dy - sin * s(10));
      g.lineTo(wx - px * s(11), dy - py * s(11));
      g.closePath();
      g.fillPath();
      g.strokePath();
      g.lineStyle(lw(2), 0x94a3b8, 0.95);
      g.strokeCircle(wx + px * s(13), dy + py * s(13), s(4.5));
      g.strokeCircle(wx - px * s(13), dy - py * s(13), s(4.5));
      g.fillStyle(0x38bdf8, 1);
      g.fillCircle(wx + cos * s(3), dy + sin * s(3), s(4));
      g.fillStyle(0xffffff, 1);
      g.fillCircle(wx + cos * s(4), dy + sin * s(4), s(1.8));
      break;
    }
    case 'arc': {
      // 电弧法杖：细长深灰杖身 + 尖锐 Y 字分叉避雷叉 + 跳动黄电球
      g.lineStyle(lw(4), 0x334155, 1);
      g.lineBetween(wx - cos * s(16), wy - sin * s(16), wx + cos * s(10), wy + sin * s(10));
      g.lineStyle(lw(2.5), tierColor, 1);
      g.lineBetween(wx + cos * s(9), wy + sin * s(9), wx + cos * s(20) + px * s(7), wy + sin * s(20) + py * s(7));
      g.lineBetween(wx + cos * s(9), wy + sin * s(9), wx + cos * s(20) - px * s(7), wy + sin * s(20) - py * s(7));
      const orbX = wx + cos * s(18);
      const orbY = wy + sin * s(18);
      const pulse = animT > 0 ? Math.sin(animT * 18) * s(1.5) : 0;
      g.fillStyle(0xfacc15, 0.35);
      g.fillCircle(orbX, orbY, s(8) + pulse);
      g.fillStyle(0xfef08a, 1);
      g.fillCircle(orbX, orbY, s(4));
      break;
    }
    case 'tesla_coil': {
      // 雷暴法杖：粗柄深蓝重法杖 + 铜色三环特斯拉线圈 + 大透明玻璃球
      g.lineStyle(lw(6.5), 0x1e293b, 1);
      g.lineBetween(wx - cos * s(17), wy - sin * s(17), wx + cos * s(9), wy + sin * s(9));
      g.lineStyle(lw(2.5), 0xf59e0b, 1);
      for (const off of [-1, 3, 7]) {
        const cx = wx + cos * s(off);
        const cy = wy + sin * s(off);
        g.lineBetween(cx - px * s(6.5), cy - py * s(6.5), cx + px * s(6.5), cy + py * s(6.5));
      }
      const ox = wx + cos * s(16);
      const oy = wy + sin * s(16);
      g.fillStyle(0x38bdf8, 0.32);
      g.lineStyle(lw(2.5), tierColor, 1);
      g.fillCircle(ox, oy, s(10.5));
      g.strokeCircle(ox, oy, s(10.5));
      g.fillStyle(0xffffff, 0.85);
      g.fillCircle(ox + cos * s(2) - px * s(2), oy + sin * s(2) - py * s(2), s(3.2));
      break;
    }
    case 'baton': {
      // 脉冲护盾：弧形半透明能量盾面（无枪管）
      const shieldR = s(17);
      g.lineStyle(lw(7), 0xfb923c, 0.28 + kick * 0.45);
      g.beginPath();
      g.arc(wx, wy, shieldR, angle - 1.05, angle + 1.05, false);
      g.strokePath();
      g.lineStyle(lw(3.5), tierColor, 1);
      g.beginPath();
      g.arc(wx, wy, shieldR, angle - 1.0, angle + 1.0, false);
      g.strokePath();
      g.fillStyle(0xfb923c, 0.9);
      g.fillCircle(wx + cos * shieldR, wy + sin * shieldR, s(3.5));
      break;
    }
    case 'missile': {
      // 军工双联装方形发射巢 + 橙色露头弹头
      g.fillStyle(0x1f2937, 1);
      g.lineStyle(lw(2.5), tierColor, 1);
      g.beginPath();
      g.moveTo(wx - cos * s(10) - px * s(11), wy - sin * s(10) - py * s(11));
      g.lineTo(wx + cos * s(10) - px * s(11), wy + sin * s(10) - py * s(11));
      g.lineTo(wx + cos * s(10) + px * s(11), wy + sin * s(10) + py * s(11));
      g.lineTo(wx - cos * s(10) + px * s(11), wy - sin * s(10) + py * s(11));
      g.closePath();
      g.fillPath();
      g.strokePath();
      g.fillStyle(0xf97316, 1);
      g.fillCircle(wx + cos * s(10) + px * s(5), wy + sin * s(10) + py * s(5), s(4));
      g.fillCircle(wx + cos * s(10) - px * s(5), wy + sin * s(10) - py * s(5), s(4));
      break;
    }
    case 'railgun': {
      // 超长双轨重型炮管 + 亮绿蓄能发光缝
      g.lineStyle(lw(4), 0x334155, 1);
      g.lineBetween(wx - cos * s(10) + px * s(4.5), wy - sin * s(10) + py * s(4.5), wx + cos * s(20) + px * s(4.5), wy + sin * s(20) + py * s(4.5));
      g.lineBetween(wx - cos * s(10) - px * s(4.5), wy - sin * s(10) - py * s(4.5), wx + cos * s(20) - px * s(4.5), wy + sin * s(20) - py * s(4.5));
      g.lineStyle(lw(2.5), 0x4ade80, 1);
      g.lineBetween(wx - cos * s(4), wy - sin * s(4), wx + cos * s(19), wy + sin * s(19));
      g.fillStyle(0x0f172a, 1);
      g.lineStyle(lw(2), tierColor, 1);
      g.fillCircle(wx - cos * s(6), wy - sin * s(6), s(7.5));
      g.strokeCircle(wx - cos * s(6), wy - sin * s(6), s(7.5));
      break;
    }
    case 'grenade': {
      // 粗短圆筒转轮榴弹枪 + 橙红警示环
      g.lineStyle(lw(11), 0x27272a, 1);
      g.lineBetween(wx - cos * s(8), wy - sin * s(8), wx + cos * s(14), wy + sin * s(14));
      g.lineStyle(lw(3), 0xef4444, 1);
      g.lineBetween(wx + cos * s(8) - px * s(5.5), wy + sin * s(8) - py * s(5.5), wx + cos * s(8) + px * s(5.5), wy + sin * s(8) + py * s(5.5));
      g.fillStyle(0x18181b, 1);
      g.lineStyle(lw(2.5), tierColor, 1);
      g.fillCircle(wx - cos * s(3), wy - sin * s(3), s(9.5));
      g.strokeCircle(wx - cos * s(3), wy - sin * s(3), s(9.5));
      break;
    }
    case 'cryo_beam': {
      // 双筒液氮枪 + 后挂冰蓝玻璃冷媒罐
      g.lineStyle(lw(3), 0x38bdf8, 1);
      g.lineBetween(wx + px * s(3), wy + py * s(3), wx + cos * s(16) + px * s(3), wy + sin * s(16) + py * s(3));
      g.lineBetween(wx - px * s(3), wy - py * s(3), wx + cos * s(16) - px * s(3), wy + sin * s(16) - py * s(3));
      g.fillStyle(0x0ea5e9, 0.7);
      g.lineStyle(lw(2), tierColor, 1);
      g.fillCircle(wx - cos * s(7), wy - sin * s(7), s(7));
      g.strokeCircle(wx - cos * s(7), wy - sin * s(7), s(7));
      break;
    }
    case 'frost_nova': {
      // 巨型棱角冰晶战锤
      g.lineStyle(lw(4), 0x64748b, 1);
      g.lineBetween(wx - cos * s(12), wy - sin * s(12), wx + cos * s(11), wy + sin * s(11));
      const hx = wx + cos * s(12);
      const hy = wy + sin * s(12);
      g.fillStyle(0x7dd3fc, 0.92);
      g.lineStyle(lw(2.5), tierColor, 1);
      g.beginPath();
      g.moveTo(hx - px * s(11), hy - py * s(11));
      g.lineTo(hx + cos * s(8) - px * s(8), hy + sin * s(8) - py * s(8));
      g.lineTo(hx + cos * s(10), hy + sin * s(10));
      g.lineTo(hx + cos * s(8) + px * s(8), hy + sin * s(8) + py * s(8));
      g.lineTo(hx + px * s(11), hy + py * s(11));
      g.lineTo(hx - cos * s(4) + px * s(9), hy - sin * s(4) + py * s(9));
      g.lineTo(hx - cos * s(4) - px * s(9), hy - sin * s(4) - py * s(9));
      g.closePath();
      g.fillPath();
      g.strokePath();
      break;
    }
    case 'laser': {
      // 聚焦镭射仪：三角棱镜底座 + 三爪聚焦钳 + 绯红晶核
      g.fillStyle(0x1f2937, 1);
      g.lineStyle(lw(2.4), tierColor, 1);
      g.beginPath();
      g.moveTo(wx - cos * s(11) - px * s(9), wy - sin * s(11) - py * s(9));
      g.lineTo(wx + cos * s(11), wy + sin * s(11));
      g.lineTo(wx - cos * s(11) + px * s(9), wy - sin * s(11) + py * s(9));
      g.closePath();
      g.fillPath();
      g.strokePath();
      // 聚焦爪
      g.lineStyle(lw(2.2), 0x94a3b8, 1);
      g.lineBetween(wx + cos * s(6) + px * s(6), wy + sin * s(6) + py * s(6), wx + cos * s(17) + px * s(3), wy + sin * s(17) + py * s(3));
      g.lineBetween(wx + cos * s(6) - px * s(6), wy + sin * s(6) - py * s(6), wx + cos * s(17) - px * s(3), wy + sin * s(17) - py * s(3));
      // 绯红发光棱镜核心
      const pulse = animT > 0 ? Math.sin(animT * 16) * s(1) : 0;
      g.fillStyle(0xf43f5e, 0.35);
      g.fillCircle(wx + cos * s(13), wy + sin * s(13), s(6.5) + pulse);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(wx + cos * s(13), wy + sin * s(13), s(2.8));
      break;
    }
    default: {
      // repulsor 掌心激光炮：白色圆环 + 蓝色核心 + 两侧散热翼
      g.fillStyle(0xffffff, 1);
      g.lineStyle(lw(3), tierColor, 1);
      g.fillCircle(wx, wy, s(11.5));
      g.strokeCircle(wx, wy, s(11.5));
      g.fillStyle(def.color, 1);
      g.fillCircle(wx, wy, s(5.5));
      g.lineStyle(lw(3), 0x94a3b8, 1);
      g.lineBetween(wx + px * s(11), wy + py * s(11), wx + cos * s(8) + px * s(14), wy + sin * s(8) + py * s(14));
      g.lineBetween(wx - px * s(11), wy - py * s(11), wx + cos * s(8) - px * s(14), wy + sin * s(8) - py * s(14));
      g.lineStyle(lw(3.5), def.color, 1);
      g.lineBetween(wx + cos * s(5), wy + sin * s(5), wx + cos * s(17), wy + sin * s(17));
      break;
    }
  }
}
