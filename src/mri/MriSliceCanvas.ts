import type {
  LoadedMriBundle,
  MriAxis,
  MriOverlayMode,
  MriSystem,
  MriToolMode,
} from './types.ts';

export interface MriSliceCanvasCallbacks {
  onHover: (labelId: number | null, clientX: number, clientY: number) => void;
  onSelect: (labelId: number | null) => void;
  onSliceStep: (delta: number) => void;
}

function hexToRgb(hex: string): [number, number, number] {
  const s = hex.replace('#', '');
  return [
    parseInt(s.slice(0, 2), 16) || 200,
    parseInt(s.slice(2, 4), 16) || 200,
    parseInt(s.slice(4, 6), 16) || 200,
  ];
}

export function getAxisSliceCount(bundle: LoadedMriBundle, axis: MriAxis): number {
  const [nx, ny, nz] = bundle.manifest.dims;
  if (axis === 'axial') return nz;
  if (axis === 'sagittal') return nx;
  return ny;
}

export function getAxisSliceDims(
  bundle: LoadedMriBundle,
  axis: MriAxis,
): { w: number; h: number; aspectMm: number; spacingUMm: number; spacingVMm: number; spacingDepthMm: number } {
  const [nx, ny, nz] = bundle.manifest.dims;
  const [sx, sy, sz] = bundle.manifest.spacingMm;
  if (axis === 'axial') {
    return { w: nx, h: ny, aspectMm: (nx * sx) / (ny * sy), spacingUMm: sx, spacingVMm: sy, spacingDepthMm: sz };
  }
  if (axis === 'coronal') {
    return { w: nx, h: nz, aspectMm: (nx * sx) / (nz * sz), spacingUMm: sx, spacingVMm: sz, spacingDepthMm: sy };
  }
  return { w: ny, h: nz, aspectMm: (ny * sy) / (nz * sz), spacingUMm: sy, spacingVMm: sz, spacingDepthMm: sx };
}

export class MriSliceCanvas {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly offscreen: HTMLCanvasElement;
  private readonly offCtx: CanvasRenderingContext2D;
  private readonly resizeObserver: ResizeObserver;
  private readonly callbacks: MriSliceCanvasCallbacks;

  private bundle: LoadedMriBundle | null = null;
  private axis: MriAxis = 'axial';
  private sliceIndex = 60;
  private allSliceIndices: Record<MriAxis, number> = { axial: 60, sagittal: 128, coronal: 128 };
  private windowWidth = 220;
  private windowLevel = 120;
  private overlayMode: MriOverlayMode = 'both';
  private overlayOpacity = 0.42;
  private showCrosshair = true;
  private toolMode: MriToolMode = 'slice';

  private hiddenSystems = new Set<MriSystem>();
  private hiddenLabelIds = new Set<number>();
  private isolatedLabelId: number | null = null;
  private hoveredLabelId: number | null = null;
  private selectedLabelId: number | null = null;

  private colorLutR = new Uint8Array(256);
  private colorLutG = new Uint8Array(256);
  private colorLutB = new Uint8Array(256);
  private labelSystemLut: Array<MriSystem | null> = new Array(256).fill(null);

  // Offscreen image buffer & slice label buffer for O(1) hover picking
  private offW = 0;
  private offH = 0;
  private imgData: ImageData | null = null;
  private sliceLabels = new Uint8Array(0);

  // View transform in CSS px
  private viewW = 1;
  private viewH = 1;
  private drawRect = { x: 0, y: 0, w: 1, h: 1 };
  private zoom = 1;
  private panX = 0;
  private panY = 0;

  // Pointer interaction
  private dragging = false;
  private dragMoved = false;
  private lastPt = { x: 0, y: 0 };
  private scrubAccum = 0;

  constructor(private readonly container: HTMLElement, callbacks: MriSliceCanvasCallbacks) {
    this.callbacks = callbacks;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'mri-slice-canvas';
    container.appendChild(this.canvas);
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('2D Canvas context unavailable');
    this.ctx = ctx;

    this.offscreen = document.createElement('canvas');
    const offCtx = this.offscreen.getContext('2d');
    if (!offCtx) throw new Error('Offscreen 2D Canvas context unavailable');
    this.offCtx = offCtx;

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

  public setBundle(bundle: LoadedMriBundle): void {
    this.bundle = bundle;
    this.colorLutR.fill(0);
    this.colorLutG.fill(0);
    this.colorLutB.fill(0);
    this.labelSystemLut.fill(null);

    for (const s of bundle.manifest.structures) {
      if (s.labelId > 0 && s.labelId < 256) {
        const [r, g, b] = hexToRgb(s.color);
        this.colorLutR[s.labelId] = r;
        this.colorLutG[s.labelId] = g;
        this.colorLutB[s.labelId] = b;
        this.labelSystemLut[s.labelId] = s.system;
      }
    }
    this.resetView();
    this.render();
  }

  public setState(opts: {
    axis?: MriAxis;
    sliceIndex?: number;
    allSliceIndices?: Record<MriAxis, number>;
    windowWidth?: number;
    windowLevel?: number;
    overlayMode?: MriOverlayMode;
    overlayOpacity?: number;
    showCrosshair?: boolean;
    toolMode?: MriToolMode;
    hiddenSystems?: Set<MriSystem>;
    hiddenLabelIds?: Set<number>;
    isolatedLabelId?: number | null;
    hoveredLabelId?: number | null;
    selectedLabelId?: number | null;
  }): void {
    if (opts.axis !== undefined) {
      if (opts.axis !== this.axis) {
        this.resetView();
      }
      this.axis = opts.axis;
    }
    if (opts.sliceIndex !== undefined) this.sliceIndex = opts.sliceIndex;
    if (opts.allSliceIndices !== undefined) this.allSliceIndices = { ...opts.allSliceIndices };
    if (opts.windowWidth !== undefined) this.windowWidth = opts.windowWidth;
    if (opts.windowLevel !== undefined) this.windowLevel = opts.windowLevel;
    if (opts.overlayMode !== undefined) this.overlayMode = opts.overlayMode;
    if (opts.overlayOpacity !== undefined) this.overlayOpacity = opts.overlayOpacity;
    if (opts.showCrosshair !== undefined) this.showCrosshair = opts.showCrosshair;
    if (opts.toolMode !== undefined) {
      this.toolMode = opts.toolMode;
      this.canvas.style.cursor = this.toolMode === 'pan' ? 'grab' : 'crosshair';
    }
    if (opts.hiddenSystems !== undefined) this.hiddenSystems = opts.hiddenSystems;
    if (opts.hiddenLabelIds !== undefined) this.hiddenLabelIds = opts.hiddenLabelIds;
    if (opts.isolatedLabelId !== undefined) this.isolatedLabelId = opts.isolatedLabelId;
    if (opts.hoveredLabelId !== undefined) this.hoveredLabelId = opts.hoveredLabelId;
    if (opts.selectedLabelId !== undefined) this.selectedLabelId = opts.selectedLabelId;
    this.render();
  }

  public resetView(): void {
    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
  }

  public resize(): void {
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.viewW = w;
    this.viewH = h;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.render();
  }

  private isLabelVisible(lbl: number): boolean {
    if (lbl === 0) return false;
    if (this.isolatedLabelId !== null) return lbl === this.isolatedLabelId;
    if (this.hiddenLabelIds.has(lbl)) return false;
    const sys = this.labelSystemLut[lbl];
    if (sys && this.hiddenSystems.has(sys)) return false;
    return true;
  }

  public render(): void {
    const ctx = this.ctx;
    ctx.fillStyle = '#04070d';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    if (!this.bundle) return;
    const [nx, ny, nz] = this.bundle.manifest.dims;
    const { w, h, aspectMm, spacingUMm, spacingDepthMm } = getAxisSliceDims(this.bundle, this.axis);
    const maxSlice = getAxisSliceCount(this.bundle, this.axis) - 1;
    const sIdx = Math.max(0, Math.min(maxSlice, Math.round(this.sliceIndex)));

    if (this.offW !== w || this.offH !== h || !this.imgData) {
      this.offW = w;
      this.offH = h;
      this.offscreen.width = w;
      this.offscreen.height = h;
      this.imgData = this.offCtx.createImageData(w, h);
      this.sliceLabels = new Uint8Array(w * h);
    }

    const vol = this.bundle.volume;
    const lblVol = this.bundle.labels;
    const out = this.imgData.data;
    const sLbl = this.sliceLabels;
    const nxny = nx * ny;

    // Window/level lookup table
    const winLow = this.windowLevel - this.windowWidth * 0.5;
    const invWin = 255.0 / Math.max(1, this.windowWidth);
    const grayLut = new Uint8Array(256);
    for (let v = 0; v < 256; v++) {
      const mapped = (v - winLow) * invWin;
      grayLut[v] = mapped <= 0 ? 0 : mapped >= 255 ? 255 : mapped | 0;
    }

    // Extract slice labels & raw gray into buffer first (so contours are clean 1px checks)
    const sliceGray = new Uint8Array(w * h);
    if (this.axis === 'axial') {
      const base = sIdx * nxny;
      for (let p = 0; p < w * h; p++) {
        sliceGray[p] = vol[base + p];
        sLbl[p] = lblVol[base + p];
      }
    } else if (this.axis === 'coronal') {
      const j = sIdx;
      for (let row = 0; row < h; row++) {
        const k = nz - 1 - row;
        const srcRowBase = k * nxny + j * nx;
        const dstRowBase = row * w;
        for (let i = 0; i < w; i++) {
          sliceGray[dstRowBase + i] = vol[srcRowBase + i];
          sLbl[dstRowBase + i] = lblVol[srcRowBase + i];
        }
      }
    } else {
      // sagittal: x = j (A->P), y = nz - 1 - k (S->I)
      const i = sIdx;
      for (let row = 0; row < h; row++) {
        const k = nz - 1 - row;
        const dstRowBase = row * w;
        const zBase = k * nxny;
        for (let j = 0; j < w; j++) {
          const idx = zBase + j * nx + i;
          sliceGray[dstRowBase + j] = vol[idx];
          sLbl[dstRowBase + j] = lblVol[idx];
        }
      }
    }

    const mode = this.overlayMode;
    const doFill = mode === 'fill' || mode === 'both';
    const doContour = mode === 'contour' || mode === 'both';
    const alpha = Math.max(0, Math.min(1, this.overlayOpacity));
    const invAlpha = 1 - alpha;
    const hovId = this.hoveredLabelId;
    const selId = this.selectedLabelId;

    for (let y = 0; y < h; y++) {
      const rowBase = y * w;
      for (let x = 0; x < w; x++) {
        const p = rowBase + x;
        const g = grayLut[sliceGray[p]];
        let r = g;
        let gr = g;
        let b = g;

        const lbl = sLbl[p];
        if (lbl > 0 && mode !== 'off' && this.isLabelVisible(lbl)) {
          const isHov = lbl === hovId;
          const isSel = lbl === selId;
          let isEdge = false;
          if (doContour || isHov || isSel) {
            const left = x > 0 ? sLbl[p - 1] : 0;
            const right = x + 1 < w ? sLbl[p + 1] : 0;
            const up = y > 0 ? sLbl[p - w] : 0;
            const down = y + 1 < h ? sLbl[p + w] : 0;
            isEdge = left !== lbl || right !== lbl || up !== lbl || down !== lbl;
          }

          const lr = this.colorLutR[lbl];
          const lg = this.colorLutG[lbl];
          const lb = this.colorLutB[lbl];

          if (isEdge && (isSel || isHov)) {
            r = isSel ? 56 : 255;
            gr = isSel ? 230 : 255;
            b = isSel ? 255 : 190;
          } else if (isEdge && doContour) {
            const ca = isSel || isHov ? 1.0 : Math.min(1, alpha * 1.65 + 0.25);
            const ica = 1 - ca;
            r = (g * ica + lr * ca) | 0;
            gr = (g * ica + lg * ca) | 0;
            b = (g * ica + lb * ca) | 0;
          } else if (doFill || isHov || isSel) {
            const fa = isSel ? Math.max(alpha, 0.52) : isHov ? Math.max(alpha, 0.45) : alpha;
            const ifa = isSel || isHov ? 1 - fa : invAlpha;
            r = (g * ifa + lr * fa) | 0;
            gr = (g * ifa + lg * fa) | 0;
            b = (g * ifa + lb * fa) | 0;
          }
        }

        const o = p * 4;
        out[o] = r;
        out[o + 1] = gr;
        out[o + 2] = b;
        out[o + 3] = 255;
      }
    }

    this.offCtx.putImageData(this.imgData, 0, 0);

    // Compute aspect-correct physical draw rectangle
    const padX = 28;
    const padY = 44;
    const availW = Math.max(40, this.viewW - padX * 2);
    const availH = Math.max(40, this.viewH - padY * 2);
    let drawW = availW;
    let drawH = drawW / aspectMm;
    if (drawH > availH) {
      drawH = availH;
      drawW = drawH * aspectMm;
    }
    drawW *= this.zoom;
    drawH *= this.zoom;

    const dx = (this.viewW - drawW) * 0.5 + this.panX;
    const dy = (this.viewH - drawH) * 0.5 + this.panY;
    this.drawRect = { x: dx, y: dy, w: drawW, h: drawH };

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.offscreen, dx, dy, drawW, drawH);

    // Subtle MRI FOV border
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(dx, dy, drawW, drawH);

    // Synchronized crosshair
    if (this.showCrosshair) {
      const [ci, cj, ck] = [this.allSliceIndices.sagittal, this.allSliceIndices.coronal, this.allSliceIndices.axial];
      let cxNorm = 0.5;
      let cyNorm = 0.5;
      if (this.axis === 'axial') {
        cxNorm = ci / Math.max(1, nx - 1);
        cyNorm = cj / Math.max(1, ny - 1);
      } else if (this.axis === 'coronal') {
        cxNorm = ci / Math.max(1, nx - 1);
        cyNorm = (nz - 1 - ck) / Math.max(1, nz - 1);
      } else {
        cxNorm = cj / Math.max(1, ny - 1);
        cyNorm = (nz - 1 - ck) / Math.max(1, nz - 1);
      }
      const cx = dx + cxNorm * drawW;
      const cy = dy + cyNorm * drawH;
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.38)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(dx, cy);
      ctx.lineTo(dx + drawW, cy);
      ctx.moveTo(cx, dy);
      ctx.lineTo(cx, dy + drawH);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();

    // Orientation labels (radiological convention: patient's Right on screen Left)
    ctx.fillStyle = 'rgba(186, 230, 253, 0.85)';
    ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const orient =
      this.axis === 'axial'
        ? { top: 'A', bottom: 'P', left: 'R', right: 'L' }
        : this.axis === 'coronal'
          ? { top: 'S', bottom: 'I', left: 'R', right: 'L' }
          : { top: 'S', bottom: 'I', left: 'A', right: 'P' };
    ctx.fillText(orient.top, this.viewW * 0.5, 22);
    ctx.fillText(orient.bottom, this.viewW * 0.5, this.viewH - 18);
    ctx.fillText(orient.left, 14, this.viewH * 0.5);
    ctx.fillText(orient.right, this.viewW - 14, this.viewH * 0.5);

    // Top-left HUD telemetry
    const posMm = (sIdx * spacingDepthMm).toFixed(1);
    const axisName = this.axis === 'axial' ? 'AXIAL' : this.axis === 'sagittal' ? 'SAGITTAL' : 'CORONAL';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(203, 213, 225, 0.88)';
    ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(`${axisName}  ${sIdx + 1}/${maxSlice + 1}  (${posMm} mm)`, 12, 10);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.78)';
    ctx.font = '500 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(`W:${Math.round(this.windowWidth)}  L:${Math.round(this.windowLevel)}  |  ${spacingUMm.toFixed(2)} mm/px  |  ${this.zoom.toFixed(2)}×`, 12, 24);

    // Physical 20 mm scale bar (bottom-right)
    const barMm = 20;
    const pxPerMm = drawW / (w * spacingUMm);
    const barPx = barMm * pxPerMm;
    if (barPx >= 24 && barPx <= 180) {
      const bx2 = this.viewW - 16;
      const bx1 = bx2 - barPx;
      const by = this.viewH - 18;
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(bx1, by - 4);
      ctx.lineTo(bx1, by);
      ctx.lineTo(bx2, by);
      ctx.lineTo(bx2, by - 4);
      ctx.stroke();
      ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(`${barMm} mm`, (bx1 + bx2) * 0.5, by - 4);
    }
  }

  private pickLabelAtClient(clientX: number, clientY: number): number | null {
    if (!this.bundle || this.offW === 0 || this.offH === 0) return null;
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const dr = this.drawRect;
    if (x < dr.x || x > dr.x + dr.w || y < dr.y || y > dr.y + dr.h) return null;
    const u = Math.floor(((x - dr.x) / dr.w) * this.offW);
    const v = Math.floor(((y - dr.y) / dr.h) * this.offH);
    if (u < 0 || u >= this.offW || v < 0 || v >= this.offH) return null;
    const lbl = this.sliceLabels[v * this.offW + u];
    if (!lbl || !this.isLabelVisible(lbl)) return null;
    return lbl;
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.dragging = true;
    this.dragMoved = false;
    this.scrubAccum = 0;
    this.lastPt = { x: e.clientX, y: e.clientY };
    this.canvas.setPointerCapture(e.pointerId);
    if (this.toolMode === 'pan') this.canvas.style.cursor = 'grabbing';
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.dragging) {
      const dx = e.clientX - this.lastPt.x;
      const dy = e.clientY - this.lastPt.y;
      if (Math.hypot(dx, dy) > 2) this.dragMoved = true;
      this.lastPt = { x: e.clientX, y: e.clientY };

      if (this.toolMode === 'pan' || e.shiftKey) {
        this.panX += dx;
        this.panY += dy;
        this.render();
      } else {
        this.scrubAccum += dy;
        const pxPerSlice = 4;
        const step = Math.trunc(this.scrubAccum / pxPerSlice);
        if (step !== 0) {
          this.scrubAccum -= step * pxPerSlice;
          this.callbacks.onSliceStep(step);
        }
      }
      return;
    }

    const lbl = this.pickLabelAtClient(e.clientX, e.clientY);
    this.callbacks.onHover(lbl, e.clientX, e.clientY);
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.dragging) return;
    this.dragging = false;
    if (this.toolMode === 'pan') this.canvas.style.cursor = 'grab';
    if (!this.dragMoved) {
      const lbl = this.pickLabelAtClient(e.clientX, e.clientY);
      this.callbacks.onSelect(lbl);
    }
  };

  private onPointerLeave = (): void => {
    this.callbacks.onHover(null, 0, 0);
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey || this.toolMode === 'pan') {
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      const nextZoom = Math.max(0.7, Math.min(6.0, this.zoom * factor));
      const rect = this.canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left - this.viewW * 0.5;
      const my = e.clientY - rect.top - this.viewH * 0.5;
      const ratio = nextZoom / this.zoom;
      this.panX = mx - (mx - this.panX) * ratio;
      this.panY = my - (my - this.panY) * ratio;
      this.zoom = nextZoom;
      this.render();
    } else {
      const delta = e.deltaY > 0 ? 1 : -1;
      this.callbacks.onSliceStep(delta);
    }
  };

  private onDoubleClick = (): void => {
    this.resetView();
    this.render();
  };

  public dispose(): void {
    this.resizeObserver.disconnect();
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onPointerUp);
    this.canvas.removeEventListener('pointerleave', this.onPointerLeave);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('dblclick', this.onDoubleClick);
    this.canvas.remove();
  }
}
