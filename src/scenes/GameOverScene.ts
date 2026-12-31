import * as Phaser from 'phaser';
import type { GameOverData } from '../types/game';
import { sound } from '../utils/audio';
import { applyResponsiveCamera } from '../utils/device';
import { GAME_HEIGHT, GAME_WIDTH, UI_THEME } from '../utils/constants';
import { createIndustrialButton, drawCornerReticle, drawIndustrialPanel, loadBestWave } from '../utils/ui';

/**
 * 游戏结算场景（方案 A：哑光深炭灰底色 + 纯黑锐利战报卡）
 */
export class GameOverScene extends Phaser.Scene {
  private result: GameOverData = { win: false, wave: 1, level: 1, kills: 0, gears: 0, endless: false };

  constructor() {
    super('GameOverScene');
  }

  public init(data?: GameOverData): void {
    if (data) this.result = data;
  }

  public create(): void {
    const onResize = () => applyResponsiveCamera(this);
    onResize();
    this.scale.on('resize', onResize);
    this.events.once('shutdown', () => {
      this.scale.off('resize', onResize);
    });

    const g = this.add.graphics();
    g.fillStyle(UI_THEME.bgDeep, 1);
    g.fillRect(-3000, -3000, 7280, 6720);

    const accent = this.result.win ? UI_THEME.accentGreen : UI_THEME.accentOrange;
    const accentHex = this.result.win ? UI_THEME.accentGreenHex : UI_THEME.accentOrangeHex;

    const px = GAME_WIDTH / 2 - 330;
    const py = 128;
    const pw = 660;
    const ph = 464;
    drawIndustrialPanel(g, px, py, pw, ph, {
      fill: UI_THEME.panel,
      border: UI_THEME.borderStrong,
      accentTop: accent,
      headerHeight: 54
    });
    drawCornerReticle(g, px - 4, py - 4, pw + 8, ph + 8, 0xffffff, 14, 1.5);

    const f = UI_THEME.font;
    this.add.text(GAME_WIDTH / 2, py + 28, this.result.win ? '任务完成' : '撤离结算', {
      fontFamily: f,
      fontSize: '18px',
      fontStyle: 'bold',
      color: accentHex
    }).setOrigin(0.5);

    const title = this.result.win ? '胜利 · 击败奥创丸' : '装甲耗尽';
    this.add.text(GAME_WIDTH / 2, 240, title, {
      fontFamily: f,
      fontSize: '36px',
      fontStyle: 'bold',
      color: UI_THEME.textPrimary
    }).setOrigin(0.5);

    // 4 个纯黑锐利数据格
    const stats = [
      { label: '到达波次', value: `W${this.result.wave}`, color: UI_THEME.accentOrangeHex },
      { label: '角色等级', value: `Lv.${this.result.level}`, color: UI_THEME.accentYellowHex },
      { label: '击杀单位', value: `${this.result.kills}`, color: UI_THEME.accentCyanHex },
      { label: '剩余齿轮', value: `${this.result.gears}`, color: UI_THEME.accentGreenHex }
    ];
    stats.forEach((item, i) => {
      const sx = GAME_WIDTH / 2 - 274 + i * 140;
      const sy = 304;
      drawIndustrialPanel(g, sx, sy, 128, 108, {
        fill: UI_THEME.panelInner,
        border: UI_THEME.border,
        borderWidth: 1
      });
      this.add.text(sx + 64, sy + 30, item.label, {
        fontFamily: f, fontSize: '12px', color: UI_THEME.textSecondary
      }).setOrigin(0.5);
      this.add.text(sx + 64, sy + 70, item.value, {
        fontFamily: f, fontSize: '30px', fontStyle: 'bold', color: item.color
      }).setOrigin(0.5);
    });

    const bestWave = Math.max(this.result.bestWave ?? 0, loadBestWave());
    const recordText = this.result.isNewRecord
      ? `★ 新纪录！历史最高波次：W${bestWave}`
      : `历史最高波次：W${bestWave}`;
    this.add.text(GAME_WIDTH / 2, 444, recordText, {
      fontFamily: f,
      fontSize: '16px',
      fontStyle: 'bold',
      color: this.result.isNewRecord ? UI_THEME.accentYellowHex : UI_THEME.textSecondary
    }).setOrigin(0.5);

    if (this.result.win && !this.result.endless) {
      createIndustrialButton(this, GAME_WIDTH / 2 - 208, 502, 188, 52, '继续无尽模式', 'warning', () => {
        sound.unlock();
        sound.buy();
        this.scene.start('GameScene', {
          endless: true,
          carry: true,
          heroId: this.result.heroId,
          difficulty: this.result.difficulty
        });
      }, { fontSize: 17, depth: 5 });

      createIndustrialButton(this, GAME_WIDTH / 2, 502, 188, 52, '再来一局', 'primary', () => {
        sound.unlock();
        sound.buy();
        this.scene.start('GameScene', { endless: false, heroId: this.result.heroId, difficulty: this.result.difficulty });
      }, { fontSize: 18, depth: 5 });

      createIndustrialButton(this, GAME_WIDTH / 2 + 208, 502, 188, 52, '返回主菜单', 'secondary', () => {
        sound.unlock();
        this.scene.start('MenuScene');
      }, { fontSize: 18, depth: 5 });
    } else {
      createIndustrialButton(this, GAME_WIDTH / 2 - 118, 502, 206, 52, '再来一局', 'primary', () => {
        sound.unlock();
        sound.buy();
        this.scene.start('GameScene', { endless: this.result.endless, heroId: this.result.heroId, difficulty: this.result.difficulty });
      }, { fontSize: 19, depth: 5 });

      createIndustrialButton(this, GAME_WIDTH / 2 + 118, 502, 206, 52, '返回主菜单', 'secondary', () => {
        sound.unlock();
        this.scene.start('MenuScene');
      }, { fontSize: 19, depth: 5 });
    }
  }
}
