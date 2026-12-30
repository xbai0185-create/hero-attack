import * as Phaser from 'phaser';
import type { BossTier, DifficultyDef, EnemyKind } from '../types/game';
import { clamp, DIFFICULTY_POOL, FEEL_CONFIG, PHASE1_CONFIG } from '../utils/constants';

export interface EnemyBullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  dmg: number;
  life: number;
  splitTimer?: number;
  isSub?: boolean;
  color?: number;
}

export interface BossMissile {
  x: number;
  y: number;
  r: number;
  dmg: number;
  timer: number;
  maxTimer: number;
}

export interface BossLaser {
  x: number;
  y: number;
  angle: number;
  length: number;
  width: number;
  warnTimer: number;
  maxWarn: number;
  fireTimer: number;
  maxFire: number;
  rotSpeed: number;
  count: number;
  dmg: number;
  owner: Enemy;
}

export interface BossEmpRing {
  x: number;
  y: number;
  r: number;
  maxR: number;
  speed: number;
  dmg: number;
  hitPlayer: boolean;
}

export interface BossPylon {
  x: number;
  y: number;
  r: number;
  hp: number;
  maxHp: number;
  owner: Enemy;
  flash: number;
}

export interface BossCallbacks {
  onShoot: (bullet: EnemyBullet) => void;
  onSummon: (bossTier?: BossTier) => void;
  onMissile?: (missile: BossMissile) => void;
  onLaser?: (laser: BossLaser) => void;
  onEmp?: (emp: BossEmpRing) => void;
  onSpawnPylons?: (owner: Enemy, count: number) => void;
  onPhaseChange?: (owner: Enemy) => void;
}

export interface EnemySpawnOptions {
  diff?: DifficultyDef;
  bossTier?: BossTier;
  outHpMult?: number;
  outDmgMult?: number;
  outSpeedMult?: number;
  /** 边界惩罚怪掉落倍率（防止玩家在边界外刷爆齿轮经验合成金武） */
  rewardMult?: number;
}

/**
 * 可爱风奥创机器人小兵与 Boss 实体类
 * 第 1 章 Boss：
 * - 奥创雏形 (mid): W10 实际血量 5020
 * - 超级奥创丸 (final): W20 实际血量 10290
 * 双 Boss 均支持一/二阶段、4 种环形弹幕变体、精英小队召唤、单/多段冲撞、
 * 狙击/十字旋转镭射、大范围红圈导弹、EMP 电磁震荡环与供能信标减伤机制
 */
export class Enemy {
  private static nextNetId = 1;
  public readonly netId = Enemy.nextNetId++;
  public readonly type: EnemyKind;
  public readonly bossTier: BossTier;
  public readonly displayName: string;
  public x: number;
  public y: number;
  public readonly r: number;
  public baseMaxHp: number;
  public maxHp: number;
  public hp: number;
  public speed: number;
  public dmg: number;
  public gears: number;
  public xp: number;
  public color: number;
  public eyeColor: number;
  public flash = 0;
  public squash = 0;
  public vx = 0;
  public vy = 0;
  public wobble = Math.random() * Math.PI * 2;
  public shootCd = 0;
  public summonCd = 9.5;
  public spawnWarn: number;
  public readonly bossCdMult: number;

  // Boss 阶段与机制状态
  public phase: 1 | 2 = 1;
  public shielded = false;
  public paralyzeTimer = 0;
  private skillGcd = 1.1;
  public stunTimer = 0;

  // Phase 1/2: 异常状态与机制怪状态
  public shockTimer = 0;
  public shredTimer = 0;
  public shredMult = 1;
  public slowTimer = 0;
  public slowMult = 1;
  /** 泡泡收藏家 E 技能：包裹定身剩余秒数（普通怪完全无法移动） */
  public bubbleTrapTimer = 0;
  public burnTimer = 0;
  public burnDps = 0;
  public burnTick = 0;
  public auraShielded = false;
  public fuseState: 'none' | 'arming' | 'exploded' = 'none';
  public fuseTimer = 0;
  public fuseMax = 0.95;
  public deathFuse = false;

  // 环形弹幕变体状态
  private ringPatternStep = 0;
  private followUpVolleyCd = 0;
  private followUpAngle = 0;
  private windmillRemaining = 0;
  private windmillTimer = 0;
  private windmillAngle = 0;

  // 冲撞状态（双 Boss 共享；二阶段多段快速来回冲撞）
  private dashCd = 6.5;
  private dashState: 'idle' | 'telegraph' | 'dashing' = 'idle';
  private dashTimer = 0;
  private dashRemaining = 0;
  private dashDirX = 1;
  private dashDirY = 0;

  // 镭射 / 导弹 / EMP / 供能信标冷却
  private laserCd = 8.0;
  private missileCd = 6.5;
  private empCd = 9.0;
  private pylonCd = 14.0;
  private pylon75Triggered = false;
  private pylon50Triggered = false;

  constructor(
    type: EnemyKind,
    x: number,
    y: number,
    wave: number,
    hpMult = 1.0,
    options?: EnemySpawnOptions
  ) {
    this.type = type;
    this.x = x;
    this.y = y;

    const diff = options?.diff ?? DIFFICULTY_POOL[0];
    this.bossTier = options?.bossTier ?? (wave % 10 === 0 ? 'final' : 'mid');
    this.bossCdMult = diff.bossCdMult;

    const outHpMult = options?.outHpMult ?? 1;
    const outDmgMult = options?.outDmgMult ?? 1;
    const outSpeedMult = options?.outSpeedMult ?? 1;

    if (type === 'boss') {
      const isFinal = this.bossTier === 'final';
      this.displayName = isFinal ? '超级奥创丸' : '奥创雏形';

      // W10 奥创雏形实际血量 = 5020；W20 超级奥创丸实际血量 = 10290；W21+ 无尽指数递增
      const wFactor = isFinal
        ? (wave <= 20 ? 1.0 : Math.pow(1.2, wave - 20))
        : (wave <= 10 ? 1.0 : wave <= 20 ? 1 + (wave - 10) * 0.05 : 1.5 * Math.pow(1.2, wave - 20));
      const baseHp = isFinal ? 10290 : 5020;

      this.r = isFinal ? 63 : 51;
      this.baseMaxHp = Math.round(baseHp * wFactor * diff.hpMult * outHpMult);
      this.maxHp = Math.max(1, Math.round(this.baseMaxHp * hpMult));
      this.hp = this.maxHp;
      this.speed = (isFinal ? 72 : 64) * Math.min(diff.speedMult, 1.16) * outSpeedMult;
      this.dmg = Math.round(((isFinal ? 16 : 11) + Math.floor(Math.max(0, wave - 10) * 0.45)) * diff.dmgMult * outDmgMult);
      this.gears = isFinal ? 100 : 60;
      this.xp = isFinal ? 120 : 75;
      this.color = isFinal ? 0xe2e8f0 : 0xcbd5e1;
      this.eyeColor = isFinal ? 0xff2e4c : 0xf97316;

      this.shootCd = (isFinal ? 1.8 : 2.1) * this.bossCdMult;
      this.summonCd = (isFinal ? 8.5 : 10.0) * this.bossCdMult;
      this.dashCd = (isFinal ? 5.8 : 6.6) * this.bossCdMult;
      this.laserCd = (isFinal ? 7.2 : 8.2) * this.bossCdMult;
      this.missileCd = (isFinal ? 5.8 : 6.8) * this.bossCdMult;
      this.empCd = (isFinal ? 8.2 : 9.6) * this.bossCdMult;
      this.pylonCd = (isFinal ? 11.0 : 12.5) * this.bossCdMult;
      this.spawnWarn = 0.85;
      return;
    }

    // 普通小怪血量：压平二次方曲线（W1→W20 约 6.07×），靠伤害、移速与怪种组合制造压力
    const scaleHp = wave <= 20
      ? 1 + (wave - 1) * 0.21 + Math.pow(wave - 1, 2) * 0.003
      : (1 + 19 * 0.21 + Math.pow(19, 2) * 0.003) * Math.pow(1.09, wave - 20);

    const table: Record<Exclude<EnemyKind, 'boss'>, { name: string; r: number; hp: number; speed: number; dmg: number; gears: number; xp: number; color: number; eye: number; cd: number }> = {
      chaser:   { name: '追击怪',     r: 20.6, hp: 18, speed: 90,  dmg: 7,  gears: 2, xp: 3, color: 0xcbd5e1, eye: 0xff4757, cd: 0 },
      dasher:   { name: '冲锋快怪',   r: 17.6, hp: 13, speed: 145, dmg: 6,  gears: 2, xp: 3, color: 0xffd1d6, eye: 0xff2e4c, cd: 0 },
      tank:     { name: '重甲肉盾',   r: 29.4, hp: 52, speed: 63,  dmg: 11, gears: 5, xp: 6, color: 0x94a3b8, eye: 0xff6b35, cd: 0 },
      shooter:  { name: '远程射手',   r: 23.5, hp: 28, speed: 74,  dmg: 8,  gears: 4, xp: 5, color: 0xc4b5fd, eye: 0xff385c, cd: 1.9 + Math.random() },
      bomber:   { name: '自爆电容怪', r: 19.6, hp: 16, speed: 118, dmg: 9,  gears: 3, xp: 4, color: 0xfdba74, eye: 0xff1e42, cd: 0 },
      shielder: { name: '护盾支援怪', r: 22.5, hp: 24, speed: 70,  dmg: 6,  gears: 4, xp: 5, color: 0x67e8f9, eye: 0x0284c7, cd: 0 }
    };
    const cfg = table[type];

    // 安全区内移速封顶 +42%，越界怪可额外叠加 outSpeedMult 以压制风筝走位
    const speedGrowth = Math.min(1.42, 1 + (wave - 1) * 0.025);

    this.displayName = cfg.name;
    this.r = cfg.r;
    this.baseMaxHp = Math.round(cfg.hp * scaleHp * diff.hpMult * outHpMult);
    this.maxHp = Math.max(1, Math.round(this.baseMaxHp * hpMult));
    this.hp = this.maxHp;
    this.speed = Math.round(cfg.speed * speedGrowth * Math.min(diff.speedMult, 1.16) * outSpeedMult);
    this.dmg = Math.round((cfg.dmg + Math.floor((wave - 1) * 1.15)) * diff.dmgMult * outDmgMult);
    const rewardMult = options?.rewardMult ?? 1;
    this.gears = rewardMult <= 0 ? 0 : Math.max(0, Math.round(cfg.gears * rewardMult));
    this.xp = rewardMult <= 0 ? 0 : Math.max(0, Math.round(cfg.xp * rewardMult));
    this.color = cfg.color;
    this.eyeColor = cfg.eye;
    this.shootCd = cfg.cd;
    this.spawnWarn = 0.45;
  }

  public applyShock(seconds: number): void {
    this.shockTimer = Math.max(this.shockTimer, seconds);
  }

  public applyShred(seconds: number, mult: number): void {
    this.shredTimer = Math.max(this.shredTimer, seconds);
    this.shredMult = Math.max(this.shredMult, mult);
  }

  public applySlow(seconds: number, mult: number): void {
    const effectiveMult = this.type === 'boss' ? Math.max(mult, 0.82) : clamp(mult, 0.45, 1);
    if (this.slowTimer <= 0 || effectiveMult < this.slowMult) {
      this.slowMult = effectiveMult;
    }
    this.slowTimer = Math.max(this.slowTimer, seconds);
  }

  public applyBubbleTrap(seconds: number): void {
    if (this.type === 'boss') {
      this.applySlow(seconds, 0.72);
      return;
    }
    this.bubbleTrapTimer = Math.max(this.bubbleTrapTimer, seconds);
    this.vx = 0;
    this.vy = 0;
  }

  public applyBurn(seconds: number, dps: number): void {
    this.burnTimer = Math.max(this.burnTimer, seconds);
    this.burnDps = Math.max(this.burnDps, dps);
  }

  public triggerBomberFuse(duration: number, isDeathFuse = false): void {
    if (this.type !== 'bomber' || this.fuseState !== 'none') return;
    this.fuseState = 'arming';
    this.fuseMax = duration;
    this.fuseTimer = duration;
    this.deathFuse = isDeathFuse;
  }

  public applyHit(dmg: number, knockX: number, knockY: number, opts?: { isLightning?: boolean }): number {
    let actualDmg = dmg;
    const isLightning = Boolean(opts?.isLightning);

    // 碎甲/易伤状态
    if (this.shredTimer > 0) {
      actualDmg *= this.shredMult;
    }

    // 感电状态
    if (this.shockTimer > 0) {
      actualDmg *= isLightning ? PHASE1_CONFIG.arc.shockLightningMult : PHASE1_CONFIG.arc.shockOtherMult;
    }

    // 护盾支援怪光环与雷电克制（软弱点原则：非雷电减伤 35%，雷电无视减伤并额外破盾增伤）
    if (this.type !== 'boss') {
      if (this.auraShielded || this.type === 'shielder') {
        if (isLightning) {
          actualDmg *= PHASE1_CONFIG.arc.shieldBreakerMult;
        } else if (this.auraShielded) {
          actualDmg *= PHASE1_CONFIG.shielder.nonLightningDmgMult;
        }
      }
    }

    if (this.type === 'boss') {
      const isFinal = this.bossTier === 'final';
      if (this.paralyzeTimer > 0) {
        // 供能信标全破防瘫痪期间：易伤 +25%
        actualDmg *= 1.25;
      } else if (this.shielded) {
        // 供能信标存活期间：奥创雏形 50% 减伤 / 超级奥创丸 60% 减伤
        actualDmg *= isFinal ? 0.4 : 0.5;
      } else {
        // 常驻基础减伤：奥创雏形 20% / 超级奥创丸 30%
        actualDmg *= isFinal ? 0.7 : 0.8;
      }
    }
    actualDmg = Math.max(1, Math.round(actualDmg));
    this.hp -= actualDmg;
    this.flash = FEEL_CONFIG.visual.enemyFlashSec;
    this.squash = FEEL_CONFIG.visual.squashScale;
    const resist = this.type === 'boss'
      ? FEEL_CONFIG.knockback.bossResist
      : this.type === 'tank'
        ? FEEL_CONFIG.knockback.tankResist
        : 1;
    this.vx += knockX * resist;
    this.vy += knockY * resist;
    return actualDmg;
  }

  public paralyze(seconds: number): void {
    this.paralyzeTimer = Math.max(this.paralyzeTimer, seconds);
    this.dashState = 'idle';
    this.dashRemaining = 0;
    this.windmillRemaining = 0;
    this.followUpVolleyCd = 0;
  }

  public getBossStateLabel(): string {
    if (this.paralyzeTimer > 0) return '⚡ 瘫痪破防（易伤 +25%）';
    if (this.shielded) {
      const dr = this.bossTier === 'final' ? 60 : 50;
      return `⛨ 护盾减伤 -${dr}%（击破信标破防）`;
    }
    if (this.stunTimer > 0) return '◎ 冲撞喘息（输出窗口）';
    const baseDr = this.bossTier === 'final' ? 30 : 20;
    return `${Math.ceil(this.hp)} / ${this.maxHp}（减伤 -${baseDr}%）`;
  }

  public syncHpMult(mult: number): void {
    const ratio = Math.max(0.05, this.hp / Math.max(1, this.maxHp));
    this.maxHp = Math.max(1, Math.round(this.baseMaxHp * mult));
    this.hp = clamp(Math.round(this.maxHp * ratio), 1, this.maxHp);
  }

  private fireRing(
    count: number,
    baseAngle: number,
    speed: number,
    onShoot: (bullet: EnemyBullet) => void,
    opts?: { color?: number; r?: number; life?: number; splitTimer?: number; gapIndices?: Set<number>; altSpeed?: number }
  ): void {
    const bulletR = opts?.r ?? 9;
    const life = opts?.life ?? 4.5;
    for (let i = 0; i < count; i++) {
      if (opts?.gapIndices?.has(i)) continue;
      const a = baseAngle + (Math.PI * 2 / count) * i;
      const spd = opts?.altSpeed !== undefined && i % 2 === 1 ? opts.altSpeed : speed;
      onShoot({
        x: this.x,
        y: this.y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        r: bulletR,
        dmg: this.dmg,
        life,
        splitTimer: opts?.splitTimer,
        color: opts?.color
      });
    }
  }

  private castRingVariant(baseA: number, onShoot: (bullet: EnemyBullet) => void): void {
    const isFinal = this.bossTier === 'final';
    const pattern = this.ringPatternStep % 5;
    this.ringPatternStep += 1;

    if (pattern === 0) {
      // 基础环形 / 双环螺旋
      if (isFinal) {
        this.fireRing(12, baseA, 210, onShoot);
        this.followUpAngle = baseA + Math.PI / 12;
        this.followUpVolleyCd = 0.28;
      } else {
        this.fireRing(8, baseA, 195, onShoot);
      }
    } else if (pattern === 1) {
      // 变体 1：缺口压迫环（18/16 颗密集圆环，留出 2 个对称安全缺口）
      const count = isFinal ? 20 : 16;
      const half = Math.floor(count / 2);
      const gap = new Set<number>([0, 1, half, half + 1]);
      this.fireRing(count, baseA + this.ringPatternStep * 0.45, isFinal ? 215 : 195, onShoot, {
        color: 0xfb923c,
        gapIndices: gap
      });
    } else if (pattern === 2) {
      // 变体 2：快慢交错环（奇偶交替快弹与慢弹）
      const count = isFinal ? 18 : 14;
      this.fireRing(count, baseA, 245, onShoot, {
        color: 0x38bdf8,
        altSpeed: 155
      });
    } else if (pattern === 3) {
      // 变体 3：正反螺旋风车（4 轮快速发弹，前 2 顺时针、后 2 逆时针）
      this.windmillRemaining = 4;
      this.windmillTimer = 0;
      this.windmillAngle = baseA;
    } else {
      // 变体 4：延迟二段绽放环（慢速大母弹，0.9s 后炸裂为 4 向小十字）
      const count = isFinal ? 8 : 6;
      this.fireRing(count, baseA, 130, onShoot, {
        r: 12,
        life: 3.5,
        splitTimer: 0.9,
        color: 0xc084fc
      });
    }
  }

  public update(
    dt: number,
    targetX: number,
    targetY: number,
    onShoot: (bullet: EnemyBullet) => void,
    onSummon: (bossTier?: BossTier) => void,
    extra?: Partial<BossCallbacks>
  ): void {
    if (this.hp <= 0) return;
    if (this.spawnWarn > 0) {
      this.spawnWarn = Math.max(0, this.spawnWarn - dt);
      return;
    }

    this.wobble += dt * (this.phase === 2 ? 11 : 7);
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt);
    if (this.squash > 0) this.squash = Math.max(0, this.squash - dt * FEEL_CONFIG.visual.squashDecay);
    if (this.shockTimer > 0) this.shockTimer = Math.max(0, this.shockTimer - dt);
    if (this.slowTimer > 0) {
      this.slowTimer = Math.max(0, this.slowTimer - dt);
      if (this.slowTimer <= 0) this.slowMult = 1;
    }
    if (this.bubbleTrapTimer > 0) {
      this.bubbleTrapTimer = Math.max(0, this.bubbleTrapTimer - dt);
      this.vx = 0;
      this.vy = 0;
      return;
    }
    if (this.shredTimer > 0) {
      this.shredTimer = Math.max(0, this.shredTimer - dt);
      if (this.shredTimer <= 0) this.shredMult = 1;
    }

    // 平滑指数缓动击退衰减
    const kbDamp = Math.pow(FEEL_CONFIG.knockback.easeDecay, dt);
    this.vx *= kbDamp;
    this.vy *= kbDamp;

    // 瘫痪状态（供能信标全部摧毁后触发）
    if (this.type === 'boss' && this.paralyzeTimer > 0) {
      this.paralyzeTimer = Math.max(0, this.paralyzeTimer - dt);
      return;
    }

    const dx = targetX - this.x;
    const dy = targetY - this.y;
    const dist = Math.hypot(dx, dy) || 1;

    // 75% 血阈值强制展开供能信标（保证高输出玩家也能体验到信标机制）
    if (this.type === 'boss' && !this.pylon75Triggered && !this.shielded && this.hp <= this.maxHp * 0.75 && this.hp > this.maxHp * 0.5) {
      this.pylon75Triggered = true;
      this.pylonCd = (this.bossTier === 'final' ? 18.0 : 20.0) * this.bossCdMult;
      extra?.onSpawnPylons?.(this, this.bossTier === 'final' ? 3 : 2);
    }

    // 双 Boss 半血进入二阶段（并强制展开一次供能信标）
    if (this.type === 'boss' && this.phase === 1 && this.hp <= this.maxHp * 0.5) {
      this.phase = 2;
      this.dashCd = 1.6;
      this.missileCd = 1.2;
      this.empCd = 3.2;
      this.laserCd = 2.6;
      this.skillGcd = 0.7;
      if (!this.pylon50Triggered && !this.shielded) {
        this.pylon50Triggered = true;
        this.pylonCd = (this.bossTier === 'final' ? 18.0 : 20.0) * this.bossCdMult;
        extra?.onSpawnPylons?.(this, this.bossTier === 'final' ? 3 : 2);
      }
      extra?.onPhaseChange?.(this);
    }

    // 处理冲撞后的短喘息硬直（奖励躲避）
    if (this.type === 'boss' && this.stunTimer > 0) {
      this.stunTimer = Math.max(0, this.stunTimer - dt);
      return;
    }

    // 处理冲撞状态（双 Boss 共享；二阶段为大范围多段快速来回冲撞）
    if (this.type === 'boss' && this.dashState !== 'idle') {
      this.dashTimer -= dt;
      const isFinal = this.bossTier === 'final';
      if (this.dashState === 'telegraph') {
        if (this.dashTimer <= 0) {
          this.dashState = 'dashing';
          this.dashTimer = this.phase === 2 ? 0.46 : 0.5;
        }
      } else {
        const dashSpd = this.phase === 2 ? (isFinal ? 540 : 500) : 420;
        this.x += this.dashDirX * dashSpd * dt;
        this.y += this.dashDirY * dashSpd * dt;
        if (this.dashTimer <= 0) {
          if (this.dashRemaining > 0) {
            // 继续下一段快速冲撞（重新瞄准玩家方向来回穿刺）
            this.dashRemaining -= 1;
            this.dashState = 'telegraph';
            this.dashTimer = 0.36;
            this.dashDirX = dx / dist;
            this.dashDirY = dy / dist;
          } else {
            this.dashState = 'idle';
            this.dashCd = (this.phase === 2 ? (isFinal ? 6.2 : 7.0) : (isFinal ? 6.8 : 7.6)) * this.bossCdMult;
            this.stunTimer = this.phase === 2 ? 0.7 : 0.55;
            this.skillGcd = 0.85;
          }
        }
      }
      return;
    }

    // 自爆电容怪：接近玩家自动引信，引信期间大幅减速以便玩家走位躲避
    if (this.type === 'bomber') {
      if (this.fuseState === 'none' && dist <= PHASE1_CONFIG.bomber.triggerDist) {
        this.triggerBomberFuse(PHASE1_CONFIG.bomber.fuseDuration, false);
      }
      if (this.fuseState === 'arming') {
        const slowS = this.slowTimer > 0 ? this.slowMult : 1;
        this.x += ((dx / dist) * this.speed * 0.28 * slowS + this.vx) * dt;
        this.y += ((dy / dist) * this.speed * 0.28 * slowS + this.vy) * dt;
        return;
      }
    }

    // 常规移动（护盾支援怪尽量保持中后排距离）
    const slowScale = this.slowTimer > 0 ? this.slowMult : 1;
    const moveScale = (this.type === 'shooter' && dist < 240
      ? 0.25
      : this.type === 'shielder' && dist < 195
        ? 0.2
        : 1) * slowScale;
    this.x += ((dx / dist) * this.speed * moveScale + this.vx) * dt;
    this.y += ((dy / dist) * this.speed * moveScale + this.vy) * dt;

    if (this.type === 'shooter') {
      this.shootCd -= dt;
      if (this.shootCd <= 0) {
        this.shootCd = 2.9;
        const a = Math.atan2(dy, dx);
        onShoot({ x: this.x, y: this.y, vx: Math.cos(a) * 205, vy: Math.sin(a) * 205, r: 7, dmg: this.dmg, life: 4 });
      }
      return;
    }

    if (this.type !== 'boss') return;

    const isFinal = this.bossTier === 'final';

    // 处理双环螺旋补发
    if (this.followUpVolleyCd > 0) {
      this.followUpVolleyCd -= dt;
      if (this.followUpVolleyCd <= 0) {
        this.fireRing(12, this.followUpAngle, 215, onShoot);
      }
    }

    // 处理正反螺旋风车连发（前 2 轮顺时针，后 2 轮逆时针）
    if (this.windmillRemaining > 0) {
      this.windmillTimer -= dt;
      if (this.windmillTimer <= 0) {
        this.windmillTimer = 0.18;
        const step = 4 - this.windmillRemaining;
        const dir = step < 2 ? 1 : -1;
        this.windmillAngle += dir * 0.28;
        this.fireRing(isFinal ? 12 : 8, this.windmillAngle, isFinal ? 205 : 190, onShoot, {
          color: dir > 0 ? 0xfbbf24 : 0xf472b6
        });
        this.windmillRemaining -= 1;
      }
    }

    // 冷却推进
    this.skillGcd = Math.max(0, this.skillGcd - dt);
    this.shootCd -= dt;
    this.summonCd -= dt;
    this.dashCd -= dt;
    this.laserCd -= dt;
    if (this.phase === 2) {
      this.missileCd -= dt;
      this.empCd -= dt;
    }
    if (!this.shielded) {
      this.pylonCd -= dt;
    }

    if (this.skillGcd > 0) return;

    // 技能优先级调度（保持公共冷却避免叠脸必中）
    // 1. 供能信标（机制型减伤）
    if (!this.shielded && this.pylonCd <= 0 && extra?.onSpawnPylons) {
      this.pylonCd = (isFinal ? 18.0 : 20.0) * this.bossCdMult;
      this.skillGcd = 1.0;
      extra.onSpawnPylons(this, isFinal ? 3 : 2);
      return;
    }

    // 2. 冲撞（一阶段单次 / 二阶段大范围多段快速来回冲撞）
    if (this.dashCd <= 0) {
      this.dashState = 'telegraph';
      this.dashTimer = this.phase === 2 ? 0.42 : 0.85;
      this.dashRemaining = this.phase === 2 ? (isFinal ? 3 : 2) : 0; // 共 4 段 / 3 段
      this.dashDirX = dx / dist;
      this.dashDirY = dy / dist;
      return;
    }

    // 3. 镭射光束（单条狙击 / final 二阶段十字旋转镭射）
    if (this.laserCd <= 0 && extra?.onLaser) {
      const cross = isFinal && this.phase === 2;
      this.laserCd = (cross ? 10.5 : (this.phase === 2 ? 7.8 : 9.2)) * this.bossCdMult;
      this.skillGcd = cross ? 1.5 : 1.0;
      extra.onLaser({
        x: this.x,
        y: this.y,
        angle: Math.atan2(dy, dx),
        length: cross ? 680 : 820,
        width: cross ? 20 : 24,
        warnTimer: cross ? 0.85 : 0.8,
        maxWarn: cross ? 0.85 : 0.8,
        fireTimer: cross ? 2.5 : 0.55,
        maxFire: cross ? 2.5 : 0.55,
        rotSpeed: cross ? 0.92 : 0,
        count: cross ? 4 : 1,
        dmg: Math.round(this.dmg * (cross ? 1.1 : 1.35)),
        owner: this
      });
      return;
    }

    // 4. 二阶段大范围红圈导弹
    if (this.phase === 2 && this.missileCd <= 0 && extra?.onMissile) {
      this.missileCd = (isFinal ? 6.5 : 7.8) * this.bossCdMult;
      this.skillGcd = 1.0;
      const count = isFinal ? 3 : 2;
      for (let i = 0; i < count; i++) {
        const ox = i === 0 ? 0 : (Math.random() - 0.5) * 220;
        const oy = i === 0 ? 0 : (Math.random() - 0.5) * 180;
        extra.onMissile({
          x: targetX + ox,
          y: targetY + oy,
          r: isFinal ? 115 : 102,
          dmg: Math.round(this.dmg * 1.45),
          timer: 1.0 + i * 0.22,
          maxTimer: 1.0 + i * 0.22
        });
      }
      return;
    }

    // 5. 二阶段 EMP 电磁震荡环
    if (this.phase === 2 && this.empCd <= 0 && extra?.onEmp) {
      this.empCd = (isFinal ? 8.8 : 10.2) * this.bossCdMult;
      this.skillGcd = 0.9;
      extra.onEmp({
        x: this.x,
        y: this.y,
        r: this.r + 12,
        maxR: isFinal ? 430 : 350,
        speed: isFinal ? 270 : 240,
        dmg: Math.round(this.dmg * 0.9),
        hitPlayer: false
      });
      return;
    }

    // 6. 召唤精英小队（shooter + tank + dasher 各 3 只 = 9 只）
    if (this.summonCd <= 0) {
      this.summonCd = (isFinal ? (this.phase === 2 ? 9.0 : 10.5) : (this.phase === 2 ? 10.5 : 12.0)) * this.bossCdMult;
      this.skillGcd = 0.95;
      onSummon(this.bossTier);
      return;
    }

    // 7. 环形弹幕（含 4 个变体轮换）
    if (this.shootCd <= 0) {
      const baseA = Math.atan2(dy, dx);
      this.shootCd = (isFinal ? (this.phase === 2 ? 2.1 : 2.5) : (this.phase === 2 ? 2.3 : 2.8)) * this.bossCdMult;
      this.skillGcd = 0.85;
      this.castRingVariant(baseA, onShoot);
    }
  }

  public draw(g: Phaser.GameObjects.Graphics, animT: number): void {
    if (this.spawnWarn > 0) {
      g.lineStyle(3, 0xff4757, 0.65);
      g.strokeCircle(this.x, this.y, this.r * (1 + this.spawnWarn));
      return;
    }

    const wob = Math.sin(this.wobble) * (this.type === 'boss' ? 3 : 2.2);
    const sx = 1 + this.squash * 0.4;
    const sy = 1 - this.squash * 0.32;
    const rx = this.r * sx;
    const ry = this.r * sy;
    const cx = this.x;
    const cy = this.y + wob;
    const flashed = this.flash > 0;

    // 柔影
    g.fillStyle(0x2a3347, 0.12);
    g.fillEllipse(this.x, this.y + this.r + 5, this.r * 1.72, this.type === 'boss' ? 22 : 11);

    const strokeCol = flashed ? 0xffbe3b : 0x334155;
    const fillCol = this.color;
    const flashOverlayAlpha = 0.45;

    if (this.type === 'boss') {
      const isFinal = this.bossTier === 'final';
      const ringCol = this.paralyzeTimer > 0
        ? 0x38bdf8
        : this.phase === 2
          ? 0xff1e42
          : isFinal
            ? 0xff4757
            : 0xf97316;

      // 供能信标减伤护盾光环
      if (this.shielded) {
        const sp = 0.38 + Math.sin(animT * 8) * 0.16;
        g.fillStyle(0xfbbf24, 0.08);
        g.fillCircle(cx, cy, this.r + 22);
        g.lineStyle(3, 0xfbbf24, sp + 0.25);
        g.strokeCircle(cx, cy, this.r + 22);
      }

      // 冲撞预警通道（严格对齐实际冲撞距离 = dashSpd * dashDur 与宽度）
      if (this.dashState === 'telegraph') {
        const pulse = 0.55 + Math.sin(animT * (this.phase === 2 ? 42 : 26)) * 0.35;
        const dashSpd = this.phase === 2 ? (isFinal ? 540 : 500) : 420;
        const dashDur = this.phase === 2 ? 0.46 : 0.5;
        const lineLen = dashSpd * dashDur;
        const perpX = -this.dashDirY * (this.r * 0.9);
        const perpY = this.dashDirX * (this.r * 0.9);
        const endX = cx + this.dashDirX * lineLen;
        const endY = cy + this.dashDirY * lineLen;
        g.fillStyle(0xff1e42, 0.10 + pulse * 0.12);
        g.fillTriangle(cx + perpX, cy + perpY, cx - perpX, cy - perpY, endX - perpX, endY - perpY);
        g.fillTriangle(cx + perpX, cy + perpY, endX - perpX, endY - perpY, endX + perpX, endY + perpY);
        g.lineStyle(2, 0xff1e42, pulse);
        g.lineBetween(cx + perpX, cy + perpY, endX + perpX, endY + perpY);
        g.lineBetween(cx - perpX, cy - perpY, endX - perpX, endY - perpY);
        g.lineStyle(this.phase === 2 ? 5 : 4, 0xfef08a, pulse);
        g.lineBetween(cx, cy, endX, endY);
        g.strokeCircle(endX, endY, this.r * 0.9);
      }

      // 旋转能量环
      const ringSpeed = this.paralyzeTimer > 0 ? 18 : this.phase === 2 ? 12 : 5;
      g.lineStyle(this.phase === 2 ? 6 : 5, ringCol, this.phase === 2 ? 0.65 : 0.45);
      g.strokeCircle(cx, cy, this.r + 12 + Math.sin(animT * ringSpeed) * 4);

      const bk = isFinal ? this.r / 52 : this.r / 42;
      g.fillStyle(fillCol, 1);
      g.lineStyle(4.5, strokeCol, 1);
      g.fillRoundedRect(cx - rx, cy - ry, rx * 2, ry * 1.9, (isFinal ? 26 : 20) * bk);
      g.strokeRoundedRect(cx - rx, cy - ry, rx * 2, ry * 1.9, (isFinal ? 26 : 20) * bk);

      // 小犄角
      g.fillStyle(ringCol, 1);
      g.fillTriangle(cx - 22 * bk, cy - ry + 2 * bk, cx - 10 * bk, cy - ry - (isFinal ? 18 : 11) * bk, cx, cy - ry + 2 * bk);
      g.fillTriangle(cx + 22 * bk, cy - ry + 2 * bk, cx + 10 * bk, cy - ry - (isFinal ? 18 : 11) * bk, cx, cy - ry + 2 * bk);
      // 发光面罩
      g.fillStyle(0x1e293b, 1);
      g.fillRoundedRect(cx - rx * 0.72, cy - 13 * bk, rx * 1.44, 24 * bk, 9 * bk);
      g.fillStyle(ringCol, 1);
      g.fillRoundedRect(cx - 24 * bk, cy - 6 * bk, 16 * bk, 10 * bk, 4 * bk);
      g.fillRoundedRect(cx + 8 * bk, cy - 6 * bk, 16 * bk, 10 * bk, 4 * bk);
      // 格栅嘴
      g.lineStyle(3.2, ringCol, 1);
      g.lineBetween(cx - 16 * bk, cy + 20 * bk, cx + 16 * bk, cy + 20 * bk);

      if (flashed) {
        g.fillStyle(0xffffff, flashOverlayAlpha);
        g.fillRoundedRect(cx - rx, cy - ry, rx * 2, ry * 1.9, (isFinal ? 26 : 20) * bk);
      }

      // 瘫痪状态 / 冲撞喘息破绽提示
      if (this.paralyzeTimer > 0) {
        g.lineStyle(3, 0x38bdf8, 0.9);
        g.strokeCircle(cx, cy, this.r + 24 + Math.sin(animT * 24) * 3);
      } else if (this.stunTimer > 0) {
        g.lineStyle(2.5, 0xfef08a, 0.72 + Math.sin(animT * 18) * 0.2);
        g.strokeCircle(cx, cy, this.r + 18 + Math.sin(animT * 16) * 2);
      }

      // 头顶简短血条（屏幕顶部另有固定大血条 HUD）
      const bw = (isFinal ? 116 : 96) * bk;
      const by = cy - ry - 26 * bk;
      g.fillStyle(0x2a3347, 0.35);
      g.fillRoundedRect(cx - bw / 2, by, bw, 8, 4);
      g.fillStyle(this.shielded ? 0xfbbf24 : ringCol, 1);
      g.fillRoundedRect(cx - bw / 2, by, bw * clamp(this.hp / this.maxHp, 0, 1), 8, 4);
      return;
    }

    if (this.type === 'tank') {
      const k = this.r / 24;
      g.fillStyle(fillCol, 1);
      g.lineStyle(3, strokeCol, 1);
      g.fillRoundedRect(cx - rx, cy - ry * 0.9, rx * 2, ry * 1.8, 12 * k);
      g.strokeRoundedRect(cx - rx, cy - ry * 0.9, rx * 2, ry * 1.8, 12 * k);
      g.fillStyle(0x334155, 1);
      g.fillRoundedRect(cx - 15 * k, cy - 7 * k, 30 * k, 11 * k, 5 * k);
      g.fillStyle(this.eyeColor, 1);
      g.fillRoundedRect(cx - 10 * k, cy - 4 * k, 7 * k, 5 * k, 2 * k);
      g.fillRoundedRect(cx + 3 * k, cy - 4 * k, 7 * k, 5 * k, 2 * k);
      if (flashed) {
        g.fillStyle(0xffffff, flashOverlayAlpha);
        g.fillRoundedRect(cx - rx, cy - ry * 0.9, rx * 2, ry * 1.8, 12 * k);
      }
      this.drawStatusOverlays(g, cx, cy, animT);
      return;
    }

    if (this.type === 'bomber') {
      const k = this.r / 16;
      const arming = this.fuseState === 'arming';
      const pulse = arming ? 0.5 + Math.sin(animT * 36) * 0.5 : 0.25 + Math.sin(animT * 8) * 0.2;
      const bodyCol = arming && pulse > 0.65 ? 0xff4757 : this.color;

      // 电容外圈警告光
      g.fillStyle(0xff4757, arming ? 0.22 : 0.09);
      g.fillCircle(cx, cy, this.r + (arming ? 8 : 4));

      // 圆形炸弹电容机身
      g.fillStyle(bodyCol, 1);
      g.lineStyle(3, arming ? 0xfef08a : 0x7c2d12, 1);
      g.fillCircle(cx, cy, rx * 0.96);
      g.strokeCircle(cx, cy, rx * 0.96);
      // 顶部引信棒
      g.lineStyle(3.2, 0x334155, 1);
      g.lineBetween(cx, cy - ry * 0.9, cx, cy - ry - 7 * k);
      g.fillStyle(arming ? 0xfef08a : 0xff1e42, 1);
      g.fillCircle(cx, cy - ry - 9 * k, (arming ? 5 : 3.5) * k);
      // 电容芯灯
      g.fillStyle(0x1e293b, 1);
      g.fillRoundedRect(cx - 9 * k, cy - 5 * k, 18 * k, 10 * k, 4 * k);
      g.fillStyle(arming ? 0xfef08a : 0xff1e42, 1);
      g.fillCircle(cx, cy, 4 * k);
      if (flashed) {
        g.fillStyle(0xffffff, flashOverlayAlpha);
        g.fillCircle(cx, cy, rx * 0.96);
      }
      this.drawStatusOverlays(g, cx, cy, animT);
      return;
    }

    if (this.type === 'shielder') {
      const k = this.r / 18;
      const pulse = 0.22 + Math.sin(animT * 6) * 0.08;
      // 护盾支援光环（低饱和、清晰可读）
      g.fillStyle(0x22d3ee, 0.045);
      g.fillCircle(cx, cy, PHASE1_CONFIG.shielder.auraRadius);
      g.lineStyle(2, 0x22d3ee, pulse + 0.16);
      g.strokeCircle(cx, cy, PHASE1_CONFIG.shielder.auraRadius);

      // 菱形护盾发生器机身
      g.fillStyle(fillCol, 1);
      g.lineStyle(3, flashed ? 0xffffff : 0x0e7490, 1);
      g.beginPath();
      g.moveTo(cx, cy - ry * 1.15);
      g.lineTo(cx + rx * 1.05, cy);
      g.lineTo(cx, cy + ry * 1.15);
      g.lineTo(cx - rx * 1.05, cy);
      g.closePath();
      g.fillPath();
      g.strokePath();

      g.fillStyle(0x0c4a6e, 1);
      g.fillCircle(cx, cy, 8 * k);
      g.fillStyle(0x38bdf8, 1);
      g.fillCircle(cx, cy, 4.5 * k);

      if (flashed) {
        g.fillStyle(0xffffff, flashOverlayAlpha);
        g.beginPath();
        g.moveTo(cx, cy - ry * 1.15);
        g.lineTo(cx + rx * 1.05, cy);
        g.lineTo(cx, cy + ry * 1.15);
        g.lineTo(cx - rx * 1.05, cy);
        g.closePath();
        g.fillPath();
      }
      this.drawStatusOverlays(g, cx, cy, animT);
      return;
    }

    if (this.type === 'dasher') {
      const k = this.r / 14;
      g.fillStyle(fillCol, 1);
      g.lineStyle(2.8, strokeCol, 1);
      g.fillEllipse(cx, cy, rx * 2.1, ry * 1.8);
      g.strokeEllipse(cx, cy, rx * 2.1, ry * 1.8);
      g.fillStyle(0x1e293b, 1);
      g.fillRoundedRect(cx - 10 * k, cy - 5 * k, 20 * k, 9 * k, 4 * k);
      g.fillStyle(this.eyeColor, 1);
      g.fillCircle(cx - 4.5 * k, cy - 0.5 * k, 2.8 * k);
      g.fillCircle(cx + 4.5 * k, cy - 0.5 * k, 2.8 * k);
      if (flashed) {
        g.fillStyle(0xffffff, flashOverlayAlpha);
        g.fillEllipse(cx, cy, rx * 2.1, ry * 1.8);
      }
      this.drawStatusOverlays(g, cx, cy, animT);
      return;
    }

    // Chaser & Shooter 可爱天线小机器人
    const k = this.r / (this.type === 'shooter' ? 19 : 17);
    g.lineStyle(2.7, 0x334155, 1);
    g.lineBetween(cx, cy - ry, cx, cy - ry - 8 * k);
    g.fillStyle(this.eyeColor, 1);
    g.fillCircle(cx, cy - ry - 10 * k, 3.5 * k);

    g.fillStyle(fillCol, 1);
    g.lineStyle(2.8, strokeCol, 1);
    g.fillEllipse(cx, cy, rx * 2, ry * 2);
    g.strokeEllipse(cx, cy, rx * 2, ry * 2);
    g.fillStyle(0x1e293b, 1);
    g.fillRoundedRect(cx - 11 * k, cy - 5 * k, 22 * k, 10 * k, 5 * k);
    g.fillStyle(this.eyeColor, 1);
    g.fillEllipse(cx - 5 * k, cy, 6.4 * k, 4.8 * k);
    g.fillEllipse(cx + 5 * k, cy, 6.4 * k, 4.8 * k);
    if (flashed) {
      g.fillStyle(0xffffff, flashOverlayAlpha);
      g.fillEllipse(cx, cy, rx * 2, ry * 2);
    }
    this.drawStatusOverlays(g, cx, cy, animT);
  }

  /** 配合预烘 Sprite 本体使用的动态叠加层（护盾光环、引信脉动、受击闪白、状态标志） */
  public drawBakedOverlays(g: Phaser.GameObjects.Graphics, animT: number): void {
    const wob = Math.sin(this.wobble) * 2.2;
    const sx = 1 + this.squash * 0.4;
    const sy = 1 - this.squash * 0.32;
    const rx = this.r * sx;
    const ry = this.r * sy;
    const cx = this.x;
    const cy = this.y + wob;

    if (this.type === 'shielder') {
      const pulse = 0.22 + Math.sin(animT * 6) * 0.08;
      g.fillStyle(0x22d3ee, 0.045);
      g.fillCircle(cx, cy, PHASE1_CONFIG.shielder.auraRadius);
      g.lineStyle(2, 0x22d3ee, pulse + 0.16);
      g.strokeCircle(cx, cy, PHASE1_CONFIG.shielder.auraRadius);
    } else if (this.type === 'bomber' && this.fuseState === 'arming') {
      const pulse = 0.5 + Math.sin(animT * 36) * 0.5;
      g.fillStyle(0xff4757, 0.22);
      g.fillCircle(cx, cy, this.r + 8);
      if (pulse > 0.65) {
        g.fillStyle(0xff4757, 0.55);
        g.fillCircle(cx, cy, rx * 0.96);
      }
      const k = this.r / 16;
      g.fillStyle(0xfef08a, 1);
      g.fillCircle(cx, cy - ry - 9 * k, 5 * k);
    }

    if (this.flash > 0) {
      g.fillStyle(0xffffff, 0.45);
      if (this.type === 'tank') {
        const k = this.r / 24;
        g.fillRoundedRect(cx - rx, cy - ry * 0.9, rx * 2, ry * 1.8, 12 * k);
      } else {
        g.fillCircle(cx, cy, rx * 0.95);
      }
    }

    this.drawStatusOverlays(g, cx, cy, animT);
  }

  private drawStatusOverlays(g: Phaser.GameObjects.Graphics, cx: number, cy: number, animT: number): void {
    // 护盾支援怪保护环
    if (this.auraShielded && this.type !== 'boss') {
      g.lineStyle(2.2, 0x38bdf8, 0.72 + Math.sin(animT * 10) * 0.18);
      g.strokeCircle(cx, cy, this.r + 5);
    }
    // 感电状态（黄电弧火花）
    if (this.shockTimer > 0) {
      const a1 = animT * 16;
      g.lineStyle(2, 0xfde047, 0.9);
      g.lineBetween(
        cx + Math.cos(a1) * (this.r + 2),
        cy + Math.sin(a1) * (this.r + 2),
        cx + Math.cos(a1 + 0.9) * (this.r + 6),
        cy + Math.sin(a1 + 0.9) * (this.r + 6)
      );
    }
    // 碎甲/易伤标记（头顶橙色小菱形）
    if (this.shredTimer > 0) {
      const ty = cy - this.r - 12;
      g.fillStyle(0xf97316, 0.95);
      g.fillTriangle(cx, ty - 5, cx + 5, ty, cx - 5, ty);
      g.fillTriangle(cx, ty + 5, cx + 5, ty, cx - 5, ty);
    }
  }
}
