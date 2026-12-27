import * as Phaser from 'phaser';
import { BootScene } from './scenes/BootScene';
import { GameOverScene } from './scenes/GameOverScene';
import { GameScene } from './scenes/GameScene';
import { MenuScene } from './scenes/MenuScene';
import { GAME_HEIGHT, GAME_WIDTH } from './utils/constants';

/**
 * 引擎初始化与全局配置（Phaser 4 wildcard import + 全设备自适应缩放与多点触控）
 */
const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game-container',
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  backgroundColor: '#0e141e',
  input: {
    activePointers: 3
  },
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    expandParent: true,
    min: {
      width: 320,
      height: 180
    }
  },
  scene: [BootScene, MenuScene, GameScene, GameOverScene]
};

const game = new Phaser.Game(config);

// 监听移动端地址栏显隐与横竖屏切换，及时刷新画布尺寸
const refreshScale = () => {
  window.setTimeout(() => {
    game.scale.refresh();
  }, 60);
};
window.addEventListener('orientationchange', refreshScale);
window.visualViewport?.addEventListener('resize', refreshScale);

// 竖屏提示遮罩：允许用户一键关闭并继续竖屏游玩
const rotateOverlay = document.getElementById('rotate-overlay');
const rotateDismiss = document.getElementById('rotate-dismiss');
rotateDismiss?.addEventListener('click', () => {
  rotateOverlay?.classList.add('dismissed');
  refreshScale();
});
