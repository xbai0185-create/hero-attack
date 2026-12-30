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
  particleDot: 'tex_particle_dot'
} as const;

const S = 2; // 2× 超采样烘焙，渲染时 setScale(0.5) 保证清晰锐利

function bake(scene: Phaser.Scene, key: string, w: number, h: number, draw: (g: Phaser.GameObjects.Graphics, cx: number, cy: number) => void): void {
  if (scene.textures.exists(key)) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  draw(g, w / 2, h / 2);
  g.generateTexture(key, w, h);
  g.destroy();
}

/**
 * 在 BootScene 启动时一次性将高频几何元素预烘为 2× Sprite 贴图，
 * 供 WebGL 合批渲染使用，同时保持原有几何美术风格与满特效上限。
 */
export function bakeGameTextures(scene: Phaser.Scene): void {
  // 1. 6 种普通小怪本体（与 Enemy.ts 几何风格、配色与比例 1:1 对齐）
  bake(scene, BAKED_TEX.enemy.chaser, 68 * S, 68 * S, (g, cx, cy) => {
    const r = 20.6 * S;
    const k = r / 17;
    // 柔影
    g.fillStyle(0x2a3347, 0.14);
    g.fillEllipse(cx, cy + r + 5 * S, r * 1.72, 11 * S);
    // 圆形机身
    g.fillStyle(0xcbd5e1, 1);
    g.lineStyle(3 * S, 0x334155, 1);
    g.fillCircle(cx, cy, r);
    g.strokeCircle(cx, cy, r);
    // 眼罩与红眼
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
    // 尖锐三角机身
    g.fillStyle(0xffd1d6, 1);
    g.lineStyle(3 * S, 0x334155, 1);
    g.beginPath();
    g.moveTo(cx, cy - r * 1.25);
    g.lineTo(cx + r * 1.15, cy + r * 0.9);
    g.lineTo(cx - r * 1.15, cy + r * 0.9);
    g.closePath();
    g.fillPath();
    g.strokePath();
    // 眼罩与红眼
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
    // 重甲圆角方体
    g.fillStyle(0x94a3b8, 1);
    g.lineStyle(3 * S, 0x334155, 1);
    g.fillRoundedRect(cx - r, cy - r * 0.9, r * 2, r * 1.8, 12 * k);
    g.strokeRoundedRect(cx - r, cy - r * 0.9, r * 2, r * 1.8, 12 * k);
    // 护目槽与双灯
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
    // 六边形射手机身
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
    // 瞄准镜芯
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
    // 顶部引信棒
    g.lineStyle(3.2 * S, 0x334155, 1);
    g.lineBetween(cx, cy - r * 0.9, cx, cy - r - 7 * k);
    g.fillStyle(0xff1e42, 1);
    g.fillCircle(cx, cy - r - 9 * k, 3.5 * k);
    // 电容芯灯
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
    // 菱形护盾发生器机身（外围光环仍走动态 Graphics 呼吸）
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

  // 2. 掉落物：齿币与回血电池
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

  // 3. 常规子弹光球（纯白底 + 柔和外光，运行时通过 setTint 染成任意武器色）
  bake(scene, BAKED_TEX.bulletGlow, 32 * S, 32 * S, (g, cx, cy) => {
    g.fillStyle(0xffffff, 0.24);
    g.fillCircle(cx, cy, 13 * S);
    g.fillStyle(0xffffff, 0.55);
    g.fillCircle(cx, cy, 8.5 * S);
    g.fillStyle(0xffffff, 1);
    g.fillCircle(cx, cy, 5.5 * S);
  });

  // 4. 基础粒子圆点（纯白柔边圆，运行时通过 setTint + setScale + setAlpha 复用）
  bake(scene, BAKED_TEX.particleDot, 16 * S, 16 * S, (g, cx, cy) => {
    g.fillStyle(0xffffff, 0.45);
    g.fillCircle(cx, cy, 7 * S);
    g.fillStyle(0xffffff, 1);
    g.fillCircle(cx, cy, 4.5 * S);
  });
}
