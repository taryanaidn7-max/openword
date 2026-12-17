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
  ownedProperties: [],
  staminaBonusClaimed: false,
  staminaShieldTimer: 0,
  turboBoostTimer: 0,
  energyPacks: { shieldCount: 0, turboCount: 0, mealCount: 0 },
  jobStreak: 0,
  purchasedShopTags: [],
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
    username: '',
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
      lastSafePosAt:
        typeof parsed.lastSafePosAt === 'number' && Number.isFinite(parsed.lastSafePosAt)
          ? parsed.lastSafePosAt
          : undefined,
      lastSafePosUid: typeof parsed.lastSafePosUid === 'string' ? parsed.lastSafePosUid : undefined,
      ownedProperties: Array.isArray(parsed.ownedProperties) ? parsed.ownedProperties.slice(0, 60) : [],
      staminaBonusClaimed: Boolean(parsed.staminaBonusClaimed),
      staminaShieldTimer:
        typeof parsed.staminaShieldTimer === 'number' && Number.isFinite(parsed.staminaShieldTimer)
          ? Math.max(0, parsed.staminaShieldTimer)
          : 0,
      turboBoostTimer:
        typeof parsed.turboBoostTimer === 'number' && Number.isFinite(parsed.turboBoostTimer)
          ? Math.max(0, parsed.turboBoostTimer)
          : 0,
      energyPacks: {
        shieldCount: Math.max(0, Math.floor(parsed.energyPacks?.shieldCount ?? 0)),
        turboCount: Math.max(0, Math.floor(parsed.energyPacks?.turboCount ?? 0)),
        mealCount: Math.max(0, Math.floor(parsed.energyPacks?.mealCount ?? 0)),
      },
      jobStreak: typeof parsed.jobStreak === 'number' && Number.isFinite(parsed.jobStreak) ? Math.max(0, Math.floor(parsed.jobStreak)) : 0,
      purchasedShopTags: Array.isArray(parsed.purchasedShopTags) ? parsed.purchasedShopTags.slice(0, 20) : [],
      ownedVehicles: mergedOwned,
      character: {
        ...DEFAULT_CHARACTER_APPEARANCE,
        ...(parsed.character || {}),
      },
      characterConfig: normalizedCharCfg ?? getInitialStudioCharacterConfig(),
      settings: {
        ...DEFAULT_SAVE_DATA.settings,
        ...(parsed.settings || {}),
        username:
          typeof parsed.settings?.username === 'string'
            ? parsed.settings.username.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 24)
            : '',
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

const LAST_USER_POS_KEY = 'mini_life_city_last_pos_v1';

export interface LocalUserPositionRecord {
  uid: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  world: 'adventure_city' | 'personal_city';
  savedAt: number;
}

export function saveUserLastPositionLocal(record: LocalUserPositionRecord): void {
  try {
    localStorage.setItem(LAST_USER_POS_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadUserLastPositionLocal(uid?: string): LocalUserPositionRecord | null {
  try {
    const raw = localStorage.getItem(LAST_USER_POS_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (
      !p ||
      typeof p.uid !== 'string' ||
      typeof p.x !== 'number' ||
      typeof p.y !== 'number' ||
      typeof p.z !== 'number' ||
      typeof p.yaw !== 'number' ||
      !Number.isFinite(p.x) ||
      !Number.isFinite(p.y) ||
      !Number.isFinite(p.z) ||
      !Number.isFinite(p.yaw)
    ) {
      return null;
    }
    if (uid && p.uid !== uid) return null;
    return {
      uid: p.uid,
      x: p.x,
      y: p.y,
      z: p.z,
      yaw: p.yaw,
      world: p.world === 'personal_city' ? 'personal_city' : 'adventure_city',
      savedAt: typeof p.savedAt === 'number' && Number.isFinite(p.savedAt) ? p.savedAt : 0,
    };
  } catch {
    return null;
  }
}

