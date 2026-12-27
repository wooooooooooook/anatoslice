import type { AnatomySystem } from './types.ts';

export interface KoreanAnatomyInfo {
  nameKo: string;
  compartment: string;
  summaryKo: string;
  labelPriority: number;
}

const EXACT_MAP: Record<string, KoreanAnatomyInfo> = {
  // === BONES ===
  'sacrum': {
    nameKo: '천골 (엉치뼈)',
    compartment: '골반 후벽',
    summaryKo: '척추와 골반을 연결하는 쐐기형 뼈로 천골신경총이 앞쪽 천골공으로 나옵니다.',
    labelPriority: 96,
  },
  'coccyx': {
    nameKo: '미골 (꼬리뼈)',
    compartment: '골반 후벽',
    summaryKo: '척추의 맨 아래 부분으로 골반저 근육과 인대의 부착점입니다.',
    labelPriority: 70,
  },
  'hip bone': {
    nameKo: '관골 (볼기뼈)',
    compartment: '골반대',
    summaryKo: '장골·좌골·치골이 융합되어 고관절 비구(절구)를 형성합니다.',
    labelPriority: 98,
  },
  'femur': {
    nameKo: '대퇴골 (넙다리뼈)',
    compartment: '대퇴 골격',
    summaryKo: '인체에서 가장 길고 강한 뼈로 뒤쪽 조선(linea aspera)에 근육들이 부착합니다.',
    labelPriority: 100,
  },
  'patella': {
    nameKo: '슬개골 (무릎뼈)',
    compartment: '슬관절 전면',
    summaryKo: '인체 최대 종자골로 대퇴사두근의 지렛대 효율을 높이고 관절을 보호합니다.',
    labelPriority: 96,
  },
  'tibia': {
    nameKo: '경골 (정강뼈)',
    compartment: '하퇴 안쪽',
    summaryKo: '하퇴의 주 체중부하 뼈로 삼각 단면을 가지며 아래에서 안쪽 복사뼈를 이룹니다.',
    labelPriority: 100,
  },
  'fibula': {
    nameKo: '비골 (종아리뼈)',
    compartment: '하퇴 가쪽',
    summaryKo: '근육 부착과 발목 안정성을 담당하며 비골목 주위를 총비골신경이 감쌉니다.',
    labelPriority: 96,
  },
  'calcaneus': {
    nameKo: '종골 (발꿈치뼈)',
    compartment: '후족부',
    summaryKo: '가장 큰 발목뼈로 뒤쪽에 아킬레스건(종골건)이 부착합니다.',
    labelPriority: 94,
  },
  'talus': {
    nameKo: '거골 (목말뼈)',
    compartment: '발목관절',
    summaryKo: '경골·비골 사이에서 체중을 종골·주상골로 전달하는 발목관절의 핵심 뼈입니다.',
    labelPriority: 96,
  },
  'navicular bone': {
    nameKo: '주상골 (발배뼈)',
    compartment: '중족부',
    summaryKo: '발 안쪽 아치의 꼭대기에 자리하며 거골과 쐐기뼈 사이를 잇습니다.',
    labelPriority: 84,
  },
  'cuboid bone': {
    nameKo: '입방골 (입방뼈)',
    compartment: '중족부 가쪽',
    summaryKo: '종골 앞 가쪽에 위치하며 제4·5중족골과 관절합니다.',
    labelPriority: 82,
  },
  'medial cuneiform bone': {
    nameKo: '내측설상골 (안쪽쐐기뼈)',
    compartment: '중족부',
    summaryKo: '가장 큰 쐐기뼈로 제1중족골 및 전경골근 힘줄과 연결됩니다.',
    labelPriority: 82,
  },
  'intermediate cuneiform bone': {
    nameKo: '중간설상골 (중간쐐기뼈)',
    compartment: '중족부',
    summaryKo: '제2중족골 기저부를 끼워 넣어 발등 아치의 안정성을 높입니다.',
    labelPriority: 76,
  },
  'lateral cuneiform bone': {
    nameKo: '외측설상골 (가쪽쐐기뼈)',
    compartment: '중족부',
    summaryKo: '중간설상골과 입방골 사이에서 제3중족골과 관절합니다.',
    labelPriority: 76,
  },
  'first metatarsal bone': {
    nameKo: '제1중족골',
    compartment: '전족부',
    summaryKo: '가장 굵은 발허리뼈로 보행 시 체중 부하의 큰 비중을 담당합니다.',
    labelPriority: 88,
  },
  'second metatarsal bone': {
    nameKo: '제2중족골',
    compartment: '전족부',
    summaryKo: '가장 긴 발허리뼈로 중간설상골 사이에 단단히 끼어 있습니다.',
    labelPriority: 80,
  },
  'third metatarsal bone': {
    nameKo: '제3중족골',
    compartment: '전족부',
    summaryKo: '외측설상골과 관절하는 중앙 발허리뼈입니다.',
    labelPriority: 74,
  },
  'fourth metatarsal bone': {
    nameKo: '제4중족골',
    compartment: '전족부',
    summaryKo: '입방골과 관절하는 가쪽 발허리뼈입니다.',
    labelPriority: 72,
  },
  'fifth metatarsal bone': {
    nameKo: '제5중족골',
    compartment: '전족부 가쪽',
    summaryKo: '기저부 조면에 단비골근이 부착하며 발 가쪽 지지축을 이룹니다.',
    labelPriority: 80,
  },
  'pubic symphysis': {
    nameKo: '치골결합',
    compartment: '골반 전벽',
    summaryKo: '양측 치골을 앞쪽에서 잇는 섬유연골 관절로 골반 충격을 흡수합니다.',
    labelPriority: 80,
  },

  // === LIGAMENTS / FASCIA / MENISCI ===
  'anterior cruciate ligament': {
    nameKo: '전방십자인대 (ACL)',
    compartment: '슬관절 인대',
    summaryKo: '경골의 전방 전위와 과도한 회전을 제한하는 슬관절 핵심 인대입니다.',
    labelPriority: 88,
  },
  'posterior cruciate ligament': {
    nameKo: '후방십자인대 (PCL)',
    compartment: '슬관절 인대',
    summaryKo: '경골의 후방 전위를 방지하는 가장 강한 슬관절 인대입니다.',
    labelPriority: 86,
  },
  'medial meniscus': {
    nameKo: '내측반월상연골판',
    compartment: '슬관절 연골',
    summaryKo: 'C자형 섬유연골로 내측 관절면의 충격을 분산하고 안정성을 높입니다.',
    labelPriority: 84,
  },
  'lateral meniscus': {
    nameKo: '외측반월상연골판',
    compartment: '슬관절 연골',
    summaryKo: 'O자형에 가까운 섬유연골로 가쪽 관절면 하중을 흡수합니다.',
    labelPriority: 84,
  },
  'patellar ligament': {
    nameKo: '슬개건 (무릎인대)',
    compartment: '슬관절 전면',
    summaryKo: '슬개골에서 경골조면까지 이어져 대퇴사두근의 힘을 경골로 전달합니다.',
    labelPriority: 84,
  },
  'iliotibial tract': {
    nameKo: '장경인대 (엉덩정강띠)',
    compartment: '대퇴 가쪽 근막',
    summaryKo: '대퇴근막장근과 대둔근에서 경골 가쪽으로 이어지는 두꺼운 근막 띠입니다.',
    labelPriority: 82,
  },
  'plantar aponeurosis': {
    nameKo: '족저근막 (발바닥널힘줄)',
    compartment: '발바닥 근막',
    summaryKo: '종골에서 발가락까지 뻗어 발의 세로 아치를 지지합니다.',
    labelPriority: 84,
  },
  'interosseous membrane of leg': {
    nameKo: '하퇴 골간막',
    compartment: '하퇴 구획 경계',
    summaryKo: '경골과 비골을 연결하여 앞구획과 뒤구획을 나누는 강한 섬유막입니다.',
    labelPriority: 78,
  },
  'inguinal ligament': {
    nameKo: '서혜인대 (고랑인대)',
    compartment: '골반/대퇴 경계',
    summaryKo: 'ASIS와 치골결절을 잇는 인대로 그 아래로 대퇴혈관·신경이 통과합니다.',
    labelPriority: 78,
  },
  'sacrotuberous ligament': {
    nameKo: '천결절인대',
    compartment: '골반 인대',
    summaryKo: '천골과 좌골결절을 이어 대/소좌골공을 형성하는 강력한 골반 인대입니다.',
    labelPriority: 72,
  },
  'sacrospinous ligament': {
    nameKo: '천극인대',
    compartment: '골반 인대',
    summaryKo: '천골과 좌골가시를 연결하여 천골의 앞쪽 기울임을 막습니다.',
    labelPriority: 68,
  },

  // === MUSCLES ===
  'gluteus maximus muscle': {
    nameKo: '대둔근 (큰볼기근)',
    compartment: '둔부 표층',
    summaryKo: '인체에서 가장 큰 근육으로 고관절 신전과 외회전의 주동근입니다.',
    labelPriority: 92,
  },
  'gluteus medius muscle': {
    nameKo: '중둔근 (중간볼기근)',
    compartment: '둔부 가쪽',
    summaryKo: '보행 시 지지측 골반이 반대쪽으로 떨어지지 않도록 안정화합니다.',
    labelPriority: 86,
  },
  'gluteus minimus muscle': {
    nameKo: '소둔근 (작은볼기근)',
    compartment: '둔부 심층',
    summaryKo: '중둔근 깊은 곳에 위치하며 고관절 외전과 내회전을 보조합니다.',
    labelPriority: 72,
  },
  'piriformis muscle': {
    nameKo: '이상근 (궁둥구멍근)',
    compartment: '둔부 심층',
    summaryKo: '천골 앞면에서 대전자에 붙으며 바로 아래로 좌골신경이 지나갑니다.',
    labelPriority: 82,
  },
  'iliacus muscle': {
    nameKo: '장골근 (엉덩근)',
    compartment: '골반 내면',
    summaryKo: '장골와를 채우며 대요근과 합쳐져 강력한 고관절 굴곡근을 이룹니다.',
    labelPriority: 82,
  },
  'psoas major muscle': {
    nameKo: '대요근 (큰허리근)',
    compartment: '골반/고관절 전면',
    summaryKo: '요추에서 소전자로 내려가 고관절 굴곡과 척추 안정성을 담당합니다.',
    labelPriority: 84,
  },
  'tensor fasciae latae muscle': {
    nameKo: '대퇴근막장근 (TFL)',
    compartment: '대퇴 가쪽 표층',
    summaryKo: '장경인대를 팽팽히 하여 고관절 굴곡·외전과 무릎 신전을 돕습니다.',
    labelPriority: 74,
  },
  'obturator internus muscle': {
    nameKo: '내폐쇄근 (속폐쇄근)',
    compartment: '둔부 심층',
    summaryKo: '골반 내면에서 소좌골공을 빠져나와 고관절 외회전을 담당합니다.',
    labelPriority: 68,
  },
  'obturator externus muscle': {
    nameKo: '외폐쇄근 (바깥폐쇄근)',
    compartment: '고관절 심층',
    summaryKo: '폐쇄공 바깥면을 덮고 대퇴골 전자와로 향해 외회전합니다.',
    labelPriority: 62,
  },
  'quadratus femoris muscle': {
    nameKo: '대퇴방형근 (넙다리네모근)',
    compartment: '둔부 심층',
    summaryKo: '좌골결절과 대퇴골 사이를 가로지르는 짧은 고관절 외회전근입니다.',
    labelPriority: 64,
  },
  'superior gemellus muscle': {
    nameKo: '상쌍둥이근',
    compartment: '둔부 심층',
    summaryKo: '내폐쇄근 힘줄 위쪽을 감싸 고관절 외회전을 보조합니다.',
    labelPriority: 55,
  },
  'inferior gemellus muscle': {
    nameKo: '하쌍둥이근',
    compartment: '둔부 심층',
    summaryKo: '내폐쇄근 힘줄 아래쪽을 감싸 고관절 외회전을 보조합니다.',
    labelPriority: 55,
  },
  'rectus femoris muscle': {
    nameKo: '대퇴직근 (넙다리곧은근)',
    compartment: '대퇴 앞구획',
    summaryKo: '고관절 굴곡과 무릎 신전에 동시에 작용하는 유일한 대퇴사두근입니다.',
    labelPriority: 90,
  },
  'vastus lateralis muscle': {
    nameKo: '외측광근 (가쪽넓은근)',
    compartment: '대퇴 앞구획',
    summaryKo: '대퇴사두근 중 가장 크며 대퇴골 가쪽면을 두텁게 감쌉니다.',
    labelPriority: 88,
  },
  'vastus medialis muscle': {
    nameKo: '내측광근 (안쪽넓은근)',
    compartment: '대퇴 앞구획',
    summaryKo: '슬개골 바로 위 안쪽에 발달해 슬개골의 안쪽 안정성을 유지합니다.',
    labelPriority: 86,
  },
  'vastus intermedius muscle': {
    nameKo: '중간광근 (중간넓은근)',
    compartment: '대퇴 앞구획 (심층)',
    summaryKo: '대퇴직근 아래에서 대퇴골 앞면과 직접 맞닿아 주행합니다.',
    labelPriority: 74,
  },
  'sartorius muscle': {
    nameKo: '봉공근 (넙다리빗근)',
    compartment: '대퇴 앞구획 (표층)',
    summaryKo: '인체에서 가장 긴 근육으로 대퇴삼각의 가쪽 경계를 형성합니다.',
    labelPriority: 84,
  },
  'pectineus muscle': {
    nameKo: '치골근 (두덩근)',
    compartment: '대퇴 안쪽/앞구획',
    summaryKo: '대퇴삼각 바닥의 안쪽을 이루며 고관절 굴곡과 내전을 수행합니다.',
    labelPriority: 70,
  },
  'adductor longus muscle': {
    nameKo: '장내전근 (긴모음근)',
    compartment: '대퇴 안쪽구획',
    summaryKo: '대퇴삼각 안쪽 경계를 형성하는 대표적인 허벅지 내전근입니다.',
    labelPriority: 80,
  },
  'adductor brevis muscle': {
    nameKo: '단내전근 (짧은모음근)',
    compartment: '대퇴 안쪽구획 (심층)',
    summaryKo: '장내전근 깊은 곳에서 폐쇄신경 앞·뒤가지의 분지 기준이 됩니다.',
    labelPriority: 68,
  },
  'adductor magnus muscle': {
    nameKo: '대내전근 (큰모음근)',
    compartment: '대퇴 안쪽구획 (심층)',
    summaryKo: '가장 큰 내전근으로 아래쪽 내전근틈새를 통해 대퇴혈관이 슬와로 나갑니다.',
    labelPriority: 84,
  },
  'gracilis muscle': {
    nameKo: '박근 (두덩정강근)',
    compartment: '대퇴 안쪽구획 (표층)',
    summaryKo: '허벅지 가장 안쪽을 수직 주행해 봉공근·반건양근과 거위발을 이룹니다.',
    labelPriority: 76,
  },
  'biceps femoris muscle': {
    nameKo: '대퇴이두근 (넙다리두갈래근)',
    compartment: '대퇴 뒤구획 (햄스트링)',
    summaryKo: '가쪽 햄스트링으로 비골두에 정지하며 안쪽으로 총비골신경이 지납니다.',
    labelPriority: 86,
  },
  'semitendinosus muscle': {
    nameKo: '반건양근 (반힘줄근)',
    compartment: '대퇴 뒤구획 (햄스트링)',
    summaryKo: '안쪽 표층 햄스트링으로 아래쪽 절반이 긴 힘줄로 이어집니다.',
    labelPriority: 82,
  },
  'semimembranosus muscle': {
    nameKo: '반막양근 (반막근)',
    compartment: '대퇴 뒤구획 (심층)',
    summaryKo: '반건양근 깊은 곳에 넓게 위치해 무릎 굴곡과 내회전을 수행합니다.',
    labelPriority: 78,
  },
  'popliteus muscle': {
    nameKo: '슬와근 (오금근)',
    compartment: '하퇴 뒤구획 (심층)',
    summaryKo: '슬관절 굴곡을 시작할 때 잠긴 대퇴골을 바깥으로 풀어줍니다.',
    labelPriority: 70,
  },
  'tibialis anterior muscle': {
    nameKo: '전경골근 (앞정강근)',
    compartment: '하퇴 앞구획',
    summaryKo: '경골 능선 바로 가쪽에 위치하는 발목 배측굴곡 및 내번 주동근입니다.',
    labelPriority: 90,
  },
  'extensor digitorum longus muscle': {
    nameKo: '장지신근 (긴발가락폄근)',
    compartment: '하퇴 앞구획',
    summaryKo: '전경골근 가쪽에서 2~5번 발가락을 신전하며 그 깊은 곳에 전경골동맥이 달립니다.',
    labelPriority: 78,
  },
  'extensor hallucis longus muscle': {
    nameKo: '장무지신근 (긴엄지발가락폄근)',
    compartment: '하퇴 앞구획 (심층)',
    summaryKo: '엄지발가락을 신전하며 힘줄 바로 가쪽에서 족배동맥 맥박을 촉지합니다.',
    labelPriority: 76,
  },
  'fibularis longus muscle': {
    nameKo: '장비골근 (긴종아리근)',
    compartment: '하퇴 가쪽구획',
    summaryKo: '비골 가쪽면을 덮고 외측 복사뼈 뒤로 내려가 발 아치를 지지합니다.',
    labelPriority: 82,
  },
  'fibularis brevis muscle': {
    nameKo: '단비골근 (짧은종아리근)',
    compartment: '하퇴 가쪽구획 (심층)',
    summaryKo: '장비골근 깊은 곳에서 제5중족골 기저부로 향하는 발목 외번근입니다.',
    labelPriority: 74,
  },
  'fibularis tertius muscle': {
    nameKo: '제3비골근 (셋째종아리근)',
    compartment: '하퇴 앞구획',
    summaryKo: '발목 배측굴곡과 약한 외번을 보조합니다.',
    labelPriority: 60,
  },
  'gastrocnemius muscle': {
    nameKo: '비복근 (장딴지근)',
    compartment: '하퇴 뒤구획 (표층)',
    summaryKo: '내·외측 두 갈래가 모여 아킬레스건으로 이어져 강력한 족저굴곡을 만듭니다.',
    labelPriority: 94,
  },
  'soleus muscle': {
    nameKo: '가자미근 (넙치근)',
    compartment: '하퇴 뒤구획',
    summaryKo: '비복근 아래의 넓고 납작한 근육으로 기립 자세와 정맥 펌프를 담당합니다.',
    labelPriority: 88,
  },
  'plantaris muscle': {
    nameKo: '족척근 (장딴지빗근)',
    compartment: '하퇴 뒤구획',
    summaryKo: '비복근과 가자미근 사이를 지나는 가늘고 긴 힘줄을 가진 근육입니다.',
    labelPriority: 62,
  },
  'calcaneal tendon': {
    nameKo: '아킬레스건 (종골건)',
    compartment: '하퇴 뒤구획',
    summaryKo: '인체에서 가장 굵고 강한 힘줄로 비복근·가자미근을 종골에 연결합니다.',
    labelPriority: 92,
  },
  'tibialis posterior muscle': {
    nameKo: '후경골근 (뒤정강근)',
    compartment: '하퇴 뒤구획 (심층)',
    summaryKo: '골간막 뒤쪽에서 발의 안쪽 세로 아치를 들어올리는 핵심 근육입니다.',
    labelPriority: 82,
  },
  'flexor digitorum longus muscle': {
    nameKo: '장지굴근 (긴발가락굽힘근)',
    compartment: '하퇴 뒤구획 (심층)',
    summaryKo: '족근관을 통과해 발바닥에서 2~5번 발가락을 굴곡합니다.',
    labelPriority: 74,
  },
  'flexor hallucis longus muscle': {
    nameKo: '장무지굴근 (긴엄지발가락굽힘근)',
    compartment: '하퇴 뒤구획 (심층)',
    summaryKo: '비골 뒷면을 따라 내려와 엄지발가락 굴곡과 추진력을 생성합니다.',
    labelPriority: 76,
  },
  'extensor digitorum brevis muscle': {
    nameKo: '단지신근 (짧은발가락폄근)',
    compartment: '발등 구획',
    summaryKo: '발목 앞가쪽 발등에 있는 근육으로 발가락 신전을 보조합니다.',
    labelPriority: 72,
  },
  'abductor hallucis muscle': {
    nameKo: '무지외전근 (엄지벌림근)',
    compartment: '발바닥 안쪽',
    summaryKo: '발 안쪽 가장자리를 따라 주행하며 발의 안쪽 아치를 지지합니다.',
    labelPriority: 72,
  },
  'flexor digitorum brevis muscle': {
    nameKo: '단지굴근 (짧은발가락굽힘근)',
    compartment: '발바닥 중앙',
    summaryKo: '족저근막 바로 위에서 발가락 근위·중간마디를 굽힙니다.',
    labelPriority: 72,
  },
  'abductor digiti minimi muscle of foot': {
    nameKo: '소지외전근 (새끼벌림근)',
    compartment: '발바닥 가쪽',
    summaryKo: '발바닥 가쪽 테두리를 이루며 새끼발가락을 벌리고 굽힙니다.',
    labelPriority: 68,
  },

  // === ARTERIES ===
  'abdominal aorta': {
    nameKo: '복부대동맥',
    compartment: '골반 대혈관',
    summaryKo: 'L4 높이에서 좌우 총장골동맥으로 분지해 하지에 혈액을 공급합니다.',
    labelPriority: 92,
  },
  'common iliac artery': {
    nameKo: '총장골동맥 (온엉덩동맥)',
    compartment: '골반 대혈관',
    summaryKo: '내·외장골동맥으로 나뉘어 골반과 하지로 혈액을 보냅니다.',
    labelPriority: 88,
  },
  'internal iliac artery': {
    nameKo: '내장골동맥 (속엉덩동맥)',
    compartment: '골반 내벽',
    summaryKo: '골반 내 장기와 둔부·회음부 근육에 혈류를 공급합니다.',
    labelPriority: 80,
  },
  'external iliac artery': {
    nameKo: '외장골동맥 (바깥엉덩동맥)',
    compartment: '골반 내벽',
    summaryKo: '서혜인대를 통과하는 순간 대퇴동맥으로 이름이 바뀝니다.',
    labelPriority: 86,
  },
  'femoral artery': {
    nameKo: '대퇴동맥 (넙다리동맥)',
    compartment: '대퇴삼각 / 내전근관',
    summaryKo: '하지의 주 동맥으로 NAVEL 순서상 정맥 가쪽, 신경 안쪽에 위치합니다.',
    labelPriority: 96,
  },
  'deep femoral artery': {
    nameKo: '심부대퇴동맥 (깊은넙다리동맥)',
    compartment: '대퇴 심부',
    summaryKo: '대퇴동맥에서 뒤가쪽으로 분지해 대퇴 근육 대부분에 혈액을 공급합니다.',
    labelPriority: 82,
  },
  'popliteal artery': {
    nameKo: '슬와동맥 (오금동맥)',
    compartment: '슬와 (오금)',
    summaryKo: '내전근틈새를 나와 무릎 뒤 가장 깊은 곳(뼈 바로 뒤)을 지납니다.',
    labelPriority: 94,
  },
  'anterior tibial artery': {
    nameKo: '전경골동맥 (앞정강동맥)',
    compartment: '하퇴 앞구획',
    summaryKo: '골간막 위쪽을 뚫고 앞구획으로 내려와 발등의 족배동맥으로 이어집니다.',
    labelPriority: 90,
  },
  'posterior tibial artery': {
    nameKo: '후경골동맥 (뒤정강동맥)',
    compartment: '하퇴 뒤구획',
    summaryKo: '심층 뒤구획을 지나 안쪽 복사뼈 뒤(족근관)에서 맥박이 촉지됩니다.',
    labelPriority: 90,
  },
  'fibular artery': {
    nameKo: '비골동맥 (종아리동맥)',
    compartment: '하퇴 뒤구획 (가쪽)',
    summaryKo: '후경골동맥에서 분지해 비골 안쪽 뒷면을 따라 주행합니다.',
    labelPriority: 78,
  },
  'dorsalis pedis artery': {
    nameKo: '족배동맥 (발등동맥)',
    compartment: '발등',
    summaryKo: '말초혈류 진단의 대표적 맥박 촉지 지점입니다.',
    labelPriority: 86,
  },
  'medial plantar artery': {
    nameKo: '내측족저동맥 (안쪽발바닥동맥)',
    compartment: '발바닥 안쪽',
    summaryKo: '후경골동맥의 작은 종말 분지로 발 안쪽을 따라 달립니다.',
    labelPriority: 70,
  },
  'lateral plantar artery': {
    nameKo: '외측족저동맥 (가쪽발바닥동맥)',
    compartment: '발바닥 가쪽',
    summaryKo: '후경골동맥의 큰 종말 분지로 깊은 발바닥동맥활을 형성합니다.',
    labelPriority: 74,
  },
  'superior gluteal artery': {
    nameKo: '상둔동맥 (위볼기동맥)',
    compartment: '둔부',
    summaryKo: '이상근 위쪽으로 대좌골공을 빠져나와 대/중/소둔근에 혈류를 공급합니다.',
    labelPriority: 76,
  },
  'inferior gluteal artery': {
    nameKo: '하둔동맥 (아래볼기동맥)',
    compartment: '둔부',
    summaryKo: '이상근 아래로 나와 대둔근과 좌골신경 주변에 혈액을 공급합니다.',
    labelPriority: 74,
  },
  'obturator artery': {
    nameKo: '폐쇄동맥',
    compartment: '대퇴 안쪽구획',
    summaryKo: '폐쇄관을 통과해 내전근과 고관절에 혈액을 공급합니다.',
    labelPriority: 70,
  },

  // === VEINS ===
  'inferior vena cava': {
    nameKo: '하대정맥 (아래대정맥)',
    compartment: '골반 대혈관',
    summaryKo: '양측 총장골정맥이 합쳐져 대동맥 오른쪽을 따라 심장으로 돌아갑니다.',
    labelPriority: 90,
  },
  'common iliac vein': {
    nameKo: '총장골정맥 (온엉덩정맥)',
    compartment: '골반 대혈관',
    summaryKo: '내·외장골정맥이 합류해 하대정맥을 이룹니다.',
    labelPriority: 84,
  },
  'external iliac vein': {
    nameKo: '외장골정맥 (바깥엉덩정맥)',
    compartment: '골반 내벽',
    summaryKo: '서혜인대 아래에서 대퇴정맥과 연속됩니다.',
    labelPriority: 80,
  },
  'internal iliac vein': {
    nameKo: '내장골정맥 (속엉덩정맥)',
    compartment: '골반 내벽',
    summaryKo: '골반 장기와 둔부의 정맥혈을 배액합니다.',
    labelPriority: 72,
  },
  'femoral vein': {
    nameKo: '대퇴정맥 (넙다리정맥)',
    compartment: '대퇴삼각 / 내전근관',
    summaryKo: '대퇴삼각에서 동맥 안쪽에 위치하며 심부정맥혈전증(DVT)의 호발 부위입니다.',
    labelPriority: 92,
  },
  'popliteal vein': {
    nameKo: '슬와정맥 (오금정맥)',
    compartment: '슬와 (오금)',
    summaryKo: '슬와동맥 바로 뒤쪽(표층)을 지나 대퇴정맥으로 이어집니다.',
    labelPriority: 88,
  },
  'great saphenous vein': {
    nameKo: '대복재정맥 (큰두렁정맥)',
    compartment: '하지 안쪽 표재정맥',
    summaryKo: '인체에서 가장 긴 정맥으로 하지 안쪽 피하를 따라 대퇴정맥으로 유입됩니다.',
    labelPriority: 92,
  },
  'small saphenous vein': {
    nameKo: '소복재정맥 (작은두렁정맥)',
    compartment: '하퇴 뒤쪽 표재정맥',
    summaryKo: '가쪽 복사뼈 뒤에서 종아리 정중앙을 따라 슬와정맥으로 합류합니다.',
    labelPriority: 84,
  },
  'anterior tibial veins': {
    nameKo: '전경골정맥',
    compartment: '하퇴 앞구획',
    summaryKo: '전경골동맥과 동행하는 한 쌍의 심부정맥입니다.',
    labelPriority: 72,
  },
  'posterior tibial veins': {
    nameKo: '후경골정맥',
    compartment: '하퇴 뒤구획',
    summaryKo: '후경골동맥과 동행하며 가자미근 펌프로 혈액을 올립니다.',
    labelPriority: 74,
  },
  'fibular veins': {
    nameKo: '비골정맥',
    compartment: '하퇴 뒤구획',
    summaryKo: '비골동맥과 동행하는 심부정맥입니다.',
    labelPriority: 68,
  },

  // === NERVES ===
  'sciatic nerve': {
    nameKo: '좌골신경 (궁둥신경)',
    compartment: '둔부 / 대퇴 뒤구획',
    summaryKo: '인체에서 가장 굵은 신경으로 이상근 아래를 지나 무릎 위에서 분지합니다.',
    labelPriority: 100,
  },
  'tibial nerve': {
    nameKo: '경골신경 (정강신경)',
    compartment: '슬와 / 하퇴 뒤구획',
    summaryKo: '슬와에서 가장 표층을 지나 족근관을 통해 발바닥으로 이어집니다.',
    labelPriority: 96,
  },
  'common fibular nerve': {
    nameKo: '총비골신경 (온종아리신경)',
    compartment: '슬와 가쪽 / 비골목',
    summaryKo: '비골목 바깥면을 얕게 감싸 돌아 손상 시 발처짐(foot drop)이 발생합니다.',
    labelPriority: 94,
  },
  'deep fibular nerve': {
    nameKo: '심부비골신경 (깊은종아리신경)',
    compartment: '하퇴 앞구획',
    summaryKo: '전경골동맥과 동행하며 발목 배측굴곡근과 1·2번째 발가락 사이 감각을 지배합니다.',
    labelPriority: 84,
  },
  'superficial fibular nerve': {
    nameKo: '표재비골신경 (얕은종아리신경)',
    compartment: '하퇴 가쪽구획',
    summaryKo: '장·단비골근(외번)과 대부분의 발등 피부 감각을 지배합니다.',
    labelPriority: 84,
  },
  'femoral nerve': {
    nameKo: '대퇴신경 (넙다리신경)',
    compartment: '대퇴삼각 / 앞구획',
    summaryKo: '대퇴삼각 가장 가쪽(NAVEL)을 지나 대퇴사두근을 지배합니다.',
    labelPriority: 92,
  },
  'saphenous nerve': {
    nameKo: '복재신경 (두렁신경)',
    compartment: '내전근관 / 하퇴 안쪽',
    summaryKo: '대퇴신경의 순수 감각 분지로 대복재정맥과 함께 발목 안쪽까지 달립니다.',
    labelPriority: 80,
  },
  'obturator nerve': {
    nameKo: '폐쇄신경',
    compartment: '대퇴 안쪽구획',
    summaryKo: '폐쇄관을 통해 허벅지 안쪽 내전근들을 지배합니다.',
    labelPriority: 82,
  },
  'sural nerve': {
    nameKo: '비복신경 (장딴지신경)',
    compartment: '하퇴 뒤가쪽 표층',
    summaryKo: '소복재정맥과 함께 주행하며 종아리 아래·가쪽 발등 감각을 담당합니다.',
    labelPriority: 78,
  },
  'medial plantar nerve': {
    nameKo: '내측족저신경 (안쪽발바닥신경)',
    compartment: '발바닥 안쪽',
    summaryKo: '족근관을 지나 엄지~넷째 발가락 안쪽의 감각과 근육을 지배합니다.',
    labelPriority: 74,
  },
  'lateral plantar nerve': {
    nameKo: '외측족저신경 (가쪽발바닥신경)',
    compartment: '발바닥 가쪽',
    summaryKo: '대부분의 발바닥 내재근과 가쪽 발바닥 감각을 지배합니다.',
    labelPriority: 74,
  },
  'superior gluteal nerve': {
    nameKo: '상둔신경 (위볼기신경)',
    compartment: '둔부',
    summaryKo: '중둔근·소둔근·대퇴근막장근을 지배해 보행 시 골반 수평을 유지합니다.',
    labelPriority: 76,
  },
  'inferior gluteal nerve': {
    nameKo: '하둔신경 (아래볼기신경)',
    compartment: '둔부',
    summaryKo: '대둔근을 단독으로 지배합니다.',
    labelPriority: 76,
  },
};

const TOE_KO: Record<string, string> = {
  'big toe': '엄지발가락',
  'hallux': '엄지발가락',
  'great toe': '엄지발가락',
  'first finger of foot': '엄지발가락',
  'second toe': '둘째발가락',
  'second finger of foot': '둘째발가락',
  'third toe': '셋째발가락',
  'third finger of foot': '셋째발가락',
  'fourth toe': '넷째발가락',
  'fourth finger of foot': '넷째발가락',
  'fifth toe': '새끼발가락',
  'fifth finger of foot': '새끼발가락',
  'little toe': '새끼발가락',
};

const SYSTEM_DEFAULT_COMP: Record<AnatomySystem, string> = {
  skin: '외피계',
  bone: '하지 골격계',
  ligament: '인대 · 관절 · 근막',
  muscle: '하지 근육계',
  artery: '하지 동맥계',
  vein: '하지 정맥계',
  nerve: '하지 신경계',
};

const SYSTEM_DEFAULT_SUMMARY: Record<AnatomySystem, string> = {
  skin: '체표 실루엣 및 피하조직 경계입니다.',
  bone: '골반~우측 하지를 지지하는 실제 인체 스캔 골격 구조물입니다.',
  ligament: '관절의 안정성 유지 및 구획 경계를 형성하는 인대·연골·근막입니다.',
  muscle: '골반~우측 하지의 운동과 자세 유지를 담당하는 근육·힘줄입니다.',
  artery: '심장에서 하지 조직으로 산소화된 혈액을 공급하는 동맥입니다.',
  vein: '하지 조직의 혈액을 심장으로 되돌려 보내는 정맥입니다.',
  nerve: '하지의 운동 신호와 감각을 전달하는 말초신경입니다.',
};

function translateFallback(nameEn: string): string {
  const low = nameEn.toLowerCase();

  // Phalanges of toes (handles both "toe" and Z-Anatomy's "finger of foot")
  const phalanxMatch = low.match(/(proximal|middle|distal) phalanx of (big toe|hallux|great toe|first finger of foot|second toe|second finger of foot|third toe|third finger of foot|fourth toe|fourth finger of foot|fifth toe|fifth finger of foot|little toe)/);
  if (phalanxMatch) {
    const part = phalanxMatch[1] === 'proximal' ? '근위지골' : phalanxMatch[1] === 'middle' ? '중위지골' : '원위지골';
    const toe = TOE_KO[phalanxMatch[2]] ?? '발가락';
    return `${toe} ${part}`;
  }

  // Common anatomical phrase translations
  let ko = nameEn;
  const reps: Array<[RegExp, string]> = [
    [/\bperforating branches? of\b/gi, '관통가지 ·'],
    [/\bmuscular branches? of\b/gi, '근육가지 ·'],
    [/\barticular capsule of\b/gi, '관절주머니 ·'],
    [/\bcalcaneal branches? of\b/gi, '발꿈치가지 ·'],
    [/\binfrapatellar branch of\b/gi, '슬개아래가지 ·'],
    [/\bdescending branch of\b/gi, '내림가지 ·'],
    [/\bascending branch of\b/gi, '오름가지 ·'],
    [/\btransverse branch of\b/gi, '가로가지 ·'],
    [/\banterior branch of\b/gi, '앞가지 ·'],
    [/\bposterior branch of\b/gi, '뒤가지 ·'],
    [/\bsuperficial branch of\b/gi, '표재가지 ·'],
    [/\bdeep branch of\b/gi, '심부가지 ·'],
    [/\blateral circumflex femoral artery\b/gi, '외측대퇴회선동맥'],
    [/\bmedial circumflex femoral artery\b/gi, '내측대퇴회선동맥'],
    [/\blateral circumflex femoral vein\b/gi, '외측대퇴회선정맥'],
    [/\bmedial circumflex femoral vein\b/gi, '내측대퇴회선정맥'],
    [/\bcollateral ligament\b/gi, '측부인대'],
    [/\bpopliteal ligament\b/gi, '오금인대'],
    [/\bpatellar retinaculum\b/gi, '슬개지지띠'],
    [/\bfibular\b/gi, '비골'],
    [/\btibial\b/gi, '경골'],
    [/\bfemoral\b/gi, '대퇴'],
    [/\bplantar\b/gi, '족저'],
    [/\bdorsal\b/gi, '발등'],
    [/\bgluteal\b/gi, '둔부'],
    [/\biliac\b/gi, '장골'],
    [/\bsacral\b/gi, '천골'],
    [/\bligament\b/gi, '인대'],
    [/\bartery\b/gi, '동맥'],
    [/\barteries\b/gi, '동맥군'],
    [/\bvein\b/gi, '정맥'],
    [/\bveins\b/gi, '정맥군'],
    [/\bnerve\b/gi, '신경'],
    [/\bmuscle\b/gi, '근육'],
    [/\bmetatarsal\b/gi, '중족골'],
    [/\binterosseous\b/gi, '골간'],
    [/\blumbar\b/gi, '요추'],
    [/\blumbosacral\b/gi, '요천골'],
    [/\bdigital\b/gi, '지(발가락)'],
    [/\bretinaculum\b/gi, '지지띠'],
    [/\bseptum\b/gi, '사이막'],
    [/\bmedial\b/gi, '내측'],
    [/\blateral\b/gi, '외측'],
    [/\banterior\b/gi, '전방'],
    [/\bposterior\b/gi, '후방'],
    [/\bsuperior\b/gi, '상'],
    [/\binferior\b/gi, '하'],
    [/\bdeep\b/gi, '심부'],
    [/\bsuperficial\b/gi, '표재'],
    [/\btendon\b/gi, '힘줄'],
    [/\bfascia\b/gi, '근막'],
  ];

  let changed = false;
  for (const [re, target] of reps) {
    if (re.test(ko)) {
      ko = ko.replace(re, target);
      changed = true;
    }
  }
  return changed ? ko.replace(/\s+/g, ' ').trim() : nameEn;
}

export function lookupKoreanAnatomy(
  nameEn: string,
  system: AnatomySystem,
  side?: 'r' | 'l' | 'mid',
): KoreanAnatomyInfo {
  const key = nameEn
    .toLowerCase()
    .replace(/^\(|\)$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const exact = EXACT_MAP[key];
  if (exact) {
    const sidePrefix = side === 'l' ? '좌측 ' : '';
    return {
      ...exact,
      nameKo: sidePrefix + exact.nameKo,
      labelPriority: side === 'l' ? Math.max(40, exact.labelPriority - 18) : exact.labelPriority,
    };
  }

  // Soft substring check for common major names (e.g., "Tibialis anterior muscle (tendon)")
  for (const [k, info] of Object.entries(EXACT_MAP)) {
    if (key.length > k.length && key.includes(k) && k.length >= 10) {
      const sidePrefix = side === 'l' ? '좌측 ' : '';
      return {
        nameKo: `${sidePrefix}${translateFallback(nameEn)}`,
        compartment: info.compartment,
        summaryKo: info.summaryKo,
        labelPriority: Math.max(35, info.labelPriority - 22),
      };
    }
  }

  const sidePrefix = side === 'l' ? '좌측 ' : '';
  return {
    nameKo: `${sidePrefix}${translateFallback(nameEn)}`,
    compartment: SYSTEM_DEFAULT_COMP[system],
    summaryKo: SYSTEM_DEFAULT_SUMMARY[system],
    labelPriority: system === 'bone' ? 58 : system === 'muscle' ? 44 : system === 'nerve' ? 48 : 42,
  };
}
