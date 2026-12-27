import * as Phaser from 'phaser';
import type { PickupKind } from '../types/game';

/** 掉落物（齿轮与回血电池） */
export class Pickup {
  public readonly type: PickupKind;
  public x: number;
  public y: number;
  public val: number;
  public xp: number;
  public life = 30;
  public magnet = false;

  constructor(type: PickupKind, x: number, y: number, val: number, xp = 0) {
    this.type = type;
    this.x = x;
    this.y = y;
    this.val = val;
    this.xp = xp;
  }

  public update(dt: number, px: number, py: number, pickupRange: number): boolean {
    this.life -= dt;
    const d = Math.hypot(px - this.x, py - this.y);
    if (d < pickupRange) this.magnet = true;
    if (this.magnet) {
      const sp = 520;
      const nx = (px - this.x) / Math.max(1, d);
      const ny = (py - this.y) / Math.max(1, d);
      this.x += nx * sp * dt;
      this.y += ny * sp * dt;
    }
    return d < 32;
  }

  public draw(g: Phaser.GameObjects.Graphics, animT: number): void {
    const bob = Math.sin(animT * 6 + this.x) * 2.5;
    const cy = this.y + bob;
    if (this.type === 'heal') {
      g.fillStyle(0x2ed573, 1);
      g.lineStyle(2, 0xffffff, 1);
      g.fillCircle(this.x, cy, 8);
      g.strokeCircle(this.x, cy, 8);
      g.fillStyle(0xffffff, 1);
      g.fillRect(this.x - 1.5, cy - 4, 3, 8);
      g.fillRect(this.x - 4, cy - 1.5, 8, 3);
    } else {
      g.fillStyle(0xffbe3b, 1);
      g.lineStyle(2, 0xc77d00, 1);
      g.fillCircle(this.x, cy, 6.5);
      g.strokeCircle(this.x, cy, 6.5);
      g.fillStyle(0xfff5d6, 1);
      g.fillCircle(this.x, cy, 2.6);
    }
  }
}

/** 可破坏能量信标（类似 Brotato 树木，固定受击 5 次爆补给与齿轮） */
export class EnergyBeacon {
  public x: number;
  public y: number;
  public readonly r = 20;
  public hp = 5;
  public flash = 0;
  public readonly bob = Math.random() * Math.PI * 2;

  constructor(x: number, y: number) {
    this.x = x;
    this.y = y;
  }

  public hit(): boolean {
    this.hp -= 1;
    this.flash = 0.1;
    return this.hp <= 0;
  }

  public draw(g: Phaser.GameObjects.Graphics, animT: number): void {
    const y = this.y + Math.sin(animT * 3 + this.bob) * 3;
    if (this.flash > 0) this.flash = Math.max(0, this.flash - 0.016);
    g.fillStyle(0x2ed573, 0.16);
    g.fillCircle(this.x, y, this.r + 8);
    g.fillStyle(this.flash > 0 ? 0xffffff : 0xd1fae5, 1);
    g.lineStyle(3, 0x10b981, 1);
    g.fillRoundedRect(this.x - 15, y - 17, 30, 34, 9);
    g.strokeRoundedRect(this.x - 15, y - 17, 30, 34, 9);
    g.fillStyle(0x10b981, 1);
    g.fillRoundedRect(this.x - 6, y - 22, 12, 6, 3);
    g.fillRect(this.x - 2, y - 8, 4, 16);
    g.fillRect(this.x - 8, y - 2, 16, 4);
  }
}
