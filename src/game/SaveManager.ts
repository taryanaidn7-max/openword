import { SaveData, INITIAL_MISSIONS, VehicleType, DEFAULT_CHARACTER_APPEARANCE } from './types';
import {
  cloneStudioCharacterConfig,
  DEFAULT_CHARACTER_CONFIG,
  getInitialStudioCharacterConfig,
  normalizeStudioCharacterConfig,
  saveActiveCharacter,
} from '../character/caract2WorldAdapter';

const STORAGE_KEY = 'mini_life_city_save_v1';

export const DEFAULT_SAVE_DATA: SaveData = {
  money: 200,
  bankBalance: 500,
  level: 1,
  xp: 0,
  stamina: 100,
  tutorialCompleted: false,
  tutorialStepsDone: [],
  lastWorld: 'adventure_city',
  lastSafePos: { x: 0, y: 0, z: 14, yaw: 0 },
  inventory: [],
  ownedVehicles: ['sedan', 'pickup', 'bicycle', 'boat'],
  completedMissions: [],
  currentMissionIndex: 0,
  totalFishCaught: 0,
  hasDeliveryPackage: false,
  courierJobActive: false,
  missionsActive: true,
  character: { ...DEFAULT_CHARACTER_APPEARANCE },
  characterConfig: cloneStudioCharacterConfig(DEFAULT_CHARACTER_CONFIG),
  settings: {
    soundEnabled: true,
    musicVolume: 0.5,
    vehicleVolume: 0.5,
    graphicsQuality: 'medium',
    populationDensity: 60,
    timeSpeed: 1,
    language: 'id',
  },
};

export function loadGameData(): SaveData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const fresh = structuredClone(DEFAULT_SAVE_DATA);
      fresh.characterConfig = getInitialStudioCharacterConfig();
      return fresh;
    }
    const parsed = JSON.parse(raw);
    const mergedOwned: VehicleType[] = Array.isArray(parsed.ownedVehicles)
      ? Array.from(new Set([...parsed.ownedVehicles, 'bicycle', 'boat']))
      : [...DEFAULT_SAVE_DATA.ownedVehicles];
    const rawStamina = typeof parsed.stamina === 'number' && Number.isFinite(parsed.stamina) ? parsed.stamina : 100;
    const rawBank = typeof parsed.bankBalance === 'number' && Number.isFinite(parsed.bankBalance) ? parsed.bankBalance : DEFAULT_SAVE_DATA.bankBalance;
    const rawLevel = typeof parsed.level === 'number' && Number.isFinite(parsed.level) ? Math.max(1, Math.floor(parsed.level)) : 1;
    const rawXp = typeof parsed.xp === 'number' && Number.isFinite(parsed.xp) ? Math.max(0, Math.floor(parsed.xp)) : 0;
    const rawSafePos = parsed.lastSafePos;
    const safePos =
      rawSafePos &&
      typeof rawSafePos.x === 'number' &&
      typeof rawSafePos.y === 'number' &&
      typeof rawSafePos.z === 'number' &&
      typeof rawSafePos.yaw === 'number'
        ? {
            x: Number.isFinite(rawSafePos.x) ? rawSafePos.x : 0,
            y: Number.isFinite(rawSafePos.y) ? Math.max(0, rawSafePos.y) : 0,
            z: Number.isFinite(rawSafePos.z) ? rawSafePos.z : 14,
            yaw: Number.isFinite(rawSafePos.yaw) ? rawSafePos.yaw : 0,
          }
        : { ...DEFAULT_SAVE_DATA.lastSafePos };
    const normalizedCharCfg = normalizeStudioCharacterConfig(parsed.characterConfig);
    return {
      ...structuredClone(DEFAULT_SAVE_DATA),
      ...parsed,
      bankBalance: Math.max(0, rawBank),
      level: rawLevel,
      xp: rawXp,
      stamina: Math.max(0, Math.min(100, rawStamina)),
      tutorialCompleted: Boolean(parsed.tutorialCompleted),
      tutorialStepsDone: Array.isArray(parsed.tutorialStepsDone) ? parsed.tutorialStepsDone.slice(0, 12) : [],
      lastWorld: parsed.lastWorld === 'personal_city' ? 'personal_city' : 'adventure_city',
      lastSafePos: safePos,
      ownedVehicles: mergedOwned,
      character: {
        ...DEFAULT_CHARACTER_APPEARANCE,
        ...(parsed.character || {}),
      },
      characterConfig: normalizedCharCfg ?? getInitialStudioCharacterConfig(),
      settings: {
        ...DEFAULT_SAVE_DATA.settings,
        ...(parsed.settings || {}),
        vehicleVolume:
          typeof parsed.settings?.vehicleVolume === 'number' && Number.isFinite(parsed.settings.vehicleVolume)
            ? Math.max(0, Math.min(1, parsed.settings.vehicleVolume))
            : DEFAULT_SAVE_DATA.settings.vehicleVolume,
        populationDensity:
          typeof parsed.settings?.populationDensity === 'number' && Number.isFinite(parsed.settings.populationDensity)
            ? Math.max(0, Math.min(100, Math.round(parsed.settings.populationDensity)))
            : DEFAULT_SAVE_DATA.settings.populationDensity,
      },
    };
  } catch {
    return structuredClone(DEFAULT_SAVE_DATA);
  }
}

export function saveGameData(data: SaveData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    if (data.characterConfig) {
      saveActiveCharacter(data.characterConfig);
    }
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
