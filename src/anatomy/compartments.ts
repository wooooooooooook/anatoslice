import type { AnatomySystem, CompartmentId } from './types.ts';

export interface CompartmentMeta {
  id: CompartmentId;
  labelKo: string;
  labelEn: string;
  fillColor: string;
  leaderColor: string;
  borderColor: string;
  isMuscleGroup: boolean;
}

export const COMPARTMENT_META: Record<CompartmentId, CompartmentMeta> = {
  anterior_thigh: {
    id: 'anterior_thigh',
    labelKo: '대퇴 앞구획',
    labelEn: 'Anterior thigh',
    fillColor: '#b45c22',
    leaderColor: '#f08c46',
    borderColor: '#e89b5e',
    isMuscleGroup: true,
  },
  medial_thigh: {
    id: 'medial_thigh',
    labelKo: '대퇴 안쪽구획',
    labelEn: 'Medial thigh',
    fillColor: '#36a130',
    leaderColor: '#62d957',
    borderColor: '#7be870',
    isMuscleGroup: true,
  },
  posterior_thigh: {
    id: 'posterior_thigh',
    labelKo: '대퇴 뒤구획',
    labelEn: 'Posterior thigh',
    fillColor: '#387ea3',
    leaderColor: '#67bde6',
    borderColor: '#82cef2',
    isMuscleGroup: true,
  },
  gluteal_hip: {
    id: 'gluteal_hip',
    labelKo: '둔부·고관절',
    labelEn: 'Gluteal / Hip',
    fillColor: '#bd6338',
    leaderColor: '#f09464',
    borderColor: '#f5ac82',
    isMuscleGroup: true,
  },
  pelvic_deep: {
    id: 'pelvic_deep',
    labelKo: '골반·장요근',
    labelEn: 'Iliopsoas / Pelvis',
    fillColor: '#299488',
    leaderColor: '#55d6c7',
    borderColor: '#75e6d8',
    isMuscleGroup: true,
  },
  anterior_leg: {
    id: 'anterior_leg',
    labelKo: '하퇴 앞구획',
    labelEn: 'Anterior leg',
    fillColor: '#b45c22',
    leaderColor: '#f08c46',
    borderColor: '#e89b5e',
    isMuscleGroup: true,
  },
  lateral_leg: {
    id: 'lateral_leg',
    labelKo: '하퇴 가쪽구획',
    labelEn: 'Lateral leg',
    fillColor: '#36a130',
    leaderColor: '#62d957',
    borderColor: '#7be870',
    isMuscleGroup: true,
  },
  posterior_leg_sup: {
    id: 'posterior_leg_sup',
    labelKo: '하퇴 뒤구획(표층)',
    labelEn: 'Posterior leg (sup.)',
    fillColor: '#387ea3',
    leaderColor: '#67bde6',
    borderColor: '#82cef2',
    isMuscleGroup: true,
  },
  posterior_leg_deep: {
    id: 'posterior_leg_deep',
    labelKo: '하퇴 뒤구획(심층)',
    labelEn: 'Posterior leg (deep)',
    fillColor: '#5768bd',
    leaderColor: '#8c9eff',
    borderColor: '#a5b4ff',
    isMuscleGroup: true,
  },
  foot_dorsal: {
    id: 'foot_dorsal',
    labelKo: '발등 구획',
    labelEn: 'Dorsal foot',
    fillColor: '#b45c22',
    leaderColor: '#f08c46',
    borderColor: '#e89b5e',
    isMuscleGroup: true,
  },
  foot_plantar: {
    id: 'foot_plantar',
    labelKo: '발바닥 구획',
    labelEn: 'Plantar foot',
    fillColor: '#387ea3',
    leaderColor: '#67bde6',
    borderColor: '#82cef2',
    isMuscleGroup: true,
  },
  bone: {
    id: 'bone',
    labelKo: '뼈·골수',
    labelEn: 'Bones',
    fillColor: '#e8dfc8',
    leaderColor: '#e5e7eb',
    borderColor: '#ffffff',
    isMuscleGroup: false,
  },
  ligament: {
    id: 'ligament',
    labelKo: '인대·연골·근막',
    labelEn: 'Ligaments & Fascia',
    fillColor: '#a78bfa',
    leaderColor: '#c4a5ff',
    borderColor: '#d8c2ff',
    isMuscleGroup: false,
  },
  tendon: {
    id: 'tendon',
    labelKo: '힘줄 (건)',
    labelEn: 'Tendons',
    fillColor: '#14b8a6',
    leaderColor: '#5eead4',
    borderColor: '#99f6e4',
    isMuscleGroup: false,
  },
  artery: {
    id: 'artery',
    labelKo: '동맥',
    labelEn: 'Arteries',
    fillColor: '#e63946',
    leaderColor: '#ff545e',
    borderColor: '#ff8a90',
    isMuscleGroup: false,
  },
  vein: {
    id: 'vein',
    labelKo: '정맥',
    labelEn: 'Veins',
    fillColor: '#2d7ef7',
    leaderColor: '#5ea8ff',
    borderColor: '#91c4ff',
    isMuscleGroup: false,
  },
  nerve: {
    id: 'nerve',
    labelKo: '신경',
    labelEn: 'Nerves',
    fillColor: '#e8c725',
    leaderColor: '#ffe64d',
    borderColor: '#fff299',
    isMuscleGroup: false,
  },
};

export function classifyCompartment(nameEn: string, system: AnatomySystem): CompartmentId {
  if (system === 'bone' || system === 'skin') return 'bone';
  if (system === 'ligament') return 'ligament';
  if (system === 'tendon') return 'tendon';
  if (system === 'artery') return 'artery';
  if (system === 'vein') return 'vein';
  if (system === 'nerve') return 'nerve';

  const n = nameEn.toLowerCase();

  // Anterior thigh
  if (/(rectus femoris|vastus lateralis|vastus medialis|vastus intermedius|sartorius)/.test(n)) {
    return 'anterior_thigh';
  }
  // Medial thigh
  if (/(adductor magnus|adductor longus|adductor brevis|adductor minimus|pectineus|gracilis|obturator externus)/.test(n)) {
    return 'medial_thigh';
  }
  // Posterior thigh
  if (/(biceps femoris|semimembranosus|semitendinosus)/.test(n)) {
    return 'posterior_thigh';
  }
  // Gluteal / Hip
  if (/(gluteus max|gluteus med|gluteus min|gluteal burs|tensor fasciae latae|piriformis|obturator internus|quadratus femoris|gemellus)/.test(n)) {
    return 'gluteal_hip';
  }
  // Pelvis / Iliopsoas / Pelvic floor
  if (/(iliacus|psoas major|iliopectineal arch|coccygeus|iliococcygeus|pubo-analis|pubococcygeus|anal sphincter|levator ani)/.test(n)) {
    return 'pelvic_deep';
  }
  // Anterior leg
  if (/(tibialis anterior|extensor digitorum longus|extensor hallucis longus|fibularis tertius)/.test(n)) {
    return 'anterior_leg';
  }
  // Lateral leg
  if (/(fibularis longus|fibularis brevis)/.test(n)) {
    return 'lateral_leg';
  }
  // Posterior leg (superficial)
  if (/(gastrocnemius|soleus|plantaris|calcaneal tendon)/.test(n)) {
    return 'posterior_leg_sup';
  }
  // Posterior leg (deep)
  if (/(popliteus|tibialis posterior|flexor digitorum longus|flexor hallucis longus)/.test(n)) {
    return 'posterior_leg_deep';
  }
  // Foot dorsal
  if (/(extensor digitorum brevis|extensor hallucis brevis|dorsal interossei)/.test(n)) {
    return 'foot_dorsal';
  }
  // Foot plantar
  if (/(abductor hallucis|abductor digiti minimi|flexor digitorum brevis|flexor hallucis brevis|adductor hallucis|flexor digiti minimi|opponens digiti minimi|lumbrical|plantar interossei|quadratus plantae)/.test(n)) {
    return 'foot_plantar';
  }

  return 'anterior_thigh';
}

/**
 * Identifies thin enclosing membrane/sheath/septum/capsule structures in Z-Anatomy
 * (e.g., Fascia lata, Crural fascia, tendon sheaths, retinacula, intermuscular septa)
 * that should be rendered as stroke-only rings in 2D and sheer translucent shells in 3D
 * instead of solid fills obscuring underlying muscles, vessels, and nerves.
 */
export function isHollowFasciaStructure(nameEn: string, system: AnatomySystem): boolean {
  if (system !== 'ligament') return false;
  return /\b(fascia|tendon sheath|tendon sheaths|retinaculum|septum|articular capsule)\b/i.test(nameEn);
}
