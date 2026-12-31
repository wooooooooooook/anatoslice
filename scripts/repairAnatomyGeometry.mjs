import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { KHRDracoMeshCompression } from '@gltf-transform/extensions';
import { draco } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const MODELS_DIR = path.join(ROOT, 'public', 'models');
const MANIFEST_PATH = path.join(MODELS_DIR, 'lower_limb_manifest.json');

const BONE_OBSTACLE_NAMES = new Set(['Femur', 'Tibia', 'Fibula', 'Hip bone', 'Sacrum', 'Patella']);

const TARGET_GAP = 0.0006; // 0.6 mm contact separation clearance
const MUSCLE_ITERS = 28;
const YZ_CELL_SIZE = 0.0025; // 2.5 mm for +X raycast grid
const HASH_CELL_SIZE = 0.005; // 5.0 mm for 3D closest-point spatial hash

// Target anatomical seating centers on right knee tibial plateaus (-X = lateral, +X = medial)
const MENISCUS_TARGETS = {
  ll_jg_063: { name: 'Lateral meniscus', targetX: -0.0968, targetZ: -0.0285 },
  ll_jg_069: { name: 'Medial meniscus', targetX: -0.0532, targetZ: -0.0336 },
};

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function computeBounds(pos) {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] };
}

function boxesOverlap(a, b, pad = 0) {
  return (
    a.max[0] + pad >= b.min[0] &&
    b.max[0] + pad >= a.min[0] &&
    a.max[1] + pad >= b.min[1] &&
    b.max[1] + pad >= a.min[1] &&
    a.max[2] + pad >= b.min[2] &&
    b.max[2] + pad >= a.min[2]
  );
}

function computeCentroidXZ(pos) {
  const n = pos.length / 3;
  let sx = 0, sy = 0, sz = 0;
  for (let i = 0; i < pos.length; i += 3) {
    sx += pos[i];
    sy += pos[i + 1];
    sz += pos[i + 2];
  }
  return [sx / n, sy / n, sz / n];
}

function computeSignedVolume(pos, idx) {
  let vol = 0;
  const nTri = idx.length / 3;
  for (let t = 0; t < nTri; t++) {
    const a = idx[t * 3] * 3;
    const b = idx[t * 3 + 1] * 3;
    const c = idx[t * 3 + 2] * 3;
    const ax = pos[a], ay = pos[a + 1], az = pos[a + 2];
    const bx = pos[b], by = pos[b + 1], bz = pos[b + 2];
    const cx = pos[c], cy = pos[c + 1], cz = pos[c + 2];
    vol += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
  }
  return vol;
}

function countOpenEdges(idx) {
  const edges = new Set();
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    edges.add(`${a}>${b}`);
    edges.add(`${b}>${c}`);
    edges.add(`${c}>${a}`);
  }
  let open = 0;
  for (const e of edges) {
    const sep = e.indexOf('>');
    const rev = `${e.slice(sep + 1)}>${e.slice(0, sep)}`;
    if (!edges.has(rev)) open++;
  }
  return { open, total: edges.size };
}

function computeVertexNormals(pos, idx, outNormals = null) {
  const normals = outNormals || new Float32Array(pos.length);
  normals.fill(0);
  const nTri = idx.length / 3;
  for (let t = 0; t < nTri; t++) {
    const ia = idx[t * 3] * 3;
    const ib = idx[t * 3 + 1] * 3;
    const ic = idx[t * 3 + 2] * 3;
    const ux = pos[ib] - pos[ia], uy = pos[ib + 1] - pos[ia + 1], uz = pos[ib + 2] - pos[ia + 2];
    const vx = pos[ic] - pos[ia], vy = pos[ic + 1] - pos[ia + 1], vz = pos[ic + 2] - pos[ia + 2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    normals[ia] += nx; normals[ia + 1] += ny; normals[ia + 2] += nz;
    normals[ib] += nx; normals[ib + 1] += ny; normals[ib + 2] += nz;
    normals[ic] += nx; normals[ic + 1] += ny; normals[ic + 2] += nz;
  }
  for (let i = 0; i < normals.length; i += 3) {
    const len = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
    if (len > 1e-12) {
      normals[i] /= len;
      normals[i + 1] /= len;
      normals[i + 2] /= len;
    } else {
      normals[i] = 0;
      normals[i + 1] = 1;
      normals[i + 2] = 0;
    }
  }
  return normals;
}

function buildAdjacency(vertCount, idx) {
  const nbrSets = Array.from({ length: vertCount }, () => new Set());
  const incTris = Array.from({ length: vertCount }, () => []);
  const nTri = idx.length / 3;
  for (let t = 0; t < nTri; t++) {
    const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
    nbrSets[a].add(b); nbrSets[a].add(c);
    nbrSets[b].add(a); nbrSets[b].add(c);
    nbrSets[c].add(a); nbrSets[c].add(b);
    incTris[a].push(t);
    incTris[b].push(t);
    incTris[c].push(t);
  }
  const neighbors = nbrSets.map((s) => Array.from(s));
  return { neighbors, incTris };
}

function buildYZGrid(pos, idx, bounds) {
  const minY = bounds.min[1] - 1e-4;
  const minZ = bounds.min[2] - 1e-4;
  const ny = Math.max(1, Math.min(256, Math.ceil((bounds.max[1] - minY + 2e-4) / YZ_CELL_SIZE)));
  const nz = Math.max(1, Math.min(256, Math.ceil((bounds.max[2] - minZ + 2e-4) / YZ_CELL_SIZE)));
  const stepY = (bounds.max[1] - minY + 2e-4) / ny;
  const stepZ = (bounds.max[2] - minZ + 2e-4) / nz;
  const cells = Array.from({ length: ny * nz }, () => []);

  const nTri = idx.length / 3;
  for (let t = 0; t < nTri; t++) {
    const ia = idx[t * 3] * 3, ib = idx[t * 3 + 1] * 3, ic = idx[t * 3 + 2] * 3;
    const tMinY = Math.min(pos[ia + 1], pos[ib + 1], pos[ic + 1]);
    const tMaxY = Math.max(pos[ia + 1], pos[ib + 1], pos[ic + 1]);
    const tMinZ = Math.min(pos[ia + 2], pos[ib + 2], pos[ic + 2]);
    const tMaxZ = Math.max(pos[ia + 2], pos[ib + 2], pos[ic + 2]);
    const iy0 = clamp(Math.floor((tMinY - minY) / stepY), 0, ny - 1);
    const iy1 = clamp(Math.floor((tMaxY - minY) / stepY), 0, ny - 1);
    const iz0 = clamp(Math.floor((tMinZ - minZ) / stepZ), 0, nz - 1);
    const iz1 = clamp(Math.floor((tMaxZ - minZ) / stepZ), 0, nz - 1);
    for (let iy = iy0; iy <= iy1; iy++) {
      const row = iy * nz;
      for (let iz = iz0; iz <= iz1; iz++) {
        cells[row + iz].push(t);
      }
    }
  }
  return { minY, minZ, ny, nz, stepY, stepZ, cells };
}

function buildSpatialHash(pos, idx) {
  const map = new Map();
  const inv = 1 / HASH_CELL_SIZE;
  const nTri = idx.length / 3;
  for (let t = 0; t < nTri; t++) {
    const ia = idx[t * 3] * 3, ib = idx[t * 3 + 1] * 3, ic = idx[t * 3 + 2] * 3;
    const x0 = Math.floor(Math.min(pos[ia], pos[ib], pos[ic]) * inv);
    const x1 = Math.floor(Math.max(pos[ia], pos[ib], pos[ic]) * inv);
    const y0 = Math.floor(Math.min(pos[ia + 1], pos[ib + 1], pos[ic + 1]) * inv);
    const y1 = Math.floor(Math.max(pos[ia + 1], pos[ib + 1], pos[ic + 1]) * inv);
    const z0 = Math.floor(Math.min(pos[ia + 2], pos[ib + 2], pos[ic + 2]) * inv);
    const z1 = Math.floor(Math.max(pos[ia + 2], pos[ib + 2], pos[ic + 2]) * inv);
    // Avoid blowing up hash table on gigantic degenerate triangles
    if ((x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) > 125) {
      // Insert centroid cell fallback (coarse safety)
      const cx = Math.floor(((pos[ia] + pos[ib] + pos[ic]) / 3) * inv);
      const cy = Math.floor(((pos[ia + 1] + pos[ib + 1] + pos[ic + 1]) / 3) * inv);
      const cz = Math.floor(((pos[ia + 2] + pos[ib + 2] + pos[ic + 2]) / 3) * inv);
      const key = ((cx + 512) * 1024 + (cy + 512)) * 1024 + (cz + 512);
      let list = map.get(key);
      if (!list) { list = []; map.set(key, list); }
      list.push(t);
      continue;
    }
    for (let ix = x0; ix <= x1; ix++) {
      for (let iy = y0; iy <= y1; iy++) {
        for (let iz = z0; iz <= z1; iz++) {
          const key = ((ix + 512) * 1024 + (iy + 512)) * 1024 + (iz + 512);
          let list = map.get(key);
          if (!list) { list = []; map.set(key, list); }
          list.push(t);
        }
      }
    }
  }
  return map;
}

function hashKey(ix, iy, iz) {
  return ((ix + 512) * 1024 + (iy + 512)) * 1024 + (iz + 512);
}

function getSlabCentroidXZ(rec, yVal, halfBand = 0.025) {
  const bin = Math.round(yVal * 100);
  let cached = rec.slabCache.get(bin);
  if (cached) return cached;
  const p = rec.pos;
  const y0 = yVal - halfBand;
  const y1 = yVal + halfBand;
  let sx = 0, sz = 0, cnt = 0;
  for (let i = 0; i < p.length; i += 3) {
    const y = p[i + 1];
    if (y >= y0 && y <= y1) {
      sx += p[i];
      sz += p[i + 2];
      cnt++;
    }
  }
  if (cnt >= 3) {
    cached = [sx / cnt, sz / cnt];
  } else {
    const c = computeCentroidXZ(p);
    cached = [c[0], c[2]];
  }
  rec.slabCache.set(bin, cached);
  return cached;
}

function computeGuardedEscape(fromRec, toRec, px, py, pz, fallbackNx, fallbackNy, fallbackNz) {
  const cp = closestPointOnMesh(toRec, px, py, pz);
  let ex = cp.x - px, ey = cp.y - py, ez = cp.z - pz;
  let d = Math.hypot(ex, ey, ez);
  if (d > 1e-7) {
    ex /= d; ey /= d; ez /= d;
  } else {
    ex = -fallbackNx; ey = -fallbackNy; ez = -fallbackNz;
  }
  // Pass-through guard: if closestPoint points opposite to local horizontal centerline separation,
  // retract back toward own muscle belly instead of pushing further out the far side.
  const cA = getSlabCentroidXZ(fromRec, py);
  const cB = getSlabCentroidXZ(toRec, py);
  let sepX = cA[0] - cB[0];
  let sepZ = cA[1] - cB[1];
  const sepLen = Math.hypot(sepX, sepZ);
  if (sepLen > 1e-4) {
    sepX /= sepLen;
    sepZ /= sepLen;
    if (ex * sepX + ez * sepZ < 0) {
      ex = sepX;
      ey = 0;
      ez = sepZ;
      d = Math.max(d, 0.004);
    }
  }
  return { ex, ey, ez, d };
}

function prepareMeshRecord(id, nameEn, pos, idx, extras = {}) {
  const bounds = computeBounds(pos);
  const normals = computeVertexNormals(pos, idx);
  const nTri = idx.length / 3;
  const yzGrid = buildYZGrid(pos, idx, bounds);
  const spatialHash = buildSpatialHash(pos, idx);
  const stamp = new Int32Array(nTri);
  return {
    id,
    nameEn,
    pos,
    idx,
    normals,
    bounds,
    yzGrid,
    spatialHash,
    slabCache: new Map(),
    stamp,
    stampVal: 1,
    vertCount: pos.length / 3,
    triCount: nTri,
    ...extras,
  };
}

function rebuildMeshSpatial(rec) {
  rec.bounds = computeBounds(rec.pos);
  computeVertexNormals(rec.pos, rec.idx, rec.normals);
  rec.yzGrid = buildYZGrid(rec.pos, rec.idx, rec.bounds);
  rec.spatialHash = buildSpatialHash(rec.pos, rec.idx);
  rec.slabCache.clear();
}

function pointInsideMesh(rec, px, py, pz) {
  const b = rec.bounds;
  if (px < b.min[0] || px > b.max[0] || py < b.min[1] || py > b.max[1] || pz < b.min[2] || pz > b.max[2]) {
    return false;
  }
  // Tiny irrational offset avoids exact ray-vertex/edge grazing degeneracies
  const qy = py + 1.37e-6;
  const qz = pz - 2.19e-6;
  const g = rec.yzGrid;
  const iy = Math.floor((qy - g.minY) / g.stepY);
  const iz = Math.floor((qz - g.minZ) / g.stepZ);
  if (iy < 0 || iy >= g.ny || iz < 0 || iz >= g.nz) return false;
  const tris = g.cells[iy * g.nz + iz];
  if (tris.length === 0) return false;

  const p = rec.pos;
  const idx = rec.idx;
  let hits = 0;
  for (let i = 0; i < tris.length; i++) {
    const t = tris[i];
    const i0 = idx[t * 3] * 3;
    const i1 = idx[t * 3 + 1] * 3;
    const i2 = idx[t * 3 + 2] * 3;
    const ax = p[i0], ay = p[i0 + 1], az = p[i0 + 2];
    const bx = p[i1], by = p[i1 + 1], bz = p[i1 + 2];
    const cx = p[i2], cy = p[i2 + 1], cz = p[i2 + 2];
    if (qy < Math.min(ay, by, cy) || qy > Math.max(ay, by, cy)) continue;
    if (qz < Math.min(az, bz, cz) || qz > Math.max(az, bz, cz)) continue;
    const det = (by - ay) * (cz - az) - (cy - ay) * (bz - az);
    if (Math.abs(det) < 1e-12) continue;
    const u = ((qy - ay) * (cz - az) - (cy - ay) * (qz - az)) / det;
    const v = ((by - ay) * (qz - az) - (qy - ay) * (bz - az)) / det;
    if (u >= 0 && v >= 0 && u + v <= 1) {
      const x = ax + u * (bx - ax) + v * (cx - ax);
      if (x > px) hits++;
    }
  }
  return (hits & 1) === 1;
}

// Christer Ericson's Real-Time Collision Detection closest point on triangle
const _cpOut = new Float64Array(3);
function closestPointOnTriangle(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz, out) {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) { out[0] = ax; out[1] = ay; out[2] = az; return; }

  const bpx = px - bx, bpy = py - by, bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) { out[0] = bx; out[1] = by; out[2] = bz; return; }

  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    out[0] = ax + v * abx; out[1] = ay + v * aby; out[2] = az + v * abz;
    return;
  }

  const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) { out[0] = cx; out[1] = cy; out[2] = cz; return; }

  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    out[0] = ax + w * acx; out[1] = ay + w * acy; out[2] = az + w * acz;
    return;
  }

  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) {
    const w = (d4 - d3) / ((d4 - d3) + (d5 - d6));
    out[0] = bx + w * (cx - bx); out[1] = by + w * (cy - by); out[2] = bz + w * (cz - bz);
    return;
  }

  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  out[0] = ax + abx * v + acx * w;
  out[1] = ay + aby * v + acy * w;
  out[2] = az + abz * v + acz * w;
}

function closestPointOnMesh(rec, px, py, pz) {
  const inv = 1 / HASH_CELL_SIZE;
  const cx = Math.floor(px * inv);
  const cy = Math.floor(py * inv);
  const cz = Math.floor(pz * inv);
  const p = rec.pos;
  const idx = rec.idx;
  const stamp = rec.stamp;
  const sv = ++rec.stampVal;
  if (sv > 2000000000) { stamp.fill(0); rec.stampVal = 1; }
  const curStamp = rec.stampVal;

  let bestD2 = Infinity;
  let bestX = px, bestY = py, bestZ = pz;
  const maxRings = 6; // up to 30 mm search radius

  for (let r = 0; r <= maxRings; r++) {
    // Only visit shell cells at Chebyshev distance === r
    for (let ix = cx - r; ix <= cx + r; ix++) {
      for (let iy = cy - r; iy <= cy + r; iy++) {
        for (let iz = cz - r; iz <= cz + r; iz++) {
          if (r > 0 && Math.abs(ix - cx) < r && Math.abs(iy - cy) < r && Math.abs(iz - cz) < r) continue;
          const list = rec.spatialHash.get(hashKey(ix, iy, iz));
          if (!list) continue;
          for (let k = 0; k < list.length; k++) {
            const t = list[k];
            if (stamp[t] === curStamp) continue;
            stamp[t] = curStamp;
            const i0 = idx[t * 3] * 3, i1 = idx[t * 3 + 1] * 3, i2 = idx[t * 3 + 2] * 3;
            closestPointOnTriangle(
              px, py, pz,
              p[i0], p[i0 + 1], p[i0 + 2],
              p[i1], p[i1 + 1], p[i1 + 2],
              p[i2], p[i2 + 1], p[i2 + 2],
              _cpOut,
            );
            const dx = _cpOut[0] - px, dy = _cpOut[1] - py, dz = _cpOut[2] - pz;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < bestD2) {
              bestD2 = d2;
              bestX = _cpOut[0];
              bestY = _cpOut[1];
              bestZ = _cpOut[2];
            }
          }
        }
      }
    }
    if (bestD2 < Infinity) {
      const guaranteed = r * HASH_CELL_SIZE;
      if (bestD2 <= guaranteed * guaranteed) {
        return { x: bestX, y: bestY, z: bestZ, dist: Math.sqrt(bestD2) };
      }
    }
  }

  // Brute-force safety fallback for rare deep interiors (> 30 mm)
  const nTri = idx.length / 3;
  for (let t = 0; t < nTri; t++) {
    const i0 = idx[t * 3] * 3, i1 = idx[t * 3 + 1] * 3, i2 = idx[t * 3 + 2] * 3;
    closestPointOnTriangle(
      px, py, pz,
      p[i0], p[i0 + 1], p[i0 + 2],
      p[i1], p[i1 + 1], p[i1 + 2],
      p[i2], p[i2 + 1], p[i2 + 2],
      _cpOut,
    );
    const dx = _cpOut[0] - px, dy = _cpOut[1] - py, dz = _cpOut[2] - pz;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestX = _cpOut[0];
      bestY = _cpOut[1];
      bestZ = _cpOut[2];
    }
  }
  return { x: bestX, y: bestY, z: bestZ, dist: Math.sqrt(bestD2) };
}

function rayTriangleHit(ox, oy, oz, dx, dy, dz, ax, ay, az, bx, by, bz, cx, cy, cz) {
  const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
  const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
  const hx = dy * e2z - dz * e2y;
  const hy = dz * e2x - dx * e2z;
  const hz = dx * e2y - dy * e2x;
  const det = e1x * hx + e1y * hy + e1z * hz;
  if (Math.abs(det) < 1e-11) return -1;
  const invDet = 1 / det;
  const sx = ox - ax, sy = oy - ay, sz = oz - az;
  const u = invDet * (sx * hx + sy * hy + sz * hz);
  if (u < 0 || u > 1) return -1;
  const qx = sy * e1z - sz * e1y;
  const qy = sz * e1x - sx * e1z;
  const qz = sx * e1y - sy * e1x;
  const v = invDet * (dx * qx + dy * qy + dz * qz);
  if (v < 0 || u + v > 1) return -1;
  const t = invDet * (e2x * qx + e2y * qy + e2z * qz);
  return t > 1e-5 ? t : -1;
}

function computeVertexThickness(rec, vIdx) {
  const p = rec.pos, n = rec.normals, idx = rec.idx;
  const vi = vIdx * 3;
  const dx = -n[vi], dy = -n[vi + 1], dz = -n[vi + 2];
  const ox = p[vi] + dx * 0.0008;
  const oy = p[vi + 1] + dy * 0.0008;
  const oz = p[vi + 2] + dz * 0.0008;

  // Step through 3D spatial hash along ray (conservative 4mm steps up to 0.06m)
  const inv = 1 / HASH_CELL_SIZE;
  const sv = ++rec.stampVal;
  if (sv > 2000000000) { rec.stamp.fill(0); rec.stampVal = 1; }
  const curStamp = rec.stampVal;
  let bestT = Infinity;

  for (let s = 0; s <= 15; s++) {
    const dist = s * 0.004;
    const cx = Math.floor((ox + dx * dist) * inv);
    const cy = Math.floor((oy + dy * dist) * inv);
    const cz = Math.floor((oz + dz * dist) * inv);
    const list = rec.spatialHash.get(hashKey(cx, cy, cz));
    if (list) {
      for (let k = 0; k < list.length; k++) {
        const t = list[k];
        if (rec.stamp[t] === curStamp) continue;
        rec.stamp[t] = curStamp;
        const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
        if (a === vIdx || b === vIdx || c === vIdx) continue;
        const i0 = a * 3, i1 = b * 3, i2 = c * 3;
        const hit = rayTriangleHit(
          ox, oy, oz, dx, dy, dz,
          p[i0], p[i0 + 1], p[i0 + 2],
          p[i1], p[i1 + 1], p[i1 + 2],
          p[i2], p[i2 + 1], p[i2 + 2],
        );
        if (hit > 0 && hit < bestT) bestT = hit;
      }
    }
    if (bestT < dist) break;
  }
  return Number.isFinite(bestT) ? bestT + 0.0008 : 0.030;
}

function triangleNormal(pos, ia, ib, ic, out) {
  const ux = pos[ib] - pos[ia], uy = pos[ib + 1] - pos[ia + 1], uz = pos[ib + 2] - pos[ia + 2];
  const vx = pos[ic] - pos[ia], vy = pos[ic + 1] - pos[ia + 1], vz = pos[ic + 2] - pos[ia + 2];
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz);
  if (len < 1e-12) { out[0] = 0; out[1] = 0; out[2] = 0; return 0; }
  out[0] = nx / len; out[1] = ny / len; out[2] = nz / len;
  return len;
}

// Fast 2D axial muscle overlap diagnostic (1.5 mm scanline grid)
function sliceTrianglesY(pos, idx, yPlane) {
  const segs = [];
  const nTri = idx.length / 3;
  for (let t = 0; t < nTri; t++) {
    const i0 = idx[t * 3] * 3, i1 = idx[t * 3 + 1] * 3, i2 = idx[t * 3 + 2] * 3;
    const y0 = pos[i0 + 1] - yPlane;
    const y1 = pos[i1 + 1] - yPlane;
    const y2 = pos[i2 + 1] - yPlane;
    if ((y0 > 0 && y1 > 0 && y2 > 0) || (y0 < 0 && y1 < 0 && y2 < 0)) continue;
    const pts = [];
    const edges = [[i0, y0, i1, y1], [i1, y1, i2, y2], [i2, y2, i0, y0]];
    for (let e = 0; e < 3; e++) {
      const a = edges[e][0], ya = edges[e][1], b = edges[e][2], yb = edges[e][3];
      if ((ya <= 0 && yb > 0) || (yb <= 0 && ya > 0)) {
        const f = -ya / (yb - ya);
        pts.push(pos[a] + (pos[b] - pos[a]) * f, pos[a + 2] + (pos[b + 2] - pos[a + 2]) * f);
      }
    }
    if (pts.length === 4) segs.push(pts[0], pts[1], pts[2], pts[3]);
  }
  return segs;
}

function scanlineMask(segs, x0, z0, step, W, H) {
  const mask = new Uint8Array(W * H);
  for (let row = 0; row < H; row++) {
    const z = z0 + (row + 0.5) * step;
    const xs = [];
    for (let i = 0; i < segs.length; i += 4) {
      const xA = segs[i], zA = segs[i + 1], xB = segs[i + 2], zB = segs[i + 3];
      if ((zA <= z && zB > z) || (zB <= z && zA > z)) {
        xs.push(xA + (xB - xA) * ((z - zA) / (zB - zA)));
      }
    }
    if (xs.length < 2) continue;
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const c0 = Math.max(0, Math.floor((xs[k] - x0) / step));
      const c1 = Math.min(W - 1, Math.floor((xs[k + 1] - x0) / step));
      for (let c = c0; c <= c1; c++) mask[row * W + c] = 1;
    }
  }
  return mask;
}

function measure2DMuscleOverlaps(muscles, levels = [0.685, 0.65, 0.31, 0.28]) {
  const step = 0.0015;
  const x0 = -0.18, z0 = -0.14, W = 160, H = 180;
  const pxAreaMm2 = (step * 1000) * (step * 1000);
  const results = [];
  let maxMm2 = 0;
  for (const y of levels) {
    const active = [];
    for (const m of muscles) {
      if (y < m.bounds.min[1] || y > m.bounds.max[1]) continue;
      const segs = sliceTrianglesY(m.pos, m.idx, y);
      if (segs.length < 12) continue;
      const mask = scanlineMask(segs, x0, z0, step, W, H);
      active.push({ name: m.nameEn, mask });
    }
    let levelMax = 0;
    let levelPair = '';
    let pairsOver10 = 0;
    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        const am = active[i].mask, bm = active[j].mask;
        let ov = 0;
        for (let k = 0; k < am.length; k++) if (am[k] && bm[k]) ov++;
        const mm2 = ov * pxAreaMm2;
        if (mm2 > 10) pairsOver10++;
        if (mm2 > levelMax) {
          levelMax = mm2;
          levelPair = `${active[i].name} <-> ${active[j].name}`;
        }
      }
    }
    if (levelMax > maxMm2) maxMm2 = levelMax;
    results.push({ y, pairsOver10, levelMax, levelPair });
  }
  return { maxMm2, results };
}

function measure3DMuscleOverlaps(muscles) {
  let pairsOver15 = 0;
  let totalPenVerts = 0;
  for (let i = 0; i < muscles.length; i++) {
    const A = muscles[i];
    for (let j = i + 1; j < muscles.length; j++) {
      const B = muscles[j];
      if (!boxesOverlap(A.bounds, B.bounds)) continue;
      let cnt = 0;
      if (B.canTestInside) {
        for (let v = 0; v < A.vertCount; v++) {
          const vi = v * 3;
          if (pointInsideMesh(B, A.pos[vi], A.pos[vi + 1], A.pos[vi + 2])) cnt++;
        }
      }
      if (A.canTestInside) {
        for (let v = 0; v < B.vertCount; v++) {
          const vi = v * 3;
          if (pointInsideMesh(A, B.pos[vi], B.pos[vi + 1], B.pos[vi + 2])) cnt++;
        }
      }
      totalPenVerts += cnt;
      if (cnt > 15) pairsOver15++;
    }
  }
  return { pairsOver15, totalPenVerts };
}

// Vertical Y raycast against mesh (exact)
function raycastYAll(rec, x, z) {
  const b = rec.bounds;
  if (x < b.min[0] - 1e-5 || x > b.max[0] + 1e-5 || z < b.min[2] - 1e-5 || z > b.max[2] + 1e-5) {
    return [];
  }
  // Tiny jitter prevents vertex/edge grazing misses
  const qx = x + 1.13e-6;
  const qz = z - 1.79e-6;
  const p = rec.pos;
  const idx = rec.idx;
  const nTri = idx.length / 3;
  const hits = [];
  for (let t = 0; t < nTri; t++) {
    const i0 = idx[t * 3] * 3, i1 = idx[t * 3 + 1] * 3, i2 = idx[t * 3 + 2] * 3;
    const ax = p[i0], az = p[i0 + 2];
    const bx = p[i1], bz = p[i1 + 2];
    const cx = p[i2], cz = p[i2 + 2];
    if (qx < Math.min(ax, bx, cx) || qx > Math.max(ax, bx, cx)) continue;
    if (qz < Math.min(az, bz, cz) || qz > Math.max(az, bz, cz)) continue;
    const det = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    if (Math.abs(det) < 1e-12) continue;
    const u = ((qx - ax) * (cz - az) - (cx - ax) * (qz - az)) / det;
    const v = ((bx - ax) * (qz - az) - (qx - ax) * (bz - az)) / det;
    if (u >= 0 && v >= 0 && u + v <= 1) {
      hits.push(p[i0 + 1] + u * (p[i1 + 1] - p[i0 + 1]) + v * (p[i2 + 1] - p[i0 + 1]));
    }
  }
  hits.sort((a, b) => a - b);
  return hits;
}

function raycastSurfaceY(rec, x, z, mode, yMin = 0.39, yMax = 0.48) {
  const filter = (hits) => {
    const f = hits.filter((y) => y >= yMin && y <= yMax);
    if (f.length === 0) return null;
    return mode === 'max' ? f[f.length - 1] : f[0];
  };
  const direct = filter(raycastYAll(rec, x, z));
  if (direct !== null) return direct;

  // 8-point r=2.5mm rim fallback for vertices near bone perimeter
  const r = 0.0025;
  let sum = 0;
  let cnt = 0;
  for (let k = 0; k < 8; k++) {
    const ang = (k / 8) * Math.PI * 2;
    const val = filter(raycastYAll(rec, x + Math.cos(ang) * r, z + Math.sin(ang) * r));
    if (val !== null) {
      sum += val;
      cnt++;
    }
  }
  return cnt > 0 ? sum / cnt : null;
}

function measureMeniscus(menRec, tibiaRec, femurRec) {
  let inTib = 0, inFem = 0, outFem = 0;
  for (let v = 0; v < menRec.vertCount; v++) {
    const vi = v * 3;
    const x = menRec.pos[vi], y = menRec.pos[vi + 1], z = menRec.pos[vi + 2];
    if (pointInsideMesh(tibiaRec, x, y, z)) inTib++;
    if (pointInsideMesh(femurRec, x, y, z)) inFem++;
    const fh = raycastYAll(femurRec, x, z);
    if (fh.length === 0) outFem++;
  }
  const c = computeCentroidXZ(menRec.pos);
  return {
    inTib,
    inFem,
    outFem,
    zMinMm: +(menRec.bounds.min[2] * 1000).toFixed(2),
    zMaxMm: +(menRec.bounds.max[2] * 1000).toFixed(2),
    centerMm: c.map((v) => +(v * 1000).toFixed(2)),
  };
}

function writeMeshBackToNode(doc, node, pos, normals) {
  const prim = node.getMesh().listPrimitives()[0];
  prim.getAttribute('POSITION').setArray(pos);
  const normAcc = prim.getAttribute('NORMAL');
  if (normAcc) {
    normAcc.setArray(normals);
  } else {
    const buffer = doc.getRoot().listBuffers()[0] || doc.createBuffer();
    prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(normals).setBuffer(buffer));
  }
}

async function saveDracoDoc(io, doc, outPath) {
  await doc.transform(
    draco({
      method: 'edgebreaker',
      encodeSpeed: 5,
      decodeSpeed: 5,
      quantizePosition: 14,
      quantizeNormal: 10,
    }),
  );
  await io.write(outPath, doc);
}

async function main() {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const itemById = new Map(manifest.items.map((it) => [it.id, it]));

  const decoderModule = await draco3d.createDecoderModule();
  const encoderModule = await draco3d.createEncoderModule();
  const io = new NodeIO()
    .registerExtensions([KHRDracoMeshCompression])
    .registerDependencies({
      'draco3d.decoder': decoderModule,
      'draco3d.encoder': encoderModule,
    });

  // Load immovable skeleton obstacles
  console.log('Loading skeleton obstacles...');
  const skelDoc = await io.read(path.join(MODELS_DIR, 'lower_limb_skeleton.glb'));
  const boneObstacles = [];
  let femurRec = null;
  let tibiaRec = null;
  for (const node of skelDoc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const id = node.getName();
    const meta = itemById.get(id);
    if (!meta || !BONE_OBSTACLE_NAMES.has(meta.nameEn)) continue;
    const prim = mesh.listPrimitives()[0];
    const pos = new Float32Array(prim.getAttribute('POSITION').getArray());
    const idx = new Uint32Array(prim.getIndices().getArray());
    const rec = prepareMeshRecord(id, meta.nameEn, pos, idx);
    boneObstacles.push(rec);
    if (id === 'll_sk_030') femurRec = rec;
    if (id === 'll_sk_032') tibiaRec = rec;
  }
  console.log(`  Loaded ${boneObstacles.length} bone obstacles`);

  // =========================================================================
  // PART A: 3D Muscle-Muscle Overlap Resolution
  // =========================================================================
  console.log('\n=== PART A: 3D Muscle-Muscle Overlap Resolution ===');
  const musPath = path.join(MODELS_DIR, 'lower_limb_muscular.glb');
  const musDoc = await io.read(musPath);
  const muscles = [];
  for (const node of musDoc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const id = node.getName();
    const meta = itemById.get(id);
    const prim = mesh.listPrimitives()[0];
    const pos = new Float32Array(prim.getAttribute('POSITION').getArray());
    const idx = new Uint32Array(prim.getIndices().getArray());
    const vol = computeSignedVolume(pos, idx);
    const origOpenEdges = countOpenEdges(idx).open;
    const adj = buildAdjacency(pos.length / 3, idx);
    const rec = prepareMeshRecord(id, meta?.nameEn || id, pos, idx, {
      node,
      origPos: new Float32Array(pos),
      vol: Math.abs(vol),
      volSign: vol >= 0 ? 1 : -1,
      origOpenEdges,
      canTestInside: origOpenEdges <= 20,
      neighbors: adj.neighbors,
      incTris: adj.incTris,
      changed: false,
    });
    rec.origNormals = new Float32Array(rec.normals);
    // Precompute per-vertex interior thickness cap (ignoring incident triangles)
    const thicknessArr = new Float32Array(rec.vertCount);
    const maxInward = new Float32Array(rec.vertCount);
    for (let v = 0; v < rec.vertCount; v++) {
      const thickness = computeVertexThickness(rec, v);
      thicknessArr[v] = thickness;
      maxInward[v] = clamp(0.48 * thickness, 0.003, 0.024);
    }
    rec.thickness = thicknessArr;
    rec.maxInward = maxInward;
    // Cache adjacent bone obstacles
    rec.adjBones = boneObstacles.filter((b) => boxesOverlap(rec.bounds, b.bounds, 0.01));
    muscles.push(rec);
  }

  const musBefore3D = measure3DMuscleOverlaps(muscles);
  const musBefore2D = measure2DMuscleOverlaps(muscles);
  console.log(`BEFORE: 3D pairs>15=${musBefore3D.pairsOver15}, total pen verts=${musBefore3D.totalPenVerts}`);
  for (const r of musBefore2D.results) {
    console.log(`  2D y=${r.y.toFixed(3)}m: pairs>10mm²=${r.pairsOver10}, max=${r.levelMax.toFixed(1)}mm² (${r.levelPair || 'none'})`);
  }

  const _tnA = new Float64Array(3);
  const _tnB = new Float64Array(3);
  const musMovedTotal = new Uint8Array(muscles.length);

  for (let iter = 0; iter < MUSCLE_ITERS; iter++) {
    const damp = iter < 12 ? 0.55 : iter < 22 ? 0.72 : 0.90;
    const accumDisp = muscles.map((m) => new Float32Array(m.pos.length));
    const accumMaxReq = muscles.map((m) => new Float32Array(m.vertCount));
    const accumHits = muscles.map((m) => new Uint8Array(m.vertCount));
    const dirty = new Uint8Array(muscles.length);
    let iterContacts = 0;

    for (let i = 0; i < muscles.length; i++) {
      const A = muscles[i];
      for (let j = i + 1; j < muscles.length; j++) {
        const B = muscles[j];
        if (!boxesOverlap(A.bounds, B.bounds, 0.001)) continue;
        let yieldA = clamp(A.vol / (A.vol + B.vol), 0.25, 0.75);
        let yieldB = 1 - yieldA;
        if (iter >= 14) {
          yieldA = Math.max(yieldA, 0.60);
          yieldB = Math.max(yieldB, 0.60);
        }

        // Vertices of A strictly inside B (skip open-clipped muscles as inside-testers)
        if (B.canTestInside) {
          for (let v = 0; v < A.vertCount; v++) {
            const vi = v * 3;
            const vx = A.pos[vi], vy = A.pos[vi + 1], vz = A.pos[vi + 2];
            if (vx < B.bounds.min[0] || vx > B.bounds.max[0] || vy < B.bounds.min[1] || vy > B.bounds.max[1] || vz < B.bounds.min[2] || vz > B.bounds.max[2]) {
              continue;
            }
            if (!pointInsideMesh(B, vx, vy, vz)) continue;
            const esc = computeGuardedEscape(A, B, vx, vy, vz, A.normals[vi], A.normals[vi + 1], A.normals[vi + 2]);
            const req = (esc.d + TARGET_GAP) * yieldA * damp;
            accumDisp[i][vi] += esc.ex * req;
            accumDisp[i][vi + 1] += esc.ey * req;
            accumDisp[i][vi + 2] += esc.ez * req;
            if (req > accumMaxReq[i][v]) accumMaxReq[i][v] = req;
            accumHits[i][v] = 1;
            dirty[i] = 1;
            iterContacts++;
          }
          // Triangle-centroid face-bowing check (catches curved aponeurotic crossings between sparse vertices)
          for (let t = 0; t < A.triCount; t++) {
            const a = A.idx[t * 3], b = A.idx[t * 3 + 1], c = A.idx[t * 3 + 2];
            const ia = a * 3, ib = b * 3, ic = c * 3;
            const mx = (A.pos[ia] + A.pos[ib] + A.pos[ic]) / 3;
            const my = (A.pos[ia + 1] + A.pos[ib + 1] + A.pos[ic + 1]) / 3;
            const mz = (A.pos[ia + 2] + A.pos[ib + 2] + A.pos[ic + 2]) / 3;
            if (mx < B.bounds.min[0] || mx > B.bounds.max[0] || my < B.bounds.min[1] || my > B.bounds.max[1] || mz < B.bounds.min[2] || mz > B.bounds.max[2]) {
              continue;
            }
            if (!pointInsideMesh(B, mx, my, mz)) continue;
            const fnx = (A.normals[ia] + A.normals[ib] + A.normals[ic]) / 3;
            const fny = (A.normals[ia + 1] + A.normals[ib + 1] + A.normals[ic + 1]) / 3;
            const fnz = (A.normals[ia + 2] + A.normals[ib + 2] + A.normals[ic + 2]) / 3;
            const esc = computeGuardedEscape(A, B, mx, my, mz, fnx, fny, fnz);
            const req = (esc.d + TARGET_GAP) * yieldA * damp;
            for (const v of [a, b, c]) {
              const vi = v * 3;
              accumDisp[i][vi] += esc.ex * req;
              accumDisp[i][vi + 1] += esc.ey * req;
              accumDisp[i][vi + 2] += esc.ez * req;
              if (req > accumMaxReq[i][v]) accumMaxReq[i][v] = req;
              accumHits[i][v] = 1;
            }
            dirty[i] = 1;
            iterContacts++;
          }
        }

        // Vertices of B strictly inside A (skip open-clipped muscles as inside-testers)
        if (A.canTestInside) {
          for (let v = 0; v < B.vertCount; v++) {
            const vi = v * 3;
            const vx = B.pos[vi], vy = B.pos[vi + 1], vz = B.pos[vi + 2];
            if (vx < A.bounds.min[0] || vx > A.bounds.max[0] || vy < A.bounds.min[1] || vy > A.bounds.max[1] || vz < A.bounds.min[2] || vz > A.bounds.max[2]) {
              continue;
            }
            if (!pointInsideMesh(A, vx, vy, vz)) continue;
            const esc = computeGuardedEscape(B, A, vx, vy, vz, B.normals[vi], B.normals[vi + 1], B.normals[vi + 2]);
            const req = (esc.d + TARGET_GAP) * yieldB * damp;
            accumDisp[j][vi] += esc.ex * req;
            accumDisp[j][vi + 1] += esc.ey * req;
            accumDisp[j][vi + 2] += esc.ez * req;
            if (req > accumMaxReq[j][v]) accumMaxReq[j][v] = req;
            accumHits[j][v] = 1;
            dirty[j] = 1;
            iterContacts++;
          }
          // Triangle-centroid face-bowing check
          for (let t = 0; t < B.triCount; t++) {
            const a = B.idx[t * 3], b = B.idx[t * 3 + 1], c = B.idx[t * 3 + 2];
            const ia = a * 3, ib = b * 3, ic = c * 3;
            const mx = (B.pos[ia] + B.pos[ib] + B.pos[ic]) / 3;
            const my = (B.pos[ia + 1] + B.pos[ib + 1] + B.pos[ic + 1]) / 3;
            const mz = (B.pos[ia + 2] + B.pos[ib + 2] + B.pos[ic + 2]) / 3;
            if (mx < A.bounds.min[0] || mx > A.bounds.max[0] || my < A.bounds.min[1] || my > A.bounds.max[1] || mz < A.bounds.min[2] || mz > A.bounds.max[2]) {
              continue;
            }
            if (!pointInsideMesh(A, mx, my, mz)) continue;
            const fnx = (B.normals[ia] + B.normals[ib] + B.normals[ic]) / 3;
            const fny = (B.normals[ia + 1] + B.normals[ib + 1] + B.normals[ic + 1]) / 3;
            const fnz = (B.normals[ia + 2] + B.normals[ib + 2] + B.normals[ic + 2]) / 3;
            const esc = computeGuardedEscape(B, A, mx, my, mz, fnx, fny, fnz);
            const req = (esc.d + TARGET_GAP) * yieldB * damp;
            for (const v of [a, b, c]) {
              const vi = v * 3;
              accumDisp[j][vi] += esc.ex * req;
              accumDisp[j][vi + 1] += esc.ey * req;
              accumDisp[j][vi + 2] += esc.ez * req;
              if (req > accumMaxReq[j][v]) accumMaxReq[j][v] = req;
              accumHits[j][v] = 1;
            }
            dirty[j] = 1;
            iterContacts++;
          }
        }
      }
    }

    if (iterContacts === 0) {
      console.log(`  Iter ${iter + 1}: 0 contacts — converged early!`);
      break;
    }

    let iterMovedVerts = 0;
    for (let i = 0; i < muscles.length; i++) {
      if (!dirty[i]) continue;
      const m = muscles[i];
      const disp = accumDisp[i];
      const hits = accumHits[i];
      const maxReq = accumMaxReq[i];

      // Clamp multi-opponent resultant vector to maxReq
      for (let v = 0; v < m.vertCount; v++) {
        if (!hits[v]) continue;
        const vi = v * 3;
        const len = Math.hypot(disp[vi], disp[vi + 1], disp[vi + 2]);
        const cap = maxReq[v];
        if (len > cap && len > 1e-9) {
          const s = cap / len;
          disp[vi] *= s;
          disp[vi + 1] *= s;
          disp[vi + 2] *= s;
        }
      }

      // Smooth 2-ring boundary transition (0.32 x avg on 1-ring, 0.10 x avg on 2-ring)
      const inPatch = new Uint8Array(m.vertCount);
      const ring1 = new Uint8Array(m.vertCount);
      for (let v = 0; v < m.vertCount; v++) {
        if (hits[v]) {
          inPatch[v] = 1;
          continue;
        }
        const nbrs = m.neighbors[v];
        let sx = 0, sy = 0, sz = 0, cnt = 0;
        for (let k = 0; k < nbrs.length; k++) {
          const nb = nbrs[k];
          if (hits[nb]) {
            sx += disp[nb * 3];
            sy += disp[nb * 3 + 1];
            sz += disp[nb * 3 + 2];
            cnt++;
          }
        }
        if (cnt > 0) {
          const vi = v * 3;
          disp[vi] = (sx / cnt) * 0.32;
          disp[vi + 1] = (sy / cnt) * 0.32;
          disp[vi + 2] = (sz / cnt) * 0.32;
          inPatch[v] = 1;
          ring1[v] = 1;
        }
      }
      for (let v = 0; v < m.vertCount; v++) {
        if (inPatch[v]) continue;
        const nbrs = m.neighbors[v];
        let sx = 0, sy = 0, sz = 0, cnt = 0;
        for (let k = 0; k < nbrs.length; k++) {
          const nb = nbrs[k];
          if (ring1[nb]) {
            sx += disp[nb * 3];
            sy += disp[nb * 3 + 1];
            sz += disp[nb * 3 + 2];
            cnt++;
          }
        }
        if (cnt > 0) {
          const vi = v * 3;
          disp[vi] = (sx / cnt) * 0.10;
          disp[vi + 1] = (sy / cnt) * 0.10;
          disp[vi + 2] = (sz / cnt) * 0.10;
          inPatch[v] = 1;
        }
      }

      // Apply candidate displacements with per-step thickness cap, 22mm hard sanity cap, bone rejection, and pre-move anti-inversion guard
      let meshChanged = false;
      const preMoveNormals = new Map();
      for (let v = 0; v < m.vertCount; v++) {
        if (!inPatch[v]) continue;
        const vi = v * 3;
        const dx = disp[vi], dy = disp[vi + 1], dz = disp[vi + 2];
        if (dx * dx + dy * dy + dz * dz < 1e-12) continue;

        const oldX = m.pos[vi], oldY = m.pos[vi + 1], oldZ = m.pos[vi + 2];
        const cnx = m.normals[vi], cny = m.normals[vi + 1], cnz = m.normals[vi + 2];
        const stepMaxInward = Math.max(0.0025, 0.45 * m.thickness[v]);
        const tris = m.incTris[v];

        // Snapshot pre-move normals & lengths of incident triangles
        const preNormals = [];
        for (let k = 0; k < tris.length; k++) {
          const t = tris[k];
          const ia = m.idx[t * 3] * 3, ib = m.idx[t * 3 + 1] * 3, ic = m.idx[t * 3 + 2] * 3;
          const pn = [0, 0, 0];
          const lenPre = triangleNormal(m.pos, ia, ib, ic, pn);
          const lenOrig = triangleNormal(m.origPos, ia, ib, ic, _tnA);
          preNormals.push([pn[0], pn[1], pn[2], lenPre, lenOrig]);
        }

        let scale = 1.0;
        let accepted = false;
        for (let attempt = 0; attempt < 3; attempt++) {
          let sx = dx * scale;
          let sy = dy * scale;
          let sz = dz * scale;

          // Per-step inward cap along -currNormal
          const stepInward = -(sx * cnx + sy * cny + sz * cnz);
          if (stepInward > stepMaxInward) {
            const excess = stepInward - stepMaxInward;
            sx += cnx * excess;
            sy += cny * excess;
            sz += cnz * excess;
          }

          let nx = oldX + sx;
          let ny = oldY + sy;
          let nz = oldZ + sz;

          // Hard total displacement sanity cap: ||newPos - origPos|| <= 22 mm
          const ox = m.origPos[vi], oy = m.origPos[vi + 1], oz = m.origPos[vi + 2];
          const tx = nx - ox, ty = ny - oy, tz = nz - oz;
          const tLen = Math.hypot(tx, ty, tz);
          if (tLen > 0.022) {
            const f = 0.022 / tLen;
            nx = ox + tx * f;
            ny = oy + ty * f;
            nz = oz + tz * f;
          }

          // Reject moving deeper inside adjacent bone obstacle
          let boneBlocked = false;
          for (let b = 0; b < m.adjBones.length; b++) {
            const bone = m.adjBones[b];
            const wasIn = pointInsideMesh(bone, oldX, oldY, oldZ);
            if (!wasIn && pointInsideMesh(bone, nx, ny, nz)) {
              boneBlocked = true;
              break;
            }
          }
          if (boneBlocked) {
            scale *= 0.5;
            continue;
          }

          // Anti-inversion & anti-collapse check against pre-move triangle normals
          m.pos[vi] = nx; m.pos[vi + 1] = ny; m.pos[vi + 2] = nz;
          let flipped = false;
          for (let k = 0; k < tris.length; k++) {
            const t = tris[k];
            const ia = m.idx[t * 3] * 3, ib = m.idx[t * 3 + 1] * 3, ic = m.idx[t * 3 + 2] * 3;
            const lenNew = triangleNormal(m.pos, ia, ib, ic, _tnB);
            const [pxn, pyn, pzn, lenPre, lenOrig] = preNormals[k];
            if (lenOrig > 1e-12 && lenNew < 0.05 * lenOrig) {
              flipped = true;
              break;
            }
            if (lenPre > 1e-12 && lenNew > 1e-12) {
              const dot = pxn * _tnB[0] + pyn * _tnB[1] + pzn * _tnB[2];
              if (dot < 0.25) {
                flipped = true;
                break;
              }
            }
          }
          if (!flipped) {
            accepted = true;
            break;
          }
          m.pos[vi] = oldX; m.pos[vi + 1] = oldY; m.pos[vi + 2] = oldZ;
          scale *= 0.5;
        }
        if (accepted) {
          meshChanged = true;
          iterMovedVerts++;
        }
      }

      // 1 pass local Laplacian fairing (lambda = 0.24) strictly on patch & 1-ring
      if (meshChanged) {
        const lambda = 0.24;
        const fairPos = new Float32Array(m.pos);
        for (let v = 0; v < m.vertCount; v++) {
          if (!inPatch[v]) continue;
          const nbrs = m.neighbors[v];
          if (nbrs.length === 0) continue;
          let sx = 0, sy = 0, sz = 0;
          for (let k = 0; k < nbrs.length; k++) {
            const ni = nbrs[k] * 3;
            sx += m.pos[ni]; sy += m.pos[ni + 1]; sz += m.pos[ni + 2];
          }
          const vi = v * 3;
          let tx = m.pos[vi] + lambda * (sx / nbrs.length - m.pos[vi]);
          let ty = m.pos[vi + 1] + lambda * (sy / nbrs.length - m.pos[vi + 1]);
          let tz = m.pos[vi + 2] + lambda * (sz / nbrs.length - m.pos[vi + 2]);

          // Keep within 22 mm hard cap relative to origPos
          const ox = m.origPos[vi], oy = m.origPos[vi + 1], oz = m.origPos[vi + 2];
          const rLen = Math.hypot(tx - ox, ty - oy, tz - oz);
          if (rLen > 0.022) continue;

          let blocked = false;
          for (let b = 0; b < m.adjBones.length; b++) {
            const bone = m.adjBones[b];
            if (!pointInsideMesh(bone, m.pos[vi], m.pos[vi + 1], m.pos[vi + 2]) && pointInsideMesh(bone, tx, ty, tz)) {
              blocked = true;
              break;
            }
          }
          if (!blocked) {
            fairPos[vi] = tx; fairPos[vi + 1] = ty; fairPos[vi + 2] = tz;
          }
        }
        // Commit fairing vertex-by-vertex only if no incident triangle flips or collapses
        for (let v = 0; v < m.vertCount; v++) {
          if (!inPatch[v]) continue;
          const vi = v * 3;
          const ox = m.pos[vi], oy = m.pos[vi + 1], oz = m.pos[vi + 2];
          const nx = fairPos[vi], ny = fairPos[vi + 1], nz = fairPos[vi + 2];
          if (ox === nx && oy === ny && oz === nz) continue;
          const tris = m.incTris[v];
          const preNormals = [];
          for (let k = 0; k < tris.length; k++) {
            const t = tris[k];
            const ia = m.idx[t * 3] * 3, ib = m.idx[t * 3 + 1] * 3, ic = m.idx[t * 3 + 2] * 3;
            const pn = [0, 0, 0];
            const lenPre = triangleNormal(m.pos, ia, ib, ic, pn);
            const lenOrig = triangleNormal(m.origPos, ia, ib, ic, _tnA);
            preNormals.push([pn[0], pn[1], pn[2], lenPre, lenOrig]);
          }
          m.pos[vi] = nx; m.pos[vi + 1] = ny; m.pos[vi + 2] = nz;
          let flipped = false;
          for (let k = 0; k < tris.length; k++) {
            const t = tris[k];
            const ia = m.idx[t * 3] * 3, ib = m.idx[t * 3 + 1] * 3, ic = m.idx[t * 3 + 2] * 3;
            const lenNew = triangleNormal(m.pos, ia, ib, ic, _tnB);
            const [pxn, pyn, pzn, lenPre, lenOrig] = preNormals[k];
            if (lenOrig > 1e-12 && lenNew < 0.05 * lenOrig) {
              flipped = true;
              break;
            }
            if (lenPre > 1e-12 && lenNew > 1e-12 && (pxn * _tnB[0] + pyn * _tnB[1] + pzn * _tnB[2]) < 0.25) {
              flipped = true;
              break;
            }
          }
          if (flipped) {
            m.pos[vi] = ox; m.pos[vi + 1] = oy; m.pos[vi + 2] = oz;
          }
        }
        void preMoveNormals;

        rebuildMeshSpatial(m);
        m.changed = true;
        musMovedTotal[i] = 1;
      }
    }

    console.log(`  Iter ${String(iter + 1).padStart(2)}: contacts=${String(iterContacts).padStart(5)}, movedVerts=${iterMovedVerts}`);
    if (iterMovedVerts === 0) break;
  }

  const musAfter3D = measure3DMuscleOverlaps(muscles);
  const musAfter2D = measure2DMuscleOverlaps(muscles);
  console.log(`AFTER:  3D pairs>15=${musAfter3D.pairsOver15}, total pen verts=${musAfter3D.totalPenVerts}`);
  for (const r of musAfter2D.results) {
    console.log(`  2D y=${r.y.toFixed(3)}m: pairs>10mm²=${r.pairsOver10}, max=${r.levelMax.toFixed(1)}mm² (${r.levelPair || 'none'})`);
  }

  let musChangedCount = 0;
  let musTopologyErrors = 0;
  for (const m of muscles) {
    const oe = countOpenEdges(m.idx);
    const vol = computeSignedVolume(m.pos, m.idx);
    let finite = true;
    for (let k = 0; k < m.pos.length; k++) {
      if (!Number.isFinite(m.pos[k])) { finite = false; break; }
    }
    if (!finite || oe.open !== m.origOpenEdges || vol * m.volSign <= 0) {
      console.error(`  ERROR: Muscle ${m.id} (${m.nameEn}) invalid after repair: openEdges=${oe.open} (orig=${m.origOpenEdges}), vol=${vol}, finite=${finite}`);
      musTopologyErrors++;
    }
    if (m.changed) {
      musChangedCount++;
      writeMeshBackToNode(musDoc, m.node, m.pos, m.normals);
      const item = itemById.get(m.id);
      if (item) {
        item.bounds = {
          min: m.bounds.min.map((v) => Number(v.toFixed(5))),
          max: m.bounds.max.map((v) => Number(v.toFixed(5))),
        };
      }
    }
  }
  if (musTopologyErrors > 0) {
    throw new Error(`Muscle topology validation failed (${musTopologyErrors} errors)`);
  }
  if (musChangedCount > 0) {
    await saveDracoDoc(io, musDoc, musPath);
    console.log(`Wrote repaired ${path.basename(musPath)} (${musChangedCount} modified muscles, all watertight & positive volume)`);
  } else {
    console.log(`No muscle modifications needed — ${path.basename(musPath)} untouched (idempotent)`);
  }

  // =========================================================================
  // PART B: Meniscus Realignment & Conformal Tibiofemoral Seating
  // =========================================================================
  console.log('\n=== PART B: Meniscus Realignment & Conformal Seating ===');
  const jointsPath = path.join(MODELS_DIR, 'lower_limb_joints.glb');
  const jointsDoc = await io.read(jointsPath);
  const jointNodes = new Map();
  for (const node of jointsDoc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    jointNodes.set(node.getName(), node);
  }

  const netShifts = {};
  const origMeniscusRecords = {};
  let jointsModifiedCount = 0;

  for (const [id, spec] of Object.entries(MENISCUS_TARGETS)) {
    const node = jointNodes.get(id);
    if (!node) throw new Error(`Missing meniscus node ${id}`);
    const prim = node.getMesh().listPrimitives()[0];
    const pos = new Float32Array(prim.getAttribute('POSITION').getArray());
    const idx = new Uint32Array(prim.getIndices().getArray());
    const origPos = new Float32Array(pos);
    const origRec = prepareMeshRecord(id, spec.name, origPos, idx);
    origMeniscusRecords[id] = origRec;

    const beforeStats = measureMeniscus(origRec, tibiaRec, femurRec);
    const origCentroid = computeCentroidXZ(origPos);

    // 1. Align XZ centroid (idempotent if already within 0.2 mm)
    const dx = spec.targetX - origCentroid[0];
    const dz = spec.targetZ - origCentroid[2];
    const applyXZ = Math.hypot(dx, dz) > 0.0002;
    if (!applyXZ && beforeStats.inTib === 0 && beforeStats.inFem === 0) {
      netShifts[id] = [0, 0, 0];
      console.log(`\n${spec.name} (${id}): already seated (inTib=0, inFem=0, center=[${beforeStats.centerMm.join(', ')}]mm) — skipped`);
      continue;
    }
    if (applyXZ) {
      for (let i = 0; i < pos.length; i += 3) {
        pos[i] += dx;
        pos[i + 2] += dz;
      }
    }

    // 2. Compute 20th-percentile clearance over tibia plateau and seat inferior face ~0.8 mm above
    const clearances = [];
    for (let v = 0; v < pos.length / 3; v++) {
      const vi = v * 3;
      const tTop = raycastSurfaceY(tibiaRec, pos[vi], pos[vi + 2], 'max', 0.39, 0.44);
      if (tTop !== null) clearances.push(pos[vi + 1] - tTop);
    }
    clearances.sort((a, b) => a - b);
    const q20 = clearances.length > 0 ? clearances[Math.floor(clearances.length * 0.2)] : 0.0008;
    const dyBase = Math.abs(0.0008 - q20) > 0.00015 ? clamp(0.0008 - q20, -0.003, 0.004) : 0;
    if (dyBase !== 0) {
      for (let i = 0; i < pos.length; i += 3) {
        pos[i + 1] += dyBase;
      }
    }

    // 3. Per-vertex vertical clamp strictly within [tibiaTop + 0.35mm, femurBot - 0.35mm]
    const normals = computeVertexNormals(pos, idx);
    const vertCount = pos.length / 3;
    const floorArr = new Float64Array(vertCount);
    const ceilArr = new Float64Array(vertCount);
    const hasFloor = new Uint8Array(vertCount);
    const hasCeil = new Uint8Array(vertCount);

    const enforceBoundsY = () => {
      for (let v = 0; v < vertCount; v++) {
        const vi = v * 3;
        let y = pos[vi + 1];
        const hf = hasFloor[v] === 1;
        const hc = hasCeil[v] === 1;
        if (hf && hc) {
          const yFloor = floorArr[v];
          const yCeil = ceilArr[v];
          if (yCeil > yFloor + 0.0010) {
            y = clamp(y, yFloor, yCeil);
          } else {
            const gap = Math.max(0.0004, (yCeil + 0.00035) - (yFloor - 0.00035));
            const mid = 0.5 * (yFloor + yCeil);
            const sign = normals[vi + 1] >= 0 ? 1 : -1;
            y = mid + sign * 0.15 * gap;
          }
        } else if (hf) {
          if (y < floorArr[v]) y = floorArr[v];
        } else if (hc) {
          if (y > ceilArr[v]) y = ceilArr[v];
        }
        pos[vi + 1] = y;
      }
    };

    for (let v = 0; v < vertCount; v++) {
      const vi = v * 3;
      const tTop = raycastSurfaceY(tibiaRec, pos[vi], pos[vi + 2], 'max', 0.39, 0.44);
      const fBot = raycastSurfaceY(femurRec, pos[vi], pos[vi + 2], 'min', 0.41, 0.48);
      if (tTop !== null) {
        hasFloor[v] = 1;
        floorArr[v] = tTop + 0.00035;
      }
      if (fBot !== null) {
        hasCeil[v] = 1;
        ceilArr[v] = fBot - 0.00035;
      }
    }
    enforceBoundsY();

    // 4. 3 passes constrained Laplacian smoothing (lambda = 0.25 on Y only)
    const { neighbors } = buildAdjacency(vertCount, idx);
    const nextY = new Float32Array(vertCount);
    for (let pass = 0; pass < 3; pass++) {
      for (let v = 0; v < vertCount; v++) {
        const nbrs = neighbors[v];
        if (nbrs.length === 0) {
          nextY[v] = pos[v * 3 + 1];
          continue;
        }
        let sumY = 0;
        for (let k = 0; k < nbrs.length; k++) sumY += pos[nbrs[k] * 3 + 1];
        const currY = pos[v * 3 + 1];
        nextY[v] = currY + 0.25 * (sumY / nbrs.length - currY);
      }
      for (let v = 0; v < vertCount; v++) pos[v * 3 + 1] = nextY[v];
      enforceBoundsY();
    }

    // Check if vertices actually changed meaningfully (idempotent guard)
    let maxVertDelta = 0;
    for (let i = 0; i < pos.length; i += 3) {
      const d = Math.hypot(pos[i] - origPos[i], pos[i + 1] - origPos[i + 1], pos[i + 2] - origPos[i + 2]);
      if (d > maxVertDelta) maxVertDelta = d;
    }

    const finalCentroid = computeCentroidXZ(pos);
    const net = [
      finalCentroid[0] - origCentroid[0],
      finalCentroid[1] - origCentroid[1],
      finalCentroid[2] - origCentroid[2],
    ];
    netShifts[id] = net;

    const finalNormals = computeVertexNormals(pos, idx);
    const afterRec = prepareMeshRecord(id, spec.name, pos, idx);
    const afterStats = measureMeniscus(afterRec, tibiaRec, femurRec);
    const oe = countOpenEdges(idx);
    const vol = computeSignedVolume(pos, idx);

    console.log(`\n${spec.name} (${id}):`);
    console.log(`  BEFORE: inTib=${beforeStats.inTib}, inFem=${beforeStats.inFem}, outFem=${beforeStats.outFem}, z=[${beforeStats.zMinMm}..${beforeStats.zMaxMm}]mm, center=[${beforeStats.centerMm.join(', ')}]mm`);
    console.log(`  AFTER:  inTib=${afterStats.inTib}, inFem=${afterStats.inFem}, outFem=${afterStats.outFem}, z=[${afterStats.zMinMm}..${afterStats.zMaxMm}]mm, center=[${afterStats.centerMm.join(', ')}]mm`);
    console.log(`  netShift=[${net.map((v) => (v * 1000).toFixed(2)).join(', ')}]mm, maxVertDelta=${(maxVertDelta * 1000).toFixed(2)}mm, openEdges=${oe.open}, vol=${(vol * 1e6).toFixed(2)}cm³`);

    if (oe.open > 0 || vol <= 0) {
      throw new Error(`Meniscus ${id} failed topology validation: openEdges=${oe.open}, vol=${vol}`);
    }

    if (maxVertDelta > 0.0002) {
      writeMeshBackToNode(jointsDoc, node, pos, finalNormals);
      const item = itemById.get(id);
      if (item) {
        item.bounds = {
          min: afterRec.bounds.min.map((v) => Number(v.toFixed(5))),
          max: afterRec.bounds.max.map((v) => Number(v.toFixed(5))),
        };
      }
      jointsModifiedCount++;
    }
  }

  // Follow-along deformation of the 6 meniscus-attached knee ligaments
  const netLat = netShifts.ll_jg_063;
  const netMed = netShifts.ll_jg_069;
  const latMag = Math.hypot(netLat[0], netLat[1], netLat[2]);
  const medMag = Math.hypot(netMed[0], netMed[1], netMed[2]);

  const followSpecs = [
    { id: 'll_jg_004', name: 'Ant meniscotibial (Lat)', mode: 'lat', mag: latMag },
    { id: 'll_jg_096', name: 'Post meniscotibial (Lat)', mode: 'lat', mag: latMag },
    { id: 'll_jg_005', name: 'Ant meniscotibial (Med)', mode: 'med', mag: medMag },
    { id: 'll_jg_097', name: 'Post meniscotibial (Med)', mode: 'med', mag: medMag },
    { id: 'll_jg_131', name: 'Transverse lig knee', mode: 'transverse', mag: Math.max(latMag, medMag) },
    { id: 'll_jg_072', name: 'Meniscopatellar lig', mode: 'patellar', mag: Math.max(latMag, medMag) },
  ];

  for (const fsSpec of followSpecs) {
    if (fsSpec.mag <= 0.0002) continue;
    const node = jointNodes.get(fsSpec.id);
    if (!node) continue;
    const prim = node.getMesh().listPrimitives()[0];
    const pos = new Float32Array(prim.getAttribute('POSITION').getArray());
    const idx = new Uint32Array(prim.getIndices().getArray());

    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i], y = pos[i + 1], z = pos[i + 2];
      if (fsSpec.mode === 'lat' || fsSpec.mode === 'med') {
        const menRec = origMeniscusRecords[fsSpec.mode === 'lat' ? 'll_jg_063' : 'll_jg_069'];
        const net = fsSpec.mode === 'lat' ? netLat : netMed;
        const cp = closestPointOnMesh(menRec, x, y, z);
        const w = clamp(1 - cp.dist / 0.010, 0, 1);
        pos[i] += net[0] * w;
        pos[i + 1] += net[1] * w;
        pos[i + 2] += net[2] * w;
      } else if (fsSpec.mode === 'transverse') {
        const t = clamp((x - (-0.080)) / ((-0.060) - (-0.080)), 0, 1);
        pos[i] += netLat[0] * (1 - t) + netMed[0] * t;
        pos[i + 1] += netLat[1] * (1 - t) + netMed[1] * t;
        pos[i + 2] += netLat[2] * (1 - t) + netMed[2] * t;
      } else if (fsSpec.mode === 'patellar') {
        const w = clamp((0.437 - y) / (0.437 - 0.430), 0, 1);
        pos[i] += 0.5 * (netLat[0] + netMed[0]) * w;
        pos[i + 1] += 0.5 * (netLat[1] + netMed[1]) * w;
        pos[i + 2] += 0.5 * (netLat[2] + netMed[2]) * w;
      }
    }

    const normals = computeVertexNormals(pos, idx);
    writeMeshBackToNode(jointsDoc, node, pos, normals);
    const b = computeBounds(pos);
    const item = itemById.get(fsSpec.id);
    if (item) {
      item.bounds = {
        min: b.min.map((v) => Number(v.toFixed(5))),
        max: b.max.map((v) => Number(v.toFixed(5))),
      };
    }
    jointsModifiedCount++;
    console.log(`  Followed ligament: ${fsSpec.name} (${fsSpec.id})`);
  }

  if (jointsModifiedCount > 0) {
    await saveDracoDoc(io, jointsDoc, jointsPath);
    console.log(`Wrote repaired ${path.basename(jointsPath)} (${jointsModifiedCount} modified structures)`);
  } else {
    console.log(`No joint modifications needed — ${path.basename(jointsPath)} untouched (idempotent)`);
  }

  if (musChangedCount > 0 || jointsModifiedCount > 0) {
    fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest));
    console.log(`Updated manifest bounds: ${MANIFEST_PATH}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
