import * as THREE from 'three';
import type {
  VariationBuildContext,
  VariationGroupSpec,
  VariationRegion,
} from './types.ts';
import {
  buildBipartitePatellaGeometries,
  buildOrganicTubeGeometry,
  buildOssicleGeometry,
  createVariantEntry,
} from './variationGeometry.ts';

export const VARIATION_REGION_LABELS: Record<VariationRegion, string> = {
  pelvis_hip: '골반·둔부',
  thigh: '대퇴',
  knee: '슬관절',
  leg: '하퇴',
  ankle_foot: '발목·족부',
};

export const VARIATION_REGION_LABELS_EN: Record<VariationRegion, string> = {
  pelvis_hip: 'Pelvis · Hip',
  thigh: 'Thigh',
  knee: 'Knee',
  leg: 'Leg',
  ankle_foot: 'Ankle · Foot',
};

const DEFAULT_PATELLA_BOUNDS = new THREE.Box3(
  new THREE.Vector3(-0.10602, 0.4186, -0.00409),
  new THREE.Vector3(-0.06284, 0.45953, 0.01866),
);

function getPatellaBounds(ctx: VariationBuildContext): THREE.Box3 {
  return ctx.baseById.get('ll_sk_002')?.bounds ?? DEFAULT_PATELLA_BOUNDS;
}

/**
 * Curated 17-group Lower Limb + Ankle Normal Variation Registry (21 clinical subtypes).
 * Coordinates are anchored directly to Z-Anatomy right lower-limb world space (meters):
 *   +Y: Superior, +Z: Anterior, -Z: Posterior, -X: Lateral (patient right), +X: Medial.
 */
export const VARIATION_GROUPS: VariationGroupSpec[] = [
  // ==================== BONE (5 groups) ====================
  {
    id: 'var_os_trigonum',
    titleKo: '삼각골',
    titleEn: 'Os trigonum',
    region: 'ankle_foot',
    system: 'bone',
    hostStructureIds: ['ll_sk_003'],
    options: [
      {
        id: 'os_trigonum',
        labelKo: '삼각골 (Os trigonum)',
        labelEn: 'Os trigonum (Accessory posterior talar ossicle)',
        shortTag: '부골 7~25%',
        kind: 'add',
        bestView: {
          module: 'ankle',
          axis: 'sagittal',
          position: -0.087,
          recommendedModality: 'mri',
          recommendedSequence: 't2fs',
          camera: { pos: [-0.26, 0.11, -0.17], lookAt: [-0.077, 0.057, -0.065] },
        },
        clinical: {
          prevalenceKo: '7~25% (양측성 약 50%)',
          classificationKo: 'Stieda process(융합형) vs Os trigonum(분리형)',
          anatomyDiffKo:
            '거골 후외측 결절(lateral tubercle)의 이차 골화중심이 유합되지 않아 독립된 원형·삼각형 부골로 남으며, 섬유연골성 결합(synchondrosis)으로 거골과 연결됩니다.',
          imagingFindingsKo:
            'MRI 시상면에서 거골 후방·종골 상방, 장무지굴근(FHL) 건 외측에 매끈한 피질골을 가진 부골이 관찰됩니다. 후방 발목 충돌증후군 시 synchondrosis 부위와 주변에 T2-FS 고신호(골수부종·활막염)가 동반됩니다.',
          clinicalPitfallKo:
            '급성 거골 후외측 결절 골절(Shepherd 골절)과 오진 주의! 삼각골은 경계가 매끈하고 피질골로 둘러싸여 있는 반면, 골절은 불규칙한 비피질화 골절선을 보입니다.',
        },
        buildEntries: (ctx) => [
          createVariantEntry({
            id: 'var_entry_os_trigonum',
            variationGroupId: 'var_os_trigonum',
            variationOptionId: 'os_trigonum',
            nameKo: '삼각골 [변이]',
            nameEn: 'Os trigonum [Variant]',
            system: 'bone',
            compartment: '발목 후방 골격 · 정상 변이',
            summaryKo:
              '거골 후외측 결절의 비유합으로 발생하는 대표적 부골(7~25%). 후방 발목 충돌증후군(PAIS) 및 Shepherd 골절 감별의 핵심 구조물.',
            geometry: buildOssicleGeometry([-0.077, 0.0565, -0.0702], [0.0064, 0.0056, 0.0058], [0.15, 0.2, 0], 18, 0.05),
            clippingPlanes: ctx.clippingPlanes,
          }),
        ],
      },
    ],
  },
  {
    id: 'var_accessory_navicular',
    titleKo: '부주상골',
    titleEn: 'Accessory navicular',
    region: 'ankle_foot',
    system: 'bone',
    hostStructureIds: ['ll_sk_005'],
    options: [
      {
        id: 'acc_nav_type2',
        labelKo: 'Geist Type II (연골결합형)',
        labelEn: 'Accessory navicular Type II (Synchondrosis)',
        shortTag: 'Type II',
        kind: 'add',
        bestView: {
          module: 'ankle',
          axis: 'axial',
          position: 0.053,
          recommendedModality: 'mri',
          recommendedSequence: 't2fs',
          camera: { pos: [0.07, 0.14, 0.09], lookAt: [-0.052, 0.053, -0.007] },
        },
        clinical: {
          prevalenceKo: '전체 4~21% (Type II는 약 50~60%로 가장 흔히 증상 유발)',
          classificationKo: 'Geist / Coughlin Type II (대형 8~12mm, 주상골과 1~2mm 섬유연골성 결합)',
          anatomyDiffKo:
            '주상골 조면의 내측(+X) 바로 옆에 삼각형·심장 모양의 큰 부골이 자리하며, 후경골근(PTT) 건이 이 부골에 주로 부착하여 기계적 전단력이 집중됩니다.',
          imagingFindingsKo:
            'MRI 축상면·관상면에서 주상골 조면과 부골 사이의 좁은 연골결합 틈이 관찰되며, 통증 유발 시 부골 내부와 인접 주상골에 T2-FS 골수부종이 특징적입니다.',
          clinicalPitfallKo:
            '내측 족부 통증 시 주상골 조면 박리골절로 오인하기 쉽습니다. 부골의 둥글고 잘 피질화된 경계와 양측성 발생 여부를 반드시 확인해야 합니다.',
        },
        buildEntries: (ctx) => [
          createVariantEntry({
            id: 'var_entry_acc_nav_type2',
            variationGroupId: 'var_accessory_navicular',
            variationOptionId: 'acc_nav_type2',
            nameKo: '부주상골 Type II [변이]',
            nameEn: 'Accessory navicular Type II [Variant]',
            system: 'bone',
            compartment: '족부 내측 골격 · 정상 변이',
            summaryKo:
              '주상골 내측 조면에 섬유연골결합(synchondrosis)으로 붙는 대형 부골. 성인/청소년 내측 족부 통증 및 후경골근건 기능부전과 밀접.',
            geometry: buildOssicleGeometry([-0.0472, 0.0528, -0.0068], [0.0056, 0.0066, 0.0062], [0.1, -0.25, 0.15], 18, 0.06),
            clippingPlanes: ctx.clippingPlanes,
          }),
        ],
      },
      {
        id: 'acc_nav_type1',
        labelKo: 'Geist Type I (종자골형)',
        labelEn: 'Accessory navicular Type I (Os tibiale externum)',
        shortTag: 'Type I',
        kind: 'add',
        bestView: {
          module: 'ankle',
          axis: 'axial',
          position: 0.055,
          recommendedModality: 'mri',
          recommendedSequence: 't1',
          camera: { pos: [0.07, 0.14, 0.09], lookAt: [-0.050, 0.054, -0.015] },
        },
        clinical: {
          prevalenceKo: '전체 부주상골의 약 30% (대부분 무증상)',
          classificationKo: 'Geist / Coughlin Type I (Os tibiale externum, 2~3mm 원형 종자골)',
          anatomyDiffKo:
            '주상골 조면과 완전히 분리되어 후경골근건(PTT) 원위부 섬유 내부에 독립적으로 매몰된 소형 원형 종자골입니다.',
          imagingFindingsKo:
            'MRI 축상면·CT에서 주상골로부터 3~5mm 후내측으로 떨어진 매끈한 소형 원형 골편으로 보이며, 보통 골수부종 없이 무증상 우연 소견입니다.',
          clinicalPitfallKo:
            '후경골근건 내 석회화 건병증(calcific tendinopathy)이나 작은 유리체로 오인할 수 있습니다. T1에서 지방 골수신호가 유지되면 부주상골 Type I입니다.',
        },
        buildEntries: (ctx) => [
          createVariantEntry({
            id: 'var_entry_acc_nav_type1',
            variationGroupId: 'var_accessory_navicular',
            variationOptionId: 'acc_nav_type1',
            nameKo: '부주상골 Type I [변이]',
            nameEn: 'Accessory navicular Type I [Variant]',
            system: 'bone',
            compartment: '족부 내측 골격 · 정상 변이',
            summaryKo:
              '후경골근건 원위부 내에 독립 매몰된 소형 종자골(os tibiale externum). 대부분 무증상이며 건내 석회화와 감별 필요.',
            geometry: buildOssicleGeometry([-0.0455, 0.0545, -0.0155], [0.0038, 0.0040, 0.0042], undefined, 16, 0.03),
            clippingPlanes: ctx.clippingPlanes,
          }),
        ],
      },
    ],
  },
  {
    id: 'var_bipartite_patella',
    titleKo: '이분 슬개골',
    titleEn: 'Bipartite patella',
    region: 'knee',
    system: 'bone',
    hostStructureIds: ['ll_sk_002'],
    options: [
      {
        id: 'bipartite_saupe3',
        labelKo: 'Saupe Type III (상외측)',
        labelEn: 'Bipartite patella Saupe Type III (Superolateral)',
        shortTag: 'Type III 75%',
        kind: 'split',
        replaceStructureIds: ['ll_sk_002'],
        bestView: {
          module: 'knee',
          axis: 'coronal',
          position: 0.007,
          recommendedModality: 'ct',
          recommendedCtWindow: 'bone',
          camera: { pos: [-0.22, 0.49, 0.24], lookAt: [-0.085, 0.440, 0.007] },
        },
        clinical: {
          prevalenceKo: '전체 2~3% (Saupe Type III가 약 75%, 남성 우세 9:1)',
          classificationKo: 'Saupe Type III (상외측 극, superolateral pole)',
          anatomyDiffKo:
            '슬개골 상외측(-X, +Y) 이차 골화중심이 유합되지 않고 외측광근(vastus lateralis) 견인력에 의해 분리된 상태로 섬유연골결합을 이룹니다.',
          imagingFindingsKo:
            'CT 관상면 뼈창과 MRI에서 상외측 극에 잘 피질화된 둥근 경계의 분리 골편과 균일한 연골결합 간격이 확인됩니다. 연골결합은 T2에서 얇고 매끈한 균일 신호로 보입니다.',
          clinicalPitfallKo:
            '무릎 외상 환자의 슬개골 골절(patellar fracture)로 가장 흔히 오진되는 정상 변이입니다! 전형적인 상외측 위치, 매끈한 피질화 경계, 양측성(약 40~50%) 확인이 필수입니다.',
        },
        buildEntries: (ctx) => {
          const { mainGeo, fragmentGeo } = buildBipartitePatellaGeometries(getPatellaBounds(ctx), 'type3');
          return [
            createVariantEntry({
              id: 'var_entry_bipartite_s3_main',
              variationGroupId: 'var_bipartite_patella',
              variationOptionId: 'bipartite_saupe3',
              nameKo: '슬개골 본체 (이분) [변이]',
              nameEn: 'Patella main body (Bipartite) [Variant]',
              system: 'bone',
              compartment: '슬관절 전방 · 정상 변이',
              summaryKo: 'Saupe Type III 이분 슬개골의 본체. 상외측 극이 분리된 매끈한 피질골 절흔을 형성합니다.',
              geometry: mainGeo,
              clippingPlanes: ctx.clippingPlanes,
              color: '#ebe2cb',
              sectionColor: '#f3ead5',
            }),
            createVariantEntry({
              id: 'var_entry_bipartite_s3_frag',
              variationGroupId: 'var_bipartite_patella',
              variationOptionId: 'bipartite_saupe3',
              nameKo: '상외측 분리 골편 (Saupe III) [변이]',
              nameEn: 'Superolateral fragment (Saupe III) [Variant]',
              system: 'bone',
              compartment: '슬관절 전방 · 정상 변이',
              summaryKo: 'Saupe Type III(75%)의 상외측 부골편. 외상성 슬개골 골절과 반드시 감별해야 합니다.',
              geometry: fragmentGeo,
              clippingPlanes: ctx.clippingPlanes,
              color: '#f5d08a',
              sectionColor: '#fae0a8',
            }),
          ];
        },
      },
      {
        id: 'bipartite_saupe2',
        labelKo: 'Saupe Type II (외측 수직)',
        labelEn: 'Bipartite patella Saupe Type II (Lateral vertical)',
        shortTag: 'Type II 20%',
        kind: 'split',
        replaceStructureIds: ['ll_sk_002'],
        bestView: {
          module: 'knee',
          axis: 'coronal',
          position: 0.007,
          recommendedModality: 'ct',
          recommendedCtWindow: 'bone',
          camera: { pos: [-0.22, 0.49, 0.24], lookAt: [-0.085, 0.440, 0.007] },
        },
        clinical: {
          prevalenceKo: '이분 슬개골 중 약 20%',
          classificationKo: 'Saupe Type II (외측 가장자리 수직 분리, lateral margin)',
          anatomyDiffKo:
            '슬개골 외측(-X) 변연부가 수직 방향으로 길게 분리되어 있으며, 외측 슬개지지대(lateral retinaculum)와 외측광근의 외측 견인을 받습니다.',
          imagingFindingsKo:
            'CT 관상면·축상면에서 슬개골 외측 1/4을 수직으로 가르는 매끈한 피질화 분리선과 둥근 변연이 관찰됩니다.',
          clinicalPitfallKo:
            '수직 슬개골 골절(vertical patellar fracture)과 매우 유사합니다. 통증 국재화(압통점)와 MRI상 관절연골 연속성 및 골절선 주변 출혈/부종 여부를 확인하세요.',
        },
        buildEntries: (ctx) => {
          const { mainGeo, fragmentGeo } = buildBipartitePatellaGeometries(getPatellaBounds(ctx), 'type2');
          return [
            createVariantEntry({
              id: 'var_entry_bipartite_s2_main',
              variationGroupId: 'var_bipartite_patella',
              variationOptionId: 'bipartite_saupe2',
              nameKo: '슬개골 내측 본체 (이분) [변이]',
              nameEn: 'Patella medial body (Bipartite) [Variant]',
              system: 'bone',
              compartment: '슬관절 전방 · 정상 변이',
              summaryKo: 'Saupe Type II 이분 슬개골의 내측 본체. 수직 외측 분리면을 보입니다.',
              geometry: mainGeo,
              clippingPlanes: ctx.clippingPlanes,
              color: '#ebe2cb',
              sectionColor: '#f3ead5',
            }),
            createVariantEntry({
              id: 'var_entry_bipartite_s2_frag',
              variationGroupId: 'var_bipartite_patella',
              variationOptionId: 'bipartite_saupe2',
              nameKo: '외측 수직 골편 (Saupe II) [변이]',
              nameEn: 'Lateral vertical fragment (Saupe II) [Variant]',
              system: 'bone',
              compartment: '슬관절 전방 · 정상 변이',
              summaryKo: 'Saupe Type II(20%)의 수직 외측 분리 골편. 수직 슬개골 골절과의 감별이 중요합니다.',
              geometry: fragmentGeo,
              clippingPlanes: ctx.clippingPlanes,
              color: '#f5d08a',
              sectionColor: '#fae0a8',
            }),
          ];
        },
      },
    ],
  },
  {
    id: 'var_fabella',
    titleKo: '파벨라 (비복근 종자골)',
    titleEn: 'Fabella',
    region: 'knee',
    system: 'bone',
    hostStructureIds: ['ll_mu_029', 'll_sk_030'],
    options: [
      {
        id: 'fabella',
        labelKo: '파벨라 (Fabella)',
        labelEn: 'Fabella (Sesamoid in lateral gastrocnemius)',
        shortTag: '종자골 10~30%',
        kind: 'add',
        bestView: {
          module: 'knee',
          axis: 'sagittal',
          position: -0.106,
          recommendedModality: 'mri',
          recommendedSequence: 't1',
          camera: { pos: [-0.28, 0.48, -0.18], lookAt: [-0.105, 0.453, -0.058] },
        },
        clinical: {
          prevalenceKo: '10~30% (동아시아인에서는 최대 30~40%까지 보고, 양측성 약 70%)',
          classificationKo: '골성(bony) vs 연골성(cartilaginous) 파벨라',
          anatomyDiffKo:
            '외측 비복근두(lateral head of gastrocnemius) 기시건 내에 매몰된 종자골로, 대퇴골 외측과(lateral femoral condyle) 후면 바로 뒤에 위치합니다.',
          imagingFindingsKo:
            'MRI 시상면에서 대퇴골 외측과 후면에 전방 관절면이 평탄하게 마주보는 타원형 골편으로 보이며, 골성일 경우 내부 T1 지방골수신호가 선명합니다.',
          clinicalPitfallKo:
            '슬관절 내 유리체(intra-articular loose body)나 골극 분리편, 혹은 슬관절 외측 대퇴과 박리골절로 오인하지 않도록 외측 비복근두 힘줄 내 위치를 확인하세요.',
        },
        buildEntries: (ctx) => [
          createVariantEntry({
            id: 'var_entry_fabella',
            variationGroupId: 'var_fabella',
            variationOptionId: 'fabella',
            nameKo: '파벨라 [변이]',
            nameEn: 'Fabella [Variant]',
            system: 'bone',
            compartment: '슬와 외측 후방 · 정상 변이',
            summaryKo:
              '외측 비복근두 힘줄 내에 위치하는 종자골(동아시아인 30~40%). 관절내 유리체 오인 및 파벨라 증후군/총비골신경 압박 원인.',
            geometry: buildOssicleGeometry([-0.106, 0.453, -0.0595], [0.0058, 0.0074, 0.0049], [-0.18, 0.12, 0], 18, 0.04),
            clippingPlanes: ctx.clippingPlanes,
          }),
        ],
      },
    ],
  },
  {
    id: 'var_os_peroneum',
    titleKo: '비골부골',
    titleEn: 'Os peroneum',
    region: 'ankle_foot',
    system: 'bone',
    hostStructureIds: ['ll_sk_006', 'll_tn_010'],
    options: [
      {
        id: 'os_peroneum',
        labelKo: '비골부골 (Os peroneum)',
        labelEn: 'Os peroneum',
        shortTag: '종자골 4~30%',
        kind: 'add',
        bestView: {
          module: 'ankle',
          axis: 'axial',
          position: 0.033,
          recommendedModality: 'ct',
          recommendedCtWindow: 'bone',
          camera: { pos: [-0.24, 0.10, 0.02], lookAt: [-0.112, 0.033, -0.013] },
        },
        clinical: {
          prevalenceKo: '골성 4~30% (연골/섬유연골성 포함 시 거의 모든 인체에서 존재)',
          classificationKo: '단일(single) vs 이분/다분(bipartite/multipartite) Os peroneum',
          anatomyDiffKo:
            '장비골근(fibularis longus) 건이 입방골(cuboid) 외측·족저 구(groove)를 돌아 발바닥으로 꺾이는 부위에 위치한 타원형 종자골입니다.',
          imagingFindingsKo:
            'CT 뼈창 및 MRI 축상면에서 입방골 외측·족저에 매끈한 피질골을 지닌 타원형 종자골로 보입니다. 골편이 6mm 이상 후방 전위되거나 벌어지면 장비골근건 파열을 강력히 시사합니다.',
          clinicalPitfallKo:
            '제5중족골 기저부 박리골절(Jones/pseudo-Jones) 또는 입방골 골절로 오진하기 쉽습니다. 건 주행상 정확한 위치와 전위 정도(painful os peroneum syndrome)를 확인하세요.',
        },
        buildEntries: (ctx) => [
          createVariantEntry({
            id: 'var_entry_os_peroneum',
            variationGroupId: 'var_os_peroneum',
            variationOptionId: 'os_peroneum',
            nameKo: '비골부골 [변이]',
            nameEn: 'Os peroneum [Variant]',
            system: 'bone',
            compartment: '족부 외측 골격 · 정상 변이',
            summaryKo:
              '입방골 외측·족저 구에서 장비골근건 내에 위치하는 종자골. 제5중족골/입방골 박리골절 감별 및 장비골근건 파열 지표.',
            geometry: buildOssicleGeometry([-0.1155, 0.0328, -0.0135], [0.0044, 0.0048, 0.0060], [0.15, -0.2, 0.1], 18, 0.04),
            clippingPlanes: ctx.clippingPlanes,
          }),
        ],
      },
    ],
  },

  // ==================== LIGAMENT (2 groups) ====================
  {
    id: 'var_bifid_atfl',
    titleKo: '이분 전거비인대',
    titleEn: 'Bifid ATFL (Double-band)',
    region: 'ankle_foot',
    system: 'ligament',
    hostStructureIds: ['ll_jg_009'],
    options: [
      {
        id: 'bifid_atfl',
        labelKo: '상·하 2다발 (Bifid)',
        labelEn: 'Double-band ATFL (Superior + Inferior fascicles)',
        shortTag: '2다발 40~65%',
        kind: 'replace',
        replaceStructureIds: ['ll_jg_009'],
        bestView: {
          module: 'ankle',
          axis: 'coronal',
          position: -0.030,
          recommendedModality: 'mri',
          recommendedSequence: 't2fs',
          camera: { pos: [-0.23, 0.095, 0.03], lookAt: [-0.096, 0.061, -0.037] },
        },
        clinical: {
          prevalenceKo: '40~65% (최근 해부·초음파 연구에서 단일 다발만큼 흔한 변이)',
          classificationKo: '상다발(관절내, intra-articular) + 하다발(관절외, extra-articular / CFL 연결성)',
          anatomyDiffKo:
            '단일 띠 대신 비골 외과 전방에서 거골 경부로 뻗는 2개의 독립된 다발(상·하)로 구성됩니다. 상다발은 관절낭내 주행, 하다발은 CFL과 아치형 섬유(arciform fibers)로 연결됩니다.',
          imagingFindingsKo:
            'MRI 관상면/축상면에서 상·하 2개의 뚜렷한 저신호 인대 띠와 그 사이의 얇은 관절액/지방 틈(혈관 통로)이 분리되어 보입니다.',
          clinicalPitfallKo:
            '정상 2다발 사이의 틈을 부분 파열(partial tear)이나 종파열(longitudinal split tear)로 오진하기 쉽습니다! 상다발 단독 파열 시 만성 미세불안정(microinstability)이 발생할 수 있습니다.',
        },
        buildEntries: (ctx) => [
          createVariantEntry({
            id: 'var_entry_bifid_atfl_sup',
            variationGroupId: 'var_bifid_atfl',
            variationOptionId: 'bifid_atfl',
            nameKo: '전거비인대 상다발 [변이]',
            nameEn: 'ATFL superior fascicle [Variant]',
            system: 'ligament',
            compartment: '외측 발목 인대 · 정상 변이',
            summaryKo: '이분 전거비인대의 관절내 상다발. 외측 발목 염좌 시 가장 먼저 손상되는 구조물.',
            geometry: buildOrganicTubeGeometry(
              [
                [-0.1012, 0.0642, -0.0402],
                [-0.0962, 0.0630, -0.0368],
                [-0.0910, 0.0620, -0.0335],
              ],
              (t) => {
                const flare = 1 + 0.14 * Math.pow(Math.abs(t * 2 - 1), 3);
                return [0.0020 * flare, 0.0022 * flare];
              },
              16,
              14,
            ),
            clippingPlanes: ctx.clippingPlanes,
            color: '#c4b5fd',
            sectionColor: '#d0c4ff',
          }),
          createVariantEntry({
            id: 'var_entry_bifid_atfl_inf',
            variationGroupId: 'var_bifid_atfl',
            variationOptionId: 'bifid_atfl',
            nameKo: '전거비인대 하다발 [변이]',
            nameEn: 'ATFL inferior fascicle [Variant]',
            system: 'ligament',
            compartment: '외측 발목 인대 · 정상 변이',
            summaryKo: '이분 전거비인대의 관절외 하다발. CFL과 연결되어 외측 안정성을 보조합니다.',
            geometry: buildOrganicTubeGeometry(
              [
                [-0.1014, 0.0574, -0.0404],
                [-0.0964, 0.0566, -0.0370],
                [-0.0912, 0.0558, -0.0336],
              ],
              (t) => {
                const flare = 1 + 0.14 * Math.pow(Math.abs(t * 2 - 1), 3);
                return [0.0018 * flare, 0.0020 * flare];
              },
              16,
              14,
            ),
            clippingPlanes: ctx.clippingPlanes,
            color: '#a78bfa',
            sectionColor: '#b794f4',
          }),
        ],
      },
    ],
  },
  {
    id: 'var_bassett_ligament',
    titleKo: '바셋 인대 (AITFL 과잉 다발)',
    titleEn: "Bassett's ligament",
    region: 'ankle_foot',
    system: 'ligament',
    hostStructureIds: ['ll_jg_010'],
    options: [
      {
        id: 'bassett_aitfl',
        labelKo: '바셋 인대 (Accessory AITFL)',
        labelEn: "Bassett's ligament (Distal fascicle of AITFL)",
        shortTag: '과잉다발 21~92%',
        kind: 'add',
        bestView: {
          module: 'ankle',
          axis: 'axial',
          position: 0.070,
          recommendedModality: 'mri',
          recommendedSequence: 't2fs',
          camera: { pos: [-0.22, 0.115, 0.05], lookAt: [-0.101, 0.070, -0.033] },
        },
        clinical: {
          prevalenceKo: '해부학적 존재 70~92%, MRI에서 명확한 독립 다발 약 21~40%',
          classificationKo: 'AITFL 원위 독립 부속 다발 (distal/accessory fascicle)',
          anatomyDiffKo:
            '전하경비인대(AITFL) 본체 바로 원위부·평행하게 주행하며 거골 활차(talar dome) 전외측 연골 모서리를 스치듯 가로지르는 독립 띠입니다.',
          imagingFindingsKo:
            'MRI 축상면·관상면에서 거퇴관절 전외측(AITFL 직하방)에 독립된 저신호 인대 다발이 확인됩니다. 비후되거나 주변 활막 비후가 동반되면 전외측 발목 충돌을 시사합니다.',
          clinicalPitfallKo:
            'ATFL과 위치가 인접해 ATFL 손상/박리 조각이나 관절내 섬유띠(meniscoid lesion)로 오인할 수 있습니다. 족배굴곡 시 거골 전외측과 마찰하여 연골 손상을 유발합니다.',
        },
        buildEntries: (ctx) => [
          createVariantEntry({
            id: 'var_entry_bassett_lig',
            variationGroupId: 'var_bassett_ligament',
            variationOptionId: 'bassett_aitfl',
            nameKo: '바셋 인대 [변이]',
            nameEn: "Bassett's ligament [Variant]",
            system: 'ligament',
            compartment: '원위 경비인대결합 · 정상 변이',
            summaryKo:
              'AITFL 원위부에 평행 주행하는 독립 부속 다발. 비후 시 전외측 발목 충돌증후군의 주요 원인.',
            geometry: buildOrganicTubeGeometry(
              [
                [-0.0968, 0.0750, -0.0260],
                [-0.1014, 0.0702, -0.0330],
                [-0.1058, 0.0655, -0.0402],
              ],
              (t) => {
                const flare = 1 + 0.12 * Math.pow(Math.abs(t * 2 - 1), 3);
                return [0.0022 * flare, 0.0030 * flare];
              },
              14,
              14,
            ),
            clippingPlanes: ctx.clippingPlanes,
            color: '#e879f9',
            sectionColor: '#f0abfc',
          }),
        ],
      },
    ],
  },

  // ==================== MUSCLE (4 groups) ====================
  {
    id: 'var_accessory_soleus',
    titleKo: '과잉 가자미근',
    titleEn: 'Accessory soleus muscle',
    region: 'ankle_foot',
    system: 'muscle',
    hostStructureIds: ['ll_mu_052', 'll_tn_000'],
    options: [
      {
        id: 'accessory_soleus',
        labelKo: '과잉 가자미근 (Kager 침범)',
        labelEn: 'Accessory soleus (Kager fat pad)',
        shortTag: '과잉근 0.7~5.5%',
        kind: 'add',
        bestView: {
          module: 'ankle',
          axis: 'sagittal',
          position: -0.074,
          recommendedModality: 'mri',
          recommendedSequence: 't1',
          camera: { pos: [-0.28, 0.14, -0.14], lookAt: [-0.074, 0.095, -0.064] },
        },
        clinical: {
          prevalenceKo: '0.7~5.5% (젊은 성인·운동선수에서 주로 발견)',
          classificationKo: '부착 유형 5형(아킬레스건 부착, 종골 상면/내측 근성·건성 부착 등)',
          anatomyDiffKo:
            '원위 가자미근 전내측에서 기시해 아킬레스건(calcaneal tendon) 앞쪽 케이거 지방패드(Kager fat pad)를 가득 채우며 종골 상내측으로 내려오는 부속 근육입니다.',
          imagingFindingsKo:
            'MRI 시상면·축상면에서 Kager 지방패드를 대체하는 뚜렷한 경계의 근육 등신호(isointense to skeletal muscle) 종괴가 아킬레스건 전방에 보입니다. T1에서 지방 억제가 없으며 조영증강되지 않습니다.',
          clinicalPitfallKo:
            '발목 후내측의 무통/통증성 연부조직 종양(지방육종·혈관종·신경초종)이나 낭종으로 가장 흔히 오인되는 정상 변이! 반드시 모든 시퀀스에서 정상 골격근과 동일한 신호·근섬유 결을 확인하세요.',
        },
        buildEntries: (ctx) => [
          createVariantEntry({
            id: 'var_entry_acc_soleus',
            variationGroupId: 'var_accessory_soleus',
            variationOptionId: 'accessory_soleus',
            nameKo: '과잉 가자미근 [변이]',
            nameEn: 'Accessory soleus muscle [Variant]',
            system: 'muscle',
            compartment: '하퇴 후방 심부 · Kager 지방패드',
            compartmentId: 'posterior_leg_deep',
            muscleDepth: 'deep',
            summaryKo:
              '아킬레스건 전방 Kager 지방패드를 채우는 과잉 근육(0.7~5.5%). 발목 후방 연부조직 종괴와의 감별이 핵심.',
            geometry: buildOrganicTubeGeometry(
              [
                [-0.078, 0.168, -0.064],
                [-0.075, 0.125, -0.063],
                [-0.073, 0.088, -0.064],
                [-0.069, 0.050, -0.068],
              ],
              (t) => {
                // Fusiform belly bulging inside Kager's fat pad, tapering gently to distal tendon
                const belly = Math.sin(Math.pow(t, 0.85) * Math.PI);
                return [0.004 + 0.0115 * belly, 0.0035 + 0.0095 * belly];
              },
              24,
              18,
            ),
            clippingPlanes: ctx.clippingPlanes,
            color: '#d94862',
            sectionColor: '#e05a73',
          }),
        ],
      },
    ],
  },
  {
    id: 'var_peroneus_quartus',
    titleKo: '제4비골근',
    titleEn: 'Peroneus quartus muscle',
    region: 'ankle_foot',
    system: 'muscle',
    hostStructureIds: ['ll_mu_014', 'll_mu_015'],
    options: [
      {
        id: 'peroneus_quartus',
        labelKo: '제4비골근 (외과후방 협착)',
        labelEn: 'Peroneus quartus',
        shortTag: '과잉근 10~22%',
        kind: 'add',
        bestView: {
          module: 'ankle',
          axis: 'axial',
          position: 0.072,
          recommendedModality: 'mri',
          recommendedSequence: 't1',
          camera: { pos: [-0.26, 0.13, -0.06], lookAt: [-0.104, 0.072, -0.056] },
        },
        clinical: {
          prevalenceKo: '10~22% (가장 흔한 발목 과잉 근육 중 하나)',
          classificationKo: 'Peroneocalcaneus externum(가장 흔함) · Peroneocuboideus 등',
          anatomyDiffKo:
            '주로 단비골근(fibularis brevis) 원위부 근복에서 기시하여 외과 후방 구(retromalleolar groove)에서 단·장비골근의 후내측에 위치해 종골 외측 retrotrochlear eminence에 부착합니다.',
          imagingFindingsKo:
            'MRI 축상면에서 외과 후방 구에 2개(FL, FB)가 아닌 3개의 건/근복 구조가 모여 있는 "3-structure sign"이 특징적이며, 단비골근의 C자형 얇아짐이나 종파열이 동반될 수 있습니다.',
          clinicalPitfallKo:
            '외과 후방 구획 과밀화(crowding)로 단비골근 종파열(longitudinal split tear)을 유발하거나, 파열된 단비골근 조각·활막염/종괴로 오인할 수 있습니다.',
        },
        buildEntries: (ctx) => [
          createVariantEntry({
            id: 'var_entry_peroneus_quartus',
            variationGroupId: 'var_peroneus_quartus',
            variationOptionId: 'peroneus_quartus',
            nameKo: '제4비골근 [변이]',
            nameEn: 'Peroneus quartus muscle [Variant]',
            system: 'muscle',
            compartment: '외과 후방 구획 · 정상 변이',
            compartmentId: 'lateral_leg',
            muscleDepth: 'deep',
            summaryKo:
              '외과 후방 구를 지나는 가장 흔한 발목 과잉 근육(10~22%). 구획 협착 및 단비골근 종파열 유발 인자.',
            geometry: buildOrganicTubeGeometry(
              [
                [-0.104, 0.175, -0.052],
                [-0.103, 0.115, -0.057],
                [-0.105, 0.066, -0.059],
                [-0.102, 0.038, -0.053],
              ],
              (t) => {
                if (t < 0.62) {
                  const s = Math.sin((t / 0.62) * Math.PI);
                  return [0.0028 + 0.0044 * s, 0.0025 + 0.0036 * s];
                }
                return [0.0025, 0.0021];
              },
              22,
              16,
            ),
            clippingPlanes: ctx.clippingPlanes,
            color: '#c95c6e',
            sectionColor: '#d96b7c',
          }),
        ],
      },
    ],
  },
  {
    id: 'var_absent_plantaris',
    titleKo: '족척근 선천 결손',
    titleEn: 'Absent plantaris muscle',
    region: 'leg',
    system: 'muscle',
    hostStructureIds: ['ll_mu_040', 'll_tn_024'],
    options: [
      {
        id: 'absent_plantaris',
        labelKo: '선천 결손 (Absence)',
        labelEn: 'Congenital absence of plantaris',
        shortTag: '결손 7~20%',
        kind: 'absent',
        absentStructureIds: ['ll_mu_040', 'll_tn_024'],
        bestView: {
          module: 'lower_limb',
          axis: 'axial',
          position: 0.34,
          recommendedModality: 'mri',
          recommendedSequence: 't1',
          camera: { pos: [-0.30, 0.44, -0.26], lookAt: [-0.075, 0.34, -0.055] },
        },
        clinical: {
          prevalenceKo: '7~20% (일측성 또는 양측성 무증상 변이)',
          classificationKo: '선천적 무발생 (Agenesis)',
          anatomyDiffKo:
            '가자미근과 내측 비복근 사이를 주행하는 가느다란 족척근 근복 및 긴 건이 완전히 존재하지 않습니다.',
          imagingFindingsKo:
            'MRI 축상면에서 내측 비복근-가자미근 근막면(intermuscular plane) 및 아킬레스건 내측 변연에 정상적으로 보이던 저신호 점(족척근건)이 관찰되지 않습니다.',
          clinicalPitfallKo:
            '급성 종아리 통증 환자에서 족척근건이 보이지 않을 때 완전 파열(complete rupture/tennis leg)로 오진 주의! 아킬레스건 주변 부종/혈종 유무와 반대측 비교로 감별합니다.',
        },
      },
    ],
  },
  {
    id: 'var_absent_fibularis_tertius',
    titleKo: '제3비골근 선천 결손',
    titleEn: 'Absent fibularis tertius',
    region: 'ankle_foot',
    system: 'muscle',
    hostStructureIds: ['ll_mu_016', 'll_tn_011'],
    options: [
      {
        id: 'absent_fibularis_tertius',
        labelKo: '선천 결손 (Absence)',
        labelEn: 'Congenital absence of fibularis tertius',
        shortTag: '결손 5~15%',
        kind: 'absent',
        absentStructureIds: ['ll_mu_016', 'll_tn_011'],
        bestView: {
          module: 'ankle',
          axis: 'axial',
          position: 0.095,
          recommendedModality: 'mri',
          recommendedSequence: 't1',
          camera: { pos: [-0.26, 0.16, 0.08], lookAt: [-0.105, 0.095, -0.025] },
        },
        clinical: {
          prevalenceKo: '5~15% (인종·개체별 차이 큼)',
          classificationKo: '선천적 무발생 (Agenesis)',
          anatomyDiffKo:
            '하퇴 전방 구획 외측 하부에서 기시해 제5중족골 기저부 배측으로 뻗는 제3비골근(fibularis/peroneus tertius)이 없습니다.',
          imagingFindingsKo:
            'MRI 축상면에서 장지신근(EDL) 외측 직하방과 상/하신근지지대 아래에 근육·건 신호가 비어 있으며 인접 EDL 외측 섬유가 그 공간을 차지합니다.',
          clinicalPitfallKo:
            '발목 전외측 손상 후 건 결손을 EDL 외측 다발 완전 파열로 착각하거나, 제5중족골 배측 이식건 채취 계획 시 사전 영상 확인 없이 진입하지 않도록 주의해야 합니다.',
        },
      },
    ],
  },

  // ==================== NERVE (2 groups, multi-subtype) ====================
  {
    id: 'var_sciatic_piriformis',
    titleKo: '좌골신경-이상근 관계 변이',
    titleEn: 'Sciatic nerve–piriformis variation',
    region: 'pelvis_hip',
    system: 'nerve',
    hostStructureIds: ['ll_nv_023', 'll_mu_038'],
    options: [
      {
        id: 'beaton_type_b',
        labelKo: 'Beaton Type B (이상근 관통)',
        labelEn: 'Beaton & Anson Type B (Divided nerve piercing piriformis)',
        shortTag: 'Type B ~12%',
        kind: 'replace',
        replaceStructureIds: ['ll_nv_023'],
        bestView: {
          module: 'hip',
          axis: 'axial',
          position: 0.878,
          recommendedModality: 'mri',
          recommendedSequence: 't2fs',
          camera: { pos: [-0.28, 0.96, -0.34], lookAt: [-0.068, 0.870, -0.052] },
        },
        clinical: {
          prevalenceKo: '약 12% (비정형 변이 중 압도적 1위, 표준 Type A는 ~84%)',
          classificationKo: 'Beaton & Anson Type B (총비골신경 다발이 이상근 근복 관통, 경골신경은 하방 통과)',
          anatomyDiffKo:
            '좌골신경이 골반 내에서 조기 분지하여 경골부(tibial)는 이상근 아래를 지나고, 총비골부(common fibular)는 이상근 근복 한가운데를 직접 뚫고 지나갑니다.',
          imagingFindingsKo:
            'MRI 축상면(Y≈87.8cm)에서 이상근 근복 내부를 가로지르는 고/등신호 신경 다발과 이상근 분리가 확인되며, 심부 둔부 증후군(이상근 증후군) 환자에서 신경 비후·T2 고신호가 동반됩니다.',
          clinicalPitfallKo:
            '고관절 후방 도달법, 이상근 주사/차단술, 내시경 감압술 시 총비골신경 직접 손상 위험이 매우 높으며, 보존적 치료에 불응하는 좌골신경통의 대표적 해부학적 원인입니다.',
        },
        buildEntries: (ctx) => [
          createVariantEntry({
            id: 'var_entry_sciatic_b_tibial',
            variationGroupId: 'var_sciatic_piriformis',
            variationOptionId: 'beaton_type_b',
            nameKo: '좌골신경 경골부 (하방 통과) [변이]',
            nameEn: 'Sciatic nerve tibial div. (inferior) [Variant]',
            system: 'nerve',
            compartment: '둔부·대퇴 후방 · Beaton Type B',
            summaryKo: 'Beaton Type B에서 이상근 하방으로 정상 통과하는 경골신경 다발.',
            geometry: buildOrganicTubeGeometry(
              [
                [-0.028, 0.960, -0.032],
                [-0.052, 0.880, -0.046],
                [-0.064, 0.842, -0.056],
                [-0.068, 0.740, -0.058],
                [-0.069, 0.620, -0.054],
                [-0.072, 0.535, -0.050],
              ],
              () => [0.0046, 0.0040],
              26,
              14,
            ),
            clippingPlanes: ctx.clippingPlanes,
            color: '#facc15',
            sectionColor: '#fde047',
          }),
          createVariantEntry({
            id: 'var_entry_sciatic_b_fibular',
            variationGroupId: 'var_sciatic_piriformis',
            variationOptionId: 'beaton_type_b',
            nameKo: '총비골부 (이상근 관통) [변이]',
            nameEn: 'Common fibular div. piercing piriformis [Variant]',
            system: 'nerve',
            compartment: '둔부·대퇴 후방 · Beaton Type B',
            summaryKo: 'Beaton Type B에서 이상근 근복을 직접 관통하는 총비골신경 다발. 이상근 증후군의 핵심 원인.',
            geometry: buildOrganicTubeGeometry(
              [
                [-0.032, 0.960, -0.030],
                [-0.056, 0.896, -0.040],
                [-0.069, 0.878, -0.050],
                [-0.079, 0.842, -0.058],
                [-0.080, 0.735, -0.058],
                [-0.079, 0.620, -0.054],
                [-0.076, 0.535, -0.050],
              ],
              () => [0.0038, 0.0034],
              26,
              14,
            ),
            clippingPlanes: ctx.clippingPlanes,
            color: '#fb923c',
            sectionColor: '#fdba74',
          }),
        ],
      },
      {
        id: 'beaton_type_c',
        labelKo: 'Beaton Type C (상하 분리)',
        labelEn: 'Beaton & Anson Type C (Above & below piriformis)',
        shortTag: 'Type C ~1.5%',
        kind: 'replace',
        replaceStructureIds: ['ll_nv_023'],
        bestView: {
          module: 'hip',
          axis: 'axial',
          position: 0.905,
          recommendedModality: 'mri',
          recommendedSequence: 't2fs',
          camera: { pos: [-0.28, 0.98, -0.34], lookAt: [-0.068, 0.885, -0.052] },
        },
        clinical: {
          prevalenceKo: '약 0.5~2%',
          classificationKo: 'Beaton & Anson Type C (총비골부 이상근 상방, 경골부 이상근 하방 통과)',
          anatomyDiffKo:
            '총비골신경 다발이 이상근 위쪽 가장자리(상방)로 넘어가고 경골신경 다발이 이상근 아래쪽으로 지나가면서 두 신경이 이상근을 상하로 감싸듯 포획합니다.',
          imagingFindingsKo:
            'MRI 축상면·관상면에서 이상근 상연과 하연에 각각 독립된 두 개의 신경 다발이 위치합니다.',
          clinicalPitfallKo:
            '상둔신경/상둔동맥(superior gluteal bundle) 주변 차단술·천장관절 접근 시 총비골신경이 상방에서 예상치 못하게 손상될 수 있습니다.',
        },
        buildEntries: (ctx) => [
          createVariantEntry({
            id: 'var_entry_sciatic_c_tibial',
            variationGroupId: 'var_sciatic_piriformis',
            variationOptionId: 'beaton_type_c',
            nameKo: '좌골신경 경골부 (하방 통과) [변이]',
            nameEn: 'Sciatic nerve tibial div. (inferior) [Variant]',
            system: 'nerve',
            compartment: '둔부·대퇴 후방 · Beaton Type C',
            summaryKo: 'Beaton Type C에서 이상근 하방으로 통과하는 경골신경 다발.',
            geometry: buildOrganicTubeGeometry(
              [
                [-0.028, 0.960, -0.032],
                [-0.052, 0.875, -0.048],
                [-0.064, 0.840, -0.056],
                [-0.068, 0.720, -0.056],
                [-0.072, 0.535, -0.050],
              ],
              () => [0.0046, 0.0040],
              24,
              14,
            ),
            clippingPlanes: ctx.clippingPlanes,
            color: '#facc15',
            sectionColor: '#fde047',
          }),
          createVariantEntry({
            id: 'var_entry_sciatic_c_fibular',
            variationGroupId: 'var_sciatic_piriformis',
            variationOptionId: 'beaton_type_c',
            nameKo: '총비골부 (이상근 상방 통과) [변이]',
            nameEn: 'Common fibular div. above piriformis [Variant]',
            system: 'nerve',
            compartment: '둔부·대퇴 후방 · Beaton Type C',
            summaryKo: 'Beaton Type C에서 이상근 상방을 돌아 나오는 총비골신경 다발.',
            geometry: buildOrganicTubeGeometry(
              [
                [-0.034, 0.960, -0.030],
                [-0.060, 0.922, -0.042],
                [-0.078, 0.908, -0.056],
                [-0.084, 0.845, -0.064],
                [-0.082, 0.720, -0.058],
                [-0.077, 0.535, -0.050],
              ],
              () => [0.0038, 0.0034],
              26,
              14,
            ),
            clippingPlanes: ctx.clippingPlanes,
            color: '#fb923c',
            sectionColor: '#fdba74',
          }),
        ],
      },
      {
        id: 'sciatic_high_div',
        labelKo: '근위 대퇴 조기 분지',
        labelEn: 'High division of sciatic nerve',
        shortTag: '조기분지 10~15%',
        kind: 'replace',
        replaceStructureIds: ['ll_nv_023'],
        bestView: {
          module: 'lower_limb',
          axis: 'axial',
          position: 0.65,
          recommendedModality: 'us',
          camera: { pos: [-0.28, 0.72, -0.34], lookAt: [-0.075, 0.66, -0.055] },
        },
        clinical: {
          prevalenceKo: '10~15% (슬와 오금 상방 대신 대퇴 근위부·둔부에서 분지)',
          classificationKo: 'High bifurcation (상위 분지형)',
          anatomyDiffKo:
            '통상적인 슬와 상방(원위 1/3) 대신 근위 대퇴(Y≈83cm)에서 경골신경(내측)과 총비골신경(외측)으로 분리되어 공통 신경외막 없이 평행 주행합니다.',
          imagingFindingsKo:
            '초음파(US) 및 MRI 축상면에서 대퇴 중앙 높이임에도 햄스트링 심부에 단일 타원형 신경 대신 2개의 뚜렷한 원형 신경 단면이 나란히 관찰됩니다.',
          clinicalPitfallKo:
            '슬와 좌골신경 차단술(popliteal sciatic block) 시 두 다발이 너무 멀리 떨어져 있어 한쪽 다발만 마취되는 불완전 차단(failed block)의 가장 흔한 원인입니다.',
        },
        buildEntries: (ctx) => [
          createVariantEntry({
            id: 'var_entry_sciatic_high_trunk',
            variationGroupId: 'var_sciatic_piriformis',
            variationOptionId: 'sciatic_high_div',
            nameKo: '좌골신경 근위 공통줄기 [변이]',
            nameEn: 'Sciatic proximal trunk (high div.) [Variant]',
            system: 'nerve',
            compartment: '둔부 · 조기 분지형',
            summaryKo: '대퇴 근위부에서 일찍 갈라지는 좌골신경의 짧은 근위 공통 줄기.',
            geometry: buildOrganicTubeGeometry(
              [
                [-0.028, 0.960, -0.032],
                [-0.052, 0.895, -0.046],
                [-0.070, 0.835, -0.054],
              ],
              () => [0.0056, 0.0046],
              14,
              14,
            ),
            clippingPlanes: ctx.clippingPlanes,
            color: '#facc15',
            sectionColor: '#fde047',
          }),
          createVariantEntry({
            id: 'var_entry_sciatic_high_tib',
            variationGroupId: 'var_sciatic_piriformis',
            variationOptionId: 'sciatic_high_div',
            nameKo: '경골신경 조기분지 (내측) [변이]',
            nameEn: 'Tibial nerve (high div., medial) [Variant]',
            system: 'nerve',
            compartment: '대퇴 후방 · 조기 분지형',
            summaryKo: '대퇴 중앙에서 내측으로 독립 주행하는 경골신경 다발.',
            geometry: buildOrganicTubeGeometry(
              [
                [-0.068, 0.838, -0.054],
                [-0.065, 0.740, -0.056],
                [-0.064, 0.630, -0.052],
                [-0.068, 0.535, -0.048],
              ],
              () => [0.0044, 0.0038],
              20,
              14,
            ),
            clippingPlanes: ctx.clippingPlanes,
            color: '#facc15',
            sectionColor: '#fde047',
          }),
          createVariantEntry({
            id: 'var_entry_sciatic_high_fib',
            variationGroupId: 'var_sciatic_piriformis',
            variationOptionId: 'sciatic_high_div',
            nameKo: '총비골신경 조기분지 (외측) [변이]',
            nameEn: 'Common fibular nerve (high div., lateral) [Variant]',
            system: 'nerve',
            compartment: '대퇴 후방 · 조기 분지형',
            summaryKo: '대퇴 중앙에서 외측으로 독립 주행하는 총비골신경 다발. 차단술 실패 주의.',
            geometry: buildOrganicTubeGeometry(
              [
                [-0.073, 0.838, -0.054],
                [-0.084, 0.740, -0.058],
                [-0.086, 0.630, -0.054],
                [-0.082, 0.535, -0.049],
              ],
              () => [0.0036, 0.0032],
              20,
              14,
            ),
            clippingPlanes: ctx.clippingPlanes,
            color: '#fb923c',
            sectionColor: '#fdba74',
          }),
        ],
      },
    ],
  },
  {
    id: 'var_tibial_high_bifurcation',
    titleKo: '경골신경 조기 분지',
    titleEn: 'High bifurcation of tibial nerve',
    region: 'ankle_foot',
    system: 'nerve',
    hostStructureIds: ['ll_nv_024'],
    options: [
      {
        id: 'tibial_high_bif',
        labelKo: '족근관 상부 조기 분지',
        labelEn: 'High bifurcation proximal to tarsal tunnel',
        shortTag: '상위분지 7~12%',
        kind: 'replace',
        replaceStructureIds: ['ll_nv_024'],
        bestView: {
          module: 'ankle',
          axis: 'axial',
          position: 0.082,
          recommendedModality: 'us',
          camera: { pos: [0.10, 0.14, -0.06], lookAt: [-0.060, 0.082, -0.048] },
        },
        clinical: {
          prevalenceKo: '7~12% (족근관 내부 분지가 ~88%, 상부 조기 분지가 7~12%)',
          classificationKo: 'Dellon / Havel Type II~III (내과 상연·굴근지지대 근위부 분지)',
          anatomyDiffKo:
            '경골신경이 굴근지지대(flexor retinaculum) 안쪽이 아니라 내측복사뼈보다 약 4cm 위(Y≈11.5cm)에서 내측·외측 족저신경으로 일찍 갈라집니다.',
          imagingFindingsKo:
            '고해상도 초음파(US)와 MRI 축상면(족근관 상부)에서 후경골혈관 후방에 단일 신경 대신 2개의 분리된 벌집형(honeycomb) 신경 단면이 나란히 보입니다.',
          clinicalPitfallKo:
            '족근관 감압술(tarsal tunnel release)이나 초음파 유도 경골신경 차단술 시 2개 분지 중 하나만 감압/차단되어 증상이 잔존하거나 의인성 신경 손상이 발생할 수 있습니다.',
        },
        buildEntries: (ctx) => [
          createVariantEntry({
            id: 'var_entry_tib_high_trunk',
            variationGroupId: 'var_tibial_high_bifurcation',
            variationOptionId: 'tibial_high_bif',
            nameKo: '경골신경 근위 줄기 [변이]',
            nameEn: 'Tibial nerve proximal trunk [Variant]',
            system: 'nerve',
            compartment: '하퇴 후방 심부 · 조기 분지',
            summaryKo: '굴근지지대 상방(약 4cm 근위부)에서 조기 분지하는 경골신경 본체.',
            geometry: buildOrganicTubeGeometry(
              [
                [-0.072, 0.535, -0.049],
                [-0.072, 0.360, -0.050],
                [-0.068, 0.215, -0.050],
                [-0.061, 0.116, -0.048],
              ],
              () => [0.0038, 0.0034],
              24,
              14,
            ),
            clippingPlanes: ctx.clippingPlanes,
            color: '#facc15',
            sectionColor: '#fde047',
          }),
          createVariantEntry({
            id: 'var_entry_tib_high_mpn',
            variationGroupId: 'var_tibial_high_bifurcation',
            variationOptionId: 'tibial_high_bif',
            nameKo: '내측 족저신경 (조기 분지) [변이]',
            nameEn: 'Medial plantar nerve (high bif.) [Variant]',
            system: 'nerve',
            compartment: '족근관 · 조기 분지',
            summaryKo: '족근관 상방에서 이미 독립된 내측 족저신경(MPN).',
            geometry: buildOrganicTubeGeometry(
              [
                [-0.060, 0.118, -0.046],
                [-0.057, 0.085, -0.042],
                [-0.058, 0.050, -0.041],
              ],
              () => [0.0024, 0.0021],
              14,
              12,
            ),
            clippingPlanes: ctx.clippingPlanes,
            color: '#fde047',
            sectionColor: '#fef08a',
          }),
          createVariantEntry({
            id: 'var_entry_tib_high_lpn',
            variationGroupId: 'var_tibial_high_bifurcation',
            variationOptionId: 'tibial_high_bif',
            nameKo: '외측 족저신경 (조기 분지) [변이]',
            nameEn: 'Lateral plantar nerve (high bif.) [Variant]',
            system: 'nerve',
            compartment: '족근관 · 조기 분지',
            summaryKo: '족근관 상방에서 이미 독립된 외측 족저신경(LPN). 불완전 차단 주의.',
            geometry: buildOrganicTubeGeometry(
              [
                [-0.062, 0.118, -0.050],
                [-0.065, 0.085, -0.055],
                [-0.066, 0.050, -0.054],
              ],
              () => [0.0022, 0.0020],
              14,
              12,
            ),
            clippingPlanes: ctx.clippingPlanes,
            color: '#fb923c',
            sectionColor: '#fdba74',
          }),
        ],
      },
    ],
  },

  // ==================== ARTERY (2 groups, multi-subtype) ====================
  {
    id: 'var_popliteal_branching',
    titleKo: '슬와동맥 분지 변이',
    titleEn: 'Popliteal artery branching variation',
    region: 'knee',
    system: 'artery',
    hostStructureIds: ['ll_cv_036', 'll_cv_023'],
    options: [
      {
        id: 'kim_type_2a',
        labelKo: 'Kim Type II-A (전경골동맥 고위기시)',
        labelEn: 'Kim Type II-A (High origin of ATA)',
        shortTag: 'II-A 2~4%',
        kind: 'replace',
        replaceStructureIds: ['ll_cv_036', 'll_cv_023'],
        bestView: {
          module: 'knee',
          axis: 'axial',
          position: 0.438,
          recommendedModality: 'ct',
          recommendedCtWindow: 'soft',
          camera: { pos: [-0.28, 0.50, -0.26], lookAt: [-0.084, 0.425, -0.042] },
        },
        clinical: {
          prevalenceKo: '2~4% (고위 기시 변이 중 가장 흔한 아형)',
          classificationKo: 'Kim / Lippert Type II-A (슬관절선 상방/근위부에서 전경골동맥 기시)',
          anatomyDiffKo:
            '슬와동맥이 슬관절선 위쪽(Y≈45.5cm)에서 전경골동맥(ATA)을 조기 분지하며, ATA는 슬와근(popliteus) 후방/전방을 가로질러 전방 구획으로 내려갑니다.',
          imagingFindingsKo:
            'CTA 축상면·시상면에서 슬관절선(patella/femoral condyle) 높이의 경골 후방 피질골에 바로 밀착된 2개의 동맥(슬와동맥 본체 + 고위 기시 ATA)이 보입니다.',
          clinicalPitfallKo:
            '슬관절 전치환술(TKA), 근위경골절골술(HTO), 관절경 후방 구획 시술 시 후방 절골 톱에 고위 기시 ATA가 절단될 치명적 위험(massive bleeding/acute ischemia)이 있습니다.',
        },
        buildEntries: (ctx) => [
          createVariantEntry({
            id: 'var_entry_pop_2a_main',
            variationGroupId: 'var_popliteal_branching',
            variationOptionId: 'kim_type_2a',
            nameKo: '슬와동맥 (II-A 본체) [변이]',
            nameEn: 'Popliteal artery (Kim II-A) [Variant]',
            system: 'artery',
            compartment: '슬와 · Kim Type II-A',
            summaryKo: '슬관절선 상방에서 전경골동맥을 조기 분지한 후 계속 하행하는 슬와동맥.',
            geometry: buildOrganicTubeGeometry(
              [
                [-0.068, 0.560, -0.020],
                [-0.075, 0.500, -0.040],
                [-0.079, 0.452, -0.052],
                [-0.080, 0.405, -0.054],
                [-0.076, 0.368, -0.050],
              ],
              () => [0.0036, 0.0034],
              22,
              14,
            ),
            clippingPlanes: ctx.clippingPlanes,
            color: '#ef4444',
            sectionColor: '#ff5252',
          }),
          createVariantEntry({
            id: 'var_entry_pop_2a_ata',
            variationGroupId: 'var_popliteal_branching',
            variationOptionId: 'kim_type_2a',
            nameKo: '전경골동맥 (고위 기시) [변이]',
            nameEn: 'Anterior tibial artery (high origin) [Variant]',
            system: 'artery',
            compartment: '슬와·전방 구획 · Kim Type II-A',
            summaryKo: '슬관절선 상방에서 조기 기시해 슬와근 주변을 지나는 ATA. TKA/HTO 수술 손상 주의.',
            geometry: buildOrganicTubeGeometry(
              [
                [-0.079, 0.455, -0.051],
                [-0.095, 0.436, -0.046],
                [-0.100, 0.398, -0.036],
                [-0.097, 0.320, -0.028],
                [-0.092, 0.210, -0.024],
                [-0.083, 0.082, -0.018],
              ],
              (t) => {
                const r = 0.0029 - 0.0009 * t;
                return [r, r];
              },
              28,
              14,
            ),
            clippingPlanes: ctx.clippingPlanes,
            color: '#ff6b4a',
            sectionColor: '#ff8566',
          }),
        ],
      },
      {
        id: 'kim_type_1b',
        labelKo: 'Kim Type I-B (진성 삼분지)',
        labelEn: 'Kim Type I-B (True trifurcation)',
        shortTag: 'I-B 1~2%',
        kind: 'replace',
        replaceStructureIds: ['ll_cv_036', 'll_cv_023'],
        bestView: {
          module: 'knee',
          axis: 'axial',
          position: 0.375,
          recommendedModality: 'ct',
          recommendedCtWindow: 'soft',
          camera: { pos: [-0.26, 0.43, -0.26], lookAt: [-0.082, 0.375, -0.048] },
        },
        clinical: {
          prevalenceKo: '1~2% (경비골간 tibioperoneal trunk 완전 결손)',
          classificationKo: 'Kim / Lippert Type I-B (진성 삼분지, True trifurcation)',
          anatomyDiffKo:
            '슬와동맥이 경비골간(TPT)을 거치지 않고 동일 높이(Y≈37.5cm)에서 전경골·후경골·비골동맥 3갈래로 동시에 갈라집니다.',
          imagingFindingsKo:
            'CTA 축상면·MIP에서 슬와동맥 말단부가 0.5cm 이내 높이에서 3개의 동맥 기시부(ATA, PTA, fibular)로 부채꼴처럼 동시 분지합니다.',
          clinicalPitfallKo:
            '슬와동맥 혈전제거술, 우회술(bypass), 동맥류 스텐트 및 비골 유리피판(fibular free flap) 계획 시 경비골간이 없어 혈관 문합 난이도가 크게 높아집니다.',
        },
        buildEntries: (ctx) => [
          createVariantEntry({
            id: 'var_entry_pop_1b_main',
            variationGroupId: 'var_popliteal_branching',
            variationOptionId: 'kim_type_1b',
            nameKo: '슬와동맥 (진성 삼분지) [변이]',
            nameEn: 'Popliteal artery (trifurcation) [Variant]',
            system: 'artery',
            compartment: '슬와 · Kim Type I-B',
            summaryKo: '경비골간 없이 세 동맥으로 동시에 갈라지는 슬와동맥.',
            geometry: buildOrganicTubeGeometry(
              [
                [-0.068, 0.560, -0.020],
                [-0.075, 0.485, -0.042],
                [-0.081, 0.420, -0.052],
                [-0.082, 0.372, -0.050],
              ],
              () => [0.0039, 0.0037],
              20,
              14,
            ),
            clippingPlanes: ctx.clippingPlanes,
            color: '#ef4444',
            sectionColor: '#ff5252',
          }),
          createVariantEntry({
            id: 'var_entry_pop_1b_ata',
            variationGroupId: 'var_popliteal_branching',
            variationOptionId: 'kim_type_1b',
            nameKo: '전경골동맥 (삼분지 기시) [변이]',
            nameEn: 'Anterior tibial artery (trifurcation) [Variant]',
            system: 'artery',
            compartment: '전방 구획 · Kim Type I-B',
            summaryKo: '슬와동맥 진성 삼분지부에서 직접 기시하는 전경골동맥.',
            geometry: buildOrganicTubeGeometry(
              [
                [-0.083, 0.375, -0.049],
                [-0.097, 0.348, -0.032],
                [-0.096, 0.250, -0.025],
                [-0.084, 0.082, -0.018],
              ],
              (t) => {
                const r = 0.0028 - 0.0008 * t;
                return [r, r];
              },
              24,
              14,
            ),
            clippingPlanes: ctx.clippingPlanes,
            color: '#ff6b4a',
            sectionColor: '#ff8566',
          }),
        ],
      },
    ],
  },
  {
    id: 'var_persistent_sciatic_artery',
    titleKo: '잔존 좌골동맥',
    titleEn: 'Persistent sciatic artery (PSA)',
    region: 'thigh',
    system: 'artery',
    hostStructureIds: ['ll_cv_043', 'll_cv_008'],
    options: [
      {
        id: 'psa_complete',
        labelKo: 'Complete형 + SFA 저형성',
        labelEn: 'Complete PSA with hypoplastic SFA',
        shortTag: '희귀 0.03~0.06%',
        kind: 'replace',
        replaceStructureIds: ['ll_cv_043'],
        bestView: {
          module: 'lower_limb',
          axis: 'axial',
          position: 0.65,
          recommendedModality: 'ct',
          recommendedCtWindow: 'soft',
          camera: { pos: [-0.34, 0.72, -0.38], lookAt: [-0.072, 0.67, -0.045] },
        },
        clinical: {
          prevalenceKo: '0.025~0.06% (희귀하나 임상적 중대성이 매우 높은 배아 혈관 잔존)',
          classificationKo: 'Bower / Pillet-Gauffre Complete형 (PSA가 슬와동맥의 주 혈류원, 전체의 60~80%)',
          anatomyDiffKo:
            '태생기 주 혈관이 퇴화하지 않고 내장골동맥에서 대좌골공을 통해 둔부·대퇴 후면(좌골신경 주행)으로 내려와 슬와동맥과 직접 연결되며, 전방 표재대퇴동맥(SFA)은 저형성되어 대퇴 중앙에서 가늘게 끝납니다.',
          imagingFindingsKo:
            'CTA 축상면(대퇴 중앙)에서 전방 내전근관의 SFA가 비정상적으로 가늘고, 후방 대퇴부 햄스트링 심부(좌골신경 인접)에 굵은 동맥(PSA)이 주 혈관으로 관찰됩니다.',
          clinicalPitfallKo:
            '앉는 자세의 반복적 외상으로 PSA 동맥류(최대 48%!)가 흔히 발생하며, 이학적 검사에서 대퇴맥박 소실·슬와맥박 촉지(Cowie sign)라는 역설적 소견을 보입니다. 둔부 종괴로 오인해 생검 시 치명적 출혈 위험!',
        },
        buildEntries: (ctx) => [
          createVariantEntry({
            id: 'var_entry_psa_main',
            variationGroupId: 'var_persistent_sciatic_artery',
            variationOptionId: 'psa_complete',
            nameKo: '잔존 좌골동맥 (PSA) [변이]',
            nameEn: 'Persistent sciatic artery [Variant]',
            system: 'artery',
            compartment: '둔부·대퇴 후방 · Complete PSA',
            summaryKo:
              '내장골동맥에서 좌골신경을 따라 슬와동맥으로 이어지는 태생기 잔존 주동맥. 동맥류 및 둔부 출혈 위험 주의.',
            geometry: buildOrganicTubeGeometry(
              [
                [-0.032, 0.938, -0.014],
                [-0.056, 0.885, -0.045],
                [-0.072, 0.825, -0.060],
                [-0.080, 0.715, -0.056],
                [-0.080, 0.610, -0.048],
                [-0.076, 0.542, -0.040],
              ],
              () => [0.0046, 0.0043],
              28,
              14,
            ),
            clippingPlanes: ctx.clippingPlanes,
            color: '#ff2e4c',
            sectionColor: '#ff4d66',
          }),
          createVariantEntry({
            id: 'var_entry_psa_hypo_sfa',
            variationGroupId: 'var_persistent_sciatic_artery',
            variationOptionId: 'psa_complete',
            nameKo: '저형성 표재대퇴동맥 [변이]',
            nameEn: 'Hypoplastic superficial femoral artery [Variant]',
            system: 'artery',
            compartment: '대퇴삼각 · Complete PSA',
            summaryKo: 'Complete PSA 동반 시 가늘어지며 대퇴 중앙에서 종료되는 저형성 SFA.',
            geometry: buildOrganicTubeGeometry(
              [
                [-0.052, 0.888, 0.038],
                [-0.062, 0.790, 0.024],
                [-0.068, 0.710, 0.008],
                [-0.069, 0.640, -0.003],
              ],
              (t) => {
                const r = 0.0030 * (1 - 0.52 * t);
                return [r, r];
              },
              18,
              12,
            ),
            clippingPlanes: ctx.clippingPlanes,
            color: '#f87171',
            sectionColor: '#fca5a5',
            labelPriority: 88,
          }),
        ],
      },
    ],
  },

  // ==================== VEIN (2 groups) ====================
  {
    id: 'var_duplicated_femoral_vein',
    titleKo: '중복 대퇴정맥',
    titleEn: 'Duplicated femoral vein',
    region: 'thigh',
    system: 'vein',
    hostStructureIds: ['ll_cv_074'],
    options: [
      {
        id: 'dup_femoral_vein',
        labelKo: '중복 대퇴정맥 (Parallel twin)',
        labelEn: 'Duplicated femoral vein',
        shortTag: '중복 20~46%',
        kind: 'add',
        bestView: {
          module: 'lower_limb',
          axis: 'axial',
          position: 0.65,
          recommendedModality: 'us',
          recommendedDoppler: true,
          camera: { pos: [-0.26, 0.72, 0.28], lookAt: [-0.064, 0.69, 0.015] },
        },
        clinical: {
          prevalenceKo: '20~46% (정맥조영술/도플러 기준 매우 흔한 정상 변이)',
          classificationKo: '단순 평행 중복형 (대퇴 중앙~원위 내전근관 구간)',
          anatomyDiffKo:
            '대퇴정맥(femoral vein) 본체에서 분리된 동일한 크기의 쌍둥이 정맥 가지가 약 10~25cm 동안 나란히 평행 주행한 뒤 근위 대퇴부에서 다시 합류합니다.',
          imagingFindingsKo:
            '초음파(US) 도플러 축상면에서 대퇴동맥 후외측/내측에 1개가 아닌 2개의 비대칭/대칭 정맥 내강이 나란히 관찰됩니다.',
          clinicalPitfallKo:
            '심부정맥혈전증(DVT) 압박 초음파 시 정상 개통된 정맥 1개만 확인하고 혈전이 찬 중복 정맥(쌍둥이 가지)을 놓쳐 치명적 위음성(false-negative DVT)을 유발할 수 있습니다!',
        },
        buildEntries: (ctx) => [
          createVariantEntry({
            id: 'var_entry_dup_fem_vein',
            variationGroupId: 'var_duplicated_femoral_vein',
            variationOptionId: 'dup_femoral_vein',
            nameKo: '중복 대퇴정맥 [변이]',
            nameEn: 'Duplicated femoral vein [Variant]',
            system: 'vein',
            compartment: '대퇴 혈관 · 정상 변이',
            summaryKo:
              '대퇴정맥과 평행 주행하는 중복 정맥 가지(20~46%). DVT 초음파 위음성(놓침)의 대표적 원인.',
            geometry: buildOrganicTubeGeometry(
              [
                [-0.064, 0.578, -0.004],
                [-0.072, 0.650, 0.008],
                [-0.071, 0.745, 0.024],
                [-0.056, 0.842, 0.036],
              ],
              (t) => {
                const taper = 0.78 + 0.22 * Math.sin(t * Math.PI);
                return [0.0042 * taper, 0.0038 * taper];
              },
              22,
              14,
            ),
            clippingPlanes: ctx.clippingPlanes,
            color: '#38bdf8',
            sectionColor: '#5ecbff',
          }),
        ],
      },
    ],
  },
  {
    id: 'var_giacomini_vein',
    titleKo: '지아코미니 정맥',
    titleEn: 'Giacomini vein (Intersaphenous)',
    region: 'thigh',
    system: 'vein',
    hostStructureIds: ['ll_cv_071', 'll_cv_057'],
    options: [
      {
        id: 'giacomini_vein',
        labelKo: '지아코미니 정맥 (SSV→GSV)',
        labelEn: 'Giacomini vein (Thigh extension of SSV)',
        shortTag: '연결 50~70%',
        kind: 'add',
        bestView: {
          module: 'lower_limb',
          axis: 'axial',
          position: 0.60,
          recommendedModality: 'us',
          recommendedDoppler: true,
          camera: { pos: [-0.28, 0.66, -0.34], lookAt: [-0.062, 0.62, -0.062] },
        },
        clinical: {
          prevalenceKo: '약 50~70% (초음파상 의미 있는 굵기로 확인되는 빈도 ~20~35%)',
          classificationKo: 'Cranial extension of SSV (소복재정맥의 대퇴 후면 상행 연결정맥)',
          anatomyDiffKo:
            '슬와에서 끝나는 소복재정맥(SSV) 상단이 대퇴 후면 피하층(posterior thigh fascia)을 따라 위로 더 연장되어 대퇴 근위부 후내측에서 대복재정맥(GSV)과 문합합니다.',
          imagingFindingsKo:
            '초음파(US) 도플러 축상면에서 대퇴 후면 표재 근막 구획(saphenous eye) 내부에 상행하는 혈관 단면이 보이며 역류 검사 시 GSV↔SSV 양방향 역류 경로가 드러납니다.',
          clinicalPitfallKo:
            '하지정맥류 시술(레이저/고주파 소작술) 전 지아코미니 정맥의 역류 방향을 평가하지 않으면 GSV 단독 치료 후에도 소복재정맥/후면 대퇴부 재발성 정맥류가 남습니다.',
        },
        buildEntries: (ctx) => [
          createVariantEntry({
            id: 'var_entry_giacomini_vein',
            variationGroupId: 'var_giacomini_vein',
            variationOptionId: 'giacomini_vein',
            nameKo: '지아코미니 정맥 [변이]',
            nameEn: 'Giacomini vein [Variant]',
            system: 'vein',
            compartment: '대퇴 후면 피하 · 정맥 문합',
            summaryKo:
              '소복재정맥(SSV)과 대복재정맥(GSV)을 잇는 대퇴 후면 상행 연결정맥. 하지정맥류 역류·재발 평가 필수 구조.',
            geometry: buildOrganicTubeGeometry(
              [
                [-0.084, 0.466, -0.069],
                [-0.072, 0.558, -0.079],
                [-0.056, 0.665, -0.069],
                [-0.039, 0.758, -0.024],
                [-0.036, 0.795, 0.016],
              ],
              () => [0.0029, 0.0026],
              26,
              12,
            ),
            clippingPlanes: ctx.clippingPlanes,
            color: '#22d3ee',
            sectionColor: '#67e8f9',
          }),
        ],
      },
    ],
  },
];

export const VARIATION_GROUP_BY_ID = new Map<string, VariationGroupSpec>(
  VARIATION_GROUPS.map((g) => [g.id, g]),
);
