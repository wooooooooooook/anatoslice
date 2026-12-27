import type { LowerLimbLandmarks, SliceAxis, SlicePreset } from './types.ts';

/**
 * Unified Anatomical Coordinate System (Meters, Adult ~175 cm)
 * +Y: Superior (Y = 0.004 sole of foot, Y ≈ 1.05 iliac crest)
 * +Z: Anterior, -Z: Posterior
 * -X: Patient's RIGHT (viewer facing +Z sees patient's right on screen LEFT)
 * +X: Patient's LEFT
 */

export const SLICE_RANGES: Record<SliceAxis, { min: number; max: number; step: number; defaultPos: number }> = {
  axial: { min: 0.012, max: 1.04, step: 0.002, defaultPos: 0.65 },
  sagittal: { min: -0.225, max: 0.125, step: 0.002, defaultPos: -0.092 },
  coronal: { min: -0.105, max: 0.132, step: 0.002, defaultPos: -0.012 },
};

export let AXIAL_PRESETS: SlicePreset[] = [
  { id: 'pelvis', labelKo: '골반', value: 0.923, descriptionKo: '장골날개 · 천골 · 둔근 · 장요근' },
  { id: 'hip', labelKo: '고관절', value: 0.85, descriptionKo: '대퇴골두 · 비구 · 대퇴삼각 · 좌골신경' },
  { id: 'thigh', labelKo: '대퇴', value: 0.651, descriptionKo: '대퇴골 간부 · 대퇴사두근 · 내전근 · 햄스트링' },
  { id: 'knee', labelKo: '슬관절', value: 0.438, descriptionKo: '대퇴과 · 슬개골 · 슬와혈관 · 경골/총비골신경' },
  { id: 'calf', labelKo: '하퇴', value: 0.248, descriptionKo: '경골/비골 · 전/외/후방 구획 근육 · 근막격막' },
  { id: 'ankle', labelKo: '발목', value: 0.072, descriptionKo: '거골 · 내/외측 복사뼈 · 족근관 · 아킬레스건' },
  { id: 'foot', labelKo: '발', value: 0.031, descriptionKo: '중족골 · 족저근육 · 족배동맥 · 발아치' },
];

export function applyManifestLandmarks(landmarks: LowerLimbLandmarks): void {
  AXIAL_PRESETS = [
    { id: 'pelvis', labelKo: '골반', value: landmarks.pelvis, descriptionKo: '장골날개 · 천골 · 둔근 · 장요근' },
    { id: 'hip', labelKo: '고관절', value: landmarks.hip, descriptionKo: '대퇴골두 · 비구 · 대퇴삼각 · 좌골신경' },
    { id: 'thigh', labelKo: '대퇴', value: landmarks.thigh, descriptionKo: '대퇴골 간부 · 대퇴사두근 · 내전근 · 햄스트링' },
    { id: 'knee', labelKo: '슬관절', value: landmarks.knee, descriptionKo: '대퇴과 · 슬개골 · 슬와혈관 · 경골/총비골신경' },
    { id: 'calf', labelKo: '하퇴', value: landmarks.calf, descriptionKo: '경골/비골 · 전/외/후방 구획 근육 · 근막격막' },
    { id: 'ankle', labelKo: '발목', value: landmarks.ankle, descriptionKo: '거골 · 내/외측 복사뼈 · 족근관 · 아킬레스건' },
    { id: 'foot', labelKo: '발', value: landmarks.foot, descriptionKo: '중족골 · 족저근육 · 족배동맥 · 발아치' },
  ];
  SLICE_RANGES.axial.defaultPos = landmarks.thigh;
}

export function describeSliceLevel(axis: SliceAxis, pos: number): string {
  if (axis === 'axial') {
    if (pos >= 0.89) return '골반 (Pelvis)';
    if (pos >= 0.80) return '고관절 (Hip Joint)';
    if (pos >= 0.71) return '근위 대퇴 (Proximal Thigh)';
    if (pos >= 0.56) return '대퇴 중앙 (Mid-Thigh)';
    if (pos >= 0.48) return '원위 대퇴 (Distal Thigh)';
    if (pos >= 0.41) return '슬관절 (Knee Joint)';
    if (pos >= 0.33) return '근위 하퇴 (Proximal Leg)';
    if (pos >= 0.18) return '하퇴 중앙 (Mid-Calf)';
    if (pos >= 0.10) return '원위 하퇴 (Distal Leg)';
    if (pos >= 0.056) return '발목 (Ankle)';
    return '발 (Foot)';
  }
  if (axis === 'sagittal') {
    if (pos < -0.145) return '가쪽 연부조직 (Lateral)';
    if (pos < -0.112) return '비골 / 가쪽 구획 (Lateral/Fibular)';
    if (pos < -0.068) return '우측 하지 중앙 (Right Mid-Limb)';
    if (pos < -0.025) return '안쪽 / 내전 구획 (Medial)';
    if (pos < 0.025) return '정중선 / 천골·치골 (Midline)';
    return '좌측 골반 (Left Pelvis)';
  }
  if (pos < -0.055) return '후방 / 둔부·장딴지 (Posterior)';
  if (pos < -0.025) return '후면 구획 (Posterior Compartment)';
  if (pos < 0.015) return '중심 / 골간축 (Mid-Coronal)';
  if (pos < 0.058) return '전면 / 대퇴사두·슬개 (Anterior)';
  return '전족부 / 발가락 (Forefoot)';
}
