import type * as THREE from 'three';

export type AnatomySystem =
  | 'skin'
  | 'bone'
  | 'ligament'
  | 'tendon'
  | 'muscle'
  | 'artery'
  | 'vein'
  | 'nerve';

export type MuscleDepth = 'superficial' | 'deep';

export type SliceAxis =
  | 'axial'
  | 'sagittal'
  | 'coronal'
  | 'oblique_axial'
  | 'oblique_sagittal'
  | 'oblique_coronal';

export type ImagingModality = 'atlas' | 'ct' | 'mri' | 'us';

export type CTWindow = 'soft' | 'bone';

export type MRISequence = 't1' | 't2fs';

export type CompartmentId =
  | 'anterior_thigh'
  | 'medial_thigh'
  | 'posterior_thigh'
  | 'gluteal_hip'
  | 'pelvic_deep'
  | 'anterior_leg'
  | 'lateral_leg'
  | 'posterior_leg_sup'
  | 'posterior_leg_deep'
  | 'foot_dorsal'
  | 'foot_plantar'
  | 'bone'
  | 'ligament'
  | 'tendon'
  | 'artery'
  | 'vein'
  | 'nerve';

export type OverlayStyle = 'compartment' | 'system';

export type LabelLang = 'ko' | 'en' | 'both';

export type Tool2DMode = 'slice' | 'pan';

export type AtlasModule = 'lower_limb' | 'hip' | 'knee' | 'ankle';

export interface PlaneROI {
  minU: number;
  maxU: number;
  minV: number;
  maxV: number;
}

export interface ModalitySettings {
  modality: ImagingModality;
  overlayOpacity: number; // 0..1
  overlayStyle: OverlayStyle;
  labelLang: LabelLang;
  hiddenCompartments: CompartmentId[];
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
  compartmentId: CompartmentId;
  compartmentColor: string;
  leaderColor: string;
  isHollowFascia?: boolean;
  summaryKo: string;
  color: string;
  sectionColor: string;
  sectionInnerColor?: string;
  labelPriority: number; // Higher = prioritized for 2D auto-labels (1..100)
  isVariant?: boolean;
  variationGroupId?: string;
  variationOptionId?: string;
}

export type VariationRegion = 'pelvis_hip' | 'thigh' | 'knee' | 'leg' | 'ankle_foot';

export type VariationGeometryKind = 'add' | 'replace' | 'absent' | 'split';

export interface VariationCameraTarget {
  pos: [number, number, number];
  lookAt: [number, number, number];
}

export interface VariationBestView {
  module: AtlasModule;
  axis: SliceAxis;
  position: number;
  recommendedModality?: ImagingModality;
  recommendedSequence?: MRISequence;
  recommendedCtWindow?: CTWindow;
  recommendedDoppler?: boolean;
  camera: VariationCameraTarget;
}

export interface VariationClinicalInfo {
  prevalenceKo: string;
  classificationKo: string;
  anatomyDiffKo: string;
  imagingFindingsKo: string;
  clinicalPitfallKo: string;
}

export interface VariationBuildContext {
  clippingPlanes: THREE.Plane[];
  baseById: Map<string, AnatomyEntry>;
}

export interface VariationOptionSpec {
  id: string;
  labelKo: string;
  labelEn: string;
  shortTag: string;
  kind: VariationGeometryKind;
  replaceStructureIds?: string[];
  absentStructureIds?: string[];
  bestView: VariationBestView;
  clinical: VariationClinicalInfo;
  glbOverrideUrl?: string;
  buildEntries?: (ctx: VariationBuildContext) => AnatomyEntry[];
}

export interface VariationGroupSpec {
  id: string;
  titleKo: string;
  titleEn: string;
  region: VariationRegion;
  system: Exclude<AnatomySystem, 'skin'>;
  hostStructureIds: string[];
  options: VariationOptionSpec[];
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
  labelEn: string;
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
  tendon: boolean;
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

export interface ModulePlaneFrame {
  anchor: [number, number, number];
  baseCoord: number; // position value that places plane directly through anchor (0 for oblique/world-aligned)
  stackNormal: [number, number, number]; // unit vector in +position direction
  clipSign: 1 | -1; // planeNormal = stackNormal * clipSign * (flipped ? -1 : 1)
  uAxis: [number, number, number];
  vAxis: [number, number, number];
  alignedWorldAxis?: 0 | 1 | 2;
  reverseStackOrder?: boolean; // true for axial / oblique_axial (slice #1 = max position)
  isOblique: boolean;
  alignmentTagKo?: string;
  alignmentTagEn?: string;
  miniMapAngleDeg?: number;
  labels: SliceBasis['labels'];
}

export interface SliceBasis {
  module: AtlasModule;
  axis: SliceAxis;
  position: number;
  planeNormal: [number, number, number];
  stackNormal: [number, number, number];
  origin: [number, number, number];
  uAxis: [number, number, number];
  vAxis: [number, number, number];
  alignedWorldAxis?: 0 | 1 | 2;
  isOblique: boolean;
  alignmentTagKo?: string;
  alignmentTagEn?: string;
  miniMapAngleDeg?: number;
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
  skin: { labelKo: '피부윤곽', labelEn: 'Skin', accent: '#6b8ab8' },
  bone: { labelKo: '뼈', labelEn: 'Bone', accent: '#e8dfc8' },
  ligament: { labelKo: '인대·관절', labelEn: 'Ligament', accent: '#a78bfa' },
  tendon: { labelKo: '힘줄', labelEn: 'Tendon', accent: '#2dd4bf' },
  muscle: { labelKo: '근육', labelEn: 'Muscle', accent: '#c95c61' },
  artery: { labelKo: '동맥', labelEn: 'Artery', accent: '#ef4452' },
  vein: { labelKo: '정맥', labelEn: 'Vein', accent: '#3b8aff' },
  nerve: { labelKo: '신경', labelEn: 'Nerve', accent: '#f4c430' },
};
