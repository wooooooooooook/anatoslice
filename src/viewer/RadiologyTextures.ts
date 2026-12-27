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
