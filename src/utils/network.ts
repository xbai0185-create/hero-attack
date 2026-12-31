import Peer, { type DataConnection } from 'peerjs';
import type { EnemyKind, ModuleId, PlayerStats, ShopOffer, StatDelta, WeaponId, WeaponTier } from '../types/game';
import { decodeStateBinary, encodeStateBinary, isBinaryStatePacket } from '../engine/NetCodec';

export type CoopRole = 'solo' | 'host' | 'guest';

export interface NetLevelUpPick {
  name: string;
  desc: string;
  tier: WeaponTier;
  stats: StatDelta;
}

export interface LobbyPlayer {
  id: string;
  name: string;
  isHost: boolean;
  seat: number; // 1 = 房主, 2..4 = 队友
  isReady: boolean;
  characterId: string;
}

export interface RemoteInputPacket {
  type: 'input';
  id: string;
  seq: number;
  mx: number;
  my: number;
}

export interface NetSnapshotWeapon {
  defId: string;
  tier: number;
  x: number;
  y: number;
  angle: number;
  kick: number;
  modules?: ModuleId[];
}

export interface NetSnapshotPlayer {
  id: string;
  name: string;
  seat?: number;
  characterId?: string;
  x: number;
  y: number;
  facing?: 1 | -1;
  walkPhase?: number;
  hurtFlash?: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  xp?: number;
  nextXp?: number;
  level?: number;
  gears?: number;
  kills?: number;
  pendingLevelUps?: number;
  levelUpPicks?: NetLevelUpPick[];
  levelUpRerollCost?: number;
  shopOffers?: Array<ShopOffer | null>;
  rerollCost?: number;
  moduleOffers?: Array<ShopOffer | null>;
  moduleRerollCost?: number;
  shopReady?: boolean;
  stats?: PlayerStats;
  moduleInventory?: ModuleId[];
  pickedUpgrades?: Array<{ name: string; desc: string; tier: WeaponTier }>;
  activeCd?: number;
  activeBuff?: number;
  hammerSlam?: number;
  staticCharge?: number;
  turretActive?: boolean;
  barrierReady?: boolean;
  barrierCd?: number;
  popcornCount?: number;
  starStacks?: number;
  decoyCount?: number;
  scrapCount?: number;
  scrapPow?: boolean;
  bubbleCount?: number;
  downed: boolean;
  reviveProgress: number; // 0..1
  reviveCount?: number;
  color: number;
  weapons?: NetSnapshotWeapon[];
}

export interface NetSnapshotEnemy {
  id?: number;
  t: EnemyKind;
  bt?: 'mid' | 'final';
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  r: number;
  hp: number;
  maxHp: number;
  phase?: 1 | 2;
  sh?: boolean;
  pz?: boolean;
  as?: boolean;
  fl?: number; // 受击闪白
  sq?: number; // 受击挤压
  fm?: number; // 自爆怪引信进度 0..1
  sw?: number;
  name?: string;
}

export interface NetSnapshotBullet {
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  r: number;
  c?: number;
  sub?: boolean;
  k?: WeaponId;
  cl?: boolean;
  ov?: boolean;
}

export interface NetSnapshotRing {
  x: number;
  y: number;
  r: number;
  lw: number;
  c: number;
  a: number;
}

export interface NetSnapshotBeam {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  w: number;
  c: number;
  a: number;
}

export interface NetSnapshotSlash {
  x: number;
  y: number;
  ang: number;
  rng: number;
  c: number;
  a: number;
}

export interface NetSnapshotLightning {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  a: number;
}

export interface NetSnapshotMissile {
  x: number;
  y: number;
  r: number;
  p: number; // 0..1
}

export interface NetSnapshotPylon {
  x: number;
  y: number;
  r: number;
  hp: number;
  maxHp: number;
  ox: number;
  oy: number;
  fl?: boolean;
}

export interface NetSnapshotLaser {
  x: number;
  y: number;
  a: number;
  len: number;
  w: number;
  cnt: number;
  fire: boolean;
}

export interface NetSnapshotEmp {
  x: number;
  y: number;
  r: number;
  maxR: number;
}

export interface NetSnapshotPickup {
  x: number;
  y: number;
  k: 'gear' | 'heal';
}

export interface NetSnapshotBeacon {
  x: number;
  y: number;
  fl?: boolean;
}

export interface NetSnapshotFloatText {
  x: number;
  y: number;
  t: string;
  c: string;
  s?: number;
  p?: boolean;
}

export type NetSfxKind = 'hit' | 'crit' | 'boom' | 'laser' | 'zap' | 'missile' | 'hurt' | 'shield' | 'pickup' | 'waveEnd';

export interface NetSnapshotSfx {
  k: NetSfxKind;
  x?: number;
  y?: number;
}

export interface NetSnapshotEventZone {
  x: number;
  y: number;
  r: number;
  k: 'storm' | 'supply' | 'reactor';
  a: boolean;
  p?: number;
  ttl?: number;
  mt?: number;
}

export interface NetSnapshotEvent {
  id: 'energy_storm' | 'supply_drop' | 'elite_invasion' | 'reactor_meltdown' | 'resource_frenzy';
  ph: 'warning' | 'active';
  t: number;
  mt: number;
  gd: number;
  gt: number;
  z: NetSnapshotEventZone[];
}

export interface NetSnapshotTurret {
  x: number;
  y: number;
  a: number;
  r: number; // 剩余时间比例 0..1
}

export interface NetSnapshotDecoy {
  x: number;
  y: number;
}

export interface NetSnapshotBlackHole {
  x: number;
  y: number;
  r: number;
  p: number; // 0..1 进度
  an?: boolean; // 是否为引力锚枪
}

export interface NetSnapshotFrostTrail {
  x: number;
  y: number;
  r: number;
  a: number; // 剩余透明度 0..1
}

export interface NetSnapshotOrbital {
  x: number;
  y: number;
  r: number;
  p: number; // 0..1 进度
}

export interface NetSnapshotPopcorn {
  x: number;
  y: number;
}

export interface NetStatePacket {
  type: 'state';
  roomCode?: string;
  seq?: number;
  timestamp?: number;
  hostMode?: 'playing' | 'shop' | 'levelup' | 'paused';
  shopTimer?: number;
  wave: number;
  waveTime: number;
  enemyCount?: number;
  gears: number;
  xp: number;
  nextXp: number;
  level: number;
  kills: number;
  players: NetSnapshotPlayer[];
  enemies: NetSnapshotEnemy[];
  eBullets: NetSnapshotBullet[];
  pBullets?: NetSnapshotBullet[];
  pickups?: NetSnapshotPickup[];
  beacons?: NetSnapshotBeacon[];
  turrets?: NetSnapshotTurret[];
  decoys?: NetSnapshotDecoy[];
  blackHoles?: NetSnapshotBlackHole[];
  frostTrails?: NetSnapshotFrostTrail[];
  orbitals?: NetSnapshotOrbital[];
  popcorns?: NetSnapshotPopcorn[];
  rings?: NetSnapshotRing[];
  beams?: NetSnapshotBeam[];
  slashes?: NetSnapshotSlash[];
  bolts?: NetSnapshotLightning[];
  floats?: NetSnapshotFloatText[];
  sfx?: NetSnapshotSfx[];
  event?: NetSnapshotEvent;
  missiles: NetSnapshotMissile[];
  pylons: NetSnapshotPylon[];
  lasers: NetSnapshotLaser[];
  emps: NetSnapshotEmp[];
}

export type NetRejectCode = 'ROOM_FULL' | 'ROOM_LOCKED' | 'VERSION_MISMATCH' | 'BAD_REQUEST';

export type NetMessage =
  | { type: 'join'; protocolVersion: number; name?: string; characterId?: string }
  | { type: 'ready'; id: string; isReady: boolean }
  | { type: 'reject'; code: NetRejectCode; message: string }
  | { type: 'room_closed'; reason: string }
  | { type: 'lobby'; protocolVersion?: number; players: LobbyPlayer[]; selectedGame: string; difficulty?: string }
  | {
      type: 'start';
      protocolVersion?: number;
      selectedGame: string;
      difficulty?: string;
      matchSeed?: number;
      playerCount: number;
      players: LobbyPlayer[];
    }
  | {
      type: 'gameover';
      win: boolean;
      wave: number;
      level: number;
      kills: number;
      gears: number;
      playerStats?: Array<{
        id: string;
        name: string;
        level: number;
        kills: number;
        gears: number;
        downed: boolean;
        reviveCount: number;
      }>;
    }
  | { type: 'upgrade_select'; id: string; reqId: string; index: number }
  | { type: 'levelup_refresh'; id: string; reqId: string }
  | { type: 'shop_buy'; id: string; reqId: string; slot: number }
  | { type: 'shop_refresh'; id: string; reqId: string }
  | { type: 'shop_lock'; id: string; reqId: string; slot: number }
  | { type: 'shop_ready'; id: string; reqId: string; ready: boolean }
  | { type: 'shop_merge'; id: string; reqId: string; slot: number }
  | { type: 'shop_sell'; id: string; reqId: string; slot: number }
  | { type: 'module_buy'; id: string; reqId: string; slot: number; moduleId?: ModuleId }
  | { type: 'module_refresh'; id: string; reqId: string }
  | { type: 'module_lock'; id: string; reqId: string; slot: number }
  | { type: 'module_equip'; id: string; reqId: string; weaponIdx: number; inventoryIdx: number; replaceSlotIdx?: number }
  | { type: 'module_unequip'; id: string; reqId: string; weaponIdx: number; slotIdx: number }
  | { type: 'module_salvage'; id: string; reqId: string; inventoryIdx: number }
  | { type: 'active_skill'; id: string; reqId: string }
  | { type: 'ping'; t: number }
  | { type: 'pong'; t: number }
  | RemoteInputPacket
  | NetStatePacket;

export type GuestActionMessage =
  | { type: 'upgrade_select'; reqId: string; index: number }
  | { type: 'levelup_refresh'; reqId: string }
  | { type: 'shop_buy'; reqId: string; slot: number }
  | { type: 'shop_refresh'; reqId: string }
  | { type: 'shop_lock'; reqId: string; slot: number }
  | { type: 'shop_ready'; reqId: string; ready: boolean }
  | { type: 'shop_merge'; reqId: string; slot: number }
  | { type: 'shop_sell'; reqId: string; slot: number }
  | { type: 'module_buy'; reqId: string; slot: number; moduleId?: ModuleId }
  | { type: 'module_refresh'; reqId: string }
  | { type: 'module_lock'; reqId: string; slot: number }
  | { type: 'module_equip'; reqId: string; weaponIdx: number; inventoryIdx: number; replaceSlotIdx?: number }
  | { type: 'module_unequip'; reqId: string; weaponIdx: number; slotIdx: number }
  | { type: 'module_salvage'; reqId: string; inventoryIdx: number }
  | { type: 'active_skill'; reqId: string };

export const PROTOCOL_VERSION = 3;
export const MAX_ROOM_PLAYERS = 4;
export const ROOM_CODE_LENGTH = 6;

const ROOM_PREFIX = 'hero-attack-v3-room-';
const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 排除易混淆字符 0/O/1/I
const CONNECT_TIMEOUT_MS = 10_000;
const HEARTBEAT_INTERVAL_MS = 3_000;
const HEARTBEAT_TIMEOUT_MS = 12_000;
const MAX_CREATE_RETRIES = 3;

const PEER_CONFIG = {
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' }
    ]
  }
};

export function generateRoomCode(length = ROOM_CODE_LENGTH): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)];
  }
  return out;
}

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').trim();
}

export function isValidRoomCode(code: string): boolean {
  return /^[A-Z0-9]{4,8}$/.test(code);
}

function mapPeerError(err: unknown): { code: string; message: string } {
  const obj = err as { type?: string; message?: string } | null;
  const type = typeof obj?.type === 'string' ? obj.type : '';
  switch (type) {
    case 'unavailable-id':
      return { code: type, message: '房间号已被占用，请重试' };
    case 'peer-unavailable':
      return { code: type, message: '找不到这个房间' };
    case 'invalid-id':
      return { code: type, message: '房间号格式不正确' };
    case 'timeout':
      return { code: type, message: '连接超时，请重试' };
    case 'network':
    case 'server-error':
    case 'socket-error':
    case 'socket-closed':
    case 'disconnected':
    case 'ssl-unavailable':
      return { code: type, message: '联机服务暂时不可用' };
    case 'webrtc':
      return { code: type, message: '无法建立游戏连接' };
    default: {
      const fallback = typeof obj?.message === 'string' && obj.message.trim() ? obj.message : '无法建立游戏连接';
      return { code: type || 'unknown', message: fallback };
    }
  }
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function parseNetMessage(raw: unknown): NetMessage | null {
  if (!isPlainObject(raw) || typeof raw.type !== 'string') return null;
  switch (raw.type) {
    case 'join':
      if (typeof raw.protocolVersion !== 'number') return null;
      return raw as unknown as NetMessage;
    case 'ready':
      if (typeof raw.id !== 'string' || typeof raw.isReady !== 'boolean') return null;
      return raw as unknown as NetMessage;
    case 'reject':
      if (typeof raw.code !== 'string' || typeof raw.message !== 'string') return null;
      return raw as unknown as NetMessage;
    case 'room_closed':
      if (typeof raw.reason !== 'string') return null;
      return raw as unknown as NetMessage;
    case 'lobby':
      if (!Array.isArray(raw.players) || typeof raw.selectedGame !== 'string') return null;
      return raw as unknown as NetMessage;
    case 'start':
      if (!Array.isArray(raw.players) || typeof raw.selectedGame !== 'string') return null;
      return raw as unknown as NetMessage;
    case 'gameover':
      if (typeof raw.win !== 'boolean' || typeof raw.wave !== 'number') return null;
      return raw as unknown as NetMessage;
    case 'input':
      if (typeof raw.id !== 'string' || typeof raw.seq !== 'number' || !Number.isFinite(raw.seq) ||
          typeof raw.mx !== 'number' || !Number.isFinite(raw.mx) ||
          typeof raw.my !== 'number' || !Number.isFinite(raw.my)) return null;
      return raw as unknown as NetMessage;
    case 'state':
      if (typeof raw.wave !== 'number' || !Array.isArray(raw.players) || !Array.isArray(raw.enemies)) return null;
      return raw as unknown as NetMessage;
    case 'upgrade_select':
      if (typeof raw.id !== 'string' || typeof raw.reqId !== 'string' || typeof raw.index !== 'number') return null;
      return raw as unknown as NetMessage;
    case 'levelup_refresh':
      if (typeof raw.id !== 'string' || typeof raw.reqId !== 'string') return null;
      return raw as unknown as NetMessage;
    case 'shop_buy':
      if (typeof raw.id !== 'string' || typeof raw.reqId !== 'string' || typeof raw.slot !== 'number') return null;
      return raw as unknown as NetMessage;
    case 'shop_refresh':
      if (typeof raw.id !== 'string' || typeof raw.reqId !== 'string') return null;
      return raw as unknown as NetMessage;
    case 'shop_lock':
      if (typeof raw.id !== 'string' || typeof raw.reqId !== 'string' || typeof raw.slot !== 'number') return null;
      return raw as unknown as NetMessage;
    case 'shop_ready':
      if (typeof raw.id !== 'string' || typeof raw.reqId !== 'string' || typeof raw.ready !== 'boolean') return null;
      return raw as unknown as NetMessage;
    case 'shop_merge':
      if (typeof raw.id !== 'string' || typeof raw.reqId !== 'string' || typeof raw.slot !== 'number') return null;
      return raw as unknown as NetMessage;
    case 'shop_sell':
      if (typeof raw.id !== 'string' || typeof raw.reqId !== 'string' || typeof raw.slot !== 'number') return null;
      return raw as unknown as NetMessage;
    case 'module_buy':
      if (typeof raw.id !== 'string' || typeof raw.reqId !== 'string' || typeof raw.slot !== 'number') return null;
      return raw as unknown as NetMessage;
    case 'module_refresh':
      if (typeof raw.id !== 'string' || typeof raw.reqId !== 'string') return null;
      return raw as unknown as NetMessage;
    case 'module_lock':
      if (typeof raw.id !== 'string' || typeof raw.reqId !== 'string' || typeof raw.slot !== 'number') return null;
      return raw as unknown as NetMessage;
    case 'module_equip':
      if (typeof raw.id !== 'string' || typeof raw.reqId !== 'string' || typeof raw.weaponIdx !== 'number' || typeof raw.inventoryIdx !== 'number') return null;
      return raw as unknown as NetMessage;
    case 'module_unequip':
      if (typeof raw.id !== 'string' || typeof raw.reqId !== 'string' || typeof raw.weaponIdx !== 'number' || typeof raw.slotIdx !== 'number') return null;
      return raw as unknown as NetMessage;
    case 'module_salvage':
      if (typeof raw.id !== 'string' || typeof raw.reqId !== 'string' || typeof raw.inventoryIdx !== 'number') return null;
      return raw as unknown as NetMessage;
    case 'active_skill':
      if (typeof raw.id !== 'string' || typeof raw.reqId !== 'string') return null;
      return raw as unknown as NetMessage;
    case 'ping':
    case 'pong':
      if (typeof raw.t !== 'number') return null;
      return raw as unknown as NetMessage;
    default:
      return null;
  }
}

/**
 * 基于 PeerJS（WebRTC 点对点）的免服务器联机管理器
 * - 房主权威模式（Host-Client）：房主电脑运行怪物/Boss/弹幕逻辑，队友发送移动输入并接收状态快照
 * - 最多支持 4 人（1 名房主 + 3 名队友）
 */
class CoopNetworkManager {
  public role: CoopRole = 'solo';
  public roomCode = '';
  public myId = 'host';
  public myName = '房主';
  public myCharacterId = 'tech_genius';
  public players: LobbyPlayer[] = [];
  public selectedGame = '英雄突围';
  public selectedDifficulty = 'baby';
  public matchSeed = 0;
  public busy = false;
  public rttMs = -1;
  public guestRtts = new Map<string, number>();

  private peer: Peer | null = null;
  private hostConn: DataConnection | null = null;
  private hostFastConn: DataConnection | null = null;
  private guestConns = new Map<string, DataConnection>();
  private guestFastConns = new Map<string, DataConnection>();
  private lastSeenAt = new Map<string, number>();
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private roomLocked = false;
  private inputSeq = 0;
  private lastInputSeq = new Map<string, number>();
  private activeTimer: ReturnType<typeof setTimeout> | null = null;
  private beforeUnloadBound = false;

  public onLobbyUpdate?: (players: LobbyPlayer[], selectedGame: string) => void;
  public onGameStart?: (selectedGame: string, players: LobbyPlayer[], difficulty?: string, matchSeed?: number) => void;
  public onMessage?: (msg: NetMessage, senderId?: string) => void;
  public onStatus?: (text: string) => void;
  public onError?: (err: string) => void;

  public get playerCount(): number {
    return Math.max(1, this.players.length);
  }

  public isConnected(): boolean {
    return this.role !== 'solo' && this.peer !== null;
  }

  public getMyPlayer(): LobbyPlayer | undefined {
    return this.players.find(p => p.id === this.myId);
  }

  public areAllPlayersReady(): boolean {
    return this.players.length > 0 && this.players.every(p => p.isReady);
  }

  public canStartGame(): boolean {
    return this.role === 'host' && this.areAllPlayersReady();
  }

  public setReady(isReady: boolean): void {
    if (this.role === 'host') {
      const host = this.players.find(p => p.isHost);
      if (!host) return;
      host.isReady = isReady;
      this.broadcastLobby();
      return;
    }
    if (this.role === 'guest' && this.hostConn?.open) {
      this.hostConn.send({ type: 'ready', id: this.myId, isReady } satisfies NetMessage);
    }
  }

  public toggleReady(): void {
    const me = this.getMyPlayer();
    if (!me) return;
    this.setReady(!me.isReady);
  }

  private ensureBeforeUnload(): void {
    if (this.beforeUnloadBound || typeof window === 'undefined') return;
    this.beforeUnloadBound = true;
    window.addEventListener('beforeunload', () => {
      if (this.role !== 'solo') this.disconnect(false);
    });
  }

  private clearActiveTimer(): void {
    if (this.activeTimer !== null) {
      clearTimeout(this.activeTimer);
      this.activeTimer = null;
    }
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private startHeartbeat(): void {
    if (this.heartbeatTimer !== null) return;
    this.heartbeatTimer = setInterval(() => {
      const now = Date.now();
      if (this.role === 'host') {
        for (const [guestId, conn] of Array.from(this.guestConns.entries())) {
          const last = this.lastSeenAt.get(guestId) ?? now;
          if (now - last > HEARTBEAT_TIMEOUT_MS) {
            this.guestConns.delete(guestId);
            this.guestRtts.delete(guestId);
            this.lastSeenAt.delete(guestId);
            this.players = this.players.filter(p => p.id !== guestId);
            this.lastInputSeq.delete(guestId);
            try { conn.close(); } catch { /* noop */ }
            this.broadcastLobby();
            this.onStatus?.('检测到队友连接超时，已移出房间');
            continue;
          }
          if (conn.open) {
            try { conn.send({ type: 'ping', t: now } satisfies NetMessage); } catch { /* noop */ }
          }
        }
      } else if (this.role === 'guest' && this.hostConn) {
        const last = this.lastSeenAt.get('host') ?? now;
        if (now - last > HEARTBEAT_TIMEOUT_MS) {
          this.disconnect(false);
          this.onError?.('与房主连接超时，请重试');
          return;
        }
        if (this.hostConn.open) {
          try { this.hostConn.send({ type: 'ping', t: now } satisfies NetMessage); } catch { /* noop */ }
        }
      }
    }, HEARTBEAT_INTERVAL_MS);
  }

  private acceptInput(guestId: string, msg: NetMessage): boolean {
    if (msg.type !== 'input') return true;
    const lastSeq = this.lastInputSeq.get(guestId) ?? -1;
    if (msg.seq <= lastSeq) return false;
    this.lastInputSeq.set(guestId, msg.seq);
    this.lastSeenAt.set(guestId, Date.now());
    return true;
  }

  private allocSeat(): number {
    const used = new Set(this.players.map(p => p.seat));
    for (let s = 2; s <= MAX_ROOM_PLAYERS; s++) {
      if (!used.has(s)) return s;
    }
    return MAX_ROOM_PLAYERS;
  }

  private sendAndClose(conn: DataConnection, code: NetRejectCode, message: string): void {
    try {
      if (conn.open) conn.send({ type: 'reject', code, message } satisfies NetMessage);
    } catch { /* noop */ }
    setTimeout(() => {
      try { conn.close(); } catch { /* noop */ }
    }, 150);
  }

  public async createRoom(preferredCode?: string, characterId = 'tech_genius', difficulty = 'baby'): Promise<string> {
    if (this.busy) {
      throw new Error('正在处理房间请求，请稍候');
    }
    this.ensureBeforeUnload();
    this.busy = true;
    this.myCharacterId = characterId;
    this.selectedDifficulty = difficulty;

    let attempt = 0;
    let code = preferredCode ? normalizeRoomCode(preferredCode) : generateRoomCode();

    try {
      while (attempt < MAX_CREATE_RETRIES) {
        attempt += 1;
        try {
          const finalCode = await this.createRoomOnce(code);
          return finalCode;
        } catch (err) {
          const mapped = mapPeerError(err);
          if (mapped.code === 'unavailable-id' && attempt < MAX_CREATE_RETRIES) {
            code = generateRoomCode();
            this.onStatus?.(`房间号被占用，正在重试 (${attempt}/${MAX_CREATE_RETRIES})…`);
            continue;
          }
          this.disconnect(false);
          this.onError?.(mapped.message);
          throw new Error(mapped.message);
        }
      }
      const msg = '房间号已被占用，请重试';
      this.disconnect(false);
      this.onError?.(msg);
      throw new Error(msg);
    } finally {
      this.busy = false;
    }
  }

  private createRoomOnce(code: string): Promise<string> {
    this.disconnect(false);
    this.role = 'host';
    this.roomCode = code;
    this.myId = 'host';
    this.myName = '房主';
    this.selectedGame = '英雄突围';
    this.roomLocked = false;
    this.players = [
      {
        id: 'host',
        name: '房主 (P1)',
        isHost: true,
        seat: 1,
        isReady: true,
        characterId: this.myCharacterId
      }
    ];

    return new Promise((resolve, reject) => {
      let settled = false;
      const peerId = `${ROOM_PREFIX}${code}`;
      const peer = new Peer(peerId, PEER_CONFIG);
      this.peer = peer;

      this.activeTimer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject({ type: 'timeout', message: '连接超时，请重试' });
      }, CONNECT_TIMEOUT_MS);

      peer.on('open', () => {
        if (settled) return;
        settled = true;
        this.clearActiveTimer();
        this.onStatus?.(`房间 ${code} 已创建，等待朋友加入…`);
        this.onLobbyUpdate?.(this.players, this.selectedGame);
        resolve(code);
      });

      peer.on('connection', (conn) => {
        const guestId = conn.peer;
        // 第二条不可靠、无序高速通道（专门传 state 快照与 input，彻底消除队头阻塞）
        if (conn.label === 'state') {
          const attachFast = () => {
            const prevFast = this.guestFastConns.get(guestId);
            if (prevFast && prevFast !== conn) {
              try { prevFast.close(); } catch { /* noop */ }
            }
            this.guestFastConns.set(guestId, conn);
          };
          conn.on('open', attachFast);
          conn.on('data', (raw) => {
            const msg = parseNetMessage(raw);
            if (!msg) return;
            if (msg.type === 'input') {
              if (!this.acceptInput(guestId, msg)) return;
              this.onMessage?.(msg, guestId);
            }
          });
          const dropFast = () => {
            if (this.guestFastConns.get(guestId) === conn) {
              this.guestFastConns.delete(guestId);
            }
          };
          conn.on('close', dropFast);
          conn.on('error', dropFast);
          if (conn.open) attachFast();
          return;
        }

        let joined = false;

        conn.on('open', () => {
          if (this.roomLocked) {
            this.sendAndClose(conn, 'ROOM_LOCKED', '游戏已经开始，无法加入');
            return;
          }
          if (this.guestConns.size >= MAX_ROOM_PLAYERS - 1 && !this.guestConns.has(guestId)) {
            this.sendAndClose(conn, 'ROOM_FULL', '房间人数已满');
            return;
          }
        });

        conn.on('data', (raw) => {
          const msg = parseNetMessage(raw);
          if (!msg) return;
          this.lastSeenAt.set(guestId, Date.now());
          if (msg.type === 'ping') {
            if (conn.open) {
              try { conn.send({ type: 'pong', t: msg.t } satisfies NetMessage); } catch { /* noop */ }
            }
            return;
          }
          if (msg.type === 'pong') {
            this.guestRtts.set(guestId, Math.max(0, Date.now() - msg.t));
            return;
          }

          if (msg.type === 'join') {
            if (msg.protocolVersion !== PROTOCOL_VERSION) {
              this.sendAndClose(conn, 'VERSION_MISMATCH', '游戏版本不兼容');
              return;
            }
            if (this.roomLocked) {
              this.sendAndClose(conn, 'ROOM_LOCKED', '游戏已经开始，无法加入');
              return;
            }
            if (this.guestConns.size >= MAX_ROOM_PLAYERS - 1 && !this.guestConns.has(guestId)) {
              this.sendAndClose(conn, 'ROOM_FULL', '房间人数已满');
              return;
            }
            if (!joined) {
              joined = true;
              const prev = this.guestConns.get(guestId);
              if (prev && prev !== conn) {
                try { prev.close(); } catch { /* noop */ }
              }
              this.guestConns.set(guestId, conn);
              this.lastInputSeq.delete(guestId);
              this.startHeartbeat();
              if (!this.players.some(p => p.id === guestId)) {
                const seat = this.allocSeat();
                const cleanName = typeof msg.name === 'string' ? msg.name.trim().slice(0, 12) : '';
                const displayName = cleanName ? `${cleanName} (P${seat})` : `队友 (P${seat})`;
                const characterId = typeof msg.characterId === 'string' && msg.characterId.trim()
                  ? msg.characterId.trim().slice(0, 32)
                  : 'tech_genius';
                this.players.push({
                  id: guestId,
                  name: displayName,
                  isHost: false,
                  seat,
                  isReady: false,
                  characterId
                });
              }
              this.broadcastLobby();
            }
            return;
          }

          if (!joined) return;

          if (msg.type === 'input') {
            if (!this.acceptInput(guestId, msg)) return;
            this.onMessage?.(msg, guestId);
            return;
          }

          if (msg.type === 'ready') {
            if (this.roomLocked) return;
            // 以连接对应的 guestId 为准，不信任客户端伪造的 msg.id
            const target = this.players.find(p => p.id === guestId);
            if (target) {
              target.isReady = Boolean(msg.isReady);
              this.broadcastLobby();
            }
            return;
          }

          this.onMessage?.(msg, guestId);
        });

        const removeGuest = () => {
          if (this.guestConns.get(guestId) === conn) {
            this.guestConns.delete(guestId);
          }
          const fastConn = this.guestFastConns.get(guestId);
          if (fastConn) {
            this.guestFastConns.delete(guestId);
            try { fastConn.close(); } catch { /* noop */ }
          }
          if (joined) {
            this.players = this.players.filter(p => p.id !== guestId);
            this.broadcastLobby();
          }
        };

        conn.on('close', removeGuest);
        conn.on('error', () => removeGuest());
      });

      peer.on('error', (err) => {
        if (!settled) {
          settled = true;
          this.clearActiveTimer();
          reject(err);
          return;
        }
        const mapped = mapPeerError(err);
        this.onError?.(mapped.message);
      });
    });
  }

  public async joinRoom(rawCode: string, playerName?: string, characterId = 'tech_genius'): Promise<void> {
    if (this.busy) {
      throw new Error('正在处理房间请求，请稍候');
    }
    const code = normalizeRoomCode(rawCode);
    if (!isValidRoomCode(code)) {
      const msg = '房间号格式不正确，请输入 4–8 位字母或数字';
      this.onError?.(msg);
      throw new Error(msg);
    }

    this.ensureBeforeUnload();
    this.busy = true;
    this.myCharacterId = characterId;
    try {
      await this.joinRoomOnce(code, playerName);
    } catch (err) {
      const mapped = mapPeerError(err);
      this.disconnect(false);
      this.onError?.(mapped.message);
      throw new Error(mapped.message);
    } finally {
      this.busy = false;
    }
  }

  private joinRoomOnce(code: string, playerName?: string): Promise<void> {
    this.disconnect(false);
    this.role = 'guest';
    this.roomCode = code;
    this.players = [];

    return new Promise((resolve, reject) => {
      let settled = false;
      let admitted = false;
      const peer = new Peer(PEER_CONFIG);
      this.peer = peer;

      const fail = (err: unknown) => {
        if (settled) return;
        settled = true;
        this.clearActiveTimer();
        reject(err);
      };

      this.activeTimer = setTimeout(() => {
        fail({ type: 'timeout', message: '连接超时，请重试' });
      }, CONNECT_TIMEOUT_MS);

      peer.on('open', (id) => {
        this.myId = id;
        this.myName = playerName?.trim() || '队友';
        this.onStatus?.(`正在连接房间 ${code}…`);
        const conn = peer.connect(`${ROOM_PREFIX}${code}`, { label: 'ctrl', reliable: true });
        this.hostConn = conn;

        // 第二条不可靠、无序高速通道（类似 UDP），用于高频 state 快照与移动 input，彻底消除 W6+ 队头阻塞
        const fastConn = peer.connect(`${ROOM_PREFIX}${code}`, { label: 'state', reliable: false });
        this.hostFastConn = fastConn;
        fastConn.on('data', (raw) => {
          if (isBinaryStatePacket(raw)) {
            const decoded = decodeStateBinary(raw);
            if (decoded) {
              this.lastSeenAt.set('host', Date.now());
              this.onMessage?.(decoded);
            }
            return;
          }
          const msg = parseNetMessage(raw);
          if (!msg) return;
          if (msg.type === 'state') {
            this.lastSeenAt.set('host', Date.now());
            this.onMessage?.(msg);
          }
        });
        fastConn.on('close', () => {
          if (this.hostFastConn === fastConn) this.hostFastConn = null;
        });
        fastConn.on('error', () => {
          if (this.hostFastConn === fastConn) this.hostFastConn = null;
        });

        conn.on('open', () => {
          conn.send({
            type: 'join',
            protocolVersion: PROTOCOL_VERSION,
            name: playerName?.trim() || undefined,
            characterId: this.myCharacterId
          } satisfies NetMessage);
        });

        conn.on('data', (raw) => {
          const msg = parseNetMessage(raw);
          if (!msg) return;
          this.lastSeenAt.set('host', Date.now());
          if (msg.type === 'ping') {
            if (conn.open) {
              try { conn.send({ type: 'pong', t: msg.t } satisfies NetMessage); } catch { /* noop */ }
            }
            return;
          }
          if (msg.type === 'pong') {
            this.rttMs = Math.max(0, Date.now() - msg.t);
            return;
          }

          if (msg.type === 'reject') {
            fail({ type: 'reject', message: msg.message });
            return;
          }

          if (msg.type === 'room_closed') {
            this.disconnect(false);
            this.onError?.(msg.reason || '房主已经离开');
            return;
          }

          if (msg.type === 'lobby') {
            this.players = msg.players;
            this.selectedGame = msg.selectedGame;
            if (typeof msg.difficulty === 'string') {
              this.selectedDifficulty = msg.difficulty;
            }
            if (!settled) {
              settled = true;
              admitted = true;
              this.clearActiveTimer();
              this.startHeartbeat();
              this.onStatus?.(`已加入房间 ${code}，请点击准备…`);
              resolve();
            }
            this.onLobbyUpdate?.(this.players, this.selectedGame);
            return;
          }

          if (msg.type === 'start') {
            this.players = msg.players;
            this.selectedGame = msg.selectedGame;
            if (typeof msg.difficulty === 'string') {
              this.selectedDifficulty = msg.difficulty;
            }
            if (typeof msg.matchSeed === 'number') {
              this.matchSeed = msg.matchSeed;
            }
            this.onGameStart?.(msg.selectedGame, msg.players, this.selectedDifficulty, this.matchSeed);
            return;
          }

          this.onMessage?.(msg);
        });

        conn.on('close', () => {
          if (!settled) {
            fail({ type: 'webrtc', message: '无法建立游戏连接' });
            return;
          }
          if (admitted && this.role === 'guest') {
            this.disconnect(false);
            this.onError?.('房主已经离开');
          }
        });

        conn.on('error', (err) => {
          if (!settled) {
            fail(err);
            return;
          }
          this.onError?.(mapPeerError(err).message);
        });
      });

      peer.on('error', (err) => {
        if (!settled) {
          fail(err);
          return;
        }
        const mapped = mapPeerError(err);
        this.disconnect(false);
        this.onError?.(mapped.message);
      });
    });
  }

  public broadcastLobby(): void {
    const msg: NetMessage = {
      type: 'lobby',
      protocolVersion: PROTOCOL_VERSION,
      players: this.players,
      selectedGame: this.selectedGame,
      difficulty: this.selectedDifficulty
    };
    this.broadcast(msg);
    this.onLobbyUpdate?.(this.players, this.selectedGame);
  }

  public startGame(difficulty?: string): boolean {
    if (this.role !== 'host') return false;
    if (!this.areAllPlayersReady()) return false;
    if (difficulty) this.selectedDifficulty = difficulty;
    this.roomLocked = true;
    this.matchSeed = Math.floor(Math.random() * 1_000_000_000);
    const msg: NetMessage = {
      type: 'start',
      protocolVersion: PROTOCOL_VERSION,
      selectedGame: this.selectedGame,
      difficulty: this.selectedDifficulty,
      matchSeed: this.matchSeed,
      playerCount: this.playerCount,
      players: this.players
    };
    this.broadcast(msg);
    this.onGameStart?.(this.selectedGame, this.players, this.selectedDifficulty, this.matchSeed);
    return true;
  }

  public broadcast(msg: NetMessage): void {
    if (this.role !== 'host') return;
    for (const conn of this.guestConns.values()) {
      if (conn.open) conn.send(msg);
    }
  }

  public sendTo(guestId: string, msg: NetMessage): void {
    if (this.role !== 'host') return;
    const conn = this.guestConns.get(guestId);
    if (conn?.open) conn.send(msg);
  }

  public sendStateTo(guestId: string, msg: NetStatePacket): void {
    if (this.role !== 'host') return;
    const fast = this.guestFastConns.get(guestId);
    if (fast?.open) {
      try {
        // W150+ binary fast-path: compress high-frequency playing state into compact ArrayBuffer (~1.5-4 KB)
        const canBinary = msg.hostMode === 'playing' && !msg.event && !msg.floats?.length && !msg.sfx?.length;
        if (canBinary) {
          fast.send(encodeStateBinary(msg));
        } else {
          fast.send(msg);
        }
        return;
      } catch { /* fallback below */ }
    }
    const conn = this.guestConns.get(guestId);
    if (conn?.open) conn.send(msg);
  }

  public canSendStateTo(guestId: string, maxBufferedBytes = 48 * 1024): boolean {
    if (this.role !== 'host') return false;
    const conn = this.guestFastConns.get(guestId) ?? this.guestConns.get(guestId);
    if (!conn?.open) return false;
    const dc = (conn as unknown as { dataChannel?: { bufferedAmount?: number } }).dataChannel;
    if (dc && typeof dc.bufferedAmount === 'number') {
      return dc.bufferedAmount <= maxBufferedBytes;
    }
    return true;
  }

  public sendInput(mx: number, my: number): void {
    if (this.role !== 'guest') return;
    const pkt: RemoteInputPacket = { type: 'input', id: this.myId, seq: ++this.inputSeq, mx, my };
    if (this.hostFastConn?.open) {
      try { this.hostFastConn.send(pkt); return; } catch { /* fallback below */ }
    }
    if (this.hostConn?.open) this.hostConn.send(pkt);
  }

  public sendAction(action: GuestActionMessage): boolean {
    if (this.role !== 'guest' || !this.hostConn?.open) {
      console.warn('[COOP] sendAction dropped:', action.type, { role: this.role, open: Boolean(this.hostConn?.open) });
      return false;
    }
    const pkt = { ...action, id: this.myId } as NetMessage;
    this.hostConn.send(pkt);
    return true;
  }

  public disconnect(notifyGuests = true): void {
    this.clearActiveTimer();
    this.stopHeartbeat();
    this.rttMs = -1;
    this.guestRtts.clear();
    this.lastSeenAt.clear();
    this.lastInputSeq.clear();
    this.inputSeq = 0;
    if (notifyGuests && this.role === 'host') {
      const closedMsg: NetMessage = { type: 'room_closed', reason: '房主已经离开' };
      for (const c of this.guestConns.values()) {
        try {
          if (c.open) c.send(closedMsg);
        } catch { /* noop */ }
      }
    }
    this.guestFastConns.forEach(c => { try { c.close(); } catch { /* noop */ } });
    this.guestFastConns.clear();
    this.guestConns.forEach(c => { try { c.close(); } catch { /* noop */ } });
    this.guestConns.clear();
    try { this.hostFastConn?.close(); } catch { /* noop */ }
    this.hostFastConn = null;
    try { this.hostConn?.close(); } catch { /* noop */ }
    this.hostConn = null;
    try { this.peer?.destroy(); } catch { /* noop */ }
    this.peer = null;
    this.role = 'solo';
    this.roomCode = '';
    this.roomLocked = false;
    this.players = [];
  }
}

export const coopNet = new CoopNetworkManager();
