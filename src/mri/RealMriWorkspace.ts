import type { AtlasModule, LabelLang } from '../anatomy/types.ts';
import { MriScene3D, type MriCameraPreset } from './MriScene3D.ts';
import { getAxisSliceCount, MriSliceCanvas } from './MriSliceCanvas.ts';
import { checkUrlBundleExists, loadMriBundleFromFiles, loadMriBundleFromUrl } from './MriVolumeLoader.ts';
import {
  MRI_SYSTEM_META,
  MRI_SYSTEM_ORDER,
  type LoadedMriBundle,
  type MriAxis,
  type MriOverlayMode,
  type MriStructureMeta,
  type MriSystem,
  type MriToolMode,
} from './types.ts';

export interface RealMriWorkspaceCallbacks {
  onSwitchAtlasModule: (mod: AtlasModule) => void;
}

const ATLAS_TABS: Array<{ id: AtlasModule; label: string; short: string; labelEn: string; shortEn: string }> = [
  { id: 'lower_limb', label: '하지 전체', short: '하지', labelEn: 'Lower Limb', shortEn: 'Limb' },
  { id: 'hip', label: '고관절', short: '고관절', labelEn: 'Hip', shortEn: 'Hip' },
  { id: 'knee', label: '무릎', short: '무릎', labelEn: 'Knee', shortEn: 'Knee' },
  { id: 'ankle', label: '발목', short: '발목', labelEn: 'Ankle', shortEn: 'Ankle' },
];

const AXIS_META: Record<MriAxis, { en: string; ko: string }> = {
  axial: { en: 'Axial', ko: '축상' },
  sagittal: { en: 'Sagittal', ko: '시상' },
  coronal: { en: 'Coronal', ko: '관상' },
};

const MRI_CAM_LABELS: Record<MriCameraPreset, { en: string; ko: string }> = {
  anterior: { en: 'Ant', ko: '앞 A' },
  posterior: { en: 'Post', ko: '뒤 P' },
  lateral: { en: 'Lat', ko: '외 L' },
  medial: { en: 'Med', ko: '내 M' },
  reset: { en: '초기화', ko: '초기화' },
};

const MRI_PRESET_LABELS_EN: Record<string, string> = {
  distal_femur: 'Distal Femur',
  patellofemoral: 'Patellofemoral',
  meniscus: 'Meniscus',
  tibial_plateau: 'Tibial Plateau',
  fibula_head: 'Fibular Head',
  lateral: 'Lateral',
  center: 'ACL / PCL',
  medial: 'Medial',
  anterior: 'Anterior',
  mid_joint: 'Mid-Joint',
  posterior: 'Posterior',
};

const MRI_LANG_ORDER: LabelLang[] = ['en', 'both', 'ko'];
const MRI_LANG_LABELS: Record<LabelLang, string> = {
  en: 'EN',
  both: 'EN·한',
  ko: '한글',
};

const WL_PRESETS = [
  { id: 'default', label: '표준', w: 226, l: 126 },
  { id: 'cartilage', label: '연골', w: 165, l: 138 },
  { id: 'bone', label: '뼈/인대', w: 140, l: 96 },
  { id: 'contrast', label: '고대비', w: 110, l: 122 },
];

export class RealMriWorkspace {
  public readonly el: HTMLElement;
  private readonly vp3d: HTMLElement;
  private readonly panel2d: HTMLElement;
  private readonly scene3D: MriScene3D;
  private readonly slice2D: MriSliceCanvas;

  private bundle: LoadedMriBundle | null = null;
  private currentSourceKey = 'spl';
  private aiBundleAvailable = false;

  private axis: MriAxis = 'axial';
  private sliceIndices: Record<MriAxis, number> = { axial: 43, sagittal: 134, coronal: 151 };
  private windowWidth = 226;
  private windowLevel = 126;
  private overlayMode: MriOverlayMode = 'both';
  private overlayOpacity = 0.42;
  private showCrosshair = true;
  private labelLang: LabelLang = 'en';
  private showSlicePlane3D = true;
  private clipEnabled = true;
  private clipFlipped = false;
  private toolMode: MriToolMode = 'slice';
  private focus2D = false;

  private hiddenSystems = new Set<MriSystem>();
  private hiddenLabelIds = new Set<number>();
  private isolatedLabelId: number | null = null;
  private hoveredLabelId: number | null = null;
  private selectedLabelId: number | null = null;

  // DOM refs
  private loadingEl: HTMLElement;
  private loadingText: HTMLElement;
  private loadingFill: HTMLElement;
  private systemDock: HTMLElement;
  private moduleTabRefs: Array<{ btn: HTMLButtonElement; tab: (typeof ATLAS_TABS)[number]; compact: boolean }> = [];
  private camBtns = new Map<MriCameraPreset, HTMLButtonElement>();
  private axisBtns = new Map<MriAxis, HTMLButtonElement>();
  private sliceSlider: HTMLInputElement;
  private sliceReadout: HTMLElement;
  private presetStrip: HTMLElement;
  private planeToggleBtn: HTMLButtonElement;
  private clipToggleBtn: HTMLButtonElement;
  private flipBtn: HTMLButtonElement;

  private datasetSelect: HTMLSelectElement;
  private fileInput: HTMLInputElement;
  private searchInput: HTMLInputElement;
  private searchDropdown: HTMLElement;
  private toolSliceBtn: HTMLButtonElement;
  private toolPanBtn: HTMLButtonElement;
  private focusBtn: HTMLButtonElement;
  private guideModal: HTMLElement;

  private wSlider: HTMLInputElement;
  private lSlider: HTMLInputElement;
  private wVal: HTMLElement;
  private lVal: HTMLElement;
  private overlayBtns = new Map<MriOverlayMode, HTMLButtonElement>();
  private opacitySlider: HTMLInputElement;
  private opacityVal: HTMLElement;
  private crosshairBtn: HTMLButtonElement;
  private langCycleBtn: HTMLButtonElement;
  private sourceBadge: HTMLElement;

  private infoCard: HTMLElement;
  private infoSwatch: HTMLElement;
  private infoKo: HTMLElement;
  private infoEn: HTMLElement;
  private infoMeta: HTMLElement;
  private isolateBtn: HTMLButtonElement;
  private hideBtn: HTMLButtonElement;
  private jumpBtn: HTMLButtonElement;
  private tooltip: HTMLElement;

  constructor(parent: HTMLElement, private readonly callbacks: RealMriWorkspaceCallbacks) {
    this.el = document.createElement('div');
    this.el.className = 'app-shell mri-workspace';
    parent.appendChild(this.el);

    this.vp3d = document.createElement('div');
    this.vp3d.className = 'viewport-3d';
    const resizer = document.createElement('div');
    resizer.className = 'split-resizer';
    resizer.title = '드래그하여 3D / 2D 비율 조절';
    this.bindResizer(resizer);
    this.panel2d = document.createElement('div');
    this.panel2d.className = 'panel-2d mri-panel-2d';
    this.el.append(this.vp3d, resizer, this.panel2d);

    // Loading overlay
    this.loadingEl = document.createElement('div');
    this.loadingEl.className = 'loading-overlay';
    this.loadingEl.innerHTML = `
      <div class="loading-box glass">
        <div class="loading-spinner"></div>
        <div class="loading-title">실제 무릎 MRI 데이터 로딩 중</div>
        <div class="loading-sub" data-ref="text">SPL Knee Atlas 볼륨 및 3D 메쉬 준비...</div>
        <div class="loading-bar"><div class="loading-bar-fill" data-ref="fill"></div></div>
      </div>
    `;
    this.loadingText = this.loadingEl.querySelector('[data-ref="text"]')!;
    this.loadingFill = this.loadingEl.querySelector('[data-ref="fill"]')!;
    this.el.appendChild(this.loadingEl);

    // ==================== 3D Viewport Chrome ====================
    const topBar = document.createElement('div');
    topBar.className = 'top-bar';

    const brand = document.createElement('div');
    brand.className = 'brand-chip glass';
    brand.innerHTML = `<span class="brand-dot mri-dot"></span><span class="brand-title">AnatoSlice</span><span class="brand-sub">실제 MRI 실험실</span>`;
    topBar.appendChild(brand);

    topBar.appendChild(this.buildModuleSwitcher(false));

    const camChips = document.createElement('div');
    camChips.className = 'cam-chips glass';
    const cams: MriCameraPreset[] = ['anterior', 'posterior', 'lateral', 'medial', 'reset'];
    for (const id of cams) {
      const btn = document.createElement('button');
      btn.className = 'chip-btn';
      btn.textContent = MRI_CAM_LABELS[id].en;
      btn.addEventListener('click', () => this.scene3D.setCameraPreset(id));
      camChips.appendChild(btn);
      this.camBtns.set(id, btn);
    }
    topBar.appendChild(camChips);

    const planeChips = document.createElement('div');
    planeChips.className = 'cam-chips glass';
    this.planeToggleBtn = document.createElement('button');
    this.planeToggleBtn.className = 'chip-btn active';
    this.planeToggleBtn.textContent = '3D 단면';
    this.planeToggleBtn.title = '3D 내부 실제 MRI 영상 평면 표시 토글';
    this.planeToggleBtn.addEventListener('click', () => {
      this.showSlicePlane3D = !this.showSlicePlane3D;
      this.planeToggleBtn.classList.toggle('active', this.showSlicePlane3D);
      this.syncState();
    });

    this.clipToggleBtn = document.createElement('button');
    this.clipToggleBtn.className = 'chip-btn active';
    this.clipToggleBtn.textContent = '절단';
    this.clipToggleBtn.title = '3D 메쉬 절단 평면 토글';
    this.clipToggleBtn.addEventListener('click', () => {
      this.clipEnabled = !this.clipEnabled;
      this.clipToggleBtn.classList.toggle('active', this.clipEnabled);
      this.syncState();
    });

    this.flipBtn = document.createElement('button');
    this.flipBtn.className = 'chip-btn';
    this.flipBtn.textContent = '반전';
    this.flipBtn.title = '절단 방향 반전';
    this.flipBtn.addEventListener('click', () => {
      this.clipFlipped = !this.clipFlipped;
      this.flipBtn.classList.toggle('active', this.clipFlipped);
      this.syncState();
    });
    planeChips.append(this.planeToggleBtn, this.clipToggleBtn, this.flipBtn);
    topBar.appendChild(planeChips);
    this.vp3d.appendChild(topBar);

    // Left System Filter Dock
    this.systemDock = document.createElement('div');
    this.systemDock.className = 'layer-dock glass mri-system-dock';
    this.vp3d.appendChild(this.systemDock);

    // Bottom Slice Dock
    const sliceDock = document.createElement('div');
    sliceDock.className = 'slice-dock glass';
    const row1 = document.createElement('div');
    row1.className = 'slice-row1';
    const axisTabs = document.createElement('div');
    axisTabs.className = 'axis-tabs';
    for (const ax of ['axial', 'sagittal', 'coronal'] as MriAxis[]) {
      const b = document.createElement('button');
      b.className = `axis-tab${ax === this.axis ? ' active' : ''}`;
      b.textContent = AXIS_META[ax].en;
      b.addEventListener('click', () => this.setAxis(ax));
      axisTabs.appendChild(b);
      this.axisBtns.set(ax, b);
    }
    this.sliceReadout = document.createElement('span');
    this.sliceReadout.className = 'slice-readout';
    this.sliceReadout.textContent = 'Slice --/--';
    row1.append(axisTabs, this.sliceReadout);

    this.sliceSlider = document.createElement('input');
    this.sliceSlider.type = 'range';
    this.sliceSlider.className = 'slice-slider';
    this.sliceSlider.min = '0';
    this.sliceSlider.max = '119';
    this.sliceSlider.value = String(this.sliceIndices.axial);
    this.sliceSlider.addEventListener('input', () => {
      this.sliceIndices[this.axis] = Number(this.sliceSlider.value);
      this.syncState();
    });

    this.presetStrip = document.createElement('div');
    this.presetStrip.className = 'preset-strip';
    sliceDock.append(row1, this.sliceSlider, this.presetStrip);
    this.vp3d.appendChild(sliceDock);

    // ==================== 2D Panel Chrome ====================
    const toolbar = document.createElement('div');
    toolbar.className = 'imios-toolbar mri-toolbar';

    toolbar.appendChild(this.buildModuleSwitcher(true));

    // Dataset selector
    this.datasetSelect = document.createElement('select');
    this.datasetSelect.className = 'mri-dataset-select';
    this.datasetSelect.title = '세그멘테이션 데이터셋 선택';
    this.datasetSelect.addEventListener('change', () => {
      const v = this.datasetSelect.value;
      if (v === 'spl') void this.loadFromUrl('/mri/knee', 'spl');
      else if (v === 'ai') void this.loadFromUrl('/mri/knee_ai', 'ai');
    });
    this.rebuildDatasetOptions();

    const importBtn = document.createElement('button');
    importBtn.className = 'imios-icon-btn mri-import-btn';
    importBtn.textContent = 'Kaggle 번들 불러오기';
    importBtn.title = 'Kaggle 노트북에서 내보낸 manifest.json, volume.u8.gz, labels.u8.gz, knee_seg.glb 파일 선택';
    importBtn.addEventListener('click', () => this.fileInput.click());

    this.fileInput = document.createElement('input');
    this.fileInput.type = 'file';
    this.fileInput.multiple = true;
    this.fileInput.accept = '.json,.gz,.glb';
    this.fileInput.style.display = 'none';
    this.fileInput.addEventListener('change', () => {
      if (this.fileInput.files && this.fileInput.files.length > 0) {
        void this.loadFromFiles(this.fileInput.files);
      }
      this.fileInput.value = '';
    });

    const guideBtn = document.createElement('button');
    guideBtn.className = 'imios-icon-btn';
    guideBtn.textContent = '가이드';
    guideBtn.title = 'Kaggle GPU AI 세그멘테이션 실행 방법';
    guideBtn.addEventListener('click', () => this.guideModal.classList.remove('hidden'));

    // Search
    const searchBox = document.createElement('div');
    searchBox.className = 'search-box mri-search-box';
    searchBox.innerHTML = `<svg class="search-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="9" r="5.5"/><path d="m13.5 13.5 3.5 3.5" stroke-linecap="round"/></svg>`;
    this.searchInput = document.createElement('input');
    this.searchInput.type = 'search';
    this.searchInput.className = 'search-input';
    this.searchInput.placeholder = '해부 구조물 검색 (Femur, ACL 등)...';
    this.searchInput.addEventListener('input', () => this.renderSearchResults());
    this.searchInput.addEventListener('focus', () => this.renderSearchResults());
    this.searchDropdown = document.createElement('div');
    this.searchDropdown.className = 'search-dropdown hidden';
    searchBox.append(this.searchInput, this.searchDropdown);

    // Tools
    const toolGroup = document.createElement('div');
    toolGroup.className = 'imios-tool-group';
    this.toolSliceBtn = document.createElement('button');
    this.toolSliceBtn.className = 'imios-icon-btn active';
    this.toolSliceBtn.textContent = '단면';
    this.toolSliceBtn.title = '드래그/휠로 슬라이스 이동';
    this.toolSliceBtn.addEventListener('click', () => {
      this.toolMode = 'slice';
      this.syncToolBtns();
      this.syncState();
    });
    this.toolPanBtn = document.createElement('button');
    this.toolPanBtn.className = 'imios-icon-btn';
    this.toolPanBtn.textContent = '이동';
    this.toolPanBtn.title = '드래그로 이동 · 휠로 확대/축소';
    this.toolPanBtn.addEventListener('click', () => {
      this.toolMode = 'pan';
      this.syncToolBtns();
      this.syncState();
    });
    this.focusBtn = document.createElement('button');
    this.focusBtn.className = 'imios-icon-btn';
    this.focusBtn.textContent = '확대';
    this.focusBtn.title = '2D MPR 전체 화면 토글';
    this.focusBtn.addEventListener('click', () => {
      this.focus2D = !this.focus2D;
      this.el.classList.toggle('focus-2d', this.focus2D);
      this.focusBtn.classList.toggle('active', this.focus2D);
      setTimeout(() => {
        this.slice2D.resize();
        this.scene3D.resize();
      }, 60);
    });
    toolGroup.append(this.toolSliceBtn, this.toolPanBtn, this.focusBtn);

    toolbar.append(this.datasetSelect, importBtn, guideBtn, this.fileInput, searchBox, toolGroup);

    // 2D Controls Bar (W/L + Overlay + Crosshair)
    const ctrlBar = document.createElement('div');
    ctrlBar.className = 'mri-ctrl-bar';

    const wlGroup = document.createElement('div');
    wlGroup.className = 'mri-ctrl-group';
    const wLabel = document.createElement('span');
    wLabel.className = 'mri-ctrl-label';
    wLabel.textContent = 'W';
    this.wSlider = document.createElement('input');
    this.wSlider.type = 'range';
    this.wSlider.min = '20';
    this.wSlider.max = '255';
    this.wSlider.value = String(this.windowWidth);
    this.wSlider.className = 'mri-mini-slider';
    this.wVal = document.createElement('span');
    this.wVal.className = 'mri-ctrl-val';
    this.wVal.textContent = String(this.windowWidth);
    this.wSlider.addEventListener('input', () => {
      this.windowWidth = Number(this.wSlider.value);
      this.wVal.textContent = String(this.windowWidth);
      this.syncState();
    });

    const lLabel = document.createElement('span');
    lLabel.className = 'mri-ctrl-label';
    lLabel.textContent = 'L';
    this.lSlider = document.createElement('input');
    this.lSlider.type = 'range';
    this.lSlider.min = '0';
    this.lSlider.max = '255';
    this.lSlider.value = String(this.windowLevel);
    this.lSlider.className = 'mri-mini-slider';
    this.lVal = document.createElement('span');
    this.lVal.className = 'mri-ctrl-val';
    this.lVal.textContent = String(this.windowLevel);
    this.lSlider.addEventListener('input', () => {
      this.windowLevel = Number(this.lSlider.value);
      this.lVal.textContent = String(this.windowLevel);
      this.syncState();
    });

    wlGroup.append(wLabel, this.wSlider, this.wVal, lLabel, this.lSlider, this.lVal);
    for (const p of WL_PRESETS) {
      const b = document.createElement('button');
      b.className = 'mri-chip';
      b.textContent = p.label;
      b.addEventListener('click', () => {
        const w = p.id === 'default' && this.bundle ? this.bundle.manifest.defaultWindow : p.w;
        const l = p.id === 'default' && this.bundle ? this.bundle.manifest.defaultLevel : p.l;
        this.windowWidth = w;
        this.windowLevel = l;
        this.wSlider.value = String(w);
        this.lSlider.value = String(l);
        this.wVal.textContent = String(w);
        this.lVal.textContent = String(l);
        this.syncState();
      });
      wlGroup.appendChild(b);
    }

    const ovGroup = document.createElement('div');
    ovGroup.className = 'mri-ctrl-group';
    const modes: Array<{ id: MriOverlayMode; label: string }> = [
      { id: 'both', label: '채우기+윤곽' },
      { id: 'contour', label: '윤곽선' },
      { id: 'fill', label: '채우기' },
      { id: 'off', label: '원본 MRI' },
    ];
    for (const m of modes) {
      const b = document.createElement('button');
      b.className = `mri-chip${m.id === this.overlayMode ? ' active' : ''}`;
      b.textContent = m.label;
      b.addEventListener('click', () => {
        this.overlayMode = m.id;
        for (const [k, btn] of this.overlayBtns) btn.classList.toggle('active', k === m.id);
        this.syncState();
      });
      ovGroup.appendChild(b);
      this.overlayBtns.set(m.id, b);
    }

    this.opacitySlider = document.createElement('input');
    this.opacitySlider.type = 'range';
    this.opacitySlider.min = '0';
    this.opacitySlider.max = '100';
    this.opacitySlider.value = String(Math.round(this.overlayOpacity * 100));
    this.opacitySlider.className = 'mri-mini-slider';
    this.opacityVal = document.createElement('span');
    this.opacityVal.className = 'mri-ctrl-val';
    this.opacityVal.textContent = `${Math.round(this.overlayOpacity * 100)}%`;
    this.opacitySlider.addEventListener('input', () => {
      const pct = Number(this.opacitySlider.value);
      this.overlayOpacity = pct / 100;
      this.opacityVal.textContent = `${pct}%`;
      this.syncState();
    });

    this.crosshairBtn = document.createElement('button');
    this.crosshairBtn.className = 'mri-chip active';
    this.crosshairBtn.textContent = '십자선';
    this.crosshairBtn.addEventListener('click', () => {
      this.showCrosshair = !this.showCrosshair;
      this.crosshairBtn.classList.toggle('active', this.showCrosshair);
      this.syncState();
    });

    this.langCycleBtn = document.createElement('button');
    this.langCycleBtn.className = 'mri-chip';
    this.langCycleBtn.textContent = MRI_LANG_LABELS[this.labelLang];
    this.langCycleBtn.title = '해부 용어 전환 (EN / EN·한 / 한글)';
    this.langCycleBtn.addEventListener('click', () => {
      const next = MRI_LANG_ORDER[(MRI_LANG_ORDER.indexOf(this.labelLang) + 1) % MRI_LANG_ORDER.length];
      this.labelLang = next;
      this.syncAnatomicalTermUI();
    });

    ovGroup.append(this.opacitySlider, this.opacityVal, this.crosshairBtn, this.langCycleBtn);
    ctrlBar.append(wlGroup, ovGroup);

    // 2D Canvas Host
    const canvasHost = document.createElement('div');
    canvasHost.className = 'mri-canvas-host';

    // Footer Source Badge
    const footer = document.createElement('div');
    footer.className = 'mri-footer';
    this.sourceBadge = document.createElement('span');
    this.sourceBadge.textContent = 'Harvard SPL Knee Atlas · 3D Slicer License';
    const hint = document.createElement('span');
    hint.textContent = '휠: 슬라이스 · Ctrl+휠: 확대/축소 · Shift+드래그: 이동 · 더블클릭: 초기화';
    footer.append(this.sourceBadge, hint);

    this.panel2d.append(toolbar, ctrlBar, canvasHost, footer);

    // Info Card (shared floating card)
    this.infoCard = document.createElement('div');
    this.infoCard.className = 'info-card glass hidden mri-info-card';
    this.infoCard.innerHTML = `
      <div class="info-head">
        <span class="info-swatch" data-ref="swatch"></span>
        <div class="info-titles">
          <div class="info-ko" data-ref="ko"></div>
          <div class="info-en" data-ref="en"></div>
        </div>
        <button class="info-close" data-ref="close" title="선택 해제">×</button>
      </div>
      <div class="info-meta" data-ref="meta"></div>
      <div class="info-actions">
        <button class="info-action-btn" data-ref="isolate">단독 보기</button>
        <button class="info-action-btn" data-ref="hide">숨기기</button>
        <button class="info-action-btn" data-ref="jump">중심 이동</button>
      </div>
    `;
    this.infoSwatch = this.infoCard.querySelector('[data-ref="swatch"]')!;
    this.infoKo = this.infoCard.querySelector('[data-ref="ko"]')!;
    this.infoEn = this.infoCard.querySelector('[data-ref="en"]')!;
    this.infoMeta = this.infoCard.querySelector('[data-ref="meta"]')!;
    this.isolateBtn = this.infoCard.querySelector('[data-ref="isolate"]')!;
    this.hideBtn = this.infoCard.querySelector('[data-ref="hide"]')!;
    this.jumpBtn = this.infoCard.querySelector('[data-ref="jump"]')!;
    this.infoCard.querySelector('[data-ref="close"]')!.addEventListener('click', () => {
      this.selectedLabelId = null;
      this.isolatedLabelId = null;
      this.syncState();
      this.updateInfoCard();
    });
    this.isolateBtn.addEventListener('click', () => {
      if (this.selectedLabelId === null) return;
      this.isolatedLabelId = this.isolatedLabelId === this.selectedLabelId ? null : this.selectedLabelId;
      this.syncState();
      this.updateInfoCard();
    });
    this.hideBtn.addEventListener('click', () => {
      if (this.selectedLabelId === null) return;
      if (this.hiddenLabelIds.has(this.selectedLabelId)) this.hiddenLabelIds.delete(this.selectedLabelId);
      else this.hiddenLabelIds.add(this.selectedLabelId);
      this.syncState();
      this.updateInfoCard();
    });
    this.jumpBtn.addEventListener('click', () => {
      if (this.selectedLabelId === null || !this.bundle) return;
      const s = this.bundle.byLabelId.get(this.selectedLabelId);
      if (s) this.jumpToStructure(s);
    });
    this.el.appendChild(this.infoCard);

    // Floating hover tooltip
    this.tooltip = document.createElement('div');
    this.tooltip.className = 'mri-tooltip hidden';
    this.el.appendChild(this.tooltip);

    // Kaggle Guide Modal
    this.guideModal = document.createElement('div');
    this.guideModal.className = 'mri-modal-backdrop hidden';
    this.guideModal.innerHTML = `
      <div class="mri-modal glass">
        <div class="mri-modal-head">
          <h3>Kaggle GPU 무릎 MRI AI 세그멘테이션 가이드</h3>
          <button class="info-close" data-ref="close-modal">×</button>
        </div>
        <div class="mri-modal-body">
          <p>로컬 서버가 CPU 전용(RAM 4GB)이므로, 딥러닝 추론은 무료 Kaggle GPU 노트북에서 수행하고 결과 번들만 AnatoSlice로 불러옵니다.</p>
          <ol>
            <li><strong>Kaggle New Notebook</strong> 생성 → <code>notebooks/kaggle_knee_mri_segmentation.ipynb</code> 업로드</li>
            <li>우측 Settings: <strong>Accelerator = GPU T4 x2 / P100</strong>, <strong>Internet = On</strong></li>
            <li>전체 실행 → <code>aagatti/nnunet_knee</code>(뼈·연골·반월상연골 9종) 추론 및 SPL 대비 Dice/IoU 자동 평가</li>
            <li>Output에서 <code>anatoslice_knee_ai_bundle.zip</code> 다운로드 후 압축 해제</li>
            <li>이 화면 상단의 <strong>Kaggle 번들 불러오기</strong> 버튼으로 4개 파일(<code>manifest.json</code>, <code>volume.u8.gz</code>, <code>labels.u8.gz</code>, <code>knee_seg.glb</code>)을 모두 선택!</li>
          </ol>
          <p class="mri-modal-note">자세한 내용은 저장소의 <code>notebooks/README_KAGGLE.md</code>를 참고하세요.</p>
        </div>
      </div>
    `;
    this.guideModal.querySelector('[data-ref="close-modal"]')!.addEventListener('click', () => {
      this.guideModal.classList.add('hidden');
    });
    this.guideModal.addEventListener('click', (e) => {
      if (e.target === this.guideModal) this.guideModal.classList.add('hidden');
    });
    this.el.appendChild(this.guideModal);

    // Click outside search closes dropdown
    document.addEventListener('pointerdown', this.onDocPointerDown);

    // Create 3D & 2D viewers
    this.scene3D = new MriScene3D(this.vp3d, {
      onHover: (lbl, cx, cy) => this.handleHover(lbl, cx, cy),
      onSelect: (lbl) => this.handleSelect(lbl),
    });
    this.slice2D = new MriSliceCanvas(canvasHost, {
      onHover: (lbl, cx, cy) => this.handleHover(lbl, cx, cy),
      onSelect: (lbl) => this.handleSelect(lbl),
      onSliceStep: (delta) => this.stepSlice(delta),
    });

    // Check optional AI bundle and load SPL baseline
    this.syncAnatomicalTermUI();
    void this.initData();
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
      const totalW = this.el.clientWidth || window.innerWidth;
      const maxPanelW = Math.max(360, Math.min(totalW * 0.82, totalW - 240));
      const nextPanelW = Math.max(360, Math.min(maxPanelW, totalW - e.clientX));
      this.panel2d.style.width = `${Math.round(nextPanelW)}px`;
      this.panel2d.style.maxWidth = 'none';
      this.scene3D.resize();
      this.slice2D.resize();
    });
    const end = () => {
      if (!dragging) return;
      dragging = false;
      resizer.classList.remove('dragging');
      document.body.style.cursor = '';
      this.scene3D.resize();
      this.slice2D.resize();
    };
    resizer.addEventListener('pointerup', end);
    resizer.addEventListener('pointercancel', end);
  }

  private useEnTerms(): boolean {
    return this.labelLang !== 'ko';
  }

  private syncAnatomicalTermUI(): void {
    const useEn = this.useEnTerms();
    this.langCycleBtn.textContent = MRI_LANG_LABELS[this.labelLang];
    for (const ref of this.moduleTabRefs) {
      ref.btn.textContent = useEn
        ? ref.compact
          ? ref.tab.shortEn
          : ref.tab.labelEn
        : ref.compact
          ? ref.tab.short
          : ref.tab.label;
    }
    for (const [id, btn] of this.camBtns) {
      btn.textContent = useEn ? MRI_CAM_LABELS[id].en : MRI_CAM_LABELS[id].ko;
    }
    for (const [ax, btn] of this.axisBtns) {
      btn.textContent = useEn ? AXIS_META[ax].en : AXIS_META[ax].ko;
    }
    this.rebuildSystemDock();
    this.rebuildPresets();
    this.updateInfoCard();
    if (!this.searchDropdown.classList.contains('hidden')) {
      this.renderSearchResults();
    }
  }

  private buildModuleSwitcher(compact: boolean): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = `module-switcher${compact ? ' compact' : ' glass'}`;
    for (const tab of ATLAS_TABS) {
      const b = document.createElement('button');
      b.className = 'module-tab-btn';
      b.textContent = compact ? tab.shortEn : tab.labelEn;
      b.addEventListener('click', () => this.callbacks.onSwitchAtlasModule(tab.id));
      wrap.appendChild(b);
      this.moduleTabRefs.push({ btn: b, tab, compact });
    }
    const active = document.createElement('button');
    active.className = 'module-tab-btn module-tab-mri active';
    active.textContent = compact ? 'MRI실제' : '실제 MRI';
    wrap.appendChild(active);
    return wrap;
  }

  private rebuildDatasetOptions(): void {
    this.datasetSelect.innerHTML = '';
    const optSpl = document.createElement('option');
    optSpl.value = 'spl';
    optSpl.textContent = 'SPL 전문가 (48)';
    this.datasetSelect.appendChild(optSpl);

    if (this.aiBundleAvailable) {
      const optAi = document.createElement('option');
      optAi.value = 'ai';
      optAi.textContent = 'Kaggle AI (/mri/knee_ai)';
      this.datasetSelect.appendChild(optAi);
    }
    if (this.currentSourceKey === 'local') {
      const optLoc = document.createElement('option');
      optLoc.value = 'local';
      optLoc.textContent = `로컬 번들 (${this.bundle?.manifest.structures.length ?? 0})`;
      this.datasetSelect.appendChild(optLoc);
    }
    this.datasetSelect.value = this.currentSourceKey;
  }

  private async initData(): Promise<void> {
    const loadPromise = this.loadFromUrl('/mri/knee', 'spl');
    const aiCheck = checkUrlBundleExists('/mri/knee_ai').then((ok) => {
      this.aiBundleAvailable = ok;
      this.rebuildDatasetOptions();
    });
    await Promise.all([loadPromise, aiCheck]);
  }

  private showLoading(pct: number, text: string): void {
    this.loadingEl.classList.remove('hidden', 'done');
    this.loadingEl.style.display = 'flex';
    this.loadingText.textContent = text;
    this.loadingFill.style.width = `${Math.max(5, Math.min(100, pct))}%`;
  }

  private hideLoading(): void {
    this.loadingEl.classList.add('hidden', 'done');
    this.loadingEl.style.display = 'none';
  }

  private async loadFromUrl(url: string, key: string): Promise<void> {
    try {
      this.showLoading(10, `${url} 로딩 중...`);
      const next = await loadMriBundleFromUrl(url, (p, t) => this.showLoading(p, t));
      await this.applyLoadedBundle(next, key);
    } catch (err) {
      this.showLoading(100, `오류: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  private async loadFromFiles(files: FileList): Promise<void> {
    try {
      this.showLoading(15, 'Kaggle 로컬 번들 읽는 중...');
      const next = await loadMriBundleFromFiles(files, (p, t) => this.showLoading(p, t));
      await this.applyLoadedBundle(next, 'local');
    } catch (err) {
      alert(`번들 불러오기 실패:\n${err instanceof Error ? err.message : String(err)}`);
      this.hideLoading();
    }
  }

  private async applyLoadedBundle(next: LoadedMriBundle, key: string): Promise<void> {
    if (this.bundle) this.bundle.dispose();
    this.bundle = next;
    this.currentSourceKey = key;
    this.hiddenSystems.clear();
    this.hiddenLabelIds.clear();
    this.isolatedLabelId = null;
    this.hoveredLabelId = null;
    this.selectedLabelId = null;

    const m = next.manifest;
    this.windowWidth = m.defaultWindow;
    this.windowLevel = m.defaultLevel;
    this.wSlider.value = String(this.windowWidth);
    this.lSlider.value = String(this.windowLevel);
    this.wVal.textContent = String(this.windowWidth);
    this.lVal.textContent = String(this.windowLevel);

    const [nx, ny, nz] = m.dims;
    this.sliceIndices = {
      axial: m.presets.axial.find((p) => p.id === 'meniscus')?.slice ?? m.presets.axial[0]?.slice ?? Math.floor(nz / 2),
      sagittal: m.presets.sagittal.find((p) => p.id === 'center')?.slice ?? m.presets.sagittal[0]?.slice ?? Math.floor(nx / 2),
      coronal: m.presets.coronal.find((p) => p.id === 'mid_joint')?.slice ?? m.presets.coronal[0]?.slice ?? Math.floor(ny / 2),
    };

    this.sourceBadge.textContent = `${m.sourceName} · ${m.dims.join('×')} · ${m.structures.length}개 구조물`;
    this.rebuildDatasetOptions();
    this.rebuildSystemDock();
    this.rebuildPresets();
    this.syncSliderBounds();

    this.slice2D.setBundle(next);
    this.syncState();

    this.showLoading(92, '3D 메쉬 초기화...');
    await this.scene3D.loadBundle(next);
    this.syncState();
    this.updateInfoCard();
    this.hideLoading();
  }

  private rebuildSystemDock(): void {
    this.systemDock.innerHTML = '';
    if (!this.bundle) return;

    const counts = new Map<MriSystem, number>();
    for (const s of this.bundle.manifest.structures) {
      counts.set(s.system, (counts.get(s.system) ?? 0) + 1);
    }

    const title = document.createElement('div');
    title.className = 'dock-title';
    title.textContent = `계통 필터 (${this.bundle.manifest.structures.length})`;
    this.systemDock.appendChild(title);

    const useEn = this.useEnTerms();
    for (const sys of MRI_SYSTEM_ORDER) {
      const cnt = counts.get(sys) ?? 0;
      if (cnt === 0) continue;
      const meta = MRI_SYSTEM_META[sys];
      const btn = document.createElement('button');
      btn.className = `layer-btn${this.hiddenSystems.has(sys) ? '' : ' active'}`;
      btn.innerHTML = `
        <span class="swatch" style="background:${meta.accent}"></span>
        <span class="layer-name">${useEn ? meta.labelEn : meta.labelKo}</span>
        <span class="layer-count">${cnt}</span>
      `;
      btn.addEventListener('click', () => {
        if (this.hiddenSystems.has(sys)) this.hiddenSystems.delete(sys);
        else this.hiddenSystems.add(sys);
        btn.classList.toggle('active', !this.hiddenSystems.has(sys));
        this.syncState();
      });
      this.systemDock.appendChild(btn);
    }

    const restore = document.createElement('button');
    restore.className = 'restore-all-btn';
    restore.textContent = '모두 표시';
    restore.addEventListener('click', () => {
      this.hiddenSystems.clear();
      this.hiddenLabelIds.clear();
      this.isolatedLabelId = null;
      this.rebuildSystemDock();
      this.syncState();
      this.updateInfoCard();
    });
    this.systemDock.appendChild(restore);
  }

  private rebuildPresets(): void {
    this.presetStrip.innerHTML = '';
    if (!this.bundle) return;
    const list = this.bundle.manifest.presets[this.axis] ?? [];
    const useEn = this.useEnTerms();
    for (const p of list) {
      const b = document.createElement('button');
      b.className = 'preset-btn';
      b.textContent = useEn ? (MRI_PRESET_LABELS_EN[p.id] ?? p.labelKo) : p.labelKo;
      b.title = p.labelKo;
      b.addEventListener('click', () => {
        this.sliceIndices[this.axis] = p.slice;
        this.syncState();
      });
      this.presetStrip.appendChild(b);
    }
  }

  private setAxis(ax: MriAxis): void {
    this.axis = ax;
    for (const [k, btn] of this.axisBtns) btn.classList.toggle('active', k === ax);
    this.rebuildPresets();
    this.syncSliderBounds();
    this.syncState();
  }

  private syncSliderBounds(): void {
    if (!this.bundle) return;
    const max = getAxisSliceCount(this.bundle, this.axis) - 1;
    this.sliceSlider.min = '0';
    this.sliceSlider.max = String(max);
    this.sliceSlider.value = String(this.sliceIndices[this.axis]);
  }

  private stepSlice(delta: number): void {
    if (!this.bundle) return;
    const max = getAxisSliceCount(this.bundle, this.axis) - 1;
    const next = Math.max(0, Math.min(max, this.sliceIndices[this.axis] + delta));
    if (next === this.sliceIndices[this.axis]) return;
    this.sliceIndices[this.axis] = next;
    this.syncState();
  }

  private syncToolBtns(): void {
    this.toolSliceBtn.classList.toggle('active', this.toolMode === 'slice');
    this.toolPanBtn.classList.toggle('active', this.toolMode === 'pan');
  }

  private syncState(): void {
    if (!this.bundle) return;
    const max = getAxisSliceCount(this.bundle, this.axis) - 1;
    const idx = Math.max(0, Math.min(max, Math.round(this.sliceIndices[this.axis])));
    this.sliceIndices[this.axis] = idx;
    this.sliceSlider.value = String(idx);
    const spDepth =
      this.axis === 'axial'
        ? this.bundle.manifest.spacingMm[2]
        : this.axis === 'sagittal'
          ? this.bundle.manifest.spacingMm[0]
          : this.bundle.manifest.spacingMm[1];
    this.sliceReadout.textContent = `${idx + 1}/${max + 1} · ${(idx * spDepth).toFixed(1)} mm`;

    const common = {
      axis: this.axis,
      sliceIndex: idx,
      windowWidth: this.windowWidth,
      windowLevel: this.windowLevel,
      hiddenSystems: this.hiddenSystems,
      hiddenLabelIds: this.hiddenLabelIds,
      isolatedLabelId: this.isolatedLabelId,
      hoveredLabelId: this.hoveredLabelId,
      selectedLabelId: this.selectedLabelId,
    };
    this.slice2D.setState({
      ...common,
      allSliceIndices: this.sliceIndices,
      overlayMode: this.overlayMode,
      overlayOpacity: this.overlayOpacity,
      showCrosshair: this.showCrosshair,
      toolMode: this.toolMode,
    });
    this.scene3D.setState({
      ...common,
      showSlicePlane: this.showSlicePlane3D,
      clipEnabled: this.clipEnabled,
      clipFlipped: this.clipFlipped,
    });
  }

  private handleHover(labelId: number | null, clientX: number, clientY: number): void {
    if (this.hoveredLabelId !== labelId) {
      this.hoveredLabelId = labelId;
      this.syncState();
    }
    if (labelId !== null && this.bundle) {
      const s = this.bundle.byLabelId.get(labelId);
      if (s) {
        const useEn = this.useEnTerms();
        const primary = useEn ? s.nameEn : s.nameKo;
        const secondary = useEn ? s.nameKo : s.nameEn;
        this.tooltip.classList.remove('hidden');
        this.tooltip.innerHTML = `<span class="swatch" style="background:${s.color}"></span><strong>${primary}</strong> <em>${secondary}</em> · ${s.volumeCm3.toFixed(2)} cm³`;
        const tx = Math.min(window.innerWidth - 260, clientX + 14);
        const ty = Math.max(10, clientY - 34);
        this.tooltip.style.left = `${tx}px`;
        this.tooltip.style.top = `${ty}px`;
        return;
      }
    }
    this.tooltip.classList.add('hidden');
  }

  private handleSelect(labelId: number | null): void {
    this.selectedLabelId = labelId;
    if (labelId === null) this.isolatedLabelId = null;
    this.syncState();
    this.updateInfoCard();
  }

  private updateInfoCard(): void {
    if (this.selectedLabelId === null || !this.bundle) {
      this.infoCard.classList.add('hidden');
      return;
    }
    const s = this.bundle.byLabelId.get(this.selectedLabelId);
    if (!s) {
      this.infoCard.classList.add('hidden');
      return;
    }
    const sysMeta = MRI_SYSTEM_META[s.system];
    const useEn = this.useEnTerms();
    this.infoSwatch.style.background = s.color;
    this.infoKo.textContent = useEn ? s.nameEn : s.nameKo;
    this.infoEn.textContent = useEn ? s.nameKo : s.nameEn;
    this.infoMeta.textContent = `${useEn ? `${sysMeta.labelEn} (${sysMeta.labelKo})` : `${sysMeta.labelKo} (${sysMeta.labelEn})`} · 부피 ${s.volumeCm3.toFixed(2)} cm³ · ${s.voxelCount.toLocaleString()} voxels · ${s.triangleCount.toLocaleString()} tris`;
    this.isolateBtn.classList.toggle('active', this.isolatedLabelId === s.labelId);
    this.hideBtn.textContent = this.hiddenLabelIds.has(s.labelId) ? '표시' : '숨기기';
    this.infoCard.classList.remove('hidden');
  }

  private jumpToStructure(s: MriStructureMeta): void {
    this.sliceIndices.sagittal = Math.round(s.centerVoxel[0]);
    this.sliceIndices.coronal = Math.round(s.centerVoxel[1]);
    this.sliceIndices.axial = Math.round(s.centerVoxel[2]);
    this.syncSliderBounds();
    this.syncState();
  }

  private renderSearchResults(): void {
    const q = this.searchInput.value.trim().toLowerCase();
    if (!q || !this.bundle) {
      this.searchDropdown.classList.add('hidden');
      this.searchDropdown.innerHTML = '';
      return;
    }
    const matches = this.bundle.manifest.structures
      .filter((s) => s.nameKo.toLowerCase().includes(q) || s.nameEn.toLowerCase().includes(q))
      .slice(0, 12);
    this.searchDropdown.innerHTML = '';
    if (matches.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'search-empty';
      empty.textContent = '일치하는 구조물이 없습니다.';
      this.searchDropdown.appendChild(empty);
    } else {
      const useEn = this.useEnTerms();
      for (const s of matches) {
        const row = document.createElement('button');
        row.className = 'search-result-row';
        const primary = useEn ? s.nameEn : s.nameKo;
        const secondary = useEn ? s.nameKo : s.nameEn;
        row.innerHTML = `
          <span class="swatch" style="background:${s.color}"></span>
          <span class="search-res-text">
            <span class="search-res-ko">${primary}</span>
            <span class="search-res-en">${secondary} · ${s.volumeCm3.toFixed(1)} cm³</span>
          </span>
        `;
        row.addEventListener('click', () => {
          this.selectedLabelId = s.labelId;
          this.jumpToStructure(s);
          this.updateInfoCard();
          this.searchDropdown.classList.add('hidden');
          this.searchInput.value = '';
        });
        this.searchDropdown.appendChild(row);
      }
    }
    this.searchDropdown.classList.remove('hidden');
  }

  private onDocPointerDown = (e: PointerEvent): void => {
    if (!this.searchDropdown.contains(e.target as Node) && e.target !== this.searchInput) {
      this.searchDropdown.classList.add('hidden');
    }
  };

  public show(): void {
    this.el.classList.remove('hidden');
    this.scene3D.resume();
    setTimeout(() => {
      this.scene3D.resize();
      this.slice2D.resize();
    }, 30);
  }

  public hide(): void {
    this.scene3D.pause();
    this.el.classList.add('hidden');
  }

  public dispose(): void {
    document.removeEventListener('pointerdown', this.onDocPointerDown);
    this.scene3D.dispose();
    this.slice2D.dispose();
    this.bundle?.dispose();
    this.el.remove();
  }
}
