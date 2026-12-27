import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, NodeIO } from '@gltf-transform/core';
import { KHRDracoMeshCompression } from '@gltf-transform/extensions';
import { draco } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CACHE_DIR = '/tmp/zanatomy-cache';
const OUT_DIR = path.join(ROOT, 'public', 'models');

const SOURCE_BASE = 'https://raw.githubusercontent.com/JMK712/human-anatomy-online/main/public/models';

const SOURCES = [
  { key: 'skeleton', prefix: 'll_sk', srcFile: 'skeleton.glb', outFile: 'lower_limb_skeleton.glb' },
  { key: 'muscular', prefix: 'll_mu', srcFile: 'muscular.glb', outFile: 'lower_limb_muscular.glb' },
  { key: 'cardiovascular', prefix: 'll_cv', srcFile: 'cardiovascular.glb', outFile: 'lower_limb_cardiovascular.glb' },
  { key: 'nervous', prefix: 'll_nv', srcFile: 'nervous.glb', outFile: 'lower_limb_nervous.glb' },
];

const EXCLUDE_RE = /\b(hand|finger of hand|thumb|carpal|metacarpal|pollicis?|pollic|radius|ulna|humerus|brachial|radial|ulnar|median nerve|palmar|thenar|hypothenar|carpi|forearm|antebrachial|antebrach|cubital|axillar|subclavian|rib|ribs|sternum|thorac|cervical|skull|crani|mandib|clavic|scapul|pectoralis|latissimus|rectus abdominis|abdominal oblique|linea alba|investing abdominal|thoracolumbar|rotatores|interspinales|transversus abdominis|pyramidalis|erector spinae|quadratus lumborum|multifidus|longissimus|iliocostalis|spinalis|serratus|trapezius|diaphragm|intercostal|subcostal|renal|mesenteric|celiac|hepatic|splenic|phrenic|vagus|gastric|appendicular|ovarian|testicular|suprarenal|adrenal|gonadal|spermatic|uterine|vesical|prostatic|vaginal|middle rectal|penis|clitoris|scrotum|spinal cord|cauda equina|filum|dura mater|arachnoid|pia mater|eye|ear|tooth|teeth|vertebra\s+[ct]|vertebra\s+l[1-4]|intervertebral\s+disc.*[ct]|intervertebral\s+disc.*l[1-3]|sacral canal|costovertebral|costotransverse|sternocostal|xiphoid|manubrium|hyoid|laryn|pharyn|trachea|bronch|lung|heart|atrium|ventricle|pericard|pulmonary|coronary|jugular|carotid|facial|temporal|occipital|frontal|parietal|maxilla|zygomat|nasal|orbit|optic|olfactory|oculomotor|trochlear|trigeminal|abducens|vestibulocochlear|glossopharyngeal|accessory|hypoglossal|deltoid|biceps brachii|triceps|coracobrachialis|brachioradialis|pronator|supinator|anconeus|flexor carpi|extensor carpi|lumbrical.*hand|interosseous.*hand|interossei.*hand|dorsal.*hand|palmaris)\b/i;

const BILATERAL_PELVIS_RE = /\b(sacrum|sacral|coccyx|coccygeal|hip bone|ilium|iliac crest|ischium|ischial|pubis|pubic|acetabul|sacroiliac|sacrospinous|sacrotuberous|iliolumbar|inguinal|obturator membrane|common iliac|abdominal aorta|inferior vena cava|lumbosacral|median sacral|iliolumbar)\b/i;

const LIGAMENT_RE = /\b(ligament|meniscus|cartilage|symphysis|membrane|capsule|labrum|retinaculum|bursa|fascia|tract|aponeurosis|sheath|septum|fat pad|interosseous)\b/i;

const VEIN_RE = /\b(vein|veins|vena|venae|venous|saphenous)\b/i;

const SUPERFICIAL_MUSCLE_RE = /\b(gluteus maximus|gluteus medius|tensor fasciae latae|rectus femoris|vastus lateralis|vastus medialis|sartorius|gracilis|adductor longus|biceps femoris|semitendinosus|tibialis anterior|fibularis longus|peroneus longus|gastrocnemius|calcaneal tendon|achilles|extensor digitorum brevis|abductor hallucis|abductor digiti minimi|flexor digitorum brevis)\b/i;

const DEEP_FOOT_OR_HAND_CHECK = /\b(of hand|of finger|of thumb)\b/i;

async function ensureCachedFile(srcFile) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const cachePath = path.join(CACHE_DIR, srcFile);
  if (fs.existsSync(cachePath) && fs.statSync(cachePath).size > 10000) {
    return cachePath;
  }
  const url = `${SOURCE_BASE}/${srcFile}`;
  console.log(`Downloading ${url} ...`);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to download ${url}: HTTP ${res.status}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(cachePath, buf);
  console.log(`  Cached ${srcFile} (${(buf.length / 1024 / 1024).toFixed(2)} MB)`);
  return cachePath;
}

function parseNodeMeta(rawName, centerX) {
  const trimmed = String(rawName || '').trim();
  // Detect explicit side suffix like ".r", ".r.001", ".l", ".l.002"
  let side = 'mid';
  const sideMatch = trimmed.match(/\.([rl])(?:\.\d+)?$/i);
  if (sideMatch) {
    side = sideMatch[1].toLowerCase();
  } else if (/\bright\b/i.test(trimmed)) {
    side = 'r';
  } else if (/\bleft\b/i.test(trimmed)) {
    side = 'l';
  } else if (centerX < -0.025) {
    side = 'r';
  } else if (centerX > 0.025) {
    side = 'l';
  }

  // Strip Blender numeric suffixes and side suffixes for display English name
  let clean = trimmed
    .replace(/\.([rl])(?:\.\d+)?$/i, '')
    .replace(/\.\d+$/i, '')
    .replace(/\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Remove stray trailing single letter side artifact
  if (clean.endsWith('..')) clean = clean.slice(0, -2).trim();

  return { rawName: trimmed, nameEn: clean || trimmed, side };
}

function mat4Det3(m) {
  return (
    m[0] * (m[5] * m[10] - m[6] * m[9]) -
    m[4] * (m[1] * m[10] - m[2] * m[9]) +
    m[8] * (m[1] * m[6] - m[2] * m[5])
  );
}

function transformPoint(x, y, z, m) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

function extractWorldTriangles(prim, worldMat) {
  const posAcc = prim.getAttribute('POSITION');
  if (!posAcc) return null;
  const posArr = posAcc.getArray();
  const vertCount = posAcc.getCount();
  if (!posArr || vertCount < 3) return null;

  const idxAcc = prim.getIndices();
  const det = mat4Det3(worldMat);
  const flip = det < 0;

  const triCount = idxAcc ? Math.floor(idxAcc.getCount() / 3) : Math.floor(vertCount / 3);
  if (triCount === 0) return null;

  const out = new Float32Array(triCount * 9);
  const idxArr = idxAcc ? idxAcc.getArray() : null;

  for (let t = 0; t < triCount; t++) {
    const i0 = idxArr ? idxArr[t * 3] : t * 3;
    const i1 = idxArr ? idxArr[t * 3 + (flip ? 2 : 1)] : t * 3 + (flip ? 2 : 1);
    const i2 = idxArr ? idxArr[t * 3 + (flip ? 1 : 2)] : t * 3 + (flip ? 1 : 2);

    const p0 = transformPoint(posArr[i0 * 3], posArr[i0 * 3 + 1], posArr[i0 * 3 + 2], worldMat);
    const p1 = transformPoint(posArr[i1 * 3], posArr[i1 * 3 + 1], posArr[i1 * 3 + 2], worldMat);
    const p2 = transformPoint(posArr[i2 * 3], posArr[i2 * 3 + 1], posArr[i2 * 3 + 2], worldMat);

    const b = t * 9;
    out[b] = p0[0]; out[b + 1] = p0[1]; out[b + 2] = p0[2];
    out[b + 3] = p1[0]; out[b + 4] = p1[1]; out[b + 5] = p1[2];
    out[b + 6] = p2[0]; out[b + 7] = p2[1]; out[b + 8] = p2[2];
  }
  return out;
}

/**
 * Clips a flat triangle Float32Array against Y <= maxY using exact single-plane clipping.
 */
function clipTrianglesAboveY(tris, maxY) {
  const out = [];
  const triCount = tris.length / 9;

  for (let t = 0; t < triCount; t++) {
    const b = t * 9;
    const pts = [
      [tris[b], tris[b + 1], tris[b + 2]],
      [tris[b + 3], tris[b + 4], tris[b + 5]],
      [tris[b + 6], tris[b + 7], tris[b + 8]],
    ];

    const poly = [];
    for (let i = 0; i < 3; i++) {
      const curr = pts[i];
      const next = pts[(i + 1) % 3];
      const cIn = curr[1] <= maxY;
      const nIn = next[1] <= maxY;

      if (cIn) poly.push(curr);
      if (cIn !== nIn) {
        const dy = next[1] - curr[1];
        const frac = Math.abs(dy) > 1e-8 ? (maxY - curr[1]) / dy : 0;
        poly.push([
          curr[0] + (next[0] - curr[0]) * frac,
          maxY,
          curr[2] + (next[2] - curr[2]) * frac,
        ]);
      }
    }

    if (poly.length >= 3) {
      for (let i = 1; i < poly.length - 1; i++) {
        out.push(
          poly[0][0], poly[0][1], poly[0][2],
          poly[i][0], poly[i][1], poly[i][2],
          poly[i + 1][0], poly[i + 1][1], poly[i + 1][2],
        );
      }
    }
  }

  return new Float32Array(out);
}

function computeBounds(tris) {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < tris.length; i += 3) {
    const x = tris[i], y = tris[i + 1], z = tris[i + 2];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] };
}

function classifySystem(sourceKey, nameEn) {
  if (sourceKey === 'skeleton') {
    return {
      system: LIGAMENT_RE.test(nameEn) ? 'ligament' : 'bone',
      muscleDepth: undefined,
    };
  }
  if (sourceKey === 'muscular') {
    if (LIGAMENT_RE.test(nameEn)) {
      return { system: 'ligament', muscleDepth: undefined };
    }
    return {
      system: 'muscle',
      muscleDepth: SUPERFICIAL_MUSCLE_RE.test(nameEn) ? 'superficial' : 'deep',
    };
  }
  if (sourceKey === 'cardiovascular') {
    return {
      system: VEIN_RE.test(nameEn) ? 'vein' : 'artery',
      muscleDepth: undefined,
    };
  }
  return { system: 'nerve', muscleDepth: undefined };
}

function computeVertexNormalsFromNonIndexed(positions) {
  const normals = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i += 9) {
    const ax = positions[i], ay = positions[i + 1], az = positions[i + 2];
    const bx = positions[i + 3], by = positions[i + 4], bz = positions[i + 5];
    const cx = positions[i + 6], cy = positions[i + 7], cz = positions[i + 8];
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    normals[i] = nx; normals[i + 1] = ny; normals[i + 2] = nz;
    normals[i + 3] = nx; normals[i + 4] = ny; normals[i + 5] = nz;
    normals[i + 6] = nx; normals[i + 7] = ny; normals[i + 8] = nz;
  }
  return normals;
}

/**
 * Welds duplicate vertices cleanly via quantized spatial hash to create compact indexed meshes
 * before Draco re-encoding (preserves exact geometry & smooth averaged normals!).
 */
function buildIndexedMeshArrays(positions) {
  const map = new Map();
  const vertOut = [];
  const normAcc = [];
  const indices = new Uint32Array(positions.length / 3);
  const Q = 50000; // 0.02 mm precision

  for (let t = 0; t < positions.length; t += 9) {
    const ax = positions[t], ay = positions[t + 1], az = positions[t + 2];
    const bx = positions[t + 3], by = positions[t + 4], bz = positions[t + 5];
    const cx = positions[t + 6], cy = positions[t + 7], cz = positions[t + 8];
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;

    const verts = [
      [ax, ay, az],
      [bx, by, bz],
      [cx, cy, cz],
    ];
    for (let k = 0; k < 3; k++) {
      const [px, py, pz] = verts[k];
      const key = `${Math.round(px * Q)},${Math.round(py * Q)},${Math.round(pz * Q)}`;
      let idx = map.get(key);
      if (idx === undefined) {
        idx = vertOut.length / 3;
        map.set(key, idx);
        vertOut.push(px, py, pz);
        normAcc.push(0, 0, 0);
      }
      normAcc[idx * 3] += nx;
      normAcc[idx * 3 + 1] += ny;
      normAcc[idx * 3 + 2] += nz;
      indices[t / 3 + k] = idx;
    }
  }

  const normals = new Float32Array(normAcc.length);
  for (let i = 0; i < normAcc.length; i += 3) {
    const len = Math.hypot(normAcc[i], normAcc[i + 1], normAcc[i + 2]) || 1;
    normals[i] = normAcc[i] / len;
    normals[i + 1] = normAcc[i + 1] / len;
    normals[i + 2] = normAcc[i + 2] / len;
  }

  return {
    positions: new Float32Array(vertOut),
    normals,
    indices: vertOut.length / 3 < 65535 ? new Uint16Array(indices) : indices,
  };
}

function isValidTriangleBuffer(tris) {
  if (!tris || tris.length < 9) return false;
  for (let i = 0; i < tris.length; i++) {
    if (!Number.isFinite(tris[i])) return false;
  }
  return true;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const decoderModule = await draco3d.createDecoderModule();
  const encoderModule = await draco3d.createEncoderModule();

  const io = new NodeIO()
    .registerExtensions([KHRDracoMeshCompression])
    .registerDependencies({
      'draco3d.decoder': decoderModule,
      'draco3d.encoder': encoderModule,
    });

  // Pass 1: Read, filter, collect world-space geometry arrays so we can compute exact normalization shifts
  const extracted = []; // { sourceKey, prefix, outFile, rawName, nameEn, side, system, muscleDepth, tris, bounds }
  let totalRawNodes = 0;

  for (const src of SOURCES) {
    const cachePath = await ensureCachedFile(src.srcFile);
    console.log(`Reading ${src.srcFile} ...`);
    const doc = await io.read(cachePath);
    const root = doc.getRoot();
    let keptForSrc = 0;
    let srcNodes = 0;

    for (const node of root.listNodes()) {
      const mesh = node.getMesh();
      if (!mesh) continue;
      srcNodes++;
      totalRawNodes++;

      const nodeName = node.getName() || mesh.getName() || '';
      const worldMat = node.getWorldMatrix();

      // Merge all primitives of this node into one world-space triangle array
      const chunks = [];
      let totalFloats = 0;
      for (const prim of mesh.listPrimitives()) {
        if (prim.getMode() !== 4 && prim.getMode() !== undefined) continue; // TRIANGLES only
        const arr = extractWorldTriangles(prim, worldMat);
        if (arr && arr.length >= 9) {
          chunks.push(arr);
          totalFloats += arr.length;
        }
      }
      if (totalFloats < 9) continue;

      let tris = new Float32Array(totalFloats);
      let off = 0;
      for (const c of chunks) {
        tris.set(c, off);
        off += c.length;
      }

      if (!isValidTriangleBuffer(tris)) continue;
      let bounds = computeBounds(tris);
      const centerX = (bounds.min[0] + bounds.max[0]) * 0.5;
      const { rawName, nameEn, side } = parseNodeMeta(nodeName, centerX);

      // 1. Keyword exclusions (upper limb, hand, thorax, head, upper abdomen, L1-L4 spine)
      if (EXCLUDE_RE.test(nameEn) || DEEP_FOOT_OR_HAND_CHECK.test(nameEn)) continue;

      // 2. Hard spatial corridor check (eliminates hanging arms/hands beside hips and head/torso)
      if (bounds.min[1] > 1.03) continue;
      if (centerX < -0.23 || centerX > 0.23) continue;
      // Extra guard against far-lateral arm/hand fragments sticking into bounds
      if (bounds.min[0] < -0.265 || bounds.max[0] > 0.265) continue;

      // 3. Bilateral pelvis whitelist vs unilateral RIGHT lower limb rule
      const isBilateral = BILATERAL_PELVIS_RE.test(nameEn);
      if (!isBilateral) {
        if (side === 'l') continue;
        // Double-check geometry center for unlabeled meshes
        if (side === 'mid' && centerX > 0.025) continue;
        if (centerX > 0.03) continue;
      }

      // 4. Filter out any tiny high-torso fragment sitting wholly above L5/iliac crest except pelvis vessels/nerves
      if (bounds.min[1] > 0.99 && !isBilateral) continue;

      const { system, muscleDepth } = classifySystem(src.key, nameEn);
      // Skip non-essential microscopic bursae to keep the viewer super crisp & responsive
      if (/\bbursa\b/i.test(nameEn)) continue;

      extracted.push({
        sourceKey: src.key,
        prefix: src.prefix,
        outFile: src.outFile,
        rawName,
        nameEn,
        side,
        system,
        muscleDepth,
        tris,
        bounds,
        isBilateral,
      });
      keptForSrc++;
    }
    console.log(`  ${src.srcFile}: scanned ${srcNodes} mesh nodes -> kept ${keptForSrc}`);
  }

  // Pass 2: Compute exact sole shift (Y) & pelvis midline (X) from right foot & sacrum/pelvis bones
  let footMinY = Infinity;
  let pelvisCenterXSum = 0;
  let pelvisCount = 0;
  for (const item of extracted) {
    if (item.system === 'bone' && /\b(calcaneus|metatarsal|phalanx)\b/i.test(item.nameEn) && item.side !== 'l') {
      if (item.bounds.min[1] < footMinY) footMinY = item.bounds.min[1];
    }
    if (item.system === 'bone' && /\b(sacrum|coccyx|pubic)\b/i.test(item.nameEn)) {
      pelvisCenterXSum += (item.bounds.min[0] + item.bounds.max[0]) * 0.5;
      pelvisCount++;
    }
  }
  if (!Number.isFinite(footMinY)) {
    footMinY = Math.min(...extracted.map((e) => e.bounds.min[1]));
  }
  const shiftY = -footMinY + 0.004; // 4 mm plantar pad clearance above y=0
  const shiftX = pelvisCount > 0 ? -(pelvisCenterXSum / pelvisCount) : 0;
  console.log(`Normalization shift: shiftX=${shiftX.toFixed(4)}m, shiftY=${shiftY.toFixed(4)}m (footMinY=${footMinY.toFixed(4)}m)`);

  // Apply normalization shift & clip torso-spanning meshes at y <= 1.055m
  const MAX_Y = 1.055;
  const finalItems = [];
  for (const item of extracted) {
    const tris = item.tris;
    for (let i = 0; i < tris.length; i += 3) {
      tris[i] += shiftX;
      tris[i + 1] += shiftY;
    }
    let clipped = item.bounds.max[1] + shiftY > MAX_Y + 0.005 ? clipTrianglesAboveY(tris, MAX_Y) : tris;
    if (clipped.length < 9) continue;
    const bounds = computeBounds(clipped);

    // Final safety bounds check after shift & clip
    if (bounds.max[1] > MAX_Y + 0.01 || bounds.min[1] < -0.01) continue;
    if (bounds.min[0] < -0.24 || bounds.max[0] > 0.24) continue;

    finalItems.push({ ...item, tris: clipped, bounds });
  }

  // Compute real anatomical axial landmark Y levels from actual Z-Anatomy bones
  const findBone = (re) => finalItems.find((e) => e.system === 'bone' && e.side !== 'l' && re.test(e.nameEn));
  const femur = findBone(/^femur$/i) || findBone(/\bfemur\b/i);
  const hipBone = findBone(/^hip bone$/i) || findBone(/\bhip bone\b/i);
  const sacrum = finalItems.find((e) => e.system === 'bone' && /\bsacrum\b/i.test(e.nameEn));
  const patella = findBone(/^patella$/i) || findBone(/\bpatella\b/i);
  const tibia = findBone(/^tibia$/i) || findBone(/\btibia\b/i);
  const talus = findBone(/^talus$/i) || findBone(/\btalus\b/i);
  const metatarsal = findBone(/first metatarsal/i) || findBone(/metatarsal/i);

  const midY = (item, fallback) => (item ? Number(((item.bounds.min[1] + item.bounds.max[1]) * 0.5).toFixed(4)) : fallback);

  const landmarks = {
    pelvis: sacrum ? Number((sacrum.bounds.min[1] + (sacrum.bounds.max[1] - sacrum.bounds.min[1]) * 0.55).toFixed(4)) : 0.92,
    hip: femur ? Number((femur.bounds.max[1] - 0.028).toFixed(4)) : hipBone ? Number((hipBone.bounds.min[1] + 0.06).toFixed(4)) : 0.85,
    thigh: midY(femur, 0.65),
    knee: patella ? midY(patella, 0.455) : femur ? Number((femur.bounds.min[1] + 0.022).toFixed(4)) : 0.455,
    calf: midY(tibia, 0.28),
    ankle: talus ? Number((talus.bounds.max[1] - 0.008).toFixed(4)) : tibia ? Number((tibia.bounds.min[1] + 0.014).toFixed(4)) : 0.082,
    foot: metatarsal ? midY(metatarsal, 0.028) : 0.028,
  };
  console.log('Auto-detected real Z-Anatomy axial landmarks (m):', landmarks);

  // Pass 3: Assign clean ASCII IDs & write Draco-compressed GLB per source file
  const manifestItems = [];
  let globalMinX = Infinity, globalMinY = Infinity, globalMinZ = Infinity;
  let globalMaxX = -Infinity, globalMaxY = -Infinity, globalMaxZ = -Infinity;
  const sysCounts = { bone: 0, ligament: 0, muscle: 0, artery: 0, vein: 0, nerve: 0 };

  for (const src of SOURCES) {
    const groupItems = finalItems.filter((it) => it.sourceKey === src.key);
    const outDoc = new Document();
    const buffer = outDoc.createBuffer();
    const scene = outDoc.createScene(src.key);

    for (let i = 0; i < groupItems.length; i++) {
      const it = groupItems[i];
      const id = `${src.prefix}_${String(i).padStart(3, '0')}`;
      const indexed = buildIndexedMeshArrays(it.tris);

      const posAcc = outDoc.createAccessor()
        .setType('VEC3')
        .setArray(indexed.positions)
        .setBuffer(buffer);
      const normAcc = outDoc.createAccessor()
        .setType('VEC3')
        .setArray(indexed.normals.length === indexed.positions.length
          ? indexed.normals
          : computeVertexNormalsFromNonIndexed(indexed.positions))
        .setBuffer(buffer);
      const idxAcc = outDoc.createAccessor()
        .setType('SCALAR')
        .setArray(indexed.indices)
        .setBuffer(buffer);

      const prim = outDoc.createPrimitive()
        .setAttribute('POSITION', posAcc)
        .setAttribute('NORMAL', normAcc)
        .setIndices(idxAcc);

      const mesh = outDoc.createMesh(id).addPrimitive(prim);
      const node = outDoc.createNode(id).setMesh(mesh);
      scene.addChild(node);

      sysCounts[it.system] = (sysCounts[it.system] || 0) + 1;
      const b = it.bounds;
      if (b.min[0] < globalMinX) globalMinX = b.min[0];
      if (b.min[1] < globalMinY) globalMinY = b.min[1];
      if (b.min[2] < globalMinZ) globalMinZ = b.min[2];
      if (b.max[0] > globalMaxX) globalMaxX = b.max[0];
      if (b.max[1] > globalMaxY) globalMaxY = b.max[1];
      if (b.max[2] > globalMaxZ) globalMaxZ = b.max[2];

      manifestItems.push({
        id,
        file: src.outFile,
        rawName: it.rawName,
        nameEn: it.nameEn,
        side: it.side,
        system: it.system,
        ...(it.muscleDepth ? { muscleDepth: it.muscleDepth } : {}),
        bounds: {
          min: b.min.map((v) => Number(v.toFixed(5))),
          max: b.max.map((v) => Number(v.toFixed(5))),
        },
        triCount: indexed.indices.length / 3,
      });
    }

    await outDoc.transform(
      draco({
        method: 'edgebreaker',
        encodeSpeed: 5,
        decodeSpeed: 5,
        quantizePosition: 14,
        quantizeNormal: 10,
      }),
    );

    const outPath = path.join(OUT_DIR, src.outFile);
    await io.write(outPath, outDoc);
    const sizeKB = (fs.statSync(outPath).size / 1024).toFixed(1);
    console.log(`Wrote ${src.outFile}: ${groupItems.length} structures, ${sizeKB} KB`);
  }

  const manifest = {
    source: 'Z-Anatomy / BodyParts3D (CC BY-SA 4.0)',
    generatedAt: new Date().toISOString(),
    landmarks,
    bounds: {
      min: [globalMinX, globalMinY, globalMinZ].map((v) => Number(v.toFixed(5))),
      max: [globalMaxX, globalMaxY, globalMaxZ].map((v) => Number(v.toFixed(5))),
    },
    counts: sysCounts,
    totalStructures: manifestItems.length,
    items: manifestItems,
  };

  const manifestPath = path.join(OUT_DIR, 'lower_limb_manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest));
  const totalBytes = SOURCES.reduce((s, x) => s + fs.statSync(path.join(OUT_DIR, x.outFile)).size, 0);
  console.log(`\nDONE! Scanned ${totalRawNodes} total nodes -> ${manifestItems.length} pelvis+right-lower-limb structures`);
  console.log('System counts:', sysCounts);
  console.log(`Total GLB payload: ${(totalBytes / 1024 / 1024).toFixed(2)} MB`);
  console.log(`Manifest: ${manifestPath} (${(fs.statSync(manifestPath).size / 1024).toFixed(1)} KB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
