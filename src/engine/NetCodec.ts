import type { EnemyKind, WeaponId } from '../types/game';
import type { NetStatePacket } from '../utils/network';

/**
 * Compact Binary Codec for real-time 'playing' snapshots at W150+.
 * Reduces per-snapshot payload from ~25-60 KB JSON to ~1.5-4 KB ArrayBuffer
 * with ZERO string-key serialization on Host and minimal GC on Guest.
 *
 * Magic header: 0x48 0x41 0x31 0x50 ("HA1P")
 */
const MAGIC0 = 0x48;
const MAGIC1 = 0x41;
const MAGIC2 = 0x31;
const MAGIC3 = 0x50;
const CODEC_VERSION = 2;

const ENEMY_KINDS: EnemyKind[] = ['chaser', 'dasher', 'tank', 'shooter', 'bomber', 'shielder', 'boss'];
const ENEMY_KIND_TO_ID = new Map<EnemyKind, number>(ENEMY_KINDS.map((k, i) => [k, i]));

export function isBinaryStatePacket(raw: unknown): raw is ArrayBuffer {
  if (raw instanceof ArrayBuffer) {
    if (raw.byteLength < 6) return false;
    const u8 = new Uint8Array(raw, 0, 4);
    return u8[0] === MAGIC0 && u8[1] === MAGIC1 && u8[2] === MAGIC2 && u8[3] === MAGIC3;
  }
  return false;
}

class BinaryWriter {
  private buf: ArrayBuffer;
  private dv: DataView;
  private u8: Uint8Array;
  private off = 0;

  constructor(initialSize = 16384) {
    this.buf = new ArrayBuffer(initialSize);
    this.dv = new DataView(this.buf);
    this.u8 = new Uint8Array(this.buf);
  }

  public reset(): void {
    this.off = 0;
  }

  private ensure(extra: number): void {
    const needed = this.off + extra;
    if (needed <= this.buf.byteLength) return;
    let newLen = this.buf.byteLength * 2;
    while (newLen < needed) newLen *= 2;
    const next = new ArrayBuffer(newLen);
    new Uint8Array(next).set(this.u8.subarray(0, this.off));
    this.buf = next;
    this.dv = new DataView(next);
    this.u8 = new Uint8Array(next);
  }

  public wU8(v: number): void { this.ensure(1); this.dv.setUint8(this.off, v & 0xff); this.off += 1; }
  public wU16(v: number): void { this.ensure(2); this.dv.setUint16(this.off, v & 0xffff, true); this.off += 2; }
  public wI16(v: number): void { this.ensure(2); this.dv.setInt16(this.off, Math.max(-32768, Math.min(32767, Math.round(v))), true); this.off += 2; }
  public wU32(v: number): void { this.ensure(4); this.dv.setUint32(this.off, v >>> 0, true); this.off += 4; }
  public wF32(v: number): void { this.ensure(4); this.dv.setFloat32(this.off, v, true); this.off += 4; }
  public wStr(s: string): void {
    const len = Math.min(120, s.length);
    this.wU8(len);
    for (let i = 0; i < len; i++) {
      this.wU16(s.charCodeAt(i));
    }
  }
  public toSlice(): ArrayBuffer {
    return this.buf.slice(0, this.off);
  }
}

class BinaryReader {
  private dv: DataView;
  private off = 0;

  constructor(buf: ArrayBuffer) {
    this.dv = new DataView(buf);
  }

  public rU8(): number { const v = this.dv.getUint8(this.off); this.off += 1; return v; }
  public rU16(): number { const v = this.dv.getUint16(this.off, true); this.off += 2; return v; }
  public rI16(): number { const v = this.dv.getInt16(this.off, true); this.off += 2; return v; }
  public rU32(): number { const v = this.dv.getUint32(this.off, true); this.off += 4; return v; }
  public rF32(): number { const v = this.dv.getFloat32(this.off, true); this.off += 4; return v; }
  public rStr(): string {
    const len = this.rU8();
    if (len === 0) return '';
    const chars = new Array<number>(len);
    for (let i = 0; i < len; i++) {
      chars[i] = this.rU16();
    }
    return String.fromCharCode(...chars);
  }
}

const sharedWriter = new BinaryWriter(16384);

export function encodeStateBinary(pkt: NetStatePacket): ArrayBuffer {
  const w = sharedWriter;
  w.reset();

  // Header
  w.wU8(MAGIC0); w.wU8(MAGIC1); w.wU8(MAGIC2); w.wU8(MAGIC3);
  w.wU8(CODEC_VERSION);

  // Meta
  w.wU32(pkt.seq ?? 0);
  w.wU16(pkt.wave);
  w.wF32(pkt.waveTime);
  w.wU16(pkt.enemyCount ?? pkt.enemies.length);
  w.wU32(pkt.gears);
  w.wU32(pkt.xp);
  w.wU32(pkt.nextXp);
  w.wU16(pkt.level);
  w.wU32(pkt.kills);

  // Players
  w.wU8(pkt.players.length);
  for (let i = 0; i < pkt.players.length; i++) {
    const p = pkt.players[i];
    w.wStr(p.id);
    w.wStr(p.name);
    w.wU8(p.seat ?? 1);
    w.wStr(p.characterId ?? 'tech_genius');
    w.wI16(p.x);
    w.wI16(p.y);
    const pFlags =
      ((p.facing ?? 1) < 0 ? 1 : 0) |
      (p.downed ? 2 : 0) |
      (p.scrapPow ? 4 : 0);
    w.wU8(pFlags);
    w.wU8(Math.min(255, Math.round((p.walkPhase ?? 0) * 10) & 0xff));
    w.wU8(Math.min(255, Math.round((p.hurtFlash ?? 0) * 100)));
    w.wU32(Math.max(0, Math.round(p.hp)));
    w.wU32(Math.max(1, Math.round(p.maxHp)));
    w.wU16(Math.max(0, Math.round(p.shield)));
    w.wU16(Math.max(0, Math.round(p.maxShield)));
    w.wU32(Math.max(0, Math.round(p.gears ?? 0)));
    w.wU32(Math.max(0, Math.round(p.kills ?? 0)));
    w.wU16(Math.max(0, Math.round(p.level ?? 1)));
    w.wU8(Math.min(100, Math.round((p.reviveProgress ?? 0) * 100)));
    w.wU8(Math.min(255, Math.round((p.activeCd ?? 0) * 10)));
    w.wU8(p.scrapCount ?? 0);
    w.wU8(p.bubbleCount ?? 0);
    w.wU32(p.color ?? 0xffffff);
    // v2: W500 extended HUD/skill sync fields
    const hFlags =
      (p.turretActive ? 1 : 0) |
      (p.barrierReady ? 2 : 0) |
      (p.activeBuff && p.activeBuff > 0 ? 4 : 0) |
      (p.hammerSlam && p.hammerSlam > 0 ? 8 : 0) |
      (p.barrierCd && p.barrierCd > 0 ? 16 : 0);
    w.wU8(hFlags);
    if (hFlags & 4) w.wU8(Math.min(255, Math.round((p.activeBuff ?? 0) * 10)));
    if (hFlags & 8) w.wU8(Math.min(255, Math.round((p.hammerSlam ?? 0) * 100)));
    if (hFlags & 16) w.wU8(Math.min(255, Math.round((p.barrierCd ?? 0) * 10)));
    w.wU16(Math.min(65535, Math.round(p.staticCharge ?? 0)));
    w.wU8(Math.min(255, p.popcornCount ?? 0));
    w.wU8(Math.min(255, p.starStacks ?? 0));
    w.wU8(Math.min(255, p.decoyCount ?? 0));

    const weapons = p.weapons ?? [];
    w.wU8(weapons.length);
    for (let j = 0; j < weapons.length; j++) {
      const wp = weapons[j];
      w.wStr(wp.defId);
      w.wU8(wp.tier);
      w.wI16(wp.x);
      w.wI16(wp.y);
      w.wI16(wp.angle * 1000);
      w.wU8(Math.min(255, Math.round(wp.kick * 100)));
    }
  }

  // Enemies
  w.wU16(pkt.enemies.length);
  for (let i = 0; i < pkt.enemies.length; i++) {
    const e = pkt.enemies[i];
    w.wU32(e.id ?? 0);
    const kindId = ENEMY_KIND_TO_ID.get(e.t) ?? 0;
    w.wU8(kindId);
    w.wI16(e.x);
    w.wI16(e.y);
    w.wI16(e.vx ?? 0);
    w.wI16(e.vy ?? 0);
    w.wU8(Math.min(255, Math.round(e.r)));
    w.wU32(Math.max(0, Math.round(e.hp)));
    w.wU32(Math.max(1, Math.round(e.maxHp)));
    const flags =
      (e.sh ? 1 : 0) |
      (e.pz ? 2 : 0) |
      (e.as ? 4 : 0) |
      (e.bt === 'final' ? 8 : 0) |
      (e.phase === 2 ? 16 : 0) |
      (e.fl && e.fl > 0 ? 32 : 0) |
      (e.sq && e.sq > 0.02 ? 64 : 0) |
      (e.sw && e.sw > 0 ? 128 : 0);
    w.wU8(flags);
    if (flags & 32) w.wU8(Math.min(255, Math.round((e.fl ?? 0) * 100)));
    if (flags & 64) w.wU8(Math.min(255, Math.round((e.sq ?? 0) * 100)));
    if (flags & 128) w.wU8(Math.min(255, Math.round((e.sw ?? 0) * 100)));
    w.wU8(e.fm !== undefined ? Math.min(255, Math.round(e.fm * 255)) : 0);
  }

  // Enemy Bullets
  w.wU16(pkt.eBullets.length);
  for (let i = 0; i < pkt.eBullets.length; i++) {
    const b = pkt.eBullets[i];
    w.wI16(b.x);
    w.wI16(b.y);
    w.wI16(b.vx ?? 0);
    w.wI16(b.vy ?? 0);
    w.wU8(Math.min(255, Math.round(b.r)));
    w.wU32(b.c ?? 0xff4757);
    w.wU8(b.sub ? 1 : 0);
  }

  // Player Bullets
  const pBullets = pkt.pBullets ?? [];
  w.wU16(pBullets.length);
  for (let i = 0; i < pBullets.length; i++) {
    const b = pBullets[i];
    w.wI16(b.x);
    w.wI16(b.y);
    w.wI16(b.vx ?? 0);
    w.wI16(b.vy ?? 0);
    w.wU8(Math.min(255, Math.round(b.r)));
    w.wU32(b.c ?? 0x38bdf8);
    w.wU8((b.cl ? 1 : 0) | (b.ov ? 2 : 0));
  }

  // Pickups
  const pickups = pkt.pickups ?? [];
  w.wU16(pickups.length);
  for (let i = 0; i < pickups.length; i++) {
    const pk = pickups[i];
    w.wI16(pk.x);
    w.wI16(pk.y);
    w.wU8(pk.k === 'heal' ? 1 : 0);
  }

  // Rings
  const rings = pkt.rings ?? [];
  w.wU8(Math.min(255, rings.length));
  for (let i = 0; i < Math.min(255, rings.length); i++) {
    const r = rings[i];
    w.wI16(r.x);
    w.wI16(r.y);
    w.wU16(Math.max(0, Math.round(r.r)));
    w.wU8(Math.min(255, Math.round(r.lw * 10)));
    w.wU32(r.c);
    w.wU8(Math.min(255, Math.round(r.a * 255)));
  }

  // Beams
  const beams = pkt.beams ?? [];
  w.wU8(Math.min(255, beams.length));
  for (let i = 0; i < Math.min(255, beams.length); i++) {
    const b = beams[i];
    w.wI16(b.x1);
    w.wI16(b.y1);
    w.wI16(b.x2);
    w.wI16(b.y2);
    w.wU8(Math.min(255, Math.round(b.w)));
    w.wU32(b.c);
    w.wU8(Math.min(255, Math.round(b.a * 255)));
  }

  // Slashes
  const slashes = pkt.slashes ?? [];
  w.wU8(Math.min(255, slashes.length));
  for (let i = 0; i < Math.min(255, slashes.length); i++) {
    const s = slashes[i];
    w.wI16(s.x);
    w.wI16(s.y);
    w.wI16(s.ang * 1000);
    w.wU16(Math.max(0, Math.round(s.rng)));
    w.wU32(s.c);
    w.wU8(Math.min(255, Math.round(s.a * 255)));
  }

  // Lightning bolts
  const bolts = pkt.bolts ?? [];
  w.wU8(Math.min(255, bolts.length));
  for (let i = 0; i < Math.min(255, bolts.length); i++) {
    const l = bolts[i];
    w.wI16(l.x1);
    w.wI16(l.y1);
    w.wI16(l.x2);
    w.wI16(l.y2);
    w.wU8(Math.min(255, Math.round(l.a * 255)));
  }

  // Turrets
  const turrets = pkt.turrets ?? [];
  w.wU8(Math.min(255, turrets.length));
  for (let i = 0; i < Math.min(255, turrets.length); i++) {
    const t = turrets[i];
    w.wI16(t.x); w.wI16(t.y);
    w.wI16(t.a * 1000);
    w.wU8(Math.min(255, Math.round(t.r * 255)));
  }

  // Decoys
  const decoys = pkt.decoys ?? [];
  w.wU8(Math.min(255, decoys.length));
  for (let i = 0; i < Math.min(255, decoys.length); i++) {
    w.wI16(decoys[i].x); w.wI16(decoys[i].y);
  }

  // Black holes
  const bhs = pkt.blackHoles ?? [];
  w.wU8(Math.min(255, bhs.length));
  for (let i = 0; i < Math.min(255, bhs.length); i++) {
    const bh = bhs[i];
    w.wI16(bh.x); w.wI16(bh.y);
    w.wU16(bh.r);
    w.wU8(Math.min(255, Math.round(bh.p * 255)));
    w.wU8(bh.an ? 1 : 0);
  }

  // Frost trails
  const trails = pkt.frostTrails ?? [];
  w.wU8(Math.min(255, trails.length));
  for (let i = 0; i < Math.min(255, trails.length); i++) {
    const tr = trails[i];
    w.wI16(tr.x); w.wI16(tr.y);
    w.wU16(tr.r);
    w.wU8(Math.min(255, Math.round(tr.a * 255)));
  }

  // Orbitals
  const orbitals = pkt.orbitals ?? [];
  w.wU8(Math.min(255, orbitals.length));
  for (let i = 0; i < Math.min(255, orbitals.length); i++) {
    const os = orbitals[i];
    w.wI16(os.x); w.wI16(os.y);
    w.wU16(os.r);
    w.wU8(Math.min(255, Math.round(os.p * 255)));
  }

  // Golden popcorns
  const popcorns = pkt.popcorns ?? [];
  w.wU8(Math.min(255, popcorns.length));
  for (let i = 0; i < Math.min(255, popcorns.length); i++) {
    w.wI16(popcorns[i].x); w.wI16(popcorns[i].y);
  }

  // Beacons
  const beacons = pkt.beacons ?? [];
  w.wU8(Math.min(255, beacons.length));
  for (let i = 0; i < Math.min(255, beacons.length); i++) {
    w.wI16(beacons[i].x); w.wI16(beacons[i].y);
    w.wU8(beacons[i].fl ? 1 : 0);
  }

  // Boss Hazards: missiles, pylons, lasers, emps
  w.wU8(Math.min(255, pkt.missiles.length));
  for (let i = 0; i < Math.min(255, pkt.missiles.length); i++) {
    const m = pkt.missiles[i];
    w.wI16(m.x); w.wI16(m.y); w.wU16(m.r); w.wU8(Math.min(255, Math.round(m.p * 255)));
  }
  w.wU8(Math.min(255, pkt.pylons.length));
  for (let i = 0; i < Math.min(255, pkt.pylons.length); i++) {
    const py = pkt.pylons[i];
    w.wI16(py.x); w.wI16(py.y); w.wU16(py.r);
    w.wU32(py.hp); w.wU32(py.maxHp);
    w.wI16(py.ox); w.wI16(py.oy); w.wU8(py.fl ? 1 : 0);
  }
  w.wU8(Math.min(255, pkt.lasers.length));
  for (let i = 0; i < Math.min(255, pkt.lasers.length); i++) {
    const l = pkt.lasers[i];
    w.wI16(l.x); w.wI16(l.y);
    w.wF32(l.a); w.wU16(l.len); w.wU16(l.w);
    w.wU8(l.cnt); w.wU8(l.fire ? 1 : 0);
  }
  w.wU8(Math.min(255, pkt.emps.length));
  for (let i = 0; i < Math.min(255, pkt.emps.length); i++) {
    const emp = pkt.emps[i];
    w.wI16(emp.x); w.wI16(emp.y);
    w.wU16(emp.r); w.wU16(emp.maxR);
  }

  return w.toSlice();
}

export function decodeStateBinary(buf: ArrayBuffer): NetStatePacket | null {
  if (!isBinaryStatePacket(buf)) return null;
  const r = new BinaryReader(buf);
  r.rU8(); r.rU8(); r.rU8(); r.rU8();
  const ver = r.rU8();
  if (ver !== CODEC_VERSION) return null;

  const seq = r.rU32();
  const wave = r.rU16();
  const waveTime = r.rF32();
  const enemyCount = r.rU16();
  const gears = r.rU32();
  const xp = r.rU32();
  const nextXp = r.rU32();
  const level = r.rU16();
  const kills = r.rU32();

  const pCount = r.rU8();
  const players = new Array(pCount);
  for (let i = 0; i < pCount; i++) {
    const id = r.rStr();
    const name = r.rStr();
    const seat = r.rU8();
    const characterId = r.rStr();
    const x = r.rI16();
    const y = r.rI16();
    const pFlags = r.rU8();
    const walkPhase = r.rU8() / 10;
    const hurtFlash = r.rU8() / 100;
    const hp = r.rU32();
    const maxHp = r.rU32();
    const shield = r.rU16();
    const maxShield = r.rU16();
    const pGears = r.rU32();
    const pKills = r.rU32();
    const pLevel = r.rU16();
    const reviveProgress = r.rU8() / 100;
    const activeCd = r.rU8() / 10;
    const scrapCount = r.rU8();
    const bubbleCount = r.rU8();
    const color = r.rU32();
    // v2: W500 extended HUD/skill sync fields
    const hFlags = r.rU8();
    const turretActive = (hFlags & 1) !== 0;
    const barrierReady = (hFlags & 2) !== 0;
    const activeBuff = (hFlags & 4) !== 0 ? r.rU8() / 10 : undefined;
    const hammerSlam = (hFlags & 8) !== 0 ? r.rU8() / 100 : undefined;
    const barrierCd = (hFlags & 16) !== 0 ? r.rU8() / 10 : undefined;
    const staticCharge = r.rU16();
    const popcornCount = r.rU8();
    const starStacks = r.rU8();
    const decoyCount = r.rU8();
    const wCount = r.rU8();
    const weapons = new Array(wCount);
    for (let j = 0; j < wCount; j++) {
      weapons[j] = {
        defId: r.rStr(),
        tier: r.rU8(),
        x: r.rI16(),
        y: r.rI16(),
        angle: r.rI16() / 1000,
        kick: r.rU8() / 100
      };
    }
    players[i] = {
      id,
      name,
      seat,
      characterId,
      x,
      y,
      facing: (pFlags & 1) ? -1 : 1,
      walkPhase,
      hurtFlash,
      hp,
      maxHp,
      shield,
      maxShield,
      gears: pGears,
      kills: pKills,
      level: pLevel,
      downed: Boolean(pFlags & 2),
      reviveProgress,
      activeCd,
      scrapCount,
      bubbleCount,
      color,
      activeBuff,
      hammerSlam,
      staticCharge,
      turretActive,
      barrierReady,
      barrierCd,
      popcornCount,
      starStacks,
      decoyCount,
      weapons
    };
  }

  const eCount = r.rU16();
  const enemies = new Array(eCount);
  for (let i = 0; i < eCount; i++) {
    const id = r.rU32();
    const kindId = r.rU8();
    const t = ENEMY_KINDS[kindId] ?? 'chaser';
    const x = r.rI16();
    const y = r.rI16();
    const vx = r.rI16();
    const vy = r.rI16();
    const rad = r.rU8();
    const hp = r.rU32();
    const maxHp = r.rU32();
    const flags = r.rU8();
    const fl = (flags & 32) ? r.rU8() / 100 : undefined;
    const sq = (flags & 64) ? r.rU8() / 100 : undefined;
    const sw = (flags & 128) ? r.rU8() / 100 : undefined;
    const fmRaw = r.rU8();
    enemies[i] = {
      id,
      t,
      bt: (flags & 8) ? 'final' : 'mid',
      x,
      y,
      vx: vx || undefined,
      vy: vy || undefined,
      r: rad,
      hp,
      maxHp,
      phase: (flags & 16) ? 2 : 1,
      sh: Boolean(flags & 1) || undefined,
      pz: Boolean(flags & 2) || undefined,
      as: Boolean(flags & 4) || undefined,
      fl,
      sq,
      sw,
      fm: fmRaw > 0 ? fmRaw / 255 : undefined
    };
  }

  const ebCount = r.rU16();
  const eBullets = new Array(ebCount);
  for (let i = 0; i < ebCount; i++) {
    eBullets[i] = {
      x: r.rI16(),
      y: r.rI16(),
      vx: r.rI16() || undefined,
      vy: r.rI16() || undefined,
      r: r.rU8(),
      c: r.rU32(),
      sub: r.rU8() === 1 || undefined
    };
  }

  const pbCount = r.rU16();
  const pBullets = new Array(pbCount);
  for (let i = 0; i < pbCount; i++) {
    const x = r.rI16();
    const y = r.rI16();
    const vx = r.rI16() || undefined;
    const vy = r.rI16() || undefined;
    const rad = r.rU8();
    const c = r.rU32();
    const flags = r.rU8();
    pBullets[i] = {
      x,
      y,
      vx,
      vy,
      r: rad,
      c,
      k: 'repulsor' as WeaponId,
      cl: Boolean(flags & 1) || undefined,
      ov: Boolean(flags & 2) || undefined
    };
  }

  const pkCount = r.rU16();
  const pickups = new Array(pkCount);
  for (let i = 0; i < pkCount; i++) {
    pickups[i] = {
      x: r.rI16(),
      y: r.rI16(),
      k: r.rU8() === 1 ? 'heal' : 'gear'
    };
  }

  const rCount = r.rU8();
  const rings = new Array(rCount);
  for (let i = 0; i < rCount; i++) {
    rings[i] = {
      x: r.rI16(),
      y: r.rI16(),
      r: r.rU16(),
      lw: r.rU8() / 10,
      c: r.rU32(),
      a: r.rU8() / 255
    };
  }

  const bmCount = r.rU8();
  const beams = new Array(bmCount);
  for (let i = 0; i < bmCount; i++) {
    beams[i] = {
      x1: r.rI16(), y1: r.rI16(),
      x2: r.rI16(), y2: r.rI16(),
      w: r.rU8(), c: r.rU32(), a: r.rU8() / 255
    };
  }

  const slCount = r.rU8();
  const slashes = new Array(slCount);
  for (let i = 0; i < slCount; i++) {
    slashes[i] = {
      x: r.rI16(), y: r.rI16(),
      ang: r.rI16() / 1000, rng: r.rU16(),
      c: r.rU32(), a: r.rU8() / 255
    };
  }

  const blCount = r.rU8();
  const bolts = new Array(blCount);
  for (let i = 0; i < blCount; i++) {
    bolts[i] = {
      x1: r.rI16(), y1: r.rI16(),
      x2: r.rI16(), y2: r.rI16(),
      a: r.rU8() / 255
    };
  }

  const trCount = r.rU8();
  const turrets = new Array(trCount);
  for (let i = 0; i < trCount; i++) {
    turrets[i] = { x: r.rI16(), y: r.rI16(), a: r.rI16() / 1000, r: r.rU8() / 255 };
  }

  const dcCount = r.rU8();
  const decoys = new Array(dcCount);
  for (let i = 0; i < dcCount; i++) {
    decoys[i] = { x: r.rI16(), y: r.rI16() };
  }

  const bhCount = r.rU8();
  const blackHoles = new Array(bhCount);
  for (let i = 0; i < bhCount; i++) {
    blackHoles[i] = { x: r.rI16(), y: r.rI16(), r: r.rU16(), p: r.rU8() / 255, an: r.rU8() === 1 || undefined };
  }

  const ftCount = r.rU8();
  const frostTrails = new Array(ftCount);
  for (let i = 0; i < ftCount; i++) {
    frostTrails[i] = { x: r.rI16(), y: r.rI16(), r: r.rU16(), a: r.rU8() / 255 };
  }

  const osCount = r.rU8();
  const orbitals = new Array(osCount);
  for (let i = 0; i < osCount; i++) {
    orbitals[i] = { x: r.rI16(), y: r.rI16(), r: r.rU16(), p: r.rU8() / 255 };
  }

  const pcCount = r.rU8();
  const popcorns = new Array(pcCount);
  for (let i = 0; i < pcCount; i++) {
    popcorns[i] = { x: r.rI16(), y: r.rI16() };
  }

  const bcCount = r.rU8();
  const beacons = new Array(bcCount);
  for (let i = 0; i < bcCount; i++) {
    beacons[i] = { x: r.rI16(), y: r.rI16(), fl: r.rU8() === 1 || undefined };
  }

  const mCount = r.rU8();
  const missiles = new Array(mCount);
  for (let i = 0; i < mCount; i++) {
    missiles[i] = { x: r.rI16(), y: r.rI16(), r: r.rU16(), p: r.rU8() / 255 };
  }

  const pyCount = r.rU8();
  const pylons = new Array(pyCount);
  for (let i = 0; i < pyCount; i++) {
    pylons[i] = {
      x: r.rI16(), y: r.rI16(), r: r.rU16(),
      hp: r.rU32(), maxHp: r.rU32(),
      ox: r.rI16(), oy: r.rI16(), fl: r.rU8() === 1 || undefined
    };
  }

  const lCount = r.rU8();
  const lasers = new Array(lCount);
  for (let i = 0; i < lCount; i++) {
    lasers[i] = {
      x: r.rI16(), y: r.rI16(),
      a: r.rF32(), len: r.rU16(), w: r.rU16(),
      cnt: r.rU8(), fire: r.rU8() === 1
    };
  }

  const empCount = r.rU8();
  const emps = new Array(empCount);
  for (let i = 0; i < empCount; i++) {
    emps[i] = { x: r.rI16(), y: r.rI16(), r: r.rU16(), maxR: r.rU16() };
  }

  return {
    type: 'state',
    seq,
    hostMode: 'playing',
    wave,
    waveTime,
    enemyCount,
    gears,
    xp,
    nextXp,
    level,
    kills,
    players,
    enemies,
    eBullets,
    pBullets,
    pickups,
    beacons: bcCount > 0 ? beacons : undefined,
    turrets: trCount > 0 ? turrets : undefined,
    decoys: dcCount > 0 ? decoys : undefined,
    blackHoles: bhCount > 0 ? blackHoles : undefined,
    frostTrails: ftCount > 0 ? frostTrails : undefined,
    orbitals: osCount > 0 ? orbitals : undefined,
    popcorns: pcCount > 0 ? popcorns : undefined,
    rings: rCount > 0 ? rings : undefined,
    beams: bmCount > 0 ? beams : undefined,
    slashes: slCount > 0 ? slashes : undefined,
    bolts: blCount > 0 ? bolts : undefined,
    missiles,
    pylons,
    lasers,
    emps
  };
}
