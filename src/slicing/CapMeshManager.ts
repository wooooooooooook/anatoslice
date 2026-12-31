import * as THREE from 'three';
import type { PlaneROI, SliceBasis, SlicedStructure } from '../anatomy/types.ts';

/**
 * Manages real-time solid 3D cross-section cap meshes on the active cutting plane
 * and the glowing translucent slice plane frame gizmo.
 * Properly disposes geometries on every slice update to avoid GPU memory leaks.
 */
export class CapMeshManager {
  public readonly group = new THREE.Group();
  public readonly planeIndicator = new THREE.Group();

  private capMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private capMeshes: THREE.Mesh[] = [];
  private indicatorFill: THREE.Mesh;
  private indicatorBorder: THREE.LineLoop;

  constructor() {
    this.group.name = 'cross_section_caps';
    this.planeIndicator.name = 'slice_plane_indicator';

    const fillGeo = new THREE.PlaneGeometry(1, 1);
    const fillMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#38bdf8'),
      transparent: true,
      opacity: 0.055,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.indicatorFill = new THREE.Mesh(fillGeo, fillMat);
    this.indicatorFill.renderOrder = 20;

    const borderPts = [
      new THREE.Vector3(-0.5, -0.5, 0),
      new THREE.Vector3(0.5, -0.5, 0),
      new THREE.Vector3(0.5, 0.5, 0),
      new THREE.Vector3(-0.5, 0.5, 0),
    ];
    const borderGeo = new THREE.BufferGeometry().setFromPoints(borderPts);
    const borderMat = new THREE.LineBasicMaterial({
      color: new THREE.Color('#38bdf8'),
      transparent: true,
      opacity: 0.52,
    });
    this.indicatorBorder = new THREE.LineLoop(borderGeo, borderMat);
    this.indicatorBorder.renderOrder = 21;

    this.planeIndicator.add(this.indicatorFill);
    this.planeIndicator.add(this.indicatorBorder);
  }

  public clearCaps(): void {
    for (const m of this.capMeshes) {
      this.group.remove(m);
      m.geometry.dispose();
    }
    this.capMeshes = [];
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
    this.planeIndicator.visible = visible;
  }

  private getOrCreateMaterial(
    id: string,
    colorHex: string,
    system: string,
  ): THREE.MeshStandardMaterial {
    let mat = this.capMaterials.get(id);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(colorHex),
        roughness:
          system === 'bone'
            ? 0.65
            : system === 'tendon'
              ? 0.38
              : system === 'ligament'
                ? 0.45
                : system === 'muscle'
                  ? 0.58
                  : 0.34,
        metalness: 0.04,
        emissive: new THREE.Color(colorHex),
        emissiveIntensity:
          system === 'nerve'
            ? 0.38
            : system === 'artery' || system === 'vein'
              ? 0.28
              : system === 'tendon'
                ? 0.18
                : system === 'ligament'
                  ? 0.16
                  : 0.13,
        side: THREE.DoubleSide,
      });
      this.capMaterials.set(id, mat);
    }
    return mat;
  }

  public update(
    basis: SliceBasis,
    slices: SlicedStructure[],
    hoveredId: string | null,
    selectedId: string | null,
    isolatedId: string | null,
    roiBounds?: PlaneROI | null,
  ): void {
    this.clearCaps();

    const uVec = new THREE.Vector3(...basis.uAxis);
    const vVec = new THREE.Vector3(...basis.vAxis);
    const nVec = new THREE.Vector3(...basis.planeNormal);
    const originVec = new THREE.Vector3(...basis.origin);
    const capOffset = nVec.clone().multiplyScalar(0.00035);

    const basisNormal = new THREE.Vector3().crossVectors(uVec, vVec).normalize();
    const basisMatrix = new THREE.Matrix4().makeBasis(uVec, vVec, basisNormal);

    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;

    for (const s of slices) {
      if (s.minU < minU) minU = s.minU;
      if (s.maxU > maxU) maxU = s.maxU;
      if (s.minV < minV) minV = s.minV;
      if (s.maxV > maxV) maxV = s.maxV;

      if (s.entry.meta.system === 'skin') continue;
      // Thin fascia/sheath membranes must never be capped as opaque discs blocking muscles underneath
      if (
        s.entry.meta.system === 'ligament' &&
        (s.entry.meta.isHollowFascia === true || s.outerArea < 1.2e-6)
      ) {
        continue;
      }
      if (s.entry.meta.system === 'tendon' && s.outerArea < 8e-7) {
        continue;
      }

      if (isolatedId !== null && isolatedId !== s.entry.meta.id) continue;

      const shapes: THREE.Shape[] = [];
      for (const loop of s.loops) {
        if (loop.points.length < 3 || Math.abs(loop.area) < 1.8e-7) continue;
        const pts = loop.points;
        const shape = new THREE.Shape();
        shape.moveTo(pts[0].u, pts[0].v);
        for (let i = 1; i < pts.length; i++) {
          shape.lineTo(pts[i].u, pts[i].v);
        }
        shape.closePath();
        shapes.push(shape);
      }
      if (shapes.length === 0) continue;

      let geo: THREE.ShapeGeometry;
      try {
        geo = new THREE.ShapeGeometry(shapes);
      } catch {
        continue;
      }
      geo.applyMatrix4(basisMatrix);
      geo.translate(originVec.x + capOffset.x, originVec.y + capOffset.y, originVec.z + capOffset.z);

      const mat = this.getOrCreateMaterial(
        s.entry.meta.id,
        s.entry.meta.sectionColor,
        s.entry.meta.system,
      );
      const isHighlighted = s.entry.meta.id === hoveredId || s.entry.meta.id === selectedId;
      mat.emissiveIntensity = isHighlighted
        ? 0.65
        : s.entry.meta.system === 'nerve'
          ? 0.38
          : s.entry.meta.system === 'artery' || s.entry.meta.system === 'vein'
            ? 0.28
            : s.entry.meta.system === 'tendon'
              ? 0.18
              : s.entry.meta.system === 'ligament'
                ? 0.16
                : 0.13;

      const mesh = new THREE.Mesh(geo, mat);
      mesh.userData.anatomyId = s.entry.meta.id;
      mesh.renderOrder =
        s.entry.meta.system === 'nerve'
          ? 8
          : s.entry.meta.system === 'artery' || s.entry.meta.system === 'vein'
            ? 7
            : 6;
      this.group.add(mesh);
      this.capMeshes.push(mesh);
    }

    if (roiBounds) {
      minU = roiBounds.minU;
      maxU = roiBounds.maxU;
      minV = roiBounds.minV;
      maxV = roiBounds.maxV;
    } else if (!Number.isFinite(minU)) {
      minU = -0.18;
      maxU = 0.04;
      minV = -0.10;
      maxV = 0.12;
    }

    const pad = roiBounds ? 0.015 : (basis.axis === 'axial' || basis.axis === 'oblique_axial') ? 0.042 : 0.05;
    const width = Math.max(0.14, maxU - minU + pad * 2);
    const height = Math.max(0.14, maxV - minV + pad * 2);
    const cu = (minU + maxU) * 0.5;
    const cv = (minV + maxV) * 0.5;

    const centerWorld = originVec
      .clone()
      .addScaledVector(uVec, cu)
      .addScaledVector(vVec, cv);

    this.planeIndicator.position.copy(centerWorld);
    this.planeIndicator.setRotationFromMatrix(basisMatrix);
    this.planeIndicator.scale.set(width, height, 1);
  }

  public getPickableMeshes(): THREE.Mesh[] {
    return this.capMeshes;
  }

  public dispose(): void {
    this.clearCaps();
    for (const m of this.capMaterials.values()) m.dispose();
    this.capMaterials.clear();
    this.indicatorFill.geometry.dispose();
    (this.indicatorFill.material as THREE.Material).dispose();
    this.indicatorBorder.geometry.dispose();
    (this.indicatorBorder.material as THREE.Material).dispose();
  }
}
