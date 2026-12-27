import type {
  AnatomySystem,
  CTWindow,
  MRISequence,
  SliceAxis,
  SlicedStructure,
  Vec2,
} from '../anatomy/types.ts';
import {
  getCTNoisePattern,
  getMRINoisePattern,
  getUSMusclePattern,
  getUSSpecklePattern,
} from './RadiologyTextures.ts';

export interface RadiologyTransform {
  toScreen: (u: number, v: number) => { x: number; y: number };
  scale: number;
  width: number;
  height: number;
}

const RAD_ORDER: AnatomySystem[] = ['muscle', 'ligament', 'bone', 'vein', 'artery', 'nerve'];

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

function drawTelemetry(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  accent = 'rgba(203, 213, 225, 0.85)',
): void {
  ctx.save();
  ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  let y = 10;
  for (let i = 0; i < lines.length; i++) {
    ctx.fillStyle = i === 0 ? accent : 'rgba(148, 163, 184, 0.78)';
    ctx.fillText(lines[i], 12, y);
    y += 13;
  }
  ctx.restore();
}

function formatAxisLevel(axis: SliceAxis, pos: number): string {
  const ch = axis === 'axial' ? 'Y' : axis === 'sagittal' ? 'X' : 'Z';
  return `${ch}=${(pos * 100).toFixed(1)} cm`;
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
      } else if (sys === 'ligament') {
        ctx.fillStyle = isBoneWin ? '#383d47' : '#858d99';
        ctx.fill('evenodd');
        ctx.strokeStyle = isBoneWin ? '#262b33' : '#323741';
        ctx.lineWidth = 0.85;
        ctx.stroke();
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
      `120 kVp · ${formatAxisLevel(axis, pos)}`,
      'Simulated Reconstruction',
    ],
    '#e2e8f0',
  );
}

// ==================== 2. MRI RENDERER (T1 / T2 Fat-Suppressed) ====================

export function renderMRIBase(
  ctx: CanvasRenderingContext2D,
  tf: RadiologyTransform,
  skinEnvelope: Vec2[],
  allSlices: SlicedStructure[],
  mriSequence: MRISequence,
  axis: SliceAxis,
  pos: number,
): void {
  const { width, height, toScreen, scale } = tf;

  ctx.fillStyle = '#030407';
  ctx.fillRect(0, 0, width, height);

  const isT1 = mriSequence === 't1';

  // Subcutaneous fat: bright hyperintense on T1, suppressed dark on T2-FS
  if (skinEnvelope.length >= 3) {
    ctx.save();
    traceClosedPolygon(ctx, skinEnvelope, toScreen);
    ctx.fillStyle = isT1 ? '#dde2e9' : '#1a1f28';
    ctx.fill();
    ctx.strokeStyle = isT1 ? '#181d25' : '#3a4250';
    ctx.lineWidth = 2.0;
    ctx.stroke();
    ctx.restore();
  }

  for (const sys of RAD_ORDER) {
    for (const s of allSlices) {
      if (s.entry.meta.system !== sys) continue;
      ctx.save();
      traceLoops(ctx, s, toScreen);

      if (sys === 'muscle') {
        ctx.fillStyle = isT1 ? '#565c67' : '#3e4552';
        ctx.fill('evenodd');
        // Thin bright intermuscular fatty septa on T1, subtle fluid rim on T2-FS
        ctx.strokeStyle = isT1 ? 'rgba(220, 226, 235, 0.52)' : 'rgba(130, 148, 174, 0.25)';
        ctx.lineWidth = isT1 ? 1.35 : 0.9;
        ctx.stroke();
      } else if (sys === 'ligament') {
        // Collagen/tendons/ligaments: signal-void black on both T1 and T2
        ctx.fillStyle = isT1 ? '#0b0e13' : '#06080c';
        ctx.fill('evenodd');
        ctx.strokeStyle = isT1 ? 'rgba(220, 226, 235, 0.28)' : 'rgba(100, 118, 142, 0.22)';
        ctx.lineWidth = 0.7;
        ctx.stroke();
      } else if (sys === 'bone') {
        // T1: hyperintense fatty marrow inside jet-black cortical rim
        // T2-FS: fat-suppressed dark marrow inside jet-black cortical rim
        ctx.fillStyle = isT1 ? '#d8dde6' : '#202630';
        ctx.fill('evenodd');
        if (s.outerArea > 2.5e-5) {
          ctx.save();
          ctx.clip('evenodd');
          const c = toScreen(s.centroid.u, s.centroid.v);
          const r = Math.max(4, Math.sqrt(s.outerArea / Math.PI) * scale);
          const grad = ctx.createRadialGradient(c.x, c.y, r * 0.08, c.x, c.y, r * 0.92);
          if (isT1) {
            grad.addColorStop(0, '#e5eaf0');
            grad.addColorStop(0.68, '#cfd6e0');
            grad.addColorStop(0.86, '#141820');
            grad.addColorStop(1, '#080a0e');
          } else {
            grad.addColorStop(0, '#2a3240');
            grad.addColorStop(0.68, '#1b212b');
            grad.addColorStop(0.88, '#090c11');
            grad.addColorStop(1, '#05070a');
          }
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, width, height);
          ctx.restore();
        }
        ctx.strokeStyle = isT1 ? '#080a0e' : '#06080c';
        ctx.lineWidth = 3.2;
        ctx.stroke();
      } else if (sys === 'vein' || sys === 'artery') {
        if (isT1) {
          // Dark flow void with faint bright perivascular fat halo
          ctx.strokeStyle = 'rgba(220, 226, 235, 0.55)';
          ctx.lineWidth = 2.0;
          ctx.stroke();
          ctx.fillStyle = '#12161e';
          ctx.fill('evenodd');
        } else {
          // T2-FS bright fluid/slow-flow highlight
          ctx.fillStyle = sys === 'artery' ? '#c8d6ea' : '#b4c2d6';
          ctx.fill('evenodd');
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
      } else if (sys === 'nerve') {
        if (isT1) {
          ctx.fillStyle = '#8d96a6';
          ctx.fill('evenodd');
          ctx.strokeStyle = 'rgba(225, 230, 238, 0.5)';
          ctx.lineWidth = 1.0;
          ctx.stroke();
        } else {
          // Classic T2 MR neurography highlight
          ctx.fillStyle = '#d0dcf0';
          ctx.fill('evenodd');
          ctx.strokeStyle = 'rgba(240, 248, 255, 0.55)';
          ctx.lineWidth = 1.1;
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  // Subtle Rician MRI grain clipped inside body envelope
  if (skinEnvelope.length >= 3) {
    const noise = getMRINoisePattern(ctx);
    if (noise) {
      ctx.save();
      traceClosedPolygon(ctx, skinEnvelope, toScreen);
      ctx.clip();
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = noise;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }
  }

  drawTelemetry(
    ctx,
    [
      isT1 ? 'MRI · 3.0T · T1-TSE' : 'MRI · 3.0T · T2-FS STIR',
      `${isT1 ? 'Fat: Bright · Cortex: Void' : 'Fat: Suppressed · Fluid/Nerve: High'}`,
      formatAxisLevel(axis, pos),
    ],
    '#bfdbfe',
  );
}

// ==================== 3. MSK ULTRASOUND (Linear Array + Acoustic Shadows + Doppler) ====================

interface ProbePose {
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

function computeProbePose(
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

function fovQuad(pose: ProbePose): Vec2[] {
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
      } else if (sys === 'ligament') {
        ctx.fillStyle = '#dce3ec';
        ctx.fill('evenodd');
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.lineWidth = 0.9;
        ctx.stroke();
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

  // 5. Subtle depth tick marks along right edge of US beam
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
      ctx.fillText(`${dCm}`, tickIn.x - 3, tickIn.y);
    }
  }
  ctx.restore();

  ctx.restore(); // End FOV clip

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
      `Probe ${Math.round(usAngleDeg)}° · ${formatAxisLevel(axis, pos)}`,
    ],
    '#7dd3fc',
  );
}
