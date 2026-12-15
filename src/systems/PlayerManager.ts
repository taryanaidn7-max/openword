import { User } from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { DEFAULT_SAVE_DATA, saveGameData } from '../game/SaveManager';
import { SaveData, VehicleType } from '../game/types';
import {
  cloneStudioCharacterConfig,
  DEFAULT_CHARACTER_CONFIG,
  normalizeStudioCharacterConfig,
  stripUndefinedForFirestore,
} from '../character/caract2WorldAdapter';

export interface CloudProfileResult {
  isReturningPlayer: boolean;
  saveData: SaveData;
  personalCityId: string;
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

function sanitizeId(raw: string, fallback: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  return cleaned.length > 0 && VALID_ID_REGEX.test(cleaned) ? cleaned : fallback;
}

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

function sanitizeDisplayName(user: User): string {
  const raw = (user.displayName || user.email?.split('@')[0] || 'Warga Kota').trim();
  return raw.slice(0, 60) || 'Warga Kota';
}

export function buildPersonalCityId(uid: string): string {
  return sanitizeId(`city_${uid}`, 'city_player');
}

class PlayerManagerImpl {
  private lastSavedHash = '';
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private profileInitializedForUid: string | null = null;

  public async loadOrCreateCloudProfile(
    user: User,
    localFallback: SaveData
  ): Promise<CloudProfileResult> {
    const uid = sanitizeId(user.uid, 'player');
    const userPath = `users/${uid}`;
    const userRef = doc(db, 'users', uid);
    const defaultCityId = buildPersonalCityId(uid);

    let snap;
    try {
      snap = await getDoc(userRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, userPath);
    }

    if (snap.exists()) {
      const data = snap.data();
      const rawCfg = data.characterConfig;
      const parsedCfg = rawCfg ? normalizeStudioCharacterConfig(rawCfg) : null;
      const ownedVehicles: VehicleType[] = Array.isArray(data.ownedVehicles)
        ? (Array.from(new Set([...data.ownedVehicles, 'bicycle', 'boat'])) as VehicleType[])
        : [...localFallback.ownedVehicles];

      const safePosRaw = data.lastSafePos;
      const safePos =
        safePosRaw &&
        typeof safePosRaw.x === 'number' &&
        typeof safePosRaw.y === 'number' &&
        typeof safePosRaw.z === 'number' &&
        typeof safePosRaw.yaw === 'number'
          ? {
              x: clampNum(safePosRaw.x, -99000, 99000, 0),
              y: clampNum(safePosRaw.y, 0, 400, 0),
              z: clampNum(safePosRaw.z, -99000, 99000, 14),
              yaw: clampNum(safePosRaw.yaw, -9, 9, 0),
            }
          : { ...DEFAULT_SAVE_DATA.lastSafePos };

      const hydrated: SaveData = {
        ...structuredClone(DEFAULT_SAVE_DATA),
        ...localFallback,
        money: clampNum(data.cash, 0, 1_000_000_000, localFallback.money),
        bankBalance: clampNum(data.bankBalance, 0, 1_000_000_000, localFallback.bankBalance),
        level: Math.floor(clampNum(data.level, 1, 999, 1)),
        xp: Math.floor(clampNum(data.xp, 0, 1_000_000_000, 0)),
        stamina: clampNum(data.stamina, 0, 100, 100),
        tutorialCompleted: Boolean(data.tutorialCompleted),
        tutorialStepsDone: data.tutorialCompleted
          ? ['move', 'drive', 'work', 'earn', 'valley_tunnel', 'personal_city']
          : localFallback.tutorialStepsDone,
        ownedVehicles,
        completedMissions: Array.isArray(data.completedMissions)
          ? data.completedMissions.filter((m): m is string => typeof m === 'string').slice(0, 100)
          : localFallback.completedMissions,
        totalFishCaught: Math.floor(clampNum(data.totalFishCaught, 0, 1_000_000, 0)),
        hasDeliveryPackage: Boolean(data.hasDeliveryPackage),
        courierJobActive: Boolean(data.courierJobActive),
        missionsActive: typeof data.missionsActive === 'boolean' ? data.missionsActive : true,
        lastWorld: data.lastWorld === 'personal_city' ? 'personal_city' : 'adventure_city',
        lastCityId: typeof data.lastCityId === 'string' ? sanitizeId(data.lastCityId, defaultCityId) : undefined,
        lastSafePos: safePos,
        personalCityId:
          typeof data.personalCityId === 'string'
            ? sanitizeId(data.personalCityId, defaultCityId)
            : defaultCityId,
        inventory: Array.isArray(data.inventory) ? data.inventory.slice(0, 120) : localFallback.inventory,
        characterConfig:
          parsedCfg
            ? parsedCfg
            : cloneStudioCharacterConfig(localFallback.characterConfig || DEFAULT_CHARACTER_CONFIG),
        settings: {
          ...DEFAULT_SAVE_DATA.settings,
          ...(localFallback.settings || {}),
          ...(typeof data.settings === 'object' && data.settings ? data.settings : {}),
        },
      };

      saveGameData(hydrated);
      this.profileInitializedForUid = uid;
      return {
        isReturningPlayer: true,
        saveData: hydrated,
        personalCityId: hydrated.personalCityId || defaultCityId,
      };
    }

    // First-time online player: create cloud profile strictly matching blueprint
    const mergedNew: SaveData = {
      ...localFallback,
      personalCityId: defaultCityId,
      lastWorld: 'adventure_city',
      lastSafePos: { x: 0, y: 0, z: 14, yaw: 0 },
    };
    const displayName = sanitizeDisplayName(user);
    const email = (user.email || `${uid}@player.local`).slice(0, 160);

    const createPayload: Record<string, unknown> = {
      uid,
      displayName,
      email,
      cash: clampNum(mergedNew.money, 0, 1_000_000_000, 200),
      bankBalance: clampNum(mergedNew.bankBalance, 0, 1_000_000_000, 500),
      level: Math.floor(clampNum(mergedNew.level, 1, 999, 1)),
      xp: Math.floor(clampNum(mergedNew.xp, 0, 1_000_000_000, 0)),
      stamina: clampNum(mergedNew.stamina, 0, 100, 100),
      tutorialCompleted: Boolean(mergedNew.tutorialCompleted),
      ownedVehicles: mergedNew.ownedVehicles.slice(0, 40),
      completedMissions: mergedNew.completedMissions.slice(0, 100),
      totalFishCaught: Math.floor(clampNum(mergedNew.totalFishCaught, 0, 1_000_000, 0)),
      hasDeliveryPackage: Boolean(mergedNew.hasDeliveryPackage),
      courierJobActive: Boolean(mergedNew.courierJobActive),
      missionsActive: Boolean(mergedNew.missionsActive),
      lastWorld: 'adventure_city',
      lastSafePos: mergedNew.lastSafePos,
      personalCityId: defaultCityId,
      inventory: mergedNew.inventory.slice(0, 120),
      characterConfig: stripUndefinedForFirestore(mergedNew.characterConfig),
      settings: mergedNew.settings,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (user.photoURL) {
      createPayload.photoURL = user.photoURL.slice(0, 512);
    }

    try {
      await setDoc(userRef, createPayload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, userPath);
    }

    await this.upsertPublicProfile(user, mergedNew.level, defaultCityId);
    saveGameData(mergedNew);
    this.profileInitializedForUid = uid;

    return {
      isReturningPlayer: false,
      saveData: mergedNew,
      personalCityId: defaultCityId,
    };
  }

  public async upsertPublicProfile(
    user: User,
    level: number,
    personalCityId: string
  ): Promise<void> {
    const uid = sanitizeId(user.uid, 'player');
    const pubPath = `publicProfiles/${uid}`;
    const pubRef = doc(db, 'publicProfiles', uid);
    try {
      await setDoc(
        pubRef,
        {
          uid,
          displayName: sanitizeDisplayName(user),
          level: Math.floor(clampNum(level, 1, 999, 1)),
          personalCityId: sanitizeId(personalCityId, buildPersonalCityId(uid)),
          avatarColor: '#38bdf8',
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, pubPath);
    }
  }

  public scheduleCloudSave(user: User | null, data: SaveData, immediate = false) {
    if (!user || !user.emailVerified) return;
    const uid = sanitizeId(user.uid, 'player');
    if (this.profileInitializedForUid !== uid) return;

    const fingerprint = JSON.stringify({
      m: data.money,
      b: data.bankBalance,
      l: data.level,
      x: data.xp,
      s: Math.round(data.stamina),
      t: data.tutorialCompleted,
      v: data.ownedVehicles.length,
      cm: data.completedMissions.length,
      f: data.totalFishCaught,
      inv: data.inventory.length,
      w: data.lastWorld,
      lc: data.lastCityId,
      px: Math.round(data.lastSafePos.x),
      pz: Math.round(data.lastSafePos.z),
      ch: data.characterConfig?.updatedAt || data.characterConfig?.characterId || '',
    });

    if (!immediate && fingerprint === this.lastSavedHash) return;

    const runSave = async () => {
      this.lastSavedHash = fingerprint;
      const userPath = `users/${uid}`;
      const userRef = doc(db, 'users', uid);
      const personalCityId = sanitizeId(data.personalCityId || buildPersonalCityId(uid), buildPersonalCityId(uid));

      const patch: Record<string, unknown> = {
        displayName: sanitizeDisplayName(user),
        cash: clampNum(data.money, 0, 1_000_000_000, 0),
        bankBalance: clampNum(data.bankBalance, 0, 1_000_000_000, 0),
        level: Math.floor(clampNum(data.level, 1, 999, 1)),
        xp: Math.floor(clampNum(data.xp, 0, 1_000_000_000, 0)),
        stamina: clampNum(data.stamina, 0, 100, 100),
        tutorialCompleted: Boolean(data.tutorialCompleted),
        ownedVehicles: data.ownedVehicles.slice(0, 40),
        completedMissions: data.completedMissions.slice(0, 100),
        totalFishCaught: Math.floor(clampNum(data.totalFishCaught, 0, 1_000_000, 0)),
        hasDeliveryPackage: Boolean(data.hasDeliveryPackage),
        courierJobActive: Boolean(data.courierJobActive),
        missionsActive: Boolean(data.missionsActive),
        lastWorld: data.lastWorld === 'personal_city' ? 'personal_city' : 'adventure_city',
        lastSafePos: {
          x: clampNum(data.lastSafePos.x, -99000, 99000, 0),
          y: clampNum(data.lastSafePos.y, 0, 400, 0),
          z: clampNum(data.lastSafePos.z, -99000, 99000, 14),
          yaw: clampNum(data.lastSafePos.yaw, -9, 9, 0),
        },
        personalCityId,
        inventory: data.inventory.slice(0, 120),
        characterConfig: stripUndefinedForFirestore(data.characterConfig),
        settings: data.settings,
        updatedAt: serverTimestamp(),
      };
      if (data.lastCityId) {
        patch.lastCityId = sanitizeId(data.lastCityId, personalCityId);
      }

      try {
        await updateDoc(userRef, patch);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, userPath);
      }
    };

    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }

    if (immediate) {
      void runSave();
    } else {
      this.debounceTimer = setTimeout(() => {
        this.debounceTimer = null;
        void runSave();
      }, 2200);
    }
  }

  public async flushPendingSave(user: User | null, data: SaveData): Promise<void> {
    this.scheduleCloudSave(user, data, true);
  }
}

export const playerManager = new PlayerManagerImpl();
