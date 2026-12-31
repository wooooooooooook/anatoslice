import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, NodeIO } from '@gltf-transform/core';
import { KHRDracoMeshCompression } from '@gltf-transform/extensions';
import { draco } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const MODELS_DIR = path.join(ROOT, 'public', 'models');

const REGIONS = [
  {
    key: 'hip',
    outFile: 'lod_hip_hd.glb',
    minY: 0.740,
    maxY: 0.985,
    maxMinX: 0.055,
  },
  {
    key: 'knee',
    outFile: 'lod_knee_hd.glb',
    minY: 0.315,
    maxY: 0.560,
    maxMinX: Infinity,
  },
  {
    key: 'ankle',
    outFile: 'lod_ankle_hd.glb',
    minY: -0.005,
    maxY: 0.185,
    maxMinX: Infinity,
  },
];

const HOLLOW_FASCIA_RE = /\b(fascia lata|crural fascia|iliotibial tract|plantar aponeurosis|intermuscular septum)\b/i;

const MAX_BASE_TRIS = 14000;
const TWO_PASS_THRESHOLD = 900;

function edgeKey(a, b) {
  return a < b ? `${a}_${b}` : `${b}_${a}`;
}

/**
 * Welds raw indexed positions at 0.02 mm precision and strips degenerate faces.
 */
function weldMesh(posArr, idxArr) {
  const Q = 50000; // 0.02 mm
  const map = new Map();
  const verts = [];
  const remap = new Int32Array(posArr.length / 3);

  for (let i = 0; i < remap.length; i++) {
    const x = posArr[i * 3];
    const y = posArr[i * 3 + 1];
    const z = posArr[i * 3 + 2];
    const key = `${Math.round(x * Q)},${Math.round(y * Q)},${Math.round(z * Q)}`;
    let id = map.get(key);
    if (id === undefined) {
      id = verts.length / 3;
      map.set(key, id);
      verts.push(x, y, z);
    }
    remap[i] = id;
  }

  const faces = [];
  const faceCount = Math.floor(idxArr.length / 3);
  for (let t = 0; t < faceCount; t++) {
    const a = remap[idxArr[t * 3]];
    const b = remap[idxArr[t * 3 + 1]];
    const c = remap[idxArr[t * 3 + 2]];
    if (a !== b && b !== c && c !== a) {
      faces.push(a, b, c);
    }
  }

  return {
    positions: new Float32Array(verts),
    indices: new Uint32Array(faces),
  };
}

/**
 * One pass of Normal-Guided Curved PN-Triangle Interpolatory Subdivision.
 * Keeps 100% of original vertices fixed (ZERO bounds/volume shrinkage on thin ligaments/tendons!)
 * while curving interior manifold edges smoothly using vertex normals.
 */
function pnInterpolatorySubdivideOnce(positions, indices) {
  const nVerts = positions.length / 3;
  const nFaces = indices.length / 3;
  const normals = computeSmoothNormals(positions, indices);

  const edgeCount = new Map();
  const edgeMidIdx = new Map();

  const registerEdge = (u, v) => {
    const ek = edgeKey(u, v);
    const rec = edgeCount.get(ek);
    if (!rec) {
      edgeCount.set(ek, { u: Math.min(u, v), v: Math.max(u, v), count: 1 });
    } else {
      rec.count++;
    }
  };

  for (let f = 0; f < nFaces; f++) {
    const a = indices[f * 3];
    const b = indices[f * 3 + 1];
    const c = indices[f * 3 + 2];
    registerEdge(a, b);
    registerEdge(b, c);
    registerEdge(c, a);
  }

  const edgeVerts = [];
  for (const [ek, rec] of edgeCount.entries()) {
    const u = rec.u;
    const v = rec.v;
    const ux = positions[u * 3], uy = positions[u * 3 + 1], uz = positions[u * 3 + 2];
    const vx = positions[v * 3], vy = positions[v * 3 + 1], vz = positions[v * 3 + 2];

    let mx = 0.5 * (ux + vx);
    let my = 0.5 * (uy + vy);
    let mz = 0.5 * (uz + vz);

    if (rec.count === 2) {
      const nux = normals[u * 3], nuy = normals[u * 3 + 1], nuz = normals[u * 3 + 2];
      const nvx = normals[v * 3], nvy = normals[v * 3 + 1], nvz = normals[v * 3 + 2];
      const ndot = nux * nvx + nuy * nvy + nuz * nvz;

      if (ndot >= 0.25) {
        const ex = vx - ux, ey = vy - uy, ez = vz - uz;
        const eLen = Math.hypot(ex, ey, ez);
        const du = ex * nux + ey * nuy + ez * nuz;
        const dv = ex * nvx + ey * nvy + ez * nvz;

        // Cubic Bézier PN-Triangle midpoint normal-guided displacement
        let ox = 0.125 * (dv * nvx - du * nux);
        let oy = 0.125 * (dv * nvy - du * nuy);
        let oz = 0.125 * (dv * nvz - du * nuz);

        const oLen = Math.hypot(ox, oy, oz);
        const maxOff = eLen * 0.16;
        if (oLen > maxOff && oLen > 1e-12) {
          const s = maxOff / oLen;
          ox *= s;
          oy *= s;
          oz *= s;
        }
        mx += ox;
        my += oy;
        mz += oz;
      }
    }

    const midId = nVerts + edgeVerts.length / 3;
    edgeMidIdx.set(ek, midId);
    edgeVerts.push(mx, my, mz);
  }

  // Original vertices stay 100% unchanged (exact interpolation)
  const newPositions = new Float32Array((nVerts + edgeVerts.length / 3) * 3);
  newPositions.set(positions, 0);
  newPositions.set(edgeVerts, nVerts * 3);

  // Emit 4 child triangles per parent face preserving exact winding order
  const newIndices = new Uint32Array(nFaces * 12);
  for (let f = 0; f < nFaces; f++) {
    const v0 = indices[f * 3];
    const v1 = indices[f * 3 + 1];
    const v2 = indices[f * 3 + 2];
    const e01 = edgeMidIdx.get(edgeKey(v0, v1));
    const e12 = edgeMidIdx.get(edgeKey(v1, v2));
    const e20 = edgeMidIdx.get(edgeKey(v2, v0));

    const o = f * 12;
    newIndices[o] = v0;      newIndices[o + 1] = e01; newIndices[o + 2] = e20;
    newIndices[o + 3] = e01; newIndices[o + 4] = v1;  newIndices[o + 5] = e12;
    newIndices[o + 6] = e20; newIndices[o + 7] = e12; newIndices[o + 8] = v2;
    newIndices[o + 9] = e01; newIndices[o + 10] = e12; newIndices[o + 11] = e20;
  }

  return { positions: newPositions, indices: newIndices };
}

function computeSmoothNormals(positions, indices) {
  const normals = new Float32Array(positions.length);
  const nFaces = indices.length / 3;
  for (let f = 0; f < nFaces; f++) {
    const a = indices[f * 3] * 3;
    const b = indices[f * 3 + 1] * 3;
    const c = indices[f * 3 + 2] * 3;
    const ax = positions[a], ay = positions[a + 1], az = positions[a + 2];
    const ux = positions[b] - ax, uy = positions[b + 1] - ay, uz = positions[b + 2] - az;
    const vx = positions[c] - ax, vy = positions[c + 1] - ay, vz = positions[c + 2] - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    normals[a] += nx; normals[a + 1] += ny; normals[a + 2] += nz;
    normals[b] += nx; normals[b + 1] += ny; normals[b + 2] += nz;
    normals[c] += nx; normals[c + 1] += ny; normals[c + 2] += nz;
  }
  for (let i = 0; i < normals.length; i += 3) {
    const len = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
    normals[i] /= len;
    normals[i + 1] /= len;
    normals[i + 2] /= len;
  }
  return normals;
}

function isFiniteArray(arr) {
  for (let i = 0; i < arr.length; i++) {
    if (!Number.isFinite(arr[i])) return false;
  }
  return true;
}

async function main() {
  const manifestPath = path.join(MODELS_DIR, 'lower_limb_manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const itemsById = new Map(manifest.items.map((it) => [it.id, it]));

  const decoderModule = await draco3d.createDecoderModule();
  const encoderModule = await draco3d.createEncoderModule();
  const io = new NodeIO()
    .registerExtensions([KHRDracoMeshCompression])
    .registerDependencies({
      'draco3d.decoder': decoderModule,
      'draco3d.encoder': encoderModule,
    });

  // Load all base geometries once
  const uniqueFiles = [...new Set(manifest.items.map((it) => it.file))];
  const baseMeshes = new Map();
  for (const file of uniqueFiles) {
    const doc = await io.read(path.join(MODELS_DIR, file));
    for (const node of doc.getRoot().listNodes()) {
      const mesh = node.getMesh();
      if (!mesh) continue;
      const id = node.getName();
      const prim = mesh.listPrimitives()[0];
      const posArr = prim.getAttribute('POSITION')?.getArray();
      const idxArr = prim.getIndices()?.getArray();
      if (!posArr || !idxArr) continue;
      baseMeshes.set(id, { posArr, idxArr });
    }
  }

  // Cache subdivided geometry per (id, passes) so shared structures across hip/knee/ankle compute only once
  const subCache = new Map();
  const getSubdivided = (id, passes) => {
    const key = `${id}:${passes}`;
    if (subCache.has(key)) return subCache.get(key);
    const raw = baseMeshes.get(id);
    if (!raw) return null;

    let mesh = weldMesh(raw.posArr, raw.idxArr);
    for (let p = 0; p < passes; p++) {
      mesh = pnInterpolatorySubdivideOnce(mesh.positions, mesh.indices);
    }
    if (!isFiniteArray(mesh.positions)) {
      throw new Error(`Non-finite vertex after Loop subdivision for ${id}`);
    }
    const normals = computeSmoothNormals(mesh.positions, mesh.indices);
    const out = {
      positions: mesh.positions,
      normals,
      indices: mesh.positions.length / 3 < 65535 ? new Uint16Array(mesh.indices) : mesh.indices,
      triCount: mesh.indices.length / 3,
    };
    subCache.set(key, out);
    return out;
  };

  const lodManifest = {
    generatedAt: new Date().toISOString(),
    quantizePosition: 16,
    quantizeNormal: 12,
    regions: {},
  };

  for (const reg of REGIONS) {
    const candidates = manifest.items.filter((it) => {
      if (it.bounds.max[1] < reg.minY || it.bounds.min[1] > reg.maxY) return false;
      if (it.bounds.min[0] > reg.maxMinX) return false;
      if (it.triCount >= MAX_BASE_TRIS || it.triCount < 12) return false;
      if (HOLLOW_FASCIA_RE.test(it.nameEn) && it.triCount > 4000) return false;
      return true;
    });

    const outDoc = new Document();
    const buffer = outDoc.createBuffer();
    const scene = outDoc.createScene(`lod_${reg.key}_hd`);

    const regItems = [];
    let baseTrisSum = 0;
    let hdTrisSum = 0;

    for (const it of candidates) {
      const passes = it.triCount < TWO_PASS_THRESHOLD ? 2 : 1;
      const sub = getSubdivided(it.id, passes);
      if (!sub) continue;

      const posAcc = outDoc.createAccessor().setType('VEC3').setArray(sub.positions).setBuffer(buffer);
      const normAcc = outDoc.createAccessor().setType('VEC3').setArray(sub.normals).setBuffer(buffer);
      const idxAcc = outDoc.createAccessor().setType('SCALAR').setArray(sub.indices).setBuffer(buffer);
      const prim = outDoc.createPrimitive()
        .setAttribute('POSITION', posAcc)
        .setAttribute('NORMAL', normAcc)
        .setIndices(idxAcc);
      const mesh = outDoc.createMesh(it.id).addPrimitive(prim);
      const node = outDoc.createNode(it.id).setMesh(mesh);
      scene.addChild(node);

      baseTrisSum += it.triCount;
      hdTrisSum += sub.triCount;
      regItems.push({
        id: it.id,
        nameEn: it.nameEn,
        passes,
        baseTris: it.triCount,
        hdTris: sub.triCount,
      });
    }

    await outDoc.transform(
      draco({
        method: 'edgebreaker',
        encodeSpeed: 5,
        decodeSpeed: 5,
        quantizePosition: 16,
        quantizeNormal: 12,
      }),
    );

    const outPath = path.join(MODELS_DIR, reg.outFile);
    await io.write(outPath, outDoc);
    const sizeMB = fs.statSync(outPath).size / 1024 / 1024;
    const ratio = baseTrisSum > 0 ? (hdTrisSum / baseTrisSum).toFixed(2) : '0';

    lodManifest.regions[reg.key] = {
      file: reg.outFile,
      sizeBytes: fs.statSync(outPath).size,
      structureCount: regItems.length,
      baseTrisTotal: baseTrisSum,
      hdTrisTotal: hdTrisSum,
      items: regItems,
    };

    console.log(
      `Wrote ${reg.outFile}: ${regItems.length} structures, ${baseTrisSum.toLocaleString()} -> ${hdTrisSum.toLocaleString()} tris (${ratio}x), ${sizeMB.toFixed(2)} MB`,
    );
  }

  const lodManifestPath = path.join(MODELS_DIR, 'lod_manifest.json');
  fs.writeFileSync(lodManifestPath, JSON.stringify(lodManifest));
  console.log(`Wrote lod_manifest.json (${(fs.statSync(lodManifestPath).size / 1024).toFixed(1)} KB)`);
  void itemsById;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
