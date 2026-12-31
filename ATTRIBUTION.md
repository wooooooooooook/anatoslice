# Attribution & Licenses

## 3D Anatomy Models (CC BY-SA 4.0)

The real human-scan 3D anatomical meshes bundled in `public/models/` (`lower_limb_skeleton.glb`, `lower_limb_joints.glb`, `lower_limb_tendons.glb`, `lower_limb_muscular.glb`, `lower_limb_cardiovascular.glb`, `lower_limb_nervous.glb`) are extracted and adapted for the pelvis and right lower limb from:

- **Z-Anatomy** — <https://github.com/Z-Anatomy/Models-of-human-anatomy> (CC BY-SA 4.0)
- **BodyParts3D** — © The Database Center for Life Science (DBCLS) (<https://dbarchive.biosciencedbc.jp/en/bodyparts3d/>)
- Web-ready Draco-compressed source GLB exports via:
  - **human-anatomy-online** (<https://github.com/JMK712/human-anatomy-online>) — skeleton, cardiovascular, nervous
  - **nqwrc/3d-anatomy** (<https://github.com/nqwrc/3d-anatomy>) — Z-Anatomy joints/ligaments and multi-material muscular/tendon splits
  - **live-anatomy-atlas** (<https://github.com/musi27/live-anatomy-atlas>) — supplemental Z-Anatomy ligaments (ATFL, CFL, PTFL, spring, patellar ligament, quadriceps tendon, zona orbicularis, fibular retinacula, toe tendon sheaths)

Under **Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)**:
- You must give appropriate credit to Z-Anatomy / BodyParts3D.
- Any modified or derivative 3D models distributed must remain under CC BY-SA 4.0.

## Anatomical Terminology

- Standard anatomical English names follow **Terminologia Anatomica (TA2)** / **Z-Anatomy**.
- Korean labels and summaries are independently mapped for educational visualization.

## Real Knee MRI Experimental Data (3D Slicer License)

The real 3D knee MRI volume and 48-structure expert segmentation bundled in `public/mri/knee/` (`manifest.json`, `volume.u8.gz`, `labels.u8.gz`, `knee_seg.glb`) are derived from the **Harvard SPL / BWH Knee Atlas (`knee-2016-09`)**:

- **Open Anatomy Project — SPL Knee Atlas** — <https://www.openanatomy.org/atlases/nac/knee-2016-09.zip>
- Created by the **Surgical Planning Laboratory (SPL), Brigham and Women's Hospital / Harvard Medical School**
- Licensed under the **3D Slicer License** (<https://github.com/Slicer/Slicer/blob/master/License.txt>)
- Converted, resampled to canonical LPS space, and Draco-compressed using `scripts/mri/prepare_knee_mri.py`.
