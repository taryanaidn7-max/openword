import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import {
  BodyProportions,
  CharacterAssetDef,
  CharacterConfigJSON,
  DEFAULT_BODY_PROPORTIONS,
  DEFAULT_CHARACTER_CONFIG,
  cloneCharacterConfig,
  normalizeHex,
} from './types';

const SAVED_CHARACTERS_KEY = 'mini_life_city_saved_characters_v2';
const MAX_IMPORT_BYTES = 12 * 1024 * 1024; // 12 MB safety limit

export interface SavedCharacterEntry {
  id: string;
  name: string;
  updatedAt: number;
  config: CharacterConfigJSON;
  thumbnail?: string;
}

export function listSavedCharacters(): SavedCharacterEntry[] {
  try {
    const raw = localStorage.getItem(SAVED_CHARACTERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistSavedCharacters(entries: SavedCharacterEntry[]) {
  try {
    localStorage.setItem(SAVED_CHARACTERS_KEY, JSON.stringify(entries));
  } catch {
    // Ignore quota errors
  }
}

export function saveCharacterSlot(config: CharacterConfigJSON, thumbnail?: string): SavedCharacterEntry {
  const entries = listSavedCharacters();
  const id = config.characterId || `char_${Date.now()}`;
  const cleanConfig = cloneCharacterConfig({ ...config, characterId: id, updatedAt: Date.now() });
  const entry: SavedCharacterEntry = {
    id,
    name: cleanConfig.name || 'Karakter Baru',
    updatedAt: Date.now(),
    config: cleanConfig,
    thumbnail,
  };
  const idx = entries.findIndex((e) => e.id === id);
  if (idx >= 0) {
    entries[idx] = { ...entries[idx], ...entry, thumbnail: thumbnail || entries[idx].thumbnail };
  } else {
    entries.unshift(entry);
  }
  persistSavedCharacters(entries);
  return entry;
}

export function duplicateCharacterSlot(id: string): SavedCharacterEntry | null {
  const entries = listSavedCharacters();
  const src = entries.find((e) => e.id === id);
  if (!src) return null;
  const copyId = `char_${Date.now()}_${Math.floor(Math.random() * 999)}`;
  const copyCfg = cloneCharacterConfig(src.config);
  copyCfg.characterId = copyId;
  copyCfg.name = `${src.name} (Salinan)`;
  const copyEntry: SavedCharacterEntry = {
    id: copyId,
    name: copyCfg.name,
    updatedAt: Date.now(),
    config: copyCfg,
    thumbnail: src.thumbnail,
  };
  entries.unshift(copyEntry);
  persistSavedCharacters(entries);
  return copyEntry;
}

export function renameCharacterSlot(id: string, newName: string): SavedCharacterEntry | null {
  const trimmed = newName.trim();
  if (!trimmed) return null;
  const entries = listSavedCharacters();
  const idx = entries.findIndex((e) => e.id === id);
  if (idx < 0) return null;
  entries[idx].name = trimmed;
  entries[idx].config.name = trimmed;
  entries[idx].updatedAt = Date.now();
  persistSavedCharacters(entries);
  return entries[idx];
}

export function deleteCharacterSlot(id: string): boolean {
  const entries = listSavedCharacters();
  const next = entries.filter((e) => e.id !== id);
  if (next.length === entries.length) return false;
  persistSavedCharacters(next);
  return true;
}

export function validateAndNormalizeCharacterJSON(raw: unknown): {
  valid: boolean;
  config?: CharacterConfigJSON;
  error?: string;
} {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Format JSON tidak valid (harus berupa objek konfigurasi karakter).' };
  }
  const obj = raw as Partial<CharacterConfigJSON>;
  const base = cloneCharacterConfig(DEFAULT_CHARACTER_CONFIG);

  const merged: CharacterConfigJSON = {
    ...base,
    characterId: typeof obj.characterId === 'string' && obj.characterId.trim() ? obj.characterId.trim() : `char_${Date.now()}`,
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : 'Karakter Impor',
    version: typeof obj.version === 'string' ? obj.version : '2.0.0',
    baseModel: (['base_01', 'base_02', 'base_03', 'base_04'].includes(obj.baseModel as string)
      ? obj.baseModel
      : base.baseModel) as CharacterConfigJSON['baseModel'],
    skinColor: normalizeHex(obj.skinColor || base.skinColor, base.skinColor),
    personality: obj.personality || base.personality,
    mood: obj.mood || base.mood,
    signatureDetail: obj.signatureDetail || base.signatureDetail,
    face: {
      ...base.face,
      ...(obj.face || {}),
      eyeColor: normalizeHex(obj.face?.eyeColor || base.face.eyeColor, base.face.eyeColor),
      blushColor: normalizeHex(obj.face?.blushColor || base.face.blushColor, base.face.blushColor),
      lipColor: normalizeHex(obj.face?.lipColor || base.face.lipColor || '#141824', '#141824'),
    },
    hair: {
      ...base.hair,
      ...(obj.hair || {}),
      color: normalizeHex(obj.hair?.color || base.hair.color, base.hair.color),
      secondaryColor: normalizeHex(obj.hair?.secondaryColor || base.hair.secondaryColor, base.hair.secondaryColor),
    },
    clothing: {
      ...base.clothing,
      ...(obj.clothing || {}),
    },
    accessories: Array.isArray(obj.accessories) ? obj.accessories.filter((a) => typeof a === 'string') : base.accessories,
    specialItem: typeof obj.specialItem === 'string' ? obj.specialItem : base.specialItem,
    colors: {
      headwear: { ...base.colors.headwear, ...(obj.colors?.headwear || {}) },
      top: { ...base.colors.top, ...(obj.colors?.top || {}) },
      bottom: { ...base.colors.bottom, ...(obj.colors?.bottom || {}) },
      shoes: { ...base.colors.shoes, ...(obj.colors?.shoes || {}) },
      accessories: { ...base.colors.accessories, ...(obj.colors?.accessories || {}) },
      special: { ...base.colors.special, ...(obj.colors?.special || {}) },
    },
    transforms: obj.transforms && typeof obj.transforms === 'object' ? obj.transforms : {},
    bodyProportions: (() => {
      const rawBp = obj.bodyProportions as Partial<BodyProportions> | undefined;
      const clampScale = (val: unknown, fallback: number, min = 0.72, max = 1.45) =>
        typeof val === 'number' && Number.isFinite(val) ? Math.max(min, Math.min(max, val)) : fallback;
      return {
        headWidth: clampScale(rawBp?.headWidth, DEFAULT_BODY_PROPORTIONS.headWidth, 0.78, 1.28),
        torsoWidth: clampScale(rawBp?.torsoWidth, DEFAULT_BODY_PROPORTIONS.torsoWidth, 0.72, 1.4),
        armThickness: clampScale(rawBp?.armThickness, DEFAULT_BODY_PROPORTIONS.armThickness, 0.72, 1.4),
        thighThickness: clampScale(rawBp?.thighThickness, DEFAULT_BODY_PROPORTIONS.thighThickness, 0.72, 1.4),
        calfThickness: clampScale(rawBp?.calfThickness, DEFAULT_BODY_PROPORTIONS.calfThickness, 0.72, 1.45),
      };
    })(),
    customTextureMap: obj.customTextureMap && typeof obj.customTextureMap === 'object' ? obj.customTextureMap : undefined,
    updatedAt: Date.now(),
  };

  return { valid: true, config: merged };
}

export function triggerFileDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function exportCharacterJSON(config: CharacterConfigJSON) {
  const jsonStr = JSON.stringify(config, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const safeName = (config.name || config.characterId || 'character').replace(/[^a-z0-9_-]/gi, '_').toLowerCase();
  triggerFileDownload(blob, `${safeName}.character.json`);
}

export function exportAssetJSON(asset: CharacterAssetDef) {
  const jsonStr = JSON.stringify(asset, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  triggerFileDownload(blob, `${asset.id}.asset.json`);
}

export async function exportCharacterGLB(rootGroup: THREE.Object3D, filenameBase = 'character'): Promise<void> {
  const exporter = new GLTFExporter();
  return new Promise((resolve, reject) => {
    exporter.parse(
      rootGroup,
      (result) => {
        if (result instanceof ArrayBuffer) {
          const blob = new Blob([result], { type: 'model/gltf-binary' });
          const safe = filenameBase.replace(/[^a-z0-9_-]/gi, '_').toLowerCase();
          triggerFileDownload(blob, `${safe}.glb`);
          resolve();
        } else {
          const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' });
          const safe = filenameBase.replace(/[^a-z0-9_-]/gi, '_').toLowerCase();
          triggerFileDownload(blob, `${safe}.gltf`);
          resolve();
        }
      },
      (err) => reject(err),
      { binary: true, onlyVisible: true }
    );
  });
}

export async function validateAndParseGLBFile(file: File): Promise<{
  valid: boolean;
  dataUrl?: string;
  triangleCount?: number;
  materialCount?: number;
  error?: string;
}> {
  const ext = file.name.toLowerCase().split('.').pop();
  if (ext !== 'glb' && ext !== 'gltf') {
    return { valid: false, error: 'Format file harus .glb atau .gltf.' };
  }
  if (file.size > MAX_IMPORT_BYTES) {
    return { valid: false, error: 'Ukuran file melebihi batas maksimal 12 MB.' };
  }

  try {
    const buffer = await file.arrayBuffer();
    const loader = new GLTFLoader();
    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      loader.parse(buffer, '', resolve, reject);
    });

    let triangles = 0;
    const matSet = new Set<THREE.Material>();
    let meshCount = 0;

    gltf.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        meshCount++;
        const mesh = obj as THREE.Mesh;
        const geo = mesh.geometry;
        if (geo.index) {
          triangles += geo.index.count / 3;
        } else if (geo.attributes.position) {
          triangles += geo.attributes.position.count / 3;
        }
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m) matSet.add(m);
        }
      }
    });

    if (meshCount === 0) {
      return { valid: false, error: 'Model GLB/glTF tidak mengandung mesh 3D yang valid.' };
    }
    if (triangles > 35000) {
      return {
        valid: false,
        error: `Jumlah polygon terlalu tinggi (${Math.round(triangles)} tris). Batas maksimal 35.000 tris agar tetap ringan.`,
      };
    }

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Gagal membaca data model.'));
      reader.readAsDataURL(file);
    });

    return {
      valid: true,
      dataUrl,
      triangleCount: Math.round(triangles),
      materialCount: matSet.size,
    };
  } catch (err) {
    return {
      valid: false,
      error: `Validasi GLB/glTF gagal: ${err instanceof Error ? err.message : 'file korup atau tidak kompatibel.'}`,
    };
  }
}

export async function validateAndReadPngTexture(file: File): Promise<{
  valid: boolean;
  dataUrl?: string;
  width?: number;
  height?: number;
  error?: string;
}> {
  if (!file.type.includes('png') && !file.name.toLowerCase().endsWith('.png')) {
    return { valid: false, error: 'File tekstur harus berformat PNG.' };
  }
  if (file.size > 4 * 1024 * 1024) {
    return { valid: false, error: 'Ukuran PNG tekstur maksimal 4 MB.' };
  }

  try {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Gagal membaca PNG.'));
      reader.readAsDataURL(file);
    });

    const dims = await new Promise<{ w: number; h: number }>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve({ w: img.width, h: img.height });
      img.onerror = () => reject(new Error('Gambar PNG tidak valid.'));
      img.src = dataUrl;
    });

    if (dims.w > 2048 || dims.h > 2048) {
      return { valid: false, error: `Resolusi PNG terlalu besar (${dims.w}x${dims.h}). Maksimal 2048x2048.` };
    }

    return { valid: true, dataUrl, width: dims.w, height: dims.h };
  } catch (err) {
    return { valid: false, error: err instanceof Error ? err.message : 'Gagal memuat PNG.' };
  }
}
