import type {
  AnatomySystem,
  CTWindow,
  MRISequence,
  PlaneROI,
  SliceAxis,
  SliceBasis,
  SlicedStructure,
  Vec2,
} from '../anatomy/types.ts';
import {
  getCTNoisePattern,
  getMRIFovNoisePattern,
  getMRIMarrowPattern,
  getMRIMusclePattern,
  getMRINoisePattern,
  getMRISubcutFatPattern,
  getUSMusclePattern,
  getUSSpecklePattern,
} from './RadiologyTextures.ts';

export interface RadiologyTransform {
  toScreen: (u: number, v: number) => { x: number; y: number };
  scale: number;
  width: number;
  height: number;
}

export interface FovRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

function hashId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

/**
 * Computes a clean diagnostic MRI FOV frame tightly bounding the limb cross-section
 * with subtle margin so bilateral callout columns stay on pure black outside the frame.
 */
export function computeMRIFovRect(
  tf: RadiologyTransform,
  skinEnvelope: Vec2[],
  allSlices: SlicedStructure[],
  roiBounds?: PlaneROI | null,
): FovRect {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  if (roiBounds) {
    const corners: Vec2[] = [
      { u: roiBounds.minU, v: roiBounds.minV },
      { u: roiBounds.maxU, v: roiBounds.minV },
      { u: roiBounds.maxU, v: roiBounds.maxV },
      { u: roiBounds.minU, v: roiBounds.maxV },
    ];
    for (const p of corners) {
      const sp = tf.toScreen(p.u, p.v);
      if (sp.x < minX) minX = sp.x;
      if (sp.x > maxX) maxX = sp.x;
      if (sp.y < minY) minY = sp.y;
      if (sp.y > maxY) maxY = sp.y;
    }
  } else {
    const src = skinEnvelope.length >= 3 ? skinEnvelope : allSlices.flatMap((s) => s.loops[0]?.points ?? []);
    for (const p of src) {
      const sp = tf.toScreen(p.u, p.v);
      if (sp.x < minX) minX = sp.x;
      if (sp.x > maxX) maxX = sp.x;
      if (sp.y < minY) minY = sp.y;
      if (sp.y > maxY) maxY = sp.y;
    }
  }

  if (!Number.isFinite(minX)) {
    const half = Math.min(tf.width, tf.height) * 0.28;
    minX = tf.width * 0.5 - half;
    maxX = tf.width * 0.5 + half;
    minY = tf.height * 0.5 - half;
    maxY = tf.height * 0.5 + half;
  }

  const limbW = Math.max(40, maxX - minX);
  const limbH = Math.max(40, maxY - minY);
  const pad = roiBounds ? 8 : Math.max(18, Math.max(limbW, limbH) * 0.16);
  const sideW = roiBounds ? limbW + pad * 2 : Math.max(limbW, limbH * 0.92) + pad * 2;
  const sideH = roiBounds ? limbH + pad * 2 : Math.max(limbH, limbW * 0.88) + pad * 2;
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;

  const left = Math.max(8, cx - sideW * 0.5);
  const right = Math.min(tf.width - 8, cx + sideW * 0.5);
  const top = Math.max(42, cy - sideH * 0.5);
  const bottom = Math.min(tf.height - 34, cy + sideH * 0.5);

  return {
    left,
    top,
    right,
    bottom,
    width: Math.max(1, right - left),
    height: Math.max(1, bottom - top),
  };
}

const RAD_ORDER: AnatomySystem[] = ['muscle', 'tendon', 'ligament', 'bone', 'vein', 'artery', 'nerve'];

function traceLoops(
  ctx: CanvasRenderingContext2D,
  s: SlicedStructure,
  toScreen: (u: number, v: number) => { x: number; y: number },
): void {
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
}

function traceClosedPolygon(
  ctx: CanvasRenderingContext2D,
  poly: Vec2[],
  toScreen: (u: number, v: number) => { x: number; y: number },
): void {
  if (poly.length < 3) return;
  ctx.beginPath();
  const p0 = toScreen(poly[0].u, poly[0].v);
  ctx.moveTo(p0.x, p0.y);
  for (let i = 1; i < poly.length; i++) {
    const pi = toScreen(poly[i].u, poly[i].v);
    ctx.lineTo(pi.x, pi.y);
  }
  ctx.closePath();
}

export function drawTelemetry(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  accent = 'rgba(203, 213, 225, 0.85)',
  x = 12,
  yStart = 10,
): void {
  ctx.save();
  ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  let y = yStart;
  for (let i = 0; i < lines.length; i++) {
    ctx.fillStyle = i === 0 ? accent : 'rgba(148, 163, 184, 0.78)';
    ctx.fillText(lines[i], x, y);
    y += 12;
  }
  ctx.restore();
}

export function formatAxisLevel(
  axis: SliceAxis,
  pos: number,
  mirrored = false,
  basis?: SliceBasis,
): string {
  const sideTag = mirrored ? ' · L' : ' · R';
  if (basis?.isOblique || axis.startsWith('oblique_')) {
    const sign = pos >= 0 ? '+' : '';
    const alignTag = basis?.alignmentTagEn ? ` · ${basis.alignmentTagEn}` : '';
    return `Δ=${sign}${(pos * 100).toFixed(2)} cm${sideTag}${alignTag}`;
  }
  const ch = axis === 'axial' ? 'Y' : axis === 'sagittal' ? 'X' : 'Z';
  const displayPos = axis === 'sagittal' && mirrored ? -pos : pos;
  const alignTag = basis?.alignmentTagEn && basis.module !== 'lower_limb' ? ` · ${basis.alignmentTagEn}` : '';
  return `${ch}=${(displayPos * 100).toFixed(2)} cm${sideTag}${alignTag}`;
}

// ==================== 1. CT RENDERER (Soft Tissue / Bone Window) ====================

export function renderCTBase(
  ctx: CanvasRenderingContext2D,
  tf: RadiologyTransform,
  skinEnvelope: Vec2[],
  allSlices: SlicedStructure[],
  ctWindow: CTWindow,
  axis: SliceAxis,
  pos: number,
  mirrored = false,
): void {
  const { width, height, toScreen, scale } = tf;

  // Diagnostic pure-black air background
  ctx.fillStyle = '#020305';
  ctx.fillRect(0, 0, width, height);

  const isBoneWin = ctWindow === 'bone';

  // Subcutaneous adipose envelope (HU ~ -100)
  if (skinEnvelope.length >= 3) {
    ctx.save();
    traceClosedPolygon(ctx, skinEnvelope, toScreen);
    ctx.fillStyle = isBoneWin ? '#181b21' : '#1e222a';
    ctx.fill();
    ctx.strokeStyle = isBoneWin ? '#353a44' : '#4f5560';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  for (const sys of RAD_ORDER) {
    for (const s of allSlices) {
      if (s.entry.meta.system !== sys) continue;
      ctx.save();
      traceLoops(ctx, s, toScreen);

      if (sys === 'muscle') {
        ctx.fillStyle = isBoneWin ? '#2d3138' : '#606672';
        ctx.fill('evenodd');
        ctx.strokeStyle = isBoneWin ? '#1b1f26' : '#191d24';
        ctx.lineWidth = 1.1;
        ctx.stroke();
      } else if (sys === 'tendon') {
        // Dense hyperattenuating collagen tendon on CT
        ctx.fillStyle = isBoneWin ? '#424854' : '#969fab';
        ctx.fill('evenodd');
        ctx.strokeStyle = isBoneWin ? '#242933' : '#2f3540';
        ctx.lineWidth = 0.85;
        ctx.stroke();
      } else if (sys === 'ligament') {
        const isHollow = s.entry.meta.isHollowFascia === true;
        const isFatPad = /fat pad/i.test(s.entry.meta.nameEn);
        if (isHollow) {
          ctx.strokeStyle = isBoneWin ? '#444b57' : '#747d8c';
          ctx.lineWidth = 1.4;
          ctx.stroke();
        } else if (isFatPad) {
          ctx.fillStyle = isBoneWin ? '#181b21' : '#22262e';
          ctx.fill('evenodd');
          ctx.strokeStyle = '#3b424f';
          ctx.lineWidth = 0.7;
          ctx.stroke();
        } else {
          ctx.fillStyle = isBoneWin ? '#383d47' : '#858d99';
          ctx.fill('evenodd');
          ctx.strokeStyle = isBoneWin ? '#262b33' : '#323741';
          ctx.lineWidth = 0.85;
          ctx.stroke();
        }
      } else if (sys === 'bone') {
        // Cortical rim stark white + cancellous marrow interior
        ctx.fillStyle = isBoneWin ? '#8b929c' : '#7c838e';
        ctx.fill('evenodd');

        if (s.outerArea > 2.5e-5) {
          ctx.save();
          ctx.clip('evenodd');
          const c = toScreen(s.centroid.u, s.centroid.v);
          const r = Math.max(4, Math.sqrt(s.outerArea / Math.PI) * scale);
          const grad = ctx.createRadialGradient(c.x, c.y, r * 0.08, c.x, c.y, r * 0.92);
          if (isBoneWin) {
            grad.addColorStop(0, '#444952');
            grad.addColorStop(0.55, '#8b929c');
            grad.addColorStop(0.84, '#f8fafc');
            grad.addColorStop(1, '#ffffff');
          } else {
            grad.addColorStop(0, '#383d46');
            grad.addColorStop(0.52, '#7c838e');
            grad.addColorStop(0.82, '#eef2f6');
            grad.addColorStop(1, '#ffffff');
          }
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, width, height);
          ctx.restore();
        }

        ctx.strokeStyle = isBoneWin ? '#f8fafc' : '#ffffff';
        ctx.lineWidth = isBoneWin ? 3.2 : 2.8;
        ctx.stroke();
      } else if (sys === 'vein') {
        ctx.fillStyle = isBoneWin ? '#3c424c' : '#9ea8b5';
        ctx.fill('evenodd');
        ctx.strokeStyle = '#20252d';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      } else if (sys === 'artery') {
        // CTA contrast-enhanced bright lumen
        ctx.fillStyle = isBoneWin ? '#4e5561' : '#d6dee8';
        ctx.fill('evenodd');
        ctx.strokeStyle = '#252b34';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      } else if (sys === 'nerve') {
        // Hypoattenuating nerve with thin dark perineural fat halo
        ctx.strokeStyle = isBoneWin ? '#181b21' : '#171b22';
        ctx.lineWidth = 2.6;
        ctx.stroke();
        ctx.fillStyle = isBoneWin ? '#282c34' : '#484e58';
        ctx.fill('evenodd');
      }
      ctx.restore();
    }
  }

  // Diagnostic CT quantum mottle clipped strictly inside body envelope
  if (skinEnvelope.length >= 3) {
    const noise = getCTNoisePattern(ctx);
    if (noise) {
      ctx.save();
      traceClosedPolygon(ctx, skinEnvelope, toScreen);
      ctx.clip();
      ctx.globalAlpha = 0.42;
      ctx.fillStyle = noise;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }
  }

  drawTelemetry(
    ctx,
    [
      isBoneWin ? 'CT · Bone W:2000/L:500' : 'CT · Soft Tissue W:400/L:40',
      `120 kVp · ${formatAxisLevel(axis, pos, mirrored)}`,
      'Simulated Reconstruction',
    ],
    '#e2e8f0',
  );
}

// ==================== 2. MRI RENDERER (Diagnostic 3T T1-TSE / T2-FS STIR) ====================

export function renderMRIBase(
  ctx: CanvasRenderingContext2D,
  tf: RadiologyTransform,
  skinEnvelope: Vec2[],
  allSlices: SlicedStructure[],
  mriSequence: MRISequence,
  axis: SliceAxis,
  pos: number,
  fovRect?: FovRect,
  mirrored = false,
): void {
  const { width, height, toScreen, scale } = tf;

  // Pure diagnostic jet-black canvas so IMAIOS bilateral label columns have maximum contrast
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);

  const fov = fovRect ?? computeMRIFovRect(tf, skinEnvelope, allSlices);
  const isT1 = mriSequence === 't1';

  // Dark charcoal MRI acquisition FOV frame (resembling real clinical MRI viewport box)
  ctx.save();
  ctx.fillStyle = isT1 ? '#111419' : '#0b0e14';
  ctx.fillRect(fov.left, fov.top, fov.width, fov.height);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1;
  ctx.strokeRect(fov.left + 0.5, fov.top + 0.5, fov.width - 1, fov.height - 1);

  // Clip all MRI anatomy & noise cleanly inside the FOV frame
  ctx.beginPath();
  ctx.rect(fov.left, fov.top, fov.width, fov.height);
  ctx.clip();

  // 1. Subcutaneous fat layer (lobular bright fat with fibrous septa on T1, suppressed dark on T2-FS)
  if (skinEnvelope.length >= 3) {
    ctx.save();
    traceClosedPolygon(ctx, skinEnvelope, toScreen);
    const fatPat = isT1 ? getMRISubcutFatPattern(ctx) : null;
    ctx.fillStyle = isT1 ? (fatPat ?? '#e2e6ec') : '#151a23';
    ctx.fill();

    // Subtle deep fascia boundary ring & crisp dark epidermis outer edge
    ctx.strokeStyle = isT1 ? 'rgba(30, 35, 44, 0.65)' : 'rgba(62, 72, 88, 0.45)';
    ctx.lineWidth = 3.2;
    ctx.stroke();

    ctx.strokeStyle = isT1 ? '#0a0c10' : '#2f3746';
    ctx.lineWidth = 2.0;
    ctx.stroke();
    ctx.restore();
  }

  // 2. Intermuscular fatty cushion bed behind muscle/neurovascular bundles
  ctx.save();
  for (const s of allSlices) {
    const sys = s.entry.meta.system;
    if (sys !== 'muscle' && sys !== 'bone') continue;
    traceLoops(ctx, s, toScreen);
    ctx.strokeStyle = isT1 ? '#ced5e0' : '#1b222e';
    ctx.lineWidth = isT1 ? 5.2 : 3.2;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
  ctx.restore();

  const musclePat = getMRIMusclePattern(ctx, isT1);
  const marrowPat = getMRIMarrowPattern(ctx, isT1);

  for (const sys of RAD_ORDER) {
    for (const s of allSlices) {
      if (s.entry.meta.system !== sys) continue;
      ctx.save();
      traceLoops(ctx, s, toScreen);

      if (sys === 'muscle') {
        // Marbled skeletal muscle parenchyma
        ctx.fillStyle = musclePat ?? (isT1 ? '#515660' : '#343b47');
        ctx.fill('evenodd');

        // Subtle deterministic per-muscle tonal shift so adjacent muscles separate cleanly even at 0% overlay
        const tone = hashId(s.entry.meta.id);
        if (tone < 0.5) {
          ctx.fillStyle = `rgba(0, 0, 0, ${0.03 + (0.5 - tone) * 0.12})`;
        } else {
          ctx.fillStyle = `rgba(215, 224, 236, ${(tone - 0.5) * 0.10})`;
        }
        ctx.fill('evenodd');

        // Bright T1 intermuscular fatty septa + thin dark epimysial rim
        ctx.strokeStyle = isT1 ? 'rgba(218, 225, 236, 0.62)' : 'rgba(128, 146, 176, 0.28)';
        ctx.lineWidth = isT1 ? 1.55 : 0.95;
        ctx.stroke();

        ctx.strokeStyle = isT1 ? 'rgba(24, 28, 36, 0.35)' : 'rgba(14, 18, 26, 0.45)';
        ctx.lineWidth = 0.7;
        ctx.stroke();
      } else if (sys === 'tendon') {
        // True collagen tendons: classic MRI signal-void black with crisp peritendinous fat rim on T1
        ctx.fillStyle = isT1 ? '#06080d' : '#04060a';
        ctx.fill('evenodd');
        ctx.strokeStyle = isT1 ? 'rgba(224, 230, 240, 0.42)' : 'rgba(110, 128, 156, 0.28)';
        ctx.lineWidth = isT1 ? 0.9 : 0.75;
        ctx.stroke();
      } else if (sys === 'ligament') {
        const isHollow = s.entry.meta.isHollowFascia === true;
        const isFatPad = /fat pad/i.test(s.entry.meta.nameEn);
        const isFibro = /\b(meniscus|labrum|disc|symphysis)\b/i.test(s.entry.meta.nameEn);
        const isDisc = /\bintervertebral disc\b/i.test(s.entry.meta.nameEn);
        if (isHollow) {
          // Thin hollow deep fascia / septa: crisp dark collagen boundary ring only (never fill interior!)
          ctx.strokeStyle = isT1 ? '#090c11' : '#05070b';
          ctx.lineWidth = 2.0;
          ctx.stroke();
        } else if (isFatPad) {
          // Hoffa's infrapatellar fat pad: bright lobular fat on T1, suppressed dark on T2-FS
          const fatPat = isT1 ? getMRISubcutFatPattern(ctx) : null;
          ctx.fillStyle = isT1 ? (fatPat ?? '#dde2ea') : '#171d27';
          ctx.fill('evenodd');
          ctx.strokeStyle = isT1 ? 'rgba(30, 35, 44, 0.45)' : 'rgba(72, 84, 104, 0.32)';
          ctx.lineWidth = 0.85;
          ctx.stroke();
        } else if (isFibro) {
          // Menisci / labrum / intervertebral discs: dark fibrocartilage (with bright inner T2 hydration on discs)
          ctx.fillStyle = isT1 ? '#12161f' : isDisc ? '#28384e' : '#0c1018';
          ctx.fill('evenodd');
          if (isDisc && !isT1 && s.outerArea > 2e-5) {
            ctx.save();
            ctx.clip('evenodd');
            const c = toScreen(s.centroid.u, s.centroid.v);
            const r = Math.max(3, Math.sqrt(s.outerArea / Math.PI) * scale * 0.65);
            const grad = ctx.createRadialGradient(c.x, c.y, r * 0.08, c.x, c.y, r);
            grad.addColorStop(0, '#c8daf0');
            grad.addColorStop(0.55, '#6a86a8');
            grad.addColorStop(1, '#121822');
            ctx.fillStyle = grad;
            ctx.fillRect(fov.left, fov.top, fov.width, fov.height);
            ctx.restore();
          }
          ctx.strokeStyle = isT1 ? 'rgba(218, 224, 234, 0.34)' : 'rgba(112, 130, 158, 0.28)';
          ctx.lineWidth = 0.8;
          ctx.stroke();
        } else {
          // Collagen ligaments: signal-void black
          ctx.fillStyle = isT1 ? '#06080d' : '#04060a';
          ctx.fill('evenodd');
          ctx.strokeStyle = isT1 ? 'rgba(222, 228, 236, 0.36)' : 'rgba(104, 122, 148, 0.26)';
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
      } else if (sys === 'bone') {
        // Shape-accurate cortical bone wall + mottled fatty bone marrow inside ANY bone contour
        ctx.save();
        ctx.clip('evenodd');
        ctx.fillStyle = marrowPat ?? (isT1 ? '#dce1e8' : '#1b222e');
        ctx.fillRect(fov.left, fov.top, fov.width, fov.height);

        // Thick jet-black cortical wall stroked INSIDE the clip so it naturally follows femur/tibia/pelvis geometry
        const cortexW = Math.max(5.5, Math.min(20, 0.011 * scale));
        ctx.strokeStyle = '#06080c';
        ctx.lineWidth = cortexW;
        ctx.lineJoin = 'round';
        ctx.stroke();

        // Subtle inner endosteal rim
        ctx.strokeStyle = isT1 ? 'rgba(140, 148, 162, 0.28)' : 'rgba(40, 48, 62, 0.38)';
        ctx.lineWidth = Math.max(1.5, cortexW * 0.28);
        ctx.stroke();
        ctx.restore();

        // Crisp outer periosteal signal-void boundary
        ctx.strokeStyle = '#050609';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else if (sys === 'vein' || sys === 'artery') {
        if (isT1) {
          // Bright perivascular fat halo + dark flow-void lumen
          ctx.strokeStyle = 'rgba(224, 230, 238, 0.76)';
          ctx.lineWidth = 2.8;
          ctx.stroke();
          ctx.fillStyle = '#0a0d12';
          ctx.fill('evenodd');
          ctx.strokeStyle = sys === 'artery' ? 'rgba(120, 130, 146, 0.45)' : 'rgba(84, 96, 114, 0.40)';
          ctx.lineWidth = 0.75;
          ctx.stroke();
        } else {
          // T2-FS bright fluid/slow-flow highlight
          ctx.fillStyle = sys === 'artery' ? '#cad8ec' : '#b2c2d8';
          ctx.fill('evenodd');
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
          ctx.lineWidth = 0.85;
          ctx.stroke();
        }
      } else if (sys === 'nerve') {
        if (isT1) {
          // Bright perineural fat halo + medium-grey nerve + dark fascicular dots for larger nerves (e.g., sciatic)
          ctx.strokeStyle = 'rgba(226, 232, 240, 0.80)';
          ctx.lineWidth = 3.2;
          ctx.stroke();
          ctx.fillStyle = '#818b9b';
          ctx.fill('evenodd');
          if (s.outerArea > 4e-6) {
            ctx.save();
            ctx.clip('evenodd');
            const c = s.centroid;
            const rM = Math.sqrt(s.outerArea / Math.PI) * 0.42;
            ctx.fillStyle = 'rgba(24, 28, 36, 0.55)';
            for (const [du, dv] of [
              [0, 0],
              [rM, 0],
              [-rM, 0],
              [0, rM],
              [0, -rM],
            ]) {
              const pt = toScreen(c.u + du, c.v + dv);
              ctx.beginPath();
              ctx.arc(pt.x, pt.y, Math.max(0.9, rM * scale * 0.34), 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          }
          ctx.strokeStyle = 'rgba(232, 238, 246, 0.42)';
          ctx.lineWidth = 0.8;
          ctx.stroke();
        } else {
          // Classic T2 MR neurography highlight
          ctx.fillStyle = '#d4e2f6';
          ctx.fill('evenodd');
          ctx.strokeStyle = 'rgba(240, 248, 255, 0.60)';
          ctx.lineWidth = 1.1;
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  // Final subtle Rician MRI noise across entire FOV frame (tissue + dark air background)
  const fovNoise = getMRIFovNoisePattern(ctx) ?? getMRINoisePattern(ctx);
  if (fovNoise) {
    ctx.save();
    ctx.globalAlpha = 0.38;
    ctx.fillStyle = fovNoise;
    ctx.fillRect(fov.left, fov.top, fov.width, fov.height);
    ctx.restore();
  }

  // Subtle diagnostic telemetry tucked cleanly inside the bottom-left corner of the MRI FOV frame
  drawTelemetry(
    ctx,
    [
      isT1 ? '3.0T · T1-TSE' : '3.0T · T2-FS STIR',
      formatAxisLevel(axis, pos, mirrored),
    ],
    'rgba(191, 219, 254, 0.82)',
    fov.left + 7,
    fov.bottom - 29,
  );

  ctx.restore(); // End FOV clip
}

// ==================== 3. MSK ULTRASOUND (Linear Array + Acoustic Shadows + Doppler) ====================

export interface ProbePose {
  contact: Vec2;
  inwardDir: Vec2;
  latDir: Vec2;
  nearHalfW: number;
  farHalfW: number;
  depth: number;
}

function rayIntersectClosedPoly(origin: Vec2, dir: Vec2, poly: Vec2[]): Vec2 | null {
  let bestT = -Infinity;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const ex = b.u - a.u;
    const ey = b.v - a.v;
    const denom = dir.u * ey - dir.v * ex;
    if (Math.abs(denom) < 1e-9) continue;
    const ox = a.u - origin.u;
    const oy = a.v - origin.v;
    const t = (ox * ey - oy * ex) / denom;
    const s = (ox * dir.v - oy * dir.u) / denom;
    if (t > 0 && s >= -1e-4 && s <= 1 + 1e-4 && t > bestT) {
      bestT = t;
    }
  }
  if (!Number.isFinite(bestT)) return null;
  return { u: origin.u + dir.u * bestT, v: origin.v + dir.v * bestT };
}

export function computeProbePose(
  skinEnvelope: Vec2[],
  allSlices: SlicedStructure[],
  angleDeg: number,
  axis: SliceAxis,
): ProbePose {
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  const srcPts = skinEnvelope.length >= 3 ? skinEnvelope : allSlices.map((s) => s.centroid);
  for (const p of srcPts) {
    if (p.u < minU) minU = p.u;
    if (p.u > maxU) maxU = p.u;
    if (p.v < minV) minV = p.v;
    if (p.v > maxV) maxV = p.v;
  }

  // On axial pelvis/hip, anchor probe over the right limb half (-u) for clinical relevance
  const isBilateralAxial = axis === 'axial' && minU < -0.05 && maxU > 0.05;
  const center: Vec2 = {
    u: isBilateralAxial ? minU * 0.52 : (minU + maxU) * 0.5,
    v: (minV + maxV) * 0.5,
  };

  const rad = (angleDeg * Math.PI) / 180;
  const outDir: Vec2 = { u: Math.cos(rad), v: Math.sin(rad) };
  const inwardDir: Vec2 = { u: -outDir.u, v: -outDir.v };
  const latDir: Vec2 = { u: -outDir.v, v: outDir.u };

  let contact: Vec2 | null = null;
  if (skinEnvelope.length >= 3) {
    contact = rayIntersectClosedPoly(center, outDir, skinEnvelope);
  }
  if (!contact) {
    const r = Math.max(0.04, Math.hypot(maxU - minU, maxV - minV) * 0.36);
    contact = { u: center.u + outDir.u * r, v: center.v + outDir.v * r };
  }

  return {
    contact,
    inwardDir,
    latDir,
    nearHalfW: 0.026, // 5.2 cm linear footprint
    farHalfW: 0.032, // subtle trapezoid far width
    depth: 0.075, // 7.5 cm depth
  };
}

export function fovQuad(pose: ProbePose): Vec2[] {
  const { contact, inwardDir, latDir, nearHalfW, farHalfW, depth } = pose;
  const farCenter = {
    u: contact.u + inwardDir.u * depth,
    v: contact.v + inwardDir.v * depth,
  };
  return [
    { u: contact.u - latDir.u * nearHalfW, v: contact.v - latDir.v * nearHalfW },
    { u: contact.u + latDir.u * nearHalfW, v: contact.v + latDir.v * nearHalfW },
    { u: farCenter.u + latDir.u * farHalfW, v: farCenter.v + latDir.v * farHalfW },
    { u: farCenter.u - latDir.u * farHalfW, v: farCenter.v - latDir.v * farHalfW },
  ];
}

export function renderUSBase(
  ctx: CanvasRenderingContext2D,
  tf: RadiologyTransform,
  skinEnvelope: Vec2[],
  allSlices: SlicedStructure[],
  usAngleDeg: number,
  usDoppler: boolean,
  axis: SliceAxis,
  pos: number,
  mirrored = false,
): void {
  const { width, height, toScreen, scale } = tf;

  ctx.fillStyle = '#04060a';
  ctx.fillRect(0, 0, width, height);

  // Dim anatomical blueprint outside US sector so probe placement stays crystal clear
  ctx.save();
  ctx.globalAlpha = 0.16;
  if (skinEnvelope.length >= 3) {
    traceClosedPolygon(ctx, skinEnvelope, toScreen);
    ctx.fillStyle = '#1e293b';
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  for (const s of allSlices) {
    traceLoops(ctx, s, toScreen);
    ctx.fillStyle = s.entry.meta.system === 'bone' ? '#cbd5e1' : '#475569';
    ctx.fill('evenodd');
  }
  ctx.restore();

  const pose = computeProbePose(skinEnvelope, allSlices, usAngleDeg, axis);
  const quad = fovQuad(pose);

  // Clip everything inside the linear ultrasound FOV beam
  ctx.save();
  traceClosedPolygon(ctx, quad, toScreen);
  ctx.clip();

  // Base dark acoustic field with depth attenuation (TGC)
  const pTop = toScreen(pose.contact.u, pose.contact.v);
  const pBot = toScreen(
    pose.contact.u + pose.inwardDir.u * pose.depth,
    pose.contact.v + pose.inwardDir.v * pose.depth,
  );
  const bgGrad = ctx.createLinearGradient(pTop.x, pTop.y, pBot.x, pBot.y);
  bgGrad.addColorStop(0, '#10151d');
  bgGrad.addColorStop(0.55, '#090d14');
  bgGrad.addColorStop(1, '#04060a');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // 1. Subcutaneous fat layer (hypoechoic with bright horizontal fibrous septa)
  if (skinEnvelope.length >= 3) {
    ctx.save();
    traceClosedPolygon(ctx, skinEnvelope, toScreen);
    ctx.fillStyle = '#1e232c';
    ctx.fill();
    ctx.strokeStyle = '#9aa8ba';
    ctx.lineWidth = 2.0;
    ctx.stroke();
    ctx.restore();
  }

  const musclePat = getUSMusclePattern(ctx);

  // 2. Soft tissues (muscles, ligaments, vessels, nerves)
  for (const sys of RAD_ORDER) {
    if (sys === 'bone') continue; // Bones + acoustic shadows drawn next!
    for (const s of allSlices) {
      if (s.entry.meta.system !== sys) continue;
      ctx.save();
      traceLoops(ctx, s, toScreen);

      if (sys === 'muscle') {
        ctx.fillStyle = musclePat ?? '#252b34';
        ctx.fill('evenodd');
        // Bright hyperechoic epimysium / perimysium rim
        ctx.strokeStyle = 'rgba(202, 212, 224, 0.78)';
        ctx.lineWidth = 1.45;
        ctx.stroke();
      } else if (sys === 'tendon') {
        // Classic MSK ultrasound: brightly hyperechoic fibrillar tendon
        ctx.fillStyle = '#e6ecf4';
        ctx.fill('evenodd');
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.0;
        ctx.stroke();
      } else if (sys === 'ligament') {
        const isHollow = s.entry.meta.isHollowFascia === true;
        const isFatPad = /fat pad/i.test(s.entry.meta.nameEn);
        if (isHollow) {
          // Authentic hyperechoic thin fascia line on ultrasound
          ctx.strokeStyle = 'rgba(220, 228, 238, 0.85)';
          ctx.lineWidth = 1.6;
          ctx.stroke();
        } else if (isFatPad) {
          ctx.fillStyle = '#1e232c';
          ctx.fill('evenodd');
          ctx.strokeStyle = 'rgba(200, 210, 224, 0.45)';
          ctx.lineWidth = 0.8;
          ctx.stroke();
        } else {
          ctx.fillStyle = '#dce3ec';
          ctx.fill('evenodd');
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
          ctx.lineWidth = 0.9;
          ctx.stroke();
        }
      } else if (sys === 'artery' || sys === 'vein') {
        // Anechoic pitch-black lumen + echogenic vessel wall
        ctx.fillStyle = '#030508';
        ctx.fill('evenodd');
        ctx.strokeStyle = '#8c97a8';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        if (usDoppler) {
          ctx.fillStyle =
            sys === 'artery' ? 'rgba(239, 68, 68, 0.84)' : 'rgba(59, 130, 246, 0.80)';
          ctx.fill('evenodd');
        }
      } else if (sys === 'nerve') {
        // Classic honeycomb nerve appearance: bright epineurium rim + dark fascicles
        ctx.fillStyle = '#7e8999';
        ctx.fill('evenodd');
        ctx.strokeStyle = '#dde6f0';
        ctx.lineWidth = 1.65;
        ctx.stroke();
        if (s.outerArea > 4e-6) {
          ctx.save();
          ctx.clip('evenodd');
          const c = s.centroid;
          const rM = Math.sqrt(s.outerArea / Math.PI) * 0.45;
          const offsets = [
            [0, 0],
            [rM, 0],
            [-rM, 0],
            [0, rM],
            [0, -rM],
          ];
          ctx.fillStyle = '#181d25';
          for (const [du, dv] of offsets) {
            const pt = toScreen(c.u + du, c.v + dv);
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, Math.max(1, rM * scale * 0.42), 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      }
      ctx.restore();
    }
  }

  // 3. REAL BONE ACOUSTIC SHADOWING (drawn FIRST) + Hyperechoic Cortical Reflection (drawn ON TOP)
  for (const s of allSlices) {
    if (s.entry.meta.system !== 'bone') continue;
    for (const loop of s.loops) {
      const pts = loop.points;
      if (pts.length < 3) continue;

      // Project vertices into probe local coordinates: (lat, depth)
      let minLat = Infinity;
      let maxLat = -Infinity;
      let nearAtMinLat = pts[0];
      let nearAtMaxLat = pts[0];
      let minDepthAtMinLat = Infinity;
      let minDepthAtMaxLat = Infinity;
      let minDepth = Infinity;

      const locals = pts.map((p) => {
        const du = p.u - pose.contact.u;
        const dv = p.v - pose.contact.v;
        const lat = du * pose.latDir.u + dv * pose.latDir.v;
        const dep = du * pose.inwardDir.u + dv * pose.inwardDir.v;
        if (dep < minDepth) minDepth = dep;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
        return { p, lat, dep };
      });

      const span = Math.max(1e-4, maxLat - minLat);
      if (span < 0.001) continue;

      // Skip bone wholly behind transducer
      let maxDepth = -Infinity;
      for (const l of locals) if (l.dep > maxDepth) maxDepth = l.dep;
      if (maxDepth < 0 || minDepth > pose.depth + 0.01) continue;

      for (const l of locals) {
        if (l.lat <= minLat + span * 0.14 && l.dep < minDepthAtMinLat) {
          minDepthAtMinLat = l.dep;
          nearAtMinLat = l.p;
        }
        if (l.lat >= maxLat - span * 0.14 && l.dep < minDepthAtMaxLat) {
          minDepthAtMaxLat = l.dep;
          nearAtMaxLat = l.p;
        }
      }

      // Build shadow polygon extruding from near-facing extremes straight along +inwardDir past max depth
      const extrude = pose.depth + 0.04;
      const shadowFarA: Vec2 = {
        u: nearAtMinLat.u + pose.inwardDir.u * extrude,
        v: nearAtMinLat.v + pose.inwardDir.v * extrude,
      };
      const shadowFarB: Vec2 = {
        u: nearAtMaxLat.u + pose.inwardDir.u * extrude,
        v: nearAtMaxLat.v + pose.inwardDir.v * extrude,
      };

      // Also cover the bone interior itself with pitch-black shadow before bright cortical rim
      ctx.save();
      traceClosedPolygon(ctx, [nearAtMinLat, nearAtMaxLat, shadowFarB, shadowFarA], toScreen);
      ctx.fillStyle = 'rgba(2, 3, 6, 0.96)';
      ctx.fill();
      traceClosedPolygon(ctx, pts, toScreen);
      ctx.fillStyle = 'rgba(2, 3, 6, 0.97)';
      ctx.fill();
      ctx.restore();

      // Draw blazing bright hyperechoic near-facing bone cortex reflection ON TOP
      ctx.save();
      ctx.beginPath();
      const nearLimit = minDepth + Math.min(0.014, span * 0.52);
      let drawing = false;
      for (let i = 0; i <= locals.length; i++) {
        const l = locals[i % locals.length];
        if (l.dep <= nearLimit && l.dep >= -0.002) {
          const sp = toScreen(l.p.u, l.p.v);
          if (!drawing) {
            ctx.moveTo(sp.x, sp.y);
            drawing = true;
          } else {
            ctx.lineTo(sp.x, sp.y);
          }
        } else {
          drawing = false;
        }
      }
      ctx.shadowColor = '#ffffff';
      ctx.shadowBlur = 7;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    }
  }

  // 4. Multiplicative US speckle overlay
  const speckle = getUSSpecklePattern(ctx);
  if (speckle) {
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = speckle;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  ctx.restore(); // End FOV clip
  drawUSProbeOverlay(ctx, tf, pose, quad, usAngleDeg, usDoppler, axis, pos, mirrored);
}

export function drawUSProbeOverlay(
  ctx: CanvasRenderingContext2D,
  tf: RadiologyTransform,
  pose: ProbePose,
  quad: Vec2[],
  usAngleDeg: number,
  usDoppler: boolean,
  axis: SliceAxis,
  pos: number,
  mirrored = false,
  basis?: SliceBasis,
): void {
  const { toScreen } = tf;

  // Depth tick marks along right edge of US beam
  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
  ctx.fillStyle = 'rgba(186, 230, 253, 0.72)';
  ctx.font = '500 9px ui-monospace, monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let dCm = 1; dCm <= 7; dCm++) {
    const dM = dCm * 0.01;
    const t = dM / pose.depth;
    const hw = pose.nearHalfW + (pose.farHalfW - pose.nearHalfW) * t;
    const edgePt = toScreen(
      pose.contact.u + pose.inwardDir.u * dM + pose.latDir.u * hw,
      pose.contact.v + pose.inwardDir.v * dM + pose.latDir.v * hw,
    );
    const tickIn = toScreen(
      pose.contact.u + pose.inwardDir.u * dM + pose.latDir.u * (hw - 0.003),
      pose.contact.v + pose.inwardDir.v * dM + pose.latDir.v * (hw - 0.003),
    );
    ctx.beginPath();
    ctx.moveTo(edgePt.x, edgePt.y);
    ctx.lineTo(tickIn.x, tickIn.y);
    ctx.stroke();
    if (dCm % 2 === 0 || dCm === 7) {
      const alignRight = tickIn.x <= edgePt.x;
      ctx.textAlign = alignRight ? 'right' : 'left';
      ctx.fillText(`${dCm}`, tickIn.x + (alignRight ? -3 : 3), tickIn.y);
    }
  }
  ctx.restore();

  // Draw FOV trapezoid outline
  ctx.save();
  traceClosedPolygon(ctx, quad, toScreen);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // Draw glowing Linear Transducer Footprint Bar on skin contact edge
  const barA = toScreen(quad[0].u, quad[0].v);
  const barB = toScreen(quad[1].u, quad[1].v);
  ctx.shadowColor = '#38bdf8';
  ctx.shadowBlur = 10;
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(barA.x, barA.y);
  ctx.lineTo(barB.x, barB.y);
  ctx.stroke();

  // Orientation marker dot on probe
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#e0f2fe';
  ctx.beginPath();
  ctx.arc(barA.x, barA.y, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  drawTelemetry(
    ctx,
    [
      `US · L12-4 MHz Linear · MSK`,
      `Depth 7.5 cm · ${usDoppler ? 'Color Doppler ON' : 'B-Mode'}`,
      `Probe ${Math.round(usAngleDeg)}° · ${formatAxisLevel(axis, pos, mirrored, basis)}`,
    ],
    '#7dd3fc',
  );
}
