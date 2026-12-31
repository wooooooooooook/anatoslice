import type * as THREE from 'three';
import type { AnatomySystem } from './types.ts';

export type MicroDetailKind =
  | 'bone'
  | 'muscle'
  | 'tendon'
  | 'ligament'
  | 'cartilage'
  | 'fatpad'
  | 'artery'
  | 'vein'
  | 'nerve';

const DETAIL_CONFIG: Record<
  MicroDetailKind,
  { bumpStrength: number; colorAmp: number; roughAmp: number; code: number }
> = {
  bone: { bumpStrength: 0.00055, colorAmp: 0.055, roughAmp: 0.10, code: 0 },
  muscle: { bumpStrength: 0.00075, colorAmp: 0.065, roughAmp: 0.08, code: 1 },
  tendon: { bumpStrength: 0.00048, colorAmp: 0.042, roughAmp: 0.07, code: 2 },
  ligament: { bumpStrength: 0.00045, colorAmp: 0.048, roughAmp: 0.08, code: 3 },
  cartilage: { bumpStrength: 0.00018, colorAmp: 0.025, roughAmp: 0.04, code: 4 },
  fatpad: { bumpStrength: 0.00052, colorAmp: 0.055, roughAmp: 0.07, code: 5 },
  artery: { bumpStrength: 0.00028, colorAmp: 0.040, roughAmp: 0.05, code: 6 },
  vein: { bumpStrength: 0.00026, colorAmp: 0.040, roughAmp: 0.05, code: 7 },
  nerve: { bumpStrength: 0.00042, colorAmp: 0.045, roughAmp: 0.06, code: 8 },
};

const GLSL_MICRO_HELPERS = /* glsl */ `
varying vec3 vAnatoWorldPos;

float anatoHash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

float anatoNoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float n000 = anatoHash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = anatoHash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = anatoHash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = anatoHash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = anatoHash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = anatoHash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = anatoHash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = anatoHash31(i + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, u.x);
  float nx10 = mix(n010, n110, u.x);
  float nx01 = mix(n001, n101, u.x);
  float nx11 = mix(n011, n111, u.x);
  return mix(mix(nx00, nx10, u.y), mix(nx01, nx11, u.y), u.z);
}

float anatoMicroHeight(vec3 wp) {
  #if ANATO_DETAIL_KIND == 0
    // Bone periosteal micro-pitting & Haversian grain
    float a = anatoNoise3(wp * 260.0);
    float b = anatoNoise3(wp * 640.0 + 13.7);
    return (a * 0.62 + b * 0.38) - 0.5;
  #elif ANATO_DETAIL_KIND == 1
    // Skeletal muscle longitudinal fascicle striations (~1.2 mm) + warp
    float warp = anatoNoise3(wp * 95.0) * 0.004;
    vec3 mp = vec3(wp.x + warp, wp.y * 0.24, wp.z + warp);
    float stria = anatoNoise3(mp * 620.0);
    float fine = anatoNoise3(mp * 1280.0 + 7.1);
    return (stria * 0.65 + fine * 0.35) - 0.5;
  #elif ANATO_DETAIL_KIND == 2
    // Tendon taut parallel collagen fibrils
    vec3 tp = vec3(wp.x, wp.y * 0.14, wp.z);
    float fib = anatoNoise3(tp * 1450.0);
    float wave = sin((wp.x + wp.z) * 1800.0 + fib * 3.0) * 0.5 + 0.5;
    return (fib * 0.65 + wave * 0.35) - 0.5;
  #elif ANATO_DETAIL_KIND == 3
    // Ligament cross-woven fibrous bands
    float f1 = anatoNoise3(vec3(wp.x * 920.0, wp.y * 260.0, wp.z * 920.0));
    float f2 = anatoNoise3(vec3(wp.x * 260.0, wp.y * 920.0, wp.z * 260.0));
    return (f1 * 0.55 + f2 * 0.45) - 0.5;
  #elif ANATO_DETAIL_KIND == 4
    // Articular cartilage / meniscus glassy micro-sheen
    return anatoNoise3(wp * 420.0) - 0.5;
  #elif ANATO_DETAIL_KIND == 5
    // Soft adipose lobules (fat pad)
    float l1 = anatoNoise3(wp * 210.0);
    float l2 = anatoNoise3(wp * 480.0 + 5.2);
    return (l1 * 0.6 + l2 * 0.4) - 0.5;
  #elif ANATO_DETAIL_KIND == 6 || ANATO_DETAIL_KIND == 7
    // Vessel wall subtle circumferential micro-texture
    float ring = sin(wp.y * 1200.0 + anatoNoise3(wp * 180.0) * 3.5) * 0.5 + 0.5;
    return (ring * 0.5 + anatoNoise3(wp * 520.0) * 0.5) - 0.5;
  #else
    // Peripheral nerve longitudinal fascicular ridges
    vec3 np = vec3(wp.x, wp.y * 0.18, wp.z);
    return anatoNoise3(np * 1150.0) - 0.5;
  #endif
}
`;

export function resolveMicroDetailKind(
  system: Exclude<AnatomySystem, 'skin'>,
  options?: { isHollowFascia?: boolean; isCartilage?: boolean; isFatPad?: boolean },
): MicroDetailKind | null {
  if (options?.isHollowFascia) return null;
  if (system === 'ligament') {
    if (options?.isFatPad) return 'fatpad';
    if (options?.isCartilage) return 'cartilage';
    return 'ligament';
  }
  return system;
}

/**
 * Attaches UV-free 3D world-space procedural micro-normal, micro-roughness,
 * and subtle albedo variation onto a MeshStandardMaterial / MeshPhysicalMaterial.
 * Uses deterministic customProgramCacheKey per tissue kind so Three.js compiles
 * at most 9 shared shader programs across all 400+ anatomical meshes.
 */
export function applyAnatomicalMicroDetail(
  material: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
  system: Exclude<AnatomySystem, 'skin'>,
  options?: { isHollowFascia?: boolean; isCartilage?: boolean; isFatPad?: boolean },
): void {
  const kind = resolveMicroDetailKind(system, options);
  if (!kind) return;

  const cfg = DETAIL_CONFIG[kind];
  material.customProgramCacheKey = () => `anato_micro_v1_${kind}`;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAnatoWorldPos;')
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvAnatoWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\n#define ANATO_DETAIL_KIND ${cfg.code}\n${GLSL_MICRO_HELPERS}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float _anatoH = anatoMicroHeight(vAnatoWorldPos);
        diffuseColor.rgb *= (1.0 + _anatoH * ${(cfg.colorAmp * 2.0).toFixed(4)});`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + _anatoH * ${(cfg.roughAmp * 2.0).toFixed(4)}, 0.14, 0.92);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          vec3 _dpX = dFdx(-vViewPosition);
          vec3 _dpY = dFdy(-vViewPosition);
          vec3 _r1 = cross(_dpY, normal);
          vec3 _r2 = cross(normal, _dpX);
          float _det = dot(_dpX, _r1);
          if (abs(_det) > 1e-10) {
            float _dhX = dFdx(_anatoH);
            float _dhY = dFdy(_anatoH);
            vec3 _surfGrad = sign(_det) * (_dhX * _r1 + _dhY * _r2) / max(abs(_det), 1e-6);
            normal = normalize(normal - _surfGrad * ${cfg.bumpStrength.toFixed(6)});
          }
        }`,
      );
  };
  material.needsUpdate = true;
}
