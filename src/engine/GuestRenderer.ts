import * as Phaser from 'phaser';
import type { EnemyKind, WeaponId, WeaponTier } from '../types/game';
import { BAKED_TEX } from '../utils/bakedTextures';
import { PHASE1_CONFIG, UI_THEME } from '../utils/constants';
import { HERO_PASSIVE_CONFIG } from '../utils/heroes';
import type { SpritePool } from '../utils/spritePool';
import type { NetStatePacket } from '../utils/network';
import type { WeaponSystem } from '../objects/WeaponSystem';
import { Enemy } from '../objects/Enemy';

interface GuestEnemySlot {
  id: number;
  type: EnemyKind;
  x: number;
  y: number;
  r: number;
  hp: number;
  maxHp: number;
  wobble: number;
  flash: number;
  squash: number;
  spawnWarn: number;
  auraShielded: boolean;
  fuseProgress: number;
  bossObj?: Enemy;
}

/**
 * High-performance Guest Renderer for W150+ multiplayer.
 *
 * Key wins over the legacy guest path:
 * 1. Numeric `Map<number, GuestEnemySlot>` instead of `Map<string, Enemy>` (zero `String(id)` GC churn)
 * 2. Lightweight plain render structs for all regular enemies (only Bosses allocate an `Enemy` instance)
 * 3. WebGL Sprite-batched rendering for enemies, hit-flashes, health bars, enemy bullets, player bullets,
 *    pickups, rings, frost trails, popcorns, decoys, turret bases, and shielder auras (< 6 draw calls total)
 * 4. Smooth dead-reckoning + exponential interpolation locked to display refresh rate even at 12.5-15Hz sync
 */
export class GuestRenderer {
  private readonly enemyCache = new Map<number, GuestEnemySlot>();
  private readonly seenIds = new Set<number>();

  public clear(): void {
    this.enemyCache.clear();
    this.seenIds.clear();
  }

  public render(
    g: Phaser.GameObjects.Graphics,
    entityPool: SpritePool,
    fxPool: SpritePool,
    gs: NetStatePacket,
    stateRecvTimeMs: number,
    dt: number,
    animT: number,
    viewX: number,
    viewY: number,
    viewW: number,
    viewH: number,
    myId: string,
    localX: number,
    localY: number,
    guestWeaponDrawSys: WeaponSystem,
    emptyHitSet: Set<object>,
    callbacks: {
      drawBeacon: (g: Phaser.GameObjects.Graphics, x: number, y: number, fl: boolean) => void;
      drawBossPylon: (g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, hp: number, maxHp: number, ox: number, oy: number, fl: boolean) => void;
      drawBossMissile: (g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, p: number) => void;
      drawBossLaser: (g: Phaser.GameObjects.Graphics, x: number, y: number, a: number, len: number, w: number, cnt: number, fire: boolean) => void;
      drawBossEmp: (g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, maxR: number) => void;
      drawBomberFuse: (g: Phaser.GameObjects.Graphics, x: number, y: number, fm: number) => void;
      drawCoopAvatar: (
        g: Phaser.GameObjects.Graphics,
        id: string,
        seat: number,
        cid: string,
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
        reviveProgress: number,
        dupHero: boolean
      ) => void;
    }
  ): void {
    const vLeft = viewX;
    const vRight = viewX + viewW;
    const vTop = viewY;
    const vBottom = viewY + viewH;

    const exDt = stateRecvTimeMs > 0
      ? Math.min(0.14, Math.max(0, (performance.now() - stateRecvTimeMs) / 1000))
      : 0;
    const lerpAlpha = Math.min(1, 1 - Math.exp(-15 * dt));

    // 1. Beacons & Pickups (Sprite-batched)
    if (gs.beacons) {
      for (let i = 0; i < gs.beacons.length; i++) {
        const b = gs.beacons[i];
        callbacks.drawBeacon(g, b.x, b.y, Boolean(b.fl));
      }
    }
    if (gs.pickups) {
      for (let i = 0; i < gs.pickups.length; i++) {
        const pk = gs.pickups[i];
        if (pk.x < vLeft - 40 || pk.x > vRight + 40 || pk.y < vTop - 40 || pk.y > vBottom + 40) continue;
        const bob = Math.sin(animT * 6 + pk.x) * 2.5;
        const texKey = pk.k === 'heal' ? BAKED_TEX.pickupHeal : BAKED_TEX.pickupGear;
        entityPool.draw(texKey, pk.x - viewX, pk.y + bob - viewY, 0.5, 0.5, 1, 0xffffff, 0);
      }
    }

    // 2. Ground Frost Trails (Sprite-batched)
    if (gs.frostTrails && gs.frostTrails.length > 0) {
      for (let i = 0; i < gs.frostTrails.length; i++) {
        const tr = gs.frostTrails[i];
        if (tr.x < vLeft - tr.r - 12 || tr.x > vRight + tr.r + 12 || tr.y < vTop - tr.r - 12 || tr.y > vBottom + tr.r + 12) continue;
        const s = tr.r / 54;
        entityPool.draw(BAKED_TEX.frostDisc, tr.x - viewX, tr.y - viewY, s, s, tr.a, 0xffffff, 0);
      }
    }

    // 3. Boss Hazards
    for (let i = 0; i < gs.pylons.length; i++) {
      const py = gs.pylons[i];
      callbacks.drawBossPylon(g, py.x, py.y, py.r, py.hp, py.maxHp, py.ox, py.oy, Boolean(py.fl));
    }
    for (let i = 0; i < gs.missiles.length; i++) {
      const m = gs.missiles[i];
      callbacks.drawBossMissile(g, m.x, m.y, m.r, m.p);
    }
    for (let i = 0; i < gs.lasers.length; i++) {
      const l = gs.lasers[i];
      callbacks.drawBossLaser(g, l.x, l.y, l.a, l.len, l.w, l.cnt, l.fire);
    }
    for (let i = 0; i < gs.emps.length; i++) {
      const emp = gs.emps[i];
      callbacks.drawBossEmp(g, emp.x, emp.y, emp.r, emp.maxR);
    }

    // 4. Enemies (Numeric Map + Sprite-batched bodies, flashes, auras & health bars)
    const seen = this.seenIds;
    seen.clear();
    const enemies = gs.enemies;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      const isBoss = e.t === 'boss';
      const id = e.id !== undefined && e.id > 0 ? e.id : (isBoss ? (e.bt === 'final' ? -2 : -1) : -(1000 + i));
      seen.add(id);

      const targetX = e.x + (e.vx ?? 0) * exDt * 0.55;
      const targetY = e.y + (e.vy ?? 0) * exDt * 0.55;

      let slot = this.enemyCache.get(id);
      if (!slot) {
        slot = {
          id,
          type: e.t,
          x: targetX,
          y: targetY,
          r: e.r,
          hp: e.hp,
          maxHp: Math.max(1, e.maxHp),
          wobble: (id & 63) * 0.1,
          flash: e.fl ?? 0,
          squash: e.sq ?? 0,
          spawnWarn: Math.max(0, (e.sw ?? 0) - exDt),
          auraShielded: Boolean(e.as),
          fuseProgress: e.fm ?? 0,
          bossObj: isBoss ? new Enemy('boss', targetX, targetY, gs.wave, 1, { bossTier: e.bt ?? 'mid' }) : undefined
        };
        this.enemyCache.set(id, slot);
      } else {
        const dx = targetX - slot.x;
        const dy = targetY - slot.y;
        if (dx * dx + dy * dy > 42000) {
          slot.x = targetX;
          slot.y = targetY;
        } else {
          slot.x += dx * lerpAlpha;
          slot.y += dy * lerpAlpha;
        }
        slot.r = e.r;
        slot.hp = e.hp;
        slot.maxHp = Math.max(1, e.maxHp);
        slot.flash = e.fl ?? 0;
        slot.squash = e.sq ?? 0;
        slot.spawnWarn = Math.max(0, (e.sw ?? 0) - exDt);
        slot.auraShielded = Boolean(e.as);
        slot.fuseProgress = e.fm ?? 0;
        slot.wobble += dt * 7;
      }

      if (isBoss && slot.bossObj) {
        slot.bossObj.x = slot.x;
        slot.bossObj.y = slot.y;
        slot.bossObj.hp = slot.hp;
        slot.bossObj.maxHp = slot.maxHp;
        slot.bossObj.flash = slot.flash;
        slot.bossObj.squash = slot.squash;
        slot.bossObj.wobble = slot.wobble;
        slot.bossObj.phase = e.phase ?? 1;
        slot.bossObj.shielded = Boolean(e.sh);
        slot.bossObj.paralyzeTimer = e.pz ? 1 : 0;
        slot.bossObj.draw(g, animT);
      } else {
        const margin = e.t === 'shielder' ? PHASE1_CONFIG.shielder.auraRadius + 24 : 80;
        if (!(e.t === 'bomber' && slot.fuseProgress > 0)) {
          if (slot.x < vLeft - margin || slot.x > vRight + margin || slot.y < vTop - margin || slot.y > vBottom + margin) {
            continue;
          }
        }
        if (slot.spawnWarn > 0) {
          const sx = slot.x - viewX;
          const sy = slot.y - viewY;
          const scale = Math.max(0.2, slot.r / 26);
          fxPool.draw(BAKED_TEX.ringHalo, sx, sy, scale, scale, 0.75, 0xff4757, 0);
        } else {
          const wob = Math.sin(slot.wobble) * 2.2;
          const sx = (1 + slot.squash * 0.4) * 0.5;
          const sy = (1 - slot.squash * 0.32) * 0.5;
          const screenX = slot.x - viewX;
          const screenY = slot.y + wob - viewY;
          const texKey = BAKED_TEX.enemy[slot.type as Exclude<EnemyKind, 'boss'>] ?? BAKED_TEX.enemy.chaser;

          if (slot.type === 'shielder') {
            const auraS = (PHASE1_CONFIG.shielder.auraRadius / 52) * (0.98 + Math.sin(animT * 5) * 0.03);
            entityPool.draw(BAKED_TEX.shieldAura, screenX, slot.y - viewY, auraS, auraS, 0.42, 0x38bdf8, 0);
          }
          if (slot.auraShielded) {
            const s = (slot.r + 6) / 52;
            entityPool.draw(BAKED_TEX.shieldAura, screenX, slot.y - viewY, s, s, 0.7, 0x7dd3fc, 0);
          }

          entityPool.draw(texKey, screenX, screenY, sx, sy, 1, 0xffffff, 0);
          if (slot.flash > 0.02) {
            entityPool.drawFlash(texKey, screenX, screenY, sx, sy, 0xffffff, Math.min(0.85, slot.flash * 7.5), 0);
          }
        }
        if (slot.type === 'bomber' && slot.fuseProgress > 0) {
          callbacks.drawBomberFuse(g, slot.x, slot.y, slot.fuseProgress);
        }
      }

      // Batched health bar via SpritePool (zero Graphics fillRect!)
      if (slot.spawnWarn <= 0 && slot.maxHp > 0 && (isBoss || slot.hp < slot.maxHp)) {
        const bw = isBoss ? Math.max(76, slot.r * 1.9) : Math.max(26, slot.r * 1.4);
        const bh = isBoss ? 8 : 4;
        const bx = slot.x - viewX - bw * 0.5;
        const by = slot.y - viewY - slot.r - (isBoss ? 18 : 10);
        fxPool.drawHealthBar(bx, by, bw, bh, slot.hp / slot.maxHp, isBoss ? UI_THEME.accentRed : UI_THEME.accentOrange);
      }
    }
    if (this.enemyCache.size > seen.size) {
      for (const k of this.enemyCache.keys()) {
        if (!seen.has(k)) this.enemyCache.delete(k);
      }
    }

    // 5. Rings (Sprite-batched halo!)
    if (gs.rings) {
      for (let i = 0; i < gs.rings.length; i++) {
        const ring = gs.rings[i];
        if (ring.x < vLeft - ring.r - 12 || ring.x > vRight + ring.r + 12 || ring.y < vTop - ring.r - 12 || ring.y > vBottom + ring.r + 12) continue;
        const s = ring.r / 52;
        fxPool.draw(BAKED_TEX.ringHalo, ring.x - viewX, ring.y - viewY, s, s, ring.a, ring.c, 0);
      }
    }

    // 6. Beams (Sprite-batched rotated white pixel!)
    if (gs.beams) {
      for (let i = 0; i < gs.beams.length; i++) {
        const b = gs.beams[i];
        const dx = b.x2 - b.x1;
        const dy = b.y2 - b.y1;
        const len = Math.sqrt(dx * dx + dy * dy);
        if (len < 1) continue;
        const cx = (b.x1 + b.x2) * 0.5 - viewX;
        const cy = (b.y1 + b.y2) * 0.5 - viewY;
        const ang = Math.atan2(dy, dx);
        fxPool.drawRect(cx, cy, len, Math.max(2, b.w), b.c, b.a, ang);
      }
    }

    // 7. Lightning bolts & slashes (reuse lightweight WeaponSystem draw)
    const gSlashes = guestWeaponDrawSys.slashes;
    if (gs.slashes) {
      for (let i = 0; i < gs.slashes.length; i++) {
        const s = gs.slashes[i];
        let slot = gSlashes[i];
        if (!slot) {
          slot = { x: s.x, y: s.y, angle: s.ang, range: s.rng, color: s.c, life: s.a, maxLife: 1 };
          gSlashes[i] = slot;
        } else {
          slot.x = s.x; slot.y = s.y; slot.angle = s.ang; slot.range = s.rng;
          slot.color = s.c; slot.life = s.a; slot.maxLife = 1;
        }
      }
      gSlashes.length = gs.slashes.length;
    } else {
      gSlashes.length = 0;
    }
    const gBolts = guestWeaponDrawSys.lightnings;
    if (gs.bolts) {
      for (let i = 0; i < gs.bolts.length; i++) {
        const l = gs.bolts[i];
        let slot = gBolts[i];
        if (!slot) {
          slot = { x1: l.x1, y1: l.y1, x2: l.x2, y2: l.y2, life: l.a * 0.16 };
          gBolts[i] = slot;
        } else {
          slot.x1 = l.x1; slot.y1 = l.y1; slot.x2 = l.x2; slot.y2 = l.y2;
          slot.life = l.a * 0.16;
        }
      }
      gBolts.length = gs.bolts.length;
    } else {
      gBolts.length = 0;
    }
    guestWeaponDrawSys.beams.length = 0;
    guestWeaponDrawSys.bullets.length = 0;
    guestWeaponDrawSys.drawBulletsAndFx(g, fxPool, viewX, viewY, viewW, viewH);

    // 8. Player Bullets (Sprite-batched directly, ZERO slot array allocation!)
    if (gs.pBullets) {
      for (let i = 0; i < gs.pBullets.length; i++) {
        const pb = gs.pBullets[i];
        const bx = pb.x + (pb.vx ?? 0) * exDt;
        const by = pb.y + (pb.vy ?? 0) * exDt;
        if (bx < vLeft - 48 || bx > vRight + 48 || by < vTop - 48 || by > vBottom + 48) continue;
        const s = Math.max(0.28, (pb.r * (pb.ov ? 1.35 : 1)) / 14);
        fxPool.draw(BAKED_TEX.bulletGlow, bx - viewX, by - viewY, s, s, 0.95, pb.c ?? UI_THEME.accentCyan, 0);
      }
    }

    // 9. Enemy Bullets (Sprite-batched directly, ZERO Graphics circles!)
    for (let i = 0; i < gs.eBullets.length; i++) {
      const eb = gs.eBullets[i];
      const bx = eb.x + (eb.vx ?? 0) * exDt;
      const by = eb.y + (eb.vy ?? 0) * exDt;
      if (bx < vLeft - 36 || bx > vRight + 36 || by < vTop - 36 || by > vBottom + 36) continue;
      const s = Math.max(0.32, eb.r / 12);
      fxPool.draw(BAKED_TEX.enemyBullet, bx - viewX, by - viewY, s, s, 1, eb.c ?? 0xff4757, 0);
    }

    // 10. Popcorns, Decoys, Turrets (Sprite-batched!)
    if (gs.popcorns) {
      for (let i = 0; i < gs.popcorns.length; i++) {
        const gp = gs.popcorns[i];
        if (gp.x < vLeft - 36 || gp.x > vRight + 36 || gp.y < vTop - 36 || gp.y > vBottom + 36) continue;
        const gy = gp.y + Math.sin(animT * 7 + gp.x) * 3;
        entityPool.draw(BAKED_TEX.popcorn, gp.x - viewX, gy - viewY, 0.5, 0.5, 1, 0xffffff, 0);
      }
    }
    if (gs.decoys) {
      for (let i = 0; i < gs.decoys.length; i++) {
        const dc = gs.decoys[i];
        if (dc.x < vLeft - 40 || dc.x > vRight + 40 || dc.y < vTop - 40 || dc.y > vBottom + 40) continue;
        entityPool.draw(BAKED_TEX.decoyBody, dc.x - viewX, dc.y - viewY, 0.5, 0.5, 1, 0xffffff, 0);
      }
    }
    if (gs.turrets) {
      for (let i = 0; i < gs.turrets.length; i++) {
        const tr = gs.turrets[i];
        if (tr.x < vLeft - 48 || tr.x > vRight + 48 || tr.y < vTop - 48 || tr.y > vBottom + 48) continue;
        const fade = Math.min(1, tr.r / 0.14);
        const sx = tr.x - viewX;
        const sy = tr.y - viewY;
        entityPool.draw(BAKED_TEX.turretBase, sx, sy, 0.5, 0.5, fade, 0xffffff, 0);
        fxPool.drawRect(sx + Math.cos(tr.a) * 11, sy + Math.sin(tr.a) * 11, 22, 5, 0x38bdf8, 0.95 * fade, tr.a);
      }
    }
    if (gs.orbitals) {
      for (let i = 0; i < gs.orbitals.length; i++) {
        const os = gs.orbitals[i];
        if (os.x < vLeft - os.r - 16 || os.x > vRight + os.r + 16 || os.y < vTop - os.r - 16 || os.y > vBottom + os.r + 16) continue;
        const sx = os.x - viewX;
        const sy = os.y - viewY;
        fxPool.draw(BAKED_TEX.ringHalo, sx, sy, os.r / 52, os.r / 52, 0.85, 0xfef08a, 0);
        const innerR = Math.max(8, os.r * (1 - os.p * 0.88));
        fxPool.draw(BAKED_TEX.ringHalo, sx, sy, innerR / 52, innerR / 52, 0.95, 0xfbbf24, 0);
      }
    }
    if (gs.blackHoles) {
      for (let i = 0; i < gs.blackHoles.length; i++) {
        const bh = gs.blackHoles[i];
        if (bh.x < vLeft - bh.r - 24 || bh.x > vRight + bh.r + 24 || bh.y < vTop - bh.r - 24 || bh.y > vBottom + bh.r + 24) continue;
        const sx = bh.x - viewX;
        const sy = bh.y - viewY;
        const ringR = bh.r * (0.95 - bh.p * 0.55);
        fxPool.draw(BAKED_TEX.ringHalo, sx, sy, ringR / 52, ringR / 52, 0.72, bh.an ? 0x818cf8 : 0xc084fc, 0);
        const coreR = (bh.an ? 12 : 18) + Math.sin(animT * 14) * 3;
        fxPool.draw(BAKED_TEX.bulletGlow, sx, sy, coreR / 10, coreR / 10, 0.95, bh.an ? 0x312e81 : 0x090418, 0);
      }
    }

    // 11. Players & Orbiting passive visuals & Weapons
    const heroCounts = new Map<string, number>();
    for (let i = 0; i < gs.players.length; i++) {
      const cid = gs.players[i].characterId ?? 'tech_genius';
      heroCounts.set(cid, (heroCounts.get(cid) ?? 0) + 1);
    }
    for (let i = 0; i < gs.players.length; i++) {
      const p = gs.players[i];
      const isSelf = p.id === myId;
      const px = isSelf ? localX : p.x;
      const py = isSelf ? localY : p.y;
      const cid = p.characterId ?? 'tech_genius';
      const dupHero = (heroCounts.get(cid) ?? 0) > 1;
      callbacks.drawCoopAvatar(
        g, p.id, p.seat ?? 1, cid,
        px, py, p.facing ?? 1, p.walkPhase ?? 0, p.hurtFlash ?? 0,
        p.hp, p.maxHp, p.shield, p.maxShield, p.downed, p.reviveProgress,
        dupHero
      );
      if (!p.downed && p.scrapCount && p.scrapCount > 0) {
        const mCfg = HERO_PASSIVE_CONFIG.magnet_miner;
        const powered = Boolean(p.scrapPow);
        for (let si = 0; si < p.scrapCount; si++) {
          const a = animT * (powered ? 5.6 : 3.2) + (Math.PI * 2 * si) / p.scrapCount;
          const sx = px + Math.cos(a) * mCfg.scrapOrbitRadius - viewX;
          const sy = py + Math.sin(a) * mCfg.scrapOrbitRadius - viewY;
          if (powered) fxPool.draw(BAKED_TEX.bulletGlow, sx, sy, 0.9, 0.9, 0.55, 0xc084fc, 0);
          fxPool.drawRect(sx, sy, 14, 14, powered ? 0xfef08a : 0xd1d5db, 1, a);
        }
      }
      if (!p.downed && p.bubbleCount && p.bubbleCount > 0) {
        for (let bi = 0; bi < p.bubbleCount; bi++) {
          const a = animT * 2.4 + (Math.PI * 2 * bi) / p.bubbleCount;
          const bx = px + Math.cos(a) * 34 - viewX;
          const by = py + Math.sin(a) * 34 - viewY;
          fxPool.draw(BAKED_TEX.ringHalo, bx, by, 0.28, 0.28, 0.9, 0x7dd3fc, 0);
        }
      }
      if (p.weapons && p.weapons.length > 0 && !p.downed) {
        const ox = isSelf ? (localX - p.x) : 0;
        const oy = isSelf ? (localY - p.y) : 0;
        const gEq = guestWeaponDrawSys.equipped;
        gEq.length = 0;
        for (let wi = 0; wi < p.weapons.length; wi++) {
          const w = p.weapons[wi];
          gEq.push({
            defId: w.defId as WeaponId,
            tier: w.tier as WeaponTier,
            x: w.x + ox,
            y: w.y + oy,
            angle: w.angle,
            kick: w.kick,
            cd: 0
          });
        }
        guestWeaponDrawSys.drawWeapons(g);
      }
    }
    void emptyHitSet;
  }
}
