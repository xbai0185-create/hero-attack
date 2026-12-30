import * as Phaser from 'phaser';
import { Player } from '../objects/Player';
import type { BossChapterDef, DifficultyId, GameSettings } from '../types/game';
import { sound } from '../utils/audio';
import { applyQualityMode, applyResponsiveCamera, setMobileJoystickEnabled } from '../utils/device';
import { coopNet, generateRoomCode, isValidRoomCode, normalizeRoomCode } from '../utils/network';
import { applyHeroProfile } from '../utils/heroes';
import {
  BOSS_CHAPTERS,
  DEFAULT_SETTINGS,
  DIFFICULTY_POOL,
  GAME_HEIGHT,
  GAME_WIDTH,
  HERO_POOL,
  UI_THEME,
  WEAPON_DEFS
} from '../utils/constants';
import {
  createIndustrialButton,
  drawCornerReticle,
  drawIndustrialGauge,
  drawIndustrialPanel,
  drawUiIcon,
  loadBestWave,
  loadGameSettings,
  resetBestWave,
  saveGameSettings,
  wrapCjkText
} from '../utils/ui';

/**
 * 主菜单场景（方案 A：哑光极暗底色 + 锐利纯黑卡片）
 * 流程：主菜单 -> Boss 章节卡片 -> 20 关关卡选择 -> 5 档难度选择 -> 进入战斗
 */
export class MenuScene extends Phaser.Scene {
  private bgG!: Phaser.GameObjects.Graphics;
  private heroG!: Phaser.GameObjects.Graphics;
  private previewHero!: Player;
  private animT = 0;

  private selectedHeroId = 'tech_genius';
  private showHeroStatsPanel = false;
  private heroSelectPage = 0;
  private selectedDifficulty: DifficultyId = 'baby';
  private endlessMode = false;
  private settings: GameSettings = { ...DEFAULT_SETTINGS };
  private overlayObjects: Phaser.GameObjects.GameObject[] = [];
  private modalObjects: Phaser.GameObjects.GameObject[] = [];
  private joinDomOverlay: HTMLDivElement | null = null;
  private heroNameLabel!: Phaser.GameObjects.Text;
  private heroSubLabel!: Phaser.GameObjects.Text;
  private bestWaveLabel!: Phaser.GameObjects.Text;
  private confirmResetRecord = false;

  constructor() {
    super('MenuScene');
  }

  public create(): void {
    this.settings = loadGameSettings();
    sound.setMuted(this.settings.muted);
    sound.setVolume(this.settings.volume);

    this.bgG = this.add.graphics();
    this.heroG = this.add.graphics().setDepth(5);
    this.previewHero = new Player(410, 344);
    this.previewHero.walkPhase = 0;

    const refreshView = () => {
      applyResponsiveCamera(this);
      this.drawBackground();
    };
    refreshView();
    this.scale.on('resize', refreshView);
    this.events.once('shutdown', () => {
      this.scale.off('resize', refreshView);
      this.removeJoinDomOverlay();
    });

    this.buildMainLayout();
    this.syncMainMenuHeroPreview();
  }

  private syncMainMenuHeroPreview(): void {
    const hero = applyHeroProfile(this.previewHero, this.selectedHeroId);
    if (this.heroNameLabel) {
      this.heroNameLabel.setText(hero.name);
    }
    if (this.heroSubLabel) {
      this.heroSubLabel.setText(`${hero.passiveName}   ·   初始 ${WEAPON_DEFS[hero.startWeapon].name}   ·   生命 ${hero.stats.maxHp}`);
    }
  }

  private drawBackground(): void {
    const vp = applyResponsiveCamera(this);
    const g = this.bgG;
    g.clear();
    g.fillStyle(UI_THEME.bgDeep, 1);
    g.fillRect(vp.viewLeft - 4, vp.viewTop - 4, vp.viewW + 8, vp.viewH + 8);

    // 全屏统一低对比度战术网格（由 Phaser 原生绘制，任意比例无缝铺满）
    const step = 64;
    const gxStart = Math.floor(vp.viewLeft / step) * step;
    const gyStart = Math.floor(vp.viewTop / step) * step;
    g.lineStyle(1, UI_THEME.bgGrid, 0.22);
    for (let x = gxStart; x <= vp.viewRight; x += step) {
      g.lineBetween(x, vp.viewTop, x, vp.viewBottom);
    }
    for (let y = gyStart; y <= vp.viewBottom; y += step) {
      g.lineBetween(vp.viewLeft, y, vp.viewRight, y);
    }

    // 左侧纯黑角色预览框
    drawIndustrialPanel(g, 150, 178, 520, 368, {
      fill: UI_THEME.panelInner,
      border: UI_THEME.border,
      borderWidth: 1
    });
    drawCornerReticle(g, 146, 174, 528, 376, 0xffffff, 14, 1.5);

    // 右侧行动面板
    drawIndustrialPanel(g, 710, 178, 420, 368, {
      fill: UI_THEME.panel,
      border: UI_THEME.border,
      accentTop: UI_THEME.accentOrange
    });
  }

  private buildMainLayout(): void {
    const f = UI_THEME.font;

    // 顶部极简标题
    this.add.text(GAME_WIDTH / 2, 102, '英雄攻击吧！', {
      fontFamily: f, fontSize: '52px', fontStyle: 'bold', color: UI_THEME.accentOrangeHex
    }).setOrigin(0.5);

    const hero = HERO_POOL.find(h => h.id === this.selectedHeroId) ?? HERO_POOL[0];
    this.heroNameLabel = this.add.text(410, 456, hero.name, {
      fontFamily: f, fontSize: '26px', fontStyle: 'bold', color: UI_THEME.textPrimary
    }).setOrigin(0.5);
    this.heroSubLabel = this.add.text(410, 492, '+25% 攻速   ·   +20 可再生护盾   ·   生命 65', {
      fontFamily: f, fontSize: '14px', fontStyle: 'bold', color: UI_THEME.accentGreenHex
    }).setOrigin(0.5);

    // 右侧主按钮
    this.add.text(920, 224, '出战准备', {
      fontFamily: f, fontSize: '16px', fontStyle: 'bold', color: UI_THEME.textSecondary
    }).setOrigin(0.5);

    this.bestWaveLabel = this.add.text(920, 250, '', {
      fontFamily: f,
      fontSize: '13px',
      fontStyle: 'bold',
      color: UI_THEME.textMuted
    }).setOrigin(0.5);
    this.refreshBestWaveLabel();

    createIndustrialButton(this, 834, 294, 160, 54, '单人游戏', 'primary', () => {
      sound.unlock();
      sound.pickup();
      this.openBossSelect();
    }, { fontSize: 20, depth: 8 });

    createIndustrialButton(this, 1006, 294, 160, 54, '多人游戏', 'warning', () => {
      sound.unlock();
      sound.pickup();
      this.openMultiplayerLobby();
    }, { fontSize: 20, depth: 8 });

    createIndustrialButton(this, 920, 360, 332, 46, '训练模式', 'info', () => {
      sound.unlock();
      sound.buy();
      this.scene.start('GameScene', {
        training: true,
        heroId: this.selectedHeroId,
        difficulty: this.selectedDifficulty
      });
    }, { fontSize: 18, depth: 8 });

    createIndustrialButton(this, 920, 418, 332, 46, '角色选择', 'secondary', () => {
      sound.unlock();
      sound.pickup();
      this.openHeroSelect();
    }, { fontSize: 18, depth: 8 });

    createIndustrialButton(this, 920, 476, 332, 46, '系统设置', 'secondary', () => {
      sound.unlock();
      sound.pickup();
      this.openSettings();
    }, { fontSize: 18, depth: 8 });

    // 底部极简提示
    this.add.text(GAME_WIDTH / 2, GAME_HEIGHT - 34, 'WASD / 方向键移动   ·   触屏/鼠标拖动摇杆   ·   B 背包   ·   P 暂停', {
      fontFamily: f, fontSize: '13px', color: UI_THEME.textMuted
    }).setOrigin(0.5);
  }

  /** 创建全屏点击拦截层，防止弹窗/覆盖层背后按钮被误触穿透 */
  private createInputBlocker(depth: number): Phaser.GameObjects.Zone {
    return this.add.zone(GAME_WIDTH / 2, GAME_HEIGHT / 2, 7280, 6720)
      .setOrigin(0.5)
      .setDepth(depth)
      .setInteractive();
  }

  private removeJoinDomOverlay(): void {
    if (this.joinDomOverlay) {
      this.joinDomOverlay.remove();
      this.joinDomOverlay = null;
    }
  }

  private clearModal(): void {
    this.removeJoinDomOverlay();
    for (const o of this.modalObjects) o.destroy();
    this.modalObjects = [];
  }

  private clearOverlay(): void {
    this.clearModal();
    for (const o of this.overlayObjects) o.destroy();
    this.overlayObjects = [];
  }

  private bindCoopEvents(roomCode: string): void {
    coopNet.onStatus = (text) => {
      if (this.scene.isActive() && coopNet.busy) {
        this.openMultiplayerLobby(text, false);
      }
    };
    coopNet.onLobbyUpdate = () => {
      if (this.scene.isActive() && coopNet.role !== 'solo') {
        this.openRoomView(coopNet.roomCode || roomCode, false);
      }
    };
    coopNet.onGameStart = (selectedGame, players, difficulty) => {
      coopNet.onStatus = undefined;
      coopNet.onLobbyUpdate = undefined;
      coopNet.onGameStart = undefined;
      coopNet.onError = undefined;
      this.removeJoinDomOverlay();
      this.scene.start('GameScene', {
        endless: true,
        heroId: this.selectedHeroId,
        coopRole: coopNet.role,
        coopPlayers: players.length,
        selectedGame,
        difficulty: difficulty ?? this.selectedDifficulty
      });
    };
    coopNet.onError = (err) => {
      if (this.scene.isActive()) {
        this.openMultiplayerLobby(err, true);
      }
    };
  }

  /** 多人游戏大厅：先创建或加入房间（PeerJS 免服务器房间号联机） */
  private openMultiplayerLobby(statusMsg?: string, isError = false): void {
    this.clearModal();
    this.heroG.setVisible(false);

    this.modalObjects.push(this.createInputBlocker(44));
    const bg = this.add.graphics().setDepth(45);
    bg.fillStyle(UI_THEME.backdrop, 0.84);
    bg.fillRect(-3000, -3000, 7280, 6720);

    const mx = GAME_WIDTH / 2 - 280;
    const my = 186;
    const mw = 560;
    const mh = 348;
    drawIndustrialPanel(bg, mx, my, mw, mh, {
      fill: UI_THEME.panel,
      border: UI_THEME.borderStrong,
      accentTop: UI_THEME.accentOrange,
      headerHeight: 54
    });
    drawCornerReticle(bg, mx - 4, my - 4, mw + 8, mh + 8, 0xffffff, 12, 1.5);
    this.modalObjects.push(bg);

    const f = UI_THEME.font;
    const title = this.add.text(GAME_WIDTH / 2, my + 27, '多人游戏 · 房间大厅', {
      fontFamily: f, fontSize: '20px', fontStyle: 'bold', color: UI_THEME.accentOrangeHex
    }).setOrigin(0.5).setDepth(47);

    const descColor = isError
      ? '#f87171'
      : statusMsg
        ? UI_THEME.accentYellowHex
        : UI_THEME.textSecondary;
    const desc = this.add.text(
      GAME_WIDTH / 2, my + 98,
      statusMsg ?? '最多 4 人合作 · 房主创建房间分享邀请码，加入后选择「英雄突围」开打',
      { fontFamily: f, fontSize: '13px', color: descColor, align: 'center', wordWrap: { width: 500 } }
    ).setOrigin(0.5).setDepth(47);

    const busy = coopNet.busy;

    const createBtn = createIndustrialButton(
      this, GAME_WIDTH / 2 - 124, my + 186, 224, 92,
      busy ? '正在处理…' : '创建房间\n(生成 6 位邀请码)',
      busy ? 'ghost' : 'warning',
      () => {
        if (coopNet.busy) return;
        sound.unlock();
        sound.buy();
        const code = generateRoomCode();
        this.bindCoopEvents(code);
        this.openMultiplayerLobby(`正在创建房间 ${code}…`, false);
        coopNet.createRoom(code, this.selectedHeroId, this.selectedDifficulty).then((actualCode) => {
          if (this.scene.isActive() && coopNet.role === 'host') {
            this.openRoomView(actualCode, false);
          }
        }).catch(() => {});
      },
      { fontSize: 16, depth: 48 }
    );

    const joinBtn = createIndustrialButton(
      this, GAME_WIDTH / 2 + 124, my + 186, 224, 92,
      busy ? '请稍候…' : '加入房间\n(输入房间邀请码)',
      busy ? 'ghost' : 'info',
      () => {
        if (coopNet.busy) return;
        sound.unlock();
        sound.pickup();
        this.openJoinRoomDialog();
      },
      { fontSize: 15, depth: 48 }
    );

    const backBtn = createIndustrialButton(this, GAME_WIDTH / 2, my + 294, 180, 44, '返回主菜单', 'ghost', () => {
      coopNet.disconnect();
      this.clearModal();
      this.heroG.setVisible(true);
    }, { fontSize: 15, depth: 48 });

    this.modalObjects.push(title, desc, createBtn.container, joinBtn.container, backBtn.container);
  }

  /** 内嵌 DOM 输入弹窗（替代 window.prompt，兼容移动端与 WebView） */
  private openJoinRoomDialog(): void {
    this.removeJoinDomOverlay();
    const wrap = document.createElement('div');
    wrap.style.cssText = [
      'position:fixed',
      'inset:0',
      'z-index:9999',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'background:rgba(9,9,11,0.72)',
      'padding:16px'
    ].join(';');

    const card = document.createElement('div');
    card.style.cssText = [
      'width:min(380px,100%)',
      'background:#18181b',
      'border:1px solid #3f3f46',
      'border-top:3px solid #38bdf8',
      'border-radius:6px',
      'padding:20px',
      'color:#f4f4f5',
      'font-family:system-ui,-apple-system,sans-serif',
      'box-shadow:0 20px 50px rgba(0,0,0,0.55)'
    ].join(';');

    const title = document.createElement('div');
    title.textContent = '加入多人房间';
    title.style.cssText = 'font-size:18px;font-weight:700;margin-bottom:8px;color:#38bdf8;';

    const hint = document.createElement('div');
    hint.textContent = '请输入房主分享的房间邀请码（例如 A8K92P）';
    hint.style.cssText = 'font-size:13px;color:#a1a1aa;margin-bottom:14px;';

    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 8;
    input.placeholder = '输入邀请码';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.style.cssText = [
      'width:100%',
      'box-sizing:border-box',
      'padding:12px 14px',
      'font-size:20px',
      'font-weight:700',
      'letter-spacing:4px',
      'text-transform:uppercase',
      'text-align:center',
      'color:#fde047',
      'background:#09090b',
      'border:1px solid #52525b',
      'border-radius:4px',
      'outline:none'
    ].join(';');

    const errText = document.createElement('div');
    errText.style.cssText = 'min-height:18px;font-size:12px;color:#f87171;margin:8px 0 14px;text-align:center;';

    const btnRow = document.createElement('div');
    btnRow.style.cssText = 'display:flex;gap:10px;';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.textContent = '取消';
    cancelBtn.style.cssText = [
      'flex:1',
      'padding:10px 0',
      'font-size:14px',
      'font-weight:600',
      'color:#e4e4e7',
      'background:#27272a',
      'border:1px solid #3f3f46',
      'border-radius:4px',
      'cursor:pointer'
    ].join(';');

    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.textContent = '加入房间';
    okBtn.style.cssText = [
      'flex:1',
      'padding:10px 0',
      'font-size:14px',
      'font-weight:700',
      'color:#09090b',
      'background:#38bdf8',
      'border:none',
      'border-radius:4px',
      'cursor:pointer'
    ].join(';');

    const submit = () => {
      if (coopNet.busy) return;
      const code = normalizeRoomCode(input.value);
      if (!isValidRoomCode(code)) {
        errText.textContent = '房间号格式不正确，请输入 4–8 位字母或数字';
        input.focus();
        return;
      }
      this.removeJoinDomOverlay();
      this.bindCoopEvents(code);
      this.openMultiplayerLobby(`正在加入房间 ${code}…`, false);
      coopNet.joinRoom(code, undefined, this.selectedHeroId).then(() => {
        if (this.scene.isActive() && coopNet.role === 'guest') {
          this.openRoomView(code, false);
        }
      }).catch(() => {});
    };

    cancelBtn.addEventListener('click', () => {
      this.removeJoinDomOverlay();
    });
    okBtn.addEventListener('click', submit);
    input.addEventListener('input', () => {
      input.value = normalizeRoomCode(input.value);
      errText.textContent = '';
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submit();
      } else if (e.key === 'Escape') {
        this.removeJoinDomOverlay();
      }
    });

    btnRow.append(cancelBtn, okBtn);
    card.append(title, hint, input, errText, btnRow);
    wrap.append(card);
    document.body.append(wrap);
    this.joinDomOverlay = wrap;
    setTimeout(() => input.focus(), 20);
  }

  /** M2 多人合作大厅：显示房间代码、4 人槽位、准备状态与房主开始校验 */
  private openRoomView(roomCode: string, copied = false, noticeMsg?: string): void {
    this.clearModal();
    this.heroG.setVisible(false);

    this.modalObjects.push(this.createInputBlocker(44));
    const bg = this.add.graphics().setDepth(45);
    bg.fillStyle(UI_THEME.backdrop, 0.86);
    bg.fillRect(-3000, -3000, 7280, 6720);

    const mx = GAME_WIDTH / 2 - 350;
    const my = 114;
    const mw = 700;
    const mh = 492;
    drawIndustrialPanel(bg, mx, my, mw, mh, {
      fill: UI_THEME.panel,
      border: UI_THEME.borderStrong,
      accentTop: UI_THEME.accentCyan,
      headerHeight: 54
    });
    drawCornerReticle(bg, mx - 4, my - 4, mw + 8, mh + 8, 0xffffff, 12, 1.5);
    this.modalObjects.push(bg);

    const f = UI_THEME.font;
    const isHost = coopNet.role === 'host';
    const me = coopNet.getMyPlayer();
    const myReady = Boolean(me?.isReady);
    const allReady = coopNet.areAllPlayersReady();
    const diffDef = DIFFICULTY_POOL.find(d => d.id === coopNet.selectedDifficulty) ?? DIFFICULTY_POOL[0];

    const title = this.add.text(mx + 28, my + 27, '多人合作大厅', {
      fontFamily: f, fontSize: '20px', fontStyle: 'bold', color: UI_THEME.accentCyanHex
    }).setOrigin(0, 0.5).setDepth(47);

    const modeBadge = this.add.text(mx + mw - 28, my + 27, `英雄突围  ·  ${diffDef.name}`, {
      fontFamily: f, fontSize: '13px', fontStyle: 'bold', color: UI_THEME.textSecondary
    }).setOrigin(1, 0.5).setDepth(47);

    const codeLabel = this.add.text(GAME_WIDTH / 2 - 72, my + 90, `房间代码：${roomCode}`, {
      fontFamily: f, fontSize: '26px', fontStyle: 'bold', color: UI_THEME.accentYellowHex
    }).setOrigin(0.5).setDepth(47);

    const copyBtn = createIndustrialButton(
      this, GAME_WIDTH / 2 + 128, my + 90, 136, 38,
      copied ? '已复制 ✓' : '复制房间号',
      copied ? 'info' : 'secondary',
      () => {
        sound.unlock();
        sound.pickup();
        navigator.clipboard?.writeText(roomCode).catch(() => {});
        this.openRoomView(roomCode, true, noticeMsg);
      },
      { fontSize: 14, depth: 48 }
    );

    // 4 个固定玩家槽位（玩家 1–4）
    const slotG = this.add.graphics().setDepth(46);
    const slotObjects: Phaser.GameObjects.GameObject[] = [slotG];
    const slotX = mx + 36;
    const slotW = mw - 72;
    const slotH = 54;
    const slotGap = 10;
    const slotStartY = my + 132;

    for (let seat = 1; seat <= 4; seat++) {
      const sy = slotStartY + (seat - 1) * (slotH + slotGap);
      const p = coopNet.players.find(item => item.seat === seat);

      if (p) {
        const isMe = p.id === coopNet.myId;
        slotG.fillStyle(isMe ? 0x1e293b : UI_THEME.panelInner, 0.96);
        slotG.lineStyle(1.5, p.isReady ? 0x4ade80 : UI_THEME.borderStrong, 0.9);
        slotG.fillRect(slotX, sy, slotW, slotH);
        slotG.strokeRect(slotX, sy, slotW, slotH);

        const roleText = p.isHost ? '房主' : '玩家';
        const roleColor = p.isHost ? UI_THEME.accentOrangeHex : UI_THEME.accentCyanHex;
        const heroDef = HERO_POOL.find(h => h.id === p.characterId) ?? HERO_POOL[0];

        const nameTxt = this.add.text(slotX + 20, sy + slotH / 2, `${p.name}${isMe ? '（我）' : ''}`, {
          fontFamily: f, fontSize: '16px', fontStyle: 'bold', color: UI_THEME.textPrimary
        }).setOrigin(0, 0.5).setDepth(47);

        const heroTxt = this.add.text(slotX + 250, sy + slotH / 2, heroDef.name, {
          fontFamily: f, fontSize: '13px', color: UI_THEME.textSecondary
        }).setOrigin(0, 0.5).setDepth(47);

        const roleTxt = this.add.text(slotX + 390, sy + slotH / 2, roleText, {
          fontFamily: f, fontSize: '14px', fontStyle: 'bold', color: roleColor
        }).setOrigin(0.5).setDepth(47);

        const readyTxt = this.add.text(
          slotX + slotW - 24, sy + slotH / 2,
          p.isReady ? '已准备' : '未准备',
          {
            fontFamily: f,
            fontSize: '15px',
            fontStyle: 'bold',
            color: p.isReady ? UI_THEME.accentGreenHex : UI_THEME.accentYellowHex
          }
        ).setOrigin(1, 0.5).setDepth(47);

        slotObjects.push(nameTxt, heroTxt, roleTxt, readyTxt);
      } else {
        slotG.fillStyle(UI_THEME.bgDeep, 0.65);
        slotG.lineStyle(1, UI_THEME.border, 0.5);
        slotG.fillRect(slotX, sy, slotW, slotH);
        slotG.strokeRect(slotX, sy, slotW, slotH);

        const emptyName = this.add.text(slotX + 20, sy + slotH / 2, `玩家 ${seat}`, {
          fontFamily: f, fontSize: '15px', color: UI_THEME.textMuted
        }).setOrigin(0, 0.5).setDepth(47);

        const emptyTag = this.add.text(slotX + slotW - 24, sy + slotH / 2, '空位', {
          fontFamily: f, fontSize: '14px', color: UI_THEME.textMuted
        }).setOrigin(1, 0.5).setDepth(47);

        slotObjects.push(emptyName, emptyTag);
      }
    }

    const statusText = noticeMsg
      ? noticeMsg
      : allReady
        ? (isHost ? `当前人数 ${coopNet.playerCount}/4 · 全员已准备，可以开始游戏！` : `当前人数 ${coopNet.playerCount}/4 · 全员已准备，等待房主开始…`)
        : `当前人数 ${coopNet.playerCount}/4 · 等待所有玩家准备…`;

    const statusColor = noticeMsg
      ? '#f87171'
      : allReady
        ? UI_THEME.accentGreenHex
        : UI_THEME.accentYellowHex;

    const note = this.add.text(GAME_WIDTH / 2, my + 398, statusText, {
      fontFamily: f, fontSize: '13px', fontStyle: 'bold', color: statusColor
    }).setOrigin(0.5).setDepth(47);

    const leaveBtn = createIndustrialButton(
      this, GAME_WIDTH / 2 - 208, my + 448, 172, 46,
      isHost ? '解散房间' : '退出房间',
      'secondary',
      () => {
        sound.unlock();
        coopNet.disconnect();
        this.openMultiplayerLobby();
      },
      { fontSize: 15, depth: 48 }
    );

    const readyBtn = createIndustrialButton(
      this, GAME_WIDTH / 2, my + 448, 196, 46,
      myReady ? '取消准备' : '准备',
      myReady ? 'info' : 'primary',
      () => {
        sound.unlock();
        sound.pickup();
        coopNet.toggleReady();
      },
      { fontSize: 16, depth: 48 }
    );

    const startBtn = createIndustrialButton(
      this, GAME_WIDTH / 2 + 208, my + 448, 172, 46,
      isHost ? '开始游戏 →' : '等待房主开始…',
      isHost && allReady ? 'warning' : 'ghost',
      () => {
        if (!isHost) return;
        if (!coopNet.areAllPlayersReady()) {
          sound.unlock();
          this.openRoomView(roomCode, copied, '还有玩家未准备，无法开始游戏');
          return;
        }
        sound.unlock();
        sound.buy();
        coopNet.startGame(this.selectedDifficulty);
      },
      { fontSize: 15, depth: 48 }
    );

    this.modalObjects.push(
      title, modeBadge, codeLabel, copyBtn.container,
      ...slotObjects,
      note, leaveBtn.container, readyBtn.container, startBtn.container
    );
  }

  /**
   * 1. Boss 章节选择界面（多张 Boss 卡片，每张对应 20 个关卡）
   */
  private openBossSelect(): void {
    this.clearOverlay();
    this.heroG.setVisible(false);

    this.overlayObjects.push(this.createInputBlocker(29));
    const bg = this.add.graphics().setDepth(30);
    bg.fillStyle(UI_THEME.bgDeep, 1);
    bg.fillRect(-3000, -3000, 7280, 6720);
    this.overlayObjects.push(bg);

    const f = UI_THEME.font;

    const title = this.add.text(44, 42, '选择 Boss 章节', {
      fontFamily: f, fontSize: '26px', fontStyle: 'bold', color: UI_THEME.accentOrangeHex
    }).setOrigin(0, 0.5).setDepth(32);
    const sub = this.add.text(44, 72, '每张章节包含 20 个关卡：第 10 关为继承部分能力的小 Boss，第 20 关为最终 Boss', {
      fontFamily: f, fontSize: '13px', color: UI_THEME.textSecondary
    }).setOrigin(0, 0.5).setDepth(32);

    const backBtn = createIndustrialButton(this, GAME_WIDTH - 104, 46, 118, 38, '返回', 'secondary', () => {
      this.clearOverlay();
      this.heroG.setVisible(true);
    }, { fontSize: 14, depth: 34 });
    this.overlayObjects.push(title, sub, backBtn.container);

    const cardW = 282;
    const cardH = 446;
    const gap = 22;
    const startX = (GAME_WIDTH - (cardW * BOSS_CHAPTERS.length + gap * (BOSS_CHAPTERS.length - 1))) / 2;
    const startY = 126;

    BOSS_CHAPTERS.forEach((chap, i) => {
      const x = startX + i * (cardW + gap);
      const y = startY;
      const cx = x + cardW / 2;

      const cardG = this.add.graphics().setDepth(31);
      const iconG = this.add.graphics().setDepth(32);
      const reticleG = this.add.graphics().setDepth(34);

      const drawCard = (hover: boolean) => {
        cardG.clear();
        drawIndustrialPanel(cardG, x, y, cardW, cardH, {
          fill: UI_THEME.panelInner,
          border: hover && chap.unlocked ? 0xffffff : chap.unlocked ? chap.color : UI_THEME.border,
          borderWidth: hover && chap.unlocked ? 2 : 1.5,
          glowColor: chap.unlocked ? chap.color : undefined,
          glowAlpha: hover ? 0.25 : 0.1
        });
        cardG.fillStyle(chap.unlocked ? chap.color : 0x2d3038, 1);
        cardG.fillRect(x, y, cardW, 7);

        reticleG.clear();
        if (hover && chap.unlocked) {
          drawCornerReticle(reticleG, x - 4, y - 4, cardW + 8, cardH + 8, 0xffffff, 13, 2);
        }
      };
      drawCard(false);

      // 独立图标层（防止 hover 重绘 cardG 时清除）
      drawIndustrialPanel(iconG, cx - 44, y + 66, 88, 88, {
        fill: UI_THEME.panel,
        border: chap.unlocked ? chap.color : UI_THEME.border,
        borderWidth: 1.5
      });
      const iconId = chap.id === 'ultron' ? 'repulsor' : chap.id === 'tesla' ? 'arc' : chap.id === 'prism' ? 'drone' : 'shield';
      drawUiIcon(iconG, iconId, cx, y + 110, 48, chap.unlocked ? chap.color : 0x52525b);

      const badge = this.add.text(x + 16, y + 28, chap.subtitle, {
        fontFamily: f, fontSize: '12px', color: UI_THEME.textSecondary
      }).setOrigin(0, 0.5).setDepth(32);
      const status = this.add.text(x + cardW - 16, y + 28, chap.unlocked ? '可挑战' : '敬请期待', {
        fontFamily: f, fontSize: '11px', fontStyle: 'bold',
        color: chap.unlocked ? UI_THEME.accentGreenHex : UI_THEME.textMuted
      }).setOrigin(1, 0.5).setDepth(32);

      const name = this.add.text(cx, y + 186, chap.name, {
        fontFamily: f, fontSize: '23px', fontStyle: 'bold',
        color: chap.unlocked ? UI_THEME.textPrimary : UI_THEME.textMuted
      }).setOrigin(0.5).setDepth(32);

      const tags = this.add.text(cx, y + 216, chap.tags.map(t => `[${t}]`).join('  '), {
        fontFamily: f, fontSize: '12px', color: chap.unlocked ? chap.hexColor : UI_THEME.textMuted
      }).setOrigin(0.5).setDepth(32);

      // 关卡 10 / 20 Boss 预览条
      const midBox = this.add.graphics().setDepth(32);
      drawIndustrialPanel(midBox, x + 16, y + 244, cardW - 32, 42, {
        fill: UI_THEME.panel, border: 0x2a2d35, borderWidth: 1
      });
      const midLeft = this.add.text(x + 26, y + 265, '第 10 波', {
        fontFamily: f, fontSize: '11.5px', color: UI_THEME.textSecondary
      }).setOrigin(0, 0.5).setDepth(33);
      const midTxt = this.add.text(x + cardW - 26, y + 265, `${chap.midBossName} · 小 Boss`, {
        fontFamily: f, fontSize: '11.5px', fontStyle: 'bold',
        color: chap.unlocked ? UI_THEME.accentCyanHex : UI_THEME.textMuted
      }).setOrigin(1, 0.5).setDepth(33);

      drawIndustrialPanel(midBox, x + 16, y + 294, cardW - 32, 42, {
        fill: UI_THEME.panel, border: chap.unlocked ? chap.color : 0x2a2d35, borderWidth: 1
      });
      const finalLeft = this.add.text(x + 26, y + 315, '第 20 波', {
        fontFamily: f, fontSize: '11.5px', color: UI_THEME.textSecondary
      }).setOrigin(0, 0.5).setDepth(33);
      const finalTxt = this.add.text(x + cardW - 26, y + 315, `${chap.finalBossName} · 最终`, {
        fontFamily: f, fontSize: '11.5px', fontStyle: 'bold',
        color: chap.unlocked ? chap.hexColor : UI_THEME.textMuted
      }).setOrigin(1, 0.5).setDepth(33);

      const desc = this.add.text(cx, y + 372, wrapCjkText(chap.desc, cardW - 34, 11.5), {
        fontFamily: f, fontSize: '11.5px', color: UI_THEME.textSecondary,
        align: 'center', lineSpacing: 4
      }).setOrigin(0.5).setDepth(32);

      this.overlayObjects.push(midLeft, finalLeft);

      const enterHint = this.add.text(cx, y + cardH - 28, chap.unlocked ? '进入无尽模式 →' : '暂未开放', {
        fontFamily: f, fontSize: '13px', fontStyle: 'bold',
        color: chap.unlocked ? UI_THEME.accentOrangeHex : UI_THEME.textMuted
      }).setOrigin(0.5).setDepth(32);

      const zone = this.add.zone(cx, y + cardH / 2, cardW, cardH).setDepth(35)
        .setInteractive({ useHandCursor: chap.unlocked });
      zone.on('pointerover', () => {
        if (!chap.unlocked) return;
        drawCard(true);
      });
      zone.on('pointerout', () => drawCard(false));
      zone.on('pointerdown', () => {
        if (!chap.unlocked) return;
        sound.pickup();
        this.openDifficultySelect(chap);
      });

      this.overlayObjects.push(cardG, iconG, reticleG, midBox, badge, status, name, tags, midTxt, finalTxt, desc, enterHint, zone);
    });

    // 底部提示
    const hint = this.add.text(GAME_WIDTH / 2, 636, '全部模式为无尽波次 · 选择 Boss 主题与难度后直接开战', {
      fontFamily: f, fontSize: '13px', color: UI_THEME.textMuted
    }).setOrigin(0.5).setDepth(32);
    this.overlayObjects.push(hint);
  }

  /**
   * 2. 难度选择弹窗（宝宝难度 / 简单 / 普通 / 困难 / 地狱 · 全部为无尽模式）
   */
  private openDifficultySelect(chapter: BossChapterDef): void {
    this.clearModal();

    const f = UI_THEME.font;

    this.modalObjects.push(this.createInputBlocker(49));
    const bg = this.add.graphics().setDepth(50);
    bg.fillStyle(UI_THEME.backdrop, 0.84);
    bg.fillRect(-3000, -3000, 7280, 6720);

    const mx = 96;
    const my = 128;
    const mw = GAME_WIDTH - 192;
    const mh = 468;
    drawIndustrialPanel(bg, mx, my, mw, mh, {
      fill: UI_THEME.panel,
      border: UI_THEME.borderStrong,
      accentTop: UI_THEME.accentOrange,
      headerHeight: 62
    });
    drawCornerReticle(bg, mx - 4, my - 4, mw + 8, mh + 8, 0xffffff, 14, 1.5);
    this.modalObjects.push(bg);

    const title = this.add.text(mx + 28, my + 24, `${chapter.name}  ·  选择难度`, {
      fontFamily: f, fontSize: '22px', fontStyle: 'bold', color: UI_THEME.accentOrangeHex
    }).setOrigin(0, 0.5).setDepth(52);
    const sub = this.add.text(mx + 28, my + 48, `无尽模式  ·  第 10 波：${chapter.midBossName}（小 Boss）  ·  第 20 波：${chapter.finalBossName}（最终 Boss）`, {
      fontFamily: f, fontSize: '12px', color: UI_THEME.textSecondary
    }).setOrigin(0, 0.5).setDepth(52);

    const closeBtn = createIndustrialButton(this, mx + mw - 76, my + 31, 104, 34, '返回', 'secondary', () => {
      this.clearModal();
    }, { fontSize: 13, depth: 54 });
    this.modalObjects.push(title, sub, closeBtn.container);

    // 5 档难度卡片横向排列
    const cw = 192;
    const ch = 266;
    const gap = 16;
    const startX = mx + (mw - (cw * DIFFICULTY_POOL.length + gap * (DIFFICULTY_POOL.length - 1))) / 2;
    const startY = my + 90;

    DIFFICULTY_POOL.forEach((diff, i) => {
      const x = startX + i * (cw + gap);
      const y = startY;
      const cx = x + cw / 2;
      const isSelected = diff.id === this.selectedDifficulty;

      const cardG = this.add.graphics().setDepth(51);
      const reticleG = this.add.graphics().setDepth(54);

      const drawCard = (hover: boolean) => {
        cardG.clear();
        drawIndustrialPanel(cardG, x, y, cw, ch, {
          fill: UI_THEME.panelInner,
          border: isSelected || hover ? diff.borderColor : UI_THEME.border,
          borderWidth: isSelected ? 2.5 : hover ? 2 : 1.5,
          glowColor: isSelected || hover ? diff.borderColor : undefined,
          glowAlpha: isSelected ? 0.25 : 0.14
        });
        cardG.fillStyle(diff.borderColor, isSelected ? 1 : 0.55);
        cardG.fillRect(x, y, cw, 7);

        reticleG.clear();
        if (isSelected || hover) {
          drawCornerReticle(reticleG, x - 3, y - 3, cw + 6, ch + 6, 0xffffff, 11, isSelected ? 2 : 1.5);
        }
      };
      drawCard(false);

      const noteTxt = this.add.text(cx, y + 32, diff.note ? diff.note : (isSelected ? '已选中' : ''), {
        fontFamily: f, fontSize: '11px', fontStyle: 'bold',
        color: isSelected ? UI_THEME.accentYellowHex : diff.colorHex
      }).setOrigin(0.5).setDepth(52);

      const nameTxt = this.add.text(cx, y + 84, diff.name, {
        fontFamily: f, fontSize: '23px', fontStyle: 'bold', color: diff.colorHex
      }).setOrigin(0.5).setDepth(52);

      const descTxt = this.add.text(cx, y + 150, wrapCjkText(diff.desc, cw - 28, 12.5), {
        fontFamily: f, fontSize: '12.5px', color: UI_THEME.textSecondary,
        align: 'center', lineSpacing: 5
      }).setOrigin(0.5).setDepth(52);

      const selTag = this.add.text(cx, y + ch - 30, isSelected ? '● 当前选择' : '点击选择', {
        fontFamily: f, fontSize: '12px', fontStyle: 'bold',
        color: isSelected ? UI_THEME.textPrimary : UI_THEME.textMuted
      }).setOrigin(0.5).setDepth(52);

      const zone = this.add.zone(cx, y + ch / 2, cw, ch).setDepth(55)
        .setInteractive({ useHandCursor: true });
      zone.on('pointerover', () => drawCard(true));
      zone.on('pointerout', () => drawCard(false));
      zone.on('pointerdown', () => {
        this.selectedDifficulty = diff.id;
        sound.pickup();
        this.openDifficultySelect(chapter);
      });

      this.modalObjects.push(cardG, reticleG, noteTxt, nameTxt, descTxt, selTag, zone);
    });

    // 底部确认按钮
    const note = this.add.text(mx + 28, my + mh - 48, '提示：难度数值暂未实装，进入无尽模式后将先使用当前「宝宝难度」原版数值。', {
      fontFamily: f, fontSize: '12px', color: UI_THEME.textMuted
    }).setOrigin(0, 0.5).setDepth(52);

    const startBtn = createIndustrialButton(this, mx + mw - 144, my + mh - 48, 224, 50, '开始无尽 →', 'primary', () => {
      sound.unlock();
      sound.buy();
      this.scene.start('GameScene', {
        endless: true,
        heroId: this.selectedHeroId,
        chapterId: chapter.id,
        difficulty: this.selectedDifficulty
      });
    }, { fontSize: 19, depth: 54 });

    this.modalObjects.push(note, startBtn.container);
  }

  /**
   * 角色选择界面：顶部返回旁显眼数值按钮，左侧英雄展示，右侧宽松玩法讲解，下方角色网格与选择英雄按钮
   */
  private openHeroSelect(): void {
    this.clearOverlay();
    this.heroG.setVisible(false);

    this.overlayObjects.push(this.createInputBlocker(29));
    const g = this.add.graphics().setDepth(30);
    g.fillStyle(UI_THEME.bgDeep, 1);
    g.fillRect(-3000, -3000, 7280, 6720);
    this.overlayObjects.push(g);

    const f = UI_THEME.font;

    // === 顶部栏（严格不重叠） ===
    const title = this.add.text(44, 36, '角色选择', {
      fontFamily: f, fontSize: '26px', fontStyle: 'bold', color: UI_THEME.accentOrangeHex
    }).setOrigin(0, 0.5).setDepth(32);
    const countBadge = this.add.text(172, 36, `共 ${HERO_POOL.length} 位英雄`, {
      fontFamily: f, fontSize: '13px', fontStyle: 'bold', color: UI_THEME.textSecondary
    }).setOrigin(0, 0.5).setDepth(32);

    const toggleLabel = this.showHeroStatsPanel
      ? '◀ 返回玩法说明'
      : '查看基础数值与武装';
    const toggleBtn = createIndustrialButton(
      this, 992, 36, 236, 38, toggleLabel, 'warning',
      () => {
        sound.unlock();
        sound.pickup();
        this.showHeroStatsPanel = !this.showHeroStatsPanel;
        this.openHeroSelect();
      },
      { fontSize: 14, selected: this.showHeroStatsPanel, depth: 34 }
    );

    const backBtn = createIndustrialButton(this, 1180, 36, 112, 38, '返回', 'secondary', () => {
      this.clearOverlay();
      this.heroG.setVisible(true);
    }, { fontSize: 14, depth: 34 });
    this.overlayObjects.push(title, countBadge, toggleBtn.container, backBtn.container);

    const activeHero = HERO_POOL.find(h => h.id === this.selectedHeroId) ?? HERO_POOL[0];
    const accentColor = Phaser.Display.Color.HexStringToColor(activeHero.accentHex).color;

    // === 上方双栏（y = 72..488, h = 416） ===
    const topY = 72;
    const topH = 416;

    // 左栏：紧凑英雄展示卡片（x = 44..364, w = 320）
    const leftX = 44;
    const leftW = 320;
    drawIndustrialPanel(g, leftX, topY, leftW, topH, {
      fill: UI_THEME.panelInner,
      border: UI_THEME.borderStrong,
      accentTop: accentColor
    });
    const avatarBoxW = 200;
    const avatarBoxH = 200;
    const avatarBoxX = leftX + (leftW - avatarBoxW) / 2;
    const avatarBoxY = topY + 32;
    drawIndustrialPanel(g, avatarBoxX, avatarBoxY, avatarBoxW, avatarBoxH, {
      fill: UI_THEME.panel,
      border: accentColor,
      borderWidth: 2
    });
    drawCornerReticle(g, avatarBoxX - 4, avatarBoxY - 4, avatarBoxW + 8, avatarBoxH + 8, 0xffffff, 12, 1.5);
    const miniHero = new Player(avatarBoxX + avatarBoxW / 2, avatarBoxY + avatarBoxH / 2 + 8);
    applyHeroProfile(miniHero, activeHero.id);
    miniHero.draw(g, 0);

    const hName = this.add.text(leftX + leftW / 2, topY + 258, activeHero.name, {
      fontFamily: f, fontSize: '26px', fontStyle: 'bold', color: UI_THEME.textPrimary
    }).setOrigin(0.5, 0).setDepth(32);
    const hSub = this.add.text(leftX + leftW / 2, topY + 298, wrapCjkText(activeHero.subtitle, leftW - 36, 13), {
      fontFamily: f, fontSize: '13px', color: activeHero.accentHex, align: 'center', lineSpacing: 4
    }).setOrigin(0.5, 0).setDepth(32);
    const hTags = this.add.text(leftX + leftW / 2, topY + 344, activeHero.tags.map(t => `[${t}]`).join('  '), {
      fontFamily: f, fontSize: '13px', color: UI_THEME.textSecondary
    }).setOrigin(0.5, 0).setDepth(32);
    const startWepName = WEAPON_DEFS[activeHero.startWeapon]?.name ?? activeHero.startWeapon;
    const hWep = this.add.text(leftX + leftW / 2, topY + 378, `初始武装：${startWepName} I阶`, {
      fontFamily: f, fontSize: '12px', fontStyle: 'bold', color: UI_THEME.accentYellowHex
    }).setOrigin(0.5, 0).setDepth(32);
    this.overlayObjects.push(hName, hSub, hTags, hWep);

    // 右栏（x = 384..1236, w = 852）：玩法说明 与 基础数值 双模式切换，彻底杜绝浮层遮挡
    const rightX = 384;
    const rightW = 852;
    drawIndustrialPanel(g, rightX, topY, rightW, topH, {
      fill: UI_THEME.panelInner,
      border: UI_THEME.borderStrong,
      accentTop: this.showHeroStatsPanel ? UI_THEME.accentCyan : UI_THEME.accentOrange
    });

    const contentX = rightX + 30;
    const contentW = rightW - 60;

    if (!this.showHeroStatsPanel) {
      const headerTitle = this.add.text(contentX, topY + 20, '玩法机制与构筑说明', {
        fontFamily: f, fontSize: '16px', fontStyle: 'bold', color: UI_THEME.accentOrangeHex
      }).setDepth(32);
      g.lineStyle(1, UI_THEME.border, 1);
      g.lineBetween(contentX, topY + 48, rightX + rightW - 30, topY + 48);
      this.overlayObjects.push(headerTitle);

      let nextY = topY + 62;
      const pTitle = this.add.text(contentX, nextY, `✦ 被动 · ${activeHero.passiveName}`, {
        fontFamily: f, fontSize: '15px', fontStyle: 'bold', color: UI_THEME.accentGreenHex
      }).setDepth(32);
      const pDesc = this.add.text(contentX, nextY + 22, wrapCjkText(activeHero.passiveDesc, contentW, 13), {
        fontFamily: f, fontSize: '13px', color: UI_THEME.textPrimary, lineSpacing: 4
      }).setDepth(32);
      this.overlayObjects.push(pTitle, pDesc);
      nextY = pDesc.y + pDesc.height + 14;

      if (activeHero.activeSkillName && activeHero.activeSkillDesc) {
        const aTitle = this.add.text(contentX, nextY, `◈ 主动技 · ${activeHero.activeSkillName}`, {
          fontFamily: f, fontSize: '15px', fontStyle: 'bold', color: UI_THEME.accentCyanHex
        }).setDepth(32);
        const aDesc = this.add.text(contentX, nextY + 22, wrapCjkText(activeHero.activeSkillDesc, contentW, 13), {
          fontFamily: f, fontSize: '13px', color: UI_THEME.textPrimary, lineSpacing: 4
        }).setDepth(32);
        this.overlayObjects.push(aTitle, aDesc);
        nextY = aDesc.y + aDesc.height + 14;
      }

      const wTitle = this.add.text(contentX, nextY, `⚠ 弱点代价 · ${activeHero.weaknessName}`, {
        fontFamily: f, fontSize: '15px', fontStyle: 'bold', color: UI_THEME.accentRedHex
      }).setDepth(32);
      const wDesc = this.add.text(contentX, nextY + 22, wrapCjkText(activeHero.weaknessDesc, contentW, 13), {
        fontFamily: f, fontSize: '13px', color: UI_THEME.textSecondary, lineSpacing: 4
      }).setDepth(32);
      this.overlayObjects.push(wTitle, wDesc);

      // 底部独立信息条（固定分区，绝不与上方文字堆叠）
      const footerY = topY + topH - 72;
      g.lineStyle(1, UI_THEME.border, 1);
      g.lineBetween(contentX, footerY, rightX + rightW - 30, footerY);
      const bHint = this.add.text(contentX, footerY + 12, `推荐构筑：${activeHero.buildHint}`, {
        fontFamily: f, fontSize: '13px', fontStyle: 'bold', color: UI_THEME.accentOrangeHex
      }).setDepth(32);
      this.overlayObjects.push(bHint);
      if (activeHero.coreUpgrades && activeHero.coreUpgrades.length > 0) {
        const upTxt = activeHero.coreUpgrades.map(u => `${u.name}`).join('  →  ');
        const uLine = this.add.text(contentX, footerY + 38, `专属进阶：${upTxt}`, {
          fontFamily: f, fontSize: '12px', fontStyle: 'bold', color: UI_THEME.accentYellowHex
        }).setDepth(32);
        this.overlayObjects.push(uLine);
      }
    } else {
      // 切换模式：双栏清晰数值表（无任何遮挡）
      const headerTitle = this.add.text(contentX, topY + 20, '基础数值与初始武装', {
        fontFamily: f, fontSize: '16px', fontStyle: 'bold', color: UI_THEME.accentCyanHex
      }).setDepth(32);
      g.lineStyle(1, UI_THEME.border, 1);
      g.lineBetween(contentX, topY + 48, rightX + rightW - 30, topY + 48);
      this.overlayObjects.push(headerTitle);

      const s = activeHero.stats;
      const statRows: Array<[string, string, string]> = [
        ['最大生命值', `${s.maxHp}`, UI_THEME.accentRedHex],
        ['初始护盾', `${s.maxShield}`, UI_THEME.accentCyanHex],
        ['基础移速', `${s.baseSpeed}`, UI_THEME.textPrimary],
        ['基础伤害', `${s.dmgPct >= 0 ? '+' : ''}${s.dmgPct}%`, s.dmgPct < 0 ? UI_THEME.accentRedHex : UI_THEME.accentGreenHex],
        ['攻击速度', `${s.atkSpd >= 0 ? '+' : ''}${s.atkSpd}%`, UI_THEME.accentGreenHex],
        ['暴击率', `${s.crit}%`, UI_THEME.accentYellowHex],
        ['护甲', `${s.armor >= 0 ? '+' : ''}${s.armor}`, s.armor < 0 ? UI_THEME.accentRedHex : UI_THEME.textPrimary],
        ['闪避率', `${s.dodge}%`, UI_THEME.accentCyanHex],
        ['拾取范围', `${s.pickup}`, UI_THEME.textPrimary],
        ['收获 / 幸运', `${s.harvesting} / ${s.luck}`, UI_THEME.accentYellowHex],
        ['武器射程修正', `${(s.weaponRangePct ?? 0) >= 0 ? '+' : ''}${s.weaponRangePct ?? 0}%`, (s.weaponRangePct ?? 0) < 0 ? UI_THEME.accentRedHex : UI_THEME.textSecondary],
        ['近战伤害修正', `${(s.meleeDmgPct ?? 0) >= 0 ? '+' : ''}${s.meleeDmgPct ?? 0}%`, (s.meleeDmgPct ?? 0) < 0 ? UI_THEME.accentRedHex : UI_THEME.textSecondary]
      ];
      const colW = (contentW - 40) / 2;
      statRows.forEach(([k, v, c], idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const rx = contentX + col * (colW + 40);
        const ry = topY + 68 + row * 48;
        const kt = this.add.text(rx, ry, k, { fontFamily: f, fontSize: '14px', color: UI_THEME.textSecondary }).setDepth(32);
        const vt = this.add.text(rx + colW, ry, v, { fontFamily: f, fontSize: '15px', fontStyle: 'bold', color: c }).setOrigin(1, 0).setDepth(32);
        g.lineStyle(1, 0x1c1e24, 1);
        g.lineBetween(rx, ry + 26, rx + colW, ry + 26);
        this.overlayObjects.push(kt, vt);
      });

      const footerY = topY + topH - 58;
      g.lineStyle(1, UI_THEME.border, 1);
      g.lineBetween(contentX, footerY, rightX + rightW - 30, footerY);
      const bestTxt = this.add.text(contentX, footerY + 18, `历史最高波次：${loadBestWave() || '暂无记录'}`, {
        fontFamily: f, fontSize: '13px', fontStyle: 'bold', color: UI_THEME.accentYellowHex
      }).setDepth(32);
      const wepTxt = this.add.text(rightX + rightW - 30, footerY + 18, `初始武装：${startWepName} I阶`, {
        fontFamily: f, fontSize: '13px', fontStyle: 'bold', color: activeHero.accentHex
      }).setOrigin(1, 0).setDepth(32);
      this.overlayObjects.push(bestTxt, wepTxt);
    }

    // === 下方区域：左侧 2×5 横向角色卡片网格（x = 44..928） / 右侧独立确认区（x = 952..1236） ===
    const rowLabel = this.add.text(44, 504, '可用角色（点击切换）', {
      fontFamily: f, fontSize: '13px', fontStyle: 'bold', color: UI_THEME.textSecondary
    }).setDepth(32);
    this.overlayObjects.push(rowLabel);

    const cols = 5;
    const rows = 2;
    const pageSize = cols * rows;
    const totalPages = Math.max(1, Math.ceil(HERO_POOL.length / pageSize));
    if (this.heroSelectPage >= totalPages) this.heroSelectPage = totalPages - 1;
    if (this.heroSelectPage < 0) this.heroSelectPage = 0;

    // 超过 1 页时在「可用角色」行右侧自动显示翻页控制（不挤压卡片）
    if (totalPages > 1) {
      const prevBtn = createIndustrialButton(this, 768, 512, 42, 26, '‹', 'secondary', () => {
        if (this.heroSelectPage <= 0) return;
        this.heroSelectPage -= 1;
        sound.buy();
        this.openHeroSelect();
      }, { fontSize: 16, depth: 34 });
      const pageTxt = this.add.text(828, 512, `${this.heroSelectPage + 1} / ${totalPages}`, {
        fontFamily: f, fontSize: '13px', fontStyle: 'bold', color: UI_THEME.textPrimary
      }).setOrigin(0.5).setDepth(32);
      const nextBtn = createIndustrialButton(this, 888, 512, 42, 26, '›', 'secondary', () => {
        if (this.heroSelectPage >= totalPages - 1) return;
        this.heroSelectPage += 1;
        sound.buy();
        this.openHeroSelect();
      }, { fontSize: 16, depth: 34 });
      this.overlayObjects.push(prevBtn.container, pageTxt, nextBtn.container);
    }

    const cardW = 168;
    const cardH = 72;
    const gapX = 11;
    const gapY = 14;
    const gridStartY = 532;
    const pageHeroes = HERO_POOL.slice(this.heroSelectPage * pageSize, (this.heroSelectPage + 1) * pageSize);

    for (let i = 0; i < pageHeroes.length; i++) {
      const hero = pageHeroes[i];
      const col = i % cols;
      const row = Math.floor(i / cols);
      const tx = 44 + col * (cardW + gapX);
      const ty = gridStartY + row * (cardH + gapY);
      const isSelected = hero.id === this.selectedHeroId;

      drawIndustrialPanel(g, tx, ty, cardW, cardH, {
        fill: isSelected ? 0x1c202a : UI_THEME.panelInner,
        border: isSelected ? UI_THEME.accentOrange : hero.unlocked ? UI_THEME.borderStrong : 0x1e2026,
        borderWidth: isSelected ? 2 : 1
      });
      if (isSelected) {
        drawCornerReticle(g, tx - 2, ty - 2, cardW + 4, cardH + 4, 0xffffff, 9, 1.5);
      }

      // 左侧迷你豆子头像
      const tileG = this.add.graphics().setDepth(32);
      const tileHero = new Player(tx + 34, ty + cardH / 2);
      applyHeroProfile(tileHero, hero.id);
      tileHero.facing = 1;
      tileHero.stats.shield = 0;
      const scale = 0.56;
      tileG.setScale(scale);
      tileHero.x = (tx + 34) / scale;
      tileHero.y = (ty + cardH / 2 + 2) / scale;
      tileHero.draw(tileG, 0.4);
      this.overlayObjects.push(tileG);

      // 右侧名称与首标签（横向舒展，绝不挤在一起）
      const nm = this.add.text(tx + 64, ty + 20, hero.name, {
        fontFamily: f, fontSize: '14px', fontStyle: 'bold',
        color: isSelected ? UI_THEME.accentOrangeHex : hero.unlocked ? UI_THEME.textPrimary : UI_THEME.textMuted
      }).setOrigin(0, 0.5).setDepth(32);
      const tag = this.add.text(tx + 64, ty + 46, hero.tags.slice(0, 2).join(' · '), {
        fontFamily: f, fontSize: '11px', color: isSelected ? hero.accentHex : UI_THEME.textSecondary
      }).setOrigin(0, 0.5).setDepth(32);

      const z = this.add.zone(tx + cardW / 2, ty + cardH / 2, cardW, cardH)
        .setDepth(33)
        .setInteractive({ useHandCursor: hero.unlocked });
      z.on('pointerdown', () => {
        if (!hero.unlocked) return;
        this.selectedHeroId = hero.id;
        this.syncMainMenuHeroPreview();
        sound.buy();
        this.openHeroSelect();
      });
      this.overlayObjects.push(nm, tag, z);
    }

    // 右下角独立确认面板（x = 952..1236，与网格留 24px 纯净间距）
    const confirmBoxX = 952;
    const confirmBoxW = 284;
    drawIndustrialPanel(g, confirmBoxX, gridStartY, confirmBoxW, cardH * 2 + gapY, {
      fill: UI_THEME.panelInner,
      border: UI_THEME.borderStrong,
      accentTop: accentColor
    });
    const selLabel = this.add.text(confirmBoxX + confirmBoxW / 2, gridStartY + 26, '当前已选角色', {
      fontFamily: f, fontSize: '12px', color: UI_THEME.textSecondary
    }).setOrigin(0.5).setDepth(32);
    const selName = this.add.text(confirmBoxX + confirmBoxW / 2, gridStartY + 52, activeHero.name, {
      fontFamily: f, fontSize: '18px', fontStyle: 'bold', color: activeHero.accentHex
    }).setOrigin(0.5).setDepth(32);
    const confirmBtn = createIndustrialButton(this, confirmBoxX + confirmBoxW / 2, gridStartY + 114, 240, 52, '选择英雄', 'primary', () => {
      sound.unlock();
      sound.pickup();
      this.syncMainMenuHeroPreview();
      this.clearOverlay();
      this.heroG.setVisible(true);
    }, { fontSize: 18, depth: 34 });
    this.overlayObjects.push(selLabel, selName, confirmBtn.container);
  }

  private refreshBestWaveLabel(): void {
    const bestWave = loadBestWave();
    this.bestWaveLabel.setText(bestWave > 0 ? `历史最高波次：W${bestWave}` : '历史最高波次：暂无记录');
    this.bestWaveLabel.setColor(bestWave > 0 ? UI_THEME.accentYellowHex : UI_THEME.textMuted);
  }

  /** 设置界面 */
  private openSettings(): void {
    this.clearOverlay();
    this.heroG.setVisible(false);

    this.overlayObjects.push(this.createInputBlocker(29));
    const g = this.add.graphics().setDepth(30);
    g.fillStyle(UI_THEME.backdrop, 0.86);
    g.fillRect(-3000, -3000, 7280, 6720);
    const px = 330;
    const py = 92;
    const pw = 620;
    const ph = 536;
    drawIndustrialPanel(g, px, py, pw, ph, {
      fill: UI_THEME.panel,
      border: UI_THEME.borderStrong,
      accentTop: UI_THEME.accentOrange,
      headerHeight: 52
    });
    drawCornerReticle(g, px - 4, py - 4, pw + 8, ph + 8, 0xffffff, 12, 1.5);
    this.overlayObjects.push(g);

    const title = this.add.text(360, 118, '系统设置', {
      fontFamily: UI_THEME.font, fontSize: '20px', fontStyle: 'bold', color: UI_THEME.accentOrangeHex
    }).setOrigin(0, 0.5).setDepth(32);
    this.overlayObjects.push(title);

    // 音效开关
    const muteLabel = this.add.text(370, 172, '全局音效', {
      fontFamily: UI_THEME.font, fontSize: '16px', fontStyle: 'bold', color: UI_THEME.textPrimary
    }).setOrigin(0, 0.5).setDepth(32);
    const muteBtn = createIndustrialButton(
      this, 810, 172, 160, 40,
      this.settings.muted ? '已静音' : '已开启',
      this.settings.muted ? 'ghost' : 'info',
      () => {
        this.settings.muted = !this.settings.muted;
        sound.setMuted(this.settings.muted);
        saveGameSettings(this.settings);
        if (!this.settings.muted) { sound.unlock(); sound.pickup(); }
        this.openSettings();
      },
      { fontSize: 15, selected: !this.settings.muted, depth: 34 }
    );
    this.overlayObjects.push(muteLabel, muteBtn.container);

    // 音量调节
    const volLabel = this.add.text(370, 234, `主音量  ${Math.round(this.settings.volume * 100)}%`, {
      fontFamily: UI_THEME.font, fontSize: '16px', fontStyle: 'bold', color: UI_THEME.accentCyanHex
    }).setOrigin(0, 0.5).setDepth(32);
    const barG = this.add.graphics().setDepth(31);
    drawIndustrialGauge(barG, 550, 226, 220, 16, this.settings.volume, UI_THEME.accentCyan);
    const volMinus = createIndustrialButton(this, 810, 234, 54, 34, '-10', 'secondary', () => {
      this.settings.volume = Math.max(0, Math.round((this.settings.volume - 0.1) * 10) / 10);
      sound.setVolume(this.settings.volume);
      saveGameSettings(this.settings);
      sound.unlock(); sound.pickup();
      this.openSettings();
    }, { fontSize: 13, depth: 34 });
    const volPlus = createIndustrialButton(this, 874, 234, 54, 34, '+10', 'secondary', () => {
      this.settings.volume = Math.min(1, Math.round((this.settings.volume + 0.1) * 10) / 10);
      sound.setVolume(this.settings.volume);
      saveGameSettings(this.settings);
      sound.unlock(); sound.pickup();
      this.openSettings();
    }, { fontSize: 13, depth: 34 });
    this.overlayObjects.push(volLabel, barG, volMinus.container, volPlus.container);

    // 震动倍率
    const shLabel = this.add.text(370, 296, `震动倍率  ${Math.round(this.settings.shakeScale * 100)}%`, {
      fontFamily: UI_THEME.font, fontSize: '16px', fontStyle: 'bold', color: UI_THEME.accentOrangeHex
    }).setOrigin(0, 0.5).setDepth(32);
    const shBarG = this.add.graphics().setDepth(31);
    drawIndustrialGauge(shBarG, 550, 288, 220, 16, this.settings.shakeScale / 2, UI_THEME.accentOrange);
    const shMinus = createIndustrialButton(this, 810, 296, 54, 34, '-25', 'secondary', () => {
      this.settings.shakeScale = Math.max(0, Math.round((this.settings.shakeScale - 0.25) * 100) / 100);
      saveGameSettings(this.settings);
      this.openSettings();
    }, { fontSize: 13, depth: 34 });
    const shPlus = createIndustrialButton(this, 874, 296, 54, 34, '+25', 'secondary', () => {
      this.settings.shakeScale = Math.min(2, Math.round((this.settings.shakeScale + 0.25) * 100) / 100);
      saveGameSettings(this.settings);
      this.openSettings();
    }, { fontSize: 13, depth: 34 });
    this.overlayObjects.push(shLabel, shBarG, shMinus.container, shPlus.container);

    // 高画质模式（默认关闭）
    const hqLabel = this.add.text(370, 358, '高画质模式', {
      fontFamily: UI_THEME.font, fontSize: '16px', fontStyle: 'bold', color: UI_THEME.textPrimary
    }).setOrigin(0, 0.5).setDepth(32);
    const hqHint = this.add.text(550, 358, '手机上限 1.5× / PC 上限 2×', {
      fontFamily: UI_THEME.font, fontSize: '12px', color: UI_THEME.textMuted
    }).setOrigin(0, 0.5).setDepth(32);
    const hqBtn = createIndustrialButton(
      this, 810, 358, 160, 40,
      this.settings.highQuality ? '已开启' : '已关闭',
      this.settings.highQuality ? 'info' : 'ghost',
      () => {
        this.settings.highQuality = !this.settings.highQuality;
        saveGameSettings(this.settings);
        applyQualityMode(this.game, this.settings.highQuality);
        sound.unlock(); sound.pickup();
        this.openSettings();
      },
      { fontSize: 15, selected: this.settings.highQuality, depth: 34 }
    );
    this.overlayObjects.push(hqLabel, hqHint, hqBtn.container);

    // 虚拟摇杆显示开关（开启：左半屏浮动摇杆；关闭：以角色为中心点移动）
    const joyLabel = this.add.text(370, 420, '虚拟摇杆', {
      fontFamily: UI_THEME.font, fontSize: '16px', fontStyle: 'bold', color: UI_THEME.textPrimary
    }).setOrigin(0, 0.5).setDepth(32);
    const joyHint = this.add.text(550, 420, '开:左半屏浮动 / 关:角色中心移动', {
      fontFamily: UI_THEME.font, fontSize: '12px', color: UI_THEME.textMuted
    }).setOrigin(0, 0.5).setDepth(32);
    const joyBtn = createIndustrialButton(
      this, 810, 420, 160, 40,
      this.settings.showJoystick ? '已显示' : '已隐藏',
      this.settings.showJoystick ? 'info' : 'ghost',
      () => {
        this.settings.showJoystick = !this.settings.showJoystick;
        saveGameSettings(this.settings);
        setMobileJoystickEnabled(this.settings.showJoystick);
        sound.unlock(); sound.pickup();
        this.openSettings();
      },
      { fontSize: 15, selected: this.settings.showJoystick, depth: 34 }
    );
    this.overlayObjects.push(joyLabel, joyHint, joyBtn.container);

    // 最高波次存档重置（二次确认防误触）
    const bestWave = loadBestWave();
    const recLabel = this.add.text(
      370, 482,
      bestWave > 0 ? `最高波次  W${bestWave}` : '最高波次  暂无记录',
      {
        fontFamily: UI_THEME.font,
        fontSize: '16px',
        fontStyle: 'bold',
        color: bestWave > 0 ? UI_THEME.accentYellowHex : UI_THEME.textMuted
      }
    ).setOrigin(0, 0.5).setDepth(32);
    const recBtn = createIndustrialButton(
      this, 810, 482, 160, 40,
      bestWave <= 0 ? '暂无记录' : (this.confirmResetRecord ? '确认清空？' : '重置纪录'),
      bestWave <= 0 ? 'ghost' : (this.confirmResetRecord ? 'danger' : 'secondary'),
      () => {
        if (bestWave <= 0) return;
        if (!this.confirmResetRecord) {
          this.confirmResetRecord = true;
          sound.unlock(); sound.pickup();
          this.openSettings();
          return;
        }
        resetBestWave();
        this.confirmResetRecord = false;
        this.refreshBestWaveLabel();
        sound.unlock(); sound.hurt();
        this.openSettings();
      },
      { fontSize: 15, depth: 34 }
    );
    this.overlayObjects.push(recLabel, recBtn.container);

    const resetBtn = createIndustrialButton(this, 520, 566, 180, 44, '恢复默认', 'ghost', () => {
      this.settings = { ...DEFAULT_SETTINGS };
      sound.setMuted(this.settings.muted);
      sound.setVolume(this.settings.volume);
      saveGameSettings(this.settings);
      applyQualityMode(this.game, this.settings.highQuality);
      setMobileJoystickEnabled(this.settings.showJoystick);
      this.confirmResetRecord = false;
      this.openSettings();
    }, { fontSize: 15, depth: 34 });

    const doneBtn = createIndustrialButton(this, 760, 566, 180, 44, '保存并返回', 'primary', () => {
      this.confirmResetRecord = false;
      this.clearOverlay();
      this.heroG.setVisible(true);
    }, { fontSize: 15, depth: 34 });
    this.overlayObjects.push(resetBtn.container, doneBtn.container);
  }

  public update(_time: number, delta: number): void {
    const dt = Math.min(0.05, delta / 1000);
    this.animT += dt;
    this.previewHero.walkPhase = this.animT * 5;
    this.heroG.clear();
    this.previewHero.draw(this.heroG, this.animT);
  }
}
