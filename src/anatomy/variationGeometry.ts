import * as THREE from 'three';
import { COMPARTMENT_META } from './compartments.ts';
import { applyAnatomicalMicroDetail } from './ProceduralMaterialDetail.ts';
import {
  createLoftedGeometry,
  ensureOutwardWinding,
  extractWorldTriangles,
} from './geometryUtils.ts';
import type {
  AnatomyEntry,
  AnatomyMetadata,
  AnatomySystem,
  CompartmentId,
  MuscleDepth,
} from './types.ts';

/**
 * Pure Three.js watertight geometry builders for anatomical normal variations.
 * Zero DOM dependencies so scripts/verifyAnatomy.ts can validate every variant in Node.
 */

export function buildOssicleGeometry(
  center: [number, number, number],
  radii: [number, number, number],
  rotation?: [number, number, number],
  segs = 16,
  perturbation = 0.04,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, segs, Math.max(10, Math.round(segs * 0.75)));
  const pos = geo.getAttribute('position');

  // Subtle deterministic organic surface sculpting (keeps closed manifold watertight)
  if (perturbation > 0) {
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const wave =
        Math.sin(x * 3.1 + y * 2.3) * 0.55 +
        Math.cos(y * 3.7 - z * 2.9) * 0.45;
      const scale = 1 + wave * perturbation;
      pos.setXYZ(i, x * scale, y * scale, z * scale);
    }
    pos.needsUpdate = true;
  }

  geo.scale(radii[0], radii[1], radii[2]);
  if (rotation) {
    const euler = new THREE.Euler(rotation[0], rotation[1], rotation[2]);
    geo.applyQuaternion(new THREE.Quaternion().setFromEuler(euler));
  }
  geo.translate(center[0], center[1], center[2]);
  ensureOutwardWinding(geo);
  geo.computeBoundingBox();
  return geo;
}

/**
 * Watertight capped elliptical CatmullRom tube supporting variable (rx, ry) along t in [0, 1].
 * Ideal for fusiform accessory muscle bellies, tapering tendons, vessels, nerves, and bifid ligaments.
 */
export function buildOrganicTubeGeometry(
  points: [number, number, number][],
  radiusAt: (t: number) => [number, number],
  lengthSegs = 22,
  radialSegs = 14,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(
    points.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
    false,
    'centripetal',
    0.5,
  );

  const tangents: THREE.Vector3[] = [];
  const centers: THREE.Vector3[] = [];
  for (let i = 0; i <= lengthSegs; i++) {
    const t = i / lengthSegs;
    centers.push(curve.getPoint(t));
    tangents.push(curve.getTangent(t).normalize());
  }

  // Rotation-minimizing parallel transport frame (twist-free even on arched vessels/nerves)
  const normals: THREE.Vector3[] = [];
  const binormals: THREE.Vector3[] = [];
  const t0 = tangents[0];
  const ref = Math.abs(t0.y) < 0.88 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const n0 = new THREE.Vector3().crossVectors(t0, ref).normalize();
  normals.push(n0);
  binormals.push(new THREE.Vector3().crossVectors(t0, n0).normalize());

  for (let i = 1; i <= lengthSegs; i++) {
    const prevT = tangents[i - 1];
    const currT = tangents[i];
    const prevN = normals[i - 1];
    const rotAxis = new THREE.Vector3().crossVectors(prevT, currT);
    const sinA = rotAxis.length();
    let currN: THREE.Vector3;
    if (sinA < 1e-6) {
      currN = prevN.clone();
    } else {
      const cosA = THREE.MathUtils.clamp(prevT.dot(currT), -1, 1);
      currN = prevN.clone().applyAxisAngle(rotAxis.normalize(), Math.atan2(sinA, cosA)).normalize();
    }
    currN.addScaledVector(currT, -currN.dot(currT)).normalize();
    normals.push(currN);
    binormals.push(new THREE.Vector3().crossVectors(currT, currN).normalize());
  }

  const rings: THREE.Vector3[][] = [];
  for (let i = 0; i <= lengthSegs; i++) {
    const t = i / lengthSegs;
    const [rawRx, rawRy] = radiusAt(t);
    const rx = Math.max(0.0009, rawRx);
    const ry = Math.max(0.0009, rawRy);
    const c = centers[i];
    const n = normals[i];
    const b = binormals[i];
    const ring: THREE.Vector3[] = [];
    for (let j = 0; j < radialSegs; j++) {
      const ang = (j / radialSegs) * Math.PI * 2;
      ring.push(
        c
          .clone()
          .addScaledVector(n, Math.cos(ang) * rx)
          .addScaledVector(b, Math.sin(ang) * ry),
      );
    }
    rings.push(ring);
  }

  const geo = createLoftedGeometry(rings, true, true);
  geo.computeBoundingBox();
  return geo;
}

/**
 * Generates watertight patella + separate accessory fragment inside the real Z-Anatomy patella Box3.
 * Right lower-limb coordinates: -X = Lateral, +X = Medial, +Y = Superior, +Z = Anterior.
 */
export function buildBipartitePatellaGeometries(
  patellaBounds: THREE.Box3,
  saupeType: 'type3' | 'type2',
): { mainGeo: THREE.BufferGeometry; fragmentGeo: THREE.BufferGeometry } {
  const cx = (patellaBounds.min.x + patellaBounds.max.x) * 0.5;
  const cy = (patellaBounds.min.y + patellaBounds.max.y) * 0.5;
  const cz = (patellaBounds.min.z + patellaBounds.max.z) * 0.5;
  const hx = (patellaBounds.max.x - patellaBounds.min.x) * 0.5;
  const hy = (patellaBounds.max.y - patellaBounds.min.y) * 0.5;
  const hz = (patellaBounds.max.z - patellaBounds.min.z) * 0.5;

  if (saupeType === 'type3') {
    // Saupe Type III: Superolateral (-X, +Y) bipartite fragment (~25%) with clear ~3mm synchondrosis cleft
    const mainPts = [
      new THREE.Vector2(-hx * 0.88, hy * 0.08),
      new THREE.Vector2(-hx * 0.62, -hy * 0.52),
      new THREE.Vector2(-hx * 0.08, -hy * 0.96), // inferior apex
      new THREE.Vector2(hx * 0.56, -hy * 0.55),
      new THREE.Vector2(hx * 0.94, hy * 0.16),
      new THREE.Vector2(hx * 0.72, hy * 0.84),
      new THREE.Vector2(hx * 0.10, hy * 0.92),
      // Notch curving around superolateral synchondrosis cleft
      new THREE.Vector2(-hx * 0.08, hy * 0.42),
      new THREE.Vector2(-hx * 0.50, hy * 0.14),
    ];

    const fragPts = [
      new THREE.Vector2(-hx * 0.94, hy * 0.34),
      new THREE.Vector2(-hx * 0.54, hy * 0.34),
      new THREE.Vector2(-hx * 0.22, hy * 0.58),
      new THREE.Vector2(-hx * 0.16, hy * 0.94),
      new THREE.Vector2(-hx * 0.72, hy * 0.96),
      new THREE.Vector2(-hx * 0.96, hy * 0.72),
    ];

    return {
      mainGeo: extrudeRoundedPatella(mainPts, cx, cy, cz, hz * 0.78),
      fragmentGeo: extrudeRoundedPatella(fragPts, cx, cy, cz, hz * 0.72),
    };
  }

  // Saupe Type II: Vertical lateral (-X) bipartite fragment (~25%) separated by vertical cleft
  const mainPts = [
    new THREE.Vector2(-hx * 0.22, -hy * 0.76),
    new THREE.Vector2(hx * 0.08, -hy * 0.96),
    new THREE.Vector2(hx * 0.66, -hy * 0.52),
    new THREE.Vector2(hx * 0.96, hy * 0.18),
    new THREE.Vector2(hx * 0.76, hy * 0.84),
    new THREE.Vector2(hx * 0.06, hy * 0.94),
    new THREE.Vector2(-hx * 0.24, hy * 0.78),
    new THREE.Vector2(-hx * 0.26, hy * 0.02),
  ];

  const fragPts = [
    new THREE.Vector2(-hx * 0.54, -hy * 0.68),
    new THREE.Vector2(-hx * 0.46, -hy * 0.54),
    new THREE.Vector2(-hx * 0.44, hy * 0.68),
    new THREE.Vector2(-hx * 0.54, hy * 0.84),
    new THREE.Vector2(-hx * 0.86, hy * 0.64),
    new THREE.Vector2(-hx * 0.96, hy * 0.06),
    new THREE.Vector2(-hx * 0.84, -hy * 0.48),
  ];

  return {
    mainGeo: extrudeRoundedPatella(mainPts, cx, cy, cz, hz * 0.78),
    fragmentGeo: extrudeRoundedPatella(fragPts, cx, cy, cz, hz * 0.72),
  };
}

function extrudeRoundedPatella(
  pts: THREE.Vector2[],
  cx: number,
  cy: number,
  cz: number,
  halfDepth: number,
): THREE.BufferGeometry {
  const curve = new THREE.SplineCurve(pts);
  const sampled = curve.getPoints(32);
  const shape = new THREE.Shape(sampled);
  const bevel = Math.min(0.0028, halfDepth * 0.45);
  const depth = Math.max(0.003, halfDepth * 2 - bevel * 2);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.8,
    bevelSegments: 2,
    curveSegments: 16,
  });
  geo.translate(cx, cy, cz - depth * 0.5);
  ensureOutwardWinding(geo);
  geo.computeBoundingBox();
  return geo;
}

const VARIANT_SYSTEM_STYLE: Record<
  Exclude<AnatomySystem, 'skin'>,
  { color: string; sectionColor: string; sectionInnerColor?: string; compartmentId: CompartmentId }
> = {
  bone: {
    color: '#f3dfb4',
    sectionColor: '#f7e6bf',
    sectionInnerColor: '#9c6e60',
    compartmentId: 'bone',
  },
  ligament: {
    color: '#c4b5fd',
    sectionColor: '#d0c4ff',
    compartmentId: 'ligament',
  },
  tendon: {
    color: '#efede4',
    sectionColor: '#5eead4',
    compartmentId: 'tendon',
  },
  muscle: {
    color: '#d45a64',
    sectionColor: '#c44d59',
    compartmentId: 'posterior_leg_deep',
  },
  artery: {
    color: '#ff4252',
    sectionColor: '#ff5c6a',
    sectionInnerColor: '#8a121e',
    compartmentId: 'artery',
  },
  vein: {
    color: '#38bdf8',
    sectionColor: '#5ecbff',
    sectionInnerColor: '#123e8a',
    compartmentId: 'vein',
  },
  nerve: {
    color: '#facc15',
    sectionColor: '#fde047',
    sectionInnerColor: '#a67608',
    compartmentId: 'nerve',
  },
};

function createVariantMaterial(
  system: Exclude<AnatomySystem, 'skin'>,
  colorHex: string,
  clippingPlanes: THREE.Plane[],
): THREE.Material {
  let mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
  if (system === 'bone') {
    mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(colorHex),
      roughness: 0.68,
      metalness: 0.05,
      emissive: new THREE.Color('#4a3410'),
      emissiveIntensity: 0.14,
      side: THREE.DoubleSide,
      clippingPlanes,
    });
  } else if (system === 'tendon') {
    mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(colorHex),
      roughness: 0.34,
      metalness: 0.02,
      clearcoat: 0.34,
      sheen: 0.28,
      sheenColor: new THREE.Color('#dce8f8'),
      emissive: new THREE.Color('#0f5e56'),
      emissiveIntensity: 0.16,
      side: THREE.DoubleSide,
      clippingPlanes,
    });
  } else if (system === 'ligament') {
    mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(colorHex),
      roughness: 0.4,
      metalness: 0.02,
      transparent: true,
      opacity: 0.94,
      clearcoat: 0.25,
      emissive: new THREE.Color('#3b2378'),
      emissiveIntensity: 0.2,
      side: THREE.DoubleSide,
      clippingPlanes,
    });
  } else if (system === 'muscle') {
    mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(colorHex),
      roughness: 0.54,
      metalness: 0.02,
      sheen: 0.34,
      sheenRoughness: 0.58,
      sheenColor: new THREE.Color('#f5a5ae'),
      emissive: new THREE.Color('#47111a'),
      emissiveIntensity: 0.16,
      side: THREE.DoubleSide,
      clippingPlanes,
    });
  } else if (system === 'artery') {
    mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(colorHex),
      roughness: 0.26,
      metalness: 0.06,
      clearcoat: 0.4,
      clearcoatRoughness: 0.26,
      emissive: new THREE.Color('#6b0b14'),
      emissiveIntensity: 0.3,
      side: THREE.DoubleSide,
      clippingPlanes,
    });
  } else if (system === 'vein') {
    mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(colorHex),
      roughness: 0.28,
      metalness: 0.05,
      clearcoat: 0.35,
      clearcoatRoughness: 0.3,
      emissive: new THREE.Color('#0b356e'),
      emissiveIntensity: 0.28,
      side: THREE.DoubleSide,
      clippingPlanes,
    });
  } else {
    // nerve
    mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(colorHex),
      roughness: 0.38,
      metalness: 0.04,
      emissive: new THREE.Color('#785506'),
      emissiveIntensity: 0.4,
      side: THREE.DoubleSide,
      clippingPlanes,
    });
  }
  applyAnatomicalMicroDetail(mat, system);
  return mat;
}

export interface VariantEntryInput {
  id: string;
  variationGroupId: string;
  variationOptionId: string;
  nameKo: string;
  nameEn: string;
  system: Exclude<AnatomySystem, 'skin'>;
  compartment: string;
  compartmentId?: CompartmentId;
  muscleDepth?: MuscleDepth;
  summaryKo: string;
  geometry: THREE.BufferGeometry;
  clippingPlanes: THREE.Plane[];
  color?: string;
  sectionColor?: string;
  labelPriority?: number;
}

export function createVariantEntry(input: VariantEntryInput): AnatomyEntry {
  const style = VARIANT_SYSTEM_STYLE[input.system];
  const compId = input.compartmentId ?? style.compartmentId;
  const compMeta = COMPARTMENT_META[compId];
  const color = input.color ?? style.color;

  const meta: AnatomyMetadata = {
    id: input.id,
    nameKo: input.nameKo,
    nameEn: input.nameEn,
    rawName: `${input.nameEn}.r [Variant]`,
    side: 'r',
    system: input.system,
    muscleDepth: input.muscleDepth,
    compartment: input.compartment,
    compartmentId: compId,
    compartmentColor: compMeta.fillColor,
    leaderColor: compMeta.leaderColor,
    isHollowFascia: false,
    summaryKo: input.summaryKo,
    color,
    sectionColor: input.sectionColor ?? style.sectionColor,
    sectionInnerColor: style.sectionInnerColor,
    labelPriority: input.labelPriority ?? 96,
    isVariant: true,
    variationGroupId: input.variationGroupId,
    variationOptionId: input.variationOptionId,
  };

  const mat = createVariantMaterial(input.system, color, input.clippingPlanes);
  const mesh = new THREE.Mesh(input.geometry, mat);
  mesh.name = meta.id;
  mesh.userData.anatomyId = meta.id;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.renderOrder =
    input.system === 'nerve'
      ? 5
      : input.system === 'artery' || input.system === 'vein'
        ? 4
        : 2;

  input.geometry.computeBoundingBox();
  const bounds = input.geometry.boundingBox
    ? input.geometry.boundingBox.clone()
    : new THREE.Box3().setFromObject(mesh);
  const triangles = extractWorldTriangles(mesh);

  return {
    meta,
    mesh,
    geometry: input.geometry,
    bounds,
    triangles,
  };
}
