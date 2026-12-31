import * as Phaser from 'phaser';
import type { ButtonVariant, GameSettings, ModuleId, StatDelta, WeaponId } from '../types/game';
import { BEST_WAVE_KEY, clamp, DEFAULT_SETTINGS, SETTINGS_KEY, UI_THEME, WEAPON_DEFS } from './constants';
import { drawWeaponShape } from '../objects/WeaponSystem';

export interface PanelOptions {
  fill?: number;
  fillAlpha?: number;
  border?: number;
  borderWidth?: number;
  radius?: number;
  accentTop?: number;
  rivets?: boolean;
  headerHeight?: number;
  glowColor?: number;
  glowAlpha?: number;
}

/**
 * 绘制方案 A 锐利暗黑矩形面板（0 圆角、纯黑/深炭灰底色、无铆钉与斜纹装饰）
 */
export function drawIndustrialPanel(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: PanelOptions = {}
): void {
  const fill = opts.fill ?? UI_THEME.panel;
  const fillAlpha = opts.fillAlpha ?? 0.96;
  const border = opts.border ?? UI_THEME.border;
  const bw = opts.borderWidth ?? 1.5;

  // 可选品质微光（仅在商品卡/稀有卡片使用）
  if (opts.glowColor !== undefined) {
    const ga = opts.glowAlpha ?? 0.14;
    g.lineStyle(4, opts.glowColor, ga);
    g.strokeRect(x - 1, y - 1, w + 2, h + 2);
  }

  // 主底板（严格直角矩形）
  g.fillStyle(fill, fillAlpha);
  g.fillRect(x, y, w, h);

  // 可选标题栏背景
  if (opts.headerHeight && opts.headerHeight > 0) {
    g.fillStyle(UI_THEME.panelElevated, 0.98);
    g.fillRect(x + 1, y + 1, w - 2, opts.headerHeight);
    g.lineStyle(1, UI_THEME.border, 1);
    g.lineBetween(x + 1, y + opts.headerHeight + 1, x + w - 1, y + opts.headerHeight + 1);
  }

  // 锐利外框
  g.lineStyle(bw, border, 1);
  g.strokeRect(x, y, w, h);

  // 顶部强调细条
  if (opts.accentTop !== undefined) {
    g.fillStyle(opts.accentTop, 1);
    g.fillRect(x, y, w, 7);
  }
}

/**
 * 绘制 DRG:S 风格四角瞄准框 ⌜ ⌝ ⌞ ⌟
 */
export function drawCornerReticle(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  w: number,
  h: number,
  color = 0xffffff,
  len = 11,
  thickness = 2
): void {
  const l = Math.min(len, w / 3, h / 3);
  g.lineStyle(thickness, color, 1);
  // 左上 ⌜
  g.lineBetween(x, y + l, x, y);
  g.lineBetween(x, y, x + l, y);
  // 右上 ⌝
  g.lineBetween(x + w - l, y, x + w, y);
  g.lineBetween(x + w, y, x + w, y + l);
  // 左下 ⌞
  g.lineBetween(x, y + h - l, x, y + h);
  g.lineBetween(x, y + h, x + l, y + h);
  // 右下 ⌟
  g.lineBetween(x + w - l, y + h, x + w, y + h);
  g.lineBetween(x + w, y + h - l, x + w, y + h);
}

/** 保留导出签名以兼容旧引用，方案 A 中不再绘制斜纹警示条 */
export function drawHazardStripe(
  _g: Phaser.GameObjects.Graphics,
  _x: number,
  _y: number,
  _w: number,
  _h: number,
  _color: number = UI_THEME.accentOrange,
  _alpha = 0
): void {
  // 方案 A：移除斜纹装饰
}

/** 扁平锐利进度条（无圆角、无反光带） */
export function drawIndustrialGauge(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  w: number,
  h: number,
  ratio: number,
  fillColor: number,
  _segments = 0
): void {
  const clamped = clamp(ratio, 0, 1);
  g.fillStyle(UI_THEME.panelInner, 0.92);
  g.fillRect(x, y, w, h);

  if (clamped > 0.005) {
    const fw = Math.max(2, (w - 2) * clamped);
    g.fillStyle(fillColor, 1);
    g.fillRect(x + 1, y + 1, fw, h - 2);
  }

  g.lineStyle(1, UI_THEME.borderStrong, 0.85);
  g.strokeRect(x, y, w, h);
}

interface VariantPalette {
  bg: number;
  hover: number;
  selected: number;
  border: number;
  text: string;
}

const BUTTON_PALETTES: Record<ButtonVariant, VariantPalette> = {
  primary: { bg: 0xf59e0b, hover: 0xfbbf24, selected: 0xfde047, border: 0xfbbf24, text: '#09090b' },
  secondary: { bg: 0x15171b, hover: 0x22252c, selected: 0x1c1f25, border: 0x3b3f4a, text: '#f4f4f5' },
  warning: { bg: 0xd97706, hover: 0xf59e0b, selected: 0xfbbf24, border: 0xfde047, text: '#09090b' },
  info: { bg: 0x0e1821, hover: 0x172936, selected: 0x1e3547, border: 0x38bdf8, text: '#e0f2fe' },
  ghost: { bg: 0x090a0c, hover: 0x181a1f, selected: 0x181a1f, border: 0x2d3038, text: '#a1a1aa' },
  danger: { bg: 0x1f0d0f, hover: 0x3b1519, selected: 0x451a1f, border: 0xef4444, text: '#fecaca' }
};

export interface IndustrialButton {
  container: Phaser.GameObjects.Container;
  setLabel: (label: string) => void;
  setSelected: (selected: boolean) => void;
  setDisabled: (disabled: boolean) => void;
  destroy: () => void;
}

export interface ButtonOptions {
  fontSize?: number;
  selected?: boolean;
  disabled?: boolean;
  depth?: number;
}

/**
 * 方案 A 锐利暗黑按钮（0 圆角、悬停/选中时显示白色四角瞄准框）
 */
export function createIndustrialButton(
  scene: Phaser.Scene,
  cx: number,
  cy: number,
  w: number,
  h: number,
  label: string,
  variant: ButtonVariant,
  onClick: () => void,
  opts: ButtonOptions = {}
): IndustrialButton {
  const container = scene.add.container(cx, cy).setDepth(opts.depth ?? 10);
  const g = scene.add.graphics();
  const txt = scene.add.text(0, 0, label, {
    fontFamily: UI_THEME.font,
    fontSize: `${opts.fontSize ?? 15}px`,
    fontStyle: 'bold',
    color: BUTTON_PALETTES[variant].text
  }).setOrigin(0.5);

  const zone = scene.add.zone(0, 0, w, h).setInteractive({ useHandCursor: !opts.disabled });
  container.add([g, txt, zone]);

  let isHover = false;
  let isDown = false;
  let isSelected = Boolean(opts.selected);
  let isDisabled = Boolean(opts.disabled);

  const redraw = () => {
    g.clear();
    const p = BUTTON_PALETTES[variant];
    const hw = w / 2;
    const hh = h / 2;

    if (isDisabled) {
      g.fillStyle(0x0b0c0e, 0.9);
      g.fillRect(-hw, -hh, w, h);
      g.lineStyle(1, 0x262930, 0.9);
      g.strokeRect(-hw, -hh, w, h);
      txt.setColor('#52525b');
      txt.setY(0);
      zone.input && (zone.input.cursor = 'default');
      return;
    }

    const fill = isSelected ? p.selected : isHover ? p.hover : p.bg;
    const border = isSelected || isHover ? (variant === 'primary' || variant === 'warning' ? 0xffffff : 0xffffff) : p.border;
    g.fillStyle(fill, isDown ? 0.85 : 0.98);
    g.fillRect(-hw, -hh, w, h);
    g.lineStyle(isSelected ? 1.5 : 1, border, isHover || isSelected ? 0.95 : 0.9);
    g.strokeRect(-hw, -hh, w, h);

    if (isHover || isSelected) {
      drawCornerReticle(g, -hw - 2, -hh - 2, w + 4, h + 4, 0xffffff, 7, 1.5);
    }

    txt.setColor(variant === 'warning' || variant === 'primary' ? '#09090b' : p.text);
    txt.setY(isDown ? 1 : 0);
    zone.input && (zone.input.cursor = 'pointer');
  };

  zone.on('pointerover', () => {
    isHover = true;
    redraw();
  });
  zone.on('pointerout', () => {
    isHover = false;
    isDown = false;
    redraw();
  });
  zone.on('pointerdown', () => {
    if (isDisabled) return;
    isDown = true;
    redraw();
  });
  zone.on('pointerup', () => {
    if (isDisabled) return;
    const wasDown = isDown;
    isDown = false;
    redraw();
    if (wasDown) onClick();
  });

  redraw();

  return {
    container,
    setLabel: (l: string) => txt.setText(l),
    setSelected: (s: boolean) => { isSelected = s; redraw(); },
    setDisabled: (d: boolean) => { isDisabled = d; if (d) { isHover = false; isDown = false; } redraw(); },
    destroy: () => container.destroy()
  };
}

/** 将 StatDelta 格式化为简洁的绿正/红负词条行 */
export interface StatLine {
  text: string;
  positive: boolean;
}

const STAT_LABELS: Array<[keyof StatDelta, string, string]> = [
  ['dmgPct', '伤害', '%'],
  ['atkSpd', '攻速', '%'],
  ['crit', '暴击', '%'],
  ['maxHp', '最大生命', ''],
  ['maxShield', '最大护盾', ''],
  ['armor', '护甲', ''],
  ['dodge', '闪避', '%'],
  ['lifesteal', '吸血', '%'],
  ['speedPct', '移速', '%'],
  ['pickup', '拾取范围', ''],
  ['harvesting', '收获', ''],
  ['luck', '幸运', '']
];

export function formatStatDeltaLines(stats: StatDelta): StatLine[] {
  const out: StatLine[] = [];
  for (const [key, label, unit] of STAT_LABELS) {
    const val = stats[key];
    if (typeof val !== 'number' || val === 0) continue;
    const sign = val > 0 ? '+' : '';
    out.push({ text: `${sign}${val}${unit} ${label}`, positive: val > 0 });
  }
  return out;
}

/** 绘制简洁统一的矢量图标 */
export function drawUiIcon(
  g: Phaser.GameObjects.Graphics,
  iconId: string,
  cx: number,
  cy: number,
  size: number,
  color: number
): void {
  const r = size * 0.44;
  g.lineStyle(1.8, color, 1);
  g.fillStyle(color, 0.2);

  // 武器图标直接复用局内绘制函数，保证卡片与实战造型 100% 一致
  if (iconId in WEAPON_DEFS) {
    const id = iconId as WeaponId;
    const isShield = id === 'baton';
    const isStaff = id === 'arc' || id === 'tesla_coil';
    const isLong = id === 'railgun' || id === 'frost_nova';
    const angle = isShield ? 0 : isStaff ? -Math.PI * 0.3 : isLong ? -Math.PI * 0.2 : -Math.PI * 0.15;
    const scale = Math.max(0.55, size / 44);
    const offsetX = isShield ? -size * 0.16 : isStaff ? -size * 0.04 : 0;
    const offsetY = isStaff ? size * 0.08 : 0;
    drawWeaponShape(g, id, cx + offsetX, cy + offsetY, angle, scale, color, 0, 0);
    return;
  }

  switch (iconId) {
    case 'repulsor':
      g.fillCircle(cx, cy, r * 0.78);
      g.strokeCircle(cx, cy, r * 0.78);
      g.fillStyle(color, 1);
      g.fillCircle(cx, cy, r * 0.32);
      g.lineBetween(cx - r, cy, cx - r * 0.48, cy);
      g.lineBetween(cx + r * 0.48, cy, cx + r, cy);
      g.lineBetween(cx, cy - r, cx, cy - r * 0.48);
      g.lineBetween(cx, cy + r * 0.48, cx, cy + r);
      break;
    case 'missile':
      g.fillRect(cx - r * 0.8, cy - r * 0.28, r * 1.3, r * 0.56);
      g.strokeRect(cx - r * 0.8, cy - r * 0.28, r * 1.3, r * 0.56);
      g.fillStyle(color, 1);
      g.fillTriangle(cx + r * 0.5, cy - r * 0.28, cx + r, cy, cx + r * 0.5, cy + r * 0.28);
      g.fillTriangle(cx - r * 0.95, cy - r * 0.28, cx - r * 0.58, cy, cx - r * 0.95, cy + r * 0.28);
      break;
    case 'drone':
      // 菱形独立小飞行器 + 双旋翼
      g.fillStyle(0x1e293b, 0.9);
      g.beginPath();
      g.moveTo(cx, cy - r * 0.78);
      g.lineTo(cx + r * 0.62, cy);
      g.lineTo(cx, cy + r * 0.68);
      g.lineTo(cx - r * 0.62, cy);
      g.closePath();
      g.fillPath();
      g.strokePath();
      g.strokeCircle(cx - r * 0.74, cy, r * 0.24);
      g.strokeCircle(cx + r * 0.74, cy, r * 0.24);
      g.fillStyle(color, 1);
      g.fillCircle(cx, cy - r * 0.05, r * 0.22);
      break;
    case 'arc':
      // 细长 Y 字避雷法杖
      g.lineStyle(2.4, color, 1);
      g.lineBetween(cx - r * 0.55, cy + r * 0.85, cx + r * 0.25, cy - r * 0.2);
      g.lineBetween(cx + r * 0.25, cy - r * 0.2, cx + r * 0.12, cy - r * 0.88);
      g.lineBetween(cx + r * 0.25, cy - r * 0.2, cx + r * 0.82, cy - r * 0.52);
      g.fillStyle(0xfef08a, 1);
      g.fillCircle(cx + r * 0.45, cy - r * 0.6, r * 0.22);
      break;
    case 'baton':
      // 弧形脉冲护盾
      g.lineStyle(3, color, 1);
      g.beginPath();
      g.arc(cx, cy, r * 0.76, -Math.PI * 0.72, Math.PI * 0.72, false);
      g.strokePath();
      g.lineStyle(1.8, 0xffffff, 0.75);
      g.beginPath();
      g.arc(cx, cy, r * 0.48, -Math.PI * 0.6, Math.PI * 0.6, false);
      g.strokePath();
      break;
    case 'railgun':
      // 超长双轨重炮
      g.lineStyle(2.5, 0x94a3b8, 1);
      g.lineBetween(cx - r * 0.9, cy - r * 0.22, cx + r * 0.92, cy - r * 0.22);
      g.lineBetween(cx - r * 0.9, cy + r * 0.22, cx + r * 0.92, cy + r * 0.22);
      g.lineStyle(2.2, color, 1);
      g.lineBetween(cx - r * 0.55, cy, cx + r * 0.95, cy);
      break;
    case 'grenade':
      // 粗短转轮榴弹筒
      g.fillStyle(0x27272a, 0.95);
      g.fillRect(cx - r * 0.75, cy - r * 0.36, r * 1.45, r * 0.72);
      g.strokeRect(cx - r * 0.75, cy - r * 0.36, r * 1.45, r * 0.72);
      g.fillStyle(color, 1);
      g.fillRect(cx + r * 0.25, cy - r * 0.36, r * 0.28, r * 0.72);
      break;
    case 'cryo_beam':
      // 双筒液氮枪 + 冷媒罐
      g.lineStyle(2.2, color, 1);
      g.lineBetween(cx - r * 0.15, cy - r * 0.22, cx + r * 0.9, cy - r * 0.22);
      g.lineBetween(cx - r * 0.15, cy + r * 0.22, cx + r * 0.9, cy + r * 0.22);
      g.fillStyle(color, 0.8);
      g.fillCircle(cx - r * 0.48, cy, r * 0.38);
      g.strokeCircle(cx - r * 0.48, cy, r * 0.38);
      break;
    case 'tesla_coil':
      // 粗柄球顶特斯拉法杖
      g.lineStyle(3.2, 0x94a3b8, 1);
      g.lineBetween(cx - r * 0.58, cy + r * 0.88, cx + r * 0.1, cy - r * 0.1);
      g.lineStyle(2, 0xf59e0b, 1);
      g.lineBetween(cx - r * 0.28, cy + r * 0.05, cx + r * 0.32, cy - r * 0.22);
      g.fillStyle(color, 0.4);
      g.lineStyle(2, color, 1);
      g.fillCircle(cx + r * 0.34, cy - r * 0.42, r * 0.46);
      g.strokeCircle(cx + r * 0.34, cy - r * 0.42, r * 0.46);
      break;
    case 'frost_nova':
      // 巨型棱角冰晶战锤
      g.fillStyle(color, 0.9);
      g.fillRect(cx - r * 0.65, cy - r * 0.58, r * 1.3, r * 0.58);
      g.strokeRect(cx - r * 0.65, cy - r * 0.58, r * 1.3, r * 0.58);
      g.lineStyle(2.8, color, 1);
      g.lineBetween(cx, cy, cx, cy + r * 0.86);
      break;
    case 'hp':
      g.fillStyle(color, 0.95);
      g.fillRect(cx - r * 0.24, cy - r * 0.72, r * 0.48, r * 1.44);
      g.fillRect(cx - r * 0.72, cy - r * 0.24, r * 1.44, r * 0.48);
      break;
    case 'shield':
      g.beginPath();
      g.moveTo(cx, cy - r * 0.82);
      g.lineTo(cx + r * 0.7, cy - r * 0.44);
      g.lineTo(cx + r * 0.58, cy + r * 0.34);
      g.lineTo(cx, cy + r * 0.85);
      g.lineTo(cx - r * 0.58, cy + r * 0.34);
      g.lineTo(cx - r * 0.7, cy - r * 0.44);
      g.closePath();
      g.fillPath();
      g.strokePath();
      break;
    case 'gear':
      g.fillStyle(color, 0.95);
      g.fillCircle(cx, cy, r * 0.54);
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i;
        g.fillCircle(cx + Math.cos(a) * r * 0.6, cy + Math.sin(a) * r * 0.6, r * 0.17);
      }
      g.fillStyle(UI_THEME.panelInner, 1);
      g.fillCircle(cx, cy, r * 0.24);
      break;
    case 'dmg':
      g.fillStyle(color, 0.95);
      g.fillTriangle(cx, cy - r * 0.85, cx + r * 0.7, cy + r * 0.45, cx - r * 0.7, cy + r * 0.45);
      break;
    case 'speed':
      g.lineStyle(2, color, 1);
      g.lineBetween(cx - r * 0.75, cy - r * 0.3, cx + r * 0.6, cy - r * 0.3);
      g.lineBetween(cx - r * 0.4, cy + r * 0.3, cx + r * 0.85, cy + r * 0.3);
      break;
    case 'crit':
      g.strokeCircle(cx, cy, r * 0.6);
      g.lineBetween(cx - r * 0.9, cy, cx + r * 0.9, cy);
      g.lineBetween(cx, cy - r * 0.9, cx, cy + r * 0.9);
      break;
    case 'luck':
      g.fillStyle(color, 0.9);
      g.fillCircle(cx - r * 0.28, cy - r * 0.25, r * 0.3);
      g.fillCircle(cx + r * 0.28, cy - r * 0.25, r * 0.3);
      g.fillCircle(cx - r * 0.28, cy + r * 0.25, r * 0.3);
      g.fillCircle(cx + r * 0.28, cy + r * 0.25, r * 0.3);
      break;
    default: {
      g.fillRect(cx - r * 0.56, cy - r * 0.56, r * 1.12, r * 1.12);
      g.strokeRect(cx - r * 0.56, cy - r * 0.56, r * 1.12, r * 1.12);
      g.fillStyle(color, 0.95);
      g.fillRect(cx - r * 0.2, cy - r * 0.2, r * 0.4, r * 0.4);
      break;
    }
  }
}

/**
 * 绘制四方形武器模块图标，并在周围叠加每个模块专属的特征特效
 */
export function drawModuleIcon(
  g: Phaser.GameObjects.Graphics,
  moduleId: ModuleId,
  cx: number,
  cy: number,
  size: number,
  color: number
): void {
  const s = size * 0.56; // 核心四方形边长
  const half = s / 2;
  const outer = size * 0.46; // 外围特效半径
  const lw = Math.max(1.5, size * 0.032);

  // 1) 外围专属特征特效（画在四方形芯片周围）
  switch (moduleId) {
    case 'mod_hunter': {
      // 猎杀校准器：四角 L 形锁定框 + 四向准星短刻度
      const b = outer * 0.92;
      const l = outer * 0.34;
      g.lineStyle(lw * 1.15, color, 0.95);
      // 左上
      g.lineBetween(cx - b, cy - b, cx - b + l, cy - b);
      g.lineBetween(cx - b, cy - b, cx - b, cy - b + l);
      // 右上
      g.lineBetween(cx + b, cy - b, cx + b - l, cy - b);
      g.lineBetween(cx + b, cy - b, cx + b, cy - b + l);
      // 左下
      g.lineBetween(cx - b, cy + b, cx - b + l, cy + b);
      g.lineBetween(cx - b, cy + b, cx - b, cy + b - l);
      // 右下
      g.lineBetween(cx + b, cy + b, cx + b - l, cy + b);
      g.lineBetween(cx + b, cy + b, cx + b, cy + b - l);
      // 四向十字准星短线
      g.lineStyle(lw, 0xffffff, 0.85);
      g.lineBetween(cx, cy - outer * 1.04, cx, cy - half * 1.08);
      g.lineBetween(cx, cy + half * 1.08, cx, cy + outer * 1.04);
      g.lineBetween(cx - outer * 1.04, cy, cx - half * 1.08, cy);
      g.lineBetween(cx + half * 1.08, cy, cx + outer * 1.04, cy);
      break;
    }
    case 'mod_chain': {
      // 电弧导流器：左右跳动折线闪电弧 + 上下电火花
      g.lineStyle(lw * 1.15, 0xfef08a, 0.98);
      // 左侧闪电
      g.beginPath();
      g.moveTo(cx - half, cy - half * 0.35);
      g.lineTo(cx - outer * 0.78, cy - half * 0.62);
      g.lineTo(cx - outer * 0.68, cy - half * 0.05);
      g.lineTo(cx - outer * 1.02, cy + half * 0.25);
      g.strokePath();
      // 右侧闪电
      g.beginPath();
      g.moveTo(cx + half, cy + half * 0.32);
      g.lineTo(cx + outer * 0.78, cy + half * 0.58);
      g.lineTo(cx + outer * 0.68, cy - half * 0.02);
      g.lineTo(cx + outer * 1.02, cy - half * 0.32);
      g.strokePath();
      // 上下小电火花
      g.lineStyle(lw * 0.9, color, 0.95);
      g.lineBetween(cx - half * 0.35, cy - half, cx - half * 0.55, cy - outer * 0.92);
      g.lineBetween(cx - half * 0.55, cy - outer * 0.92, cx - half * 0.15, cy - outer * 0.85);
      g.lineBetween(cx + half * 0.35, cy + half, cx + half * 0.55, cy + outer * 0.92);
      g.lineBetween(cx + half * 0.55, cy + outer * 0.92, cx + half * 0.15, cy + outer * 0.85);
      break;
    }
    case 'mod_blast': {
      // 爆裂聚能芯：四角放射爆炸火焰刺 + 震荡外弧
      g.fillStyle(color, 0.92);
      const spikeBase = half * 0.82;
      const spikeTip = outer * 1.02;
      const corners = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1]
      ];
      for (const [dx, dy] of corners) {
        g.fillTriangle(
          cx + dx * spikeBase - dy * size * 0.06,
          cy + dy * spikeBase + dx * size * 0.06,
          cx + dx * spikeBase + dy * size * 0.06,
          cy + dy * spikeBase - dx * size * 0.06,
          cx + dx * spikeTip * 0.86,
          cy + dy * spikeTip * 0.86
        );
      }
      g.fillStyle(0xfef08a, 0.95);
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
        g.fillCircle(cx + dx * outer * 0.84, cy + dy * outer * 0.84, size * 0.036);
      }
      g.lineStyle(lw * 0.9, 0xfdba74, 0.75);
      g.beginPath();
      g.arc(cx, cy, outer * 0.88, -0.35, 0.35, false);
      g.strokePath();
      g.beginPath();
      g.arc(cx, cy, outer * 0.88, Math.PI - 0.35, Math.PI + 0.35, false);
      g.strokePath();
      break;
    }
    case 'mod_pierce': {
      // 相位穿甲棱镜：水平贯穿箭矢流光（左进右穿）
      const ys = [-half * 0.42, 0, half * 0.42];
      g.lineStyle(lw, color, 0.9);
      for (const dy of ys) {
        const len = dy === 0 ? outer * 1.04 : outer * 0.9;
        g.lineBetween(cx - len, cy + dy, cx - half, cy + dy);
        g.lineBetween(cx + half, cy + dy, cx + len, cy + dy);
        // 右侧穿甲箭头
        const ax = cx + len;
        const ay = cy + dy;
        const ah = size * (dy === 0 ? 0.075 : 0.055);
        g.fillStyle(dy === 0 ? 0xffffff : color, 0.95);
        g.fillTriangle(ax + ah * 0.85, ay, ax - ah * 0.6, ay - ah * 0.75, ax - ah * 0.6, ay + ah * 0.75);
      }
      break;
    }
    case 'mod_overload': {
      // 过载电容：左右双层能量脉冲波 + 上下电容储能条
      g.lineStyle(lw * 1.05, color, 0.9);
      g.beginPath();
      g.arc(cx, cy, half * 1.18, -0.65, 0.65, false);
      g.strokePath();
      g.beginPath();
      g.arc(cx, cy, half * 1.18, Math.PI - 0.65, Math.PI + 0.65, false);
      g.strokePath();
      g.lineStyle(lw * 0.85, 0xf0abfc, 0.8);
      g.beginPath();
      g.arc(cx, cy, outer * 0.94, -0.5, 0.5, false);
      g.strokePath();
      g.beginPath();
      g.arc(cx, cy, outer * 0.94, Math.PI - 0.5, Math.PI + 0.5, false);
      g.strokePath();
      // 上下储能柱
      g.fillStyle(0xf0abfc, 0.95);
      const bw = s * 0.22;
      const bh = size * 0.065;
      g.fillRect(cx - bw * 1.18, cy - outer * 0.9, bw, bh);
      g.fillRect(cx + bw * 0.18, cy - outer * 0.9, bw, bh);
      g.fillRect(cx - bw * 1.18, cy + outer * 0.9 - bh, bw, bh);
      g.fillRect(cx + bw * 0.18, cy + outer * 0.9 - bh, bw, bh);
      break;
    }
    case 'mod_cryo': {
      // 极寒减速阀：八向冰晶棱针 + 雪花分叉
      g.lineStyle(lw * 1.1, 0xe0f2fe, 0.95);
      const dirs = [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0]
      ];
      for (const [dx, dy] of dirs) {
        const x1 = cx + dx * half * 1.02;
        const y1 = cy + dy * half * 1.02;
        const x2 = cx + dx * outer * 1.02;
        const y2 = cy + dy * outer * 1.02;
        g.lineBetween(x1, y1, x2, y2);
        // 雪花侧枝
        const mx = cx + dx * outer * 0.78;
        const my = cy + dy * outer * 0.78;
        const branch = size * 0.08;
        g.lineBetween(mx, my, mx + (dx === 0 ? -branch : dx * branch * 0.5), my + (dy === 0 ? -branch : dy * branch * 0.5));
        g.lineBetween(mx, my, mx + (dx === 0 ? branch : dx * branch * 0.5), my + (dy === 0 ? branch : dy * branch * 0.5));
      }
      g.lineStyle(lw * 0.9, color, 0.95);
      for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        g.lineBetween(cx + dx * half * 0.9, cy + dy * half * 0.9, cx + dx * outer * 0.72, cy + dy * outer * 0.72);
      }
      break;
    }
  }

  // 2) 四方形金属芯片主体
  const pinW = Math.max(2, size * 0.055);
  const pinL = Math.max(3, size * 0.07);
  g.fillStyle(color, 0.75);
  for (const offset of [-s * 0.24, s * 0.24]) {
    g.fillRect(cx + offset - pinW / 2, cy - half - pinL * 0.65, pinW, pinL);
    g.fillRect(cx + offset - pinW / 2, cy + half - pinL * 0.35, pinW, pinL);
    g.fillRect(cx - half - pinL * 0.65, cy + offset - pinW / 2, pinL, pinW);
    g.fillRect(cx + half - pinL * 0.35, cy + offset - pinW / 2, pinL, pinW);
  }

  // 微发光外框
  g.fillStyle(color, 0.2);
  g.fillRect(cx - half - lw * 1.2, cy - half - lw * 1.2, s + lw * 2.4, s + lw * 2.4);

  // 深色芯片底座 + 亮色四方边框
  g.fillStyle(0x111827, 0.98);
  g.fillRect(cx - half, cy - half, s, s);
  g.lineStyle(lw * 1.2, color, 1);
  g.strokeRect(cx - half, cy - half, s, s);

  // 芯片内框纹理
  const inner = s * 0.64;
  g.lineStyle(Math.max(1, lw * 0.55), color, 0.45);
  g.strokeRect(cx - inner / 2, cy - inner / 2, inner, inner);

  // 3) 芯片内部专属符号核心
  switch (moduleId) {
    case 'mod_hunter':
      g.lineStyle(lw * 0.85, color, 0.95);
      g.strokeCircle(cx, cy, s * 0.19);
      g.fillStyle(0xffffff, 0.95);
      g.fillCircle(cx, cy, s * 0.085);
      break;
    case 'mod_chain':
      g.fillStyle(0xfef08a, 1);
      g.beginPath();
      g.moveTo(cx + s * 0.08, cy - s * 0.28);
      g.lineTo(cx - s * 0.16, cy + s * 0.03);
      g.lineTo(cx + s * 0.02, cy + s * 0.03);
      g.lineTo(cx - s * 0.08, cy + s * 0.28);
      g.lineTo(cx + s * 0.16, cy - s * 0.03);
      g.lineTo(cx - s * 0.02, cy - s * 0.03);
      g.closePath();
      g.fillPath();
      break;
    case 'mod_blast':
      g.fillStyle(color, 1);
      g.beginPath();
      g.moveTo(cx, cy - s * 0.26);
      g.lineTo(cx + s * 0.26, cy);
      g.lineTo(cx, cy + s * 0.26);
      g.lineTo(cx - s * 0.26, cy);
      g.closePath();
      g.fillPath();
      g.fillStyle(0xffffff, 0.95);
      g.fillCircle(cx, cy, s * 0.09);
      break;
    case 'mod_pierce':
      g.fillStyle(color, 0.95);
      g.beginPath();
      g.moveTo(cx - s * 0.22, cy - s * 0.16);
      g.lineTo(cx + s * 0.24, cy);
      g.lineTo(cx - s * 0.22, cy + s * 0.16);
      g.lineTo(cx - s * 0.08, cy);
      g.closePath();
      g.fillPath();
      break;
    case 'mod_overload':
      g.fillStyle(color, 0.95);
      g.fillRect(cx - s * 0.22, cy - s * 0.16, s * 0.12, s * 0.32);
      g.fillStyle(0xf0abfc, 0.98);
      g.fillRect(cx - s * 0.06, cy - s * 0.22, s * 0.12, s * 0.44);
      g.fillStyle(0xffffff, 0.95);
      g.fillRect(cx + s * 0.1, cy - s * 0.16, s * 0.12, s * 0.32);
      break;
    case 'mod_cryo':
      g.lineStyle(lw * 1.1, 0xe0f2fe, 1);
      g.lineBetween(cx, cy - s * 0.24, cx, cy + s * 0.24);
      g.lineBetween(cx - s * 0.24, cy, cx + s * 0.24, cy);
      g.lineStyle(lw * 0.85, color, 0.95);
      g.lineBetween(cx - s * 0.16, cy - s * 0.16, cx + s * 0.16, cy + s * 0.16);
      g.lineBetween(cx + s * 0.16, cy - s * 0.16, cx - s * 0.16, cy + s * 0.16);
      break;
  }
}

/**
 * 绘制升级强化卡片的简洁专属几何图案
 */
export function drawUpgradeIcon(
  g: Phaser.GameObjects.Graphics,
  opt: { name: string; stats: StatDelta },
  cx: number,
  cy: number,
  size: number,
  color: number
): void {
  const r = size * 0.42;
  const lw = Math.max(2, size * 0.052);
  g.lineStyle(lw, color, 1);
  g.fillStyle(color, 0.22);

  const name = opt.name;
  let kind: string;
  if (name === '火力增幅') kind = 'power';
  else if (name === '极速充能') kind = 'bolt';
  else if (name === '装甲加固') kind = 'cross';
  else if (name === '护盾扩容') kind = 'shield';
  else if (name === '推进器升级') kind = 'speed';
  else if (name === '幸运核心') kind = 'star';
  else if (name === '暴击校准') kind = 'crit';
  else if (name === '纳米吸血') kind = 'drop';
  else if (name === '迷你反应堆') kind = 'reactor';
  else if (name === '纳米护甲片') kind = 'plate';
  else if (name === '瞄准芯片') kind = 'diamond';
  else if (name === '超频散热扇') kind = 'fan';
  else if (name === '吸金磁铁') kind = 'magnet';
  else if (name === '超级充电宝') kind = 'battery';
  else if (opt.stats.dmgPct) kind = 'power';
  else if (opt.stats.atkSpd) kind = 'bolt';
  else if (opt.stats.maxHp) kind = 'cross';
  else if (opt.stats.maxShield || opt.stats.armor) kind = 'shield';
  else if (opt.stats.speedPct || opt.stats.dodge) kind = 'speed';
  else if (opt.stats.crit) kind = 'crit';
  else if (opt.stats.lifesteal) kind = 'drop';
  else if (opt.stats.pickup) kind = 'magnet';
  else if (opt.stats.luck || opt.stats.harvesting) kind = 'star';
  else kind = 'diamond';

  switch (kind) {
    case 'power': // 向上粗箭头（火力增幅）
      g.fillStyle(color, 0.92);
      g.fillTriangle(cx, cy - r * 0.85, cx + r * 0.68, cy - r * 0.02, cx - r * 0.68, cy - r * 0.02);
      g.fillRect(cx - r * 0.24, cy - r * 0.05, r * 0.48, r * 0.8);
      break;
    case 'bolt': // 简洁闪电（极速充能）
      g.fillStyle(color, 0.95);
      g.beginPath();
      g.moveTo(cx + r * 0.16, cy - r * 0.88);
      g.lineTo(cx - r * 0.48, cy + r * 0.08);
      g.lineTo(cx + r * 0.04, cy + r * 0.08);
      g.lineTo(cx - r * 0.18, cy + r * 0.88);
      g.lineTo(cx + r * 0.48, cy - r * 0.1);
      g.lineTo(cx - r * 0.04, cy - r * 0.1);
      g.closePath();
      g.fillPath();
      break;
    case 'cross': // 粗体十字（装甲加固/生命）
      g.fillStyle(color, 0.95);
      g.fillRect(cx - r * 0.25, cy - r * 0.78, r * 0.5, r * 1.56);
      g.fillRect(cx - r * 0.78, cy - r * 0.25, r * 1.56, r * 0.5);
      break;
    case 'shield': // 盾牌轮廓 + 中心点（护盾扩容）
      g.beginPath();
      g.moveTo(cx, cy - r * 0.82);
      g.lineTo(cx + r * 0.72, cy - r * 0.44);
      g.lineTo(cx + r * 0.58, cy + r * 0.34);
      g.lineTo(cx, cy + r * 0.85);
      g.lineTo(cx - r * 0.58, cy + r * 0.34);
      g.lineTo(cx - r * 0.72, cy - r * 0.44);
      g.closePath();
      g.fillPath();
      g.strokePath();
      g.fillStyle(0xffffff, 0.9);
      g.fillCircle(cx, cy - r * 0.02, r * 0.18);
      break;
    case 'speed': // 双右箭头（推进器升级）
      g.lineStyle(lw * 1.25, color, 1);
      g.beginPath();
      g.moveTo(cx - r * 0.65, cy - r * 0.55);
      g.lineTo(cx - r * 0.08, cy);
      g.lineTo(cx - r * 0.65, cy + r * 0.55);
      g.strokePath();
      g.beginPath();
      g.moveTo(cx + r * 0.05, cy - r * 0.55);
      g.lineTo(cx + r * 0.65, cy);
      g.lineTo(cx + r * 0.05, cy + r * 0.55);
      g.strokePath();
      break;
    case 'star': // 四角星芒（幸运核心）
      g.fillStyle(color, 0.95);
      g.beginPath();
      g.moveTo(cx, cy - r * 0.88);
      g.lineTo(cx + r * 0.24, cy - r * 0.24);
      g.lineTo(cx + r * 0.88, cy);
      g.lineTo(cx + r * 0.24, cy + r * 0.24);
      g.lineTo(cx, cy + r * 0.88);
      g.lineTo(cx - r * 0.24, cy + r * 0.24);
      g.lineTo(cx - r * 0.88, cy);
      g.lineTo(cx - r * 0.24, cy - r * 0.24);
      g.closePath();
      g.fillPath();
      break;
    case 'crit': // 十字准星（暴击校准）
      g.strokeCircle(cx, cy, r * 0.58);
      g.lineBetween(cx - r * 0.88, cy, cx - r * 0.34, cy);
      g.lineBetween(cx + r * 0.34, cy, cx + r * 0.88, cy);
      g.lineBetween(cx, cy - r * 0.88, cx, cy - r * 0.34);
      g.lineBetween(cx, cy + r * 0.34, cx, cy + r * 0.88);
      g.fillStyle(color, 1);
      g.fillCircle(cx, cy, r * 0.16);
      break;
    case 'drop': // 简洁水滴（纳米吸血）
      g.fillStyle(color, 0.92);
      g.fillTriangle(cx, cy - r * 0.86, cx - r * 0.55, cy + r * 0.12, cx + r * 0.55, cy + r * 0.12);
      g.fillCircle(cx, cy + r * 0.22, r * 0.55);
      g.fillStyle(0xffffff, 0.55);
      g.fillCircle(cx - r * 0.18, cy + r * 0.12, r * 0.13);
      break;
    case 'reactor': // 双环反应堆（迷你反应堆）
      g.strokeCircle(cx, cy, r * 0.72);
      g.lineStyle(lw * 0.8, color, 0.7);
      g.strokeCircle(cx, cy, r * 0.42);
      g.fillStyle(color, 1);
      g.fillCircle(cx, cy, r * 0.22);
      g.fillCircle(cx, cy - r * 0.72, r * 0.13);
      g.fillCircle(cx + r * 0.62, cy + r * 0.36, r * 0.13);
      g.fillCircle(cx - r * 0.62, cy + r * 0.36, r * 0.13);
      break;
    case 'plate': // 双层六边形装甲板（纳米护甲片）
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 2;
        const px = cx + Math.cos(a) * r * 0.8;
        const py = cy + Math.sin(a) * r * 0.8;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
      g.fillPath();
      g.strokePath();
      g.lineStyle(lw * 0.8, color, 0.85);
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 2;
        const px = cx + Math.cos(a) * r * 0.45;
        const py = cy + Math.sin(a) * r * 0.45;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
      g.strokePath();
      break;
    case 'diamond': // 菱形准心芯片（瞄准芯片）
      g.beginPath();
      g.moveTo(cx, cy - r * 0.82);
      g.lineTo(cx + r * 0.82, cy);
      g.lineTo(cx, cy + r * 0.82);
      g.lineTo(cx - r * 0.82, cy);
      g.closePath();
      g.fillPath();
      g.strokePath();
      g.fillStyle(color, 1);
      g.fillCircle(cx, cy, r * 0.22);
      break;
    case 'fan': // 三叶风扇（超频散热扇）
      g.fillStyle(color, 0.88);
      for (let i = 0; i < 3; i++) {
        const a = (Math.PI * 2 / 3) * i - Math.PI / 2;
        const px = cx + Math.cos(a) * r * 0.42;
        const py = cy + Math.sin(a) * r * 0.42;
        g.fillCircle(px, py, r * 0.34);
      }
      g.fillStyle(UI_THEME.panel, 1);
      g.fillCircle(cx, cy, r * 0.22);
      g.fillStyle(0xffffff, 0.9);
      g.fillCircle(cx, cy, r * 0.1);
      break;
    case 'magnet': // U形磁铁（吸金磁铁）
      g.lineStyle(lw * 2.1, color, 0.95);
      g.beginPath();
      g.arc(cx, cy + r * 0.08, r * 0.5, 0, Math.PI, false);
      g.strokePath();
      g.lineBetween(cx - r * 0.5, cy + r * 0.1, cx - r * 0.5, cy - r * 0.55);
      g.lineBetween(cx + r * 0.5, cy + r * 0.1, cx + r * 0.5, cy - r * 0.55);
      g.fillStyle(0xffffff, 0.95);
      g.fillRect(cx - r * 0.65, cy - r * 0.62, r * 0.3, r * 0.24);
      g.fillRect(cx + r * 0.35, cy - r * 0.62, r * 0.3, r * 0.24);
      break;
    case 'battery': // 充电电池（超级充电宝）
      g.fillStyle(color, 0.9);
      g.fillRect(cx - r * 0.22, cy - r * 0.85, r * 0.44, r * 0.18);
      g.strokeRect(cx - r * 0.5, cy - r * 0.67, r * 1.0, r * 1.48);
      g.fillRect(cx - r * 0.34, cy + r * 0.22, r * 0.68, r * 0.44);
      g.fillRect(cx - r * 0.34, cy - r * 0.35, r * 0.68, r * 0.44);
      break;
  }
}

export function loadGameSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : DEFAULT_SETTINGS.muted,
      volume: typeof parsed.volume === 'number' ? clamp(parsed.volume, 0, 1) : DEFAULT_SETTINGS.volume,
      shakeScale: typeof parsed.shakeScale === 'number' ? clamp(parsed.shakeScale, 0, 2) : DEFAULT_SETTINGS.shakeScale,
      highQuality: typeof parsed.highQuality === 'boolean' ? parsed.highQuality : DEFAULT_SETTINGS.highQuality,
      showJoystick: typeof parsed.showJoystick === 'boolean' ? parsed.showJoystick : DEFAULT_SETTINGS.showJoystick
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveGameSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // 忽略受限环境下的存储错误
  }
}

export function loadBestWave(): number {
  try {
    const raw = localStorage.getItem(BEST_WAVE_KEY);
    if (!raw) return 0;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

/** 若刷新本地最高波次记录，则返回 true */
export function saveBestWave(wave: number): boolean {
  const normalized = Math.floor(wave);
  if (!Number.isFinite(normalized) || normalized <= 0) return false;
  const prev = loadBestWave();
  if (normalized <= prev) return false;
  try {
    localStorage.setItem(BEST_WAVE_KEY, String(normalized));
    return true;
  } catch {
    return false;
  }
}

export function resetBestWave(): void {
  try {
    localStorage.removeItem(BEST_WAVE_KEY);
  } catch {
    // 忽略受限环境下的存储错误
  }
}

/**
 * 中英文混排按像素宽度自动换行（解决 Phaser 默认 wordWrap 只按空格换行导致中文溢出卡片）
 */
export function wrapCjkText(text: string, maxWidthPx: number, fontSize: number): string {
  // 与 device.ts 中 enableCrispText() 的全局字号放大倍率保持一致，防止放大后文字溢出卡片
  let effSize = fontSize;
  if (fontSize <= 10) effSize = 13;
  else if (fontSize <= 12) effSize = Math.round(fontSize + 2.5);
  else if (fontSize <= 15) effSize = Math.round(fontSize + 2);
  else if (fontSize <= 19) effSize = Math.round(fontSize + 1.5);

  const safeWidth = Math.max(effSize, maxWidthPx * 0.92);
  const paragraphs = text.split('\n');
  const wrapped: string[] = [];

  for (const para of paragraphs) {
    let line = '';
    let width = 0;
    for (const ch of para) {
      const charW = ch.charCodeAt(0) > 127 ? effSize * 1.04 : effSize * 0.58;
      if (line.length > 0 && width + charW > safeWidth) {
        wrapped.push(line);
        line = ch;
        width = charW;
      } else {
        line += ch;
        width += charW;
      }
    }
    if (line.length > 0) wrapped.push(line);
  }
  return wrapped.join('\n');
}
