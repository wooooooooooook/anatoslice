import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { extractWorldTriangles } from './geometryUtils.ts';
import { lookupKoreanAnatomy } from './koreanDictionary.ts';
import type {
  AnatomyEntry,
  AnatomyMetadata,
  AnatomySystem,
  LowerLimbManifest,
  ManifestItem,
} from './types.ts';

export interface RealAnatomyAssembly {
  group: THREE.Group;
  entries: AnatomyEntry[];
  byId: Map<string, AnatomyEntry>;
  clippingPlanes: THREE.Plane[];
  manifest: LowerLimbManifest;
  dispose: () => void;
}

const SYSTEM_COLORS: Record<
  Exclude<AnatomySystem, 'skin'>,
  { color: string; sectionColor: string; sectionInnerColor?: string }
> = {
  bone: {
    color: '#ebe2cb',
    sectionColor: '#f3ead5',
    sectionInnerColor: '#9c6e60',
  },
  ligament: {
    color: '#9fc2d8',
    sectionColor: '#b7d7ea',
  },
  muscle: {
    color: '#b84c52',
    sectionColor: '#9f3e46',
  },
  artery: {
    color: '#e63946',
    sectionColor: '#ff4858',
    sectionInnerColor: '#8a121e',
  },
  vein: {
    color: '#2b7fff',
    sectionColor: '#4895ff',
    sectionInnerColor: '#123e8a',
  },
  nerve: {
    color: '#f2c12e',
    sectionColor: '#ffd447',
    sectionInnerColor: '#a67608',
  },
};

function createMaterial(meta: AnatomyMetadata, clippingPlanes: THREE.Plane[]): THREE.Material {
  if (meta.system === 'bone') {
    return new THREE.MeshStandardMaterial({
      color: new THREE.Color(meta.color),
      roughness: 0.72,
      metalness: 0.04,
      side: THREE.DoubleSide,
      clippingPlanes,
    });
  }

  if (meta.system === 'ligament') {
    return new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(meta.color),
      roughness: 0.45,
      metalness: 0.02,
      transparent: true,
      opacity: 0.88,
      clearcoat: 0.18,
      side: THREE.DoubleSide,
      clippingPlanes,
    });
  }

  if (meta.system === 'muscle') {
    const isDeep = meta.muscleDepth === 'deep';
    return new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(isDeep ? '#8c353d' : '#bc4f55'),
      roughness: isDeep ? 0.62 : 0.56,
      metalness: 0.02,
      sheen: 0.28,
      sheenRoughness: 0.62,
      sheenColor: new THREE.Color('#e38b90'),
      side: THREE.DoubleSide,
      clippingPlanes,
    });
  }

  if (meta.system === 'artery') {
    return new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(meta.color),
      roughness: 0.26,
      metalness: 0.06,
      clearcoat: 0.38,
      clearcoatRoughness: 0.28,
      emissive: new THREE.Color('#5a080e'),
      emissiveIntensity: 0.26,
      side: THREE.DoubleSide,
      clippingPlanes,
    });
  }

  if (meta.system === 'vein') {
    return new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(meta.color),
      roughness: 0.30,
      metalness: 0.05,
      clearcoat: 0.30,
      clearcoatRoughness: 0.34,
      emissive: new THREE.Color('#092154'),
      emissiveIntensity: 0.26,
      side: THREE.DoubleSide,
      clippingPlanes,
    });
  }

  // Nerve
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(meta.color),
    roughness: 0.40,
    metalness: 0.04,
    emissive: new THREE.Color('#6a4c04'),
    emissiveIntensity: 0.38,
    side: THREE.DoubleSide,
    clippingPlanes,
  });
}

function makeMetadata(item: ManifestItem): AnatomyMetadata {
  const ko = lookupKoreanAnatomy(item.nameEn, item.system, item.side);
  const colors = SYSTEM_COLORS[item.system];
  const isDeepMuscle = item.system === 'muscle' && item.muscleDepth === 'deep';
  return {
    id: item.id,
    nameKo: ko.nameKo,
    nameEn: item.nameEn,
    rawName: item.rawName,
    side: item.side,
    system: item.system,
    muscleDepth: item.muscleDepth,
    compartment: ko.compartment,
    summaryKo: ko.summaryKo,
    color: isDeepMuscle ? '#8c353d' : colors.color,
    sectionColor: isDeepMuscle ? '#7c303a' : colors.sectionColor,
    sectionInnerColor: colors.sectionInnerColor,
    labelPriority: ko.labelPriority,
  };
}

export async function loadRealLowerLimbAnatomy(
  onProgress?: (loaded: number, total: number, label: string) => void,
): Promise<RealAnatomyAssembly> {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;

  onProgress?.(0, 5, '해부학 매니페스트 불러오는 중...');
  const manifestRes = await fetch(`${normalizedBase}models/lower_limb_manifest.json`);
  if (!manifestRes.ok) {
    throw new Error(`Failed to load manifest: HTTP ${manifestRes.status}`);
  }
  const manifest: LowerLimbManifest = await manifestRes.json();

  const itemsById = new Map<string, ManifestItem>();
  for (const it of manifest.items) itemsById.set(it.id, it);

  const uniqueFiles = [
    { file: 'lower_limb_skeleton.glb', label: '실제 골격 · 인대 메쉬 로딩...' },
    { file: 'lower_limb_muscular.glb', label: '실제 근육 · 근막 메쉬 로딩...' },
    { file: 'lower_limb_cardiovascular.glb', label: '실제 동맥 · 정맥 메쉬 로딩...' },
    { file: 'lower_limb_nervous.glb', label: '실제 신경망 메쉬 로딩...' },
  ];

  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath(`${normalizedBase}draco/`);
  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(dracoLoader);

  const clippingPlanes: THREE.Plane[] = [];
  const group = new THREE.Group();
  group.name = 'real_lower_limb_anatomy';

  const entries: AnatomyEntry[] = [];
  const byId = new Map<string, AnatomyEntry>();
  let completed = 1;

  try {
    const loadedGltfs = await Promise.all(
      uniqueFiles.map(async (f) => {
        const gltf = await gltfLoader.loadAsync(`${normalizedBase}models/${f.file}`);
        completed++;
        onProgress?.(completed, 5, f.label);
        return gltf;
      }),
    );

    for (const gltf of loadedGltfs) {
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const id = obj.name || obj.parent?.name || '';
        const item = itemsById.get(id);
        if (!item) return;

        const meta = makeMetadata(item);
        const geo = obj.geometry.clone();
        // Bake any node world matrix into cloned geometry so all triangles are directly in world space
        geo.applyMatrix4(obj.matrixWorld);
        geo.computeVertexNormals();
        geo.computeBoundingBox();

        const material = createMaterial(meta, clippingPlanes);
        const mesh = new THREE.Mesh(geo, material);
        mesh.name = meta.id;
        mesh.userData.anatomyId = meta.id;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.renderOrder =
          meta.system === 'nerve' ? 4 : meta.system === 'artery' || meta.system === 'vein' ? 3 : 1;

        const bounds = geo.boundingBox ? geo.boundingBox.clone() : new THREE.Box3().setFromObject(mesh);
        const triangles = extractWorldTriangles(mesh);

        const entry: AnatomyEntry = {
          meta,
          mesh,
          geometry: geo,
          bounds,
          triangles,
        };

        group.add(mesh);
        entries.push(entry);
        byId.set(meta.id, entry);
      });
    }
  } finally {
    dracoLoader.dispose();
  }

  return {
    group,
    entries,
    byId,
    clippingPlanes,
    manifest,
    dispose: () => {
      for (const e of entries) {
        e.geometry.dispose();
        if (Array.isArray(e.mesh.material)) {
          e.mesh.material.forEach((m) => m.dispose());
        } else {
          e.mesh.material.dispose();
        }
      }
    },
  };
}
