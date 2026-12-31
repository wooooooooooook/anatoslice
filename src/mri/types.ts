export type MriAxis = 'axial' | 'sagittal' | 'coronal';

export type MriSystem =
  | 'bone'
  | 'cartilage'
  | 'meniscus'
  | 'ligament'
  | 'tendon'
  | 'muscle'
  | 'fat'
  | 'artery'
  | 'vein'
  | 'nerve';

export type MriOverlayMode = 'both' | 'contour' | 'fill' | 'off';

export type MriToolMode = 'slice' | 'pan';

export interface MriSystemMeta {
  id: MriSystem;
  labelKo: string;
  labelEn: string;
  accent: string;
  order: number;
}

export const MRI_SYSTEM_ORDER: MriSystem[] = [
  'bone',
  'cartilage',
  'meniscus',
  'ligament',
  'tendon',
  'muscle',
  'fat',
  'artery',
  'vein',
  'nerve',
];

export const MRI_SYSTEM_META: Record<MriSystem, MriSystemMeta> = {
  bone: { id: 'bone', labelKo: '뼈', labelEn: 'Bone', accent: '#e7dec8', order: 0 },
  cartilage: { id: 'cartilage', labelKo: '연골', labelEn: 'Cartilage', accent: '#67e8f9', order: 1 },
  meniscus: { id: 'meniscus', labelKo: '반월상연골', labelEn: 'Meniscus', accent: '#2dd4bf', order: 2 },
  ligament: { id: 'ligament', labelKo: '인대', labelEn: 'Ligament', accent: '#c084fc', order: 3 },
  tendon: { id: 'tendon', labelKo: '힘줄', labelEn: 'Tendon', accent: '#f5f0dc', order: 4 },
  muscle: { id: 'muscle', labelKo: '근육', labelEn: 'Muscle', accent: '#c95f62', order: 5 },
  fat: { id: 'fat', labelKo: '지방체', labelEn: 'Fat Pad', accent: '#e5d56e', order: 6 },
  artery: { id: 'artery', labelKo: '동맥', labelEn: 'Artery', accent: '#ef4444', order: 7 },
  vein: { id: 'vein', labelKo: '정맥', labelEn: 'Vein', accent: '#3b82f6', order: 8 },
  nerve: { id: 'nerve', labelKo: '신경', labelEn: 'Nerve', accent: '#facc15', order: 9 },
};

export interface MriStructureMeta {
  id: string;
  labelId: number;
  nameKo: string;
  nameEn: string;
  rawName: string;
  system: MriSystem;
  color: string;
  voxelCount: number;
  volumeCm3: number;
  centerVoxel: [number, number, number]; // [i=L, j=P, k=S]
  centerWorld: [number, number, number]; // [x=L, y=S, z=-P] in meters
  triangleCount: number;
}

export interface MriSlicePreset {
  id: string;
  labelKo: string;
  slice: number;
}

export interface RealMriManifest {
  version: number;
  profile: string;
  sourceName: string;
  license: string;
  attribution: string;
  dims: [number, number, number]; // [nx, ny, nz]
  spacingMm: [number, number, number]; // [sx, sy, sz]
  worldSizeM: [number, number, number]; // [wx, wy, wz]
  defaultWindow: number;
  defaultLevel: number;
  files: {
    volume: string;
    labels: string;
    mesh: string;
  };
  presets: Record<MriAxis, MriSlicePreset[]>;
  structures: MriStructureMeta[];
}

export interface LoadedMriBundle {
  manifest: RealMriManifest;
  volume: Uint8Array; // C-order [k, j, i], length = nx*ny*nz
  labels: Uint8Array; // C-order [k, j, i], length = nx*ny*nz
  meshBuffer: ArrayBuffer; // Decompressed GLB bytes for instant in-memory parseAsync
  byLabelId: Map<number, MriStructureMeta>;
  byId: Map<string, MriStructureMeta>;
  dispose: () => void;
}
