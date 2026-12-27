/**
 * 全设备输入、手柄与移动端专属 DOM HUD 桥接工具
 */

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
  mobileInput.active = false;
  mobileInput.mx = 0;
  mobileInput.my = 0;
  lastMode = '';
  if (typeof document !== 'undefined') {
    document.body.classList.remove('in-game', 'mode-playing');
  }
}

/** 轻量同步当前游戏模式/静音/训练状态到 DOM HUD（仅变化时改 DOM） */
export function syncHudState(mode: string, muted: boolean, training: boolean): void {
  if (typeof document === 'undefined') return;
  if (mode === lastMode && muted === lastMuted && training === lastTraining) return;
  lastMode = mode;
  lastMuted = muted;
  lastTraining = training;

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

/** 初始化全局全屏按钮与触控虚拟摇杆 */
export function initMobileHud(onViewportRefresh?: () => void): void {
  if (initialized || typeof document === 'undefined') return;
  initialized = true;

  const touch = isTouchDevice();
  document.body.classList.toggle('is-touch', touch);

  // 全屏按钮
  const fsBtn = document.getElementById('fullscreen-btn');
  const fsLabel = document.getElementById('fullscreen-label');
  const updateFsUI = () => {
    const active = isFullscreenActive();
    document.body.classList.toggle('is-fullscreen', active);
    if (fsLabel) fsLabel.textContent = active ? '退出' : '全屏';
    onViewportRefresh?.();
  };
  fsBtn?.addEventListener('click', () => {
    void toggleFullscreen();
  });
  document.addEventListener('fullscreenchange', updateFsUI);
  document.addEventListener('webkitfullscreenchange', updateFsUI);
  updateFsUI();

  // 触控大按钮事件
  document.getElementById('mb-pause')?.addEventListener('click', () => hudHandlers?.onPause());
  document.getElementById('mb-inv')?.addEventListener('click', () => hudHandlers?.onInventory());
  document.getElementById('mb-mute')?.addEventListener('click', () => hudHandlers?.onMute());
  document.getElementById('mb-train')?.addEventListener('click', () => hudHandlers?.onTraining());

  // 常驻固定虚拟摇杆（Pointer Capture，多指不冲突，滑出圆环也不丢追踪）
  const stick = document.getElementById('mobile-joystick');
  const knob = document.getElementById('mj-knob');
  if (!stick || !knob) return;

  let activeId: number | null = null;

  const resetStick = () => {
    activeId = null;
    mobileInput.active = false;
    mobileInput.mx = 0;
    mobileInput.my = 0;
    stick.classList.remove('active');
    knob.style.transform = 'translate(-50%, -50%)';
  };

  const updateStick = (clientX: number, clientY: number) => {
    const rect = stick.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = Math.max(24, rect.width * 0.34);
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const angle = dist > 0.001 ? Math.atan2(dy, dx) : 0;
    const ox = Math.cos(angle) * clamped;
    const oy = Math.sin(angle) * clamped;

    knob.style.transform = `translate(calc(-50% + ${ox.toFixed(1)}px), calc(-50% + ${oy.toFixed(1)}px))`;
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

  stick.addEventListener('pointerdown', (e: PointerEvent) => {
    if (activeId !== null) return;
    e.preventDefault();
    e.stopPropagation();
    activeId = e.pointerId;
    stick.classList.add('active');
    stick.setPointerCapture?.(e.pointerId);
    updateStick(e.clientX, e.clientY);
  });

  stick.addEventListener('pointermove', (e: PointerEvent) => {
    if (e.pointerId !== activeId) return;
    e.preventDefault();
    updateStick(e.clientX, e.clientY);
  });

  const endStick = (e: PointerEvent) => {
    if (e.pointerId !== activeId) return;
    resetStick();
  };
  stick.addEventListener('pointerup', endStick);
  stick.addEventListener('pointercancel', endStick);
  window.addEventListener('blur', resetStick);
}
