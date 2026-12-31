import * as Phaser from 'phaser';

export const BAKED_TEX = {
  enemy: {
    chaser: 'tex_enemy_chaser',
    dasher: 'tex_enemy_dasher',
    tank: 'tex_enemy_tank',
    shooter: 'tex_enemy_shooter',
    bomber: 'tex_enemy_bomber',
    shielder: 'tex_enemy_shielder'
  },
  pickupGear: 'tex_pickup_gear',
  pickupHeal: 'tex_pickup_heal',
  bulletGlow: 'tex_bullet_glow',
  enemyBullet: 'tex_enemy_bullet',
  particleDot: 'tex_particle_dot',
  white1x1: 'tex_white_1x1',
  ringHalo: 'tex_ring_halo',
  frostDisc: 'tex_frost_disc',
  shieldAura: 'tex_shield_aura',
  popcorn: 'tex_popcorn',
  decoyBody: 'tex_decoy_body',
  turretBase: 'tex_turret_base'
} as const;

const S = 2; // 2× 超采样烘焙，渲染时 setScale(0.5) 保证清晰锐利

function bake(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  draw: (g: Phaser.GameObjects.Graphics, cx: number, cy: number) => void
): void {
  if (scene.textures.exists(key)) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  draw(g, w / 2, h / 2);
  g.generateTexture(key, w, h);
  g.destroy();
}

/**
 * 在 BootScene 启动时一次性将全部高频元素预烘为 2× Sprite 贴图，
 * 让 W150+ 主机与客机绝大多数实体、弹幕、血条与特效均走 WebGL 同纹理合批。
 */
export function bakeGameTextures(scene: Phaser.Scene): void {
  // 0. 通用 1×1 白像素（用于 Sprite 批量绘制血条、护盾条、进度条、光束矩形，比 Graphics.fillRect 快 100×）
  bake(scene, BAKED_TEX.white1x1, 4, 4, (g) => {
    g.fillStyle(0xffffff, 1);
    g.fillRect(0, 0, 4, 4);
  });

  // 1. 6 种普通小怪本体（与原版几何美术 1:1 对齐）
  bake(scene, BAKED_TEX.enemy.chaser, 68 * S, 68 * S, (g, cx, cy) => {
    const r = 20.6 * S;
    const k = r / 17;
    g.fillStyle(0x2a3347, 0.14);
    g.fillEllipse(cx, cy + r + 5 * S, r * 1.72, 11 * S);
    g.fillStyle(0xcbd5e1, 1);
    g.lineStyle(3 * S, 0x334155, 1);
    g.fillCircle(cx, cy, r);
    g.strokeCircle(cx, cy, r);
    g.fillStyle(0x334155, 1);
    g.fillRoundedRect(cx - 10 * k, cy - 5 * k, 20 * k, 9 * k, 4 * k);
    g.fillStyle(0xff4757, 1);
    g.fillCircle(cx - 4.5 * k, cy - 0.5 * k, 2.8 * k);
    g.fillCircle(cx + 4.5 * k, cy - 0.5 * k, 2.8 * k);
  });

  bake(scene, BAKED_TEX.enemy.dasher, 64 * S, 64 * S, (g, cx, cy) => {
    const r = 17.6 * S;
    const k = r / 14;
    g.fillStyle(0x2a3347, 0.14);
    g.fillEllipse(cx, cy + r + 5 * S, r * 1.65, 10 * S);
    g.fillStyle(0xffd1d6, 1);
    g.lineStyle(3 * S, 0x334155, 1);
    g.beginPath();
    g.moveTo(cx, cy - r * 1.25);
    g.lineTo(cx + r * 1.15, cy + r * 0.9);
    g.lineTo(cx - r * 1.15, cy + r * 0.9);
    g.closePath();
    g.fillPath();
    g.strokePath();
    g.fillStyle(0x334155, 1);
    g.fillRoundedRect(cx - 7.5 * k, cy - 1 * k, 15 * k, 6.5 * k, 3 * k);
    g.fillStyle(0xff2e4c, 1);
    g.fillCircle(cx - 3.5 * k, cy + 2 * k, 2.2 * k);
    g.fillCircle(cx + 3.5 * k, cy + 2 * k, 2.2 * k);
  });

  bake(scene, BAKED_TEX.enemy.tank, 84 * S, 84 * S, (g, cx, cy) => {
    const r = 29.4 * S;
    const k = r / 24;
    g.fillStyle(0x2a3347, 0.14);
    g.fillEllipse(cx, cy + r + 4 * S, r * 1.72, 12 * S);
    g.fillStyle(0x94a3b8, 1);
    g.lineStyle(3 * S, 0x334155, 1);
    g.fillRoundedRect(cx - r, cy - r * 0.9, r * 2, r * 1.8, 12 * k);
    g.strokeRoundedRect(cx - r, cy - r * 0.9, r * 2, r * 1.8, 12 * k);
    g.fillStyle(0x334155, 1);
    g.fillRoundedRect(cx - 15 * k, cy - 7 * k, 30 * k, 11 * k, 5 * k);
    g.fillStyle(0xff6b35, 1);
    g.fillRoundedRect(cx - 10 * k, cy - 4 * k, 7 * k, 5 * k, 2 * k);
    g.fillRoundedRect(cx + 3 * k, cy - 4 * k, 7 * k, 5 * k, 2 * k);
  });

  bake(scene, BAKED_TEX.enemy.shooter, 76 * S, 76 * S, (g, cx, cy) => {
    const r = 23.5 * S;
    const k = r / 19;
    g.fillStyle(0x2a3347, 0.14);
    g.fillEllipse(cx, cy + r + 5 * S, r * 1.68, 11 * S);
    g.fillStyle(0xc4b5fd, 1);
    g.lineStyle(3 * S, 0x334155, 1);
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      const px = cx + Math.cos(a) * r * 1.05;
      const py = cy + Math.sin(a) * r * 1.05;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
    g.fillPath();
    g.strokePath();
    g.fillStyle(0x334155, 1);
    g.fillCircle(cx, cy, 8.5 * k);
    g.fillStyle(0xff385c, 1);
    g.fillCircle(cx, cy, 4.5 * k);
  });

  bake(scene, BAKED_TEX.enemy.bomber, 72 * S, 72 * S, (g, cx, cy) => {
    const r = 19.6 * S;
    const k = r / 16;
    g.fillStyle(0x2a3347, 0.14);
    g.fillEllipse(cx, cy + r + 5 * S, r * 1.65, 11 * S);
    g.fillStyle(0xff4757, 0.11);
    g.fillCircle(cx, cy, r + 4 * S);
    g.fillStyle(0xfdba74, 1);
    g.lineStyle(3 * S, 0x7c2d12, 1);
    g.fillCircle(cx, cy, r * 0.96);
    g.strokeCircle(cx, cy, r * 0.96);
    g.lineStyle(3.2 * S, 0x334155, 1);
    g.lineBetween(cx, cy - r * 0.9, cx, cy - r - 7 * k);
    g.fillStyle(0xff1e42, 1);
    g.fillCircle(cx, cy - r - 9 * k, 3.5 * k);
    g.fillStyle(0x1e293b, 1);
    g.fillRoundedRect(cx - 9 * k, cy - 5 * k, 18 * k, 10 * k, 4 * k);
    g.fillStyle(0xff1e42, 1);
    g.fillCircle(cx, cy, 4 * k);
  });

  bake(scene, BAKED_TEX.enemy.shielder, 72 * S, 72 * S, (g, cx, cy) => {
    const r = 22.5 * S;
    const k = r / 18;
    g.fillStyle(0x2a3347, 0.14);
    g.fillEllipse(cx, cy + r + 5 * S, r * 1.65, 11 * S);
    g.fillStyle(0x67e8f9, 1);
    g.lineStyle(3 * S, 0x0e7490, 1);
    g.beginPath();
    g.moveTo(cx, cy - r * 1.15);
    g.lineTo(cx + r * 1.05, cy);
    g.lineTo(cx, cy + r * 1.15);
    g.lineTo(cx - r * 1.05, cy);
    g.closePath();
    g.fillPath();
    g.strokePath();
    g.fillStyle(0x0c4a6e, 1);
    g.fillCircle(cx, cy, 8 * k);
    g.fillStyle(0x38bdf8, 1);
    g.fillCircle(cx, cy, 4.5 * k);
  });

  // 2. 掉落物
  bake(scene, BAKED_TEX.pickupGear, 22 * S, 22 * S, (g, cx, cy) => {
    g.fillStyle(0xffbe3b, 1);
    g.lineStyle(2 * S, 0xc77d00, 1);
    g.fillCircle(cx, cy, 6.5 * S);
    g.strokeCircle(cx, cy, 6.5 * S);
    g.fillStyle(0xfff5d6, 1);
    g.fillCircle(cx, cy, 2.6 * S);
  });

  bake(scene, BAKED_TEX.pickupHeal, 24 * S, 24 * S, (g, cx, cy) => {
    g.fillStyle(0x2ed573, 1);
    g.lineStyle(2 * S, 0xffffff, 1);
    g.fillCircle(cx, cy, 8 * S);
    g.strokeCircle(cx, cy, 8 * S);
    g.fillStyle(0xffffff, 1);
    g.fillRect(cx - 1.5 * S, cy - 4 * S, 3 * S, 8 * S);
    g.fillRect(cx - 4 * S, cy - 1.5 * S, 8 * S, 3 * S);
  });

  // 3. 弹幕与粒子（纯白底，运行时 setTint 染色）
  bake(scene, BAKED_TEX.bulletGlow, 32 * S, 32 * S, (g, cx, cy) => {
    g.fillStyle(0xffffff, 0.24);
    g.fillCircle(cx, cy, 13 * S);
    g.fillStyle(0xffffff, 0.55);
    g.fillCircle(cx, cy, 8.5 * S);
    g.fillStyle(0xffffff, 1);
    g.fillCircle(cx, cy, 5.5 * S);
  });

  bake(scene, BAKED_TEX.enemyBullet, 28 * S, 28 * S, (g, cx, cy) => {
    g.fillStyle(0xffffff, 0.32);
    g.fillCircle(cx, cy, 11 * S);
    g.fillStyle(0xffffff, 1);
    g.lineStyle(2.4 * S, 0x0f172a, 0.85);
    g.fillCircle(cx, cy, 6.5 * S);
    g.strokeCircle(cx, cy, 6.5 * S);
  });

  bake(scene, BAKED_TEX.particleDot, 16 * S, 16 * S, (g, cx, cy) => {
    g.fillStyle(0xffffff, 0.45);
    g.fillCircle(cx, cy, 7 * S);
    g.fillStyle(0xffffff, 1);
    g.fillCircle(cx, cy, 4.5 * S);
  });

  // 4. 高频环 / 光环 / 冰痕 / 爆米花 / 分身 / 炮塔底座
  bake(scene, BAKED_TEX.ringHalo, 64 * S, 64 * S, (g, cx, cy) => {
    g.lineStyle(3.5 * S, 0xffffff, 1);
    g.strokeCircle(cx, cy, 26 * S);
  });

  bake(scene, BAKED_TEX.frostDisc, 64 * S, 64 * S, (g, cx, cy) => {
    g.fillStyle(0x7dd3fc, 0.24);
    g.fillCircle(cx, cy, 27 * S);
    g.lineStyle(2.2 * S, 0xe0f2fe, 0.45);
    g.strokeCircle(cx, cy, 27 * S);
  });

  bake(scene, BAKED_TEX.shieldAura, 64 * S, 64 * S, (g, cx, cy) => {
    g.fillStyle(0x38bdf8, 0.14);
    g.fillCircle(cx, cy, 26 * S);
    g.lineStyle(2.5 * S, 0x7dd3fc, 0.62);
    g.strokeCircle(cx, cy, 26 * S);
  });

  bake(scene, BAKED_TEX.popcorn, 24 * S, 24 * S, (g, cx, cy) => {
    g.fillStyle(0xfacc15, 0.3);
    g.fillCircle(cx, cy, 10 * S);
    g.fillStyle(0xfef08a, 1);
    g.fillCircle(cx - 3.5 * S, cy, 4.5 * S);
    g.fillCircle(cx + 3.5 * S, cy, 4.5 * S);
    g.fillCircle(cx, cy - 3.5 * S, 4.5 * S);
    g.fillStyle(0xf59e0b, 1);
    g.fillCircle(cx, cy, 3.5 * S);
  });

  bake(scene, BAKED_TEX.decoyBody, 44 * S, 48 * S, (g, cx, cy) => {
    g.fillStyle(0x6b21a8, 0.48);
    g.lineStyle(2.0 * S, 0xc084fc, 0.85);
    g.fillRoundedRect(cx - 18 * S, cy - 20 * S, 36 * S, 40 * S, 16 * S);
    g.strokeRoundedRect(cx - 18 * S, cy - 20 * S, 36 * S, 40 * S, 16 * S);
    g.fillStyle(0xe879f9, 1);
    g.fillCircle(cx - 6 * S, cy - 4 * S, 3 * S);
    g.fillCircle(cx + 6 * S, cy - 4 * S, 3 * S);
  });

  bake(scene, BAKED_TEX.turretBase, 42 * S, 42 * S, (g, cx, cy) => {
    g.fillStyle(0x0f172a, 0.92);
    g.lineStyle(2.4 * S, 0xf97316, 0.95);
    g.fillCircle(cx, cy, 17 * S);
    g.strokeCircle(cx, cy, 17 * S);
    g.fillStyle(0xfef08a, 1);
    g.fillCircle(cx, cy, 5.5 * S);
  });
}
