import type {
  AnatomySystem,
  CTWindow,
  MRISequence,
  SliceBasis,
  SlicedStructure,
  Vec2,
} from '../anatomy/types.ts';
import {
  computeProbePose,
  drawTelemetry,
  drawUSProbeOverlay,
  formatAxisLevel,
  fovQuad,
  type FovRect,
  type RadiologyTransform,
} from './RadiologyRenderer.ts';

const RAD_ORDER: AnatomySystem[] = ['muscle', 'tendon', 'ligament', 'bone', 'vein', 'artery', 'nerve'];
const MAX_GL_DIM = 2048;

// Discrete Tissue Class IDs encoded into the R channel (0 = Air, sampled with NEAREST only!).
const CLS_SUBCUT_FAT = 20;
const CLS_MUSCLE = 45;
const CLS_TENDON = 75;
const CLS_LIGAMENT = 95;
const CLS_HOLLOW_FASCIA = 105;
const CLS_FIBRO = 115;
const CLS_DISC = 135;
const CLS_FAT_PAD = 155;
const CLS_BONE_CORTEX = 180;
const CLS_BONE_MARROW = 200;
const CLS_VEIN = 220;
const CLS_ARTERY = 235;
const CLS_NERVE = 250;

function hashIdByte(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 254) + 1; // 1..254
}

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

const VERT_SRC = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;

uniform sampler2D uMaskTex;
uniform sampler2D uBeamTex;
uniform vec2 uViewportCss;   // CSS pixel size (width, height)
uniform vec2 uMaskSize;      // Backing texture size in pixels
uniform vec2 uCenterPx;      // CSS px center (cx, cy)
uniform vec2 uMidUV;         // Plane mid (u, v) in meters
uniform float uScale;        // CSS px per meter
uniform float uMirrored;     // 1.0 or -1.0
uniform vec3 uOrigin;
uniform vec3 uAxisU;
uniform vec3 uAxisV;
uniform int uModality;       // 0=CT, 1=MRI, 2=US
uniform int uSubMode;        // CT: 0=soft,1=bone | MRI: 0=t1,1=t2fs | US: 0=bmode,1=doppler
uniform vec4 uFovRect;       // (left, top, right, bottom) CSS px
uniform vec2 uProbeContact;  // plane (u, v) meters
uniform vec2 uProbeInward;   // normalized plane dir
uniform vec2 uProbeLat;      // normalized plane dir
uniform float uProbeDepth;   // meters

in vec2 vUv;
out vec4 outColor;

// === Compact 3D Hash / Value-Gradient Noise / Worley (world meters) ===
float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

vec3 hash33(vec3 p) {
  p = vec3(
    dot(p, vec3(127.1, 311.7, 74.7)),
    dot(p, vec3(269.5, 183.3, 246.1)),
    dot(p, vec3(113.5, 271.9, 124.6))
  );
  return fract(sin(p) * 43758.5453123);
}

float noise3D(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);

  float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));

  float nx00 = mix(n000, n100, u.x);
  float nx10 = mix(n010, n110, u.x);
  float nx01 = mix(n001, n101, u.x);
  float nx11 = mix(n011, n111, u.x);
  float nxy0 = mix(nx00, nx10, u.y);
  float nxy1 = mix(nx01, nx11, u.y);
  return mix(nxy0, nxy1, u.z);
}

float fbm3(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * noise3D(p);
    p = p * 2.07 + vec3(17.1, 31.7, 11.3);
    a *= 0.5;
  }
  return v;
}

// Returns (F1, F2 - F1) for crisp adipose lobules, trabecular marrow & nerve fascicles
vec2 worley3D(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  float d1 = 8.0;
  float d2 = 8.0;
  for (int z = -1; z <= 1; z++) {
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec3 g = vec3(float(x), float(y), float(z));
        vec3 o = hash33(i + g);
        vec3 r = g + o - f;
        float d = dot(r, r);
        if (d < d1) {
          d2 = d1;
          d1 = d;
        } else if (d < d2) {
          d2 = d;
        }
      }
    }
  }
  return vec2(sqrt(d1), sqrt(d2) - sqrt(d1));
}

int decodeClass(float rByte) {
  int v = int(floor(rByte * 255.0 + 0.5));
  if (v < 10) return 0;     // air
  if (v < 32) return 20;    // subcut fat
  if (v < 60) return 45;    // muscle
  if (v < 85) return 75;    // tendon
  if (v < 100) return 95;   // ligament
  if (v < 110) return 105;  // hollow fascia
  if (v < 125) return 115;  // fibrocartilage
  if (v < 145) return 135;  // intervertebral disc
  if (v < 168) return 155;  // fat pad
  if (v < 190) return 180;  // bone cortex
  if (v < 210) return 200;  // bone marrow
  if (v < 228) return 220;  // vein
  if (v < 243) return 235;  // artery
  return 250;               // nerve
}

vec3 shadeMRI(int cls, float edge, float h, float bodyA, vec3 wp, vec2 cssPx) {
  bool isT1 = (uSubMode == 0);
  // Clip outside FOV rect cleanly to pure diagnostic black for bilateral callout columns
  if (cssPx.x < uFovRect.x || cssPx.x > uFovRect.z || cssPx.y < uFovRect.y || cssPx.y > uFovRect.w) {
    return vec3(0.0);
  }

  float lum = isT1 ? 0.068 : 0.045;
  vec3 tint = isT1 ? vec3(0.98, 0.99, 1.02) : vec3(0.94, 0.98, 1.05);

  if (cls == 20 || cls == 155) {
    // Subcutaneous adipose / Hoffa fat pad: 3D Worley lobules + curved fibrous septa
    vec2 w = worley3D(wp * 195.0);
    float septa = 1.0 - smoothstep(0.03, 0.14, w.y);
    float cell = fbm3(wp * 340.0);
    if (isT1) {
      lum = mix(0.82, 0.95, cell) - septa * 0.24;
      lum = mix(lum, 0.10, smoothstep(0.55, 0.98, edge) * 0.72);
    } else {
      lum = mix(0.075, 0.125, cell) + septa * 0.025;
      lum = mix(lum, 0.19, smoothstep(0.55, 0.98, edge) * 0.45);
    }
  } else if (cls == 45) {
    // Skeletal muscle: per-muscle rotated anisotropic 3D fascicles + intermuscular fatty septa
    float ang = h * 6.2831853;
    float ca = cos(ang), sa = sin(ang);
    vec3 mp = vec3(wp.x * ca - wp.z * sa, wp.y * 0.42, wp.x * sa + wp.z * ca);
    float marble = fbm3(mp * 290.0 + vec3(h * 11.0));
    vec2 fasc = worley3D(mp * 460.0 + vec3(h * 7.0));
    float perimysium = 1.0 - smoothstep(0.02, 0.12, fasc.y);
    float toneShift = (h - 0.5) * 0.085;
    if (isT1) {
      lum = 0.305 + (marble - 0.5) * 0.085 + perimysium * 0.085 + toneShift;
      lum = mix(lum, 0.84, smoothstep(0.25, 0.92, edge) * 0.72);
    } else {
      lum = 0.205 + (marble - 0.5) * 0.055 + perimysium * 0.025 + toneShift * 0.45;
      lum = mix(lum, 0.44, smoothstep(0.35, 0.95, edge) * 0.34);
    }
  } else if (cls == 75 || cls == 95) {
    // Dense collagen tendon / ligament: classic MRI signal-void with faint fibrillar anisotropy
    float fib = fbm3(vec3(wp.x * 780.0, wp.y * 140.0, wp.z * 780.0));
    lum = (isT1 ? 0.026 : 0.018) + fib * 0.028;
    if (isT1) lum = mix(lum, 0.80, smoothstep(0.45, 0.96, edge) * 0.52);
    else lum = mix(lum, 0.38, smoothstep(0.45, 0.96, edge) * 0.30);
  } else if (cls == 105) {
    // Hollow deep fascia / intermuscular septum ring
    lum = isT1 ? 0.045 : 0.032;
  } else if (cls == 115) {
    // Fibrocartilage (meniscus / labrum / symphysis)
    float fib = fbm3(wp * 420.0);
    lum = (isT1 ? 0.065 : 0.045) + fib * 0.04;
    if (edge > 0.5) lum = mix(lum, isT1 ? 0.65 : 0.32, 0.35);
  } else if (cls == 135) {
    // Intervertebral disc (dark annulus, bright hydrated nucleus on T2-FS)
    float hyd = fbm3(wp * 260.0);
    if (isT1) {
      lum = 0.14 + hyd * 0.08;
    } else {
      float core = 1.0 - smoothstep(0.18, 0.72, edge);
      lum = mix(0.16, 0.76, core) + (hyd - 0.5) * 0.10;
    }
  } else if (cls == 180) {
    // Cortical bone wall: jet-black signal void
    float grain = noise3D(wp * 650.0);
    lum = 0.018 + grain * 0.016;
  } else if (cls == 200) {
    // Cancellous trabecular marrow: 3D trabecular network
    vec2 trab = worley3D(wp * 340.0);
    float mesh = 1.0 - smoothstep(0.05, 0.22, trab.y);
    float n = fbm3(wp * 520.0);
    if (isT1) {
      lum = mix(0.76, 0.93, n) - mesh * 0.28;
    } else {
      lum = mix(0.08, 0.15, n) - mesh * 0.035;
    }
  } else if (cls == 220 || cls == 235) {
    // Vessels: T1 dark flow-void + perivascular fat halo; T2-FS bright fluid/slow-flow
    if (isT1) {
      lum = 0.045 + noise3D(wp * 420.0) * 0.025;
      lum = mix(lum, 0.86, smoothstep(0.42, 0.95, edge) * 0.82);
    } else {
      lum = (cls == 235 ? 0.82 : 0.72) + (noise3D(wp * 320.0) - 0.5) * 0.08;
      tint = vec3(0.92, 0.97, 1.06);
    }
  } else if (cls == 250) {
    // Peripheral nerve: honeycomb fascicles on T1, MR neurography glow on T2-FS
    vec2 fasc = worley3D(vec3(wp.x * 680.0, wp.y * 120.0, wp.z * 680.0));
    float dots = smoothstep(0.18, 0.42, fasc.x);
    if (isT1) {
      lum = mix(0.20, 0.56, dots);
      lum = mix(lum, 0.88, smoothstep(0.42, 0.95, edge) * 0.80);
    } else {
      lum = mix(0.68, 0.90, dots);
      tint = vec3(0.90, 0.96, 1.08);
    }
  }

  // Subtle diagnostic FOV border frame
  float bDist = min(min(cssPx.x - uFovRect.x, uFovRect.z - cssPx.x), min(cssPx.y - uFovRect.y, uFovRect.w - cssPx.y));
  if (bDist < 1.2) {
    lum = max(lum, 0.09);
  }

  // Rician MRI grain anchored in 3D + screen space
  float g1 = hash31(vec3(cssPx * 0.97, wp.y * 913.0));
  float g2 = hash31(vec3(cssPx * 1.13 + 47.0, wp.y * 719.0));
  float rician = (g1 + g2 - 1.0) * (cls == 0 ? 0.022 : 0.030);
  lum = clamp(lum + rician, 0.0, 1.0);

  return clamp(vec3(lum) * tint, 0.0, 1.0);
}

vec3 shadeCT(int cls, float edge, float h, float bodyA, vec3 wp, vec2 cssPx) {
  bool isBoneWin = (uSubMode == 1);
  if (cls == 0) {
    return vec3(0.008, 0.011, 0.018);
  }

  float hu = -1000.0;
  float tex = fbm3(wp * 320.0) - 0.5;
  vec2 trab = worley3D(wp * 310.0);

  if (cls == 20 || cls == 155) {
    hu = -98.0 + tex * 28.0 + smoothstep(0.6, 0.98, edge) * 55.0;
  } else if (cls == 45) {
    hu = 52.0 + tex * 18.0 + (h - 0.5) * 10.0;
    hu = mix(hu, -35.0, smoothstep(0.5, 0.95, edge) * 0.35);
  } else if (cls == 75) {
    hu = 104.0 + tex * 20.0;
  } else if (cls == 95 || cls == 115 || cls == 135) {
    hu = 82.0 + tex * 22.0;
  } else if (cls == 105) {
    hu = 68.0 + tex * 14.0;
  } else if (cls == 180) {
    hu = 1280.0 + tex * 220.0;
  } else if (cls == 200) {
    float mesh = 1.0 - smoothstep(0.05, 0.24, trab.y);
    hu = 210.0 + mesh * 260.0 + tex * 90.0;
  } else if (cls == 220) {
    hu = 88.0 + tex * 14.0;
  } else if (cls == 235) {
    hu = 218.0 + tex * 18.0; // CTA contrast-enhanced arterial lumen
  } else if (cls == 250) {
    hu = 34.0 + tex * 12.0;
    hu = mix(hu, -70.0, smoothstep(0.55, 0.96, edge) * 0.55);
  }

  float winW = isBoneWin ? 2000.0 : 400.0;
  float winL = isBoneWin ? 500.0 : 40.0;
  float lum = clamp((hu - (winL - winW * 0.5)) / winW, 0.0, 1.0);

  // Subtle CT quantum mottle strictly inside body envelope
  if (bodyA > 0.25) {
    float q1 = hash31(vec3(cssPx * 1.01, wp.y * 511.0));
    float q2 = hash31(vec3(cssPx * 0.89 + 19.0, wp.y * 613.0));
    lum = clamp(lum + (q1 + q2 - 1.0) * 0.036, 0.0, 1.0);
  }

  return vec3(lum) * vec3(0.985, 0.995, 1.015);
}

vec3 shadeUS(int cls, float edge, float h, float maskA, vec3 wp, vec2 planeUV, vec2 cssPx) {
  // maskA encoding in US mode:
  //   0.00 = outside beam (dim blueprint)
  //   0.38 = posterior acoustic shadow
  //   0.82 = blazing hyperechoic near-facing bone cortex
  //   1.00 = active US linear beam
  if (maskA < 0.15) {
    if (cls == 0) return vec3(0.015, 0.022, 0.038);
    if (cls == 180 || cls == 200) return vec3(0.14, 0.16, 0.20);
    return vec3(0.055, 0.068, 0.088);
  }

  vec2 rel = planeUV - uProbeContact;
  float lat = dot(rel, uProbeLat);
  float dep = dot(rel, uProbeInward);
  float tgc = clamp(1.0 - dep / max(0.02, uProbeDepth) * 0.68, 0.22, 1.08);

  if (maskA > 0.72 && maskA < 0.92) {
    // Near-facing hyperechoic cortical bone reflection
    return vec3(0.96, 0.98, 1.0);
  }

  if (maskA > 0.25 && maskA < 0.52) {
    // Pitch-black posterior acoustic shadow behind bone cortex
    float n = hash31(vec3(cssPx * 0.8, wp.y * 401.0));
    return vec3(0.01 + n * 0.015);
  }

  // Anisotropic lateral-smeared ultrasound speckle PSF aligned with probe axes
  vec3 spCoord = vec3(lat * 420.0, dep * 1150.0, wp.y * 280.0);
  float sp = noise3D(spCoord) * 0.62 + noise3D(spCoord * 2.15 + 7.3) * 0.38;
  float speckMul = mix(0.62, 1.44, sp);

  float echo = 0.05;
  vec3 color = vec3(1.0);

  if (cls == 20 || cls == 155) {
    float septa = 1.0 - smoothstep(0.03, 0.13, worley3D(vec3(lat * 180.0, dep * 420.0, wp.y * 180.0)).y);
    echo = 0.14 + septa * 0.28 + smoothstep(0.55, 0.98, edge) * 0.38;
  } else if (cls == 45) {
    // "Starry-night" echogenic perimysial stippling inside hypoechoic muscle fascicles
    vec2 w = worley3D(vec3(lat * 320.0, dep * 560.0, wp.y * 220.0 + h * 9.0));
    float flecks = smoothstep(0.76, 0.95, noise3D(vec3(lat * 640.0, dep * 1450.0, wp.y * 420.0 + h * 17.0)));
    echo = 0.15 + (1.0 - smoothstep(0.04, 0.16, w.y)) * 0.24 + flecks * 0.42;
    echo = mix(echo, 0.86, smoothstep(0.32, 0.94, edge) * 0.72);
  } else if (cls == 75 || cls == 95 || cls == 115 || cls == 135) {
    // Brightly hyperechoic fibrillar collagen tendons/ligaments
    float fib = noise3D(vec3(lat * 320.0, dep * 1400.0, wp.y * 260.0));
    echo = 0.72 + fib * 0.28;
  } else if (cls == 105) {
    echo = 0.88;
  } else if (cls == 180 || cls == 200) {
    echo = 0.02;
  } else if (cls == 220 || cls == 235) {
    echo = 0.015;
    echo = mix(echo, 0.62, smoothstep(0.52, 0.96, edge) * 0.78);
    if (uSubMode == 1) {
      // Color Doppler flow overlay
      float flow = 0.68 + 0.32 * noise3D(vec3(lat * 620.0, dep * 620.0, wp.y * 260.0));
      color = (cls == 235) ? vec3(0.95, 0.24, 0.24) * flow : vec3(0.22, 0.54, 0.98) * flow;
      return clamp(color, 0.0, 1.0);
    }
  } else if (cls == 250) {
    // Honeycomb peripheral nerve: bright epineurium + dark fascicles
    vec2 fasc = worley3D(vec3(lat * 720.0, dep * 720.0, wp.y * 160.0));
    echo = mix(0.16, 0.70, smoothstep(0.16, 0.42, fasc.x));
    echo = mix(echo, 0.92, smoothstep(0.45, 0.95, edge) * 0.85);
  }

  float lum = clamp(echo * tgc * speckMul, 0.0, 1.0);
  return vec3(lum) * vec3(0.94, 0.98, 1.03);
}

vec3 evalAt(vec2 cssPx, vec2 uv) {
  vec4 m = texture(uMaskTex, uv);
  int cls = decodeClass(m.r);
  float edge = m.g;
  float h = m.b;
  float a = (uModality == 2) ? texture(uBeamTex, uv).r : m.a;

  float u = uMidUV.x + ((cssPx.x - uCenterPx.x) / uScale) * uMirrored;
  float v = uMidUV.y - ((cssPx.y - uCenterPx.y) / uScale);
  vec3 wp = uOrigin + uAxisU * u + uAxisV * v;

  if (uModality == 0) return shadeCT(cls, edge, h, a, wp, cssPx);
  if (uModality == 1) return shadeMRI(cls, edge, h, a, wp, cssPx);
  return shadeUS(cls, edge, h, a, wp, vec2(u, v), cssPx);
}

void main() {
  // Flip Y because Canvas2D mask uploads top-down (UNPACK_FLIP_Y_WEBGL = true handled on upload)
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  vec2 cssPx = vec2(vUv.x * uViewportCss.x, (1.0 - vUv.y) * uViewportCss.y);

  // 4-tap rotated-grid supersampling over NEAREST class texture:
  // Zero class-ID bleeding across boundaries + crisp anti-aliased tissue edges!
  vec2 dUv = 0.35 / uMaskSize;
  vec2 dPx = 0.35 * (uViewportCss / uMaskSize);
  vec3 c0 = evalAt(cssPx + vec2(-dPx.x, -dPx.y * 0.35), uv + vec2(-dUv.x, -dUv.y * 0.35));
  vec3 c1 = evalAt(cssPx + vec2( dPx.x,  dPx.y * 0.35), uv + vec2( dUv.x,  dUv.y * 0.35));
  vec3 c2 = evalAt(cssPx + vec2(-dPx.x * 0.35,  dPx.y), uv + vec2(-dUv.x * 0.35,  dUv.y));
  vec3 c3 = evalAt(cssPx + vec2( dPx.x * 0.35, -dPx.y), uv + vec2( dUv.x * 0.35, -dUv.y));

  outColor = vec4((c0 + c1 + c2 + c3) * 0.25, 1.0);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    console.warn('RadiologyWebGL shader compile error:', gl.getShaderInfoLog(s));
    gl.deleteShader(s);
    return null;
  }
  return s;
}

export interface RadiologyWebGLParams {
  targetCtx: CanvasRenderingContext2D;
  tf: RadiologyTransform;
  basis: SliceBasis;
  skinEnvelope: Vec2[];
  allSlices: SlicedStructure[];
  modality: 'ct' | 'mri' | 'us';
  ctWindow: CTWindow;
  mriSequence: MRISequence;
  usAngleDeg: number;
  usDoppler: boolean;
  fovRect: FovRect;
  midU: number;
  midV: number;
  cx: number;
  cy: number;
  mirrored: boolean;
}

/**
 * WebGL2 3D world-coordinate procedural radiology renderer (CT / MRI / US).
 * Replaces fixed 64-128px Canvas2D noise tiles with continuous 3D Simplex/Worley
 * tissue microstructure that stays crisp up to 16x zoom and continuous across 0.1 mm slices.
 */
export class RadiologyWebGLRenderer {
  public readonly supported: boolean;

  private readonly glCanvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext | null;
  private readonly maskCanvas: HTMLCanvasElement;
  private readonly maskCtx: CanvasRenderingContext2D | null;
  private readonly beamCanvas: HTMLCanvasElement;
  private readonly beamCtx: CanvasRenderingContext2D | null;
  private program: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private vbo: WebGLBuffer | null = null;
  private maskTex: WebGLTexture | null = null;
  private beamTex: WebGLTexture | null = null;
  private texW = 0;
  private texH = 0;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};

  constructor() {
    this.glCanvas = document.createElement('canvas');
    this.maskCanvas = document.createElement('canvas');
    this.maskCtx = this.maskCanvas.getContext('2d', { willReadFrequently: false });
    this.beamCanvas = document.createElement('canvas');
    this.beamCtx = this.beamCanvas.getContext('2d', { willReadFrequently: false });

    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = this.glCanvas.getContext('webgl2', {
        antialias: false,
        alpha: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: false,
        powerPreference: 'high-performance',
      });
    } catch {
      gl = null;
    }

    this.gl = gl;
    if (!gl || !this.maskCtx || !this.beamCtx) {
      this.supported = false;
      return;
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      this.supported = false;
      return;
    }

    const prog = gl.createProgram();
    if (!prog) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      this.supported = false;
      return;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn('RadiologyWebGL link error:', gl.getProgramInfoLog(prog));
      gl.deleteProgram(prog);
      this.supported = false;
      return;
    }

    this.program = prog;
    this.vao = gl.createVertexArray();
    this.vbo = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    this.maskTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this.beamTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.beamTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);

    const names = [
      'uMaskTex',
      'uBeamTex',
      'uViewportCss',
      'uMaskSize',
      'uCenterPx',
      'uMidUV',
      'uScale',
      'uMirrored',
      'uOrigin',
      'uAxisU',
      'uAxisV',
      'uModality',
      'uSubMode',
      'uFovRect',
      'uProbeContact',
      'uProbeInward',
      'uProbeLat',
      'uProbeDepth',
    ];
    for (const n of names) {
      this.uniforms[n] = gl.getUniformLocation(prog, n);
    }

    this.supported = true;
  }

  public render(params: RadiologyWebGLParams): boolean {
    const gl = this.gl;
    const mctx = this.maskCtx;
    const bctx = this.beamCtx;
    if (!this.supported || !gl || !mctx || !bctx || !this.program || !this.vao || !this.maskTex || !this.beamTex) {
      return false;
    }

    const { targetCtx, tf, basis, skinEnvelope, allSlices, modality, ctWindow, mriSequence, usAngleDeg, usDoppler, fovRect, midU, midV, cx, cy, mirrored } = params;
    const cssW = Math.max(2, tf.width);
    const cssH = Math.max(2, tf.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 3);

    // Match backing canvas resolution, capped cleanly at MAX_GL_DIM
    const fitScale = Math.min(1, MAX_GL_DIM / Math.max(cssW * dpr, cssH * dpr));
    const pxW = Math.max(2, Math.round(cssW * dpr * fitScale));
    const pxH = Math.max(2, Math.round(cssH * dpr * fitScale));

    if (this.glCanvas.width !== pxW || this.glCanvas.height !== pxH) {
      this.glCanvas.width = pxW;
      this.glCanvas.height = pxH;
      this.maskCanvas.width = pxW;
      this.maskCanvas.height = pxH;
      this.beamCanvas.width = pxW;
      this.beamCanvas.height = pxH;
      this.texW = pxW;
      this.texH = pxH;
    }

    const sx = pxW / cssW;
    const sy = pxH / cssH;

    // === Stage A: Rasterize discrete RGBA8 anatomy mask ===
    mctx.setTransform(1, 0, 0, 1, 0, 0);
    mctx.clearRect(0, 0, pxW, pxH);
    mctx.fillStyle = 'rgba(0,0,0,0)';
    mctx.fillRect(0, 0, pxW, pxH);
    mctx.setTransform(sx, 0, 0, sy, 0, 0);

    // Skin/subcutaneous fat envelope
    if (skinEnvelope.length >= 3) {
      mctx.save();
      traceClosedPolygon(mctx, skinEnvelope, tf.toScreen);
      mctx.fillStyle = `rgba(${CLS_SUBCUT_FAT}, 0, 128, 1)`;
      mctx.fill();
      mctx.strokeStyle = `rgba(${CLS_SUBCUT_FAT}, 220, 128, 1)`;
      mctx.lineWidth = Math.max(1.8, Math.min(4.2, 0.0022 * tf.scale));
      mctx.stroke();
      mctx.restore();
    }

    // Intermuscular fatty cushion bed on MRI T1
    if (modality === 'mri' && mriSequence === 't1') {
      mctx.save();
      for (const s of allSlices) {
        const sys = s.entry.meta.system;
        if (sys !== 'muscle' && sys !== 'bone') continue;
        traceLoops(mctx, s, tf.toScreen);
        mctx.strokeStyle = `rgba(${CLS_SUBCUT_FAT}, 90, 128, 1)`;
        mctx.lineWidth = Math.max(3.2, Math.min(8.0, 0.0035 * tf.scale));
        mctx.lineJoin = 'round';
        mctx.stroke();
      }
      mctx.restore();
    }

    for (const sys of RAD_ORDER) {
      for (const s of allSlices) {
        if (s.entry.meta.system !== sys) continue;
        const hByte = hashIdByte(s.entry.meta.id);
        mctx.save();
        traceLoops(mctx, s, tf.toScreen);

        if (sys === 'muscle') {
          mctx.fillStyle = `rgba(${CLS_MUSCLE}, 0, ${hByte}, 1)`;
          mctx.fill('evenodd');
          mctx.strokeStyle = `rgba(${CLS_MUSCLE}, 185, ${hByte}, 1)`;
          mctx.lineWidth = 1.4;
          mctx.stroke();
        } else if (sys === 'tendon') {
          mctx.fillStyle = `rgba(${CLS_TENDON}, 0, ${hByte}, 1)`;
          mctx.fill('evenodd');
          mctx.strokeStyle = `rgba(${CLS_TENDON}, 175, ${hByte}, 1)`;
          mctx.lineWidth = 0.9;
          mctx.stroke();
        } else if (sys === 'ligament') {
          const isHollow = s.entry.meta.isHollowFascia === true;
          const isFatPad = /fat pad/i.test(s.entry.meta.nameEn);
          const isFibro = /\b(meniscus|labrum|symphysis)\b/i.test(s.entry.meta.nameEn);
          const isDisc = /\bintervertebral disc\b/i.test(s.entry.meta.nameEn);
          if (isHollow) {
            mctx.strokeStyle = `rgba(${CLS_HOLLOW_FASCIA}, 240, ${hByte}, 1)`;
            mctx.lineWidth = 1.9;
            mctx.stroke();
          } else if (isFatPad) {
            mctx.fillStyle = `rgba(${CLS_FAT_PAD}, 0, ${hByte}, 1)`;
            mctx.fill('evenodd');
            mctx.strokeStyle = `rgba(${CLS_FAT_PAD}, 160, ${hByte}, 1)`;
            mctx.lineWidth = 0.9;
            mctx.stroke();
          } else if (isDisc) {
            mctx.fillStyle = `rgba(${CLS_DISC}, 0, ${hByte}, 1)`;
            mctx.fill('evenodd');
            mctx.strokeStyle = `rgba(${CLS_DISC}, 210, ${hByte}, 1)`;
            mctx.lineWidth = Math.max(1.2, Math.min(4.5, 0.002 * tf.scale));
            mctx.stroke();
          } else if (isFibro) {
            mctx.fillStyle = `rgba(${CLS_FIBRO}, 0, ${hByte}, 1)`;
            mctx.fill('evenodd');
            mctx.strokeStyle = `rgba(${CLS_FIBRO}, 160, ${hByte}, 1)`;
            mctx.lineWidth = 0.9;
            mctx.stroke();
          } else {
            mctx.fillStyle = `rgba(${CLS_LIGAMENT}, 0, ${hByte}, 1)`;
            mctx.fill('evenodd');
            mctx.strokeStyle = `rgba(${CLS_LIGAMENT}, 160, ${hByte}, 1)`;
            mctx.lineWidth = 0.9;
            mctx.stroke();
          }
        } else if (sys === 'bone') {
          mctx.save();
          mctx.clip('evenodd');
          mctx.fillStyle = `rgba(${CLS_BONE_MARROW}, 0, ${hByte}, 1)`;
          mctx.fillRect(0, 0, cssW, cssH);
          const cortexW = Math.max(4.5, Math.min(26, 0.011 * tf.scale));
          mctx.strokeStyle = `rgba(${CLS_BONE_CORTEX}, 120, ${hByte}, 1)`;
          mctx.lineWidth = cortexW;
          mctx.lineJoin = 'round';
          mctx.stroke();
          mctx.restore();

          mctx.strokeStyle = `rgba(${CLS_BONE_CORTEX}, 240, ${hByte}, 1)`;
          mctx.lineWidth = 1.6;
          mctx.stroke();
        } else if (sys === 'vein') {
          mctx.strokeStyle = `rgba(${CLS_VEIN}, 215, ${hByte}, 1)`;
          mctx.lineWidth = 2.6;
          mctx.stroke();
          mctx.fillStyle = `rgba(${CLS_VEIN}, 0, ${hByte}, 1)`;
          mctx.fill('evenodd');
        } else if (sys === 'artery') {
          mctx.strokeStyle = `rgba(${CLS_ARTERY}, 215, ${hByte}, 1)`;
          mctx.lineWidth = 2.6;
          mctx.stroke();
          mctx.fillStyle = `rgba(${CLS_ARTERY}, 0, ${hByte}, 1)`;
          mctx.fill('evenodd');
        } else if (sys === 'nerve') {
          mctx.strokeStyle = `rgba(${CLS_NERVE}, 235, ${hByte}, 1)`;
          mctx.lineWidth = 2.8;
          mctx.stroke();
          mctx.fillStyle = `rgba(${CLS_NERVE}, 0, ${hByte}, 1)`;
          mctx.fill('evenodd');
        }
        mctx.restore();
      }
    }

    // Ultrasound beam, acoustic shadows & near-facing hyperechoic cortex rasterized onto beamCanvas (R channel)
    let pose = null;
    let quad: Vec2[] | null = null;
    if (modality === 'us') {
      pose = computeProbePose(skinEnvelope, allSlices, usAngleDeg, basis.axis);
      quad = fovQuad(pose);

      bctx.setTransform(1, 0, 0, 1, 0, 0);
      bctx.fillStyle = 'rgb(0,0,0)';
      bctx.fillRect(0, 0, pxW, pxH);
      bctx.setTransform(sx, 0, 0, sy, 0, 0);

      bctx.save();
      traceClosedPolygon(bctx, quad, tf.toScreen);
      bctx.clip();
      bctx.fillStyle = 'rgb(255,0,0)';
      bctx.fillRect(0, 0, cssW, cssH);

      for (const s of allSlices) {
        if (s.entry.meta.system !== 'bone') continue;
        for (const loop of s.loops) {
          const pts = loop.points;
          if (pts.length < 3) continue;

          let minLat = Infinity;
          let maxLat = -Infinity;
          let nearAtMinLat = pts[0];
          let nearAtMaxLat = pts[0];
          let minDepthAtMinLat = Infinity;
          let minDepthAtMaxLat = Infinity;
          let minDepth = Infinity;
          let maxDepth = -Infinity;

          const locals = pts.map((p) => {
            const du = p.u - pose!.contact.u;
            const dv = p.v - pose!.contact.v;
            const lat = du * pose!.latDir.u + dv * pose!.latDir.v;
            const dep = du * pose!.inwardDir.u + dv * pose!.inwardDir.v;
            if (dep < minDepth) minDepth = dep;
            if (dep > maxDepth) maxDepth = dep;
            if (lat < minLat) minLat = lat;
            if (lat > maxLat) maxLat = lat;
            return { p, lat, dep };
          });

          const span = Math.max(1e-4, maxLat - minLat);
          if (span < 0.001 || maxDepth < 0 || minDepth > pose.depth + 0.01) continue;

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

          const extrude = pose.depth + 0.04;
          const shadowFarA: Vec2 = {
            u: nearAtMinLat.u + pose.inwardDir.u * extrude,
            v: nearAtMinLat.v + pose.inwardDir.v * extrude,
          };
          const shadowFarB: Vec2 = {
            u: nearAtMaxLat.u + pose.inwardDir.u * extrude,
            v: nearAtMaxLat.v + pose.inwardDir.v * extrude,
          };

          // Shadow region (R = 96 -> ~0.38)
          bctx.fillStyle = 'rgb(96,0,0)';
          traceClosedPolygon(bctx, [nearAtMinLat, nearAtMaxLat, shadowFarB, shadowFarA], tf.toScreen);
          bctx.fill();
          traceClosedPolygon(bctx, pts, tf.toScreen);
          bctx.fill();

          // Near-facing hyperechoic cortex arc (R = 210 -> ~0.82)
          bctx.beginPath();
          const nearLimit = minDepth + Math.min(0.014, span * 0.52);
          let drawing = false;
          for (let i = 0; i <= locals.length; i++) {
            const l = locals[i % locals.length];
            if (l.dep <= nearLimit && l.dep >= -0.002) {
              const sp = tf.toScreen(l.p.u, l.p.v);
              if (!drawing) {
                bctx.moveTo(sp.x, sp.y);
                drawing = true;
              } else {
                bctx.lineTo(sp.x, sp.y);
              }
            } else {
              drawing = false;
            }
          }
          bctx.strokeStyle = 'rgb(210,0,0)';
          bctx.lineWidth = Math.max(2.6, Math.min(5.2, 0.0018 * tf.scale));
          bctx.lineCap = 'round';
          bctx.stroke();
        }
      }
      bctx.restore();
    }

    // Upload RGBA8 mask texture (+ beam texture for US) & run WebGL2 3D procedural shader
    gl.viewport(0, 0, pxW, pxH);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.maskCanvas);

    if (modality === 'us') {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.beamTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.beamCanvas);
    }

    gl.useProgram(this.program);
    gl.uniform1i(this.uniforms.uMaskTex, 0);
    gl.uniform1i(this.uniforms.uBeamTex, 1);
    gl.uniform2f(this.uniforms.uViewportCss, cssW, cssH);
    gl.uniform2f(this.uniforms.uMaskSize, this.texW, this.texH);
    gl.uniform2f(this.uniforms.uCenterPx, cx, cy);
    gl.uniform2f(this.uniforms.uMidUV, midU, midV);
    gl.uniform1f(this.uniforms.uScale, tf.scale);
    gl.uniform1f(this.uniforms.uMirrored, mirrored ? -1 : 1);
    gl.uniform3f(this.uniforms.uOrigin, basis.origin[0], basis.origin[1], basis.origin[2]);
    gl.uniform3f(this.uniforms.uAxisU, basis.uAxis[0], basis.uAxis[1], basis.uAxis[2]);
    gl.uniform3f(this.uniforms.uAxisV, basis.vAxis[0], basis.vAxis[1], basis.vAxis[2]);

    const modIdx = modality === 'ct' ? 0 : modality === 'mri' ? 1 : 2;
    const subIdx =
      modality === 'ct'
        ? ctWindow === 'bone' ? 1 : 0
        : modality === 'mri'
          ? mriSequence === 't2fs' ? 1 : 0
          : usDoppler ? 1 : 0;

    gl.uniform1i(this.uniforms.uModality, modIdx);
    gl.uniform1i(this.uniforms.uSubMode, subIdx);
    gl.uniform4f(this.uniforms.uFovRect, fovRect.left, fovRect.top, fovRect.right, fovRect.bottom);

    if (modality === 'us' && pose) {
      gl.uniform2f(this.uniforms.uProbeContact, pose.contact.u, pose.contact.v);
      gl.uniform2f(this.uniforms.uProbeInward, pose.inwardDir.u, pose.inwardDir.v);
      gl.uniform2f(this.uniforms.uProbeLat, pose.latDir.u, pose.latDir.v);
      gl.uniform1f(this.uniforms.uProbeDepth, pose.depth);
    } else {
      gl.uniform2f(this.uniforms.uProbeContact, 0, 0);
      gl.uniform2f(this.uniforms.uProbeInward, 0, -1);
      gl.uniform2f(this.uniforms.uProbeLat, 1, 0);
      gl.uniform1f(this.uniforms.uProbeDepth, 0.075);
    }

    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);

    // Blit WebGL2 output crisply onto target 2D canvas
    targetCtx.save();
    targetCtx.drawImage(this.glCanvas, 0, 0, cssW, cssH);
    targetCtx.restore();

    // Draw crisp telemetry / US probe HUD on top
    if (modality === 'ct') {
      const isBoneWin = ctWindow === 'bone';
      drawTelemetry(
        targetCtx,
        [
          isBoneWin ? 'CT · Bone W:2000/L:500' : 'CT · Soft Tissue W:400/L:40',
          `120 kVp · ${formatAxisLevel(basis.axis, basis.position, mirrored, basis)}`,
          'WebGL2 3D Procedural',
        ],
        '#e2e8f0',
      );
    } else if (modality === 'mri') {
      const isT1 = mriSequence === 't1';
      drawTelemetry(
        targetCtx,
        [
          isT1 ? '3.0T · T1-TSE' : '3.0T · T2-FS STIR',
          formatAxisLevel(basis.axis, basis.position, mirrored, basis),
        ],
        'rgba(191, 219, 254, 0.85)',
        fovRect.left + 7,
        fovRect.bottom - 29,
      );
    } else if (pose && quad) {
      drawUSProbeOverlay(targetCtx, tf, pose, quad, usAngleDeg, usDoppler, basis.axis, basis.position, mirrored, basis);
    }

    return true;
  }

  public dispose(): void {
    const gl = this.gl;
    if (gl) {
      if (this.maskTex) gl.deleteTexture(this.maskTex);
      if (this.beamTex) gl.deleteTexture(this.beamTex);
      if (this.vbo) gl.deleteBuffer(this.vbo);
      if (this.vao) gl.deleteVertexArray(this.vao);
      if (this.program) gl.deleteProgram(this.program);
      const loseExt = gl.getExtension('WEBGL_lose_context');
      loseExt?.loseContext();
    }
    this.maskTex = null;
    this.beamTex = null;
    this.vbo = null;
    this.vao = null;
    this.program = null;
  }
}
