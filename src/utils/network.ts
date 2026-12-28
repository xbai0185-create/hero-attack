import Peer, { type DataConnection } from 'peerjs';
import type { EnemyKind } from '../types/game';

export type CoopRole = 'solo' | 'host' | 'guest';

export interface LobbyPlayer {
  id: string;
  name: string;
  isHost: boolean;
}

export interface RemoteInputPacket {
  type: 'input';
  id: string;
  mx: number;
  my: number;
}

export interface NetSnapshotPlayer {
  id: string;
  name: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  downed: boolean;
  reviveProgress: number; // 0..1
  color: number;
}

export interface NetSnapshotEnemy {
  t: EnemyKind;
  bt?: 'mid' | 'final';
  x: number;
  y: number;
  r: number;
  hp: number;
  maxHp: number;
  phase?: 1 | 2;
  sh?: boolean;
  pz?: boolean;
  name?: string;
}

export interface NetSnapshotBullet {
  x: number;
  y: number;
  r: number;
  c?: number;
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

export interface NetStatePacket {
  type: 'state';
  wave: number;
  waveTime: number;
  gears: number;
  xp: number;
  nextXp: number;
  level: number;
  kills: number;
  players: NetSnapshotPlayer[];
  enemies: NetSnapshotEnemy[];
  eBullets: NetSnapshotBullet[];
  missiles: NetSnapshotMissile[];
  pylons: NetSnapshotPylon[];
  lasers: NetSnapshotLaser[];
  emps: NetSnapshotEmp[];
}

export type NetMessage =
  | { type: 'lobby'; players: LobbyPlayer[]; selectedGame: string }
  | { type: 'start'; selectedGame: string; playerCount: number; players: LobbyPlayer[] }
  | { type: 'gameover'; win: boolean; wave: number; level: number; kills: number; gears: number }
  | RemoteInputPacket
  | NetStatePacket;

const ROOM_PREFIX = 'hero-attack-v2-room-';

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
  public players: LobbyPlayer[] = [];
  public selectedGame = '英雄突围';

  private peer: Peer | null = null;
  private hostConn: DataConnection | null = null;
  private guestConns = new Map<string, DataConnection>();

  public onLobbyUpdate?: (players: LobbyPlayer[], selectedGame: string) => void;
  public onGameStart?: (selectedGame: string, players: LobbyPlayer[]) => void;
  public onMessage?: (msg: NetMessage) => void;
  public onStatus?: (text: string) => void;
  public onError?: (err: string) => void;

  public get playerCount(): number {
    return Math.max(1, this.players.length);
  }

  public isConnected(): boolean {
    return this.role !== 'solo' && this.peer !== null;
  }

  public createRoom(code: string): Promise<string> {
    this.disconnect();
    this.role = 'host';
    this.roomCode = code;
    this.myId = 'host';
    this.myName = '房主';
    this.selectedGame = '英雄突围';
    this.players = [{ id: 'host', name: '房主 (P1)', isHost: true }];

    return new Promise((resolve, reject) => {
      const peerId = `${ROOM_PREFIX}${code}`;
      const peer = new Peer(peerId);
      this.peer = peer;

      peer.on('open', () => {
        this.onStatus?.(`房间 ${code} 已创建，等待朋友加入…`);
        this.onLobbyUpdate?.(this.players, this.selectedGame);
        resolve(code);
      });

      peer.on('connection', (conn) => {
        if (this.guestConns.size >= 3) {
          conn.close();
          return;
        }
        const guestId = conn.peer;
        conn.on('open', () => {
          this.guestConns.set(guestId, conn);
          const idx = this.guestConns.size + 1;
          this.players.push({ id: guestId, name: `队友 (P${idx})`, isHost: false });
          this.broadcastLobby();
        });
        conn.on('data', (raw) => {
          this.onMessage?.(raw as NetMessage);
        });
        conn.on('close', () => {
          this.guestConns.delete(guestId);
          this.players = this.players.filter(p => p.id !== guestId);
          this.broadcastLobby();
        });
      });

      peer.on('error', (err) => {
        const msg = err?.message || String(err);
        this.onError?.(msg);
        reject(err);
      });
    });
  }

  public joinRoom(code: string): Promise<void> {
    this.disconnect();
    this.role = 'guest';
    this.roomCode = code;
    this.players = [];

    return new Promise((resolve, reject) => {
      const peer = new Peer();
      this.peer = peer;

      peer.on('open', (id) => {
        this.myId = id;
        this.myName = '队友';
        this.onStatus?.(`正在连接房间 ${code}…`);
        const conn = peer.connect(`${ROOM_PREFIX}${code}`, { reliable: true });
        this.hostConn = conn;

        conn.on('open', () => {
          this.onStatus?.(`已加入房间 ${code}，等待房主开始…`);
          resolve();
        });

        conn.on('data', (raw) => {
          const msg = raw as NetMessage;
          if (msg.type === 'lobby') {
            this.players = msg.players;
            this.selectedGame = msg.selectedGame;
            this.onLobbyUpdate?.(this.players, this.selectedGame);
          } else if (msg.type === 'start') {
            this.players = msg.players;
            this.selectedGame = msg.selectedGame;
            this.onGameStart?.(msg.selectedGame, msg.players);
          } else {
            this.onMessage?.(msg);
          }
        });

        conn.on('close', () => {
          this.onError?.('与房主断开连接');
        });

        conn.on('error', (err) => {
          this.onError?.(err?.message || '连接房间失败');
          reject(err);
        });
      });

      peer.on('error', (err) => {
        const msg = err?.message || String(err);
        this.onError?.(msg);
        reject(err);
      });
    });
  }

  public broadcastLobby(): void {
    const msg: NetMessage = { type: 'lobby', players: this.players, selectedGame: this.selectedGame };
    this.broadcast(msg);
    this.onLobbyUpdate?.(this.players, this.selectedGame);
  }

  public startGame(): void {
    if (this.role !== 'host') return;
    const msg: NetMessage = {
      type: 'start',
      selectedGame: this.selectedGame,
      playerCount: this.playerCount,
      players: this.players
    };
    this.broadcast(msg);
    this.onGameStart?.(this.selectedGame, this.players);
  }

  public broadcast(msg: NetMessage): void {
    if (this.role !== 'host') return;
    for (const conn of this.guestConns.values()) {
      if (conn.open) conn.send(msg);
    }
  }

  public sendInput(mx: number, my: number): void {
    if (this.role !== 'guest' || !this.hostConn?.open) return;
    const pkt: RemoteInputPacket = { type: 'input', id: this.myId, mx, my };
    this.hostConn.send(pkt);
  }

  public disconnect(): void {
    this.guestConns.forEach(c => { try { c.close(); } catch { /* noop */ } });
    this.guestConns.clear();
    try { this.hostConn?.close(); } catch { /* noop */ }
    this.hostConn = null;
    try { this.peer?.destroy(); } catch { /* noop */ }
    this.peer = null;
    this.role = 'solo';
    this.roomCode = '';
    this.players = [];
  }
}

export const coopNet = new CoopNetworkManager();
