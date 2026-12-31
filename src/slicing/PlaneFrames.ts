import type * as THREE from 'three';
import type { AtlasModule, ModulePlaneFrame, SliceAxis } from '../anatomy/types.ts';

type Vec3 = [number, number, number];

const DEG = Math.PI / 180;

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function norm(a: Vec3): Vec3 {
  const len = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / len, a[1] / len, a[2] / len];
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function scale(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}

function ortho(v: Vec3, ref: Vec3): Vec3 {
  return norm(sub(v, scale(ref, dot(v, ref))));
}

const LABELS_AXIAL = {
  top: '앞 (Anterior)',
  bottom: '뒤 (Posterior)',
  left: '가쪽 (Lateral)',
  right: '안쪽 (Medial)',
  topCode: 'A',
  bottomCode: 'P',
  leftCode: 'L',
  rightCode: 'M',
};

const LABELS_SAGITTAL = {
  top: '위 (Superior)',
  bottom: '아래 (Inferior)',
  left: '뒤 (Posterior)',
  right: '앞 (Anterior)',
  topCode: 'S',
  bottomCode: 'I',
  leftCode: 'P',
  rightCode: 'A',
};

const LABELS_CORONAL = {
  top: '위 (Superior)',
  bottom: '아래 (Inferior)',
  left: '가쪽 (Lateral)',
  right: '안쪽 (Medial)',
  topCode: 'S',
  bottomCode: 'I',
  leftCode: 'L',
  rightCode: 'M',
};

// ==================== Lower Limb (World-Orthogonal) ====================

const WORLD_AXIAL: ModulePlaneFrame = {
  anchor: [0, 0, 0],
  baseCoord: 0,
  stackNormal: [0, 1, 0],
  clipSign: -1,
  uAxis: [1, 0, 0],
  vAxis: [0, 0, 1],
  alignedWorldAxis: 1,
  reverseStackOrder: true,
  isOblique: false,
  labels: LABELS_AXIAL,
};

const WORLD_SAGITTAL: ModulePlaneFrame = {
  anchor: [0, 0, 0],
  baseCoord: 0,
  stackNormal: [1, 0, 0],
  clipSign: 1,
  uAxis: [0, 0, 1],
  vAxis: [0, 1, 0],
  alignedWorldAxis: 0,
  isOblique: false,
  labels: LABELS_SAGITTAL,
};

const WORLD_CORONAL: ModulePlaneFrame = {
  anchor: [0, 0, 0],
  baseCoord: 0,
  stackNormal: [0, 0, 1],
  clipSign: -1,
  uAxis: [1, 0, 0],
  vAxis: [0, 1, 0],
  alignedWorldAxis: 2,
  isOblique: false,
  labels: LABELS_CORONAL,
};

// ==================== Hip / Pelvis Clinical Frames ====================
// Measured on Z-Anatomy right femur: femoral neck anteversion +16.6 deg, coronal elevation +31.4 deg.

const hYaw = 16.6 * DEG;
const hElev = 31.4 * DEG;
const hAnchor: Vec3 = [-0.088, 0.850, -0.008];
const hCorU: Vec3 = norm([Math.cos(hYaw), 0, Math.sin(hYaw)]);
const hCorN: Vec3 = norm([-Math.sin(hYaw), 0, Math.cos(hYaw)]);
const hOblAxU: Vec3 = norm([Math.cos(hElev) * Math.cos(hYaw), Math.sin(hElev), Math.cos(hElev) * Math.sin(hYaw)]);
const hOblAxV: Vec3 = norm([-Math.sin(hYaw), 0, Math.cos(hYaw)]);
const hOblAxN: Vec3 = norm(cross(hOblAxV, hOblAxU)); // Superior-Lateral

const HIP_FRAMES: Partial<Record<SliceAxis, ModulePlaneFrame>> = {
  axial: {
    ...WORLD_AXIAL,
    alignmentTagKo: '골반 수평축 (0°)',
    alignmentTagEn: 'Pelvic Axial',
  },
  coronal: {
    anchor: hAnchor,
    baseCoord: -0.008,
    stackNormal: hCorN,
    clipSign: -1,
    uAxis: hCorU,
    vAxis: [0, 1, 0],
    isOblique: false,
    alignmentTagKo: '대퇴경부 전염각 +16.6°',
    alignmentTagEn: 'Neck Anteversion +16.6°',
    labels: LABELS_CORONAL,
  },
  sagittal: {
    anchor: hAnchor,
    baseCoord: -0.088,
    stackNormal: hCorU,
    clipSign: 1,
    uAxis: hCorN,
    vAxis: [0, 1, 0],
    isOblique: false,
    alignmentTagKo: '대퇴경부 직교 +16.6°',
    alignmentTagEn: 'Neck Orthogonal +16.6°',
    labels: LABELS_SAGITTAL,
  },
  oblique_axial: {
    anchor: [-0.092, 0.850, -0.009],
    baseCoord: 0,
    stackNormal: hOblAxN,
    clipSign: -1,
    uAxis: hOblAxU,
    vAxis: hOblAxV,
    reverseStackOrder: true,
    isOblique: true,
    miniMapAngleDeg: -31,
    alignmentTagKo: '대퇴경부 장축 31.4°',
    alignmentTagEn: 'Femoral Neck 31.4°',
    labels: {
      top: '앞 (Anterior)',
      bottom: '뒤 (Posterior)',
      left: '가쪽·아래 (Lat-Inf)',
      right: '안쪽·위 (Med-Sup)',
      topCode: 'A',
      bottomCode: 'P',
      leftCode: 'LI',
      rightCode: 'MS',
    },
  },
};

// ==================== Knee Clinical Frames ====================
// Measured on Z-Anatomy right knee: PCA yaw -2.1 deg, tibial shaft [0.0175, 0.9984, 0.0530].

const kAnchor: Vec3 = [-0.077, 0.432, -0.034];
const kAx: Vec3 = norm([0.0175, 0.9984, 0.0530]);
const kPcaYaw = -2.1 * DEG;
const kSagN: Vec3 = ortho([Math.cos(kPcaYaw), 0, Math.sin(kPcaYaw)], kAx);
const kCorN: Vec3 = norm(cross(kSagN, kAx)); // Anterior

const aYaw = 18.0 * DEG;
const kOblSagU: Vec3 = norm(add(scale(kCorN, Math.cos(aYaw)), scale(kSagN, Math.sin(aYaw))));
const kOblSagN: Vec3 = norm(cross(kAx, kOblSagU)); // Lat -> Med

const aPitch = 32.0 * DEG;
const kOblCorV: Vec3 = norm(add(scale(kAx, Math.cos(aPitch)), scale(kCorN, -Math.sin(aPitch)))); // Inf-Ant -> Sup-Post
const kOblCorN: Vec3 = norm(cross(kSagN, kOblCorV)); // Post-Inf -> Ant-Sup

const KNEE_FRAMES: Partial<Record<SliceAxis, ModulePlaneFrame>> = {
  axial: {
    anchor: kAnchor,
    baseCoord: 0.432,
    stackNormal: kAx,
    clipSign: -1,
    uAxis: kSagN,
    vAxis: kCorN,
    reverseStackOrder: true,
    isOblique: false,
    alignmentTagKo: '후과축(PCA) · 경골축',
    alignmentTagEn: 'PCA & Tibial Axis',
    labels: LABELS_AXIAL,
  },
  coronal: {
    anchor: kAnchor,
    baseCoord: -0.034,
    stackNormal: kCorN,
    clipSign: -1,
    uAxis: kSagN,
    vAxis: kAx,
    isOblique: false,
    alignmentTagKo: '후과축 평행 (-2.1°)',
    alignmentTagEn: 'PCA Parallel -2.1°',
    labels: LABELS_CORONAL,
  },
  sagittal: {
    anchor: kAnchor,
    baseCoord: -0.077,
    stackNormal: kSagN,
    clipSign: 1,
    uAxis: kCorN,
    vAxis: kAx,
    isOblique: false,
    alignmentTagKo: '후과축 직교 (-2.1°)',
    alignmentTagEn: 'PCA Orthogonal',
    labels: LABELS_SAGITTAL,
  },
  oblique_sagittal: {
    anchor: [-0.076, 0.434, -0.036],
    baseCoord: 0,
    stackNormal: kOblSagN,
    clipSign: 1,
    uAxis: kOblSagU,
    vAxis: kAx,
    isOblique: true,
    miniMapAngleDeg: 18,
    alignmentTagKo: 'ACL 시상사위 +18°',
    alignmentTagEn: 'ACL Obl. Sag +18°',
    labels: {
      top: '위 (Superior)',
      bottom: '아래 (Inferior)',
      left: '뒤·가쪽 (Post-Lat)',
      right: '앞·안쪽 (Ant-Med)',
      topCode: 'S',
      bottomCode: 'I',
      leftCode: 'PL',
      rightCode: 'AM',
    },
  },
  oblique_coronal: {
    anchor: [-0.076, 0.434, -0.036],
    baseCoord: 0,
    stackNormal: kOblCorN,
    clipSign: -1,
    uAxis: kSagN,
    vAxis: kOblCorV,
    isOblique: true,
    miniMapAngleDeg: -32,
    alignmentTagKo: 'ACL 관상사위 32°',
    alignmentTagEn: 'ACL Obl. Cor 32°',
    labels: {
      top: '위·뒤 (Sup-Post)',
      bottom: '아래·앞 (Inf-Ant)',
      left: '가쪽 (Lateral)',
      right: '안쪽 (Medial)',
      topCode: 'SP',
      bottomCode: 'IA',
      leftCode: 'L',
      rightCode: 'M',
    },
  },
};

// ==================== Ankle Clinical Frames ====================
// Measured on Z-Anatomy right ankle: intermalleolar axis +20.0 deg, distal tibial shaft [0.0175, 0.9984, 0.0530].
// Inframalleolar peroneal tendons tilt ~42 deg anteroinferiorly around lateral malleolus.

const aAnchor: Vec3 = [-0.076, 0.062, -0.041];
const aAx: Vec3 = norm([0.0175, 0.9984, 0.0530]);
const aBimalYaw = 20.0 * DEG;
const aSagN: Vec3 = ortho([Math.cos(aBimalYaw), 0, Math.sin(aBimalYaw)], aAx);
const aCorN: Vec3 = norm(cross(aSagN, aAx)); // Anterior

const pTilt = 42.0 * DEG;
const aOblAxV: Vec3 = norm(add(scale(aAx, Math.cos(pTilt)), scale(aCorN, Math.sin(pTilt)))); // Post-Inf -> Ant-Sup
const aOblAxN: Vec3 = norm(add(scale(aAx, Math.sin(pTilt)), scale(aCorN, -Math.cos(pTilt)))); // Inf-Ant -> Sup-Post

const ANKLE_FRAMES: Partial<Record<SliceAxis, ModulePlaneFrame>> = {
  axial: {
    anchor: aAnchor,
    baseCoord: 0.062,
    stackNormal: aAx,
    clipSign: -1,
    uAxis: aSagN,
    vAxis: aCorN,
    reverseStackOrder: true,
    isOblique: false,
    alignmentTagKo: '경골천장 · 내외과축 +20°',
    alignmentTagEn: 'Plafond · Bimal +20°',
    labels: LABELS_AXIAL,
  },
  coronal: {
    anchor: aAnchor,
    baseCoord: -0.041,
    stackNormal: aCorN,
    clipSign: -1,
    uAxis: aSagN,
    vAxis: aAx,
    isOblique: false,
    alignmentTagKo: '내·외과축 평행 +20°',
    alignmentTagEn: 'Bimalleolar +20°',
    labels: LABELS_CORONAL,
  },
  sagittal: {
    anchor: aAnchor,
    baseCoord: -0.076,
    stackNormal: aSagN,
    clipSign: 1,
    uAxis: aCorN,
    vAxis: aAx,
    isOblique: false,
    alignmentTagKo: '내·외과축 직교 +20°',
    alignmentTagEn: 'Bimal. Orthogonal',
    labels: LABELS_SAGITTAL,
  },
  oblique_axial: {
    anchor: [-0.076, 0.052, -0.044],
    baseCoord: 0,
    stackNormal: aOblAxN,
    clipSign: -1,
    uAxis: aSagN,
    vAxis: aOblAxV,
    reverseStackOrder: true,
    isOblique: true,
    miniMapAngleDeg: 42,
    alignmentTagKo: '비골근건 직교 42°',
    alignmentTagEn: 'Peroneal Obl. 42°',
    labels: {
      top: '앞·위 (Ant-Sup)',
      bottom: '뒤·아래 (Post-Inf)',
      left: '가쪽 (Lateral)',
      right: '안쪽 (Medial)',
      topCode: 'AS',
      bottomCode: 'PI',
      leftCode: 'L',
      rightCode: 'M',
    },
  },
};

const LOWER_LIMB_FRAMES: Partial<Record<SliceAxis, ModulePlaneFrame>> = {
  axial: WORLD_AXIAL,
  sagittal: WORLD_SAGITTAL,
  coronal: WORLD_CORONAL,
};

export const MODULE_AXES: Record<AtlasModule, SliceAxis[]> = {
  lower_limb: ['axial', 'sagittal', 'coronal'],
  hip: ['axial', 'sagittal', 'coronal', 'oblique_axial'],
  knee: ['axial', 'sagittal', 'coronal', 'oblique_sagittal', 'oblique_coronal'],
  ankle: ['axial', 'sagittal', 'coronal', 'oblique_axial'],
};

export function getModuleAxes(module: AtlasModule): SliceAxis[] {
  return MODULE_AXES[module];
}

export function getModulePlaneFrame(module: AtlasModule, axis: SliceAxis): ModulePlaneFrame {
  const table =
    module === 'hip'
      ? HIP_FRAMES
      : module === 'knee'
        ? KNEE_FRAMES
        : module === 'ankle'
          ? ANKLE_FRAMES
          : LOWER_LIMB_FRAMES;
  return table[axis] ?? table.axial ?? WORLD_AXIAL;
}

export function projectPointToSlicePosition(
  module: AtlasModule,
  axis: SliceAxis,
  point: [number, number, number],
): number {
  const frame = getModulePlaneFrame(module, axis);
  return frame.baseCoord + dot(sub(point, frame.anchor), frame.stackNormal);
}

export function doesBoxIntersectSlice(
  module: AtlasModule,
  axis: SliceAxis,
  position: number,
  box: THREE.Box3,
  pad = 0.001,
): boolean {
  const frame = getModulePlaneFrame(module, axis);
  const d = position - frame.baseCoord;
  const n = frame.stackNormal;
  const ox = frame.anchor[0] + n[0] * d;
  const oy = frame.anchor[1] + n[1] * d;
  const oz = frame.anchor[2] + n[2] * d;
  const planeD = ox * n[0] + oy * n[1] + oz * n[2];

  const minProj =
    (n[0] >= 0 ? box.min.x : box.max.x) * n[0] +
    (n[1] >= 0 ? box.min.y : box.max.y) * n[1] +
    (n[2] >= 0 ? box.min.z : box.max.z) * n[2];
  const maxProj =
    (n[0] >= 0 ? box.max.x : box.min.x) * n[0] +
    (n[1] >= 0 ? box.max.y : box.min.y) * n[1] +
    (n[2] >= 0 ? box.max.z : box.min.z) * n[2];

  return planeD >= minProj - pad && planeD <= maxProj + pad;
}
