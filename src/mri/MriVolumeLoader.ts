import type { LoadedMriBundle, MriStructureMeta, RealMriManifest } from './types.ts';

async function maybeGunzip(buf: ArrayBuffer): Promise<Uint8Array> {
  const bytes = new Uint8Array(buf);
  // Check gzip magic header 0x1f 0x8b (immune to transparent HTTP/proxy decompression)
  if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('이 브라우저는 DecompressionStream("gzip")을 지원하지 않습니다.');
    }
    const ds = new DecompressionStream('gzip');
    const stream = new Blob([bytes]).stream().pipeThrough(ds);
    const out = await new Response(stream).arrayBuffer();
    return new Uint8Array(out);
  }
  return bytes;
}

function toCleanArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  if (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength && bytes.buffer instanceof ArrayBuffer) {
    return bytes.buffer;
  }
  return bytes.slice().buffer;
}

function buildBundle(
  manifest: RealMriManifest,
  volume: Uint8Array,
  labels: Uint8Array,
  meshBuffer: ArrayBuffer,
): LoadedMriBundle {
  const [nx, ny, nz] = manifest.dims;
  const expected = nx * ny * nz;
  if (volume.length !== expected) {
    throw new Error(`MRI 볼륨 크기 불일치: expected ${expected}, got ${volume.length}`);
  }
  if (labels.length !== expected) {
    throw new Error(`세그멘테이션 라벨 크기 불일치: expected ${expected}, got ${labels.length}`);
  }

  const byLabelId = new Map<number, MriStructureMeta>();
  const byId = new Map<string, MriStructureMeta>();
  for (const s of manifest.structures) {
    byLabelId.set(s.labelId, s);
    byId.set(s.id, s);
  }

  return {
    manifest,
    volume,
    labels,
    meshBuffer,
    byLabelId,
    byId,
    dispose: () => {
      // No object URLs to revoke for in-memory ArrayBuffer
    },
  };
}

export async function loadMriBundleFromUrl(
  baseUrl: string,
  onProgress?: (pct: number, text: string) => void,
): Promise<LoadedMriBundle> {
  const t0 = performance.now();
  const normBase = baseUrl.replace(/\/+$/, '');
  onProgress?.(10, '매니페스트 로딩...');
  const manifestRes = await fetch(`${normBase}/manifest.json`);
  if (!manifestRes.ok) {
    throw new Error(`매니페스트를 불러올 수 없습니다: HTTP ${manifestRes.status}`);
  }
  const manifest: RealMriManifest = await manifestRes.json();

  onProgress?.(25, '실제 MRI 볼륨 · 3D 메쉬 병렬 로딩...');
  const [volBuf, lblBuf, meshRawBuf] = await Promise.all([
    fetch(`${normBase}/${manifest.files.volume}`).then((r) => {
      if (!r.ok) throw new Error(`MRI 볼륨 다운로드 실패: HTTP ${r.status}`);
      return r.arrayBuffer();
    }),
    fetch(`${normBase}/${manifest.files.labels}`).then((r) => {
      if (!r.ok) throw new Error(`라벨 볼륨 다운로드 실패: HTTP ${r.status}`);
      return r.arrayBuffer();
    }),
    fetch(`${normBase}/${manifest.files.mesh}`).then((r) => {
      if (!r.ok) throw new Error(`3D 메쉬 다운로드 실패: HTTP ${r.status}`);
      return r.arrayBuffer();
    }),
  ]);
  const tFetch = performance.now();

  onProgress?.(70, '볼륨 · 메쉬 압축 해제 중...');
  const [volume, labels, meshBytes] = await Promise.all([
    maybeGunzip(volBuf),
    maybeGunzip(lblBuf),
    maybeGunzip(meshRawBuf),
  ]);
  const tUnzip = performance.now();

  console.info(
    `[MRI Loader] fetch=${(tFetch - t0).toFixed(0)}ms, gunzip=${(tUnzip - tFetch).toFixed(0)}ms, mesh=${(meshBytes.byteLength / 1024).toFixed(0)}KB`,
  );

  onProgress?.(88, '3D 메쉬 초기화...');
  return buildBundle(manifest, volume, labels, toCleanArrayBuffer(meshBytes));
}

export async function checkUrlBundleExists(baseUrl: string): Promise<boolean> {
  const normBase = baseUrl.replace(/\/+$/, '');
  try {
    const res = await fetch(`${normBase}/manifest.json`, { method: 'HEAD' });
    return res.ok;
  } catch {
    return false;
  }
}

export async function loadMriBundleFromFiles(
  fileList: FileList | File[],
  onProgress?: (pct: number, text: string) => void,
): Promise<LoadedMriBundle> {
  const files = Array.from(fileList);
  const byName = new Map<string, File>();
  for (const f of files) {
    byName.set(f.name.toLowerCase(), f);
  }

  const manifestFile = byName.get('manifest.json');
  if (!manifestFile) {
    throw new Error('선택한 파일 중 manifest.json이 없습니다.');
  }

  onProgress?.(15, 'Kaggle 번들 매니페스트 파싱 중...');
  const manifest: RealMriManifest = JSON.parse(await manifestFile.text());

  const volFile = byName.get(manifest.files.volume.toLowerCase()) ?? byName.get('volume.u8.gz');
  const lblFile = byName.get(manifest.files.labels.toLowerCase()) ?? byName.get('labels.u8.gz');
  const meshFile =
    byName.get(manifest.files.mesh.toLowerCase()) ??
    byName.get('knee_seg.glb.gz') ??
    byName.get('knee_seg.glb');

  if (!volFile || !lblFile || !meshFile) {
    throw new Error(
      `필수 파일 누락: manifest.json, ${manifest.files.volume}, ${manifest.files.labels}, ${manifest.files.mesh} 파일을 모두 선택해주세요.`,
    );
  }

  onProgress?.(45, '로컬 볼륨 · 메쉬 병렬 로딩...');
  const [volBuf, lblBuf, meshRawBuf] = await Promise.all([
    volFile.arrayBuffer(),
    lblFile.arrayBuffer(),
    meshFile.arrayBuffer(),
  ]);
  const [volume, labels, meshBytes] = await Promise.all([
    maybeGunzip(volBuf),
    maybeGunzip(lblBuf),
    maybeGunzip(meshRawBuf),
  ]);

  onProgress?.(85, '3D 메쉬 초기화...');
  return buildBundle(manifest, volume, labels, toCleanArrayBuffer(meshBytes));
}
