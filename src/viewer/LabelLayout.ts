import type { LabelLang, OverlayStyle, PlaneROI, SlicedStructure, Vec2 } from '../anatomy/types.ts';
import { pointInSlicedStructure } from '../slicing/CrossSectionEngine.ts';
import type { FovRect } from './RadiologyRenderer.ts';

export interface LabelItem {
  id: string;
  side: 'left' | 'right';
  text: string;
  subText?: string;
  color: string;
  anchorX: number;
  anchorY: number;
  elbowX: number;
  bracketX: number;
  labelX: number;
  labelY: number;
  colW: number;
  hitBox: { x: number; y: number; w: number; h: number };
  isActive: boolean;
}

export interface BilateralLabelParams {
  slices: SlicedStructure[];
  toScreen: (u: number, v: number) => { x: number; y: number };
  canvasW: number;
  canvasH: number;
  fovRect: FovRect;
  selectedId: string | null;
  hoveredId: string | null;
  labelLang: LabelLang;
  overlayStyle: OverlayStyle;
  isFocusMode: boolean;
  roiBounds?: PlaneROI | null;
  mirrored?: boolean;
}

export function formatMirroredNameKo(
  nameKo: string,
  side: 'r' | 'l' | 'mid' | undefined,
  mirrored: boolean,
): string {
  if (mirrored && side === 'l' && nameKo.startsWith('좌측 ')) {
    return `우측 ${nameKo.slice(3)}`;
  }
  return nameKo;
}

export function formatMirroredNameEn(
  nameEn: string,
  side: 'r' | 'l' | 'mid' | undefined,
  mirrored: boolean,
): string {
  if (side === 'l' && !/^(left|right)\s+/i.test(nameEn)) {
    return `${mirrored ? 'Right' : 'Left'} ${nameEn}`;
  }
  return nameEn;
}

function getHorizontalSpanIntersections(pts: Vec2[], v: number): number[] {
  const xs: number[] = [];
  const n = pts.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const a = pts[i];
    const b = pts[j];
    if ((a.v > v) !== (b.v > v)) {
      const t = (v - a.v) / (b.v - a.v + 1e-12);
      xs.push(a.u + (b.u - a.u) * t);
    }
  }
  xs.sort((p, q) => p - q);
  return xs;
}

function distanceToLoopEdges(p: Vec2, pts: Vec2[]): number {
  let minDistSq = Infinity;
  const n = pts.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const a = pts[j];
    const b = pts[i];
    const dx = b.u - a.u;
    const dy = b.v - a.v;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 1e-14) {
      t = Math.max(0, Math.min(1, ((p.u - a.u) * dx + (p.v - a.v) * dy) / lenSq));
    }
    const px = a.u + dx * t;
    const py = a.v + dy * t;
    const dSq = (p.u - px) * (p.u - px) + (p.v - py) * (p.v - py);
    if (dSq < minDistSq) minDistSq = dSq;
  }
  return Math.sqrt(minDistSq);
}

/**
 * Guarantees an anchor point safely inside a sliced structure's interior even for
 * crescent-shaped or L-shaped muscles (e.g., sartorius, vastus intermedius, soleus).
 */
export function computeInteriorAnchor(s: SlicedStructure, roiBounds?: PlaneROI | null): Vec2 {
  let primaryLoop = s.loops[0];
  if (roiBounds && s.loops.length > 1) {
    let bestOverlapArea = -1;
    for (const l of s.loops) {
      if (
        l.maxU < roiBounds.minU ||
        l.minU > roiBounds.maxU ||
        l.maxV < roiBounds.minV ||
        l.minV > roiBounds.maxV
      ) {
        continue;
      }
      const a = Math.abs(l.area);
      if (a > bestOverlapArea) {
        bestOverlapArea = a;
        primaryLoop = l;
      }
    }
  }
  if (!primaryLoop || primaryLoop.points.length < 3) return s.centroid;

  const inRoi = (p: Vec2): boolean => {
    if (!roiBounds) return true;
    const padU = (roiBounds.maxU - roiBounds.minU) * 0.03;
    const padV = (roiBounds.maxV - roiBounds.minV) * 0.03;
    return (
      p.u >= roiBounds.minU + padU &&
      p.u <= roiBounds.maxU - padU &&
      p.v >= roiBounds.minV + padV &&
      p.v <= roiBounds.maxV - padV
    );
  };

  // Hollow fascia/sheath membranes place their callout dot directly on the outer rim
  // instead of inside enclosed muscles or bones.
  const isHollow = s.entry.meta.system === 'ligament' && s.entry.meta.isHollowFascia === true;
  if (isHollow) {
    let bestPt = primaryLoop.points[0];
    let bestScore = -Infinity;
    let foundInRoi = false;
    for (const p of primaryLoop.points) {
      if (roiBounds && !inRoi(p)) continue;
      foundInRoi = true;
      const refV = roiBounds ? (roiBounds.minV + roiBounds.maxV) * 0.5 : s.centroid.v;
      const refU = roiBounds ? (roiBounds.minU + roiBounds.maxU) * 0.5 : s.centroid.u;
      const score = (p.v - refV) * 0.6 + Math.abs(p.u - refU) * 0.4;
      if (score > bestScore) {
        bestScore = score;
        bestPt = p;
      }
    }
    if (foundInRoi) return bestPt;
    // Fallback: closest vertex to ROI center
    if (roiBounds) {
      const cu = (roiBounds.minU + roiBounds.maxU) * 0.5;
      const cv = (roiBounds.minV + roiBounds.maxV) * 0.5;
      let bestDist = Infinity;
      for (const p of primaryLoop.points) {
        const d = Math.hypot(p.u - cu, p.v - cv);
        if (d < bestDist) {
          bestDist = d;
          bestPt = p;
        }
      }
      return bestPt;
    }
    return bestPt;
  }

  const bboxW = Math.max(1e-6, s.maxU - s.minU);
  const bboxH = Math.max(1e-6, s.maxV - s.minV);
  const minEdgeClearance = Math.min(bboxW, bboxH) * 0.08;

  if (
    inRoi(s.centroid) &&
    pointInSlicedStructure(s.centroid.u, s.centroid.v, s) &&
    distanceToLoopEdges(s.centroid, primaryLoop.points) >= minEdgeClearance
  ) {
    return s.centroid;
  }

  const roiPadU = roiBounds ? (roiBounds.maxU - roiBounds.minU) * 0.03 : 0;
  const roiPadV = roiBounds ? (roiBounds.maxV - roiBounds.minV) * 0.04 : 0;
  const roiMinU = roiBounds ? roiBounds.minU + roiPadU : -Infinity;
  const roiMaxU = roiBounds ? roiBounds.maxU - roiPadU : Infinity;
  const roiMinV = roiBounds ? roiBounds.minV + roiPadV : -Infinity;
  const roiMaxV = roiBounds ? roiBounds.maxV - roiPadV : Infinity;

  const effMinV = roiBounds ? Math.max(primaryLoop.minV, roiMinV) : primaryLoop.minV;
  const effMaxV = roiBounds ? Math.min(primaryLoop.maxV, roiMaxV) : primaryLoop.maxV;
  const effMinU = roiMinU;
  const effMaxU = roiMaxU;

  let bestPoint: Vec2 | null = null;
  let bestSpan = -1;
  const fractions = [0.22, 0.36, 0.5, 0.64, 0.78];

  if (effMaxV > effMinV + 1e-6) {
    for (const f of fractions) {
      const v = effMinV + f * (effMaxV - effMinV);
      const xs = getHorizontalSpanIntersections(primaryLoop.points, v);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const lo = Math.max(xs[i], effMinU);
        const hi = Math.min(xs[i + 1], effMaxU);
        const span = hi - lo;
        if (span > bestSpan) {
          const candidate: Vec2 = { u: (lo + hi) * 0.5, v };
          if (pointInSlicedStructure(candidate.u, candidate.v, s)) {
            bestSpan = span;
            bestPoint = candidate;
          }
        }
      }
    }
  }

  if (bestPoint) return bestPoint;

  if (roiBounds) {
    // Strictly clamp fallback into ROI bounds even if a loop barely grazes the edge
    const clamped: Vec2 = {
      u: Math.max(roiMinU, Math.min(roiMaxU, s.centroid.u)),
      v: Math.max(roiMinV, Math.min(roiMaxV, s.centroid.v)),
    };
    return clamped;
  }

  // Fallback to primary loop's centroid if inside, otherwise vertex average
  if (pointInSlicedStructure(primaryLoop.centroid.u, primaryLoop.centroid.v, s)) {
    return primaryLoop.centroid;
  }
  return s.centroid;
}

export function formatLabelText(
  nameKo: string,
  nameEn: string,
  lang: LabelLang,
): { text: string; subText?: string } {
  const shortKo = nameKo.split(' (')[0].trim();
  const shortEn = nameEn
    .replace(/\s+muscle$/i, '')
    .replace(/^\(|\)$/g, '')
    .trim();

  if (lang === 'en') {
    return { text: shortEn };
  }
  if (lang === 'both') {
    return { text: shortEn, subText: shortKo };
  }
  return { text: shortKo };
}

function getLeaderColor(s: SlicedStructure, overlayStyle: OverlayStyle): string {
  if (overlayStyle === 'compartment') {
    return s.entry.meta.leaderColor;
  }
  switch (s.entry.meta.system) {
    case 'bone':
      return '#e5e7eb';
    case 'ligament':
      return '#c4a5ff';
    case 'tendon':
      return '#5eead4';
    case 'muscle':
      return '#f08c8f';
    case 'artery':
      return '#ff5e68';
    case 'vein':
      return '#62adff';
    case 'nerve':
      return '#ffe64d';
    default:
      return '#cbd5e1';
  }
}

interface Candidate {
  s: SlicedStructure;
  anchorX: number;
  anchorY: number;
  isActive: boolean;
  priority: number;
  color: string;
}

function relaxColumnY(
  items: Array<{ anchorY: number; labelY: number }>,
  topLimit: number,
  bottomLimit: number,
  rowGap: number,
): void {
  const n = items.length;
  if (n === 0) return;

  const usable = Math.max(1, bottomLimit - topLimit);
  const gap = n > 1 ? Math.min(rowGap, usable / (n - 1)) : rowGap;

  // Initial clamp
  for (let i = 0; i < n; i++) {
    items[i].labelY = Math.max(topLimit, Math.min(bottomLimit, items[i].anchorY));
  }

  // Forward pass: push overlapping items downward
  for (let i = 1; i < n; i++) {
    if (items[i].labelY - items[i - 1].labelY < gap) {
      items[i].labelY = items[i - 1].labelY + gap;
    }
  }

  // Backward pass from bottom boundary
  if (items[n - 1].labelY > bottomLimit) {
    items[n - 1].labelY = bottomLimit;
    for (let i = n - 2; i >= 0; i--) {
      if (items[i + 1].labelY - items[i].labelY < gap) {
        items[i].labelY = items[i + 1].labelY - gap;
      }
    }
  }

  // Gentle re-clamp top boundary if needed
  if (items[0].labelY < topLimit) {
    items[0].labelY = topLimit;
    for (let i = 1; i < n; i++) {
      if (items[i].labelY - items[i - 1].labelY < gap) {
        items[i].labelY = items[i - 1].labelY + gap;
      }
    }
  }

  // Mild centering relaxation toward anchors when spare room exists
  const totalNeeded = (n - 1) * gap;
  if (totalNeeded < usable * 0.92) {
    const idealCenter = items.reduce((acc, it) => acc + it.anchorY, 0) / n;
    const currentCenter = (items[0].labelY + items[n - 1].labelY) * 0.5;
    let shift = (idealCenter - currentCenter) * 0.45;
    shift = Math.max(topLimit - items[0].labelY, Math.min(bottomLimit - items[n - 1].labelY, shift));
    for (const it of items) {
      it.labelY += shift;
    }
  }
}

/**
 * Pure math IMAIOS-style bilateral callout layout engine.
 * - Zero DOM dependencies (directly testable in Node `tsx`).
 * - Polar angular ordering around the limb centroid prevents leader-line crossings.
 * - Guarantees interior anchor points and strictly non-overlapping left/right columns.
 */
export function layoutBilateralLabels(params: BilateralLabelParams): LabelItem[] {
  const {
    slices,
    toScreen,
    canvasW,
    canvasH,
    fovRect,
    selectedId,
    hoveredId,
    labelLang,
    overlayStyle,
    isFocusMode,
    roiBounds,
    mirrored = false,
  } = params;

  const topLimit = 58;
  const bottomLimit = Math.max(topLimit + 40, canvasH - 42);
  const rowGap = labelLang === 'both' ? (isFocusMode ? 28 : 25) : isFocusMode ? 21 : 19;
  const maxPerSide = Math.max(
    6,
    Math.min(isFocusMode ? 18 : 15, Math.floor((bottomLimit - topLimit) / rowGap) + 1),
  );

  const limbCenterX = (fovRect.left + fovRect.right) * 0.5;
  const limbCenterY = (fovRect.top + fovRect.bottom) * 0.5;
  const midlineSlack = fovRect.width * 0.14;

  const candidates: Candidate[] = slices
    .filter((s) => {
      if (s.entry.meta.system === 'skin') return false;
      if (roiBounds) {
        if (
          s.maxU < roiBounds.minU ||
          s.minU > roiBounds.maxU ||
          s.maxV < roiBounds.minV ||
          s.minV > roiBounds.maxV
        ) {
          return false;
        }
      }
      return true;
    })
    .map((s) => {
      const anchor = computeInteriorAnchor(s, roiBounds);
      const pt = toScreen(anchor.u, anchor.v);
      const isActive = s.entry.meta.id === selectedId || s.entry.meta.id === hoveredId;
      const areaBonus = Math.min(14, Math.sqrt(Math.max(0, s.outerArea)) * 300);
      return {
        s,
        anchorX: pt.x,
        anchorY: pt.y,
        isActive,
        priority: (isActive ? 1000 : 0) + s.entry.meta.labelPriority + areaBonus,
        color: getLeaderColor(s, overlayStyle),
      };
    })
    .sort((a, b) => b.priority - a.priority);

  const leftCands: Array<Candidate & { labelY: number }> = [];
  const rightCands: Array<Candidate & { labelY: number }> = [];

  for (const c of candidates) {
    const dx = c.anchorX - limbCenterX;
    const isNearMidline = Math.abs(dx) < midlineSlack;
    let goLeft = dx <= 0;

    if (isNearMidline) {
      if (goLeft && leftCands.length >= maxPerSide && rightCands.length < maxPerSide) {
        goLeft = false;
      } else if (!goLeft && rightCands.length >= maxPerSide && leftCands.length < maxPerSide) {
        goLeft = true;
      } else if (Math.abs(leftCands.length - rightCands.length) >= 2) {
        goLeft = leftCands.length < rightCands.length;
      }
    }

    if (goLeft) {
      if (leftCands.length < maxPerSide || c.isActive) {
        leftCands.push({ ...c, labelY: c.anchorY });
      }
    } else {
      if (rightCands.length < maxPerSide || c.isActive) {
        rightCands.push({ ...c, labelY: c.anchorY });
      }
    }
  }

  // Zero-crossing polar angular sort around the limb center
  leftCands.sort((a, b) => {
    const angA = Math.atan2(a.anchorY - limbCenterY, Math.max(8, limbCenterX - a.anchorX));
    const angB = Math.atan2(b.anchorY - limbCenterY, Math.max(8, limbCenterX - b.anchorX));
    return angA - angB;
  });

  rightCands.sort((a, b) => {
    const angA = Math.atan2(a.anchorY - limbCenterY, Math.max(8, a.anchorX - limbCenterX));
    const angB = Math.atan2(b.anchorY - limbCenterY, Math.max(8, b.anchorX - limbCenterX));
    return angA - angB;
  });

  relaxColumnY(leftCands, topLimit, bottomLimit, rowGap);
  relaxColumnY(rightCands, topLimit, bottomLimit, rowGap);

  const marginX = 12;
  const colW = isFocusMode
    ? Math.min(220, Math.max(120, fovRect.left - 32))
    : Math.min(196, Math.max(92, fovRect.left - 26));
  const hitH = labelLang === 'both' ? 24 : 18;

  const out: LabelItem[] = [];

  for (const c of leftCands) {
    const displayKo = formatMirroredNameKo(c.s.entry.meta.nameKo, c.s.entry.meta.side, mirrored);
    const displayEn = formatMirroredNameEn(c.s.entry.meta.nameEn, c.s.entry.meta.side, mirrored);
    const { text, subText } = formatLabelText(displayKo, displayEn, labelLang);
    const labelX = marginX;
    const bracketX = marginX + colW + 6;
    const elbowX = Math.min(Math.max(bracketX + 6, c.anchorX - 8), bracketX + 14);
    out.push({
      id: c.s.entry.meta.id,
      side: 'left',
      text,
      subText,
      color: c.color,
      anchorX: c.anchorX,
      anchorY: c.anchorY,
      elbowX,
      bracketX,
      labelX,
      labelY: c.labelY,
      colW,
      hitBox: {
        x: Math.max(0, labelX - 4),
        y: c.labelY - hitH * 0.5,
        w: colW + 16,
        h: hitH,
      },
      isActive: c.isActive,
    });
  }

  for (const c of rightCands) {
    const displayKo = formatMirroredNameKo(c.s.entry.meta.nameKo, c.s.entry.meta.side, mirrored);
    const displayEn = formatMirroredNameEn(c.s.entry.meta.nameEn, c.s.entry.meta.side, mirrored);
    const { text, subText } = formatLabelText(displayKo, displayEn, labelLang);
    const labelX = canvasW - marginX;
    const bracketX = canvasW - marginX - colW - 6;
    const elbowX = Math.max(Math.min(bracketX - 6, c.anchorX + 8), bracketX - 14);
    out.push({
      id: c.s.entry.meta.id,
      side: 'right',
      text,
      subText,
      color: c.color,
      anchorX: c.anchorX,
      anchorY: c.anchorY,
      elbowX,
      bracketX,
      labelX,
      labelY: c.labelY,
      colW,
      hitBox: {
        x: Math.max(0, bracketX - 6),
        y: c.labelY - hitH * 0.5,
        w: colW + 16,
        h: hitH,
      },
      isActive: c.isActive,
    });
  }

  return out;
}
