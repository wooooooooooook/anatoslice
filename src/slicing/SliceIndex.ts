import type * as THREE from 'three';

export interface AxisSlabTable {
  min: number;
  max: number;
  bins: number;
  invSpan: number;
  offsets: Uint32Array;
  triIds: Uint32Array;
}

export interface TriSlabIndex {
  triCount: number;
  bins: number;
  triangles: Float32Array;
  bounds: THREE.Box3;
  axes: [AxisSlabTable | null, AxisSlabTable | null, AxisSlabTable | null];
  normalTables: Map<string, AxisSlabTable>;
}

export interface SlabRange {
  triIds: Uint32Array;
  start: number;
  end: number;
}

const MIN_TRIS_FOR_INDEX = 96;
const indexCache = new WeakMap<Float32Array, TriSlabIndex | null>();

function buildAxisTable(
  triangles: Float32Array,
  triCount: number,
  axisIdx: 0 | 1 | 2,
  min: number,
  max: number,
  bins: number,
): AxisSlabTable {
  const span = Math.max(1e-6, max - min);
  const invSpan = bins / span;
  const counts = new Uint32Array(bins);
  const lastBin = bins - 1;

  // Pass 1: count triangle occurrences per slab bin
  for (let t = 0; t < triCount; t++) {
    const base = t * 9 + axisIdx;
    const c0 = triangles[base];
    const c1 = triangles[base + 3];
    const c2 = triangles[base + 6];
    let lo = c0;
    let hi = c0;
    if (c1 < lo) lo = c1;
    if (c1 > hi) hi = c1;
    if (c2 < lo) lo = c2;
    if (c2 > hi) hi = c2;

    let b0 = Math.floor((lo - min) * invSpan);
    let b1 = Math.floor((hi - min) * invSpan);
    if (b0 < 0) b0 = 0;
    else if (b0 > lastBin) b0 = lastBin;
    if (b1 < 0) b1 = 0;
    else if (b1 > lastBin) b1 = lastBin;

    for (let b = b0; b <= b1; b++) {
      counts[b]++;
    }
  }

  // Build CSR offsets
  const offsets = new Uint32Array(bins + 1);
  let total = 0;
  for (let b = 0; b < bins; b++) {
    offsets[b] = total;
    total += counts[b];
  }
  offsets[bins] = total;

  // Pass 2: fill triangle indices
  const triIds = new Uint32Array(total);
  const cursor = new Uint32Array(offsets.subarray(0, bins));

  for (let t = 0; t < triCount; t++) {
    const base = t * 9 + axisIdx;
    const c0 = triangles[base];
    const c1 = triangles[base + 3];
    const c2 = triangles[base + 6];
    let lo = c0;
    let hi = c0;
    if (c1 < lo) lo = c1;
    if (c1 > hi) hi = c1;
    if (c2 < lo) lo = c2;
    if (c2 > hi) hi = c2;

    let b0 = Math.floor((lo - min) * invSpan);
    let b1 = Math.floor((hi - min) * invSpan);
    if (b0 < 0) b0 = 0;
    else if (b0 > lastBin) b0 = lastBin;
    if (b1 < 0) b1 = 0;
    else if (b1 > lastBin) b1 = lastBin;

    for (let b = b0; b <= b1; b++) {
      triIds[cursor[b]++] = t;
    }
  }

  return { min, max, bins, invSpan, offsets, triIds };
}

function buildNormalTable(
  triangles: Float32Array,
  triCount: number,
  nx: number,
  ny: number,
  nz: number,
  bins: number,
): AxisSlabTable {
  let min = Infinity;
  let max = -Infinity;
  for (let t = 0; t < triCount; t++) {
    const base = t * 9;
    const p0 = triangles[base] * nx + triangles[base + 1] * ny + triangles[base + 2] * nz;
    const p1 = triangles[base + 3] * nx + triangles[base + 4] * ny + triangles[base + 5] * nz;
    const p2 = triangles[base + 6] * nx + triangles[base + 7] * ny + triangles[base + 8] * nz;
    if (p0 < min) min = p0;
    if (p0 > max) max = p0;
    if (p1 < min) min = p1;
    if (p1 > max) max = p1;
    if (p2 < min) min = p2;
    if (p2 > max) max = p2;
  }

  const span = Math.max(1e-6, max - min);
  const invSpan = bins / span;
  const counts = new Uint32Array(bins);
  const lastBin = bins - 1;

  for (let t = 0; t < triCount; t++) {
    const base = t * 9;
    const c0 = triangles[base] * nx + triangles[base + 1] * ny + triangles[base + 2] * nz;
    const c1 = triangles[base + 3] * nx + triangles[base + 4] * ny + triangles[base + 5] * nz;
    const c2 = triangles[base + 6] * nx + triangles[base + 7] * ny + triangles[base + 8] * nz;
    let lo = c0;
    let hi = c0;
    if (c1 < lo) lo = c1;
    if (c1 > hi) hi = c1;
    if (c2 < lo) lo = c2;
    if (c2 > hi) hi = c2;

    let b0 = Math.floor((lo - min) * invSpan);
    let b1 = Math.floor((hi - min) * invSpan);
    if (b0 < 0) b0 = 0;
    else if (b0 > lastBin) b0 = lastBin;
    if (b1 < 0) b1 = 0;
    else if (b1 > lastBin) b1 = lastBin;

    for (let b = b0; b <= b1; b++) {
      counts[b]++;
    }
  }

  const offsets = new Uint32Array(bins + 1);
  let total = 0;
  for (let b = 0; b < bins; b++) {
    offsets[b] = total;
    total += counts[b];
  }
  offsets[bins] = total;

  const triIds = new Uint32Array(total);
  const cursor = new Uint32Array(offsets.subarray(0, bins));

  for (let t = 0; t < triCount; t++) {
    const base = t * 9;
    const c0 = triangles[base] * nx + triangles[base + 1] * ny + triangles[base + 2] * nz;
    const c1 = triangles[base + 3] * nx + triangles[base + 4] * ny + triangles[base + 5] * nz;
    const c2 = triangles[base + 6] * nx + triangles[base + 7] * ny + triangles[base + 8] * nz;
    let lo = c0;
    let hi = c0;
    if (c1 < lo) lo = c1;
    if (c1 > hi) hi = c1;
    if (c2 < lo) lo = c2;
    if (c2 > hi) hi = c2;

    let b0 = Math.floor((lo - min) * invSpan);
    let b1 = Math.floor((hi - min) * invSpan);
    if (b0 < 0) b0 = 0;
    else if (b0 > lastBin) b0 = lastBin;
    if (b1 < 0) b1 = 0;
    else if (b1 > lastBin) b1 = lastBin;

    for (let b = b0; b <= b1; b++) {
      triIds[cursor[b]++] = t;
    }
  }

  return { min, max, bins, invSpan, offsets, triIds };
}

/**
 * Lazily constructs and caches a 3-axis + arbitrary-normal CSR slab index for a triangle buffer.
 * Keyed by WeakMap on the Float32Array so Geometry/LOD swaps stay zero-overhead
 * and GC automatically reclaims old LOD indices.
 */
export function getOrBuildSlabIndex(
  triangles: Float32Array,
  bounds: THREE.Box3,
): TriSlabIndex | null {
  const cached = indexCache.get(triangles);
  if (cached !== undefined) return cached;

  const triCount = Math.floor(triangles.length / 9);
  if (triCount < MIN_TRIS_FOR_INDEX) {
    indexCache.set(triangles, null);
    return null;
  }

  const bins = Math.min(256, Math.max(16, Math.ceil(Math.sqrt(triCount))));
  const index: TriSlabIndex = {
    triCount,
    bins,
    triangles,
    bounds,
    axes: [null, null, null],
    normalTables: new Map(),
  };

  indexCache.set(triangles, index);
  return index;
}

/**
 * Returns the CSR slice of triangle IDs whose span along `axisIdx` overlaps `position`.
 * Lazily builds the requested axis slab table on first query (3x faster first-touch & lower RAM).
 */
export function querySlabRange(
  index: TriSlabIndex,
  axisIdx: 0 | 1 | 2,
  position: number,
): SlabRange | null {
  let table = index.axes[axisIdx];
  if (!table) {
    const min = axisIdx === 0 ? index.bounds.min.x : axisIdx === 1 ? index.bounds.min.y : index.bounds.min.z;
    const max = axisIdx === 0 ? index.bounds.max.x : axisIdx === 1 ? index.bounds.max.y : index.bounds.max.z;
    table = buildAxisTable(index.triangles, index.triCount, axisIdx, min, max, index.bins);
    index.axes[axisIdx] = table;
  }
  const eps = 1e-4;
  if (position < table.min - eps || position > table.max + eps) return null;

  let b = Math.floor((position - table.min) * table.invSpan);
  if (b < 0) b = 0;
  else if (b >= table.bins) b = table.bins - 1;

  const start = table.offsets[b];
  const end = table.offsets[b + 1];
  if (start >= end) return null;
  return { triIds: table.triIds, start, end };
}

/**
 * Returns the CSR slice of triangle IDs whose projection onto unit normal `(nx, ny, nz)` overlaps `planeD`.
 */
export function queryNormalSlabRange(
  index: TriSlabIndex,
  nx: number,
  ny: number,
  nz: number,
  planeD: number,
): SlabRange | null {
  const key = `${Math.round(nx * 10000)},${Math.round(ny * 10000)},${Math.round(nz * 10000)}`;
  let table = index.normalTables.get(key);
  if (!table) {
    table = buildNormalTable(index.triangles, index.triCount, nx, ny, nz, index.bins);
    index.normalTables.set(key, table);
  }
  const eps = 1e-4;
  if (planeD < table.min - eps || planeD > table.max + eps) return null;

  let b = Math.floor((planeD - table.min) * table.invSpan);
  if (b < 0) b = 0;
  else if (b >= table.bins) b = table.bins - 1;

  const start = table.offsets[b];
  const end = table.offsets[b + 1];
  if (start >= end) return null;
  return { triIds: table.triIds, start, end };
}
