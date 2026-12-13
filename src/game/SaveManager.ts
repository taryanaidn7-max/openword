import { SaveData, INITIAL_MISSIONS, VehicleType, DEFAULT_CHARACTER_APPEARANCE } from './types';
import { DEFAULT_CHARACTER_CONFIG, cloneCharacterConfig } from '../character/types';
import { validateAndNormalizeCharacterJSON } from '../character/characterIO';

const STORAGE_KEY = 'mini_life_city_save_v1';

export const DEFAULT_SAVE_DATA: SaveData = {
  money: 200,
  stamina: 100,
  inventory: [],
  ownedVehicles: ['sedan', 'pickup', 'bicycle', 'boat'],
  completedMissions: [],
  currentMissionIndex: 0,
  totalFishCaught: 0,
  hasDeliveryPackage: false,
  courierJobActive: false,
  missionsActive: true,
  character: { ...DEFAULT_CHARACTER_APPEARANCE },
  characterConfig: cloneCharacterConfig(DEFAULT_CHARACTER_CONFIG),
  settings: {
    soundEnabled: true,
    musicVolume: 0.5,
    vehicleVolume: 0.5,
    graphicsQuality: 'high',
    timeSpeed: 1,
    language: 'id',
  },
};

export function loadGameData(): SaveData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_SAVE_DATA);
    const parsed = JSON.parse(raw);
    const mergedOwned: VehicleType[] = Array.isArray(parsed.ownedVehicles)
      ? Array.from(new Set([...parsed.ownedVehicles, 'bicycle', 'boat']))
      : [...DEFAULT_SAVE_DATA.ownedVehicles];
    const rawStamina = typeof parsed.stamina === 'number' && Number.isFinite(parsed.stamina) ? parsed.stamina : 100;
    const rawCfg = parsed.characterConfig;
    const isLegacyDefault =
      !rawCfg ||
      rawCfg.version !== DEFAULT_CHARACTER_CONFIG.version ||
      rawCfg.skinColor?.toUpperCase() === '#FDE047';
    const normalizedCharCfg =
      !isLegacyDefault && rawCfg ? validateAndNormalizeCharacterJSON(rawCfg) : null;
    return {
      ...structuredClone(DEFAULT_SAVE_DATA),
      ...parsed,
      stamina: Math.max(0, Math.min(100, rawStamina)),
      ownedVehicles: mergedOwned,
      character: {
        ...DEFAULT_CHARACTER_APPEARANCE,
        ...(parsed.character || {}),
      },
      characterConfig:
        normalizedCharCfg && normalizedCharCfg.valid && normalizedCharCfg.config
          ? normalizedCharCfg.config
          : cloneCharacterConfig(DEFAULT_CHARACTER_CONFIG),
      settings: {
        ...DEFAULT_SAVE_DATA.settings,
        ...(parsed.settings || {}),
        vehicleVolume:
          typeof parsed.settings?.vehicleVolume === 'number' && Number.isFinite(parsed.settings.vehicleVolume)
            ? Math.max(0, Math.min(1, parsed.settings.vehicleVolume))
            : DEFAULT_SAVE_DATA.settings.vehicleVolume,
      },
    };
  } catch {
    return structuredClone(DEFAULT_SAVE_DATA);
  }
}

export function saveGameData(data: SaveData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export function resetGameData(): SaveData {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
  return structuredClone(DEFAULT_SAVE_DATA);
}

export function hydrateMissions(save: SaveData) {
  return INITIAL_MISSIONS.map((m) => ({
    ...m,
    completed: save.completedMissions.includes(m.id),
    progress: save.completedMissions.includes(m.id) ? m.goal : 0,
  }));
}

export function unlockVehicleInSave(save: SaveData, type: VehicleType): SaveData {
  if (!save.ownedVehicles.includes(type)) {
    save.ownedVehicles.push(type);
  }
  saveGameData(save);
  return save;
}
