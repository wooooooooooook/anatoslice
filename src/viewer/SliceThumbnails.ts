import { COMPARTMENT_META } from '../anatomy/compartments.ts';
import type {
  AnatomySystem,
  ModalitySettings,
  PlaneROI,
  SliceBasis,
  SlicedStructure,
  Vec2,
} from '../anatomy/types.ts';
import { renderCTBase, renderMRIBase, renderUSBase } from './RadiologyRenderer.ts';

const DRAW_ORDER: AnatomySystem[] = ['skin', 'muscle', 'tendon', 'ligament', 'bone', 'vein', 'artery', 'nerve'];

/**
 * Renders a crisp label-free live cross-section preview onto a small thumbnail canvas
 * for the IMAIOS-style Thumbnail Level Grid drawer.
 */
export function renderSliceThumbnail(
  canvas: HTMLCanvasElement,
  basis: SliceBasis,
  allSlices: SlicedStructure[],
  skinEnvelope: Vec2[],
  settings: ModalitySettings,
  roiBounds?: PlaneROI | null,
  mirrored = false,
): void {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;

  if (roiBounds) {
    minU = roiBounds.minU;
    maxU = roiBounds.maxU;
    minV = roiBounds.minV;
    maxV = roiBounds.maxV;
  } else {
    const boundsSrc = skinEnvelope.length >= 3 ? skinEnvelope : allSlices.flatMap((s) => s.loops[0]?.points ?? []);
    for (const p of boundsSrc) {
      if (p.u < minU) minU = p.u;
      if (p.u > maxU) maxU = p.u;
      if (p.v < minV) minV = p.v;
      if (p.v > maxV) maxV = p.v;
    }
  }

  if (!Number.isFinite(minU)) {
    ctx.fillStyle = '#070a10';
    ctx.fillRect(0, 0, w, h);
    return;
  }

  const dataW = Math.max(0.04, maxU - minU);
  const dataH = Math.max(0.04, maxV - minV);
  const pad = 10;
  const scale = Math.min((w - pad * 2) / dataW, (h - pad * 2) / dataH);
  const midU = (minU + maxU) * 0.5;
  const midV = (minV + maxV) * 0.5;
  const cx = w * 0.5;
  const cy = h * 0.5;

  const dir = mirrored ? -1 : 1;
  const toScreen = (u: number, v: number) => ({
    x: cx + (u - midU) * scale * dir,
    y: cy - (v - midV) * scale,
  });

  const tf = { toScreen, scale, width: w, height: h };

  if (settings.modality === 'ct') {
    renderCTBase(ctx, tf, skinEnvelope, allSlices, settings.ctWindow, basis.axis, basis.position, mirrored);
  } else if (settings.modality === 'us') {
    renderUSBase(
      ctx,
      tf,
      skinEnvelope,
      allSlices,
      settings.usAngleDeg,
      settings.usDoppler,
      basis.axis,
      basis.position,
      mirrored,
    );
  } else if (settings.modality === 'atlas') {
    ctx.fillStyle = '#0b101b';
    ctx.fillRect(0, 0, w, h);
    if (skinEnvelope.length >= 3) {
      ctx.beginPath();
      const p0 = toScreen(skinEnvelope[0].u, skinEnvelope[0].v);
      ctx.moveTo(p0.x, p0.y);
      for (let i = 1; i < skinEnvelope.length; i++) {
        const pi = toScreen(skinEnvelope[i].u, skinEnvelope[i].v);
        ctx.lineTo(pi.x, pi.y);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(54, 62, 78, 0.42)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(130, 168, 218, 0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  } else {
    renderMRIBase(
      ctx,
      tf,
      skinEnvelope,
      allSlices,
      settings.mriSequence,
      basis.axis,
      basis.position,
      { left: 2, top: 2, right: w - 2, bottom: h - 2, width: w - 4, height: h - 4 },
      mirrored,
    );
  }

  // Paint subtle translucent compartment/system overlay on top
  const alpha = settings.modality === 'atlas' ? 0.92 : Math.max(0.28, settings.overlayOpacity);
  const hiddenSet = new Set(settings.hiddenCompartments);

  ctx.save();
  ctx.globalAlpha = alpha;
  for (const sys of DRAW_ORDER) {
    if (sys === 'skin') continue;
    for (const s of allSlices) {
      if (s.entry.meta.system !== sys) continue;
      if (hiddenSet.has(s.entry.meta.compartmentId)) continue;
      ctx.beginPath();
      for (const loop of s.loops) {
        const pts = loop.points;
        if (pts.length < 3) continue;
        const p0 = toScreen(pts[0].u, pts[0].v);
        ctx.moveTo(p0.x, p0.y);
        for (let i = 1; i < pts.length; i++) {
          const pi = toScreen(pts[i].u, pts[i].v);
          ctx.lineTo(pi.x, pi.y);
        }
        ctx.closePath();
      }
      const fill =
        settings.overlayStyle === 'compartment'
          ? s.entry.meta.compartmentColor
          : s.entry.meta.sectionColor;
      const isHollow = sys === 'ligament' && s.entry.meta.isHollowFascia === true;
      if (isHollow) {
        ctx.strokeStyle = COMPARTMENT_META[s.entry.meta.compartmentId].borderColor;
        ctx.lineWidth = 1;
        ctx.stroke();
      } else {
        ctx.fillStyle = fill;
        ctx.fill('evenodd');
        if (sys === 'muscle' && settings.overlayStyle === 'compartment') {
          ctx.strokeStyle = COMPARTMENT_META[s.entry.meta.compartmentId].borderColor;
          ctx.lineWidth = 0.5;
          ctx.stroke();
        }
      }
    }
  }
  ctx.restore();

  // Clear telemetry corner cleanly inside tiny thumbnail by darkening bottom strip minimally
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.fillRect(0, h - 18, w, 18);
}
