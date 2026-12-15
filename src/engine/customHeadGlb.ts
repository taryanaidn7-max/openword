import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface CustomHeadTemplate {
  id: string;
  fileName: string;
  meshes: Array<{
    name: string;
    geometry: THREE.BufferGeometry;
    materials: THREE.Material[];
  }>;
  triangles: number;
  meshCount: number;
  boundsSize: [number, number, number];
}

interface StoredHeadRecord {
  id: string;
  fileName: string;
  buffer: ArrayBuffer;
  updatedAt: number;
}

const DB_NAME = 'kobicraft_custom_heads_db';
const DB_VERSION = 1;
const STORE_NAME = 'heads';
export const DEFAULT_CUSTOM_HEAD_ID = 'active_custom_head';

const gltfLoader = new GLTFLoader();
const templateCache = new Map<string, CustomHeadTemplate>();
const listeners = new Set<() => void>();
let hydrated = false;
let hydratingPromise: Promise<void> | null = null;

function notifyListeners() {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  });
}

export function subscribeCustomHeads(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
  });
}

async function saveHeadRecordToDb(record: StoredHeadRecord): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // non-fatal if storage blocked
  }
}

async function deleteHeadRecordFromDb(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

async function getAllHeadRecordsFromDb(): Promise<StoredHeadRecord[]> {
  try {
    const db = await openDb();
    const rows = await new Promise<StoredHeadRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredHeadRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows;
  } catch {
    return [];
  }
}

function normalizeAndCacheScene(
  id: string,
  fileName: string,
  scene: THREE.Object3D,
): CustomHeadTemplate {
  scene.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(scene);
  const rawSize = new THREE.Vector3();
  const rawCenter = new THREE.Vector3();
  rawBox.getSize(rawSize);
  rawBox.getCenter(rawCenter);

  const safeH = rawSize.y > 0.001 ? rawSize.y : Math.max(rawSize.x, rawSize.z, 0.001);
  // Fit neatly to the studio head proportions (~0.70 height, max horizontal span ~0.90)
  let normScale = 0.70 / safeH;
  const maxSpanXZ = Math.max(rawSize.x, rawSize.z);
  if (maxSpanXZ * normScale > 0.92) {
    normScale = 0.92 / Math.max(maxSpanXZ, 0.001);
  }

  const normOffset = new THREE.Matrix4().makeTranslation(
    -rawCenter.x * normScale,
    0.06 - rawBox.min.y * normScale,
    -rawCenter.z * normScale,
  );
  const normScaleMat = new THREE.Matrix4().makeScale(normScale, normScale, normScale);
  const rootTransform = new THREE.Matrix4().multiplyMatrices(normOffset, normScaleMat);

  const meshes: CustomHeadTemplate['meshes'] = [];
  let triangles = 0;

  scene.traverse((obj) => {
    const src = obj as THREE.Mesh;
    if (!src.isMesh || !src.geometry) return;

    const geo = src.geometry.clone();
    const bakedMat = new THREE.Matrix4().multiplyMatrices(rootTransform, src.matrixWorld);
    geo.applyMatrix4(bakedMat);
    if (!geo.attributes.normal) {
      geo.computeVertexNormals();
    }
    geo.computeBoundingBox();
    geo.computeBoundingSphere();

    if (geo.index) {
      triangles += Math.round(geo.index.count / 3);
    } else if (geo.attributes.position) {
      triangles += Math.round(geo.attributes.position.count / 3);
    }

    const rawMats = Array.isArray(src.material) ? src.material : [src.material];
    const materials = rawMats.map((m) => {
      if (!m) {
        return new THREE.MeshStandardMaterial({ color: '#F5D0B8', roughness: 0.65, metalness: 0.02 });
      }
      return m.clone();
    });

    meshes.push({
      name: src.name || `GlbHeadPart_${meshes.length}`,
      geometry: geo,
      materials,
    });
  });

  if (meshes.length === 0) {
    throw new Error('Model GLB/glTF tidak memiliki mesh.');
  }

  const template: CustomHeadTemplate = {
    id,
    fileName,
    meshes,
    triangles,
    meshCount: meshes.length,
    boundsSize: [
      Number((rawSize.x * normScale).toFixed(3)),
      Number((rawSize.y * normScale).toFixed(3)),
      Number((rawSize.z * normScale).toFixed(3)),
    ],
  };

  // Dispose any previous cached template geometries/materials for same id
  const prev = templateCache.get(id);
  if (prev) {
    prev.meshes.forEach((m) => {
      m.geometry.dispose();
      m.materials.forEach((mat) => mat.dispose());
    });
  }

  templateCache.set(id, template);
  return template;
}

async function parseGlbBuffer(
  id: string,
  fileName: string,
  buffer: ArrayBuffer,
): Promise<CustomHeadTemplate> {
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    gltfLoader.parse(buffer.slice(0), '', resolve, reject);
  });
  return normalizeAndCacheScene(id, fileName, gltf.scene);
}

export async function importCustomHeadGlbFile(
  file: File,
  id: string = DEFAULT_CUSTOM_HEAD_ID,
): Promise<CustomHeadTemplate> {
  const ext = file.name.split('.').pop()?.toLowerCase();
  if (ext !== 'glb' && ext !== 'gltf') {
    throw new Error('Format harus .glb atau .gltf');
  }
  const buffer = await file.arrayBuffer();
  const template = await parseGlbBuffer(id, file.name, buffer);
  await saveHeadRecordToDb({
    id,
    fileName: file.name,
    buffer,
    updatedAt: Date.now(),
  });
  notifyListeners();
  return template;
}

export async function deleteCustomHeadGlb(id: string = DEFAULT_CUSTOM_HEAD_ID): Promise<void> {
  const prev = templateCache.get(id);
  if (prev) {
    prev.meshes.forEach((m) => {
      m.geometry.dispose();
      m.materials.forEach((mat) => mat.dispose());
    });
    templateCache.delete(id);
  }
  await deleteHeadRecordFromDb(id);
  notifyListeners();
}

export async function hydrateAllCustomHeadsFromDb(): Promise<void> {
  if (hydrated) return;
  if (hydratingPromise) return hydratingPromise;

  hydratingPromise = (async () => {
    const records = await getAllHeadRecordsFromDb();
    let loadedAny = false;
    for (const rec of records) {
      if (!rec?.buffer || templateCache.has(rec.id)) continue;
      try {
        await parseGlbBuffer(rec.id, rec.fileName, rec.buffer);
        loadedAny = true;
      } catch {
        // skip corrupted entry
      }
    }
    hydrated = true;
    if (loadedAny) {
      notifyListeners();
    }
  })();

  return hydratingPromise;
}

export function getCachedCustomHead(id: string = DEFAULT_CUSTOM_HEAD_ID): CustomHeadTemplate | null {
  return templateCache.get(id) ?? null;
}

export function cloneCustomHeadForRig(
  id: string,
  skinMat: THREE.Material,
  useSkinColor: boolean,
  regGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  regMat: <T extends THREE.Material>(m: T) => T,
): THREE.Group | null {
  const tpl = templateCache.get(id);
  if (!tpl) return null;

  const group = new THREE.Group();
  group.name = 'CustomGlbHead';

  tpl.meshes.forEach((part) => {
    const geo = regGeo(part.geometry.clone());
    let matOrArray: THREE.Material | THREE.Material[];
    if (useSkinColor) {
      matOrArray = skinMat;
    } else if (part.materials.length === 1) {
      matOrArray = regMat(part.materials[0].clone());
    } else {
      matOrArray = part.materials.map((m) => regMat(m.clone()));
    }

    const mesh = new THREE.Mesh(geo, matOrArray);
    mesh.name = part.name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  });

  return group;
}

function roundNum(n: number): number {
  return Math.round(n * 100000) / 100000;
}

export function exportCustomHeadAsThreeJsCode(
  id: string = DEFAULT_CUSTOM_HEAD_ID,
): { fileName: string; code: string } | null {
  const tpl = templateCache.get(id);
  if (!tpl) return null;

  const safeBase = tpl.fileName.replace(/\.(glb|gltf)$/i, '').replace(/[^a-zA-Z0-9_-]/g, '_') || 'custom_head';

  const meshBlocks = tpl.meshes.map((part, idx) => {
    const posAttr = part.geometry.attributes.position;
    const normAttr = part.geometry.attributes.normal;
    const uvAttr = part.geometry.attributes.uv;
    const idxAttr = part.geometry.index;

    const positions: number[] = [];
    if (posAttr) {
      for (let i = 0; i < posAttr.count; i++) {
        positions.push(roundNum(posAttr.getX(i)), roundNum(posAttr.getY(i)), roundNum(posAttr.getZ(i)));
      }
    }

    const normals: number[] = [];
    if (normAttr) {
      for (let i = 0; i < normAttr.count; i++) {
        normals.push(roundNum(normAttr.getX(i)), roundNum(normAttr.getY(i)), roundNum(normAttr.getZ(i)));
      }
    }

    const uvs: number[] = [];
    if (uvAttr) {
      for (let i = 0; i < uvAttr.count; i++) {
        uvs.push(roundNum(uvAttr.getX(i)), roundNum(uvAttr.getY(i)));
      }
    }

    const indices: number[] = [];
    if (idxAttr) {
      for (let i = 0; i < idxAttr.count; i++) {
        indices.push(idxAttr.getX(i));
      }
    }

    const firstMat = part.materials[0] as THREE.MeshStandardMaterial | undefined;
    const colorHex = firstMat?.color ? `#${firstMat.color.getHexString()}` : '#FFE4D2';
    const roughness = typeof firstMat?.roughness === 'number' ? roundNum(firstMat.roughness) : 0.65;
    const metalness = typeof firstMat?.metalness === 'number' ? roundNum(firstMat.metalness) : 0.02;

    return `  // Mesh ${idx + 1}: ${part.name}
  {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([${positions.join(',')}], 3));
    ${normals.length ? `geo.setAttribute('normal', new THREE.Float32BufferAttribute([${normals.join(',')}], 3));` : 'geo.computeVertexNormals();'}
    ${uvs.length ? `geo.setAttribute('uv', new THREE.Float32BufferAttribute([${uvs.join(',')}], 2));` : ''}
    ${indices.length ? `geo.setIndex([${indices.join(',')}]);` : ''}
    const mat = new THREE.MeshStandardMaterial({ color: '${colorHex}', roughness: ${roughness}, metalness: ${metalness} });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = ${JSON.stringify(part.name)};
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }`;
  });

  const code = `import * as THREE from 'three';

// Converted from ${tpl.fileName} (${tpl.meshCount} mesh, ${tpl.triangles} triangles)
export function createCustomHead_${safeBase}(): THREE.Group {
  const group = new THREE.Group();
  group.name = ${JSON.stringify(safeBase)};
${meshBlocks.join('\n\n')}
  return group;
}
`;

  return {
    fileName: `${safeBase}_threejs.ts`,
    code,
  };
}
