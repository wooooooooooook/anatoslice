#!/usr/bin/env python3
"""
Generic real 3D MRI + Segmentation -> AnatoSlice Web Bundle converter.

Supports:
  - Harvard SPL Knee Atlas (--download-spl, 48 structures)
  - Kaggle nnunet_knee output (--profile nnunet_knee, 9 structures)
  - TotalSegmentator MR output (--profile totalseg_mr)

Outputs into --out (default: public/mri/knee):
  - manifest.json
  - volume.u8.gz   (uint8 C-order [k, j, i]: k=S, j=P, i=L)
  - labels.u8.gz   (uint8 C-order [k, j, i]: integer label IDs)
  - knee_seg.glb   (Draco-compressed multi-node GLB, node names: seg_{labelId})
"""

from __future__ import annotations

import argparse
import gzip
import json
import os
import subprocess
import sys
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import nibabel as nib
import nrrd
import numpy as np
from PIL import Image
from scipy import ndimage, sparse
from skimage import measure

SPL_URL = "https://www.openanatomy.org/atlases/nac/knee-2016-09.zip"

# ---------------------------------------------------------------------------
# Anatomical Dictionaries (Korean / English / System / Color)
# ---------------------------------------------------------------------------

SPL_LABELS: Dict[int, Tuple[str, str, str, str]] = {
    # labelId: (nameEn, nameKo, system, hexColor)
    9: ("infrapatellar_fat_body", "슬개하 지방체 (호파 지방패드)", "fat", "#e5d56e"),
    12: ("vastus_lateralis_muscle", "외측광근", "muscle", "#c95f62"),
    13: ("vastus_medialis_muscle", "내측광근", "muscle", "#c95f62"),
    15: ("biceps_femoris_muscle", "대퇴이두근", "muscle", "#b84e54"),
    16: ("semimembranosus_muscle", "반막양근", "muscle", "#b84e54"),
    17: ("semitendinosus_muscle", "반건양근", "muscle", "#c2555a"),
    18: ("gracilis_muscle", "박근", "muscle", "#c76065"),
    19: ("sartorius_muscle", "봉공근", "muscle", "#cf686b"),
    20: ("medial_head_gastrocnemius_muscle", "비복근 내측두", "muscle", "#b5484e"),
    21: ("lateral_head_gastrocnemius_muscle", "비복근 외측두", "muscle", "#b5484e"),
    22: ("popliteus_muscle", "슬와근", "muscle", "#a64046"),
    23: ("soleus_muscle", "가자미근", "muscle", "#ab444a"),
    24: ("tibialis_anterior_muscle", "전경골근", "muscle", "#c45c60"),
    25: ("extensor_digitorum_longus_muscle", "장지신근", "muscle", "#cc6669"),
    26: ("peroneus_longus_muscle", "장비골근", "muscle", "#bd565a"),
    31: ("anterior_cruciate_ligament", "전방십자인대 (ACL)", "ligament", "#e879f9"),
    32: ("posterior_cruciate_ligament", "후방십자인대 (PCL)", "ligament", "#c084fc"),
    33: ("fibular_collateral_ligament", "외측측부인대 (LCL)", "ligament", "#a78bfa"),
    34: ("tibial_collateral_ligament", "내측측부인대 (MCL)", "ligament", "#93c5fd"),
    35: ("patellar_ligament", "슬개건 (슬개인대)", "tendon", "#f5f0dc"),
    41: ("adductor_magnus_tendon", "대내전근건", "tendon", "#e9e3ce"),
    42: ("biceps_femoris_tendon", "대퇴이두근건", "tendon", "#e9e3ce"),
    43: ("iliotibial_tract", "장경인대 (IT Band)", "tendon", "#d9e8dc"),
    44: ("popliteus_tendon", "슬와근건", "tendon", "#e2decf"),
    46: ("soleus_tendon", "가자미근건", "tendon", "#dfd9c8"),
    47: ("semitendinosus_tendon", "반건양근건", "tendon", "#ebe6d5"),
    48: ("gracilis_tendon", "박근건", "tendon", "#ebe6d5"),
    61: ("peroneus_nerve", "총비골신경", "nerve", "#facc15"),
    62: ("tibialis_nerve", "경골신경", "nerve", "#fbbf24"),
    63: ("muscular_branches_tibialis_nerve", "경골신경 근육가지", "nerve", "#f59e0b"),
    64: ("medial_sural_cutaneous_nerve", "내측비복피부신경", "nerve", "#fde047"),
    71: ("popliteal_artery", "슬와동맥", "artery", "#ef4444"),
    72: ("popliteal_vein", "슬와정맥", "vein", "#3b82f6"),
    73: ("superior_medial_genicular_artery", "상내측슬동맥", "artery", "#f87171"),
    74: ("superior_lateral_genicular_artery", "상외측슬동맥", "artery", "#f87171"),
    75: ("middle_genicular_artery", "중슬동맥", "artery", "#fb7185"),
    77: ("great_saphenous_vein", "대복재정맥", "vein", "#60a5fa"),
    78: ("small_saphenous_vein", "소복재정맥", "vein", "#38bdf8"),
    81: ("lateral_meniscus", "외측 반월상연골", "meniscus", "#2dd4bf"),
    82: ("medial_meniscus", "내측 반월상연골", "meniscus", "#14b8a6"),
    83: ("femoral_cartilage", "대퇴골 관절연골", "cartilage", "#67e8f9"),
    84: ("lateral_tibial_cartilage", "외측 경골 관절연골", "cartilage", "#38bdf8"),
    85: ("medial_tibial_cartilage", "내측 경골 관절연골", "cartilage", "#22d3ee"),
    86: ("patellar_cartilage", "슬개골 관절연골", "cartilage", "#7dd3fc"),
    95: ("femur", "대퇴골", "bone", "#e7dec8"),
    96: ("tibia", "경골", "bone", "#ddd2b8"),
    97: ("fibula", "비골", "bone", "#d2c7ac"),
    98: ("patella", "슬개골", "bone", "#f0e8d4"),
}

# Exact aagatti/nnunet_knee Dataset500_KneeMRI 9-class mapping (verified against HF dataset.json)
NNUNET_KNEE_LABELS: Dict[int, Tuple[str, str, str, str]] = {
    1: ("patellar_cartilage", "슬개골 관절연골", "cartilage", "#7dd3fc"),
    2: ("femoral_cartilage", "대퇴골 관절연골", "cartilage", "#67e8f9"),
    3: ("medial_tibial_cartilage", "내측 경골 관절연골", "cartilage", "#22d3ee"),
    4: ("lateral_tibial_cartilage", "외측 경골 관절연골", "cartilage", "#38bdf8"),
    5: ("medial_meniscus", "내측 반월상연골", "meniscus", "#14b8a6"),
    6: ("lateral_meniscus", "외측 반월상연골", "meniscus", "#2dd4bf"),
    7: ("femur", "대퇴골", "bone", "#e7dec8"),
    8: ("tibia", "경골", "bone", "#ddd2b8"),
    9: ("patella", "슬개골", "bone", "#f0e8d4"),
}

# Fallback TotalSegmentator MR knee-relevant names
TOTALSEG_MR_LABELS: Dict[int, Tuple[str, str, str, str]] = {
    1: ("femur", "대퇴골", "bone", "#e7dec8"),
    2: ("tibia", "경골", "bone", "#ddd2b8"),
    3: ("fibula", "비골", "bone", "#d2c7ac"),
    4: ("patella", "슬개골", "bone", "#f0e8d4"),
}


def humanize_name(raw: str) -> str:
    return raw.replace("_", " ").strip().title()


def parse_ctbl(path: Optional[Path]) -> Dict[int, Tuple[str, str]]:
    out: Dict[int, Tuple[str, str]] = {}
    if not path or not path.exists():
        return out
    for line in path.read_text(encoding="utf-8", errors="ignore").splitlines():
        s = line.strip()
        if not s or s.startswith("#"):
            continue
        parts = s.split()
        if len(parts) >= 5:
            try:
                lid = int(parts[0])
                name = parts[1]
                r, g, b = int(parts[2]), int(parts[3]), int(parts[4])
                out[lid] = (name, f"#{r:02x}{g:02x}{b:02x}")
            except ValueError:
                continue
    return out


# ---------------------------------------------------------------------------
# Download & MRML Transform Inspection
# ---------------------------------------------------------------------------


def download_and_extract_spl(raw_dir: Path) -> Tuple[Path, Path, Path, Optional[Path], Optional[Path]]:
    raw_dir.mkdir(parents=True, exist_ok=True)
    zip_path = raw_dir / "knee-2016-09.zip"
    if not zip_path.exists() or zip_path.stat().st_size < 1_000_000:
        print(f"[download] Fetching {SPL_URL} -> {zip_path}")
        urllib.request.urlretrieve(SPL_URL, zip_path)
    else:
        print(f"[download] Using cached {zip_path} ({zip_path.stat().st_size / 1e6:.2f} MB)")

    extract_root = raw_dir / "knee-2016-09"
    wanted = {
        "knee-2016-09/Data/I.nrrd",
        "knee-2016-09/Data/seg.nrrd",
        "knee-2016-09/Data/knee.ctbl",
        "knee-2016-09/KneeAtlas-2015Sept-Slicer4-4Version.mrml",
        "knee-2016-09/LICENSE.md",
    }
    with zipfile.ZipFile(zip_path, "r") as zf:
        for member in zf.namelist():
            if member in wanted:
                dest = raw_dir / member
                if not dest.exists():
                    zf.extract(member, raw_dir)

    mri_path = extract_root / "Data" / "I.nrrd"
    seg_path = extract_root / "Data" / "seg.nrrd"
    ctbl_path = extract_root / "Data" / "knee.ctbl"
    mrml_path = extract_root / "KneeAtlas-2015Sept-Slicer4-4Version.mrml"
    lic_path = extract_root / "LICENSE.md"
    return mri_path, seg_path, ctbl_path, mrml_path if mrml_path.exists() else None, lic_path if lic_path.exists() else None


def inspect_mrml_transforms(mrml_path: Optional[Path]) -> None:
    if not mrml_path or not mrml_path.exists():
        return
    try:
        tree = ET.parse(mrml_path)
        root = tree.getroot()
    except Exception as exc:
        print(f"[mrml] Could not parse MRML ({exc})")
        return

    print(f"[mrml] Inspecting transforms in {mrml_path.name}")
    transforms = {}
    for elem in root.iter():
        if elem.tag in ("LinearTransform", "Transform"):
            tid = elem.attrib.get("id", "")
            tname = elem.attrib.get("name", "")
            mat = elem.attrib.get("matrixTransformToParent", "")
            transforms[tid] = (tname, mat)
            if mat:
                vals = [float(v) for v in mat.split()]
                is_id = len(vals) == 16 and np.allclose(np.array(vals).reshape(4, 4), np.eye(4), atol=1e-6)
                print(f"  - Transform {tid} ({tname}): identity={is_id}")
                if not is_id:
                    print(f"    matrix={vals}")

    for elem in root.iter():
        if "Volume" in elem.tag:
            vname = elem.attrib.get("name", "")
            tref = elem.attrib.get("references", "")
            if any(k in vname.lower() for k in ("i", "seg", "knee", "label")) or "transform" in tref.lower():
                if "transform" in tref.lower():
                    print(f"  - Volume {elem.tag} name={vname!r} references={tref}")
                else:
                    print(f"  - Volume {elem.tag} name={vname!r} (no transform ref)")


# ---------------------------------------------------------------------------
# Generic Volume I/O (NRRD / NIfTI) -> LPS Affine
# ---------------------------------------------------------------------------


def load_volume_lps(path: Path) -> Tuple[np.ndarray, np.ndarray, str]:
    """
    Returns (data_3d, voxel_to_lps_4x4, space_desc).
    data_3d keeps native (i, j, k) axis order.
    """
    suffix = "".join(path.suffixes).lower()
    if suffix.endswith(".nrrd") or suffix.endswith(".nhdr"):
        data, header = nrrd.read(str(path))
        space = str(header.get("space", "left-posterior-superior")).lower()
        origin = np.array(header.get("space origin", [0.0, 0.0, 0.0]), dtype=np.float64)
        dirs_raw = header.get("space directions")
        if dirs_raw is None:
            spacings = header.get("spacings", [1.0, 1.0, 1.0])
            dir_mat = np.diag([float(spacings[0]), float(spacings[1]), float(spacings[2])])
        else:
            cols = [np.array(d, dtype=np.float64) for d in dirs_raw if d is not None and not np.isnan(d[0])]
            dir_mat = np.column_stack(cols[:3])

        affine = np.eye(4, dtype=np.float64)
        affine[:3, :3] = dir_mat
        affine[:3, 3] = origin

        # Convert RAS -> LPS by negating X and Y rows
        if "right" in space and "anterior" in space:
            flip = np.diag([-1.0, -1.0, 1.0, 1.0])
            affine = flip @ affine
            space_desc = f"NRRD ({space} -> LPS)"
        elif "left" in space and "posterior" in space:
            space_desc = f"NRRD ({space})"
        else:
            space_desc = f"NRRD ({space}, assumed LPS)"
        return data, affine, space_desc

    elif suffix.endswith(".nii") or suffix.endswith(".nii.gz"):
        img = nib.load(str(path))
        data = np.asanyarray(img.dataobj)
        if data.ndim == 4:
            data = data[..., 0]
        affine_ras = img.affine.astype(np.float64)
        # NIfTI is always RAS+; convert to LPS+
        flip = np.diag([-1.0, -1.0, 1.0, 1.0])
        affine_lps = flip @ affine_ras
        return data, affine_lps, "NIfTI (RAS -> LPS)"
    else:
        raise ValueError(f"Unsupported volume format: {path}")


def compute_canonical_lps_grid(
    shape_src: Tuple[int, int, int],
    affine_src: np.ndarray,
    target_xy: int,
    target_z: Optional[int] = None,
) -> Tuple[Tuple[int, int, int], np.ndarray, np.ndarray]:
    """
    Construct a canonical LPS grid covering shape_src's physical bounding box:
      i: +L (Right -> Left)
      j: +P (Anterior -> Posterior)
      k: +S (Inferior -> Superior)
    Returns (dims=(nx, ny, nz), spacing_mm=(sx, sy, sz), affine_canon_4x4).
    """
    sx_src, sy_src, sz_src = shape_src
    corners = np.array(
        [
            [0, 0, 0, 1],
            [sx_src - 1, 0, 0, 1],
            [0, sy_src - 1, 0, 1],
            [0, 0, sz_src - 1, 1],
            [sx_src - 1, sy_src - 1, 0, 1],
            [sx_src - 1, 0, sz_src - 1, 1],
            [0, sy_src - 1, sz_src - 1, 1],
            [sx_src - 1, sy_src - 1, sz_src - 1, 1],
        ],
        dtype=np.float64,
    )
    phys = (affine_src @ corners.T).T[:, :3]
    pmin = phys.min(axis=0)
    pmax = phys.max(axis=0)
    ext = pmax - pmin

    nx = int(target_xy)
    ny = max(32, int(round(target_xy * (ext[1] / max(ext[0], 1e-6)))))
    nz = int(target_z) if target_z is not None else int(sz_src)

    sp_x = float(ext[0] / max(nx - 1, 1))
    sp_y = float(ext[1] / max(ny - 1, 1))
    sp_z = float(ext[2] / max(nz - 1, 1))

    affine_canon = np.eye(4, dtype=np.float64)
    affine_canon[0, 0] = sp_x
    affine_canon[1, 1] = sp_y
    affine_canon[2, 2] = sp_z
    affine_canon[:3, 3] = pmin
    return (nx, ny, nz), np.array([sp_x, sp_y, sp_z], dtype=np.float64), affine_canon


def resample_to_canonical_slicewise(
    src_data: np.ndarray,
    affine_src: np.ndarray,
    dims_canon: Tuple[int, int, int],
    affine_canon: np.ndarray,
    order: int,
    out_dtype: np.dtype,
) -> np.ndarray:
    """Memory-efficient slice-by-slice resampling along canonical Z (k)."""
    nx, ny, nz = dims_canon
    src_to_phys_inv = np.linalg.inv(affine_src)
    canon_to_src = src_to_phys_inv @ affine_canon

    out = np.empty((nx, ny, nz), dtype=out_dtype)
    ii, jj = np.meshgrid(np.arange(nx, dtype=np.float32), np.arange(ny, dtype=np.float32), indexing="ij")

    a = canon_to_src[:3, :3].astype(np.float32)
    t = canon_to_src[:3, 3].astype(np.float32)

    base_x = a[0, 0] * ii + a[0, 1] * jj + t[0]
    base_y = a[1, 0] * ii + a[1, 1] * jj + t[1]
    base_z = a[2, 0] * ii + a[2, 1] * jj + t[2]

    src_work = src_data if (order == 0 or src_data.dtype == np.float32) else src_data.astype(np.float32, copy=False)

    for k in range(nz):
        coords = np.empty((3, nx, ny), dtype=np.float32)
        coords[0] = base_x + a[0, 2] * k
        coords[1] = base_y + a[1, 2] * k
        coords[2] = base_z + a[2, 2] * k
        sl = ndimage.map_coordinates(src_work, coords, order=order, mode="constant", cval=0, prefilter=False)
        out[:, :, k] = sl.astype(out_dtype, copy=False)
    return out


# ---------------------------------------------------------------------------
# QC & Automated Alignment Verification
# ---------------------------------------------------------------------------


def verify_alignment(
    mri_canon: np.ndarray,
    seg_canon: np.ndarray,
    spacing_mm: np.ndarray,
    label_dict: Dict[int, Tuple[str, str, str, str]],
) -> None:
    print("[align] Running automated anatomical alignment checks...")
    by_name: Dict[str, Tuple[int, np.ndarray]] = {}
    unique_ids = [int(v) for v in np.unique(seg_canon) if v > 0]
    for lid in unique_ids:
        pts = np.argwhere(seg_canon == lid)
        if len(pts) == 0:
            continue
        centroid = pts.mean(axis=0)
        info = label_dict.get(lid)
        if info:
            by_name[info[0]] = (lid, centroid)

    for key in ("femur", "tibia", "fibula", "patella", "popliteal_artery", "anterior_cruciate_ligament", "medial_meniscus"):
        if key in by_name:
            lid, c = by_name[key]
            print(f"  - {key:28s} (id={lid:2d}) centroid voxel (i=L, j=P, k=S) = ({c[0]:6.1f}, {c[1]:6.1f}, {c[2]:6.1f})")

    if "femur" in by_name and "tibia" in by_name:
        fk = by_name["femur"][1][2]
        tk = by_name["tibia"][1][2]
        assert fk > tk, f"Alignment error: femur k ({fk:.1f}) must be > tibia k ({tk:.1f})"
        print(f"  [PASS] Superior-Inferior: femur k={fk:.1f} > tibia k={tk:.1f}")

    if "patella" in by_name and "femur" in by_name:
        pj = by_name["patella"][1][1]
        fj = by_name["femur"][1][1]
        assert pj < fj, f"Alignment error: patella j ({pj:.1f}) must be < femur j ({fj:.1f})"
        print(f"  [PASS] Anterior-Posterior: patella j={pj:.1f} < femur j={fj:.1f}")

    if "patella" in by_name and "popliteal_artery" in by_name:
        pj = by_name["patella"][1][1]
        aj = by_name["popliteal_artery"][1][1]
        assert pj < aj, f"Alignment error: patella j ({pj:.1f}) must be < popliteal_artery j ({aj:.1f})"
        print(f"  [PASS] Anterior-Posterior: patella j={pj:.1f} < popliteal_artery j={aj:.1f}")

    # Foreground vs background MRI intensity check
    fg_mask = seg_canon > 0
    fg_mean = float(mri_canon[fg_mask].mean()) if fg_mask.any() else 0.0
    bg_corners = np.concatenate(
        [
            mri_canon[:16, :16, :16].ravel(),
            mri_canon[-16:, :16, :16].ravel(),
            mri_canon[:16, -16:, :16].ravel(),
            mri_canon[-16:, -16:, :16].ravel(),
        ]
    )
    bg_med = float(np.median(bg_corners))
    ratio = fg_mean / max(bg_med, 1e-3)
    print(f"  - MRI intensity: foreground_mean={fg_mean:.2f}, corner_bg_median={bg_med:.2f}, ratio={ratio:.2f}x")
    assert fg_mean > max(bg_med * 2.0, 5.0), f"Alignment error: foreground/bg ratio too low ({ratio:.2f}x)"
    print(f"  [PASS] Foreground signal contrast ratio = {ratio:.2f}x (> 2.0x)")


def hex_to_rgb(h: str) -> Tuple[int, int, int]:
    s = h.lstrip("#")
    return int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16)


def save_qc_overlays(
    vol_u8: np.ndarray,
    seg_canon: np.ndarray,
    label_colors: Dict[int, str],
    qc_dir: Path,
) -> None:
    qc_dir.mkdir(parents=True, exist_ok=True)
    nx, ny, nz = vol_u8.shape
    lut = np.zeros((256, 3), dtype=np.uint8)
    for lid, hx in label_colors.items():
        if 0 < lid < 256:
            lut[lid] = hex_to_rgb(hx)

    def write_overlay(gray: np.ndarray, lbl: np.ndarray, out_name: str) -> None:
        rgb = np.stack([gray, gray, gray], axis=-1).astype(np.float32)
        mask = lbl > 0
        if mask.any():
            color = lut[lbl[mask]].astype(np.float32)
            rgb[mask] = rgb[mask] * 0.58 + color * 0.42
        img = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), mode="RGB")
        img.save(qc_dir / out_name)

    # Axial (transpose so x=i, y=j)
    k_mid = nz // 2
    write_overlay(vol_u8[:, :, k_mid].T, seg_canon[:, :, k_mid].T, "axial_mid.png")
    # Sagittal (x=j, y=nz-1-k)
    i_mid = nx // 2
    write_overlay(vol_u8[i_mid, :, ::-1].T, seg_canon[i_mid, :, ::-1].T, "sagittal_mid.png")
    # Coronal (x=i, y=nz-1-k)
    j_mid = ny // 2
    write_overlay(vol_u8[:, j_mid, ::-1].T, seg_canon[:, j_mid, ::-1].T, "coronal_mid.png")
    print(f"[qc] Saved overlay images to {qc_dir}")


# ---------------------------------------------------------------------------
# 3D Mesh Reconstruction (Marching Cubes + Taubin Smooth + Pure-Python GLB)
# ---------------------------------------------------------------------------


def taubin_smooth(verts: np.ndarray, faces: np.ndarray, iterations: int = 4, lam: float = 0.5, mu: float = -0.53) -> np.ndarray:
    n = len(verts)
    if n == 0 or len(faces) == 0:
        return verts
    f0, f1, f2 = faces[:, 0], faces[:, 1], faces[:, 2]
    rows = np.concatenate([f0, f1, f1, f2, f2, f0])
    cols = np.concatenate([f1, f0, f2, f1, f0, f2])
    data = np.ones(len(rows), dtype=np.float32)
    adj = sparse.csr_matrix((data, (rows, cols)), shape=(n, n))
    adj.sum_duplicates()
    adj.data[:] = 1.0  # binary adjacency
    deg = np.asarray(adj.sum(axis=1)).ravel()
    deg[deg == 0] = 1.0
    inv_deg = (1.0 / deg).astype(np.float32)

    v = verts.astype(np.float32, copy=True)
    for _ in range(iterations):
        avg = adj.dot(v) * inv_deg[:, None]
        v += lam * (avg - v)
        avg = adj.dot(v) * inv_deg[:, None]
        v += mu * (avg - v)
    return v


def compute_vertex_normals(verts: np.ndarray, faces: np.ndarray) -> np.ndarray:
    normals = np.zeros_like(verts, dtype=np.float32)
    v0 = verts[faces[:, 0]]
    v1 = verts[faces[:, 1]]
    v2 = verts[faces[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    np.add.at(normals, faces[:, 0], fn)
    np.add.at(normals, faces[:, 1], fn)
    np.add.at(normals, faces[:, 2], fn)
    lengths = np.linalg.norm(normals, axis=1, keepdims=True)
    lengths[lengths < 1e-12] = 1.0
    normals /= lengths
    return normals


def build_mesh_for_label(
    seg_canon: np.ndarray,
    label_id: int,
    dims: Tuple[int, int, int],
    spacing_mm: np.ndarray,
) -> Optional[Tuple[np.ndarray, np.ndarray, np.ndarray, int, np.ndarray]]:
    """Returns (verts_m, normals, faces_u32, voxel_count, center_voxel) or None."""
    nx, ny, nz = dims
    mask = seg_canon == label_id
    voxel_count = int(mask.sum())
    if voxel_count < 8:
        return None

    # Tight bounding box
    xs = np.any(mask, axis=(1, 2))
    ys = np.any(mask, axis=(0, 2))
    zs = np.any(mask, axis=(0, 1))
    i0, i1 = int(np.argmax(xs)), int(nx - 1 - np.argmax(xs[::-1]))
    j0, j1 = int(np.argmax(ys)), int(ny - 1 - np.argmax(ys[::-1]))
    k0, k1 = int(np.argmax(zs)), int(nz - 1 - np.argmax(zs[::-1]))

    center_voxel = np.argwhere(mask).mean(axis=0)

    crop = mask[i0 : i1 + 1, j0 : j1 + 1, k0 : k1 + 1]
    pad = 2
    crop_pad = np.pad(crop, pad_width=pad, mode="constant", constant_values=False).astype(np.float32)

    step = 2 if voxel_count > 90_000 else 1
    if min(crop_pad.shape) < step * 2 + 2:
        step = 1

    try:
        verts_c, faces, _, _ = measure.marching_cubes(crop_pad, level=0.5, step_size=step)
    except Exception:
        if step != 1:
            verts_c, faces, _, _ = measure.marching_cubes(crop_pad, level=0.5, step_size=1)
        else:
            return None

    if len(verts_c) == 0 or len(faces) == 0:
        return None

    # Shift back to canonical voxel coordinates
    verts_vox = verts_c - pad
    verts_vox[:, 0] += i0
    verts_vox[:, 1] += j0
    verts_vox[:, 2] += k0

    verts_vox = taubin_smooth(verts_vox, faces, iterations=4, lam=0.5, mu=-0.53)

    # Convert LPS voxel -> Three.js meters (centered at volume center)
    #   x = +L (Right -> Left)
    #   y = +S (Inferior -> Superior)
    #   z = -P (Posterior -> Anterior)  [det = -1 reflection!]
    sx, sy, sz = float(spacing_mm[0]), float(spacing_mm[1]), float(spacing_mm[2])
    verts_m = np.empty_like(verts_vox, dtype=np.float32)
    verts_m[:, 0] = (verts_vox[:, 0] - (nx - 1) * 0.5) * (sx / 1000.0)
    verts_m[:, 1] = (verts_vox[:, 2] - (nz - 1) * 0.5) * (sz / 1000.0)
    verts_m[:, 2] = -((verts_vox[:, 1] - (ny - 1) * 0.5) * (sy / 1000.0))

    # CRITICAL: swap winding due to Z reflection so outward normals match Three.js
    faces = faces[:, [0, 2, 1]].astype(np.uint32, copy=False)
    normals = compute_vertex_normals(verts_m, faces)
    return verts_m, normals, faces, voxel_count, center_voxel


def write_glb(mesh_items: List[Tuple[str, np.ndarray, np.ndarray, np.ndarray]], out_path: Path) -> None:
    """Write a minimal valid glTF 2.0 binary (.glb) containing multiple named mesh nodes."""
    bin_buf = bytearray()
    buffer_views = []
    accessors = []
    meshes = []
    nodes = []

    def append_bytes(b: bytes, target: int) -> Tuple[int, int]:
        # Align to 4 bytes
        pad = (-len(bin_buf)) % 4
        if pad:
            bin_buf.extend(b"\x00" * pad)
        offset = len(bin_buf)
        bin_buf.extend(b)
        bv_idx = len(buffer_views)
        buffer_views.append(
            {
                "buffer": 0,
                "byteOffset": offset,
                "byteLength": len(b),
                "target": target,
            }
        )
        return bv_idx, len(b)

    for node_name, verts, normals, faces in mesh_items:
        verts = np.ascontiguousarray(verts, dtype=np.float32)
        normals = np.ascontiguousarray(normals, dtype=np.float32)
        flat_faces = faces.ravel()
        if len(verts) <= 65535:
            idx_arr = np.ascontiguousarray(flat_faces, dtype=np.uint16)
            idx_comp_type = 5123  # UNSIGNED_SHORT
        else:
            idx_arr = np.ascontiguousarray(flat_faces, dtype=np.uint32)
            idx_comp_type = 5125  # UNSIGNED_INT

        bv_pos, _ = append_bytes(verts.tobytes(), 34962)  # ARRAY_BUFFER
        acc_pos = len(accessors)
        accessors.append(
            {
                "bufferView": bv_pos,
                "componentType": 5126,  # FLOAT
                "count": int(len(verts)),
                "type": "VEC3",
                "min": [float(v) for v in verts.min(axis=0)],
                "max": [float(v) for v in verts.max(axis=0)],
            }
        )

        bv_nrm, _ = append_bytes(normals.tobytes(), 34962)
        acc_nrm = len(accessors)
        accessors.append(
            {
                "bufferView": bv_nrm,
                "componentType": 5126,
                "count": int(len(normals)),
                "type": "VEC3",
            }
        )

        bv_idx, _ = append_bytes(idx_arr.tobytes(), 34963)  # ELEMENT_ARRAY_BUFFER
        acc_idx = len(accessors)
        accessors.append(
            {
                "bufferView": bv_idx,
                "componentType": idx_comp_type,
                "count": int(len(idx_arr)),
                "type": "SCALAR",
            }
        )

        mesh_idx = len(meshes)
        meshes.append(
            {
                "name": node_name,
                "primitives": [
                    {
                        "attributes": {"POSITION": acc_pos, "NORMAL": acc_nrm},
                        "indices": acc_idx,
                        "mode": 4,  # TRIANGLES
                    }
                ],
            }
        )
        nodes.append({"name": node_name, "mesh": mesh_idx})

    # Pad BIN chunk to 4 bytes
    while len(bin_buf) % 4 != 0:
        bin_buf.append(0)

    gltf = {
        "asset": {"version": "2.0", "generator": "anatoslice-prepare_knee_mri.py"},
        "scene": 0,
        "scenes": [{"nodes": list(range(len(nodes)))}],
        "nodes": nodes,
        "meshes": meshes,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_buf)}],
    }
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_buf)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "wb") as f:
        f.write(bytes([0x67, 0x6C, 0x54, 0x46]))  # "glTF"
        f.write((2).to_bytes(4, "little"))
        f.write(total_len.to_bytes(4, "little"))
        f.write(len(json_bytes).to_bytes(4, "little"))
        f.write(bytes([0x4A, 0x53, 0x4F, 0x4E]))  # "JSON"
        f.write(json_bytes)
        f.write(len(bin_buf).to_bytes(4, "little"))
        f.write(bytes([0x42, 0x49, 0x4E, 0x00]))  # "BIN\0"
        f.write(bin_buf)


def build_presets(structures: List[dict], dims: Tuple[int, int, int]) -> dict:
    nx, ny, nz = dims
    by_en = {s["rawName"]: s for s in structures}

    def clamp(val: int, hi: int) -> int:
        return max(0, min(hi - 1, int(round(val))))

    axial = []
    if "femur" in by_en:
        fk = by_en["femur"]["centerVoxel"][2]
        axial.append({"id": "distal_femur", "labelKo": "대퇴 원위부", "slice": clamp(min(nz - 6, fk + nz * 0.08), nz)})
    if "patella" in by_en:
        pk = by_en["patella"]["centerVoxel"][2]
        axial.append({"id": "patellofemoral", "labelKo": "슬개대퇴관절", "slice": clamp(pk, nz)})
    elif "patellar_cartilage" in by_en:
        pk = by_en["patellar_cartilage"]["centerVoxel"][2]
        axial.append({"id": "patellofemoral", "labelKo": "슬개대퇴관절", "slice": clamp(pk, nz)})
    if "medial_meniscus" in by_en or "lateral_meniscus" in by_en:
        mks = [by_en[k]["centerVoxel"][2] for k in ("medial_meniscus", "lateral_meniscus") if k in by_en]
        axial.append({"id": "meniscus", "labelKo": "반월상·관절면", "slice": clamp(sum(mks) / len(mks), nz)})
    if "medial_tibial_cartilage" in by_en or "lateral_tibial_cartilage" in by_en:
        tks = [by_en[k]["centerVoxel"][2] for k in ("medial_tibial_cartilage", "lateral_tibial_cartilage") if k in by_en]
        axial.append({"id": "tibial_plateau", "labelKo": "경골 고원", "slice": clamp(sum(tks) / len(tks) - 2, nz)})
    if "fibula" in by_en:
        fbk = by_en["fibula"]["centerVoxel"][2]
        axial.append({"id": "fibula_head", "labelKo": "비골두·하퇴", "slice": clamp(fbk, nz)})
    elif "tibia" in by_en:
        tk = by_en["tibia"]["centerVoxel"][2]
        axial.append({"id": "proximal_tibia", "labelKo": "근위 경골", "slice": clamp(tk, nz)})
    if not axial:
        axial = [{"id": "mid", "labelKo": "중심 단면", "slice": nz // 2}]
    axial.sort(key=lambda x: -x["slice"])  # Superior -> Inferior

    sagittal = []
    lat_i = by_en["lateral_meniscus"]["centerVoxel"][0] if "lateral_meniscus" in by_en else nx * 0.34
    mid_i = (
        by_en["anterior_cruciate_ligament"]["centerVoxel"][0]
        if "anterior_cruciate_ligament" in by_en
        else (by_en["femur"]["centerVoxel"][0] if "femur" in by_en else nx * 0.50)
    )
    med_i = by_en["medial_meniscus"]["centerVoxel"][0] if "medial_meniscus" in by_en else nx * 0.66
    sagittal.append({"id": "lateral", "labelKo": "외측 구획", "slice": clamp(lat_i, nx)})
    sagittal.append({"id": "center", "labelKo": "ACL/PCL 중심" if "anterior_cruciate_ligament" in by_en else "과간와 중심", "slice": clamp(mid_i, nx)})
    sagittal.append({"id": "medial", "labelKo": "내측 구획", "slice": clamp(med_i, nx)})

    coronal = []
    ant_j = by_en["patella"]["centerVoxel"][1] if "patella" in by_en else ny * 0.25
    mid_j = (
        sum(by_en[k]["centerVoxel"][1] for k in ("medial_meniscus", "lateral_meniscus") if k in by_en)
        / max(1, sum(1 for k in ("medial_meniscus", "lateral_meniscus") if k in by_en))
        if ("medial_meniscus" in by_en or "lateral_meniscus" in by_en)
        else ny * 0.50
    )
    post_j = by_en["popliteal_artery"]["centerVoxel"][1] if "popliteal_artery" in by_en else ny * 0.72
    coronal.append({"id": "anterior", "labelKo": "전방·슬개골", "slice": clamp(ant_j, ny)})
    coronal.append({"id": "mid_joint", "labelKo": "관절 중심·인대", "slice": clamp(mid_j, ny)})
    coronal.append({"id": "posterior", "labelKo": "후방·슬와부", "slice": clamp(post_j, ny)})

    return {"axial": axial, "sagittal": sagittal, "coronal": coronal}


def main() -> int:
    parser = argparse.ArgumentParser(description="Convert real 3D knee MRI + seg into AnatoSlice web bundle")
    parser.add_argument("--download-spl", action="store_true", help="Download Harvard SPL Knee Atlas (knee-2016-09.zip)")
    parser.add_argument("--mri", type=Path, help="Input MRI volume (.nrrd, .nii, .nii.gz)")
    parser.add_argument("--seg", type=Path, help="Input segmentation label volume (.nrrd, .nii, .nii.gz)")
    parser.add_argument("--ctbl", type=Path, help="Optional Slicer color table (.ctbl)")
    parser.add_argument("--profile", choices=["spl", "nnunet_knee", "totalseg_mr"], default="spl")
    parser.add_argument("--target-xy", type=int, default=256, help="Target canonical XY resolution (default: 256)")
    parser.add_argument("--out", type=Path, default=Path("public/mri/knee"), help="Output directory")
    parser.add_argument("--qc-dir", type=Path, default=Path("data/processed/qc"), help="QC overlay output directory")
    parser.add_argument("--source-label", type=str, default=None, help="Display source name in manifest")
    parser.add_argument("--skip-compress", action="store_true", help="Skip Draco GLB compression step")
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parents[2]
    mrml_path: Optional[Path] = None
    lic_path: Optional[Path] = None

    if args.download_spl:
        raw_dir = repo_root / "data" / "raw" / "spl_knee"
        mri_path, seg_path, ctbl_path, mrml_path, lic_path = download_and_extract_spl(raw_dir)
        inspect_mrml_transforms(mrml_path)
        if lic_path:
            print(f"[license] {lic_path}: {lic_path.read_text(encoding='utf-8', errors='ignore').strip()}")
        default_source = "Harvard SPL Knee Atlas (Slicer/OpenAnatomy)"
        default_license = "Slicer/OpenAnatomy (see ATTRIBUTION.md)"
        default_attr = "Brigham and Women's Hospital / Surgical Planning Laboratory (Harvard Medical School) - Open Anatomy Project"
    else:
        if not args.mri or not args.seg:
            parser.error("Provide --download-spl OR both --mri and --seg")
        mri_path = args.mri
        seg_path = args.seg
        ctbl_path = args.ctbl
        default_source = f"Custom Knee MRI ({args.profile})"
        default_license = "User-supplied / Check source dataset license"
        default_attr = "Converted with AnatoSlice prepare_knee_mri.py"

    source_name = args.source_label or default_source

    print(f"[load] MRI: {mri_path}")
    mri_data, mri_aff, mri_desc = load_volume_lps(mri_path)
    print(f"       shape={mri_data.shape}, dtype={mri_data.dtype}, space={mri_desc}")
    print(f"       origin={mri_aff[:3, 3].round(4).tolist()}, diag={np.diag(mri_aff[:3, :3]).round(5).tolist()}")

    print(f"[load] SEG: {seg_path}")
    seg_data, seg_aff, seg_desc = load_volume_lps(seg_path)
    print(f"       shape={seg_data.shape}, dtype={seg_data.dtype}, space={seg_desc}")
    print(f"       origin={seg_aff[:3, 3].round(4).tolist()}, diag={np.diag(seg_aff[:3, :3]).round(5).tolist()}")

    # Canonical LPS grid matching MRI physical bounding box
    dims_canon, spacing_mm, affine_canon = compute_canonical_lps_grid(
        mri_data.shape, mri_aff, target_xy=args.target_xy, target_z=mri_data.shape[2]
    )
    nx, ny, nz = dims_canon
    print(f"[grid] Canonical LPS dims={dims_canon}, spacingMm={spacing_mm.round(4).tolist()}")

    print("[resample] Resampling MRI (trilinear) into canonical LPS grid...")
    mri_canon = resample_to_canonical_slicewise(mri_data, mri_aff, dims_canon, affine_canon, order=1, out_dtype=np.float32)
    del mri_data

    print("[resample] Resampling SEG (nearest-neighbor) into canonical LPS grid...")
    seg_canon = resample_to_canonical_slicewise(seg_data, seg_aff, dims_canon, affine_canon, order=0, out_dtype=np.uint8)
    del seg_data

    # Label dictionary selection
    if args.profile == "spl":
        label_dict = dict(SPL_LABELS)
    elif args.profile == "nnunet_knee":
        label_dict = dict(NNUNET_KNEE_LABELS)
    else:
        label_dict = dict(TOTALSEG_MR_LABELS)

    ctbl = parse_ctbl(ctbl_path)
    for lid, (cname, ccol) in ctbl.items():
        if lid not in label_dict:
            label_dict[lid] = (cname, humanize_name(cname), "bone", ccol)

    if args.profile == "spl":
        # Strip stray unlabeled voxels (e.g. id=3 not present in knee.ctbl)
        valid_lut = np.zeros(256, dtype=np.bool_)
        valid_lut[0] = True
        for lid in label_dict:
            if 0 < lid < 256:
                valid_lut[lid] = True
        stray_mask = ~valid_lut[seg_canon]
        if stray_mask.any():
            stray_ids = [int(v) for v in np.unique(seg_canon[stray_mask])]
            print(f"[clean] Clearing {int(stray_mask.sum())} stray voxels with unmapped SPL label IDs: {stray_ids}")
            seg_canon[stray_mask] = 0

    # Automated anatomical alignment check
    verify_alignment(mri_canon, seg_canon, spacing_mm, label_dict)

    # Intensity quantization -> uint8
    sample = mri_canon[::2, ::2, ::2].ravel()
    lo = float(np.percentile(sample, 0.2))
    hi = float(np.percentile(sample, 99.8))
    if hi <= lo:
        hi = lo + 1.0
    print(f"[quantize] MRI clip range [{lo:.2f}, {hi:.2f}] -> uint8 [0, 255]")
    vol_u8 = np.clip((mri_canon - lo) * (255.0 / (hi - lo)), 0, 255).astype(np.uint8)
    del mri_canon

    # Compute recommended default Window/Level on tissue voxels
    tissue = vol_u8[::2, ::2, ::2]
    nz_tissue = tissue[tissue > 12]
    if len(nz_tissue) > 100:
        w_lo = float(np.percentile(nz_tissue, 2.0))
        w_hi = float(np.percentile(nz_tissue, 98.5))
    else:
        w_lo, w_hi = 10.0, 220.0
    default_window = int(round(max(40.0, min(255.0, w_hi - w_lo))))
    default_level = int(round(max(20.0, min(235.0, (w_hi + w_lo) * 0.5))))
    print(f"[quantize] Recommended default W/L = W:{default_window} / L:{default_level}")

    # Save QC overlays
    label_colors = {lid: info[3] for lid, info in label_dict.items()}
    save_qc_overlays(vol_u8, seg_canon, label_colors, args.qc_dir)

    # Output directory
    out_dir = args.out
    out_dir.mkdir(parents=True, exist_ok=True)

    # Save flat C-order [k, j, i] volumes (Z slowest, Y middle, X fastest)
    print("[pack] Writing volume.u8.gz and labels.u8.gz...")
    vol_kji = np.ascontiguousarray(np.transpose(vol_u8, (2, 1, 0)))
    seg_kji = np.ascontiguousarray(np.transpose(seg_canon, (2, 1, 0)))
    with gzip.open(out_dir / "volume.u8.gz", "wb", compresslevel=6) as f:
        f.write(vol_kji.tobytes())
    with gzip.open(out_dir / "labels.u8.gz", "wb", compresslevel=6) as f:
        f.write(seg_kji.tobytes())
    del vol_kji, seg_kji, vol_u8

    # Reconstruct 3D surface meshes
    unique_ids = [int(v) for v in np.unique(seg_canon) if v > 0]
    print(f"[mesh] Reconstructing 3D surfaces for {len(unique_ids)} structures...")
    voxel_vol_cm3 = float(spacing_mm[0] * spacing_mm[1] * spacing_mm[2]) / 1000.0
    mesh_items: List[Tuple[str, np.ndarray, np.ndarray, np.ndarray]] = []
    structures: List[dict] = []
    skipped = 0

    for lid in unique_ids:
        if args.profile == "spl" and lid not in label_dict:
            print(f"  - [skip] stray label {lid} (not in SPL color table)")
            continue
        res = build_mesh_for_label(seg_canon, lid, dims_canon, spacing_mm)
        if res is None:
            print(f"  - [skip] label {lid} (too few voxels or empty surface)")
            skipped += 1
            continue
        verts_m, normals, faces, vox_cnt, center_vox = res
        info = label_dict.get(lid, (f"structure_{lid}", f"구조물 {lid}", "bone", "#cbd5e1"))
        name_en, name_ko, system, color = info
        node_name = f"seg_{lid}"
        mesh_items.append((node_name, verts_m, normals, faces))

        cx, cy, cz = float(center_vox[0]), float(center_vox[1]), float(center_vox[2])
        wx = (cx - (nx - 1) * 0.5) * float(spacing_mm[0]) / 1000.0
        wy = (cz - (nz - 1) * 0.5) * float(spacing_mm[2]) / 1000.0
        wz = -((cy - (ny - 1) * 0.5) * float(spacing_mm[1]) / 1000.0)

        structures.append(
            {
                "id": node_name,
                "labelId": lid,
                "nameKo": name_ko,
                "nameEn": humanize_name(name_en),
                "rawName": name_en,
                "system": system,
                "color": color,
                "voxelCount": vox_cnt,
                "volumeCm3": round(vox_cnt * voxel_vol_cm3, 3),
                "centerVoxel": [round(cx, 2), round(cy, 2), round(cz, 2)],
                "centerWorld": [round(wx, 5), round(wy, 5), round(wz, 5)],
                "triangleCount": int(len(faces)),
            }
        )
        print(f"  - {node_name:7s} {name_ko:24s} ({system:9s}) vox={vox_cnt:7d} tris={len(faces):6d} vol={vox_cnt * voxel_vol_cm3:6.2f} cm3")

    if skipped > 2:
        print(f"[warn] Skipped {skipped} structures!")

    raw_glb = out_dir / "knee_seg_raw.glb"
    final_glb = out_dir / "knee_seg.glb"
    print(f"[glb] Writing {raw_glb} ({len(mesh_items)} nodes)...")
    write_glb(mesh_items, raw_glb)
    raw_mb = raw_glb.stat().st_size / (1024 * 1024)
    print(f"      Raw GLB size: {raw_mb:.2f} MB")

    mesh_filename = "knee_seg.glb"
    if not args.skip_compress:
        compress_script = Path(__file__).resolve().parent / "compressGlb.mjs"
        print(f"[optimize] Simplifying & quantizing via {compress_script.name}...")
        subprocess.run(["node", str(compress_script), str(raw_glb), str(final_glb)], check=True)
        final_gz = out_dir / "knee_seg.glb.gz"
        final_mb = final_glb.stat().st_size / (1024 * 1024)
        gz_kb = final_gz.stat().st_size / 1024.0
        print(f"           Quantized GLB: {final_mb:.2f} MB | Gzipped: {gz_kb:.1f} KB ({(1 - final_mb / max(raw_mb, 1e-6)) * 100:.1f}% reduction)")
        mesh_filename = "knee_seg.glb.gz"
    else:
        raw_glb.replace(final_glb)

    world_size_m = [
        round((nx - 1) * float(spacing_mm[0]) / 1000.0, 5),
        round((nz - 1) * float(spacing_mm[2]) / 1000.0, 5),
        round((ny - 1) * float(spacing_mm[1]) / 1000.0, 5),
    ]
    presets = build_presets(structures, dims_canon)

    manifest = {
        "version": 1,
        "profile": args.profile,
        "sourceName": source_name,
        "license": default_license,
        "attribution": default_attr,
        "dims": [nx, ny, nz],
        "spacingMm": [round(float(v), 5) for v in spacing_mm],
        "worldSizeM": world_size_m,
        "defaultWindow": default_window,
        "defaultLevel": default_level,
        "files": {
            "volume": "volume.u8.gz",
            "labels": "labels.u8.gz",
            "mesh": mesh_filename,
        },
        "presets": presets,
        "structures": structures,
    }
    manifest_path = out_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    # Print final summary
    print(f"\n[done] Bundle written to {out_dir}")
    for fn in ("manifest.json", "volume.u8.gz", "labels.u8.gz", "knee_seg.glb", "knee_seg.glb.gz"):
        p = out_dir / fn
        if p.exists():
            print(f"  {fn:18s} {p.stat().st_size / 1024 / 1024:6.2f} MB ({p.stat().st_size / 1024:7.1f} KB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
