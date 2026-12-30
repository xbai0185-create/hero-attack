import * as Phaser from 'phaser';
import { bakeGameTextures } from '../utils/bakedTextures';

/**
 * 启动场景：初始化全局切屏保护（visibilitychange）、预烘 2× 高频贴图并切换到主菜单
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  public create(): void {
    // 预烘 6 种普通小怪本体、常规子弹、掉落物及基础粒子点（2× 超采样贴图）
    bakeGameTextures(this);

    // 防止切屏回来时累积异常大的 delta 时间
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.game.loop.sleep();
      } else {
        this.game.loop.wake();
      }
    });

    this.scene.start('MenuScene');
  }
}
