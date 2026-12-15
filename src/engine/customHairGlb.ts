import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ColorConfig, HairColorMode, HairFinishType } from '@/src/types/character';

export interface CustomHairTemplate {
  id: string;
  fileName: string;
  meshes: Array<{
    name: string;
    geometry: THREE.BufferGeometry;
    materials: THREE.Material[];
  }>;
  triangles: number;
  meshCount: number;
  boundsMin: [number, number, number];
  boundsMax: [number, number, number];
}

interface StoredHairRecord {
  id: string;
  fileName: string;
  buffer: ArrayBuffer;
  updatedAt: number;
}

const DB_NAME = 'kobicraft_custom_hairs_db';
const DB_VERSION = 1;
const STORE_NAME = 'hairs';

const gltfLoader = new GLTFLoader();
const templateCache = new Map<string, CustomHairTemplate>();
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

export function subscribeCustomHairs(fn: () => void): () => void {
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

async function saveHairRecordToDb(record: StoredHairRecord): Promise<void> {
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
    // non-fatal
  }
}

async function deleteHairRecordFromDb(id: string): Promise<void> {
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

async function getAllHairRecordsFromDb(): Promise<StoredHairRecord[]> {
  try {
    const db = await openDb();
    const rows = await new Promise<StoredHairRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredHairRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows;
  } catch {
    return [];
  }
}

function normalizeAndCacheHairScene(
  id: string,
  fileName: string,
  scene: THREE.Object3D,
): CustomHairTemplate {
  scene.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(scene);
  const rawSize = new THREE.Vector3();
  const rawCenter = new THREE.Vector3();
  rawBox.getSize(rawSize);
  rawBox.getCenter(rawCenter);

  // Fit comfortably around studio head socket (crown around y=0.38, width ~0.78)
  const maxSpan = Math.max(rawSize.x, rawSize.y, rawSize.z, 0.001);
  const normScale = 0.78 / maxSpan;

  const normOffset = new THREE.Matrix4().makeTranslation(
    -rawCenter.x * normScale,
    0.34 - rawCenter.y * normScale,
    -rawCenter.z * normScale,
  );
  const normScaleMat = new THREE.Matrix4().makeScale(normScale, normScale, normScale);
  const rootTransform = new THREE.Matrix4().multiplyMatrices(normOffset, normScaleMat);

  const meshes: CustomHairTemplate['meshes'] = [];
  let triangles = 0;
  const globalBox = new THREE.Box3();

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
    if (geo.boundingBox) {
      globalBox.union(geo.boundingBox);
    }

    // Generate clean cylindrical UVs if mesh doesn't have UVs
    if (!geo.attributes.uv && geo.attributes.position && geo.boundingBox) {
      const pos = geo.attributes.position;
      const minY = geo.boundingBox.min.y;
      const spanY = Math.max(0.001, geo.boundingBox.max.y - minY);
      const uvs = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        uvs[i * 2] = Math.atan2(x, z) / (Math.PI * 2) + 0.5;
        uvs[i * 2 + 1] = THREE.MathUtils.clamp((y - minY) / spanY, 0, 1);
      }
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    }

    if (geo.index) {
      triangles += Math.round(geo.index.count / 3);
    } else if (geo.attributes.position) {
      triangles += Math.round(geo.attributes.position.count / 3);
    }

    const rawMats = Array.isArray(src.material) ? src.material : [src.material];
    const materials = rawMats.map((m) => {
      if (!m) {
        return new THREE.MeshStandardMaterial({ color: '#3E2723', roughness: 0.56, metalness: 0.04 });
      }
      return m.clone();
    });

    meshes.push({
      name: src.name || `GlbHairPart_${meshes.length}`,
      geometry: geo,
      materials,
    });
  });

  if (meshes.length === 0) {
    throw new Error('Model GLB/glTF rambut tidak memiliki mesh.');
  }

  const template: CustomHairTemplate = {
    id,
    fileName,
    meshes,
    triangles,
    meshCount: meshes.length,
    boundsMin: [globalBox.min.x, globalBox.min.y, globalBox.min.z],
    boundsMax: [globalBox.max.x, globalBox.max.y, globalBox.max.z],
  };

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

async function parseHairGlbBuffer(
  id: string,
  fileName: string,
  buffer: ArrayBuffer,
): Promise<CustomHairTemplate> {
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    gltfLoader.parse(buffer.slice(0), '', resolve, reject);
  });
  return normalizeAndCacheHairScene(id, fileName, gltf.scene);
}

export async function importCustomHairGlbFile(file: File): Promise<CustomHairTemplate> {
  const ext = file.name.split('.').pop()?.toLowerCase();
  if (ext !== 'glb' && ext !== 'gltf') {
    throw new Error('Format harus .glb atau .gltf');
  }
  const id = `hair_glb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const buffer = await file.arrayBuffer();
  const template = await parseHairGlbBuffer(id, file.name, buffer);
  await saveHairRecordToDb({
    id,
    fileName: file.name,
    buffer,
    updatedAt: Date.now(),
  });
  notifyListeners();
  return template;
}

export async function deleteCustomHairGlb(id: string): Promise<void> {
  const prev = templateCache.get(id);
  if (prev) {
    prev.meshes.forEach((m) => {
      m.geometry.dispose();
      m.materials.forEach((mat) => mat.dispose());
    });
    templateCache.delete(id);
  }
  await deleteHairRecordFromDb(id);
  notifyListeners();
}

export async function hydrateAllCustomHairsFromDb(): Promise<void> {
  if (hydrated) return;
  if (hydratingPromise) return hydratingPromise;

  hydratingPromise = (async () => {
    const records = await getAllHairRecordsFromDb();
    let loadedAny = false;
    for (const rec of records) {
      if (!rec?.buffer || templateCache.has(rec.id)) continue;
      try {
        await parseHairGlbBuffer(rec.id, rec.fileName, rec.buffer);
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

export function getCachedCustomHair(id: string): CustomHairTemplate | null {
  return templateCache.get(id) ?? null;
}

export function listCachedCustomHairs(): CustomHairTemplate[] {
  return Array.from(templateCache.values());
}

function applyVertexColorPattern(
  geo: THREE.BufferGeometry,
  colors: ColorConfig,
  colorMode: HairColorMode,
  boundsMin: [number, number, number],
  boundsMax: [number, number, number],
) {
  const pos = geo.attributes.position;
  if (!pos) return;

  const c1 = new THREE.Color(colors.primary);
  const c2 = new THREE.Color(colors.secondary);
  const c3 = new THREE.Color(colors.accent);
  const tmp = new THREE.Color();

  const minX = boundsMin[0];
  const spanX = Math.max(0.001, boundsMax[0] - minX);
  const minY = boundsMin[1];
  const spanY = Math.max(0.001, boundsMax[1] - minY);

  const vertColors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ty = THREE.MathUtils.clamp((y - minY) / spanY, 0, 1);
    const tx = THREE.MathUtils.clamp((x - minX) / spanX, 0, 1);

    if (colorMode === 'gradient') {
      // Top = primary, middle = secondary, bottom tips = accent/secondary blend
      if (ty > 0.35) {
        const t = (1 - ty) / 0.65;
        tmp.copy(c1).lerp(c2, t);
      } else {
        const t = (0.35 - ty) / 0.35;
        tmp.copy(c2).lerp(c3, t * 0.45);
      }
    } else if (colorMode === 'gradient_lr') {
      tmp.copy(c1).lerp(c2, tx);
    } else if (colorMode === 'highlights') {
      const angle = Math.atan2(x, z);
      const streak = Math.pow(Math.max(0, Math.sin(angle * 7 + y * 3.5)), 3);
      const accentStreak = Math.pow(Math.max(0, Math.cos(angle * 5 - y * 2.5)), 5);
      tmp.copy(c1).lerp(c2, streak * 0.85).lerp(c3, accentStreak * 0.65);
    } else if (colorMode === 'rainbow') {
      const hue = (1 - ty * 0.65 + (Math.atan2(x, z) / (Math.PI * 2) + 0.5) * 0.35) % 1;
      tmp.setHSL(hue < 0 ? hue + 1 : hue, 0.82, 0.56);
    } else {
      tmp.copy(c1);
    }

    vertColors[i * 3] = tmp.r;
    vertColors[i * 3 + 1] = tmp.g;
    vertColors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(vertColors, 3));
}

export function buildHairFinishMaterial(
  baseColorHex: string,
  finish: HairFinishType,
  useVertexColors: boolean,
): THREE.Material {
  const color = new THREE.Color(useVertexColors ? '#FFFFFF' : baseColorHex);

  switch (finish) {
    case 'matte':
      return new THREE.MeshStandardMaterial({
        color,
        vertexColors: useVertexColors,
        roughness: 0.94,
        metalness: 0.0,
      });
    case 'glossy':
      return new THREE.MeshPhysicalMaterial({
        color,
        vertexColors: useVertexColors,
        roughness: 0.14,
        metalness: 0.08,
        clearcoat: 0.95,
        clearcoatRoughness: 0.08,
      });
    case 'metallic':
      return new THREE.MeshStandardMaterial({
        color,
        vertexColors: useVertexColors,
        roughness: 0.22,
        metalness: 0.88,
      });
    case 'pearl':
      return new THREE.MeshPhysicalMaterial({
        color,
        vertexColors: useVertexColors,
        roughness: 0.26,
        metalness: 0.22,
        clearcoat: 0.55,
        clearcoatRoughness: 0.18,
        iridescence: 0.85,
        iridescenceIOR: 1.45,
      });
    case 'neon':
      return new THREE.MeshStandardMaterial({
        color,
        vertexColors: useVertexColors,
        roughness: 0.34,
        metalness: 0.12,
        emissive: new THREE.Color(baseColorHex),
        emissiveIntensity: 0.52,
      });
    case 'transparent':
      return new THREE.MeshPhysicalMaterial({
        color,
        vertexColors: useVertexColors,
        roughness: 0.10,
        metalness: 0.05,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.72,
      });
    case 'normal':
    default:
      return new THREE.MeshStandardMaterial({
        color,
        vertexColors: useVertexColors,
        roughness: 0.56,
        metalness: 0.04,
      });
  }
}

function applyFinishToOriginalMaterial(
  mat: THREE.Material,
  finish: HairFinishType,
  primaryHex: string,
): THREE.Material {
  if (finish === 'normal') return mat;

  const std = mat as THREE.MeshStandardMaterial;
  const map = std.map ?? null;
  const normalMap = std.normalMap ?? null;
  const baseCol = std.color ? std.color.clone() : new THREE.Color('#FFFFFF');

  if (finish === 'glossy' || finish === 'pearl' || finish === 'transparent') {
    const phys = new THREE.MeshPhysicalMaterial({
      color: baseCol,
      map,
      normalMap,
      roughness: finish === 'glossy' ? 0.14 : finish === 'pearl' ? 0.26 : 0.10,
      metalness: finish === 'glossy' ? 0.08 : finish === 'pearl' ? 0.22 : 0.05,
      clearcoat: finish === 'pearl' ? 0.55 : 0.95,
      clearcoatRoughness: 0.1,
      ...(finish === 'pearl' ? { iridescence: 0.85, iridescenceIOR: 1.45 } : {}),
      ...(finish === 'transparent' ? { transparent: true, opacity: 0.72 } : {}),
    });
    return phys;
  }

  const next = std.clone();
  if (finish === 'matte') {
    next.roughness = 0.94;
    next.metalness = 0.0;
  } else if (finish === 'metallic') {
    next.roughness = 0.22;
    next.metalness = 0.88;
  } else if (finish === 'neon') {
    next.roughness = 0.34;
    next.metalness = 0.12;
    next.emissive = new THREE.Color(primaryHex);
    next.emissiveIntensity = 0.52;
  }
  return next;
}

export function cloneCustomHairForRig(
  id: string,
  colors: ColorConfig,
  colorMode: HairColorMode,
  finish: HairFinishType,
  regGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  regMat: <T extends THREE.Material>(m: T) => T,
): THREE.Group | null {
  const tpl = templateCache.get(id);
  if (!tpl) return null;

  const group = new THREE.Group();
  group.name = 'CustomGlbHair';

  const useVertexColors =
    colorMode === 'gradient' ||
    colorMode === 'gradient_lr' ||
    colorMode === 'highlights' ||
    colorMode === 'rainbow';

  tpl.meshes.forEach((part) => {
    const geo = regGeo(part.geometry.clone());
    if (useVertexColors) {
      applyVertexColorPattern(geo, colors, colorMode, tpl.boundsMin, tpl.boundsMax);
    } else if (geo.attributes.color) {
      geo.deleteAttribute('color');
    }

    let matOrArray: THREE.Material | THREE.Material[];
    if (colorMode === 'original') {
      if (part.materials.length === 1) {
        matOrArray = regMat(applyFinishToOriginalMaterial(part.materials[0].clone(), finish, colors.primary));
      } else {
        matOrArray = part.materials.map((m) =>
          regMat(applyFinishToOriginalMaterial(m.clone(), finish, colors.primary)),
        );
      }
    } else {
      matOrArray = regMat(buildHairFinishMaterial(colors.primary, finish, useVertexColors));
    }

    const mesh = new THREE.Mesh(geo, matOrArray);
    mesh.name = part.name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  });

  return group;
}
