import { COMPARTMENT_META } from '../anatomy/compartments.ts';
import type {
  AnatomySystem,
  AtlasModule,
  ModalitySettings,
  PlaneROI,
  SliceBasis,
  SlicedStructure,
  Tool2DMode,
  Vec2,
} from '../anatomy/types.ts';
import { pointInSlicedStructure } from '../slicing/CrossSectionEngine.ts';
import { layoutBilateralLabels, type LabelItem } from './LabelLayout.ts';
import {
  computeMRIFovRect,
  renderCTBase,
  renderMRIBase,
  renderUSBase,
  type FovRect,
} from './RadiologyRenderer.ts';
import { RadiologyWebGLRenderer } from './RadiologyWebGL.ts';

export interface CrossSection2DCallbacks {
  onHover: (id: string | null, clientX: number, clientY: number) => void;
  onSelect: (id: string | null) => void;
  onSliceStep?: (delta: number) => void;
}

const DRAW_ORDER: AnatomySystem[] = ['skin', 'muscle', 'tendon', 'ligament', 'bone', 'vein', 'artery', 'nerve'];
const PICK_ORDER: AnatomySystem[] = ['nerve', 'artery', 'vein', 'bone', 'tendon', 'ligament', 'muscle'];

interface ViewTransform {
  cx: number;
  cy: number;
  midU: number;
  midV: number;
  scale: number;
  width: number;
  height: number;
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ctx.measureText(`${text.slice(0, mid)}…`).width <= maxW) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo <= 1 ? '…' : `${text.slice(0, lo)}…`;
}

export class CrossSection2D {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly resizeObserver: ResizeObserver;
  private readonly webglRad = new RadiologyWebGLRenderer();
  private callbacks: CrossSection2DCallbacks;

  private basis: SliceBasis | null = null;
  private visibleSlices: SlicedStructure[] = [];
  private allSlices: SlicedStructure[] = [];
  private skinEnvelope: Vec2[] = [];
  private ghostSlices: SlicedStructure[] = [];
  private hoveredId: string | null = null;
  private selectedId: string | null = null;
  private showLabels = true;
  private showSkinEnvelope = true;
  private toolMode: Tool2DMode = 'slice';
  private isFocusMode = false;
  private sliceProgress = 0.35; // 0=superior/pelvis, 1=inferior/foot
  private headerTitle = '';
  private headerSub = '';
  private roiBounds: PlaneROI | null = null;
  private moduleMode: AtlasModule = 'lower_limb';
  private mirrored = false;
  private renderedLabels: LabelItem[] = [];

  private modalitySettings: ModalitySettings = {
    modality: 'mri',
    overlayOpacity: 0.42,
    overlayStyle: 'compartment',
    labelLang: 'en',
    hiddenCompartments: [],
    ctWindow: 'soft',
    mriSequence: 't1',
    usAngleDeg: 90,
    usDoppler: false,
  };

  // Interactive 2D zoom, pan, swipe stack scrub & multi-touch pinch
  private zoom = 1.0;
  private panX = 0;
  private panY = 0;
  private dragging = false;
  private dragMoved = false;
  private lastDragPos = { x: 0, y: 0 };
  private scrubAccum = 0;
  private sliceCount = 2770;
  private lastMoveTime = 0;
  private swipeVelocity = 0; // px/ms EMA
  private lastSlicesPerPx = 1;
  private inertiaVelocity = 0; // slices/ms
  private inertiaAccum = 0;
  private inertiaRaf = 0;
  private inertiaLastTime = 0;
  private wasCoasting = false;
  private wheelAccum = 0;
  private lastWheelTime = 0;
  private activePointers = new Map<number, { x: number; y: number }>();
  private lastPinchDist = 0;
  private lastPinchCenter = { x: 0, y: 0 };

  private transform: ViewTransform = { cx: 0, cy: 0, midU: 0, midV: 0, scale: 1, width: 1, height: 1 };

  constructor(private readonly container: HTMLElement, callbacks: CrossSection2DCallbacks) {
    this.callbacks = callbacks;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'cross-section-canvas';
    container.appendChild(this.canvas);
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize 2D canvas context');
    this.ctx = ctx;

    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointercancel', this.onPointerUp);
    this.canvas.addEventListener('pointerleave', this.onPointerLeave);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.canvas.addEventListener('dblclick', this.onDoubleClick);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
  }

  public setShowLabels(show: boolean): void {
    this.showLabels = show;
    this.render();
  }

  public setShowSkinEnvelope(show: boolean): void {
    this.showSkinEnvelope = show;
    this.render();
  }

  public setToolMode(mode: Tool2DMode): void {
    this.toolMode = mode;
    this.canvas.style.cursor = mode === 'pan' ? 'grab' : 'crosshair';
  }

  public setFocusMode(focus: boolean): void {
    if (this.isFocusMode === focus) return;
    this.isFocusMode = focus;
    this.render();
  }

  public setMirrored(mirrored: boolean): void {
    if (this.mirrored === mirrored) return;
    this.mirrored = mirrored;
    this.render();
  }

  public setSliceProgress(t: number): void {
    this.sliceProgress = Math.max(0, Math.min(1, t));
  }

  public setSliceCount(count: number): void {
    this.sliceCount = Math.max(1, Math.round(count));
    this.stopInertia();
  }

  public stopInertia(): void {
    if (this.inertiaRaf !== 0) {
      cancelAnimationFrame(this.inertiaRaf);
      this.inertiaRaf = 0;
    }
    this.inertiaVelocity = 0;
    this.inertiaAccum = 0;
  }

  private startInertia(initialSlicesPerMs: number): void {
    this.stopInertia();
    if (!this.callbacks.onSliceStep || Math.abs(initialSlicesPerMs) < 0.015) return;
    this.inertiaVelocity = initialSlicesPerMs;
    this.inertiaAccum = 0;
    this.inertiaLastTime = performance.now();

    const tick = (now: number): void => {
      const dt = Math.max(1, Math.min(50, now - this.inertiaLastTime));
      this.inertiaLastTime = now;
      this.inertiaAccum += this.inertiaVelocity * dt;
      if (Math.abs(this.inertiaAccum) >= 1) {
        const steps = Math.trunc(this.inertiaAccum);
        this.inertiaAccum -= steps;
        this.callbacks.onSliceStep?.(steps);
      }
      this.inertiaVelocity *= Math.exp(-dt / 195);
      if (Math.abs(this.inertiaVelocity) < 0.015) {
        this.stopInertia();
        return;
      }
      this.inertiaRaf = requestAnimationFrame(tick);
    };
    this.inertiaRaf = requestAnimationFrame(tick);
  }

  public setHeaderInfo(title: string, subtitle: string): void {
    this.headerTitle = title;
    this.headerSub = subtitle;
  }

  public setROI(roi: PlaneROI | null, moduleMode: AtlasModule): void {
    const changed =
      this.moduleMode !== moduleMode ||
      this.roiBounds?.minU !== roi?.minU ||
      this.roiBounds?.maxU !== roi?.maxU ||
      this.roiBounds?.minV !== roi?.minV ||
      this.roiBounds?.maxV !== roi?.maxV;
    this.roiBounds = roi ? { ...roi } : null;
    this.moduleMode = moduleMode;
    if (changed) {
      this.stopInertia();
      this.zoom = 1.0;
      this.panX = 0;
      this.panY = 0;
    }
  }

  public setModalitySettings(settings: ModalitySettings): void {
    this.modalitySettings = {
      ...settings,
      hiddenCompartments: [...settings.hiddenCompartments],
    };
    this.render();
  }

  public resetView(): void {
    this.zoom = 1.0;
    this.panX = 0;
    this.panY = 0;
    this.render();
  }

  public update(
    basis: SliceBasis,
    visibleSlices: SlicedStructure[],
    allSlices: SlicedStructure[],
    skinEnvelope: Vec2[],
    hoveredId: string | null,
    selectedId: string | null,
    ghostSlices: SlicedStructure[] = [],
  ): void {
    const axisChanged = this.basis?.axis !== basis.axis;
    this.basis = basis;
    this.visibleSlices = visibleSlices;
    this.allSlices = allSlices;
    this.skinEnvelope = skinEnvelope;
    this.ghostSlices = ghostSlices;
    this.hoveredId = hoveredId;
    this.selectedId = selectedId;
    if (axisChanged) {
      this.zoom = 1.0;
      this.panX = 0;
      this.panY = 0;
    }
    this.render();
  }

  public setHighlight(hoveredId: string | null, selectedId: string | null): void {
    if (this.hoveredId === hoveredId && this.selectedId === selectedId) return;
    this.hoveredId = hoveredId;
    this.selectedId = selectedId;
    this.render();
  }

  private resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const w = this.container.clientWidth || 320;
    const h = this.container.clientHeight || 320;
    this.canvas.width = Math.max(1, Math.round(w * dpr));
    this.canvas.height = Math.max(1, Math.round(h * dpr));
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.render();
  }

  private toScreen = (u: number, v: number): { x: number; y: number } => {
    const t = this.transform;
    const dir = this.mirrored ? -1 : 1;
    return {
      x: t.cx + (u - t.midU) * t.scale * dir,
      y: t.cy - (v - t.midV) * t.scale,
    };
  };

  private toPlane(x: number, y: number): { u: number; v: number } {
    const t = this.transform;
    const dir = this.mirrored ? -1 : 1;
    return {
      u: t.midU + ((x - t.cx) / t.scale) * dir,
      v: t.midV - (y - t.cy) / t.scale,
    };
  }

  private pickAt(clientX: number, clientY: number): string | null {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    // 1. Check interactive bilateral label hitboxes first
    if (this.showLabels) {
      for (const lbl of this.renderedLabels) {
        const hb = lbl.hitBox;
        if (x >= hb.x && x <= hb.x + hb.w && y >= hb.y && y <= hb.y + hb.h) {
          return lbl.id;
        }
      }
    }

    // 2. Direct polygon picking in clinical priority order (skip hollow fascia interiors!)
    const { u, v } = this.toPlane(x, y);
    const pickPool = this.modalitySettings.modality === 'atlas' ? this.visibleSlices : this.allSlices;
    for (const sys of PICK_ORDER) {
      for (const s of pickPool) {
        if (s.entry.meta.system !== sys) continue;
        const isHollow = sys === 'ligament' && s.entry.meta.isHollowFascia === true;
        if (isHollow) continue;
        if (pointInSlicedStructure(u, v, s)) {
          return s.entry.meta.id;
        }
      }
    }

    // 3. Forgiving 8px snap radius for tiny neurovascular structures (nerve / artery / vein)
    let bestId: string | null = null;
    let bestDist = 8.5;
    for (const s of pickPool) {
      const sys = s.entry.meta.system;
      if (sys !== 'nerve' && sys !== 'artery' && sys !== 'vein') continue;
      const pt = this.toScreen(s.centroid.u, s.centroid.v);
      const d = Math.hypot(x - pt.x, y - pt.y);
      if (d < bestDist) {
        bestDist = d;
        bestId = s.entry.meta.id;
      }
    }
    if (bestId) return bestId;

    // 4. Boundary-proximity picking (<= 6px) for hollow fascia/sheath rings themselves
    let bestFasciaId: string | null = null;
    let bestFasciaDist = 6.0;
    for (const s of pickPool) {
      const isHollow =
        s.entry.meta.system === 'ligament' && s.entry.meta.isHollowFascia === true;
      if (!isHollow) continue;
      for (const loop of s.loops) {
        const pts = loop.points;
        const n = pts.length;
        for (let i = 0, j = n - 1; i < n; j = i++) {
          const a = this.toScreen(pts[j].u, pts[j].v);
          const b = this.toScreen(pts[i].u, pts[i].v);
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const lenSq = dx * dx + dy * dy;
          let t = 0;
          if (lenSq > 1e-6) {
            t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / lenSq));
          }
          const d = Math.hypot(x - (a.x + dx * t), y - (a.y + dy * t));
          if (d < bestFasciaDist) {
            bestFasciaDist = d;
            bestFasciaId = s.entry.meta.id;
          }
        }
      }
    }
    return bestFasciaId;
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (this.inertiaRaf !== 0) {
      this.stopInertia();
      this.wasCoasting = true;
    }
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointer capture support
    }

    if (this.activePointers.size === 2) {
      const pts = Array.from(this.activePointers.values());
      this.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      this.lastPinchCenter = { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 };
      this.dragging = true;
      this.dragMoved = true;
      this.scrubAccum = 0;
      this.swipeVelocity = 0;
      return;
    }

    if (this.activePointers.size === 1) {
      this.dragging = true;
      this.dragMoved = false;
      this.scrubAccum = 0;
      this.swipeVelocity = 0;
      this.lastMoveTime = performance.now();
      this.lastDragPos = { x: e.clientX, y: e.clientY };
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.activePointers.has(e.pointerId)) {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // 2-finger pinch-to-zoom & pan on mobile/trackpad touch
    if (this.activePointers.size === 2) {
      const pts = Array.from(this.activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const center = { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 };
      if (this.lastPinchDist > 8 && dist > 8) {
        const scaleRatio = dist / this.lastPinchDist;
        this.zoom = Math.max(0.75, Math.min(16.0, this.zoom * scaleRatio));
        this.panX += center.x - this.lastPinchCenter.x;
        this.panY += center.y - this.lastPinchCenter.y;
        this.render();
      }
      this.lastPinchDist = dist;
      this.lastPinchCenter = center;
      this.dragMoved = true;
      return;
    }

    if (this.dragging) {
      const dx = e.clientX - this.lastDragPos.x;
      const dy = e.clientY - this.lastDragPos.y;
      const moved = Math.hypot(dx, dy);

      if (this.toolMode === 'pan' || this.zoom > 1.03) {
        if (moved > 2) {
          this.dragMoved = true;
          this.panX += dx;
          this.panY += dy;
          this.lastDragPos = { x: e.clientX, y: e.clientY };
          this.canvas.style.cursor = 'grabbing';
          this.render();
          return;
        }
      } else if (this.toolMode === 'slice' && this.callbacks.onSliceStep) {
        const primaryDelta = Math.abs(dy) >= Math.abs(dx) ? dy : dx;
        if (Math.abs(primaryDelta) > 0.5 || this.dragMoved) {
          const now = performance.now();
          const dt = Math.max(4, Math.min(80, now - this.lastMoveTime));
          const instVel = primaryDelta / dt; // px/ms
          this.swipeVelocity = this.swipeVelocity * 0.52 + instVel * 0.48;
          this.lastMoveTime = now;

          const stackScale = Math.max(1, this.sliceCount / 260);
          const speedPxPerSec = Math.abs(this.swipeVelocity) * 1000;
          const accel =
            speedPxPerSec <= 90
              ? 0.35
              : speedPxPerSec <= 700
                ? 0.35 + ((speedPxPerSec - 90) / 610) * 1.95
                : Math.min(3.8, 2.3 + ((speedPxPerSec - 700) / 900) * 1.5);
          const touchBoost = e.pointerType === 'touch' ? 1.5 : 1.15;
          const slicesPerPx = (stackScale / 5.2) * accel * touchBoost;
          this.lastSlicesPerPx = slicesPerPx;

          this.scrubAccum += primaryDelta * slicesPerPx;
          if (Math.abs(this.scrubAccum) >= 1) {
            this.dragMoved = true;
            const steps = Math.trunc(this.scrubAccum);
            this.scrubAccum -= steps;
            this.callbacks.onSliceStep(steps);
          }
          this.lastDragPos = { x: e.clientX, y: e.clientY };
          this.canvas.style.cursor = Math.abs(dy) >= Math.abs(dx) ? 'ns-resize' : 'ew-resize';
          return;
        }
      }

      if (e.pointerType === 'touch') return;
    }

    if (e.pointerType === 'touch') return;
    const id = this.pickAt(e.clientX, e.clientY);
    this.canvas.style.cursor = id
      ? 'pointer'
      : this.toolMode === 'pan' || this.zoom > 1.03
        ? 'grab'
        : 'crosshair';
    this.callbacks.onHover(id, e.clientX, e.clientY);
  };

  private onPointerUp = (e: PointerEvent): void => {
    const wasDrag = this.dragMoved;
    this.activePointers.delete(e.pointerId);
    try {
      if (this.canvas.hasPointerCapture(e.pointerId)) {
        this.canvas.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors for uncaptured pointers
    }

    if (this.activePointers.size < 2) {
      this.lastPinchDist = 0;
    }

    if (this.activePointers.size === 1) {
      const [rem] = this.activePointers.values();
      this.lastDragPos = { x: rem.x, y: rem.y };
      return;
    }

    this.dragging = false;
    this.dragMoved = false;
    this.scrubAccum = 0;

    if (
      wasDrag &&
      e.type !== 'pointercancel' &&
      this.toolMode === 'slice' &&
      this.zoom <= 1.03 &&
      this.callbacks.onSliceStep &&
      Math.abs(this.swipeVelocity) > 0.32 &&
      performance.now() - this.lastMoveTime < 90
    ) {
      this.startInertia(this.swipeVelocity * this.lastSlicesPerPx * 0.85);
    }

    if (this.wasCoasting) {
      this.wasCoasting = false;
      return;
    }
    if (wasDrag || e.type === 'pointercancel') return;
    const id = this.pickAt(e.clientX, e.clientY);
    this.callbacks.onSelect(id);
  };

  private onPointerLeave = (e: PointerEvent): void => {
    if (this.activePointers.has(e.pointerId)) return;
    if (e.pointerType === 'touch') return;
    this.dragging = false;
    this.callbacks.onHover(null, 0, 0);
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.stopInertia();
    const wantZoom = this.toolMode === 'pan' || e.ctrlKey || e.metaKey || e.shiftKey;
    if (!wantZoom && this.callbacks.onSliceStep) {
      const modeMult = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1;
      const normDelta = e.deltaY * modeMult;
      const now = performance.now();
      if (now - this.lastWheelTime > 240) this.wheelAccum = 0;
      this.lastWheelTime = now;

      const baseNotch = Math.max(1, Math.round(this.sliceCount / 300));
      const mult = e.altKey ? 5 : 1;
      const rawSteps = (normDelta / 100) * baseNotch * mult;

      if (Math.abs(normDelta) >= 40) {
        const minSteps = baseNotch * mult;
        const steps = Math.sign(normDelta) * Math.max(minSteps, Math.round(Math.abs(rawSteps)));
        this.wheelAccum = 0;
        this.callbacks.onSliceStep(steps);
      } else {
        this.wheelAccum += rawSteps;
        if (Math.abs(this.wheelAccum) >= 1) {
          const steps = Math.trunc(this.wheelAccum);
          this.wheelAccum -= steps;
          this.callbacks.onSliceStep(steps);
        }
      }
      return;
    }

    const factor = e.deltaY < 0 ? 1.16 : 0.86;
    this.zoom = Math.max(0.75, Math.min(16.0, this.zoom * factor));
    if (this.zoom <= 1.0) {
      this.panX *= 0.6;
      this.panY *= 0.6;
    }
    this.render();
  };

  private onDoubleClick = (): void => {
    this.resetView();
  };

  private computeTransform(width: number, height: number): ViewTransform {
    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;

    if (this.roiBounds) {
      minU = this.roiBounds.minU;
      maxU = this.roiBounds.maxU;
      minV = this.roiBounds.minV;
      maxV = this.roiBounds.maxV;
    } else if (this.skinEnvelope.length >= 3) {
      for (const p of this.skinEnvelope) {
        if (p.u < minU) minU = p.u;
        if (p.u > maxU) maxU = p.u;
        if (p.v < minV) minV = p.v;
        if (p.v > maxV) maxV = p.v;
      }
    } else {
      for (const s of this.allSlices) {
        if (s.minU < minU) minU = s.minU;
        if (s.maxU > maxU) maxU = s.maxU;
        if (s.minV < minV) minV = s.minV;
        if (s.maxV > maxV) maxV = s.maxV;
      }
    }

    if (!Number.isFinite(minU)) {
      minU = -0.15;
      maxU = 0.05;
      minV = -0.10;
      maxV = 0.10;
    }

    const dataW = Math.max(0.05, maxU - minU);
    const dataH = Math.max(0.05, maxV - minV);

    const padX = this.showLabels
      ? this.isFocusMode
        ? Math.min(250, Math.max(190, width * 0.24))
        : Math.min(224, Math.max(124, width * 0.24))
      : 36;
    const padY = 66;
    const availW = Math.max(90, width - padX * 2);
    const availH = Math.max(90, height - padY * 2);
    const baseScale = Math.min(availW / dataW, availH / dataH);

    return {
      cx: width * 0.5 + this.panX,
      cy: height * 0.5 + 8 + this.panY,
      midU: (minU + maxU) * 0.5,
      midV: (minV + maxV) * 0.5,
      scale: baseScale * this.zoom,
      width,
      height,
    };
  }

  public render(): void {
    const ctx = this.ctx;
    const width = this.container.clientWidth || 320;
    const height = this.container.clientHeight || 320;
    const {
      modality,
      overlayOpacity,
      overlayStyle,
      hiddenCompartments,
      ctWindow,
      mriSequence,
      usAngleDeg,
      usDoppler,
    } = this.modalitySettings;

    if (!this.basis) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);
      this.renderedLabels = [];
      return;
    }

    this.transform = this.computeTransform(width, height);
    const radTf = {
      toScreen: this.toScreen,
      scale: this.transform.scale,
      width,
      height,
    };
    const fovRect = computeMRIFovRect(radTf, this.skinEnvelope, this.allSlices, this.roiBounds);
    const hiddenSet = new Set(hiddenCompartments);

    if (modality === 'atlas') {
      const bgGrad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.48,
        20,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.72,
      );
      bgGrad.addColorStop(0, '#0f1728');
      bgGrad.addColorStop(1, '#05080f');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      this.drawGrid(ctx);

      if (this.allSlices.length === 0) {
        this.drawEmptyMessage(ctx, width, height);
        this.drawHeader(ctx);
        this.drawCompass(ctx, fovRect);
        this.renderedLabels = [];
        return;
      }

      ctx.save();
      if (this.roiBounds) {
        ctx.beginPath();
        ctx.rect(fovRect.left, fovRect.top, fovRect.width, fovRect.height);
        ctx.clip();
      }

      if (this.showSkinEnvelope && this.skinEnvelope.length >= 3) {
        this.drawAtlasSkinEnvelope(ctx);
      }

      for (const sys of DRAW_ORDER) {
        if (sys === 'skin') continue;
        for (const s of this.visibleSlices) {
          if (s.entry.meta.system !== sys) continue;
          if (hiddenSet.has(s.entry.meta.compartmentId)) continue;
          this.drawStructure(ctx, s, 1.0, overlayStyle);
        }
      }
      ctx.restore();
    } else {
      ctx.save();
      if (this.roiBounds && modality !== 'mri') {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, width, height);
        ctx.beginPath();
        ctx.rect(fovRect.left, fovRect.top, fovRect.width, fovRect.height);
        ctx.clip();
      }
      const renderedGL =
        this.webglRad.supported &&
        this.webglRad.render({
          targetCtx: ctx,
          tf: radTf,
          basis: this.basis,
          skinEnvelope: this.skinEnvelope,
          allSlices: this.allSlices,
          modality,
          ctWindow,
          mriSequence,
          usAngleDeg,
          usDoppler,
          fovRect,
          midU: this.transform.midU,
          midV: this.transform.midV,
          cx: this.transform.cx,
          cy: this.transform.cy,
          mirrored: this.mirrored,
        });
      if (!renderedGL) {
        if (modality === 'ct') {
          renderCTBase(
            ctx,
            radTf,
            this.skinEnvelope,
            this.allSlices,
            ctWindow,
            this.basis.axis,
            this.basis.position,
            this.mirrored,
          );
        } else if (modality === 'mri') {
          renderMRIBase(
            ctx,
            radTf,
            this.skinEnvelope,
            this.allSlices,
            mriSequence,
            this.basis.axis,
            this.basis.position,
            fovRect,
            this.mirrored,
          );
        } else {
          renderUSBase(
            ctx,
            radTf,
            this.skinEnvelope,
            this.allSlices,
            usAngleDeg,
            usDoppler,
            this.basis.axis,
            this.basis.position,
            this.mirrored,
          );
        }
      }
      ctx.restore();

      // Colored compartment or system overlay respecting layer & compartment toggles
      if (overlayOpacity > 0.01) {
        ctx.save();
        if (modality === 'mri' || this.roiBounds) {
          ctx.beginPath();
          ctx.rect(fovRect.left, fovRect.top, fovRect.width, fovRect.height);
          ctx.clip();
        }
        for (const sys of DRAW_ORDER) {
          if (sys === 'skin') continue;
          for (const s of this.visibleSlices) {
            if (s.entry.meta.system !== sys) continue;
            if (hiddenSet.has(s.entry.meta.compartmentId)) continue;
            const isActive =
              s.entry.meta.id === this.hoveredId || s.entry.meta.id === this.selectedId;
            if (isActive) continue; // Draw active on top cleanly
            this.drawStructure(ctx, s, overlayOpacity, overlayStyle);
          }
        }
        ctx.restore();
      }

      // Always highlight hovered/selected structure crisply on top even at 0% overlay
      ctx.save();
      if (modality === 'mri' || this.roiBounds) {
        ctx.beginPath();
        ctx.rect(fovRect.left, fovRect.top, fovRect.width, fovRect.height);
        ctx.clip();
      }
      for (const s of this.allSlices) {
        if (s.entry.meta.id === this.hoveredId || s.entry.meta.id === this.selectedId) {
          this.drawStructure(ctx, s, 0.88, overlayStyle);
        }
      }
      ctx.restore();
    }

    if (this.ghostSlices.length > 0) {
      this.drawGhostContours(ctx, fovRect);
    }

    if (this.showLabels && this.allSlices.length > 0) {
      this.drawImiosLabels(ctx, fovRect);
    } else {
      this.renderedLabels = [];
    }

    this.drawHeader(ctx);
    this.drawCompass(ctx, fovRect);
    this.drawScaleBar(ctx, fovRect);
    this.drawMiniMap(ctx);

    if (Math.abs(this.zoom - 1.0) > 0.05) {
      ctx.save();
      ctx.font = '600 10px Pretendard, Inter, system-ui, sans-serif';
      ctx.fillStyle = 'rgba(186, 230, 253, 0.85)';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillText(`${this.zoom.toFixed(1)}× · 더블클릭 1×`, width - 12, 10);
      ctx.restore();
    }
  }

  private drawHeader(ctx: CanvasRenderingContext2D): void {
    if (!this.headerTitle) return;
    const cx = this.transform.width * 0.5;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = '700 13px Pretendard Variable, Pretendard, Inter, system-ui, sans-serif';
    ctx.fillStyle = '#f1f5f9';
    ctx.fillText(this.headerTitle, cx, 10);
    if (this.headerSub) {
      ctx.font = '500 11px Pretendard Variable, Pretendard, Inter, system-ui, sans-serif';
      ctx.fillStyle = 'rgba(168, 184, 208, 0.85)';
      ctx.fillText(this.headerSub, cx, 27);
    }
    ctx.restore();
  }

  private drawEmptyMessage(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    ctx.fillStyle = '#64748b';
    ctx.font = '500 13px Pretendard, Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('이 위치에 교차하는 해부 구조물이 없습니다.', width * 0.5, height * 0.5);
  }

  private drawAtlasSkinEnvelope(ctx: CanvasRenderingContext2D): void {
    const poly = this.skinEnvelope;
    if (poly.length < 3) return;
    ctx.save();
    ctx.beginPath();
    const p0 = this.toScreen(poly[0].u, poly[0].v);
    ctx.moveTo(p0.x, p0.y);
    for (let i = 1; i < poly.length; i++) {
      const pi = this.toScreen(poly[i].u, poly[i].v);
      ctx.lineTo(pi.x, pi.y);
    }
    ctx.closePath();

    ctx.fillStyle = 'rgba(54, 62, 78, 0.34)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(130, 168, 218, 0.62)';
    ctx.lineWidth = 1.75;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(218, 198, 152, 0.14)';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.restore();
  }

  private drawGrid(ctx: CanvasRenderingContext2D): void {
    const t = this.transform;
    const stepMeters =
      t.scale > 12000
        ? 0.001
        : t.scale > 5500
          ? 0.002
          : t.scale > 2200
            ? 0.005
            : t.scale > 1100
              ? 0.01
              : t.scale > 500
                ? 0.02
                : 0.05;
    const stepPx = stepMeters * t.scale;
    if (stepPx < 10) return;

    const pA = this.toPlane(0, t.height);
    const pB = this.toPlane(t.width, 0);
    const minU = Math.min(pA.u, pB.u);
    const maxU = Math.max(pA.u, pB.u);
    const minV = Math.min(pA.v, pB.v);
    const maxV = Math.max(pA.v, pB.v);

    const startU = Math.floor(minU / stepMeters) * stepMeters;
    const startV = Math.floor(minV / stepMeters) * stepMeters;

    ctx.save();
    ctx.strokeStyle = 'rgba(100, 140, 195, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let u = startU; u <= maxU; u += stepMeters) {
      const { x } = this.toScreen(u, 0);
      ctx.moveTo(x, 0);
      ctx.lineTo(x, t.height);
    }
    for (let v = startV; v <= maxV; v += stepMeters) {
      const { y } = this.toScreen(0, v);
      ctx.moveTo(0, y);
      ctx.lineTo(t.width, y);
    }
    ctx.stroke();

    const origin = this.toScreen(t.midU, t.midV);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.12)';
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.moveTo(origin.x, 42);
    ctx.lineTo(origin.x, t.height - 28);
    ctx.moveTo(22, origin.y);
    ctx.lineTo(t.width - 22, origin.y);
    ctx.stroke();
    ctx.restore();
  }

  private drawStructure(
    ctx: CanvasRenderingContext2D,
    s: SlicedStructure,
    alphaScale: number,
    overlayStyle: 'compartment' | 'system',
  ): void {
    const meta = s.entry.meta;
    const isHovered = meta.id === this.hoveredId;
    const isSelected = meta.id === this.selectedId;
    const isActive = isHovered || isSelected;
    const isOverlay = this.modalitySettings.modality !== 'atlas';
    const isCompartment = overlayStyle === 'compartment';

    ctx.save();
    ctx.globalAlpha = isActive ? Math.max(0.84, alphaScale) : alphaScale;

    ctx.beginPath();
    for (const loop of s.loops) {
      const pts = loop.points;
      if (pts.length < 3) continue;
      const p0 = this.toScreen(pts[0].u, pts[0].v);
      ctx.moveTo(p0.x, p0.y);
      for (let i = 1; i < pts.length; i++) {
        const pi = this.toScreen(pts[i].u, pts[i].v);
        ctx.lineTo(pi.x, pi.y);
      }
      ctx.closePath();
    }

    if (meta.system === 'bone') {
      if (isOverlay && isCompartment) {
        ctx.fillStyle = isActive ? 'rgba(226, 232, 240, 0.45)' : 'rgba(226, 232, 240, 0.14)';
        ctx.fill('evenodd');
        ctx.strokeStyle = isActive ? '#38bdf8' : 'rgba(241, 245, 249, 0.72)';
        ctx.lineWidth = isActive ? 2.4 : 1.15;
        ctx.stroke();
      } else {
        ctx.fillStyle = meta.sectionColor;
        ctx.fill('evenodd');
        if (!isOverlay && meta.sectionInnerColor && s.outerArea > 3.5e-5) {
          ctx.save();
          ctx.clip('evenodd');
          const c = this.toScreen(s.centroid.u, s.centroid.v);
          const radiusPx = Math.sqrt(s.outerArea / Math.PI) * this.transform.scale;
          const grad = ctx.createRadialGradient(c.x, c.y, radiusPx * 0.08, c.x, c.y, radiusPx * 0.92);
          grad.addColorStop(0, 'rgba(128, 90, 74, 0.64)');
          grad.addColorStop(0.55, 'rgba(156, 114, 96, 0.34)');
          grad.addColorStop(0.79, 'rgba(243, 234, 213, 0.0)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, this.transform.width, this.transform.height);
          ctx.restore();
        }
        ctx.strokeStyle = isActive ? '#38bdf8' : 'rgba(255, 249, 230, 0.88)';
        ctx.lineWidth = isActive ? 2.4 : 1.25;
        ctx.stroke();
      }
    } else if (meta.system === 'tendon') {
      const compMeta = COMPARTMENT_META.tendon;
      ctx.fillStyle = isCompartment ? compMeta.fillColor : meta.sectionColor;
      ctx.fill('evenodd');
      ctx.strokeStyle = isActive
        ? '#ffffff'
        : isCompartment
          ? compMeta.borderColor
          : 'rgba(153, 246, 228, 0.85)';
      ctx.lineWidth = isActive ? 2.4 : 1.15;
      ctx.stroke();
    } else if (meta.system === 'ligament') {
      const compMeta = COMPARTMENT_META[meta.compartmentId];
      const isHollow = meta.isHollowFascia === true;
      if (isHollow) {
        // Stroke-only hollow fascia/sheath membrane so underlying muscles remain crystal clear
        ctx.strokeStyle = isActive
          ? '#38bdf8'
          : isCompartment
            ? compMeta.borderColor
            : 'rgba(183, 215, 234, 0.72)';
        ctx.lineWidth = isActive ? 2.6 : 1.35;
        ctx.stroke();
      } else {
        ctx.fillStyle = isCompartment ? compMeta.fillColor : 'rgba(168, 206, 228, 0.38)';
        ctx.fill('evenodd');
        ctx.strokeStyle = isActive
          ? '#38bdf8'
          : isCompartment
            ? compMeta.borderColor
            : 'rgba(183, 215, 234, 0.78)';
        ctx.lineWidth = isActive ? 2.2 : 1.05;
        ctx.stroke();
      }
    } else if (meta.system === 'muscle') {
      const compMeta = COMPARTMENT_META[meta.compartmentId];
      ctx.fillStyle = isCompartment ? meta.compartmentColor : meta.sectionColor;
      ctx.fill('evenodd');
      ctx.strokeStyle = isActive
        ? '#ffffff'
        : isCompartment
          ? compMeta.borderColor
          : 'rgba(240, 175, 178, 0.55)';
      ctx.lineWidth = isActive ? 2.4 : isCompartment ? 1.05 : 0.95;
      ctx.stroke();
    } else if (meta.system === 'artery') {
      ctx.fillStyle = isCompartment ? '#e63946' : meta.sectionColor;
      ctx.fill('evenodd');
      if (!isOverlay && s.outerArea > 1.2e-5) {
        const c = this.toScreen(s.centroid.u, s.centroid.v);
        const r = Math.max(1.2, Math.sqrt(s.outerArea / Math.PI) * this.transform.scale * 0.48);
        ctx.save();
        ctx.fillStyle = 'rgba(120, 12, 24, 0.7)';
        ctx.beginPath();
        ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.strokeStyle = isActive ? '#ffffff' : '#ff9aa2';
      ctx.lineWidth = isActive ? 2.6 : 1.35;
      ctx.stroke();
    } else if (meta.system === 'vein') {
      ctx.fillStyle = isCompartment ? '#2d7ef7' : meta.sectionColor;
      ctx.fill('evenodd');
      if (!isOverlay && s.outerArea > 1.2e-5) {
        const c = this.toScreen(s.centroid.u, s.centroid.v);
        const r = Math.max(1.2, Math.sqrt(s.outerArea / Math.PI) * this.transform.scale * 0.50);
        ctx.save();
        ctx.fillStyle = 'rgba(12, 42, 102, 0.7)';
        ctx.beginPath();
        ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.strokeStyle = isActive ? '#ffffff' : '#94c0ff';
      ctx.lineWidth = isActive ? 2.5 : 1.2;
      ctx.stroke();
    } else if (meta.system === 'nerve') {
      ctx.fillStyle = isCompartment ? '#f2d024' : meta.sectionColor;
      ctx.fill('evenodd');
      ctx.strokeStyle = isActive ? '#ffffff' : '#4a3504';
      ctx.lineWidth = isActive ? 2.6 : 1.25;
      ctx.stroke();
    }

    if (isActive) {
      ctx.globalAlpha = 1;
      ctx.shadowColor = isCompartment ? meta.leaderColor : '#38bdf8';
      ctx.shadowBlur = 11;
      ctx.strokeStyle = isSelected ? '#ffffff' : '#bae6fd';
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawGhostContours(ctx: CanvasRenderingContext2D, fovRect: FovRect): void {
    ctx.save();
    if (this.modalitySettings.modality === 'mri' || this.roiBounds) {
      ctx.beginPath();
      ctx.rect(fovRect.left, fovRect.top, fovRect.width, fovRect.height);
      ctx.clip();
    }

    for (const s of this.ghostSlices) {
      ctx.beginPath();
      for (const loop of s.loops) {
        const pts = loop.points;
        if (pts.length < 3) continue;
        const p0 = this.toScreen(pts[0].u, pts[0].v);
        ctx.moveTo(p0.x, p0.y);
        for (let i = 1; i < pts.length; i++) {
          const pi = this.toScreen(pts[i].u, pts[i].v);
          ctx.lineTo(pi.x, pi.y);
        }
        ctx.closePath();
      }

      ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
      ctx.fill('evenodd');

      // Dark halo for legibility over bright CT/T1 backgrounds
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.78)';
      ctx.lineWidth = 3.2;
      ctx.stroke();

      // Crisp cyan dashed reference outline showing Standard anatomy position
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();
  }

  private drawImiosLabels(ctx: CanvasRenderingContext2D, fovRect: FovRect): void {
    const t = this.transform;
    const { labelLang, overlayStyle, hiddenCompartments, modality } = this.modalitySettings;
    const hiddenSet = new Set(hiddenCompartments);

    const pool = (modality === 'atlas' ? this.visibleSlices : this.allSlices).filter(
      (s) =>
        s.entry.meta.system === 'bone' ||
        s.entry.meta.id === this.selectedId ||
        s.entry.meta.id === this.hoveredId ||
        !hiddenSet.has(s.entry.meta.compartmentId),
    );

    const items = layoutBilateralLabels({
      slices: pool,
      toScreen: this.toScreen,
      canvasW: t.width,
      canvasH: t.height,
      fovRect,
      selectedId: this.selectedId,
      hoveredId: this.hoveredId,
      labelLang,
      overlayStyle,
      isFocusMode: this.isFocusMode,
      roiBounds: this.roiBounds,
      mirrored: this.mirrored,
    });
    this.renderedLabels = items;

    const hasActive = this.hoveredId !== null || this.selectedId !== null;

    // Pass 1: Non-active items first, Pass 2: active item crisply on top
    const ordered = items.slice().sort((a, b) => Number(a.isActive) - Number(b.isActive));

    for (const it of ordered) {
      ctx.save();
      const dim = hasActive && !it.isActive;
      ctx.globalAlpha = dim ? 0.36 : 1.0;

      // 1. Diagonal leader line + horizontal bracket stub in exact compartment/system color
      ctx.strokeStyle = it.isActive ? '#ffffff' : it.color;
      ctx.lineWidth = it.isActive ? 2.2 : 1.35;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(it.anchorX, it.anchorY);
      ctx.lineTo(it.elbowX, it.labelY);
      ctx.lineTo(it.bracketX, it.labelY);
      ctx.stroke();

      // 2. Signature IMAIOS vertical T-bracket tick
      ctx.strokeStyle = it.color;
      ctx.lineWidth = it.isActive ? 2.4 : 1.55;
      ctx.beginPath();
      ctx.moveTo(it.bracketX, it.labelY - 6.5);
      ctx.lineTo(it.bracketX, it.labelY + 6.5);
      ctx.stroke();

      // 3. Target dot at guaranteed interior anchor
      ctx.fillStyle = it.color;
      ctx.beginPath();
      ctx.arc(it.anchorX, it.anchorY, it.isActive ? 4.0 : 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = it.isActive ? '#ffffff' : '#000000';
      ctx.lineWidth = it.isActive ? 1.4 : 0.9;
      ctx.stroke();

      // 4. Subtle rounded highlight pill behind active label
      if (it.isActive) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
        ctx.strokeStyle = it.color;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.roundRect(it.hitBox.x, it.hitBox.y + 1, it.hitBox.w - 10, it.hitBox.h - 2, 4);
        ctx.fill();
        ctx.stroke();
      }

      // 5. Crisp colored typography
      const fontSize = this.isFocusMode || t.width >= 760 ? 11.5 : 10.5;
      ctx.textAlign = it.side === 'left' ? 'left' : 'right';
      ctx.textBaseline = 'middle';
      ctx.font = `${it.isActive ? '700' : '600'} ${fontSize}px Pretendard Variable, Pretendard, Inter, system-ui, sans-serif`;
      ctx.fillStyle = it.isActive ? '#ffffff' : it.color;

      if (it.subText) {
        ctx.fillText(fitText(ctx, it.text, it.colW), it.labelX, it.labelY - 4.5);
        ctx.font = `500 ${Math.max(8.5, fontSize - 2)}px Pretendard, Inter, system-ui, sans-serif`;
        ctx.fillStyle = it.isActive ? 'rgba(226, 232, 240, 0.95)' : 'rgba(203, 213, 225, 0.78)';
        ctx.fillText(fitText(ctx, it.subText, it.colW), it.labelX, it.labelY + 6.5);
      } else {
        ctx.fillText(fitText(ctx, it.text, it.colW), it.labelX, it.labelY + 0.5);
      }

      ctx.restore();
    }
  }

  private drawCompass(ctx: CanvasRenderingContext2D, fovRect: FovRect): void {
    if (!this.basis) return;
    const L = this.basis.labels;
    const cx = (fovRect.left + fovRect.right) * 0.5;
    const cy = (fovRect.top + fovRect.bottom) * 0.5;

    ctx.save();
    ctx.font = '700 10px Pretendard, Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const drawBadge = (x: number, y: number, code: string) => {
      const badgeW = Math.max(18, code.length * 6.5 + 8);
      ctx.fillStyle = 'rgba(10, 14, 22, 0.78)';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x - badgeW * 0.5, y - 8, badgeW, 16, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#93c5fd';
      ctx.fillText(code, x, y + 0.5);
    };

    const leftCode = this.mirrored ? L.rightCode : L.leftCode;
    const rightCode = this.mirrored ? L.leftCode : L.rightCode;

    drawBadge(cx, Math.max(50, fovRect.top + 10), L.topCode);
    drawBadge(cx, Math.min(this.transform.height - 20, fovRect.bottom - 10), L.bottomCode);
    drawBadge(fovRect.left + 12, cy, leftCode);
    drawBadge(fovRect.right - 12, cy, rightCode);
    ctx.restore();
  }

  private drawScaleBar(ctx: CanvasRenderingContext2D, fovRect: FovRect): void {
    const t = this.transform;
    const barMeters =
      t.scale > 12000
        ? 0.002
        : t.scale > 6000
          ? 0.005
          : t.scale > 2800
            ? 0.01
            : t.scale > 1400
              ? 0.02
              : t.scale > 650
                ? 0.05
                : 0.10;
    const barPx = barMeters * t.scale;
    const x0 = Math.max(12, fovRect.right - barPx - 10);
    const y0 = Math.min(t.height - 14, fovRect.bottom - 8);

    ctx.save();
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.65)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x0, y0 - 3);
    ctx.lineTo(x0, y0);
    ctx.lineTo(x0 + barPx, y0);
    ctx.lineTo(x0 + barPx, y0 - 3);
    ctx.stroke();

    ctx.font = '500 9px ui-monospace, monospace';
    ctx.fillStyle = 'rgba(203, 213, 225, 0.80)';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    const label = barMeters < 0.01 ? `${Math.round(barMeters * 1000)}mm` : `${Math.round(barMeters * 100)}cm`;
    ctx.fillText(label, x0 + barPx, y0 - 4);
    ctx.restore();
  }

  /** Compact limb orientation mini-map tucked cleanly at bottom-right corner */
  private drawMiniMap(ctx: CanvasRenderingContext2D): void {
    if (!this.basis) return;
    const { width, height } = this.transform;
    const boxW = 34;
    const boxH = 54;
    const x0 = width - boxW - 10;
    const y0 = height - boxH - 8;

    ctx.save();
    ctx.fillStyle = 'rgba(10, 14, 22, 0.72)';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x0, y0, boxW, boxH, 6);
    ctx.fill();
    ctx.stroke();

    // Minimal stylized silhouette (hip / knee / ankle vs full lower limb)
    const cx = x0 + boxW * 0.5;
    const mx = (dx: number) => cx + (this.mirrored ? -dx : dx);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.58)';
    ctx.lineWidth = 2.0;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    if (this.moduleMode === 'ankle') {
      // Distal tibia -> ankle joint -> heel & forefoot profile
      ctx.moveTo(mx(-2), y0 + 8);
      ctx.lineTo(mx(-2), y0 + 34);
      ctx.quadraticCurveTo(mx(-10), y0 + 40, mx(-7), y0 + 45);
      ctx.lineTo(mx(10), y0 + 45);
      ctx.quadraticCurveTo(mx(8), y0 + 37, mx(2), y0 + 32);
    } else if (this.moduleMode === 'knee') {
      // Distal femur -> patella -> proximal tibia/fibula (lateral view)
      ctx.moveTo(mx(-1), y0 + 8);
      ctx.lineTo(mx(-1), y0 + 25);
      ctx.lineTo(mx(-3), y0 + 46);
      ctx.moveTo(mx(-6), y0 + 29);
      ctx.lineTo(mx(-7), y0 + 44);
      ctx.moveTo(mx(5), y0 + 23);
      ctx.quadraticCurveTo(mx(7), y0 + 26, mx(5), y0 + 29);
    } else if (this.moduleMode === 'hip') {
      // Iliac crest -> acetabulum -> femoral head/neck/shaft
      ctx.moveTo(mx(10), y0 + 10);
      ctx.quadraticCurveTo(mx(2), y0 + 16, mx(-2), y0 + 24);
      ctx.quadraticCurveTo(mx(2), y0 + 30, mx(8), y0 + 33);
      ctx.moveTo(mx(-2), y0 + 25);
      ctx.lineTo(mx(-9), y0 + 30);
      ctx.lineTo(mx(-8), y0 + 46);
    } else {
      // Pelvis arc
      ctx.moveTo(mx(-8), y0 + 10);
      ctx.quadraticCurveTo(mx(0), y0 + 16, mx(8), y0 + 10);
      // Thigh -> knee -> calf -> ankle -> foot
      ctx.moveTo(mx(-5), y0 + 13);
      ctx.lineTo(mx(-4), y0 + 28);
      ctx.lineTo(mx(-3), y0 + 44);
      ctx.lineTo(mx(5), y0 + 47);
    }
    ctx.stroke();

    // Active slice plane indicator
    const isObl = this.basis.isOblique;
    ctx.strokeStyle = isObl ? '#2dd4bf' : '#38bdf8';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    const hp = this.mirrored ? 1 - this.sliceProgress : this.sliceProgress;
    if (isObl && this.basis.miniMapAngleDeg !== undefined) {
      const rawRad = (this.basis.miniMapAngleDeg * Math.PI) / 180;
      const rad = this.mirrored ? -rawRad : rawRad;
      const midX = x0 + boxW * 0.5;
      const midY = y0 + boxH * 0.5;
      const nx = -Math.sin(rad);
      const ny = Math.cos(rad);
      const offset = (this.sliceProgress - 0.5) * 18;
      const px = midX + nx * offset;
      const py = midY + ny * offset;
      const halfLen = this.basis.axis === 'oblique_sagittal' ? 16 : 13;
      const dx = Math.cos(rad) * halfLen;
      const dy = Math.sin(rad) * halfLen;
      ctx.setLineDash([3, 2]);
      ctx.moveTo(px - dx, py - dy);
      ctx.lineTo(px + dx, py + dy);
    } else if (this.basis.axis === 'axial') {
      const sy = y0 + 8 + this.sliceProgress * (boxH - 16);
      ctx.moveTo(x0 + 5, sy);
      ctx.lineTo(x0 + boxW - 5, sy);
    } else if (this.basis.axis === 'sagittal') {
      const sx = x0 + 6 + hp * (boxW - 12);
      ctx.moveTo(sx, y0 + 6);
      ctx.lineTo(sx, y0 + boxH - 6);
    } else if (this.moduleMode === 'ankle' || this.moduleMode === 'knee') {
      // Coronal ankle/knee plane slides posterior -> anterior across side-view joint
      const sx = x0 + 6 + hp * (boxW - 12);
      ctx.setLineDash([2, 2]);
      ctx.moveTo(sx, y0 + 6);
      ctx.lineTo(sx, y0 + boxH - 6);
    } else {
      ctx.setLineDash([2, 2]);
      const sy = y0 + 8 + (1 - this.sliceProgress) * (boxH - 16);
      ctx.moveTo(x0 + 6, sy);
      ctx.lineTo(x0 + boxW - 6, sy);
    }
    ctx.stroke();
    ctx.restore();
  }

  public dispose(): void {
    this.stopInertia();
    this.resizeObserver.disconnect();
    this.webglRad.dispose();
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onPointerUp);
    this.canvas.removeEventListener('pointerleave', this.onPointerLeave);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('dblclick', this.onDoubleClick);
    if (this.canvas.parentElement) this.canvas.parentElement.removeChild(this.canvas);
  }
}
