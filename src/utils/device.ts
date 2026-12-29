/**
 * 全设备输入、手柄与移动端专属 DOM HUD 桥接工具
 */

import * as Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from './constants';

let crispTextPatched = false;

/**
 * 全局开启 Phaser Text 2× 超采样清晰文字渲染 + 小字号可读性放大（适配手机横屏与高分屏）
 */
export function enableCrispText(): void {
  if (crispTextPatched || typeof window === 'undefined') return;
  crispTextPatched = true;
  const proto = Phaser.GameObjects.GameObjectFactory.prototype as {
    text: (x: number, y: number, text: string | string[], style?: Phaser.Types.GameObjects.Text.TextStyle) => Phaser.GameObjects.Text;
  };
  const originalText = proto.text;
  proto.text = function patchedText(
    x: number,
    y: number,
    text: string | string[],
    style?: Phaser.Types.GameObjects.Text.TextStyle
  ): Phaser.GameObjects.Text {
    let nextStyle = style;
    if (style?.fontSize) {
      const raw = typeof style.fontSize === 'string' ? parseFloat(style.fontSize) : style.fontSize;
      if (Number.isFinite(raw) && raw > 0) {
        let boosted = raw;
        if (raw <= 10) boosted = 13;
        else if (raw <= 12) boosted = raw + 2.5;
        else if (raw <= 15) boosted = raw + 2;
        else if (raw <= 19) boosted = raw + 1.5;
        if (boosted !== raw) {
          nextStyle = { ...style, fontSize: `${Math.round(boosted)}px` };
        }
      }
    }
    const obj = originalText.call(this, x, y, text, nextStyle);
    const res = nextStyle?.resolution ?? 2;
    obj.setResolution(res);
    return obj;
  };
}

export interface SceneViewport {
  zoom: number;
  viewLeft: number;
  viewTop: number;
  viewRight: number;
  viewBottom: number;
  viewW: number;
  viewH: number;
}

/**
 * 根据真实屏幕宽高动态缩放主相机并居中，返回设计坐标下的完整可见矩形。
 * 保证任意比例（21:9 / 20:9 / 16:9 / 4:3 / 竖屏）画布 100% 铺满无黑边、不裁切 UI。
 */
export function applyResponsiveCamera(scene: Phaser.Scene): SceneViewport {
  const sw = Math.max(1, scene.scale.width || GAME_WIDTH);
  const sh = Math.max(1, scene.scale.height || GAME_HEIGHT);
  const zoom = Math.min(sw / GAME_WIDTH, sh / GAME_HEIGHT);
  const cam = scene.cameras.main;
  cam.setZoom(zoom);
  cam.centerOn(GAME_WIDTH / 2, GAME_HEIGHT / 2);

  const viewW = sw / zoom;
  const viewH = sh / zoom;
  const viewLeft = GAME_WIDTH / 2 - viewW / 2;
  const viewTop = GAME_HEIGHT / 2 - viewH / 2;
  return {
    zoom,
    viewLeft,
    viewTop,
    viewRight: viewLeft + viewW,
    viewBottom: viewTop + viewH,
    viewW,
    viewH
  };
}

let activeQualityScale = 1;
let qualityHighEnabled = false;

/**
 * 计算当前设备实际使用的画布渲染倍率。
 * - 手机等小屏高分屏默认至少按 2×（受 1920px 长边上限保护）渲染，避免 100% 缩放时只有 844×390 低清画布，必须缩到 50% 才清晰；
 * - 桌面端在关闭高画质时保持 1× 流畅模式，开启高画质时最高 2×。
 */
export function getEffectiveQualityScale(highQuality: boolean): number {
  if (typeof window === 'undefined') return 1;
  const dpr = window.devicePixelRatio || 1;
  const longSide = Math.max(window.innerWidth || 0, window.innerHeight || 0);
  if (isTouchDevice()) {
    const cap = highQuality ? 2 : 1.75;
    const widthSafeCap = longSide > 0 ? Math.max(1, 1920 / longSide) : cap;
    return Math.max(1, Math.min(dpr, cap, widthSafeCap));
  }
  if (!highQuality) return 1;
  return Math.max(1, Math.min(dpr, 2));
}

let isApplyingQuality = false;

/** 实时切换画布分辨率倍率（默认关闭为 1× 流畅模式） */
export function applyQualityMode(game: Phaser.Game, highQuality: boolean): void {
  if (isApplyingQuality) return;
  isApplyingQuality = true;
  try {
    qualityHighEnabled = highQuality;
    const scale = getEffectiveQualityScale(highQuality);
    activeQualityScale = scale;

    const parent = document.getElementById('game-container') ?? game.canvas?.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const cssW = Math.max(1, Math.round(rect.width || window.innerWidth || GAME_WIDTH));
    const cssH = Math.max(1, Math.round(rect.height || window.innerHeight || GAME_HEIGHT));

    const targetZoom = 1 / scale;
    const targetW = Math.max(1, Math.round(cssW * scale));
    const targetH = Math.max(1, Math.round(cssH * scale));

    if (Math.abs(game.scale.zoom - targetZoom) > 0.001) {
      game.scale.setZoom(targetZoom);
    }
    if (Math.abs(game.scale.width - targetW) > 1 || Math.abs(game.scale.height - targetH) > 1) {
      game.scale.resize(targetW, targetH);
    }
  } finally {
    isApplyingQuality = false;
  }
}

/** 获取当前已生效的高画质渲染状态 */
export function isHighQualityActive(): boolean {
  return qualityHighEnabled && activeQualityScale > 1.01;
}

export interface MoveVector {
  mx: number;
  my: number;
}

export interface MobileInputState {
  active: boolean;
  mx: number;
  my: number;
}

export interface HudBridgeHandlers {
  onPause: () => void;
  onInventory: () => void;
  onMute: () => void;
  onTraining: () => void;
}

const GAMEPAD_DEADZONE = 0.18;
let prevStartPressed = false;

/** 移动端常驻 DOM 摇杆共享状态 */
export const mobileInput: MobileInputState = {
  active: false,
  mx: 0,
  my: 0
};

let hudHandlers: HudBridgeHandlers | null = null;
let lastMode = '';
let lastMuted = false;
let lastTraining = false;
let initialized = false;
/* 移动端触控状态 */
let joystickEnabled = true;
let resetMobileStickFn: (() => void) | null = null;

/** 切换手机端虚拟摇杆显示模式（开启：左半屏浮动摇杆；关闭：隐藏摇杆，由游戏画布以角色为中心移动） */
export function setMobileJoystickEnabled(enabled: boolean): void {
  joystickEnabled = enabled;
  if (typeof document !== 'undefined') {
    document.body.classList.toggle('joystick-on', enabled);
    document.body.classList.toggle('joystick-off', !enabled);
  }
  if (!enabled) {
    resetMobileJoystick();
  }
}

/** 重置移动端虚拟摇杆状态（弹窗弹出、切后台或退出场景时调用，防止卡死/自动跑） */
export function resetMobileJoystick(): void {
  if (resetMobileStickFn) {
    resetMobileStickFn();
    return;
  }
  mobileInput.active = false;
  mobileInput.mx = 0;
  mobileInput.my = 0;
}

/** 判断当前设备是否主要为触控设备 */
export function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(pointer: coarse)').matches ||
    navigator.maxTouchPoints > 0 ||
    'ontouchstart' in window
  );
}

/** 是否支持浏览器 Fullscreen API */
export function isFullscreenActive(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  return Boolean(document.fullscreenElement || doc.webkitFullscreenElement);
}

/** 切换浏览器全屏状态（兼容 Chrome / Safari / Android / Edge） */
export async function toggleFullscreen(): Promise<void> {
  if (typeof document === 'undefined') return;
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
    webkitExitFullscreen?: () => Promise<void> | void;
  };
  const root = document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };

  try {
    if (isFullscreenActive()) {
      if (document.exitFullscreen) await document.exitFullscreen();
      else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
    } else {
      if (root.requestFullscreen) await root.requestFullscreen();
      else if (root.webkitRequestFullscreen) await root.webkitRequestFullscreen();
    }
  } catch {
    // 部分 iOS Safari 或内嵌 WebView 不支持全屏 API，静默忽略
  }
}

/** 读取首个已连接手柄的左摇杆 / 十字键移动向量 */
export function readGamepadMove(): MoveVector {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) {
    return { mx: 0, my: 0 };
  }
  const pads = navigator.getGamepads();
  for (const pad of pads) {
    if (!pad || !pad.connected) continue;

    let ax = pad.axes[0] ?? 0;
    let ay = pad.axes[1] ?? 0;
    if (Math.hypot(ax, ay) < GAMEPAD_DEADZONE) {
      ax = 0;
      ay = 0;
    }

    const dUp = pad.buttons[12]?.pressed ? -1 : 0;
    const dDown = pad.buttons[13]?.pressed ? 1 : 0;
    const dLeft = pad.buttons[14]?.pressed ? -1 : 0;
    const dRight = pad.buttons[15]?.pressed ? 1 : 0;
    const dx = dLeft + dRight;
    const dy = dUp + dDown;

    if (dx !== 0 || dy !== 0) {
      return { mx: dx, my: dy };
    }
    if (ax !== 0 || ay !== 0) {
      return { mx: ax, my: ay };
    }
  }
  return { mx: 0, my: 0 };
}

/** 手柄 Start/Options 键（button 9）上升沿检测，用于暂停/继续 */
export function isGamepadPausePressed(): boolean {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) {
    return false;
  }
  const pads = navigator.getGamepads();
  let pressed = false;
  for (const pad of pads) {
    if (pad && pad.connected && pad.buttons[9]?.pressed) {
      pressed = true;
      break;
    }
  }
  const rising = pressed && !prevStartPressed;
  prevStartPressed = pressed;
  return rising;
}

/** 绑定 GameScene 到移动端 DOM HUD */
export function bindHudBridge(handlers: HudBridgeHandlers, isTraining: boolean, isMuted: boolean): void {
  hudHandlers = handlers;
  lastMode = '';
  if (typeof document !== 'undefined') {
    document.body.classList.add('in-game');
  }
  syncHudState('playing', isMuted, isTraining);
}

/** 解绑 GameScene 并重置摇杆状态 */
export function unbindHudBridge(): void {
  hudHandlers = null;
  resetMobileJoystick();
  lastMode = '';
  if (typeof document !== 'undefined') {
    document.body.classList.remove('in-game', 'mode-playing');
  }
}

/** 轻量同步当前游戏模式/静音/训练状态到 DOM HUD（仅变化时改 DOM） */
export function syncHudState(mode: string, muted: boolean, training: boolean): void {
  if (typeof document === 'undefined') return;
  if (mode === lastMode && muted === lastMuted && training === lastTraining) return;
  const prevMode = lastMode;
  lastMode = mode;
  lastMuted = muted;
  lastTraining = training;

  if (prevMode === 'playing' && mode !== 'playing') {
    resetMobileJoystick();
  }

  document.body.classList.toggle('mode-playing', mode === 'playing');

  const muteBtn = document.getElementById('mb-mute');
  if (muteBtn) {
    muteBtn.textContent = muted ? '静音' : '音效';
    muteBtn.classList.toggle('is-muted', muted);
  }

  const pauseBtn = document.getElementById('mb-pause');
  if (pauseBtn) {
    pauseBtn.textContent = mode === 'paused' ? '继续' : '暂停';
  }

  const trainBtn = document.getElementById('mb-train');
  if (trainBtn) {
    trainBtn.hidden = !training;
  }
}

/** 初始化触控设备专属大按钮 HUD 与常驻虚拟摇杆 */
export function initMobileHud(): void {
  if (initialized || typeof document === 'undefined') return;
  initialized = true;

  const touch = isTouchDevice();
  document.body.classList.toggle('is-touch', touch);

  // 触控大按钮事件
  document.getElementById('mb-pause')?.addEventListener('click', () => hudHandlers?.onPause());
  document.getElementById('mb-inv')?.addEventListener('click', () => hudHandlers?.onInventory());
  document.getElementById('mb-mute')?.addEventListener('click', () => hudHandlers?.onMute());
  document.getElementById('mb-train')?.addEventListener('click', () => hudHandlers?.onTraining());

  // 左半屏动态浮动虚拟摇杆（按下时固定在手指落点，拖动时底盘不动，松手后隐藏归位）
  const zone = document.getElementById('mobile-joystick-zone');
  const stick = document.getElementById('mobile-joystick');
  const knob = document.getElementById('mj-knob');
  if (!zone || !stick || !knob) return;

  let activeId: number | null = null;
  let originX = 0;
  let originY = 0;

  const resetStick = () => {
    const prevId = activeId;
    activeId = null;
    if (prevId !== null && zone.hasPointerCapture?.(prevId)) {
      try {
        zone.releasePointerCapture(prevId);
      } catch {
        // 忽略已失效指针释放异常
      }
    }
    mobileInput.active = false;
    mobileInput.mx = 0;
    mobileInput.my = 0;
    stick.classList.remove('active');
    knob.style.transform = 'translate3d(0px, 0px, 0px)';
  };
  resetMobileStickFn = resetStick;

  const updateStick = (clientX: number, clientY: number) => {
    const rect = stick.getBoundingClientRect();
    const size = rect.width > 0 ? rect.width : 122;
    const maxR = Math.max(24, size * 0.34);
    const dx = clientX - originX;
    const dy = clientY - originY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const angle = dist > 0.001 ? Math.atan2(dy, dx) : 0;
    const ox = Math.cos(angle) * clamped;
    const oy = Math.sin(angle) * clamped;

    // 纯像素 translate3d，避免部分手机浏览器 calc(-50% + px) 合成层偏移
    knob.style.transform = `translate3d(${ox.toFixed(1)}px, ${oy.toFixed(1)}px, 0px)`;
    const norm = clamped / maxR;
    if (norm > 0.14) {
      mobileInput.active = true;
      mobileInput.mx = Math.cos(angle) * norm;
      mobileInput.my = Math.sin(angle) * norm;
    } else {
      mobileInput.active = false;
      mobileInput.mx = 0;
      mobileInput.my = 0;
    }
  };

  zone.addEventListener('pointerdown', (e: PointerEvent) => {
    if (activeId !== null || !joystickEnabled) return;
    if (!document.body.classList.contains('mode-playing')) return;
    // 严格限制仅在屏幕左半边按下才触发，避免误触右侧按钮
    if (e.clientX > window.innerWidth * 0.5) return;
    e.preventDefault();
    e.stopPropagation();
    activeId = e.pointerId;

    const half = (stick.offsetWidth || 122) * 0.5;
    const pad = 8;
    originX = Math.max(half + pad, Math.min(window.innerWidth - half - pad, e.clientX));
    originY = Math.max(half + pad, Math.min(window.innerHeight - half - pad, e.clientY));
    stick.style.left = `${originX.toFixed(1)}px`;
    stick.style.top = `${originY.toFixed(1)}px`;
    stick.classList.add('active');

    try {
      zone.setPointerCapture?.(e.pointerId);
    } catch {
      // 部分旧版 WebView 不支持 setPointerCapture，静默降级
    }
    updateStick(e.clientX, e.clientY);
  });

  zone.addEventListener('pointermove', (e: PointerEvent) => {
    if (e.pointerId !== activeId) return;
    e.preventDefault();
    updateStick(e.clientX, e.clientY);
  });

  const endStick = (e: PointerEvent) => {
    if (e.pointerId !== activeId) return;
    resetStick();
  };
  zone.addEventListener('pointerup', endStick);
  zone.addEventListener('pointercancel', endStick);
  zone.addEventListener('lostpointercapture', endStick);
  window.addEventListener('blur', resetStick);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) resetStick();
  });
}
