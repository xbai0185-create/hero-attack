import * as Phaser from 'phaser';
import type { EquippedWeapon, WeaponId, WeaponTag } from '../types/game';
import { MAX_WEAPONS, TIER_COLORS, WEAPON_DEFS } from '../utils/constants';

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

/**
 * 6 槽浮游武器系统（支持同款同阶自动二合一升星、标签羁绊与特效）
 */
export class WeaponSystem {
  public equipped: EquippedWeapon[] = [];
  public bullets: PlayerBullet[] = [];
  public particles: Particle[] = [];
  public lightnings: LightningFx[] = [];
  public slashes: SlashFx[] = [];

  public reset(): void {
    this.equipped = [{ defId: 'repulsor', tier: 1, cd: 0, angle: 0, kick: 0, x: 0, y: 0 }];
    this.bullets = [];
    this.particles = [];
    this.lightnings = [];
    this.slashes = [];
  }

  public clearProjectiles(): void {
    this.bullets = [];
    this.lightnings = [];
    this.slashes = [];
  }

  public getTagCounts(): Record<WeaponTag, number> {
    const counts: Record<WeaponTag, number> = { '科技': 0, '雷电': 0, '震荡': 0 };
    for (const w of this.equipped) {
      for (const t of WEAPON_DEFS[w.defId].tags) {
        counts[t] += 1;
      }
    }
    return counts;
  }

  public canBuy(defId: WeaponId, tier: 1 | 2 | 3 | 4): boolean {
    if (this.equipped.length < MAX_WEAPONS) return true;
    return tier < 4 && this.equipped.some(w => w.defId === defId && w.tier === tier);
  }

  public addWeapon(defId: WeaponId, tier: 1 | 2 | 3 | 4): 'merged' | 'added' | 'full' {
    if (tier < 4) {
      const idx = this.equipped.findIndex(w => w.defId === defId && w.tier === tier);
      if (idx !== -1) {
        const nextTier = Math.min(4, tier + 1) as 1 | 2 | 3 | 4;
        this.equipped[idx].tier = nextTier;
        // 连锁升星检查
        if (nextTier < 4) {
          const idx2 = this.equipped.findIndex((w, j) => j !== idx && w.defId === defId && w.tier === nextTier);
          if (idx2 !== -1) {
            this.equipped.splice(idx2, 1);
            const target = this.equipped.find(w => w.defId === defId && w.tier === nextTier);
            if (target) target.tier = Math.min(4, nextTier + 1) as 1 | 2 | 3 | 4;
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
    if (!w || w.tier >= 4) return false;
    return this.equipped.some((other, j) => j !== index && other.defId === w.defId && other.tier === w.tier);
  }

  public mergeAt(index: number): boolean {
    const w = this.equipped[index];
    if (!w || w.tier >= 4) return false;
    const otherIdx = this.equipped.findIndex((other, j) => j !== index && other.defId === w.defId && other.tier === w.tier);
    if (otherIdx === -1) return false;
    w.tier = Math.min(4, w.tier + 1) as 1 | 2 | 3 | 4;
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
    this.equipped.splice(index, 1);
    return val;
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
    for (let i = 0; i < count; i++) {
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
    this.lightnings = this.lightnings.filter(l => l.life > 0);

    for (const s of this.slashes) s.life -= dt;
    this.slashes = this.slashes.filter(s => s.life > 0);
  }

  public drawWeapons(g: Phaser.GameObjects.Graphics): void {
    for (const w of this.equipped) {
      const def = WEAPON_DEFS[w.defId];
      const kx = Math.cos(w.angle) * (-w.kick * 8);
      const ky = Math.sin(w.angle) * (-w.kick * 8);
      const wx = w.x + kx;
      const wy = w.y + ky;

      g.fillStyle(0xffffff, 1);
      g.lineStyle(3, TIER_COLORS[w.tier], 1);
      g.fillCircle(wx, wy, 13);
      g.strokeCircle(wx, wy, 13);

      // 武器色核图标
      g.fillStyle(def.color, 1);
      g.fillCircle(wx, wy, 6.5);
      // 朝向枪管
      g.lineStyle(4, def.color, 1);
      g.lineBetween(wx, wy, wx + Math.cos(w.angle) * 16, wy + Math.sin(w.angle) * 16);
    }
  }

  public drawBulletsAndFx(g: Phaser.GameObjects.Graphics): void {
    // 近战冲击波
    for (const s of this.slashes) {
      const a = Math.max(0, s.life / s.maxLife);
      g.lineStyle(12 * a, s.color, a * 0.85);
      g.beginPath();
      g.arc(s.x, s.y, s.range * 0.65, s.angle - 0.85, s.angle + 0.85, false);
      g.strokePath();
    }

    // 闪电链
    for (const l of this.lightnings) {
      const alpha = Math.max(0, l.life / 0.16);
      const mx = (l.x1 + l.x2) / 2 + (Math.random() - 0.5) * 20;
      const my = (l.y1 + l.y2) / 2 + (Math.random() - 0.5) * 20;
      g.lineStyle(4, 0xffbe3b, alpha);
      g.beginPath();
      g.moveTo(l.x1, l.y1);
      g.lineTo(mx, my);
      g.lineTo(l.x2, l.y2);
      g.strokePath();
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
