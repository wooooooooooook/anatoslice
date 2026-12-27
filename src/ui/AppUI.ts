import {
  AXIAL_PRESETS,
  SLICE_RANGES,
  applyManifestLandmarks,
  describeSliceLevel,
} from '../anatomy/landmarks.ts';
import {
  SYSTEM_META,
  type AnatomyEntry,
  type AnatomySystem,
  type CTWindow,
  type ImagingModality,
  type LayerVisibility,
  type MRISequence,
  type ModalitySettings,
  type SliceAxis,
  type SliceState,
} from '../anatomy/types.ts';
import { computeCrossSection } from '../slicing/CrossSectionEngine.ts';
import { CrossSection2D } from '../viewer/CrossSection2D.ts';
import { Scene3D, type CameraPreset } from '../viewer/Scene3D.ts';

const LAYER_ORDER: AnatomySystem[] = [
  'skin',
  'bone',
  'ligament',
  'muscle',
  'artery',
  'vein',
  'nerve',
];

const AXIS_LABELS: Record<SliceAxis, string> = {
  axial: '축상 (가로)',
  sagittal: '시상 (좌우)',
  coronal: '관상 (앞뒤)',
};

const MODALITY_LABELS: Record<ImagingModality, string> = {
  atlas: '도감',
  ct: 'CT',
  mri: 'MRI',
  us: 'US',
};

const PRESET_US_ANGLE: Record<string, number> = {
  pelvis: 90,
  hip: 90, // Anterior femoral triangle
  thigh: 90, // Anterior quadriceps / femoral vessels
  knee: 270, // Posterior popliteal fossa
  calf: 270, // Posterior calf / tibial nerve
  ankle: 0, // Medial tarsal tunnel
  foot: 90, // Dorsal foot / dorsalis pedis
};

export class AppUI {
  private readonly scene3D: Scene3D;
  private readonly section2D: CrossSection2D;

  private visibility: LayerVisibility = {
    skin: true,
    bone: true,
    ligament: true,
    muscle: true,
    artery: true,
    vein: true,
    nerve: true,
    muscleSuperficial: true,
    muscleDeep: true,
    muscleTranslucent: false,
  };

  private sliceState: SliceState = {
    enabled: true,
    axis: 'axial',
    position: SLICE_RANGES.axial.defaultPos,
    flipped: false,
  };

  private modalitySettings: ModalitySettings = {
    modality: 'atlas',
    overlayOpacity: 0.35,
    ctWindow: 'soft',
    mriSequence: 't1',
    usAngleDeg: 90,
    usDoppler: false,
  };

  private showLabels2D = true;
  private hoveredId: string | null = null;
  private selectedId: string | null = null;
  private isolatedId: string | null = null;
  private hiddenIds = new Set<string>();
  private syncRafId = 0;

  // DOM refs
  private loadingOverlay: HTMLElement;
  private loadingText: HTMLElement;
  private loadingFill: HTMLElement;

  private layerBtns = new Map<AnatomySystem, HTMLButtonElement>();
  private layerCounts = new Map<AnatomySystem, HTMLElement>();
  private muscleSubBtns: { sup: HTMLButtonElement; deep: HTMLButtonElement; trans: HTMLButtonElement };
  private restoreAllBtn: HTMLButtonElement;

  private sliceToggleBtn: HTMLButtonElement;
  private flipBtn: HTMLButtonElement;
  private axisBtns = new Map<SliceAxis, HTMLButtonElement>();
  private sliceSlider: HTMLInputElement;
  private sliceReadout: HTMLElement;
  private presetStrip: HTMLElement;
  private presetBtns = new Map<string, HTMLButtonElement>();

  private panel2DTitle: HTMLElement;
  private panel2DSub: HTMLElement;
  private labelToggleBtn: HTMLButtonElement;
  private sliceCountEl: HTMLElement;

  private modalityBtns = new Map<ImagingModality, HTMLButtonElement>();
  private modalityBar: HTMLElement;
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

  private infoCard: HTMLElement;
  private infoSwatch: HTMLElement;
  private infoNameKo: HTMLElement;
  private infoNameEn: HTMLElement;
  private infoCompartment: HTMLElement;
  private infoSummary: HTMLElement;
  private infoActions: HTMLElement;
  private isolateBtn: HTMLButtonElement;
  private hideBtn: HTMLButtonElement;
  private clearBtn: HTMLButtonElement;

  constructor(private readonly root: HTMLElement) {
    const shell = document.createElement('div');
    shell.className = 'app-shell';

    const vp3d = document.createElement('div');
    vp3d.className = 'viewport-3d';

    const panel2d = document.createElement('aside');
    panel2d.className = 'panel-2d';

    shell.append(vp3d, panel2d);
    this.root.appendChild(shell);

    this.scene3D = new Scene3D(vp3d, {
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
    vp3d.appendChild(this.loadingOverlay);

    // Top bar (brand + camera angle chips)
    const topBar = document.createElement('div');
    topBar.className = 'top-bar';

    const brand = document.createElement('div');
    brand.className = 'brand-chip glass';
    brand.innerHTML = `<span class="brand-dot"></span><span class="brand-title">하지 해부학 3D</span><span class="brand-sub">Z-Anatomy 정밀 스캔</span>`;
    topBar.appendChild(brand);

    const camChips = document.createElement('div');
    camChips.className = 'cam-chips glass';
    const cams: Array<{ id: CameraPreset; label: string }> = [
      { id: 'anterior', label: '앞 A' },
      { id: 'posterior', label: '뒤 P' },
      { id: 'lateral', label: '가쪽 L' },
      { id: 'medial', label: '안쪽 M' },
      { id: 'reset', label: '초기화' },
    ];
    for (const c of cams) {
      const btn = document.createElement('button');
      btn.className = 'chip-btn';
      btn.textContent = c.label;
      btn.addEventListener('click', () => this.scene3D.setCameraPreset(c.id));
      camChips.appendChild(btn);
    }
    topBar.appendChild(camChips);
    vp3d.appendChild(topBar);

    // Left Layer Pill Stack
    const layerDock = document.createElement('div');
    layerDock.className = 'layer-dock glass';

    let muscleSubContainer: HTMLElement | null = null;
    for (const sys of LAYER_ORDER) {
      const meta = SYSTEM_META[sys];
      const btn = document.createElement('button');
      btn.className = 'layer-pill';
      btn.innerHTML = `
        <span class="layer-pill-left">
          <span class="swatch" style="background:${meta.accent}"></span>
          <span>${meta.labelKo}</span>
        </span>
        <span class="layer-count" data-count="${sys}">-</span>
      `;
      btn.addEventListener('click', () => {
        this.visibility[sys] = !this.visibility[sys];
        this.scheduleSync();
      });
      layerDock.appendChild(btn);
      this.layerBtns.set(sys, btn);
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
    vp3d.appendChild(layerDock);

    // Info Card (top-right of 3D viewport)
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
    vp3d.appendChild(this.infoCard);

    // Subtle attribution badge
    const attrBadge = document.createElement('div');
    attrBadge.className = 'attribution-badge';
    attrBadge.textContent = '3D: Z-Anatomy / BodyParts3D (CC BY-SA 4.0)';
    vp3d.appendChild(attrBadge);

    // Bottom Slice Control Dock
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
    for (const axis of ['axial', 'sagittal', 'coronal'] as SliceAxis[]) {
      const btn = document.createElement('button');
      btn.className = 'chip-btn';
      btn.textContent = AXIS_LABELS[axis];
      btn.addEventListener('click', () => {
        this.sliceState.axis = axis;
        this.sliceState.position = SLICE_RANGES[axis].defaultPos;
        this.sliceState.enabled = true;
        this.syncSliderBounds();
        this.scheduleSync();
      });
      axisTabs.appendChild(btn);
      this.axisBtns.set(axis, btn);
    }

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
      this.sliceState.position = Number(this.sliceSlider.value);
      this.sliceState.enabled = true;
      this.scheduleSync();
    });
    sliderWrap.appendChild(this.sliceSlider);

    this.presetStrip = document.createElement('div');
    this.presetStrip.className = 'preset-strip';
    this.rebuildPresetButtons();

    sliceDock.append(row1, sliderWrap, this.presetStrip);
    vp3d.appendChild(sliceDock);

    // ==================== 2D Cross-Section Panel ====================
    const header2d = document.createElement('div');
    header2d.className = 'panel-2d-header';

    const titleWrap = document.createElement('div');
    titleWrap.style.minWidth = '0';
    this.panel2DTitle = document.createElement('div');
    this.panel2DTitle.className = 'panel-2d-title';
    this.panel2DSub = document.createElement('div');
    this.panel2DSub.className = 'panel-2d-sub';
    titleWrap.append(this.panel2DTitle, this.panel2DSub);

    const right2dControls = document.createElement('div');
    right2dControls.className = 'slice-group';

    // Compact Modality Segmented Switcher (도감 | CT | MRI | US)
    const modTabs = document.createElement('div');
    modTabs.className = 'modality-tabs';
    for (const mod of ['atlas', 'ct', 'mri', 'us'] as ImagingModality[]) {
      const btn = document.createElement('button');
      btn.className = 'chip-btn mod-btn';
      btn.textContent = MODALITY_LABELS[mod];
      btn.addEventListener('click', () => {
        this.modalitySettings.modality = mod;
        this.syncModalityUI();
        this.section2D.setModalitySettings(this.modalitySettings);
      });
      modTabs.appendChild(btn);
      this.modalityBtns.set(mod, btn);
    }

    const zoomResetBtn = document.createElement('button');
    zoomResetBtn.className = 'chip-btn';
    zoomResetBtn.textContent = '1×';
    zoomResetBtn.title = '2D 배율 초기화 (휠로 확대/축소, 드래그로 이동)';
    zoomResetBtn.addEventListener('click', () => this.section2D.resetView());

    this.labelToggleBtn = document.createElement('button');
    this.labelToggleBtn.className = 'chip-btn active';
    this.labelToggleBtn.textContent = '라벨';
    this.labelToggleBtn.addEventListener('click', () => {
      this.showLabels2D = !this.showLabels2D;
      this.labelToggleBtn.classList.toggle('active', this.showLabels2D);
      this.section2D.setShowLabels(this.showLabels2D);
    });

    right2dControls.append(modTabs, zoomResetBtn, this.labelToggleBtn);
    header2d.append(titleWrap, right2dControls);

    // Conditional Modality Overlay Bar (visible in CT / MRI / US modes)
    this.modalityBar = document.createElement('div');
    this.modalityBar.className = 'modality-bar';
    this.modalityBar.style.display = 'none';

    const overlayWrap = document.createElement('div');
    overlayWrap.className = 'overlay-control';
    overlayWrap.innerHTML = `<span class="mod-label">오버레이</span>`;
    this.overlaySlider = document.createElement('input');
    this.overlaySlider.type = 'range';
    this.overlaySlider.className = 'compact-slider';
    this.overlaySlider.min = '0';
    this.overlaySlider.max = '100';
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

    // CT options
    this.ctGroup = document.createElement('div');
    this.ctGroup.className = 'mod-options';
    for (const [win, lbl] of [
      ['soft', '연부조직'],
      ['bone', '뼈 창'],
    ] as Array<[CTWindow, string]>) {
      const b = document.createElement('button');
      b.className = 'mini-btn';
      b.textContent = lbl;
      b.addEventListener('click', () => {
        this.modalitySettings.ctWindow = win;
        this.syncModalityUI();
        this.section2D.setModalitySettings(this.modalitySettings);
      });
      this.ctGroup.appendChild(b);
      this.ctBtns.set(win, b);
    }

    // MRI options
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
      });
      this.mriGroup.appendChild(b);
      this.mriBtns.set(seq, b);
    }

    // US options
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

    const quickAngles: Array<[number, string]> = [
      [90, '앞'],
      [0, '안'],
      [270, '뒤'],
      [180, '가'],
    ];
    const quickWrap = document.createElement('div');
    quickWrap.className = 'us-quick-wrap';
    for (const [deg, lbl] of quickAngles) {
      const b = document.createElement('button');
      b.className = 'mini-btn';
      b.textContent = lbl;
      b.title = `탐촉자 ${deg}°`;
      b.addEventListener('click', () => {
        this.modalitySettings.usAngleDeg = deg;
        this.syncModalityUI();
        this.section2D.setModalitySettings(this.modalitySettings);
      });
      quickWrap.appendChild(b);
    }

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

    this.usGroup.append(this.usDopplerBtn, quickWrap, this.usAngleSlider, this.usAngleReadout);

    this.modalityBar.append(overlayWrap, this.ctGroup, this.mriGroup, this.usGroup);

    const canvas2dWrap = document.createElement('div');
    canvas2dWrap.className = 'canvas-2d-wrap';

    const footer2d = document.createElement('div');
    footer2d.className = 'panel-2d-footer';
    footer2d.innerHTML = `
      <div class="legend-row">
        <span class="legend-item"><span class="swatch" style="background:${SYSTEM_META.bone.accent}"></span>뼈</span>
        <span class="legend-item"><span class="swatch" style="background:${SYSTEM_META.ligament.accent}"></span>인대·근막</span>
        <span class="legend-item"><span class="swatch" style="background:${SYSTEM_META.muscle.accent}"></span>근육</span>
        <span class="legend-item"><span class="swatch" style="background:${SYSTEM_META.artery.accent}"></span>동맥</span>
        <span class="legend-item"><span class="swatch" style="background:${SYSTEM_META.vein.accent}"></span>정맥</span>
        <span class="legend-item"><span class="swatch" style="background:${SYSTEM_META.nerve.accent}"></span>신경</span>
      </div>
      <span class="legend-count" data-ref="sliceCount"></span>
    `;
    this.sliceCountEl = footer2d.querySelector('[data-ref="sliceCount"]')!;

    panel2d.append(header2d, this.modalityBar, canvas2dWrap, footer2d);

    this.section2D = new CrossSection2D(canvas2dWrap, {
      onHover: (id) => this.handleHover(id),
      onSelect: (id) => this.handleSelect(id),
    });

    window.addEventListener('keydown', this.onKeyDown);

    this.syncModalityUI();
    this.syncSliderBounds();
    void this.initRealModels();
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
    this.modalityBar.style.display = mod === 'atlas' ? 'none' : 'flex';
    this.ctGroup.style.display = mod === 'ct' ? 'flex' : 'none';
    this.mriGroup.style.display = mod === 'mri' ? 'flex' : 'none';
    this.usGroup.style.display = mod === 'us' ? 'flex' : 'none';

    for (const [w, btn] of this.ctBtns) {
      btn.classList.toggle('active', this.modalitySettings.ctWindow === w);
    }
    for (const [s, btn] of this.mriBtns) {
      btn.classList.toggle('active', this.modalitySettings.mriSequence === s);
    }
    this.usDopplerBtn.classList.toggle('active', this.modalitySettings.usDoppler);
    this.usAngleSlider.value = String(Math.round(this.modalitySettings.usAngleDeg));
    this.usAngleReadout.textContent = `${Math.round(this.modalitySettings.usAngleDeg)}°`;
  }

  private rebuildPresetButtons(): void {
    this.presetStrip.innerHTML = '';
    this.presetBtns.clear();
    for (const p of AXIAL_PRESETS) {
      const btn = document.createElement('button');
      btn.className = 'preset-chip';
      btn.textContent = p.labelKo;
      btn.title = p.descriptionKo;
      btn.addEventListener('click', () => {
        this.sliceState.axis = 'axial';
        this.sliceState.position = p.value;
        this.sliceState.enabled = true;
        // Auto-snap US probe to optimal clinical acoustic window for this anatomical level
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
    if (e.target instanceof HTMLInputElement) return;
    if (e.key === 'r' || e.key === 'R') {
      this.scene3D.setCameraPreset('reset');
    } else if (e.key === 'Escape') {
      this.selectedId = null;
      this.isolatedId = null;
      this.scheduleSync();
    } else if (e.key === 'l' || e.key === 'L') {
      this.labelToggleBtn.click();
    } else if (e.key === '1') {
      this.modalityBtns.get('atlas')?.click();
    } else if (e.key === '2') {
      this.modalityBtns.get('ct')?.click();
    } else if (e.key === '3') {
      this.modalityBtns.get('mri')?.click();
    } else if (e.key === '4') {
      this.modalityBtns.get('us')?.click();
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
    const range = SLICE_RANGES[this.sliceState.axis];
    this.sliceSlider.min = String(range.min);
    this.sliceSlider.max = String(range.max);
    this.sliceSlider.step = String(range.step);
    this.sliceSlider.value = String(this.sliceState.position);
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
    this.infoSwatch.style.background = entry.meta.sectionColor;
    this.infoNameKo.textContent = entry.meta.nameKo;
    this.infoNameEn.textContent = entry.meta.nameEn;
    this.infoCompartment.textContent = entry.meta.compartment;
    this.infoSummary.textContent = entry.meta.summaryKo;

    this.infoActions.style.display = locked ? 'flex' : 'none';
    this.isolateBtn.textContent = this.isolatedId === this.selectedId ? '단독 해제' : '단독 보기';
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

    this.sliceSlider.value = String(this.sliceState.position);
    this.presetStrip.style.display = this.sliceState.axis === 'axial' ? 'flex' : 'none';
    for (const p of AXIAL_PRESETS) {
      const btn = this.presetBtns.get(p.id);
      if (btn) {
        btn.classList.toggle(
          'active',
          this.sliceState.axis === 'axial' && Math.abs(this.sliceState.position - p.value) < 0.012,
        );
      }
    }

    const axisChar =
      this.sliceState.axis === 'axial' ? 'Y' : this.sliceState.axis === 'sagittal' ? 'X' : 'Z';
    const cmVal = (this.sliceState.position * 100).toFixed(1);
    const levelLabel = describeSliceLevel(this.sliceState.axis, this.sliceState.position);
    this.sliceReadout.textContent = `${axisChar} = ${cmVal} cm`;

    const entries = this.scene3D.getEntries();
    if (entries.length === 0) return;

    const { basis, slices, allSlices, skinEnvelope } = computeCrossSection(
      entries,
      this.sliceState.axis,
      this.sliceState.position,
      this.sliceState.flipped,
    );

    this.scene3D.applySlice(this.sliceState, basis, slices);
    this.section2D.update(
      basis,
      slices,
      allSlices,
      skinEnvelope,
      this.hoveredId,
      this.selectedId,
    );

    this.panel2DTitle.textContent = `${AXIS_LABELS[this.sliceState.axis]} · ${levelLabel}`;
    this.panel2DSub.textContent = `${basis.labels.topCode}:${basis.labels.top} · ${basis.labels.leftCode}:${basis.labels.left}`;
    const displayCount = this.modalitySettings.modality === 'atlas' ? slices.length : allSlices.length;
    this.sliceCountEl.textContent = `구조물 ${displayCount}개`;

    this.updateInfoCard();
  }

  public dispose(): void {
    if (this.syncRafId !== 0) cancelAnimationFrame(this.syncRafId);
    window.removeEventListener('keydown', this.onKeyDown);
    this.section2D.dispose();
    this.scene3D.dispose();
  }
}
