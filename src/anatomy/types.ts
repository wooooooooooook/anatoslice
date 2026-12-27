import type * as THREE from 'three';

export type AnatomySystem =
  | 'skin'
  | 'bone'
  | 'ligament'
  | 'muscle'
  | 'artery'
  | 'vein'
  | 'nerve';

export type MuscleDepth = 'superficial' | 'deep';

export type SliceAxis = 'axial' | 'sagittal' | 'coronal';

export type ImagingModality = 'atlas' | 'ct' | 'mri' | 'us';

export type CTWindow = 'soft' | 'bone';

export type MRISequence = 't1' | 't2fs';

export interface ModalitySettings {
  modality: ImagingModality;
  overlayOpacity: number; // 0..1 (default 0.35 in CT/MRI/US)
  ctWindow: CTWindow;
  mriSequence: MRISequence;
  usAngleDeg: number; // 0=Medial(+u), 90=Anterior(+v), 180=Lateral(-u), 270=Posterior(-v)
  usDoppler: boolean;
}

export interface AnatomyMetadata {
  id: string;
  nameKo: string;
  nameEn: string;
  rawName?: string;
  side?: 'r' | 'l' | 'mid';
  system: AnatomySystem;
  muscleDepth?: MuscleDepth;
  compartment: string;
  summaryKo: string;
  color: string;
  sectionColor: string;
  sectionInnerColor?: string;
  labelPriority: number; // Higher = prioritized for 2D auto-labels (1..100)
}

export interface AnatomyEntry {
  meta: AnatomyMetadata;
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  bounds: THREE.Box3;
  triangles: Float32Array; // World-space flat array: 9 floats per triangle
}

export interface LowerLimbLandmarks {
  pelvis: number;
  hip: number;
  thigh: number;
  knee: number;
  calf: number;
  ankle: number;
  foot: number;
}

export interface ManifestItem {
  id: string;
  file: string;
  rawName: string;
  nameEn: string;
  side: 'r' | 'l' | 'mid';
  system: Exclude<AnatomySystem, 'skin'>;
  muscleDepth?: MuscleDepth;
  bounds: {
    min: [number, number, number];
    max: [number, number, number];
  };
  triCount: number;
}

export interface LowerLimbManifest {
  source: string;
  generatedAt: string;
  landmarks: LowerLimbLandmarks;
  bounds: {
    min: [number, number, number];
    max: [number, number, number];
  };
  counts: Record<Exclude<AnatomySystem, 'skin'>, number>;
  totalStructures: number;
  items: ManifestItem[];
}

export interface SlicePreset {
  id: string;
  labelKo: string;
  value: number;
  descriptionKo: string;
}

export interface SliceState {
  enabled: boolean;
  axis: SliceAxis;
  position: number;
  flipped: boolean;
}

export interface LayerVisibility {
  skin: boolean;
  bone: boolean;
  ligament: boolean;
  muscle: boolean;
  artery: boolean;
  vein: boolean;
  nerve: boolean;
  muscleSuperficial: boolean;
  muscleDeep: boolean;
  muscleTranslucent: boolean;
}

export interface Vec2 {
  u: number;
  v: number;
}

export interface PolygonLoop {
  points: Vec2[];
  area: number; // Positive for CCW, negative for CW
  centroid: Vec2;
  minU: number;
  maxU: number;
  minV: number;
  maxV: number;
}

export interface SlicedStructure {
  entry: AnatomyEntry;
  loops: PolygonLoop[];
  outerArea: number;
  centroid: Vec2;
  minU: number;
  maxU: number;
  minV: number;
  maxV: number;
}

export interface SliceBasis {
  axis: SliceAxis;
  position: number;
  planeNormal: [number, number, number];
  origin: [number, number, number];
  uAxis: [number, number, number];
  vAxis: [number, number, number];
  labels: {
    top: string;
    bottom: string;
    left: string;
    right: string;
    topCode: string;
    bottomCode: string;
    leftCode: string;
    rightCode: string;
  };
}

export const SYSTEM_META: Record<
  AnatomySystem,
  { labelKo: string; labelEn: string; accent: string }
> = {
  skin: { labelKo: '피부윤곽', labelEn: 'Skin Contour', accent: '#6b8ab8' },
  bone: { labelKo: '뼈', labelEn: 'Bone', accent: '#e8dfc8' },
  ligament: { labelKo: '인대·근막', labelEn: 'Ligament & Fascia', accent: '#9cc2d9' },
  muscle: { labelKo: '근육', labelEn: 'Muscle', accent: '#c95c61' },
  artery: { labelKo: '동맥', labelEn: 'Artery', accent: '#ef4452' },
  vein: { labelKo: '정맥', labelEn: 'Vein', accent: '#3b8aff' },
  nerve: { labelKo: '신경', labelEn: 'Nerve', accent: '#f4c430' },
};
