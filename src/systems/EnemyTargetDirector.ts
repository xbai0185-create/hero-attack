import type { Enemy } from '../objects/Enemy';

export interface TargetActor {
  id: string;
  x: number;
  y: number;
  downed: boolean;
}

interface TargetState {
  targetId: string;
  lockTimer: number;
  threats: Map<string, number>;
}

/**
 * Host-side enemy target selection. Keeping this out of GameScene makes the
 * high-frequency AI path allocation-light and easy to profile independently.
 */
export class EnemyTargetDirector {
  private states = new WeakMap<Enemy, TargetState>();
  private readonly result = { x: 0, y: 0 };

  public reset(): void {
    this.states = new WeakMap<Enemy, TargetState>();
  }

  public addThreat(enemy: Enemy, actorId: string, amount: number): void {
    if (amount <= 0 || (enemy.type !== 'boss' && enemy.type !== 'tank' && enemy.type !== 'shielder')) return;
    const state = this.stateFor(enemy, actorId);
    state.threats.set(actorId, (state.threats.get(actorId) ?? 0) + amount);
  }

  public pick(enemy: Enemy, dt: number, host: TargetActor, remotes: readonly TargetActor[]): { x: number; y: number } {
    const out = this.result;
    if (remotes.length === 0) {
      out.x = host.x;
      out.y = host.y;
      return out;
    }

    const isBoss = enemy.type === 'boss';
    const isElite = isBoss || enemy.type === 'tank' || enemy.type === 'shielder';
    const state = this.stateFor(enemy, 'host');
    if (isElite && state.threats.size > 0) {
      const decay = Math.exp(-0.18 * dt);
      for (const [id, value] of state.threats) {
        const next = value * decay;
        if (next < 0.5) state.threats.delete(id);
        else state.threats.set(id, next);
      }
    }

    state.lockTimer = Math.max(0, state.lockTimer - dt);
    if (state.lockTimer > 0) {
      if (state.targetId === host.id && !host.downed) {
        out.x = host.x;
        out.y = host.y;
        return out;
      }
      for (let i = 0; i < remotes.length; i++) {
        const actor = remotes[i];
        if (actor.id === state.targetId && !actor.downed) {
          out.x = actor.x;
          out.y = actor.y;
          return out;
        }
      }
      state.lockTimer = 0;
    }

    let bestId = '';
    let bestX = host.x;
    let bestY = host.y;
    let bestDist = Number.POSITIVE_INFINITY;
    let bestScore = Number.NEGATIVE_INFINITY;
    let currentX = host.x;
    let currentY = host.y;
    let currentDist = Number.POSITIVE_INFINITY;
    let currentScore = Number.NEGATIVE_INFINITY;
    const threatWeight = isBoss ? 1 : 0.85;
    const proximityWeight = isBoss ? 0.25 : 0.45;

    if (!host.downed) {
      const dx = host.x - enemy.x;
      const dy = host.y - enemy.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const score = isElite
        ? (state.threats.get(host.id) ?? 0) * threatWeight + Math.max(0, 650 - dist) * proximityWeight
        : dist;
      if (isElite ? score > bestScore : dist < bestDist) {
        bestId = host.id; bestX = host.x; bestY = host.y; bestDist = dist; bestScore = score;
      }
      if (state.targetId === host.id) {
        currentX = host.x; currentY = host.y; currentDist = dist; currentScore = score;
      }
    }

    for (let i = 0; i < remotes.length; i++) {
      const actor = remotes[i];
      if (actor.downed) continue;
      const dx = actor.x - enemy.x;
      const dy = actor.y - enemy.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const score = isElite
        ? (state.threats.get(actor.id) ?? 0) * threatWeight + Math.max(0, 650 - dist) * proximityWeight
        : dist;
      if (isElite ? score > bestScore : dist < bestDist) {
        bestId = actor.id; bestX = actor.x; bestY = actor.y; bestDist = dist; bestScore = score;
      }
      if (state.targetId === actor.id) {
        currentX = actor.x; currentY = actor.y; currentDist = dist; currentScore = score;
      }
    }

    if (!bestId) {
      out.x = host.x;
      out.y = host.y;
      return out;
    }

    const lockDuration = isBoss ? 2 : isElite ? 1.5 : 1.2;
    const hysteresis = isBoss ? 150 : 120;
    if (Number.isFinite(currentDist)) {
      if (isElite && bestScore < currentScore * 1.18 + 15) {
        out.x = currentX; out.y = currentY;
        return out;
      }
      if (!isElite && bestDist + hysteresis >= currentDist) {
        out.x = currentX; out.y = currentY;
        return out;
      }
    }

    state.targetId = bestId;
    state.lockTimer = lockDuration;
    out.x = bestX;
    out.y = bestY;
    return out;
  }

  private stateFor(enemy: Enemy, defaultTargetId: string): TargetState {
    let state = this.states.get(enemy);
    if (!state) {
      state = { targetId: defaultTargetId, lockTimer: 0, threats: new Map<string, number>() };
      this.states.set(enemy, state);
    }
    return state;
  }
}
