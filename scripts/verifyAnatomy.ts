import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { KHRDracoMeshCompression } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import * as THREE from 'three';
import { lookupKoreanAnatomy } from '../src/anatomy/koreanDictionary.ts';
import type { AnatomyEntry, AnatomySystem, LowerLimbManifest } from '../src/anatomy/types.ts';
import { computeCrossSection } from '../src/slicing/CrossSectionEngine.ts';

function fail(msg: string): never {
  throw new Error(`FAIL: ${msg}`);
}

async function main() {
  const modelsDir = path.resolve('public/models');
  const manifestPath = path.join(modelsDir, 'lower_limb_manifest.json');
  if (!fs.existsSync(manifestPath)) fail(`Missing manifest at ${manifestPath}`);

  const manifest: LowerLimbManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const itemsById = new Map(manifest.items.map((it) => [it.id, it]));

  const io = new NodeIO()
    .registerExtensions([KHRDracoMeshCompression])
    .registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });

  const files = [
    'lower_limb_skeleton.glb',
    'lower_limb_muscular.glb',
    'lower_limb_cardiovascular.glb',
    'lower_limb_nervous.glb',
  ];

  const entries: AnatomyEntry[] = [];
  const counts: Record<AnatomySystem, number> = {
    skin: 0,
    bone: 0,
    ligament: 0,
    muscle: 0,
    artery: 0,
    vein: 0,
    nerve: 0,
  };

  for (const file of files) {
    const filePath = path.join(modelsDir, file);
    if (!fs.existsSync(filePath)) fail(`Missing GLB file: ${filePath}`);
    const doc = await io.read(filePath);
    for (const node of doc.getRoot().listNodes()) {
      const meshNode = node.getMesh();
      if (!meshNode) continue;
      const id = node.getName();
      const item = itemsById.get(id);
      if (!item) fail(`GLB node ${id} missing from manifest`);

      const prim = meshNode.listPrimitives()[0];
      const posArr = prim.getAttribute('POSITION')?.getArray();
      const idxArr = prim.getIndices()?.getArray();
      if (!posArr || posArr.length < 9 || !idxArr || idxArr.length < 3) {
        fail(`${id} (${item.nameEn}) has empty geometry`);
      }

      const triCount = Math.floor(idxArr.length / 3);
      const triangles = new Float32Array(triCount * 9);
      const bounds = new THREE.Box3();
      const v = new THREE.Vector3();

      for (let t = 0; t < triCount; t++) {
        for (let k = 0; k < 3; k++) {
          const idx = idxArr[t * 3 + k];
          const x = posArr[idx * 3];
          const y = posArr[idx * 3 + 1];
          const z = posArr[idx * 3 + 2];
          if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
            fail(`${id} (${item.nameEn}) has non-finite vertex`);
          }
          triangles[t * 9 + k * 3] = x;
          triangles[t * 9 + k * 3 + 1] = y;
          triangles[t * 9 + k * 3 + 2] = z;
          bounds.expandByPoint(v.set(x, y, z));
        }
      }

      if (bounds.min.x < -0.25 || bounds.max.x > 0.25 || bounds.min.y < -0.02 || bounds.max.y > 1.08) {
        fail(
          `${id} (${item.nameEn}) out of lower-limb corridor: x[${bounds.min.x.toFixed(3)},${bounds.max.x.toFixed(3)}] y[${bounds.min.y.toFixed(3)},${bounds.max.y.toFixed(3)}]`,
        );
      }

      const ko = lookupKoreanAnatomy(item.nameEn, item.system, item.side);
      const mesh = new THREE.Mesh();
      mesh.visible = true;

      entries.push({
        meta: {
          id,
          nameKo: ko.nameKo,
          nameEn: item.nameEn,
          rawName: item.rawName,
          side: item.side,
          system: item.system,
          muscleDepth: item.muscleDepth,
          compartment: ko.compartment,
          summaryKo: ko.summaryKo,
          color: '#fff',
          sectionColor: '#fff',
          labelPriority: ko.labelPriority,
        },
        mesh,
        geometry: new THREE.BufferGeometry(),
        bounds,
        triangles,
      });
      counts[item.system]++;
    }
  }

  console.log(`Total real Z-Anatomy structures: ${entries.length}`);
  console.log('Breakdown:', counts);
  if (entries.length < 150) fail(`Expected >= 150 structures, got ${entries.length}`);

  const lm = manifest.landmarks;
  const presets = [
    { id: 'pelvis', y: lm.pelvis, mustHave: [/sacrum/i, /hip bone/i, /gluteus maximus/i] },
    { id: 'hip', y: lm.hip, mustHave: [/femur/i, /hip bone/i, /gluteus maximus/i, /sciatic nerve/i] },
    { id: 'thigh', y: lm.thigh, mustHave: [/femur/i, /rectus femoris/i, /vastus lateralis/i, /femoral artery/i, /great saphenous vein/i, /sciatic nerve/i] },
    { id: 'knee', y: lm.knee, mustHave: [/patella/i, /popliteal artery/i, /tibial nerve/i] },
    { id: 'calf', y: lm.calf, mustHave: [/tibia/i, /fibula/i, /tibialis anterior/i, /soleus/i, /anterior tibial artery/i, /tibial nerve/i] },
    { id: 'ankle', y: lm.ankle, mustHave: [/talus/i, /calcane/i, /tibial nerve/i] },
    { id: 'foot', y: lm.foot, mustHave: [/metatarsal/i] },
  ];

  for (const p of presets) {
    const { slices, allSlices, skinEnvelope } = computeCrossSection(entries, 'axial', p.y, false);
    const names = slices.map((s) => s.entry.meta.nameEn);
    console.log(
      `Axial [${p.id}] y=${p.y.toFixed(4)}m -> ${slices.length} visible / ${allSlices.length} all slices, skinPts=${skinEnvelope.length}`,
    );
    if (slices.length === 0) fail(`Preset ${p.id} produced zero slices`);
    if (skinEnvelope.length < 16) fail(`Preset ${p.id} skinEnvelope too sparse: ${skinEnvelope.length}`);

    // Issue #1 Regression Test: Pelvis & Hip skin contour must be bilaterally symmetric around midline u=0
    if (p.id === 'pelvis' || p.id === 'hip') {
      let minU = Infinity;
      let maxU = -Infinity;
      for (const pt of skinEnvelope) {
        if (pt.u < minU) minU = pt.u;
        if (pt.u > maxU) maxU = pt.u;
      }
      const midU = (minU + maxU) * 0.5;
      console.log(`  Symmetry [${p.id}]: u[${minU.toFixed(4)}, ${maxU.toFixed(4)}], midline offset=${(midU * 100).toFixed(2)} cm`);
      if (Math.abs(midU) > 0.012) {
        fail(`Preset ${p.id} skin contour is asymmetric! midline offset=${midU.toFixed(4)}m`);
      }
    }

    for (const re of p.mustHave) {
      if (!names.some((n) => re.test(n))) {
        console.warn(`  WARN: Preset ${p.id} (y=${p.y}) did not match ${re}; sample:`, names.slice(0, 12));
      }
    }
  }

  // Visibility-Invariance Test: hiding ALL muscles must NOT change skinEnvelope or allSlices!
  const before = computeCrossSection(entries, 'axial', lm.thigh, false);
  const toggledMuscles: THREE.Mesh[] = [];
  for (const e of entries) {
    if (e.meta.system === 'muscle') {
      e.mesh.visible = false;
      toggledMuscles.push(e.mesh);
    }
  }
  const after = computeCrossSection(entries, 'axial', lm.thigh, false);
  for (const m of toggledMuscles) m.visible = true;

  if (before.skinEnvelope.length !== after.skinEnvelope.length) {
    fail(
      `Skin envelope changed when hiding muscles: ${before.skinEnvelope.length} -> ${after.skinEnvelope.length}`,
    );
  }
  if (before.allSlices.length !== after.allSlices.length) {
    fail(`allSlices changed when hiding muscles: ${before.allSlices.length} -> ${after.allSlices.length}`);
  }
  if (after.slices.length >= before.slices.length) {
    fail(`visible slices did not shrink when hiding muscles`);
  }
  console.log(
    `Visibility-invariance OK: skinEnvelope stayed ${after.skinEnvelope.length} pts, allSlices=${after.allSlices.length}, visible=${before.slices.length}->${after.slices.length}`,
  );

  const sag = computeCrossSection(entries, 'sagittal', -0.092, false);
  const cor = computeCrossSection(entries, 'coronal', -0.012, false);
  console.log(`Sagittal x=-0.092m -> ${sag.slices.length} slices, skinPts=${sag.skinEnvelope.length}`);
  console.log(`Coronal z=-0.012m -> ${cor.slices.length} slices, skinPts=${cor.skinEnvelope.length}`);
  if (sag.slices.length < 15) fail(`Sagittal slice too sparse: ${sag.slices.length}`);
  if (cor.slices.length < 15) fail(`Coronal slice too sparse: ${cor.slices.length}`);
  if (sag.skinEnvelope.length < 24) fail(`Sagittal skinEnvelope too sparse: ${sag.skinEnvelope.length}`);
  if (cor.skinEnvelope.length < 24) fail(`Coronal skinEnvelope too sparse: ${cor.skinEnvelope.length}`);

  const t0 = performance.now();
  const N = 25;
  for (let i = 0; i < N; i++) {
    computeCrossSection(entries, 'axial', 0.05 + (i / N) * 0.90, false);
  }
  const avgMs = (performance.now() - t0) / N;
  console.log(`Average full real-mesh cross-section time: ${avgMs.toFixed(2)} ms`);
  console.log('ALL REAL Z-ANATOMY CHECKS PASSED');
}

main().catch((err) => {
  console.error(err);
  throw err;
});
