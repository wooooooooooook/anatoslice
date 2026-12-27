import * as THREE from 'three';

export interface MuscleSectionSpec {
  point: THREE.Vector3;
  rx: number; // local medial-lateral radius (approx along X)
  rz: number; // local anterior-posterior radius (approx along Z)
  rotY?: number; // rotation around vertical/tangent axis (radians)
  crescent?: number; // concave indent on -Z or +X side depending on rotY (wraps bone)
  flatBack?: number; // flatten one side (0..0.6)
}

/**
 * Ensures closed outward-facing winding by verifying signed volume > 0.
 * If volume is negative, flips every triangle's winding order.
 */
export function ensureOutwardWinding(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = geometry.getAttribute('position');
  const idx = geometry.getIndex();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const cross = new THREE.Vector3();
  let volume = 0;

  if (idx) {
    for (let i = 0; i < idx.count; i += 3) {
      a.fromBufferAttribute(pos, idx.getX(i));
      b.fromBufferAttribute(pos, idx.getX(i + 1));
      c.fromBufferAttribute(pos, idx.getX(i + 2));
      cross.crossVectors(b, c);
      volume += a.dot(cross);
    }
    if (volume < 0) {
      const arr = idx.array as Uint16Array | Uint32Array;
      for (let i = 0; i < arr.length; i += 3) {
        const tmp = arr[i + 1];
        arr[i + 1] = arr[i + 2];
        arr[i + 2] = tmp;
      }
      idx.needsUpdate = true;
    }
  } else {
    for (let i = 0; i < pos.count; i += 3) {
      a.fromBufferAttribute(pos, i);
      b.fromBufferAttribute(pos, i + 1);
      c.fromBufferAttribute(pos, i + 2);
      cross.crossVectors(b, c);
      volume += a.dot(cross);
    }
    if (volume < 0) {
      const arr = pos.array as Float32Array;
      for (let i = 0; i < arr.length; i += 9) {
        for (let k = 0; k < 3; k++) {
          const tmp = arr[i + 3 + k];
          arr[i + 3 + k] = arr[i + 6 + k];
          arr[i + 6 + k] = tmp;
        }
      }
      pos.needsUpdate = true;
    }
  }

  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Creates a watertight closed lofted BufferGeometry across sequential rings
 * of identical vertex count `radialSegments`.
 */
export function createLoftedGeometry(
  rings: THREE.Vector3[][],
  closeStart = true,
  closeEnd = true,
): THREE.BufferGeometry {
  if (rings.length < 2) {
    throw new Error('createLoftedGeometry requires at least 2 rings');
  }
  const radial = rings[0].length;
  const numRings = rings.length;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < numRings; r++) {
    const ring = rings[r];
    for (let j = 0; j < radial; j++) {
      const p = ring[j];
      positions.push(p.x, p.y, p.z);
    }
  }

  // Side quads
  for (let r = 0; r < numRings - 1; r++) {
    const base0 = r * radial;
    const base1 = (r + 1) * radial;
    for (let j = 0; j < radial; j++) {
      const jNext = (j + 1) % radial;
      const a = base0 + j;
      const b = base0 + jNext;
      const c = base1 + jNext;
      const d = base1 + j;
      indices.push(a, b, c);
      indices.push(a, c, d);
    }
  }

  if (closeStart) {
    const center = new THREE.Vector3();
    for (let j = 0; j < radial; j++) center.add(rings[0][j]);
    center.divideScalar(radial);
    const centerIdx = positions.length / 3;
    positions.push(center.x, center.y, center.z);
    for (let j = 0; j < radial; j++) {
      const jNext = (j + 1) % radial;
      indices.push(centerIdx, jNext, j);
    }
  }

  if (closeEnd) {
    const lastRing = rings[numRings - 1];
    const center = new THREE.Vector3();
    for (let j = 0; j < radial; j++) center.add(lastRing[j]);
    center.divideScalar(radial);
    const centerIdx = positions.length / 3;
    positions.push(center.x, center.y, center.z);
    const base = (numRings - 1) * radial;
    for (let j = 0; j < radial; j++) {
      const jNext = (j + 1) % radial;
      indices.push(centerIdx, base + j, base + jNext);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return ensureOutwardWinding(geo);
}

/**
 * Generates an anatomical closed muscle belly geometry by smoothly interpolating
 * cross-section specs along a CatmullRomCurve3 using horizontal-preferred frames
 * to prevent unwanted twist on vertical muscles.
 */
export function createMuscleGeometry(
  sections: MuscleSectionSpec[],
  radialSegments = 20,
  axialSteps = 26,
): THREE.BufferGeometry {
  const pts = sections.map((s) => s.point);
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);

  const sampleScalar = (vals: number[], t: number): number => {
    const n = vals.length - 1;
    const f = t * n;
    const i0 = Math.floor(f);
    const i1 = Math.min(n, i0 + 1);
    const u = f - i0;
    // Smoothstep blend for organic muscle transitions
    const s = u * u * (3 - 2 * u);
    return vals[i0] + (vals[i1] - vals[i0]) * s;
  };

  const rxArr = sections.map((s) => s.rx);
  const rzArr = sections.map((s) => s.rz);
  const rotArr = sections.map((s) => s.rotY ?? 0);
  const crescArr = sections.map((s) => s.crescent ?? 0);
  const flatArr = sections.map((s) => s.flatBack ?? 0);

  const rings: THREE.Vector3[][] = [];
  const tangent = new THREE.Vector3();
  const right = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const prevRight = new THREE.Vector3(1, 0, 0);

  for (let i = 0; i <= axialSteps; i++) {
    const t = i / axialSteps;
    const center = curve.getPoint(t);
    curve.getTangent(t, tangent).normalize();

    // Parallel-transport frame tailored for anatomical axes (vertical limb, AP foot, ML pelvis)
    if (i === 0) {
      if (Math.abs(tangent.y) >= 0.5) {
        // Vertical muscle: local X ≈ medial-lateral, local Z ≈ anterior-posterior
        const ref = new THREE.Vector3(0, 0, 1);
        right.crossVectors(tangent, ref).normalize();
        if (right.x < 0) right.negate();
        forward.crossVectors(right, tangent).normalize();
        if (forward.z < 0) forward.negate();
      } else if (Math.abs(tangent.z) >= Math.abs(tangent.x)) {
        // Horizontal AP muscle (e.g., foot plantar / EDB): local X ≈ width (ML), local Z ≈ height (SI)
        right.set(1, 0, 0).addScaledVector(tangent, -tangent.x).normalize();
        forward.crossVectors(right, tangent).normalize();
        if (forward.y < 0) forward.negate();
      } else {
        // Horizontal ML muscle (e.g., piriformis): local X ≈ height (SI), local Z ≈ depth (AP)
        right.set(0, 1, 0).addScaledVector(tangent, -tangent.y).normalize();
        forward.crossVectors(right, tangent).normalize();
        if (forward.z < 0) forward.negate();
      }
      prevRight.copy(right);
    } else {
      right.copy(prevRight).addScaledVector(tangent, -prevRight.dot(tangent));
      if (right.lengthSq() < 1e-6) {
        right.set(1, 0, 0).addScaledVector(tangent, -tangent.x);
      }
      right.normalize();
      prevRight.copy(right);
      forward.crossVectors(right, tangent).normalize();
    }

    // Subtle tip taper for clean watertight tendon caps
    let tipScale = 1.0;
    if (i === 0 || i === axialSteps) tipScale = 0.25;

    const rx = Math.max(0.0018, sampleScalar(rxArr, t) * tipScale);
    const rz = Math.max(0.0018, sampleScalar(rzArr, t) * tipScale);
    const rot = sampleScalar(rotArr, t);
    const crescent = sampleScalar(crescArr, t);
    const flatBack = sampleScalar(flatArr, t);

    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);

    const ring: THREE.Vector3[] = [];
    for (let j = 0; j < radialSegments; j++) {
      const theta = (j / radialSegments) * Math.PI * 2;
      const cx = Math.cos(theta);
      const sz = Math.sin(theta);

      let lx = cx * rx;
      let lz = sz * rz;

      // Optional crescent curvature (wraps nicely around femur/tibia/soleus)
      if (crescent !== 0) {
        lz += crescent * (cx * cx - 0.5) * rz * 1.4;
      }
      // Optional flattening on one face (-z local)
      if (flatBack > 0 && sz < 0) {
        lz *= 1 - flatBack * Math.abs(sz);
      }

      // Apply rotY in local (right, forward) plane
      const rxp = lx * cosR - lz * sinR;
      const rzp = lx * sinR + lz * cosR;

      const worldPt = center
        .clone()
        .addScaledVector(right, rxp)
        .addScaledVector(forward, rzp);
      ring.push(worldPt);
    }
    rings.push(ring);
  }

  return createLoftedGeometry(rings, true, true);
}

/**
 * Generates a twist-free, variable-radius closed tube using Rotation Minimizing Frames (RMF).
 * Ideal for arteries, veins, nerves, and elongated tendons.
 */
export function createTaperedTube(
  points: THREE.Vector3[],
  radii: number[],
  tubularSegments = 36,
  radialSegments = 10,
): THREE.BufferGeometry {
  if (points.length < 2) {
    throw new Error('createTaperedTube requires at least 2 points');
  }
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal', 0.5);

  const sampleRadius = (t: number): number => {
    if (radii.length === 1) return radii[0];
    const n = radii.length - 1;
    const f = t * n;
    const i0 = Math.floor(f);
    const i1 = Math.min(n, i0 + 1);
    const u = f - i0;
    return radii[i0] + (radii[i1] - radii[i0]) * u;
  };

  // Compute RMF frames along curve
  const positions: THREE.Vector3[] = [];
  const tangents: THREE.Vector3[] = [];
  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    positions.push(curve.getPoint(t));
    tangents.push(curve.getTangent(t).normalize());
  }

  const normals: THREE.Vector3[] = [];
  const binormals: THREE.Vector3[] = [];

  const t0 = tangents[0];
  const ref = Math.abs(t0.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const n0 = new THREE.Vector3().crossVectors(t0, ref).normalize();
  normals.push(n0);
  binormals.push(new THREE.Vector3().crossVectors(t0, n0).normalize());

  for (let i = 1; i <= tubularSegments; i++) {
    const prevT = tangents[i - 1];
    const currT = tangents[i];
    const prevN = normals[i - 1];
    const rotAxis = new THREE.Vector3().crossVectors(prevT, currT);
    const sinA = rotAxis.length();
    let currN: THREE.Vector3;
    if (sinA < 1e-6) {
      currN = prevN.clone();
    } else {
      const cosA = THREE.MathUtils.clamp(prevT.dot(currT), -1, 1);
      const angle = Math.atan2(sinA, cosA);
      currN = prevN.clone().applyAxisAngle(rotAxis.normalize(), angle).normalize();
    }
    // Re-orthogonalize
    currN.addScaledVector(currT, -currN.dot(currT)).normalize();
    normals.push(currN);
    binormals.push(new THREE.Vector3().crossVectors(currT, currN).normalize());
  }

  const rings: THREE.Vector3[][] = [];
  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    const r = Math.max(0.0007, sampleRadius(t));
    const c = positions[i];
    const n = normals[i];
    const b = binormals[i];
    const ring: THREE.Vector3[] = [];
    for (let j = 0; j < radialSegments; j++) {
      const theta = (j / radialSegments) * Math.PI * 2;
      const p = c
        .clone()
        .addScaledVector(n, Math.cos(theta) * r)
        .addScaledVector(b, Math.sin(theta) * r);
      ring.push(p);
    }
    rings.push(ring);
  }

  return createLoftedGeometry(rings, true, true);
}

/**
 * Helper to create a positioned, scaled, rotated watertight ellipsoid.
 */
export function createEllipsoid(
  center: THREE.Vector3,
  radii: [number, number, number],
  rotation?: [number, number, number],
  widthSeg = 18,
  heightSeg = 14,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, widthSeg, heightSeg);
  geo.scale(radii[0], radii[1], radii[2]);
  if (rotation) {
    const euler = new THREE.Euler(rotation[0], rotation[1], rotation[2]);
    geo.applyQuaternion(new THREE.Quaternion().setFromEuler(euler));
  }
  geo.translate(center.x, center.y, center.z);
  return ensureOutwardWinding(geo);
}

/**
 * Helper to create a lofted bone cross-section with rounded polygonal shape.
 */
export function createSculptedBox(
  center: THREE.Vector3,
  size: [number, number, number],
  rotation?: [number, number, number],
  bevelRadius = 0.004,
): THREE.BufferGeometry {
  const [sx, sy, sz] = size;
  const r = Math.min(bevelRadius, sx * 0.35, sy * 0.35, sz * 0.35);
  const w = Math.max(0.002, sx - r * 2);
  const h = Math.max(0.002, sy - r * 2);
  const d = Math.max(0.002, sz - r * 2);

  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, -h / 2 - r);
  shape.lineTo(w / 2, -h / 2 - r);
  shape.quadraticCurveTo(w / 2 + r, -h / 2 - r, w / 2 + r, -h / 2);
  shape.lineTo(w / 2 + r, h / 2);
  shape.quadraticCurveTo(w / 2 + r, h / 2 + r, w / 2, h / 2 + r);
  shape.lineTo(-w / 2, h / 2 + r);
  shape.quadraticCurveTo(-w / 2 - r, h / 2 + r, -w / 2 - r, h / 2);
  shape.lineTo(-w / 2 - r, -h / 2);
  shape.quadraticCurveTo(-w / 2 - r, -h / 2 - r, -w / 2, -h / 2 - r);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: d,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: r * 0.6,
    bevelThickness: r,
  });
  geo.center();
  if (rotation) {
    const euler = new THREE.Euler(rotation[0], rotation[1], rotation[2]);
    geo.applyQuaternion(new THREE.Quaternion().setFromEuler(euler));
  }
  geo.translate(center.x, center.y, center.z);
  return ensureOutwardWinding(geo);
}

/**
 * Merges multiple watertight closed BufferGeometries into one non-indexed geometry,
 * preserving each sub-shell's outward winding and closed integrity.
 */
export function mergeManifoldGeometries(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  const nonIndexed = geometries.map((g) => {
    const ni = g.index ? g.toNonIndexed() : g;
    const count = ni.getAttribute('position').count;
    totalVerts += count;
    return ni;
  });

  const positions = new Float32Array(totalVerts * 3);
  let offset = 0;
  for (const ni of nonIndexed) {
    const pos = ni.getAttribute('position').array as Float32Array;
    positions.set(pos, offset);
    offset += pos.length;
  }

  for (let i = 0; i < geometries.length; i++) {
    if (nonIndexed[i] !== geometries[i]) nonIndexed[i].dispose();
    geometries[i].dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.computeVertexNormals();
  return merged;
}

/**
 * Extracts world-space triangle vertex coordinates as a flat Float32Array
 * (`9` floats per triangle: ax,ay,az, bx,by,bz, cx,cy,cz).
 */
export function extractWorldTriangles(mesh: THREE.Mesh): Float32Array {
  mesh.updateMatrixWorld(true);
  const geo = mesh.geometry;
  const pos = geo.getAttribute('position');
  const idx = geo.getIndex();
  const mat = mesh.matrixWorld;
  const v = new THREE.Vector3();

  const triCount = idx ? idx.count / 3 : pos.count / 3;
  const out = new Float32Array(triCount * 9);

  if (idx) {
    for (let i = 0; i < triCount; i++) {
      const i0 = idx.getX(i * 3);
      const i1 = idx.getX(i * 3 + 1);
      const i2 = idx.getX(i * 3 + 2);
      v.fromBufferAttribute(pos, i0).applyMatrix4(mat);
      out[i * 9 + 0] = v.x; out[i * 9 + 1] = v.y; out[i * 9 + 2] = v.z;
      v.fromBufferAttribute(pos, i1).applyMatrix4(mat);
      out[i * 9 + 3] = v.x; out[i * 9 + 4] = v.y; out[i * 9 + 5] = v.z;
      v.fromBufferAttribute(pos, i2).applyMatrix4(mat);
      out[i * 9 + 6] = v.x; out[i * 9 + 7] = v.y; out[i * 9 + 8] = v.z;
    }
  } else {
    for (let i = 0; i < triCount; i++) {
      v.fromBufferAttribute(pos, i * 3).applyMatrix4(mat);
      out[i * 9 + 0] = v.x; out[i * 9 + 1] = v.y; out[i * 9 + 2] = v.z;
      v.fromBufferAttribute(pos, i * 3 + 1).applyMatrix4(mat);
      out[i * 9 + 3] = v.x; out[i * 9 + 4] = v.y; out[i * 9 + 5] = v.z;
      v.fromBufferAttribute(pos, i * 3 + 2).applyMatrix4(mat);
      out[i * 9 + 6] = v.x; out[i * 9 + 7] = v.y; out[i * 9 + 8] = v.z;
    }
  }
  return out;
}
