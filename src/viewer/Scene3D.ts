import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { loadRealLowerLimbAnatomy, type RealAnatomyAssembly } from '../anatomy/loadRealAnatomy.ts';
import { LodManager, type LodRegion } from '../anatomy/LodManager.ts';
import type {
  AnatomyEntry,
  LayerVisibility,
  LowerLimbManifest,
  PlaneROI,
  SliceBasis,
  SliceState,
  SlicedStructure,
} from '../anatomy/types.ts';
import { CapMeshManager } from '../slicing/CapMeshManager.ts';

export type CameraPreset =
  | 'anterior'
  | 'posterior'
  | 'lateral'
  | 'medial'
  | 'hip'
  | 'knee'
  | 'ankle'
  | 'reset';

export interface Scene3DCallbacks {
  onHover: (id: string | null, clientX: number, clientY: number) => void;
  onSelect: (id: string | null) => void;
}

/**
 * GTAOPass subclass that hides translucent/non-depth-writing helpers (plane gizmo,
 * ghost wireframes, hollow fascia sleeves, translucent muscles) during the depth/normal
 * override pass so clipped shells never cast phantom black AO across cross-sections.
 */
class ClippedGTAOPass extends GTAOPass {
  private readonly excludedObjects: THREE.Object3D[];

  constructor(
    scene: THREE.Scene,
    camera: THREE.Camera,
    width: number,
    height: number,
    excludedObjects: THREE.Object3D[],
  ) {
    super(scene, camera, width, height);
    this.excludedObjects = excludedObjects;
    this.normalMaterial.side = THREE.DoubleSide;
  }

  public override renderOverride(
    renderer: THREE.WebGLRenderer,
    overrideMaterial: THREE.MeshNormalMaterial,
    renderTarget: THREE.WebGLRenderTarget,
    clearColor?: THREE.ColorRepresentation,
    clearAlpha?: number,
  ): void {
    const saved: Array<{ obj: THREE.Object3D; vis: boolean }> = [];
    const hide = (obj: THREE.Object3D) => {
      if (obj.visible) {
        saved.push({ obj, vis: true });
        obj.visible = false;
      }
    };

    for (const ex of this.excludedObjects) hide(ex);
    this.scene.traverse((obj) => {
      if (!obj.visible || !(obj instanceof THREE.Mesh)) return;
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (mat && mat.transparent && mat.depthWrite === false) {
        hide(obj);
      }
    });

    try {
      super.renderOverride(renderer, overrideMaterial, renderTarget, clearColor, clearAlpha);
    } finally {
      for (const s of saved) s.obj.visible = s.vis;
    }
  }
}

export class Scene3D {
  public assembly: RealAnatomyAssembly | null = null;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly capManager = new CapMeshManager();
  private readonly lodManager = new LodManager();
  private readonly anatomyRoot = new THREE.Group();
  private readonly variantGroup = new THREE.Group();
  private readonly ghostGroup = new THREE.Group();
  private readonly clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0.65);
  private envRT: THREE.WebGLRenderTarget | null = null;
  private composer: EffectComposer | null = null;
  private gtaoPass: ClippedGTAOPass | null = null;
  private hdEnabled = true;
  private lodRequestToken = 0;
  private mirrored = false;

  private activeEntries: AnatomyEntry[] = [];
  private activeById = new Map<string, AnatomyEntry>();
  private suppressedIds = new Set<string>();
  private ghostMeshes: THREE.Mesh[] = [];

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };
  private rafId = 0;
  private resizeObserver: ResizeObserver;

  private camAnim = {
    targetPos: new THREE.Vector3(),
    targetLook: new THREE.Vector3(),
    active: false,
  };

  private modelCenter = new THREE.Vector3(-0.075, 0.50, 0.01);
  private sliceEnabled = true;
  private hoveredId: string | null = null;
  private selectedId: string | null = null;
  private isolatedId: string | null = null;
  private hiddenIds = new Set<string>();
  private baseEmissives = new Map<string, { color: THREE.Color; intensity: number }>();
  private callbacks: Scene3DCallbacks;

  constructor(private readonly container: HTMLElement, callbacks: Scene3DCallbacks) {
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#080c14');
    this.scene.fog = new THREE.Fog('#080c14', 2.6, 5.6);

    const w = container.clientWidth || 800;
    const h = container.clientHeight || 600;
    this.camera = new THREE.PerspectiveCamera(36, w / h, 0.02, 15);
    this.camera.position.set(-0.56, 0.84, 1.38);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);
    this.renderer.localClippingEnabled = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    container.appendChild(this.renderer.domElement);

    // Studio IBL environment for rich anatomical clearcoat / bone / wet-tissue speculars
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
      this.scene.environment = this.envRT.texture;
      this.scene.environmentIntensity = 0.52;
      pmrem.dispose();
    } catch (err) {
      console.warn('RoomEnvironment IBL init skipped:', err);
    }

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.target.copy(this.modelCenter);
    this.controls.minDistance = 0.16;
    this.controls.maxDistance = 3.2;
    this.controls.maxPolarAngle = Math.PI * 0.96;
    this.controls.update();

    this.controls.addEventListener('start', () => {
      this.camAnim.active = false;
    });

    this.setupLighting();
    this.setupFloorGrid();

    this.anatomyRoot.name = 'anatomy_root';
    this.variantGroup.name = 'variation_meshes';
    this.ghostGroup.name = 'variation_ghost_meshes';
    this.anatomyRoot.add(this.variantGroup);
    this.anatomyRoot.add(this.ghostGroup);
    this.anatomyRoot.add(this.capManager.group);
    this.anatomyRoot.add(this.capManager.planeIndicator);
    this.scene.add(this.anatomyRoot);

    this.setupPostProcessing(w, h, dpr);

    this.bindEvents();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.animate();
  }

  public async loadRealAnatomy(
    onProgress?: (loaded: number, total: number, label: string) => void,
  ): Promise<LowerLimbManifest> {
    const assembly = await loadRealLowerLimbAnatomy(onProgress);
    this.assembly = assembly;
    this.baseEmissives.clear();
    for (const entry of assembly.entries) {
      const mat = entry.mesh.material as THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
      this.baseEmissives.set(entry.meta.id, {
        color: mat.emissive ? mat.emissive.clone() : new THREE.Color(0x000000),
        intensity: mat.emissiveIntensity ?? 0,
      });
    }
    this.anatomyRoot.add(assembly.group);
    this.activeEntries = assembly.entries.slice();
    this.activeById = new Map(assembly.byId);

    // Center orbit target on real Z-Anatomy lower-limb bounds
    const b = assembly.manifest.bounds;
    this.modelCenter.set(
      (b.min[0] + b.max[0]) * 0.5 - 0.02,
      (b.min[1] + b.max[1]) * 0.49,
      (b.min[2] + b.max[2]) * 0.5,
    );
    this.controls.target.copy(this.modelCenter);
    this.camera.position.set(this.modelCenter.x - 0.50, this.modelCenter.y + 0.34, this.modelCenter.z + 1.38);
    this.controls.update();

    return assembly.manifest;
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight('#b0caf0', '#1a2333', 0.72);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight('#fff5ea', 1.75);
    key.position.set(1.2, 2.3, 1.8);
    this.scene.add(key);

    const rim = new THREE.DirectionalLight('#6cb6ff', 1.25);
    rim.position.set(-1.6, 1.4, -1.5);
    this.scene.add(rim);

    const fill = new THREE.DirectionalLight('#ffe4d4', 0.72);
    fill.position.set(-1.8, 0.7, 1.0);
    this.scene.add(fill);

    const under = new THREE.DirectionalLight('#6d8cb8', 0.45);
    under.position.set(-0.4, -0.8, 0.6);
    this.scene.add(under);
  }

  private setupFloorGrid(): void {
    const grid = new THREE.GridHelper(1.8, 18, '#1e2c44', '#111a2a');
    grid.position.set(-0.04, 0, 0.01);
    this.scene.add(grid);

    const ringGeo = new THREE.RingGeometry(0.18, 0.186, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(-0.09, 0.001, 0.02);
    this.anatomyRoot.add(ring);
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('pointerleave', this.onPointerLeave);
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.assembly) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    const hitId = this.pickStructure();
    this.renderer.domElement.style.cursor = hitId ? 'pointer' : 'grab';
    if (hitId !== this.hoveredId || hitId) {
      this.callbacks.onHover(hitId, e.clientX, e.clientY);
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.assembly) return;
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (Math.hypot(dx, dy) > 5) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.callbacks.onSelect(this.pickStructure());
  };

  private onPointerLeave = (): void => {
    this.callbacks.onHover(null, 0, 0);
  };

  private clearGhostMeshes(): void {
    for (const m of this.ghostMeshes) {
      this.ghostGroup.remove(m);
      if (Array.isArray(m.material)) {
        m.material.forEach((mat) => mat.dispose());
      } else {
        m.material.dispose();
      }
    }
    this.ghostMeshes = [];
  }

  public setVariationState(
    variantEntries: AnatomyEntry[],
    suppressedIds: Set<string>,
    ghostEntries: AnatomyEntry[],
    ghostEnabled: boolean,
  ): void {
    if (!this.assembly) return;
    this.suppressedIds = new Set(suppressedIds);

    // Detach previous variant meshes without disposing cached geometries owned by VariationManager
    while (this.variantGroup.children.length > 0) {
      this.variantGroup.remove(this.variantGroup.children[0]);
    }
    for (const ve of variantEntries) {
      if (!this.baseEmissives.has(ve.meta.id)) {
        const mat = ve.mesh.material as THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
        this.baseEmissives.set(ve.meta.id, {
          color: mat.emissive ? mat.emissive.clone() : new THREE.Color(0x000000),
          intensity: mat.emissiveIntensity ?? 0,
        });
      }
      this.variantGroup.add(ve.mesh);
    }

    // Rebuild translucent cyan wireframe ghost references for suppressed standard structures
    this.clearGhostMeshes();
    if (ghostEnabled && ghostEntries.length > 0) {
      for (const ge of ghostEntries) {
        const ghostMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color('#38bdf8'),
          wireframe: true,
          transparent: true,
          opacity: 0.28,
          depthWrite: false,
          clippingPlanes: this.assembly.clippingPlanes,
        });
        const ghostMesh = new THREE.Mesh(ge.geometry, ghostMat);
        ghostMesh.renderOrder = 10;
        ghostMesh.raycast = () => {};
        this.ghostGroup.add(ghostMesh);
        this.ghostMeshes.push(ghostMesh);
      }
    }

    // Rebuild active entry list & lookup map (excluding suppressed standard structures)
    this.activeEntries = [];
    this.activeById = new Map();
    for (const entry of this.assembly.entries) {
      if (this.suppressedIds.has(entry.meta.id)) {
        entry.mesh.visible = false;
        continue;
      }
      this.activeEntries.push(entry);
      this.activeById.set(entry.meta.id, entry);
    }
    for (const ve of variantEntries) {
      this.activeEntries.push(ve);
      this.activeById.set(ve.meta.id, ve);
    }
  }

  public setMirrored(mirrored: boolean): void {
    if (this.mirrored === mirrored) return;
    this.mirrored = mirrored;
    this.anatomyRoot.scale.set(mirrored ? -1 : 1, 1, 1);
    this.anatomyRoot.updateMatrixWorld(true);
    this.camera.position.x = -this.camera.position.x;
    this.controls.target.x = -this.controls.target.x;
    if (this.camAnim.active) {
      this.camAnim.targetPos.x = -this.camAnim.targetPos.x;
      this.camAnim.targetLook.x = -this.camAnim.targetLook.x;
    }
    this.controls.update();
  }

  public focusCamera(pos: [number, number, number], lookAt: [number, number, number]): void {
    const signX = this.mirrored ? -1 : 1;
    this.camAnim.targetPos.set(pos[0] * signX, pos[1], pos[2]);
    this.camAnim.targetLook.set(lookAt[0] * signX, lookAt[1], lookAt[2]);
    this.camAnim.active = true;
  }

  private pickStructure(): string | null {
    if (!this.assembly) return null;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    const targets: THREE.Object3D[] = [];
    for (const entry of this.activeEntries) {
      if (!entry.mesh.visible) continue;
      targets.push(entry.mesh);
    }
    if (this.sliceEnabled) {
      targets.push(...this.capManager.getPickableMeshes());
    }

    const hits = this.raycaster.intersectObjects(targets, false);
    let fallbackHollowId: string | null = null;
    for (const hit of hits) {
      const id = hit.object.userData.anatomyId as string | undefined;
      if (!id) continue;

      const isCap = hit.object.parent === this.capManager.group;
      if (this.sliceEnabled && !isCap) {
        if (this.clipPlane.distanceToPoint(hit.point) < -0.001) {
          continue;
        }
      }
      const entry = this.activeById.get(id);
      if (entry?.meta.isHollowFascia) {
        if (fallbackHollowId === null) fallbackHollowId = id;
        continue;
      }
      return id;
    }
    return fallbackHollowId;
  }

  private setupPostProcessing(w: number, h: number, dpr: number): void {
    try {
      const isWebGL2 = this.renderer.capabilities.isWebGL2;
      const rt = new THREE.WebGLRenderTarget(
        Math.max(2, Math.round(w * dpr)),
        Math.max(2, Math.round(h * dpr)),
        {
          type: THREE.HalfFloatType,
          samples: isWebGL2 ? 4 : 0,
        },
      );
      const composer = new EffectComposer(this.renderer, rt);
      composer.setPixelRatio(dpr);
      composer.setSize(w, h);

      const renderPass = new RenderPass(this.scene, this.camera);
      composer.addPass(renderPass);

      const gtaoPass = new ClippedGTAOPass(
        this.scene,
        this.camera,
        w,
        h,
        [this.capManager.planeIndicator, this.ghostGroup],
      );
      gtaoPass.output = GTAOPass.OUTPUT.Default;
      gtaoPass.blendIntensity = 0.48;
      // Tuned for 1:1 human meter scale (limb diameter ~12–18 cm)
      gtaoPass.updateGtaoMaterial({
        radius: 0.032,
        distanceExponent: 1.8,
        thickness: 0.055,
        scale: 1.12,
        samples: 12,
      });
      gtaoPass.updatePdMaterial({
        lumaPhi: 10,
        depthPhi: 2,
        normalPhi: 3,
        radius: 6,
        samples: 8,
      });
      gtaoPass.enabled = this.hdEnabled;
      composer.addPass(gtaoPass);

      const outputPass = new OutputPass();
      composer.addPass(outputPass);

      this.composer = composer;
      this.gtaoPass = gtaoPass;
    } catch (err) {
      console.warn('EffectComposer/GTAO fallback to direct rendering:', err);
      this.composer = null;
      this.gtaoPass = null;
    }
  }

  public setHdQuality(enabled: boolean): void {
    this.hdEnabled = enabled;
    if (this.gtaoPass) {
      this.gtaoPass.enabled = enabled;
    }
  }

  public applyRegionalLod(
    region: LodRegion | null,
    hdEnabled: boolean,
    onStatus?: (state: 'idle' | 'loading' | 'ready') => void,
    onApplied?: () => void,
  ): void {
    this.hdEnabled = hdEnabled;
    if (this.gtaoPass) this.gtaoPass.enabled = hdEnabled;

    if (!this.assembly) {
      onStatus?.('idle');
      return;
    }

    const token = ++this.lodRequestToken;
    if (!hdEnabled || !region) {
      const changed = this.lodManager.applyRegion(null, hdEnabled, this.assembly.byId);
      onStatus?.('idle');
      if (changed) onApplied?.();
      return;
    }

    if (this.lodManager.isLoaded(region)) {
      const changed = this.lodManager.applyRegion(region, true, this.assembly.byId);
      onStatus?.('ready');
      if (changed) onApplied?.();
      return;
    }

    onStatus?.('loading');
    this.lodManager
      .loadRegion(region)
      .then(() => {
        if (token !== this.lodRequestToken || !this.assembly) return;
        const changed = this.lodManager.applyRegion(region, this.hdEnabled, this.assembly.byId);
        onStatus?.(this.hdEnabled ? 'ready' : 'idle');
        if (changed) onApplied?.();
      })
      .catch((err) => {
        if (token !== this.lodRequestToken) return;
        console.warn(`Failed to load HD LOD pack (${region}):`, err);
        onStatus?.('idle');
      });
  }

  public applySlice(
    state: SliceState,
    basis: SliceBasis,
    slices: SlicedStructure[],
    roiBounds?: PlaneROI | null,
  ): void {
    if (!this.assembly) return;
    this.sliceEnabled = state.enabled;
    const signX = this.mirrored ? -1 : 1;
    const normal = new THREE.Vector3(
      basis.planeNormal[0] * signX,
      basis.planeNormal[1],
      basis.planeNormal[2],
    ).normalize();
    const origin = new THREE.Vector3(
      basis.origin[0] * signX,
      basis.origin[1],
      basis.origin[2],
    );
    const constant = -normal.dot(origin);
    this.clipPlane.set(normal, constant);

    const planes = this.assembly.clippingPlanes;
    planes.length = 0;
    if (state.enabled) {
      planes.push(this.clipPlane);
      if (this.gtaoPass) {
        this.gtaoPass.normalMaterial.clippingPlanes = [this.clipPlane];
      }
      this.capManager.setVisible(true);
      this.capManager.update(basis, slices, this.hoveredId, this.selectedId, this.isolatedId, roiBounds);
    } else {
      if (this.gtaoPass) {
        this.gtaoPass.normalMaterial.clippingPlanes = [];
      }
      this.capManager.setVisible(false);
      this.capManager.clearCaps();
    }
  }

  public applyVisibilityAndHighlight(
    visibility: LayerVisibility,
    hoveredId: string | null,
    selectedId: string | null,
    isolatedId: string | null,
    hiddenIds: Set<string>,
  ): void {
    if (!this.assembly) return;
    this.hoveredId = hoveredId;
    this.selectedId = selectedId;
    this.isolatedId = isolatedId;
    this.hiddenIds = hiddenIds;

    for (const entry of this.assembly.entries) {
      if (this.suppressedIds.has(entry.meta.id)) {
        entry.mesh.visible = false;
      }
    }

    for (const entry of this.activeEntries) {
      const sys = entry.meta.system;
      let visible = visibility[sys];

      if (sys === 'muscle' && visible) {
        if (entry.meta.muscleDepth === 'superficial' && !visibility.muscleSuperficial) {
          visible = false;
        }
        if (entry.meta.muscleDepth === 'deep' && !visibility.muscleDeep) {
          visible = false;
        }
      }

      if (this.hiddenIds.has(entry.meta.id)) {
        visible = false;
      }

      if (isolatedId !== null && entry.meta.id !== isolatedId) {
        visible = false;
      }

      entry.mesh.visible = visible;

      const mat = entry.mesh.material as THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
      const base = this.baseEmissives.get(entry.meta.id);
      const isHovered = entry.meta.id === hoveredId;
      const isSelected = entry.meta.id === selectedId;

      if (sys === 'muscle') {
        const translucent = visibility.muscleTranslucent && !isSelected && !isHovered;
        mat.transparent = translucent;
        mat.opacity = translucent ? 0.30 : 1.0;
        mat.depthWrite = !translucent;
      }

      if (base && mat.emissive) {
        if (isSelected) {
          mat.emissive.set('#38bdf8');
          mat.emissiveIntensity = 0.62;
        } else if (isHovered) {
          mat.emissive.set('#7dd3fc');
          mat.emissiveIntensity = 0.45;
        } else {
          mat.emissive.copy(base.color);
          mat.emissiveIntensity = base.intensity;
        }
      }
    }
  }

  public getEntries(): AnatomyEntry[] {
    return this.activeEntries;
  }

  public getBaseEntries(): AnatomyEntry[] {
    return this.assembly ? this.assembly.entries : [];
  }

  public getBaseById(): Map<string, AnatomyEntry> {
    return this.assembly ? this.assembly.byId : new Map();
  }

  public getClippingPlanes(): THREE.Plane[] {
    return this.assembly ? this.assembly.clippingPlanes : [];
  }

  public getEntry(id: string | null): AnatomyEntry | null {
    if (!id || !this.assembly) return null;
    return this.activeById.get(id) ?? this.assembly.byId.get(id) ?? null;
  }

  public setCameraPreset(preset: CameraPreset): void {
    const t = this.modelCenter.clone();
    const pos = new THREE.Vector3();

    switch (preset) {
      case 'anterior':
        pos.set(t.x, t.y + 0.04, t.z + 1.54);
        break;
      case 'posterior':
        pos.set(t.x, t.y + 0.04, t.z - 1.54);
        break;
      case 'lateral':
        pos.set(t.x - 1.54, t.y + 0.03, t.z + 0.06);
        break;
      case 'medial':
        pos.set(t.x + 1.44, t.y + 0.03, t.z + 0.12);
        break;
      case 'hip':
        t.set(-0.082, 0.852, -0.012);
        pos.set(-0.36, 0.94, 0.34);
        break;
      case 'knee':
        t.set(-0.078, 0.432, -0.025);
        pos.set(-0.32, 0.49, 0.28);
        break;
      case 'ankle':
        t.set(-0.080, 0.062, -0.025);
        pos.set(-0.28, 0.14, 0.24);
        break;
      case 'reset':
      default:
        pos.set(t.x - 0.50, t.y + 0.34, t.z + 1.38);
        break;
    }

    if (this.mirrored) {
      t.x = -t.x;
      pos.x = -pos.x;
    }

    this.camAnim.targetPos.copy(pos);
    this.camAnim.targetLook.copy(t);
    this.camAnim.active = true;
  }

  private handleResize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w < 2 || h < 2) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(w, h);
    }
  }

  private animate = (): void => {
    this.rafId = requestAnimationFrame(this.animate);
    if (this.container.clientWidth < 2 || this.container.clientHeight < 2) return;

    if (this.camAnim.active) {
      this.camera.position.lerp(this.camAnim.targetPos, 0.11);
      this.controls.target.lerp(this.camAnim.targetLook, 0.11);
      if (
        this.camera.position.distanceTo(this.camAnim.targetPos) < 0.004 &&
        this.controls.target.distanceTo(this.camAnim.targetLook) < 0.004
      ) {
        this.camAnim.active = false;
      }
    }

    this.controls.update();
    if (this.composer && this.hdEnabled) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  };

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('pointermove', this.onPointerMove);
    dom.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('pointerleave', this.onPointerLeave);
    this.clearGhostMeshes();
    while (this.variantGroup.children.length > 0) {
      this.variantGroup.remove(this.variantGroup.children[0]);
    }
    this.controls.dispose();
    this.capManager.dispose();
    this.lodManager.dispose();
    this.gtaoPass?.dispose();
    this.composer?.dispose();
    this.envRT?.dispose();
    this.assembly?.dispose();
    this.renderer.dispose();
    if (dom.parentElement) dom.parentElement.removeChild(dom);
  }
}
