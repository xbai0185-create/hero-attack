/**
 * Zero-GC Spatial Hash Grid for O(1) neighbor queries in W150+ hordes.
 * Uses integer cell keys (no string concatenation) and pre-allocated bucket arrays.
 */
export interface SpatialBody {
  x: number;
  y: number;
  r: number;
}

export class SpatialGrid<T extends SpatialBody> {
  private readonly cellSize: number;
  private readonly invCellSize: number;
  private readonly buckets = new Map<number, T[]>();
  private readonly activeKeys: number[] = [];
  private readonly pool: T[][] = [];

  constructor(cellSize = 128) {
    this.cellSize = cellSize;
    this.invCellSize = 1 / cellSize;
  }

  private key(cx: number, cy: number): number {
    // Pack signed 16-bit cell coordinates into a single 32-bit int key (safe for +-4M px arenas)
    return ((cx + 32768) << 16) | ((cy + 32768) & 0xffff);
  }

  public clear(): void {
    for (let i = 0; i < this.activeKeys.length; i++) {
      const k = this.activeKeys[i];
      const arr = this.buckets.get(k);
      if (arr) {
        arr.length = 0;
        this.pool.push(arr);
      }
    }
    this.buckets.clear();
    this.activeKeys.length = 0;
  }

  public rebuild(items: readonly T[]): void {
    this.clear();
    const inv = this.invCellSize;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const cx = Math.floor(it.x * inv);
      const cy = Math.floor(it.y * inv);
      const k = this.key(cx, cy);
      let arr = this.buckets.get(k);
      if (!arr) {
        arr = this.pool.length > 0 ? this.pool.pop()! : [];
        this.buckets.set(k, arr);
        this.activeKeys.push(k);
      }
      arr.push(it);
    }
  }

  /**
   * Append all candidates whose cell overlaps the query circle (x, y, radius) into `out`.
   * Note: caller clears `out` before calling (or pass a reusable scratch array).
   */
  public queryCircle(x: number, y: number, radius: number, out: T[]): T[] {
    out.length = 0;
    const inv = this.invCellSize;
    const pad = radius + 48; // account for largest non-boss radius
    const minCx = Math.floor((x - pad) * inv);
    const maxCx = Math.floor((x + pad) * inv);
    const minCy = Math.floor((y - pad) * inv);
    const maxCy = Math.floor((y + pad) * inv);
    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const arr = this.buckets.get(this.key(cx, cy));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          out.push(arr[i]);
        }
      }
    }
    return out;
  }

  /**
   * Iterate candidates in the overlapping cells without allocating any array.
   * Return `false` from callback to stop early.
   */
  public forEachNear(x: number, y: number, radius: number, fn: (item: T) => boolean | void): void {
    const inv = this.invCellSize;
    const pad = radius + 48;
    const minCx = Math.floor((x - pad) * inv);
    const maxCx = Math.floor((x + pad) * inv);
    const minCy = Math.floor((y - pad) * inv);
    const maxCy = Math.floor((y + pad) * inv);
    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const arr = this.buckets.get(this.key(cx, cy));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          if (fn(arr[i]) === false) return;
        }
      }
    }
  }
}
