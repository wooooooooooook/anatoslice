# Kaggle GPU 무릎 MRI AI 세그멘테이션 가이드

현재 로컬 서버는 CPU 전용(Intel N100, RAM 4GB)이므로, 딥러닝 기반 3D 무릎 MRI 세그멘테이션(`aagatti/nnunet_knee`, TotalSegmentator MR)은 **무료 Kaggle T4/P100 GPU 노트북**에서 실행하고, 결과 번들을 AnatoSlice **실제 MRI** 모듈로 바로 불러오는 워크플로우를 사용합니다.

## 1. Kaggle 노트북 생성 및 GPU 설정

1. [Kaggle Notebooks](https://www.kaggle.com/code)에서 **New Notebook** 클릭
2. **File → Import Notebook**으로 `notebooks/kaggle_knee_mri_segmentation.ipynb` 업로드
3. 우측 **Settings** 패널 설정:
   - **Accelerator**: `GPU T4 x2` 또는 `GPU P100`
   - **Internet**: `On` (Hugging Face 가중치 및 SPL 공개 MRI 다운로드에 필요)
   - *(선택)* 직접 보유한 무릎 MRI가 있다면 **Add Input**으로 NIfTI(`.nii.gz`)/NRRD(`.nrrd`)/DICOM을 올린 뒤 2번 셀의 `CUSTOM_MRI_PATH`에 경로 입력

## 2. 실행 순서

- **Section 1**: GPU/RAM 확인 및 패키지 설치 (`nnunetv2`, `SimpleITK`, `pynrrd`, `nibabel`, `scikit-image`, `huggingface_hub`)
- **Section 2**: 실제 무릎 MRI 다운로드(`knee-2016-09.zip` 자동 다운로드, 또는 `CUSTOM_MRI_PATH` 사용) 및 NIfTI(`case_0000.nii.gz`) 변환
- **Section 3**: `aagatti/nnunet_knee` 9-클래스 모델(대퇴골/경골/슬개골 + 연골 4종 + 반월상연골 2종) 추론 실행
  - 옵션 셀: `TotalSegmentator --task total_mr`로 근육/뼈 확장 추론도 실행 가능
- **Section 4**: SPL 전문가 마스크(`seg.nrrd`)와 물리 좌표계 정렬 후 구조별 **Dice / IoU** 정량 평가 및 오버레이 시각화
- **Section 5**: AnatoSlice 전용 웹 번들(`manifest.json`, `volume.u8.gz`, `labels.u8.gz`, `knee_seg.glb`, `eval_metrics.json`)을 `/kaggle/working/anatoslice_knee_ai_bundle.zip`으로 패키징

> **참고**: `aagatti/nnunet_knee`는 주로 3D DESS/fat-suppressed MRI에 최적화되어 있어, SPL(T1/PD 비지방억제) 데이터에서는 연골/반월상연골 Dice가 임상 DESS 대비 다소 낮게 나올 수 있습니다. Section 4의 Dice 리포트로 도메인 차이를 바로 비교해볼 수 있습니다.

## 3. 결과물을 AnatoSlice에 불러오는 2가지 방법

### 방법 A: 브라우저에서 바로 불러오기 (빌드/복사 불필요)
1. Kaggle 우측 **Output**에서 `anatoslice_knee_ai_bundle.zip` 다운로드 후 압축 해제
2. AnatoSlice 상단 **`실제 MRI`** 탭 진입
3. 우측 상단 **`Kaggle 번들 불러오기`** 버튼 클릭 → 압축 해제한 4개 파일(`manifest.json`, `volume.u8.gz`, `labels.u8.gz`, `knee_seg.glb`)을 모두 선택하여 열기
4. 즉시 3D 메쉬 + 2D MPR + 실시간 절단 평면이 AI 세그멘테이션 결과로 전환됩니다.

### 방법 B: 정적 번들로 앱에 추가 (자동 감지)
압축 해제한 파일들을 아래 경로에 넣으면 AnatoSlice의 데이터셋 선택 드롭다운에 자동으로 나타납니다:

```bash
mkdir -p public/mri/knee_ai
unzip anatoslice_knee_ai_bundle.zip -d public/mri/knee_ai
```

또는 원본 NIfTI/NRRD만 받아서 로컬 변환 스크립트로 재생성할 수도 있습니다:

```bash
.venv-mri/bin/python scripts/mri/prepare_knee_mri.py \
  --mri data/raw/spl_knee/knee-2016-09/Data/I.nrrd \
  --seg path/to/pred_seg.nii.gz \
  --profile nnunet_knee \
  --source-label "Kaggle nnU-Net AI" \
  --out public/mri/knee_ai
```
