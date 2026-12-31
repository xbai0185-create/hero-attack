/**
 * W150+ adaptive performance budgets.
 * Keeps combat intensity, economy, and visual feedback intact while bounding
 * entity, bullet, pickup, particle, and network snapshot counts so both
 * Host and Guest remain completely smooth at W150-W500+.
 */
export const W150_BUDGET = {
  /** Max simultaneous live non-boss enemies (excess folds into elite HP/reward scaling) */
  maxLiveEnemiesHost: 140,
  /** Max enemy bullets simulated on host */
  maxEnemyBulletsHost: 180,
  /** Max player bullets simulated on host */
  maxPlayerBulletsHost: 220,
  /** Max gear/heal pickups before merging excess gear values */
  maxPickupsHost: 160,
  /** Max active particles in WeaponSystem */
  maxParticlesHost: 160,
  /** Max active floating damage numbers */
  maxFloatTextsHost: 48,

  /** Network binary snapshot caps per guest (viewport-prioritized) */
  netMaxEnemiesPerGuest: 96,
  netMaxEBulletsPerGuest: 72,
  netMaxPBulletsPerGuest: 64,
  netMaxPickupsPerGuest: 64,
  netMaxRingsPerGuest: 14,
  netMaxBeamsPerGuest: 16,
  netMaxSlashesPerGuest: 16,
  netMaxBoltsPerGuest: 18,
  netMaxFloatsPerGuest: 14,
  netMaxSfxPerGuest: 10,

  /** Adaptive sync interval based on live load (seconds) */
  syncIntervalNormal: 0.05,   // 20 Hz
  syncIntervalHeavy: 0.066,   // 15 Hz
  syncIntervalExtreme: 0.08,  // 12.5 Hz (W150+ extreme density, interpolated smoothly to 60+ fps on guest)

  /** Host WebRTC DataChannel bufferedAmount backpressure threshold (bytes) */
  backpressureBytes: 48 * 1024,
  /** Fast binary channel backpressure threshold (bytes) */
  fastBackpressureBytes: 24 * 1024
} as const;

export function pickSyncInterval(enemyCount: number, bulletCount: number): number {
  if (enemyCount >= 120 || bulletCount >= 240) return W150_BUDGET.syncIntervalExtreme;
  if (enemyCount >= 80 || bulletCount >= 120) return W150_BUDGET.syncIntervalHeavy;
  return W150_BUDGET.syncIntervalNormal;
}

/**
 * When a wave exceeds `maxLiveEnemiesHost`, compress extra spawns into higher
 * HP & reward multiplier instead of spawning laggy extra physics bodies.
 */
export function getWaveCompressionMult(wave: number, liveEnemies: number): number {
  if (wave < 25 || liveEnemies < W150_BUDGET.maxLiveEnemiesHost - 10) return 1;
  const waveScale = 1 + Math.max(0, wave - 25) * 0.018;
  return Math.min(8, waveScale);
}
