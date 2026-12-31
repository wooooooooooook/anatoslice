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
    nameKo: '슬개건 (슬개인대)',
    compartment: '슬관절 전면',
    summaryKo: '슬개골 하극에서 경골조면까지 이어져 대퇴사두근의 힘을 경골로 전달합니다.',
    labelPriority: 94,
  },
  'quadriceps tendon': {
    nameKo: '대퇴사두근 힘줄 (대퇴사두건)',
    compartment: '슬관절 전면 힘줄',
    summaryKo: '대퇴직근·외측/내측/중간광근이 합쳐져 슬개골 상극에 부착하는 강력한 신근 힘줄입니다.',
    labelPriority: 94,
  },
  'superficial part of tibial collateral ligament': {
    nameKo: '내측측부인대 표층 (sMCL)',
    compartment: '슬관절 내측 인대',
    summaryKo: '대퇴 내측상과에서 경골 근위부 내측까지 길게 내려와 외반(valgus)력을 가장 강하게 막습니다.',
    labelPriority: 90,
  },
  'deep part of tibial collateral ligament': {
    nameKo: '내측측부인대 심층 (dMCL)',
    compartment: '슬관절 내측 인대',
    summaryKo: '관절낭 비후부로 내측반월상연골판과 직접 부착하여 반월상연골 안정성에 기여합니다.',
    labelPriority: 86,
  },
  'fibular collateral ligament': {
    nameKo: '외측측부인대 (LCL)',
    compartment: '슬관절 외측 인대',
    summaryKo: '대퇴 외측상과에서 비골두까지 뻗는 끈 모양 인대로 내반(varus)력을 제한합니다.',
    labelPriority: 90,
  },
  'oblique popliteal ligament': {
    nameKo: '사선오금인대',
    compartment: '슬관절 후방 인대',
    summaryKo: '반막양근 힘줄의 연장 섬유로 슬관절 후방 관절낭을 보강해 과신전을 방지합니다.',
    labelPriority: 78,
  },
  'arcuate popliteal ligament': {
    nameKo: '궁상오금인대',
    compartment: '슬관절 후외측 인대',
    summaryKo: '비골두에서 슬관절 후외측 관절낭으로 아치형으로 퍼져 후외측 안정성을 보조합니다.',
    labelPriority: 78,
  },
  'popliteofibular ligament': {
    nameKo: '슬와비골인대',
    compartment: '슬관절 후외측 인대',
    summaryKo: '슬와근 건과 비골두를 잇는 후외측 복합체(PLC)의 핵심 안정 인대입니다.',
    labelPriority: 82,
  },
  'transverse ligament of knee': {
    nameKo: '무릎가로인대',
    compartment: '슬관절 연골·인대',
    summaryKo: '내측·외측 반월상연골판의 앞뿔을 연결하며 MRI에서 파열과 오인하기 쉽습니다.',
    labelPriority: 76,
  },
  'meniscopatellar ligament': {
    nameKo: '반월슬개인대',
    compartment: '슬관절 전면 인대',
    summaryKo: '슬개골 하변연과 반월상연골판을 잇는 섬유 띠입니다.',
    labelPriority: 72,
  },
  'anterior meniscotibial ligament (medial meniscus)': {
    nameKo: '내측 전방 반월경골인대',
    compartment: '슬관절 관상인대',
    summaryKo: '내측반월상연골판 전방 변연을 경골 고평부에 고정합니다.',
    labelPriority: 72,
  },
  'posterior meniscotibial ligament (medial meniscus)': {
    nameKo: '내측 후방 반월경골인대',
    compartment: '슬관절 관상인대',
    summaryKo: '내측반월상연골판 후방 변연을 경골 고평부에 고정합니다.',
    labelPriority: 72,
  },
  'anterior meniscotibial ligament (lateral meniscus)': {
    nameKo: '외측 전방 반월경골인대',
    compartment: '슬관절 관상인대',
    summaryKo: '외측반월상연골판 전방 변연을 경골 고평부에 고정합니다.',
    labelPriority: 72,
  },
  'posterior meniscotibial ligament (lateral meniscus)': {
    nameKo: '외측 후방 반월경골인대',
    compartment: '슬관절 관상인대',
    summaryKo: '외측반월상연골판 후방 변연을 경골 고평부에 고정합니다.',
    labelPriority: 72,
  },
  'articular capsule of knee joint': {
    nameKo: '슬관절 관절낭',
    compartment: '슬관절 관절주머니',
    summaryKo: '대퇴골 원위부·경골 근위부·슬개골을 감싸는 섬유성 관절주머니입니다.',
    labelPriority: 74,
  },
  'infrapatellar fat pad': {
    nameKo: '슬개하 지방패드 (Hoffa 지방체)',
    compartment: '슬관절 전면 지방체',
    summaryKo: '슬개건 뒤쪽·대퇴골 과간오목 앞쪽을 채우는 관절내 활막외 지방체입니다.',
    labelPriority: 84,
  },
  'anterior ligament of fibular head': {
    nameKo: '비골두 전방인대',
    compartment: '근위 경비관절 인대',
    summaryKo: '근위 경비관절 앞쪽을 보강하는 인대입니다.',
    labelPriority: 74,
  },
  'posterior ligament of fibular head': {
    nameKo: '비골두 후방인대',
    compartment: '근위 경비관절 인대',
    summaryKo: '근위 경비관절 뒤쪽을 보강하는 인대입니다.',
    labelPriority: 74,
  },
  'articular capsule of superior tibiofibular joint': {
    nameKo: '근위 경비관절 관절낭',
    compartment: '근위 경비관절',
    summaryKo: '경골 외측과와 비골두 관절면을 감싸는 관절낭입니다.',
    labelPriority: 68,
  },
  // === HIP & PELVIS LIGAMENTS / LABRUM / DISCS ===
  'descending part of iliofemoral ligament': {
    nameKo: '장골대퇴인대 하행부 (Y인대)',
    compartment: '고관절 인대',
    summaryKo: '인체에서 가장 강한 인대로 고관절 과신전을 제한합니다.',
    labelPriority: 86,
  },
  'transverse part of iliofemoral ligament': {
    nameKo: '장골대퇴인대 횡행부',
    compartment: '고관절 인대',
    summaryKo: '고관절 전상방을 가로질러 외회전과 내전을 보조적으로 제한합니다.',
    labelPriority: 84,
  },
  'pubofemoral ligament': {
    nameKo: '치골대퇴인대',
    compartment: '고관절 인대',
    summaryKo: '치골에서 대퇴경부 전하방으로 뻗어 과도한 외전을 막습니다.',
    labelPriority: 82,
  },
  'ischiofemoral ligament': {
    nameKo: '좌골대퇴인대',
    compartment: '고관절 인대',
    summaryKo: '고관절 후방을 나선형으로 감싸 내회전과 과신전을 억제합니다.',
    labelPriority: 82,
  },
  'zona orbicularis': {
    nameKo: '윤상대 (관절낭 고리인대)',
    compartment: '고관절 인대',
    summaryKo: '대퇴경부를 고리처럼 감싸 대퇴골두를 비구 안에 고정합니다.',
    labelPriority: 80,
  },
  'ligament of head of femur': {
    nameKo: '대퇴골두인대 (원형인대)',
    compartment: '고관절 관절내 인대',
    summaryKo: '비구오목과 대퇴골두오목을 연결하며 폐쇄동맥 골두가지를 운반합니다.',
    labelPriority: 86,
  },
  'acetabular labrum': {
    nameKo: '비구순 (관절순)',
    compartment: '고관절 섬유연골',
    summaryKo: '비구 변연을 둘러싸 관절 깊이를 늘리고 음압 밀봉으로 안정성을 높입니다.',
    labelPriority: 88,
  },
  'transverse acetabular ligament': {
    nameKo: '횡비구인대',
    compartment: '고관절 인대',
    summaryKo: '비구패임을 가로질러 비구순 고리를 완성하는 인대입니다.',
    labelPriority: 78,
  },
  'articular capsule of hip joint': {
    nameKo: '고관절 관절낭',
    compartment: '고관절 관절주머니',
    summaryKo: '대퇴골두와 경부를 두껍게 감싸는 섬유성 주머니입니다.',
    labelPriority: 76,
  },
  'frenula capsulae': {
    nameKo: '관절낭 지지띠 (Weitbrecht 망)',
    compartment: '고관절 관절낭 섬유',
    summaryKo: '대퇴경부 표면을 따라 반전되어 혈관을 보호하는 관절낭 섬유주름입니다.',
    labelPriority: 70,
  },
  'anterior sacro-iliac ligament': {
    nameKo: '전방 천장인대',
    compartment: '천장관절 인대',
    summaryKo: '천골과 장골의 앞쪽 관절면을 얇게 보강합니다.',
    labelPriority: 78,
  },
  'posterior sacro-iliac ligament': {
    nameKo: '후방 천장인대',
    compartment: '천장관절 인대',
    summaryKo: '천장관절 뒤쪽을 강하게 결합해 체중 부하를 지탱합니다.',
    labelPriority: 80,
  },
  'interosseous sacro-iliac ligament': {
    nameKo: '골간 천장인대',
    compartment: '천장관절 인대',
    summaryKo: '천골과 장골 거친면 사이를 채우는 인체 최강의 단인대입니다.',
    labelPriority: 82,
  },
  'iliolumbar ligament': {
    nameKo: '장요인대',
    compartment: '골반 인대',
    summaryKo: 'L4~L5 횡돌기와 장골능을 연결해 요천부 전방 전위를 방지합니다.',
    labelPriority: 78,
  },
  'obturator membrane': {
    nameKo: '폐쇄막',
    compartment: '골반 막·인대',
    summaryKo: '폐쇄공 대부분을 덮으며 내·외폐쇄근의 기시부를 제공합니다.',
    labelPriority: 78,
  },
  'superior pubic ligament': {
    nameKo: '상치골인대',
    compartment: '골반 인대',
    summaryKo: '치골결합 상연을 보강하는 섬유 인대입니다.',
    labelPriority: 74,
  },
  'inferior pubic ligament': {
    nameKo: '하치골인대 (궁상치골인대)',
    compartment: '골반 인대',
    summaryKo: '치골하각 아래를 아치형으로 잇는 강한 인대입니다.',
    labelPriority: 74,
  },
  'interpubic disc': {
    nameKo: '치골간원반',
    compartment: '골반 섬유연골',
    summaryKo: '치골결합 사이의 쐐기형 섬유연골 원반입니다.',
    labelPriority: 78,
  },
  'sacrococcygeal symphysis': {
    nameKo: '천미결합',
    compartment: '골반 후면 관절',
    summaryKo: '천골 첨부와 미골 기저부를 잇는 섬유연골 결합입니다.',
    labelPriority: 74,
  },
  'intervertebral disc l4-l5': {
    nameKo: '요추 L4-L5 추간판',
    compartment: '요천추 추간판',
    summaryKo: 'L4와 L5 척추체 사이의 섬유륜·수핵 복합체입니다.',
    labelPriority: 84,
  },
  'intervertebral disc l5-s1': {
    nameKo: '요천추 L5-S1 추간판',
    compartment: '요천추 추간판',
    summaryKo: 'L5와 S1 사이의 추간판으로 하중과 추간판 탈출이 호발합니다.',
    labelPriority: 86,
  },
  'iliopectineal arch': {
    nameKo: '장골치골활',
    compartment: '골반·서혜부 근막',
    summaryKo: '서혜인대 아래 공간을 근육칸(장요근)과 혈관칸(대퇴혈관)으로 나눕니다.',
    labelPriority: 76,
  },
  'tendinous arch of levator ani': {
    nameKo: '항문거근 건궁',
    compartment: '골반바닥 근막활',
    summaryKo: '내폐쇄근 근막이 두꺼워진 띠로 항문거근이 기시합니다.',
    labelPriority: 74,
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

  // === ADDITIONAL HIGH-PRIORITY MANIFEST ENTRIES ===
  'vertebra l5': {
    nameKo: '제5요추 (L5)',
    compartment: '요천추 골격',
    summaryKo: '요추 중 가장 아래 뼈로 천골과 요천관절을 이룹니다.',
    labelPriority: 88,
  },
  'long head of biceps femoris': {
    nameKo: '대퇴이두근 장두',
    compartment: '대퇴 뒤구획 (햄스트링)',
    summaryKo: '좌골결절에서 기시하여 비골두로 향하는 가쪽 햄스트링의 긴 갈래입니다.',
    labelPriority: 88,
  },
  'short head of biceps femoris': {
    nameKo: '대퇴이두근 단두',
    compartment: '대퇴 뒤구획 (햄스트링)',
    summaryKo: '대퇴골 조선에서 기시해 슬관절 굴곡만 수행하며 총비골신경 지배를 받습니다.',
    labelPriority: 78,
  },
  'lateral head of gastrocnemius': {
    nameKo: '비복근 외측두',
    compartment: '하퇴 뒤구획 (표층)',
    summaryKo: '대퇴골 외측과에서 시작해 아킬레스건으로 이어지는 표층 종아리 근육입니다.',
    labelPriority: 92,
  },
  'medial head of gastrocnemius': {
    nameKo: '비복근 내측두',
    compartment: '하퇴 뒤구획 (표층)',
    summaryKo: '대퇴골 내측과에서 시작해 슬와 내측 하방 경계를 형성합니다.',
    labelPriority: 92,
  },
  'adductor minimus': {
    nameKo: '소내전근 (작은모음근)',
    compartment: '대퇴 안쪽구획 (심층)',
    summaryKo: '대내전근의 가장 위·앞쪽 부분으로 고관절 내전과 외회전을 보조합니다.',
    labelPriority: 68,
  },
  'deep femoral vein': {
    nameKo: '심부대퇴정맥',
    compartment: '대퇴 심부 혈관',
    summaryKo: '심부대퇴동맥과 동행하여 대퇴 심부 근육의 혈액을 대퇴정맥으로 배액합니다.',
    labelPriority: 80,
  },
  'lateral femoral cutaneous nerve': {
    nameKo: '외측대퇴피부신경',
    compartment: '대퇴 가쪽 피하신경',
    summaryKo: 'ASIS 안쪽 아래를 지나 허벅지 가쪽 피부 감각을 담당합니다.',
    labelPriority: 74,
  },
  'posterior femoral cutaneous nerve': {
    nameKo: '후대퇴피부신경',
    compartment: '대퇴 뒤구획 피하신경',
    summaryKo: '이상근 아래로 나와 둔부 하부와 허벅지 뒤쪽 피부 감각을 지배합니다.',
    labelPriority: 72,
  },
  'anterior cutaneous branches of femoral nerve': {
    nameKo: '대퇴신경 앞피부가지',
    compartment: '대퇴 전면 피하신경',
    summaryKo: '대퇴 앞안쪽 피부 감각을 전달하는 대퇴신경의 피하 분지입니다.',
    labelPriority: 64,
  },
  'anterior branch of obturator nerve': {
    nameKo: '폐쇄신경 앞가지',
    compartment: '대퇴 안쪽구획',
    summaryKo: '단내전근 앞쪽으로 내려와 장내전근·박근 등을 지배합니다.',
    labelPriority: 72,
  },
  'posterior branch of obturator nerve': {
    nameKo: '폐쇄신경 뒤가지',
    compartment: '대퇴 안쪽구획 (심층)',
    summaryKo: '단내전근 뒤쪽에서 대내전근과 외폐쇄근을 지배합니다.',
    labelPriority: 70,
  },
  'fascia lata': {
    nameKo: '대퇴근막 (넙다리근막)',
    compartment: '대퇴 근막',
    summaryKo: '대퇴 전체 근육을 단단히 감싸는 깊은 근막 껍질입니다.',
    labelPriority: 84,
  },
  'crural fascia': {
    nameKo: '하퇴근막 (종아리근막)',
    compartment: '하퇴 근막',
    summaryKo: '하퇴의 근육 구획을 감싸며 골간막과 함께 구획압을 유지합니다.',
    labelPriority: 82,
  },
  'medial femoral intermuscular septum': {
    nameKo: '내측 대퇴근육사이막',
    compartment: '대퇴 구획 경계',
    summaryKo: '대퇴 앞구획과 안쪽구획을 나누는 섬유성 근막 격막입니다.',
    labelPriority: 76,
  },
  'lateral femoral intermuscular septum': {
    nameKo: '외측 대퇴근육사이막',
    compartment: '대퇴 구획 경계',
    summaryKo: '외측광근과 대퇴이두근 사이를 가르며 조선에 부착하는 두꺼운 격막입니다.',
    labelPriority: 76,
  },
  'anterior intermuscular septum of leg': {
    nameKo: '하퇴 앞근육사이막',
    compartment: '하퇴 구획 경계',
    summaryKo: '하퇴 앞구획과 가쪽구획을 나누는 근막 격막입니다.',
    labelPriority: 74,
  },
  'posterior intermuscular septum of leg': {
    nameKo: '하퇴 뒤근육사이막',
    compartment: '하퇴 구획 경계',
    summaryKo: '하퇴 가쪽구획과 뒤구획을 나누는 근막 격막입니다.',
    labelPriority: 74,
  },
  'transverse intermuscular septum of leg': {
    nameKo: '하퇴 가로근육사이막',
    compartment: '하퇴 구획 경계',
    summaryKo: '하퇴 뒤구획을 표층(비복근·가자미근)과 심층으로 나눕니다.',
    labelPriority: 74,
  },
  'medial sural cutaneous nerve': {
    nameKo: '내측비복피부신경',
    compartment: '하퇴 뒤구획 피하신경',
    summaryKo: '경골신경에서 분지해 외측 가지와 합류하여 비복신경을 이룹니다.',
    labelPriority: 70,
  },
  'pudendal nerve': {
    nameKo: '음부신경',
    compartment: '골반 / 회음부',
    summaryKo: '천골신경총에서 기원해 알콕관을 지나 회음부의 운동·감각을 지배합니다.',
    labelPriority: 74,
  },
  'descending branch of lateral circumflex femoral artery': {
    nameKo: '외측대퇴회선동맥 내림가지',
    compartment: '대퇴 앞구획 혈관',
    summaryKo: '외측광근과 중간광근 사이를 따라 무릎 방향으로 내려가는 동맥가지입니다.',
    labelPriority: 68,
  },
  'perforating femoral arteries': {
    nameKo: '대퇴관통동맥',
    compartment: '대퇴 심부 혈관',
    summaryKo: '심부대퇴동맥에서 나와 대내전근을 관통해 뒤구획 근육에 혈류를 공급합니다.',
    labelPriority: 68,
  },
  'perforating veins': {
    nameKo: '관통정맥',
    compartment: '대퇴 심부 혈관',
    summaryKo: '대퇴관통동맥과 동행하여 뒤구획 정맥혈을 심부대퇴정맥으로 배액합니다.',
    labelPriority: 64,
  },
  'dorsal interossei muscles of foot': {
    nameKo: '발등뼈사이근',
    compartment: '발등 구획',
    summaryKo: '중족골 사이에서 발가락을 벌리고 발의 앞쪽 아치를 보조합니다.',
    labelPriority: 68,
  },
  'plantar interossei muscles': {
    nameKo: '발바닥뼈사이근',
    compartment: '발바닥 구획',
    summaryKo: '제3~5발가락을 둘째발가락 쪽으로 모으는 심층 내재근입니다.',
    labelPriority: 66,
  },
  'quadratus plantae muscle': {
    nameKo: '발바닥네모근',
    compartment: '발바닥 구획',
    summaryKo: '장지굴근 힘줄의 당김 방향을 직선으로 교정합니다.',
    labelPriority: 68,
  },
  'lumbrical muscles of foot': {
    nameKo: '발벌레근',
    compartment: '발바닥 구획',
    summaryKo: '장지굴근 힘줄에서 일어나 발가락 근위마디 굴곡과 원위 신전을 돕습니다.',
    labelPriority: 62,
  },
  'extensor hallucis brevis': {
    nameKo: '단무지신근 (짧은엄지폄근)',
    compartment: '발등 구획',
    summaryKo: '발등에서 엄지발가락의 신전을 보조합니다.',
    labelPriority: 68,
  },
  'medial head of flexor hallucis brevis': {
    nameKo: '단무지굴근 내측두',
    compartment: '발바닥 안쪽',
    summaryKo: '엄지발가락 첫마디 안쪽 종자골을 거쳐 굴곡을 돕습니다.',
    labelPriority: 64,
  },
  'lateral head of flexor hallucis brevis': {
    nameKo: '단무지굴근 외측두',
    compartment: '발바닥 안쪽',
    summaryKo: '엄지발가락 첫마디 가쪽 종자골에 부착해 추진력을 만듭니다.',
    labelPriority: 64,
  },
  'oblique head of adductor hallucis': {
    nameKo: '무지내전근 사두',
    compartment: '발바닥 심층',
    summaryKo: '엄지발가락을 안쪽에서 둘째발가락 쪽으로 모으며 발바닥 아치를 유지합니다.',
    labelPriority: 66,
  },
  'transverse head of adductor hallucis': {
    nameKo: '무지내전근 횡두',
    compartment: '발바닥 심층',
    summaryKo: '중족지관절을 가로질러 발의 가로 아치를 지탱합니다.',
    labelPriority: 64,
  },
  'tendon of extensor digitorum longus': {
    nameKo: '장지신근 힘줄',
    compartment: '발등 구획',
    summaryKo: '발목 앞을 지나 제2~5발가락 등쪽까지 이어지는 신근 힘줄입니다.',
    labelPriority: 70,
  },

  // === ANKLE & FOOT LIGAMENT COMPLEX (REAL Z-ANATOMY MESHES) ===
  'anterior talofibular ligament': {
    nameKo: '전방거비인대 (ATFL)',
    compartment: '발목 외측측부인대',
    summaryKo: '외측복사뼈 앞면에서 거골목으로 이어지며 발목 염좌 시 가장 흔히 손상되는 인대입니다.',
    labelPriority: 96,
  },
  'calcaneofibular ligament': {
    nameKo: '종비인대 (CFL)',
    compartment: '발목 외측측부인대',
    summaryKo: '외측복사뼈 끝에서 종골 외측면으로 내려가며 비골근 힘줄 깊은 곳을 지납니다.',
    labelPriority: 94,
  },
  'posterior talofibular ligament': {
    nameKo: '후방거비인대 (PTFL)',
    compartment: '발목 외측측부인대',
    summaryKo: '외측복사뼈 오목에서 거골 후외측 결절로 수평 주행하는 가장 강한 외측 인대입니다.',
    labelPriority: 91,
  },
  'anterior tibiofibular ligament': {
    nameKo: '전하경비인대 (AITFL)',
    compartment: '원위경비인대결합',
    summaryKo: '경골과 비골 원위부 앞쪽을 비스듬히 잇는 인대결합(syndesmosis) 핵심 인대입니다.',
    labelPriority: 92,
  },
  'posterior tibiofibular ligament': {
    nameKo: '후하경비인대 (PITFL)',
    compartment: '원위경비인대결합',
    summaryKo: '원위 경비골 뒤쪽을 강하게 결합해 발목 격자(mortise) 안정성을 유지합니다.',
    labelPriority: 91,
  },
  'transverse tibiofibular ligament': {
    nameKo: '가로경비인대 (하부 PITFL)',
    compartment: '원위경비인대결합',
    summaryKo: '후하경비인대 심층에서 비골 오목과 후방 경골 천장을 가로지르는 섬유연골 띠입니다.',
    labelPriority: 84,
  },
  'anterior inferior tibiofibular ligament': {
    nameKo: '전하경비인대 (AITFL)',
    compartment: '원위경비인대결합',
    summaryKo: '경골과 비골 원위부 앞쪽을 비스듬히 잇는 인대결합(syndesmosis) 핵심 인대입니다.',
    labelPriority: 93,
  },
  'posterior inferior tibiofibular ligament': {
    nameKo: '후하경비인대 (PITFL)',
    compartment: '원위경비인대결합',
    summaryKo: '원위 경비골 뒤쪽을 강하게 결합해 발목 격자(mortise) 안정성을 유지합니다.',
    labelPriority: 91,
  },
  'posterior tibiotalar ligament': {
    nameKo: '후경거인대 (심부 삼각인대)',
    compartment: '발목 내측측부인대',
    summaryKo: '내측복사뼈와 거골 내측면을 잇는 가장 강한 심부 삼각인대 성분입니다.',
    labelPriority: 90,
  },
  'tibiocalcaneal ligament': {
    nameKo: '경종인대 (표층 삼각인대)',
    compartment: '발목 내측측부인대',
    summaryKo: '내측복사뼈에서 종골 재거돌기로 내려가는 표층 삼각인대의 핵심 수직 다발입니다.',
    labelPriority: 89,
  },
  'tibionavicular ligament': {
    nameKo: '경주상인대 (표층 삼각인대)',
    compartment: '발목 내측측부인대',
    summaryKo: '내측복사뼈 전방에서 주상골과 스프링인대로 퍼지는 표층 삼각인대 성분입니다.',
    labelPriority: 87,
  },
  'deep deltoid ligament': {
    nameKo: '심부 삼각인대 (경거인대)',
    compartment: '발목 내측측부인대',
    summaryKo: '내측복사뼈에서 거골 내측면으로 짧고 두껍게 붙어 거골의 외측 전위를 막습니다.',
    labelPriority: 96,
  },
  'superficial deltoid ligament': {
    nameKo: '표층 삼각인대 (경종·경주인대)',
    compartment: '발목 내측측부인대',
    summaryKo: '내측복사뼈에서 재거돌기·주상골·스프링인대까지 부채꼴로 퍼지는 내측 지지 인대입니다.',
    labelPriority: 94,
  },
  'talocalcaneal interosseous ligament': {
    nameKo: '거종골간인대 (ITCL)',
    compartment: '거골하관절 / 족근동',
    summaryKo: '족근동(sinus tarsi) 내부에서 거골과 종골을 강하게 결속하는 핵심 심부 인대입니다.',
    labelPriority: 90,
  },
  'interosseous talocalcaneal ligament': {
    nameKo: '거종골간인대 (족근동)',
    compartment: '거골하관절 / 족근동',
    summaryKo: '족근동(sinus tarsi) 내부에서 거골과 종골을 강하게 결속하는 핵심 심부 인대입니다.',
    labelPriority: 90,
  },
  'anterior talocalcaneal ligament': {
    nameKo: '전방거종인대',
    compartment: '거골하관절 / 족근동',
    summaryKo: '족근동 외측에서 거골 경부와 종골 상면을 보강하는 인대입니다.',
    labelPriority: 76,
  },
  'posterior talocalcaneal ligament': {
    nameKo: '후방거종인대',
    compartment: '거골하관절 인대',
    summaryKo: '거골 후돌기와 종골 상면을 잇는 후방 보강 인대입니다.',
    labelPriority: 74,
  },
  'medial talocalcaneal ligament': {
    nameKo: '내측거종인대',
    compartment: '거골하관절 인대',
    summaryKo: '거골 내측결절과 재거돌기를 연결하는 인대입니다.',
    labelPriority: 74,
  },
  'lateral talocalcaneal ligament': {
    nameKo: '외측거종인대',
    compartment: '거골하관절 인대',
    summaryKo: '거골 외측돌기와 종골 외측면을 짧게 연결하는 인대입니다.',
    labelPriority: 76,
  },
  'plantar calcaneonavicular ligament': {
    nameKo: '스프링인대 (족저종주인대)',
    compartment: '발목 내측 아치 인대',
    summaryKo: '종골 재거돌기와 주상골을 이어 거골두를 아래에서 받치며 내측 아치를 유지합니다.',
    labelPriority: 89,
  },
  'calcaneonavicular ligament': {
    nameKo: '종주상인대 (이분인대 내측)',
    compartment: '중족근관절 인대',
    summaryKo: '종골과 주상골을 잇는 배측 이분인대(bifurcate ligament) 성분입니다.',
    labelPriority: 78,
  },
  'calcaneocuboid ligament': {
    nameKo: '종입방인대 (이분인대 외측)',
    compartment: '중족근관절 인대',
    summaryKo: '종골과 입방골을 잇는 이분인대 성분으로 쇼파르 관절을 안정화합니다.',
    labelPriority: 76,
  },
  'dorsal calcaneocuboid ligament': {
    nameKo: '배측 종입방인대',
    compartment: '중족근관절 인대',
    summaryKo: '종골 전방과 입방골 등쪽을 연결합니다.',
    labelPriority: 72,
  },
  'long plantar ligament': {
    nameKo: '장족저인대',
    compartment: '발바닥 아치 인대',
    summaryKo: '종골 저면에서 입방골·제2~5중족골 기저부로 길게 뻗어 외측 종아치를 지지합니다.',
    labelPriority: 84,
  },
  'plantar calcaneocuboid ligament': {
    nameKo: '단족저인대 (족저종입방인대)',
    compartment: '발바닥 아치 인대',
    summaryKo: '장족저인대 깊은 곳에서 종골과 입방골을 단단히 결속합니다.',
    labelPriority: 80,
  },
  'talonavicular ligament': {
    nameKo: '거주상인대',
    compartment: '중족근관절 인대',
    summaryKo: '거골두 등쪽과 주상골을 연결하는 넓은 섬유 띠입니다.',
    labelPriority: 78,
  },
  'dorsal tarsometatarsal ligaments': {
    nameKo: '배측 족근중족인대 (Lisfranc)',
    compartment: '리스프랑 관절 인대',
    summaryKo: '설상골/입방골과 중족골 기저부 등쪽을 결합합니다.',
    labelPriority: 76,
  },
  'plantar tarsometatarsal ligaments': {
    nameKo: '족저 족근중족인대 (Lisfranc)',
    compartment: '리스프랑 관절 인대',
    summaryKo: '리스프랑 관절의 발바닥 안정성을 유지합니다.',
    labelPriority: 78,
  },
  'cuneometatarsal interosseous ligaments': {
    nameKo: '설상중족골간인대 (Lisfranc)',
    compartment: '리스프랑 관절 인대',
    summaryKo: '내측설상골과 제2중족골 기저부를 잇는 핵심 리스프랑 인대군입니다.',
    labelPriority: 84,
  },
  'dorsal metatarsal ligaments': {
    nameKo: '배측 중족인대',
    compartment: '중족부 인대',
    summaryKo: '인접 중족골 기저부 등쪽을 가로로 잇습니다.',
    labelPriority: 68,
  },
  'plantar metatarsal ligaments': {
    nameKo: '족저 중족인대',
    compartment: '중족부 인대',
    summaryKo: '인접 중족골 기저부 발바닥쪽을 잇습니다.',
    labelPriority: 68,
  },
  'metatarsal interosseous ligaments': {
    nameKo: '중족골간인대',
    compartment: '중족부 인대',
    summaryKo: '중족골 기저부 사이를 강하게 고정합니다.',
    labelPriority: 70,
  },
  'deep transverse metatarsal ligament': {
    nameKo: '심부 횡중족인대',
    compartment: '전족부 인대',
    summaryKo: '제1~5중족골두의 족저판을 가로로 연결해 전족부 횡아치를 유지합니다.',
    labelPriority: 76,
  },
  'dorsal cuneonavicular ligaments': {
    nameKo: '배측 설상주상인대',
    compartment: '중족부 인대',
    summaryKo: '주상골과 세 설상골의 등쪽을 결합합니다.',
    labelPriority: 68,
  },
  'plantar cuneonavicular ligaments': {
    nameKo: '족저 설상주상인대',
    compartment: '중족부 인대',
    summaryKo: '주상골과 세 설상골의 발바닥쪽을 결합합니다.',
    labelPriority: 68,
  },
  'dorsal intercuneiform ligaments': {
    nameKo: '배측 설상골간인대',
    compartment: '중족부 인대',
    summaryKo: '내측·중간·외측 설상골 등쪽을 연결합니다.',
    labelPriority: 66,
  },
  'plantar intercuneiform ligaments': {
    nameKo: '족저 설상골간인대',
    compartment: '중족부 인대',
    summaryKo: '설상골들의 발바닥쪽을 연결합니다.',
    labelPriority: 66,
  },
  'intercuneiform interosseous ligaments': {
    nameKo: '설상골간 골간인대',
    compartment: '중족부 인대',
    summaryKo: '설상골 마주보는 면 사이를 강하게 결합합니다.',
    labelPriority: 68,
  },
  'dorsal cuneocuboid ligament': {
    nameKo: '배측 설상입방인대',
    compartment: '중족부 인대',
    summaryKo: '외측설상골과 입방골 등쪽을 잇습니다.',
    labelPriority: 66,
  },
  'plantar cuneocuboid ligament': {
    nameKo: '족저 설상입방인대',
    compartment: '중족부 인대',
    summaryKo: '외측설상골과 입방골 발바닥쪽을 잇습니다.',
    labelPriority: 66,
  },
  'cuneocuboid interosseous ligament': {
    nameKo: '설상입방 골간인대',
    compartment: '중족부 인대',
    summaryKo: '외측설상골과 입방골 사이를 결합합니다.',
    labelPriority: 68,
  },
  'dorsal cuboideonavicular ligament': {
    nameKo: '배측 입방주상인대',
    compartment: '중족부 인대',
    summaryKo: '입방골과 주상골 등쪽을 잇습니다.',
    labelPriority: 66,
  },
  'plantar cuboideonavicular ligament': {
    nameKo: '족저 입방주상인대',
    compartment: '중족부 인대',
    summaryKo: '입방골과 주상골 발바닥쪽을 잇습니다.',
    labelPriority: 66,
  },
  'collateral metatarsophalangeal ligaments': {
    nameKo: '중족지절관절 측부인대',
    compartment: '전족부 인대',
    summaryKo: 'MTP 관절의 양 측면을 안정화합니다.',
    labelPriority: 66,
  },
  'plantar metatarsophalangeal ligaments': {
    nameKo: '중족지절관절 족저판',
    compartment: '전족부 인대',
    summaryKo: 'MTP 관절 바닥의 두꺼운 섬유연골 판(plantar plate)입니다.',
    labelPriority: 74,
  },
  'articular capsules of metatarsophalangeal joints': {
    nameKo: '중족지절관절 관절낭',
    compartment: '전족부 관절낭',
    summaryKo: '발가락 MTP 관절을 둘러싸는 관절주머니입니다.',
    labelPriority: 62,
  },
  'collateral interphalangeal ligaments of foot': {
    nameKo: '발가락 지절관절 측부인대',
    compartment: '전족부 인대',
    summaryKo: '발가락 PIP/DIP 관절의 측면을 지지합니다.',
    labelPriority: 60,
  },
  'plantar interphalangeal ligaments': {
    nameKo: '발가락 지절관절 족저판',
    compartment: '전족부 인대',
    summaryKo: '발가락 지절관절 발바닥쪽의 섬유연골 판입니다.',
    labelPriority: 62,
  },
  'articular capsules of proximal interphalangeal joints of foot': {
    nameKo: '근위지절관절 관절낭',
    compartment: '전족부 관절낭',
    summaryKo: '발가락 PIP 관절주머니입니다.',
    labelPriority: 58,
  },
  'articular capsules of distal interphalangeal joints of foot': {
    nameKo: '원위지절관절 관절낭',
    compartment: '전족부 관절낭',
    summaryKo: '발가락 DIP 관절주머니입니다.',
    labelPriority: 58,
  },
  'articular capsule of interphalangeal joint of great toe': {
    nameKo: '엄지발가락 지절관절 관절낭',
    compartment: '전족부 관절낭',
    summaryKo: '엄지발가락 IP 관절주머니입니다.',
    labelPriority: 60,
  },
  'intersesamoid ligament': {
    nameKo: '종자골간인대',
    compartment: '전족부 인대',
    summaryKo: '제1중족골두 아래 내·외측 종자골을 잇는 강한 띠입니다.',
    labelPriority: 72,
  },
  'tendon sheaths of toes': {
    nameKo: '발가락 힘줄집',
    compartment: '전족부 힘줄집',
    summaryKo: '발가락 굴근 힘줄을 감싸는 섬유성·활막성 힘줄집입니다.',
    labelPriority: 64,
  },

  // === ANKLE RETINACULA & TENDON SHEATHS ===
  'superior extensor retinaculum of ankle': {
    nameKo: '상신근지지띠 (위폄근지지띠)',
    compartment: '발목 전면 지지띠',
    summaryKo: '원위 경골과 비골 앞쪽에서 신근 힘줄들이 들뜨지 않도록 감싸는 가로 띠입니다.',
    labelPriority: 82,
  },
  'inferior extensor retinaculum of ankle': {
    nameKo: '하신근지지띠 (아래폄근지지띠)',
    compartment: '발목 전면 지지띠',
    summaryKo: 'Y자 모양으로 발목 앞쪽의 전경골근·장무지신근·장지신근 힘줄을 고정합니다.',
    labelPriority: 82,
  },
  'superior fibular retinaculum': {
    nameKo: '상비골근지지띠',
    compartment: '발목 외측 지지띠',
    summaryKo: '외측복사뼈 뒤쪽에서 장·단비골근 힘줄의 아탈구를 막아주는 섬유 띠입니다.',
    labelPriority: 80,
  },
  'inferior fibular retinaculum': {
    nameKo: '하비골근지지띠',
    compartment: '발목 외측 지지띠',
    summaryKo: '종골 가쪽면에서 장·단비골근 힘줄을 각각 나누어 고정합니다.',
    labelPriority: 76,
  },
  'flexor retinaculum of ankle': {
    nameKo: '굴근지지띠 (족근관 지붕)',
    compartment: '족근관 (내측 발목)',
    summaryKo: '내측복사뼈와 종골 사이에서 족근관의 지붕을 이루며 후경골건·경골신경혈관을 덮습니다.',
    labelPriority: 86,
  },
  'tendon sheath of tibialis anterior': {
    nameKo: '전경골근 힘줄집',
    compartment: '발목 전면 힘줄집',
    summaryKo: '발목 앞가장 안쪽 전경골근 힘줄을 감싸는 활막성 힘줄집입니다.',
    labelPriority: 70,
  },
  'tendon sheath of extensor hallucis longus': {
    nameKo: '장무지신근 힘줄집',
    compartment: '발목 전면 힘줄집',
    summaryKo: '장무지신근 힘줄이 신근지지띠 아래를 부드럽게 통과하게 합니다.',
    labelPriority: 66,
  },
  'tendon sheath of extensor digitorum longus': {
    nameKo: '장지신근 힘줄집',
    compartment: '발목 전면 힘줄집',
    summaryKo: '장지신근과 제3비골근 힘줄을 함께 감싸는 전면 활막집입니다.',
    labelPriority: 66,
  },
  'tendon sheath of tibialis posterior muscle': {
    nameKo: '후경골근 힘줄집',
    compartment: '족근관 힘줄집',
    summaryKo: '내측복사뼈 바로 뒤를 도는 후경골근 힘줄을 감싸며 건초염 호발 부위입니다.',
    labelPriority: 74,
  },
  'tendon sheath of flexor digitorum longus': {
    nameKo: '장지굴근 힘줄집',
    compartment: '족근관 힘줄집',
    summaryKo: '후경골근 뒤쪽에서 족근관을 지나는 장지굴근 힘줄집입니다.',
    labelPriority: 70,
  },
  'tendon sheath of flexor hallucis longus': {
    nameKo: '장무지굴근 힘줄집',
    compartment: '족근관 힘줄집',
    summaryKo: '거골 후돌기 고랑을 지나는 장무지굴근 힘줄집으로 거퇴관절과 교통할 수 있습니다.',
    labelPriority: 72,
  },
  'common tendon sheath of fibularis muscles': {
    nameKo: '비골근 공동힘줄집',
    compartment: '발목 외측 힘줄집',
    summaryKo: '외측복사뼈 뒤에서 장·단비골근 힘줄을 공통으로 감싸는 활막집입니다.',
    labelPriority: 72,
  },
  'plantar tendon sheath of fibularis longus muscle': {
    nameKo: '장비골근 발바닥 힘줄집',
    compartment: '발바닥 힘줄집',
    summaryKo: '입방골 고랑 아래에서 발바닥을 가로지르는 장비골근 힘줄집입니다.',
    labelPriority: 66,
  },

  // === FOOT BONES, MUSCLES, VESSELS & DORSAL CUTANEOUS NERVES ===
  'sesamoid bones of foot': {
    nameKo: '발 종자골',
    compartment: '전족부 골격',
    summaryKo: '제1중족골두 아래 단무지굴근 힘줄 속에 자리하는 한 쌍의 작은 뼈입니다.',
    labelPriority: 72,
  },
  'abductor digiti minimi of foot': {
    nameKo: '소지외전근 (새끼벌림근)',
    compartment: '발바닥 가쪽',
    summaryKo: '발바닥 가쪽 가장자리를 이루며 새끼발가락을 벌리고 굽힙니다.',
    labelPriority: 72,
  },
  'flexor digiti minimi of foot': {
    nameKo: '단소지굴근 (짧은새끼굽힘근)',
    compartment: '발바닥 가쪽',
    summaryKo: '제5중족골 기저부에서 시작해 새끼발가락 근위마디를 굽힙니다.',
    labelPriority: 66,
  },
  'opponens digiti minimi muscle of foot': {
    nameKo: '새끼맞섬근',
    compartment: '발바닥 가쪽',
    summaryKo: '단소지굴근 깊은 곳에서 제5중족골을 안쪽 아래로 당깁니다.',
    labelPriority: 60,
  },
  'arcuate artery': {
    nameKo: '궁상동맥 (활꼴동맥)',
    compartment: '발등 혈관',
    summaryKo: '족배동맥에서 가쪽으로 활처럼 뻗어 발등중족동맥들을 분지합니다.',
    labelPriority: 68,
  },
  'lateral tarsal artery': {
    nameKo: '외측족근동맥',
    compartment: '발등 혈관',
    summaryKo: '족배동맥에서 가쪽으로 갈라져 단지신근과 발목 외측 뼈에 혈류를 공급합니다.',
    labelPriority: 68,
  },
  'deep plantar artery': {
    nameKo: '심부족저동맥',
    compartment: '발바닥 혈관',
    summaryKo: '제1·2중족골 사이를 관통해 발바닥 족저동맥활과 연결됩니다.',
    labelPriority: 66,
  },
  'plantar arch': {
    nameKo: '족저동맥활',
    compartment: '발바닥 혈관',
    summaryKo: '외측족저동맥과 심부족저동맥이 연결되어 발가락으로 가는 동맥을 냅니다.',
    labelPriority: 70,
  },
  'plantar venous arch': {
    nameKo: '족저정맥활',
    compartment: '발바닥 혈관',
    summaryKo: '발바닥 심부 정맥혈을 모아 외측·내측족저정맥으로 배액합니다.',
    labelPriority: 64,
  },
  'dorsal venous arch of foot': {
    nameKo: '발등정맥활',
    compartment: '발등 표재정맥',
    summaryKo: '안쪽은 대복재정맥으로, 가쪽은 소복재정맥으로 이어지는 발등 표재정맥망입니다.',
    labelPriority: 72,
  },
  'intercapitular veins of foot': {
    nameKo: '발 허리뼈사이정맥',
    compartment: '전족부 정맥',
    summaryKo: '중족골두 사이를 지나 발바닥 정맥과 발등정맥활을 연결합니다.',
    labelPriority: 54,
  },
  'medial dorsal cutaneous nerve of foot': {
    nameKo: '내측발등피부신경',
    compartment: '발등 피하신경',
    summaryKo: '표재비골신경의 안쪽 분지로 엄지 및 2·3번째 발가락 등쪽 감각을 지배합니다.',
    labelPriority: 72,
  },
  'intermediate dorsal cutaneous nerve of foot': {
    nameKo: '중간발등피부신경',
    compartment: '발등 피하신경',
    summaryKo: '표재비골신경의 가쪽 분지로 3~5번째 발가락 등쪽 피부 감각을 담당합니다.',
    labelPriority: 70,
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
  tendon: '하지 힘줄 (건)',
  muscle: '하지 근육계',
  artery: '하지 동맥계',
  vein: '하지 정맥계',
  nerve: '하지 신경계',
};

const SYSTEM_DEFAULT_SUMMARY: Record<AnatomySystem, string> = {
  skin: '체표 실루엣 및 피하조직 경계입니다.',
  bone: '골반~우측 하지를 지지하는 실제 인체 스캔 골격 구조물입니다.',
  ligament: '관절의 안정성 유지 및 구획 경계를 형성하는 인대·연골·근막입니다.',
  tendon: '근육의 수축력을 뼈로 전달하는 치밀한 교원섬유 힘줄(건) 구조물입니다.',
  muscle: '골반~우측 하지의 운동과 자세 유지를 담당하는 근육입니다.',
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

  const exact =
    EXACT_MAP[key] ??
    EXACT_MAP[`${key} muscle`] ??
    EXACT_MAP[key.replace(/ muscle$/, '')];
  if (exact) {
    const sidePrefix = side === 'l' ? '좌측 ' : '';
    return {
      ...exact,
      nameKo: sidePrefix + exact.nameKo,
      labelPriority: side === 'l' ? Math.max(40, exact.labelPriority - 18) : exact.labelPriority,
    };
  }

  // Automatic rich mapping for real MTJ-split Z-Anatomy tendons ("Tendon of <muscle>")
  if (key.startsWith('tendon of ')) {
    const baseKey = key.replace(/^tendon of /, '').trim();
    const parent =
      EXACT_MAP[baseKey] ??
      EXACT_MAP[`${baseKey} muscle`] ??
      EXACT_MAP[baseKey.replace(/ muscle$/, '')];
    const sidePrefix = side === 'l' ? '좌측 ' : '';
    if (parent) {
      const m = parent.nameKo.match(/^([^(]+?)(?:\s*\(([^)]+)\))?$/);
      const primaryKo = (m ? m[1] : parent.nameKo).trim();
      const altKo = m && m[2] ? m[2].trim() : null;
      const tendonNameKo = altKo ? `${primaryKo} 힘줄 (${altKo} 힘줄)` : `${primaryKo} 힘줄`;
      return {
        nameKo: `${sidePrefix}${tendonNameKo}`,
        compartment: `힘줄 · ${parent.compartment}`,
        summaryKo: `${primaryKo}의 힘줄(건) 부위로 근육의 힘을 뼈 부착부로 전달합니다. (MRI에서 저신호 무신호 띠로 관찰)`,
        labelPriority: side === 'l' ? 45 : Math.min(94, Math.max(76, parent.labelPriority + 2)),
      };
    }
  }

  // Soft substring check for common major names (e.g., "Tibialis anterior muscle (tendon)")
  for (const [k, info] of Object.entries(EXACT_MAP)) {
    const kBase = k.replace(/ muscle$/, '');
    if (key.length > kBase.length && key.includes(kBase) && kBase.length >= 10) {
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
