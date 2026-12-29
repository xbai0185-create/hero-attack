import * as Phaser from 'phaser';
import {
  Enemy,
  type BossEmpRing,
  type BossLaser,
  type BossMissile,
  type BossPylon,
  type EnemyBullet
} from '../objects/Enemy';
import { EnergyBeacon, Pickup } from '../objects/Pickup';
import { Player } from '../objects/Player';
import { WeaponSystem } from '../objects/WeaponSystem';
import type {
  BossTier,
  DifficultyDef,
  ElementType,
  EnemyKind,
  EquippedWeapon,
  GameOverData,
  GameSettings,
  ItemDetailPayload,
  ModuleId,
  PlayerStats,
  ShopOffer,
  StatDelta,
  WeaponId,
  WeaponTier
} from '../types/game';
import { sound } from '../utils/audio';
import {
  getActiveSynergiesForWeapon,
  getEquipBlockReason,
  getModuleCompatibilityText,
  getModuleSalvageValue,
  getModuleShopPrice,
  getRandomModuleId,
  getSynergyPreview,
  hasModule,
  isModuleCompatibleWithWeapon,
  MAX_MODULE_SLOTS,
  MODULE_DEFS
} from '../utils/modules';
import { applyHeroProfile, ELEMENT_META, ELEMENT_ORDER, HERO_PASSIVE_CONFIG } from '../utils/heroes';
import {
  applyQualityMode,
  applyResponsiveCamera,
  bindHudBridge,
  isGamepadPausePressed,
  isTouchDevice,
  mobileInput,
  readGamepadMove,
  type SceneViewport,
  setMobileJoystickEnabled,
  syncHudState,
  unbindHudBridge
} from '../utils/device';
import {
  clamp,
  DEFAULT_SETTINGS,
  DEV_DEFAULT,
  DIFFICULTY_POOL,
  FEEL_CONFIG,
  GAME_HEIGHT,
  GAME_WIDTH,
  getDifficultyDef,
  getHardEnemyCap,
  getWaveDuration,
  getWaveSpawnConfig,
  HERO_POOL,
  INITIAL_PLAYER_STATS,
  LEVELUP_POOL,
  MAX_DT,
  MAX_ENEMIES_HARD_CAP,
  MAX_WAVE,
  MAX_WEAPON_TIER,
  MAX_WEAPONS,
  PHASE1_CONFIG,
  SHAKE_DEFAULT,
  TAG_INFO,
  TIER_COLORS,
  TIER_HEX,
  TIER_LABELS,
  TIER_MULT,
  TIER_NAMES,
  UI_THEME,
  WEAPON_DEFS,
  WORLD_POISON_RADIUS,
  WORLD_SAFE_HALF_H,
  WORLD_SAFE_HALF_W,
  WORLD_WARN_BAND
} from '../utils/constants';
import {
  createIndustrialButton,
  drawCornerReticle,
  drawIndustrialGauge,
  drawIndustrialPanel,
  drawModuleIcon,
  drawUiIcon,
  drawUpgradeIcon,
  type IndustrialButton,
  loadBestWave,
  loadGameSettings,
  resetBestWave,
  saveBestWave,
  saveGameSettings,
  wrapCjkText
} from '../utils/ui';
import {
  BATTLE_EVENT_CONFIG,
  BATTLE_EVENT_DEFS,
  getBattleEventModifiers,
  isBossWaveNumber,
  pickNextEventId,
  type ActiveBattleEvent,
  type BattleEventId
} from '../utils/events';
import { coopNet, type CoopRole, type NetLevelUpPick, type NetMessage, type NetSfxKind, type NetSnapshotEvent, type NetSnapshotFloatText, type NetStatePacket } from '../utils/network';

interface RemotePlayerState {
  id: string;
  name: string;
  seat: number;
  characterId: string;
  x: number;
  y: number;
  facing: 1 | -1;
  walkPhase: number;
  hurtFlash: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  xp: number;
  nextXp: number;
  level: number;
  gears: number;
  kills: number;
  stats: PlayerStats;
  weaponSys: WeaponSystem;
  pendingLevelUps: number;
  levelUpPicks: NetLevelUpPick[];
  levelUpRerollCost: number;
  shopOffers: Array<ShopOffer | null>;
  rerollCount: number;
  rerollCost: number;
  shopReady: boolean;
  processedReqIds: Set<string>;
  pickedUpgrades: Array<{ name: string; desc: string; tier: WeaponTier }>;
  downed: boolean;
  reviveProgress: number;
  reviveCount: number;
  mx: number;
  my: number;
  hurtCd: number;
  color: number;
}

interface FloatText {
  obj: Phaser.GameObjects.Text;
  wx: number;
  wy: number;
  life: number;
  maxLife: number;
}

interface KillRing {
  x: number;
  y: number;
  rStart: number;
  rEnd: number;
  life: number;
  maxLife: number;
  color: number;
  lineW: number;
  alpha: number;
}

type ModalMode = 'playing' | 'paused' | 'levelup' | 'shop' | 'inventory' | 'settings' | 'training';

/**
 * 核心战斗场景（16:9 横屏 · 无限地图 + 软边界指数怪潮 + 暗色工业科幻 UI）
 */
export class GameScene extends Phaser.Scene {
  private bgG!: Phaser.GameObjects.Graphics;
  private worldG!: Phaser.GameObjects.Graphics;
  private uiG!: Phaser.GameObjects.Graphics;
  private joystickG!: Phaser.GameObjects.Graphics;

  private hpText!: Phaser.GameObjects.Text;
  private shText!: Phaser.GameObjects.Text;
  private lvText!: Phaser.GameObjects.Text;
  private waveText!: Phaser.GameObjects.Text;
  private timerText!: Phaser.GameObjects.Text;
  private gearText!: Phaser.GameObjects.Text;
  private edisHudText!: Phaser.GameObjects.Text;
  private lastRightTapAt = 0;
  private rightTouch: { active: boolean; id: number; sx: number; sy: number } = { active: false, id: -1, sx: 0, sy: 0 };
  private boundaryWarnText!: Phaser.GameObjects.Text;
  private bossHudTitle!: Phaser.GameObjects.Text;
  private bossHudStatus!: Phaser.GameObjects.Text;
  private muteBtn?: IndustrialButton;

  private player!: Player;
  private weaponSys!: WeaponSystem;
  private enemies: Enemy[] = [];
  private enemyBullets: EnemyBullet[] = [];
  private bossMissiles: BossMissile[] = [];
  private bossLasers: BossLaser[] = [];
  private bossEmpRings: BossEmpRing[] = [];
  private bossPylons: BossPylon[] = [];
  private empSlowTimer = 0;
  private pickups: Pickup[] = [];
  private beacons: EnergyBeacon[] = [];
  private floatTexts: FloatText[] = [];
  private killRings: KillRing[] = [];
  private shielderScanCd = 0;
  private collisionGrid = new Map<number, number[]>();
  private gridQueryBuf: number[] = [];
  private readonly collisionCellSize = 64;
  private maxEnemyRadius = 48;
  private killBlastWindowTimer = 0;
  private killBlastCountInWindow = 0;
  private eliteModuleDropsThisWave = 0;
  private frameFloatTextCount = 0;
  private camX = -GAME_WIDTH / 2;
  private camY = -GAME_HEIGHT / 2;
  private pickedUpgrades: Array<{ name: string; desc: string; tier: WeaponTier }> = [];

  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd!: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
  };

  private drag: { active: boolean; pointerId: number | null; startX: number; startY: number; dx: number; dy: number } = {
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    dx: 0,
    dy: 0
  };
  private touchFollow: { active: boolean; pointerId: number | null; sx: number; sy: number } = {
    active: false,
    pointerId: null,
    sx: 0,
    sy: 0
  };
  private isTouch = isTouchDevice();
  private viewport: SceneViewport = {
    zoom: 1,
    viewLeft: 0,
    viewTop: 0,
    viewRight: GAME_WIDTH,
    viewBottom: GAME_HEIGHT,
    viewW: GAME_WIDTH,
    viewH: GAME_HEIGHT
  };

  private settings: GameSettings = { ...DEFAULT_SETTINGS };
  private shakeConfig = { ...SHAKE_DEFAULT };
  private devConfig = { ...DEV_DEFAULT };

  private mode: ModalMode = 'playing';
  private returnMode: ModalMode = 'playing';
  private endless = false;
  private training = false;
  private coopRole: CoopRole = 'solo';
  private coopPlayerCount = 1;
  private remotePlayers: RemotePlayerState[] = [];
  private enemyTargets = new WeakMap<Enemy, { targetId: string; lockTimer: number; threats: Map<string, number> }>();
  private coopAvatarCache = new Map<string, Player>();
  private guestWeaponDrawSys = new WeaponSystem();
  private guestEnemyCache = new Map<string, Enemy>();
  private readonly emptyHitSet = new Set<object>();
  private guestPickupGear = new Pickup('gear', 0, 0, 1, 0);
  private guestPickupHeal = new Pickup('heal', 0, 0, 1, 0);
  private guestBeaconDraw = new EnergyBeacon(0, 0);
  private localDowned = false;
  private localReviveProgress = 0;
  private localReviveCount = 0;
  private netSyncTimer = 0;
  private netSeq = 0;
  private guestLastSeq = -1;
  private guestTargetX = 0;
  private guestTargetY = 0;
  private guestHasTarget = false;
  private guestState: NetStatePacket | null = null;
  private guestStatusText: Phaser.GameObjects.Text | null = null;
  private guestShopReady = false;
  private guestReqSeq = 0;
  private guestPrepRenderedKey = '';
  private lastGuestMx = 0;
  private lastGuestMy = 0;
  private lastFrameDt = 0.016;
  private guestStateRecvTime = 0;
  private guestAlarmPlaying = false;
  private coopPendingFloats: NetSnapshotFloatText[] = [];
  private coopPendingSfx: Array<{ k: NetSfxKind; x?: number; y?: number; targetId?: string }> = [];
  private shopAutoTimer = 0;
  private shopTimerText: Phaser.GameObjects.Text | null = null;
  private trainHeroId = 'tech_genius';
  private trainWave = 10;
  private trainTier: WeaponTier = 1;
  private trainWepFilter: 'all' | 'current_hero' | 'common' | 'exclusive' = 'all';
  private trainWepPage = 0;
  private runBestRecord = false;
  private confirmResetRecord = false;
  private wave = 1;
  private waveTime = 20;
  private gears = 12;
  private xp = 0;
  private nextXp = 20;
  private level = 1;
  private pendingLevelUps = 0;
  private killsTotal = 0;

  private spawnTimer = 0.4;
  private beaconTimer = 3.5;
  private alarmSoundCd = 0;
  private localPoisonTick = 0;
  private remotePoisonTicks = new Map<string, number>();
  // Phase 3: 随机战场事件状态
  private activeBattleEvent: ActiveBattleEvent | null = null;
  private battleEventDelayTimer = -1;
  private battleEventCountRun = 0;
  private lastBattleEventId: BattleEventId | null = null;
  private lastBattleEventWave = -99;
  private eventBannerBox: Phaser.GameObjects.Graphics | null = null;
  private eventBannerTitle: Phaser.GameObjects.Text | null = null;
  private eventBannerSub: Phaser.GameObjects.Text | null = null;
  private shake = 0;
  private hitStopTimer = 0;
  private hitStopCooldown = 0;
  private animT = 0;

  private shopOffers: Array<ShopOffer | null> = [null, null, null, null];
  private rerollCost = 4;
  private rerollCount = 0;
  private levelUpPicks: Array<{ name: string; desc: string; tier: WeaponTier; stats: import('../types/game').StatDelta }> = [];
  private levelUpRerollCost = 2;
  private levelUpReturnTo: 'playing' | 'shop' = 'playing';
  private shopFromLevelUp = false;
  private difficulty: DifficultyDef = DIFFICULTY_POOL[0];

  private modalObjects: Phaser.GameObjects.GameObject[] = [];
  private detailObjects: Phaser.GameObjects.GameObject[] = [];
  private weaponActionObjects: Phaser.GameObjects.GameObject[] = [];
  private waveTimerBgG!: Phaser.GameObjects.Graphics;
  private sectorLabel!: Phaser.GameObjects.Text;

  constructor() {
    super('GameScene');
  }

  public init(data?: {
    endless?: boolean;
    training?: boolean;
    heroId?: string;
    carry?: boolean;
    chapterId?: string;
    stage?: number;
    difficulty?: string;
    coopRole?: CoopRole;
    coopPlayers?: number;
  }): void {
    this.training = Boolean(data?.training);
    this.coopRole = this.training ? 'solo' : (data?.coopRole ?? 'solo');
    this.coopPlayerCount = Math.max(1, data?.coopPlayers ?? (this.coopRole !== 'solo' ? coopNet.playerCount : 1));
    this.endless = this.training ? false : Boolean(data?.endless);
    this.trainHeroId = data?.heroId ?? 'tech_genius';
    this.difficulty = getDifficultyDef(data?.difficulty);
    this.shopFromLevelUp = false;
    this.localDowned = false;
    this.localReviveProgress = 0;
    this.localReviveCount = 0;
    this.guestState = null;
    this.netSeq = 0;
    this.guestLastSeq = -1;
    this.guestHasTarget = false;
    this.guestStatusText = null;
    this.guestShopReady = false;
    this.guestReqSeq = 0;
    this.guestPrepRenderedKey = '';
    this.remotePlayers = [];
    this.enemyTargets = new WeakMap();
    this.coopAvatarCache.clear();
    this.guestEnemyCache.clear();
    if (this.coopRole === 'host') {
      const palette = [0x0ea5e9, 0x10b981, 0x8b5cf6];
      let idx = 0;
      for (const p of coopNet.players) {
        if (p.isHost) continue;
        const rws = new WeaponSystem();
        rws.reset();
        this.remotePlayers.push({
          id: p.id,
          name: p.name,
          seat: p.seat ?? (idx + 2),
          characterId: p.characterId ?? 'tech_genius',
          x: (idx + 1) * 58,
          y: 0,
          facing: 1,
          walkPhase: 0,
          hurtFlash: 0,
          hp: INITIAL_PLAYER_STATS.maxHp,
          maxHp: INITIAL_PLAYER_STATS.maxHp,
          shield: INITIAL_PLAYER_STATS.maxShield,
          maxShield: INITIAL_PLAYER_STATS.maxShield,
          xp: 0,
          nextXp: 20,
          level: 1,
          gears: 12,
          kills: 0,
          stats: { ...INITIAL_PLAYER_STATS },
          weaponSys: rws,
          pendingLevelUps: 0,
          levelUpPicks: [],
          levelUpRerollCost: 2,
          shopOffers: [null, null, null, null],
          rerollCount: 0,
          rerollCost: 3,
          shopReady: false,
          processedReqIds: new Set<string>(),
          pickedUpgrades: [],
          downed: false,
          reviveProgress: 0,
          reviveCount: 0,
          mx: 0,
          my: 0,
          hurtCd: 0,
          color: palette[idx % palette.length]
        });
        idx += 1;
      }
    }
    if (!data?.carry) {
      this.wave = this.training ? 1 : 1;
      this.gears = this.training ? 99999 : 12;
      this.xp = 0;
      this.nextXp = 20;
      this.level = 1;
      this.pendingLevelUps = 0;
      this.killsTotal = 0;
      this.runBestRecord = false;
      this.pickedUpgrades = [];
      this.shopOffers = [null, null, null, null];
    } else if (this.endless && this.wave <= MAX_WAVE) {
      this.wave = MAX_WAVE + 1;
    }
  }

  public create(): void {
    this.settings = loadGameSettings();
    this.applySettings();

    const refreshViewport = () => {
      this.viewport = applyResponsiveCamera(this);
    };
    refreshViewport();
    this.scale.on('resize', refreshViewport);
    this.events.once('shutdown', () => {
      this.scale.off('resize', refreshViewport);
    });

    this.bgG = this.add.graphics();
    this.sectorLabel = this.add.text(0, 0, 'SEC-01 // CORE', {
      fontFamily: UI_THEME.font,
      fontSize: '20px',
      fontStyle: 'bold',
      color: '#d4d4d8',
      letterSpacing: 4
    }).setOrigin(0.5).setAlpha(0.38);
    this.worldG = this.add.graphics();
    this.uiG = this.add.graphics().setDepth(20);
    this.joystickG = this.add.graphics().setDepth(25);

    this.player = new Player();
    const initialHero = applyHeroProfile(this.player, this.trainHeroId);
    this.weaponSys = new WeaponSystem();
    this.weaponSys.reset(initialHero.startWeapon);

    if (this.coopRole === 'host') {
      coopNet.onMessage = (msg, senderId) => {
        this.handleHostCoopMessage(msg, senderId);
      };
    } else if (this.coopRole === 'guest') {
      const gst = this.add.text(GAME_WIDTH / 2, 108, '', {
        fontFamily: UI_THEME.font,
        fontSize: '15px',
        fontStyle: 'bold',
        color: UI_THEME.accentYellowHex,
        stroke: '#09090b',
        strokeThickness: 3
      }).setOrigin(0.5).setDepth(35);
      this.guestStatusText = gst;

      coopNet.onError = () => {
        coopNet.onError = undefined;
        coopNet.onMessage = undefined;
        coopNet.disconnect(false);
        if (this.scene.isActive()) {
          this.scene.start('MenuScene');
        }
      };

      coopNet.onMessage = (msg) => {
        if (msg.type === 'state') {
          // 丢弃乱序到达的旧快照
          if (typeof msg.seq === 'number') {
            if (msg.seq <= this.guestLastSeq) return;
            this.guestLastSeq = msg.seq;
          }
          this.guestState = msg;
          this.guestStateRecvTime = performance.now();
          this.wave = msg.wave;
          this.waveTime = msg.waveTime;
          this.killsTotal = msg.kills;
          const me = msg.players.find(p => p.id === coopNet.myId);
          if (me) {
            this.gears = me.gears ?? msg.gears;
            this.xp = me.xp ?? msg.xp;
            this.nextXp = me.nextXp ?? msg.nextXp;
            this.level = me.level ?? msg.level;
            if (me.stats) {
              this.player.stats = { ...me.stats };
            }
            this.player.stats.hp = me.hp;
            this.player.stats.maxHp = me.maxHp;
            this.player.stats.shield = me.shield;
            this.player.stats.maxShield = me.maxShield;
            if (typeof me.pendingLevelUps === 'number') {
              this.pendingLevelUps = me.pendingLevelUps;
            }
            if (Array.isArray(me.levelUpPicks)) {
              this.levelUpPicks = me.levelUpPicks;
            }
            if (typeof me.levelUpRerollCost === 'number') {
              this.levelUpRerollCost = me.levelUpRerollCost;
            }
            if (Array.isArray(me.shopOffers)) {
              this.shopOffers = me.shopOffers;
            }
            if (typeof me.rerollCost === 'number') {
              this.rerollCost = me.rerollCost;
            }
            if (typeof me.shopReady === 'boolean') {
              this.guestShopReady = me.shopReady;
            }
            if (Array.isArray(me.weapons)) {
              this.weaponSys.equipped = me.weapons.map(w => ({
                defId: w.defId as WeaponId,
                tier: w.tier as WeaponTier,
                cd: 0,
                angle: w.angle,
                kick: w.kick,
                x: w.x,
                y: w.y,
                modules: w.modules ? [...w.modules] : []
              }));
            }
            if (Array.isArray(me.moduleInventory)) {
              this.weaponSys.moduleInventory = [...me.moduleInventory];
            }
            if (!this.guestHasTarget) {
              this.player.x = me.x;
              this.player.y = me.y;
              this.guestHasTarget = true;
            }
            this.guestTargetX = me.x;
            this.guestTargetY = me.y;
            this.localDowned = me.downed;
            this.localReviveProgress = me.reviveProgress;
          }

          // 客机播放房主同步过来的伤害飘字、音效与轻微震屏反馈（限制单包飘字数防止 W8+ WebGL 纹理卡顿）
          if (Array.isArray(msg.floats) && this.mode === 'playing') {
            let spawned = 0;
            for (const ft of msg.floats) {
              if (!ft.p) continue;
              if (spawned >= 4) break;
              this.spawnText(ft.x, ft.y, ft.t, ft.c, ft.s ?? 14, true);
              spawned += 1;
            }
            for (const ft of msg.floats) {
              if (ft.p) continue;
              if (spawned >= 4) break;
              this.spawnText(ft.x, ft.y, ft.t, ft.c, ft.s ?? 14, false);
              spawned += 1;
            }
          }
          if (Array.isArray(msg.sfx) && this.mode === 'playing') {
            for (const ev of msg.sfx) {
              switch (ev.k) {
                case 'hit': sound.hit(); this.addShake(this.shakeConfig.hit * 0.6); break;
                case 'crit': sound.crit(); this.addShake(this.shakeConfig.crit * 0.75); break;
                case 'boom': sound.boom(); this.addShake(this.shakeConfig.boom * 0.8); break;
                case 'laser': sound.laser(); break;
                case 'zap': sound.zap(); break;
                case 'missile': sound.missile(); break;
                case 'hurt': sound.hurt(); this.addShake(this.shakeConfig.hurt * 0.85); break;
                case 'shield': sound.shield(); break;
                case 'pickup': sound.pickup(); break;
                case 'waveEnd': sound.waveEnd(); break;
              }
            }
          }

          const inPrep = msg.hostMode === 'shop' || msg.hostMode === 'levelup';
          if (inPrep && me) {
            const wantMode: ModalMode = (this.pendingLevelUps > 0 && this.levelUpPicks.length > 0) ? 'levelup' : 'shop';
            const prepKey = JSON.stringify({
              m: wantMode,
              g: this.gears,
              plu: this.pendingLevelUps,
              lur: this.levelUpRerollCost,
              lup: this.levelUpPicks.map(p => `${p.name}:${p.tier}`),
              rc: this.rerollCost,
              sr: this.guestShopReady,
              so: this.shopOffers.map(o => o ? `${o.kind}:${o.defId ?? o.moduleId ?? ''}:${o.tier ?? 0}:${o.price}:${o.bought ? 1 : 0}:${o.locked ? 1 : 0}` : 'null'),
              eq: this.weaponSys.equipped.map(w => `${w.defId}:${w.tier}:${(w.modules ?? []).join(',')}`),
              mi: this.weaponSys.moduleInventory.join(',')
            });
            if (this.mode === 'inventory' && (this.returnMode === 'shop' || this.returnMode === 'levelup')) {
              // 客机在整备阶段查看背包时，不强制踢回商店；记录最新键供返回后同步
              this.guestPrepRenderedKey = prepKey;
            } else if (this.mode !== wantMode || this.guestPrepRenderedKey !== prepKey) {
              this.guestPrepRenderedKey = prepKey;
              this.mode = wantMode;
              if (wantMode === 'levelup') {
                this.renderLevelUp();
              } else {
                this.renderShop();
              }
            }
            if (this.guestStatusText?.active) {
              const sec = Math.max(0, Math.ceil(msg.shopTimer ?? 0));
              this.guestStatusText.setText(sec > 0 ? `整备阶段 · ${sec}s 后继续` : '整备阶段…');
            }
          } else {
            if (
              this.mode === 'shop' ||
              this.mode === 'levelup' ||
              (this.mode === 'inventory' && (this.returnMode === 'shop' || this.returnMode === 'levelup'))
            ) {
              this.clearModal();
              this.mode = 'playing';
              this.guestPrepRenderedKey = '';
            }
            if (this.guestStatusText?.active) {
              if (msg.hostMode === 'paused') {
                this.guestStatusText.setText('房主已暂停');
              } else if (this.localDowned) {
                const pct = Math.round(clamp(this.localReviveProgress, 0, 1) * 100);
                this.guestStatusText.setText(pct > 0 ? `正在救援中… ${pct}%` : '已倒地 · 等待队友进圈救援');
              } else {
                this.guestStatusText.setText('');
              }
            }
          }
        } else if (msg.type === 'gameover') {
          coopNet.onError = undefined;
          coopNet.onMessage = undefined;
          coopNet.disconnect(false);
          this.scene.start('GameOverScene', {
            win: msg.win,
            wave: msg.wave,
            level: msg.level,
            kills: msg.kills,
            gears: msg.gears,
            endless: this.endless,
            difficulty: this.difficulty.id
          });
        }
      };
    }

    this.camX = this.player.x - GAME_WIDTH / 2;
    this.camY = this.player.y - GAME_HEIGHT / 2;
    this.drawInfiniteBackground(this.camX, this.camY);
    this.createHud();
    this.setupInput();
    // 客机端完全依赖房主快照，不再在本地生成幽灵怪物与掉落物
    if (this.coopRole !== 'guest') {
      this.startWave(this.wave);
    } else {
      this.mode = 'playing';
      this.enemies = [];
      this.pickups = [];
      this.beacons = [];
    }
  }

  private applySettings(): void {
    sound.setMuted(this.settings.muted);
    sound.setVolume(this.settings.volume);
    this.shakeConfig.shakeMultiplier = SHAKE_DEFAULT.shakeMultiplier * this.settings.shakeScale;
  }

  private drawInfiniteBackground(viewX: number, viewY: number): void {
    const vp = this.viewport;
    const vl = vp.viewLeft - 6;
    const vt = vp.viewTop - 6;
    const vr = vp.viewRight + 6;
    const vb = vp.viewBottom + 6;
    const vw = vr - vl;
    const vh = vb - vt;

    const g = this.bgG;
    g.clear();
    g.fillStyle(UI_THEME.bgArena, 1);
    g.fillRect(vl, vt, vw, vh);

    // 无限滚动网格（真实铺满任意屏幕比例）
    const step = 80;
    const firstGridX = Math.floor((viewX + vl) / step) * step - viewX;
    const firstGridY = Math.floor((viewY + vt) / step) * step - viewY;
    g.lineStyle(1, UI_THEME.bgGrid, 0.28);
    for (let x = firstGridX; x <= vr; x += step) {
      g.lineBetween(x, vt, x, vb);
    }
    for (let y = firstGridY; y <= vb; y += step) {
      g.lineBetween(vl, y, vr, y);
    }

    // 低对比度确定性工业地标（按 320x320 大格世界坐标哈希，铺满真实可见区域）
    const macro = 320;
    const minTx = Math.floor((viewX + vl) / macro);
    const maxTx = Math.floor((viewX + vr) / macro);
    const minTy = Math.floor((viewY + vt) / macro);
    const maxTy = Math.floor((viewY + vb) / macro);
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        if (Math.abs(tx) <= 1 && Math.abs(ty) <= 1) {
          const cxTile = tx * macro + macro * 0.5;
          const cyTile = ty * macro + macro * 0.5;
          if (Math.hypot(cxTile, cyTile) < 340) continue;
        }
        let h = Math.imul(tx, 374761393) ^ Math.imul(ty, 668265263);
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        h = (h ^ (h >>> 16)) >>> 0;
        const kind = h % 5;
        const ox = tx * macro - viewX;
        const oy = ty * macro - viewY;
        const rx = ox + ((h >>> 4) % 90) + 18;
        const ry = oy + ((h >>> 11) % 90) + 18;

        if (kind === 0) {
          // 地板装甲板 + DRG:S 风格四角瞄准括号
          const pw = 136;
          const ph = 102;
          g.fillStyle(0x0a0b0e, 0.55);
          g.fillRect(rx, ry, pw, ph);
          g.lineStyle(1.5, 0x525866, 0.52);
          g.strokeRect(rx, ry, pw, ph);
          g.fillStyle(UI_THEME.accentOrange, 0.38);
          g.fillRect(rx + 6, ry + 6, 22, 4);
          g.lineStyle(2.5, 0x8a92a6, 0.62);
          const l = 15;
          g.lineBetween(rx, ry + l, rx, ry);
          g.lineBetween(rx, ry, rx + l, ry);
          g.lineBetween(rx + pw - l, ry, rx + pw, ry);
          g.lineBetween(rx + pw, ry, rx + pw, ry + l);
          g.lineBetween(rx, ry + ph - l, rx, ry + ph);
          g.lineBetween(rx, ry + ph, rx + l, ry + ph);
          g.lineBetween(rx + pw - l, ry + ph, rx + pw, ry + ph);
          g.lineBetween(rx + pw, ry + ph - l, rx + pw, ry + ph);
        } else if (kind === 1) {
          // 十字校准准星
          const cx = ox + macro * 0.5;
          const cy = oy + macro * 0.5;
          g.lineStyle(2, 0x71788a, 0.52);
          g.lineBetween(cx - 32, cy, cx + 32, cy);
          g.lineBetween(cx, cy - 32, cx, cy + 32);
          g.lineStyle(1.5, 0x5c6373, 0.42);
          g.strokeCircle(cx, cy, 42);
          g.fillStyle(UI_THEME.accentOrange, 0.45);
          g.fillRect(cx - 4, cy - 4, 8, 8);
        } else if (kind === 2) {
          // 能源导管折线 + 节点
          const px = ox + 42;
          const py = oy + 110 + ((h >>> 16) % 70);
          g.lineStyle(3, 0x4b5363, 0.62);
          g.beginPath();
          g.moveTo(px, py);
          g.lineTo(px + 96, py);
          g.lineTo(px + 132, py + 36);
          g.lineTo(px + 226, py + 36);
          g.strokePath();
          g.lineStyle(1, 0x7d8596, 0.4);
          g.beginPath();
          g.moveTo(px, py);
          g.lineTo(px + 96, py);
          g.lineTo(px + 132, py + 36);
          g.lineTo(px + 226, py + 36);
          g.strokePath();
          g.fillStyle(0x94a3b8, 0.55);
          g.fillRect(px - 6, py - 6, 12, 12);
          g.fillRect(px + 220, py + 30, 12, 12);
          g.fillStyle(UI_THEME.accentOrange, 0.42);
          g.fillRect(px - 2, py - 2, 4, 4);
          g.fillRect(px + 224, py + 34, 4, 4);
        } else if (kind === 3) {
          // 工业警示条纹
          const sx = ox + 62;
          const sy = oy + 136;
          g.fillStyle(0x0b0d10, 0.48);
          g.fillRect(sx, sy, 156, 22);
          g.lineStyle(1.5, 0x636a7a, 0.5);
          g.strokeRect(sx, sy, 156, 22);
          g.fillStyle(UI_THEME.accentOrange, 0.3);
          for (let k = 0; k < 6; k++) {
            const bx = sx + 8 + k * 24;
            g.fillRect(bx, sy + 4, 14, 14);
          }
        } else {
          // 散热格栅凹槽
          const gx = ox + 88;
          const gy = oy + 92;
          g.fillStyle(0x07080a, 0.6);
          g.fillRect(gx, gy, 124, 74);
          g.lineStyle(1.5, 0x4f5666, 0.52);
          g.strokeRect(gx, gy, 124, 74);
          g.fillStyle(0x3b414f, 0.62);
          for (let s = 0; s < 4; s++) {
            g.fillRect(gx + 10, gy + 11 + s * 14, 104, 7);
          }
        }
      }
    }

    // 安全区中心停机坪 / 反应堆底座地标（世界坐标 0,0）
    const centerX = -viewX;
    const centerY = -viewY;
    if (centerX > vl - 320 && centerX < vr + 320 && centerY > vt - 320 && centerY < vb + 320) {
      g.fillStyle(0x0b0d10, 0.55);
      g.fillCircle(centerX, centerY, 210);
      g.lineStyle(3, 0x646b7d, 0.55);
      g.strokeCircle(centerX, centerY, 210);
      g.lineStyle(2, UI_THEME.accentOrange, 0.42);
      g.strokeCircle(centerX, centerY, 152);
      g.lineStyle(1.5, 0x71788a, 0.45);
      g.strokeCircle(centerX, centerY, 72);

      g.lineStyle(3, UI_THEME.accentOrange, 0.5);
      g.lineBetween(centerX - 246, centerY, centerX - 180, centerY);
      g.lineBetween(centerX + 180, centerY, centerX + 246, centerY);
      g.lineBetween(centerX, centerY - 246, centerX, centerY - 180);
      g.lineBetween(centerX, centerY + 180, centerX, centerY + 246);

      g.lineStyle(2, 0x71788a, 0.45);
      for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + i * Math.PI / 2;
        g.lineBetween(
          centerX + Math.cos(a) * 124,
          centerY + Math.sin(a) * 124,
          centerX + Math.cos(a) * 148,
          centerY + Math.sin(a) * 148
        );
      }

      this.sectorLabel.setPosition(centerX, centerY + 108).setVisible(true);
    } else {
      this.sectorLabel.setVisible(false);
    }

    // 长方形安全区边界 + 圆形云团绿色毒圈（仅边缘 100px 内有轻微呼吸动画，外侧使用静态深绿实心铺底防止后期卡顿）
    const bx1 = -WORLD_SAFE_HALF_W - viewX;
    const by1 = -WORLD_SAFE_HALF_H - viewY;
    const bx2 = WORLD_SAFE_HALF_W - viewX;
    const by2 = WORLD_SAFE_HALF_H - viewY;
    const mistDepth = 100;

    // 1. 外侧静态深绿毒墙（> 100px 区域直接实心填充，零圆团、零动画、零性能开销）
    const ox1 = bx1 - mistDepth;
    const oy1 = by1 - mistDepth;
    const ox2 = bx2 + mistDepth;
    const oy2 = by2 + mistDepth;
    if (ox1 > vl) {
      g.fillStyle(0x064e3b, 0.56);
      g.fillRect(vl, vt, Math.min(ox1, vr) - vl, vh);
    }
    if (ox2 < vr) {
      const sx = Math.max(vl, ox2);
      g.fillStyle(0x064e3b, 0.56);
      g.fillRect(sx, vt, vr - sx, vh);
    }
    if (oy1 > vt) {
      const sx = Math.max(vl, ox1);
      const ex = Math.min(vr, ox2);
      if (ex > sx) {
        g.fillStyle(0x064e3b, 0.56);
        g.fillRect(sx, vt, ex - sx, Math.min(oy1, vb) - vt);
      }
    }
    if (oy2 < vb) {
      const sx = Math.max(vl, ox1);
      const ex = Math.min(vr, ox2);
      const sy = Math.max(vt, oy2);
      if (ex > sx) {
        g.fillStyle(0x064e3b, 0.56);
        g.fillRect(sx, sy, ex - sx, vb - sy);
      }
    }

    // 2. 0..100px 过渡层静态毒绿底带（无动画）
    if (bx1 > vl) {
      const sx = Math.max(vl, ox1);
      const ex = Math.min(vr, bx1);
      if (ex > sx) {
        g.fillStyle(0x15803d, 0.34);
        g.fillRect(sx, vt, ex - sx, vh);
      }
    }
    if (bx2 < vr) {
      const sx = Math.max(vl, bx2);
      const ex = Math.min(vr, ox2);
      if (ex > sx) {
        g.fillStyle(0x15803d, 0.34);
        g.fillRect(sx, vt, ex - sx, vh);
      }
    }
    if (by1 > vt) {
      const sx = Math.max(vl, bx1);
      const ex = Math.min(vr, bx2);
      const sy = Math.max(vt, oy1);
      const ey = Math.min(vb, by1);
      if (ex > sx && ey > sy) {
        g.fillStyle(0x15803d, 0.34);
        g.fillRect(sx, sy, ex - sx, ey - sy);
      }
    }
    if (by2 < vb) {
      const sx = Math.max(vl, bx1);
      const ex = Math.min(vr, bx2);
      const sy = Math.max(vt, by2);
      const ey = Math.min(vb, oy2);
      if (ex > sx && ey > sy) {
        g.fillStyle(0x15803d, 0.34);
        g.fillRect(sx, sy, ex - sx, ey - sy);
      }
    }

    // 3. 沿四条长方形边界绘制视口裁剪后的圆形绿色云团（只画屏幕可见段，性能极低）
    const cloudSpacing = 96;
    const drawCloudH = (y: number, outDir: -1 | 1) => {
      if (y < vt - 160 || y > vb + 160) return;
      const startI = Math.floor((Math.max(vl - 120, bx1) - bx1) / cloudSpacing);
      const endI = Math.ceil((Math.min(vr + 120, bx2) - bx1) / cloudSpacing);
      for (let i = Math.max(0, startI); i <= endI; i++) {
        const x = bx1 + i * cloudSpacing;
        if (x > bx2 + 40) break;
        const seed = i + (outDir > 0 ? 31 : 0);
        const sway = Math.sin(this.animT * 1.4 + seed * 1.7) * 6;
        // 外层静态毒绿圆云（靠近 100px 边缘，不做动画）
        g.fillStyle(0x15803d, 0.44);
        g.fillCircle(x, y + outDir * 56, 68 + (seed % 3) * 10);
        // 内层淡绿薄雾圆云（轻微呼吸，清晰提示边界）
        g.fillStyle(0x4ade80, 0.24);
        g.fillCircle(x + cloudSpacing * 0.4, y + outDir * 22 + sway, 46 + ((seed + 1) % 3) * 8);
      }
    };
    const drawCloudV = (x: number, outDir: -1 | 1) => {
      if (x < vl - 160 || x > vr + 160) return;
      const startI = Math.floor((Math.max(vt - 120, by1) - by1) / cloudSpacing);
      const endI = Math.ceil((Math.min(vb + 120, by2) - by1) / cloudSpacing);
      for (let i = Math.max(0, startI); i <= endI; i++) {
        const y = by1 + i * cloudSpacing;
        if (y > by2 + 40) break;
        const seed = i + (outDir > 0 ? 47 : 13);
        const sway = Math.sin(this.animT * 1.4 + seed * 1.7) * 6;
        g.fillStyle(0x15803d, 0.44);
        g.fillCircle(x + outDir * 56, y, 68 + (seed % 3) * 10);
        g.fillStyle(0x4ade80, 0.24);
        g.fillCircle(x + outDir * 22 + sway, y + cloudSpacing * 0.4, 46 + ((seed + 1) % 3) * 8);
      }
    };

    drawCloudH(by1, -1);
    drawCloudH(by2, 1);
    drawCloudV(bx1, -1);
    drawCloudV(bx2, 1);

    // 柔和绿色边界描边，方便玩家精准判断安全区
    g.lineStyle(3, 0x4ade80, 0.34);
    if (by1 >= vt - 4 && by1 <= vb + 4) g.lineBetween(Math.max(bx1, vl), by1, Math.min(bx2, vr), by1);
    if (by2 >= vt - 4 && by2 <= vb + 4) g.lineBetween(Math.max(bx1, vl), by2, Math.min(bx2, vr), by2);
    if (bx1 >= vl - 4 && bx1 <= vr + 4) g.lineBetween(bx1, Math.max(by1, vt), bx1, Math.min(by2, vb));
    if (bx2 >= vl - 4 && bx2 <= vr + 4) g.lineBetween(bx2, Math.max(by1, vt), bx2, Math.min(by2, vb));
  }

  private createHud(): void {
    const f = { fontFamily: UI_THEME.font, fontStyle: 'bold' };
    this.waveTimerBgG = this.add.graphics().setDepth(19);

    // 左上浮层：红血条 + 青护盾 + 细经验条 + 齿轮数
    this.hpText = this.add.text(226, 36, '65/65', { ...f, fontSize: '12px', color: UI_THEME.textPrimary }).setOrigin(1, 0.5).setDepth(22);
    this.shText = this.add.text(226, 56, '20/20', { ...f, fontSize: '12px', color: UI_THEME.accentCyanHex }).setOrigin(1, 0.5).setDepth(22);
    this.lvText = this.add.text(32, 76, 'Lv.1', { ...f, fontSize: '12px', color: UI_THEME.accentYellowHex }).setOrigin(0, 0.5).setDepth(22);
    this.gearText = this.add.text(56, 102, '12', { ...f, fontSize: '18px', color: UI_THEME.accentYellowHex }).setOrigin(0, 0.5).setDepth(22);
    this.edisHudText = this.add.text(32, 146, '', {
      ...f, fontSize: '13px', color: UI_THEME.textPrimary, stroke: '#09090b', strokeThickness: 3
    }).setOrigin(0, 0.5).setDepth(22).setVisible(false);

    // 顶部中央无框波次与大号倒计时
    this.waveText = this.add.text(GAME_WIDTH / 2, 32, '第 1 / 20 波', {
      ...f,
      fontSize: this.training ? '18px' : '14px',
      color: this.training ? UI_THEME.accentCyanHex : UI_THEME.textSecondary,
      stroke: '#09090b',
      strokeThickness: this.training ? 4 : 2
    }).setOrigin(0.5).setDepth(22);
    this.timerText = this.add.text(GAME_WIDTH / 2, 62, '20', { ...f, fontSize: '36px', color: UI_THEME.textPrimary, stroke: '#09090b', strokeThickness: 4 }).setOrigin(0.5).setDepth(22);

    // 边界警示提示（默认隐藏）
    this.boundaryWarnText = this.add.text(GAME_WIDTH / 2, 92, '', {
      ...f, fontSize: '13px', color: UI_THEME.accentRedHex, stroke: '#09090b', strokeThickness: 3
    }).setOrigin(0.5).setDepth(22).setAlpha(0);

    // 顶部固定 Boss 大血条文字（默认隐藏）
    this.bossHudTitle = this.add.text(GAME_WIDTH / 2 - 220, 102, '', {
      ...f, fontSize: '13px', color: UI_THEME.textPrimary, stroke: '#09090b', strokeThickness: 3
    }).setOrigin(0, 0.5).setDepth(23).setVisible(false);
    this.bossHudStatus = this.add.text(GAME_WIDTH / 2 + 220, 102, '', {
      ...f, fontSize: '12px', color: UI_THEME.accentYellowHex, stroke: '#09090b', strokeThickness: 3
    }).setOrigin(1, 0.5).setDepth(23).setVisible(false);

    // 右上角按钮：触控设备已改用专属 DOM 大按钮（#mobile-actions），避免画布再画一份导致重复
    if (!this.isTouch) {
      if (this.training) {
        createIndustrialButton(this, GAME_WIDTH - 232, 42, 84, 38, '训练台', 'info', () => {
          sound.unlock();
          if (this.mode === 'playing') this.openTrainingPanel();
          else if (this.mode === 'training') { this.clearModal(); this.mode = 'playing'; }
        }, { fontSize: 14, selected: true, depth: 22 });
      }
      createIndustrialButton(this, GAME_WIDTH - 154, 42, 54, 34, '背包', 'secondary', () => {
        sound.unlock();
        if (this.mode === 'playing') this.openInventory('playing');
        else if (this.mode === 'inventory') this.closeInventory();
      }, { fontSize: 12, depth: 22 });

      this.muteBtn = createIndustrialButton(
        this, GAME_WIDTH - 94, 42, 54, 34,
        this.settings.muted ? '静音' : '音效',
        this.settings.muted ? 'ghost' : 'secondary',
        () => {
          sound.unlock();
          this.settings.muted = !this.settings.muted;
          sound.setMuted(this.settings.muted);
          saveGameSettings(this.settings);
          this.muteBtn?.setLabel(this.settings.muted ? '静音' : '音效');
          this.muteBtn?.setSelected(!this.settings.muted);
        },
        { fontSize: 12, selected: !this.settings.muted, depth: 22 }
      );

      createIndustrialButton(this, GAME_WIDTH - 34, 42, 54, 34, '暂停', 'secondary', () => {
        this.togglePause();
      }, { fontSize: 12, depth: 22 });
    }
  }

  private setupInput(): void {
    const kb = this.input.keyboard;
    if (kb) {
      this.cursors = kb.createCursorKeys();
      this.wasd = {
        W: kb.addKey(Phaser.Input.Keyboard.KeyCodes.W),
        A: kb.addKey(Phaser.Input.Keyboard.KeyCodes.A),
        S: kb.addKey(Phaser.Input.Keyboard.KeyCodes.S),
        D: kb.addKey(Phaser.Input.Keyboard.KeyCodes.D)
      };
      kb.on('keydown-P', () => this.togglePause());
      kb.on('keydown-ESC', () => {
        if (this.detailObjects.length > 0) this.closeDetailPopup();
        else if (this.weaponActionObjects.length > 0) this.closeWeaponActionPopup();
        else if (this.mode === 'inventory') this.closeInventory();
        else if (this.mode === 'settings') this.closeSettings();
        else this.togglePause();
      });
      kb.on('keydown-B', () => {
        if (this.mode === 'playing') this.openInventory('playing');
        else if (this.mode === 'inventory') this.closeInventory();
      });
      kb.on('keydown-Q', () => {
        if (this.mode !== 'playing' || this.player.characterId !== 'edis') return;
        const nextEl = this.player.cycleElement();
        const meta = ELEMENT_META[nextEl];
        sound.unlock();
        sound.pickup();
        this.spawnText(this.player.x, this.player.y - 44, `切换元素：${meta.name}`, meta.hex, 15);
      });
      kb.on('keydown-E', () => {
        if (this.mode !== 'playing' || this.player.characterId !== 'edis') return;
        this.activateElementWheel();
      });
      kb.on('keydown-T', () => {
        if (!this.training) return;
        if (this.mode === 'playing') this.openTrainingPanel();
        else if (this.mode === 'training') { this.clearModal(); this.mode = 'playing'; }
      });
    }

    const resetDrag = () => {
      this.drag.active = false;
      this.drag.pointerId = null;
      this.drag.dx = 0;
      this.drag.dy = 0;
      this.touchFollow.active = false;
      this.touchFollow.pointerId = null;
    };

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.mode !== 'playing') return;
      // 触控设备：右半屏手势（伊迪斯双击切元素、向右滑动释放元素大轮盘）
      if (this.isTouch && pointer.wasTouch && this.player.characterId === 'edis' && pointer.x >= this.scale.width * 0.5) {
        this.rightTouch = { active: true, id: pointer.id, sx: pointer.x, sy: pointer.y };
        return;
      }
      // 触控设备：开启摇杆时由左半屏浮动 DOM 摇杆接管；关闭摇杆时改为以角色为中心点随手指移动
      if (this.isTouch && pointer.wasTouch) {
        if (this.settings.showJoystick) return;
        if (this.touchFollow.active) return;
        sound.unlock();
        this.touchFollow = {
          active: true,
          pointerId: pointer.id,
          sx: pointer.x,
          sy: pointer.y
        };
        return;
      }
      const wp = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      if (wp.y < 78) return;
      if (!pointer.wasTouch && pointer.button !== 0) return;
      if (this.drag.active) return;
      sound.unlock();
      this.drag = {
        active: true,
        pointerId: pointer.id,
        startX: wp.x,
        startY: wp.y,
        dx: 0,
        dy: 0
      };
    });
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (this.touchFollow.active && pointer.id === this.touchFollow.pointerId) {
        this.touchFollow.sx = pointer.x;
        this.touchFollow.sy = pointer.y;
        return;
      }
      if (!this.drag.active || pointer.id !== this.drag.pointerId) return;
      const wp = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      this.drag.dx = wp.x - this.drag.startX;
      this.drag.dy = wp.y - this.drag.startY;
    });
    const onPointerEnd = (pointer: Phaser.Input.Pointer) => {
      if (this.rightTouch.active && pointer.id === this.rightTouch.id) {
        const dx = pointer.x - this.rightTouch.sx;
        const dy = pointer.y - this.rightTouch.sy;
        this.rightTouch.active = false;
        this.rightTouch.id = -1;
        if (dx > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          this.activateElementWheel();
        } else if (Math.hypot(dx, dy) < 28) {
          const now = performance.now();
          if (now - this.lastRightTapAt <= 320) {
            this.lastRightTapAt = 0;
            if (this.player.unlockedElements.length > 1) {
              const nextEl = this.player.cycleElement();
              const meta = ELEMENT_META[nextEl];
              sound.unlock();
              sound.pickup();
              this.spawnText(this.player.x, this.player.y - 44, `切换元素：${meta.name}`, meta.hex, 15);
            } else {
              this.spawnText(this.player.x, this.player.y - 44, '升级后解锁更多元素', UI_THEME.textSecondary, 14);
            }
          } else {
            this.lastRightTapAt = now;
          }
        }
        return;
      }
      if (this.touchFollow.active && pointer.id === this.touchFollow.pointerId) {
        this.touchFollow.active = false;
        this.touchFollow.pointerId = null;
      }
      if (this.drag.active && pointer.id === this.drag.pointerId) {
        resetDrag();
      }
    };
    this.input.on('pointerup', onPointerEnd);
    this.input.on('pointerupoutside', onPointerEnd);
    this.input.on('gameout', resetDrag);

    bindHudBridge(
      {
        onPause: () => {
          sound.unlock();
          this.togglePause();
        },
        onInventory: () => {
          sound.unlock();
          if (this.mode === 'playing') this.openInventory('playing');
          else if (this.mode === 'inventory') this.closeInventory();
        },
        onMute: () => {
          sound.unlock();
          this.settings.muted = !this.settings.muted;
          sound.setMuted(this.settings.muted);
          saveGameSettings(this.settings);
          this.muteBtn?.setLabel(this.settings.muted ? '静音' : '音效');
          this.muteBtn?.setSelected(!this.settings.muted);
          syncHudState(this.mode, this.settings.muted, this.training);
        },
        onTraining: () => {
          if (!this.training) return;
          sound.unlock();
          if (this.mode === 'playing') this.openTrainingPanel();
          else if (this.mode === 'training') { this.clearModal(); this.mode = 'playing'; }
        }
      },
      this.training,
      this.settings.muted
    );

    const onWindowBlur = () => resetDrag();
    window.addEventListener('blur', onWindowBlur);
    this.events.once('shutdown', () => {
      window.removeEventListener('blur', onWindowBlur);
      unbindHudBridge();
    });
  }

  private togglePause(): void {
    if (this.mode === 'playing') {
      this.openPauseMenu();
    } else if (this.mode === 'paused') {
      this.clearModal();
      this.mode = 'playing';
    }
  }

  private startWave(w: number): void {
    this.closeDetailPopup();
    this.closeWeaponActionPopup();
    this.clearModal();
    this.wave = w;
    if (!this.training && saveBestWave(w)) this.runBestRecord = true;
    this.waveTime = this.training ? 9999 : getWaveDuration(w);
    this.enemies = [];
    this.enemyBullets = [];
    this.bossMissiles = [];
    this.bossLasers = [];
    this.bossEmpRings = [];
    this.bossPylons = [];
    this.empSlowTimer = 0;
    this.pickups = [];
    this.beacons = [];
    this.weaponSys.clearProjectiles();
    this.player.resetForWave();
    this.spawnTimer = 0.35;
    this.beaconTimer = 3.5;
    this.eliteModuleDropsThisWave = 0;
    this.shopFromLevelUp = false;
    this.localPoisonTick = 0;
    this.remotePoisonTicks.clear();
    this.clearBattleEvent();
    this.mode = 'playing';

    if (this.training) {
      this.applyTrainingHero(this.trainHeroId);
      this.showWaveBanner('训练模式 · 按 T 或点右上「训练台」', UI_THEME.accentCyanHex);
    } else {
      for (let i = 0; i < 2; i++) this.spawnBeacon();
      this.checkWaveEvents(w);
      this.scheduleBattleEventForWave(w);
    }
  }

  /** 连续推进下一波（不强制进商店、不清屏） */
  private advanceWaveContinuous(w: number): void {
    this.wave = w;
    if (!this.training && saveBestWave(w)) this.runBestRecord = true;
    this.waveTime = getWaveDuration(w);
    this.spawnBeacon();
    this.clearBattleEvent();
    this.checkWaveEvents(w);
    this.scheduleBattleEventForWave(w);
  }

  private checkWaveEvents(w: number): void {
    if (w === 10 || (w > 20 && w % 10 === 5)) {
      this.spawnBoss(w, 'mid');
      this.showWaveBanner(`第 ${w} 波 · ⚠ 奥创雏形登场！`, UI_THEME.accentOrangeHex);
    } else if (w === 20 || (w > 20 && w % 10 === 0)) {
      this.spawnBoss(w, 'final');
      this.showWaveBanner(`第 ${w} 波 · ⚠ 超级奥创丸降临！`, UI_THEME.accentRedHex);
    } else if (w === 6 || w === 9 || (w > 10 && w % 5 === 4)) {
      this.showWaveBanner(`第 ${w} 波 · 小怪潮来袭！`, UI_THEME.accentYellowHex);
      for (let i = 0; i < 6; i++) this.spawnEnemy('dasher');
    } else {
      this.showWaveBanner(this.endless ? `无尽 · 第 ${w} 波` : `第 ${w} 波`, UI_THEME.accentCyanHex);
    }
  }

  private clearBattleEvent(): void {
    this.activeBattleEvent = null;
    this.battleEventDelayTimer = -1;
    if (this.eventBannerBox) this.eventBannerBox.setVisible(false);
    if (this.eventBannerTitle) this.eventBannerTitle.setVisible(false);
    if (this.eventBannerSub) this.eventBannerSub.setVisible(false);
  }

  private scheduleBattleEventForWave(w: number): void {
    if (this.training || this.coopRole === 'guest') return;
    if (w < BATTLE_EVENT_CONFIG.minWave || isBossWaveNumber(w)) return;
    if (!this.endless && this.battleEventCountRun >= BATTLE_EVENT_CONFIG.maxEventsStandardRun) return;
    if (w - this.lastBattleEventWave < BATTLE_EVENT_CONFIG.endlessWaveCooldown) return;
    if (Math.random() > BATTLE_EVENT_CONFIG.triggerChance) return;
    this.battleEventDelayTimer =
      BATTLE_EVENT_CONFIG.triggerDelayMin +
      Math.random() * (BATTLE_EVENT_CONFIG.triggerDelayMax - BATTLE_EVENT_CONFIG.triggerDelayMin);
  }

  private startBattleEvent(id: BattleEventId): void {
    const def = BATTLE_EVENT_DEFS[id];
    const zones: ActiveBattleEvent['zones'] = [];
    if (id === 'supply_drop') {
      const ang = Math.random() * Math.PI * 2;
      const dist = 200 + Math.random() * 140;
      const sx = clamp(this.player.x + Math.cos(ang) * dist, -WORLD_SAFE_HALF_W + 160, WORLD_SAFE_HALF_W - 160);
      const sy = clamp(this.player.y + Math.sin(ang) * dist, -WORLD_SAFE_HALF_H + 160, WORLD_SAFE_HALF_H - 160);
      zones.push({ x: sx, y: sy, r: BATTLE_EVENT_CONFIG.supplyRadius, kind: 'supply', active: false, progress: 0 });
    } else if (id === 'reactor_meltdown') {
      const baseAng = Math.random() * Math.PI * 2;
      for (let i = 0; i < BATTLE_EVENT_CONFIG.reactorZoneCount; i++) {
        const a = baseAng + (i * Math.PI * 2) / BATTLE_EVENT_CONFIG.reactorZoneCount;
        const dist = 220 + Math.random() * 140;
        const rx = clamp(this.player.x + Math.cos(a) * dist, -WORLD_SAFE_HALF_W + 160, WORLD_SAFE_HALF_W - 160);
        const ry = clamp(this.player.y + Math.sin(a) * dist, -WORLD_SAFE_HALF_H + 160, WORLD_SAFE_HALF_H - 160);
        zones.push({ x: rx, y: ry, r: BATTLE_EVENT_CONFIG.reactorZoneRadius, kind: 'reactor', active: false });
      }
    }

    this.activeBattleEvent = {
      id,
      phase: 'warning',
      timer: def.warningDuration,
      maxTimer: def.warningDuration,
      zones,
      goalDone: 0,
      goalTotal: id === 'elite_invasion' ? 3 : (id === 'supply_drop' ? 1 : 0),
      completed: false,
      tickTimer: 0.4
    };
    this.battleEventCountRun += 1;
    this.lastBattleEventId = id;
    this.lastBattleEventWave = this.wave;
    sound.alarm(id === 'elite_invasion' || id === 'reactor_meltdown');
    this.showWaveBanner(`⚠ 事件预警：${def.name}（${def.shortDesc}）`, def.accentHex);
  }

  private grantBattleEventReward(title: string, gearsBonus: number, grantModule: boolean): void {
    this.gears += gearsBonus;
    if (grantModule) {
      const modId = getRandomModuleId(this.wave, this.player.stats.luck);
      this.weaponSys.addModule(modId);
      const txt = `${title} · +${gearsBonus}齿轮 & ${MODULE_DEFS[modId].name}`;
      this.spawnText(this.player.x, this.player.y - 64, txt, UI_THEME.accentGreenHex, 17, true);
      this.queueCoopFloat(this.player.x, this.player.y - 64, txt, UI_THEME.accentGreenHex, 17, true, true);
    } else {
      const txt = `${title} · +${gearsBonus}齿轮`;
      this.spawnText(this.player.x, this.player.y - 64, txt, UI_THEME.accentYellowHex, 16, true);
      this.queueCoopFloat(this.player.x, this.player.y - 64, txt, UI_THEME.accentYellowHex, 16, true, true);
    }
    sound.pickup();
    this.queueCoopSfx('pickup', this.player.x, this.player.y, undefined, true);
    for (const rp of this.remotePlayers) {
      rp.gears += gearsBonus;
      if (grantModule) {
        rp.weaponSys.addModule(getRandomModuleId(this.wave, rp.stats.luck));
      }
      this.queueCoopSfx('pickup', rp.x, rp.y, rp.id, true);
    }
  }

  private stepBattleEvent(dt: number): void {
    if (this.training || this.coopRole === 'guest') return;
    if (this.enemies.some(e => e.type === 'boss' && e.hp > 0)) {
      if (this.activeBattleEvent) this.clearBattleEvent();
      return;
    }

    if (!this.activeBattleEvent) {
      if (this.battleEventDelayTimer > 0) {
        this.battleEventDelayTimer -= dt;
        if (this.battleEventDelayTimer <= 0) {
          this.battleEventDelayTimer = -1;
          const nextId = pickNextEventId(this.wave, this.lastBattleEventId);
          if (nextId) this.startBattleEvent(nextId);
        }
      }
      return;
    }

    const ev = this.activeBattleEvent;
    const def = BATTLE_EVENT_DEFS[ev.id];
    ev.timer -= dt;

    if (ev.phase === 'warning') {
      if (ev.timer <= 0) {
        ev.phase = 'active';
        ev.timer = def.duration;
        ev.maxTimer = def.duration;
        if (ev.id === 'supply_drop' || ev.id === 'reactor_meltdown') {
          for (const z of ev.zones) z.active = true;
        } else if (ev.id === 'elite_invasion') {
          const tracked: number[] = [];
          const kinds: EnemyKind[] = ['tank', 'shielder', 'bomber'];
          for (const k of kinds) {
            const before = this.enemies.length;
            this.spawnEnemy(k, false, this.wave + 1, 0);
            if (this.enemies.length > before) {
              tracked.push(this.enemies[this.enemies.length - 1].netId);
            }
          }
          ev.trackedEnemyIds = tracked;
          ev.goalTotal = tracked.length;
          ev.goalDone = 0;
        }
        this.showWaveBanner(`${def.name} · 开始！（${def.riskText}）`, def.accentHex);
      }
      return;
    }

    // Active 阶段逻辑
    const aliveActors: Array<{ x: number; y: number; rp?: RemotePlayerState }> = [];
    if (!this.localDowned) aliveActors.push({ x: this.player.x, y: this.player.y });
    for (const rp of this.remotePlayers) {
      if (!rp.downed) aliveActors.push({ x: rp.x, y: rp.y, rp });
    }

    if (ev.id === 'energy_storm') {
      ev.tickTimer -= dt;
      if (ev.tickTimer <= 0 && aliveActors.length > 0) {
        ev.tickTimer = BATTLE_EVENT_CONFIG.stormStrikeInterval;
        const target = aliveActors[Math.floor(Math.random() * aliveActors.length)];
        const ang = Math.random() * Math.PI * 2;
        const dist = Math.random() * 140;
        ev.zones.push({
          x: Math.round(target.x + Math.cos(ang) * dist),
          y: Math.round(target.y + Math.sin(ang) * dist),
          r: BATTLE_EVENT_CONFIG.stormStrikeRadius,
          kind: 'storm',
          active: false,
          ttl: BATTLE_EVENT_CONFIG.stormStrikeWarn,
          maxTtl: BATTLE_EVENT_CONFIG.stormStrikeWarn
        });
      }
      for (let i = ev.zones.length - 1; i >= 0; i--) {
        const z = ev.zones[i];
        if (z.ttl !== undefined) {
          z.ttl -= dt;
          if (z.ttl <= 0) {
            // 落雷判定
            const dmg = Math.round(BATTLE_EVENT_CONFIG.stormStrikeBaseDmg + this.wave * 1.4);
            sound.zap();
            this.queueCoopSfx('zap', z.x, z.y);
            this.killRings.push({ x: z.x, y: z.y, rStart: 12, rEnd: z.r, life: 0.28, maxLife: 0.28, lineW: 3, color: 0x38bdf8, alpha: 0.9 });
            for (const actor of aliveActors) {
              if (Math.hypot(actor.x - z.x, actor.y - z.y) <= z.r) {
                if (actor.rp) this.damageRemotePlayer(actor.rp, dmg, 0.35);
                else this.damagePlayer(dmg);
              }
            }
            ev.zones.splice(i, 1);
          }
        }
      }
    } else if (ev.id === 'supply_drop') {
      const z = ev.zones[0];
      if (z && z.active && !ev.completed) {
        const occupied = aliveActors.some(a => Math.hypot(a.x - z.x, a.y - z.y) <= z.r);
        if (occupied) {
          z.progress = clamp((z.progress ?? 0) + dt / BATTLE_EVENT_CONFIG.supplyCaptureSec, 0, 1);
          if (z.progress >= 1) {
            ev.completed = true;
            ev.goalDone = 1;
            const gearsBonus = 18 + this.wave * 3;
            this.grantBattleEventReward('机械补给完成', gearsBonus, true);
            this.pickups.push(new Pickup('heal', z.x, z.y, 18 + this.wave * 2, 0));
            this.clearBattleEvent();
            return;
          }
        } else {
          z.progress = Math.max(0, (z.progress ?? 0) - dt * 0.2);
        }
      }
    } else if (ev.id === 'elite_invasion') {
      const tracked = ev.trackedEnemyIds ?? [];
      if (tracked.length > 0) {
        const aliveSet = new Set(this.enemies.map(e => e.netId));
        let aliveCount = 0;
        for (const id of tracked) {
          if (aliveSet.has(id)) aliveCount += 1;
        }
        ev.goalDone = ev.goalTotal - aliveCount;
        if (aliveCount === 0 && !ev.completed) {
          ev.completed = true;
          this.grantBattleEventReward('精英入侵击破', 24 + this.wave * 4, true);
          this.clearBattleEvent();
          return;
        }
      }
    } else if (ev.id === 'reactor_meltdown') {
      ev.tickTimer -= dt;
      if (ev.tickTimer <= 0) {
        ev.tickTimer = BATTLE_EVENT_CONFIG.reactorTickSec;
        const dmg = Math.round(BATTLE_EVENT_CONFIG.reactorBaseDmg + this.wave * 1.1);
        for (const actor of aliveActors) {
          const hit = ev.zones.some(z => z.active && Math.hypot(actor.x - z.x, actor.y - z.y) <= z.r);
          if (hit) {
            if (actor.rp) this.damageRemotePlayer(actor.rp, dmg, 0.3);
            else this.damagePlayer(dmg);
          }
        }
      }
    }

    if (ev.timer <= 0) {
      if (ev.id === 'reactor_meltdown' && !ev.completed) {
        this.grantBattleEventReward('反应堆稳定', 14 + this.wave * 2, false);
      } else {
        this.showWaveBanner(`${def.name} · 已结束`, UI_THEME.textMuted);
      }
      this.clearBattleEvent();
    }
  }

  private drawBattleEventZones(g: Phaser.GameObjects.Graphics, zones: Array<{ x: number; y: number; r: number; kind: 'storm' | 'supply' | 'reactor'; active: boolean; progress?: number; ttl?: number; maxTtl?: number }>): void {
    const pulse = 0.65 + 0.35 * Math.sin(this.animT * 8);
    for (const z of zones) {
      if (z.kind === 'storm') {
        const p = z.maxTtl && z.ttl !== undefined ? clamp(1 - z.ttl / z.maxTtl, 0, 1) : 0;
        g.fillStyle(0x38bdf8, 0.08 + p * 0.18);
        g.fillCircle(z.x, z.y, z.r);
        g.lineStyle(2.5, 0x38bdf8, 0.75 + p * 0.25);
        g.strokeCircle(z.x, z.y, z.r);
        g.lineStyle(2, 0xe0f2fe, 0.9);
        g.strokeCircle(z.x, z.y, Math.max(4, z.r * (1 - p)));
      } else if (z.kind === 'supply') {
        const prog = clamp(z.progress ?? 0, 0, 1);
        g.fillStyle(0x4ade80, z.active ? 0.12 + prog * 0.12 : 0.06);
        g.fillCircle(z.x, z.y, z.r);
        g.lineStyle(3, 0x4ade80, z.active ? 0.85 : 0.45 * pulse);
        g.strokeCircle(z.x, z.y, z.r);
        if (prog > 0.01) {
          g.lineStyle(5, 0xbbf7d0, 0.95);
          g.beginPath();
          g.arc(z.x, z.y, z.r - 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog, false);
          g.strokePath();
        }
      } else {
        g.fillStyle(0xf87171, z.active ? 0.16 + 0.08 * pulse : 0.06);
        g.fillCircle(z.x, z.y, z.r);
        g.lineStyle(z.active ? 3 : 2, 0xf87171, z.active ? 0.9 : 0.55 * pulse);
        g.strokeCircle(z.x, z.y, z.r);
      }
    }
  }

  private updateBattleEventBanner(): void {
    const netEv = this.coopRole === 'guest' ? this.guestState?.event : undefined;
    const ev = this.coopRole === 'guest'
      ? (netEv ? { id: netEv.id, phase: netEv.ph, timer: netEv.t, goalDone: netEv.gd, goalTotal: netEv.gt } : null)
      : this.activeBattleEvent;

    if (!ev || this.mode !== 'playing') {
      if (this.eventBannerBox) this.eventBannerBox.setVisible(false);
      if (this.eventBannerTitle) this.eventBannerTitle.setVisible(false);
      if (this.eventBannerSub) this.eventBannerSub.setVisible(false);
      return;
    }

    if (!this.eventBannerBox) {
      this.eventBannerBox = this.add.graphics().setDepth(30);
      this.eventBannerTitle = this.add.text(GAME_WIDTH / 2, 74, '', {
        fontFamily: UI_THEME.font,
        fontSize: '14px',
        fontStyle: 'bold',
        color: UI_THEME.textPrimary,
        stroke: '#000000',
        strokeThickness: 3
      }).setOrigin(0.5).setDepth(31);
      this.eventBannerSub = this.add.text(GAME_WIDTH / 2, 92, '', {
        fontFamily: UI_THEME.font,
        fontSize: '11px',
        color: UI_THEME.textMuted
      }).setOrigin(0.5).setDepth(31);
    }

    const def = BATTLE_EVENT_DEFS[ev.id];
    const sec = Math.max(0, Math.ceil(ev.timer));
    const phaseLabel = ev.phase === 'warning' ? '预警' : '进行中';
    const progressSuffix = ev.goalTotal > 0 ? ` · ${ev.goalDone}/${ev.goalTotal}` : '';
    const box = this.eventBannerBox;
    box.clear();
    box.fillStyle(0x0b1220, 0.82);
    box.fillRoundedRect(GAME_WIDTH / 2 - 148, 60, 296, 42, 8);
    box.lineStyle(1.5, def.accentColor, 0.9);
    box.strokeRoundedRect(GAME_WIDTH / 2 - 148, 60, 296, 42, 8);
    box.setVisible(true);
    this.eventBannerTitle?.setText(`${def.name} · ${phaseLabel} ${sec}s${progressSuffix}`).setColor(def.accentHex).setVisible(true);
    this.eventBannerSub?.setText(`${def.shortDesc} | ${def.riskText}`).setVisible(true);
  }

  private showWaveBanner(txt: string, colorHex: string = UI_THEME.accentOrangeHex): void {
    const banner = this.add.text(GAME_WIDTH / 2, 118, txt, {
      fontFamily: UI_THEME.font,
      fontSize: '24px',
      fontStyle: 'bold',
      color: colorHex,
      stroke: '#000000',
      strokeThickness: 5
    }).setOrigin(0.5).setDepth(32).setAlpha(0);

    this.tweens.add({
      targets: banner,
      alpha: { from: 0, to: 1 },
      y: { from: 130, to: 112 },
      duration: 280,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        this.tweens.add({
          targets: banner,
          alpha: 0,
          y: 96,
          delay: 1200,
          duration: 380,
          onComplete: () => banner.destroy()
        });
      }
    });
  }

  private spawnBeacon(): void {
    const maxBeacons = this.coopRole === 'host' ? Math.min(10, 4 + (this.coopPlayerCount - 1) * 2) : 4;
    if (this.beacons.length >= maxBeacons) return;
    let anchorX = this.player.x;
    let anchorY = this.player.y;
    if (this.coopRole === 'host' && this.remotePlayers.length > 0) {
      const candidates: Array<{ x: number; y: number }> = [];
      if (!this.localDowned) candidates.push({ x: this.player.x, y: this.player.y });
      for (const rp of this.remotePlayers) {
        if (!rp.downed) candidates.push({ x: rp.x, y: rp.y });
      }
      if (candidates.length > 0) {
        const picked = candidates[Math.floor(Math.random() * candidates.length)];
        anchorX = picked.x;
        anchorY = picked.y;
      }
    }
    const a = Math.random() * Math.PI * 2;
    const dist = 220 + Math.random() * 260;
    const margin = 80;
    const x = clamp(anchorX + Math.cos(a) * dist, -WORLD_SAFE_HALF_W + margin, WORLD_SAFE_HALF_W - margin);
    const y = clamp(anchorY + Math.sin(a) * dist, -WORLD_SAFE_HALF_H + margin, WORLD_SAFE_HALF_H - margin);
    this.beacons.push(new EnergyBeacon(x, y));
  }

  private spawnEnemy(
    forcedKind?: EnemyKind,
    _preferOutside = false,
    waveOverride?: number,
    outDist = 0,
    anchorOverride?: { x: number; y: number }
  ): void {
    let x: number;
    let y: number;

    let anchorX = anchorOverride ? anchorOverride.x : this.player.x;
    let anchorY = anchorOverride ? anchorOverride.y : this.player.y;
    if (!anchorOverride && this.coopRole === 'host' && this.remotePlayers.length > 0) {
      const candidates: Array<{ x: number; y: number }> = [];
      if (!this.localDowned) candidates.push({ x: this.player.x, y: this.player.y });
      for (const rp of this.remotePlayers) {
        if (!rp.downed) candidates.push({ x: rp.x, y: rp.y });
      }
      if (candidates.length > 0) {
        const picked = candidates[Math.floor(Math.random() * candidates.length)];
        anchorX = picked.x;
        anchorY = picked.y;
      }
    }

    // 所有怪物严格生成在安全区内部（毒圈内绝不生成任何怪物）
    const margin = 56;
    const a = Math.random() * Math.PI * 2;
    const dist = 700 + Math.random() * 140;
    x = clamp(anchorX + Math.cos(a) * dist, -WORLD_SAFE_HALF_W + margin, WORLD_SAFE_HALF_W - margin);
    y = clamp(anchorY + Math.sin(a) * dist, -WORLD_SAFE_HALF_H + margin, WORLD_SAFE_HALF_H - margin);

    const enemyWave = waveOverride ?? this.wave;
    let kind: EnemyKind = forcedKind ?? 'chaser';
    if (!forcedKind) {
      const r = Math.random();
      if (enemyWave >= PHASE1_CONFIG.shielder.minWave && r > 0.91) kind = 'shielder';
      else if (enemyWave >= PHASE1_CONFIG.bomber.minWave && r > 0.81) kind = 'bomber';
      else if (enemyWave >= 3 && r > 0.66) kind = 'shooter';
      else if (enemyWave >= 4 && r > 0.48) kind = 'tank';
      else if (enemyWave >= 2 && r > 0.34) kind = 'dasher';
    }

    // 越界越远，额外血量/伤害/移速压制越狠，防止全金武器在边界外一直风筝
    const outHpMult = outDist > 0 ? Math.min(5.0, 1.3 + outDist / 240) : 1;
    const outDmgMult = outDist > 0 ? Math.min(2.6, 1.25 + outDist / 460) : 1;
    const outSpeedMult = outDist > 0 ? Math.min(1.45, 1.1 + outDist / 1100) : 1;
    const rewardMult = outDist > 0 ? 0 : 1;

    this.enemies.push(new Enemy(kind, x, y, enemyWave, this.devConfig.enemyHpMult, {
      diff: this.difficulty,
      outHpMult,
      outDmgMult,
      outSpeedMult,
      rewardMult
    }));
  }

  private spawnBoss(w: number, tier: BossTier): void {
    const margin = 120;
    const x = clamp(this.player.x, -WORLD_SAFE_HALF_W + margin, WORLD_SAFE_HALF_W - margin);
    const y = clamp(this.player.y - 310, -WORLD_SAFE_HALF_H + margin, WORLD_SAFE_HALF_H - margin);
    // 多人模式下每多 1 名玩家，Boss 血量 +60%
    const coopHpScale = 1 + (this.coopPlayerCount - 1) * 0.6;
    const boss = new Enemy('boss', x, y, w, this.devConfig.bossHpMult * coopHpScale, { diff: this.difficulty, bossTier: tier });
    this.enemies.push(boss);
    const bossName = tier === 'final' ? '超级奥创丸来了！' : '奥创雏形出现！';
    this.spawnText(x, y + 68, bossName, tier === 'final' ? UI_THEME.accentRedHex : UI_THEME.accentOrangeHex, 22);
  }

  private addShake(amount: number): void {
    const scaled = amount * this.shakeConfig.shakeMultiplier;
    this.shake = Math.min(this.shakeConfig.maxShake, Math.max(this.shake, scaled));
  }

  private triggerHitStop(ms: number): void {
    if (!FEEL_CONFIG.hitStop.enabled || this.hitStopCooldown > 0) return;
    this.hitStopTimer = Math.max(this.hitStopTimer, ms / 1000);
    this.hitStopCooldown = FEEL_CONFIG.hitStop.cooldownMs / 1000;
  }

  private spawnText(x: number, y: number, txt: string, color: string = UI_THEME.textPrimary, size = 16, pop = false): void {
    // 高密度连锁时限制单帧新建 Phaser.Text 数量，防止 WebGL 纹理重建掉帧
    const guestHardCap = this.coopRole === 'guest' ? 6 : 12;
    if (this.frameFloatTextCount >= guestHardCap) return;
    if (!pop && this.frameFloatTextCount >= PHASE1_CONFIG.caps.maxNewFloatTextsPerFrame) return;
    this.frameFloatTextCount += 1;
    if (this.floatTexts.length >= PHASE1_CONFIG.caps.maxFloatTexts) {
      const oldest = this.floatTexts.shift();
      oldest?.obj.destroy();
    }
    const obj = this.add.text(x - this.camX, y - this.camY, txt, {
      fontFamily: UI_THEME.font,
      fontSize: `${size}px`,
      fontStyle: 'bold',
      color,
      stroke: '#0a0f17',
      strokeThickness: 4
    }).setOrigin(0.5).setDepth(18);
    if (pop) {
      obj.setScale(1.24);
      this.tweens.add({ targets: obj, scale: 1, duration: 110, ease: 'Cubic.easeOut' });
    }
    this.floatTexts.push({ obj, wx: x, wy: y, life: 0.62, maxLife: 0.62 });
  }

  private queueCoopFloat(x: number, y: number, t: string, c: string, s = 14, p = false, force = false): void {
    if (this.coopRole !== 'host' || this.remotePlayers.length === 0) return;
    const item: NetSnapshotFloatText = { x: Math.round(x), y: Math.round(y), t, c, s, p: (p || force) ? true : undefined };
    if (force) {
      // 玩家自身关键状态（受伤、护盾、拾取、倒地、复活）插到队首，确保不被敌伤飘字挤掉
      this.coopPendingFloats.unshift(item);
      if (this.coopPendingFloats.length > 32) this.coopPendingFloats.pop();
      return;
    }
    if (this.coopPendingFloats.length >= 24) return;
    this.coopPendingFloats.push(item);
  }

  private queueCoopSfx(k: NetSfxKind, x?: number, y?: number, targetId?: string, force = false): void {
    if (this.coopRole !== 'host' || this.remotePlayers.length === 0) return;
    if (this.coopPendingSfx.some(ev => ev.k === k && ev.targetId === targetId)) return;
    const item = { k, x, y, targetId };
    if (force) {
      // 玩家自身关键音效插到队首，确保不被普通受击/技能音效挤掉
      this.coopPendingSfx.unshift(item);
      if (this.coopPendingSfx.length > 24) this.coopPendingSfx.pop();
      return;
    }
    if (this.coopPendingSfx.length >= 16) return;
    this.coopPendingSfx.push(item);
  }

  private getEffectiveAtkSpd(): number {
    const tags = this.weaponSys.getTagCounts();
    const techBonus = tags['科技'] >= 2 ? (tags['科技'] - 1) * 6 : 0;
    const evBonus = getBattleEventModifiers(this.activeBattleEvent).atkSpdBonus;
    return this.player.stats.atkSpd + techBonus + evBonus;
  }

  private getEffectiveArmor(): number {
    const tags = this.weaponSys.getTagCounts();
    const impBonus = tags['震荡'] >= 2 ? (tags['震荡'] - 1) : 0;
    return this.player.stats.armor + impBonus;
  }

  private isCurrentHeroMage(): boolean {
    const hero = HERO_POOL.find(h => h.id === this.trainHeroId);
    return Boolean(hero?.isMage);
  }

  private triggerReactiveShieldPulse(): void {
    const tags = this.weaponSys.getTagCounts();
    const dmgMult = Math.max(0.25, 1 + this.player.stats.dmgPct / 100);
    const kbMult = tags['震荡'] >= 2 ? 1.35 : 1;
    let triggered = false;
    for (const w of this.weaponSys.equipped) {
      const def = WEAPON_DEFS[w.defId];
      if (!def.reactiveShield || w.cd > 0) continue;
      triggered = true;
      w.cd = Math.max(0.32, def.cooldown - (w.tier - 1) * 0.08);
      w.kick = 1;
      const range = def.range * (1 + (w.tier - 1) * 0.14);
      const isCrit = Math.random() * 100 < this.player.stats.crit;
      const dmg = Math.round(def.baseDmg * TIER_MULT[w.tier] * dmgMult * (isCrit ? 1.85 : 1));
      const kb = (def.knockback ?? FEEL_CONFIG.knockback.melee) * kbMult;
      this.weaponSys.spawnParticles(this.player.x, this.player.y, def.color, 20, 290);
      this.weaponSys.slashes.push({ x: this.player.x, y: this.player.y, angle: 0, range: range * 0.95, life: 0.22, maxLife: 0.22, color: def.color });
      this.weaponSys.slashes.push({ x: this.player.x, y: this.player.y, angle: Math.PI, range: range * 0.95, life: 0.22, maxLife: 0.22, color: def.color });
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        const d = Math.hypot(e.x - this.player.x, e.y - this.player.y);
        if (d <= range + e.r) {
          const aTo = Math.atan2(e.y - this.player.y, e.x - this.player.x);
          this.damageEnemy(e, dmg, isCrit, Math.cos(aTo) * kb, Math.sin(aTo) * kb, e.x, e.y, def.color);
        }
      }
    }
    if (triggered) {
      sound.shield();
      this.addShake(this.shakeConfig.boom * 0.65);
      this.spawnText(this.player.x, this.player.y - 68, '脉冲震荡!', '#fb923c', 15);
    }
  }

  private detonateBomber(e: Enemy): void {
    if (e.fuseState === 'exploded') return;
    e.fuseState = 'exploded';
    e.hp = 0;
    const radius = PHASE1_CONFIG.bomber.blastRadius;
    sound.boom();
    this.addShake(this.shakeConfig.boom);
    this.weaponSys.spawnParticles(e.x, e.y, UI_THEME.accentOrange, FEEL_CONFIG.particles.boomCount + 4, FEEL_CONFIG.particles.boomSpeed * 1.08);
    this.killRings.push({
      x: e.x, y: e.y, rStart: 16, rEnd: radius,
      life: 0.28, maxLife: 0.28, color: UI_THEME.accentRed, lineW: 4, alpha: 0.85
    });

    // 伤害玩家（有清晰预警，漏躲明显受罚）
    if (Math.hypot(this.player.x - e.x, this.player.y - e.y) <= radius + this.player.r * 0.45) {
      this.damagePlayer(Math.round(e.dmg * PHASE1_CONFIG.bomber.playerDmgMult));
    }

    // 敌我不分：引爆周围其他敌人（软弱点：可用于制造敌群连锁清屏）
    const friendlyDmg = Math.min(
      PHASE1_CONFIG.blast.maxExplosionDmgCap,
      Math.round(PHASE1_CONFIG.bomber.enemyFriendlyBase + e.maxHp * PHASE1_CONFIG.bomber.enemyFriendlyHpRatio)
    );
    for (const other of this.enemies) {
      if (other === e || other.hp <= 0 || other.spawnWarn > 0) continue;
      const d = Math.hypot(other.x - e.x, other.y - e.y);
      if (d <= radius + other.r) {
        const a = Math.atan2(other.y - e.y, other.x - e.x);
        this.damageEnemy(
          other, friendlyDmg, false,
          Math.cos(a) * FEEL_CONFIG.knockback.splash,
          Math.sin(a) * FEEL_CONFIG.knockback.splash,
          other.x, other.y, UI_THEME.accentOrange,
          { isExplosion: true, chainDepth: 1 }
        );
      }
    }
  }

  private damageEnemy(
    e: Enemy,
    rawDmg: number,
    isCrit: boolean,
    knockX: number,
    knockY: number,
    hitX: number,
    hitY: number,
    sparkColor: number,
    opts?: {
      isLightning?: boolean;
      isExplosion?: boolean;
      isDrone?: boolean;
      weaponRef?: EquippedWeapon;
      weaponTier?: number;
      chainDepth?: number;
      attackerId?: string;
    }
  ): void {
    if (e.hp <= 0) return;
    const isLightning = Boolean(opts?.isLightning);
    const chainDepth = opts?.chainDepth ?? 0;
    const wepRef = opts?.weaponRef;
    const attackerId = opts?.attackerId ?? 'host';
    const attackerRp = attackerId !== 'host'
      ? this.remotePlayers.find(p => p.id === attackerId)
      : undefined;
    const attackerWs = attackerRp ? attackerRp.weaponSys : this.weaponSys;
    const wasShieldProtected = e.type !== 'boss' && (e.auraShielded || e.type === 'shielder');
    const actualDmg = e.applyHit(rawDmg, knockX, knockY, { isLightning });
    if (actualDmg > 0) {
      this.addEnemyThreat(e, attackerId, actualDmg);
    }

    // Phase 2 · 极寒减速阀：命中减速（Boss 抗性已在 Enemy.applySlow 内生效）
    if (wepRef && hasModule(wepRef, 'mod_cryo') && e.hp > 0) {
      const cryoCfg = MODULE_DEFS.mod_cryo.balanceConfig;
      e.applySlow(cryoCfg.duration, e.type === 'boss' ? cryoCfg.bossSlowMult : cryoCfg.slowMult);
    }

    // Phase 2 · 电弧导流器：直接命中时触发小型闪电链（冷却 0.8s，不递归）
    if (
      wepRef &&
      hasModule(wepRef, 'mod_chain') &&
      chainDepth < 1 &&
      e.hp > 0
    ) {
      if (!wepRef.moduleCds) wepRef.moduleCds = {};
      if ((wepRef.moduleCds.mod_chain ?? 0) <= 0) {
        const modCfg = MODULE_DEFS.mod_chain.balanceConfig;
        wepRef.moduleCds.mod_chain = MODULE_DEFS.mod_chain.cooldownSec;
        const maxR = modCfg.jumpRange;
        const maxR2 = maxR * maxR;
        const visited = new Set<Enemy>([e]);
        let currX = e.x;
        let currY = e.y;
        let modArcDmg = Math.max(1, Math.round(rawDmg * modCfg.dmgRatio));
        for (let jump = 0; jump < modCfg.maxJumps; jump++) {
          let next: Enemy | null = null;
          let bestD2 = maxR2;
          for (let i = 0; i < this.enemies.length; i++) {
            const other = this.enemies[i];
            if (other.hp <= 0 || other.spawnWarn > 0 || visited.has(other)) continue;
            const ox = other.x - currX;
            const oy = other.y - currY;
            const d2 = ox * ox + oy * oy;
            if (d2 < bestD2) { bestD2 = d2; next = other; }
          }
          if (!next) break;
          visited.add(next);
          attackerWs.lightnings.push({ x1: currX, y1: currY, x2: next.x, y2: next.y, life: 0.14 });
          next.applyShock(modCfg.shockDuration);
          this.damageEnemy(
            next, modArcDmg, false, 0, 0, next.x, next.y, UI_THEME.accentYellow,
            { isLightning: true, chainDepth: chainDepth + 1, attackerId }
          );
          currX = next.x;
          currY = next.y;
          modArcDmg = Math.max(1, Math.round(modArcDmg * 0.8));
        }
      }
    }

    const ang = knockX !== 0 || knockY !== 0 ? Math.atan2(knockY, knockX) : null;
    attackerWs.spawnParticles(
      hitX, hitY,
      isCrit ? UI_THEME.accentYellow : sparkColor,
      isCrit ? FEEL_CONFIG.particles.critCount : FEEL_CONFIG.particles.hitCount,
      FEEL_CONFIG.particles.hitSpeed,
      ang,
      1.5
    );

    if (!attackerRp) {
      if (isCrit) {
        sound.crit();
        this.addShake(this.shakeConfig.crit);
        this.triggerHitStop(FEEL_CONFIG.hitStop.critMs);
      } else {
        sound.hit();
        this.addShake(this.shakeConfig.hit);
        this.triggerHitStop(FEEL_CONFIG.hitStop.hitMs);
      }
    } else {
      this.queueCoopSfx(isCrit ? 'crit' : 'hit', hitX, hitY, attackerId);
    }

    const dmgColor = e.type === 'boss' && e.shielded
      ? '#cbd5e1'
      : isLightning && wasShieldProtected
        ? '#fef08a'
        : !isLightning && e.auraShielded
          ? '#93c5fd'
          : isCrit
            ? UI_THEME.accentYellowHex
            : UI_THEME.textPrimary;

    const dmgFx = isCrit ? `${actualDmg}!` : isLightning && wasShieldProtected ? `${actualDmg}⚡` : `${actualDmg}`;
    const dmgFxX = e.x + (Math.random() - 0.5) * 18;
    const dmgFxY = e.y - e.r - 6;
    this.spawnText(dmgFxX, dmgFxY, dmgFx, dmgColor, isCrit ? 20 : 14, isCrit);
    this.queueCoopFloat(dmgFxX, dmgFxY, dmgFx, dmgColor, isCrit ? 20 : 14, isCrit);

    if (attackerRp) {
      if (attackerRp.stats.lifesteal > 0 && attackerRp.hp < attackerRp.maxHp) {
        if (Math.random() * 100 < attackerRp.stats.lifesteal) {
          attackerRp.hp = Math.min(attackerRp.maxHp, attackerRp.hp + 1);
        }
      }
    } else if (this.player.stats.lifesteal > 0 && this.player.lifestealCd <= 0 && this.player.stats.hp < this.player.stats.maxHp) {
      if (Math.random() * 100 < this.player.stats.lifesteal) {
        this.player.stats.hp = Math.min(this.player.stats.maxHp, this.player.stats.hp + 1);
        this.player.lifestealCd = 0.14;
      }
    }
    if (!attackerRp && this.player.characterId === 'edis' && wepRef) {
      const cfg = HERO_PASSIVE_CONFIG.edis;
      const wepDef = WEAPON_DEFS[wepRef.defId];
      const arcMult = wepRef.defId === 'arc' ? cfg.arcWeaponResonanceMult : 1;
      const matchMult = wepDef.element === this.player.currentElement ? cfg.exclusiveMatchResonanceMult : 1;
      this.gainEdisResonance(cfg.resonancePerHit * arcMult * matchMult);
    }

    if (e.hp <= 0) {
      this.killsTotal += 1;
      if (attackerRp) {
        attackerRp.kills += 1;
      }
      const isBoss = e.type === 'boss';
      if (isBoss) {
        this.bossPylons = this.bossPylons.filter(p => p.owner !== e);
        this.bossLasers = this.bossLasers.filter(l => l.owner !== e);
        // Phase 2 · Boss 奖励：每位玩家必掉 1 个随机武器模块存入各自模块库
        const dropModId = getRandomModuleId(this.wave, this.player.stats.luck);
        this.weaponSys.addModule(dropModId);
        this.spawnText(e.x, e.y - e.r - 32, `击败 BOSS！获得模块：${MODULE_DEFS[dropModId].name}`, MODULE_DEFS[dropModId].hexColor, 18, true);
        for (const rp of this.remotePlayers) {
          rp.weaponSys.addModule(getRandomModuleId(this.wave, rp.stats.luck));
        }
      } else if (
        !this.training &&
        this.wave >= 3 &&
        e.gears > 0 &&
        (e.type === 'tank' || e.type === 'shielder') &&
        this.eliteModuleDropsThisWave < 1 &&
        Math.random() < Math.min(0.18, 0.06 + (attackerRp ? attackerRp.stats.luck : this.player.stats.luck) * 0.002)
      ) {
        // Phase 2 · 精英敌人奖励：第3波起重甲/护盾精英有几率掉落模块（每波上限1个，归击杀者）
        this.eliteModuleDropsThisWave += 1;
        const dropLuck = attackerRp ? attackerRp.stats.luck : this.player.stats.luck;
        const dropModId = getRandomModuleId(this.wave, dropLuck);
        attackerWs.addModule(dropModId);
        this.spawnText(e.x, e.y - e.r - 28, `精英掉落：${MODULE_DEFS[dropModId].name}`, MODULE_DEFS[dropModId].hexColor, 16, true);
      }

      // 自爆电容怪死亡：先进入短暂预警再爆炸，确保玩家能躲避并可利用其炸怪
      if (e.type === 'bomber' && e.fuseState === 'none') {
        e.triggerBomberFuse(PHASE1_CONFIG.bomber.deathFuseDuration, true);
      }

      // Phase 1 · 无人机 IV 阶质变：击杀进入短时过载连射
      if (opts?.isDrone && opts.weaponRef && (opts.weaponTier ?? 1) >= PHASE1_CONFIG.drone.overdriveTier) {
        opts.weaponRef.overdriveTimer = PHASE1_CONFIG.drone.overdriveDuration;
      }

      // Phase 2 · 爆裂聚能芯：击杀触发有限范围爆破（冷却 0.45s，共享连锁深度与每秒预算）
      if (
        !isBoss &&
        wepRef &&
        hasModule(wepRef, 'mod_blast') &&
        chainDepth < 1 &&
        this.killBlastCountInWindow < PHASE1_CONFIG.blast.killBlastMaxPerSec
      ) {
        if (!wepRef.moduleCds) wepRef.moduleCds = {};
        if ((wepRef.moduleCds.mod_blast ?? 0) <= 0) {
          wepRef.moduleCds.mod_blast = MODULE_DEFS.mod_blast.cooldownSec;
          this.killBlastCountInWindow += 1;
          const bCfg = MODULE_DEFS.mod_blast.balanceConfig;
          const hasArcSyn = hasModule(wepRef, 'mod_chain');
          const rMod = bCfg.radius;
          const baseModDmg = Math.min(
            PHASE1_CONFIG.blast.maxExplosionDmgCap,
            Math.max(12, Math.round(actualDmg * bCfg.dmgRatio))
          );
          this.killRings.push({
            x: e.x, y: e.y, rStart: 10, rEnd: rMod,
            life: 0.19, maxLife: 0.19, color: hasArcSyn ? 0xfacc15 : 0xf97316, lineW: 2.5, alpha: 0.72
          });
          for (let i = 0; i < this.enemies.length; i++) {
            const other = this.enemies[i];
            if (other === e || other.hp <= 0 || other.spawnWarn > 0) continue;
            const ox = other.x - e.x;
            const oy = other.y - e.y;
            const hitR = rMod + other.r;
            if (ox * ox + oy * oy <= hitR * hitR) {
              const d = Math.hypot(ox, oy) || 1;
              let finalDmg = baseModDmg;
              if (hasArcSyn && other.shockTimer > 0) {
                finalDmg = Math.round(finalDmg * bCfg.synergyShockBonus);
                other.applyShock(other.shockTimer + bCfg.synergyShockExtend);
              }
              this.damageEnemy(
                other, finalDmg, false,
                (ox / d) * FEEL_CONFIG.knockback.splash * 0.55,
                (oy / d) * FEEL_CONFIG.knockback.splash * 0.55,
                other.x, other.y, hasArcSyn ? UI_THEME.accentYellow : UI_THEME.accentOrange,
                { isExplosion: true, chainDepth: chainDepth + 1 }
              );
            }
          }
        }
      }

      // Phase 1 · 电弧法杖 IV 阶质变：击杀后二次传导至附近最多 2 个未死目标（O(N) 平方距离扫描，无 filter/sort 分配）
      if (
        isLightning &&
        (opts?.weaponTier ?? 1) >= PHASE1_CONFIG.arc.deathChainTier &&
        chainDepth < 1
      ) {
        const maxR = PHASE1_CONFIG.arc.deathChainRadius;
        const maxR2 = maxR * maxR;
        let t1: Enemy | null = null;
        let d1 = maxR2;
        let t2: Enemy | null = null;
        let d2 = maxR2;
        for (let i = 0; i < this.enemies.length; i++) {
          const other = this.enemies[i];
          if (other === e || other.hp <= 0 || other.spawnWarn > 0) continue;
          const ox = other.x - e.x;
          const oy = other.y - e.y;
          const dSq = ox * ox + oy * oy;
          if (dSq > maxR2) continue;
          if (dSq < d1) {
            t2 = t1; d2 = d1;
            t1 = other; d1 = dSq;
          } else if (dSq < d2) {
            t2 = other; d2 = dSq;
          }
        }
        const deathArcDmg = Math.max(1, Math.round(rawDmg * PHASE1_CONFIG.arc.deathChainDmgRatio));
        const targets = t2 ? [t1!, t2] : t1 ? [t1] : [];
        for (const t of targets) {
          this.weaponSys.lightnings.push({ x1: e.x, y1: e.y, x2: t.x, y2: t.y, life: 0.16 });
          t.applyShock(PHASE1_CONFIG.arc.shockDuration);
          this.damageEnemy(
            t, deathArcDmg, false, 0, 0, t.x, t.y, UI_THEME.accentYellow,
            { isLightning: true, weaponTier: opts?.weaponTier, chainDepth: chainDepth + 1 }
          );
        }
      }

      // Phase 1 任务 D · 清屏机制：连锁引爆（爆破击杀或爆破羁绊>=2 时有概率触发，限深度与每秒频次）
      const blastTags = this.weaponSys.getTagCounts()['爆破'];
      const canChainBlast =
        !isBoss &&
        (opts?.isExplosion || blastTags >= 2) &&
        chainDepth < PHASE1_CONFIG.blast.killBlastMaxDepth &&
        this.killBlastCountInWindow < PHASE1_CONFIG.blast.killBlastMaxPerSec &&
        Math.random() < (opts?.isExplosion ? PHASE1_CONFIG.blast.killBlastChance : PHASE1_CONFIG.blast.killBlastChance * 0.6);

      if (canChainBlast) {
        this.killBlastCountInWindow += 1;
        const rBlast = PHASE1_CONFIG.blast.killBlastRadius;
        const blastDmg = Math.min(
          PHASE1_CONFIG.blast.maxExplosionDmgCap,
          Math.max(14, Math.round(actualDmg * PHASE1_CONFIG.blast.killBlastDmgRatio + e.maxHp * 0.18))
        );
        this.killRings.push({
          x: e.x, y: e.y, rStart: 12, rEnd: rBlast,
          life: 0.2, maxLife: 0.2, color: UI_THEME.accentOrange, lineW: 2.5, alpha: 0.65
        });
        for (let i = 0; i < this.enemies.length; i++) {
          const other = this.enemies[i];
          if (other === e || other.hp <= 0 || other.spawnWarn > 0) continue;
          const ox = other.x - e.x;
          const oy = other.y - e.y;
          const hitR = rBlast + other.r;
          if (ox * ox + oy * oy <= hitR * hitR) {
            const d = Math.hypot(ox, oy) || 1;
            this.damageEnemy(
              other, blastDmg, false,
              (ox / d) * FEEL_CONFIG.knockback.splash * 0.65,
              (oy / d) * FEEL_CONFIG.knockback.splash * 0.65,
              other.x, other.y, UI_THEME.accentOrange,
              { isExplosion: true, chainDepth: chainDepth + 1 }
            );
          }
        }
      }

      // 次级连锁击杀减少粒子发射，降低 W16+ 掉帧
      this.weaponSys.spawnParticles(
        e.x, e.y,
        isBoss ? UI_THEME.accentYellow : UI_THEME.accentOrange,
        isBoss ? FEEL_CONFIG.particles.bossKillCount : chainDepth >= 1 ? 5 : FEEL_CONFIG.particles.killCount,
        isBoss ? FEEL_CONFIG.particles.boomSpeed : 185
      );
      // 极轻量的击杀细环反馈
      this.killRings.push({
        x: e.x,
        y: e.y,
        rStart: isBoss ? 26 : 12,
        rEnd: isBoss ? 98 : 34,
        life: isBoss ? 0.28 : 0.15,
        maxLife: isBoss ? 0.28 : 0.15,
        color: isBoss ? UI_THEME.accentYellow : UI_THEME.accentOrange,
        lineW: isBoss ? 3 : 1.5,
        alpha: isBoss ? 0.52 : 0.34
      });
      if (isBoss) {
        sound.boom();
        this.addShake(this.shakeConfig.bossKill);
        this.triggerHitStop(FEEL_CONFIG.hitStop.bossKillMs);
      } else {
        this.addShake(this.shakeConfig.kill);
        this.triggerHitStop(FEEL_CONFIG.hitStop.killMs);
      }

      // 边界外惩罚怪（gears=0 且 xp=0）不生成掉落物，防止边界外刷齿轮与经验合成金武
      // 所有掉落补给均钳制在安全区内，确保毒圈内保持空无一物
      if (e.gears > 0 || e.xp > 0) {
        const dropMargin = 24;
        const dropCount = isBoss ? 12 : Math.max(1, Math.min(4, e.gears));
        const each = Math.max(1, Math.round(e.gears / dropCount));
        for (let i = 0; i < dropCount; i++) {
          const a = Math.random() * Math.PI * 2;
          const dx = clamp(e.x + Math.cos(a) * 14, -WORLD_SAFE_HALF_W + dropMargin, WORLD_SAFE_HALF_W - dropMargin);
          const dy = clamp(e.y + Math.sin(a) * 14, -WORLD_SAFE_HALF_H + dropMargin, WORLD_SAFE_HALF_H - dropMargin);
          this.pickups.push(new Pickup('gear', dx, dy, each, i === 0 ? e.xp : 0));
        }
        if (Math.random() < 0.085 + this.player.stats.luck * 0.003) {
          const hx = clamp(e.x, -WORLD_SAFE_HALF_W + dropMargin, WORLD_SAFE_HALF_W - dropMargin);
          const hy = clamp(e.y, -WORLD_SAFE_HALF_H + dropMargin, WORLD_SAFE_HALF_H - dropMargin);
          this.pickups.push(new Pickup('heal', hx, hy, 10, 0));
        }
      }
    }
  }

  /** Phase 4 · 伊迪斯主动技能：元素大轮盘（需解锁至少 3 个元素后可用） */
  private activateElementWheel(): void {
    if (this.player.characterId !== 'edis') return;
    const cfg = HERO_PASSIVE_CONFIG.edis;
    if (this.player.unlockedElements.length < cfg.wheelMinElements) {
      this.spawnText(
        this.player.x, this.player.y - 48,
        `需解锁 ${cfg.wheelMinElements} 个元素后启用元素大轮盘（当前 ${this.player.unlockedElements.length}/${cfg.wheelMinElements}）`,
        UI_THEME.accentYellowHex, 15
      );
      return;
    }
    if (this.player.wheelTimer > 0 || this.player.wheelCd > 0) return;
    this.player.wheelTimer = cfg.wheelDuration;
    this.player.wheelCd = cfg.wheelCooldown;
    this.player.wheelStepTimer = cfg.wheelSwitchInterval;
    this.player.wheelElementGain = { fire: 0, ice: 0, lightning: 0, earth: 0 };
    sound.unlock();
    sound.boom();
    this.spawnText(this.player.x, this.player.y - 52, '✦ 元素大轮盘启动！', ELEMENT_META[this.player.currentElement].hex, 19, true);
    this.triggerElementBurst(this.player.currentElement, false, true);
  }

  /** Phase 4 · 伊迪斯被动：积累元素共鸣，满 100 自动触发对应元素爆发 */
  private gainEdisResonance(rawAmount: number): void {
    if (this.player.characterId !== 'edis' || rawAmount <= 0) return;
    const cfg = HERO_PASSIVE_CONFIG.edis;
    const mult = this.player.wheelTimer > 0 ? cfg.wheelResonanceMult : 1;
    const gain = rawAmount * mult;
    this.player.resonance += gain;
    if (this.player.wheelTimer > 0) {
      this.player.wheelElementGain[this.player.currentElement] += gain;
    }
    if (this.player.resonance >= cfg.resonanceMax) {
      this.player.resonance -= cfg.resonanceMax;
      this.triggerElementBurst(this.player.currentElement, false, false);
    }
  }

  /** Phase 4 · 伊迪斯四元素爆发（共鸣爆发 / 大轮盘脉冲 / 终结强化法阵） */
  private triggerElementBurst(el: ElementType, isEnhanced: boolean, isPulse: boolean): void {
    const cfg = HERO_PASSIVE_CONFIG.edis;
    const meta = ELEMENT_META[el];
    const dmgScale = Math.max(0.25, 1 + this.player.stats.dmgPct / 100);
    const basePower = Math.max(12, Math.round((24 + this.wave * 3.2) * dmgScale));
    const dmgMult = isEnhanced ? cfg.wheelFinalDmgRatio : isPulse ? cfg.wheelPulseDmgRatio : 1;
    const radiusMult = isEnhanced ? cfg.wheelFinalRadiusRatio : isPulse ? cfg.wheelPulseRadiusRatio : 1;

    this.player.elementBurstFlash = 1;
    this.player.elementBurstColor = meta.color;
    this.addShake(isEnhanced ? this.shakeConfig.boom : this.shakeConfig.kill);

    if (el === 'fire') {
      const r = cfg.fireRadius * radiusMult;
      const dmg = Math.round(basePower * cfg.fireDmgRatio * dmgMult);
      const burnDps = Math.round(basePower * cfg.fireBurnDpsRatio * (isEnhanced ? 1.5 : 1));
      sound.boom();
      this.killRings.push({ x: this.player.x, y: this.player.y, rStart: 18, rEnd: r, life: 0.34, maxLife: 0.34, color: meta.color, lineW: isEnhanced ? 6 : 4, alpha: 0.85 });
      this.weaponSys.spawnParticles(this.player.x, this.player.y, meta.color, isEnhanced ? 24 : 14, 240);
      for (const e of this.enemies) {
        if (e.hp <= 0 || e.spawnWarn > 0) continue;
        if (Math.hypot(e.x - this.player.x, e.y - this.player.y) <= r + e.r) {
          e.applyBurn(cfg.fireBurnSec, burnDps);
          this.damageEnemy(e, dmg, isEnhanced, 0, 0, e.x, e.y, meta.color);
        }
      }
    } else if (el === 'ice') {
      const r = cfg.iceRadius * radiusMult;
      const dmg = Math.round(basePower * cfg.iceDmgRatio * dmgMult);
      sound.shield();
      this.killRings.push({ x: this.player.x, y: this.player.y, rStart: 18, rEnd: r, life: 0.36, maxLife: 0.36, color: meta.color, lineW: isEnhanced ? 6 : 4, alpha: 0.85 });
      this.weaponSys.spawnParticles(this.player.x, this.player.y, meta.color, isEnhanced ? 22 : 12, 220);
      for (const e of this.enemies) {
        if (e.hp <= 0 || e.spawnWarn > 0) continue;
        if (Math.hypot(e.x - this.player.x, e.y - this.player.y) <= r + e.r) {
          e.applySlow(cfg.iceSlowSec * (isEnhanced ? 1.4 : 1), cfg.iceSlowMult);
          this.damageEnemy(e, dmg, isEnhanced, 0, 0, e.x, e.y, meta.color);
        }
      }
    } else if (el === 'lightning') {
      const maxTargets = isEnhanced ? cfg.lightningTargets + 4 : isPulse ? Math.max(3, cfg.lightningTargets - 1) : cfg.lightningTargets;
      const dmg = Math.round(basePower * cfg.lightningDmgRatio * dmgMult);
      const range = cfg.lightningRange * radiusMult;
      sound.zap();
      const candidates = this.enemies
        .filter(e => e.hp > 0 && e.spawnWarn <= 0 && Math.hypot(e.x - this.player.x, e.y - this.player.y) <= range + e.r)
        .sort((a, b) => Math.hypot(a.x - this.player.x, a.y - this.player.y) - Math.hypot(b.x - this.player.x, b.y - this.player.y))
        .slice(0, maxTargets);
      let prevX = this.player.x;
      let prevY = this.player.y;
      for (const e of candidates) {
        this.weaponSys.lightnings.push({ x1: prevX, y1: prevY, x2: e.x, y2: e.y, life: 0.22 });
        e.applyShock(PHASE1_CONFIG.arc.shockDuration);
        this.damageEnemy(e, dmg, isEnhanced, 0, 0, e.x, e.y, meta.color, { isLightning: true });
        prevX = e.x;
        prevY = e.y;
      }
    } else {
      const r = cfg.earthRadius * radiusMult;
      const dmg = Math.round(basePower * cfg.earthDmgRatio * dmgMult);
      const kb = cfg.earthKnockback * (isEnhanced ? 1.35 : 1);
      sound.boom();
      this.killRings.push({ x: this.player.x, y: this.player.y, rStart: 18, rEnd: r, life: 0.34, maxLife: 0.34, color: meta.color, lineW: isEnhanced ? 6 : 4, alpha: 0.85 });
      this.weaponSys.spawnParticles(this.player.x, this.player.y, meta.color, isEnhanced ? 24 : 14, 210);
      for (const e of this.enemies) {
        if (e.hp <= 0 || e.spawnWarn > 0) continue;
        const dx = e.x - this.player.x;
        const dy = e.y - this.player.y;
        const d = Math.hypot(dx, dy);
        if (d <= r + e.r) {
          const nx = d > 0.001 ? dx / d : 1;
          const ny = d > 0.001 ? dy / d : 0;
          this.damageEnemy(e, dmg, isEnhanced, nx * kb, ny * kb, e.x, e.y, meta.color);
        }
      }
    }

    if (isEnhanced) {
      this.spawnText(this.player.x, this.player.y - 54, `✦ 强化${meta.name}法阵爆发！`, meta.hex, 20, true);
    } else if (!isPulse) {
      this.spawnText(this.player.x, this.player.y - 46, `${meta.name}共鸣！`, meta.hex, 16, true);
    }
  }

  private damagePlayer(rawDmg: number): void {
    if (this.localDowned || this.player.invuln > 0) return;
    if (Math.random() * 100 < this.player.stats.dodge) {
      this.spawnText(this.player.x, this.player.y - 34, '闪避!', UI_THEME.accentCyanHex, 16);
      sound.shield();
      this.player.invuln = 0.28;
      return;
    }

    const armor = this.getEffectiveArmor();
    const reduce = armor >= 0 ? armor / (armor + 15) : -Math.abs(armor) / 15;
    let dmg = Math.max(1, Math.round(rawDmg * (1 - reduce)));
    if (this.player.characterId === 'tech_genius' && this.player.stats.maxShield > 0 && this.player.stats.shield <= 0) {
      dmg = Math.max(1, Math.round(dmg * HERO_PASSIVE_CONFIG.tech_genius.brokenShieldDmgTakenMult));
    }
    this.player.shieldRegenDelay = this.player.shieldRegenDelayCfg;
    this.player.invuln = 0.52;
    this.player.hurtFlash = FEEL_CONFIG.visual.playerFlashSec;
    this.player.squash = FEEL_CONFIG.visual.squashScale + 0.08;
    this.addShake(this.shakeConfig.hurt);
    this.triggerHitStop(FEEL_CONFIG.hitStop.hitMs);

    if (this.player.stats.shield > 0) {
      const absorbed = Math.min(this.player.stats.shield, dmg);
      this.player.stats.shield -= absorbed;
      dmg -= absorbed;
      sound.shield();
      this.spawnText(this.player.x, this.player.y - 36, `-${absorbed}护盾`, UI_THEME.accentCyanHex, 15);
      this.weaponSys.spawnParticles(this.player.x, this.player.y, UI_THEME.accentCyan, 8, 140);
    }
    if (dmg > 0) {
      this.player.stats.hp -= dmg;
      sound.hurt();
      this.spawnText(this.player.x, this.player.y - 52, `-${dmg}`, UI_THEME.accentRedHex, 18);
      this.weaponSys.spawnParticles(this.player.x, this.player.y, UI_THEME.accentRed, 10, 170);
    }
    this.triggerReactiveShieldPulse();
    if (this.player.stats.hp <= 0) {
      this.player.stats.hp = 0;
      if (this.coopRole === 'host' && this.remotePlayers.length > 0) {
        if (!this.localDowned) {
          this.localDowned = true;
          this.localReviveProgress = 0;
          this.spawnText(this.player.x, this.player.y - 44, '倒地！队友进圈拉人', UI_THEME.accentCyanHex, 18);
        }
        const allDowned = this.remotePlayers.every(p => p.downed);
        if (allDowned) {
          this.goGameOver(false);
        }
      } else {
        this.goGameOver(false);
      }
    }
  }

  private gainXp(amt: number): void {
    this.xp += amt;
    while (this.xp >= this.nextXp) {
      this.xp -= this.nextXp;
      this.level += 1;
      this.pendingLevelUps += 1;
      this.nextXp = Math.round(this.nextXp * 1.38 + 8);
      if (
        this.player.characterId === 'edis' &&
        HERO_PASSIVE_CONFIG.edis.elementUnlockLevels.includes(this.level) &&
        this.player.unlockedElements.length < ELEMENT_ORDER.length
      ) {
        this.openElementUnlockModal();
      }
    }
  }

  /** 伊迪斯升级选择新元素弹窗（Lv.2 / Lv.4 / Lv.6 各解锁 1 个） */
  private openElementUnlockModal(): void {
    const locked = ELEMENT_ORDER.filter(el => !this.player.unlockedElements.includes(el));
    if (locked.length === 0) return;
    const prevMode = this.mode;
    this.mode = 'paused';
    this.clearModal();
    this.addModalPanel(220, 180, 840, 320, UI_THEME.accentPurple, 52);

    const f = { fontFamily: UI_THEME.font, fontStyle: 'bold' };
    const title = this.add.text(GAME_WIDTH / 2, 228, `✦ 元素觉醒 · 选择第 ${this.player.unlockedElements.length + 1} 个元素`, {
      ...f, fontSize: '22px', color: UI_THEME.accentPurpleHex
    }).setOrigin(0.5).setDepth(44);
    const sub = this.add.text(GAME_WIDTH / 2, 266, `解锁 3 个元素后，主动技「元素大轮盘」[E/右滑] 同步开放`, {
      ...f, fontSize: '13px', color: UI_THEME.textSecondary
    }).setOrigin(0.5).setDepth(44);
    this.modalObjects.push(title, sub);

    const descMap: Record<ElementType, string> = {
      fire: '范围爆发 + 灼烧持续掉血',
      ice: '冰霜冲击波 + 减速控场',
      lightning: '连锁闪电 + 感电易伤',
      earth: '地面震荡 + 强力击退'
    };
    const gap = 220;
    const startX = GAME_WIDTH / 2 - ((locked.length - 1) * gap) / 2;
    locked.forEach((el, idx) => {
      const meta = ELEMENT_META[el];
      const bx = startX + idx * gap;
      const btn = createIndustrialButton(
        this, bx, 355, 196, 86,
        `${meta.name}元素`, 'info',
        () => {
          this.player.unlockElement(el);
          sound.unlock();
          sound.buy();
          this.clearModal();
          this.mode = prevMode === 'paused' ? 'playing' : prevMode;
          this.spawnText(this.player.x, this.player.y - 52, `觉醒新元素：${meta.name}！`, meta.hex, 20, true);
          if (this.player.unlockedElements.length === HERO_PASSIVE_CONFIG.edis.wheelMinElements) {
            this.spawnText(this.player.x, this.player.y - 80, '✦ 主动技「元素大轮盘」已解锁！[E/右滑]', UI_THEME.accentCyanHex, 18, true);
          }
        },
        { fontSize: 18, depth: 45 }
      );
      const dt = this.add.text(bx, 418, descMap[el], {
        ...f, fontSize: '12px', color: meta.hex
      }).setOrigin(0.5).setDepth(44);
      this.modalObjects.push(btn.container, dt);
    });
  }

  private hitBossPylon(p: BossPylon, dmg: number): void {
    if (p.hp <= 0) return;
    p.hp -= dmg;
    p.flash = 0.08;
    sound.hit();
    this.weaponSys.spawnParticles(p.x, p.y, UI_THEME.accentYellow, 5, 130);
    this.spawnText(p.x, p.y - p.r - 6, `${dmg}`, UI_THEME.accentYellowHex, 13);
    if (p.hp <= 0) {
      sound.boom();
      this.addShake(this.shakeConfig.kill);
      this.weaponSys.spawnParticles(p.x, p.y, UI_THEME.accentCyan, 12, 180);
      const remaining = this.bossPylons.filter(other => other !== p && other.owner === p.owner && other.hp > 0);
      if (remaining.length === 0 && p.owner.hp > 0) {
        p.owner.shielded = false;
        p.owner.paralyze(2.0);
        this.spawnText(p.owner.x, p.owner.y - p.owner.r - 28, '⚡ 破防！瘫痪 2s', UI_THEME.accentCyanHex, 20, true);
      }
    }
  }

  private hitBeacon(b: EnergyBeacon): void {
    const broken = b.hit();
    this.weaponSys.spawnParticles(b.x, b.y, UI_THEME.accentGreen, 4, 90);
    if (broken) {
      sound.buy();
      this.weaponSys.spawnParticles(b.x, b.y, UI_THEME.accentYellow, 12, 160);
      this.pickups.push(new Pickup('heal', b.x - 10, b.y, 12, 0));
      this.pickups.push(new Pickup('gear', b.x + 12, b.y, 4 + Math.floor(Math.random() * 4), 5));
    }
  }

  public update(_time: number, delta: number): void {
    const dt = Math.min(MAX_DT, delta / 1000);
    this.lastFrameDt = dt;
    this.animT += dt;
    this.frameFloatTextCount = 0;

    syncHudState(this.mode, this.settings.muted, this.training);

    if (isGamepadPausePressed()) {
      this.togglePause();
    }

    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * this.shakeConfig.decayPerSec);
    }
    if (this.hitStopCooldown > 0) {
      this.hitStopCooldown = Math.max(0, this.hitStopCooldown - dt);
    }

    if (this.coopRole === 'host' && (this.mode === 'shop' || (this.mode === 'inventory' && this.returnMode === 'shop'))) {
      this.shopAutoTimer = Math.max(0, this.shopAutoTimer - dt);
      if (this.shopTimerText?.active) {
        this.shopTimerText.setText(`联机自动开波：${Math.ceil(this.shopAutoTimer)}s`);
      }
      if (this.shopAutoTimer <= 0) {
        if (this.shopFromLevelUp) {
          this.shopFromLevelUp = false;
          this.clearModal();
          this.mode = 'playing';
        } else {
          this.startWave(this.wave + 1);
        }
      }
    }

    if (this.mode === 'playing') {
      if (this.coopRole === 'guest') {
        this.stepGuestInput(dt);
      } else if (this.hitStopTimer > 0) {
        this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      } else {
        this.stepGameplay(dt);
        if (this.coopRole === 'host') {
          this.stepCoopHost(dt);
        }
      }
    } else if (this.coopRole === 'host') {
      // 房主在商店/升级/暂停界面仍以 10Hz 广播状态，让客机保持同步不假死
      this.netSyncTimer -= dt;
      if (this.netSyncTimer <= 0) {
        this.netSyncTimer = 0.1;
        this.broadcastCoopSnapshot();
      }
    }

    this.renderFrame();
  }

  private stepGuestInput(dt: number): void {
    let mx = 0;
    let my = 0;
    if (this.cursors?.up.isDown || this.wasd?.W.isDown) my -= 1;
    if (this.cursors?.down.isDown || this.wasd?.S.isDown) my += 1;
    if (this.cursors?.left.isDown || this.wasd?.A.isDown) mx -= 1;
    if (this.cursors?.right.isDown || this.wasd?.D.isDown) mx += 1;
    if (mobileInput.active) {
      mx = mobileInput.mx;
      my = mobileInput.my;
    } else if (this.touchFollow.active && !this.settings.showJoystick) {
      const wp = this.cameras.main.getWorldPoint(this.touchFollow.sx, this.touchFollow.sy);
      const dx = wp.x - this.player.x;
      const dy = wp.y - this.player.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 18) {
        const scale = Math.min(1, dist / 65);
        mx = (dx / dist) * scale;
        my = (dy / dist) * scale;
      }
    } else if (this.drag.active && Math.hypot(this.drag.dx, this.drag.dy) > 8) {
      mx = this.drag.dx / 46;
      my = this.drag.dy / 46;
    } else if (mx === 0 && my === 0) {
      const gp = readGamepadMove();
      mx = gp.mx;
      my = gp.my;
    }
    const inputChanged = Math.abs(mx - this.lastGuestMx) > 0.01 || Math.abs(my - this.lastGuestMy) > 0.01;
    this.netSyncTimer -= dt;
    if (inputChanged || this.netSyncTimer <= 0) {
      this.netSyncTimer = 0.05;
      this.lastGuestMx = mx;
      this.lastGuestMy = my;
      coopNet.sendInput(mx, my);
    }

    // 轻量本地预测 + 平滑修正到房主权威位置（倒地时不预测移动）
    if (!this.localDowned) {
      const len = Math.hypot(mx, my);
      if (len > 0.01) {
        const nx = len > 1 ? mx / len : mx;
        const ny = len > 1 ? my / len : my;
        const spd = this.player.stats.baseSpeed * Math.max(0.55, 1 + this.player.stats.speedPct / 100);
        this.player.x += nx * spd * dt;
        this.player.y += ny * spd * dt;
      }
    }
    if (this.guestHasTarget) {
      const dist = Math.hypot(this.guestTargetX - this.player.x, this.guestTargetY - this.player.y);
      if (dist > 180) {
        this.player.x = this.guestTargetX;
        this.player.y = this.guestTargetY;
      } else {
        // 小误差放缓拉回，减少高 RTT 下的粘滞与回弹感
        const rate = dist < 28 ? 2.5 : 8;
        const corr = Math.min(1, 1 - Math.exp(-rate * dt));
        this.player.x += (this.guestTargetX - this.player.x) * corr;
        this.player.y += (this.guestTargetY - this.player.y) * corr;
      }
    }

    const targetCamX = this.player.x - GAME_WIDTH / 2;
    const targetCamY = this.player.y - GAME_HEIGHT / 2;
    const camLerp = Math.min(1, dt * 8);
    this.camX += (targetCamX - this.camX) * camLerp;
    this.camY += (targetCamY - this.camY) * camLerp;

    for (const f of this.floatTexts) {
      f.life -= dt;
      f.wy -= 48 * dt;
      f.obj.setAlpha(Math.max(0, f.life / f.maxLife));
      if (f.life <= 0) f.obj.destroy();
    }
    this.floatTexts = this.floatTexts.filter(f => f.life > 0);
  }

  private damageRemotePlayer(rp: RemotePlayerState, rawDmg: number, hurtCdSec: number): void {
    rp.hurtCd = hurtCdSec;
    rp.hurtFlash = 0.14;
    let dmg = Math.max(0, rawDmg);
    if (rp.shield > 0) {
      const absorbed = Math.min(rp.shield, dmg);
      rp.shield -= absorbed;
      dmg -= absorbed;
      if (absorbed > 0) {
        this.queueCoopSfx('shield', rp.x, rp.y, rp.id, true);
        this.queueCoopFloat(rp.x, rp.y - 36, `-${Math.round(absorbed)}护盾`, UI_THEME.accentCyanHex, 16, true, true);
      }
    }
    if (dmg > 0) {
      rp.hp = Math.max(0, rp.hp - dmg);
      this.queueCoopSfx('hurt', rp.x, rp.y, rp.id, true);
      this.queueCoopFloat(rp.x, rp.y - 52, `-${Math.round(dmg)}`, UI_THEME.accentRedHex, 19, true, true);
    }
    if (rp.hp <= 0) {
      rp.downed = true;
      rp.reviveProgress = 0;
      const msg = `${rp.name} 倒地！队友进圈救援`;
      this.spawnText(rp.x, rp.y - 40, msg, UI_THEME.accentCyanHex, 16);
      this.queueCoopSfx('hurt', rp.x, rp.y, rp.id, true);
      this.queueCoopSfx('boom', rp.x, rp.y, rp.id, true);
      this.queueCoopFloat(rp.x, rp.y - 40, msg, UI_THEME.accentCyanHex, 17, true, true);
    }
  }

  /** M3.2 累加精英怪/Boss 伤害仇恨（仅联机房主且存在远程玩家时启用） */
  private addEnemyThreat(e: Enemy, attackerId: string, amount: number): void {
    if (this.coopRole !== 'host' || this.remotePlayers.length === 0 || amount <= 0) return;
    if (e.type !== 'boss' && e.type !== 'tank' && e.type !== 'shielder') return;
    let state = this.enemyTargets.get(e);
    if (!state) {
      state = { targetId: attackerId, lockTimer: 0, threats: new Map<string, number>() };
      this.enemyTargets.set(e, state);
    }
    state.threats.set(attackerId, (state.threats.get(attackerId) ?? 0) + amount);
  }

  /** M3.2 多目标仇恨选择（普通怪最近距离 + 精英/Boss 伤害仇恨与衰减，含锁定时间与迟滞防抖动） */
  private pickEnemyTarget(e: Enemy, dt: number): { x: number; y: number } {
    if (this.coopRole !== 'host' || this.remotePlayers.length === 0) {
      return { x: this.player.x, y: this.player.y };
    }
    const candidates: Array<{ id: string; x: number; y: number; dist: number; score: number }> = [];
    if (!this.localDowned) {
      candidates.push({
        id: 'host',
        x: this.player.x,
        y: this.player.y,
        dist: Math.hypot(this.player.x - e.x, this.player.y - e.y),
        score: 0
      });
    }
    for (const rp of this.remotePlayers) {
      if (!rp.downed) {
        candidates.push({
          id: rp.id,
          x: rp.x,
          y: rp.y,
          dist: Math.hypot(rp.x - e.x, rp.y - e.y),
          score: 0
        });
      }
    }
    if (candidates.length === 0) {
      return { x: this.player.x, y: this.player.y };
    }

    const isBoss = e.type === 'boss';
    const isElite = isBoss || e.type === 'tank' || e.type === 'shielder';
    let state = this.enemyTargets.get(e);
    if (!state) {
      state = { targetId: candidates[0].id, lockTimer: 0, threats: new Map<string, number>() };
      this.enemyTargets.set(e, state);
    }

    if (isElite && state.threats.size > 0) {
      const decay = Math.exp(-0.18 * dt);
      for (const [id, val] of state.threats) {
        const nextVal = val * decay;
        if (nextVal < 0.5) state.threats.delete(id);
        else state.threats.set(id, nextVal);
      }
    }

    if (isElite) {
      const threatWeight = isBoss ? 1.0 : 0.85;
      const distBonusWeight = isBoss ? 0.25 : 0.45;
      for (const c of candidates) {
        const threat = state.threats.get(c.id) ?? 0;
        const proxBonus = Math.max(0, 650 - c.dist) * distBonusWeight;
        c.score = threat * threatWeight + proxBonus;
      }
      candidates.sort((a, b) => b.score - a.score);
    } else {
      candidates.sort((a, b) => a.dist - b.dist);
    }

    const best = candidates[0];
    const lockDuration = isBoss ? 2.0 : isElite ? 1.5 : 1.2;
    const switchHysteresis = isBoss ? 150 : 120;

    state.lockTimer = Math.max(0, state.lockTimer - dt);
    const current = candidates.find(c => c.id === state.targetId);
    if (current) {
      if (state.lockTimer > 0) {
        return { x: current.x, y: current.y };
      }
      if (isElite) {
        if (best.score < current.score * 1.18 + 15) {
          return { x: current.x, y: current.y };
        }
      } else if (best.dist + switchHysteresis >= current.dist) {
        return { x: current.x, y: current.y };
      }
    }

    state.targetId = best.id;
    state.lockTimer = lockDuration;
    return { x: best.x, y: best.y };
  }

  /** M3.3 房主权威驱动每位远程玩家的完整武器系统：与房主共用同一套武器、模块、协同与弹道逻辑 */
  private stepRemotePlayerWeapons(rp: RemotePlayerState, dt: number): void {
    const hero = HERO_POOL.find(h => h.id === rp.characterId);
    const actor = {
      id: rp.id,
      x: rp.x,
      y: rp.y,
      stats: rp.stats,
      weaponSys: rp.weaponSys,
      isMage: Boolean(hero?.isMage),
      isHost: false
    };
    this.stepWeaponsForActor(actor, dt);
    this.stepBulletsForActor(actor, dt);
    rp.weaponSys.updateFx(dt);
  }

  private nextGuestReqId(): string {
    this.guestReqSeq += 1;
    return `${coopNet.myId}-${Date.now()}-${this.guestReqSeq}`;
  }

  private rollLevelUpOptions(): NetLevelUpPick[] {
    return [...LEVELUP_POOL]
      .sort(() => Math.random() - 0.5)
      .slice(0, 3)
      .map(opt => {
        const roll = Math.random();
        const tier: WeaponTier = roll > 0.9 ? 4 : roll > 0.65 ? 3 : roll > 0.35 ? 2 : 1;
        return { name: opt.name, desc: opt.desc, tier, stats: { ...opt.stats } };
      });
  }

  private applyStatDeltaToRemote(rp: RemotePlayerState, delta: StatDelta): void {
    const s = rp.stats;
    if (delta.maxHp) {
      s.maxHp = Math.max(10, s.maxHp + delta.maxHp);
      s.hp = Math.min(s.maxHp, s.hp + delta.maxHp);
      rp.maxHp = s.maxHp;
      rp.hp = Math.min(rp.maxHp, rp.hp + delta.maxHp);
    }
    if (delta.maxShield) {
      s.maxShield = Math.max(0, s.maxShield + delta.maxShield);
      s.shield = Math.min(s.maxShield, s.shield + delta.maxShield);
      rp.maxShield = s.maxShield;
      rp.shield = Math.min(rp.maxShield, rp.shield + delta.maxShield);
    }
    if (delta.speedPct) s.speedPct = Math.max(-45, s.speedPct + delta.speedPct);
    if (delta.dmgPct) s.dmgPct += delta.dmgPct;
    if (delta.atkSpd) s.atkSpd += delta.atkSpd;
    if (delta.crit) s.crit = Math.min(100, s.crit + delta.crit);
    if (delta.armor) s.armor += delta.armor;
    if (delta.dodge) s.dodge = Math.min(60, s.dodge + delta.dodge);
    if (delta.lifesteal) s.lifesteal = Math.min(40, s.lifesteal + delta.lifesteal);
    if (delta.pickup) s.pickup = Math.max(30, s.pickup + delta.pickup);
    if (delta.harvesting) s.harvesting = Math.max(0, s.harvesting + delta.harvesting);
    if (delta.luck) s.luck += delta.luck;
  }

  private rollShopOfferFor(luck: number, equipped: EquippedWeapon[], allowModule = true, heroId?: string): ShopOffer {
    if (allowModule && Math.random() < 0.32) {
      const moduleId = getRandomModuleId(this.wave, luck);
      const price = getModuleShopPrice(moduleId, this.wave);
      return { kind: 'module', moduleId, price, locked: false, bought: false };
    }
    const targetHeroId = heroId ?? this.player.characterId;
    const ids = (Object.keys(WEAPON_DEFS) as WeaponId[]).filter(id => {
      const ex = WEAPON_DEFS[id].exclusiveHero;
      return !ex || ex === targetHeroId;
    });
    let defId: WeaponId;
    if (equipped.length > 0 && Math.random() < 0.35) {
      const ownedTags = new Set(equipped.flatMap(w => WEAPON_DEFS[w.defId].tags));
      const matched = ids.filter(id => WEAPON_DEFS[id].tags.some(t => ownedTags.has(t)));
      defId = matched.length > 0 ? matched[Math.floor(Math.random() * matched.length)] : ids[Math.floor(Math.random() * ids.length)];
    } else {
      defId = ids[Math.floor(Math.random() * ids.length)];
    }
    const def = WEAPON_DEFS[defId];
    const maxOpenTier: WeaponTier = clamp(Math.floor(this.wave / 2) + 2, 1, MAX_WEAPON_TIER) as WeaponTier;
    const baseRoll = Math.random();
    let tier: WeaponTier = 1;
    if (this.wave >= 12 && baseRoll > 0.85) tier = Math.min(maxOpenTier, 5) as WeaponTier;
    else if (this.wave >= 7 && baseRoll > 0.72) tier = Math.min(maxOpenTier, 4) as WeaponTier;
    else if (this.wave >= 4 && baseRoll > 0.62) tier = Math.min(maxOpenTier, 3) as WeaponTier;
    else if (this.wave >= 2 && baseRoll > 0.5) tier = Math.min(maxOpenTier, 2) as WeaponTier;
    const luckBoostChance = Math.max(0, luck) * 1.4;
    if (tier < maxOpenTier && Math.random() * 100 < luckBoostChance) {
      tier = Math.min(maxOpenTier, tier + 1) as WeaponTier;
    }
    const price = Math.floor((def.basePrice * Math.pow(1.48, tier - 1) + this.wave * 1.8) * (1 + this.wave * 0.04));
    return { kind: 'weapon', defId, tier, price, locked: false, bought: false };
  }

  private rerollRemoteShop(rp: RemotePlayerState, free = false): void {
    if (!free) {
      if (rp.gears < rp.rerollCost) return;
      rp.gears -= rp.rerollCost;
      rp.rerollCount += 1;
      rp.rerollCost = Math.floor(3 + this.wave * 0.9 + rp.rerollCount * (1 + Math.floor(this.wave * 0.4)));
    }
    let moduleCount = rp.shopOffers.filter(o => o?.locked && !o.bought && o.kind === 'module').length;
    for (let i = 0; i < 4; i++) {
      if (rp.shopOffers[i]?.locked && !rp.shopOffers[i]?.bought) continue;
      const offer = this.rollShopOfferFor(rp.stats.luck, rp.weaponSys.equipped, moduleCount < 1);
      if (offer.kind === 'module') moduleCount += 1;
      rp.shopOffers[i] = offer;
    }
  }

  private enterCoopPrepPhase(): void {
    this.drag.active = false;
    this.drag.pointerId = null;
    this.drag.dx = 0;
    this.drag.dy = 0;
    this.levelUpReturnTo = 'shop';
    this.shopFromLevelUp = true;
    this.shopAutoTimer = 45;
    sound.waveEnd();

    // 房主准备自己的升级/商店
    if (this.pendingLevelUps > 0) {
      this.levelUpRerollCost = 2;
      this.rollLevelUpPicks();
    }
    this.rerollCount = 0;
    this.rerollCost = Math.floor(3 + this.wave * 0.9);
    this.rerollShop(true);

    // 每个队友独立准备自己的升级选项与商店货架
    for (const rp of this.remotePlayers) {
      rp.shopReady = false;
      if (rp.pendingLevelUps > 0) {
        rp.levelUpRerollCost = 2;
        rp.levelUpPicks = this.rollLevelUpOptions();
      } else {
        rp.levelUpPicks = [];
      }
      rp.rerollCount = 0;
      rp.rerollCost = Math.floor(3 + this.wave * 0.9);
      this.rerollRemoteShop(rp, true);
    }

    if (this.pendingLevelUps > 0) {
      this.mode = 'levelup';
      this.renderLevelUp();
    } else {
      this.openShop();
    }
    this.broadcastCoopSnapshot();
  }

  private handleHostCoopMessage(msg: NetMessage, senderId?: string): void {
    const authId = senderId ?? ('id' in msg && typeof msg.id === 'string' ? msg.id : '');
    if (msg.type === 'input') {
      const rp = this.remotePlayers.find(p => p.id === authId);
      if (rp) {
        rp.mx = msg.mx;
        rp.my = msg.my;
      }
      return;
    }

    if (
      msg.type !== 'upgrade_select' &&
      msg.type !== 'levelup_refresh' &&
      msg.type !== 'shop_buy' &&
      msg.type !== 'shop_refresh' &&
      msg.type !== 'shop_lock' &&
      msg.type !== 'shop_ready' &&
      msg.type !== 'shop_merge' &&
      msg.type !== 'shop_sell' &&
      msg.type !== 'module_equip' &&
      msg.type !== 'module_unequip' &&
      msg.type !== 'module_salvage'
    ) {
      return;
    }

    // 阶段校验：仅允许在整备阶段（levelup / shop，含房主在整备期打开背包）处理购买、升级与准备请求
    const effectiveMode = this.mode === 'inventory' ? this.returnMode : this.mode;
    if (effectiveMode !== 'shop' && effectiveMode !== 'levelup') {
      if (msg.type === 'shop_ready') {
        console.warn('[COOP host] drop shop_ready (wrong mode):', { mode: this.mode, returnMode: this.returnMode, effectiveMode, authId });
      }
      return;
    }
    const rp = this.remotePlayers.find(p => p.id === authId);
    if (!rp) {
      if (msg.type === 'shop_ready') {
        console.warn('[COOP host] drop shop_ready (player not found):', { authId, ids: this.remotePlayers.map(p => p.id) });
      }
      return;
    }

    // 幂等去重：防止重复扣费或重复发奖
    if (rp.processedReqIds.has(msg.reqId)) return;
    rp.processedReqIds.add(msg.reqId);
    if (rp.processedReqIds.size > 200) {
      const first = rp.processedReqIds.values().next().value;
      if (first) rp.processedReqIds.delete(first);
    }

    if (msg.type === 'upgrade_select') {
      if (rp.pendingLevelUps <= 0) return;
      const opt = rp.levelUpPicks[msg.index];
      if (!opt) return;
      this.applyStatDeltaToRemote(rp, opt.stats);
      rp.pickedUpgrades.push({ name: opt.name, desc: opt.desc, tier: opt.tier });
      rp.pendingLevelUps -= 1;
      rp.levelUpRerollCost = 2;
      if (rp.pendingLevelUps > 0) {
        rp.levelUpPicks = this.rollLevelUpOptions();
      } else {
        rp.levelUpPicks = [];
      }
      this.broadcastCoopSnapshot();
      return;
    }

    if (msg.type === 'levelup_refresh') {
      if (rp.pendingLevelUps <= 0 || rp.gears < rp.levelUpRerollCost) return;
      rp.gears -= rp.levelUpRerollCost;
      rp.levelUpRerollCost += 2;
      rp.levelUpPicks = this.rollLevelUpOptions();
      this.broadcastCoopSnapshot();
      return;
    }

    if (msg.type === 'shop_buy') {
      const offer = rp.shopOffers[msg.slot];
      if (!offer || offer.bought || rp.gears < offer.price) return;
      if (offer.kind === 'weapon' && offer.defId && offer.tier) {
        if (!rp.weaponSys.canBuy(offer.defId, offer.tier)) return;
        rp.gears -= offer.price;
        rp.weaponSys.addWeapon(offer.defId, offer.tier);
        offer.bought = true;
        offer.locked = false;
        if (rp.shopOffers.every(x => !x || x.bought)) {
          this.rerollRemoteShop(rp, true);
        }
        this.broadcastCoopSnapshot();
      } else if (offer.kind === 'module' && offer.moduleId) {
        rp.gears -= offer.price;
        rp.weaponSys.addModule(offer.moduleId);
        offer.bought = true;
        offer.locked = false;
        if (rp.shopOffers.every(x => !x || x.bought)) {
          this.rerollRemoteShop(rp, true);
        }
        this.broadcastCoopSnapshot();
      }
      return;
    }

    if (msg.type === 'shop_refresh') {
      if (rp.gears < rp.rerollCost) return;
      this.rerollRemoteShop(rp, false);
      this.broadcastCoopSnapshot();
      return;
    }

    if (msg.type === 'shop_lock') {
      const offer = rp.shopOffers[msg.slot];
      if (!offer || offer.bought) return;
      offer.locked = !offer.locked;
      this.broadcastCoopSnapshot();
      return;
    }

    if (msg.type === 'shop_ready') {
      console.info('[COOP host] recv shop_ready:', { authId, ready: msg.ready, mode: this.mode });
      rp.shopReady = msg.ready;
      if (this.mode === 'shop') {
        this.renderShop();
      }
      this.broadcastCoopSnapshot();
      return;
    }

    if (msg.type === 'shop_merge') {
      if (!rp.weaponSys.canMergeAt(msg.slot)) return;
      rp.weaponSys.mergeAt(msg.slot);
      this.broadcastCoopSnapshot();
      return;
    }

    if (msg.type === 'shop_sell') {
      if (!rp.weaponSys.equipped[msg.slot]) return;
      const val = rp.weaponSys.sellAt(msg.slot);
      rp.gears += val;
      this.broadcastCoopSnapshot();
      return;
    }

    if (msg.type === 'module_equip') {
      const err = rp.weaponSys.equipModule(msg.weaponIdx, msg.inventoryIdx, msg.replaceSlotIdx);
      if (!err) {
        this.broadcastCoopSnapshot();
      }
      return;
    }

    if (msg.type === 'module_unequip') {
      const removed = rp.weaponSys.unequipModule(msg.weaponIdx, msg.slotIdx);
      if (removed) {
        this.broadcastCoopSnapshot();
      }
      return;
    }

    if (msg.type === 'module_salvage') {
      const val = rp.weaponSys.salvageModule(msg.inventoryIdx);
      if (val > 0) {
        rp.gears += val;
        this.broadcastCoopSnapshot();
      }
      return;
    }
  }

  private stepCoopHost(dt: number): void {
    const reviveRadius = 68;
    const reviveDuration = 2.5;
    const pickupRadius = 56;

    // 0. 清理已断线离开房间的队友，避免幽灵占位与怪物持续拉扯
    if (this.remotePlayers.length > 0) {
      const aliveIds = new Set(coopNet.players.filter(p => !p.isHost).map(p => p.id));
      for (let i = this.remotePlayers.length - 1; i >= 0; i--) {
        const rp = this.remotePlayers[i];
        if (!aliveIds.has(rp.id)) {
          this.coopAvatarCache.delete(rp.id);
          this.remotePlayers.splice(i, 1);
          this.spawnText(this.player.x, this.player.y - 60, `${rp.name} 已断开连接`, UI_THEME.accentYellowHex, 16);
        }
      }
    }

    // M3.8：先刷新一次空间哈希网格，供远程武器索敌、追踪弹与碰撞复用
    if (this.remotePlayers.length > 0 && this.enemies.length > 0) {
      this.rebuildCollisionGrid();
    }

    // 1. 移动远程队友 + 动画/朝向 + 护盾再生/受击 + 独立拾取与独立武器开火
    for (const rp of this.remotePlayers) {
      if (rp.hurtCd > 0) rp.hurtCd = Math.max(0, rp.hurtCd - dt);
      if (rp.hurtFlash > 0) rp.hurtFlash = Math.max(0, rp.hurtFlash - dt);
      if (rp.downed) {
        rp.walkPhase = 0;
        rp.weaponSys.updateFx(dt);
        continue;
      }

      if (rp.shield < rp.maxShield && rp.hurtCd <= 0) {
        rp.shield = Math.min(rp.maxShield, rp.shield + 2.6 * dt);
      }

      const len = Math.hypot(rp.mx, rp.my);
      if (len > 0.01) {
        const nx = len > 1 ? rp.mx / len : rp.mx;
        const ny = len > 1 ? rp.my / len : rp.my;
        const spd = rp.stats.baseSpeed * Math.max(0.55, 1 + rp.stats.speedPct / 100);
        rp.x += nx * spd * dt;
        rp.y += ny * spd * dt;
        rp.walkPhase += dt * 13;
        if (Math.abs(nx) > 0.05) rp.facing = nx < 0 ? -1 : 1;
      } else {
        rp.walkPhase = 0;
      }

      // 独立拾取：与房主一致的磁吸飞入动画，齿轮与经验归拾取者本人所有（M3.4/M3.5）
      const rpPickupRange = Math.max(pickupRadius, rp.stats.pickup || 0);
      for (let i = this.pickups.length - 1; i >= 0; i--) {
        const pk = this.pickups[i];
        const dx = rp.x - pk.x;
        const dy = rp.y - pk.y;
        const d = Math.hypot(dx, dy);
        if (d < rpPickupRange) {
          // 不置 pk.magnet，避免远处的房主在下一帧把正在飞向队友的掉落物吸走
          const sp = 520;
          const inv = 1 / Math.max(1, d);
          pk.x += dx * inv * sp * dt;
          pk.y += dy * inv * sp * dt;
        }
        if (d <= 32) {
          if (pk.type === 'gear') {
            const gearGain = Math.max(1, Math.round(pk.val * getBattleEventModifiers(this.activeBattleEvent).gearDropMult));
            rp.gears += gearGain;
            if (pk.xp > 0) {
              rp.xp += pk.xp;
              while (rp.xp >= rp.nextXp) {
                rp.xp -= rp.nextXp;
                rp.level += 1;
                rp.pendingLevelUps += 1;
                rp.nextXp = Math.round(rp.nextXp * 1.38 + 8);
              }
            }
          } else {
            rp.hp = Math.min(rp.maxHp, rp.hp + pk.val);
          }
          this.queueCoopSfx('pickup', pk.x, pk.y, rp.id, true);
          if (pk.type === 'heal') {
            this.queueCoopFloat(rp.x, rp.y - 32, `+${pk.val}生命`, UI_THEME.accentGreenHex, 16, true, true);
          } else {
            this.queueCoopFloat(rp.x, rp.y - 26, `+${pk.val}齿轮`, UI_THEME.accentYellowHex, 14, true, true);
          }
          this.pickups.splice(i, 1);
        }
      }

      // 独立武器系统索敌与开火
      this.stepRemotePlayerWeapons(rp, dt);

      if (rp.hurtCd <= 0) {
        for (const e of this.enemies) {
          if (e.hp <= 0 || e.spawnWarn > 0) continue;
          if (Math.hypot(e.x - rp.x, e.y - rp.y) < e.r + 18) {
            this.damageRemotePlayer(rp, e.dmg, 0.55);
            break;
          }
        }
      }
      if (rp.hurtCd <= 0 && !rp.downed) {
        for (const eb of this.enemyBullets) {
          if (eb.life > 0 && Math.hypot(eb.x - rp.x, eb.y - rp.y) < eb.r + 18) {
            eb.life = 0;
            this.damageRemotePlayer(rp, eb.dmg, 0.45);
            break;
          }
        }
      }
    }

    // 2. 倒地护盾舱拉人机制（站进圈里读条 2.5s 复活并恢复 50% 血量）
    for (const rp of this.remotePlayers) {
      if (!rp.downed) continue;
      let rescuerNear = !this.localDowned && Math.hypot(this.player.x - rp.x, this.player.y - rp.y) <= reviveRadius;
      if (!rescuerNear) {
        rescuerNear = this.remotePlayers.some(o => o !== rp && !o.downed && Math.hypot(o.x - rp.x, o.y - rp.y) <= reviveRadius);
      }
      if (rescuerNear) {
        rp.reviveProgress += dt / reviveDuration;
        if (rp.reviveProgress >= 1) {
          rp.downed = false;
          rp.reviveProgress = 0;
          rp.reviveCount += 1;
          rp.hp = Math.round(rp.maxHp * 0.5);
          rp.shield = Math.min(rp.maxShield, Math.round(rp.maxShield * 0.5));
          rp.hurtCd = 1.2;
          sound.pickup();
          const reviveMsg = `${rp.name} 已拉起！`;
          this.spawnText(rp.x, rp.y - 42, reviveMsg, UI_THEME.accentGreenHex, 17);
          this.queueCoopSfx('pickup', rp.x, rp.y, rp.id, true);
          this.queueCoopFloat(rp.x, rp.y - 42, reviveMsg, UI_THEME.accentGreenHex, 17, true, true);
        }
      } else {
        rp.reviveProgress = Math.max(0, rp.reviveProgress - dt * 0.35);
      }
    }

    if (this.localDowned) {
      const rescuerNear = this.remotePlayers.some(o => !o.downed && Math.hypot(o.x - this.player.x, o.y - this.player.y) <= reviveRadius);
      if (rescuerNear) {
        this.localReviveProgress += dt / reviveDuration;
        if (this.localReviveProgress >= 1) {
          this.localDowned = false;
          this.localReviveProgress = 0;
          this.localReviveCount += 1;
          this.player.stats.hp = Math.round(this.player.stats.maxHp * 0.5);
          this.player.stats.shield = Math.min(this.player.stats.maxShield, Math.round(this.player.stats.maxShield * 0.5));
          this.player.invuln = 1.2;
          sound.pickup();
          this.spawnText(this.player.x, this.player.y - 42, '已复活！', UI_THEME.accentGreenHex, 18);
        }
      } else {
        this.localReviveProgress = Math.max(0, this.localReviveProgress - dt * 0.35);
      }
    }

    // 3. 全队倒地判定
    if (this.localDowned && this.remotePlayers.length > 0 && this.remotePlayers.every(p => p.downed)) {
      this.goGameOver(false);
      return;
    }

    // 4. 状态快照广播给队友（平时 20Hz，W8+ 高密度时自动降频到 15Hz 防止单通道拥塞）
    this.netSyncTimer -= dt;
    if (this.netSyncTimer <= 0) {
      const heavyLoad = this.enemies.length >= 90 || (this.enemyBullets.length + this.weaponSys.bullets.length) >= 120;
      this.netSyncTimer = heavyLoad ? 0.066 : 0.05;
      this.broadcastCoopSnapshot();
    }
  }

  private broadcastCoopSnapshot(): void {
    const effectiveMode = this.mode === 'inventory' ? this.returnMode : this.mode;
    const hostMode: NetStatePacket['hostMode'] =
      effectiveMode === 'shop'
        ? 'shop'
        : effectiveMode === 'levelup'
          ? 'levelup'
          : effectiveMode === 'paused'
            ? 'paused'
            : 'playing';
    const includePrep = hostMode === 'shop' || hostMode === 'levelup';

    this.netSeq += 1;
    const r2 = (n: number) => Math.round(n * 100) / 100;
    const bosses = this.enemies.filter(e => e.type === 'boss');
    const nonBosses = this.enemies.filter(e => e.type !== 'boss');
    const packEnemy = (e: Enemy) => {
      const vx = Math.round(e.vx);
      const vy = Math.round(e.vy);
      return {
        id: e.netId,
        t: e.type,
        bt: e.type === 'boss' ? e.bossTier : undefined,
        x: Math.round(e.x),
        y: Math.round(e.y),
        vx: vx !== 0 ? vx : undefined,
        vy: vy !== 0 ? vy : undefined,
        r: e.r,
        hp: Math.ceil(e.hp),
        maxHp: e.maxHp,
        phase: e.type === 'boss' ? e.phase : undefined,
        sh: e.type === 'boss' ? e.shielded : undefined,
        pz: e.type === 'boss' ? e.paralyzeTimer > 0 : undefined,
        as: e.auraShielded || undefined,
        fl: e.flash > 0 ? r2(e.flash) : undefined,
        sq: e.squash > 0.01 ? r2(e.squash) : undefined,
        fm: e.type === 'bomber' && e.fuseState === 'arming'
          ? r2(clamp(1 - e.fuseTimer / Math.max(0.05, e.fuseMax), 0, 1))
          : undefined,
        sw: e.spawnWarn > 0 ? r2(e.spawnWarn) : undefined,
        name: e.type === 'boss' ? e.displayName : undefined
      };
    };
    const healPickups = this.pickups.filter(p => p.type === 'heal');
    const gearPickups = this.pickups.filter(p => p.type !== 'heal');
    const baseEnemies = nonBosses.length + bosses.length > 110
      ? [
          ...bosses,
          ...nonBosses
            .slice()
            .sort((a, b) => ((a.x - this.player.x) ** 2 + (a.y - this.player.y) ** 2) - ((b.x - this.player.x) ** 2 + (b.y - this.player.y) ** 2))
            .slice(0, Math.max(0, 110 - bosses.length))
        ]
      : this.enemies;

    const pkt: NetStatePacket = {
      type: 'state',
      roomCode: coopNet.roomCode,
      seq: this.netSeq,
      timestamp: Date.now(),
      hostMode,
      shopTimer: includePrep ? Math.max(0, this.shopAutoTimer) : undefined,
      wave: this.wave,
      waveTime: Math.round(this.waveTime * 10) / 10,
      enemyCount: this.enemies.length,
      gears: this.gears,
      xp: this.xp,
      nextXp: this.nextXp,
      level: this.level,
      kills: this.killsTotal,
      players: [
        {
          id: 'host',
          name: '房主 (P1)',
          seat: 1,
          characterId: this.player.characterId,
          x: Math.round(this.player.x),
          y: Math.round(this.player.y),
          facing: this.player.facing,
          walkPhase: r2(this.player.walkPhase),
          hurtFlash: r2(this.player.hurtFlash),
          hp: Math.ceil(this.player.stats.hp),
          maxHp: this.player.stats.maxHp,
          shield: Math.floor(this.player.stats.shield),
          maxShield: this.player.stats.maxShield,
          xp: this.xp,
          nextXp: this.nextXp,
          level: this.level,
          gears: this.gears,
          pendingLevelUps: includePrep ? this.pendingLevelUps : undefined,
          shopReady: includePrep ? (effectiveMode === 'shop') : undefined,
          downed: this.localDowned,
          reviveProgress: r2(this.localReviveProgress),
          reviveCount: this.localReviveCount,
          color: 0xff4757,
          weapons: this.weaponSys.equipped.map(w => ({
            defId: w.defId,
            tier: w.tier,
            x: Math.round(w.x),
            y: Math.round(w.y),
            angle: r2(w.angle),
            kick: r2(w.kick),
            modules: includePrep && w.modules?.length ? [...w.modules] : undefined
          }))
        },
        ...this.remotePlayers.map(rp => ({
          id: rp.id,
          name: rp.name,
          seat: rp.seat,
          characterId: rp.characterId,
          x: Math.round(rp.x),
          y: Math.round(rp.y),
          facing: rp.facing,
          walkPhase: r2(rp.walkPhase),
          hurtFlash: r2(rp.hurtFlash),
          hp: Math.ceil(rp.hp),
          maxHp: rp.maxHp,
          shield: Math.floor(rp.shield),
          maxShield: rp.maxShield,
          xp: rp.xp,
          nextXp: rp.nextXp,
          level: rp.level,
          gears: rp.gears,
          pendingLevelUps: includePrep ? rp.pendingLevelUps : undefined,
          levelUpPicks: includePrep ? rp.levelUpPicks : undefined,
          levelUpRerollCost: includePrep ? rp.levelUpRerollCost : undefined,
          shopOffers: includePrep ? rp.shopOffers : undefined,
          rerollCost: includePrep ? rp.rerollCost : undefined,
          shopReady: includePrep ? rp.shopReady : undefined,
          stats: includePrep ? { ...rp.stats } : undefined,
          moduleInventory: includePrep ? [...rp.weaponSys.moduleInventory] : undefined,
          downed: rp.downed,
          reviveProgress: r2(rp.reviveProgress),
          reviveCount: rp.reviveCount,
          color: rp.color,
          weapons: rp.weaponSys.equipped.map(w => ({
            defId: w.defId,
            tier: w.tier,
            x: Math.round(w.x),
            y: Math.round(w.y),
            angle: r2(w.angle),
            kick: r2(w.kick),
            modules: includePrep && w.modules?.length ? [...w.modules] : undefined
          }))
        }))
      ],
      enemies: baseEnemies.map(packEnemy),
      eBullets: this.enemyBullets.slice(0, 90).map(b => ({
        x: Math.round(b.x),
        y: Math.round(b.y),
        vx: Math.round(b.vx),
        vy: Math.round(b.vy),
        r: b.r,
        c: b.color,
        sub: b.isSub || undefined
      })),
      pBullets: [
        ...this.weaponSys.bullets.slice(0, 40),
        ...this.remotePlayers.flatMap(rp => rp.weaponSys.bullets.slice(0, 28))
      ].slice(0, 80).map(b => ({
        x: Math.round(b.x),
        y: Math.round(b.y),
        vx: Math.round(b.vx),
        vy: Math.round(b.vy),
        r: b.r,
        c: b.color,
        k: b.defId,
        cl: b.isCluster || undefined,
        ov: b.isOverloaded || undefined
      })),
      pickups: [
        ...healPickups,
        ...gearPickups
      ].slice(0, 60).map(p => ({
        x: Math.round(p.x),
        y: Math.round(p.y),
        k: p.type
      })),
      beacons: this.beacons.map(b => ({
        x: Math.round(b.x),
        y: Math.round(b.y),
        fl: b.flash > 0 || undefined
      })),
      rings: this.killRings.length > 0
        ? this.killRings.slice(0, 20).map(ring => {
            const t = 1 - ring.life / Math.max(0.01, ring.maxLife);
            return {
              x: Math.round(ring.x),
              y: Math.round(ring.y),
              r: Math.round(ring.rStart + (ring.rEnd - ring.rStart) * t),
              lw: ring.lineW,
              c: ring.color,
              a: r2((ring.life / Math.max(0.01, ring.maxLife)) * ring.alpha)
            };
          })
        : undefined,
      beams: [
        ...this.weaponSys.beams.slice(-8),
        ...this.remotePlayers.flatMap(rp => rp.weaponSys.beams.slice(-8))
      ].slice(-24).map(b => ({
        x1: Math.round(b.x1),
        y1: Math.round(b.y1),
        x2: Math.round(b.x2),
        y2: Math.round(b.y2),
        w: b.width,
        c: b.color,
        a: r2(Math.max(0, b.life / Math.max(0.01, b.maxLife)))
      })),
      slashes: [
        ...this.weaponSys.slashes.slice(-8),
        ...this.remotePlayers.flatMap(rp => rp.weaponSys.slashes.slice(-8))
      ].slice(-24).map(s => ({
        x: Math.round(s.x),
        y: Math.round(s.y),
        ang: r2(s.angle),
        rng: Math.round(s.range),
        c: s.color,
        a: r2(Math.max(0, s.life / Math.max(0.01, s.maxLife)))
      })),
      bolts: [
        ...this.weaponSys.lightnings.slice(-12),
        ...this.remotePlayers.flatMap(rp => rp.weaponSys.lightnings.slice(-12))
      ].slice(-36).map(l => ({
        x1: Math.round(l.x1),
        y1: Math.round(l.y1),
        x2: Math.round(l.x2),
        y2: Math.round(l.y2),
        a: r2(Math.max(0, l.life / 0.16))
      })),
      missiles: this.bossMissiles.map(m => ({
        x: Math.round(m.x),
        y: Math.round(m.y),
        r: m.r,
        p: clamp(1 - m.timer / m.maxTimer, 0, 1)
      })),
      pylons: this.bossPylons.map(p => ({
        x: Math.round(p.x),
        y: Math.round(p.y),
        r: p.r,
        hp: Math.ceil(p.hp),
        maxHp: p.maxHp,
        ox: Math.round(p.owner.x),
        oy: Math.round(p.owner.y),
        fl: p.flash > 0 || undefined
      })),
      lasers: this.bossLasers.map(l => ({
        x: Math.round(l.x),
        y: Math.round(l.y),
        a: l.angle,
        len: l.length,
        w: l.width,
        cnt: l.count,
        fire: l.warnTimer <= 0
      })),
      emps: this.bossEmpRings.map(emp => ({
        x: Math.round(emp.x),
        y: Math.round(emp.y),
        r: Math.round(emp.r),
        maxR: emp.maxR
      })),
      event: this.activeBattleEvent
        ? ({
            id: this.activeBattleEvent.id,
            ph: this.activeBattleEvent.phase,
            t: Math.round(Math.max(0, this.activeBattleEvent.timer) * 10) / 10,
            mt: Math.round(this.activeBattleEvent.maxTimer * 10) / 10,
            gd: this.activeBattleEvent.goalDone,
            gt: this.activeBattleEvent.goalTotal,
            z: this.activeBattleEvent.zones.map(z => ({
              x: Math.round(z.x),
              y: Math.round(z.y),
              r: Math.round(z.r),
              k: z.kind,
              a: z.active,
              p: z.progress !== undefined ? r2(z.progress) : undefined,
              ttl: z.ttl !== undefined ? r2(Math.max(0, z.ttl)) : undefined,
              mt: z.maxTtl !== undefined ? r2(z.maxTtl) : undefined
            }))
          } satisfies NetSnapshotEvent)
        : undefined
    };
    const pendingFloats = this.coopPendingFloats;
    const pendingSfx = this.coopPendingSfx;
    this.coopPendingFloats = [];
    this.coopPendingSfx = [];

    if (this.remotePlayers.length === 0) {
      coopNet.broadcast(pkt);
      return;
    }
    for (const rp of this.remotePlayers) {
      // W8+ 防拥塞背压保护：如果发送缓冲区堆积超过 96KB，跳过本帧 playing 状态快照（商店/升级等关键状态不跳过）
      if (hostMode === 'playing' && !coopNet.canSendStateTo(rp.id)) continue;
      const gx = rp.x;
      const gy = rp.y;
      const guestEnemies = nonBosses.length + bosses.length > 110
        ? [
            ...bosses,
            ...nonBosses
              .slice()
              .sort((a, b) => ((a.x - gx) ** 2 + (a.y - gy) ** 2) - ((b.x - gx) ** 2 + (b.y - gy) ** 2))
              .slice(0, Math.max(0, 110 - bosses.length))
          ].map(packEnemy)
        : pkt.enemies;
      const guestEBullets = this.enemyBullets.length > 90
        ? this.enemyBullets
            .slice()
            .sort((a, b) => ((a.x - gx) ** 2 + (a.y - gy) ** 2) - ((b.x - gx) ** 2 + (b.y - gy) ** 2))
            .slice(0, 90)
            .map(b => ({
              x: Math.round(b.x),
              y: Math.round(b.y),
              vx: Math.round(b.vx),
              vy: Math.round(b.vy),
              r: b.r,
              c: b.color,
              sub: b.isSub || undefined
            }))
        : pkt.eBullets;
      const guestPickups = this.pickups.length > 60
        ? [
            ...healPickups
              .slice()
              .sort((a, b) => ((a.x - gx) ** 2 + (a.y - gy) ** 2) - ((b.x - gx) ** 2 + (b.y - gy) ** 2)),
            ...gearPickups
              .slice()
              .sort((a, b) => ((a.x - gx) ** 2 + (a.y - gy) ** 2) - ((b.x - gx) ** 2 + (b.y - gy) ** 2))
          ].slice(0, 60).map(p => ({
            x: Math.round(p.x),
            y: Math.round(p.y),
            k: p.type
          }))
        : pkt.pickups;
      const guestFloats = pendingFloats.length > 0
        ? (() => {
            const near = pendingFloats.filter(ft => (ft.x - gx) ** 2 + (ft.y - gy) ** 2 <= 720 * 720);
            if (near.length <= 6) return near;
            const out = near.filter(ft => ft.p);
            for (const ft of near) {
              if (out.length >= 6) break;
              if (!ft.p) out.push(ft);
            }
            return out.slice(0, 6);
          })()
        : undefined;
      const guestSfx = pendingSfx.length > 0
        ? (() => {
            const own: typeof pendingSfx = [];
            const other: typeof pendingSfx = [];
            for (const ev of pendingSfx) {
              if (ev.targetId === rp.id) {
                own.push(ev);
              } else if (!ev.targetId) {
                if (ev.x === undefined || ev.y === undefined || (ev.x - gx) ** 2 + (ev.y - gy) ** 2 <= 620 * 620) {
                  other.push(ev);
                }
              }
            }
            return [...own, ...other]
              .slice(0, 8)
              .map(ev => ({ k: ev.k, x: ev.x !== undefined ? Math.round(ev.x) : undefined, y: ev.y !== undefined ? Math.round(ev.y) : undefined }));
          })()
        : undefined;
      coopNet.sendTo(rp.id, {
        ...pkt,
        enemies: guestEnemies,
        eBullets: guestEBullets,
        pickups: guestPickups,
        floats: guestFloats && guestFloats.length > 0 ? guestFloats : undefined,
        sfx: guestSfx && guestSfx.length > 0 ? guestSfx : undefined
      });
    }
  }

  private stepGameplay(dt: number): void {
    if (!this.training) this.waveTime -= dt;

    let mx = 0;
    let my = 0;
    if (this.cursors?.up.isDown || this.wasd?.W.isDown) my -= 1;
    if (this.cursors?.down.isDown || this.wasd?.S.isDown) my += 1;
    if (this.cursors?.left.isDown || this.wasd?.A.isDown) mx -= 1;
    if (this.cursors?.right.isDown || this.wasd?.D.isDown) mx += 1;
    if (mobileInput.active) {
      mx = mobileInput.mx;
      my = mobileInput.my;
    } else if (this.touchFollow.active && !this.settings.showJoystick) {
      const wp = this.cameras.main.getWorldPoint(this.touchFollow.sx, this.touchFollow.sy);
      const dx = wp.x - this.player.x;
      const dy = wp.y - this.player.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 18) {
        const scale = Math.min(1, dist / 65);
        mx = (dx / dist) * scale;
        my = (dy / dist) * scale;
      }
    } else if (this.drag.active && Math.hypot(this.drag.dx, this.drag.dy) > 8) {
      mx = this.drag.dx / 46;
      my = this.drag.dy / 46;
    } else if (mx === 0 && my === 0) {
      const gp = readGamepadMove();
      mx = gp.mx;
      my = gp.my;
    }

    if (this.empSlowTimer > 0) this.empSlowTimer = Math.max(0, this.empSlowTimer - dt);
    const moveDt = this.empSlowTimer > 0 ? dt * 0.65 : dt;
    if (this.localDowned) {
      this.player.walkPhase = 0;
      this.player.hurtFlash = Math.max(0, this.player.hurtFlash - dt);
    } else {
      this.player.update(moveDt, mx, my);
      // Phase 4 · 伊迪斯：元素大轮盘持续轮转、冲击与终结强化爆发
      if (this.player.characterId === 'edis' && this.player.wheelTimer > 0) {
        const cfg = HERO_PASSIVE_CONFIG.edis;
        this.player.wheelTimer = Math.max(0, this.player.wheelTimer - dt);
        this.player.wheelStepTimer -= dt;
        if (this.player.wheelTimer > 0 && this.player.wheelStepTimer <= 0) {
          this.player.wheelStepTimer = cfg.wheelSwitchInterval;
          const nextEl = this.player.cycleElement();
          this.triggerElementBurst(nextEl, false, true);
        }
        if (this.player.wheelTimer <= 0) {
          let bestEl: ElementType = this.player.currentElement;
          let bestVal = -1;
          for (const el of ELEMENT_ORDER) {
            const v = this.player.wheelElementGain[el];
            if (v > bestVal) {
              bestVal = v;
              bestEl = el;
            }
          }
          this.triggerElementBurst(bestEl, true, false);
        }
      }
      // Phase 4 · 伊迪斯火元素灼烧 DoT 结算
      for (const e of this.enemies) {
        if (e.hp <= 0 || e.burnTimer <= 0) continue;
        e.burnTimer = Math.max(0, e.burnTimer - dt);
        e.burnTick += dt;
        if (e.burnTick >= 0.5) {
          e.burnTick -= 0.5;
          const bDmg = Math.max(1, Math.round(e.burnDps * 0.5));
          this.damageEnemy(e, bDmg, false, 0, 0, e.x, e.y, ELEMENT_META.fire.color);
        }
      }
    }

    // 相机平滑跟随玩家
    const targetCamX = this.player.x - GAME_WIDTH / 2;
    const targetCamY = this.player.y - GAME_HEIGHT / 2;
    const camLerp = Math.min(1, dt * 8);
    this.camX += (targetCamX - this.camX) * camLerp;
    this.camY += (targetCamY - this.camY) * camLerp;

    // 长方形边界毒圈判定：不再在边界外额外加速刷怪；越出毒圈后按最大生命值每 0.5 秒真实扣血 10%，确保任何玩家在 5 秒内必死
    const POISON_TICK_SEC = 0.5;
    if (!this.training) {
      const localInPoison = Math.abs(this.player.x) > WORLD_SAFE_HALF_W || Math.abs(this.player.y) > WORLD_SAFE_HALF_H;
      if (!this.localDowned && localInPoison) {
        this.localPoisonTick += dt;
        if (this.localPoisonTick >= POISON_TICK_SEC) {
          this.localPoisonTick -= POISON_TICK_SEC;
          const pDmg = Math.max(1, Math.ceil(this.player.stats.maxHp * 0.1));
          this.player.stats.hp = Math.max(0, this.player.stats.hp - pDmg);
          this.player.hurtFlash = 0.16;
          this.addShake(this.shakeConfig.hurt * 0.65);
          sound.hurt();
          this.spawnText(this.player.x, this.player.y - 44, `-${pDmg}`, '#4ade80', 18, true);
          if (this.player.stats.hp <= 0) {
            if (this.coopRole === 'host' && this.remotePlayers.length > 0) {
              this.localDowned = true;
              this.localReviveProgress = 0;
              this.spawnText(this.player.x, this.player.y - 44, '倒地！队友进圈拉人', UI_THEME.accentCyanHex, 18);
            } else {
              this.goGameOver(false);
              return;
            }
          }
        }
      } else {
        this.localPoisonTick = 0;
      }

      if (this.coopRole === 'host' && this.remotePlayers.length > 0) {
        for (const rp of this.remotePlayers) {
          const rpInPoison = Math.abs(rp.x) > WORLD_SAFE_HALF_W || Math.abs(rp.y) > WORLD_SAFE_HALF_H;
          if (!rp.downed && rpInPoison) {
            const nextT = (this.remotePoisonTicks.get(rp.id) ?? 0) + dt;
            if (nextT >= POISON_TICK_SEC) {
              this.remotePoisonTicks.set(rp.id, nextT - POISON_TICK_SEC);
              const rDmg = Math.max(1, Math.ceil(rp.maxHp * 0.1));
              rp.hp = Math.max(0, rp.hp - rDmg);
              rp.hurtFlash = 0.16;
              this.queueCoopSfx('hurt', rp.x, rp.y, rp.id, true);
              this.queueCoopFloat(rp.x, rp.y - 44, `-${rDmg}`, '#4ade80', 18, true, true);
              if (rp.hp <= 0) {
                rp.downed = true;
                rp.reviveProgress = 0;
                const msg = `${rp.name} 倒地！队友进圈救援`;
                this.spawnText(rp.x, rp.y - 40, msg, UI_THEME.accentCyanHex, 16);
                this.queueCoopSfx('hurt', rp.x, rp.y, rp.id, true);
                this.queueCoopSfx('boom', rp.x, rp.y, rp.id, true);
                this.queueCoopFloat(rp.x, rp.y - 40, msg, UI_THEME.accentCyanHex, 17, true, true);
              }
            } else {
              this.remotePoisonTicks.set(rp.id, nextT);
            }
          } else {
            this.remotePoisonTicks.set(rp.id, 0);
          }
        }
      }
    }

    const bossAliveBeforeSpawn = this.enemies.some(e => e.type === 'boss' && e.hp > 0);
    const waveCfg = getWaveSpawnConfig(this.wave);
    const hardCap = getHardEnemyCap(this.wave);
    const baseCap = Math.min(hardCap, this.wave <= 20 ? waveCfg.maxEnemies : hardCap);
    const maxEnemies = bossAliveBeforeSpawn ? Math.max(16, Math.round(baseCap * 0.25)) : baseCap;
    let interval = Math.max(0.08, waveCfg.interval / this.difficulty.spawnMult) * (bossAliveBeforeSpawn ? 3.0 : 1);
    const packSize = bossAliveBeforeSpawn ? Math.max(1, Math.round(waveCfg.packSize * 0.4)) : waveCfg.packSize;

    if (!this.training) {
      const evMods = getBattleEventModifiers(this.activeBattleEvent);
      if (evMods.spawnRateMult > 1) {
        interval = Math.max(0.06, interval / evMods.spawnRateMult);
      }
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && this.enemies.length < maxEnemies) {
        const spawnN = Math.min(packSize, maxEnemies - this.enemies.length);
        for (let i = 0; i < spawnN; i++) {
          this.spawnEnemy(undefined, false, this.wave, 0);
        }
        this.spawnTimer = interval;
      }
      this.beaconTimer -= dt;
      if (this.beaconTimer <= 0) {
        this.spawnBeacon();
        this.beaconTimer = 7.5;
      }
      this.stepBattleEvent(dt);
    }

    if (!this.localDowned) {
      this.stepWeapons(dt);
    }
    this.stepBullets(dt);

    for (const e of this.enemies) {
      const target = this.pickEnemyTarget(e, dt);
      e.update(
        dt,
        target.x,
        target.y,
        b => this.enemyBullets.push(b),
        () => {
          // Boss 召唤精英小队：shooter + tank + dasher 各 3 只 = 9 只，围绕 Boss 圆环出现
          const squadCap = Math.min(MAX_ENEMIES_HARD_CAP, hardCap);
          if (this.enemies.length >= squadCap - 8) return;
          const kinds: EnemyKind[] = [
            'shooter', 'tank', 'dasher',
            'shooter', 'tank', 'dasher',
            'shooter', 'tank', 'dasher'
          ];
          const baseA = Math.random() * Math.PI * 2;
          kinds.forEach((k, idx) => {
            const a = baseA + (Math.PI * 2 / kinds.length) * idx;
            const sx = e.x + Math.cos(a) * (e.r + 74);
            const sy = e.y + Math.sin(a) * (e.r + 74);
            this.enemies.push(new Enemy(k, sx, sy, this.wave, this.devConfig.enemyHpMult, { diff: this.difficulty }));
          });
          this.killRings.push({
            x: e.x, y: e.y,
            rStart: e.r + 12, rEnd: e.r + 110,
            life: 0.45, maxLife: 0.45,
            color: UI_THEME.accentOrange, lineW: 3, alpha: 0.65
          });
          this.spawnText(e.x, e.y - e.r - 24, '⚠ 召唤精英小队 (×9)', UI_THEME.accentOrangeHex, 16);
        },
        {
          onMissile: (m) => {
            this.bossMissiles.push(m);
          },
          onLaser: (l) => {
            this.bossLasers.push(l);
            sound.laser();
          },
          onEmp: (emp) => {
            this.bossEmpRings.push(emp);
            sound.boom();
          },
          onSpawnPylons: (owner, count) => {
            const existing = this.bossPylons.filter(p => p.owner === owner);
            if (existing.length > 0) return;
            const totalCount = Math.min(5, count + Math.max(0, this.coopPlayerCount - 1));
            const baseA = Math.random() * Math.PI * 2;
            const pylonHp = Math.round(owner.maxHp * 0.06);
            for (let i = 0; i < totalCount; i++) {
              const a = baseA + (Math.PI * 2 / totalCount) * i;
              this.bossPylons.push({
                x: owner.x + Math.cos(a) * 195,
                y: owner.y + Math.sin(a) * 195,
                r: 20,
                hp: pylonHp,
                maxHp: pylonHp,
                owner,
                flash: 0
              });
            }
            owner.shielded = true;
            const drPct = owner.bossTier === 'final' ? 60 : 50;
            this.spawnText(owner.x, owner.y - owner.r - 30, `⛨ 供能信标展开（-${drPct}% 减伤）`, UI_THEME.accentYellowHex, 17);
          },
          onPhaseChange: (owner) => {
            sound.boom();
            this.addShake(this.shakeConfig.bossKill);
            this.enemyBullets = this.enemyBullets.filter(eb => Math.hypot(eb.x - owner.x, eb.y - owner.y) > 220);
            for (const other of this.enemies) {
              if (other === owner || other.hp <= 0) continue;
              const d = Math.hypot(other.x - owner.x, other.y - owner.y);
              if (d < 220 && d > 0) {
                other.vx += ((other.x - owner.x) / d) * 280;
                other.vy += ((other.y - owner.y) / d) * 280;
              }
            }
            this.killRings.push({
              x: owner.x, y: owner.y,
              rStart: owner.r, rEnd: 240,
              life: 0.5, maxLife: 0.5,
              color: UI_THEME.accentRed, lineW: 5, alpha: 0.85
            });
            this.showWaveBanner(`⚠ ${owner.displayName} · 二阶段狂暴！`, UI_THEME.accentRedHex);
          }
        }
      );
      if (e.spawnWarn <= 0 && e.hp > 0) {
        const d = Math.hypot(e.x - this.player.x, e.y - this.player.y);
        if (d < e.r + this.player.r - 4) this.damagePlayer(e.dmg);
      }
    }
    // Phase 1: 连锁引爆频率窗口重置（每秒最多 8 次，防止后期卡顿）
    this.killBlastWindowTimer -= dt;
    if (this.killBlastWindowTimer <= 0) {
      this.killBlastWindowTimer = 1.0;
      this.killBlastCountInWindow = 0;
    }

    // Phase 1: 自爆电容怪引信倒计时（含死亡延迟预警引信）
    for (const e of this.enemies) {
      if (e.type === 'bomber' && e.fuseState === 'arming') {
        e.fuseTimer -= dt;
        if (e.fuseTimer <= 0) {
          this.detonateBomber(e);
        }
      }
    }

    // Phase 1: 护盾支援怪光环刷新（节流 + 平方距离优化）
    this.shielderScanCd -= dt;
    if (this.shielderScanCd <= 0) {
      this.shielderScanCd = PHASE1_CONFIG.shielder.scanInterval;
      const shielders: Enemy[] = [];
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i];
        e.auraShielded = false;
        if (e.type === 'shielder' && e.hp > 0 && e.spawnWarn <= 0) {
          shielders.push(e);
        }
      }
      if (shielders.length > 0) {
        this.rebuildCollisionGrid();
        const auraR = PHASE1_CONFIG.shielder.auraRadius;
        const auraRSq = auraR * auraR;
        for (let si = 0; si < shielders.length; si++) {
          const s = shielders[si];
          const nearIdx = this.queryCollisionGrid(s.x, s.y, auraR + this.maxEnemyRadius);
          for (let ni = 0; ni < nearIdx.length; ni++) {
            const e = this.enemies[nearIdx[ni]];
            if (!e || e.auraShielded || e.type === 'boss' || e.type === 'shielder' || e.hp <= 0) continue;
            const dx = e.x - s.x;
            const dy = e.y - s.y;
            if (dx * dx + dy * dy <= auraRSq) {
              e.auraShielded = true;
            }
          }
        }
      }
    }

    // 保留仍在引信预警中的死亡自爆怪直到引爆完成（联机下以任意存活玩家为基准避免误删队友周围怪物）
    const enemyCullDistSq = 1650 * 1650;
    this.enemies = this.enemies.filter(e =>
      (e.hp > 0 || (e.type === 'bomber' && e.fuseState === 'arming')) &&
      (e.type === 'boss' || this.isWithinAnyAlivePlayer(e.x, e.y, enemyCullDistSq))
    );
    if (this.enableSolidCollision) this.resolveSolidCollisions();
    this.beacons = this.beacons.filter(b => b.hp > 0);

    // 供能信标状态刷新
    for (const py of this.bossPylons) {
      if (py.flash > 0) py.flash = Math.max(0, py.flash - dt);
    }
    this.bossPylons = this.bossPylons.filter(p => p.hp > 0 && p.owner.hp > 0);
    for (const e of this.enemies) {
      if (e.type === 'boss') {
        e.shielded = this.bossPylons.some(p => p.owner === e);
      }
    }

    // 二阶段大范围红圈导弹
    for (const m of this.bossMissiles) {
      m.timer -= dt;
      if (m.timer <= 0) {
        sound.boom();
        this.addShake(this.shakeConfig.boom);
        this.weaponSys.spawnParticles(m.x, m.y, UI_THEME.accentRed, FEEL_CONFIG.particles.boomCount + 6, FEEL_CONFIG.particles.boomSpeed * 1.15);
        this.killRings.push({
          x: m.x, y: m.y, rStart: 18, rEnd: m.r,
          life: 0.28, maxLife: 0.28, color: UI_THEME.accentRed, lineW: 4, alpha: 0.78
        });
        if (Math.hypot(this.player.x - m.x, this.player.y - m.y) <= m.r + this.player.r * 0.4) {
          this.damagePlayer(m.dmg);
        }
      }
    }
    this.bossMissiles = this.bossMissiles.filter(m => m.timer > 0);

    // Boss 镭射光束（单条狙击 / 十字旋转镭射）
    for (const l of this.bossLasers) {
      if (l.owner.hp <= 0 || l.owner.paralyzeTimer > 0) {
        l.fireTimer = 0;
        l.warnTimer = 0;
        continue;
      }
      l.x = l.owner.x;
      l.y = l.owner.y;
      if (l.warnTimer > 0) {
        l.warnTimer -= dt;
        continue;
      }
      l.fireTimer -= dt;
      l.angle += l.rotSpeed * dt;
      // 线段点到玩家距离检测
      for (let i = 0; i < l.count; i++) {
        const a = l.angle + (Math.PI * 2 / l.count) * i;
        const ex = l.x + Math.cos(a) * l.length;
        const ey = l.y + Math.sin(a) * l.length;
        const segX = ex - l.x;
        const segY = ey - l.y;
        const lenSq = segX * segX + segY * segY || 1;
        const t = clamp(((this.player.x - l.x) * segX + (this.player.y - l.y) * segY) / lenSq, 0, 1);
        const px = l.x + t * segX;
        const py = l.y + t * segY;
        if (Math.hypot(this.player.x - px, this.player.y - py) < l.width * 0.5 + this.player.r * 0.55) {
          this.damagePlayer(l.dmg);
        }
      }
    }
    this.bossLasers = this.bossLasers.filter(l => l.warnTimer > 0 || l.fireTimer > 0);

    // Boss 二阶段 EMP 电磁震荡环（命中造成伤害 + 2s 减速）
    for (const emp of this.bossEmpRings) {
      emp.r += emp.speed * dt;
      if (!emp.hitPlayer) {
        const d = Math.hypot(this.player.x - emp.x, this.player.y - emp.y);
        if (Math.abs(d - emp.r) <= 18 + this.player.r * 0.4) {
          emp.hitPlayer = true;
          this.empSlowTimer = 2.0;
          this.damagePlayer(emp.dmg);
          this.spawnText(this.player.x, this.player.y - 36, 'EMP 减速!', UI_THEME.accentCyanHex, 15);
        }
      }
    }
    this.bossEmpRings = this.bossEmpRings.filter(emp => emp.r < emp.maxR);

    // 敌方弹幕（含延迟二段绽放环 splitTimer）
    const splitChildren: EnemyBullet[] = [];
    for (const eb of this.enemyBullets) {
      eb.x += eb.vx * dt;
      eb.y += eb.vy * dt;
      eb.life -= dt;
      if (eb.splitTimer !== undefined) {
        eb.splitTimer -= dt;
        if (eb.splitTimer <= 0) {
          eb.splitTimer = undefined;
          eb.life = 0;
          for (let i = 0; i < 4; i++) {
            const a = (Math.PI / 2) * i + Math.PI / 4;
            splitChildren.push({
              x: eb.x, y: eb.y,
              vx: Math.cos(a) * 200, vy: Math.sin(a) * 200,
              r: 6, dmg: Math.max(1, Math.round(eb.dmg * 0.85)),
              life: 3.2, isSub: true, color: 0xe879f9
            });
          }
          continue;
        }
      }
      const pDx = eb.x - this.player.x;
      const pDy = eb.y - this.player.y;
      const hitR = eb.r + this.player.r - 3;
      if (pDx * pDx + pDy * pDy < hitR * hitR) {
        this.damagePlayer(eb.dmg);
        eb.life = 0;
      } else if (!this.isWithinAnyAlivePlayer(eb.x, eb.y, 950 * 950)) {
        eb.life = 0;
      }
    }
    this.enemyBullets = this.enemyBullets.filter(eb => eb.life > 0);
    if (splitChildren.length > 0) this.enemyBullets.push(...splitChildren);

    for (const p of this.pickups) {
      if (p.update(dt, this.player.x, this.player.y, this.player.stats.pickup)) {
        p.life = 0;
        sound.pickup();
        if (p.type === 'gear') {
          const gearGain = Math.max(1, Math.round(p.val * getBattleEventModifiers(this.activeBattleEvent).gearDropMult));
          this.gears += gearGain;
          if (p.xp > 0) this.gainXp(p.xp);
        } else {
          this.player.stats.hp = Math.min(this.player.stats.maxHp, this.player.stats.hp + p.val);
          this.spawnText(this.player.x, this.player.y - 32, `+${p.val}生命`, UI_THEME.accentGreenHex, 15);
        }
      }
    }
    this.pickups = this.pickups.filter(p => p.life > 0);

    // 战斗中升级：立即暂停 → 先连续选完所有强化 → 再进入 1 次商店买武器（联机模式下任一玩家升级则全队同步进入独立整备阶段）
    const remoteHasLevelUp = this.coopRole === 'host' && this.remotePlayers.some(rp => rp.pendingLevelUps > 0);
    if ((this.pendingLevelUps > 0 || remoteHasLevelUp) && this.mode === 'playing') {
      if (this.coopRole === 'host') {
        this.enterCoopPrepPhase();
        return;
      }
      this.drag.active = false;
      this.drag.pointerId = null;
      this.drag.dx = 0;
      this.drag.dy = 0;
      this.levelUpReturnTo = 'shop';
      this.shopFromLevelUp = true;
      sound.waveEnd();
      this.openLevelUp(false);
      return;
    }

    this.weaponSys.updateFx(dt);
    for (const ring of this.killRings) ring.life -= dt;
    this.killRings = this.killRings.filter(r => r.life > 0).slice(-PHASE1_CONFIG.caps.maxKillRings);
    for (const f of this.floatTexts) {
      f.life -= dt;
      f.wy -= 48 * dt;
      f.obj.setAlpha(Math.max(0, f.life / f.maxLife));
      if (f.life <= 0) f.obj.destroy();
    }
    this.floatTexts = this.floatTexts.filter(f => f.life > 0);

    const bossAlive = this.enemies.some(e => e.type === 'boss');
    if (this.waveTime <= 0 || (!this.endless && this.wave === MAX_WAVE && !bossAlive && this.waveTime < getWaveDuration(this.wave) - 2)) {
      this.finishWave();
    }
  }

  private stepWeapons(dt: number): void {
    this.stepWeaponsForActor({
      id: 'host',
      x: this.player.x,
      y: this.player.y,
      stats: this.player.stats,
      weaponSys: this.weaponSys,
      isMage: this.isCurrentHeroMage(),
      isHost: true
    }, dt);
  }

  private stepWeaponsForActor(
    actor: {
      id: string;
      x: number;
      y: number;
      stats: PlayerStats;
      weaponSys: WeaponSystem;
      isMage: boolean;
      isHost: boolean;
    },
    dt: number
  ): void {
    const ws = actor.weaponSys;
    const tags = ws.getTagCounts();
    const techBonus = tags['科技'] >= 2 ? (tags['科技'] - 1) * 6 : 0;
    const atkMult = Math.max(0.25, 1 + (actor.stats.atkSpd + techBonus) / 100);
    const dmgMult = Math.max(0.25, 1 + actor.stats.dmgPct / 100);
    const elecBonus = tags['雷电'] >= 2 ? (tags['雷电'] - 1) * 0.25 : 0;
    const blastBonus = tags['爆破'] >= 2 ? 1 + (tags['爆破'] - 1) * 0.16 : 1;
    const pierceBonus = tags['穿透'] >= 2 ? tags['穿透'] - 1 : 0;
    const dmgOptsBase = actor.isHost ? {} : { attackerId: actor.id };

    ws.equipped.forEach((w, i) => {
      const def = WEAPON_DEFS[w.defId];
      const orbitA = (Math.PI * 2 / Math.max(1, ws.equipped.length)) * i + this.animT * (def.drone ? 1.35 : 0.65);
      const orbitR = def.drone ? 94 + Math.sin(this.animT * 2.6 + i) * 14 : def.reactiveShield ? 47 : 55;
      w.x = actor.x + Math.cos(orbitA) * orbitR;
      w.y = actor.y + Math.sin(orbitA) * orbitR;
      if (w.kick > 0) {
        const decay = w.defId === 'missile' ? 2.2 : (w.defId === 'frost_nova' || w.defId === 'grenade') ? 3.5 : 6;
        w.kick = Math.max(0, w.kick - dt * decay);
      }
      if (w.overdriveTimer && w.overdriveTimer > 0) {
        w.overdriveTimer = Math.max(0, w.overdriveTimer - dt);
      }
      if (w.moduleCds) {
        if (w.moduleCds.mod_chain && w.moduleCds.mod_chain > 0) {
          w.moduleCds.mod_chain = Math.max(0, w.moduleCds.mod_chain - dt);
        }
        if (w.moduleCds.mod_blast && w.moduleCds.mod_blast > 0) {
          w.moduleCds.mod_blast = Math.max(0, w.moduleCds.mod_blast - dt);
        }
      }
      w.cd -= dt;

      // 脉冲护盾：平时绕体防御 + 受击反震；III 阶起周期自动释放震荡环
      if (def.reactiveShield) {
        w.angle = orbitA;
        if (actor.isHost && w.tier >= PHASE1_CONFIG.baton.passivePulseTier) {
          w.passivePulseCd = (w.passivePulseCd ?? PHASE1_CONFIG.baton.passivePulseCd) - dt;
          if (w.passivePulseCd <= 0 && this.enemies.some(e => e.hp > 0 && Math.hypot(e.x - actor.x, e.y - actor.y) <= def.range + 40)) {
            w.passivePulseCd = w.tier >= 7 ? PHASE1_CONFIG.baton.passivePulseCdT7 : PHASE1_CONFIG.baton.passivePulseCd;
            this.triggerReactiveShieldPulse();
          }
        }
        return;
      }

      let targetEnemy: Enemy | null = null;
      let targetBeacon: EnergyBeacon | null = null;
      let bestD = def.range;
      let lowestHp = Infinity;

      // Phase 1/2: 无人机或装配猎杀校准器的武器优先锁定低血量目标
      const isDrone = Boolean(def.drone);
      const hasHunter = hasModule(w, 'mod_hunter');
      const hasCryo = hasModule(w, 'mod_cryo');
      const hasPierceMod = hasModule(w, 'mod_pierce');
      const hasOverloadMod = hasModule(w, 'mod_overload');
      const prioritizeLowHp = isDrone || hasHunter;
      if (isDrone) {
        w.droneScanCd = (w.droneScanCd ?? 0) - dt;
      }
      for (const e of this.enemies) {
        if (e.hp <= 0 || e.spawnWarn > 0) continue;
        const d = Math.hypot(e.x - w.x, e.y - w.y);
        if (d >= def.range) continue;
        if (prioritizeLowHp) {
          if (e.hp < lowestHp) { lowestHp = e.hp; targetEnemy = e; }
        } else if (d < bestD) {
          bestD = d; targetEnemy = e;
        }
      }
      if (!targetEnemy) {
        for (const b of this.beacons) {
          if (b.hp <= 0) continue;
          const d = Math.hypot(b.x - w.x, b.y - w.y);
          if (d < bestD) { bestD = d; targetBeacon = b; }
        }
      }

      const tx = targetEnemy?.x ?? targetBeacon?.x;
      const ty = targetEnemy?.y ?? targetBeacon?.y;
      if (isDrone) {
        w.droneHasTarget = tx !== undefined && ty !== undefined;
        w.droneTargetX = tx;
        w.droneTargetY = ty;
        w.droneScanCd = PHASE1_CONFIG.drone.targetScanInterval;
      }
      if (tx === undefined || ty === undefined) {
        w.angle = orbitA;
        return;
      }

      w.angle = Math.atan2(ty - w.y, tx - w.x);
      if (w.cd > 0) return;

      // Phase 2 · 过载电容：每第 4 次攻击触发过载爆发，随后冷却增加
      let isOverloaded = false;
      let overloadCdMult = 1;
      if (hasOverloadMod) {
        const oCfg = MODULE_DEFS.mod_overload.balanceConfig;
        w.attackCount = (w.attackCount ?? 0) + 1;
        if (w.attackCount % oCfg.everyN === 0) {
          isOverloaded = true;
          overloadCdMult = hasPierceMod ? oCfg.synergyCooldownPenalty : oCfg.cooldownPenalty;
        }
      }

      const heroId = actor.isHost ? this.trainHeroId : undefined;
      const techHeroBonus = heroId === 'tech_genius' && (isDrone || def.tags.includes('科技'))
        ? (1 + HERO_PASSIVE_CONFIG.tech_genius.techAtkSpdBonus)
        : 1;
      const localAtkMult = atkMult * techHeroBonus * (isDrone && (w.overdriveTimer ?? 0) > 0 ? PHASE1_CONFIG.drone.overdriveAtkMult : 1);
      w.cd = (def.cooldown / localAtkMult) * overloadCdMult;
      w.kick = isOverloaded ? 1.4 : 1;

      const isCrit = Math.random() * 100 < actor.stats.crit;
      const staffMult = def.isStaff && !actor.isMage ? 0.6 : 1;
      const edisTeslaMult = actor.isHost && heroId === 'edis' && w.defId === 'tesla_coil' && this.player.currentElement === 'lightning'
        ? HERO_PASSIVE_CONFIG.edis.teslaLightningDmgMult
        : 1;
      let dmg = Math.max(1, Math.round(def.baseDmg * TIER_MULT[w.tier] * dmgMult * staffMult * edisTeslaMult * (isCrit ? 1.85 : 1)));

      if (isOverloaded) {
        dmg = Math.round(dmg * MODULE_DEFS.mod_overload.balanceConfig.dmgMult);
      }

      // Phase 2 · 猎杀校准器（+极寒猎杀协同）
      if (hasHunter && targetEnemy) {
        const hCfg = MODULE_DEFS.mod_hunter.balanceConfig;
        const hpRatio = targetEnemy.hp / Math.max(1, targetEnemy.maxHp);
        const thresh = hasCryo ? hCfg.synergyHpThreshold : hCfg.hpThreshold;
        if (hpRatio <= thresh) {
          dmg = Math.round(dmg * hCfg.dmgMult);
        }
        if (hasCryo && targetEnemy.slowTimer > 0) {
          dmg = Math.round(dmg * hCfg.synergySlowBonus);
        }
      }

      // Phase 1 · 无人机 III/VII 阶质变：对低血量目标触发补刀斩杀增伤
      if (isDrone && targetEnemy && w.tier >= PHASE1_CONFIG.drone.executeTier) {
        const hpRatio = targetEnemy.hp / Math.max(1, targetEnemy.maxHp);
        const execThresh = w.tier >= 7 ? PHASE1_CONFIG.drone.executeHpRatioT7 : PHASE1_CONFIG.drone.executeHpRatioT3;
        const execMult = w.tier >= 7 ? PHASE1_CONFIG.drone.executeMultT7 : PHASE1_CONFIG.drone.executeMultT3;
        if (hpRatio <= execThresh) {
          dmg = Math.round(dmg * execMult);
        }
      }

      if (def.melee) {
        const isFrostNova = w.defId === 'frost_nova';
        const isTesla = w.defId === 'tesla_coil';
        const isRadial = isTesla || isFrostNova;
        const rangeScaled = isTesla ? def.range * blastBonus : def.range * (w.tier >= 3 ? 1.15 : 1);
        if (isTesla) {
          if (actor.isHost) sound.zap();
          else this.queueCoopSfx('zap', actor.x, actor.y, actor.id);
          ws.spawnParticles(actor.x, actor.y, def.color, 18, 260);
          this.killRings.push({
            x: actor.x, y: actor.y,
            rStart: 24, rEnd: rangeScaled,
            life: 0.22, maxLife: 0.22, color: def.color, lineW: 3, alpha: 0.6
          });
        } else if (isFrostNova) {
          if (actor.isHost) sound.laser();
          else this.queueCoopSfx('laser', actor.x, actor.y, actor.id);
          ws.spawnParticles(actor.x, actor.y, def.color, 20, 240);
          this.killRings.push({
            x: actor.x, y: actor.y,
            rStart: 18, rEnd: rangeScaled,
            life: 0.26, maxLife: 0.26, color: isOverloaded ? 0xc084fc : def.color, lineW: 4, alpha: 0.78
          });
          this.killRings.push({
            x: actor.x, y: actor.y,
            rStart: 8, rEnd: rangeScaled * 0.72,
            life: 0.18, maxLife: 0.18, color: 0xe0f2fe, lineW: 2.2, alpha: 0.7
          });
        }
        if (!isFrostNova) {
          ws.slashes.push({ x: isRadial ? actor.x : w.x, y: isRadial ? actor.y : w.y, angle: w.angle, range: rangeScaled * 0.9, life: 0.18, maxLife: 0.18, color: isOverloaded ? 0xc084fc : def.color });
        }
        const kb = (def.knockback ?? FEEL_CONFIG.knockback.melee) * (tags['震荡'] >= 2 ? 1.35 : 1);
        let hitAny = false;
        for (const e of this.enemies) {
          const d = Math.hypot(e.x - actor.x, e.y - actor.y);
          if (d <= rangeScaled + e.r) {
            const aTo = Math.atan2(e.y - actor.y, e.x - actor.x);
            let diff = Math.abs(aTo - w.angle);
            if (diff > Math.PI) diff = Math.PI * 2 - diff;
            if (isRadial || diff < 1.15) {
              hitAny = true;
              if (isTesla) e.applyShock(PHASE1_CONFIG.arc.shockDuration);
              if (isFrostNova) e.applySlow(1.8, 0.65);
              this.damageEnemy(
                e, dmg, isCrit,
                Math.cos(aTo) * kb, Math.sin(aTo) * kb,
                e.x - Math.cos(aTo) * e.r * 0.7, e.y - Math.sin(aTo) * e.r * 0.7,
                isOverloaded ? 0xc084fc : def.color,
                { isLightning: isTesla, isExplosion: isTesla, weaponRef: w, weaponTier: w.tier, ...dmgOptsBase }
              );
            }
          }
        }
        if (actor.isHost && !hitAny && !isRadial) sound.laser();
        for (const b of this.beacons) {
          if (Math.hypot(b.x - actor.x, b.y - actor.y) <= def.range + b.r) this.hitBeacon(b);
        }
        for (const py of this.bossPylons) {
          if (py.hp > 0 && Math.hypot(py.x - actor.x, py.y - actor.y) <= def.range + py.r) {
            this.hitBossPylon(py, dmg);
          }
        }
        return;
      }

      if (w.defId === 'laser') {
        const beamLen = def.range * (1 + (w.tier - 1) * 0.05);
        const dirX = Math.cos(w.angle);
        const dirY = Math.sin(w.angle);
        const startX = w.x + dirX * 14;
        const startY = w.y + dirY * 14;
        const endX = w.x + dirX * beamLen;
        const endY = w.y + dirY * beamLen;
        const beamW = (5 + Math.min(8, (w.tier - 1) * 0.9)) * (isOverloaded ? 1.45 : 1);
        const hitPad = beamW * 0.65;
        ws.beams.push({
          x1: startX, y1: startY, x2: endX, y2: endY,
          width: beamW, color: isOverloaded ? 0xc084fc : def.color, life: 0.14, maxLife: 0.14
        });
        if (actor.isHost) sound.laser();
        else this.queueCoopSfx('laser', actor.x, actor.y, actor.id);
        for (const e of this.enemies) {
          if (e.hp <= 0 || e.spawnWarn > 0) continue;
          const proj = clamp((e.x - startX) * dirX + (e.y - startY) * dirY, 0, beamLen);
          const cx = startX + dirX * proj;
          const cy = startY + dirY * proj;
          if (Math.hypot(e.x - cx, e.y - cy) <= e.r + hitPad) {
            this.damageEnemy(e, dmg, isCrit, dirX * 26, dirY * 26, cx, cy, isOverloaded ? 0xc084fc : def.color, { weaponRef: w, weaponTier: w.tier, ...dmgOptsBase });
          }
        }
        for (const py of this.bossPylons) {
          if (py.hp <= 0) continue;
          const proj = clamp((py.x - startX) * dirX + (py.y - startY) * dirY, 0, beamLen);
          const cx = startX + dirX * proj;
          const cy = startY + dirY * proj;
          if (Math.hypot(py.x - cx, py.y - cy) <= py.r + hitPad) {
            this.hitBossPylon(py, dmg);
          }
        }
        return;
      }

      if (w.defId === 'arc' && targetEnemy) {
        if (actor.isHost) sound.zap();
        else this.queueCoopSfx('zap', actor.x, actor.y, actor.id);
        let curr: Enemy | null = targetEnemy;
        const visited = new Set<Enemy>();
        const maxJumps = Math.min(PHASE1_CONFIG.arc.maxChainJumps, 1 + w.tier);
        const chainRange = w.tier >= 7 ? PHASE1_CONFIG.arc.tier7ChainRange : PHASE1_CONFIG.arc.baseChainRange;
        let chainDmg = Math.round(dmg * (1 + elecBonus));
        let prevX = w.x;
        let prevY = w.y;
        for (let k = 0; k < maxJumps && curr; k++) {
          visited.add(curr);
          ws.lightnings.push({ x1: prevX, y1: prevY, x2: curr.x, y2: curr.y, life: 0.16 });
          const a = Math.atan2(curr.y - prevY, curr.x - prevX);
          curr.applyShock(PHASE1_CONFIG.arc.shockDuration);
          this.damageEnemy(
            curr, chainDmg, isCrit,
            Math.cos(a) * FEEL_CONFIG.knockback.arc,
            Math.sin(a) * FEEL_CONFIG.knockback.arc,
            curr.x, curr.y, isOverloaded ? 0xc084fc : UI_THEME.accentYellow,
            { isLightning: true, weaponRef: w, weaponTier: w.tier, chainDepth: 0, ...dmgOptsBase }
          );
          prevX = curr.x;
          prevY = curr.y;
          chainDmg = Math.max(1, Math.round(chainDmg * 0.85));
          let next: Enemy | null = null;
          let nd: number = chainRange;
          for (const e of this.enemies) {
            if (e.hp <= 0 || visited.has(e)) continue;
            const d = Math.hypot(e.x - prevX, e.y - prevY);
            if (d < nd) { nd = d; next = e; }
          }
          curr = next;
        }
        return;
      }

      if (actor.isHost) {
        if (w.defId === 'missile' || w.defId === 'grenade') sound.missile();
        else sound.laser();
      } else {
        this.queueCoopSfx(w.defId === 'missile' || w.defId === 'grenade' ? 'missile' : 'laser', actor.x, actor.y, actor.id);
      }

      const basePierce = w.defId === 'railgun'
        ? 3 + w.tier
        : w.defId === 'repulsor'
          ? Math.max(0, w.tier - 1)
          : w.defId === 'drone' && w.tier >= 3
            ? 1
            : 0;
      const modPierceAdd = hasPierceMod
        ? MODULE_DEFS.mod_pierce.balanceConfig.pierceAdd + (isOverloaded ? MODULE_DEFS.mod_overload.balanceConfig.synergyPierceAdd : 0)
        : 0;
      const bulletDmg = hasPierceMod ? Math.round(dmg * MODULE_DEFS.mod_pierce.balanceConfig.dmgMult) : dmg;
      const splashScaled = def.splash ? Math.round(def.splash * (1 + (w.tier - 1) * 0.14) * blastBonus) : 0;
      const bulletR = (w.defId === 'grenade' ? 9 : w.defId === 'missile' ? 8 : w.defId === 'railgun' ? 7 : w.defId === 'drone' ? 4.5 : 6) * (isOverloaded ? 1.28 : 1);
      const shredMult = w.defId === 'missile' && w.tier >= 3
        ? (w.tier >= 7 ? PHASE1_CONFIG.blast.shredTier7Mult : PHASE1_CONFIG.blast.shredTier3Mult)
        : undefined;
      const pierceSplash = w.defId === 'repulsor' && w.tier >= PHASE1_CONFIG.repulsor.pierceSplashTier
        ? PHASE1_CONFIG.repulsor.pierceSplashRadius
        : undefined;
      const shotAngles = w.defId === 'repulsor' && w.tier >= PHASE1_CONFIG.repulsor.dualShotTier
        ? [w.angle - 0.08, w.angle + 0.08]
        : [w.angle];

      if (w.defId === 'missile') {
        const fwdX = Math.cos(w.angle);
        const fwdY = Math.sin(w.angle);
        const sideX = -fwdY;
        const sideY = fwdX;
        const perDmg = Math.max(1, Math.round(bulletDmg * 0.5));
        const perSplash = Math.round(splashScaled * 0.85);
        for (const [side, spread] of [[-5.5, -0.14], [5.5, 0.14]] as const) {
          const sa = w.angle + spread;
          ws.bullets.push({
            defId: w.defId,
            x: w.x + fwdX * 11 + sideX * side,
            y: w.y + fwdY * 11 + sideY * side,
            vx: Math.cos(sa) * def.speed,
            vy: Math.sin(sa) * def.speed,
            dmg: perDmg,
            isCrit,
            color: isOverloaded ? 0xc084fc : def.color,
            hexColor: isOverloaded ? '#c084fc' : def.hexColor,
            r: bulletR,
            life: 1.5,
            homing: true,
            splash: perSplash,
            pierce: basePierce + modPierceAdd + (def.tags.includes('穿透') ? pierceBonus : 0),
            hitSet: new Set(),
            shredMult,
            pierceSplash,
            isOverloaded,
            weaponRef: w,
            weaponTier: w.tier
          });
        }
      } else {
        for (const sa of shotAngles) {
          ws.bullets.push({
            defId: w.defId,
            x: w.x,
            y: w.y,
            vx: Math.cos(sa) * def.speed,
            vy: Math.sin(sa) * def.speed,
            dmg: bulletDmg,
            isCrit,
            color: isOverloaded ? 0xc084fc : def.color,
            hexColor: isOverloaded ? '#c084fc' : def.hexColor,
            r: bulletR,
            life: w.defId === 'railgun' ? 1.0 : 1.5,
            homing: false,
            splash: splashScaled,
            pierce: basePierce + modPierceAdd + (def.tags.includes('穿透') ? pierceBonus : 0),
            hitSet: new Set(),
            shredMult,
            pierceSplash,
            isOverloaded,
            weaponRef: w,
            weaponTier: w.tier
          });
        }
      }

      // Phase 1 · 追踪微导弹 VII 阶质变：追加 1 枚子母微弹
      if (w.defId === 'missile' && w.tier >= PHASE1_CONFIG.blast.clusterTier) {
        const subA = w.angle + (Math.random() > 0.5 ? 0.35 : -0.35);
        ws.bullets.push({
          defId: 'missile',
          x: w.x,
          y: w.y,
          vx: Math.cos(subA) * def.speed * 1.12,
          vy: Math.sin(subA) * def.speed * 1.12,
          dmg: Math.max(1, Math.round(bulletDmg * 0.6)),
          isCrit: false,
          color: 0xfbbf24,
          hexColor: '#fbbf24',
          r: 6,
          life: 1.35,
          homing: true,
          splash: Math.round(splashScaled * 0.72),
          pierce: 0,
          hitSet: new Set(),
          shredMult,
          isCluster: true
        });
      }
    });
  }

  /** 实验性开关：怪物与玩家的实体圆形碰撞箱（设为 false 或删除该方法即可回退） */
  private readonly enableSolidCollision = true;

  private getEntityMass(type: Enemy['type']): number {
    if (type === 'boss') return 18;
    if (type === 'tank') return 3.2;
    if (type === 'shooter') return 1.2;
    return 1.0;
  }

  private isWithinAnyAlivePlayer(x: number, y: number, maxDistSq: number): boolean {
    const hDx = x - this.player.x;
    const hDy = y - this.player.y;
    if (hDx * hDx + hDy * hDy <= maxDistSq) return true;
    if (this.coopRole !== 'host' || this.remotePlayers.length === 0) return false;
    for (let i = 0; i < this.remotePlayers.length; i++) {
      const rp = this.remotePlayers[i];
      if (rp.downed) continue;
      const rDx = x - rp.x;
      const rDy = y - rp.y;
      if (rDx * rDx + rDy * rDy <= maxDistSq) return true;
    }
    return false;
  }

  private collisionGridKey(cx: number, cy: number): number {
    return ((cx + 32768) << 16) ^ (cy + 32768);
  }

  /** M3.8 空间哈希网格重建（复用桶数组降低 W25+ GC 抖动，同时记录最大怪物半径） */
  private rebuildCollisionGrid(): void {
    const enemies = this.enemies;
    const cellSize = this.collisionCellSize;
    const grid = this.collisionGrid;
    for (const bucket of grid.values()) bucket.length = 0;
    let maxR = 24;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.hp <= 0 || e.spawnWarn > 0) continue;
      if (e.r > maxR) maxR = e.r;
      const k = this.collisionGridKey(Math.floor(e.x / cellSize), Math.floor(e.y / cellSize));
      let bucket = grid.get(k);
      if (!bucket) {
        bucket = [];
        grid.set(k, bucket);
      }
      bucket.push(i);
    }
    this.maxEnemyRadius = maxR;
  }

  /** M3.8 基于空间哈希网格的圆形邻域查询（复用缓存数组，零临时分配） */
  private queryCollisionGrid(x: number, y: number, radius: number): number[] {
    const out = this.gridQueryBuf;
    out.length = 0;
    const cellSize = this.collisionCellSize;
    const minCx = Math.floor((x - radius) / cellSize);
    const maxCx = Math.floor((x + radius) / cellSize);
    const minCy = Math.floor((y - radius) / cellSize);
    const maxCy = Math.floor((y + radius) / cellSize);
    const grid = this.collisionGrid;
    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const bucket = grid.get(this.collisionGridKey(cx, cy));
        if (!bucket) continue;
        for (let bi = 0; bi < bucket.length; bi++) {
          out.push(bucket[bi]);
        }
      }
    }
    return out;
  }

  private resolveSolidCollisions(): void {
    const enemies = this.enemies;
    const cellSize = this.collisionCellSize;
    const grid = this.collisionGrid;
    const keyOf = (cx: number, cy: number): number => this.collisionGridKey(cx, cy);

    // 1. 构建空间哈希网格
    this.rebuildCollisionGrid();

    // 2. 怪物 ↔ 怪物 实体碰撞分离（按质量反比推开，Boss/坦克更稳重）
    for (let i = 0; i < enemies.length; i++) {
      const a = enemies[i];
      if (a.hp <= 0 || a.spawnWarn > 0) continue;
      const cx = Math.floor(a.x / cellSize);
      const cy = Math.floor(a.y / cellSize);
      const invMassA = 1 / this.getEntityMass(a.type);

      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const bucket = grid.get(keyOf(cx + ox, cy + oy));
          if (!bucket) continue;
          for (let bi = 0; bi < bucket.length; bi++) {
            const j = bucket[bi];
            if (j <= i) continue;
            const b = enemies[j];
            const minDist = (a.r + b.r) * 0.94;
            let dx = b.x - a.x;
            let dy = b.y - a.y;
            const d2 = dx * dx + dy * dy;
            if (d2 >= minDist * minDist) continue;

            let d = Math.sqrt(d2);
            if (d < 0.001) {
              const ang = ((i * 73 + j * 137) % 360) * (Math.PI / 180);
              dx = Math.cos(ang);
              dy = Math.sin(ang);
              d = 1;
            }
            const overlap = minDist - d;
            const nx = dx / d;
            const ny = dy / d;
            const invMassB = 1 / this.getEntityMass(b.type);
            const sumInv = invMassA + invMassB;
            const pushA = overlap * (invMassA / sumInv);
            const pushB = overlap * (invMassB / sumInv);
            a.x -= nx * pushA;
            a.y -= ny * pushA;
            b.x += nx * pushB;
            b.y += ny * pushB;
          }
        }
      }
    }

    // 3. 玩家 ↔ 怪物 实体碰撞分离（避免直接穿模）
    const p = this.player;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.hp <= 0 || e.spawnWarn > 0) continue;
      const minDist = (e.r + p.r) * 0.94;
      let dx = p.x - e.x;
      let dy = p.y - e.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minDist * minDist) continue;

      let d = Math.sqrt(d2);
      if (d < 0.001) {
        dx = 1;
        dy = 0;
        d = 1;
      }
      const overlap = minDist - d;
      const nx = dx / d;
      const ny = dy / d;
      const playerRatio = e.type === 'boss' ? 0.85 : e.type === 'tank' ? 0.65 : 0.45;
      const enemyRatio = 1 - playerRatio;
      p.x += nx * overlap * playerRatio;
      p.y += ny * overlap * playerRatio;
      e.x -= nx * overlap * enemyRatio;
      e.y -= ny * overlap * enemyRatio;
    }
  }

  private stepBullets(dt: number): void {
    this.stepBulletsForActor({
      id: 'host',
      x: this.player.x,
      y: this.player.y,
      weaponSys: this.weaponSys,
      isHost: true
    }, dt);
  }

  private stepBulletsForActor(
    actor: {
      id: string;
      x: number;
      y: number;
      weaponSys: WeaponSystem;
      isHost: boolean;
    },
    dt: number
  ): void {
    const ws = actor.weaponSys;
    const dmgOptsBase = actor.isHost ? {} : { attackerId: actor.id };
    if (ws.bullets.length > 0 && this.enemies.length > 0 && actor.isHost) {
      this.rebuildCollisionGrid();
    }
    for (const b of ws.bullets) {
      b.life -= dt;
      if (b.life <= 0) continue;
      if (b.homing && this.enemies.length > 0) {
        let best: Enemy | null = null;
        let bd2 = 440 * 440;
        const homingIdx = this.queryCollisionGrid(b.x, b.y, 440 + this.maxEnemyRadius);
        for (let hi = 0; hi < homingIdx.length; hi++) {
          const e = this.enemies[homingIdx[hi]];
          if (!e || e.hp <= 0) continue;
          const dx = e.x - b.x;
          const dy = e.y - b.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < bd2) { bd2 = d2; best = e; }
        }
        if (best) {
          const desired = Math.atan2(best.y - b.y, best.x - b.x);
          const sp = Math.hypot(b.vx, b.vy);
          b.vx += (Math.cos(desired) * sp - b.vx) * Math.min(1, dt * 8);
          b.vy += (Math.sin(desired) * sp - b.vy) * Math.min(1, dt * 8);
        }
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      const pDx = b.x - actor.x;
      const pDy = b.y - actor.y;
      if (pDx * pDx + pDy * pDy > 950 * 950) {
        b.life = 0;
        continue;
      }

      const hitIdx = this.queryCollisionGrid(b.x, b.y, b.r + this.maxEnemyRadius);
      for (let hi = 0; hi < hitIdx.length; hi++) {
        const e = this.enemies[hitIdx[hi]];
        if (!e || e.hp <= 0 || b.life <= 0 || b.hitSet.has(e) || e.spawnWarn > 0) continue;
        const dx = e.x - b.x;
        const dy = e.y - b.y;
        const hitR = e.r + b.r;
        if (dx * dx + dy * dy < hitR * hitR) {
          b.hitSet.add(e);
          if (b.splash > 0) {
            if (actor.isHost) {
              sound.boom();
              this.addShake(this.shakeConfig.boom);
            }
            this.queueCoopSfx('boom', b.x, b.y);
            ws.spawnParticles(b.x, b.y, UI_THEME.accentOrange, FEEL_CONFIG.particles.boomCount, FEEL_CONFIG.particles.boomSpeed);
            this.killRings.push({
              x: b.x, y: b.y, rStart: 14, rEnd: b.splash,
              life: 0.22, maxLife: 0.22, color: b.isCluster ? 0xfbbf24 : UI_THEME.accentOrange, lineW: 3, alpha: 0.72
            });
            const splashIdx = this.queryCollisionGrid(b.x, b.y, b.splash + this.maxEnemyRadius);
            for (let ji = 0; ji < splashIdx.length; ji++) {
              const e2 = this.enemies[splashIdx[ji]];
              if (!e2 || e2.hp <= 0) continue;
              const sx = e2.x - b.x;
              const sy = e2.y - b.y;
              const sr = b.splash + e2.r;
              if (sx * sx + sy * sy <= sr * sr) {
                const sd = Math.hypot(sx, sy) || 1;
                if (b.shredMult) e2.applyShred(PHASE1_CONFIG.blast.shredDuration, b.shredMult);
                this.damageEnemy(
                  e2, b.dmg, b.isCrit,
                  (sx / sd) * FEEL_CONFIG.knockback.splash,
                  (sy / sd) * FEEL_CONFIG.knockback.splash,
                  b.x, b.y, UI_THEME.accentOrange,
                  { isExplosion: true, chainDepth: b.isCluster ? 1 : 0, weaponRef: b.isCluster ? undefined : b.weaponRef, weaponTier: b.weaponTier, ...dmgOptsBase }
                );
              }
            }
            b.life = 0;
          } else {
            const a = Math.atan2(b.vy, b.vx);
            const isDroneShot = b.defId === 'drone';
            this.damageEnemy(
              e, b.dmg, b.isCrit,
              Math.cos(a) * FEEL_CONFIG.knockback.bullet,
              Math.sin(a) * FEEL_CONFIG.knockback.bullet,
              b.x, b.y, b.color,
              { isDrone: isDroneShot, weaponRef: b.weaponRef, weaponTier: b.weaponTier, ...dmgOptsBase }
            );
            // Phase 1 · 掌心激光炮 III 阶质变：穿透时迸裂小范围能量溅射
            if (b.pierceSplash && b.pierce > 0) {
              const splashDmg = Math.max(1, Math.round(b.dmg * PHASE1_CONFIG.repulsor.pierceSplashRatio));
              this.killRings.push({
                x: b.x, y: b.y, rStart: 8, rEnd: b.pierceSplash,
                life: 0.14, maxLife: 0.14, color: b.color, lineW: 2, alpha: 0.5
              });
              for (let j = 0; j < this.enemies.length; j++) {
                const e2 = this.enemies[j];
                if (e2 === e || e2.hp <= 0 || e2.spawnWarn > 0) continue;
                const sx = e2.x - b.x;
                const sy = e2.y - b.y;
                const sr = b.pierceSplash + e2.r;
                if (sx * sx + sy * sy <= sr * sr) {
                  this.damageEnemy(e2, splashDmg, false, 0, 0, b.x, b.y, b.color, dmgOptsBase);
                }
              }
            }
            if (b.pierce > 0) b.pierce -= 1;
            else b.life = 0;
          }
        }
      }

      if (b.life > 0) {
        for (const bc of this.beacons) {
          if (bc.hp > 0 && Math.hypot(bc.x - b.x, bc.y - b.y) < bc.r + b.r) {
            this.hitBeacon(bc);
            b.life = 0;
            break;
          }
        }
      }
      if (b.life > 0) {
        for (const py of this.bossPylons) {
          if (py.hp > 0 && Math.hypot(py.x - b.x, py.y - b.y) < py.r + b.r) {
            this.hitBossPylon(py, b.dmg);
            b.life = 0;
            break;
          }
        }
      }
    }
    ws.bullets = ws.bullets.filter(b => b.life > 0);
  }

  private finishWave(): void {
    if (this.player.stats.harvesting > 0) {
      this.gears += this.player.stats.harvesting;
      this.gainXp(Math.round(this.player.stats.harvesting * 0.6));
      this.spawnText(this.player.x, this.player.y - 44, `+${this.player.stats.harvesting} 收获`, UI_THEME.accentYellowHex, 15);
      this.player.stats.harvesting = Math.ceil(this.player.stats.harvesting * 1.05);
    }

    sound.waveEnd();

    if (!this.endless && this.wave >= MAX_WAVE) {
      this.goGameOver(true);
      return;
    }

    // 不强制进商店：无缝推进到下一波
    this.advanceWaveContinuous(this.wave + 1);
  }

  private clearModal(): void {
    this.closeWeaponActionPopup();
    for (const o of this.modalObjects) o.destroy();
    this.modalObjects = [];
  }

  private closeDetailPopup(): void {
    for (const o of this.detailObjects) o.destroy();
    this.detailObjects = [];
  }

  private closeWeaponActionPopup(): void {
    for (const o of this.weaponActionObjects) o.destroy();
    this.weaponActionObjects = [];
  }

  private addModalPanel(x: number, y: number, w: number, h: number, accent: number = UI_THEME.accentOrange, headerHeight = 52): Phaser.GameObjects.Graphics {
    const blocker = this.add.zone(GAME_WIDTH / 2, GAME_HEIGHT / 2, 7280, 6720)
      .setOrigin(0.5)
      .setDepth(39)
      .setInteractive();
    this.modalObjects.push(blocker);
    const g = this.add.graphics().setDepth(40);
    g.fillStyle(UI_THEME.backdrop, 0.84);
    g.fillRect(-3000, -3000, 7280, 6720);
    drawIndustrialPanel(g, x, y, w, h, {
      fill: UI_THEME.panel,
      border: UI_THEME.borderStrong,
      accentTop: accent,
      headerHeight
    });
    this.modalObjects.push(g);
    return g;
  }

  /** 右侧常驻「属性」栏（商店 / 升级界面共用） */
  private renderStatsSidebar(x: number, y: number, w: number, h: number): void {
    const g = this.add.graphics().setDepth(41);
    drawIndustrialPanel(g, x, y, w, h, {
      fill: UI_THEME.panelInner,
      border: UI_THEME.borderStrong,
      accentTop: UI_THEME.accentOrange,
      headerHeight: 40
    });
    this.modalObjects.push(g);

    const f = UI_THEME.font;
    const header = this.add.text(x + 16, y + 21, '属性', {
      fontFamily: f, fontSize: '15px', fontStyle: 'bold', color: UI_THEME.accentOrangeHex
    }).setOrigin(0, 0.5).setDepth(42);
    this.modalObjects.push(header);

    const s = this.player.stats;
    const effAtk = this.getEffectiveAtkSpd();
    const effArmor = this.getEffectiveArmor();

    const colorFor = (val: number): string =>
      val > 0 ? UI_THEME.accentGreenHex : val < 0 ? UI_THEME.accentRedHex : UI_THEME.textSecondary;

    const rows: Array<{ icon: string; label: string; value: string; color: string; iconColor: number }> = [
      { icon: 'hp', label: '最大生命', value: `${Math.ceil(s.hp)}/${s.maxHp}`, color: UI_THEME.accentRedHex, iconColor: UI_THEME.accentRed },
      { icon: 'shield', label: '最大护盾', value: `${Math.floor(s.shield)}/${s.maxShield}`, color: UI_THEME.accentCyanHex, iconColor: UI_THEME.accentCyan },
      { icon: 'dmg', label: '伤害加成', value: `${s.dmgPct >= 0 ? '+' : ''}${s.dmgPct}%`, color: colorFor(s.dmgPct), iconColor: UI_THEME.accentOrange },
      { icon: 'speed', label: '攻击速度', value: `${effAtk >= 0 ? '+' : ''}${effAtk}%`, color: colorFor(effAtk), iconColor: UI_THEME.accentYellow },
      { icon: 'crit', label: '暴击率', value: `${s.crit}%`, color: colorFor(s.crit), iconColor: UI_THEME.accentYellow },
      { icon: 'shield', label: '护甲', value: `${effArmor}`, color: colorFor(effArmor), iconColor: 0xa1a1aa },
      { icon: 'speed', label: '闪避率', value: `${s.dodge}%`, color: colorFor(s.dodge), iconColor: UI_THEME.accentCyan },
      { icon: 'hp', label: '生命窃取', value: `${s.lifesteal}%`, color: colorFor(s.lifesteal), iconColor: UI_THEME.accentGreen },
      { icon: 'speed', label: '移动速度', value: `${s.speedPct >= 0 ? '+' : ''}${s.speedPct}%`, color: colorFor(s.speedPct), iconColor: 0xf4f4f5 },
      { icon: 'gear', label: '拾取范围', value: `${s.pickup}`, color: UI_THEME.textPrimary, iconColor: 0xa1a1aa },
      { icon: 'gear', label: '收获值', value: `${s.harvesting}`, color: colorFor(s.harvesting), iconColor: UI_THEME.accentYellow },
      { icon: 'luck', label: '幸运值', value: `${s.luck}`, color: colorFor(s.luck), iconColor: UI_THEME.accentGreen }
    ];

    const stepY = Math.min(38, (h - 54) / rows.length);
    rows.forEach((r, idx) => {
      const ry = y + 54 + idx * stepY;
      drawUiIcon(g, r.icon, x + 22, ry + 10, 14, r.iconColor);
      const kt = this.add.text(x + 38, ry + 10, r.label, {
        fontFamily: f, fontSize: '13px', color: UI_THEME.textSecondary
      }).setOrigin(0, 0.5).setDepth(42);
      const vt = this.add.text(x + w - 16, ry + 10, r.value, {
        fontFamily: f, fontSize: '14px', fontStyle: 'bold', color: r.color
      }).setOrigin(1, 0.5).setDepth(42);
      g.lineStyle(1, 0x16181c, 1);
      g.lineBetween(x + 14, ry + stepY - 3, x + w - 14, ry + stepY - 3);
      this.modalObjects.push(kt, vt);
    });
  }

  /** 暂停菜单 */
  private openPauseMenu(): void {
    this.mode = 'paused';
    this.clearModal();
    this.addModalPanel(440, 136, 400, 448, UI_THEME.accentOrange, 52);

    const t = this.add.text(GAME_WIDTH / 2, 162, '暂停', {
      fontFamily: UI_THEME.font, fontSize: '20px', fontStyle: 'bold', color: UI_THEME.accentOrangeHex
    }).setOrigin(0.5).setDepth(42);
    this.modalObjects.push(t);

    const actions: Array<{ label: string; variant: 'primary' | 'secondary' | 'danger'; onClick: () => void }> = [
      { label: '继续战斗', variant: 'primary', onClick: () => { this.clearModal(); this.mode = 'playing'; } },
      { label: '查看背包 (B)', variant: 'secondary', onClick: () => this.openInventory('paused') },
      { label: '系统设置', variant: 'secondary', onClick: () => this.openSettings('paused') },
      { label: '重新开始', variant: 'secondary', onClick: () => this.scene.start('GameScene', { endless: this.endless }) },
      { label: '返回主菜单', variant: 'danger', onClick: () => this.scene.start('MenuScene') }
    ];

    actions.forEach((act, i) => {
      const b = createIndustrialButton(this, GAME_WIDTH / 2, 232 + i * 64, 290, 46, act.label, act.variant, act.onClick, {
        fontSize: 16, depth: 43
      });
      this.modalObjects.push(b.container);
    });
  }

  /** 设置界面 */
  private openSettings(returnTo: ModalMode): void {
    this.returnMode = returnTo;
    this.mode = 'settings';
    this.clearModal();
    this.addModalPanel(330, 92, 620, 536, UI_THEME.accentOrange, 52);

    const title = this.add.text(360, 118, '系统设置', {
      fontFamily: UI_THEME.font, fontSize: '20px', fontStyle: 'bold', color: UI_THEME.accentOrangeHex
    }).setOrigin(0, 0.5).setDepth(42);
    this.modalObjects.push(title);

    const muteLabel = this.add.text(370, 172, '全局音效', {
      fontFamily: UI_THEME.font, fontSize: '16px', fontStyle: 'bold', color: UI_THEME.textPrimary
    }).setOrigin(0, 0.5).setDepth(42);
    const muteBtn = createIndustrialButton(
      this, 810, 172, 160, 40,
      this.settings.muted ? '已静音' : '已开启',
      this.settings.muted ? 'ghost' : 'info',
      () => {
        this.settings.muted = !this.settings.muted;
        this.applySettings();
        saveGameSettings(this.settings);
        this.muteBtn?.setLabel(this.settings.muted ? '静音' : '音效');
        this.muteBtn?.setSelected(!this.settings.muted);
        this.openSettings(returnTo);
      },
      { fontSize: 15, selected: !this.settings.muted, depth: 43 }
    );

    const volLabel = this.add.text(370, 234, `主音量  ${Math.round(this.settings.volume * 100)}%`, {
      fontFamily: UI_THEME.font, fontSize: '16px', fontStyle: 'bold', color: UI_THEME.accentCyanHex
    }).setOrigin(0, 0.5).setDepth(42);
    const barG = this.add.graphics().setDepth(41);
    drawIndustrialGauge(barG, 550, 226, 220, 16, this.settings.volume, UI_THEME.accentCyan);
    const volMinus = createIndustrialButton(this, 810, 234, 54, 34, '-10', 'secondary', () => {
      this.settings.volume = Math.max(0, Math.round((this.settings.volume - 0.1) * 10) / 10);
      this.applySettings();
      saveGameSettings(this.settings);
      sound.unlock(); sound.pickup();
      this.openSettings(returnTo);
    }, { fontSize: 13, depth: 43 });
    const volPlus = createIndustrialButton(this, 874, 234, 54, 34, '+10', 'secondary', () => {
      this.settings.volume = Math.min(1, Math.round((this.settings.volume + 0.1) * 10) / 10);
      this.applySettings();
      saveGameSettings(this.settings);
      sound.unlock(); sound.pickup();
      this.openSettings(returnTo);
    }, { fontSize: 13, depth: 43 });

    const shLabel = this.add.text(370, 296, `震动倍率  ${Math.round(this.settings.shakeScale * 100)}%`, {
      fontFamily: UI_THEME.font, fontSize: '16px', fontStyle: 'bold', color: UI_THEME.accentOrangeHex
    }).setOrigin(0, 0.5).setDepth(42);
    const shBarG = this.add.graphics().setDepth(41);
    drawIndustrialGauge(shBarG, 550, 288, 220, 16, this.settings.shakeScale / 2, UI_THEME.accentOrange);
    const shMinus = createIndustrialButton(this, 810, 296, 54, 34, '-25', 'secondary', () => {
      this.settings.shakeScale = Math.max(0, Math.round((this.settings.shakeScale - 0.25) * 100) / 100);
      this.applySettings();
      saveGameSettings(this.settings);
      this.openSettings(returnTo);
    }, { fontSize: 13, depth: 43 });
    const shPlus = createIndustrialButton(this, 874, 296, 54, 34, '+25', 'secondary', () => {
      this.settings.shakeScale = Math.min(2, Math.round((this.settings.shakeScale + 0.25) * 100) / 100);
      this.applySettings();
      saveGameSettings(this.settings);
      this.openSettings(returnTo);
    }, { fontSize: 13, depth: 43 });

    const hqLabel = this.add.text(370, 358, '高画质模式', {
      fontFamily: UI_THEME.font, fontSize: '16px', fontStyle: 'bold', color: UI_THEME.textPrimary
    }).setOrigin(0, 0.5).setDepth(42);
    const hqHint = this.add.text(550, 358, '手机上限 1.5× / PC 上限 2×', {
      fontFamily: UI_THEME.font, fontSize: '12px', color: UI_THEME.textMuted
    }).setOrigin(0, 0.5).setDepth(42);
    const hqBtn = createIndustrialButton(
      this, 810, 358, 160, 40,
      this.settings.highQuality ? '已开启' : '已关闭',
      this.settings.highQuality ? 'info' : 'ghost',
      () => {
        this.settings.highQuality = !this.settings.highQuality;
        saveGameSettings(this.settings);
        applyQualityMode(this.game, this.settings.highQuality);
        sound.unlock(); sound.pickup();
        this.openSettings(returnTo);
      },
      { fontSize: 15, selected: this.settings.highQuality, depth: 43 }
    );

    const joyLabel = this.add.text(370, 420, '虚拟摇杆', {
      fontFamily: UI_THEME.font, fontSize: '16px', fontStyle: 'bold', color: UI_THEME.textPrimary
    }).setOrigin(0, 0.5).setDepth(42);
    const joyHint = this.add.text(550, 420, '开:左半屏浮动 / 关:角色中心移动', {
      fontFamily: UI_THEME.font, fontSize: '12px', color: UI_THEME.textMuted
    }).setOrigin(0, 0.5).setDepth(42);
    const joyBtn = createIndustrialButton(
      this, 810, 420, 160, 40,
      this.settings.showJoystick ? '已显示' : '已隐藏',
      this.settings.showJoystick ? 'info' : 'ghost',
      () => {
        this.settings.showJoystick = !this.settings.showJoystick;
        saveGameSettings(this.settings);
        setMobileJoystickEnabled(this.settings.showJoystick);
        this.touchFollow.active = false;
        this.touchFollow.pointerId = null;
        sound.unlock(); sound.pickup();
        this.openSettings(returnTo);
      },
      { fontSize: 15, selected: this.settings.showJoystick, depth: 43 }
    );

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
    ).setOrigin(0, 0.5).setDepth(42);
    const recBtn = createIndustrialButton(
      this, 810, 482, 160, 40,
      bestWave <= 0 ? '暂无记录' : (this.confirmResetRecord ? '确认清空？' : '重置纪录'),
      bestWave <= 0 ? 'ghost' : (this.confirmResetRecord ? 'danger' : 'secondary'),
      () => {
        if (bestWave <= 0) return;
        if (!this.confirmResetRecord) {
          this.confirmResetRecord = true;
          sound.unlock(); sound.pickup();
          this.openSettings(returnTo);
          return;
        }
        resetBestWave();
        this.runBestRecord = false;
        this.confirmResetRecord = false;
        sound.unlock(); sound.hurt();
        this.openSettings(returnTo);
      },
      { fontSize: 15, depth: 43 }
    );

    const resetBtn = createIndustrialButton(this, 520, 566, 180, 44, '恢复默认', 'ghost', () => {
      this.settings = { ...DEFAULT_SETTINGS };
      this.applySettings();
      saveGameSettings(this.settings);
      applyQualityMode(this.game, this.settings.highQuality);
      setMobileJoystickEnabled(this.settings.showJoystick);
      this.touchFollow.active = false;
      this.touchFollow.pointerId = null;
      this.confirmResetRecord = false;
      this.muteBtn?.setLabel(this.settings.muted ? '静音' : '音效');
      this.openSettings(returnTo);
    }, { fontSize: 15, depth: 43 });

    const doneBtn = createIndustrialButton(this, 760, 566, 180, 44, '返回', 'primary', () => {
      this.confirmResetRecord = false;
      this.closeSettings();
    }, { fontSize: 15, depth: 43 });

    this.modalObjects.push(
      muteLabel, muteBtn.container,
      volLabel, barG, volMinus.container, volPlus.container,
      shLabel, shBarG, shMinus.container, shPlus.container,
      hqLabel, hqHint, hqBtn.container,
      joyLabel, joyHint, joyBtn.container,
      recLabel, recBtn.container,
      resetBtn.container, doneBtn.container
    );
  }

  private closeSettings(): void {
    this.confirmResetRecord = false;
    if (this.returnMode === 'paused') this.openPauseMenu();
    else { this.clearModal(); this.mode = 'playing'; }
  }

  private applyTrainingHero(heroId: string): void {
    this.trainHeroId = heroId;
    applyHeroProfile(this.player, heroId);
  }

  private openTrainingPanel(): void {
    this.mode = 'training';
    this.clearModal();
    this.addModalPanel(150, 74, 980, 572, UI_THEME.accentCyan, 50);

    const f = { fontFamily: UI_THEME.font, fontStyle: 'bold' };
    const title = this.add.text(184, 99, '训练模式控制台（全部英雄解锁 · 不计入最高波次存档）', {
      ...f, fontSize: '18px', color: UI_THEME.accentCyanHex
    }).setOrigin(0, 0.5).setDepth(42);
    const closeBtn = createIndustrialButton(this, 1054, 99, 96, 32, '关闭 (T)', 'secondary', () => {
      this.clearModal();
      this.mode = 'playing';
    }, { fontSize: 13, depth: 43 });
    this.modalObjects.push(title, closeBtn.container);

    // 1. 切换英雄（全部解锁）
    const heroLbl = this.add.text(184, 154, '1. 选择英雄（全部解锁）', { ...f, fontSize: '14px', color: UI_THEME.textSecondary }).setOrigin(0, 0.5).setDepth(42);
    this.modalObjects.push(heroLbl);
    HERO_POOL.forEach((h, i) => {
      const active = this.trainHeroId === h.id;
      const btn = createIndustrialButton(
        this, 270 + i * 204, 194, 184, 42,
        `${active ? '● ' : ''}${h.name}`,
        active ? 'info' : 'secondary',
        () => {
          this.applyTrainingHero(h.id);
          sound.unlock(); sound.pickup();
          this.spawnText(this.player.x, this.player.y - 40, `已切换：${h.name}`, UI_THEME.accentCyanHex, 16);
          this.openTrainingPanel();
        },
        { fontSize: 14, selected: active, depth: 43 }
      );
      this.modalObjects.push(btn.container);
    });

    // 2. 生成指定等级怪物 / Boss
    const spawnLbl = this.add.text(184, 248, `2. 生成怪物（当前等级：W${this.trainWave}）`, { ...f, fontSize: '14px', color: UI_THEME.textSecondary }).setOrigin(0, 0.5).setDepth(42);
    this.modalObjects.push(spawnLbl);
    const waveSteps: Array<[string, () => void]> = [
      ['-10', () => { this.trainWave = Math.max(1, this.trainWave - 10); }],
      ['-1', () => { this.trainWave = Math.max(1, this.trainWave - 1); }],
      ['W10', () => { this.trainWave = 10; }],
      ['W20', () => { this.trainWave = 20; }],
      ['+1', () => { this.trainWave = Math.min(200, this.trainWave + 1); }],
      ['+10', () => { this.trainWave = Math.min(200, this.trainWave + 10); }]
    ];
    waveSteps.forEach(([lbl, fn], i) => {
      const btn = createIndustrialButton(this, 636 + i * 74, 248, 66, 30, lbl, 'ghost', () => {
        fn();
        sound.unlock(); sound.pickup();
        this.openTrainingPanel();
      }, { fontSize: 12, depth: 43 });
      this.modalObjects.push(btn.container);
    });

    const spawnBtns: Array<[string, 'primary' | 'secondary' | 'warning' | 'danger' | 'info' | 'ghost', () => void]> = [
      ['追击怪', 'secondary', () => this.spawnEnemy('chaser', false, this.trainWave, 0)],
      ['冲锋快怪', 'secondary', () => this.spawnEnemy('dasher', false, this.trainWave, 0)],
      ['重甲肉盾', 'secondary', () => this.spawnEnemy('tank', false, this.trainWave, 0)],
      ['远程射手', 'secondary', () => this.spawnEnemy('shooter', false, this.trainWave, 0)],
      ['自爆电容', 'warning', () => this.spawnEnemy('bomber', false, this.trainWave, 0)],
      ['护盾支援', 'info', () => this.spawnEnemy('shielder', false, this.trainWave, 0)],
      ['奥创雏形', 'warning', () => this.spawnBoss(this.trainWave, 'mid')],
      ['超级奥创', 'danger', () => this.spawnBoss(this.trainWave, 'final')],
      ['清空全场', 'ghost', () => {
        this.enemies = [];
        this.enemyBullets = [];
        this.bossMissiles = [];
        this.bossLasers = [];
        this.bossEmpRings = [];
        this.bossPylons = [];
        this.empSlowTimer = 0;
      }]
    ];
    spawnBtns.forEach(([lbl, variant, fn], i) => {
      const bx = 216 + i * 106;
      const btn = createIndustrialButton(this, bx, 294, 98, 42, lbl, variant, () => {
        fn();
        sound.unlock(); sound.buy();
        if (lbl === '奥创雏形' || lbl === '超级奥创') {
          this.clearModal();
          this.mode = 'playing';
        }
      }, { fontSize: 12, depth: 43 });
      this.modalObjects.push(btn.container);
    });

    // 3. 直接购买/装配武器（独立武器库界面，支持分类筛选与分页）
    const totalWepCount = Object.keys(WEAPON_DEFS).length;
    const wepLbl = this.add.text(184, 366, `3. 直接购买武器（当前阶位：${TIER_NAMES[this.trainTier]} 阶 · 已装配 ${this.weaponSys.equipped.length}/${MAX_WEAPONS}）`, { ...f, fontSize: '14px', color: UI_THEME.textSecondary }).setOrigin(0, 0.5).setDepth(42);
    this.modalObjects.push(wepLbl);

    const openWepBtn = createIndustrialButton(
      this, 366, 420, 364, 52,
      `打开武器库 · 直接购买 (共 ${totalWepCount} 把) →`,
      'primary',
      () => {
        sound.unlock(); sound.pickup();
        this.openTrainingWeaponPanel();
      },
      { fontSize: 15, depth: 43 }
    );
    const wepTip = this.add.text(572, 420, '支持 I–X 阶选择、英雄专属筛选与翻页浏览', {
      fontFamily: UI_THEME.font, fontSize: '13px', color: UI_THEME.textMuted
    }).setOrigin(0, 0.5).setDepth(42);
    this.modalObjects.push(openWepBtn.container, wepTip);

    // 4. 升级强化与 Boss 测试快捷工具
    const utilLbl = this.add.text(184, 492, '4. 强化与调试快捷操作', { ...f, fontSize: '14px', color: UI_THEME.textSecondary }).setOrigin(0, 0.5).setDepth(42);
    this.modalObjects.push(utilLbl);
    const utils: Array<[string, 'primary' | 'secondary' | 'warning' | 'danger', () => void]> = [
      ['+1 级强化', 'primary', () => {
        this.pendingLevelUps += 1;
        this.levelUpReturnTo = 'playing';
        this.openLevelUp(false);
      }],
      ['打开商店', 'secondary', () => {
        this.shopFromLevelUp = true;
        this.openShop();
      }],
      ['回满血盾', 'secondary', () => {
        this.player.stats.hp = this.player.stats.maxHp;
        this.player.stats.shield = this.player.stats.maxShield;
        this.empSlowTimer = 0;
        sound.pickup();
      }],
      ['Boss 半血(二阶段)', 'danger', () => {
        for (const e of this.enemies) {
          if (e.type === 'boss' && e.hp > 0) {
            e.hp = Math.max(1, Math.floor(e.maxHp * 0.49));
          }
        }
        this.clearModal();
        this.mode = 'playing';
      }]
    ];
    utils.forEach(([lbl, variant, fn], i) => {
      const btn = createIndustrialButton(this, 276 + i * 212, 542, 192, 46, lbl, variant, () => {
        sound.unlock();
        fn();
      }, { fontSize: 14, depth: 43 });
      this.modalObjects.push(btn.container);
    });

    const tip = this.add.text(GAME_WIDTH / 2, 600, '提示：训练模式初始 99999 齿轮，可随时按 B 查看背包 / 合成武器，按 T 打开或关闭训练台。', {
      fontFamily: UI_THEME.font, fontSize: '12px', color: UI_THEME.textMuted
    }).setOrigin(0.5).setDepth(42);
    this.modalObjects.push(tip);
  }

  /** 训练模式独立武器库界面：支持阶位切换、分类筛选与分页，避免武器增多后拥挤 */
  private openTrainingWeaponPanel(): void {
    this.mode = 'training';
    this.clearModal();
    this.addModalPanel(90, 54, 1100, 612, UI_THEME.accentOrange, 50);

    const f = { fontFamily: UI_THEME.font, fontStyle: 'bold' };
    const activeHero = HERO_POOL.find(h => h.id === this.trainHeroId) ?? HERO_POOL[0];
    const title = this.add.text(124, 84, `训练武器库 · 直接装配（当前英雄：${activeHero.name}）`, {
      ...f, fontSize: '19px', color: UI_THEME.accentOrangeHex
    }).setOrigin(0, 0.5).setDepth(42);

    const backBtn = createIndustrialButton(this, 962, 84, 128, 34, '← 返回训练台', 'secondary', () => {
      sound.unlock(); sound.pickup();
      this.openTrainingPanel();
    }, { fontSize: 13, depth: 43 });
    const closeBtn = createIndustrialButton(this, 1098, 84, 104, 34, '关闭 (T)', 'ghost', () => {
      this.clearModal();
      this.mode = 'playing';
    }, { fontSize: 13, depth: 43 });
    this.modalObjects.push(title, backBtn.container, closeBtn.container);

    // 阶位选择行（I–X）
    const tierLbl = this.add.text(124, 130, `装配阶位：${TIER_NAMES[this.trainTier]} 阶`, {
      ...f, fontSize: '14px', color: UI_THEME.textSecondary
    }).setOrigin(0, 0.5).setDepth(42);
    this.modalObjects.push(tierLbl);

    const allTiers: WeaponTier[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    allTiers.forEach((t, i) => {
      const active = this.trainTier === t;
      const btn = createIndustrialButton(
        this, 294 + i * 58, 130, 50, 32,
        `${TIER_NAMES[t]}`,
        active ? (t >= 9 ? 'danger' : t >= 6 ? 'warning' : 'info') : 'ghost',
        () => {
          this.trainTier = t;
          sound.unlock(); sound.pickup();
          this.openTrainingWeaponPanel();
        },
        { fontSize: 12, selected: active, depth: 43 }
      );
      this.modalObjects.push(btn.container);
    });

    // 分类筛选行
    const allIds = Object.keys(WEAPON_DEFS) as WeaponId[];
    const usableIds = allIds.filter(id => !WEAPON_DEFS[id].exclusiveHero || WEAPON_DEFS[id].exclusiveHero === this.trainHeroId);
    const commonIds = allIds.filter(id => !WEAPON_DEFS[id].exclusiveHero);
    const exclusiveIds = allIds.filter(id => Boolean(WEAPON_DEFS[id].exclusiveHero));

    const filterDefs: Array<{ id: 'all' | 'current_hero' | 'common' | 'exclusive'; label: string; ids: WeaponId[] }> = [
      { id: 'all', label: `全部 (${allIds.length})`, ids: allIds },
      { id: 'current_hero', label: `当前英雄可用 (${usableIds.length})`, ids: usableIds },
      { id: 'common', label: `通用武器 (${commonIds.length})`, ids: commonIds },
      { id: 'exclusive', label: `专属武器 (${exclusiveIds.length})`, ids: exclusiveIds }
    ];

    filterDefs.forEach((fd, i) => {
      const active = this.trainWepFilter === fd.id;
      const btn = createIndustrialButton(
        this, 206 + i * 176, 178, 164, 34,
        fd.label,
        active ? 'info' : 'secondary',
        () => {
          this.trainWepFilter = fd.id;
          this.trainWepPage = 0;
          sound.unlock(); sound.pickup();
          this.openTrainingWeaponPanel();
        },
        { fontSize: 12, selected: active, depth: 43 }
      );
      this.modalObjects.push(btn.container);
    });

    // 分页武器网格（5 列 × 4 行 = 20 把/页）
    const activeFilter = filterDefs.find(fd => fd.id === this.trainWepFilter) ?? filterDefs[0];
    const filteredIds = activeFilter.ids;
    const cols = 5;
    const rows = 4;
    const pageSize = cols * rows;
    const totalPages = Math.max(1, Math.ceil(filteredIds.length / pageSize));
    this.trainWepPage = Phaser.Math.Clamp(this.trainWepPage, 0, totalPages - 1);
    const startIdx = this.trainWepPage * pageSize;
    const pageIds = filteredIds.slice(startIdx, startIdx + pageSize);

    const gridStartX = 224;
    const gridStartY = 250;
    const cardW = 196;
    const cardH = 74;
    const gapX = 208;
    const gapY = 86;

    pageIds.forEach((id, idx) => {
      const def = WEAPON_DEFS[id];
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cx = gridStartX + col * gapX;
      const cy = gridStartY + row * gapY;

      const exHero = def.exclusiveHero ? HERO_POOL.find(h => h.id === def.exclusiveHero) : undefined;
      const btn = createIndustrialButton(
        this, cx, cy, cardW, cardH,
        '',
        exHero ? 'warning' : 'secondary',
        () => {
          sound.unlock(); sound.buy();
          const item = { defId: id, tier: this.trainTier, cd: 0, angle: 0, kick: 0, x: this.player.x, y: this.player.y };
          if (this.weaponSys.equipped.length < MAX_WEAPONS) {
            this.weaponSys.equipped.push(item);
          } else {
            this.weaponSys.equipped[this.weaponSys.equipped.length - 1] = item;
          }
          this.spawnText(this.player.x, this.player.y - 42, `已装配：${def.name} ${TIER_NAMES[this.trainTier]}`, UI_THEME.accentYellowHex, 15);
          this.openTrainingWeaponPanel();
        },
        { fontSize: 13, depth: 43 }
      );
      this.modalObjects.push(btn.container);

      const nameTxt = this.add.text(cx, cy - 11, `${def.name} ${TIER_NAMES[this.trainTier]}`, {
        ...f, fontSize: '14px', color: UI_THEME.textPrimary
      }).setOrigin(0.5).setDepth(44);
      const typeLabel = def.isStaff ? '法杖' : def.melee ? '近战' : '远程';
      const subStr = exHero ? `专属 · ${exHero.name}` : `通用 · ${typeLabel}`;
      const subColor = exHero ? exHero.accentHex : UI_THEME.textSecondary;
      const subTxt = this.add.text(cx, cy + 15, subStr, {
        fontFamily: UI_THEME.font, fontSize: '11px', color: subColor
      }).setOrigin(0.5).setDepth(44);
      this.modalObjects.push(nameTxt, subTxt);
    });

    if (pageIds.length === 0) {
      const emptyTxt = this.add.text(GAME_WIDTH / 2, 380, '当前筛选条件下暂无武器', {
        fontFamily: UI_THEME.font, fontSize: '15px', color: UI_THEME.textMuted
      }).setOrigin(0.5).setDepth(42);
      this.modalObjects.push(emptyTxt);
    }

    // 底部状态与翻页栏
    const equippedNames = this.weaponSys.equipped.map(w => WEAPON_DEFS[w.defId]?.name ?? w.defId).join(' / ');
    const eqTxt = this.add.text(124, 622, `已装配 (${this.weaponSys.equipped.length}/${MAX_WEAPONS})：${equippedNames || '无'}`, {
      fontFamily: UI_THEME.font, fontSize: '12px', color: UI_THEME.textSecondary
    }).setOrigin(0, 0.5).setDepth(42);
    this.modalObjects.push(eqTxt);

    const prevBtn = createIndustrialButton(this, 876, 622, 108, 36, '← 上一页', this.trainWepPage > 0 ? 'secondary' : 'ghost', () => {
      if (this.trainWepPage <= 0) return;
      this.trainWepPage -= 1;
      sound.unlock(); sound.pickup();
      this.openTrainingWeaponPanel();
    }, { fontSize: 13, depth: 43 });

    const pageTxt = this.add.text(984, 622, `${this.trainWepPage + 1} / ${totalPages}`, {
      ...f, fontSize: '14px', color: UI_THEME.textPrimary
    }).setOrigin(0.5).setDepth(42);

    const nextBtn = createIndustrialButton(this, 1092, 622, 108, 36, '下一页 →', this.trainWepPage < totalPages - 1 ? 'secondary' : 'ghost', () => {
      if (this.trainWepPage >= totalPages - 1) return;
      this.trainWepPage += 1;
      sound.unlock(); sound.pickup();
      this.openTrainingWeaponPanel();
    }, { fontSize: 13, depth: 43 });

    this.modalObjects.push(prevBtn.container, pageTxt, nextBtn.container);
  }

  /** 道具/武器/模块高清详情弹窗（按实测文本高度自动排版，杜绝重叠） */
  private openDetailPopup(payload: ItemDetailPayload): void {
    this.closeDetailPopup();
    // 全屏拦截层：阻止穿透到背后商店/背包按钮；背包内点击空白处关闭详情，商店内仅拦截不关闭
    const backdropBlocker = this.add.zone(GAME_WIDTH / 2, GAME_HEIGHT / 2, 7280, 6720)
      .setOrigin(0.5)
      .setDepth(59)
      .setInteractive();
    if (this.mode !== 'shop') {
      backdropBlocker.on('pointerdown', () => {
        this.closeDetailPopup();
      });
    }
    this.detailObjects.push(backdropBlocker);

    const g = this.add.graphics().setDepth(60);
    g.fillStyle(UI_THEME.backdrop, 0.85);
    g.fillRect(-3000, -3000, 7280, 6720);

    const accentColor = payload.kind === 'module' ? payload.accentColor : (TIER_COLORS[payload.tier] ?? UI_THEME.borderStrong);
    const pw = payload.kind === 'module' ? 584 : 540;
    const contentW = pw - 68;
    const cx = GAME_WIDTH / 2;

    const headerLabel = payload.kind === 'weapon' ? '武器详情' : payload.kind === 'module' ? '武器模块详情' : '道具详情';
    const header = this.add.text(0, 0, headerLabel, {
      fontFamily: UI_THEME.font, fontSize: '15px', fontStyle: 'bold', color: UI_THEME.textSecondary
    }).setOrigin(0, 0.5).setDepth(62);

    const badgeText = payload.badgeLabel ?? `${TIER_LABELS[payload.tier]} · ${TIER_NAMES[payload.tier]}阶`;
    const badgeColor = payload.badgeColorHex ?? TIER_HEX[payload.tier];
    const tierBadge = this.add.text(0, 0, badgeText, {
      fontFamily: UI_THEME.font, fontSize: '14px', fontStyle: 'bold', color: badgeColor
    }).setOrigin(1, 0.5).setDepth(62);

    const name = this.add.text(cx, 0, payload.name, {
      fontFamily: UI_THEME.font, fontSize: '25px', fontStyle: 'bold', color: payload.kind === 'module' ? badgeColor : UI_THEME.textPrimary
    }).setOrigin(0.5, 0).setDepth(62);

    const tagsLine = payload.tags && payload.tags.length > 0 ? payload.tags.map(t => `[${t}]`).join('  ') : '';
    const tags = tagsLine
      ? this.add.text(cx, 0, tagsLine, {
          fontFamily: UI_THEME.font, fontSize: '13px', fontStyle: 'bold', color: UI_THEME.accentCyanHex
        }).setOrigin(0.5, 0).setDepth(62)
      : null;

    const stats = this.add.text(cx, 0, wrapCjkText(payload.statsText, contentW, 14), {
      fontFamily: UI_THEME.font, fontSize: '14px', fontStyle: 'bold', color: UI_THEME.accentGreenHex,
      align: 'center', lineSpacing: 6
    }).setOrigin(0.5, 0).setDepth(62);

    const desc = this.add.text(cx, 0, wrapCjkText(payload.desc, contentW, 13), {
      fontFamily: UI_THEME.font, fontSize: '13px', color: UI_THEME.textPrimary,
      align: 'center', lineSpacing: 6
    }).setOrigin(0.5, 0).setDepth(62);

    const extra = payload.extraText
      ? this.add.text(cx, 0, wrapCjkText(payload.extraText, contentW, 12), {
          fontFamily: UI_THEME.font, fontSize: '12px', color: UI_THEME.textMuted,
          align: 'center', lineSpacing: 5
        }).setOrigin(0.5, 0).setDepth(62)
      : null;

    // 按实测高度计算弹窗总高与各区块 Y 坐标，确保任何字号放大倍率下都不会互相重叠或压到关闭按钮
    const headerH = 50;
    const iconSize = 86;
    const btnH = 42;
    let bodyH = 22 + iconSize + 18 + name.height + 10;
    if (tags) bodyH += tags.height + 10;
    bodyH += stats.height + 14;
    bodyH += desc.height + 16;
    if (extra) bodyH += extra.height + 22;
    const ph = Math.max(payload.kind === 'module' ? 460 : 400, headerH + bodyH + btnH + 28);
    const px = Math.round(cx - pw / 2);
    const py = Math.round(GAME_HEIGHT / 2 - ph / 2);

    drawIndustrialPanel(g, px, py, pw, ph, {
      fill: UI_THEME.panelInner,
      border: accentColor,
      borderWidth: 2.5,
      accentTop: accentColor,
      glowColor: accentColor,
      glowAlpha: 0.24,
      headerHeight: headerH
    });
    drawCornerReticle(g, px - 4, py - 4, pw + 8, ph + 8, 0xffffff, 14, 2);

    let cursorY = py + headerH + 22;
    const iconY = cursorY + iconSize / 2;
    drawIndustrialPanel(g, cx - iconSize / 2, cursorY, iconSize, iconSize, {
      fill: UI_THEME.panel,
      border: accentColor,
      borderWidth: 2
    });
    if (payload.kind === 'module') {
      drawModuleIcon(g, payload.iconId as ModuleId, cx, iconY, 68, payload.accentColor);
    } else {
      drawUiIcon(g, payload.iconId, cx, iconY, 54, payload.accentColor);
    }
    this.detailObjects.push(g);

    header.setPosition(px + 22, py + headerH / 2);
    tierBadge.setPosition(px + pw - 22, py + headerH / 2);
    cursorY += iconSize + 18;

    name.setY(cursorY);
    cursorY += name.height + 10;

    if (tags) {
      tags.setY(cursorY);
      cursorY += tags.height + 10;
      this.detailObjects.push(tags);
    }

    stats.setY(cursorY);
    cursorY += stats.height + 14;

    desc.setY(cursorY);
    cursorY += desc.height + 16;

    if (extra) {
      extra.setY(cursorY);
      this.detailObjects.push(extra);
    }

    // 卡片本体拦截层：防止点击卡片内部误关详情或穿透到底下按钮
    const cardBlocker = this.add.zone(px + pw / 2, py + ph / 2, pw, ph)
      .setOrigin(0.5)
      .setDepth(61)
      .setInteractive();
    this.detailObjects.push(cardBlocker);

    const closeBtn = createIndustrialButton(this, cx, py + ph - 24 - btnH / 2, 184, btnH, '关闭', 'secondary', () => {
      this.closeDetailPopup();
    }, { fontSize: 16, depth: 63 });

    this.detailObjects.push(header, tierBadge, name, stats, desc, closeBtn.container);
  }

  /** 背包界面（武器槽 + 已选强化记录 + 右侧常驻属性栏） */
  private openInventory(returnTo: ModalMode): void {
    this.returnMode = returnTo;
    this.mode = 'inventory';
    this.clearModal();

    const bg = this.add.graphics().setDepth(40);
    bg.fillStyle(UI_THEME.bgDeep, 0.96);
    bg.fillRect(-3000, -3000, 7280, 6720);
    this.modalObjects.push(bg);

    const title = this.add.text(32, 38, '背包', {
      fontFamily: UI_THEME.font, fontSize: '26px', fontStyle: 'bold', color: UI_THEME.accentOrangeHex
    }).setOrigin(0, 0.5).setDepth(42);
    const closeBtn = createIndustrialButton(this, GAME_WIDTH - 92, 38, 112, 36, '返回', 'secondary', () => {
      this.closeInventory();
    }, { fontSize: 14, depth: 43 });
    this.modalObjects.push(title, closeBtn.container);

    // 左侧：武器栏（3×2）
    const wTitle = this.add.text(32, 86, `武器 (${this.weaponSys.equipped.length}/${MAX_WEAPONS})`, {
      fontFamily: UI_THEME.font, fontSize: '15px', fontStyle: 'bold', color: UI_THEME.textSecondary
    }).setDepth(42);
    this.modalObjects.push(wTitle);

    for (let i = 0; i < MAX_WEAPONS; i++) {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const sx = 32 + col * 310;
      const sy = 118 + row * 102;
      const w = this.weaponSys.equipped[i];
      const sg = this.add.graphics().setDepth(41);
      drawIndustrialPanel(sg, sx, sy, 294, 88, {
        fill: UI_THEME.panelInner,
        border: w ? TIER_COLORS[w.tier] : UI_THEME.border,
        borderWidth: w ? 1.5 : 1,
        glowColor: w ? TIER_COLORS[w.tier] : undefined,
        glowAlpha: 0.14
      });
      this.modalObjects.push(sg);

      if (w) {
        const def = WEAPON_DEFS[w.defId];
        drawUiIcon(sg, def.id, sx + 40, sy + 44, 40, def.color);
        const nm = this.add.text(sx + 78, sy + 28, def.name, {
          fontFamily: UI_THEME.font, fontSize: '15px', fontStyle: 'bold', color: UI_THEME.textPrimary
        }).setDepth(42);
        const sub = this.add.text(sx + 78, sy + 54, `${TIER_NAMES[w.tier]}阶  ·  伤害 ${Math.round(def.baseDmg * TIER_MULT[w.tier])}`, {
          fontFamily: UI_THEME.font, fontSize: '12px', color: TIER_HEX[w.tier]
        }).setDepth(42);
        const z = this.add.zone(sx + 147, sy + 44, 294, 88).setDepth(43).setInteractive({ useHandCursor: true });
        z.on('pointerdown', () => this.openDetailPopup({
          kind: 'weapon',
          iconId: def.id,
          name: def.name,
          tier: w.tier,
          tags: def.tags,
          statsText: `伤害 ${Math.round(def.baseDmg * TIER_MULT[w.tier])}   ·   冷却 ${def.cooldown.toFixed(2)}s   ·   射程 ${def.range}`,
          desc: def.desc,
          accentColor: def.color
        }));
        this.modalObjects.push(nm, sub, z);
      } else {
        const empty = this.add.text(sx + 147, sy + 44, '空槽位', {
          fontFamily: UI_THEME.font, fontSize: '13px', color: UI_THEME.textMuted
        }).setOrigin(0.5).setDepth(42);
        this.modalObjects.push(empty);
      }
    }

    // 左下：已选强化记录
    const iTitle = this.add.text(32, 344, `已选强化 (${this.pickedUpgrades.length})`, {
      fontFamily: UI_THEME.font, fontSize: '15px', fontStyle: 'bold', color: UI_THEME.textSecondary
    }).setDepth(42);
    this.modalObjects.push(iTitle);

    if (this.pickedUpgrades.length === 0) {
      const none = this.add.text(32, 388, '尚未选择强化，升级后可三选一获得属性强化。', {
        fontFamily: UI_THEME.font, fontSize: '13px', color: UI_THEME.textMuted
      }).setDepth(42);
      this.modalObjects.push(none);
    } else {
      this.pickedUpgrades.slice(0, 18).forEach((up, i) => {
        const col = i % 3;
        const row = Math.floor(i / 3);
        const ix = 32 + col * 310;
        const iy = 380 + row * 50;
        const ig = this.add.graphics().setDepth(41);
        drawIndustrialPanel(ig, ix, iy, 294, 42, {
          fill: UI_THEME.panelInner,
          border: TIER_COLORS[up.tier],
          borderWidth: 1
        });
        const nm = this.add.text(ix + 12, iy + 21, up.name, {
          fontFamily: UI_THEME.font, fontSize: '13px', fontStyle: 'bold', color: UI_THEME.textPrimary
        }).setOrigin(0, 0.5).setDepth(42);
        const ds = this.add.text(ix + 282, iy + 21, up.desc, {
          fontFamily: UI_THEME.font, fontSize: '11px', fontStyle: 'bold', color: UI_THEME.accentGreenHex
        }).setOrigin(1, 0.5).setDepth(42);
        this.modalObjects.push(ig, nm, ds);
      });
    }

    // 右侧常驻属性栏
    this.renderStatsSidebar(988, 86, 260, 594);
  }

  private closeInventory(): void {
    this.closeDetailPopup();
    if (this.returnMode === 'shop') {
      this.mode = 'shop';
      this.guestPrepRenderedKey = '';
      this.renderShop();
    } else if (this.returnMode === 'levelup') {
      this.mode = 'levelup';
      this.guestPrepRenderedKey = '';
      this.renderLevelUp();
    } else if (this.returnMode === 'paused') {
      this.openPauseMenu();
    } else {
      this.clearModal();
      this.mode = 'playing';
    }
  }

  private rollLevelUpPicks(): void {
    this.levelUpPicks = [...LEVELUP_POOL]
      .sort(() => Math.random() - 0.5)
      .slice(0, 3)
      .map(opt => {
        const roll = Math.random();
        const tier: WeaponTier = roll > 0.9 ? 4 : roll > 0.65 ? 3 : roll > 0.35 ? 2 : 1;
        return { ...opt, tier };
      });
  }

  /** 升级选择界面（DRG:S + Brotato：橙黄标题条 + 居中简洁图标 + 品质条 + 一行核心属性 + 四角选中框 + 右侧属性栏 + 底部刷新） */
  private openLevelUp(reroll = false): void {
    this.mode = 'levelup';
    if (!reroll) {
      this.levelUpRerollCost = 2;
      this.rollLevelUpPicks();
    }
    this.renderLevelUp();
  }

  private renderLevelUp(): void {
    this.clearModal();

    const bg = this.add.graphics().setDepth(40);
    bg.fillStyle(UI_THEME.bgDeep, this.levelUpReturnTo === 'playing' ? 0.82 : 0.95);
    bg.fillRect(-3000, -3000, 7280, 6720);
    // 顶部橙黄标题条
    bg.fillStyle(UI_THEME.accentOrange, 1);
    bg.fillRect(0, 0, GAME_WIDTH, 58);
    this.modalObjects.push(bg);

    const f = UI_THEME.font;
    const title = this.add.text(32, 29, `升级！  选择 1 项强化（剩余 ${this.pendingLevelUps} 次）`, {
      fontFamily: f, fontSize: '22px', fontStyle: 'bold', color: UI_THEME.textDark
    }).setOrigin(0, 0.5).setDepth(42);
    this.modalObjects.push(title);

    // 顶部右侧：当前齿币（齿轮币）显示
    const gearBoxG = this.add.graphics().setDepth(42);
    drawIndustrialPanel(gearBoxG, GAME_WIDTH - 208, 11, 176, 36, {
      fill: UI_THEME.panelInner,
      border: 0x09090b,
      borderWidth: 1.5
    });
    drawUiIcon(gearBoxG, 'gear', GAME_WIDTH - 186, 29, 20, UI_THEME.accentYellow);
    const gearLbl = this.add.text(GAME_WIDTH - 166, 29, '齿币', {
      fontFamily: f, fontSize: '13px', color: UI_THEME.textSecondary
    }).setOrigin(0, 0.5).setDepth(43);
    const gearVal = this.add.text(GAME_WIDTH - 46, 29, `${this.gears}`, {
      fontFamily: f, fontSize: '20px', fontStyle: 'bold', color: UI_THEME.accentYellowHex
    }).setOrigin(1, 0.5).setDepth(43);
    this.modalObjects.push(gearBoxG, gearLbl, gearVal);

    // 主区 3 张升级卡片
    this.levelUpPicks.forEach((opt, i) => {
      const cw = 290;
      const ch = 390;
      const x = 32 + i * (cw + 22);
      const y = 112;
      const cx = x + cw / 2;
      const tierColor = TIER_COLORS[opt.tier];

      const cardG = this.add.graphics().setDepth(41);
      const reticleG = this.add.graphics().setDepth(44);
      const drawCard = (hover: boolean) => {
        cardG.clear();
        drawIndustrialPanel(cardG, x, y, cw, ch, {
          fill: UI_THEME.panelInner,
          border: hover ? 0xffffff : tierColor,
          borderWidth: hover ? 2 : 1.5,
          glowColor: tierColor,
          glowAlpha: hover ? 0.25 : 0.12
        });
        // 顶部品质条
        cardG.fillStyle(tierColor, 1);
        cardG.fillRect(x, y, cw, 7);
        // 居中图标底座
        cardG.fillStyle(UI_THEME.panel, 1);
        cardG.fillRect(cx - 42, y + 66, 84, 84);
        cardG.lineStyle(1, tierColor, 0.9);
        cardG.strokeRect(cx - 42, y + 66, 84, 84);
        drawUpgradeIcon(cardG, opt, cx, y + 108, 56, tierColor);

        reticleG.clear();
        if (hover) drawCornerReticle(reticleG, x - 4, y - 4, cw + 8, ch + 8, 0xffffff, 14, 2);
      };
      drawCard(false);

      const tierLbl = this.add.text(cx, y + 28, TIER_LABELS[opt.tier], {
        fontFamily: f, fontSize: '12px', fontStyle: 'bold', color: TIER_HEX[opt.tier]
      }).setOrigin(0.5).setDepth(42);

      const name = this.add.text(cx, y + 188, opt.name, {
        fontFamily: f, fontSize: '23px', fontStyle: 'bold', color: UI_THEME.textPrimary
      }).setOrigin(0.5).setDepth(42);

      // 一行核心属性（绿色）
      const desc = this.add.text(cx, y + 240, wrapCjkText(opt.desc, cw - 32, 15), {
        fontFamily: f, fontSize: '15px', fontStyle: 'bold', color: UI_THEME.accentGreenHex,
        align: 'center', lineSpacing: 4
      }).setOrigin(0.5).setDepth(42);

      const pickHint = this.add.text(cx, y + ch - 44, '点击选择', {
        fontFamily: f, fontSize: '13px', fontStyle: 'bold', color: UI_THEME.textSecondary
      }).setOrigin(0.5).setDepth(42);

      const zone = this.add.zone(cx, y + ch / 2, cw, ch).setDepth(45).setInteractive({ useHandCursor: true });
      zone.on('pointerover', () => {
        drawCard(true);
        pickHint.setColor(UI_THEME.accentOrangeHex);
      });
      zone.on('pointerout', () => {
        drawCard(false);
        pickHint.setColor(UI_THEME.textSecondary);
      });
      zone.on('pointerdown', () => {
        if (this.coopRole === 'guest') {
          sound.buy();
          coopNet.sendAction({ type: 'upgrade_select', reqId: this.nextGuestReqId(), index: i });
          return;
        }
        sound.buy();
        this.player.applyDelta(opt.stats);
        this.pickedUpgrades.push({ name: opt.name, desc: opt.desc, tier: opt.tier });
        this.pendingLevelUps -= 1;
        if (this.pendingLevelUps > 0) this.openLevelUp(false);
        else if (this.levelUpReturnTo === 'shop') this.openShop();
        else {
          this.clearModal();
          this.mode = 'playing';
        }
      });

      this.modalObjects.push(cardG, reticleG, tierLbl, name, desc, pickHint, zone);
    });

    // 底部刷新按钮（明确标注消耗齿币 + 齿轮图标）
    const canReroll = this.gears >= this.levelUpRerollCost;
    const rerollBtn = createIndustrialButton(
      this, 480, 568, 248, 48,
      `   刷新 (-${this.levelUpRerollCost} 齿币)`,
      'secondary',
      () => {
        if (this.gears < this.levelUpRerollCost) return;
        if (this.coopRole === 'guest') {
          sound.pickup();
          coopNet.sendAction({ type: 'levelup_refresh', reqId: this.nextGuestReqId() });
          return;
        }
        this.gears -= this.levelUpRerollCost;
        this.levelUpRerollCost += 2;
        sound.pickup();
        this.rollLevelUpPicks();
        this.renderLevelUp();
      },
      { fontSize: 16, disabled: !canReroll, depth: 43 }
    );
    const rerollGearG = this.add.graphics().setDepth(44);
    drawUiIcon(rerollGearG, 'gear', 388, 568, 18, canReroll ? UI_THEME.accentYellow : 0x52525b);
    this.modalObjects.push(rerollBtn.container, rerollGearG);

    // 右侧常驻属性栏
    this.renderStatsSidebar(988, 86, 260, 594);
  }

  /** 武器与模块商店：每轮最多 1 张模块卡，其余为 10 阶分段波次武器 */
  private rollOffer(allowModule = true): ShopOffer {
    if (allowModule && Math.random() < 0.32) {
      const moduleId = getRandomModuleId(this.wave, this.player.stats.luck);
      const price = getModuleShopPrice(moduleId, this.wave);
      return { kind: 'module', moduleId, price, locked: false, bought: false };
    }

    const ids = Object.keys(WEAPON_DEFS) as WeaponId[];
    let defId: WeaponId;

    // 35% 概率优先从与已装备武器共享标签的武器池中抽取，降低 10 把武器的稀释感
    if (this.weaponSys.equipped.length > 0 && Math.random() < 0.35) {
      const ownedTags = new Set<string>();
      for (const eq of this.weaponSys.equipped) {
        for (const t of WEAPON_DEFS[eq.defId].tags) ownedTags.add(t);
      }
      const biased = ids.filter(id => WEAPON_DEFS[id].tags.some(t => ownedTags.has(t)));
      const pool = biased.length > 0 ? biased : ids;
      defId = pool[Math.floor(Math.random() * pool.length)];
    } else {
      defId = ids[Math.floor(Math.random() * ids.length)];
    }

    const def = WEAPON_DEFS[defId];
    // 分段权重表 [tier, weight]，每组合计 100
    let table: Array<[WeaponTier, number]>;
    if (this.wave <= 3) table = [[1, 80], [2, 20]];
    else if (this.wave <= 6) table = [[1, 45], [2, 40], [3, 15]];
    else if (this.wave <= 10) table = [[1, 18], [2, 36], [3, 32], [4, 14]];
    else if (this.wave <= 15) table = [[2, 18], [3, 32], [4, 30], [5, 16], [6, 4]];
    else if (this.wave <= 20) table = [[3, 12], [4, 26], [5, 28], [6, 22], [7, 10], [8, 2]];
    else if (this.wave <= 30) table = [[4, 10], [5, 20], [6, 26], [7, 22], [8, 14], [9, 6], [10, 2]];
    else table = [[5, 8], [6, 16], [7, 24], [8, 24], [9, 18], [10, 10]];

    const r = Math.random() * 100;
    let acc = 0;
    let tier: WeaponTier = table[0][0];
    for (const [t, w] of table) {
      acc += w;
      if (r < acc) { tier = t; break; }
    }

    // 幸运升阶检定：最多向上升 1 阶，且不超过当前波次开放的最高阶位
    const maxOpenTier = table[table.length - 1][0];
    const luckBoostChance = Math.min(45, Math.max(0, this.player.stats.luck) * 0.45);
    if (tier < maxOpenTier && Math.random() * 100 < luckBoostChance) {
      tier = Math.min(maxOpenTier, tier + 1) as WeaponTier;
    }

    const price = Math.floor((def.basePrice * Math.pow(1.48, tier - 1) + this.wave * 1.8) * (1 + this.wave * 0.04));
    return { kind: 'weapon', defId, tier, price, locked: false, bought: false };
  }

  private rerollShop(free = false): void {
    if (!free) {
      if (this.gears < this.rerollCost) return;
      this.gears -= this.rerollCost;
      this.rerollCount += 1;
      this.rerollCost = Math.floor(3 + this.wave * 0.9 + this.rerollCount * (1 + Math.floor(this.wave * 0.4)));
    }
    // 统计已锁定保留的模块数量，单次商店最多出现 1 张模块卡，避免满屏重复模块
    let moduleCount = this.shopOffers.filter(o => o?.locked && !o.bought && o.kind === 'module').length;
    for (let i = 0; i < 4; i++) {
      if (this.shopOffers[i]?.locked && !this.shopOffers[i]?.bought) continue;
      const offer = this.rollOffer(moduleCount < 1);
      if (offer.kind === 'module') moduleCount += 1;
      this.shopOffers[i] = offer;
    }
    this.renderShop();
  }

  private openShop(): void {
    this.mode = 'shop';
    this.rerollCount = 0;
    this.rerollCost = Math.floor(3 + this.wave * 0.9);
    this.rerollShop(true);
    this.shopTimerText = null;
    if (this.coopRole !== 'solo') {
      this.shopAutoTimer = 30;
      const st = this.add.text(GAME_WIDTH / 2, 48, '联机自动开波：30s', {
        fontFamily: UI_THEME.font, fontSize: '15px', fontStyle: 'bold', color: UI_THEME.accentYellowHex, stroke: '#09090b', strokeThickness: 3
      }).setOrigin(0.5).setDepth(45);
      this.shopTimerText = st;
      this.modalObjects.push(st);
    }
  }

  /**
   * 武器操作原位弹窗（管理模块 / 合成 / 回收 / 取消）+ 紧贴的羁绊与模块副卡
   */
  private openWeaponActionPopup(slotIdx: number, anchorX: number, anchorY: number): void {
    this.closeWeaponActionPopup();
    const w = this.weaponSys.equipped[slotIdx];
    if (!w) return;

    const def = WEAPON_DEFS[w.defId];
    const canMerge = this.weaponSys.canMergeAt(slotIdx);
    const sellVal = this.weaponSys.getSellValue(slotIdx);
    const tagCounts = this.weaponSys.getTagCounts();
    const modCount = w.modules?.length ?? 0;

    const menuW = 232;
    const menuH = 236;
    const synW = 264;
    const synH = 236;
    // 在槽位上方弹出，防止越界
    const totalW = menuW + synW + 10;
    const px = clamp(anchorX - 30, 20, GAME_WIDTH - totalW - 20);
    const py = Math.max(66, anchorY - menuH - 14);

    const g = this.add.graphics().setDepth(54);
    const dismiss = this.add.zone(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT).setDepth(53).setInteractive();
    dismiss.on('pointerdown', () => this.closeWeaponActionPopup());

    drawIndustrialPanel(g, px, py, menuW, menuH, {
      fill: UI_THEME.panelInner,
      border: TIER_COLORS[w.tier],
      borderWidth: 2,
      accentTop: TIER_COLORS[w.tier]
    });
    drawCornerReticle(g, px - 2, py - 2, menuW + 4, menuH + 4, 0xffffff, 11, 2);

    const title = this.add.text(px + 16, py + 18, `${def.name} ${TIER_NAMES[w.tier]}`, {
      fontFamily: UI_THEME.font, fontSize: '16px', fontStyle: 'bold', color: TIER_HEX[w.tier]
    }).setDepth(55);

    const modBtn = createIndustrialButton(
      this, px + menuW / 2, py + 66, menuW - 26, 38,
      `模块装配 (${modCount}/${MAX_MODULE_SLOTS})`,
      'info',
      () => {
        this.closeWeaponActionPopup();
        this.openModulePickerModal(slotIdx);
      },
      { fontSize: 15, depth: 56 }
    );

    const mergeBtn = createIndustrialButton(
      this, px + menuW / 2, py + 112, menuW - 26, 38,
      canMerge ? `合成 → ${TIER_NAMES[w.tier + 1]}阶` : '合成（无同阶）',
      canMerge ? 'primary' : 'ghost',
      () => {
        if (!canMerge) return;
        if (this.coopRole === 'guest') {
          sound.merge();
          coopNet.sendAction({ type: 'shop_merge', reqId: this.nextGuestReqId(), slot: slotIdx });
          this.closeWeaponActionPopup();
          return;
        }
        this.weaponSys.mergeAt(slotIdx);
        sound.merge();
        this.closeWeaponActionPopup();
        this.renderShop();
      },
      { fontSize: 15, disabled: !canMerge, depth: 56 }
    );

    const sellBtn = createIndustrialButton(
      this, px + menuW / 2, py + 158, menuW - 26, 38,
      `回收 (+${sellVal})`,
      'danger',
      () => {
        if (this.coopRole === 'guest') {
          sound.pickup();
          coopNet.sendAction({ type: 'shop_sell', reqId: this.nextGuestReqId(), slot: slotIdx });
          this.closeWeaponActionPopup();
          return;
        }
        const val = this.weaponSys.sellAt(slotIdx);
        this.gears += val;
        sound.pickup();
        this.closeWeaponActionPopup();
        this.renderShop();
      },
      { fontSize: 15, depth: 56 }
    );

    const cancelBtn = createIndustrialButton(
      this, px + menuW / 2, py + 204, menuW - 26, 36,
      '取消',
      'secondary',
      () => this.closeWeaponActionPopup(),
      { fontSize: 15, depth: 56 }
    );

    // 紧贴右侧的羁绊与模块效果副卡
    const sx = px + menuW + 10;
    drawIndustrialPanel(g, sx, py, synW, synH, {
      fill: UI_THEME.panelInner,
      border: UI_THEME.borderStrong,
      accentTop: UI_THEME.accentCyan
    });
    const synTitle = this.add.text(sx + 16, py + 18, '羁绊 & 模块', {
      fontFamily: UI_THEME.font, fontSize: '16px', fontStyle: 'bold', color: UI_THEME.accentCyanHex
    }).setDepth(55);

    this.weaponActionObjects.push(dismiss, g, title, modBtn.container, mergeBtn.container, sellBtn.container, cancelBtn.container, synTitle);

    def.tags.forEach((tag, idx) => {
      const cnt = tagCounts[tag];
      const info = TAG_INFO[tag];
      const active = cnt >= 2;
      const ty = py + 52 + idx * 46;
      const tHead = this.add.text(sx + 16, ty, `[${tag}] ${cnt}件 · ${active ? '✓' : `差${2 - cnt}`}`, {
        fontFamily: UI_THEME.font, fontSize: '14px', fontStyle: 'bold', color: active ? info.color : UI_THEME.textMuted
      }).setDepth(55);
      const tDesc = this.add.text(sx + 16, ty + 21, active ? `已激活：${info.bonus}+` : `再装备 ${2 - cnt} 件激活${info.bonus}`, {
        fontFamily: UI_THEME.font, fontSize: '12px', color: active ? UI_THEME.accentGreenHex : UI_THEME.textMuted
      }).setDepth(55);
      this.weaponActionObjects.push(tHead, tDesc);
    });

    const mods = w.modules ?? [];
    const modSyns = getActiveSynergiesForWeapon(mods);
    const my = py + 150;
    const modLine = this.add.text(
      sx + 16, my,
      mods.length > 0 ? mods.map(id => `● ${MODULE_DEFS[id].name}`).join('\n') : '未装配模块（点击左侧装配）',
      { fontFamily: UI_THEME.font, fontSize: '13px', color: mods.length > 0 ? UI_THEME.textPrimary : UI_THEME.textMuted, lineSpacing: 6 }
    ).setDepth(55);
    this.weaponActionObjects.push(modLine);
    if (modSyns.length > 0) {
      const synBadge = this.add.text(sx + 16, py + 202, `✦ 协同：${modSyns[0].name}`, {
        fontFamily: UI_THEME.font, fontSize: '13px', fontStyle: 'bold', color: modSyns[0].color
      }).setDepth(55);
      this.weaponActionObjects.push(synBadge);
    }
  }

  /**
   * Phase 2 · 武器模块装配与管理面板（适配手机端大屏触控）
   */
  private openModulePickerModal(weaponIdx: number, page = 0): void {
    this.closeWeaponActionPopup();
    const w = this.weaponSys.equipped[weaponIdx];
    if (!w) return;
    const def = WEAPON_DEFS[w.defId];
    const f = UI_THEME.font;

    const dismiss = this.add.zone(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT).setDepth(57).setInteractive();
    const g = this.add.graphics().setDepth(58);
    g.fillStyle(UI_THEME.backdrop, 0.86);
    g.fillRect(-3000, -3000, 7280, 6720);

    // 接近全屏的大面板，方便手机端阅读与触控
    const pw = 1224;
    const ph = 668;
    const px = Math.round((GAME_WIDTH - pw) / 2);
    const py = Math.round((GAME_HEIGHT - ph) / 2);

    drawIndustrialPanel(g, px, py, pw, ph, {
      fill: UI_THEME.panel,
      border: TIER_COLORS[w.tier],
      borderWidth: 2.5,
      accentTop: TIER_COLORS[w.tier]
    });

    const header = this.add.text(px + 28, py + 36, `${def.name} ${TIER_NAMES[w.tier]}阶  ·  模块装配 (${w.modules?.length ?? 0}/${MAX_MODULE_SLOTS})`, {
      fontFamily: f, fontSize: '26px', fontStyle: 'bold', color: TIER_HEX[w.tier]
    }).setOrigin(0, 0.5).setDepth(59);

    const closeBtn = createIndustrialButton(
      this, px + pw - 86, py + 36, 128, 44, '关闭', 'secondary',
      () => {
        this.closeWeaponActionPopup();
        this.renderShop();
      },
      { fontSize: 17, depth: 60 }
    );

    this.weaponActionObjects.push(dismiss, g, header, closeBtn.container);

    // 左侧：已装配模块槽（2 个）
    const leftX = px + 26;
    const leftW = 400;
    const equippedTitle = this.add.text(leftX, py + 76, '已装配槽位', {
      fontFamily: f, fontSize: '18px', fontStyle: 'bold', color: UI_THEME.accentCyanHex
    }).setDepth(59);
    this.weaponActionObjects.push(equippedTitle);

    const equippedMods = w.modules ?? [];
    for (let s = 0; s < MAX_MODULE_SLOTS; s++) {
      const sy = py + 108 + s * 194;
      const sh = 180;
      const modId = equippedMods[s];
      drawIndustrialPanel(g, leftX, sy, leftW, sh, {
        fill: UI_THEME.panelInner,
        border: modId ? MODULE_DEFS[modId].color : UI_THEME.border,
        borderWidth: modId ? 2 : 1.5
      });
      if (modId) {
        const md = MODULE_DEFS[modId];
        const mName = this.add.text(leftX + 18, sy + 18, `${md.name}  [${md.rarityLabel}]`, {
          fontFamily: f, fontSize: '19px', fontStyle: 'bold', color: md.hexColor
        }).setDepth(59);
        const mDesc = this.add.text(leftX + 18, sy + 52, wrapCjkText(md.description, leftW - 36, 14), {
          fontFamily: f, fontSize: '14px', color: UI_THEME.textPrimary, lineSpacing: 5
        }).setDepth(59);
        const mMeta = this.add.text(leftX + 18, sy + 128, md.triggerCondition, {
          fontFamily: f, fontSize: '13px', color: UI_THEME.textMuted
        }).setDepth(59);
        const unequipBtn = createIndustrialButton(
          this, leftX + leftW - 72, sy + sh - 30, 118, 38, '卸下', 'warning',
          () => {
            if (this.coopRole === 'guest') {
              sound.pickup();
              coopNet.sendAction({ type: 'module_unequip', reqId: this.nextGuestReqId(), weaponIdx, slotIdx: s });
              this.closeWeaponActionPopup();
              return;
            }
            this.weaponSys.unequipModule(weaponIdx, s);
            sound.pickup();
            this.openModulePickerModal(weaponIdx, page);
          },
          { fontSize: 15, depth: 60 }
        );
        this.weaponActionObjects.push(mName, mDesc, mMeta, unequipBtn.container);
      } else {
        const emptyTxt = this.add.text(leftX + leftW / 2, sy + sh / 2, `空模块槽 ${s + 1}\n从右侧模块库选择装配`, {
          fontFamily: f, fontSize: '16px', color: UI_THEME.textMuted, align: 'center', lineSpacing: 8
        }).setOrigin(0.5).setDepth(59);
        this.weaponActionObjects.push(emptyTxt);
      }
    }

    // 左侧下方：当前激活的模块协同
    const activeSyns = getActiveSynergiesForWeapon(equippedMods);
    const synBoxY = py + 498;
    const synBoxH = 148;
    drawIndustrialPanel(g, leftX, synBoxY, leftW, synBoxH, {
      fill: UI_THEME.panelInner,
      border: activeSyns.length > 0 ? UI_THEME.accentYellow : UI_THEME.border,
      borderWidth: activeSyns.length > 0 ? 2 : 1.5
    });
    const synHead = this.add.text(leftX + 18, synBoxY + 14, '武器协同效果', {
      fontFamily: f, fontSize: '16px', fontStyle: 'bold', color: activeSyns.length > 0 ? UI_THEME.accentYellowHex : UI_THEME.textSecondary
    }).setDepth(59);
    const synBody = this.add.text(
      leftX + 18, synBoxY + 42,
      activeSyns.length > 0
        ? activeSyns.map(s => `✦ ${s.name}\n${wrapCjkText(s.description, leftW - 36, 13)}`).join('\n\n')
        : '装配两枚互补模块可激活协同：\n· 电弧导流 + 爆裂聚能\n· 极寒减速 + 猎杀校准\n· 相位穿甲 + 过载电容',
      { fontFamily: f, fontSize: '13px', color: activeSyns.length > 0 ? UI_THEME.textPrimary : UI_THEME.textMuted, lineSpacing: 5 }
    ).setDepth(59);
    this.weaponActionObjects.push(synHead, synBody);

    // 右侧：模块库列表（按 moduleId 自动堆叠去重，重复模块用 ×N 数字角标显示）
    const rightX = px + 448;
    const rightW = pw - 448 - 26;
    const pageSize = 6;
    const rawCount = this.weaponSys.moduleInventory.length;
    const groupedMap = new Map<ModuleId, { modId: ModuleId; count: number; firstIdx: number }>();
    for (let idx = 0; idx < this.weaponSys.moduleInventory.length; idx++) {
      const mId = this.weaponSys.moduleInventory[idx];
      const existing = groupedMap.get(mId);
      if (existing) existing.count += 1;
      else groupedMap.set(mId, { modId: mId, count: 1, firstIdx: idx });
    }
    const groupedList = Array.from(groupedMap.values());
    const totalKinds = groupedList.length;
    const totalPages = Math.max(1, Math.ceil(totalKinds / pageSize));
    const safePage = clamp(page, 0, totalPages - 1);

    const invTitle = this.add.text(rightX, py + 76, `模块库（${totalKinds} 种 · 共 ${rawCount} 个）`, {
      fontFamily: f, fontSize: '18px', fontStyle: 'bold', color: UI_THEME.accentOrangeHex
    }).setDepth(59);
    this.weaponActionObjects.push(invTitle);

    if (totalPages > 1) {
      const prevBtn = createIndustrialButton(
        this, rightX + rightW - 188, py + 84, 84, 34, '上一页', safePage > 0 ? 'secondary' : 'ghost',
        () => {
          if (safePage > 0) this.openModulePickerModal(weaponIdx, safePage - 1);
        },
        { fontSize: 13, disabled: safePage <= 0, depth: 60 }
      );
      const pageTxt = this.add.text(rightX + rightW - 114, py + 84, `${safePage + 1}/${totalPages}`, {
        fontFamily: f, fontSize: '15px', fontStyle: 'bold', color: UI_THEME.textPrimary
      }).setOrigin(0.5).setDepth(59);
      const nextBtn = createIndustrialButton(
        this, rightX + rightW - 42, py + 84, 84, 34, '下一页', safePage < totalPages - 1 ? 'secondary' : 'ghost',
        () => {
          if (safePage < totalPages - 1) this.openModulePickerModal(weaponIdx, safePage + 1);
        },
        { fontSize: 13, disabled: safePage >= totalPages - 1, depth: 60 }
      );
      this.weaponActionObjects.push(prevBtn.container, pageTxt, nextBtn.container);
    }

    if (totalKinds === 0) {
      const noInv = this.add.text(rightX + rightW / 2, py + 340, '模块库暂无未装配模块\n在波间商店购买或击败 Boss 获取', {
        fontFamily: f, fontSize: '19px', color: UI_THEME.textMuted, align: 'center', lineSpacing: 10
      }).setOrigin(0.5).setDepth(59);
      this.weaponActionObjects.push(noInv);
      return;
    }

    const startIdx = safePage * pageSize;
    const endIdx = Math.min(totalKinds, startIdx + pageSize);
    const colGap = 16;
    const cw = Math.floor((rightW - colGap) / 2);
    const ch = 170;
    const rowGap = 14;

    for (let i = startIdx; i < endIdx; i++) {
      const localIdx = i - startIdx;
      const entry = groupedList[i];
      const modId = entry.modId;
      const invIdx = entry.firstIdx;
      const md = MODULE_DEFS[modId];
      const col = localIdx % 2;
      const row = Math.floor(localIdx / 2);
      const cx = rightX + col * (cw + colGap);
      const cy = py + 108 + row * (ch + rowGap);
      const blockReason = getEquipBlockReason(w, modId);
      const canEquip = blockReason === null;
      const isFull = equippedMods.length >= MAX_MODULE_SLOTS;
      const replaceableSlots = !canEquip && isFull
        ? Array.from({ length: MAX_MODULE_SLOTS }, (_, idx) => idx).filter(slotIdx => getEquipBlockReason(w, modId, slotIdx) === null)
        : [];
      const canReplace = replaceableSlots.length > 0;
      const synPrev = canEquip ? getSynergyPreview(equippedMods, modId) : null;

      drawIndustrialPanel(g, cx, cy, cw, ch, {
        fill: UI_THEME.panelInner,
        border: canEquip ? md.color : (canReplace ? UI_THEME.accentYellow : 0x2a2d36),
        borderWidth: canEquip || canReplace ? 2 : 1.5
      });

      const titleTxt = this.add.text(cx + 16, cy + 14, `${md.name}  [${md.rarityLabel}]`, {
        fontFamily: f, fontSize: '17px', fontStyle: 'bold', color: canEquip || canReplace ? md.hexColor : UI_THEME.textMuted
      }).setDepth(59);
      this.weaponActionObjects.push(titleTxt);

      // 重复模块右上角数字角标（如 ×3）
      if (entry.count > 1) {
        const badgeW = entry.count >= 10 ? 50 : 42;
        const badgeX = cx + cw - badgeW - 12;
        const badgeY = cy + 12;
        g.fillStyle(UI_THEME.accentOrange, 0.92);
        g.fillRoundedRect(badgeX, badgeY, badgeW, 26, 6);
        const countTxt = this.add.text(badgeX + badgeW / 2, badgeY + 13, `×${entry.count}`, {
          fontFamily: f, fontSize: '14px', fontStyle: 'bold', color: UI_THEME.textDark
        }).setOrigin(0.5).setDepth(60);
        this.weaponActionObjects.push(countTxt);
      }

      const descTxt = this.add.text(cx + 16, cy + 44, wrapCjkText(md.description, cw - 36, 13), {
        fontFamily: f, fontSize: '13px', color: UI_THEME.textSecondary, lineSpacing: 3
      }).setDepth(59);
      const statusStr = canEquip
        ? (synPrev ? `✦ 可激活协同：${synPrev.name}` : getModuleCompatibilityText(modId))
        : canReplace
          ? `槽位已满 · 可直接替换槽 ${replaceableSlots.map(idx => idx + 1).join('/')}`
          : `不可装配：${blockReason}`;
      const statusTxt = this.add.text(cx + 16, cy + 92, wrapCjkText(statusStr, cw - 36, 12), {
        fontFamily: f, fontSize: '12px', fontStyle: 'bold', color: canEquip ? (synPrev ? UI_THEME.accentYellowHex : UI_THEME.accentGreenHex) : (canReplace ? UI_THEME.accentYellowHex : UI_THEME.accentRedHex)
      }).setDepth(59);

      const btnW = Math.floor((cw - 44) / 2);
      const btnH = 40;
      const btnY = cy + ch - 28;
      if (canReplace) {
        const subW = Math.floor((btnW - 6) / replaceableSlots.length);
        replaceableSlots.forEach((slotIdx, sLocal) => {
          const repBtn = createIndustrialButton(
            this,
            cx + 16 + subW / 2 + sLocal * (subW + 6),
            btnY,
            subW,
            btnH,
            `换槽${slotIdx + 1}`,
            'warning',
            () => {
              if (this.coopRole === 'guest') {
                sound.merge();
                coopNet.sendAction({ type: 'module_equip', reqId: this.nextGuestReqId(), weaponIdx, inventoryIdx: invIdx, replaceSlotIdx: slotIdx });
                this.closeWeaponActionPopup();
                return;
              }
              const err = this.weaponSys.equipModule(weaponIdx, invIdx, slotIdx);
              if (!err) {
                sound.merge();
                this.openModulePickerModal(weaponIdx, safePage);
              }
            },
            { fontSize: replaceableSlots.length > 1 ? 13 : 15, depth: 60 }
          );
          this.weaponActionObjects.push(repBtn.container);
        });
      } else {
        const equipBtn = createIndustrialButton(
          this, cx + 16 + btnW / 2, btnY, btnW, btnH,
          canEquip ? '装配' : '受限',
          canEquip ? 'primary' : 'ghost',
          () => {
            if (!canEquip) return;
            if (this.coopRole === 'guest') {
              sound.merge();
              coopNet.sendAction({ type: 'module_equip', reqId: this.nextGuestReqId(), weaponIdx, inventoryIdx: invIdx });
              this.closeWeaponActionPopup();
              return;
            }
            const err = this.weaponSys.equipModule(weaponIdx, invIdx);
            if (!err) {
              sound.merge();
              this.openModulePickerModal(weaponIdx, safePage);
            }
          },
          { fontSize: 15, disabled: !canEquip, depth: 60 }
        );
        this.weaponActionObjects.push(equipBtn.container);
      }

      const salvVal = getModuleSalvageValue(modId);
      const salvBtn = createIndustrialButton(
        this, cx + cw - 16 - btnW / 2, btnY, btnW, btnH,
        `分解 +${salvVal}`,
        'danger',
        () => {
          if (this.coopRole === 'guest') {
            sound.pickup();
            coopNet.sendAction({ type: 'module_salvage', reqId: this.nextGuestReqId(), inventoryIdx: invIdx });
            this.closeWeaponActionPopup();
            return;
          }
          const val = this.weaponSys.salvageModule(invIdx);
          this.gears += val;
          sound.pickup();
          this.openModulePickerModal(weaponIdx, safePage);
        },
        { fontSize: 15, depth: 60 }
      );

      this.weaponActionObjects.push(descTxt, statusTxt, salvBtn.container);
    }
  }

  /**
   * 商店界面：全屏三区布局（方案 A）
   * - 顶部：商店 / 波次 + 齿轮数量 + 刷新按钮
   * - 主区：4 张纯黑高对比商品卡 + 卡片外下方独立锁定按钮
   * - 右侧：常驻「属性」栏
   * - 底部：左侧已购道具（带堆叠角标） + 右侧 3×2 武器方格 + 右下角醒目「下一波」按钮
   */
  private renderShop(): void {
    this.clearModal();

    const bg = this.add.graphics().setDepth(40);
    bg.fillStyle(UI_THEME.bgDeep, 0.98);
    bg.fillRect(-3000, -3000, 7280, 6720);
    this.modalObjects.push(bg);

    const f = UI_THEME.font;

    // === 顶部栏 ===
    const title = this.add.text(28, 36, `商店  ·  第 ${this.wave} 波`, {
      fontFamily: f, fontSize: '26px', fontStyle: 'bold', color: UI_THEME.accentOrangeHex
    }).setOrigin(0, 0.5).setDepth(42);

    const canReroll = this.gears >= this.rerollCost;
    const gearG = this.add.graphics().setDepth(42);
    drawUiIcon(gearG, 'gear', 706, 36, 24, UI_THEME.accentYellow);
    const gearLbl = this.add.text(726, 36, `${this.gears}`, {
      fontFamily: f, fontSize: '24px', fontStyle: 'bold', color: UI_THEME.accentYellowHex
    }).setOrigin(0, 0.5).setDepth(42);

    const rerollBtn = createIndustrialButton(
      this, 896, 36, 186, 38, `   刷新 (-${this.rerollCost} 齿币)`, 'secondary',
      () => {
        if (this.coopRole === 'guest') {
          if (!canReroll) return;
          sound.pickup();
          coopNet.sendAction({ type: 'shop_refresh', reqId: this.nextGuestReqId() });
          return;
        }
        this.rerollShop(false);
      },
      { fontSize: 13, disabled: !canReroll, depth: 43 }
    );
    const rerollGearG = this.add.graphics().setDepth(44);
    drawUiIcon(rerollGearG, 'gear', 824, 36, 16, canReroll ? UI_THEME.accentYellow : 0x52525b);

    const invBtn = createIndustrialButton(this, 1184, 36, 128, 38, '背包 (B)', 'ghost', () => {
      this.openInventory('shop');
    }, { fontSize: 13, depth: 43 });

    this.modalObjects.push(title, gearG, gearLbl, rerollBtn.container, rerollGearG, invBtn.container);

    // === 主区：4 张高对比黑色商品卡 ===
    const cardW = 226;
    const cardH = 312;
    const cardGap = 14;
    const cardY = 82;

    this.shopOffers.forEach((offer, i) => {
      const x = 24 + i * (cardW + cardGap);
      const y = cardY;
      const cx = x + cardW / 2;
      const tier = offer?.kind === 'weapon' ? (offer.tier ?? 1) : (offer?.item?.tier ?? 1);
      const borderColor = offer && !offer.bought
        ? (offer.kind === 'module' && offer.moduleId ? MODULE_DEFS[offer.moduleId].color : TIER_COLORS[tier])
        : UI_THEME.border;

      const cardG = this.add.graphics().setDepth(41);
      const reticleG = this.add.graphics().setDepth(44);
      const drawCard = (hover: boolean) => {
        cardG.clear();
        drawIndustrialPanel(cardG, x, y, cardW, cardH, {
          fill: UI_THEME.panelInner,
          border: offer?.locked && !offer.bought ? UI_THEME.accentYellow : borderColor,
          borderWidth: hover || (offer?.locked && !offer.bought) ? 2 : 1.5,
          glowColor: offer && !offer.bought ? borderColor : undefined,
          glowAlpha: hover ? 0.28 : 0.14
        });
        if (offer && !offer.bought) {
          cardG.fillStyle(borderColor, 1);
          cardG.fillRect(x, y, cardW, 7);
        }
        reticleG.clear();
        if (hover && offer && !offer.bought) {
          drawCornerReticle(reticleG, x - 3, y - 3, cardW + 6, cardH + 6, 0xffffff, 11, 2);
        }
      };
      drawCard(false);
      this.modalObjects.push(cardG, reticleG);

      if (!offer || offer.bought) {
        const empty = this.add.text(cx, y + cardH / 2, '已售出', {
          fontFamily: f, fontSize: '16px', fontStyle: 'bold', color: UI_THEME.textMuted
        }).setOrigin(0.5).setDepth(42);
        this.modalObjects.push(empty);
        return;
      }

      if (offer.kind === 'weapon' && offer.defId && offer.tier) {
        const def = WEAPON_DEFS[offer.defId];
        const afford = this.gears >= offer.price && this.weaponSys.canBuy(offer.defId, offer.tier);
        const canMerge = offer.tier < MAX_WEAPON_TIER && this.weaponSys.equipped.some(w => w.defId === offer.defId && w.tier === offer.tier);

        // 专注美术的大展示框
        const iconBoxSize = 114;
        const iconBoxX = cx - iconBoxSize / 2;
        const iconBoxY = y + 26;
        const iconG = this.add.graphics().setDepth(42);
        drawIndustrialPanel(iconG, iconBoxX, iconBoxY, iconBoxSize, iconBoxSize, {
          fill: UI_THEME.panel, border: borderColor, borderWidth: 1.5, glowColor: borderColor, glowAlpha: 0.16
        });
        drawUiIcon(iconG, def.id, cx, iconBoxY + iconBoxSize / 2, 74, def.color);
        this.modalObjects.push(iconG);

        const nm = this.add.text(cx, y + 162, def.name, {
          fontFamily: f, fontSize: '18px', fontStyle: 'bold', color: UI_THEME.textPrimary
        }).setOrigin(0.5).setDepth(42);

        const tierTxt = this.add.text(cx, y + 190, `${TIER_LABELS[offer.tier]} · ${TIER_NAMES[offer.tier]}阶${canMerge ? ' ★' : ''}`, {
          fontFamily: f, fontSize: '13px', fontStyle: 'bold', color: canMerge ? UI_THEME.accentYellowHex : TIER_HEX[offer.tier]
        }).setOrigin(0.5).setDepth(42);

        const tagTxt = this.add.text(cx, y + 216, def.tags.map(t => `[${t}]`).join(' '), {
          fontFamily: f, fontSize: '12px', fontStyle: 'bold', color: TAG_INFO[def.tags[0]].color
        }).setOrigin(0.5).setDepth(42);

        const hintTxt = this.add.text(cx, y + 240, '点击查看详情', {
          fontFamily: f, fontSize: '11px', color: UI_THEME.textMuted
        }).setOrigin(0.5).setDepth(42);

        // 底部大价格按钮
        const buyBtn = createIndustrialButton(
          this, cx, y + cardH - 30, cardW - 24, 40, `${offer.price}`,
          afford ? 'primary' : 'ghost',
          () => {
            if (!afford) return;
            if (this.coopRole === 'guest') {
              sound.buy();
              coopNet.sendAction({ type: 'shop_buy', reqId: this.nextGuestReqId(), slot: i });
              return;
            }
            this.gears -= offer.price;
            const res = this.weaponSys.addWeapon(offer.defId!, offer.tier!);
            if (res === 'merged') sound.merge();
            else sound.buy();
            offer.bought = true;
            offer.locked = false;
            if (this.shopOffers.every(x => !x || x.bought)) this.rerollShop(true);
            else this.renderShop();
          },
          { fontSize: 18, disabled: !afford, depth: 43 }
        );

        // 卡片外下方独立「锁定」按钮
        const lockBtn = createIndustrialButton(
          this, cx, y + cardH + 22, 114, 30, offer.locked ? '已锁定' : '锁定',
          offer.locked ? 'warning' : 'secondary',
          () => {
            if (this.coopRole === 'guest') {
              coopNet.sendAction({ type: 'shop_lock', reqId: this.nextGuestReqId(), slot: i });
              return;
            }
            offer.locked = !offer.locked;
            this.renderShop();
          },
          { fontSize: 12, selected: offer.locked, depth: 43 }
        );

        const staffPenalty = def.isStaff && !this.isCurrentHeroMage();
        const previewDmg = Math.max(1, Math.round(def.baseDmg * TIER_MULT[offer.tier] * (staffPenalty ? 0.6 : 1)));
        const hoverZone = this.add.zone(cx, y + cardH / 2 - 22, cardW, cardH - 54).setDepth(42).setInteractive({ useHandCursor: true });
        hoverZone.on('pointerover', () => drawCard(true));
        hoverZone.on('pointerout', () => drawCard(false));
        hoverZone.on('pointerdown', () => this.openDetailPopup({
          kind: 'weapon',
          iconId: def.id,
          name: def.name,
          tier: offer.tier!,
          tags: def.tags,
          statsText: `${staffPenalty ? `伤害 ${previewDmg} (非法师60%)` : `伤害 ${previewDmg}`}   ·   冷却 ${def.cooldown.toFixed(2)}s   ·   射程 ${def.range}`,
          desc: def.desc,
          accentColor: def.color,
          price: offer.price
        }));

        this.modalObjects.push(nm, tierTxt, tagTxt, hintTxt, buyBtn.container, lockBtn.container, hoverZone);
      } else if (offer.kind === 'module' && offer.moduleId) {
        const md = MODULE_DEFS[offer.moduleId];
        const afford = this.gears >= offer.price;

        // 专注美术的大号多层发光模块核心
        const iconBoxSize = 114;
        const iconBoxX = cx - iconBoxSize / 2;
        const iconBoxY = y + 26;
        const iconCy = iconBoxY + iconBoxSize / 2;
        const iconG = this.add.graphics().setDepth(42);
        drawIndustrialPanel(iconG, iconBoxX, iconBoxY, iconBoxSize, iconBoxSize, {
          fill: UI_THEME.panel, border: md.color, borderWidth: 1.5, glowColor: md.color, glowAlpha: 0.2
        });
        drawModuleIcon(iconG, md.id, cx, iconCy, 86, md.color);
        this.modalObjects.push(iconG);

        const nm = this.add.text(cx, y + 162, md.name, {
          fontFamily: f, fontSize: '18px', fontStyle: 'bold', color: md.hexColor
        }).setOrigin(0.5).setDepth(42);

        const typeTxt = this.add.text(cx, y + 190, `武器模块 · ${md.rarityLabel}`, {
          fontFamily: f, fontSize: '13px', fontStyle: 'bold', color: UI_THEME.textSecondary
        }).setOrigin(0.5).setDepth(42);

        const compatShort = md.compatibleWeapons
          ? '限指定远程武器'
          : md.compatibleTags
            ? md.compatibleTags.map(t => `[${t}]`).join(' ')
            : '通用模块';
        const tagTxt = this.add.text(cx, y + 216, compatShort, {
          fontFamily: f, fontSize: '12px', fontStyle: 'bold', color: UI_THEME.accentGreenHex
        }).setOrigin(0.5).setDepth(42);

        const hintTxt = this.add.text(cx, y + 240, '点击查看详情', {
          fontFamily: f, fontSize: '11px', color: UI_THEME.textMuted
        }).setOrigin(0.5).setDepth(42);

        const buyBtn = createIndustrialButton(
          this, cx, y + cardH - 30, cardW - 24, 40, `${offer.price}`,
          afford ? 'info' : 'ghost',
          () => {
            if (!afford) return;
            if (this.coopRole === 'guest') {
              sound.buy();
              coopNet.sendAction({ type: 'shop_buy', reqId: this.nextGuestReqId(), slot: i });
              return;
            }
            this.gears -= offer.price;
            this.weaponSys.addModule(md.id);
            sound.buy();
            this.spawnText(GAME_WIDTH / 2, 76, `已收入模块库：${md.name}（点击下方武器装配）`, md.hexColor, 15, true);
            offer.bought = true;
            offer.locked = false;
            if (this.shopOffers.every(x => !x || x.bought)) this.rerollShop(true);
            else this.renderShop();
          },
          { fontSize: 18, disabled: !afford, depth: 43 }
        );

        const lockBtn = createIndustrialButton(
          this, cx, y + cardH + 22, 114, 30, offer.locked ? '已锁定' : '锁定',
          offer.locked ? 'warning' : 'secondary',
          () => {
            if (this.coopRole === 'guest') {
              coopNet.sendAction({ type: 'shop_lock', reqId: this.nextGuestReqId(), slot: i });
              return;
            }
            offer.locked = !offer.locked;
            this.renderShop();
          },
          { fontSize: 12, selected: offer.locked, depth: 43 }
        );

        const hoverZone = this.add.zone(cx, y + cardH / 2 - 22, cardW, cardH - 54).setDepth(42).setInteractive({ useHandCursor: true });
        hoverZone.on('pointerover', () => drawCard(true));
        hoverZone.on('pointerout', () => drawCard(false));
        hoverZone.on('pointerdown', () => {
          const ownedInInv = this.weaponSys.moduleInventory.filter(id => id === md.id).length;
          const compatCount = this.weaponSys.equipped.filter(eq => isModuleCompatibleWithWeapon(md.id, eq.defId)).length;
          this.openDetailPopup({
            kind: 'module',
            iconId: md.id,
            name: md.name,
            tier: md.rarity === 'epic' ? 4 : md.rarity === 'rare' ? 3 : 2,
            badgeLabel: `武器模块 · ${md.rarityLabel}`,
            badgeColorHex: md.hexColor,
            statsText: getModuleCompatibilityText(md.id),
            desc: md.description,
            extraText: `触发：${md.triggerCondition}  ·  ${md.triggerLimit}\n库存已有：${ownedInInv} 个  ·  可装配：${compatCount}/${this.weaponSys.equipped.length} 把（买后点击下方武器装配）`,
            accentColor: md.color,
            price: offer.price
          });
        });

        this.modalObjects.push(nm, typeTxt, tagTxt, hintTxt, buyBtn.container, lockBtn.container, hoverZone);
      }
    });

    // === 右侧：常驻「属性」栏 ===
    this.renderStatsSidebar(996, 82, 260, 520);

    // === 底部左：羁绊总览 ===
    const synBoxG = this.add.graphics().setDepth(41);
    drawIndustrialPanel(synBoxG, 24, 462, 340, 232, {
      fill: UI_THEME.panelInner, border: UI_THEME.border
    });
    this.modalObjects.push(synBoxG);

    const synHeader = this.add.text(40, 480, '羁绊总览', {
      fontFamily: f, fontSize: '14px', fontStyle: 'bold', color: UI_THEME.textSecondary
    }).setDepth(42);
    this.modalObjects.push(synHeader);

    const tagCounts = this.weaponSys.getTagCounts();
    const tagList = Object.keys(TAG_INFO) as Array<keyof typeof TAG_INFO>;
    tagList.forEach((tag, idx) => {
      const cnt = tagCounts[tag];
      const info = TAG_INFO[tag];
      const active = cnt >= 2;
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const tx = 40 + col * 158;
      const ty = 512 + row * 54;
      const tPanel = this.add.graphics().setDepth(41);
      drawIndustrialPanel(tPanel, tx, ty, 150, 46, {
        fill: UI_THEME.panel,
        border: active ? UI_THEME.accentGreen : 0x22252b,
        borderWidth: active ? 1.5 : 1
      });
      const tName = this.add.text(tx + 10, ty + 14, `[${tag}] ${cnt}`, {
        fontFamily: f, fontSize: '12px', fontStyle: 'bold', color: info.color
      }).setOrigin(0, 0.5).setDepth(42);
      const tBonus = this.add.text(tx + 10, ty + 32, active ? `✓ ${info.bonus}+` : `差 ${2 - cnt} 件`, {
        fontFamily: f, fontSize: '10px', color: active ? UI_THEME.accentGreenHex : UI_THEME.textMuted
      }).setOrigin(0, 0.5).setDepth(42);
      this.modalObjects.push(tPanel, tName, tBonus);
    });

    // === 底部中：武器 (X/6) 3×2 方格 ===
    const wepBoxG = this.add.graphics().setDepth(41);
    drawIndustrialPanel(wepBoxG, 382, 462, 590, 232, {
      fill: UI_THEME.panelInner, border: UI_THEME.border
    });
    this.modalObjects.push(wepBoxG);

    const wHeader = this.add.text(398, 480, `武器 (${this.weaponSys.equipped.length}/${MAX_WEAPONS})  ·  模块库 ${this.weaponSys.moduleInventory.length} 个  ·  点击武器装配模块`, {
      fontFamily: f, fontSize: '13px', fontStyle: 'bold', color: UI_THEME.textSecondary
    }).setDepth(42);
    this.modalObjects.push(wHeader);

    for (let i = 0; i < MAX_WEAPONS; i++) {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const sx = 398 + col * 188;
      const sy = 510 + row * 86;
      const sw = 178;
      const sh = 76;
      const w = this.weaponSys.equipped[i];
      drawIndustrialPanel(wepBoxG, sx, sy, sw, sh, {
        fill: UI_THEME.panel,
        border: w ? TIER_COLORS[w.tier] : 0x22252b,
        borderWidth: w ? 1.5 : 1
      });
      if (w) {
        const def = WEAPON_DEFS[w.defId];
        drawUiIcon(wepBoxG, def.id, sx + 34, sy + sh / 2, 32, def.color);
        const nm = this.add.text(sx + 60, sy + 13, def.name, {
          fontFamily: f, fontSize: '13px', fontStyle: 'bold', color: UI_THEME.textPrimary
        }).setDepth(42);
        const tr = this.add.text(sx + 60, sy + 35, `${TIER_NAMES[w.tier]}阶  ·  伤 ${Math.round(def.baseDmg * TIER_MULT[w.tier])}`, {
          fontFamily: f, fontSize: '11px', fontStyle: 'bold', color: TIER_HEX[w.tier]
        }).setDepth(42);
        // 绘制 2 个模块槽位小圆点（避开上方放大字号）
        const mods = w.modules ?? [];
        for (let m = 0; m < MAX_MODULE_SLOTS; m++) {
          const dx = sx + 66 + m * 16;
          const dy = sy + 64;
          if (mods[m]) {
            wepBoxG.fillStyle(MODULE_DEFS[mods[m]].color, 1);
            wepBoxG.fillCircle(dx, dy, 4.5);
          } else {
            wepBoxG.lineStyle(1.4, 0x4b505c, 1);
            wepBoxG.strokeCircle(dx, dy, 4);
          }
        }
        const z = this.add.zone(sx + sw / 2, sy + sh / 2, sw, sh).setDepth(43).setInteractive({ useHandCursor: true });
        z.on('pointerdown', () => this.openWeaponActionPopup(i, sx, sy));
        this.modalObjects.push(nm, tr, z);
      } else {
        const empty = this.add.text(sx + sw / 2, sy + sh / 2, '空槽位', {
          fontFamily: f, fontSize: '12px', color: '#3a3d46'
        }).setOrigin(0.5).setDepth(42);
        this.modalObjects.push(empty);
      }
    }

    // === 底部右下角：醒目「继续战斗 / 下一波 / 准备完成」按钮 ===
    const totalCoop = this.coopRole === 'host' ? 1 + this.remotePlayers.length : 1;
    const readyCoop = this.coopRole === 'host' ? 1 + this.remotePlayers.filter(rp => rp.shopReady).length : 1;
    const allRemoteReady = this.coopRole !== 'host' || this.remotePlayers.every(rp => rp.shopReady);
    const hostWaiting = this.coopRole === 'host' && this.remotePlayers.length > 0 && !allRemoteReady;
    const nextLabel = this.coopRole === 'guest'
      ? (this.guestShopReady ? '已准备 ✓' : '准备完成 →')
      : this.coopRole === 'host' && this.remotePlayers.length > 0
        ? hostWaiting
          ? `等待队友 (${readyCoop}/${totalCoop})`
          : (this.shopFromLevelUp ? `继续战斗 (${readyCoop}/${totalCoop})` : `下一波 (${readyCoop}/${totalCoop})`)
        : (this.shopFromLevelUp ? '继续战斗 →' : '下一波 →');
    const nextVariant = this.coopRole === 'guest' && this.guestShopReady
      ? 'warning'
      : hostWaiting
        ? 'ghost'
        : 'primary';
    const nextBtn = createIndustrialButton(this, 1126, 656, 260, 72, nextLabel, nextVariant, () => {
      if (this.coopRole === 'guest') {
        const nextReady = !this.guestShopReady;
        sound.pickup();
        const sent = coopNet.sendAction({ type: 'shop_ready', reqId: this.nextGuestReqId(), ready: nextReady });
        console.info('[COOP guest] click shop_ready:', { nextReady, sent, mode: this.mode, myId: coopNet.myId });
        if (!sent && this.guestStatusText?.active) {
          this.guestStatusText.setText('连接异常，准备状态未发送');
        }
        return;
      }
      if (hostWaiting) return;
      if (this.shopFromLevelUp) {
        this.shopFromLevelUp = false;
        this.clearModal();
        this.mode = 'playing';
      } else {
        this.startWave(this.wave + 1);
      }
    }, {
      fontSize: this.coopRole === 'host' && this.remotePlayers.length > 0 ? 20 : 24,
      disabled: hostWaiting,
      depth: 43
    });
    this.modalObjects.push(nextBtn.container);
  }

  private drawDownedPod(g: Phaser.GameObjects.Graphics, x: number, y: number, progress: number): void {
    const r = 68;
    const pulse = 0.45 + Math.sin(this.animT * 8) * 0.25;
    g.fillStyle(UI_THEME.accentYellow, 0.12);
    g.fillCircle(x, y, r);
    g.lineStyle(3, UI_THEME.accentYellow, pulse + 0.2);
    g.strokeCircle(x, y, r);
    if (progress > 0) {
      g.lineStyle(6, UI_THEME.accentGreen, 0.95);
      g.beginPath();
      g.arc(x, y, r - 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(progress, 0, 1), false);
      g.strokePath();
    }
  }

  private getSeatSkinColors(seat: number): { body: number; boot: number; visor: number } {
    switch (seat) {
      case 2:
        return { body: 0x0ea5e9, boot: 0x0284c7, visor: 0xe0f2fe }; // P2 苍蓝装甲
      case 3:
        return { body: 0x10b981, boot: 0x059669, visor: 0xd1fae5 }; // P3 翡翠装甲
      case 4:
        return { body: 0x8b5cf6, boot: 0x7c3aed, visor: 0xede9fe }; // P4 紫晶装甲
      default:
        return { body: 0xff4757, boot: 0xd93848, visor: 0xffcb47 }; // P1 红金装甲
    }
  }

  private drawCoopPlayerAvatar(
    g: Phaser.GameObjects.Graphics,
    id: string,
    seat: number,
    characterId: string,
    x: number,
    y: number,
    facing: 1 | -1,
    walkPhase: number,
    hurtFlash: number,
    hp: number,
    maxHp: number,
    shield: number,
    maxShield: number,
    downed: boolean,
    reviveProgress: number
  ): void {
    let avatar = this.coopAvatarCache.get(id);
    if (!avatar) {
      avatar = new Player(x, y);
      this.coopAvatarCache.set(id, avatar);
    }
    const skin = this.getSeatSkinColors(seat);
    avatar.characterId = characterId;
    avatar.bodyColor = skin.body;
    avatar.bootColor = skin.boot;
    avatar.visorColor = skin.visor;
    const dist = Math.hypot(x - avatar.x, y - avatar.y);
    const isLocalGuestSelf = this.coopRole === 'guest' && id === coopNet.myId;
    if (!isLocalGuestSelf && this.coopRole === 'guest' && dist > 0.5 && dist <= 220) {
      const t = Math.min(1, 1 - Math.exp(-14 * this.lastFrameDt));
      avatar.x += (x - avatar.x) * t;
      avatar.y += (y - avatar.y) * t;
    } else {
      avatar.x = x;
      avatar.y = y;
    }
    const drawX = avatar.x;
    const drawY = avatar.y;
    avatar.facing = facing;
    avatar.walkPhase = downed ? 0 : walkPhase;
    avatar.hurtFlash = downed ? 0 : hurtFlash;
    avatar.stats.hp = hp;
    avatar.stats.maxHp = maxHp;
    avatar.stats.shield = shield;
    avatar.stats.maxShield = maxShield;

    if (downed) {
      avatar.draw(g, this.animT);
      this.drawDownedPod(g, drawX, drawY, reviveProgress);
      return;
    }

    avatar.draw(g, this.animT);

    // 头顶独立血条与护盾条（不随角色旋转）
    const bw = 42;
    const bx = drawX - bw / 2;
    const hpBy = drawY - 40;
    const hpRatio = clamp(hp / Math.max(1, maxHp), 0, 1);
    g.fillStyle(0x09090b, 0.86);
    g.fillRect(bx, hpBy, bw, 5);
    g.fillStyle(hpRatio > 0.35 ? UI_THEME.accentGreen : UI_THEME.accentRed, 1);
    g.fillRect(bx, hpBy, bw * hpRatio, 5);
    if (maxShield > 0) {
      const shRatio = clamp(shield / maxShield, 0, 1);
      g.fillStyle(0x09090b, 0.78);
      g.fillRect(bx, hpBy + 6, bw, 3);
      g.fillStyle(UI_THEME.accentCyan, 1);
      g.fillRect(bx, hpBy + 6, bw * shRatio, 3);
    }
  }

  private goGameOver(win: boolean): void {
    if (!this.training && saveBestWave(this.wave)) this.runBestRecord = true;
    if (this.coopRole === 'host') {
      coopNet.broadcast({
        type: 'gameover',
        win,
        wave: this.wave,
        level: this.level,
        kills: this.killsTotal,
        gears: this.gears,
        playerStats: [
          {
            id: 'host',
            name: '房主 (P1)',
            level: this.level,
            kills: this.killsTotal,
            gears: this.gears,
            downed: this.localDowned,
            reviveCount: this.localReviveCount
          },
          ...this.remotePlayers.map(rp => ({
            id: rp.id,
            name: rp.name,
            level: rp.level,
            kills: rp.kills,
            gears: rp.gears,
            downed: rp.downed,
            reviveCount: rp.reviveCount
          }))
        ]
      });
    }
    const data: GameOverData = {
      win,
      wave: this.wave,
      level: this.level,
      kills: this.killsTotal,
      gears: this.gears,
      endless: this.endless,
      difficulty: this.difficulty.id,
      bestWave: loadBestWave(),
      isNewRecord: this.runBestRecord
    };
    this.scene.start('GameOverScene', data);
  }

  private drawBomberFuseWarning(g: Phaser.GameObjects.Graphics, x: number, y: number, p: number): void {
    const rad = PHASE1_CONFIG.bomber.blastRadius;
    g.fillStyle(UI_THEME.accentRed, 0.08 + p * 0.2);
    g.fillCircle(x, y, rad * p);
    g.lineStyle(2.8, UI_THEME.accentRed, 0.85);
    g.strokeCircle(x, y, rad);
    g.lineStyle(1.6, 0xfef08a, 0.72);
    g.strokeCircle(x, y, rad * p);
  }

  private drawBossPylon(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    r: number,
    hp: number,
    maxHp: number,
    ox: number,
    oy: number,
    flashing: boolean,
    drawLink: boolean
  ): void {
    if (drawLink) {
      g.lineStyle(3, UI_THEME.accentYellow, 0.45 + Math.sin(this.animT * 10) * 0.2);
      g.lineBetween(x, y, ox, oy);
    }
    g.fillStyle(flashing ? 0xffffff : 0x1e293b, 1);
    g.lineStyle(2.5, flashing ? 0xffffff : UI_THEME.accentYellow, 1);
    g.fillCircle(x, y, r);
    g.strokeCircle(x, y, r);
    g.fillStyle(UI_THEME.accentYellow, 0.9);
    g.fillCircle(x, y, 7);
    const pw = 42;
    g.fillStyle(0x09090b, 0.85);
    g.fillRect(x - pw / 2, y - r - 12, pw, 5);
    g.fillStyle(UI_THEME.accentYellow, 1);
    g.fillRect(x - pw / 2, y - r - 12, pw * clamp(hp / Math.max(1, maxHp), 0, 1), 5);
  }

  private drawBossMissileWarning(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, p: number): void {
    g.fillStyle(UI_THEME.accentRed, 0.08 + p * 0.16);
    g.fillCircle(x, y, r * p);
    g.lineStyle(2.5, UI_THEME.accentRed, 0.78);
    g.strokeCircle(x, y, r);
    g.lineStyle(1.5, 0xfef08a, 0.55);
    g.strokeCircle(x, y, r * p);
  }

  private drawBossLaser(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    angle: number,
    length: number,
    width: number,
    count: number,
    firing: boolean
  ): void {
    for (let i = 0; i < count; i++) {
      const a = angle + (Math.PI * 2 / count) * i;
      const ex = x + Math.cos(a) * length;
      const ey = y + Math.sin(a) * length;
      if (!firing) {
        const pulse = 0.4 + Math.sin(this.animT * 28) * 0.35;
        g.lineStyle(3, 0xff2e4c, pulse);
        g.lineBetween(x, y, ex, ey);
      } else {
        g.lineStyle(width, 0xff1e42, 0.85);
        g.lineBetween(x, y, ex, ey);
        g.lineStyle(Math.max(4, width * 0.38), 0xfef08a, 0.95);
        g.lineBetween(x, y, ex, ey);
      }
    }
  }

  private drawBossEmpRing(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, maxR: number): void {
    const alpha = clamp(1 - r / Math.max(1, maxR), 0.25, 0.95);
    g.lineStyle(12, UI_THEME.accentCyan, alpha * 0.42);
    g.strokeCircle(x, y, r);
    g.lineStyle(4, 0xe0f2fe, alpha);
    g.strokeCircle(x, y, r);
  }

  private drawEnemyBullet(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    r: number,
    color: number | undefined,
    isSub: boolean
  ): void {
    g.fillStyle(color ?? UI_THEME.accentRed, 1);
    g.lineStyle(isSub ? 1.5 : 2, 0xffffff, 1);
    g.fillCircle(x, y, r);
    g.strokeCircle(x, y, r);
  }

  private renderFrame(): void {
    const amp = this.shake > 0 ? Math.min(this.shake, this.shakeConfig.maxShake) : 0;
    const ox = amp > 0 ? (Math.random() - 0.5) * amp * 2 : 0;
    const oy = amp > 0 ? (Math.random() - 0.5) * amp * 2 : 0;

    // 相机平滑跟随（始终保持 UI / 弹窗 / 摇杆在屏幕坐标系零偏移）
    const viewX = this.camX + ox;
    const viewY = this.camY + oy;
    this.cameras.main.centerOn(GAME_WIDTH / 2, GAME_HEIGHT / 2);

    // 无限滚动背景网格 + 软边界虚线框
    this.drawInfiniteBackground(viewX, viewY);

    const g = this.worldG;
    g.setPosition(-viewX, -viewY);
    g.clear();

    const vLeft = viewX;
    const vRight = viewX + GAME_WIDTH;
    const vTop = viewY;
    const vBottom = viewY + GAME_HEIGHT;
    // Guest 客户端：仅绘制房主同步来的权威快照，并复用房主同一套核心绘制方法保证美术一致
    if (this.coopRole === 'guest') {
      const gs = this.guestState;
      if (gs) {
        if (gs.beacons) {
          for (const b of gs.beacons) {
            this.guestBeaconDraw.x = b.x;
            this.guestBeaconDraw.y = b.y;
            this.guestBeaconDraw.flash = b.fl ? 0.1 : 0;
            this.guestBeaconDraw.draw(g, this.animT);
          }
        }
        if (gs.pickups) {
          for (const pk of gs.pickups) {
            if (pk.x < vLeft - 40 || pk.x > vRight + 40 || pk.y < vTop - 40 || pk.y > vBottom + 40) continue;
            const pObj = pk.k === 'heal' ? this.guestPickupHeal : this.guestPickupGear;
            pObj.x = pk.x;
            pObj.y = pk.y;
            pObj.draw(g, this.animT);
          }
        }
        for (const py of gs.pylons) {
          this.drawBossPylon(g, py.x, py.y, py.r, py.hp, py.maxHp, py.ox, py.oy, Boolean(py.fl), true);
        }
        for (const m of gs.missiles) {
          this.drawBossMissileWarning(g, m.x, m.y, m.r, m.p);
        }
        for (const l of gs.lasers) {
          this.drawBossLaser(g, l.x, l.y, l.a, l.len, l.w, l.cnt, l.fire);
        }
        for (const emp of gs.emps) {
          this.drawBossEmpRing(g, emp.x, emp.y, emp.r, emp.maxR);
        }
        const exDt = this.guestStateRecvTime > 0
          ? Math.min(0.12, Math.max(0, (performance.now() - this.guestStateRecvTime) / 1000))
          : 0;
        const seenEnemyKeys = new Set<string>();
        const lerpAlpha = Math.min(1, 1 - Math.exp(-14 * this.lastFrameDt));
        for (const e of gs.enemies) {
          const isBoss = e.t === 'boss';
          const cacheKey = e.id !== undefined ? String(e.id) : (isBoss ? `boss:${e.bt ?? 'mid'}` : e.t);
          seenEnemyKeys.add(cacheKey);
          const targetX = e.x + (e.vx ?? 0) * exDt * 0.45;
          const targetY = e.y + (e.vy ?? 0) * exDt * 0.45;
          let eObj = this.guestEnemyCache.get(cacheKey);
          if (!eObj) {
            eObj = new Enemy(e.t, targetX, targetY, this.wave, 1, isBoss ? { bossTier: e.bt ?? 'mid' } : undefined);
            this.guestEnemyCache.set(cacheKey, eObj);
          } else if (e.id === undefined || Math.hypot(targetX - eObj.x, targetY - eObj.y) > 200) {
            eObj.x = targetX;
            eObj.y = targetY;
          } else {
            eObj.x += (targetX - eObj.x) * lerpAlpha;
            eObj.y += (targetY - eObj.y) * lerpAlpha;
          }
          eObj.hp = e.hp;
          eObj.maxHp = Math.max(1, e.maxHp);
          eObj.spawnWarn = Math.max(0, (e.sw ?? 0) - exDt);
          eObj.auraShielded = Boolean(e.as);
          eObj.flash = e.fl ?? 0;
          eObj.squash = e.sq ?? 0;
          if (isBoss) {
            eObj.phase = e.phase ?? 1;
            eObj.shielded = Boolean(e.sh);
            eObj.paralyzeTimer = e.pz ? 1 : 0;
          }
          // 视口剔除：仍保留上面插值状态避免入屏瞬移，但屏外敌人跳过绘制与血条
          if (!isBoss && !(e.t === 'bomber' && e.fm !== undefined && e.fm > 0)) {
            const margin = e.t === 'shielder' ? PHASE1_CONFIG.shielder.auraRadius + 24 : 80;
            if (eObj.x < vLeft - margin || eObj.x > vRight + margin || eObj.y < vTop - margin || eObj.y > vBottom + margin) {
              continue;
            }
          }
          eObj.draw(g, this.animT);
          // 同步自爆电容怪引信预警圈
          if (e.t === 'bomber' && e.fm !== undefined && e.fm > 0) {
            this.drawBomberFuseWarning(g, eObj.x, eObj.y, e.fm);
          }
          // 同步敌人/Boss 血条
          if (eObj.spawnWarn <= 0 && e.maxHp > 0 && (isBoss || e.hp < e.maxHp)) {
            const bw = isBoss ? Math.max(76, e.r * 1.9) : Math.max(26, e.r * 1.4);
            const bh = isBoss ? 8 : 4;
            const bx = eObj.x - bw / 2;
            const by = eObj.y - e.r - (isBoss ? 18 : 10);
            const ratio = clamp(e.hp / e.maxHp, 0, 1);
            g.fillStyle(0x09090b, 0.85);
            g.fillRect(bx, by, bw, bh);
            g.fillStyle(isBoss ? UI_THEME.accentRed : UI_THEME.accentOrange, 1);
            g.fillRect(bx, by, bw * ratio, bh);
          }
        }
        if (this.guestEnemyCache.size > seenEnemyKeys.size) {
          for (const k of this.guestEnemyCache.keys()) {
            if (!seenEnemyKeys.has(k)) {
              this.guestEnemyCache.delete(k);
            }
          }
        }
        if (gs.rings) {
          for (const ring of gs.rings) {
            if (ring.x < vLeft - ring.r - 12 || ring.x > vRight + ring.r + 12 || ring.y < vTop - ring.r - 12 || ring.y > vBottom + ring.r + 12) continue;
            g.lineStyle(ring.lw, ring.c, ring.a);
            g.strokeCircle(ring.x, ring.y, ring.r);
          }
        }
        this.guestWeaponDrawSys.beams = gs.beams
          ? gs.beams.map(b => ({
              x1: b.x1,
              y1: b.y1,
              x2: b.x2,
              y2: b.y2,
              width: b.w,
              color: b.c,
              life: b.a,
              maxLife: 1
            }))
          : [];
        this.guestWeaponDrawSys.slashes = gs.slashes
          ? gs.slashes.map(s => ({
              x: s.x,
              y: s.y,
              angle: s.ang,
              range: s.rng,
              color: s.c,
              life: s.a,
              maxLife: 1
            }))
          : [];
        this.guestWeaponDrawSys.lightnings = gs.bolts
          ? gs.bolts.map(l => ({
              x1: l.x1,
              y1: l.y1,
              x2: l.x2,
              y2: l.y2,
              life: l.a * 0.16
            }))
          : [];
        const guestBullets = this.guestWeaponDrawSys.bullets;
        guestBullets.length = 0;
        if (gs.pBullets) {
          for (const pb of gs.pBullets) {
            const bx = pb.x + (pb.vx ?? 0) * exDt;
            const by = pb.y + (pb.vy ?? 0) * exDt;
            if (bx < vLeft - 48 || bx > vRight + 48 || by < vTop - 48 || by > vBottom + 48) continue;
            guestBullets.push({
              defId: (pb.k ?? 'repulsor') as WeaponId,
              x: bx,
              y: by,
              vx: pb.vx ?? 0,
              vy: pb.vy ?? 0,
              dmg: 0,
              isCrit: false,
              color: pb.c ?? UI_THEME.accentCyan,
              hexColor: '#38bdf8',
              r: pb.r,
              life: 1,
              homing: false,
              splash: 0,
              pierce: 0,
              hitSet: this.emptyHitSet,
              isCluster: pb.cl,
              isOverloaded: pb.ov
            });
          }
        }
        this.guestWeaponDrawSys.drawBulletsAndFx(g);
        for (const eb of gs.eBullets) {
          const bx = eb.x + (eb.vx ?? 0) * exDt;
          const by = eb.y + (eb.vy ?? 0) * exDt;
          if (bx < vLeft - 36 || bx > vRight + 36 || by < vTop - 36 || by > vBottom + 36) continue;
          this.drawEnemyBullet(g, bx, by, eb.r, eb.c, Boolean(eb.sub));
        }
        for (const p of gs.players) {
          const isSelf = p.id === coopNet.myId;
          const px = isSelf ? this.player.x : p.x;
          const py = isSelf ? this.player.y : p.y;
          this.drawCoopPlayerAvatar(
            g, p.id, p.seat ?? 1, p.characterId ?? 'tech_genius',
            px, py, p.facing ?? 1, p.walkPhase ?? 0, p.hurtFlash ?? 0,
            p.hp, p.maxHp, p.shield, p.maxShield, p.downed, p.reviveProgress
          );
          if (p.weapons && p.weapons.length > 0 && !p.downed) {
            const ox = isSelf ? (this.player.x - p.x) : 0;
            const oy = isSelf ? (this.player.y - p.y) : 0;
            this.guestWeaponDrawSys.equipped = p.weapons.map(w => ({
              defId: w.defId as WeaponId,
              tier: w.tier as WeaponTier,
              x: w.x + ox,
              y: w.y + oy,
              angle: w.angle,
              kick: w.kick,
              cd: 0
            }));
            this.guestWeaponDrawSys.drawWeapons(g);
          }
        }
      }
    } else {
      for (const b of this.beacons) b.draw(g, this.animT);
      for (const p of this.pickups) {
        if (p.x < vLeft - 40 || p.x > vRight + 40 || p.y < vTop - 40 || p.y > vBottom + 40) continue;
        p.draw(g, this.animT);
      }
      for (const e of this.enemies) {
        if (e.type !== 'boss' && !(e.type === 'bomber' && e.fuseState === 'arming')) {
          const margin = e.type === 'shielder' ? PHASE1_CONFIG.shielder.auraRadius + 24 : 80;
          if (e.x < vLeft - margin || e.x > vRight + margin || e.y < vTop - margin || e.y > vBottom + margin) continue;
        }
        e.draw(g, this.animT);
      }
      this.player.draw(g, this.animT);
      if (this.coopRole === 'host') {
        if (this.localDowned) {
          this.drawDownedPod(g, this.player.x, this.player.y, this.localReviveProgress);
        }
        for (const rp of this.remotePlayers) {
          this.drawCoopPlayerAvatar(
            g, rp.id, rp.seat, rp.characterId,
            rp.x, rp.y, rp.facing, rp.walkPhase, rp.hurtFlash,
            rp.hp, rp.maxHp, rp.shield, rp.maxShield, rp.downed, rp.reviveProgress
          );
          if (!rp.downed) {
            rp.weaponSys.drawWeapons(g);
          }
          rp.weaponSys.drawBulletsAndFx(g);
        }
      }
      // Phase 1: 无人机目标锁定连线（低透明，不抢主视线，清晰表达攻击目标）
      for (const w of this.weaponSys.equipped) {
        if (w.defId === 'drone' && w.droneHasTarget && w.droneTargetX !== undefined && w.droneTargetY !== undefined) {
          const overdrive = (w.overdriveTimer ?? 0) > 0;
          g.lineStyle(overdrive ? 2 : 1.2, overdrive ? 0xfbbf24 : 0x38bdf8, overdrive ? 0.52 : 0.28);
          g.lineBetween(w.x, w.y, w.droneTargetX, w.droneTargetY);
        }
      }
      this.weaponSys.drawWeapons(g);
      this.weaponSys.drawBulletsAndFx(g);
    }

    // Phase 3: 绘制随机战场事件区域（房主与客机一致）并更新事件状态横幅
    if (this.coopRole === 'guest') {
      const gz = this.guestState?.event?.z;
      if (gz && gz.length > 0) {
        this.drawBattleEventZones(g, gz.map(z => ({ x: z.x, y: z.y, r: z.r, kind: z.k, active: z.a, progress: z.p, ttl: z.ttl, maxTtl: z.mt })));
      }
    } else if (this.activeBattleEvent && this.activeBattleEvent.zones.length > 0) {
      this.drawBattleEventZones(g, this.activeBattleEvent.zones);
    }
    this.updateBattleEventBanner();

    // 极克制的击杀扩散细环
    for (const ring of this.killRings) {
      const t = 1 - ring.life / ring.maxLife;
      const r = ring.rStart + (ring.rEnd - ring.rStart) * t;
      const alpha = (ring.life / ring.maxLife) * ring.alpha;
      g.lineStyle(ring.lineW, ring.color, alpha);
      g.strokeCircle(ring.x, ring.y, r);
    }

    // Phase 1: 自爆电容怪爆炸危险预警圈（层级高于攻击特效，严格保证预警可读）
    for (const e of this.enemies) {
      if (e.type === 'bomber' && e.fuseState === 'arming') {
        const p = clamp(1 - e.fuseTimer / Math.max(0.05, e.fuseMax), 0, 1);
        this.drawBomberFuseWarning(g, e.x, e.y, p);
      }
    }

    // Boss 供能信标 + 能量连线
    for (const py of this.bossPylons) {
      this.drawBossPylon(g, py.x, py.y, py.r, py.hp, py.maxHp, py.owner.x, py.owner.y, py.flash > 0, py.owner.hp > 0);
    }

    // Boss 二阶段大范围红圈导弹（固定外圈 + 由内向外填满倒计时）
    for (const m of this.bossMissiles) {
      const p = clamp(1 - m.timer / m.maxTimer, 0, 1);
      this.drawBossMissileWarning(g, m.x, m.y, m.r, p);
    }

    // Boss 镭射光束（单条狙击 / 二阶段十字旋转镭射）
    for (const l of this.bossLasers) {
      this.drawBossLaser(g, l.x, l.y, l.angle, l.length, l.width, l.count, l.warnTimer <= 0);
    }

    // Boss 二阶段 EMP 电磁震荡环
    for (const emp of this.bossEmpRings) {
      this.drawBossEmpRing(g, emp.x, emp.y, emp.r, emp.maxR);
    }

    for (const eb of this.enemyBullets) {
      this.drawEnemyBullet(g, eb.x, eb.y, eb.r, eb.color, Boolean(eb.isSub));
    }

    // 飘字跟随世界坐标偏移到屏幕
    for (const f of this.floatTexts) {
      f.obj.setPosition(f.wx - viewX, f.wy - viewY);
    }

    // 画布自由拖拽摇杆（触控设备改用更清晰的常驻 DOM 摇杆，不再重复画小提示环）
    const jg = this.joystickG;
    jg.clear();
    if (!this.isTouch && this.drag.active && this.mode === 'playing') {
      jg.fillStyle(UI_THEME.panel, 0.45);
      jg.lineStyle(1.5, UI_THEME.accentCyan, 0.72);
      jg.fillCircle(this.drag.startX, this.drag.startY, 46);
      jg.strokeCircle(this.drag.startX, this.drag.startY, 46);
      const len = Math.hypot(this.drag.dx, this.drag.dy);
      const maxR = 38;
      const dx = len > maxR ? (this.drag.dx / len) * maxR : this.drag.dx;
      const dy = len > maxR ? (this.drag.dy / len) * maxR : this.drag.dy;
      jg.fillStyle(UI_THEME.accentOrange, 0.9);
      jg.fillCircle(this.drag.startX + dx, this.drag.startY + dy, 16);
    }

    // Brotato 式左上浮层 HUD（无厚重顶栏）
    const ug = this.uiG;
    ug.clear();
    this.waveTimerBgG.clear();

    const hpRatio = clamp(this.player.stats.hp / this.player.stats.maxHp, 0, 1);
    const shRatio = this.player.stats.maxShield > 0 ? clamp(this.player.stats.shield / this.player.stats.maxShield, 0, 1) : 0;
    const xpRatio = clamp(this.xp / this.nextXp, 0, 1);

    // 红血条
    drawIndustrialGauge(ug, 32, 28, 198, 16, hpRatio, UI_THEME.accentRed);
    // 青护盾条
    drawIndustrialGauge(ug, 32, 48, 198, 14, shRatio, UI_THEME.accentCyan);
    // 细经验条
    drawIndustrialGauge(ug, 68, 71, 162, 8, xpRatio, UI_THEME.accentYellow);
    // 齿轮图标
    drawUiIcon(ug, 'gear', 42, 102, 18, UI_THEME.accentYellow);

    this.hpText.setText(`${Math.ceil(this.player.stats.hp)}/${this.player.stats.maxHp}`);
    this.shText.setText(`${Math.floor(this.player.stats.shield)}/${this.player.stats.maxShield}`);
    this.lvText.setText(`Lv.${this.level}`);
    this.waveText.setText(
      this.training
        ? `训练模式 · 目标 W${this.trainWave}`
        : this.endless
          ? `无尽 · 第 ${this.wave} 波`
          : `第 ${this.wave} / ${MAX_WAVE} 波`
    );
    const secs = Math.max(0, Math.ceil(this.waveTime));
    this.timerText.setText(this.training ? '∞' : String(secs));
    this.timerText.setColor(!this.training && secs <= 5 ? UI_THEME.accentRedHex : UI_THEME.textPrimary);
    this.gearText.setText(`${this.gears}`);
    if (this.player.characterId === 'edis') {
      const em = ELEMENT_META[this.player.currentElement];
      const pct = Math.min(100, Math.floor(this.player.resonance));
      const cnt = this.player.unlockedElements.length;
      const minNeed = HERO_PASSIVE_CONFIG.edis.wheelMinElements;
      const wheelStr = cnt < minNeed
        ? `轮盘(${cnt}/${minNeed}元素解锁)`
        : this.player.wheelTimer > 0
          ? `轮盘 ${this.player.wheelTimer.toFixed(1)}s`
          : this.player.wheelCd > 0
            ? `轮盘冷却 ${Math.ceil(this.player.wheelCd)}s`
            : '[E/右滑] 轮盘就绪';
      const swHint = cnt > 1 ? '[Q/右双击]切元素' : '升级解锁新元素';
      this.edisHudText.setText(`${em.name}(${cnt}/4) 共鸣${pct}% · ${swHint} · ${wheelStr}`);
      this.edisHudText.setColor(em.hex);
      this.edisHudText.setVisible(true);
    } else {
      this.edisHudText.setVisible(false);
    }

    // 毒圈边界不显示明显文字/弹窗/边框警示，仅靠绿色云团毒圈与真实掉血反馈
    this.boundaryWarnText.setAlpha(0);
    if (this.guestAlarmPlaying) {
      this.guestAlarmPlaying = false;
    }

    // 顶部固定工业风 Boss 大血条 HUD（带 50% 转阶段刻度线与护盾/瘫痪状态；客机端从快照读取）
    const bossHud = (() => {
      if (this.coopRole === 'guest') {
        const b = this.guestState?.enemies.find(e => e.t === 'boss' && e.hp > 0);
        if (!b) return null;
        return {
          hp: b.hp,
          maxHp: b.maxHp,
          paralyzed: Boolean(b.pz),
          shielded: Boolean(b.sh),
          phase: b.phase ?? 1,
          displayName: b.name ?? 'BOSS',
          bossTier: b.bt ?? 'mid'
        };
      }
      const b = this.enemies.find(e => e.type === 'boss' && e.hp > 0);
      if (!b) return null;
      return {
        hp: b.hp,
        maxHp: b.maxHp,
        paralyzed: b.paralyzeTimer > 0,
        shielded: b.shielded,
        phase: b.phase,
        displayName: b.displayName,
        bossTier: b.bossTier
      };
    })();
    if (bossHud) {
      const bx = GAME_WIDTH / 2 - 220;
      const by = 114;
      const bw = 440;
      const bh = 16;
      const ratio = clamp(bossHud.hp / Math.max(1, bossHud.maxHp), 0, 1);
      const barCol = bossHud.paralyzed
        ? UI_THEME.accentCyan
        : bossHud.shielded
          ? UI_THEME.accentYellow
          : bossHud.phase === 2
            ? UI_THEME.accentRed
            : UI_THEME.accentOrange;

      ug.fillStyle(0x09090b, 0.9);
      ug.fillRect(bx - 6, by - 22, bw + 12, bh + 28);
      ug.lineStyle(1.5, barCol, 0.85);
      ug.strokeRect(bx - 6, by - 22, bw + 12, bh + 28);

      drawIndustrialGauge(ug, bx, by, bw, bh, ratio, barCol);
      // 50% 转阶段刻度线
      ug.lineStyle(2, 0xffffff, 0.85);
      ug.lineBetween(bx + bw / 2, by - 2, bx + bw / 2, by + bh + 2);

      this.bossHudTitle.setText(`${bossHud.displayName}  ·  ${bossHud.phase === 2 ? 'PHASE II' : 'PHASE I'}`);
      this.bossHudTitle.setColor(bossHud.phase === 2 ? UI_THEME.accentRedHex : UI_THEME.textPrimary);
      this.bossHudTitle.setVisible(true);

      const baseDr = bossHud.bossTier === 'final' ? 30 : 20;
      const shieldDr = bossHud.bossTier === 'final' ? 60 : 50;
      const status = bossHud.paralyzed
        ? '⚡ 瘫痪破防（易伤 +25%）'
        : bossHud.shielded
          ? `⛨ 护盾减伤 -${shieldDr}%`
          : `${Math.ceil(bossHud.hp)} / ${bossHud.maxHp}（减伤 -${baseDr}%）`;
      this.bossHudStatus.setText(status);
      this.bossHudStatus.setColor(
        bossHud.paralyzed
          ? UI_THEME.accentCyanHex
          : bossHud.shielded
            ? UI_THEME.accentYellowHex
            : UI_THEME.textSecondary
      );
      this.bossHudStatus.setVisible(true);
    } else {
      this.bossHudTitle.setVisible(false);
      this.bossHudStatus.setVisible(false);
    }
  }
}
