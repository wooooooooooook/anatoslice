import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { extractWorldTriangles } from './geometryUtils.ts';
import type { AnatomyEntry } from './types.ts';

export type LodRegion = 'hip' | 'knee' | 'ankle';

interface MeshAsset {
  geometry: THREE.BufferGeometry;
  triangles: Float32Array;
}

/**
 * Lazy-loads regional Loop-Subdivision HD LOD packs (hip / knee / ankle)
 * and swaps matching AnatomyEntry geometries & triangle buffers cleanly.
 * Base geometries stay untouched and owned by RealAnatomyAssembly.
 */
export class LodManager {
  private readonly baseCache = new Map<string, MeshAsset>();
  private readonly regionCache = new Map<LodRegion, Map<string, MeshAsset>>();
  private readonly inFlight = new Map<LodRegion, Promise<Map<string, MeshAsset>>>();
  private readonly swappedIds = new Set<string>();
  private activeRegion: LodRegion | null = null;
  private activeHdEnabled = true;

  public isLoaded(region: LodRegion): boolean {
    return this.regionCache.has(region);
  }

  public async loadRegion(region: LodRegion): Promise<Map<string, MeshAsset>> {
    const cached = this.regionCache.get(region);
    if (cached) return cached;

    const pending = this.inFlight.get(region);
    if (pending) return pending;

    const promise = this.fetchRegion(region)
      .then((map) => {
        this.regionCache.set(region, map);
        this.inFlight.delete(region);
        return map;
      })
      .catch((err) => {
        this.inFlight.delete(region);
        throw err;
      });

    this.inFlight.set(region, promise);
    return promise;
  }

  private async fetchRegion(region: LodRegion): Promise<Map<string, MeshAsset>> {
    const base = import.meta.env.BASE_URL || '/';
    const normalizedBase = base.endsWith('/') ? base : `${base}/`;

    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath(`${normalizedBase}draco/`);
    const gltfLoader = new GLTFLoader();
    gltfLoader.setDRACOLoader(dracoLoader);

    const out = new Map<string, MeshAsset>();
    try {
      const gltf = await gltfLoader.loadAsync(`${normalizedBase}models/lod_${region}_hd.glb`);
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const id = obj.name || obj.parent?.name || '';
        if (!id) return;

        const geo = obj.geometry.clone();
        geo.applyMatrix4(obj.matrixWorld);
        geo.computeVertexNormals();
        geo.computeBoundingBox();

        const tmpMesh = new THREE.Mesh(geo);
        const triangles = extractWorldTriangles(tmpMesh);
        out.set(id, { geometry: geo, triangles });
      });
    } finally {
      dracoLoader.dispose();
    }
    return out;
  }

  /**
   * Applies or reverts HD LOD swaps across `byId`.
   * Returns true if any structure's geometry/triangles changed.
   */
  public applyRegion(
    region: LodRegion | null,
    hdEnabled: boolean,
    byId: Map<string, AnatomyEntry>,
  ): boolean {
    const targetRegion = hdEnabled && region && this.regionCache.has(region) ? region : null;
    if (targetRegion === this.activeRegion && hdEnabled === this.activeHdEnabled) {
      return false;
    }

    let changed = false;

    // 1. Restore any previously swapped entries back to base geometry first
    if (this.swappedIds.size > 0) {
      for (const id of this.swappedIds) {
        const entry = byId.get(id);
        const base = this.baseCache.get(id);
        if (entry && base && entry.geometry !== base.geometry) {
          entry.geometry = base.geometry;
          entry.mesh.geometry = base.geometry;
          entry.triangles = base.triangles;
          if (base.geometry.boundingBox) entry.bounds.copy(base.geometry.boundingBox);
          changed = true;
        }
      }
      this.swappedIds.clear();
    }

    // 2. Apply target regional HD pack if available & enabled
    if (targetRegion) {
      const pack = this.regionCache.get(targetRegion)!;
      for (const [id, asset] of pack.entries()) {
        const entry = byId.get(id);
        if (!entry) continue;
        if (!this.baseCache.has(id)) {
          this.baseCache.set(id, { geometry: entry.geometry, triangles: entry.triangles });
        }
        entry.geometry = asset.geometry;
        entry.mesh.geometry = asset.geometry;
        entry.triangles = asset.triangles;
        if (asset.geometry.boundingBox) entry.bounds.copy(asset.geometry.boundingBox);
        this.swappedIds.add(id);
        changed = true;
      }
    }

    this.activeRegion = targetRegion;
    this.activeHdEnabled = hdEnabled;
    return changed;
  }

  public dispose(): void {
    for (const map of this.regionCache.values()) {
      for (const asset of map.values()) {
        asset.geometry.dispose();
      }
    }
    this.regionCache.clear();
    this.baseCache.clear();
    this.inFlight.clear();
    this.swappedIds.clear();
    this.activeRegion = null;
  }
}
