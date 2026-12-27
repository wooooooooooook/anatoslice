import type {
  AnatomyEntry,
  PolygonLoop,
  SliceAxis,
  SliceBasis,
  SlicedStructure,
  Vec2,
} from '../anatomy/types.ts';

/**
 * Returns the 3D plane basis and clinical compass labels for a given slice axis.
 * Axial follows standard anatomical / CT convention (viewed from feet upward):
 *   Top = Anterior (+Z), Bottom = Posterior (-Z)
 *   Left = Lateral / Patient Right (-X), Right = Medial (+X)
 */
export function getSliceBasis(axis: SliceAxis, position: number, flipped = false): SliceBasis {
  const s = flipped ? -1 : 1;
  if (axis === 'axial') {
    return {
      axis,
      position,
      planeNormal: [0, -1 * s, 0],
      origin: [0, position, 0],
      uAxis: [1, 0, 0],
      vAxis: [0, 0, 1],
      labels: {
        top: '앞 (Anterior)',
        bottom: '뒤 (Posterior)',
        left: '가쪽 (Lateral)',
        right: '안쪽 (Medial)',
        topCode: 'A',
        bottomCode: 'P',
        leftCode: 'L',
        rightCode: 'M',
      },
    };
  }

  if (axis === 'sagittal') {
    return {
      axis,
      position,
      planeNormal: [1 * s, 0, 0],
      origin: [position, 0, 0],
      uAxis: [0, 0, 1],
      vAxis: [0, 1, 0],
      labels: {
        top: '위 (Superior)',
        bottom: '아래 (Inferior)',
        left: '뒤 (Posterior)',
        right: '앞 (Anterior)',
        topCode: 'S',
        bottomCode: 'I',
        leftCode: 'P',
        rightCode: 'A',
      },
    };
  }

  return {
    axis,
    position,
    planeNormal: [0, 0, -1 * s],
    origin: [0, 0, position],
    uAxis: [1, 0, 0],
    vAxis: [0, 1, 0],
    labels: {
      top: '위 (Superior)',
      bottom: '아래 (Inferior)',
      left: '가쪽 (Lateral)',
      right: '안쪽 (Medial)',
      topCode: 'S',
      bottomCode: 'I',
      leftCode: 'L',
      rightCode: 'M',
    },
  };
}

interface Segment2D {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  keyA: string;
  keyB: string;
  used: boolean;
}

const QUANTIZE = 10000; // 0.1 mm snapping grid for real scan meshes

function quantKey(u: number, v: number): string {
  return `${Math.round(u * QUANTIZE)},${Math.round(v * QUANTIZE)}`;
}

function signedArea(pts: Vec2[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p0 = pts[i];
    const p1 = pts[(i + 1) % pts.length];
    a += p0.u * p1.v - p1.u * p0.v;
  }
  return a * 0.5;
}

function chainLength(pts: Vec2[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i].u - pts[i - 1].u, pts[i].v - pts[i - 1].v);
  }
  return len;
}

function makeLoop(pts: Vec2[]): PolygonLoop | null {
  if (pts.length < 3) return null;
  const area = signedArea(pts);
  if (Math.abs(area) < 8e-8) return null;

  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  let cx = 0;
  let cy = 0;
  let crossSum = 0;

  for (let i = 0; i < pts.length; i++) {
    const p0 = pts[i];
    const p1 = pts[(i + 1) % pts.length];
    if (p0.u < minU) minU = p0.u;
    if (p0.u > maxU) maxU = p0.u;
    if (p0.v < minV) minV = p0.v;
    if (p0.v > maxV) maxV = p0.v;
    const f = p0.u * p1.v - p1.u * p0.v;
    cx += (p0.u + p1.u) * f;
    cy += (p0.v + p1.v) * f;
    crossSum += f;
  }

  let centroid: Vec2;
  if (Math.abs(crossSum) > 1e-10) {
    centroid = { u: cx / (3 * crossSum), v: cy / (3 * crossSum) };
  } else {
    centroid = { u: (minU + maxU) * 0.5, v: (minV + maxV) * 0.5 };
  }

  return {
    points: pts,
    area,
    centroid,
    minU,
    maxU,
    minV,
    maxV,
  };
}

/**
 * Slices a single AnatomyEntry against an axis-aligned plane.
 * Pass 1: Quantized hash stitching (0.1 mm).
 * Pass 2: Greedy nearest-endpoint open-chain merging (<= 3.5 mm) + near-closed loop sealing.
 */
export function sliceEntry(entry: AnatomyEntry, basis: SliceBasis): SlicedStructure | null {
  const { axis, position, uAxis, vAxis } = basis;
  const b = entry.bounds;

  if (axis === 'axial' && (position < b.min.y - 1e-4 || position > b.max.y + 1e-4)) return null;
  if (axis === 'sagittal' && (position < b.min.x - 1e-4 || position > b.max.x + 1e-4)) return null;
  if (axis === 'coronal' && (position < b.min.z - 1e-4 || position > b.max.z + 1e-4)) return null;

  const tris = entry.triangles;
  const triCount = tris.length / 9;
  const segments: Segment2D[] = [];
  const adj = new Map<string, number[]>();

  const axisIdx = axis === 'sagittal' ? 0 : axis === 'axial' ? 1 : 2;
  const ux = uAxis[0], uy = uAxis[1], uz = uAxis[2];
  const vx = vAxis[0], vy = vAxis[1], vz = vAxis[2];
  const eps = 1e-6;

  for (let i = 0; i < triCount; i++) {
    const base = i * 9;
    const x0 = tris[base], y0 = tris[base + 1], z0 = tris[base + 2];
    const x1 = tris[base + 3], y1 = tris[base + 4], z1 = tris[base + 5];
    const x2 = tris[base + 6], y2 = tris[base + 7], z2 = tris[base + 8];

    const c0 = axisIdx === 0 ? x0 : axisIdx === 1 ? y0 : z0;
    const c1 = axisIdx === 0 ? x1 : axisIdx === 1 ? y1 : z1;
    const c2 = axisIdx === 0 ? x2 : axisIdx === 1 ? y2 : z2;

    let d0 = c0 - position;
    let d1 = c1 - position;
    let d2 = c2 - position;
    if (Math.abs(d0) < eps) d0 = eps;
    if (Math.abs(d1) < eps) d1 = eps;
    if (Math.abs(d2) < eps) d2 = eps;

    const s0 = d0 > 0;
    const s1 = d1 > 0;
    const s2 = d2 > 0;
    if (s0 === s1 && s1 === s2) continue;

    let pCount = 0;
    let ax = 0, ay = 0, bx = 0, by = 0;
    const addEdge = (
      px: number, py: number, pz: number, dp: number,
      qx: number, qy: number, qz: number, dq: number,
    ) => {
      const t = dp / (dp - dq);
      const ix = px + (qx - px) * t;
      const iy = py + (qy - py) * t;
      const iz = pz + (qz - pz) * t;
      const u = ix * ux + iy * uy + iz * uz;
      const v = ix * vx + iy * vy + iz * vz;
      if (pCount === 0) {
        ax = u; ay = v; pCount = 1;
      } else {
        bx = u; by = v; pCount = 2;
      }
    };

    if (s0 !== s1) addEdge(x0, y0, z0, d0, x1, y1, z1, d1);
    if (s1 !== s2) addEdge(x1, y1, z1, d1, x2, y2, z2, d2);
    if (s2 !== s0 && pCount < 2) addEdge(x2, y2, z2, d2, x0, y0, z0, d0);

    if (pCount < 2) continue;
    const dx = bx - ax;
    const dy = by - ay;
    if (dx * dx + dy * dy < 1e-10) continue;

    const keyA = quantKey(ax, ay);
    const keyB = quantKey(bx, by);
    if (keyA === keyB) continue;

    const segIdx = segments.length;
    segments.push({ ax, ay, bx, by, keyA, keyB, used: false });

    let listA = adj.get(keyA);
    if (!listA) { listA = []; adj.set(keyA, listA); }
    listA.push(segIdx);

    let listB = adj.get(keyB);
    if (!listB) { listB = []; adj.set(keyB, listB); }
    listB.push(segIdx);
  }

  if (segments.length === 0) return null;

  const loops: PolygonLoop[] = [];
  const openChains: Vec2[][] = [];

  for (let i = 0; i < segments.length; i++) {
    if (segments[i].used) continue;

    const seg0 = segments[i];
    seg0.used = true;
    const pts: Vec2[] = [
      { u: seg0.ax, v: seg0.ay },
      { u: seg0.bx, v: seg0.by },
    ];
    let headKey = seg0.keyA;
    let tailKey = seg0.keyB;
    let safety = segments.length + 4;

    while (tailKey !== headKey && safety-- > 0) {
      const candidates = adj.get(tailKey);
      if (!candidates) break;
      let nextIdx = -1;
      for (const ci of candidates) {
        if (!segments[ci].used) { nextIdx = ci; break; }
      }
      if (nextIdx === -1) break;
      const ns = segments[nextIdx];
      ns.used = true;
      if (ns.keyA === tailKey) {
        pts.push({ u: ns.bx, v: ns.by });
        tailKey = ns.keyB;
      } else {
        pts.push({ u: ns.ax, v: ns.ay });
        tailKey = ns.keyA;
      }
    }

    if (tailKey !== headKey) {
      safety = segments.length + 4;
      while (tailKey !== headKey && safety-- > 0) {
        const candidates = adj.get(headKey);
        if (!candidates) break;
        let nextIdx = -1;
        for (const ci of candidates) {
          if (!segments[ci].used) { nextIdx = ci; break; }
        }
        if (nextIdx === -1) break;
        const ns = segments[nextIdx];
        ns.used = true;
        if (ns.keyA === headKey) {
          pts.unshift({ u: ns.bx, v: ns.by });
          headKey = ns.keyB;
        } else {
          pts.unshift({ u: ns.ax, v: ns.ay });
          headKey = ns.keyA;
        }
      }
    }

    if (tailKey === headKey && pts.length > 3) {
      pts.pop();
      const loop = makeLoop(pts);
      if (loop) loops.push(loop);
    } else if (pts.length >= 2) {
      openChains.push(pts);
    }
  }

  // Pass 2: Merge nearby open chains (<= 3.5 mm) from real non-watertight Blender meshes
  const MERGE_TOL = 0.0035;
  let mergedAny = true;
  while (mergedAny && openChains.length > 1) {
    mergedAny = false;
    for (let i = 0; i < openChains.length; i++) {
      const a = openChains[i];
      if (!a) continue;
      const aEnd = a[a.length - 1];
      let bestJ = -1;
      let bestDist = MERGE_TOL;
      let reverseJ = false;

      for (let j = i + 1; j < openChains.length; j++) {
        const b = openChains[j];
        if (!b) continue;
        const dStart = Math.hypot(aEnd.u - b[0].u, aEnd.v - b[0].v);
        if (dStart < bestDist) {
          bestDist = dStart;
          bestJ = j;
          reverseJ = false;
        }
        const bEnd = b[b.length - 1];
        const dEnd = Math.hypot(aEnd.u - bEnd.u, aEnd.v - bEnd.v);
        if (dEnd < bestDist) {
          bestDist = dEnd;
          bestJ = j;
          reverseJ = true;
        }
      }

      if (bestJ !== -1) {
        const b = openChains[bestJ];
        if (reverseJ) b.reverse();
        a.push(...b);
        openChains.splice(bestJ, 1);
        mergedAny = true;
        break;
      }
    }
  }

  for (const chain of openChains) {
    if (chain.length < 3) continue;
    const gap = Math.hypot(
      chain[0].u - chain[chain.length - 1].u,
      chain[0].v - chain[chain.length - 1].v,
    );
    const len = chainLength(chain);
    if (gap < 0.008 || (len > 0 && gap < len * 0.16)) {
      const loop = makeLoop(chain);
      if (loop) loops.push(loop);
    }
  }

  if (loops.length === 0) return null;
  loops.sort((a, b) => Math.abs(b.area) - Math.abs(a.area));

  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  let totalArea = 0, cu = 0, cv = 0;
  for (const l of loops) {
    if (l.minU < minU) minU = l.minU;
    if (l.maxU > maxU) maxU = l.maxU;
    if (l.minV < minV) minV = l.minV;
    if (l.maxV > maxV) maxV = l.maxV;
    const a = Math.abs(l.area);
    totalArea += a;
    cu += l.centroid.u * a;
    cv += l.centroid.v * a;
  }

  return {
    entry,
    loops,
    outerArea: totalArea,
    centroid: { u: cu / totalArea, v: cv / totalArea },
    minU,
    maxU,
    minV,
    maxV,
  };
}

// ==================== Fixed Symmetrical & Visibility-Independent Skin Envelope ====================

function cross2D(o: Vec2, a: Vec2, b: Vec2): number {
  return (a.u - o.u) * (b.v - o.v) - (a.v - o.v) * (b.u - o.u);
}

/**
 * Andrew's Monotone Chain 2D Convex Hull returning CCW vertex loop.
 */
function convexHullCCW(points: Vec2[]): Vec2[] {
  if (points.length <= 3) return points.slice();
  const sorted = points
    .slice()
    .sort((a, b) => (a.u === b.u ? a.v - b.v : a.u - b.u));

  const lower: Vec2[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross2D(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }

  const upper: Vec2[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross2D(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }

  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/**
 * Inflates a CCW convex polygon outward along averaged adjacent outward edge normals.
 */
function inflateCCW(poly: Vec2[], offset: number): Vec2[] {
  const n = poly.length;
  if (n < 3) return poly;
  const out: Vec2[] = new Array(n);

  for (let i = 0; i < n; i++) {
    const prev = poly[(i - 1 + n) % n];
    const curr = poly[i];
    const next = poly[(i + 1) % n];

    const e1u = curr.u - prev.u;
    const e1v = curr.v - prev.v;
    const l1 = Math.hypot(e1u, e1v) || 1;
    // Outward normal for CCW edge (e1u, e1v) is (e1v, -e1u)
    const n1u = e1v / l1;
    const n1v = -e1u / l1;

    const e2u = next.u - curr.u;
    const e2v = next.v - curr.v;
    const l2 = Math.hypot(e2u, e2v) || 1;
    const n2u = e2v / l2;
    const n2v = -e2u / l2;

    let nu = n1u + n2u;
    let nv = n1v + n2v;
    const nl = Math.hypot(nu, nv);
    if (nl < 1e-6) {
      nu = n1u;
      nv = n1v;
    } else {
      nu /= nl;
      nv /= nl;
    }

    // Clamp miter scale lightly so sharp corners stay smooth
    const dot = n1u * nu + n1v * nv;
    const scale = offset / Math.max(0.65, dot);
    out[i] = { u: curr.u + nu * scale, v: curr.v + nv * scale };
  }
  return out;
}

/**
 * Chaikin corner-cutting smoothing for closed polygon loops.
 */
function chaikinSmoothClosed(poly: Vec2[], passes: number): Vec2[] {
  let curr = poly;
  for (let p = 0; p < passes; p++) {
    if (curr.length < 3) break;
    const next: Vec2[] = [];
    const n = curr.length;
    for (let i = 0; i < n; i++) {
      const a = curr[i];
      const b = curr[(i + 1) % n];
      next.push(
        { u: a.u * 0.75 + b.u * 0.25, v: a.v * 0.75 + b.v * 0.25 },
        { u: a.u * 0.25 + b.u * 0.75, v: a.v * 0.25 + b.v * 0.75 },
      );
    }
    curr = next;
  }
  return curr;
}

function getAxialFatPadding(yPos: number): number {
  if (yPos >= 0.785) return 0.010; // Pelvis / hip
  if (yPos >= 0.50) return 0.0085; // Thigh
  if (yPos >= 0.14) return 0.006; // Knee / calf
  return 0.004; // Ankle / foot
}

function computeAxialSkinEnvelope(allSlices: SlicedStructure[], position: number): Vec2[] {
  const pts: Vec2[] = [];
  const isPelvisHip = position >= 0.785;

  for (const s of allSlices) {
    const sys = s.entry.meta.system;
    if (sys !== 'bone' && sys !== 'muscle' && sys !== 'ligament') continue;

    for (const l of s.loops) {
      const step = Math.max(1, Math.floor(l.points.length / 48));
      for (let i = 0; i < l.points.length; i += step) {
        const p = l.points[i];
        if (isPelvisHip) {
          pts.push(p);
          // Symmetrize right-side anatomy across midline u = 0 so unilateral gluteal/hip muscles
          // never produce an asymmetric lopsided pelvis/hip skin contour.
          if (p.u < 0) {
            pts.push({ u: -p.u, v: p.v });
          }
        } else {
          // Right lower limb strictly (avoid stray midline crossover)
          if (p.u <= 0.015) {
            pts.push(p);
          }
        }
      }
    }
  }

  if (pts.length < 4) return [];

  const hull = convexHullCCW(pts);
  if (hull.length < 3) return [];

  const fatPad = getAxialFatPadding(position);
  const inflated = inflateCCW(hull, fatPad);
  // 3 Chaikin passes create a smooth organic epidermis contour
  return chaikinSmoothClosed(inflated, 3);
}

/**
 * Computes a concave Y-band silhouette envelope for Sagittal and Coronal planes
 * so the L-shaped leg + foot never gets bridged across the front of the ankle.
 */
function computeProfileSkinEnvelope(allSlices: SlicedStructure[]): Vec2[] {
  const pts: Vec2[] = [];
  let minV = Infinity;
  let maxV = -Infinity;

  for (const s of allSlices) {
    const sys = s.entry.meta.system;
    if (sys !== 'bone' && sys !== 'muscle' && sys !== 'ligament') continue;
    for (const l of s.loops) {
      const step = Math.max(1, Math.floor(l.points.length / 40));
      for (let i = 0; i < l.points.length; i += step) {
        const p = l.points[i];
        pts.push(p);
        if (p.v < minV) minV = p.v;
        if (p.v > maxV) maxV = p.v;
      }
    }
  }

  if (pts.length < 6 || !Number.isFinite(minV) || maxV - minV < 0.02) return [];

  const bands = 56;
  const bandH = (maxV - minV) / bands;
  const minUArr = new Float32Array(bands).fill(Infinity);
  const maxUArr = new Float32Array(bands).fill(-Infinity);
  const populated = new Uint8Array(bands);

  for (const p of pts) {
    const idx = Math.min(bands - 1, Math.max(0, Math.floor((p.v - minV) / bandH)));
    if (p.u < minUArr[idx]) minUArr[idx] = p.u;
    if (p.u > maxUArr[idx]) maxUArr[idx] = p.u;
    populated[idx] = 1;
  }

  // Gather populated bands & fill small gaps linearly
  const validIdx: number[] = [];
  for (let i = 0; i < bands; i++) {
    if (populated[i]) validIdx.push(i);
  }
  if (validIdx.length < 3) return [];

  const first = validIdx[0];
  const last = validIdx[validIdx.length - 1];
  for (let k = 0; k < validIdx.length - 1; k++) {
    const i0 = validIdx[k];
    const i1 = validIdx[k + 1];
    if (i1 - i0 > 1) {
      for (let j = i0 + 1; j < i1; j++) {
        const t = (j - i0) / (i1 - i0);
        minUArr[j] = minUArr[i0] + (minUArr[i1] - minUArr[i0]) * t;
        maxUArr[j] = maxUArr[i0] + (maxUArr[i1] - maxUArr[i0]) * t;
        populated[j] = 1;
      }
    }
  }

  // Add subtle anatomical subcutaneous padding + 3-tap moving-average smoothing
  const pad = 0.0065;
  const leftSmooth: Vec2[] = [];
  const rightSmooth: Vec2[] = [];

  for (let i = first; i <= last; i++) {
    const v = minV + (i + 0.5) * bandH;
    const iPrev = Math.max(first, i - 1);
    const iNext = Math.min(last, i + 1);
    const lo = (minUArr[iPrev] * 0.25 + minUArr[i] * 0.5 + minUArr[iNext] * 0.25) - pad;
    const hi = (maxUArr[iPrev] * 0.25 + maxUArr[i] * 0.5 + maxUArr[iNext] * 0.25) + pad;
    leftSmooth.push({ u: lo, v });
    rightSmooth.push({ u: hi, v });
  }

  // Assemble closed loop: right edge bottom->top, left edge top->bottom
  const rawLoop: Vec2[] = [
    { u: (leftSmooth[0].u + rightSmooth[0].u) * 0.5, v: Math.max(0.001, minV - 0.004) },
    ...rightSmooth,
    { u: (leftSmooth[leftSmooth.length - 1].u + rightSmooth[rightSmooth.length - 1].u) * 0.5, v: maxV + 0.006 },
  ];
  for (let i = leftSmooth.length - 1; i >= 0; i--) {
    rawLoop.push(leftSmooth[i]);
  }

  return chaikinSmoothClosed(rawLoop, 2);
}

export interface CrossSectionResult {
  basis: SliceBasis;
  slices: SlicedStructure[]; // Visible structures only (for 3D caps & colored 2D overlay)
  allSlices: SlicedStructure[]; // ALL structures regardless of visibility (for skin contour & CT/MRI/US base)
  skinEnvelope: Vec2[]; // Symmetrized, visibility-independent subcutaneous skin contour
}

export function computeCrossSection(
  entries: AnatomyEntry[],
  axis: SliceAxis,
  position: number,
  flipped = false,
): CrossSectionResult {
  const basis = getSliceBasis(axis, position, flipped);
  const allSlices: SlicedStructure[] = [];
  const visibleSlices: SlicedStructure[] = [];

  for (const entry of entries) {
    if (entry.meta.system === 'skin') continue;
    const sliced = sliceEntry(entry, basis);
    if (!sliced) continue;
    allSlices.push(sliced);
    if (entry.mesh.visible) {
      visibleSlices.push(sliced);
    }
  }

  const skinEnvelope =
    axis === 'axial'
      ? computeAxialSkinEnvelope(allSlices, position)
      : computeProfileSkinEnvelope(allSlices);

  return { basis, slices: visibleSlices, allSlices, skinEnvelope };
}

export function pointInSlicedStructure(u: number, v: number, sliced: SlicedStructure): boolean {
  if (u < sliced.minU || u > sliced.maxU || v < sliced.minV || v > sliced.maxV) return false;
  let inside = false;
  for (const loop of sliced.loops) {
    if (u < loop.minU || u > loop.maxU || v < loop.minV || v > loop.maxV) continue;
    const pts = loop.points;
    let loopInside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i].u, yi = pts[i].v;
      const xj = pts[j].u, yj = pts[j].v;
      const intersect = yi > v !== yj > v && u < ((xj - xi) * (v - yi)) / (yj - yi + 1e-12) + xi;
      if (intersect) loopInside = !loopInside;
    }
    if (loopInside) inside = !inside;
  }
  return inside;
}
