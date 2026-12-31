import { getModulePlaneFrame } from '../slicing/PlaneFrames.ts';
import type { AtlasModule, LowerLimbLandmarks, PlaneROI, SliceAxis, SlicePreset } from './types.ts';

/**
 * Unified Anatomical Coordinate System (Meters, Adult ~175 cm)
 * +Y: Superior (Y = 0.004 sole of foot, Y ≈ 1.05 iliac crest)
 * +Z: Anterior, -Z: Posterior
 * -X: Patient's RIGHT (viewer facing +Z sees patient's right on screen LEFT)
 * +X: Patient's LEFT
 */

export const SLICE_RANGES: Partial<Record<SliceAxis, { min: number; max: number; step: number; defaultPos: number }>> = {
  axial: { min: 0.012, max: 1.04, step: 0.0002, defaultPos: 0.65 },
  sagittal: { min: -0.225, max: 0.125, step: 0.0002, defaultPos: -0.092 },
  coronal: { min: -0.105, max: 0.132, step: 0.0002, defaultPos: -0.012 },
};

/** Discrete clinical stack counts per axis (Superior -> Inferior for axial). */
export const SLICE_COUNTS: Partial<Record<SliceAxis, number>> = {
  axial: 2770,
  sagittal: 1760,
  coronal: 1200,
};

export const MODULE_META: Record<
  AtlasModule,
  {
    labelKo: string;
    shortLabelKo: string;
    labelEn: string;
    shortLabelEn: string;
    titleKo: string;
    regionTag: string;
    regionTagEn: string;
    tooltip: string;
  }
> = {
  lower_limb: {
    labelKo: '하지 전체',
    shortLabelKo: '하지',
    labelEn: 'Lower Limb',
    shortLabelEn: 'Limb',
    titleKo: '해부학',
    regionTag: '하지',
    regionTagEn: 'Lower Limb',
    tooltip: '하지 전체 모듈',
  },
  hip: {
    labelKo: '고관절',
    shortLabelKo: '고관절',
    labelEn: 'Hip',
    shortLabelEn: 'Hip',
    titleKo: '고관절 MRI',
    regionTag: '고관절',
    regionTagEn: 'Hip',
    tooltip: '고관절 MRI 전용 모듈 (대퇴경부 전염각 +16.6° 축보정 · 대퇴경부 축상사위 포함)',
  },
  knee: {
    labelKo: '무릎',
    shortLabelKo: '무릎',
    labelEn: 'Knee',
    shortLabelEn: 'Knee',
    titleKo: '무릎 MRI',
    regionTag: '무릎',
    regionTagEn: 'Knee',
    tooltip: '무릎 MRI 전용 모듈 (PCA/경골축 보정 · ACL 시상사위/관상사위 포함)',
  },
  ankle: {
    labelKo: '발목',
    shortLabelKo: '발목',
    labelEn: 'Ankle',
    shortLabelEn: 'Ankle',
    titleKo: '발목 MRI',
    regionTag: '발목',
    regionTagEn: 'Ankle',
    tooltip: '발목 MRI 전용 모듈 (내외과축 +20°/경골천장 보정 · 비골근건 축상사위 포함)',
  },
};

export const MODULE_SLICE_RANGES: Record<
  AtlasModule,
  Partial<Record<SliceAxis, { min: number; max: number; step: number; defaultPos: number }>>
> = {
  lower_limb: SLICE_RANGES,
  hip: {
    axial: { min: 0.765, max: 0.960, step: 0.0001, defaultPos: 0.845 },
    coronal: { min: -0.088, max: 0.058, step: 0.0001, defaultPos: -0.005 },
    sagittal: { min: -0.152, max: -0.024, step: 0.0001, defaultPos: -0.084 },
    oblique_axial: { min: -0.045, max: 0.045, step: 0.0001, defaultPos: 0.000 },
  },
  knee: {
    axial: { min: 0.340, max: 0.535, step: 0.0001, defaultPos: 0.425 },
    coronal: { min: -0.086, max: 0.030, step: 0.0001, defaultPos: -0.036 },
    sagittal: { min: -0.138, max: -0.024, step: 0.0001, defaultPos: -0.080 },
    oblique_sagittal: { min: -0.058, max: 0.058, step: 0.0001, defaultPos: 0.000 },
    oblique_coronal: { min: -0.048, max: 0.052, step: 0.0001, defaultPos: 0.000 },
  },
  ankle: {
    axial: { min: 0.006, max: 0.160, step: 0.0001, defaultPos: 0.062 },
    coronal: { min: -0.094, max: 0.036, step: 0.0001, defaultPos: -0.041 },
    sagittal: { min: -0.132, max: -0.042, step: 0.0001, defaultPos: -0.073 },
    oblique_axial: { min: -0.042, max: 0.042, step: 0.0001, defaultPos: 0.006 },
  },
};

export const MODULE_SLICE_COUNTS: Record<AtlasModule, Partial<Record<SliceAxis, number>>> = {
  lower_limb: SLICE_COUNTS,
  hip: {
    axial: 960,
    coronal: 720,
    sagittal: 640,
    oblique_axial: 640,
  },
  knee: {
    axial: 960,
    coronal: 640,
    sagittal: 640,
    oblique_sagittal: 640,
    oblique_coronal: 600,
  },
  ankle: {
    axial: 900,
    coronal: 720,
    sagittal: 600,
    oblique_axial: 640,
  },
};

export function getSliceRange(
  module: AtlasModule,
  axis: SliceAxis,
): { min: number; max: number; step: number; defaultPos: number } {
  return MODULE_SLICE_RANGES[module][axis] ?? MODULE_SLICE_RANGES[module].axial!;
}

export function getSliceCount(module: AtlasModule, axis: SliceAxis): number {
  return MODULE_SLICE_COUNTS[module][axis] ?? MODULE_SLICE_COUNTS[module].axial!;
}

export function getModuleROI(module: AtlasModule, axis: SliceAxis): PlaneROI | null {
  if (module === 'hip') {
    if (axis === 'axial') {
      return { minU: -0.172, maxU: 0.028, minV: -0.118, maxV: 0.078 };
    }
    if (axis === 'coronal') {
      return { minU: -0.092, maxU: 0.110, minV: -0.092, maxV: 0.108 };
    }
    if (axis === 'sagittal') {
      return { minU: -0.105, maxU: 0.090, minV: -0.092, maxV: 0.108 };
    }
    if (axis === 'oblique_axial') {
      return { minU: -0.088, maxU: 0.082, minV: -0.095, maxV: 0.080 };
    }
    return null;
  }
  if (module === 'knee') {
    if (axis === 'coronal') {
      return { minU: -0.074, maxU: 0.066, minV: -0.095, maxV: 0.102 };
    }
    if (axis === 'sagittal') {
      return { minU: -0.064, maxU: 0.072, minV: -0.095, maxV: 0.102 };
    }
    if (axis === 'oblique_sagittal') {
      return { minU: -0.064, maxU: 0.072, minV: -0.095, maxV: 0.102 };
    }
    if (axis === 'oblique_coronal') {
      return { minU: -0.074, maxU: 0.066, minV: -0.092, maxV: 0.098 };
    }
    return null;
  }
  if (module !== 'ankle') return null;
  if (axis === 'coronal') {
    return { minU: -0.068, maxU: 0.058, minV: -0.062, maxV: 0.100 };
  }
  if (axis === 'sagittal') {
    return { minU: -0.068, maxU: 0.108, minV: -0.062, maxV: 0.100 };
  }
  if (axis === 'oblique_axial') {
    return { minU: -0.066, maxU: 0.060, minV: -0.074, maxV: 0.080 };
  }
  return null;
}

export const HIP_PRESETS: Partial<Record<SliceAxis, SlicePreset[]>> = {
  axial: [
    { id: 'si_gluteal', labelKo: '천장관절·둔근', labelEn: 'SI Joint', value: 0.920, descriptionKo: '천골 · 장골 · 천장인대 · 중/소/대둔근 · 좌골신경' },
    { id: 'piriformis', labelKo: '이상근·비구상연', labelEn: 'Piriformis', value: 0.880, descriptionKo: '이상근 · 비구순 상연 · 장골대퇴인대 · 대퇴혈관 · 좌골신경' },
    { id: 'femoral_head', labelKo: '대퇴골두·비구순', labelEn: 'Femoral Head', value: 0.858, descriptionKo: '대퇴골두 · 비구순 · 대퇴골두인대 · 내폐쇄근 · 이상근' },
    { id: 'central_hip', labelKo: '고관절 중심', labelEn: 'Central Hip', value: 0.845, descriptionKo: '비구순 · 장골/좌골/치골대퇴인대 · 윤대 · 치골결합 · 좌골신경' },
    { id: 'femoral_neck', labelKo: '대퇴경부·윤대', labelEn: 'Femoral Neck', value: 0.822, descriptionKo: '대퇴경부 · 윤대 · 장요근건 · 내/외폐쇄근 · 대퇴방형근' },
    { id: 'subtrochanteric', labelKo: '소전자·방형근', labelEn: 'Subtroch.', value: 0.798, descriptionKo: '소전자 · 장요근 부착부 · 대퇴방형근 · 심대퇴혈관 · 좌골신경' },
  ],
  coronal: [
    { id: 'posterior_gluteal', labelKo: '후방·천장/둔부', labelEn: 'Post. Gluteal', value: -0.064, descriptionKo: '천골 · 후천장인대 · 대둔근 · 이상근 · 좌골신경' },
    { id: 'piriformis_sciatic', labelKo: '이상근·좌골신경', labelEn: 'Sciatic N.', value: -0.042, descriptionKo: '이상근 · 좌골신경 · 중둔근건 · 내폐쇄근건' },
    { id: 'posterior_hip', labelKo: '후방 고관절', labelEn: 'Post. Hip', value: -0.022, descriptionKo: '후방 비구순 · 좌골대퇴인대 · 윤대 · 폐쇄막 · 외회전근' },
    { id: 'mid_hip', labelKo: '고관절 중심', labelEn: 'Mid-Hip', value: -0.005, descriptionKo: '대퇴골두 · 비구순 · 대퇴골두인대 · 치골/장골대퇴인대 · 장요근' },
    { id: 'anterior_hip', labelKo: '전방·혈관/인대', labelEn: 'Ant. Hip', value: 0.012, descriptionKo: '전방 비구순 · 장골대퇴인대 · 대퇴동맥/정맥/신경 · 장요근건' },
    { id: 'pubic_anterior', labelKo: '치골결합·전방', labelEn: 'Pubic Symph.', value: 0.035, descriptionKo: '치골결합 · 대퇴동맥/정맥 · 대퇴신경 · 장요근' },
  ],
  sagittal: [
    { id: 'greater_trochanter', labelKo: '대전자·중둔근', labelEn: 'G. Trochanter', value: -0.130, descriptionKo: '대전자 · 중/소둔근건 부착부 · 대둔근 · 외측대퇴회선혈관' },
    { id: 'femoral_neck_lat', labelKo: '외측 경부·윤대', labelEn: 'Lat. Neck', value: -0.108, descriptionKo: '대퇴경부 · 윤대 · 장골/좌골대퇴인대 · 대퇴방형근' },
    { id: 'femoral_head_mid', labelKo: '대퇴골두·비구순', labelEn: 'Femoral Head', value: -0.084, descriptionKo: '대퇴골두 · 전/후방 비구순 · 좌골/치골대퇴인대 · 장요근건' },
    { id: 'medial_acetabulum', labelKo: '내측 비구·혈관', labelEn: 'Acetabulum', value: -0.064, descriptionKo: '내측 비구순 · 횡비구인대 · 대퇴동맥/정맥/신경 · 좌골신경' },
    { id: 'pelvic_wall', labelKo: '골반벽·폐쇄막', labelEn: 'Pelvic Wall', value: -0.048, descriptionKo: '폐쇄막 · 내/외폐쇄근 · 이상근 · 좌골신경 · 천장인대' },
  ],
  oblique_axial: [
    { id: 'sup_labrum', labelKo: '상방 비구순·이상근', labelEn: 'Sup. Labrum', value: 0.024, descriptionKo: '비구순 상연 · 장골대퇴인대 · 이상근 · 좌골신경' },
    { id: 'ant_sup_labrum', labelKo: '전상방 비구순', labelEn: 'Anterosup.', value: 0.010, descriptionKo: '전상방 비구순 · 대퇴골두·경부 상연 · 윤대 · 장요근건' },
    { id: 'neck_center', labelKo: '대퇴경부 장축(FAI)', labelEn: 'Neck Axis', value: 0.000, descriptionKo: '대퇴골두·경부 장축 단면 (알파각 측정) · 비구순 · 윤대' },
    { id: 'head_neck_jct', labelKo: '골두·경부 접합부', labelEn: 'Head-Neck', value: -0.012, descriptionKo: '골두·경부 접합부 · 대퇴골두인대 · 좌골대퇴인대 · 대퇴방형근' },
    { id: 'inf_neck', labelKo: '하방 경부·치골대퇴', labelEn: 'Inf. Neck', value: -0.026, descriptionKo: '하방 대퇴경부 · 치골대퇴인대 · 윤대 · 대퇴혈관' },
  ],
};

export const KNEE_PRESETS: Partial<Record<SliceAxis, SlicePreset[]>> = {
  axial: [
    { id: 'suprapatellar', labelKo: '슬개상·사두건', labelEn: 'Suprapatellar', value: 0.470, descriptionKo: '대퇴사두건 · 원위 대퇴골 · 장경인대 · 슬와혈관/신경' },
    { id: 'patellofemoral', labelKo: '슬개대퇴·과간와', labelEn: 'Patellofemoral', value: 0.448, descriptionKo: '슬개골 · 대퇴과 · ACL · MCL/LCL · 내/외측 슬개지대' },
    { id: 'meniscus', labelKo: '반월상연골·관절면', labelEn: 'Menisci', value: 0.425, descriptionKo: '내/외측 반월상연골 · ACL · PCL · MCL/LCL · 호파지방패드' },
    { id: 'tibial_plateau', labelKo: '경골고평부·비골두', labelEn: 'Tibial Plateau', value: 0.402, descriptionKo: '경골고평부 · 비골두 · 슬개건 · 근위 경비관절 · 총비골신경' },
    { id: 'tibial_tuberosity', labelKo: '경골조면·슬개건', labelEn: 'Tuberosity', value: 0.378, descriptionKo: '슬개건 부착부 · 슬와근 · 전경골동맥 · 경골신경' },
  ],
  coronal: [
    { id: 'posterior', labelKo: '후방·슬와부', labelEn: 'Popliteal', value: -0.056, descriptionKo: '슬와혈관 · 경골/총비골신경 · 후방 반월상연골 · 비복근' },
    { id: 'pcl_posterior', labelKo: 'PCL·후방관절', labelEn: 'PCL', value: -0.044, descriptionKo: '후십자인대(PCL) · ACL · 내/외측 반월상연골 · 비골두' },
    { id: 'mid_joint', labelKo: '관절 중심·측부인대', labelEn: 'Mid-Joint', value: -0.036, descriptionKo: '전십자인대(ACL) · 내/외측 반월상연골 · MCL · LCL' },
    { id: 'anterior_horn', labelKo: '전각·심부 MCL', labelEn: 'Ant. Horn', value: -0.025, descriptionKo: '반월상연골 전각 · ACL · 표층/심부 MCL · 장경인대' },
    { id: 'patella', labelKo: '슬개골·신전기전', labelEn: 'Patella', value: 0.005, descriptionKo: '슬개골 · 대퇴사두건 · 슬개건 · 내/외측 슬개지대' },
  ],
  sagittal: [
    { id: 'lateral_fcl', labelKo: '외측·LCL/비골두', labelEn: 'Lat. / LCL', value: -0.114, descriptionKo: '외측측부인대(LCL) · 비골두 · 대퇴이두근건 · 총비골신경' },
    { id: 'lateral_meniscus', labelKo: '외측 반월상연골', labelEn: 'Lat. Meniscus', value: -0.096, descriptionKo: '외측 반월상연골 · 외측 대퇴과 · 슬와근건' },
    { id: 'acl_pcl', labelKo: '정중·ACL/PCL', labelEn: 'ACL / PCL', value: -0.080, descriptionKo: '전/후십자인대 · 슬개골 · 대퇴사두건 · 슬개건 · 호파지방패드' },
    { id: 'intercondylar', labelKo: '과간와·슬와혈관', labelEn: 'Notch', value: -0.072, descriptionKo: 'ACL · PCL · 슬와동맥/정맥 · 경골신경' },
    { id: 'medial_meniscus', labelKo: '내측 반월상연골', labelEn: 'Med. Meniscus', value: -0.056, descriptionKo: '내측 반월상연골 · 내측측부인대(MCL) · 반막양근건' },
  ],
  oblique_sagittal: [
    { id: 'obl_sag_lat', labelKo: '외측·비골두', labelEn: 'Lateral', value: -0.028, descriptionKo: '외측 반월상연골 · 비골두 · 슬개골 외측 · 장경인대' },
    { id: 'obl_sag_lm', labelKo: '외측 반월상·호파', labelEn: 'Lat. Meniscus', value: -0.014, descriptionKo: '외측 반월상연골 · 호파지방패드 · 슬개건 · 사두건' },
    { id: 'obl_sag_acl', labelKo: 'ACL 전장(사위)', labelEn: 'ACL Obl.', value: 0.000, descriptionKo: 'ACL 전장(+18° 사위) · PCL · 과간와 · 슬와혈관' },
    { id: 'obl_sag_mm', labelKo: '내측 반월상·PCL', labelEn: 'Med. / PCL', value: 0.014, descriptionKo: '내측 반월상연골 · PCL · 내측 슬개지대 · 경골신경' },
    { id: 'obl_sag_mcl', labelKo: '내측·MCL', labelEn: 'Med. / MCL', value: 0.026, descriptionKo: '내측 반월상연골 · 표층/심부 MCL · 내측 대퇴과' },
  ],
  oblique_coronal: [
    { id: 'obl_cor_pcl', labelKo: '후방·PCL', labelEn: 'PCL', value: -0.022, descriptionKo: '후십자인대(PCL) · 슬와혈관 · 내측 반월상연골 후각' },
    { id: 'obl_cor_post', labelKo: '후각 반월상', labelEn: 'Post. Horns', value: -0.010, descriptionKo: '내/외측 반월상연골 후각 · PCL · LCL · 총비골신경' },
    { id: 'obl_cor_acl', labelKo: 'ACL 장축(다발)', labelEn: 'ACL In-Line', value: 0.000, descriptionKo: 'ACL 장축(32° 사위 · AM/PL 다발) · 반월상연골 · MCL/LCL' },
    { id: 'obl_cor_ant', labelKo: '전각·심부 MCL', labelEn: 'Ant. Horns', value: 0.012, descriptionKo: '반월상연골 전각 · 심부/표층 MCL · 호파지방패드' },
    { id: 'obl_cor_pat', labelKo: '슬개골·신전기전', labelEn: 'Patella', value: 0.026, descriptionKo: '슬개골 · 내/외측 슬개지대 · 슬개건 · 호파지방패드' },
  ],
};

export const ANKLE_PRESETS: Partial<Record<SliceAxis, SlicePreset[]>> = {
  axial: [
    { id: 'syndesmosis', labelKo: '경비결합', labelEn: 'Syndesmosis', value: 0.084, descriptionKo: '원위 경비골 · AITFL · PITFL · 가로경비인대' },
    { id: 'mortise', labelKo: '거퇴관절', labelEn: 'Mortise', value: 0.062, descriptionKo: '내/외과 · ATFL · PTFL · 후경거·경종·경주상인대' },
    { id: 'subtalar', labelKo: '거골하·족근동', labelEn: 'Sinus Tarsi', value: 0.048, descriptionKo: '거종골간인대(ITCL) · CFL · 스프링인대 · 족근관' },
    { id: 'calcaneus', labelKo: '종골·아킬레스', labelEn: 'Calcaneus', value: 0.032, descriptionKo: '종골 · 아킬레스건 부착부 · 비골근건' },
    { id: 'plantar', labelKo: '족저근막', labelEn: 'Plantar', value: 0.015, descriptionKo: '족저근막 · 발바닥 내재근 · 장족저인대' },
  ],
  coronal: [
    { id: 'achilles', labelKo: '아킬레스건', labelEn: 'Achilles', value: -0.076, descriptionKo: '종골 후방 · 아킬레스건 · 케이거 지방패드' },
    { id: 'posterior', labelKo: '후방 거퇴', labelEn: 'Post. Ankle', value: -0.052, descriptionKo: 'PITFL · CFL · 후방 거골하관절 · FHL건' },
    { id: 'mortise', labelKo: '내·외과 격자', labelEn: 'Mortise', value: -0.041, descriptionKo: '내·외과 동시 단면(+20° 보정) · 경골천장 · 거골 · 삼각인대' },
    { id: 'sinus_tarsi', labelKo: '족근동', labelEn: 'Sinus Tarsi', value: -0.026, descriptionKo: '거종골간인대 · 스프링인대 · 전경골근건 · 비골근건' },
    { id: 'midfoot', labelKo: '쇼파르·중족부', labelEn: 'Midfoot', value: -0.006, descriptionKo: '주상골 · 입방골 · 전경골근건 · 족배동맥' },
  ],
  sagittal: [
    { id: 'lateral', labelKo: '외과·비골근', labelEn: 'Lat. Malleolus', value: -0.097, descriptionKo: '외측복사뼈 · ATFL · CFL · PTFL · 비골근건' },
    { id: 'lat_talus', labelKo: '족근동·외측거골', labelEn: 'Sinus Tarsi', value: -0.080, descriptionKo: '족근동(ITCL) · AITFL · 전방 거퇴관절' },
    { id: 'midline', labelKo: '정중 발목', labelEn: 'Mid-Ankle', value: -0.073, descriptionKo: '경골천장 · 거골활차 · 종골 · 아킬레스건 · 족저근막' },
    { id: 'medial', labelKo: '내과·족근관', labelEn: 'Tarsal Tunnel', value: -0.056, descriptionKo: '내측복사뼈 · 삼각인대 · 스프링인대 · 족근관' },
  ],
  oblique_axial: [
    { id: 'peroneal_retro', labelKo: '외과후방·비골근', labelEn: 'Retromalleolar', value: 0.022, descriptionKo: '원위 경비골 · 상비골지대 · 단/장비골근건 · 아킬레스건' },
    { id: 'peroneal_curve', labelKo: '외과하방·PTFL', labelEn: 'Inframalleolar', value: 0.010, descriptionKo: '외과 · PTFL · 후경거인대 · 장비골/단비골근건 · 삼각인대' },
    { id: 'peroneal_subtalar', labelKo: '비골근건 직교(42°)', labelEn: 'Peroneal Obl.', value: 0.000, descriptionKo: '거골하·족근동 · 장비골/단비골근건 순수 횡단면(매직앵글 저감)' },
    { id: 'peroneal_calc', labelKo: '종골·스프링인대', labelEn: 'Spring Lig.', value: -0.012, descriptionKo: '종골 · 하비골지대 · 스프링인대 · 장비골/단비골근건' },
    { id: 'peroneal_dist', labelKo: '원위 비골근건', labelEn: 'Dist. Peroneals', value: -0.024, descriptionKo: '종골 전방 · 단/장비골근건 · 후경골근건 · 심비골신경' },
  ],
};

export function positionToSliceIndex(
  axis: SliceAxis,
  pos: number,
  module: AtlasModule = 'lower_limb',
): number {
  const { min, max } = getSliceRange(module, axis);
  const count = getSliceCount(module, axis);
  const clamped = Math.max(min, Math.min(max, pos));
  // Axial & oblique_axial go Superior (1) -> Inferior (count), matching clinical MRI stacks
  const rev = getModulePlaneFrame(module, axis).reverseStackOrder === true;
  const t = rev ? (max - clamped) / (max - min) : (clamped - min) / (max - min);
  return Math.max(1, Math.min(count, Math.round(t * (count - 1)) + 1));
}

export function sliceIndexToPosition(
  axis: SliceAxis,
  idx: number,
  module: AtlasModule = 'lower_limb',
): number {
  const { min, max } = getSliceRange(module, axis);
  const count = getSliceCount(module, axis);
  const clampedIdx = Math.max(1, Math.min(count, Math.round(idx)));
  const t = (clampedIdx - 1) / (count - 1);
  const rev = getModulePlaneFrame(module, axis).reverseStackOrder === true;
  return rev ? max - t * (max - min) : min + t * (max - min);
}

export function positionToProgress(
  axis: SliceAxis,
  pos: number,
  module: AtlasModule = 'lower_limb',
): number {
  const { min, max } = getSliceRange(module, axis);
  const clamped = Math.max(min, Math.min(max, pos));
  const rev = getModulePlaneFrame(module, axis).reverseStackOrder === true;
  return rev ? (max - clamped) / (max - min) : (clamped - min) / (max - min);
}

export function describeAnkleLevel(axis: SliceAxis, pos: number): string {
  if (axis === 'oblique_axial') {
    if (pos >= 0.016) return '외과후방·비골근 (Retromalleolar Peroneals)';
    if (pos >= 0.005) return '외과하방·PTFL (Inframalleolar / PTFL)';
    if (pos >= -0.006) return '거골하·비골근건 직교 (Subtalar / Peroneal Obl.)';
    if (pos >= -0.018) return '종골·스프링인대 (Calcaneus / Spring Lig.)';
    return '원위 비골근건 (Distal Peroneals)';
  }
  if (axis === 'axial') {
    if (pos >= 0.105) return '원위 하퇴 (Distal Leg)';
    if (pos >= 0.076) return '원위 경비인대결합 (Syndesmosis)';
    if (pos >= 0.056) return '거퇴관절 (Ankle Mortise)';
    if (pos >= 0.040) return '거골하·족근동 (Subtalar / Sinus Tarsi)';
    if (pos >= 0.024) return '종골·아킬레스 (Calcaneus / Achilles)';
    return '족저근막 (Plantar Heel)';
  }
  if (axis === 'coronal') {
    if (pos < -0.068) return '아킬레스건·후방 (Posterior / Achilles)';
    if (pos < -0.050) return '후방 거퇴관절 (Posterior Ankle)';
    if (pos < -0.034) return '내·외과 격자 (Ankle Mortise)';
    if (pos < -0.016) return '족근동 (Sinus Tarsi)';
    return '쇼파르·중족부 (Midfoot)';
  }
  if (pos < -0.092) return '외과·비골근 (Lateral Malleolus)';
  if (pos < -0.079) return '족근동·외측거골 (Sinus Tarsi)';
  if (pos < -0.064) return '정중 발목 (Mid-Ankle / Talar Dome)';
  return '내과·족근관 (Medial / Tarsal Tunnel)';
}

export let THUMBNAIL_LEVELS: SlicePreset[] = [
  { id: 'pelvis', labelKo: '골반', labelEn: 'Pelvis', value: 0.923, descriptionKo: '장골날개 · 천골 · 둔근' },
  { id: 'hip', labelKo: '고관절', labelEn: 'Hip', value: 0.85, descriptionKo: '대퇴골두 · 비구 · 대퇴삼각' },
  { id: 'prox_thigh', labelKo: '근위 대퇴', labelEn: 'Prox. Thigh', value: 0.745, descriptionKo: '대퇴직근 · 내전근 · 좌골신경' },
  { id: 'thigh', labelKo: '대퇴 중앙', labelEn: 'Mid-Thigh', value: 0.651, descriptionKo: '대퇴골 간부 · 대퇴사두근 · 햄스트링' },
  { id: 'dist_thigh', labelKo: '원위 대퇴', labelEn: 'Dist. Thigh', value: 0.52, descriptionKo: '내전근관 · 대퇴혈관 · 슬와 상부' },
  { id: 'knee', labelKo: '슬관절', labelEn: 'Knee', value: 0.438, descriptionKo: '대퇴과 · 슬개골 · 슬와혈관' },
  { id: 'prox_calf', labelKo: '근위 하퇴', labelEn: 'Prox. Leg', value: 0.34, descriptionKo: '비골두 · 전/후경골근 · 비복근' },
  { id: 'calf', labelKo: '하퇴 중앙', labelEn: 'Mid-Calf', value: 0.248, descriptionKo: '경골/비골 · 전/외/후방 구획' },
  { id: 'ankle', labelKo: '발목', labelEn: 'Ankle', value: 0.072, descriptionKo: '거골 · 족근관 · 아킬레스건' },
  { id: 'foot', labelKo: '발', labelEn: 'Foot', value: 0.031, descriptionKo: '중족골 · 족저근육 · 족배동맥' },
];

export let AXIAL_PRESETS: SlicePreset[] = [
  { id: 'pelvis', labelKo: '골반', labelEn: 'Pelvis', value: 0.923, descriptionKo: '장골날개 · 천골 · 둔근 · 장요근' },
  { id: 'hip', labelKo: '고관절', labelEn: 'Hip', value: 0.85, descriptionKo: '대퇴골두 · 비구순 · 장골/치골/좌골대퇴인대 · 좌골신경' },
  { id: 'thigh', labelKo: '대퇴', labelEn: 'Thigh', value: 0.651, descriptionKo: '대퇴골 간부 · 대퇴사두근 · 내전근 · 햄스트링' },
  { id: 'knee', labelKo: '슬관절', labelEn: 'Knee', value: 0.438, descriptionKo: 'ACL · PCL · 반월상연골 · MCL/LCL · 슬개건/대퇴사두건' },
  { id: 'calf', labelKo: '하퇴', labelEn: 'Calf', value: 0.248, descriptionKo: '경골/비골 · 전/외/후방 구획 근육 · 근막격막' },
  { id: 'ankle', labelKo: '발목', labelEn: 'Ankle', value: 0.072, descriptionKo: '거골 · 내/외측 복사뼈 · 족근관 · 아킬레스건' },
  { id: 'foot', labelKo: '발', labelEn: 'Foot', value: 0.031, descriptionKo: '중족골 · 족저근육 · 족배동맥 · 발아치' },
];

export function applyManifestLandmarks(landmarks: LowerLimbLandmarks): void {
  AXIAL_PRESETS = [
    { id: 'pelvis', labelKo: '골반', labelEn: 'Pelvis', value: landmarks.pelvis, descriptionKo: '장골날개 · 천골 · 둔근 · 장요근' },
    { id: 'hip', labelKo: '고관절', labelEn: 'Hip', value: landmarks.hip, descriptionKo: '대퇴골두 · 비구순 · 장골/치골/좌골대퇴인대 · 좌골신경' },
    { id: 'thigh', labelKo: '대퇴', labelEn: 'Thigh', value: landmarks.thigh, descriptionKo: '대퇴골 간부 · 대퇴사두근 · 내전근 · 햄스트링' },
    { id: 'knee', labelKo: '슬관절', labelEn: 'Knee', value: landmarks.knee, descriptionKo: 'ACL · PCL · 반월상연골 · MCL/LCL · 슬개건/대퇴사두건' },
    { id: 'calf', labelKo: '하퇴', labelEn: 'Calf', value: landmarks.calf, descriptionKo: '경골/비골 · 전/외/후방 구획 근육 · 근막격막' },
    { id: 'ankle', labelKo: '발목', labelEn: 'Ankle', value: landmarks.ankle, descriptionKo: '거골 · 내/외측 복사뼈 · 족근관 · 아킬레스건' },
    { id: 'foot', labelKo: '발', labelEn: 'Foot', value: landmarks.foot, descriptionKo: '중족골 · 족저근육 · 족배동맥 · 발아치' },
  ];
  THUMBNAIL_LEVELS = [
    { id: 'pelvis', labelKo: '골반', labelEn: 'Pelvis', value: landmarks.pelvis, descriptionKo: '장골날개 · 천골 · 둔근' },
    { id: 'hip', labelKo: '고관절', labelEn: 'Hip', value: landmarks.hip, descriptionKo: '대퇴골두 · 비구 · 대퇴삼각' },
    { id: 'prox_thigh', labelKo: '근위 대퇴', labelEn: 'Prox. Thigh', value: landmarks.hip * 0.45 + landmarks.thigh * 0.55, descriptionKo: '대퇴직근 · 내전근 · 좌골신경' },
    { id: 'thigh', labelKo: '대퇴 중앙', labelEn: 'Mid-Thigh', value: landmarks.thigh, descriptionKo: '대퇴골 간부 · 대퇴사두근 · 햄스트링' },
    { id: 'dist_thigh', labelKo: '원위 대퇴', labelEn: 'Dist. Thigh', value: landmarks.thigh * 0.4 + landmarks.knee * 0.6, descriptionKo: '내전근관 · 대퇴혈관 · 슬와 상부' },
    { id: 'knee', labelKo: '슬관절', labelEn: 'Knee', value: landmarks.knee, descriptionKo: '대퇴과 · 슬개골 · 슬와혈관' },
    { id: 'prox_calf', labelKo: '근위 하퇴', labelEn: 'Prox. Leg', value: landmarks.knee * 0.45 + landmarks.calf * 0.55, descriptionKo: '비골두 · 전/후경골근 · 비복근' },
    { id: 'calf', labelKo: '하퇴 중앙', labelEn: 'Mid-Calf', value: landmarks.calf, descriptionKo: '경골/비골 · 전/외/후방 구획' },
    { id: 'ankle', labelKo: '발목', labelEn: 'Ankle', value: landmarks.ankle, descriptionKo: '거골 · 족근관 · 아킬레스건' },
    { id: 'foot', labelKo: '발', labelEn: 'Foot', value: landmarks.foot, descriptionKo: '중족골 · 족저근육 · 족배동맥' },
  ];
  SLICE_RANGES.axial!.defaultPos = landmarks.thigh;
}

export function getModulePresets(module: AtlasModule, axis: SliceAxis): SlicePreset[] {
  if (module === 'hip') return HIP_PRESETS[axis] ?? [];
  if (module === 'knee') return KNEE_PRESETS[axis] ?? [];
  if (module === 'ankle') return ANKLE_PRESETS[axis] ?? [];
  return axis === 'axial' ? AXIAL_PRESETS : [];
}

export function describeHipLevel(axis: SliceAxis, pos: number): string {
  if (axis === 'oblique_axial') {
    if (pos >= 0.016) return '상방 비구순·이상근 (Sup. Labrum / Piriformis)';
    if (pos >= 0.005) return '전상방 비구순 (Anterosuperior Labrum)';
    if (pos >= -0.006) return '대퇴경부 장축 (Femoral Neck Axis / FAI)';
    if (pos >= -0.018) return '골두·경부 접합부 (Head-Neck Junction)';
    return '하방 경부·치골대퇴 (Inferior Neck / Pubofemoral)';
  }
  if (axis === 'axial') {
    if (pos >= 0.900) return '천장관절·둔근 (SI Joint / Gluteal)';
    if (pos >= 0.870) return '이상근·비구상연 (Piriformis / Sup. Labrum)';
    if (pos >= 0.851) return '대퇴골두·비구순 (Femoral Head / Labrum)';
    if (pos >= 0.834) return '고관절 중심 (Central Hip / Ligaments)';
    if (pos >= 0.810) return '대퇴경부·윤대 (Femoral Neck / Zona Orbicularis)';
    return '소전자·방형근 (Subtrochanteric / Q. Femoris)';
  }
  if (axis === 'coronal') {
    if (pos < -0.052) return '후방·천장/둔부 (Posterior / SI & Gluteus)';
    if (pos < -0.032) return '이상근·좌골신경 (Piriformis / Sciatic N.)';
    if (pos < -0.014) return '후방 고관절 (Posterior Hip / Ischiofemoral)';
    if (pos < 0.004) return '고관절 중심 (Mid-Hip / Labrum & Lig. Teres)';
    if (pos < 0.024) return '전방·혈관/인대 (Anterior Hip / Femoral Vessels)';
    return '치골결합·전방 (Pubic Symphysis / Anterior)';
  }
  if (pos < -0.118) return '대전자·중둔근 (Greater Trochanter)';
  if (pos < -0.096) return '외측 경부·윤대 (Lateral Neck / Zona)';
  if (pos < -0.076) return '대퇴골두·비구순 (Femoral Head / Labrum)';
  if (pos < -0.058) return '내측 비구·혈관 (Medial Acetabulum / Vessels)';
  return '골반벽·폐쇄막 (Pelvic Wall / Obturator)';
}

export function describeKneeLevel(axis: SliceAxis, pos: number): string {
  if (axis === 'oblique_sagittal') {
    if (pos < -0.021) return '외측·비골두 (Lateral / Fibular Head)';
    if (pos < -0.007) return '외측 반월상·호파 (Lateral Meniscus / Hoffa)';
    if (pos < 0.007) return 'ACL 전장 사위 (ACL Full-Length Obl. Sag.)';
    if (pos < 0.020) return '내측 반월상·PCL (Medial Meniscus / PCL)';
    return '내측·MCL (Medial / MCL)';
  }
  if (axis === 'oblique_coronal') {
    if (pos < -0.016) return '후방·PCL (Posterior / PCL)';
    if (pos < -0.005) return '후각 반월상연골 (Posterior Horns)';
    if (pos < 0.006) return 'ACL 장축 사위 (ACL In-Line / AM·PL)';
    if (pos < 0.019) return '전각·심부 MCL (Anterior Horns / Deep MCL)';
    return '슬개골·신전기전 (Patella / Extensor Mech.)';
  }
  if (axis === 'axial') {
    if (pos >= 0.459) return '슬개상·사두건 (Suprapatellar / Quad Tendon)';
    if (pos >= 0.436) return '슬개대퇴·과간와 (Patellofemoral / Notch)';
    if (pos >= 0.414) return '반월상연골·관절면 (Menisci / Joint Line)';
    if (pos >= 0.390) return '경골고평부·비골두 (Tibial Plateau / Fibular Head)';
    return '경골조면·슬개건 (Tibial Tuberosity / Patellar T.)';
  }
  if (axis === 'coronal') {
    if (pos < -0.050) return '후방·슬와부 (Posterior / Popliteal Fossa)';
    if (pos < -0.040) return 'PCL·후방관절 (Posterior Cruciate)';
    if (pos < -0.030) return '관절 중심·측부인대 (Mid-Joint / ACL·MCL·LCL)';
    if (pos < -0.009) return '전각·심부 MCL (Anterior Horn / Deep MCL)';
    return '슬개골·신전기전 (Patella / Extensor Mech.)';
  }
  if (pos < -0.105) return '외측·LCL/비골두 (Lateral / FCL & Fibular Head)';
  if (pos < -0.088) return '외측 반월상연골 (Lateral Meniscus)';
  if (pos < -0.076) return '정중·ACL/PCL (Central / Cruciate)';
  if (pos < -0.064) return '과간와·슬와혈관 (Intercondylar / Popliteal)';
  return '내측 반월상연골 (Medial Meniscus / MCL)';
}

export function formatLevelLabel(rawLevel: string, useEn: boolean): string {
  if (useEn) {
    const m = rawLevel.match(/\(([^()]+)\)\s*$/);
    if (m) return m[1].trim();
    return rawLevel;
  }
  return rawLevel.split(' (')[0].trim();
}

export function describeModuleLevel(
  module: AtlasModule,
  axis: SliceAxis,
  pos: number,
  mirrored = false,
): string {
  if (module === 'hip') return describeHipLevel(axis, pos);
  if (module === 'knee') return describeKneeLevel(axis, pos);
  if (module === 'ankle') return describeAnkleLevel(axis, pos);
  return describeSliceLevel(axis, pos, mirrored);
}

export function describeSliceLevel(axis: SliceAxis, pos: number, mirrored = false): string {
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
    if (pos < -0.068) return mirrored ? '좌측 하지 중앙 (Left Mid-Limb)' : '우측 하지 중앙 (Right Mid-Limb)';
    if (pos < -0.025) return '안쪽 / 내전 구획 (Medial)';
    if (pos < 0.025) return '정중선 / 천골·치골 (Midline)';
    return mirrored ? '우측 골반 (Right Pelvis)' : '좌측 골반 (Left Pelvis)';
  }
  if (pos < -0.055) return '후방 / 둔부·장딴지 (Posterior)';
  if (pos < -0.025) return '후면 구획 (Posterior Compartment)';
  if (pos < 0.015) return '중심 / 골간축 (Mid-Coronal)';
  if (pos < 0.058) return '전면 / 대퇴사두·슬개 (Anterior)';
  return '전족부 / 발가락 (Forefoot)';
}
