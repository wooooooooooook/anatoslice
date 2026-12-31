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

const JMK_BASE = 'https://raw.githubusercontent.com/JMK712/human-anatomy-online/main/public/models';
const NQWRC_BASE = 'https://raw.githubusercontent.com/nqwrc/3d-anatomy/master/public/models';
const MUSI27_BASE = 'https://raw.githubusercontent.com/musi27/live-anatomy-atlas/main/public/models/body-rest';

const JMK_SOURCES = [
  { key: 'skeleton', prefix: 'll_sk', srcFile: 'skeleton.glb', outFile: 'lower_limb_skeleton.glb' },
  { key: 'cardiovascular', prefix: 'll_cv', srcFile: 'cardiovascular.glb', outFile: 'lower_limb_cardiovascular.glb' },
  { key: 'nervous', prefix: 'll_nv', srcFile: 'nervous.glb', outFile: 'lower_limb_nervous.glb' },
];

const EXCLUDE_RE = /\b(hand|finger of hand|thumb|carpal|metacarpal|pollicis?|pollic|radius|ulna|humerus|brachial|radial|ulnar|median nerve|palmar|thenar|hypothenar|carpi|forearm|antebrachial|antebrach|cubital|axillar|subclavian|rib|ribs|sternum|thorac|cervical|skull|crani|mandib|clavic|scapul|pectoralis|latissimus|rectus abdominis|abdominal oblique|linea alba|investing abdominal|thoracolumbar|rotatores|interspinales|transversus abdominis|pyramidalis|erector spinae|quadratus lumborum|multifidus|longissimus|iliocostalis|spinalis|serratus|trapezius|diaphragm|intercostal|subcostal|renal|mesenteric|celiac|hepatic|splenic|phrenic|vagus|gastric|appendicular|ovarian|testicular|suprarenal|adrenal|gonadal|spermatic|uterine|vesical|prostatic|vaginal|middle rectal|penis|clitoris|scrotum|spinal cord|cauda equina|filum|dura mater|arachnoid|pia mater|eye|ear|tooth|teeth|vertebra\s+[ct]|vertebra\s+l[1-4]|intervertebral\s+disc.*[ct]|intervertebral\s+disc.*l[1-3]|sacral canal|costovertebral|costotransverse|sternocostal|xiphoid|manubrium|hyoid|laryn|pharyn|trachea|bronch|lung|heart|atrium|ventricle|pericard|pulmonary|coronary|jugular|carotid|facial|temporal|occipital|frontal|parietal|maxilla|zygomat|nasal|orbit|optic|olfactory|oculomotor|trochlear|trigeminal|abducens|vestibulocochlear|glossopharyngeal|accessory|hypoglossal|deltoid|biceps brachii|triceps|coracobrachialis|brachioradialis|pronator|supinator|anconeus|flexor carpi|extensor carpi|lumbrical.*hand|interosseous.*hand|interossei.*hand|dorsal.*hand|palmaris)\b/i;

const JOINT_EXCLUDE_RE = /\b(wrist|hand|carpal|metacarpal|forearm|radio-ulnar|ulnocarpal|ulnotriquetral|pisotriquetral|pisohamate|scapholunate|lunotriquetral|triquetrohamate|radial collateral|ulnar collateral|hypothenar|intertransverse|l3-l4|anterior longitudinal|posterior longitudinal|ligamenta flava|interspinous|supraspinous|nucleus pulposus|intercornual|triradiate)\b/i;

const BILATERAL_PELVIS_RE = /\b(sacrum|sacral|coccyx|coccygeal|hip bone|ilium|iliac crest|ischium|ischial|pubis|pubic|acetabul|sacroiliac|sacro-iliac|sacrospinous|sacrotuberous|sacrococcygeal|iliolumbar|inguinal|obturator membrane|common iliac|abdominal aorta|inferior vena cava|lumbosacral|median sacral|interpubic|intervertebral disc l[45]|transversalis fascia)\b/i;

const LIGAMENT_RE = /\b(ligament|meniscus|cartilage|symphysis|membrane|capsule|labrum|retinaculum|fascia|tract|aponeurosis|sheath|sheaths|septum|fat pad|interosseous|tendinous arch|iliopectineal arch)\b/i;

const BURSA_RE = /\bbursae?\b/i;

const VEIN_RE = /\b(vein|veins|vena|venae|venous|saphenous)\b/i;

const SUPERFICIAL_MUSCLE_RE = /\b(gluteus maximus|gluteus medius|tensor fasciae latae|rectus femoris|vastus lateralis|vastus medialis|sartorius|gracilis|adductor longus|biceps femoris|semitendinosus|tibialis anterior|fibularis longus|peroneus longus|gastrocnemius|calcaneal tendon|achilles|extensor digitorum brevis|abductor hallucis|abductor digiti minimi|flexor digitorum brevis)\b/i;

const DEEP_FOOT_OR_HAND_CHECK = /\b(of hand|of finger|of thumb)\b/i;

async function ensureCachedUrl(cacheFileName, url) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const cachePath = path.join(CACHE_DIR, cacheFileName);
  if (fs.existsSync(cachePath) && fs.statSync(cachePath).size > 10000) {
    return cachePath;
  }
  console.log(`Downloading ${url} ...`);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to download ${url}: HTTP ${res.status}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(cachePath, buf);
  console.log(`  Cached ${cacheFileName} (${(buf.length / 1024 / 1024).toFixed(2)} MB)`);
  return cachePath;
}

function getNodeRawName(node, mesh, stripExp = false) {
  const extrasName = node.getExtras()?.za_name;
  let nm = String(extrasName || node.getName() || mesh.getName() || '').trim();
  if (stripExp) {
    nm = nm.replace(/^exp_/, '');
  }
  return nm;
}

function parseNodeMeta(rawName, centerX) {
  const trimmed = String(rawName || '').trim();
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

  let clean = trimmed
    .replace(/\.([rl])(?:\.\d+)?$/i, '')
    .replace(/\.\d+$/i, '')
    .replace(/\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (clean.endsWith('..')) clean = clean.slice(0, -2).trim();

  return { rawName: trimmed, nameEn: clean || trimmed, side };
}

function makeTendonName(muscleNameEn) {
  const trimmed = muscleNameEn.trim();
  if (/^tendon of\b/i.test(trimmed) || /\btendon$/i.test(trimmed)) {
    return trimmed;
  }
  const lowered = trimmed.charAt(0).toLowerCase() + trimmed.slice(1);
  return `Tendon of ${lowered}`;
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

function concatFloat32Arrays(chunks) {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Float32Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

/**
 * Watertight MTJ Boundary-Loop Capper:
 * Welds vertices at 0.02 mm precision, identifies unmatched directed boundary edges (u->v where v->u is absent),
 * traces each closed boundary loop, and appends centroid fan triangles (v, u, centroid) to close the mesh cleanly.
 */
function capBoundaryLoops(tris) {
  const Q = 50000; // 0.02 mm precision
  const map = new Map();
  const verts = [];
  const faces = [];

  const nTri = tris.length / 9;
  for (let t = 0; t < nTri; t++) {
    const base = t * 9;
    const ids = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const px = tris[base + k * 3];
      const py = tris[base + k * 3 + 1];
      const pz = tris[base + k * 3 + 2];
      const key = `${Math.round(px * Q)},${Math.round(py * Q)},${Math.round(pz * Q)}`;
      let id = map.get(key);
      if (id === undefined) {
        id = verts.length / 3;
        map.set(key, id);
        verts.push(px, py, pz);
      }
      ids[k] = id;
    }
    if (ids[0] !== ids[1] && ids[1] !== ids[2] && ids[2] !== ids[0]) {
      faces.push(ids);
    }
  }

  const directed = new Set();
  for (const [a, b, c] of faces) {
    directed.add(`${a}>${b}`);
    directed.add(`${b}>${c}`);
    directed.add(`${c}>${a}`);
  }

  const adj = new Map();
  for (const [a, b, c] of faces) {
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      if (!directed.has(`${v}>${u}`)) {
        let list = adj.get(u);
        if (!list) {
          list = [];
          adj.set(u, list);
        }
        list.push(v);
      }
    }
  }

  if (adj.size === 0) return tris;

  const used = new Set();
  const capFloats = [];

  for (const [startU, vs] of adj.entries()) {
    for (const nextV of vs) {
      const ek = `${startU}>${nextV}`;
      if (used.has(ek)) continue;

      const loop = [startU];
      let curr = nextV;
      used.add(ek);
      let guard = 20000;

      while (curr !== startU && guard-- > 0) {
        loop.push(curr);
        const nbs = adj.get(curr);
        if (!nbs) break;
        let picked = -1;
        for (const nb of nbs) {
          if (!used.has(`${curr}>${nb}`)) {
            picked = nb;
            break;
          }
        }
        if (picked === -1) break;
        used.add(`${curr}>${picked}`);
        curr = picked;
      }

      if (curr === startU && loop.length >= 3) {
        let cx = 0, cy = 0, cz = 0;
        for (const vid of loop) {
          cx += verts[vid * 3];
          cy += verts[vid * 3 + 1];
          cz += verts[vid * 3 + 2];
        }
        cx /= loop.length;
        cy /= loop.length;
        cz /= loop.length;

        for (let i = 0; i < loop.length; i++) {
          const u = loop[i];
          const v = loop[(i + 1) % loop.length];
          // Opposite orientation (v, u, centroid) matches neighbor edge orientation to seal outward
          capFloats.push(
            verts[v * 3], verts[v * 3 + 1], verts[v * 3 + 2],
            verts[u * 3], verts[u * 3 + 1], verts[u * 3 + 2],
            cx, cy, cz,
          );
        }
      }
    }
  }

  if (capFloats.length === 0) return tris;
  const out = new Float32Array(tris.length + capFloats.length);
  out.set(tris, 0);
  out.set(capFloats, tris.length);
  return out;
}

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

function isValidTriangleBuffer(tris) {
  if (!tris || tris.length < 9) return false;
  for (let i = 0; i < tris.length; i++) {
    if (!Number.isFinite(tris[i])) return false;
  }
  return true;
}

function passesCorridorFilter(nameEn, side, bounds, isJointSource = false) {
  if (EXCLUDE_RE.test(nameEn) || DEEP_FOOT_OR_HAND_CHECK.test(nameEn)) return false;
  if (BURSA_RE.test(nameEn)) return false;
  if (isJointSource && JOINT_EXCLUDE_RE.test(nameEn)) return false;

  if (bounds.min[1] > 1.03) return false;
  const centerX = (bounds.min[0] + bounds.max[0]) * 0.5;
  if (centerX < -0.23 || centerX > 0.23) return false;
  if (bounds.min[0] < -0.265 || bounds.max[0] > 0.265) return false;

  const isBilateral = BILATERAL_PELVIS_RE.test(nameEn);
  if (!isBilateral) {
    if (side === 'l') return false;
    if (side === 'mid' && centerX > 0.025) return false;
    if (centerX > 0.03) return false;
  }

  if (bounds.min[1] > 0.99 && !isBilateral) return false;
  return true;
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

function buildIndexedMeshArrays(positions) {
  const map = new Map();
  const vertOut = [];
  const normAcc = [];
  const indices = new Uint32Array(positions.length / 3);
  const Q = 50000;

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

function dedupeKey(nameEn, side) {
  return `${nameEn.toLowerCase().replace(/\s+/g, ' ').trim()}|${side}`;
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

  const extracted = [];
  let totalRawNodes = 0;

  // === PASS 1A: JMK712 skeleton, cardiovascular, nervous (preserves all ll_sk_*, ll_cv_*, ll_nv_* IDs!) ===
  for (const src of JMK_SOURCES) {
    const cachePath = await ensureCachedUrl(src.srcFile, `${JMK_BASE}/${src.srcFile}`);
    console.log(`Reading JMK712 ${src.srcFile} ...`);
    const doc = await io.read(cachePath);
    let kept = 0;
    let scanned = 0;

    for (const node of doc.getRoot().listNodes()) {
      const mesh = node.getMesh();
      if (!mesh) continue;
      scanned++;
      totalRawNodes++;

      const nodeName = getNodeRawName(node, mesh, false);
      const worldMat = node.getWorldMatrix();

      const chunks = [];
      for (const prim of mesh.listPrimitives()) {
        if (prim.getMode() !== 4 && prim.getMode() !== undefined) continue;
        const arr = extractWorldTriangles(prim, worldMat);
        if (arr && arr.length >= 9) chunks.push(arr);
      }
      if (chunks.length === 0) continue;

      const tris = concatFloat32Arrays(chunks);
      if (!isValidTriangleBuffer(tris)) continue;
      const bounds = computeBounds(tris);
      const centerX = (bounds.min[0] + bounds.max[0]) * 0.5;
      const { rawName, nameEn, side } = parseNodeMeta(nodeName, centerX);

      if (!passesCorridorFilter(nameEn, side, bounds, false)) continue;

      const system =
        src.key === 'skeleton'
          ? LIGAMENT_RE.test(nameEn)
            ? 'ligament'
            : 'bone'
          : src.key === 'cardiovascular'
            ? VEIN_RE.test(nameEn)
              ? 'vein'
              : 'artery'
            : 'nerve';

      extracted.push({
        groupKey: src.key,
        prefix: src.prefix,
        outFile: src.outFile,
        rawName,
        nameEn,
        side,
        system,
        muscleDepth: undefined,
        tris,
        bounds,
      });
      kept++;
    }
    console.log(`  JMK712 ${src.srcFile}: scanned ${scanned} -> kept ${kept}`);
  }

  // === PASS 1B: Real Z-Anatomy Joints, Ligaments, Menisci, Capsules & Fibrocartilage ===
  const jointSeen = new Set();
  const tendonSeen = new Set();
  const jointItems = [];
  const tendonItems = [];
  const muscleItems = [];

  // Override these from musi27 because JMK/nqwrc have lower-quality/corrupted meshes for them
  const MUSI27_PRIORITY_RE = /^(superior fibular retinaculum|inferior fibular retinaculum)$/i;

  // 1B-i: nqwrc/3d-anatomy joints.glb (primary high-poly source)
  {
    const cachePath = await ensureCachedUrl('nqwrc_joints.glb', `${NQWRC_BASE}/joints.glb`);
    console.log('Reading nqwrc joints.glb ...');
    const doc = await io.read(cachePath);
    let kept = 0;
    let scanned = 0;

    for (const node of doc.getRoot().listNodes()) {
      const mesh = node.getMesh();
      if (!mesh) continue;
      scanned++;
      totalRawNodes++;

      const nodeName = getNodeRawName(node, mesh, false);
      const worldMat = node.getWorldMatrix();

      const chunks = [];
      for (const prim of mesh.listPrimitives()) {
        if (prim.getMode() !== 4 && prim.getMode() !== undefined) continue;
        const arr = extractWorldTriangles(prim, worldMat);
        if (arr && arr.length >= 9) chunks.push(arr);
      }
      if (chunks.length === 0) continue;

      const tris = concatFloat32Arrays(chunks);
      if (!isValidTriangleBuffer(tris)) continue;
      const bounds = computeBounds(tris);
      const centerX = (bounds.min[0] + bounds.max[0]) * 0.5;
      const { rawName, nameEn, side } = parseNodeMeta(nodeName, centerX);

      if (!passesCorridorFilter(nameEn, side, bounds, true)) continue;
      if (MUSI27_PRIORITY_RE.test(nameEn)) continue;

      const key = dedupeKey(nameEn, side);
      if (jointSeen.has(key)) continue;
      jointSeen.add(key);

      jointItems.push({
        groupKey: 'joints',
        prefix: 'll_jg',
        outFile: 'lower_limb_joints.glb',
        rawName,
        nameEn,
        side,
        system: 'ligament',
        muscleDepth: undefined,
        tris,
        bounds,
      });
      kept++;
    }
    console.log(`  nqwrc joints.glb: scanned ${scanned} -> kept ${kept}`);
  }

  // 1B-ii: musi27/live-anatomy-atlas ligaments.deep.glb & ligaments.outer.glb (supplements missing ATFL/CFL/PTFL/Spring/Patellar/Quad tendon/Zona orbicularis + fixed fibular retinacula)
  for (const srcFile of ['ligaments.deep.glb', 'ligaments.outer.glb']) {
    const cachePath = await ensureCachedUrl(`musi27_${srcFile}`, `${MUSI27_BASE}/${srcFile}`);
    console.log(`Reading musi27 ${srcFile} ...`);
    const doc = await io.read(cachePath);
    let keptLig = 0;
    let keptTen = 0;
    let scanned = 0;

    for (const node of doc.getRoot().listNodes()) {
      const mesh = node.getMesh();
      if (!mesh) continue;
      scanned++;
      totalRawNodes++;

      const nodeName = getNodeRawName(node, mesh, true);
      const worldMat = node.getWorldMatrix();

      const chunks = [];
      for (const prim of mesh.listPrimitives()) {
        if (prim.getMode() !== 4 && prim.getMode() !== undefined) continue;
        const arr = extractWorldTriangles(prim, worldMat);
        if (arr && arr.length >= 9) chunks.push(arr);
      }
      if (chunks.length === 0) continue;

      const tris = concatFloat32Arrays(chunks);
      if (!isValidTriangleBuffer(tris)) continue;
      const bounds = computeBounds(tris);
      const centerX = (bounds.min[0] + bounds.max[0]) * 0.5;
      const { rawName, nameEn, side } = parseNodeMeta(nodeName, centerX);

      if (!passesCorridorFilter(nameEn, side, bounds, true)) continue;

      // Route Quadriceps tendon to first-class tendons GLB
      if (/^quadriceps tendon$/i.test(nameEn)) {
        const tKey = dedupeKey(nameEn, side);
        if (!tendonSeen.has(tKey)) {
          tendonSeen.add(tKey);
          tendonItems.push({
            groupKey: 'tendons',
            prefix: 'll_tn',
            outFile: 'lower_limb_tendons.glb',
            rawName,
            nameEn,
            side,
            system: 'tendon',
            muscleDepth: undefined,
            tris,
            bounds,
          });
          keptTen++;
        }
        continue;
      }

      const key = dedupeKey(nameEn, side);
      if (jointSeen.has(key)) continue;
      jointSeen.add(key);

      jointItems.push({
        groupKey: 'joints',
        prefix: 'll_jg',
        outFile: 'lower_limb_joints.glb',
        rawName,
        nameEn,
        side,
        system: 'ligament',
        muscleDepth: undefined,
        tris,
        bounds,
      });
      keptLig++;
    }
    console.log(`  musi27 ${srcFile}: scanned ${scanned} -> added ${keptLig} ligaments/fasciae, ${keptTen} tendons`);
  }

  // === PASS 1C: nqwrc/3d-anatomy muscular.glb (splits Muscle Belly vs Tendon with watertight MTJ caps!) ===
  {
    const cachePath = await ensureCachedUrl('nqwrc_muscular.glb', `${NQWRC_BASE}/muscular.glb`);
    console.log('Reading nqwrc muscular.glb ...');
    const doc = await io.read(cachePath);
    let keptMuscle = 0;
    let keptTendon = 0;
    let keptFascia = 0;
    let splitCount = 0;
    let scanned = 0;

    for (const node of doc.getRoot().listNodes()) {
      const mesh = node.getMesh();
      if (!mesh) continue;
      scanned++;
      totalRawNodes++;

      const nodeName = getNodeRawName(node, mesh, false);
      const worldMat = node.getWorldMatrix();

      const bellyChunks = [];
      const tendonChunks = [];
      const allChunks = [];

      for (const prim of mesh.listPrimitives()) {
        if (prim.getMode() !== 4 && prim.getMode() !== undefined) continue;
        const arr = extractWorldTriangles(prim, worldMat);
        if (!arr || arr.length < 9) continue;
        allChunks.push(arr);
        const matName = prim.getMaterial()?.getName() || '';
        if (/tendon/i.test(matName)) {
          tendonChunks.push(arr);
        } else {
          bellyChunks.push(arr);
        }
      }
      if (allChunks.length === 0) continue;

      const allTris = concatFloat32Arrays(allChunks);
      if (!isValidTriangleBuffer(allTris)) continue;
      const allBounds = computeBounds(allTris);
      const centerX = (allBounds.min[0] + allBounds.max[0]) * 0.5;
      const { rawName, nameEn, side } = parseNodeMeta(nodeName, centerX);

      if (!passesCorridorFilter(nameEn, side, allBounds, false)) continue;

      const key = dedupeKey(nameEn, side);

      // Standalone named tendons -> lower_limb_tendons.glb
      if (/^(calcaneal tendon|tendon of extensor digitorum longus|quadriceps tendon)$/i.test(nameEn)) {
        if (!tendonSeen.has(key)) {
          tendonSeen.add(key);
          tendonItems.push({
            groupKey: 'tendons',
            prefix: 'll_tn',
            outFile: 'lower_limb_tendons.glb',
            rawName,
            nameEn,
            side,
            system: 'tendon',
            muscleDepth: undefined,
            tris: allTris,
            bounds: allBounds,
          });
          keptTendon++;
        }
        continue;
      }

      // Fasciae, septa, aponeurosis, IT band, inguinal ligament, retinacula, tendon sheaths, fibrous arches
      if (LIGAMENT_RE.test(nameEn)) {
        if (jointSeen.has(key)) continue;
        jointSeen.add(key);
        jointItems.push({
          groupKey: 'joints',
          prefix: 'll_jg',
          outFile: 'lower_limb_joints.glb',
          rawName,
          nameEn,
          side,
          system: 'ligament',
          muscleDepth: undefined,
          tris: allTris,
          bounds: allBounds,
        });
        keptFascia++;
        continue;
      }

      const muscleDepth = SUPERFICIAL_MUSCLE_RE.test(nameEn) ? 'superficial' : 'deep';
      const bellyTrisRaw = bellyChunks.length > 0 ? concatFloat32Arrays(bellyChunks) : null;
      const tendonTrisRaw = tendonChunks.length > 0 ? concatFloat32Arrays(tendonChunks) : null;
      const tendonTriCount = tendonTrisRaw ? tendonTrisRaw.length / 9 : 0;

      if (bellyTrisRaw && tendonTrisRaw && bellyTrisRaw.length >= 27 && tendonTriCount >= 12) {
        // Split at MTJ and seal boundary loops on both halves so both slice as watertight solids!
        const cappedBelly = capBoundaryLoops(bellyTrisRaw);
        const cappedTendon = capBoundaryLoops(tendonTrisRaw);
        const bBounds = computeBounds(cappedBelly);
        const tBounds = computeBounds(cappedTendon);
        const tendonNameEn = makeTendonName(nameEn);
        const tKey = dedupeKey(tendonNameEn, side);

        muscleItems.push({
          groupKey: 'muscular',
          prefix: 'll_mu',
          outFile: 'lower_limb_muscular.glb',
          rawName,
          nameEn,
          side,
          system: 'muscle',
          muscleDepth,
          tris: cappedBelly,
          bounds: bBounds,
        });
        keptMuscle++;
        splitCount++;

        if (!tendonSeen.has(tKey)) {
          tendonSeen.add(tKey);
          tendonItems.push({
            groupKey: 'tendons',
            prefix: 'll_tn',
            outFile: 'lower_limb_tendons.glb',
            rawName: `${tendonNameEn}.${side === 'mid' ? 'm' : side}`,
            nameEn: tendonNameEn,
            side,
            system: 'tendon',
            muscleDepth: undefined,
            tris: cappedTendon,
            bounds: tBounds,
          });
          keptTendon++;
        }
      } else {
        muscleItems.push({
          groupKey: 'muscular',
          prefix: 'll_mu',
          outFile: 'lower_limb_muscular.glb',
          rawName,
          nameEn,
          side,
          system: 'muscle',
          muscleDepth,
          tris: allTris,
          bounds: allBounds,
        });
        keptMuscle++;
      }
    }
    console.log(
      `  nqwrc muscular.glb: scanned ${scanned} -> ${keptMuscle} muscles (${splitCount} MTJ-split), ${keptTendon} tendons, ${keptFascia} fasciae/arches`,
    );
  }

  // Sort new groups deterministically so ll_jg_*, ll_mu_*, ll_tn_* IDs are 100% reproducible
  const byNameSide = (a, b) => {
    const na = a.nameEn.toLowerCase();
    const nb = b.nameEn.toLowerCase();
    if (na !== nb) return na < nb ? -1 : 1;
    return a.side < b.side ? -1 : a.side > b.side ? 1 : 0;
  };
  jointItems.sort(byNameSide);
  muscleItems.sort(byNameSide);
  tendonItems.sort(byNameSide);

  const allExtracted = [...extracted, ...jointItems, ...muscleItems, ...tendonItems];

  // === PASS 2: Compute exact sole shift (Y) & pelvis midline (X) identically from JMK skeleton ===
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
  const shiftY = -footMinY + 0.004;
  const shiftX = pelvisCount > 0 ? -(pelvisCenterXSum / pelvisCount) : 0;
  console.log(`Normalization shift: shiftX=${shiftX.toFixed(4)}m, shiftY=${shiftY.toFixed(4)}m (footMinY=${footMinY.toFixed(4)}m)`);

  // Apply normalization shift & clip torso-spanning meshes at y <= 1.055m
  const MAX_Y = 1.055;
  const finalItems = [];
  for (const item of allExtracted) {
    const tris = item.tris;
    for (let i = 0; i < tris.length; i += 3) {
      tris[i] += shiftX;
      tris[i + 1] += shiftY;
    }
    const clipped = item.bounds.max[1] + shiftY > MAX_Y + 0.005 ? clipTrianglesAboveY(tris, MAX_Y) : tris;
    if (clipped.length < 9) continue;
    const bounds = computeBounds(clipped);

    if (bounds.max[1] > MAX_Y + 0.01 || bounds.min[1] < -0.01) continue;
    if (bounds.min[0] < -0.24 || bounds.max[0] > 0.24) continue;

    finalItems.push({ ...item, tris: clipped, bounds });
  }

  // Compute axial landmark Y levels from real Z-Anatomy bones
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

  // === PASS 3: Write 6 Draco-compressed GLBs + manifest ===
  const OUTPUT_GROUPS = [
    { key: 'skeleton', prefix: 'll_sk', outFile: 'lower_limb_skeleton.glb' },
    { key: 'joints', prefix: 'll_jg', outFile: 'lower_limb_joints.glb' },
    { key: 'tendons', prefix: 'll_tn', outFile: 'lower_limb_tendons.glb' },
    { key: 'muscular', prefix: 'll_mu', outFile: 'lower_limb_muscular.glb' },
    { key: 'cardiovascular', prefix: 'll_cv', outFile: 'lower_limb_cardiovascular.glb' },
    { key: 'nervous', prefix: 'll_nv', outFile: 'lower_limb_nervous.glb' },
  ];

  const manifestItems = [];
  let globalMinX = Infinity, globalMinY = Infinity, globalMinZ = Infinity;
  let globalMaxX = -Infinity, globalMaxY = -Infinity, globalMaxZ = -Infinity;
  const sysCounts = { bone: 0, ligament: 0, tendon: 0, muscle: 0, artery: 0, vein: 0, nerve: 0 };

  for (const grp of OUTPUT_GROUPS) {
    const groupItems = finalItems.filter((it) => it.groupKey === grp.key);
    const outDoc = new Document();
    const buffer = outDoc.createBuffer();
    const scene = outDoc.createScene(grp.key);

    for (let i = 0; i < groupItems.length; i++) {
      const it = groupItems[i];
      const id = `${grp.prefix}_${String(i).padStart(3, '0')}`;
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
        file: grp.outFile,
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

    const outPath = path.join(OUT_DIR, grp.outFile);
    await io.write(outPath, outDoc);
    const sizeKB = (fs.statSync(outPath).size / 1024).toFixed(1);
    console.log(`Wrote ${grp.outFile}: ${groupItems.length} structures, ${sizeKB} KB`);
  }

  const manifest = {
    source: 'Z-Anatomy / BodyParts3D (CC BY-SA 4.0) via human-anatomy-online, nqwrc/3d-anatomy, live-anatomy-atlas',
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
  const totalBytes = OUTPUT_GROUPS.reduce((s, x) => s + fs.statSync(path.join(OUT_DIR, x.outFile)).size, 0);
  console.log(`\nDONE! Scanned ${totalRawNodes} total nodes -> ${manifestItems.length} pelvis+right-lower-limb structures`);
  console.log('System counts:', sysCounts);
  console.log(`Total GLB payload: ${(totalBytes / 1024 / 1024).toFixed(2)} MB`);
  console.log(`Manifest: ${manifestPath} (${(fs.statSync(manifestPath).size / 1024).toFixed(1)} KB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
