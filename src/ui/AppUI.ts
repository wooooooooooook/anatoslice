import { COMPARTMENT_META } from '../anatomy/compartments.ts';
import {
  MODULE_META,
  THUMBNAIL_LEVELS,
  applyManifestLandmarks,
  describeModuleLevel,
  formatLevelLabel,
  getModulePresets,
  getModuleROI,
  getSliceCount,
  getSliceRange,
  positionToProgress,
  positionToSliceIndex,
  sliceIndexToPosition,
} from '../anatomy/landmarks.ts';
import { VariationManager } from '../anatomy/VariationManager.ts';
import {
  SYSTEM_META,
  type AnatomyEntry,
  type AnatomySystem,
  type AtlasModule,
  type CTWindow,
  type CompartmentId,
  type ImagingModality,
  type LabelLang,
  type LayerVisibility,
  type MRISequence,
  type ModalitySettings,
  type OverlayStyle,
  type SliceAxis,
  type SliceState,
  type SlicedStructure,
  type Tool2DMode,
  type VariationGroupSpec,
  type VariationOptionSpec,
} from '../anatomy/types.ts';
import { VARIATION_REGION_LABELS, VARIATION_REGION_LABELS_EN } from '../anatomy/variations.ts';
import { computeCrossSection, sliceEntry } from '../slicing/CrossSectionEngine.ts';
import { getModuleAxes, getModulePlaneFrame, projectPointToSlicePosition } from '../slicing/PlaneFrames.ts';
import { CrossSection2D } from '../viewer/CrossSection2D.ts';
import { formatMirroredNameEn, formatMirroredNameKo } from '../viewer/LabelLayout.ts';
import { Scene3D } from '../viewer/Scene3D.ts';
import { renderSliceThumbnail } from '../viewer/SliceThumbnails.ts';
import type { RealMriWorkspace } from '../mri/RealMriWorkspace.ts';

const LAYER_ORDER: AnatomySystem[] = [
  'skin',
  'bone',
  'ligament',
  'tendon',
  'muscle',
  'artery',
  'vein',
  'nerve',
];

const AXIS_LABELS: Record<SliceAxis, string> = {
  axial: '축상',
  sagittal: '시상',
  coronal: '관상',
  oblique_axial: '축상사위',
  oblique_sagittal: '시상사위',
  oblique_coronal: '관상사위',
};

const AXIS_EN: Record<SliceAxis, string> = {
  axial: 'Axial',
  sagittal: 'Sagittal',
  coronal: 'Coronal',
  oblique_axial: 'Obl. Axial',
  oblique_sagittal: 'Obl. Sagittal',
  oblique_coronal: 'Obl. Coronal',
};

const AXIS_EN_COMPACT: Record<SliceAxis, string> = {
  axial: 'Axial',
  sagittal: 'Sagittal',
  coronal: 'Coronal',
  oblique_axial: 'Obl. Ax',
  oblique_sagittal: 'Obl. Sag',
  oblique_coronal: 'Obl. Cor',
};

const AXIS_SHORT: Record<SliceAxis, string> = {
  axial: '축',
  sagittal: '시',
  coronal: '관',
  oblique_axial: '축사',
  oblique_sagittal: '시사',
  oblique_coronal: '관사',
};

const AXIS_SHORT_EN: Record<SliceAxis, string> = {
  axial: 'Ax',
  sagittal: 'Sag',
  coronal: 'Cor',
  oblique_axial: 'O-Ax',
  oblique_sagittal: 'O-Sag',
  oblique_coronal: 'O-Cor',
};

const MODALITY_LABELS: Record<ImagingModality, string> = {
  mri: 'MRI',
  ct: 'CT',
  us: 'US',
  atlas: '도감',
};

const LANG_ORDER: LabelLang[] = ['en', 'both', 'ko'];

const LANG_LABELS: Record<LabelLang, string> = {
  en: 'EN',
  both: 'EN·한',
  ko: '한글',
};

type ToolbarCamPreset = 'anterior' | 'posterior' | 'lateral' | 'medial' | 'reset';

const CAM_LABELS: Record<ToolbarCamPreset, { en: string; ko: string }> = {
  anterior: { en: 'Ant', ko: '앞 A' },
  posterior: { en: 'Post', ko: '뒤 P' },
  lateral: { en: 'Lat', ko: '가쪽 L' },
  medial: { en: 'Med', ko: '안쪽 M' },
  reset: { en: '초기화', ko: '초기화' },
};

const MODULE_ORDER: AtlasModule[] = ['lower_limb', 'hip', 'knee', 'ankle'];

const PRESET_US_ANGLE: Record<string, number> = {
  pelvis: 90,
  hip: 90,
  si_gluteal: 270,
  piriformis: 270,
  femoral_head: 90,
  central_hip: 90,
  femoral_neck: 90,
  subtrochanteric: 270,
  thigh: 90,
  knee: 270,
  suprapatellar: 90,
  patellofemoral: 90,
  meniscus: 0,
  tibial_plateau: 270,
  tibial_tuberosity: 90,
  calf: 270,
  ankle: 0,
  foot: 90,
};

export class AppUI {
  private readonly shell: HTMLElement;
  private readonly vp3d: HTMLElement;
  private readonly panel2d: HTMLElement;
  private readonly scene3D: Scene3D;
  private readonly section2D: CrossSection2D;

  private visibility: LayerVisibility = {
    skin: true,
    bone: true,
    ligament: true,
    tendon: true,
    muscle: true,
    artery: true,
    vein: true,
    nerve: true,
    muscleSuperficial: true,
    muscleDeep: true,
    muscleTranslucent: false,
  };

  private activeModule: AtlasModule = 'lower_limb';
  private mirrored = false;

  private sliceState: SliceState = {
    enabled: true,
    axis: 'axial',
    position: getSliceRange('lower_limb', 'axial').defaultPos,
    flipped: false,
  };

  private modalitySettings: ModalitySettings = {
    modality: 'mri',
    overlayOpacity: 0.42,
    overlayStyle: 'compartment',
    labelLang: 'en',
    hiddenCompartments: [],
    ctWindow: 'soft',
    mriSequence: 't1',
    usAngleDeg: 90,
    usDoppler: false,
  };

  private showLabels2D = true;
  private toolMode2D: Tool2DMode = 'slice';
  private focus2D = false;
  private layersPopoverOpen = false;
  private variationsPopoverOpen = false;
  private varFilterSystem: 'all' | 'active' | Exclude<AnatomySystem, 'skin'> = 'all';
  private thumbGridOpen = false;

  private readonly variationManager = new VariationManager();
  private realMriWorkspace: RealMriWorkspace | null = null;
  private realMriActive = false;

  private hoveredId: string | null = null;
  private selectedId: string | null = null;
  private isolatedId: string | null = null;
  private hiddenIds = new Set<string>();
  private syncRafId = 0;
  private currentAllSlices: SlicedStructure[] = [];

  // DOM refs
  private loadingOverlay: HTMLElement;
  private loadingText: HTMLElement;
  private loadingFill: HTMLElement;

  private layerDock!: HTMLElement;
  private mobileLayerToggleBtn!: HTMLButtonElement;
  private mobileLayersOpen = false;
  private layerBtns = new Map<AnatomySystem, HTMLButtonElement>();
  private layerLabelSpans = new Map<AnatomySystem, HTMLElement>();
  private layerCounts = new Map<AnatomySystem, HTMLElement>();
  private camBtns = new Map<ToolbarCamPreset, HTMLButtonElement>();
  private muscleSubBtns: { sup: HTMLButtonElement; deep: HTMLButtonElement; trans: HTMLButtonElement };
  private restoreAllBtn: HTMLButtonElement;

  private sliceToggleBtn: HTMLButtonElement;
  private flipBtn: HTMLButtonElement;
  private axisTabsEl!: HTMLElement;
  private axisBtns = new Map<SliceAxis, HTMLButtonElement>();
  private sliceSlider: HTMLInputElement;
  private sliceReadout: HTMLElement;
  private presetStrip: HTMLElement;
  private presetBtns = new Map<string, HTMLButtonElement>();

  private moduleBtns3D = new Map<AtlasModule, HTMLButtonElement>();
  private moduleBtns2D = new Map<AtlasModule, HTMLButtonElement>();
  private mirrorBtn3D!: HTMLButtonElement;
  private mirrorBtn2D!: HTMLButtonElement;
  private hdBtn3D!: HTMLButtonElement;
  private hdEnabled = true;
  private lodStatus: 'idle' | 'loading' | 'ready' = 'idle';
  private thumbGridTitle!: HTMLElement;

  // 2D IMAIOS Toolbar & Controls
  private searchInput: HTMLInputElement;
  private searchDropdown: HTMLElement;
  private toolSliceBtn: HTMLButtonElement;
  private toolPanBtn: HTMLButtonElement;
  private layersToggleBtn: HTMLButtonElement;
  private variationsToggleBtn: HTMLButtonElement;
  private variationsToggleBadge: HTMLElement;
  private focusToggleBtn: HTMLButtonElement;

  private activeVarBanner: HTMLElement;
  private activeVarCountText: HTMLElement;
  private activeVarGhostBtn: HTMLButtonElement;
  private activeVarResetBtn: HTMLButtonElement;

  private variationsPopover: HTMLElement;
  private varFilterRow: HTMLElement;
  private varPopGhostBtn: HTMLButtonElement;
  private varPopResetBtn: HTMLButtonElement;
  private varPopList: HTMLElement;

  private modalityBtns = new Map<ImagingModality, HTMLButtonElement>();
  private overlaySlider: HTMLInputElement;
  private overlayReadout: HTMLElement;
  private ctGroup: HTMLElement;
  private ctBtns = new Map<CTWindow, HTMLButtonElement>();
  private mriGroup: HTMLElement;
  private mriBtns = new Map<MRISequence, HTMLButtonElement>();
  private usGroup: HTMLElement;
  private usDopplerBtn: HTMLButtonElement;
  private usAngleSlider: HTMLInputElement;
  private usAngleReadout: HTMLElement;
  private langCycleBtn: HTMLButtonElement;

  // Floating Layers & Overlay Popover
  private layersPopover: HTMLElement;
  private popStyleBtns = new Map<OverlayStyle, HTMLButtonElement>();
  private popLangBtns = new Map<LabelLang, HTMLButtonElement>();
  private popLabelToggleBtn: HTMLButtonElement;
  private popCompGrid: HTMLElement;
  private popShowAllCompsBtn: HTMLButtonElement;

  // Bottom Slice Navigator & Thumbnail Grid
  private thumbToggleBtn: HTMLButtonElement;
  private thumbGridOverlay: HTMLElement;
  private thumbGridBody: HTMLElement;
  private navAxisWrapEl!: HTMLElement;
  private navAxisBtns = new Map<SliceAxis, HTMLButtonElement>();
  private navSlider: HTMLInputElement;
  private navCounter: HTMLElement;
  private navFocusBtn: HTMLButtonElement;

  // Info Card (mounted on app-shell so it stays visible in Focus 2D mode!)
  private infoCard: HTMLElement;
  private infoSwatch: HTMLElement;
  private infoNameKo: HTMLElement;
  private infoNameEn: HTMLElement;
  private infoCompartment: HTMLElement;
  private infoSummary: HTMLElement;
  private infoVarPanel: HTMLElement;
  private infoActions: HTMLElement;
  private isolateBtn: HTMLButtonElement;
  private hideBtn: HTMLButtonElement;
  private clearBtn: HTMLButtonElement;

  constructor(private readonly root: HTMLElement) {
    this.shell = document.createElement('div');
    this.shell.className = 'app-shell';

    this.vp3d = document.createElement('div');
    this.vp3d.className = 'viewport-3d';

    const resizer = document.createElement('div');
    resizer.className = 'split-resizer';
    resizer.title = '드래그하여 3D / 2D 비율 조절';
    this.bindResizer(resizer);

    this.panel2d = document.createElement('aside');
    this.panel2d.className = 'panel-2d';

    this.shell.append(this.vp3d, resizer, this.panel2d);
    this.root.appendChild(this.shell);

    this.scene3D = new Scene3D(this.vp3d, {
      onHover: (id) => this.handleHover(id),
      onSelect: (id) => this.handleSelect(id),
    });

    // Loading overlay
    this.loadingOverlay = document.createElement('div');
    this.loadingOverlay.className = 'loading-overlay';
    this.loadingOverlay.innerHTML = `
      <div class="loading-box glass">
        <div class="loading-spinner"></div>
        <div class="loading-title">실제 인체 스캔 해부학 모델 로딩 중</div>
        <div class="loading-sub" data-ref="text">Z-Anatomy / BodyParts3D 정밀 메쉬 준비...</div>
        <div class="loading-bar"><div class="loading-bar-fill" data-ref="fill"></div></div>
      </div>
    `;
    this.loadingText = this.loadingOverlay.querySelector('[data-ref="text"]')!;
    this.loadingFill = this.loadingOverlay.querySelector('[data-ref="fill"]')!;
    this.shell.appendChild(this.loadingOverlay);

    // Top bar (brand + camera angle chips) inside 3D viewport
    const topBar = document.createElement('div');
    topBar.className = 'top-bar';

    const brand = document.createElement('div');
    brand.className = 'brand-chip glass';
    brand.innerHTML = `<span class="brand-dot"></span><span class="brand-title">AnatoSlice</span><span class="brand-sub">3D + e-Anatomy</span>`;
    topBar.appendChild(brand);

    const modSwitch3D = document.createElement('div');
    modSwitch3D.className = 'module-switcher glass';
    for (const m of MODULE_ORDER) {
      const btn = document.createElement('button');
      btn.className = 'module-tab-btn';
      btn.textContent = MODULE_META[m].labelKo;
      btn.title = MODULE_META[m].tooltip;
      btn.addEventListener('click', () => this.setModule(m));
      modSwitch3D.appendChild(btn);
      this.moduleBtns3D.set(m, btn);
    }
    const mriTab3D = document.createElement('button');
    mriTab3D.className = 'module-tab-btn module-tab-mri';
    mriTab3D.textContent = '실제 MRI';
    mriTab3D.title = '실제 무릎 MRI 스캔 + 3D/2D 세그멘테이션 실험 모듈 (SPL / Kaggle AI)';
    mriTab3D.addEventListener('click', () => void this.openRealMriMode());
    modSwitch3D.appendChild(mriTab3D);
    topBar.appendChild(modSwitch3D);

    this.mirrorBtn3D = document.createElement('button');
    this.mirrorBtn3D.className = 'mirror-toggle-btn glass';
    this.mirrorBtn3D.textContent = '⇄ 우측';
    this.mirrorBtn3D.title = '좌우 반전 (우측 ↔ 좌측 하지 전환, M)';
    this.mirrorBtn3D.addEventListener('click', () => this.toggleMirror());
    topBar.appendChild(this.mirrorBtn3D);

    this.hdBtn3D = document.createElement('button');
    this.hdBtn3D.className = 'mirror-toggle-btn hd-toggle-btn glass active';
    this.hdBtn3D.textContent = 'HD';
    this.hdBtn3D.title = '고해상도 모드 (관절 Loop Subdivision HD LOD + GTAO + 3D IBL)';
    this.hdBtn3D.addEventListener('click', () => this.toggleHdQuality());
    topBar.appendChild(this.hdBtn3D);

    const camChips = document.createElement('div');
    camChips.className = 'cam-chips glass';
    const cams: ToolbarCamPreset[] = ['anterior', 'posterior', 'lateral', 'medial', 'reset'];
    for (const id of cams) {
      const btn = document.createElement('button');
      btn.className = 'chip-btn';
      btn.textContent = CAM_LABELS[id].en;
      btn.addEventListener('click', () => this.scene3D.setCameraPreset(id));
      camChips.appendChild(btn);
      this.camBtns.set(id, btn);
    }
    topBar.appendChild(camChips);

    this.mobileLayerToggleBtn = document.createElement('button');
    this.mobileLayerToggleBtn.className = 'mobile-layer-toggle glass';
    this.mobileLayerToggleBtn.textContent = '레이어';
    this.mobileLayerToggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.mobileLayersOpen = !this.mobileLayersOpen;
      this.syncMobileLayers();
    });
    topBar.appendChild(this.mobileLayerToggleBtn);

    this.vp3d.appendChild(topBar);

    // Floating Active Normal Variation Status Banner inside 3D viewport
    this.activeVarBanner = document.createElement('div');
    this.activeVarBanner.className = 'active-var-banner glass hidden';
    this.activeVarBanner.addEventListener('click', (e) => e.stopPropagation());
    this.activeVarCountText = document.createElement('span');
    this.activeVarCountText.className = 'active-var-text';
    this.activeVarGhostBtn = document.createElement('button');
    this.activeVarGhostBtn.className = 'var-banner-btn';
    this.activeVarGhostBtn.textContent = '표준 윤곽';
    this.activeVarGhostBtn.title = '표준 해부학 비교 윤곽(Ghost) 표시 토글';
    this.activeVarGhostBtn.addEventListener('click', () => {
      this.variationManager.setGhostEnabled(!this.variationManager.ghostEnabled);
      this.scheduleSync();
    });
    this.activeVarResetBtn = document.createElement('button');
    this.activeVarResetBtn.className = 'var-banner-btn danger';
    this.activeVarResetBtn.textContent = '표준 복원';
    this.activeVarResetBtn.title = '모든 정상 변이 해제 및 표준 해부학으로 복원';
    this.activeVarResetBtn.addEventListener('click', () => {
      this.variationManager.clearAll();
      this.scheduleSync();
    });
    this.activeVarBanner.append(this.activeVarCountText, this.activeVarGhostBtn, this.activeVarResetBtn);
    this.vp3d.appendChild(this.activeVarBanner);

    // Left Layer Pill Stack inside 3D viewport
    const layerDock = document.createElement('div');
    layerDock.className = 'layer-dock glass';
    layerDock.addEventListener('click', (e) => e.stopPropagation());
    this.layerDock = layerDock;

    let muscleSubContainer: HTMLElement | null = null;
    for (const sys of LAYER_ORDER) {
      const meta = SYSTEM_META[sys];
      const btn = document.createElement('button');
      btn.className = 'layer-pill';
      btn.innerHTML = `
        <span class="layer-pill-left">
          <span class="swatch" style="background:${meta.accent}"></span>
          <span data-label="${sys}">${meta.labelEn}</span>
        </span>
        <span class="layer-count" data-count="${sys}">-</span>
      `;
      btn.addEventListener('click', () => {
        this.visibility[sys] = !this.visibility[sys];
        this.scheduleSync();
      });
      layerDock.appendChild(btn);
      this.layerBtns.set(sys, btn);
      this.layerLabelSpans.set(sys, btn.querySelector(`[data-label="${sys}"]`)!);
      this.layerCounts.set(sys, btn.querySelector(`[data-count="${sys}"]`)!);

      if (sys === 'muscle') {
        muscleSubContainer = document.createElement('div');
        muscleSubContainer.className = 'muscle-subtoggles';
        layerDock.appendChild(muscleSubContainer);
      }
    }

    const supBtn = this.makeMiniBtn('표층', () => {
      this.visibility.muscleSuperficial = !this.visibility.muscleSuperficial;
      this.scheduleSync();
    });
    const deepBtn = this.makeMiniBtn('심층', () => {
      this.visibility.muscleDeep = !this.visibility.muscleDeep;
      this.scheduleSync();
    });
    const transBtn = this.makeMiniBtn('투명', () => {
      this.visibility.muscleTranslucent = !this.visibility.muscleTranslucent;
      this.scheduleSync();
    });
    muscleSubContainer!.append(supBtn, deepBtn, transBtn);
    this.muscleSubBtns = { sup: supBtn, deep: deepBtn, trans: transBtn };

    this.restoreAllBtn = document.createElement('button');
    this.restoreAllBtn.className = 'restore-all-btn';
    this.restoreAllBtn.textContent = '모두 표시';
    this.restoreAllBtn.style.display = 'none';
    this.restoreAllBtn.addEventListener('click', () => {
      this.isolatedId = null;
      this.hiddenIds.clear();
      this.scheduleSync();
    });
    layerDock.appendChild(this.restoreAllBtn);
    this.vp3d.appendChild(layerDock);

    // Subtle attribution badge
    const attrBadge = document.createElement('div');
    attrBadge.className = 'attribution-badge';
    attrBadge.textContent = '3D: Z-Anatomy / BodyParts3D (CC BY-SA 4.0)';
    this.vp3d.appendChild(attrBadge);

    // Bottom Slice Control Dock (3D viewport)
    const sliceDock = document.createElement('div');
    sliceDock.className = 'slice-dock glass';

    const row1 = document.createElement('div');
    row1.className = 'slice-row';

    const leftControls = document.createElement('div');
    leftControls.className = 'slice-group';

    this.sliceToggleBtn = document.createElement('button');
    this.sliceToggleBtn.className = 'chip-btn active';
    this.sliceToggleBtn.textContent = '단면 ON';
    this.sliceToggleBtn.addEventListener('click', () => {
      this.sliceState.enabled = !this.sliceState.enabled;
      this.scheduleSync();
    });

    this.flipBtn = document.createElement('button');
    this.flipBtn.className = 'chip-btn';
    this.flipBtn.textContent = '방향 반전';
    this.flipBtn.addEventListener('click', () => {
      this.sliceState.flipped = !this.sliceState.flipped;
      this.scheduleSync();
    });

    const axisTabs = document.createElement('div');
    axisTabs.className = 'axis-tabs';
    this.axisTabsEl = axisTabs;

    leftControls.append(this.sliceToggleBtn, this.flipBtn, axisTabs);

    this.sliceReadout = document.createElement('div');
    this.sliceReadout.className = 'slice-readout';

    row1.append(leftControls, this.sliceReadout);

    const sliderWrap = document.createElement('div');
    sliderWrap.className = 'slice-slider-wrap';
    this.sliceSlider = document.createElement('input');
    this.sliceSlider.type = 'range';
    this.sliceSlider.className = 'slice-slider';
    this.sliceSlider.addEventListener('input', () => {
      this.section2D.stopInertia();
      this.sliceState.position = Number(this.sliceSlider.value);
      this.sliceState.enabled = true;
      this.scheduleSync();
    });
    sliderWrap.appendChild(this.sliceSlider);

    this.presetStrip = document.createElement('div');
    this.presetStrip.className = 'preset-strip';
    this.rebuildPresetButtons();

    sliceDock.append(row1, sliderWrap, this.presetStrip);
    this.vp3d.appendChild(sliceDock);

    // ==================== 2D IMAIOS e-Anatomy Panel ====================
    // 1. Top Toolbar: Module Switcher | Search | Tool Segmented Group | Focus 2D
    const toolbar = document.createElement('div');
    toolbar.className = 'imios-toolbar';

    const modSwitch2D = document.createElement('div');
    modSwitch2D.className = 'module-switcher compact';
    for (const m of MODULE_ORDER) {
      const btn = document.createElement('button');
      btn.className = 'module-tab-btn';
      btn.textContent = MODULE_META[m].shortLabelKo;
      btn.title = MODULE_META[m].tooltip;
      btn.addEventListener('click', () => this.setModule(m));
      modSwitch2D.appendChild(btn);
      this.moduleBtns2D.set(m, btn);
    }
    const mriTab2D = document.createElement('button');
    mriTab2D.className = 'module-tab-btn module-tab-mri';
    mriTab2D.textContent = 'MRI실제';
    mriTab2D.title = '실제 무릎 MRI 스캔 + 세그멘테이션 실험 모듈';
    mriTab2D.addEventListener('click', () => void this.openRealMriMode());
    modSwitch2D.appendChild(mriTab2D);

    const searchBox = document.createElement('div');
    searchBox.className = 'search-box';
    searchBox.innerHTML = `<svg class="search-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="9" r="5.5"/><path d="m13.5 13.5 3.5 3.5" stroke-linecap="round"/></svg>`;
    this.searchInput = document.createElement('input');
    this.searchInput.type = 'search';
    this.searchInput.className = 'search-input';
    this.searchInput.placeholder = '해부 구조물 검색 (Femur, ACL 등)... (/)';
    this.searchInput.addEventListener('input', () => this.renderSearchResults());
    this.searchInput.addEventListener('focus', () => this.renderSearchResults());

    this.searchDropdown = document.createElement('div');
    this.searchDropdown.className = 'search-dropdown hidden';
    searchBox.append(this.searchInput, this.searchDropdown);

    const toolGroup = document.createElement('div');
    toolGroup.className = 'imios-tool-group';

    this.layersToggleBtn = document.createElement('button');
    this.layersToggleBtn.className = 'imios-icon-btn';
    this.layersToggleBtn.title = '레이어 · 구획 오버레이 · 라벨 설정';
    this.layersToggleBtn.innerHTML = `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M10 3 2.5 7 10 11l7.5-4L10 3Z"/><path d="M2.5 10.5 10 14.5l7.5-4"/><path d="M2.5 14 10 18l7.5-4"/></svg><span>레이어</span>`;
    this.layersToggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.layersPopoverOpen = !this.layersPopoverOpen;
      if (this.layersPopoverOpen) {
        this.variationsPopoverOpen = false;
      }
      this.syncPopovers();
    });

    this.toolSliceBtn = document.createElement('button');
    this.toolSliceBtn.className = 'imios-icon-btn active';
    this.toolSliceBtn.title = '스택 모드 (휠/드래그로 슬라이스 이동)';
    this.toolSliceBtn.innerHTML = `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M10 3v14M7 6l3-3 3 3M7 14l3 3 3-3"/></svg><span>스택</span>`;
    this.toolSliceBtn.addEventListener('click', () => {
      this.toolMode2D = 'slice';
      this.syncToolMode();
    });

    this.toolPanBtn = document.createElement('button');
    this.toolPanBtn.className = 'imios-icon-btn';
    this.toolPanBtn.title = '이동·확대 모드 (드래그 이동, 휠 확대)';
    this.toolPanBtn.innerHTML = `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M10 2.5v15M2.5 10h15M8 4.5 10 2.5l2 2M8 15.5l2 2 2-2M4.5 8 2.5 10l2 2M15.5 8l2 2-2 2"/></svg><span>이동</span>`;
    this.toolPanBtn.addEventListener('click', () => {
      this.toolMode2D = 'pan';
      this.syncToolMode();
    });

    this.variationsToggleBtn = document.createElement('button');
    this.variationsToggleBtn.className = 'imios-icon-btn var-toolbar-btn';
    this.variationsToggleBtn.title = '정상 변이 도감 (Normal Variations)';
    this.variationsToggleBtn.innerHTML = `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M5 16V9a4 4 0 0 1 4-4h1"/><path d="M10 16v-5a4 4 0 0 1 4-4h1"/><path d="M13 3l2.5 2L13 7"/></svg><span>변이</span><em class="var-count-pill hidden" data-ref="badge">0</em>`;
    this.variationsToggleBadge = this.variationsToggleBtn.querySelector('[data-ref="badge"]')!;
    this.variationsToggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.variationsPopoverOpen = !this.variationsPopoverOpen;
      if (this.variationsPopoverOpen) {
        this.layersPopoverOpen = false;
        this.thumbGridOpen = false;
      }
      this.syncPopovers();
    });

    toolGroup.append(this.variationsToggleBtn, this.layersToggleBtn, this.toolSliceBtn, this.toolPanBtn);

    this.focusToggleBtn = document.createElement('button');
    this.focusToggleBtn.className = 'imios-focus-btn';
    this.focusToggleBtn.title = 'e-Anatomy 2D 전체화면 전환 (F)';
    this.focusToggleBtn.textContent = 'e-Anatomy';
    this.focusToggleBtn.addEventListener('click', () => this.toggleFocus2D());

    toolbar.append(modSwitch2D, searchBox, toolGroup, this.focusToggleBtn);

    // 2. Sleek Single-Row Modality Quick Strip
    const quickBar = document.createElement('div');
    quickBar.className = 'modality-bar';

    const modTabs = document.createElement('div');
    modTabs.className = 'modality-tabs';
    for (const mod of ['mri', 'ct', 'us', 'atlas'] as ImagingModality[]) {
      const btn = document.createElement('button');
      btn.className = 'chip-btn mod-btn';
      btn.textContent = MODALITY_LABELS[mod];
      btn.addEventListener('click', () => {
        this.modalitySettings.modality = mod;
        this.syncModalityUI();
        this.section2D.setModalitySettings(this.modalitySettings);
        if (this.thumbGridOpen) this.renderThumbnailGrid();
      });
      modTabs.appendChild(btn);
      this.modalityBtns.set(mod, btn);
    }

    this.mriGroup = document.createElement('div');
    this.mriGroup.className = 'mod-options';
    for (const [seq, lbl] of [
      ['t1', 'T1'],
      ['t2fs', 'T2-FS'],
    ] as Array<[MRISequence, string]>) {
      const b = document.createElement('button');
      b.className = 'mini-btn';
      b.textContent = lbl;
      b.addEventListener('click', () => {
        this.modalitySettings.mriSequence = seq;
        this.syncModalityUI();
        this.section2D.setModalitySettings(this.modalitySettings);
        if (this.thumbGridOpen) this.renderThumbnailGrid();
      });
      this.mriGroup.appendChild(b);
      this.mriBtns.set(seq, b);
    }

    this.ctGroup = document.createElement('div');
    this.ctGroup.className = 'mod-options';
    for (const [win, lbl] of [
      ['soft', '연부'],
      ['bone', '뼈창'],
    ] as Array<[CTWindow, string]>) {
      const b = document.createElement('button');
      b.className = 'mini-btn';
      b.textContent = lbl;
      b.addEventListener('click', () => {
        this.modalitySettings.ctWindow = win;
        this.syncModalityUI();
        this.section2D.setModalitySettings(this.modalitySettings);
        if (this.thumbGridOpen) this.renderThumbnailGrid();
      });
      this.ctGroup.appendChild(b);
      this.ctBtns.set(win, b);
    }

    this.usGroup = document.createElement('div');
    this.usGroup.className = 'mod-options us-options';
    this.usDopplerBtn = document.createElement('button');
    this.usDopplerBtn.className = 'mini-btn';
    this.usDopplerBtn.textContent = '도플러';
    this.usDopplerBtn.addEventListener('click', () => {
      this.modalitySettings.usDoppler = !this.modalitySettings.usDoppler;
      this.syncModalityUI();
      this.section2D.setModalitySettings(this.modalitySettings);
    });
    this.usAngleSlider = document.createElement('input');
    this.usAngleSlider.type = 'range';
    this.usAngleSlider.className = 'compact-slider us-slider';
    this.usAngleSlider.min = '0';
    this.usAngleSlider.max = '360';
    this.usAngleSlider.value = String(this.modalitySettings.usAngleDeg);
    this.usAngleReadout = document.createElement('span');
    this.usAngleReadout.className = 'mod-readout';
    this.usAngleReadout.textContent = `${this.modalitySettings.usAngleDeg}°`;
    this.usAngleSlider.addEventListener('input', () => {
      const deg = Number(this.usAngleSlider.value);
      this.modalitySettings.usAngleDeg = deg;
      this.usAngleReadout.textContent = `${deg}°`;
      this.section2D.setModalitySettings(this.modalitySettings);
    });
    this.usGroup.append(this.usDopplerBtn, this.usAngleSlider, this.usAngleReadout);

    const overlayWrap = document.createElement('div');
    overlayWrap.className = 'overlay-control';
    this.overlaySlider = document.createElement('input');
    this.overlaySlider.type = 'range';
    this.overlaySlider.className = 'compact-slider';
    this.overlaySlider.min = '0';
    this.overlaySlider.max = '100';
    this.overlaySlider.title = '구획/해부학 오버레이 투명도';
    this.overlaySlider.value = String(Math.round(this.modalitySettings.overlayOpacity * 100));
    this.overlayReadout = document.createElement('span');
    this.overlayReadout.className = 'mod-readout';
    this.overlayReadout.textContent = `${this.overlaySlider.value}%`;
    this.overlaySlider.addEventListener('input', () => {
      const pct = Number(this.overlaySlider.value);
      this.modalitySettings.overlayOpacity = pct / 100;
      this.overlayReadout.textContent = `${pct}%`;
      this.section2D.setModalitySettings(this.modalitySettings);
    });
    overlayWrap.append(this.overlaySlider, this.overlayReadout);

    this.langCycleBtn = document.createElement('button');
    this.langCycleBtn.className = 'mini-btn lang-btn';
    this.langCycleBtn.title = '해부 용어 전환 (EN / EN·한 / 한글)';
    this.langCycleBtn.addEventListener('click', () => {
      const next = LANG_ORDER[(LANG_ORDER.indexOf(this.modalitySettings.labelLang) + 1) % LANG_ORDER.length];
      this.modalitySettings.labelLang = next;
      this.syncAnatomicalTermUI();
      this.syncModalityUI();
      this.section2D.setModalitySettings(this.modalitySettings);
      this.scheduleSync();
    });

    quickBar.append(modTabs, this.mriGroup, this.ctGroup, this.usGroup, overlayWrap, this.langCycleBtn);

    // 3. Floating Layers & Overlay Popover
    this.layersPopover = document.createElement('div');
    this.layersPopover.className = 'layers-popover hidden';
    this.layersPopover.addEventListener('click', (e) => e.stopPropagation());

    const popStyleSection = document.createElement('div');
    popStyleSection.className = 'pop-section';
    popStyleSection.innerHTML = `<div class="pop-label">오버레이 색상 스타일</div>`;
    const styleRow = document.createElement('div');
    styleRow.className = 'pop-seg-row';
    for (const [st, lbl] of [
      ['compartment', '구획 색상 (IMAIOS)'],
      ['system', '계통 색상'],
    ] as Array<[OverlayStyle, string]>) {
      const b = document.createElement('button');
      b.className = 'mini-btn';
      b.textContent = lbl;
      b.addEventListener('click', () => {
        this.modalitySettings.overlayStyle = st;
        this.syncModalityUI();
        this.section2D.setModalitySettings(this.modalitySettings);
        if (this.thumbGridOpen) this.renderThumbnailGrid();
      });
      styleRow.appendChild(b);
      this.popStyleBtns.set(st, b);
    }
    popStyleSection.appendChild(styleRow);

    const popLabelSection = document.createElement('div');
    popLabelSection.className = 'pop-section';
    const lblHead = document.createElement('div');
    lblHead.className = 'pop-head-row';
    lblHead.innerHTML = `<div class="pop-label">해부 용어 · 라벨</div>`;
    this.popLabelToggleBtn = document.createElement('button');
    this.popLabelToggleBtn.className = 'mini-btn active';
    this.popLabelToggleBtn.textContent = '표시 ON';
    this.popLabelToggleBtn.addEventListener('click', () => {
      this.showLabels2D = !this.showLabels2D;
      this.section2D.setShowLabels(this.showLabels2D);
      this.syncModalityUI();
    });
    lblHead.appendChild(this.popLabelToggleBtn);
    const langRow = document.createElement('div');
    langRow.className = 'pop-seg-row';
    for (const lang of LANG_ORDER) {
      const b = document.createElement('button');
      b.className = 'mini-btn';
      b.textContent = LANG_LABELS[lang];
      b.addEventListener('click', () => {
        this.modalitySettings.labelLang = lang;
        this.syncAnatomicalTermUI();
        this.syncModalityUI();
        this.section2D.setModalitySettings(this.modalitySettings);
        this.scheduleSync();
      });
      langRow.appendChild(b);
      this.popLangBtns.set(lang, b);
    }
    popLabelSection.append(lblHead, langRow);

    const popCompSection = document.createElement('div');
    popCompSection.className = 'pop-section';
    const compHead = document.createElement('div');
    compHead.className = 'pop-head-row';
    compHead.innerHTML = `<div class="pop-label">현재 단면 구획 필터</div>`;
    this.popShowAllCompsBtn = document.createElement('button');
    this.popShowAllCompsBtn.className = 'mini-btn';
    this.popShowAllCompsBtn.textContent = '전체 켜기';
    this.popShowAllCompsBtn.addEventListener('click', () => {
      this.modalitySettings.hiddenCompartments = [];
      this.syncModalityUI();
      this.section2D.setModalitySettings(this.modalitySettings);
    });
    compHead.appendChild(this.popShowAllCompsBtn);
    this.popCompGrid = document.createElement('div');
    this.popCompGrid.className = 'pop-comp-grid';
    popCompSection.append(compHead, this.popCompGrid);

    this.layersPopover.append(popStyleSection, popLabelSection, popCompSection);

    // 3b. Floating Normal Variations Catalog Popover
    this.variationsPopover = document.createElement('div');
    this.variationsPopover.className = 'variations-popover hidden';
    this.variationsPopover.addEventListener('click', (e) => e.stopPropagation());

    const varPopHead = document.createElement('div');
    varPopHead.className = 'var-pop-head';
    varPopHead.innerHTML = `
      <div>
        <div class="var-pop-title">정상 변이 도감</div>
        <div class="var-pop-sub">하지·고관절·무릎·발목 6개 계통 ${this.variationManager.groups.length}종 핵심 변이</div>
      </div>
    `;
    const varHeadBtns = document.createElement('div');
    varHeadBtns.className = 'var-pop-head-btns';
    this.varPopGhostBtn = document.createElement('button');
    this.varPopGhostBtn.className = 'mini-btn active';
    this.varPopGhostBtn.textContent = '표준 윤곽';
    this.varPopGhostBtn.title = '대체/결손된 표준 구조물의 비교 윤곽 표시';
    this.varPopGhostBtn.addEventListener('click', () => {
      this.variationManager.setGhostEnabled(!this.variationManager.ghostEnabled);
      this.scheduleSync();
    });
    this.varPopResetBtn = document.createElement('button');
    this.varPopResetBtn.className = 'mini-btn';
    this.varPopResetBtn.textContent = '모두 표준';
    this.varPopResetBtn.addEventListener('click', () => {
      this.variationManager.clearAll();
      this.scheduleSync();
    });
    varHeadBtns.append(this.varPopGhostBtn, this.varPopResetBtn);
    varPopHead.appendChild(varHeadBtns);

    this.varFilterRow = document.createElement('div');
    this.varFilterRow.className = 'var-filter-row';

    this.varPopList = document.createElement('div');
    this.varPopList.className = 'var-pop-list';

    this.variationsPopover.append(varPopHead, this.varFilterRow, this.varPopList);

    // 4. 2D Canvas Wrap + Thumbnail Grid Overlay
    const canvas2dWrap = document.createElement('div');
    canvas2dWrap.className = 'canvas-2d-wrap';

    this.thumbGridOverlay = document.createElement('div');
    this.thumbGridOverlay.className = 'thumb-grid-overlay hidden';
    const thumbHead = document.createElement('div');
    thumbHead.className = 'thumb-grid-header';
    this.thumbGridTitle = document.createElement('span');
    this.thumbGridTitle.textContent = `해부학 레벨 바로가기 (Axial · 1–${getSliceCount('lower_limb', 'axial')})`;
    thumbHead.appendChild(this.thumbGridTitle);
    const thumbCloseBtn = document.createElement('button');
    thumbCloseBtn.className = 'chip-btn';
    thumbCloseBtn.textContent = '닫기';
    thumbCloseBtn.addEventListener('click', () => {
      this.thumbGridOpen = false;
      this.syncPopovers();
    });
    thumbHead.appendChild(thumbCloseBtn);
    this.thumbGridBody = document.createElement('div');
    this.thumbGridBody.className = 'thumb-grid-body';
    this.thumbGridOverlay.append(thumbHead, this.thumbGridBody);
    canvas2dWrap.appendChild(this.thumbGridOverlay);

    // 5. Bottom IMAIOS Slice Navigator Bar
    const navBar = document.createElement('div');
    navBar.className = 'slice-nav-bar';

    const navLeft = document.createElement('div');
    navLeft.className = 'nav-group';

    this.thumbToggleBtn = document.createElement('button');
    this.thumbToggleBtn.className = 'nav-icon-btn';
    this.thumbToggleBtn.title = '해부학 레벨 썸네일 그리드';
    this.thumbToggleBtn.innerHTML = `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="3" width="5.5" height="5.5" rx="1"/><rect x="11.5" y="3" width="5.5" height="5.5" rx="1"/><rect x="3" y="11.5" width="5.5" height="5.5" rx="1"/><rect x="11.5" y="11.5" width="5.5" height="5.5" rx="1"/></svg>`;
    this.thumbToggleBtn.addEventListener('click', () => {
      this.thumbGridOpen = !this.thumbGridOpen;
      if (this.thumbGridOpen) this.renderThumbnailGrid();
      this.syncPopovers();
    });

    const navAxisWrap = document.createElement('div');
    navAxisWrap.className = 'nav-axis-wrap';
    this.navAxisWrapEl = navAxisWrap;
    navLeft.append(this.thumbToggleBtn, navAxisWrap);

    const navCenter = document.createElement('div');
    navCenter.className = 'nav-center';

    const prevBtn = document.createElement('button');
    prevBtn.className = 'nav-step-btn';
    prevBtn.textContent = '←';
    prevBtn.title = '이전 단면 (← / ↑)';
    prevBtn.addEventListener('click', () => this.stepSlice(-1));

    const scrubCol = document.createElement('div');
    scrubCol.className = 'nav-scrub-col';
    this.navCounter = document.createElement('div');
    this.navCounter.className = 'nav-counter';
    this.navCounter.textContent = `105 / ${getSliceCount('lower_limb', 'axial')}`;

    this.navSlider = document.createElement('input');
    this.navSlider.type = 'range';
    this.navSlider.className = 'nav-scrub-slider';
    this.navSlider.min = '1';
    this.navSlider.max = String(getSliceCount('lower_limb', 'axial'));
    this.navSlider.addEventListener('input', () => {
      this.section2D.stopInertia();
      const idx = Number(this.navSlider.value);
      this.sliceState.position = sliceIndexToPosition(this.sliceState.axis, idx, this.activeModule);
      this.sliceState.enabled = true;
      this.scheduleSync();
    });
    scrubCol.append(this.navCounter, this.navSlider);

    const nextBtn = document.createElement('button');
    nextBtn.className = 'nav-step-btn';
    nextBtn.textContent = '→';
    nextBtn.title = '다음 단면 (→ / ↓)';
    nextBtn.addEventListener('click', () => this.stepSlice(1));

    navCenter.append(prevBtn, scrubCol, nextBtn);

    const navRight = document.createElement('div');
    navRight.className = 'nav-group';

    this.mirrorBtn2D = document.createElement('button');
    this.mirrorBtn2D.className = 'nav-text-btn nav-mirror-btn';
    this.mirrorBtn2D.textContent = '⇄ R';
    this.mirrorBtn2D.title = '좌우 반전 (우측 ↔ 좌측, M)';
    this.mirrorBtn2D.addEventListener('click', () => this.toggleMirror());

    const zoomResetBtn = document.createElement('button');
    zoomResetBtn.className = 'nav-text-btn';
    zoomResetBtn.textContent = '1×';
    zoomResetBtn.title = '2D 배율 초기화';
    zoomResetBtn.addEventListener('click', () => this.section2D.resetView());

    this.navFocusBtn = document.createElement('button');
    this.navFocusBtn.className = 'nav-icon-btn';
    this.navFocusBtn.title = '전체화면 집중 모드 토글 (F)';
    this.navFocusBtn.innerHTML = `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 8V3h5M17 8V3h-5M3 12v5h5M17 12v5h-5"/></svg>`;
    this.navFocusBtn.addEventListener('click', () => this.toggleFocus2D());

    navRight.append(this.mirrorBtn2D, zoomResetBtn, this.navFocusBtn);
    navBar.append(navLeft, navCenter, navRight);

    this.panel2d.append(toolbar, quickBar, this.layersPopover, this.variationsPopover, canvas2dWrap, navBar);

    this.section2D = new CrossSection2D(canvas2dWrap, {
      onHover: (id) => this.handleHover(id),
      onSelect: (id) => this.handleSelect(id),
      onSliceStep: (delta) => this.stepSlice(delta),
    });

    // Info Card mounted on app-shell so it works seamlessly in BOTH Split & Focus 2D mode
    this.infoCard = document.createElement('div');
    this.infoCard.className = 'info-card glass hidden';
    this.infoCard.innerHTML = `
      <div class="info-header">
        <div class="info-title-wrap">
          <span class="swatch" data-ref="swatch"></span>
          <div>
            <div class="info-name-ko" data-ref="nameKo"></div>
            <div class="info-name-en" data-ref="nameEn"></div>
          </div>
        </div>
      </div>
      <div class="info-compartment" data-ref="compartment"></div>
      <p class="info-summary" data-ref="summary"></p>
      <div class="info-var-panel hidden" data-ref="varPanel"></div>
      <div class="info-actions" data-ref="actions">
        <button class="action-btn primary" data-ref="isolate">단독 보기</button>
        <button class="action-btn" data-ref="hide">숨기기</button>
        <button class="action-btn" data-ref="clear">해제</button>
      </div>
    `;
    this.infoSwatch = this.infoCard.querySelector('[data-ref="swatch"]')!;
    this.infoNameKo = this.infoCard.querySelector('[data-ref="nameKo"]')!;
    this.infoNameEn = this.infoCard.querySelector('[data-ref="nameEn"]')!;
    this.infoCompartment = this.infoCard.querySelector('[data-ref="compartment"]')!;
    this.infoSummary = this.infoCard.querySelector('[data-ref="summary"]')!;
    this.infoVarPanel = this.infoCard.querySelector('[data-ref="varPanel"]')!;
    this.infoActions = this.infoCard.querySelector('[data-ref="actions"]')!;
    this.isolateBtn = this.infoCard.querySelector('[data-ref="isolate"]')!;
    this.hideBtn = this.infoCard.querySelector('[data-ref="hide"]')!;
    this.clearBtn = this.infoCard.querySelector('[data-ref="clear"]')!;

    this.isolateBtn.addEventListener('click', () => {
      if (!this.selectedId) return;
      this.isolatedId = this.isolatedId === this.selectedId ? null : this.selectedId;
      this.scheduleSync();
    });
    this.hideBtn.addEventListener('click', () => {
      if (!this.selectedId) return;
      this.hiddenIds.add(this.selectedId);
      if (this.isolatedId === this.selectedId) this.isolatedId = null;
      this.selectedId = null;
      this.scheduleSync();
    });
    this.clearBtn.addEventListener('click', () => {
      this.selectedId = null;
      this.isolatedId = null;
      this.scheduleSync();
    });
    this.shell.appendChild(this.infoCard);

    window.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('click', this.onDocClick);

    this.syncAnatomicalTermUI();
    this.syncModalityUI();
    this.syncModuleUI();
    this.syncMirrorUI();
    this.syncHdUI();
    this.syncToolMode();
    this.syncSliderBounds();
    void this.initRealModels();

    if (window.location.search.includes('mode=real-mri') || window.location.hash === '#real-mri') {
      void this.openRealMriMode();
    }
  }

  private async openRealMriMode(): Promise<void> {
    this.realMriActive = true;
    this.shell.classList.add('hidden');
    if (!this.realMriWorkspace) {
      const { RealMriWorkspace: WorkspaceCls } = await import('../mri/RealMriWorkspace.ts');
      this.realMriWorkspace = new WorkspaceCls(this.root, {
        onSwitchAtlasModule: (mod) => this.closeRealMriMode(mod),
      });
    } else {
      this.realMriWorkspace.show();
    }
  }

  private closeRealMriMode(targetMod?: AtlasModule): void {
    this.realMriActive = false;
    this.realMriWorkspace?.hide();
    this.shell.classList.remove('hidden');
    if (targetMod) {
      this.setModule(targetMod);
    }
  }

  private bindResizer(resizer: HTMLElement): void {
    let dragging = false;
    resizer.addEventListener('pointerdown', (e) => {
      if (this.focus2D) return;
      dragging = true;
      resizer.setPointerCapture(e.pointerId);
      resizer.classList.add('dragging');
      document.body.style.cursor = 'col-resize';
    });
    resizer.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const totalW = this.shell.clientWidth || window.innerWidth;
      const maxPanelW = Math.max(360, Math.min(totalW * 0.82, totalW - 240));
      const nextPanelW = Math.max(360, Math.min(maxPanelW, totalW - e.clientX));
      this.panel2d.style.width = `${Math.round(nextPanelW)}px`;
      this.panel2d.style.maxWidth = 'none';
    });
    const end = () => {
      if (!dragging) return;
      dragging = false;
      resizer.classList.remove('dragging');
      document.body.style.cursor = '';
    };
    resizer.addEventListener('pointerup', end);
    resizer.addEventListener('pointercancel', end);
  }

  private onDocClick = (e: MouseEvent): void => {
    const target = e.target as Node;
    if (this.layersPopoverOpen && !this.layersPopover.contains(target) && !this.layersToggleBtn.contains(target)) {
      this.layersPopoverOpen = false;
      this.syncPopovers();
    }
    if (
      this.variationsPopoverOpen &&
      !this.variationsPopover.contains(target) &&
      !this.variationsToggleBtn.contains(target)
    ) {
      this.variationsPopoverOpen = false;
      this.syncPopovers();
    }
    if (this.mobileLayersOpen && !this.layerDock.contains(target) && !this.mobileLayerToggleBtn.contains(target)) {
      this.mobileLayersOpen = false;
      this.syncMobileLayers();
    }
    if (!this.searchInput.contains(target) && !this.searchDropdown.contains(target)) {
      this.searchDropdown.classList.add('hidden');
    }
  };

  private syncMobileLayers(): void {
    this.layerDock.classList.toggle('open', this.mobileLayersOpen);
    this.mobileLayerToggleBtn.classList.toggle('active', this.mobileLayersOpen);
  }

  private toggleFocus2D(): void {
    this.focus2D = !this.focus2D;
    this.shell.classList.toggle('focus-2d', this.focus2D);
    this.focusToggleBtn.textContent = this.focus2D ? '3D 분할' : 'e-Anatomy';
    this.focusToggleBtn.classList.toggle('active', this.focus2D);
    this.navFocusBtn.classList.toggle('active', this.focus2D);
    this.section2D.setFocusMode(this.focus2D);
  }

  private syncModuleUI(): void {
    for (const [m, btn] of this.moduleBtns3D) {
      btn.classList.toggle('active', m === this.activeModule);
    }
    for (const [m, btn] of this.moduleBtns2D) {
      btn.classList.toggle('active', m === this.activeModule);
    }
  }

  private syncMirrorUI(): void {
    this.mirrorBtn3D.textContent = this.mirrored ? '⇄ 좌측' : '⇄ 우측';
    this.mirrorBtn3D.classList.toggle('active', this.mirrored);
    this.mirrorBtn2D.textContent = this.mirrored ? '⇄ L' : '⇄ R';
    this.mirrorBtn2D.classList.toggle('active', this.mirrored);
  }

  private toggleMirror(): void {
    this.mirrored = !this.mirrored;
    this.syncMirrorUI();
    this.scene3D.setMirrored(this.mirrored);
    this.section2D.setMirrored(this.mirrored);
    if (this.thumbGridOpen) this.renderThumbnailGrid();
    this.scheduleSync();
  }

  private syncHdUI(): void {
    if (!this.hdBtn3D) return;
    this.hdBtn3D.classList.toggle('active', this.hdEnabled);
    this.hdBtn3D.classList.toggle('loading', this.lodStatus === 'loading');
    this.hdBtn3D.textContent =
      this.lodStatus === 'loading' ? 'HD…' : this.hdEnabled ? 'HD' : 'SD';
  }

  private refreshRegionalLod(): void {
    const region = this.activeModule === 'lower_limb' ? null : this.activeModule;
    this.scene3D.applyRegionalLod(
      region,
      this.hdEnabled,
      (status) => {
        this.lodStatus = status;
        this.syncHdUI();
      },
      () => this.scheduleSync(),
    );
  }

  private toggleHdQuality(): void {
    this.hdEnabled = !this.hdEnabled;
    this.scene3D.setHdQuality(this.hdEnabled);
    this.syncHdUI();
    this.refreshRegionalLod();
  }

  private useEnTerms(): boolean {
    return this.modalitySettings.labelLang !== 'ko';
  }

  private syncAnatomicalTermUI(): void {
    const useEn = this.useEnTerms();
    for (const [m, btn] of this.moduleBtns3D) {
      btn.textContent = useEn ? MODULE_META[m].labelEn : MODULE_META[m].labelKo;
    }
    for (const [m, btn] of this.moduleBtns2D) {
      btn.textContent = useEn ? MODULE_META[m].shortLabelEn : MODULE_META[m].shortLabelKo;
    }
    for (const [id, btn] of this.camBtns) {
      btn.textContent = useEn ? CAM_LABELS[id].en : CAM_LABELS[id].ko;
    }
    for (const [sys, span] of this.layerLabelSpans) {
      span.textContent = useEn ? SYSTEM_META[sys].labelEn : SYSTEM_META[sys].labelKo;
    }
    this.rebuildAxisButtons();
    this.rebuildPresetButtons();
    if (this.layersPopoverOpen) {
      this.renderCompartmentFilters();
    }
    if (this.variationsPopoverOpen) {
      this.renderVariationsPopover();
    }
    if (this.thumbGridOpen) {
      this.renderThumbnailGrid();
    }
    if (!this.searchDropdown.classList.contains('hidden')) {
      this.renderSearchResults();
    }
    this.updateInfoCard();
  }

  private rebuildAxisButtons(): void {
    const axes = getModuleAxes(this.activeModule);
    const useEn = this.useEnTerms();

    this.axisTabsEl.innerHTML = '';
    this.axisBtns.clear();
    for (const axis of axes) {
      const frame = getModulePlaneFrame(this.activeModule, axis);
      const btn = document.createElement('button');
      btn.className = frame.isOblique ? 'chip-btn oblique-btn' : 'chip-btn';
      btn.textContent = useEn ? AXIS_EN_COMPACT[axis] : AXIS_LABELS[axis];
      btn.title = useEn
        ? frame.alignmentTagEn
          ? `${AXIS_EN[axis]} (${AXIS_LABELS[axis]}) · ${frame.alignmentTagEn}`
          : `${AXIS_EN[axis]} (${AXIS_LABELS[axis]})`
        : frame.alignmentTagKo
          ? `${AXIS_LABELS[axis]} (${AXIS_EN[axis]}) · ${frame.alignmentTagKo}`
          : `${AXIS_LABELS[axis]} (${AXIS_EN[axis]})`;
      btn.addEventListener('click', () => this.setSliceAxis(axis));
      this.axisTabsEl.appendChild(btn);
      this.axisBtns.set(axis, btn);
    }

    this.navAxisWrapEl.innerHTML = '';
    this.navAxisBtns.clear();
    for (const axis of axes) {
      const frame = getModulePlaneFrame(this.activeModule, axis);
      const b = document.createElement('button');
      b.className = frame.isOblique ? 'nav-axis-btn oblique-btn' : 'nav-axis-btn';
      b.textContent = useEn ? AXIS_SHORT_EN[axis] : AXIS_SHORT[axis];
      b.title = useEn
        ? frame.alignmentTagEn
          ? `${AXIS_EN[axis]} (${AXIS_LABELS[axis]}) · ${frame.alignmentTagEn}`
          : `${AXIS_EN[axis]} (${AXIS_LABELS[axis]})`
        : frame.alignmentTagKo
          ? `${AXIS_LABELS[axis]} (${AXIS_EN[axis]}) · ${frame.alignmentTagKo}`
          : `${AXIS_LABELS[axis]} (${AXIS_EN[axis]})`;
      b.addEventListener('click', () => this.setSliceAxis(axis));
      this.navAxisWrapEl.appendChild(b);
      this.navAxisBtns.set(axis, b);
    }
  }

  private setModule(mod: AtlasModule): void {
    if (this.activeModule === mod) return;
    this.activeModule = mod;
    const validAxes = getModuleAxes(mod);
    if (!validAxes.includes(this.sliceState.axis)) {
      this.sliceState.axis = 'axial';
    }
    const range = getSliceRange(mod, this.sliceState.axis);
    this.sliceState.position = range.defaultPos;
    this.sliceState.enabled = true;
    this.selectedId = null;
    this.isolatedId = null;
    this.syncModuleUI();
    this.rebuildAxisButtons();
    this.scene3D.setCameraPreset(mod === 'lower_limb' ? 'reset' : mod);
    this.section2D.setROI(getModuleROI(mod, this.sliceState.axis), mod);
    this.rebuildPresetButtons();
    this.syncSliderBounds();
    if (this.thumbGridOpen) this.renderThumbnailGrid();
    this.syncModalityUI();
    this.refreshRegionalLod();
    this.scheduleSync();
  }

  private setSliceAxis(axis: SliceAxis): void {
    this.sliceState.axis = axis;
    this.sliceState.position = getSliceRange(this.activeModule, axis).defaultPos;
    this.sliceState.enabled = true;
    this.section2D.setROI(getModuleROI(this.activeModule, axis), this.activeModule);
    this.rebuildPresetButtons();
    this.syncSliderBounds();
    if (this.thumbGridOpen) this.renderThumbnailGrid();
    this.scheduleSync();
  }

  private stepSlice(delta: number): void {
    const axis = this.sliceState.axis;
    const count = getSliceCount(this.activeModule, axis);
    const currIdx = positionToSliceIndex(axis, this.sliceState.position, this.activeModule);
    const nextIdx = Math.max(1, Math.min(count, currIdx + delta));
    if (nextIdx === currIdx) return;
    this.sliceState.position = sliceIndexToPosition(axis, nextIdx, this.activeModule);
    this.sliceState.enabled = true;
    this.scheduleSync();
  }

  private renderSearchResults(): void {
    const q = this.searchInput.value.trim().toLowerCase();
    const entries = this.scene3D.getEntries();
    if (!q || entries.length === 0) {
      this.searchDropdown.classList.add('hidden');
      this.searchDropdown.innerHTML = '';
      return;
    }

    // 1. Variation name / clinical keyword matches (always searchable across both modules)
    const varMatches: Array<{ group: VariationGroupSpec; option: VariationOptionSpec }> = [];
    for (const group of this.variationManager.groups) {
      const groupHit =
        group.titleKo.toLowerCase().includes(q) ||
        group.titleEn.toLowerCase().includes(q);
      for (const option of group.options) {
        if (
          groupHit ||
          option.labelKo.toLowerCase().includes(q) ||
          option.labelEn.toLowerCase().includes(q) ||
          option.clinical.classificationKo.toLowerCase().includes(q) ||
          option.shortTag.toLowerCase().includes(q)
        ) {
          varMatches.push({ group, option });
        }
      }
    }

    const basePool =
      this.activeModule === 'hip'
        ? entries.filter((e) => e.bounds.min.y <= 0.970 && e.bounds.max.y >= 0.755 && e.bounds.min.x <= 0.030)
        : this.activeModule === 'knee'
          ? entries.filter((e) => e.bounds.min.y <= 0.545 && e.bounds.max.y >= 0.330)
          : this.activeModule === 'ankle'
            ? entries.filter((e) => e.bounds.min.y <= 0.165 && e.bounds.max.y >= 0.0)
            : entries;

    const matches = basePool
      .filter(
        (e) =>
          e.meta.nameKo.toLowerCase().includes(q) ||
          e.meta.nameEn.toLowerCase().includes(q) ||
          e.meta.compartment.toLowerCase().includes(q),
      )
      .sort((a, b) => b.meta.labelPriority - a.meta.labelPriority)
      .slice(0, 10);

    this.searchDropdown.innerHTML = '';
    if (varMatches.length === 0 && matches.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'search-empty';
      empty.textContent = '일치하는 해부 구조물 또는 정상 변이가 없습니다.';
      this.searchDropdown.appendChild(empty);
    } else {
      const useEn = this.useEnTerms();
      for (const { group, option } of varMatches.slice(0, 6)) {
        const isActive = this.variationManager.getActiveOptionId(group.id) === option.id;
        const row = document.createElement('button');
        row.className = `search-result-row search-var-row${isActive ? ' active' : ''}`;
        const primary = useEn
          ? `${group.titleEn} · ${option.labelEn}`
          : `${group.titleKo} · ${option.labelKo}`;
        const secondary = useEn
          ? `${group.titleKo} · ${option.labelKo}`
          : option.labelEn;
        row.innerHTML = `
          <span class="swatch" style="background:${SYSTEM_META[group.system].accent}"></span>
          <span class="search-res-text">
            <span class="search-res-ko">${primary}</span>
            <span class="search-res-en">${secondary}</span>
          </span>
          <span class="search-var-badge">변이</span>
        `;
        row.addEventListener('click', () => {
          this.searchDropdown.classList.add('hidden');
          this.searchInput.blur();
          this.activateVariationFromCatalog(group, option);
        });
        this.searchDropdown.appendChild(row);
      }

      const axis = this.sliceState.axis;
      const range = getSliceRange(this.activeModule, axis);
      for (const entry of matches) {
        const row = document.createElement('button');
        row.className = 'search-result-row';
        const compColor =
          this.modalitySettings.overlayStyle === 'compartment'
            ? entry.meta.leaderColor
            : SYSTEM_META[entry.meta.system].accent;
        const rawMidPos = projectPointToSlicePosition(this.activeModule, axis, [
          (entry.bounds.min.x + entry.bounds.max.x) * 0.5,
          (entry.bounds.min.y + entry.bounds.max.y) * 0.5,
          (entry.bounds.min.z + entry.bounds.max.z) * 0.5,
        ]);
        const midPos = Math.max(range.min, Math.min(range.max, rawMidPos));
        const sliceIdx = positionToSliceIndex(axis, midPos, this.activeModule);
        const hasVar = this.variationManager.hasVariations(entry.meta.id);

        const displayKo = formatMirroredNameKo(entry.meta.nameKo, entry.meta.side, this.mirrored);
        const displayEn = formatMirroredNameEn(entry.meta.nameEn, entry.meta.side, this.mirrored);
        const primary = useEn ? displayEn : displayKo.split(' (')[0];
        const secondary = useEn ? displayKo.split(' (')[0] : displayEn;
        row.innerHTML = `
          <span class="swatch" style="background:${compColor}"></span>
          <span class="search-res-text">
            <span class="search-res-ko">${primary}</span>
            <span class="search-res-en">${secondary}</span>
          </span>
          ${hasVar ? '<span class="search-var-badge">변이</span>' : ''}
          <span class="search-res-slice">#${sliceIdx}</span>
        `;
        row.addEventListener('click', () => {
          this.sliceState.position = midPos;
          this.sliceState.enabled = true;
          this.selectedId = entry.meta.id;
          this.searchDropdown.classList.add('hidden');
          this.searchInput.blur();
          this.syncSliderBounds();
          this.scheduleSync();
        });
        this.searchDropdown.appendChild(row);
      }
    }
    this.searchDropdown.classList.remove('hidden');
  }

  private renderCompartmentFilters(): void {
    const present = new Set<CompartmentId>();
    for (const s of this.currentAllSlices) {
      if (s.entry.meta.system !== 'skin') {
        present.add(s.entry.meta.compartmentId);
      }
    }
    const hiddenSet = new Set(this.modalitySettings.hiddenCompartments);
    this.popCompGrid.innerHTML = '';

    const useEn = this.useEnTerms();
    for (const id of present) {
      const cm = COMPARTMENT_META[id];
      const chip = document.createElement('button');
      const isHidden = hiddenSet.has(id);
      chip.className = `comp-chip${isHidden ? ' off' : ''}`;
      chip.innerHTML = `<span class="swatch" style="background:${cm.leaderColor}"></span><span>${useEn ? cm.labelEn : cm.labelKo}</span>`;
      chip.addEventListener('click', () => {
        const next = new Set(this.modalitySettings.hiddenCompartments);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        this.modalitySettings.hiddenCompartments = Array.from(next);
        this.renderCompartmentFilters();
        this.section2D.setModalitySettings(this.modalitySettings);
      });
      this.popCompGrid.appendChild(chip);
    }

    this.popShowAllCompsBtn.style.opacity =
      this.modalitySettings.hiddenCompartments.length > 0 ? '1' : '0.4';
  }

  private renderThumbnailGrid(): void {
    const entries = this.scene3D.getEntries();
    if (entries.length === 0) return;
    this.thumbGridBody.innerHTML = '';

    const isRegional = this.activeModule !== 'lower_limb';
    const thumbAxis: SliceAxis = isRegional ? this.sliceState.axis : 'axial';
    const levels = isRegional ? getModulePresets(this.activeModule, thumbAxis) : THUMBNAIL_LEVELS;
    const count = getSliceCount(this.activeModule, thumbAxis);
    const currIdx = positionToSliceIndex(thumbAxis, this.sliceState.position, this.activeModule);
    const roi = getModuleROI(this.activeModule, thumbAxis);

    this.thumbGridTitle.textContent = isRegional
      ? `${MODULE_META[this.activeModule].titleKo} 레벨 바로가기 (${AXIS_LABELS[thumbAxis]} · ${AXIS_EN[thumbAxis]} · 1–${count})`
      : `해부학 레벨 바로가기 (Axial · 1–${count})`;

    for (const lvl of levels) {
      const idx = positionToSliceIndex(thumbAxis, lvl.value, this.activeModule);
      const isCurrent = this.sliceState.axis === thumbAxis && Math.abs(currIdx - idx) <= 4;

      const card = document.createElement('button');
      card.className = `thumb-card${isCurrent ? ' active' : ''}`;
      card.title = lvl.descriptionKo;

      const cvs = document.createElement('canvas');
      cvs.width = 132;
      cvs.height = 104;
      cvs.className = 'thumb-canvas';

      const res = computeCrossSection(entries, thumbAxis, lvl.value, this.sliceState.flipped, this.activeModule);
      renderSliceThumbnail(cvs, res.basis, res.allSlices, res.skinEnvelope, this.modalitySettings, roi, this.mirrored);

      const meta = document.createElement('div');
      meta.className = 'thumb-meta';
      meta.innerHTML = `<span class="thumb-label">${this.useEnTerms() ? lvl.labelEn : lvl.labelKo}</span><span class="thumb-idx">${idx}/${count}</span>`;

      card.append(cvs, meta);
      card.addEventListener('click', () => {
        this.sliceState.axis = thumbAxis;
        this.sliceState.position = lvl.value;
        this.sliceState.enabled = true;
        if (this.modalitySettings.modality === 'us' && PRESET_US_ANGLE[lvl.id] !== undefined) {
          this.modalitySettings.usAngleDeg = PRESET_US_ANGLE[lvl.id];
          this.syncModalityUI();
        }
        this.section2D.setROI(getModuleROI(this.activeModule, thumbAxis), this.activeModule);
        this.thumbGridOpen = false;
        this.syncPopovers();
        this.syncSliderBounds();
        this.scheduleSync();
      });
      this.thumbGridBody.appendChild(card);
    }
  }

  private syncPopovers(): void {
    this.layersPopover.classList.toggle('hidden', !this.layersPopoverOpen);
    this.layersToggleBtn.classList.toggle('active', this.layersPopoverOpen);
    this.variationsPopover.classList.toggle('hidden', !this.variationsPopoverOpen);
    this.variationsToggleBtn.classList.toggle('active', this.variationsPopoverOpen);
    this.thumbGridOverlay.classList.toggle('hidden', !this.thumbGridOpen);
    this.thumbToggleBtn.classList.toggle('active', this.thumbGridOpen);
    if (this.layersPopoverOpen) {
      this.renderCompartmentFilters();
    }
    if (this.variationsPopoverOpen) {
      this.renderVariationsPopover();
    }
  }

  private renderVariationsPopover(): void {
    const activeCount = this.variationManager.getActiveCount();
    this.varPopGhostBtn.classList.toggle('active', this.variationManager.ghostEnabled);
    this.varPopResetBtn.disabled = activeCount === 0;

    const useEn = this.useEnTerms();
    // Filter chips
    const filters: Array<{ id: 'all' | 'active' | Exclude<AnatomySystem, 'skin'>; label: string }> = [
      { id: 'all', label: `전체 ${this.variationManager.groups.length}` },
      { id: 'active', label: `활성 ${activeCount}` },
      { id: 'bone', label: useEn ? SYSTEM_META.bone.labelEn : '뼈' },
      { id: 'ligament', label: useEn ? SYSTEM_META.ligament.labelEn : '인대' },
      { id: 'tendon', label: useEn ? SYSTEM_META.tendon.labelEn : '힘줄' },
      { id: 'muscle', label: useEn ? SYSTEM_META.muscle.labelEn : '근육' },
      { id: 'nerve', label: useEn ? SYSTEM_META.nerve.labelEn : '신경' },
      { id: 'artery', label: useEn ? SYSTEM_META.artery.labelEn : '동맥' },
      { id: 'vein', label: useEn ? SYSTEM_META.vein.labelEn : '정맥' },
    ];
    this.varFilterRow.innerHTML = '';
    for (const f of filters) {
      const chip = document.createElement('button');
      chip.className = `var-filter-chip${this.varFilterSystem === f.id ? ' active' : ''}`;
      chip.textContent = f.label;
      chip.addEventListener('click', () => {
        this.varFilterSystem = f.id;
        this.renderVariationsPopover();
      });
      this.varFilterRow.appendChild(chip);
    }

    const filtered = this.variationManager.groups.filter((g) => {
      if (this.varFilterSystem === 'all') return true;
      if (this.varFilterSystem === 'active') return this.variationManager.getActiveOptionId(g.id) !== null;
      return g.system === this.varFilterSystem;
    });

    this.varPopList.innerHTML = '';
    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'search-empty';
      empty.textContent =
        this.varFilterSystem === 'active'
          ? '현재 활성화된 정상 변이가 없습니다.'
          : '표시할 변이 항목이 없습니다.';
      this.varPopList.appendChild(empty);
      return;
    }

    const baseById = this.scene3D.getBaseById();
    for (const group of filtered) {
      const activeOptId = this.variationManager.getActiveOptionId(group.id);
      const card = document.createElement('div');
      card.className = `var-catalog-card${activeOptId ? ' active' : ''}`;

      const hostNames = group.hostStructureIds
        .map((id) => {
          const m = baseById.get(id)?.meta;
          if (!m) return '';
          return useEn ? m.nameEn : m.nameKo.split(' (')[0];
        })
        .filter(Boolean)
        .join(' · ');

      const head = document.createElement('div');
      head.className = 'var-catalog-head';
      head.innerHTML = `
        <div class="var-catalog-title-wrap">
          <span class="swatch" style="background:${SYSTEM_META[group.system].accent}"></span>
          <div>
            <div class="var-catalog-title">${useEn ? group.titleEn : group.titleKo}</div>
            <div class="var-catalog-meta">${useEn ? VARIATION_REGION_LABELS_EN[group.region] : VARIATION_REGION_LABELS[group.region]} · ${hostNames || (useEn ? group.titleKo : group.titleEn)}</div>
          </div>
        </div>
        <span class="var-sys-tag">${useEn ? SYSTEM_META[group.system].labelEn : SYSTEM_META[group.system].labelKo}</span>
      `;

      const optsWrap = document.createElement('div');
      optsWrap.className = 'var-catalog-opts';

      if (activeOptId) {
        const stdChip = document.createElement('button');
        stdChip.className = 'var-opt-chip';
        stdChip.textContent = '표준';
        stdChip.addEventListener('click', () => {
          this.variationManager.setOption(group.id, null);
          this.scheduleSync();
        });
        optsWrap.appendChild(stdChip);
      }

      for (const opt of group.options) {
        const isOptActive = activeOptId === opt.id;
        const btn = document.createElement('button');
        btn.className = `var-opt-chip${isOptActive ? ' active' : ''}`;
        btn.innerHTML = `<span>${useEn ? opt.labelEn : opt.labelKo}</span><em>${opt.shortTag}</em>`;
        btn.addEventListener('click', () => {
          this.activateVariationFromCatalog(group, opt);
        });
        optsWrap.appendChild(btn);
      }

      card.append(head, optsWrap);
      this.varPopList.appendChild(card);
    }
  }

  private applyBestView(opt: VariationOptionSpec, applyRecommendedModality = false): void {
    const bv = opt.bestView;
    const modChanged = this.activeModule !== bv.module;
    if (modChanged) {
      this.activeModule = bv.module;
      this.syncModuleUI();
      this.rebuildAxisButtons();
    }
    this.sliceState.axis = bv.axis;
    this.sliceState.position = bv.position;
    this.sliceState.enabled = true;
    this.section2D.setROI(getModuleROI(this.activeModule, this.sliceState.axis), this.activeModule);
    this.rebuildPresetButtons();
    this.syncSliderBounds();

    if (applyRecommendedModality && bv.recommendedModality) {
      this.modalitySettings.modality = bv.recommendedModality;
      if (bv.recommendedSequence) this.modalitySettings.mriSequence = bv.recommendedSequence;
      if (bv.recommendedCtWindow) this.modalitySettings.ctWindow = bv.recommendedCtWindow;
      if (bv.recommendedDoppler !== undefined) this.modalitySettings.usDoppler = bv.recommendedDoppler;
      this.syncModalityUI();
    }

    this.scene3D.focusCamera(bv.camera.pos, bv.camera.lookAt);
  }

  private activateVariationFromCatalog(group: VariationGroupSpec, opt: VariationOptionSpec): void {
    this.variationManager.setOption(group.id, opt.id);
    this.ensureLayerVisibleForSystem(group.system);
    this.applyBestView(opt, false);

    // Anchor selection to the primary generated variant entry (or host structure if absent)
    const primaryVarId = this.variationManager.getPrimaryVariantEntryId(
      group.id,
      opt.id,
      this.scene3D.getBaseById(),
      this.scene3D.getClippingPlanes(),
    );
    this.selectedId = primaryVarId ?? group.hostStructureIds[0] ?? null;
    this.isolatedId = null;

    if (window.innerWidth <= 960) {
      this.variationsPopoverOpen = false;
      this.syncPopovers();
    }
    this.scheduleSync();
  }

  private activateVariationFromInfoCard(group: VariationGroupSpec, opt: VariationOptionSpec | null): void {
    if (opt === null) {
      this.variationManager.setOption(group.id, null);
      // If currently selected entry belonged to this removed variant, fall back cleanly to host structure
      const currOwner = this.selectedId ? this.variationManager.getOptionOwner(this.selectedId) : null;
      if (currOwner?.group.id === group.id) {
        this.selectedId = group.hostStructureIds[0] ?? null;
      }
      this.scheduleSync();
      return;
    }

    this.variationManager.setOption(group.id, opt.id);
    this.ensureLayerVisibleForSystem(group.system);

    // Smart auto-focus: only jump slice/camera when current slice doesn't intersect this variation
    const intersects = this.variationManager.doesOptionIntersectSlice(
      group,
      opt,
      this.sliceState.axis,
      this.sliceState.position,
      this.scene3D.getBaseById(),
      this.scene3D.getClippingPlanes(),
      this.activeModule,
    );
    if (!intersects) {
      this.applyBestView(opt, false);
    }

    // Keep Info Card anchored cleanly
    const primaryVarId = this.variationManager.getPrimaryVariantEntryId(
      group.id,
      opt.id,
      this.scene3D.getBaseById(),
      this.scene3D.getClippingPlanes(),
    );
    if (primaryVarId && opt.kind !== 'absent') {
      this.selectedId = primaryVarId;
    } else if (group.hostStructureIds[0]) {
      this.selectedId = group.hostStructureIds[0];
    }
    this.scheduleSync();
  }

  private ensureLayerVisibleForSystem(sys: Exclude<AnatomySystem, 'skin'>): void {
    if (!this.visibility[sys]) {
      this.visibility[sys] = true;
    }
    if (sys === 'muscle') {
      this.visibility.muscleSuperficial = true;
      this.visibility.muscleDeep = true;
    }
  }

  private syncToolMode(): void {
    this.toolSliceBtn.classList.toggle('active', this.toolMode2D === 'slice');
    this.toolPanBtn.classList.toggle('active', this.toolMode2D === 'pan');
    this.section2D.setToolMode(this.toolMode2D);
  }

  private async initRealModels(): Promise<void> {
    try {
      const manifest = await this.scene3D.loadRealAnatomy((loaded, total, label) => {
        this.loadingText.textContent = label;
        this.loadingFill.style.width = `${Math.round((loaded / total) * 100)}%`;
      });

      applyManifestLandmarks(manifest.landmarks);
      this.sliceState.position = manifest.landmarks.thigh;
      this.rebuildPresetButtons();
      this.syncSliderBounds();
      this.updateLayerCounts();

      this.loadingOverlay.classList.add('done');
      setTimeout(() => this.loadingOverlay.remove(), 350);
      this.refreshRegionalLod();
      this.syncAll();
    } catch (err) {
      console.error(err);
      this.loadingText.textContent = '모델 로딩 실패 — 콘솔을 확인해 주세요.';
      this.loadingFill.style.background = '#ef4452';
      this.loadingFill.style.width = '100%';
    }
  }

  private syncModalityUI(): void {
    const mod = this.modalitySettings.modality;
    for (const [m, btn] of this.modalityBtns) {
      btn.classList.toggle('active', m === mod);
    }
    this.ctGroup.style.display = mod === 'ct' ? 'flex' : 'none';
    this.mriGroup.style.display = mod === 'mri' ? 'flex' : 'none';
    this.usGroup.style.display = mod === 'us' ? 'flex' : 'none';
    this.overlaySlider.parentElement!.style.display = mod === 'atlas' ? 'none' : 'flex';

    for (const [w, btn] of this.ctBtns) {
      btn.classList.toggle('active', this.modalitySettings.ctWindow === w);
    }
    for (const [s, btn] of this.mriBtns) {
      btn.classList.toggle('active', this.modalitySettings.mriSequence === s);
    }
    this.usDopplerBtn.classList.toggle('active', this.modalitySettings.usDoppler);
    this.usAngleSlider.value = String(Math.round(this.modalitySettings.usAngleDeg));
    this.usAngleReadout.textContent = `${Math.round(this.modalitySettings.usAngleDeg)}°`;
    this.langCycleBtn.textContent = LANG_LABELS[this.modalitySettings.labelLang];

    for (const [st, btn] of this.popStyleBtns) {
      btn.classList.toggle('active', this.modalitySettings.overlayStyle === st);
    }
    for (const [lang, btn] of this.popLangBtns) {
      btn.classList.toggle('active', this.modalitySettings.labelLang === lang);
    }
    this.popLabelToggleBtn.textContent = this.showLabels2D ? '표시 ON' : '표시 OFF';
    this.popLabelToggleBtn.classList.toggle('active', this.showLabels2D);

    const levelLabel = describeModuleLevel(
      this.activeModule,
      this.sliceState.axis,
      this.sliceState.position,
      this.mirrored,
    );
    const modTag =
      mod === 'mri'
        ? this.modalitySettings.mriSequence === 't1'
          ? 'MRI T1'
          : 'MRI T2-FS'
        : mod === 'ct'
          ? this.modalitySettings.ctWindow === 'bone'
            ? 'CT Bone'
            : 'CT Soft'
          : mod === 'us'
            ? 'US MSK'
            : 'Atlas';
    const useEn = this.useEnTerms();
    const regionTag = `${useEn ? MODULE_META[this.activeModule].regionTagEn : MODULE_META[this.activeModule].regionTag}(${useEn ? (this.mirrored ? 'L' : 'R') : this.mirrored ? '좌' : '우'})`;
    const activeFrame = getModulePlaneFrame(this.activeModule, this.sliceState.axis);
    const axisSub = useEn
      ? activeFrame.alignmentTagEn
        ? `(${AXIS_EN[this.sliceState.axis]} · ${activeFrame.alignmentTagEn})`
        : `(${AXIS_EN[this.sliceState.axis]})`
      : activeFrame.alignmentTagKo
        ? `(${AXIS_EN[this.sliceState.axis]} · ${activeFrame.alignmentTagKo})`
        : `(${AXIS_EN[this.sliceState.axis]} · ${AXIS_LABELS[this.sliceState.axis]})`;
    this.section2D.setHeaderInfo(
      `${formatLevelLabel(levelLabel, useEn)} · ${regionTag} / ${modTag}`,
      axisSub,
    );
  }

  private getActivePresets() {
    return getModulePresets(this.activeModule, this.sliceState.axis);
  }

  private rebuildPresetButtons(): void {
    this.presetStrip.innerHTML = '';
    this.presetBtns.clear();
    const presets = this.getActivePresets();
    const useEn = this.useEnTerms();
    for (const p of presets) {
      const btn = document.createElement('button');
      btn.className = 'preset-chip';
      btn.textContent = useEn ? p.labelEn : p.labelKo;
      btn.title = p.descriptionKo;
      btn.addEventListener('click', () => {
        if (this.activeModule === 'lower_limb') {
          this.sliceState.axis = 'axial';
        }
        this.sliceState.position = p.value;
        this.sliceState.enabled = true;
        if (this.modalitySettings.modality === 'us' && PRESET_US_ANGLE[p.id] !== undefined) {
          this.modalitySettings.usAngleDeg = PRESET_US_ANGLE[p.id];
          this.syncModalityUI();
          this.section2D.setModalitySettings(this.modalitySettings);
        }
        this.syncSliderBounds();
        this.scheduleSync();
      });
      this.presetStrip.appendChild(btn);
      this.presetBtns.set(p.id, btn);
    }
  }

  private updateLayerCounts(): void {
    const counts: Record<AnatomySystem, number> = {
      skin: 1,
      bone: 0,
      ligament: 0,
      tendon: 0,
      muscle: 0,
      artery: 0,
      vein: 0,
      nerve: 0,
    };
    for (const e of this.scene3D.getEntries()) {
      counts[e.meta.system]++;
    }
    for (const sys of LAYER_ORDER) {
      const el = this.layerCounts.get(sys);
      if (el) el.textContent = sys === 'skin' ? '2D' : String(counts[sys]);
    }
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.realMriActive) return;
    const isInput =
      e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
    if (e.key === 'Escape') {
      if (isInput) {
        (e.target as HTMLElement).blur();
        this.searchDropdown.classList.add('hidden');
        return;
      }
      if (this.layersPopoverOpen || this.variationsPopoverOpen || this.thumbGridOpen || this.mobileLayersOpen) {
        this.layersPopoverOpen = false;
        this.variationsPopoverOpen = false;
        this.thumbGridOpen = false;
        this.mobileLayersOpen = false;
        this.syncPopovers();
        this.syncMobileLayers();
        return;
      }
      this.selectedId = null;
      this.isolatedId = null;
      this.scheduleSync();
      return;
    }
    if (isInput) return;

    if (e.key === '/') {
      e.preventDefault();
      this.searchInput.focus();
      this.searchInput.select();
    } else if (e.key === 'f' || e.key === 'F') {
      this.toggleFocus2D();
    } else if (e.key === 'm' || e.key === 'M') {
      this.toggleMirror();
    } else if (e.key === 'r' || e.key === 'R') {
      this.scene3D.setCameraPreset('reset');
    } else if (e.key === 'l' || e.key === 'L') {
      this.showLabels2D = !this.showLabels2D;
      this.section2D.setShowLabels(this.showLabels2D);
      this.syncModalityUI();
    } else if (e.key === '1') {
      this.modalityBtns.get('atlas')?.click();
    } else if (e.key === '2') {
      this.modalityBtns.get('ct')?.click();
    } else if (e.key === '3') {
      this.modalityBtns.get('mri')?.click();
    } else if (e.key === '4') {
      this.modalityBtns.get('us')?.click();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      this.stepSlice(e.shiftKey ? -10 : -1);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      this.stepSlice(e.shiftKey ? 10 : 1);
    } else if (e.key === 'PageUp') {
      e.preventDefault();
      this.stepSlice(-10);
    } else if (e.key === 'PageDown') {
      e.preventDefault();
      this.stepSlice(10);
    }
  };

  private makeMiniBtn(label: string, onClick: () => void): HTMLButtonElement {
    const b = document.createElement('button');
    b.className = 'mini-btn active';
    b.textContent = label;
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      onClick();
    });
    return b;
  }

  private syncSliderBounds(): void {
    const range = getSliceRange(this.activeModule, this.sliceState.axis);
    this.sliceSlider.min = String(range.min);
    this.sliceSlider.max = String(range.max);
    this.sliceSlider.step = String(range.step);
    this.sliceSlider.value = String(this.sliceState.position);

    const count = getSliceCount(this.activeModule, this.sliceState.axis);
    this.section2D.setSliceCount(count);
    this.navSlider.min = '1';
    this.navSlider.max = String(count);
    this.navSlider.value = String(positionToSliceIndex(this.sliceState.axis, this.sliceState.position, this.activeModule));
  }

  private scheduleSync(): void {
    if (this.syncRafId !== 0) return;
    this.syncRafId = requestAnimationFrame(() => {
      this.syncRafId = 0;
      this.syncAll();
    });
  }

  private handleHover(id: string | null): void {
    if (id === this.hoveredId) return;
    this.hoveredId = id;
    this.scene3D.applyVisibilityAndHighlight(
      this.visibility,
      this.hoveredId,
      this.selectedId,
      this.isolatedId,
      this.hiddenIds,
    );
    this.section2D.setHighlight(this.hoveredId, this.selectedId);
    this.updateInfoCard();
  }

  private handleSelect(id: string | null): void {
    this.selectedId = id === this.selectedId ? null : id;
    this.scheduleSync();
  }

  private updateInfoCard(): void {
    const activeId = this.hoveredId ?? this.selectedId;
    const entry: AnatomyEntry | null = this.scene3D.getEntry(activeId);

    if (!entry) {
      this.infoCard.classList.add('hidden');
      return;
    }

    const locked = this.selectedId !== null && activeId === this.selectedId;
    this.infoCard.classList.remove('hidden');
    this.infoCard.classList.toggle('locked', locked);
    const swatchColor =
      this.modalitySettings.overlayStyle === 'compartment'
        ? entry.meta.leaderColor
        : entry.meta.sectionColor;
    this.infoSwatch.style.background = swatchColor;
    const useEn = this.useEnTerms();
    const displayKo = formatMirroredNameKo(entry.meta.nameKo, entry.meta.side, this.mirrored);
    const displayEn = formatMirroredNameEn(entry.meta.nameEn, entry.meta.side, this.mirrored);
    this.infoNameKo.textContent = useEn ? displayEn : displayKo;
    this.infoNameEn.textContent = useEn ? displayKo : displayEn;
    this.infoCompartment.textContent = useEn
      ? `${COMPARTMENT_META[entry.meta.compartmentId].labelEn} · ${SYSTEM_META[entry.meta.system].labelEn}`
      : `${COMPARTMENT_META[entry.meta.compartmentId].labelKo} · ${entry.meta.compartment}`;
    this.infoSummary.textContent = entry.meta.summaryKo;

    this.renderInfoVariationPanel(entry.meta.id, locked);

    this.infoActions.style.display = locked ? 'flex' : 'none';
    this.isolateBtn.textContent = this.isolatedId === this.selectedId ? '단독 해제' : '단독 보기';
  }

  private renderInfoVariationPanel(structureId: string, locked: boolean): void {
    const groups = this.variationManager.getGroupsForStructure(structureId);
    if (groups.length === 0) {
      this.infoVarPanel.classList.add('hidden');
      this.infoVarPanel.innerHTML = '';
      return;
    }

    this.infoVarPanel.classList.remove('hidden');
    this.infoVarPanel.innerHTML = '';

    if (!locked) {
      const totalOpts = groups.reduce((acc, g) => acc + g.options.length, 0);
      const teaser = document.createElement('div');
      teaser.className = 'info-var-teaser';
      teaser.textContent = `정상 변이 ${totalOpts}종 지원 · 클릭하여 비교`;
      this.infoVarPanel.appendChild(teaser);
      return;
    }

    const useEn = this.useEnTerms();
    for (const group of groups) {
      const activeOptId = this.variationManager.getActiveOptionId(group.id);
      const activeOpt = activeOptId ? group.options.find((o) => o.id === activeOptId) ?? null : null;

      const header = document.createElement('div');
      header.className = 'info-var-head';
      header.innerHTML = `<span class="info-var-title">${useEn ? group.titleEn : group.titleKo}</span>`;

      const headTools = document.createElement('div');
      headTools.className = 'info-var-tools';

      if (activeOpt && (activeOpt.kind === 'replace' || activeOpt.kind === 'split' || activeOpt.kind === 'absent')) {
        const ghostBtn = document.createElement('button');
        ghostBtn.className = `var-mini-btn${this.variationManager.ghostEnabled ? ' active' : ''}`;
        ghostBtn.textContent = '표준 윤곽';
        ghostBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.variationManager.setGhostEnabled(!this.variationManager.ghostEnabled);
          this.scheduleSync();
        });
        headTools.appendChild(ghostBtn);
      }

      if (activeOpt) {
        const focusBtn = document.createElement('button');
        focusBtn.className = 'var-mini-btn';
        focusBtn.textContent = '최적 뷰';
        focusBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.applyBestView(activeOpt, false);
          this.scheduleSync();
        });
        headTools.appendChild(focusBtn);
      }

      header.appendChild(headTools);
      this.infoVarPanel.appendChild(header);

      const chipRow = document.createElement('div');
      chipRow.className = 'info-var-chips';

      const stdBtn = document.createElement('button');
      stdBtn.className = `var-opt-chip${!activeOpt ? ' active-std' : ''}`;
      stdBtn.textContent = '표준';
      stdBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.activateVariationFromInfoCard(group, null);
      });
      chipRow.appendChild(stdBtn);

      for (const opt of group.options) {
        const b = document.createElement('button');
        b.className = `var-opt-chip${activeOptId === opt.id ? ' active' : ''}`;
        b.innerHTML = `<span>${useEn ? opt.labelEn : opt.labelKo}</span><em>${opt.shortTag}</em>`;
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          this.activateVariationFromInfoCard(group, opt);
        });
        chipRow.appendChild(b);
      }
      this.infoVarPanel.appendChild(chipRow);

      if (activeOpt) {
        const card = document.createElement('div');
        card.className = 'var-clinical-card';

        const metaRow = document.createElement('div');
        metaRow.className = 'var-clinical-meta';
        metaRow.innerHTML = `<span class="var-prev-pill">${activeOpt.clinical.prevalenceKo}</span>`;

        if (activeOpt.bestView.recommendedModality) {
          const recBtn = document.createElement('button');
          recBtn.className = 'var-rec-mod-btn';
          const modLabel =
            activeOpt.bestView.recommendedModality === 'mri'
              ? activeOpt.bestView.recommendedSequence === 't2fs'
                ? 'MRI T2-FS 권장'
                : 'MRI T1 권장'
              : activeOpt.bestView.recommendedModality === 'ct'
                ? activeOpt.bestView.recommendedCtWindow === 'bone'
                  ? 'CT 뼈창 권장'
                  : 'CT 연부 권장'
                : activeOpt.bestView.recommendedDoppler
                  ? 'US 도플러 권장'
                  : 'US 권장';
          recBtn.textContent = modLabel;
          recBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.applyBestView(activeOpt, true);
            this.scheduleSync();
          });
          metaRow.appendChild(recBtn);
        }

        const cls = document.createElement('div');
        cls.className = 'var-clin-line';
        cls.innerHTML = `<b>분류</b> ${activeOpt.clinical.classificationKo}`;

        const diff = document.createElement('div');
        diff.className = 'var-clin-line';
        diff.innerHTML = `<b>차이</b> ${activeOpt.clinical.anatomyDiffKo}`;

        const img = document.createElement('div');
        img.className = 'var-clin-line';
        img.innerHTML = `<b>판독</b> ${activeOpt.clinical.imagingFindingsKo}`;

        const pitfall = document.createElement('div');
        pitfall.className = 'var-pitfall-box';
        pitfall.innerHTML = `<b>주의 (Pitfall)</b> ${activeOpt.clinical.clinicalPitfallKo}`;

        card.append(metaRow, cls, diff, img, pitfall);
        this.infoVarPanel.appendChild(card);
      }
    }
  }

  private syncAll(): void {
    for (const sys of LAYER_ORDER) {
      const btn = this.layerBtns.get(sys);
      if (btn) btn.classList.toggle('off', !this.visibility[sys]);
    }
    this.muscleSubBtns.sup.classList.toggle('active', this.visibility.muscleSuperficial);
    this.muscleSubBtns.deep.classList.toggle('active', this.visibility.muscleDeep);
    this.muscleSubBtns.trans.classList.toggle('active', this.visibility.muscleTranslucent);
    this.restoreAllBtn.style.display =
      this.isolatedId !== null || this.hiddenIds.size > 0 ? 'block' : 'none';

    this.section2D.setShowSkinEnvelope(this.visibility.skin);
    this.section2D.setModalitySettings(this.modalitySettings);

    this.scene3D.applyVisibilityAndHighlight(
      this.visibility,
      this.hoveredId,
      this.selectedId,
      this.isolatedId,
      this.hiddenIds,
    );

    this.sliceToggleBtn.textContent = this.sliceState.enabled ? '단면 ON' : '단면 OFF';
    this.sliceToggleBtn.classList.toggle('active', this.sliceState.enabled);
    this.flipBtn.classList.toggle('active', this.sliceState.flipped);

    for (const [axis, btn] of this.axisBtns) {
      btn.classList.toggle('active', this.sliceState.axis === axis);
    }
    for (const [axis, btn] of this.navAxisBtns) {
      btn.classList.toggle('active', this.sliceState.axis === axis);
    }

    const sliceIdx = positionToSliceIndex(this.sliceState.axis, this.sliceState.position, this.activeModule);
    const sliceCount = getSliceCount(this.activeModule, this.sliceState.axis);
    this.sliceSlider.value = String(this.sliceState.position);
    this.navSlider.max = String(sliceCount);
    this.navSlider.value = String(sliceIdx);
    this.navCounter.textContent = `${sliceIdx} / ${sliceCount}`;

    const activePresets = this.getActivePresets();
    this.presetStrip.style.display = activePresets.length > 0 ? 'flex' : 'none';
    const matchTol = this.activeModule === 'lower_limb' ? 0.012 : 0.005;
    for (const p of activePresets) {
      const btn = this.presetBtns.get(p.id);
      if (btn) {
        btn.classList.toggle('active', Math.abs(this.sliceState.position - p.value) < matchTol);
      }
    }

    const frame = getModulePlaneFrame(this.activeModule, this.sliceState.axis);
    const cmVal = (
      (this.sliceState.axis === 'sagittal' && this.mirrored && !frame.isOblique
        ? -this.sliceState.position
        : this.sliceState.position) * 100
    ).toFixed(2);
    const levelLabel = describeModuleLevel(
      this.activeModule,
      this.sliceState.axis,
      this.sliceState.position,
      this.mirrored,
    );
    if (frame.isOblique) {
      const sign = this.sliceState.position >= 0 ? '+' : '';
      const useEn = this.useEnTerms();
      const tag = useEn ? frame.alignmentTagEn : frame.alignmentTagKo;
      const shortTag = tag ? ` · ${tag}` : '';
      this.sliceReadout.textContent = `Δ = ${sign}${cmVal} cm${shortTag}`;
    } else {
      const axisChar =
        this.sliceState.axis === 'axial' ? 'Y' : this.sliceState.axis === 'sagittal' ? 'X' : 'Z';
      this.sliceReadout.textContent = `${axisChar} = ${cmVal} cm`;
    }

    const baseEntries = this.scene3D.getBaseEntries();
    if (baseEntries.length === 0) return;

    // Resolve active Normal Variations BEFORE slicing so absent/replaced standard meshes
    // are completely excluded from CT/MRI/US and Atlas cross-sections.
    const resolved = this.variationManager.resolve(
      baseEntries,
      this.scene3D.getBaseById(),
      this.scene3D.getClippingPlanes(),
    );
    this.scene3D.setVariationState(
      resolved.variantEntries,
      resolved.suppressedIds,
      resolved.ghostEntries,
      this.variationManager.ghostEnabled,
    );
    // Re-apply visibility/highlight so newly mounted variant meshes immediately respect layer/hover/select states
    this.scene3D.applyVisibilityAndHighlight(
      this.visibility,
      this.hoveredId,
      this.selectedId,
      this.isolatedId,
      this.hiddenIds,
    );

    // Sync active variation banner & toolbar count badge
    const activeVarCount = this.variationManager.getActiveCount();
    this.variationsToggleBadge.textContent = String(activeVarCount);
    this.variationsToggleBadge.classList.toggle('hidden', activeVarCount === 0);
    this.activeVarBanner.classList.toggle('hidden', activeVarCount === 0);
    if (activeVarCount > 0) {
      this.activeVarCountText.textContent = `활성 변이 ${activeVarCount}개`;
      this.activeVarGhostBtn.classList.toggle('active', this.variationManager.ghostEnabled);
      this.activeVarGhostBtn.style.display = resolved.suppressedIds.size > 0 ? 'inline-flex' : 'none';
    }

    const roi = getModuleROI(this.activeModule, this.sliceState.axis);
    const { basis, slices, allSlices, skinEnvelope } = computeCrossSection(
      resolved.activeEntries,
      this.sliceState.axis,
      this.sliceState.position,
      this.sliceState.flipped,
      this.activeModule,
    );
    this.currentAllSlices = allSlices;

    const ghostSlices: SlicedStructure[] = [];
    if (this.variationManager.ghostEnabled && resolved.ghostEntries.length > 0) {
      for (const ge of resolved.ghostEntries) {
        const gs = sliceEntry(ge, basis);
        if (gs) ghostSlices.push(gs);
      }
    }

    const modTag =
      this.modalitySettings.modality === 'mri'
        ? this.modalitySettings.mriSequence === 't1'
          ? 'MRI T1'
          : 'MRI T2-FS'
        : this.modalitySettings.modality === 'ct'
          ? this.modalitySettings.ctWindow === 'bone'
            ? 'CT Bone'
            : 'CT Soft'
          : this.modalitySettings.modality === 'us'
            ? 'US MSK'
            : 'Atlas';

    const useEn = this.useEnTerms();
    const regionTag = `${useEn ? MODULE_META[this.activeModule].regionTagEn : MODULE_META[this.activeModule].regionTag}(${useEn ? (this.mirrored ? 'L' : 'R') : this.mirrored ? '좌' : '우'})`;
    const axisSub = useEn
      ? basis.alignmentTagEn
        ? `(${AXIS_EN[this.sliceState.axis]} · ${basis.alignmentTagEn})`
        : `(${AXIS_EN[this.sliceState.axis]})`
      : basis.alignmentTagKo
        ? `(${AXIS_EN[this.sliceState.axis]} · ${basis.alignmentTagKo})`
        : `(${AXIS_EN[this.sliceState.axis]} · ${AXIS_LABELS[this.sliceState.axis]})`;
    this.section2D.setROI(roi, this.activeModule);
    this.section2D.setSliceProgress(positionToProgress(this.sliceState.axis, this.sliceState.position, this.activeModule));
    this.section2D.setHeaderInfo(
      `${formatLevelLabel(levelLabel, useEn)} · ${regionTag} / ${modTag}`,
      axisSub,
    );

    this.scene3D.applySlice(this.sliceState, basis, slices, roi);
    this.section2D.update(
      basis,
      slices,
      allSlices,
      skinEnvelope,
      this.hoveredId,
      this.selectedId,
      ghostSlices,
    );

    if (this.layersPopoverOpen) {
      this.renderCompartmentFilters();
    }
    if (this.variationsPopoverOpen) {
      this.renderVariationsPopover();
    }

    this.updateInfoCard();
  }

  public dispose(): void {
    if (this.syncRafId !== 0) cancelAnimationFrame(this.syncRafId);
    window.removeEventListener('keydown', this.onKeyDown);
    document.removeEventListener('click', this.onDocClick);
    this.realMriWorkspace?.dispose();
    this.realMriWorkspace = null;
    this.variationManager.dispose();
    this.section2D.dispose();
    this.scene3D.dispose();
  }
}
