/**
 * 全设备输入与环境适配工具（触控检测 + HTML5 Gamepad 标准手柄映射）
 */

export interface MoveVector {
  mx: number;
  my: number;
}

const GAMEPAD_DEADZONE = 0.18;
let prevStartPressed = false;

/** 判断当前设备是否主要为触控设备 */
export function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(pointer: coarse)').matches ||
    navigator.maxTouchPoints > 0 ||
    'ontouchstart' in window
  );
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

    // 兼容标准映射十字键（buttons 12~15: Up/Down/Left/Right）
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
