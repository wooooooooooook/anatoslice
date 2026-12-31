import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { KHRDracoMeshCompression } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import * as THREE from 'three';
import { VariationManager } from '../src/anatomy/VariationManager.ts';
import { COMPARTMENT_META, classifyCompartment, isHollowFasciaStructure } from '../src/anatomy/compartments.ts';
import { lookupKoreanAnatomy } from '../src/anatomy/koreanDictionary.ts';
import { getModuleROI, MODULE_SLICE_RANGES } from '../src/anatomy/landmarks.ts';
import type { AnatomyEntry, AnatomySystem, AtlasModule, LowerLimbManifest, SliceAxis } from '../src/anatomy/types.ts';
import { computeCrossSection, pointInSlicedStructure, sliceEntry } from '../src/slicing/CrossSectionEngine.ts';
import { getModulePlaneFrame, MODULE_AXES } from '../src/slicing/PlaneFrames.ts';
import { computeInteriorAnchor, formatMirroredNameKo, layoutBilateralLabels } from '../src/viewer/LabelLayout.ts';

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
    'lower_limb_joints.glb',
    'lower_limb_tendons.glb',
    'lower_limb_muscular.glb',
    'lower_limb_cardiovascular.glb',
    'lower_limb_nervous.glb',
  ];

  const entries: AnatomyEntry[] = [];
  const counts: Record<AnatomySystem, number> = {
    skin: 0,
    bone: 0,
    ligament: 0,
    tendon: 0,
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
      const compartmentId = classifyCompartment(item.nameEn, item.system);
      const compMeta = COMPARTMENT_META[compartmentId];
      if (!compMeta) {
        fail(`${id} (${item.nameEn}) mapped to invalid compartmentId: ${compartmentId}`);
      }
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
          compartmentId,
          compartmentColor: compMeta.fillColor,
          leaderColor: compMeta.leaderColor,
          isHollowFascia: isHollowFasciaStructure(item.nameEn, item.system),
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
  if (entries.length < 350) fail(`Expected >= 350 real structures, got ${entries.length}`);
  if (counts.ligament < 100) fail(`Expected >= 100 ligaments/joints/fasciae, got ${counts.ligament}`);
  if (counts.tendon < 35) fail(`Expected >= 35 tendons, got ${counts.tendon}`);

  const lm = manifest.landmarks;
  const presets = [
    { id: 'pelvis', y: lm.pelvis, mustHave: [/sacrum/i, /hip bone/i, /gluteus maximus/i] },
    { id: 'hip', y: lm.hip, mustHave: [/femur/i, /hip bone/i, /gluteus maximus/i, /sciatic nerve/i, /acetabular labrum/i, /ligament of head of femur/i] },
    { id: 'thigh', y: lm.thigh, mustHave: [/femur/i, /rectus femoris/i, /vastus lateralis/i, /femoral artery/i, /great saphenous vein/i, /sciatic nerve/i] },
    { id: 'knee', y: lm.knee, mustHave: [/patella/i, /popliteal artery/i, /tibial nerve/i, /anterior cruciate ligament/i, /posterior cruciate ligament/i, /fibular collateral ligament/i] },
    { id: 'calf', y: lm.calf, mustHave: [/tibia/i, /fibula/i, /tibialis anterior/i, /soleus/i, /anterior tibial artery/i, /tibial nerve/i, /interosseous membrane of leg/i] },
    { id: 'ankle', y: lm.ankle, mustHave: [/talus/i, /calcane/i, /tibial nerve/i, /calcaneal tendon/i] },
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

  // Regression Test: Major muscles must resolve to Korean names with labelPriority >= 70
  const keyMuscles = [
    'Adductor magnus',
    'Adductor longus',
    'Long head of biceps femoris',
    'Short head of biceps femoris',
    'Lateral head of gastrocnemius',
    'Medial head of gastrocnemius',
    'Psoas major',
    'Tensor fasciae latae',
  ];
  const hangulRe = /[가-힣]/;
  for (const name of keyMuscles) {
    const found = entries.find((e) => e.meta.nameEn.toLowerCase() === name.toLowerCase());
    if (!found) fail(`Expected major muscle missing from manifest: ${name}`);
    if (!hangulRe.test(found.meta.nameKo)) {
      fail(`Muscle "${name}" did not resolve to Korean: "${found.meta.nameKo}"`);
    }
    if (found.meta.labelPriority < 70) {
      fail(`Muscle "${name}" labelPriority too low: ${found.meta.labelPriority}`);
    }
  }
  console.log(`Dictionary check OK: all ${keyMuscles.length} key muscles mapped to Korean (prio >= 70)`);

  // Bilateral Callout Layout Engine Test across all 7 axial presets
  const canvasW = 900;
  const canvasH = 720;
  for (const p of presets) {
    const { allSlices, skinEnvelope } = computeCrossSection(entries, 'axial', p.y, false);
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (const pt of skinEnvelope) {
      if (pt.u < minU) minU = pt.u;
      if (pt.u > maxU) maxU = pt.u;
      if (pt.v < minV) minV = pt.v;
      if (pt.v > maxV) maxV = pt.v;
    }
    const midU = (minU + maxU) * 0.5;
    const midV = (minV + maxV) * 0.5;
    const scale = Math.min(360 / Math.max(0.05, maxU - minU), 480 / Math.max(0.05, maxV - minV));
    const toScreen = (u: number, v: number) => ({
      x: canvasW * 0.5 + (u - midU) * scale,
      y: canvasH * 0.5 - (v - midV) * scale,
    });
    const fovRect = {
      left: canvasW * 0.5 - 210,
      right: canvasW * 0.5 + 210,
      top: 90,
      bottom: 630,
      width: 420,
      height: 540,
    };

    const labels = layoutBilateralLabels({
      slices: allSlices,
      toScreen,
      canvasW,
      canvasH,
      fovRect,
      selectedId: null,
      hoveredId: null,
      labelLang: 'ko',
      overlayStyle: 'compartment',
      isFocusMode: true,
    });

    if (labels.length === 0) fail(`layoutBilateralLabels returned 0 labels for preset ${p.id}`);

    for (const side of ['left', 'right'] as const) {
      const col = labels.filter((l) => l.side === side).sort((a, b) => a.labelY - b.labelY);
      for (let i = 1; i < col.length; i++) {
        const gap = col[i].labelY - col[i - 1].labelY;
        if (gap < 17.9) {
          fail(`Label overlap in preset ${p.id} (${side}): gap=${gap.toFixed(2)}px`);
        }
      }
      for (const l of col) {
        if (l.labelY < 40 || l.labelY > canvasH - 25) {
          fail(`Label out of vertical bounds in preset ${p.id}: y=${l.labelY.toFixed(1)}`);
        }
      }
    }

    // Check interior anchors for large solid structures (skip hollow fascia membranes)
    let insideCount = 0;
    let checkedCount = 0;
    for (const s of allSlices) {
      if (s.outerArea < 1e-4) continue;
      if (s.entry.meta.isHollowFascia) continue;
      checkedCount++;
      const a = computeInteriorAnchor(s);
      if (pointInSlicedStructure(a.u, a.v, s)) insideCount++;
    }
    if (checkedCount > 0 && insideCount < checkedCount) {
      fail(`Interior anchor missed polygon in preset ${p.id}: ${insideCount}/${checkedCount}`);
    }
    console.log(
      `  Labels [${p.id}]: ${labels.length} callouts (L:${labels.filter((l) => l.side === 'left').length}, R:${labels.filter((l) => l.side === 'right').length}), interior anchors=${insideCount}/${checkedCount}`,
    );
  }

  // Hollow Fascia Regression Test: Fascia lata (y=0.60) & Crural fascia (y=0.24)
  for (const [name, y] of [
    ['Fascia lata', 0.60],
    ['Crural fascia', 0.24],
  ] as const) {
    const entry = entries.find((e) => e.meta.nameEn.toLowerCase() === name.toLowerCase());
    if (!entry) fail(`Expected fascia missing: ${name}`);
    if (!entry.meta.isHollowFascia) fail(`${name} must be classified as isHollowFascia=true`);

    const res = computeCrossSection(entries, 'axial', y, false);
    const slice = res.allSlices.find((s) => s.entry.meta.id === entry.meta.id);
    if (!slice) fail(`${name} did not slice at y=${y}`);

    const anchor = computeInteriorAnchor(slice);
    const pts = slice.loops[0].points;
    let minEdgeDist = Infinity;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const a = pts[j];
      const b = pts[i];
      const dx = b.u - a.u;
      const dy = b.v - a.v;
      const lenSq = dx * dx + dy * dy;
      const t = lenSq > 1e-14 ? Math.max(0, Math.min(1, ((anchor.u - a.u) * dx + (anchor.v - a.v) * dy) / lenSq)) : 0;
      const d = Math.hypot(anchor.u - (a.u + dx * t), anchor.v - (a.v + dy * t));
      if (d < minEdgeDist) minEdgeDist = d;
    }
    if (minEdgeDist > 1e-5) {
      fail(`${name} anchor not on perimeter! dist=${minEdgeDist}`);
    }
    console.log(`  Hollow fascia OK: ${name} at y=${y.toFixed(2)}m -> perimeter anchor dist=${minEdgeDist.toExponential(1)}`);
  }

  // Real Z-Anatomy Ankle Ligaments & Tendons Regression Test
  const mustAnkleTendons = [
    'Calcaneal tendon',
    'Tendon of tibialis anterior muscle',
    'Tendon of tibialis posterior muscle',
    'Tendon of flexor hallucis longus',
    'Tendon of flexor digitorum longus',
    'Tendon of fibularis longus muscle',
    'Tendon of fibularis brevis muscle',
  ];
  for (const name of mustAnkleTendons) {
    const found = entries.find((e) => e.meta.nameEn.toLowerCase() === name.toLowerCase());
    if (!found) fail(`Expected tendon missing: ${name}`);
    if (found.meta.system !== 'tendon') fail(`"${name}" must have system='tendon', got '${found.meta.system}'`);
    if (!hangulRe.test(found.meta.nameKo)) fail(`Tendon "${name}" missing Korean name: "${found.meta.nameKo}"`);
  }
  console.log(`Tendon dictionary check OK: all ${mustAnkleTendons.length} key ankle tendons mapped to system='tendon' + Korean`);

  const mustSolidLigaments = [
    'Anterior talofibular ligament',
    'Calcaneofibular ligament',
    'Posterior talofibular ligament',
    'Anterior tibiofibular ligament',
    'Posterior tibiofibular ligament',
    'Posterior tibiotalar ligament',
    'Tibiocalcaneal ligament',
    'Tibionavicular ligament',
    'Talocalcaneal interosseous ligament',
    'Plantar calcaneonavicular ligament',
    'Anterior cruciate ligament',
    'Posterior cruciate ligament',
    'Medial meniscus',
    'Lateral meniscus',
    'Patellar ligament',
    'Superficial part of tibial collateral ligament',
    'Deep part of tibial collateral ligament',
    'Fibular collateral ligament',
    'Acetabular labrum',
    'Ligament of head of femur',
    'Interosseous membrane of leg',
  ];
  for (const name of mustSolidLigaments) {
    const found = entries.find((e) => e.meta.nameEn.toLowerCase() === name.toLowerCase());
    if (!found) fail(`Expected real Z-Anatomy ligament missing: ${name}`);
    if (found.meta.isHollowFascia) fail(`Solid ligament "${name}" must NOT be hollow fascia`);
    if (!hangulRe.test(found.meta.nameKo)) fail(`Ligament "${name}" missing Korean name: "${found.meta.nameKo}"`);
  }
  console.log(`Real ligament check OK: all ${mustSolidLigaments.length} key hip/knee/leg/ankle ligaments present, solid & Korean-mapped`);

  const anklePlanes: Array<{ axis: 'axial' | 'coronal' | 'sagittal'; pos: number; expectNames: string[] }> = [
    { axis: 'axial', pos: 0.084, expectNames: ['Anterior tibiofibular ligament', 'Posterior tibiofibular ligament', 'Calcaneal tendon', 'Tendon of tibialis anterior muscle'] },
    { axis: 'axial', pos: 0.062, expectNames: ['Anterior talofibular ligament', 'Posterior talofibular ligament', 'Tibiocalcaneal ligament', 'Tibionavicular ligament', 'Tendon of tibialis posterior muscle', 'Tendon of flexor hallucis longus', 'Tendon of fibularis longus muscle', 'Tendon of fibularis brevis muscle'] },
    { axis: 'axial', pos: 0.048, expectNames: ['Talocalcaneal interosseous ligament', 'Calcaneofibular ligament', 'Plantar calcaneonavicular ligament', 'Tendon of flexor digitorum longus'] },
    { axis: 'coronal', pos: -0.041, expectNames: ['Tibia', 'Fibula', 'Talus', 'Tibiocalcaneal ligament', 'Posterior tibiotalar ligament', 'Talocalcaneal interosseous ligament'] },
    { axis: 'coronal', pos: -0.052, expectNames: ['Calcaneofibular ligament', 'Posterior tibiofibular ligament'] },
    { axis: 'coronal', pos: -0.026, expectNames: ['Plantar calcaneonavicular ligament', 'Anterior tibiofibular ligament'] },
    { axis: 'sagittal', pos: -0.097, expectNames: ['Anterior talofibular ligament', 'Calcaneofibular ligament', 'Posterior talofibular ligament'] },
    { axis: 'sagittal', pos: -0.080, expectNames: ['Talocalcaneal interosseous ligament'] },
    { axis: 'sagittal', pos: -0.073, expectNames: ['Calcaneal tendon'] },
    { axis: 'oblique_axial', pos: 0.010, expectNames: ['Talus', 'Fibula', 'Tendon of fibularis brevis muscle', 'Tendon of fibularis longus muscle', 'Posterior talofibular ligament'] },
    { axis: 'oblique_axial', pos: 0.000, expectNames: ['Talus', 'Calcaneus', 'Tendon of fibularis brevis muscle', 'Tendon of fibularis longus muscle', 'Talocalcaneal interosseous ligament'] },
  ];

  for (const ap of anklePlanes) {
    const res = computeCrossSection(entries, ap.axis, ap.pos, false, 'ankle');
    const sliceNames = new Set(res.allSlices.map((s) => s.entry.meta.nameEn.toLowerCase()));
    for (const nm of ap.expectNames) {
      if (!sliceNames.has(nm.toLowerCase())) {
        fail(`Real ankle structure "${nm}" failed to slice on ${ap.axis} @ ${ap.pos}`);
      }
    }

    const roi = getModuleROI('ankle', ap.axis);
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    if (roi) {
      minU = roi.minU; maxU = roi.maxU; minV = roi.minV; maxV = roi.maxV;
    } else {
      for (const pt of res.skinEnvelope) {
        if (pt.u < minU) minU = pt.u;
        if (pt.u > maxU) maxU = pt.u;
        if (pt.v < minV) minV = pt.v;
        if (pt.v > maxV) maxV = pt.v;
      }
    }
    const midU = (minU + maxU) * 0.5;
    const midV = (minV + maxV) * 0.5;
    const scale = Math.min(360 / Math.max(0.04, maxU - minU), 480 / Math.max(0.04, maxV - minV));
    const toScreen = (u: number, v: number) => ({
      x: canvasW * 0.5 + (u - midU) * scale,
      y: canvasH * 0.5 - (v - midV) * scale,
    });
    const fovRect = { left: 240, right: 660, top: 90, bottom: 630, width: 420, height: 540 };
    const labels = layoutBilateralLabels({
      slices: res.allSlices,
      toScreen,
      canvasW,
      canvasH,
      fovRect,
      selectedId: null,
      hoveredId: null,
      labelLang: 'ko',
      overlayStyle: 'compartment',
      isFocusMode: true,
      roiBounds: roi,
    });
    if (labels.length === 0) fail(`Ankle ${ap.axis}@${ap.pos} produced 0 labels`);

    // Ensure no label overlap and all anchors strictly within ROI when ROI is active
    for (const side of ['left', 'right'] as const) {
      const col = labels.filter((l) => l.side === side).sort((a, b) => a.labelY - b.labelY);
      for (let i = 1; i < col.length; i++) {
        if (col[i].labelY - col[i - 1].labelY < 17.9) {
          fail(`Ankle label overlap on ${ap.axis}@${ap.pos} (${side})`);
        }
      }
    }
    if (roi) {
      for (const s of res.allSlices) {
        if (s.maxU < roi.minU || s.minU > roi.maxU || s.maxV < roi.minV || s.minV > roi.maxV) continue;
        const a = computeInteriorAnchor(s, roi);
        if (a.u < roi.minU - 1e-4 || a.u > roi.maxU + 1e-4 || a.v < roi.minV - 1e-4 || a.v > roi.maxV + 1e-4) {
          fail(`Ankle ROI anchor escaped bounds for ${s.entry.meta.nameEn} on ${ap.axis}@${ap.pos}: (${a.u.toFixed(3)},${a.v.toFixed(3)})`);
        }
      }
    }
    console.log(
      `  Ankle [${ap.axis} @ ${ap.pos.toFixed(3)}m]: ${res.allSlices.length} slices, ${labels.length} callouts, checked=${ap.expectNames.length} real structures`,
    );
  }

  // Orthonormality check for EVERY clinical module plane frame
  for (const mod of ['lower_limb', 'hip', 'knee', 'ankle'] as AtlasModule[]) {
    for (const ax of MODULE_AXES[mod]) {
      const f = getModulePlaneFrame(mod, ax);
      const lenU = Math.hypot(...f.uAxis);
      const lenV = Math.hypot(...f.vAxis);
      const lenN = Math.hypot(...f.stackNormal);
      const dotUV = f.uAxis[0] * f.vAxis[0] + f.uAxis[1] * f.vAxis[1] + f.uAxis[2] * f.vAxis[2];
      const dotUN = f.uAxis[0] * f.stackNormal[0] + f.uAxis[1] * f.stackNormal[1] + f.uAxis[2] * f.stackNormal[2];
      const dotVN = f.vAxis[0] * f.stackNormal[0] + f.vAxis[1] * f.stackNormal[1] + f.vAxis[2] * f.stackNormal[2];
      if (Math.abs(lenU - 1) > 1e-4 || Math.abs(lenV - 1) > 1e-4 || Math.abs(lenN - 1) > 1e-4) {
        fail(`Non-unit frame vector for ${mod}/${ax}: |u|=${lenU}, |v|=${lenV}, |n|=${lenN}`);
      }
      if (Math.abs(dotUV) > 1e-4 || Math.abs(dotUN) > 1e-4 || Math.abs(dotVN) > 1e-4) {
        fail(`Non-orthogonal frame for ${mod}/${ax}: uv=${dotUV}, un=${dotUN}, vn=${dotVN}`);
      }
    }
  }
  console.log('  PlaneFrame orthonormality OK across all 4 modules (16 clinical planes)');

  // Real Z-Anatomy Knee Ligaments, Menisci & Tendons Slicing Test + Knee/Hip Module ROI & Label Checks
  const regionalChecks: Array<{
    module: Exclude<AtlasModule, 'lower_limb' | 'ankle'>;
    planes: Array<{ axis: SliceAxis; pos: number; expectNames: string[] }>;
  }> = [
    {
      module: 'knee',
      planes: [
        {
          axis: 'axial',
          pos: 0.425,
          expectNames: ['Anterior cruciate ligament', 'Posterior cruciate ligament', 'Lateral meniscus', 'Medial meniscus', 'Fibular collateral ligament', 'Superficial part of tibial collateral ligament', 'Patellar ligament'],
        },
        {
          axis: 'axial',
          pos: 0.448,
          expectNames: ['Patella', 'Anterior cruciate ligament', 'Quadriceps tendon', 'Popliteal artery', 'Tibial nerve'],
        },
        {
          axis: 'coronal',
          pos: -0.036,
          expectNames: ['Anterior cruciate ligament', 'Medial meniscus', 'Lateral meniscus', 'Fibular collateral ligament'],
        },
        {
          axis: 'coronal',
          pos: -0.025,
          expectNames: ['Anterior cruciate ligament', 'Deep part of tibial collateral ligament', 'Superficial part of tibial collateral ligament', 'Medial meniscus'],
        },
        {
          axis: 'sagittal',
          pos: -0.080,
          expectNames: ['Patellar ligament', 'Quadriceps tendon', 'Anterior cruciate ligament', 'Posterior cruciate ligament', 'Infrapatellar fat pad'],
        },
        {
          axis: 'sagittal',
          pos: -0.114,
          expectNames: ['Fibular collateral ligament', 'Fibula', 'Common fibular nerve'],
        },
        {
          axis: 'oblique_sagittal',
          pos: 0.000,
          expectNames: ['Femur', 'Tibia', 'Anterior cruciate ligament', 'Posterior cruciate ligament'],
        },
        {
          axis: 'oblique_coronal',
          pos: 0.000,
          expectNames: ['Femur', 'Tibia', 'Anterior cruciate ligament', 'Posterior cruciate ligament', 'Lateral meniscus', 'Medial meniscus', 'Fibular collateral ligament', 'Superficial part of tibial collateral ligament'],
        },
      ],
    },
    {
      module: 'hip',
      planes: [
        {
          axis: 'axial',
          pos: 0.858,
          expectNames: ['Femur', 'Hip bone', 'Acetabular labrum', 'Ligament of head of femur', 'Piriformis muscle', 'Sciatic nerve'],
        },
        {
          axis: 'axial',
          pos: 0.845,
          expectNames: ['Acetabular labrum', 'Ischiofemoral ligament', 'Pubofemoral ligament', 'Zona orbicularis', 'Sciatic nerve'],
        },
        {
          axis: 'axial',
          pos: 0.822,
          expectNames: ['Femur', 'Zona orbicularis', 'Tendon of psoas major', 'Quadratus femoris muscle', 'Sciatic nerve'],
        },
        {
          axis: 'coronal',
          pos: -0.005,
          expectNames: ['Femur', 'Hip bone', 'Acetabular labrum', 'Ligament of head of femur', 'Pubofemoral ligament'],
        },
        {
          axis: 'coronal',
          pos: 0.012,
          expectNames: ['Acetabular labrum', 'Femoral artery', 'Femoral vein', 'Femoral nerve'],
        },
        {
          axis: 'sagittal',
          pos: -0.084,
          expectNames: ['Femur', 'Hip bone', 'Acetabular labrum', 'Ischiofemoral ligament', 'Pubofemoral ligament'],
        },
        {
          axis: 'sagittal',
          pos: -0.064,
          expectNames: ['Acetabular labrum', 'Transverse acetabular ligament', 'Femoral artery', 'Sciatic nerve'],
        },
        {
          axis: 'oblique_axial',
          pos: 0.000,
          expectNames: ['Femur', 'Hip bone', 'Acetabular labrum', 'Zona orbicularis'],
        },
        {
          axis: 'oblique_axial',
          pos: -0.012,
          expectNames: ['Femur', 'Hip bone', 'Acetabular labrum', 'Ligament of head of femur', 'Zona orbicularis'],
        },
      ],
    },
  ];

  for (const rc of regionalChecks) {
    for (const p of rc.planes) {
      const range = MODULE_SLICE_RANGES[rc.module][p.axis];
      if (!range) fail(`Missing slice range for ${rc.module}/${p.axis}`);
      if (p.pos < range.min || p.pos > range.max) {
        fail(`Module ${rc.module} preset ${p.axis}@${p.pos} outside range [${range.min}, ${range.max}]`);
      }
      const res = computeCrossSection(entries, p.axis, p.pos, false, rc.module);
      if (res.skinEnvelope.length < 16) {
        fail(`Module ${rc.module} ${p.axis}@${p.pos} skinEnvelope too sparse: ${res.skinEnvelope.length}`);
      }
      const sliceNames = new Set(res.allSlices.map((s) => s.entry.meta.nameEn.toLowerCase()));
      for (const nm of p.expectNames) {
        if (!sliceNames.has(nm.toLowerCase())) {
          fail(`Real ${rc.module} structure "${nm}" failed to slice on ${p.axis} @ ${p.pos}`);
        }
      }
      const roi = getModuleROI(rc.module, p.axis);
      let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
      if (roi) {
        minU = roi.minU; maxU = roi.maxU; minV = roi.minV; maxV = roi.maxV;
      } else {
        for (const pt of res.skinEnvelope) {
          if (pt.u < minU) minU = pt.u;
          if (pt.u > maxU) maxU = pt.u;
          if (pt.v < minV) minV = pt.v;
          if (pt.v > maxV) maxV = pt.v;
        }
      }
      const midU = (minU + maxU) * 0.5;
      const midV = (minV + maxV) * 0.5;
      const scale = Math.min(360 / Math.max(0.04, maxU - minU), 480 / Math.max(0.04, maxV - minV));
      const toScreen = (u: number, v: number) => ({
        x: canvasW * 0.5 + (u - midU) * scale,
        y: canvasH * 0.5 - (v - midV) * scale,
      });
      const fovRect = { left: 240, right: 660, top: 90, bottom: 630, width: 420, height: 540 };
      const labels = layoutBilateralLabels({
        slices: res.allSlices,
        toScreen,
        canvasW,
        canvasH,
        fovRect,
        selectedId: null,
        hoveredId: null,
        labelLang: 'ko',
        overlayStyle: 'compartment',
        isFocusMode: true,
        roiBounds: roi,
      });
      if (labels.length === 0) fail(`Module ${rc.module} ${p.axis}@${p.pos} produced 0 labels`);
      for (const side of ['left', 'right'] as const) {
        const col = labels.filter((l) => l.side === side).sort((a, b) => a.labelY - b.labelY);
        for (let i = 1; i < col.length; i++) {
          if (col[i].labelY - col[i - 1].labelY < 17.9) {
            fail(`Module ${rc.module} label overlap on ${p.axis}@${p.pos} (${side})`);
          }
        }
      }
      if (roi) {
        for (const s of res.allSlices) {
          if (s.maxU < roi.minU || s.minU > roi.maxU || s.maxV < roi.minV || s.minV > roi.maxV) continue;
          const a = computeInteriorAnchor(s, roi);
          if (a.u < roi.minU - 1e-4 || a.u > roi.maxU + 1e-4 || a.v < roi.minV - 1e-4 || a.v > roi.maxV + 1e-4) {
            fail(`${rc.module} ROI anchor escaped bounds for ${s.entry.meta.nameEn} on ${p.axis}@${p.pos}: (${a.u.toFixed(3)},${a.v.toFixed(3)})`);
          }
        }
      }
      console.log(
        `  ${rc.module.toUpperCase()} [${p.axis} @ ${p.pos.toFixed(3)}m]: ${res.allSlices.length} slices, ${labels.length} callouts, checked=${p.expectNames.length} real structures`,
      );
    }
  }

  // Left/Right Mirroring Regression Test
  {
    const mRes = computeCrossSection(entries, 'axial', lm.pelvis, false);
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (const pt of mRes.skinEnvelope) {
      if (pt.u < minU) minU = pt.u;
      if (pt.u > maxU) maxU = pt.u;
      if (pt.v < minV) minV = pt.v;
      if (pt.v > maxV) maxV = pt.v;
    }
    const midU = (minU + maxU) * 0.5;
    const midV = (minV + maxV) * 0.5;
    const scale = Math.min(360 / Math.max(0.05, maxU - minU), 480 / Math.max(0.05, maxV - minV));
    const fovRect = { left: 240, right: 660, top: 90, bottom: 630, width: 420, height: 540 };
    const labelsR = layoutBilateralLabels({
      slices: mRes.allSlices,
      toScreen: (u, v) => ({ x: canvasW * 0.5 + (u - midU) * scale, y: canvasH * 0.5 - (v - midV) * scale }),
      canvasW,
      canvasH,
      fovRect,
      selectedId: null,
      hoveredId: null,
      labelLang: 'ko',
      overlayStyle: 'compartment',
      isFocusMode: true,
      mirrored: false,
    });
    const labelsL = layoutBilateralLabels({
      slices: mRes.allSlices,
      toScreen: (u, v) => ({ x: canvasW * 0.5 - (u - midU) * scale, y: canvasH * 0.5 - (v - midV) * scale }),
      canvasW,
      canvasH,
      fovRect,
      selectedId: null,
      hoveredId: null,
      labelLang: 'ko',
      overlayStyle: 'compartment',
      isFocusMode: true,
      mirrored: true,
    });
    for (const side of ['left', 'right'] as const) {
      const col = labelsL.filter((l) => l.side === side).sort((a, b) => a.labelY - b.labelY);
      for (let i = 1; i < col.length; i++) {
        if (col[i].labelY - col[i - 1].labelY < 17.9) {
          fail(`Mirrored label overlap (${side}) gap=${(col[i].labelY - col[i - 1].labelY).toFixed(2)}`);
        }
      }
    }
    const sideMapR = new Map(labelsR.map((l) => [l.id, l.side]));
    let flippedCount = 0;
    for (const l of labelsL) {
      const rSide = sideMapR.get(l.id);
      if (rSide && rSide !== l.side) flippedCount++;
    }
    if (flippedCount === 0) fail('Mirrored layout did not flip any label left/right assignments');
    const swapped = formatMirroredNameKo('좌측 관골 (볼기뼈)', 'l', true);
    if (swapped !== '우측 관골 (볼기뼈)') fail(`formatMirroredNameKo failed: got "${swapped}"`);
    console.log(`  Mirroring OK: ${flippedCount} callout sides flipped cleanly, contralateral label swap verified`);
  }

  const calfRes = computeCrossSection(entries, 'axial', lm.calf, false);
  const calfNames = new Set(calfRes.allSlices.map((s) => s.entry.meta.nameEn.toLowerCase()));
  if (!calfNames.has('interosseous membrane of leg')) {
    fail(`Interosseous membrane of leg failed to slice at y=${lm.calf}`);
  }
  console.log(`  Hip & Calf real ligaments OK (y=${lm.hip.toFixed(3)}m, ${lm.calf.toFixed(3)}m)`);

  // Normal Variation Registry & Watertight Cross-Section Verification (all 17 groups / 21 subtypes)
  const baseById = new Map<string, AnatomyEntry>(entries.map((e) => [e.meta.id, e]));
  const varMgr = new VariationManager();
  let totalOptionsChecked = 0;

  for (const group of varMgr.groups) {
    for (const hostId of group.hostStructureIds) {
      if (!baseById.has(hostId)) {
        fail(`Variation ${group.id} references missing hostStructureId: ${hostId}`);
      }
    }
    for (const opt of group.options) {
      for (const rid of opt.replaceStructureIds ?? []) {
        if (!baseById.has(rid)) fail(`Variation ${group.id}/${opt.id} missing replaceStructureId: ${rid}`);
      }
      for (const aid of opt.absentStructureIds ?? []) {
        if (!baseById.has(aid)) fail(`Variation ${group.id}/${opt.id} missing absentStructureId: ${aid}`);
      }

      varMgr.clearAll();
      varMgr.setOption(group.id, opt.id);
      const resolved = varMgr.resolve(entries, baseById, []);

      // Validate finite bounds and watertight slicing for every generated variant entry
      if (opt.kind !== 'absent' && resolved.variantEntries.length === 0) {
        fail(`Variation ${group.id}/${opt.id} produced zero variant entries`);
      }
      for (const ve of resolved.variantEntries) {
        if (ve.triangles.length < 27) {
          fail(`Variation entry ${ve.meta.id} has too few triangles (${ve.triangles.length / 9})`);
        }
        for (let k = 0; k < ve.triangles.length; k++) {
          if (!Number.isFinite(ve.triangles[k])) {
            fail(`Variation entry ${ve.meta.id} contains non-finite vertex coordinate`);
          }
        }
        const b = ve.bounds;
        if (b.min.x < -0.25 || b.max.x > 0.25 || b.min.y < -0.02 || b.max.y > 1.08) {
          fail(`Variation entry ${ve.meta.id} outside lower-limb corridor: x[${b.min.x.toFixed(3)},${b.max.x.toFixed(3)}] y[${b.min.y.toFixed(3)},${b.max.y.toFixed(3)}]`);
        }
      }

      const bv = opt.bestView;
      const bvRange = MODULE_SLICE_RANGES[bv.module][bv.axis];
      if (!bvRange) fail(`Variation ${group.id}/${opt.id} missing range for ${bv.module}/${bv.axis}`);
      if (bv.position < bvRange.min || bv.position > bvRange.max) {
        fail(`Variation ${group.id}/${opt.id} bestView ${bv.module}/${bv.axis}@${bv.position} outside [${bvRange.min}, ${bvRange.max}]`);
      }
      const res = computeCrossSection(resolved.activeEntries, bv.axis, bv.position, false, bv.module);
      const slicedIds = new Set(res.allSlices.map((s) => s.entry.meta.id));

      for (const suppressedId of resolved.suppressedIds) {
        if (slicedIds.has(suppressedId)) {
          fail(`Suppressed standard structure ${suppressedId} leaked into slices for ${group.id}/${opt.id}`);
        }
      }

      if (resolved.variantEntries.length > 0) {
        let hitCount = 0;
        for (const ve of resolved.variantEntries) {
          if (slicedIds.has(ve.meta.id)) {
            const s = res.allSlices.find((item) => item.entry.meta.id === ve.meta.id)!;
            if (s.loops.length === 0) {
              fail(`Variant ${ve.meta.id} sliced with 0 closed loops at ${bv.axis}@${bv.position}`);
            }
            hitCount++;
          }
        }
        if (hitCount === 0) {
          fail(`Variation ${group.id}/${opt.id} did not intersect bestView ${bv.axis}@${bv.position}`);
        }
      }

      if (resolved.suppressedIds.size > 0) {
        let ghostHits = 0;
        for (const ge of resolved.ghostEntries) {
          const gs = sliceEntry(ge, res.basis);
          if (gs && gs.loops.length > 0) ghostHits++;
        }
        if (ghostHits === 0) {
          fail(`Variation ${group.id}/${opt.id} produced 0 ghost contours at bestView ${bv.axis}@${bv.position}`);
        }
      }

      totalOptionsChecked++;
    }
  }
  varMgr.dispose();
  console.log(`Normal variations check OK: ${varMgr.groups.length} groups / ${totalOptionsChecked} subtypes verified across bestView + ghost slicing`);

  const t0 = performance.now();
  const N = 25;
  for (let i = 0; i < N; i++) {
    computeCrossSection(entries, 'axial', 0.05 + (i / N) * 0.90, false);
  }
  const avgMs = (performance.now() - t0) / N;
  console.log(`Average full real-mesh cross-section time (with SliceIndex): ${avgMs.toFixed(2)} ms`);
  if (avgMs > 6.0) {
    fail(`Base cross-section slicing too slow: ${avgMs.toFixed(2)} ms (expected <= 6.0 ms)`);
  }

  // Regional Loop-Subdivision HD LOD Pack Verification (hip / knee / ankle)
  const lodManifestPath = path.join(modelsDir, 'lod_manifest.json');
  if (!fs.existsSync(lodManifestPath)) fail(`Missing LOD manifest at ${lodManifestPath}`);
  const lodManifest = JSON.parse(fs.readFileSync(lodManifestPath, 'utf8')) as {
    regions: Record<
      string,
      { file: string; sizeBytes: number; structureCount: number; baseTrisTotal: number; hdTrisTotal: number }
    >;
  };

  const lodExpectPlanes: Record<
    string,
    {
      axis: SliceAxis;
      pos: number;
      expect: string[];
      oblPlanes: Array<{ axis: SliceAxis; pos: number; limitMs: number }>;
    }
  > = {
    hip: {
      axis: 'axial',
      pos: 0.858,
      expect: ['Femur', 'Hip bone', 'Acetabular labrum', 'Sciatic nerve'],
      oblPlanes: [{ axis: 'oblique_axial', pos: 0.0, limitMs: 9.5 }],
    },
    knee: {
      axis: 'axial',
      pos: 0.425,
      expect: ['Anterior cruciate ligament', 'Posterior cruciate ligament', 'Lateral meniscus', 'Medial meniscus'],
      oblPlanes: [
        { axis: 'oblique_coronal', pos: 0.0, limitMs: 9.5 },
        { axis: 'oblique_sagittal', pos: 0.0, limitMs: 22.0 },
      ],
    },
    ankle: {
      axis: 'axial',
      pos: 0.062,
      expect: ['Anterior talofibular ligament', 'Posterior talofibular ligament', 'Tibiocalcaneal ligament'],
      oblPlanes: [{ axis: 'oblique_axial', pos: 0.0, limitMs: 9.5 }],
    },
  };

  for (const regKey of ['hip', 'knee', 'ankle'] as const) {
    const regInfo = lodManifest.regions[regKey];
    if (!regInfo) fail(`LOD manifest missing region: ${regKey}`);
    const lodPath = path.join(modelsDir, regInfo.file);
    if (!fs.existsSync(lodPath)) fail(`Missing HD LOD GLB: ${lodPath}`);

    const doc = await io.read(lodPath);
    const hdById = new Map<string, { triangles: Float32Array; bounds: THREE.Box3 }>();
    let totalHdTris = 0;

    for (const node of doc.getRoot().listNodes()) {
      const meshNode = node.getMesh();
      if (!meshNode) continue;
      const id = node.getName();
      if (!baseById.has(id)) fail(`LOD ${regKey} node ${id} missing from base manifest`);
      const prim = meshNode.listPrimitives()[0];
      const posArr = prim.getAttribute('POSITION')?.getArray();
      const idxArr = prim.getIndices()?.getArray();
      if (!posArr || !idxArr || idxArr.length < 3) fail(`LOD ${regKey} node ${id} empty`);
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
            fail(`LOD ${regKey} node ${id} non-finite vertex`);
          }
          triangles[t * 9 + k * 3] = x;
          triangles[t * 9 + k * 3 + 1] = y;
          triangles[t * 9 + k * 3 + 2] = z;
          bounds.expandByPoint(v.set(x, y, z));
        }
      }
      if (bounds.min.x < -0.255 || bounds.max.x > 0.255 || bounds.min.y < -0.02 || bounds.max.y > 1.08) {
        fail(`LOD ${regKey} node ${id} out of corridor`);
      }
      hdById.set(id, { triangles, bounds });
      totalHdTris += triCount;
    }

    if (totalHdTris <= regInfo.baseTrisTotal * 3) {
      fail(`LOD ${regKey} triangle density did not grow >= 3x: ${regInfo.baseTrisTotal} -> ${totalHdTris}`);
    }

    // Build hybrid entries with HD geometries swapped in and verify slicing & speed
    const hybridEntries = entries.map((e) => {
      const hd = hdById.get(e.meta.id);
      return hd ? { ...e, triangles: hd.triangles, bounds: hd.bounds } : e;
    });
    const ep = lodExpectPlanes[regKey];
    const exactRes = computeCrossSection(hybridEntries, ep.axis, ep.pos, false, regKey);
    const HN = 10;
    // Warm up lazy slab indices across the exact 10 benchmark positions
    for (let i = 0; i < HN; i++) {
      computeCrossSection(hybridEntries, ep.axis, ep.pos + (i - 5) * 0.0001, false, regKey);
    }
    const ht0 = performance.now();
    for (let i = 0; i < HN; i++) {
      computeCrossSection(hybridEntries, ep.axis, ep.pos + (i - 5) * 0.0001, false, regKey);
    }
    const hdAvgMs = (performance.now() - ht0) / HN;
    const hitNames = new Set(exactRes.allSlices.map((s) => s.entry.meta.nameEn.toLowerCase()));
    for (const nm of ep.expect) {
      if (!hitNames.has(nm.toLowerCase())) {
        fail(`LOD ${regKey} HD slice missing expected structure "${nm}" at ${ep.axis}@${ep.pos}`);
      }
    }
    // Benchmark oblique HD LOD slicing speed
    const oblStats: string[] = [];
    const oblFailures: string[] = [];
    for (const op of ep.oblPlanes) {
      for (let i = 0; i < HN; i++) {
        computeCrossSection(hybridEntries, op.axis, op.pos + (i - 5) * 0.0001, false, regKey);
      }
      const ot0 = performance.now();
      for (let i = 0; i < HN; i++) {
        computeCrossSection(hybridEntries, op.axis, op.pos + (i - 5) * 0.0001, false, regKey);
      }
      const oblAvgMs = (performance.now() - ot0) / HN;
      oblStats.push(`${op.axis}=${oblAvgMs.toFixed(2)} ms`);
      if (oblAvgMs > op.limitMs) {
        oblFailures.push(`${op.axis}: ${oblAvgMs.toFixed(2)} ms > ${op.limitMs.toFixed(1)} ms`);
      }
    }
    console.log(
      `  LOD [${regKey}] OK: ${hdById.size} HD structs, ${regInfo.baseTrisTotal.toLocaleString()} -> ${totalHdTris.toLocaleString()} tris (${(totalHdTris / regInfo.baseTrisTotal).toFixed(2)}x), ${(regInfo.sizeBytes / 1024 / 1024).toFixed(2)} MB, avg slice=${hdAvgMs.toFixed(2)} ms, ${oblStats.join(', ')}`,
    );
    if (hdAvgMs > 9.5) {
      fail(`LOD ${regKey} HD slicing too slow: ${hdAvgMs.toFixed(2)} ms`);
    }
    if (oblFailures.length > 0) {
      fail(`LOD ${regKey} HD oblique slicing too slow (${oblFailures.join('; ')})`);
    }
  }

  // Meniscus bone-clearance, posterior-overhang & sagittal preset checks
  const pointInsideTriangles = (tris: Float32Array, px: number, py: number, pz: number): boolean => {
    const qy = py + 1.37e-6;
    const qz = pz - 2.19e-6;
    let hits = 0;
    for (let i = 0; i < tris.length; i += 9) {
      const ax = tris[i], ay = tris[i + 1], az = tris[i + 2];
      const bx = tris[i + 3], by = tris[i + 4], bz = tris[i + 5];
      const cx = tris[i + 6], cy = tris[i + 7], cz = tris[i + 8];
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
  };
  const tibiaEntry = entries.find((e) => e.meta.id === 'll_sk_032');
  const femurEntry = entries.find((e) => e.meta.id === 'll_sk_030');
  if (!tibiaEntry || !femurEntry) fail('Missing femur/tibia for meniscus clearance check');
  for (const [mId, mLabel] of [['ll_jg_063', 'Lateral meniscus'], ['ll_jg_069', 'Medial meniscus']] as const) {
    const mEntry = entries.find((e) => e.meta.id === mId);
    if (!mEntry) fail(`Missing ${mLabel} (${mId})`);
    let inTib = 0;
    let inFem = 0;
    const seen = new Set<string>();
    for (let i = 0; i < mEntry.triangles.length; i += 3) {
      const x = mEntry.triangles[i];
      const y = mEntry.triangles[i + 1];
      const z = mEntry.triangles[i + 2];
      const key = `${Math.round(x * 50000)},${Math.round(y * 50000)},${Math.round(z * 50000)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (pointInsideTriangles(tibiaEntry.triangles, x, y, z)) inTib++;
      if (pointInsideTriangles(femurEntry.triangles, x, y, z)) inFem++;
    }
    if (inTib > 2 || inFem > 2) {
      fail(`${mLabel} penetrates bone: inTib=${inTib}, inFem=${inFem} (expected <= 2)`);
    }
    if (mId === 'll_jg_069' && mEntry.bounds.min.z < -0.0595) {
      fail(`Medial meniscus posterior overhang: min.z=${mEntry.bounds.min.z.toFixed(5)} (expected >= -0.0595)`);
    }
    console.log(`  Meniscus clearance OK [${mLabel}]: inTib=${inTib}, inFem=${inFem}, z=[${(mEntry.bounds.min.z * 1000).toFixed(1)}..${(mEntry.bounds.max.z * 1000).toFixed(1)}]mm`);
  }
  const latSag = computeCrossSection(entries, 'sagittal', -0.096, false, 'knee');
  const medSag = computeCrossSection(entries, 'sagittal', -0.056, false, 'knee');
  if (!latSag.allSlices.some((s) => s.entry.meta.id === 'll_jg_063')) {
    fail('Sagittal @ -0.096m missing Lateral meniscus');
  }
  if (!medSag.allSlices.some((s) => s.entry.meta.id === 'll_jg_069')) {
    fail('Sagittal @ -0.056m missing Medial meniscus');
  }

  // Muscle-muscle 2D axial overlap regression check (1.5 mm scanline grid)
  const muscleEntries = entries.filter((e) => e.meta.system === 'muscle');
  const overlapLevels = [0.685, 0.650, 0.310, 0.280];
  const ovStep = 0.0015;
  const ovX0 = -0.18, ovZ0 = -0.14, ovW = 160, ovH = 180;
  const pxMm2 = (ovStep * 1000) * (ovStep * 1000);
  let maxMuscleOverlapMm2 = 0;
  let maxMuscleOverlapPair = '';
  for (const yPlane of overlapLevels) {
    const activeMasks: Array<{ name: string; mask: Uint8Array }> = [];
    for (const m of muscleEntries) {
      if (yPlane < m.bounds.min.y || yPlane > m.bounds.max.y) continue;
      const segs: number[] = [];
      const t = m.triangles;
      for (let i = 0; i < t.length; i += 9) {
        const y0 = t[i + 1] - yPlane, y1 = t[i + 4] - yPlane, y2 = t[i + 7] - yPlane;
        if ((y0 > 0 && y1 > 0 && y2 > 0) || (y0 < 0 && y1 < 0 && y2 < 0)) continue;
        const pts: number[] = [];
        const edges: Array<[number, number, number, number]> = [
          [i, y0, i + 3, y1],
          [i + 3, y1, i + 6, y2],
          [i + 6, y2, i, y0],
        ];
        for (const [a, ya, b, yb] of edges) {
          if ((ya <= 0 && yb > 0) || (yb <= 0 && ya > 0)) {
            const f = -ya / (yb - ya);
            pts.push(t[a] + (t[b] - t[a]) * f, t[a + 2] + (t[b + 2] - t[a + 2]) * f);
          }
        }
        if (pts.length === 4) segs.push(pts[0], pts[1], pts[2], pts[3]);
      }
      if (segs.length < 12) continue;
      const mask = new Uint8Array(ovW * ovH);
      for (let r = 0; r < ovH; r++) {
        const z = ovZ0 + (r + 0.5) * ovStep;
        const xs: number[] = [];
        for (let k = 0; k < segs.length; k += 4) {
          const xA = segs[k], zA = segs[k + 1], xB = segs[k + 2], zB = segs[k + 3];
          if ((zA <= z && zB > z) || (zB <= z && zA > z)) xs.push(xA + (xB - xA) * ((z - zA) / (zB - zA)));
        }
        xs.sort((a, b) => a - b);
        for (let k = 0; k + 1 < xs.length; k += 2) {
          const c0 = Math.max(0, Math.floor((xs[k] - ovX0) / ovStep));
          const c1 = Math.min(ovW - 1, Math.floor((xs[k + 1] - ovX0) / ovStep));
          for (let c = c0; c <= c1; c++) mask[r * ovW + c] = 1;
        }
      }
      activeMasks.push({ name: m.meta.nameEn, mask });
    }
    for (let i = 0; i < activeMasks.length; i++) {
      for (let j = i + 1; j < activeMasks.length; j++) {
        const am = activeMasks[i].mask;
        const bm = activeMasks[j].mask;
        let ov = 0;
        for (let k = 0; k < am.length; k++) if (am[k] && bm[k]) ov++;
        const mm2 = ov * pxMm2;
        if (mm2 > maxMuscleOverlapMm2) {
          maxMuscleOverlapMm2 = mm2;
          maxMuscleOverlapPair = `${activeMasks[i].name} <-> ${activeMasks[j].name} @ y=${yPlane.toFixed(3)}m`;
        }
      }
    }
  }
  console.log(`  Muscle 2D overlap check OK: max=${maxMuscleOverlapMm2.toFixed(1)}mm² (${maxMuscleOverlapPair})`);
  if (maxMuscleOverlapMm2 >= 55) {
    fail(`Muscle 2D overlap too high: ${maxMuscleOverlapMm2.toFixed(1)}mm² (${maxMuscleOverlapPair}, expected < 55mm²)`);
  }

  console.log('ALL REAL Z-ANATOMY CHECKS PASSED');
}

main().catch((err) => {
  console.error(err);
  throw err;
});
