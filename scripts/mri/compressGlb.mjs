import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { NodeIO } from '@gltf-transform/core';
import { KHRMeshQuantization } from '@gltf-transform/extensions';
import { prune, quantize, simplifyPrimitive, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

const [, , rawArg, outArg] = process.argv;
if (!rawArg || !outArg) {
  console.error('Usage: node scripts/mri/compressGlb.mjs <input_raw.glb> <output.glb>');
  process.exit(1);
}

const rawPath = path.resolve(rawArg);
const outPath = path.resolve(outArg);
const gzPath = `${outPath}.gz`;

await MeshoptSimplifier.ready;

const io = new NodeIO().registerExtensions([KHRMeshQuantization]);
const doc = await io.read(rawPath);

let trisBefore = 0;
let vertsBefore = 0;
for (const mesh of doc.getRoot().listMeshes()) {
  for (const prim of mesh.listPrimitives()) {
    vertsBefore += prim.getAttribute('POSITION')?.getCount() ?? 0;
    trisBefore += Math.floor((prim.getIndices()?.getCount() ?? 0) / 3);
  }
}

await doc.transform(weld({ tolerance: 1e-5 }));

let trisAfter = 0;
let vertsAfter = 0;
let minTris = Infinity;
for (const mesh of doc.getRoot().listMeshes()) {
  for (const prim of mesh.listPrimitives()) {
    const srcIdx = prim.getIndices();
    const tris = srcIdx ? Math.floor(srcIdx.getCount() / 3) : 0;

    let ratio = 1.0;
    let error = 0.0;
    if (tris > 12000) {
      ratio = Math.max(0.03, 1500 / tris);
      error = 0.008;
    } else if (tris > 2500) {
      ratio = Math.max(0.12, 1000 / tris);
      error = 0.006;
    } else if (tris > 400) {
      ratio = 0.45;
      error = 0.003;
    }

    if (ratio < 1.0) {
      const savedIdx = srcIdx ? srcIdx.getArray().slice() : null;
      simplifyPrimitive(prim, {
        simplifier: MeshoptSimplifier,
        ratio,
        error,
        lockBorder: false,
      });
      const newTris = Math.floor((prim.getIndices()?.getCount() ?? 0) / 3);
      if (newTris < 12 && savedIdx) {
        prim.getIndices()?.setArray(savedIdx);
      }
    }

    const finalTris = Math.floor((prim.getIndices()?.getCount() ?? 0) / 3);
    const finalVerts = prim.getAttribute('POSITION')?.getCount() ?? 0;
    trisAfter += finalTris;
    vertsAfter += finalVerts;
    if (finalTris < minTris) minTris = finalTris;
  }
}

await doc.transform(
  quantize({
    quantizePosition: 14,
    quantizeNormal: 8,
  }),
  prune(),
);

fs.mkdirSync(path.dirname(outPath), { recursive: true });
await io.write(outPath, doc);

const rawBuf = fs.readFileSync(outPath);
const gzBuf = zlib.gzipSync(rawBuf, { level: 6 });
fs.writeFileSync(gzPath, gzBuf);

if (rawPath !== outPath && fs.existsSync(outPath) && rawBuf.length > 0) {
  fs.unlinkSync(rawPath);
}

const nodeCount = doc.getRoot().listNodes().filter((n) => n.getMesh()).length;
console.log(
  `[compressGlb] ${nodeCount} nodes | tris: ${trisBefore.toLocaleString()} -> ${trisAfter.toLocaleString()} (${((1 - trisAfter / Math.max(1, trisBefore)) * 100).toFixed(1)}% cut, min=${minTris}) | verts: ${vertsBefore.toLocaleString()} -> ${vertsAfter.toLocaleString()}`,
);
console.log(
  `[compressGlb] Wrote ${outPath} (${(rawBuf.length / 1024).toFixed(1)} KB) and ${gzPath} (${(gzBuf.length / 1024).toFixed(1)} KB)`,
);
