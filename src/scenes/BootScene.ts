import * as Phaser from 'phaser';

/**
 * 启动场景：初始化全局切屏保护（visibilitychange）并切换到主菜单
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  public create(): void {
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
