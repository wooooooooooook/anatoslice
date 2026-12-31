import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { LoadedMriBundle, MriAxis, MriStructureMeta, MriSystem } from './types.ts';

export type MriCameraPreset = 'anterior' | 'posterior' | 'lateral' | 'medial' | 'reset';

export interface MriScene3DCallbacks {
  onHover: (labelId: number | null, clientX: number, clientY: number) => void;
  onSelect: (labelId: number | null) => void;
}

interface MeshEntry {
  meta: MriStructureMeta;
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  baseEmissive: THREE.Color;
  baseEmissiveIntensity: number;
}

function createMaterialForStructure(
  meta: MriStructureMeta,
  clippingPlanes: THREE.Plane[],
): THREE.MeshStandardMaterial {
  const color = new THREE.Color(meta.color);
  switch (meta.system) {
    case 'bone':
      return new THREE.MeshStandardMaterial({
        color,
        roughness: 0.72,
        metalness: 0.04,
        side: THREE.DoubleSide,
        clippingPlanes,
      });
    case 'cartilage':
      return new THREE.MeshStandardMaterial({
        color,
        roughness: 0.28,
        metalness: 0.06,
        transparent: true,
        opacity: 0.94,
        side: THREE.DoubleSide,
        clippingPlanes,
      });
    case 'meniscus':
      return new THREE.MeshStandardMaterial({
        color,
        roughness: 0.36,
        metalness: 0.04,
        side: THREE.DoubleSide,
        clippingPlanes,
      });
    case 'ligament':
      return new THREE.MeshStandardMaterial({
        color,
        roughness: 0.4,
        metalness: 0.04,
        side: THREE.DoubleSide,
        clippingPlanes,
      });
    case 'tendon':
      return new THREE.MeshStandardMaterial({
        color,
        roughness: 0.34,
        metalness: 0.05,
        side: THREE.DoubleSide,
        clippingPlanes,
      });
    case 'muscle':
      return new THREE.MeshStandardMaterial({
        color,
        roughness: 0.58,
        metalness: 0.03,
        side: THREE.DoubleSide,
        clippingPlanes,
      });
    case 'fat':
      return new THREE.MeshStandardMaterial({
        color,
        roughness: 0.62,
        metalness: 0.0,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        clippingPlanes,
      });
    case 'artery':
      return new THREE.MeshStandardMaterial({
        color,
        roughness: 0.28,
        metalness: 0.08,
        emissive: new THREE.Color('#4a080c'),
        emissiveIntensity: 0.22,
        side: THREE.DoubleSide,
        clippingPlanes,
      });
    case 'vein':
      return new THREE.MeshStandardMaterial({
        color,
        roughness: 0.32,
        metalness: 0.06,
        emissive: new THREE.Color('#09204a'),
        emissiveIntensity: 0.2,
        side: THREE.DoubleSide,
        clippingPlanes,
      });
    case 'nerve':
      return new THREE.MeshStandardMaterial({
        color,
        roughness: 0.38,
        metalness: 0.04,
        emissive: new THREE.Color('#5a4305'),
        emissiveIntensity: 0.18,
        side: THREE.DoubleSide,
        clippingPlanes,
      });
  }
}

export class MriScene3D {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly resizeObserver: ResizeObserver;
  private readonly meshRoot = new THREE.Group();
  private readonly slicePlaneGroup = new THREE.Group();
  private readonly clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
  private readonly gltfLoader: GLTFLoader;
  private readonly dracoLoader: DRACOLoader;
  private envRT: THREE.WebGLRenderTarget | null = null;

  private bundle: LoadedMriBundle | null = null;
  private entries: MeshEntry[] = [];
  private byLabelId = new Map<number, MeshEntry>();

  // Live 3D MRI cutting plane
  private sliceQuad: THREE.Mesh | null = null;
  private sliceBorder: THREE.LineSegments | null = null;
  private sliceTexture: THREE.DataTexture | null = null;
  private sliceTexW = 0;
  private sliceTexH = 0;
  private sliceTexBuf = new Uint8Array(0);
  private showSlicePlane = true;
  private clipEnabled = true;
  private clipFlipped = false;

  private activeAxis: MriAxis = 'axial';
  private sliceIndex = 60;
  private windowWidth = 220;
  private windowLevel = 120;

  private hiddenSystems = new Set<MriSystem>();
  private hiddenLabelIds = new Set<number>();
  private isolatedLabelId: number | null = null;
  private hoveredLabelId: number | null = null;
  private selectedLabelId: number | null = null;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };
  private rafId = 0;
  private loadToken = 0;
  private camAnim = { active: false, pos: new THREE.Vector3(), look: new THREE.Vector3() };

  constructor(private readonly container: HTMLElement, private readonly callbacks: MriScene3DCallbacks) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#080c14');

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(34, w / h, 0.005, 5);
    this.camera.position.set(0.24, 0.14, 0.30);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.localClippingEnabled = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
      this.scene.environment = this.envRT.texture;
      pmrem.dispose();
    } catch {
      // Optional studio IBL
    }

    const hemi = new THREE.HemisphereLight('#dbeafe', '#1e293b', 0.72);
    const key = new THREE.DirectionalLight('#ffffff', 1.45);
    key.position.set(0.4, 0.6, 0.7);
    const rim = new THREE.DirectionalLight('#7dd3fc', 0.65);
    rim.position.set(-0.5, 0.25, -0.5);
    this.scene.add(hemi, key, rim);

    this.scene.add(this.meshRoot);
    this.scene.add(this.slicePlaneGroup);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 0.06;
    this.controls.maxDistance = 0.9;
    this.controls.target.set(0, 0, 0);
    this.controls.addEventListener('start', () => {
      this.camAnim.active = false;
    });

    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath('/draco/');
    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setDRACOLoader(this.dracoLoader);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('pointerleave', this.onPointerLeave);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);

    this.startLoop();
  }

  public async loadBundle(bundle: LoadedMriBundle): Promise<void> {
    const token = ++this.loadToken;
    this.clearMeshes();
    this.bundle = bundle;

    const t0 = performance.now();
    const gltf = await this.gltfLoader.parseAsync(bundle.meshBuffer, '');
    if (token !== this.loadToken) return;
    const tParse = performance.now();

    // Preserve KHR_mesh_quantization node transforms (scale/translation)
    gltf.scene.updateMatrixWorld(true);
    const planes = this.clipEnabled ? [this.clipPlane] : [];
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3();

    gltf.scene.traverse((obj: THREE.Object3D) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const meta = bundle.byId.get(obj.name);
      if (!meta) return;
      const mat = createMaterialForStructure(meta, planes);
      const mesh = new THREE.Mesh(obj.geometry, mat);
      obj.matrixWorld.decompose(pos, quat, scale);
      mesh.position.copy(pos);
      mesh.quaternion.copy(quat);
      mesh.scale.copy(scale);
      mesh.name = meta.id;
      mesh.userData = { labelId: meta.labelId };
      this.meshRoot.add(mesh);

      const entry: MeshEntry = {
        meta,
        mesh,
        material: mat,
        baseColor: mat.color.clone(),
        baseEmissive: mat.emissive.clone(),
        baseEmissiveIntensity: mat.emissiveIntensity,
      };
      this.entries.push(entry);
      this.byLabelId.set(meta.labelId, entry);
    });

    this.applyVisibilityAndHighlights();
    this.updateSliceGeometryAndTexture();
    this.setCameraPreset('reset');
    console.info(
      `[MriScene3D] parseAsync=${(tParse - t0).toFixed(1)}ms, build=${(performance.now() - tParse).toFixed(1)}ms, nodes=${this.entries.length}`,
    );
  }

  private clearMeshes(): void {
    for (const e of this.entries) {
      e.mesh.geometry.dispose();
      e.material.dispose();
      this.meshRoot.remove(e.mesh);
    }
    this.entries = [];
    this.byLabelId.clear();

    if (this.sliceQuad) {
      this.slicePlaneGroup.remove(this.sliceQuad);
      this.sliceQuad.geometry.dispose();
      (this.sliceQuad.material as THREE.Material).dispose();
      this.sliceQuad = null;
    }
    if (this.sliceBorder) {
      this.slicePlaneGroup.remove(this.sliceBorder);
      this.sliceBorder.geometry.dispose();
      (this.sliceBorder.material as THREE.Material).dispose();
      this.sliceBorder = null;
    }
    if (this.sliceTexture) {
      this.sliceTexture.dispose();
      this.sliceTexture = null;
      this.sliceTexW = 0;
      this.sliceTexH = 0;
    }
  }

  public setState(opts: {
    axis?: MriAxis;
    sliceIndex?: number;
    windowWidth?: number;
    windowLevel?: number;
    showSlicePlane?: boolean;
    clipEnabled?: boolean;
    clipFlipped?: boolean;
    hiddenSystems?: Set<MriSystem>;
    hiddenLabelIds?: Set<number>;
    isolatedLabelId?: number | null;
    hoveredLabelId?: number | null;
    selectedLabelId?: number | null;
  }): void {
    let needSliceUpdate = false;
    let needVisUpdate = false;
    let needClipToggle = false;

    if (opts.axis !== undefined && opts.axis !== this.activeAxis) {
      this.activeAxis = opts.axis;
      needSliceUpdate = true;
    }
    if (opts.sliceIndex !== undefined && opts.sliceIndex !== this.sliceIndex) {
      this.sliceIndex = opts.sliceIndex;
      needSliceUpdate = true;
    }
    if (opts.windowWidth !== undefined && opts.windowWidth !== this.windowWidth) {
      this.windowWidth = opts.windowWidth;
      needSliceUpdate = true;
    }
    if (opts.windowLevel !== undefined && opts.windowLevel !== this.windowLevel) {
      this.windowLevel = opts.windowLevel;
      needSliceUpdate = true;
    }
    if (opts.showSlicePlane !== undefined) {
      this.showSlicePlane = opts.showSlicePlane;
      this.slicePlaneGroup.visible = this.showSlicePlane;
    }
    if (opts.clipEnabled !== undefined && opts.clipEnabled !== this.clipEnabled) {
      this.clipEnabled = opts.clipEnabled;
      needClipToggle = true;
    }
    if (opts.clipFlipped !== undefined && opts.clipFlipped !== this.clipFlipped) {
      this.clipFlipped = opts.clipFlipped;
      needSliceUpdate = true;
    }
    if (opts.hiddenSystems !== undefined) {
      this.hiddenSystems = opts.hiddenSystems;
      needVisUpdate = true;
    }
    if (opts.hiddenLabelIds !== undefined) {
      this.hiddenLabelIds = opts.hiddenLabelIds;
      needVisUpdate = true;
    }
    if (opts.isolatedLabelId !== undefined) {
      this.isolatedLabelId = opts.isolatedLabelId;
      needVisUpdate = true;
    }
    if (opts.hoveredLabelId !== undefined) {
      this.hoveredLabelId = opts.hoveredLabelId;
      needVisUpdate = true;
    }
    if (opts.selectedLabelId !== undefined) {
      this.selectedLabelId = opts.selectedLabelId;
      needVisUpdate = true;
    }

    if (needClipToggle) {
      const planes = this.clipEnabled ? [this.clipPlane] : [];
      for (const e of this.entries) {
        e.material.clippingPlanes = planes;
        e.material.needsUpdate = true;
      }
    }
    if (needVisUpdate) this.applyVisibilityAndHighlights();
    if (needSliceUpdate) this.updateSliceGeometryAndTexture();
  }

  private applyVisibilityAndHighlights(): void {
    for (const e of this.entries) {
      const id = e.meta.labelId;
      let vis = true;
      if (this.isolatedLabelId !== null) {
        vis = id === this.isolatedLabelId;
      } else if (this.hiddenLabelIds.has(id) || this.hiddenSystems.has(e.meta.system)) {
        vis = false;
      }
      e.mesh.visible = vis;

      if (id === this.selectedLabelId) {
        e.material.emissive.set('#38bdf8');
        e.material.emissiveIntensity = 0.52;
      } else if (id === this.hoveredLabelId) {
        e.material.emissive.set('#fef08a');
        e.material.emissiveIntensity = 0.36;
      } else {
        e.material.emissive.copy(e.baseEmissive);
        e.material.emissiveIntensity = e.baseEmissiveIntensity;
      }
    }
  }

  private updateSliceGeometryAndTexture(): void {
    if (!this.bundle) return;
    const [nx, ny, nz] = this.bundle.manifest.dims;
    const [sx, sy, sz] = this.bundle.manifest.spacingMm;
    const [wx, wy, wz] = this.bundle.manifest.worldSizeM;
    const vol = this.bundle.volume;
    const nxny = nx * ny;

    const maxIdx = (this.activeAxis === 'axial' ? nz : this.activeAxis === 'sagittal' ? nx : ny) - 1;
    const sIdx = Math.max(0, Math.min(maxIdx, Math.round(this.sliceIndex)));

    // Compute exact world plane coordinate & clipping plane normal
    let texW = nx;
    let texH = ny;
    let planeW = wx;
    let planeH = wz;

    if (this.activeAxis === 'axial') {
      texW = nx;
      texH = ny;
      planeW = wx;
      planeH = wz;
      const yPos = (sIdx - (nz - 1) * 0.5) * (sz / 1000.0);
      this.clipPlane.set(new THREE.Vector3(0, this.clipFlipped ? 1 : -1, 0), this.clipFlipped ? -yPos : yPos);
    } else if (this.activeAxis === 'coronal') {
      texW = nx;
      texH = nz;
      planeW = wx;
      planeH = wy;
      const zPos = -((sIdx - (ny - 1) * 0.5) * (sy / 1000.0));
      this.clipPlane.set(new THREE.Vector3(0, 0, this.clipFlipped ? 1 : -1), this.clipFlipped ? -zPos : zPos);
    } else {
      texW = ny;
      texH = nz;
      planeW = wz;
      planeH = wy;
      const xPos = (sIdx - (nx - 1) * 0.5) * (sx / 1000.0);
      this.clipPlane.set(new THREE.Vector3(this.clipFlipped ? 1 : -1, 0, 0), this.clipFlipped ? -xPos : xPos);
    }

    // Rebuild texture buffer if axis dimensions changed
    if (!this.sliceTexture || this.sliceTexW !== texW || this.sliceTexH !== texH) {
      if (this.sliceTexture) this.sliceTexture.dispose();
      this.sliceTexW = texW;
      this.sliceTexH = texH;
      this.sliceTexBuf = new Uint8Array(texW * texH * 4);
      this.sliceTexture = new THREE.DataTexture(this.sliceTexBuf, texW, texH, THREE.RGBAFormat);
      this.sliceTexture.flipY = false;
      this.sliceTexture.minFilter = THREE.LinearFilter;
      this.sliceTexture.magFilter = THREE.LinearFilter;
      this.sliceTexture.colorSpace = THREE.NoColorSpace;
      this.sliceTexture.generateMipmaps = false;

      if (this.sliceQuad) {
        this.slicePlaneGroup.remove(this.sliceQuad);
        this.sliceQuad.geometry.dispose();
        (this.sliceQuad.material as THREE.Material).dispose();
      }
      if (this.sliceBorder) {
        this.slicePlaneGroup.remove(this.sliceBorder);
        this.sliceBorder.geometry.dispose();
        (this.sliceBorder.material as THREE.Material).dispose();
      }

      const geo = new THREE.PlaneGeometry(planeW, planeH);
      const mat = new THREE.MeshBasicMaterial({
        map: this.sliceTexture,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.sliceQuad = new THREE.Mesh(geo, mat);
      this.sliceQuad.renderOrder = 1;
      this.slicePlaneGroup.add(this.sliceQuad);

      const edges = new THREE.EdgesGeometry(geo);
      this.sliceBorder = new THREE.LineSegments(
        edges,
        new THREE.LineBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.55 }),
      );
      this.sliceBorder.renderOrder = 2;
      this.slicePlaneGroup.add(this.sliceBorder);
    }

    // Position and orient quad to match exact physical coordinate space
    if (this.sliceQuad && this.sliceBorder) {
      if (this.activeAxis === 'axial') {
        const yPos = (sIdx - (nz - 1) * 0.5) * (sz / 1000.0);
        this.sliceQuad.position.set(0, yPos, 0);
        this.sliceQuad.rotation.set(-Math.PI * 0.5, 0, 0);
      } else if (this.activeAxis === 'coronal') {
        const zPos = -((sIdx - (ny - 1) * 0.5) * (sy / 1000.0));
        this.sliceQuad.position.set(0, 0, zPos);
        this.sliceQuad.rotation.set(0, 0, 0);
      } else {
        const xPos = (sIdx - (nx - 1) * 0.5) * (sx / 1000.0);
        this.sliceQuad.position.set(xPos, 0, 0);
        this.sliceQuad.rotation.set(0, Math.PI * 0.5, 0);
      }
      this.sliceBorder.position.copy(this.sliceQuad.position);
      this.sliceBorder.rotation.copy(this.sliceQuad.rotation);
    }

    // Fill RGBA slice pixels with W/L transfer & subtle air transparency
    const winLow = this.windowLevel - this.windowWidth * 0.5;
    const invWin = 255.0 / Math.max(1, this.windowWidth);
    const buf = this.sliceTexBuf;

    if (this.activeAxis === 'axial') {
      const base = sIdx * nxny;
      for (let p = 0; p < texW * texH; p++) {
        const raw = vol[base + p];
        const m = (raw - winLow) * invWin;
        const g = m <= 0 ? 0 : m >= 255 ? 255 : m | 0;
        const o = p * 4;
        buf[o] = g;
        buf[o + 1] = g;
        buf[o + 2] = g;
        buf[o + 3] = g < 10 ? 28 : 230;
      }
    } else if (this.activeAxis === 'coronal') {
      const j = sIdx;
      for (let k = 0; k < nz; k++) {
        const srcBase = k * nxny + j * nx;
        const dstBase = k * nx;
        for (let i = 0; i < nx; i++) {
          const raw = vol[srcBase + i];
          const m = (raw - winLow) * invWin;
          const g = m <= 0 ? 0 : m >= 255 ? 255 : m | 0;
          const o = (dstBase + i) * 4;
          buf[o] = g;
          buf[o + 1] = g;
          buf[o + 2] = g;
          buf[o + 3] = g < 10 ? 28 : 230;
        }
      }
    } else {
      const i = sIdx;
      for (let k = 0; k < nz; k++) {
        const zBase = k * nxny;
        const dstBase = k * ny;
        for (let j = 0; j < ny; j++) {
          const raw = vol[zBase + j * nx + i];
          const m = (raw - winLow) * invWin;
          const g = m <= 0 ? 0 : m >= 255 ? 255 : m | 0;
          const o = (dstBase + j) * 4;
          buf[o] = g;
          buf[o + 1] = g;
          buf[o + 2] = g;
          buf[o + 3] = g < 10 ? 28 : 230;
        }
      }
    }

    if (this.sliceTexture) {
      this.sliceTexture.needsUpdate = true;
    }
    this.slicePlaneGroup.visible = this.showSlicePlane;
  }

  public setCameraPreset(preset: MriCameraPreset): void {
    const target = new THREE.Vector3(0, 0, 0);
    const pos = new THREE.Vector3(0.22, 0.12, 0.28);
    if (preset === 'anterior') pos.set(0, 0.02, 0.34);
    else if (preset === 'posterior') pos.set(0, 0.02, -0.34);
    else if (preset === 'lateral') pos.set(0.34, 0.02, 0);
    else if (preset === 'medial') pos.set(-0.34, 0.02, 0);
    this.camAnim.pos.copy(pos);
    this.camAnim.look.copy(target);
    this.camAnim.active = true;
  }

  public resize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private pick(clientX: number, clientY: number): number | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const visibleMeshes = this.entries.filter((e) => e.mesh.visible).map((e) => e.mesh);
    const hits = this.raycaster.intersectObjects(visibleMeshes, false);
    if (hits.length === 0) return null;

    for (const hit of hits) {
      if (this.clipEnabled) {
        if (this.clipPlane.distanceToPoint(hit.point) < -0.0005) continue;
      }
      const lbl = hit.object.userData?.labelId;
      if (typeof lbl === 'number') return lbl;
    }
    return null;
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (e.buttons !== 0) return;
    const lbl = this.pick(e.clientX, e.clientY);
    this.callbacks.onHover(lbl, e.clientX, e.clientY);
  };

  private onPointerUp = (e: PointerEvent): void => {
    const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (dist > 5) return;
    const lbl = this.pick(e.clientX, e.clientY);
    this.callbacks.onSelect(lbl);
  };

  private onPointerLeave = (): void => {
    this.callbacks.onHover(null, 0, 0);
  };

  private startLoop(): void {
    if (this.rafId !== 0) return;
    const tick = () => {
      this.rafId = requestAnimationFrame(tick);
      if (this.camAnim.active) {
        this.camera.position.lerp(this.camAnim.pos, 0.14);
        this.controls.target.lerp(this.camAnim.look, 0.14);
        if (this.camera.position.distanceTo(this.camAnim.pos) < 0.002) {
          this.camera.position.copy(this.camAnim.pos);
          this.controls.target.copy(this.camAnim.look);
          this.camAnim.active = false;
        }
      }
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public pause(): void {
    if (this.rafId !== 0) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  public resume(): void {
    this.startLoop();
  }

  public dispose(): void {
    this.pause();
    this.resizeObserver.disconnect();
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('pointermove', this.onPointerMove);
    dom.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('pointerleave', this.onPointerLeave);
    this.clearMeshes();
    this.dracoLoader.dispose();
    this.envRT?.dispose();
    this.controls.dispose();
    this.renderer.dispose();
    dom.remove();
  }
}
