import * as Phaser from 'phaser';
import { BootScene } from './scenes/BootScene';
import { GameOverScene } from './scenes/GameOverScene';
import { GameScene } from './scenes/GameScene';
import { MenuScene } from './scenes/MenuScene';
import { applyQualityMode, enableCrispText, initMobileHud, setMobileJoystickEnabled } from './utils/device';
import { loadGameSettings } from './utils/ui';

// 全局开启 2× 超采样清晰文字（不影响画布 1× 流畅性能）
enableCrispText();

/**
 * 引擎初始化与全局配置（Phaser 4.3 · 真全屏 RESIZE + 可选高画质模式）
 */
const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game-container',
  width: '100%',
  height: '100%',
  backgroundColor: '#111214',
  render: {
    antialias: true,
    antialiasGL: true,
    sdfShapes: true,
    roundPixels: false
  },
  input: {
    activePointers: 3
  },
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.NO_CENTER,
    expandParent: true
  },
  scene: [BootScene, MenuScene, GameScene, GameOverScene]
};

const game = new Phaser.Game(config);

// 监听移动端地址栏显隐、横竖屏切换与窗口缩放，按当前画质设定实时刷新真全屏画布
const refreshScale = () => {
  window.setTimeout(() => {
    const s = loadGameSettings();
    applyQualityMode(game, s.highQuality);
  }, 60);
};
game.events.once('ready', () => {
  const s = loadGameSettings();
  applyQualityMode(game, s.highQuality);
});
window.addEventListener('orientationchange', refreshScale);
window.addEventListener('resize', refreshScale);
window.visualViewport?.addEventListener('resize', refreshScale);

// 初始化触控设备专属大按钮 HUD 并同步摇杆显示设置
initMobileHud();
setMobileJoystickEnabled(loadGameSettings().showJoystick);
