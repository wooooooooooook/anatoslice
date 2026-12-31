import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { COMPARTMENT_META, classifyCompartment, isHollowFasciaStructure } from './compartments.ts';
import { extractWorldTriangles } from './geometryUtils.ts';
import { lookupKoreanAnatomy } from './koreanDictionary.ts';
import { applyAnatomicalMicroDetail } from './ProceduralMaterialDetail.ts';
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
    color: '#c4bce6',
    sectionColor: '#b7a9e6',
  },
  tendon: {
    color: '#efede4',
    sectionColor: '#5eead4',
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
  let mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
  let isFatPad = false;
  let isCartilage = false;

  if (meta.system === 'bone') {
    mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(meta.color),
      roughness: 0.72,
      metalness: 0.04,
      side: THREE.DoubleSide,
      clippingPlanes,
    });
  } else if (meta.system === 'tendon') {
    mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#f0eee6'),
      roughness: 0.34,
      metalness: 0.02,
      clearcoat: 0.34,
      clearcoatRoughness: 0.32,
      sheen: 0.28,
      sheenRoughness: 0.45,
      sheenColor: new THREE.Color('#dce8f8'),
      side: THREE.DoubleSide,
      clippingPlanes,
    });
  } else if (meta.system === 'ligament') {
    if (meta.isHollowFascia) {
      mat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#9fc2d8'),
        roughness: 0.35,
        metalness: 0.0,
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
        side: THREE.DoubleSide,
        clippingPlanes,
      });
    } else if (/fat pad/i.test(meta.nameEn)) {
      isFatPad = true;
      mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#e8c86a'),
        roughness: 0.58,
        metalness: 0.0,
        side: THREE.DoubleSide,
        clippingPlanes,
      });
    } else if (/\b(meniscus|labrum|disc|symphysis|cartilage)\b/i.test(meta.nameEn)) {
      isCartilage = true;
      mat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#99cde6'),
        roughness: 0.34,
        metalness: 0.02,
        transparent: true,
        opacity: 0.94,
        clearcoat: 0.35,
        side: THREE.DoubleSide,
        clippingPlanes,
      });
    } else {
      mat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#c4bce6'),
        roughness: 0.42,
        metalness: 0.02,
        transparent: true,
        opacity: 0.95,
        clearcoat: 0.22,
        side: THREE.DoubleSide,
        clippingPlanes,
      });
    }
  } else if (meta.system === 'muscle') {
    const isDeep = meta.muscleDepth === 'deep';
    mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(isDeep ? '#8c353d' : '#bc4f55'),
      roughness: isDeep ? 0.62 : 0.56,
      metalness: 0.02,
      sheen: 0.28,
      sheenRoughness: 0.62,
      sheenColor: new THREE.Color('#e38b90'),
      side: THREE.DoubleSide,
      clippingPlanes,
    });
  } else if (meta.system === 'artery') {
    mat = new THREE.MeshPhysicalMaterial({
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
  } else if (meta.system === 'vein') {
    mat = new THREE.MeshPhysicalMaterial({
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
  } else {
    // Nerve
    mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(meta.color),
      roughness: 0.40,
      metalness: 0.04,
      emissive: new THREE.Color('#6a4c04'),
      emissiveIntensity: 0.38,
      side: THREE.DoubleSide,
      clippingPlanes,
    });
  }

  if (meta.system !== 'skin') {
    applyAnatomicalMicroDetail(mat, meta.system, {
      isHollowFascia: meta.isHollowFascia,
      isCartilage,
      isFatPad,
    });
  }
  return mat;
}

function makeMetadata(item: ManifestItem): AnatomyMetadata {
  const ko = lookupKoreanAnatomy(item.nameEn, item.system, item.side);
  const colors = SYSTEM_COLORS[item.system];
  const isDeepMuscle = item.system === 'muscle' && item.muscleDepth === 'deep';
  const compartmentId = classifyCompartment(item.nameEn, item.system);
  const compMeta = COMPARTMENT_META[compartmentId];
  return {
    id: item.id,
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

  onProgress?.(0, 7, '해부학 매니페스트 불러오는 중...');
  const manifestRes = await fetch(`${normalizedBase}models/lower_limb_manifest.json`);
  if (!manifestRes.ok) {
    throw new Error(`Failed to load manifest: HTTP ${manifestRes.status}`);
  }
  const manifest: LowerLimbManifest = await manifestRes.json();

  const itemsById = new Map<string, ManifestItem>();
  for (const it of manifest.items) itemsById.set(it.id, it);

  const uniqueFiles = [
    { file: 'lower_limb_skeleton.glb', label: '실제 골격 메쉬 로딩...' },
    { file: 'lower_limb_joints.glb', label: '실제 인대 · 관절 · 연골 메쉬 로딩...' },
    { file: 'lower_limb_tendons.glb', label: '실제 힘줄(건) 메쉬 로딩...' },
    { file: 'lower_limb_muscular.glb', label: '실제 근육 메쉬 로딩...' },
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
        onProgress?.(completed, 7, f.label);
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
          meta.system === 'nerve'
            ? 4
            : meta.system === 'artery' || meta.system === 'vein'
              ? 3
              : meta.system === 'tendon' || (meta.system === 'ligament' && !meta.isHollowFascia)
                ? 2
                : meta.isHollowFascia
                  ? 0
                  : 1;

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
