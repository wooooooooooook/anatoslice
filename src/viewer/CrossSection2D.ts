import type {
  AnatomySystem,
  ModalitySettings,
  SliceBasis,
  SlicedStructure,
  Vec2,
} from '../anatomy/types.ts';
import { pointInSlicedStructure } from '../slicing/CrossSectionEngine.ts';
import { renderCTBase, renderMRIBase, renderUSBase } from './RadiologyRenderer.ts';

export interface CrossSection2DCallbacks {
  onHover: (id: string | null, clientX: number, clientY: number) => void;
  onSelect: (id: string | null) => void;
}

const DRAW_ORDER: AnatomySystem[] = ['skin', 'muscle', 'ligament', 'bone', 'vein', 'artery', 'nerve'];
const PICK_ORDER: AnatomySystem[] = ['nerve', 'artery', 'vein', 'bone', 'ligament', 'muscle'];

interface ViewTransform {
  cx: number;
  cy: number;
  midU: number;
  midV: number;
  scale: number;
  width: number;
  height: number;
}

export class CrossSection2D {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly resizeObserver: ResizeObserver;
  private callbacks: CrossSection2DCallbacks;

  private basis: SliceBasis | null = null;
  private visibleSlices: SlicedStructure[] = [];
  private allSlices: SlicedStructure[] = [];
  private skinEnvelope: Vec2[] = [];
  private hoveredId: string | null = null;
  private selectedId: string | null = null;
  private showLabels = true;
  private showSkinEnvelope = true;
  private modalitySettings: ModalitySettings = {
    modality: 'atlas',
    overlayOpacity: 0.35,
    ctWindow: 'soft',
    mriSequence: 't1',
    usAngleDeg: 90,
    usDoppler: false,
  };

  // Interactive 2D zoom & pan
  private zoom = 1.0;
  private panX = 0;
  private panY = 0;
  private dragging = false;
  private dragMoved = false;
  private lastDragPos = { x: 0, y: 0 };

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

  public setModalitySettings(settings: ModalitySettings): void {
    this.modalitySettings = { ...settings };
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
  ): void {
    const axisChanged = this.basis?.axis !== basis.axis;
    this.basis = basis;
    this.visibleSlices = visibleSlices;
    this.allSlices = allSlices;
    this.skinEnvelope = skinEnvelope;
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
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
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
    return {
      x: t.cx + (u - t.midU) * t.scale,
      y: t.cy - (v - t.midV) * t.scale,
    };
  };

  private toPlane(x: number, y: number): { u: number; v: number } {
    const t = this.transform;
    return {
      u: t.midU + (x - t.cx) / t.scale,
      v: t.midV - (y - t.cy) / t.scale,
    };
  }

  private pickAt(clientX: number, clientY: number): string | null {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const { u, v } = this.toPlane(x, y);

    const pickPool = this.modalitySettings.modality === 'atlas' ? this.visibleSlices : this.allSlices;
    for (const sys of PICK_ORDER) {
      for (const s of pickPool) {
        if (s.entry.meta.system !== sys) continue;
        if (pointInSlicedStructure(u, v, s)) {
          return s.entry.meta.id;
        }
      }
    }
    return null;
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.dragging = true;
    this.dragMoved = false;
    this.lastDragPos = { x: e.clientX, y: e.clientY };
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (
      this.dragging &&
      (this.zoom > 1.02 || Math.hypot(e.clientX - this.lastDragPos.x, e.clientY - this.lastDragPos.y) > 4)
    ) {
      const dx = e.clientX - this.lastDragPos.x;
      const dy = e.clientY - this.lastDragPos.y;
      if (Math.hypot(dx, dy) > 2) {
        this.dragMoved = true;
        this.panX += dx;
        this.panY += dy;
        this.lastDragPos = { x: e.clientX, y: e.clientY };
        this.canvas.style.cursor = 'grabbing';
        this.render();
        return;
      }
    }

    const id = this.pickAt(e.clientX, e.clientY);
    this.canvas.style.cursor = id ? 'pointer' : this.zoom > 1.02 ? 'grab' : 'crosshair';
    this.callbacks.onHover(id, e.clientX, e.clientY);
  };

  private onPointerUp = (e: PointerEvent): void => {
    const wasDrag = this.dragMoved;
    this.dragging = false;
    this.dragMoved = false;
    if (wasDrag) return;
    const id = this.pickAt(e.clientX, e.clientY);
    this.callbacks.onSelect(id);
  };

  private onPointerLeave = (): void => {
    this.dragging = false;
    this.callbacks.onHover(null, 0, 0);
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.16 : 0.86;
    this.zoom = Math.max(0.75, Math.min(5.0, this.zoom * factor));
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

    // Fit view to fixed full skinEnvelope (prevents camera jumping when toggling layers!)
    if (this.skinEnvelope.length >= 3) {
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

    const padX = this.showLabels ? Math.max(96, width * 0.23) : 34;
    const padY = 48;
    const availW = Math.max(80, width - padX * 2);
    const availH = Math.max(80, height - padY * 2);
    const baseScale = Math.min(availW / dataW, availH / dataH);

    return {
      cx: width * 0.5 + this.panX,
      cy: height * 0.5 + this.panY,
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
    const { modality, overlayOpacity, ctWindow, mriSequence, usAngleDeg, usDoppler } =
      this.modalitySettings;

    if (!this.basis) {
      ctx.fillStyle = '#070b13';
      ctx.fillRect(0, 0, width, height);
      return;
    }

    this.transform = this.computeTransform(width, height);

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
      bgGrad.addColorStop(1, '#070b13');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      this.drawGrid(ctx);

      if (this.allSlices.length === 0) {
        this.drawEmptyMessage(ctx, width, height);
        this.drawCompass(ctx);
        return;
      }

      if (this.showSkinEnvelope && this.skinEnvelope.length >= 3) {
        this.drawAtlasSkinEnvelope(ctx);
      }

      for (const sys of DRAW_ORDER) {
        if (sys === 'skin') continue;
        for (const s of this.visibleSlices) {
          if (s.entry.meta.system !== sys) continue;
          this.drawStructure(ctx, s, 1.0);
        }
      }
    } else {
      const radTf = {
        toScreen: this.toScreen,
        scale: this.transform.scale,
        width,
        height,
      };

      if (modality === 'ct') {
        renderCTBase(
          ctx,
          radTf,
          this.skinEnvelope,
          this.allSlices,
          ctWindow,
          this.basis.axis,
          this.basis.position,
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
        );
      }

      // Colored anatomical overlay respecting user's layer toggles and overlay opacity
      if (overlayOpacity > 0.01) {
        for (const sys of DRAW_ORDER) {
          if (sys === 'skin') continue;
          for (const s of this.visibleSlices) {
            if (s.entry.meta.system !== sys) continue;
            const isActive =
              s.entry.meta.id === this.hoveredId || s.entry.meta.id === this.selectedId;
            this.drawStructure(ctx, s, isActive ? 0.95 : overlayOpacity);
          }
        }
      } else {
        // Still highlight hovered/selected structure crisply even at 0% overlay
        for (const s of this.allSlices) {
          if (s.entry.meta.id === this.hoveredId || s.entry.meta.id === this.selectedId) {
            this.drawStructure(ctx, s, 0.85);
          }
        }
      }
    }

    if (this.showLabels) {
      this.drawSmartLabels(ctx);
    }

    this.drawCompass(ctx);
    this.drawScaleBar(ctx);

    if (Math.abs(this.zoom - 1.0) > 0.05) {
      ctx.save();
      ctx.font = '600 10px Pretendard, Inter, system-ui, sans-serif';
      ctx.fillStyle = 'rgba(186, 230, 253, 0.85)';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`${this.zoom.toFixed(1)}× · 더블클릭 초기화`, width - 12, height - 14);
      ctx.restore();
    }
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

    // Subcutaneous adipose fill + crisp epidermis border + subtle deep fascia ring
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
    const stepMeters = t.scale > 2200 ? 0.01 : t.scale > 900 ? 0.02 : 0.05;
    const stepPx = stepMeters * t.scale;
    if (stepPx < 10) return;

    const minPlane = this.toPlane(0, t.height);
    const maxPlane = this.toPlane(t.width, 0);

    const startU = Math.floor(minPlane.u / stepMeters) * stepMeters;
    const startV = Math.floor(minPlane.v / stepMeters) * stepMeters;

    ctx.save();
    ctx.strokeStyle = 'rgba(100, 140, 195, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let u = startU; u <= maxPlane.u; u += stepMeters) {
      const { x } = this.toScreen(u, 0);
      ctx.moveTo(x, 0);
      ctx.lineTo(x, t.height);
    }
    for (let v = startV; v <= maxPlane.v; v += stepMeters) {
      const { y } = this.toScreen(0, v);
      ctx.moveTo(0, y);
      ctx.lineTo(t.width, y);
    }
    ctx.stroke();

    const origin = this.toScreen(t.midU, t.midV);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.12)';
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.moveTo(origin.x, 22);
    ctx.lineTo(origin.x, t.height - 22);
    ctx.moveTo(22, origin.y);
    ctx.lineTo(t.width - 22, origin.y);
    ctx.stroke();
    ctx.restore();
  }

  private drawStructure(
    ctx: CanvasRenderingContext2D,
    s: SlicedStructure,
    alphaScale: number,
  ): void {
    const meta = s.entry.meta;
    const isHovered = meta.id === this.hoveredId;
    const isSelected = meta.id === this.selectedId;
    const isActive = isHovered || isSelected;
    const isOverlay = this.modalitySettings.modality !== 'atlas';

    ctx.save();
    ctx.globalAlpha = isActive ? Math.max(0.85, alphaScale) : alphaScale;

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
    } else if (meta.system === 'ligament') {
      ctx.fillStyle = 'rgba(168, 206, 228, 0.38)';
      ctx.fill('evenodd');
      ctx.strokeStyle = isActive ? '#38bdf8' : 'rgba(183, 215, 234, 0.78)';
      ctx.lineWidth = isActive ? 2.2 : 1.1;
      ctx.stroke();
    } else if (meta.system === 'muscle') {
      ctx.fillStyle = meta.sectionColor;
      ctx.fill('evenodd');
      ctx.strokeStyle = isActive ? '#38bdf8' : 'rgba(240, 175, 178, 0.5)';
      ctx.lineWidth = isActive ? 2.4 : 0.95;
      ctx.stroke();
    } else if (meta.system === 'artery') {
      ctx.fillStyle = meta.sectionColor;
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
      ctx.strokeStyle = isActive ? '#ffffff' : '#ff949e';
      ctx.lineWidth = isActive ? 2.6 : 1.25;
      ctx.stroke();
    } else if (meta.system === 'vein') {
      ctx.fillStyle = meta.sectionColor;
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
      ctx.lineWidth = isActive ? 2.5 : 1.15;
      ctx.stroke();
    } else if (meta.system === 'nerve') {
      ctx.fillStyle = meta.sectionColor;
      ctx.fill('evenodd');
      ctx.strokeStyle = isActive ? '#ffffff' : '#6e4e04';
      ctx.lineWidth = isActive ? 2.6 : 1.2;
      ctx.stroke();
    }

    if (isActive) {
      ctx.globalAlpha = 1;
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 10;
      ctx.strokeStyle = isSelected ? '#38bdf8' : '#7dd3fc';
      ctx.lineWidth = 2.0;
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawSmartLabels(ctx: CanvasRenderingContext2D): void {
    const t = this.transform;
    const labelPool =
      this.modalitySettings.modality === 'atlas' ? this.visibleSlices : this.allSlices;
    const candidates = labelPool
      .filter((s) => s.entry.meta.system !== 'skin')
      .sort((a, b) => {
        const aAct =
          a.entry.meta.id === this.selectedId || a.entry.meta.id === this.hoveredId ? 1000 : 0;
        const bAct =
          b.entry.meta.id === this.selectedId || b.entry.meta.id === this.hoveredId ? 1000 : 0;
        return bAct + b.entry.meta.labelPriority - (aAct + a.entry.meta.labelPriority);
      });

    const maxPerSide = Math.max(5, Math.min(10, Math.floor((t.height - 96) / 24)));
    const leftItems: Array<{ s: SlicedStructure; anchorX: number; anchorY: number; y: number }> = [];
    const rightItems: Array<{ s: SlicedStructure; anchorX: number; anchorY: number; y: number }> = [];

    for (const s of candidates) {
      const pt = this.toScreen(s.centroid.u, s.centroid.v);
      const isActive =
        s.entry.meta.id === this.selectedId || s.entry.meta.id === this.hoveredId;
      if (pt.x <= t.width * 0.5) {
        if (leftItems.length < maxPerSide || isActive) {
          leftItems.push({ s, anchorX: pt.x, anchorY: pt.y, y: pt.y });
        }
      } else {
        if (rightItems.length < maxPerSide || isActive) {
          rightItems.push({ s, anchorX: pt.x, anchorY: pt.y, y: pt.y });
        }
      }
    }

    const relaxColumn = (items: typeof leftItems) => {
      items.sort((a, b) => a.y - b.y);
      const minGap = 19;
      const topLimit = this.modalitySettings.modality === 'atlas' ? 38 : 54;
      const bottomLimit = t.height - 46;
      for (let i = 1; i < items.length; i++) {
        if (items[i].y - items[i - 1].y < minGap) {
          items[i].y = items[i - 1].y + minGap;
        }
      }
      if (items.length > 0 && items[items.length - 1].y > bottomLimit) {
        const overflow = items[items.length - 1].y - bottomLimit;
        for (const it of items) it.y -= overflow;
      }
      if (items.length > 0 && items[0].y < topLimit) {
        const underflow = topLimit - items[0].y;
        for (const it of items) it.y += underflow;
      }
    };

    relaxColumn(leftItems);
    relaxColumn(rightItems);

    const drawItem = (it: (typeof leftItems)[number], side: 'left' | 'right') => {
      const meta = it.s.entry.meta;
      const isActive = meta.id === this.hoveredId || meta.id === this.selectedId;
      const shortName = meta.nameKo.split(' (')[0];

      const labelEdgeX = side === 'left' ? 12 : t.width - 12;
      ctx.font = `${isActive ? '600' : '500'} 10.5px Pretendard, Inter, system-ui, sans-serif`;
      const textW = Math.min(118, ctx.measureText(shortName).width);
      const kneeX =
        side === 'left'
          ? Math.min(it.anchorX - 10, labelEdgeX + textW + 14)
          : Math.max(it.anchorX + 10, labelEdgeX - textW - 14);

      ctx.save();
      ctx.strokeStyle = isActive ? '#38bdf8' : 'rgba(148, 163, 184, 0.42)';
      ctx.lineWidth = isActive ? 1.4 : 0.85;
      ctx.beginPath();
      ctx.moveTo(it.anchorX, it.anchorY);
      ctx.lineTo(kneeX, it.y);
      ctx.lineTo(side === 'left' ? labelEdgeX + textW + 4 : labelEdgeX - textW - 4, it.y);
      ctx.stroke();

      ctx.fillStyle = meta.sectionColor;
      ctx.beginPath();
      ctx.arc(it.anchorX, it.anchorY, isActive ? 3.5 : 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = isActive ? '#ffffff' : '#080c14';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.textAlign = side === 'left' ? 'left' : 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isActive ? '#f8fafc' : 'rgba(226, 232, 240, 0.90)';
      ctx.fillText(shortName, labelEdgeX, it.y, 118);

      const dotX = side === 'left' ? labelEdgeX - 5 : labelEdgeX + 5;
      ctx.fillStyle = meta.sectionColor;
      ctx.beginPath();
      ctx.arc(dotX, it.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    for (const it of leftItems) drawItem(it, 'left');
    for (const it of rightItems) drawItem(it, 'right');
  }

  private drawCompass(ctx: CanvasRenderingContext2D): void {
    if (!this.basis) return;
    const { width, height } = this.transform;
    const L = this.basis.labels;

    ctx.save();
    ctx.font = '700 11px Pretendard, Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const drawBadge = (x: number, y: number, code: string) => {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.strokeStyle = 'rgba(100, 140, 195, 0.32)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x - 11, y - 9, 22, 18, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#93c5fd';
      ctx.fillText(code, x, y + 0.5);
    };

    drawBadge(width * 0.5, 16, L.topCode);
    drawBadge(width * 0.5, height - 16, L.bottomCode);
    drawBadge(18, height * 0.5, L.leftCode);
    drawBadge(width - 18, height * 0.5, L.rightCode);
    ctx.restore();
  }

  private drawScaleBar(ctx: CanvasRenderingContext2D): void {
    const t = this.transform;
    const barMeters = t.scale > 1900 ? 0.02 : t.scale > 750 ? 0.05 : 0.10;
    const barPx = barMeters * t.scale;
    const x0 = 14;
    const y0 = t.height - 16;

    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x0, y0 - 4);
    ctx.lineTo(x0, y0);
    ctx.lineTo(x0 + barPx, y0);
    ctx.lineTo(x0 + barPx, y0 - 4);
    ctx.stroke();

    ctx.font = '500 10px Pretendard, Inter, system-ui, sans-serif';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.88)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText(`${Math.round(barMeters * 100)} cm`, x0, y0 - 6);
    ctx.restore();
  }

  public dispose(): void {
    this.resizeObserver.disconnect();
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointerleave', this.onPointerLeave);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('dblclick', this.onDoubleClick);
    if (this.canvas.parentElement) this.canvas.parentElement.removeChild(this.canvas);
  }
}
