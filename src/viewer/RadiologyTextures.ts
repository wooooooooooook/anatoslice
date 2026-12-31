/**
 * Deterministic seeded PRNG (Mulberry32) so procedural radiology noise tiles
 * never flicker between frames.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const patternCache = new Map<string, CanvasPattern | null>();

function buildTile(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, rand: () => number) => void,
  seed: number,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    draw(ctx, mulberry32(seed));
  }
  return canvas;
}

function getOrCreate(
  key: string,
  targetCtx: CanvasRenderingContext2D,
  factory: () => HTMLCanvasElement,
): CanvasPattern | null {
  if (patternCache.has(key)) return patternCache.get(key) ?? null;
  const tile = factory();
  const pat = targetCtx.createPattern(tile, 'repeat');
  patternCache.set(key, pat);
  return pat;
}

/** Fine diagnostic CT quantum mottle grain */
export function getCTNoisePattern(targetCtx: CanvasRenderingContext2D): CanvasPattern | null {
  return getOrCreate('ct_noise', targetCtx, () =>
    buildTile(
      128,
      (ctx, rand) => {
        const img = ctx.createImageData(128, 128);
        const d = img.data;
        for (let i = 0; i < d.length; i += 4) {
          const n = (rand() + rand() - 1) * 18;
          const v = n >= 0 ? 255 : 0;
          d[i] = v;
          d[i + 1] = v;
          d[i + 2] = v;
          d[i + 3] = Math.min(255, Math.abs(n) * 1.45);
        }
        ctx.putImageData(img, 0, 0);
      },
      104729,
    ),
  );
}

/** Subtle Rician MRI grain */
export function getMRINoisePattern(targetCtx: CanvasRenderingContext2D): CanvasPattern | null {
  return getOrCreate('mri_noise', targetCtx, () =>
    buildTile(
      128,
      (ctx, rand) => {
        const img = ctx.createImageData(128, 128);
        const d = img.data;
        for (let i = 0; i < d.length; i += 4) {
          const r = rand() * rand();
          d[i] = 220;
          d[i + 1] = 228;
          d[i + 2] = 240;
          d[i + 3] = Math.round(r * 24);
        }
        ctx.putImageData(img, 0, 0);
      },
      229937,
    ),
  );
}

/** Classic ultrasound multiplicative speckle texture */
export function getUSSpecklePattern(targetCtx: CanvasRenderingContext2D): CanvasPattern | null {
  return getOrCreate('us_speckle', targetCtx, () =>
    buildTile(
      128,
      (ctx, rand) => {
        const img = ctx.createImageData(128, 128);
        const d = img.data;
        // Slight horizontal smearing characteristic of linear-array US PSF
        for (let y = 0; y < 128; y++) {
          let prev = rand();
          for (let x = 0; x < 128; x++) {
            const cur = prev * 0.42 + rand() * 0.58;
            prev = cur;
            const i = (y * 128 + x) * 4;
            const lum = cur > 0.5 ? 255 : 0;
            d[i] = lum;
            d[i + 1] = lum;
            d[i + 2] = lum;
            d[i + 3] = Math.round(Math.abs(cur - 0.5) * 68);
          }
        }
        ctx.putImageData(img, 0, 0);
      },
      384719,
    ),
  );
}

/** Musculoskeletal "starry-night" echogenic perimysial stippling inside muscles */
export function getUSMusclePattern(targetCtx: CanvasRenderingContext2D): CanvasPattern | null {
  return getOrCreate('us_muscle', targetCtx, () =>
    buildTile(
      96,
      (ctx, rand) => {
        ctx.fillStyle = '#252b34';
        ctx.fillRect(0, 0, 96, 96);
        // Subtle dark fascicle background variation
        for (let i = 0; i < 65; i++) {
          const x = rand() * 96;
          const y = rand() * 96;
          const r = 1.6 + rand() * 3.4;
          ctx.fillStyle = `rgba(14, 18, 24, ${0.22 + rand() * 0.35})`;
          ctx.beginPath();
          ctx.ellipse(x, y, r * 1.25, r * 0.72, (rand() - 0.5) * 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
        // Bright echogenic perimysial connective-tissue flecks ("starry night")
        for (let i = 0; i < 82; i++) {
          const x = rand() * 96;
          const y = rand() * 96;
          const w = 1.2 + rand() * 3.8;
          const h = 0.7 + rand() * 1.2;
          const alpha = 0.28 + rand() * 0.45;
          ctx.fillStyle = `rgba(196, 206, 220, ${alpha})`;
          ctx.beginPath();
          ctx.ellipse(x, y, w, h, (rand() - 0.5) * 0.35, 0, Math.PI * 2);
          ctx.fill();
        }
      },
      519823,
    ),
  );
}

/** 3T T1-weighted subcutaneous fat lobules with delicate fibrous septa */
export function getMRISubcutFatPattern(targetCtx: CanvasRenderingContext2D): CanvasPattern | null {
  return getOrCreate('mri_subcut_fat_t1', targetCtx, () =>
    buildTile(
      128,
      (ctx, rand) => {
        ctx.fillStyle = '#e3e6ec';
        ctx.fillRect(0, 0, 128, 128);

        // Subtle lobular intensity variation
        for (let i = 0; i < 42; i++) {
          const x = rand() * 128;
          const y = rand() * 128;
          const rx = 6 + rand() * 14;
          const ry = 5 + rand() * 10;
          ctx.fillStyle =
            rand() > 0.45
              ? `rgba(255, 255, 255, ${0.14 + rand() * 0.16})`
              : `rgba(182, 190, 204, ${0.14 + rand() * 0.14})`;
          ctx.beginPath();
          ctx.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
          ctx.fill();
        }

        // Delicate curved dark fibrous connective septa/trabeculae (Camper/Scarpa feel)
        ctx.lineCap = 'round';
        for (let i = 0; i < 46; i++) {
          const x0 = rand() * 128;
          const y0 = rand() * 128;
          const len = 10 + rand() * 24;
          const ang = rand() * Math.PI * 2;
          const cx = x0 + Math.cos(ang + 0.5) * (len * 0.5);
          const cy = y0 + Math.sin(ang + 0.5) * (len * 0.5);
          const x1 = x0 + Math.cos(ang) * len;
          const y1 = y0 + Math.sin(ang) * len;
          ctx.strokeStyle = `rgba(74, 82, 96, ${0.18 + rand() * 0.24})`;
          ctx.lineWidth = 0.7 + rand() * 0.85;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.quadraticCurveTo(cx, cy, x1, y1);
          ctx.stroke();
        }
      },
      741253,
    ),
  );
}

/** Skeletal muscle MRI parenchyma with subtle intramuscular fatty marbling */
export function getMRIMusclePattern(
  targetCtx: CanvasRenderingContext2D,
  isT1: boolean,
): CanvasPattern | null {
  const key = isT1 ? 'mri_muscle_t1' : 'mri_muscle_t2fs';
  return getOrCreate(key, targetCtx, () =>
    buildTile(
      128,
      (ctx, rand) => {
        ctx.fillStyle = isT1 ? '#515660' : '#343b47';
        ctx.fillRect(0, 0, 128, 128);

        // Dark fascicle micro-variation
        for (let i = 0; i < 75; i++) {
          const x = rand() * 128;
          const y = rand() * 128;
          const rx = 2.5 + rand() * 6.5;
          const ry = 1.8 + rand() * 4.0;
          ctx.fillStyle = isT1
            ? `rgba(42, 46, 54, ${0.14 + rand() * 0.18})`
            : `rgba(22, 27, 36, ${0.18 + rand() * 0.22})`;
          ctx.beginPath();
          ctx.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
          ctx.fill();
        }

        // Fine perimysial fatty marbling streaks (bright on T1, faint fluid specks on T2-FS)
        ctx.lineCap = 'round';
        for (let i = 0; i < 64; i++) {
          const x0 = rand() * 128;
          const y0 = rand() * 128;
          const len = 3 + rand() * 10;
          const ang = (rand() - 0.5) * Math.PI;
          const x1 = x0 + Math.cos(ang) * len;
          const y1 = y0 + Math.sin(ang) * len;
          ctx.strokeStyle = isT1
            ? `rgba(205, 212, 224, ${0.18 + rand() * 0.22})`
            : `rgba(116, 134, 160, ${0.10 + rand() * 0.12})`;
          ctx.lineWidth = isT1 ? 0.55 + rand() * 0.65 : 0.5 + rand() * 0.5;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();
        }

        // Bright pinpoint fat/perimysial stipples on T1
        if (isT1) {
          for (let i = 0; i < 48; i++) {
            const x = rand() * 128;
            const y = rand() * 128;
            const r = 0.7 + rand() * 1.3;
            ctx.fillStyle = `rgba(218, 225, 236, ${0.16 + rand() * 0.2})`;
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      },
      isT1 ? 824119 : 913457,
    ),
  );
}

/** Mottled cancellous bone marrow tile (bright yellow marrow on T1, suppressed dark on T2-FS) */
export function getMRIMarrowPattern(
  targetCtx: CanvasRenderingContext2D,
  isT1: boolean,
): CanvasPattern | null {
  const key = isT1 ? 'mri_marrow_t1' : 'mri_marrow_t2fs';
  return getOrCreate(key, targetCtx, () =>
    buildTile(
      64,
      (ctx, rand) => {
        ctx.fillStyle = isT1 ? '#dde2e9' : '#1b222e';
        ctx.fillRect(0, 0, 64, 64);

        for (let i = 0; i < 85; i++) {
          const x = rand() * 64;
          const y = rand() * 64;
          const r = 0.8 + rand() * 2.2;
          if (isT1) {
            ctx.fillStyle =
              rand() > 0.42
                ? `rgba(110, 118, 132, ${0.14 + rand() * 0.22})`
                : `rgba(255, 255, 255, ${0.18 + rand() * 0.22})`;
          } else {
            ctx.fillStyle =
              rand() > 0.48
                ? `rgba(10, 14, 20, ${0.22 + rand() * 0.28})`
                : `rgba(68, 82, 106, ${0.14 + rand() * 0.20})`;
          }
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      },
      isT1 ? 612337 : 673811,
    ),
  );
}

/** Subtle Rician grain inside MRI FOV box */
export function getMRIFovNoisePattern(targetCtx: CanvasRenderingContext2D): CanvasPattern | null {
  return getOrCreate('mri_fov_noise', targetCtx, () =>
    buildTile(
      128,
      (ctx, rand) => {
        const img = ctx.createImageData(128, 128);
        const d = img.data;
        for (let i = 0; i < d.length; i += 4) {
          const r = (rand() + rand()) * 0.5;
          const lum = r > 0.5 ? 232 : 12;
          d[i] = lum;
          d[i + 1] = lum;
          d[i + 2] = r > 0.5 ? 245 : 18;
          d[i + 3] = Math.round(Math.abs(r - 0.5) * 44);
        }
        ctx.putImageData(img, 0, 0);
      },
      481927,
    ),
  );
}
