import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { loadRealLowerLimbAnatomy, type RealAnatomyAssembly } from '../anatomy/loadRealAnatomy.ts';
import type {
  AnatomyEntry,
  LayerVisibility,
  LowerLimbManifest,
  SliceBasis,
  SliceState,
  SlicedStructure,
} from '../anatomy/types.ts';
import { CapMeshManager } from '../slicing/CapMeshManager.ts';

export type CameraPreset = 'anterior' | 'posterior' | 'lateral' | 'medial' | 'reset';

export interface Scene3DCallbacks {
  onHover: (id: string | null, clientX: number, clientY: number) => void;
  onSelect: (id: string | null) => void;
}

export class Scene3D {
  public assembly: RealAnatomyAssembly | null = null;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly capManager = new CapMeshManager();
  private readonly clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0.65);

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
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.localClippingEnabled = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    container.appendChild(this.renderer.domElement);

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

    this.scene.add(this.capManager.group);
    this.scene.add(this.capManager.planeIndicator);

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
    this.scene.add(assembly.group);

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
    this.scene.add(ring);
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

  private pickStructure(): string | null {
    if (!this.assembly) return null;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    const targets: THREE.Object3D[] = [];
    for (const entry of this.assembly.entries) {
      if (!entry.mesh.visible) continue;
      targets.push(entry.mesh);
    }
    if (this.sliceEnabled) {
      targets.push(...this.capManager.getPickableMeshes());
    }

    const hits = this.raycaster.intersectObjects(targets, false);
    for (const hit of hits) {
      const id = hit.object.userData.anatomyId as string | undefined;
      if (!id) continue;

      const isCap = hit.object.parent === this.capManager.group;
      if (this.sliceEnabled && !isCap) {
        if (this.clipPlane.distanceToPoint(hit.point) < -0.001) {
          continue;
        }
      }
      return id;
    }
    return null;
  }

  public applySlice(
    state: SliceState,
    basis: SliceBasis,
    slices: SlicedStructure[],
  ): void {
    if (!this.assembly) return;
    this.sliceEnabled = state.enabled;
    const normal = new THREE.Vector3(...basis.planeNormal).normalize();
    const constant = -normal.dot(new THREE.Vector3(...basis.origin));
    this.clipPlane.set(normal, constant);

    const planes = this.assembly.clippingPlanes;
    planes.length = 0;
    if (state.enabled) {
      planes.push(this.clipPlane);
      this.capManager.setVisible(true);
      this.capManager.update(basis, slices, this.hoveredId, this.selectedId, this.isolatedId);
    } else {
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
    return this.assembly ? this.assembly.entries : [];
  }

  public getEntry(id: string | null): AnatomyEntry | null {
    if (!id || !this.assembly) return null;
    return this.assembly.byId.get(id) ?? null;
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
      case 'reset':
      default:
        pos.set(t.x - 0.50, t.y + 0.34, t.z + 1.38);
        break;
    }

    this.camAnim.targetPos.copy(pos);
    this.camAnim.targetLook.copy(t);
    this.camAnim.active = true;
  }

  private handleResize(): void {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private animate = (): void => {
    this.rafId = requestAnimationFrame(this.animate);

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
    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('pointermove', this.onPointerMove);
    dom.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('pointerleave', this.onPointerLeave);
    this.controls.dispose();
    this.capManager.dispose();
    this.assembly?.dispose();
    this.renderer.dispose();
    if (dom.parentElement) dom.parentElement.removeChild(dom);
  }
}
