import * as Phaser from 'phaser';

/**
 * 轻量级 Sprite 对象池：每帧按序借用、帧末统一隐藏多余精灵，
 * 零 GC 抖动并最大化 WebGL 同纹理合批。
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
