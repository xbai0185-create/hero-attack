import * as Phaser from 'phaser';
import { BAKED_TEX } from './bakedTextures';

/**
 * Zero-GC Sprite Pool for WebGL texture batching.
 * Supports normal tint, solid hit-flash tintFill, and fast white-pixel rectangles
 * (for health bars, beams, and progress bars without Graphics triangulation).
 */
export class SpritePool {
  private readonly scene: Phaser.Scene;
  private readonly depth: number;
  private readonly items: Phaser.GameObjects.Sprite[] = [];
  private cursor = 0;

  constructor(scene: Phaser.Scene, depth: number) {
    this.scene = scene;
    this.depth = depth;
  }

  public beginFrame(): void {
    this.cursor = 0;
  }

  public draw(
    textureKey: string,
    x: number,
    y: number,
    scaleX: number,
    scaleY: number,
    alpha = 1,
    tint = 0xffffff,
    rotation = 0
  ): Phaser.GameObjects.Sprite {
    let spr = this.items[this.cursor];
    if (!spr) {
      spr = this.scene.add.sprite(x, y, textureKey).setDepth(this.depth);
      this.items.push(spr);
    } else if (spr.texture.key !== textureKey) {
      spr.setTexture(textureKey);
    }
    spr.setPosition(x, y);
    spr.setScale(scaleX, scaleY);
    spr.setAlpha(alpha);
    if (tint === 0xffffff) {
      if (spr.isTinted) spr.clearTint();
    } else {
      spr.setTint(tint);
    }
    spr.setRotation(rotation);
    spr.setVisible(true);
    this.cursor += 1;
    return spr;
  }

  /**
   * Solid-fill silhouette flash (ideal for enemy hit-flash without Graphics circle overlay).
   */
  public drawFlash(
    textureKey: string,
    x: number,
    y: number,
    scaleX: number,
    scaleY: number,
    flashColor = 0xffffff,
    alpha = 0.85,
    rotation = 0
  ): Phaser.GameObjects.Sprite {
    const spr = this.draw(textureKey, x, y, scaleX, scaleY, alpha, flashColor, rotation);
    spr.setTintFill(flashColor);
    return spr;
  }

  /**
   * Draw an axis-aligned or rotated filled rectangle using the 4x4 white pixel texture.
   * Coordinates (x, y) are the CENTER of the rectangle in screen space.
   */
  public drawRect(
    cx: number,
    cy: number,
    w: number,
    h: number,
    color: number,
    alpha = 1,
    rotation = 0
  ): Phaser.GameObjects.Sprite {
    return this.draw(BAKED_TEX.white1x1, cx, cy, w / 4, h / 4, alpha, color, rotation);
  }

  /**
   * Draw a health bar anchored at top-left screen coordinates (bx, by).
   */
  public drawHealthBar(
    bx: number,
    by: number,
    bw: number,
    bh: number,
    ratio: number,
    fgColor: number,
    bgColor = 0x09090b,
    bgAlpha = 0.85
  ): void {
    const clamped = ratio < 0 ? 0 : ratio > 1 ? 1 : ratio;
    const cy = by + bh * 0.5;
    this.drawRect(bx + bw * 0.5, cy, bw, bh, bgColor, bgAlpha, 0);
    if (clamped > 0.005) {
      const fw = bw * clamped;
      this.drawRect(bx + fw * 0.5, cy, fw, bh, fgColor, 1, 0);
    }
  }

  public endFrame(): void {
    for (let i = this.cursor; i < this.items.length; i++) {
      const spr = this.items[i];
      if (spr.visible) spr.setVisible(false);
    }
  }

  public destroy(): void {
    for (const spr of this.items) {
      spr.destroy();
    }
    this.items.length = 0;
    this.cursor = 0;
  }
}
