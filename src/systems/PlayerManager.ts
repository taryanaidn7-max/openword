import { updateProfile, User } from 'firebase/auth';
import {
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { DEFAULT_SAVE_DATA, loadUserLastPositionLocal, saveGameData } from '../game/SaveManager';
import { CityBuildObject, SaveData, VehicleType } from '../game/types';
import {
  cloneStudioCharacterConfig,
  DEFAULT_CHARACTER_CONFIG,
  normalizeStudioCharacterConfig,
  stripUndefinedForFirestore,
} from '../character/caract2WorldAdapter';
import { encodeCompactAvatarCode } from '../character/compactAvatarCodec';
import {
  fetchEncryptedVaultState,
  isVaultBackendConfigured,
  type SecureVaultSnapshot,
} from '../services/backendApi';

export interface CloudProfileResult {
  isReturningPlayer: boolean;
  saveData: SaveData;
  personalCityId: string;
  vaultProtected: boolean;
  vaultSnapshot: SecureVaultSnapshot | null;
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const STARTER_ALLOWED_VEHICLES: VehicleType[] = ['sedan', 'pickup', 'bicycle', 'boat'];

function sanitizeId(raw: string, fallback: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  return cleaned.length > 0 && VALID_ID_REGEX.test(cleaned) ? cleaned : fallback;
}

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

export function resolvePlayerDisplayName(
  username?: string | null,
  user?: Pick<User, 'displayName' | 'email'> | null
): string {
  const custom = (username || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 24);
  if (custom.length > 0) return custom;
  const raw = (user?.displayName || user?.email?.split('@')[0] || 'Pemain')
    .replace(/[\r\n\t]+/g, ' ')
    .trim();
  return raw.slice(0, 60) || 'Pemain';
}

function sanitizeDisplayName(user: User, username?: string | null): string {
  return resolvePlayerDisplayName(username, user);
}

export interface UsernameValidationResult {
  valid: boolean;
  clean: string;
  key: string;
  errorCode?: 'too_short' | 'too_long' | 'invalid_chars' | 'key_too_short';
}

export interface UsernameUpdateResult {
  ok: boolean;
  displayName?: string;
  usernameKey?: string;
  syncedToServer?: boolean;
  reason?:
    | 'too_short'
    | 'too_long'
    | 'invalid_chars'
    | 'key_too_short'
    | 'taken'
    | 'server_error';
}

const USERNAME_ALLOWED_REGEX = /^[a-zA-Z0-9 _-]+$/;

export function normalizeUsernameKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24);
}

export function validateUsernameInput(raw: string): UsernameValidationResult {
  const clean = (raw || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  const key = normalizeUsernameKey(clean);
  if (clean.length < 3) {
    return { valid: false, clean, key, errorCode: 'too_short' };
  }
  if (clean.length > 24) {
    return { valid: false, clean, key, errorCode: 'too_long' };
  }
  if (!USERNAME_ALLOWED_REGEX.test(clean)) {
    return { valid: false, clean, key, errorCode: 'invalid_chars' };
  }
  if (key.length < 3) {
    return { valid: false, clean, key, errorCode: 'key_too_short' };
  }
  return { valid: true, clean, key };
}

export function buildPersonalCityId(uid: string): string {
  return sanitizeId(`city_${uid}`, 'city_player');
}

class PlayerManagerImpl {
  private lastSavedHash = '';
  private lastPublicKey = '';
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private profileInitializedForUid: string | null = null;
  private vaultProtectedUid: string | null = null;

  public isVaultActiveForUser(uid: string | null | undefined): boolean {
    return Boolean(uid && this.vaultProtectedUid === sanitizeId(uid, 'player'));
  }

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

    let isReturningPlayer = false;
    let hydrated: SaveData;

    if (snap.exists()) {
      isReturningPlayer = true;
      const data = snap.data();
      const rawCfg = data.characterConfig;
      const parsedCfg = rawCfg ? normalizeStudioCharacterConfig(rawCfg) : null;
      const ownedVehicles: VehicleType[] = Array.isArray(data.ownedVehicles)
        ? (Array.from(new Set([...data.ownedVehicles, 'bicycle', 'boat'])) as VehicleType[])
        : [...STARTER_ALLOWED_VEHICLES];

      const safePosRaw = data.lastSafePos;
      const cloudUpdatedMs =
        typeof data.updatedAt?.toMillis === 'function' ? data.updatedAt.toMillis() : 0;
      const localPosRec = loadUserLastPositionLocal(uid);
      const useLocalPos = Boolean(
        localPosRec &&
          (localPosRec.savedAt >= cloudUpdatedMs ||
            (Math.hypot(safePosRaw?.x ?? 0, (safePosRaw?.z ?? 14) - 14) < 1 &&
              Math.hypot(localPosRec.x, localPosRec.z - 14) >= 1))
      );

      const safePos = useLocalPos && localPosRec
        ? {
            x: clampNum(localPosRec.x, -99000, 99000, 0),
            y: clampNum(localPosRec.y, 0, 400, 0),
            z: clampNum(localPosRec.z, -99000, 99000, 14),
            yaw: clampNum(localPosRec.yaw, -9, 9, 0),
          }
        : safePosRaw &&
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

      const cloudSettings = typeof data.settings === 'object' && data.settings ? data.settings : {};
      const cloudUsername =
        typeof cloudSettings.username === 'string'
          ? cloudSettings.username.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 24)
          : '';
      const cloudDisplayName =
        typeof data.displayName === 'string'
          ? data.displayName.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 24)
          : '';
      const localUsername =
        typeof localFallback.settings?.username === 'string'
          ? localFallback.settings.username.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 24)
          : '';
      const resolvedUsername = cloudUsername || localUsername || cloudDisplayName;

      hydrated = {
        ...structuredClone(DEFAULT_SAVE_DATA),
        ...localFallback,
        money: clampNum(data.cash, 0, 1_000_000_000, DEFAULT_SAVE_DATA.money),
        bankBalance: clampNum(data.bankBalance, 0, 1_000_000_000, DEFAULT_SAVE_DATA.bankBalance),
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
          ...cloudSettings,
          username: resolvedUsername,
        },
      };
    } else {
      // First-time online player: strictly comply with anti-cheat starter bounds in firestore.rules
      const starterCash = 200;
      const starterBank = 500;
      const initialSafePos =
        localFallback?.lastSafePos &&
        Number.isFinite(localFallback.lastSafePos.x) &&
        Number.isFinite(localFallback.lastSafePos.z)
          ? {
              x: clampNum(localFallback.lastSafePos.x, -99000, 99000, 0),
              y: clampNum(localFallback.lastSafePos.y, 0, 400, 0),
              z: clampNum(localFallback.lastSafePos.z, -99000, 99000, 14),
              yaw: clampNum(localFallback.lastSafePos.yaw, -9, 9, 0),
            }
          : { x: 0, y: 0, z: 14, yaw: 0 };
      const mergedNew: SaveData = {
        ...structuredClone(DEFAULT_SAVE_DATA),
        ...localFallback,
        money: starterCash,
        bankBalance: starterBank,
        level: 1,
        xp: 0,
        ownedVehicles: [...STARTER_ALLOWED_VEHICLES],
        completedMissions: [],
        personalCityId: defaultCityId,
        personalCityObjects: [],
        lastWorld: 'adventure_city',
        lastSafePos: initialSafePos,
      };
      const displayName = sanitizeDisplayName(user, mergedNew.settings?.username);
      mergedNew.settings = {
        ...mergedNew.settings,
        username: mergedNew.settings?.username?.trim() || displayName.slice(0, 24),
      };
      const email = (user.email || `${uid}@player.local`).slice(0, 160);

      const createPayload: Record<string, unknown> = {
        uid,
        displayName,
        email,
        cash: starterCash,
        bankBalance: starterBank,
        level: 1,
        xp: 0,
        stamina: clampNum(mergedNew.stamina, 0, 100, 100),
        tutorialCompleted: Boolean(mergedNew.tutorialCompleted),
        ownedVehicles: [...STARTER_ALLOWED_VEHICLES],
        completedMissions: [],
        totalFishCaught: 0,
        hasDeliveryPackage: false,
        courierJobActive: Boolean(mergedNew.courierJobActive),
        missionsActive: Boolean(mergedNew.missionsActive),
        lastWorld: 'adventure_city',
        lastSafePos: mergedNew.lastSafePos,
        personalCityId: defaultCityId,
        inventory: [],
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

      const avatarCode = encodeCompactAvatarCode(mergedNew.characterConfig);
      await this.upsertPublicProfile(user, 1, defaultCityId, displayName, avatarCode);
      hydrated = mergedNew;
    }

    // Hydrate authoritative AES-256-GCM encrypted vault (Wallet + Vehicles + Personal City Buildings)
    let vaultProtected = false;
    let vaultSnapshot: SecureVaultSnapshot | null = null;
    this.vaultProtectedUid = null;

    if (isVaultBackendConfigured() && user.emailVerified) {
      const vaultRes = await fetchEncryptedVaultState();
      if (vaultRes?.ok && vaultRes.vault) {
        vaultProtected = true;
        vaultSnapshot = vaultRes.vault;
        this.vaultProtectedUid = uid;

        const v = vaultRes.vault;
        const vaultVehicles = Array.isArray(v.ownedVehicles)
          ? (Array.from(new Set([...v.ownedVehicles, 'bicycle', 'boat'])) as VehicleType[])
          : hydrated.ownedVehicles;
        const vaultCityObjects: CityBuildObject[] = Array.isArray(v.personalCity?.objects)
          ? v.personalCity.objects
          : [];

        hydrated = {
          ...hydrated,
          money: clampNum(v.cash, 0, 1_000_000_000, hydrated.money),
          bankBalance: clampNum(v.bankBalance, 0, 1_000_000_000, hydrated.bankBalance),
          level: Math.floor(clampNum(v.level, 1, 999, hydrated.level)),
          xp: Math.floor(clampNum(v.xp, 0, 1_000_000_000, hydrated.xp)),
          ownedVehicles: vaultVehicles,
          completedMissions: Array.isArray(v.completedMissions)
            ? v.completedMissions
            : hydrated.completedMissions,
          tutorialCompleted: Boolean(v.tutorialBonusClaimed || hydrated.tutorialCompleted),
          tutorialStepsDone: Array.isArray(v.tutorialStepsClaimed) && v.tutorialStepsClaimed.length > 0
            ? v.tutorialStepsClaimed
            : hydrated.tutorialStepsDone,
          ownedProperties: Array.isArray(v.ownedProperties)
            ? v.ownedProperties
            : hydrated.ownedProperties || [],
          staminaBonusClaimed: Boolean(v.staminaBonusClaimed || hydrated.staminaBonusClaimed),
          personalCityId: v.personalCity?.cityId || hydrated.personalCityId || defaultCityId,
          personalCityObjects: vaultCityObjects,
        };
      }
    }

    saveGameData(hydrated);
    this.profileInitializedForUid = uid;
    if (isReturningPlayer && user.emailVerified) {
      await this.syncPublicProfile(user, hydrated);
    }
    if (user.emailVerified) {
      void this.ensureUsernameReserved(
        user,
        resolvePlayerDisplayName(hydrated.settings?.username, user)
      );
    }
    return {
      isReturningPlayer,
      saveData: hydrated,
      personalCityId: hydrated.personalCityId || defaultCityId,
      vaultProtected,
      vaultSnapshot,
    };
  }

  /**
   * Best-effort reservation of a returning/new player's current display name in `/usernames/{key}`
   * so other players cannot duplicate it on the server.
   */
  public async ensureUsernameReserved(user: User, displayName: string): Promise<void> {
    if (!user.emailVerified) return;
    const check = validateUsernameInput(displayName);
    if (!check.valid) return;
    const uid = sanitizeId(user.uid, 'player');
    const claimRef = doc(db, 'usernames', check.key);
    try {
      const snap = await getDoc(claimRef);
      if (!snap.exists()) {
        await setDoc(claimRef, {
          usernameKey: check.key,
          displayName: check.clean,
          uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Non-blocking best-effort reservation (e.g., if already taken by an older player)
    }
  }

  /**
   * Atomically validates and claims a globally unique username on the server (`/usernames/{key}`),
   * releases the player's previous reservation, and syncs `users/{uid}` + `publicProfiles/{uid}`.
   */
  public async claimAndUpdateUsername(
    user: User | null,
    rawInput: string,
    activeOnlinePlayers: Array<{ uid: string; displayName: string }> = []
  ): Promise<UsernameUpdateResult> {
    const check = validateUsernameInput(rawInput);
    if (!check.valid) {
      return { ok: false, reason: check.errorCode };
    }

    const myUid = user ? sanitizeId(user.uid, 'player') : '';
    const conflictOnline = activeOnlinePlayers.some(
      (p) => p.uid !== myUid && normalizeUsernameKey(p.displayName) === check.key
    );
    if (conflictOnline) {
      return { ok: false, reason: 'taken' };
    }

    if (!user || !user.emailVerified) {
      return {
        ok: true,
        displayName: check.clean,
        usernameKey: check.key,
        syncedToServer: false,
      };
    }

    const newClaimRef = doc(db, 'usernames', check.key);
    const userRef = doc(db, 'users', myUid);

    try {
      await runTransaction(db, async (tx) => {
        const newSnap = await tx.get(newClaimRef);
        if (newSnap.exists() && newSnap.data().uid !== myUid) {
          throw new Error('USERNAME_TAKEN');
        }

        const userSnap = await tx.get(userRef);
        const prevSettingsName =
          typeof userSnap.data()?.settings?.username === 'string'
            ? userSnap.data()?.settings?.username
            : '';
        const prevProfileName =
          typeof userSnap.data()?.displayName === 'string' ? userSnap.data()?.displayName : '';
        const oldKeyCandidate =
          normalizeUsernameKey(prevSettingsName) || normalizeUsernameKey(prevProfileName);
        const oldKey =
          oldKeyCandidate && oldKeyCandidate.length >= 3 && oldKeyCandidate !== check.key
            ? oldKeyCandidate
            : '';

        let oldClaimRef = null;
        let oldSnap = null;
        if (oldKey) {
          oldClaimRef = doc(db, 'usernames', oldKey);
          oldSnap = await tx.get(oldClaimRef);
        }

        if (oldClaimRef && oldSnap && oldSnap.exists() && oldSnap.data().uid === myUid) {
          tx.delete(oldClaimRef);
        }

        if (newSnap.exists()) {
          tx.update(newClaimRef, {
            displayName: check.clean,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(newClaimRef, {
            usernameKey: check.key,
            displayName: check.clean,
            uid: myUid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'USERNAME_TAKEN') {
        return { ok: false, reason: 'taken' };
      }
      console.warn('[PlayerManager] Username claim transaction failed:', err);
      return { ok: false, reason: 'server_error' };
    }

    // Sync user profile, public directory card, and Firebase Auth profile (best-effort after atomic lock)
    try {
      await updateDoc(userRef, {
        displayName: check.clean,
        'settings.username': check.clean,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      console.warn('[PlayerManager] users/{uid} username update skipped:', err);
    }

    try {
      const pubRef = doc(db, 'publicProfiles', myUid);
      const pubSnap = await getDoc(pubRef);
      if (pubSnap.exists()) {
        await updateDoc(pubRef, {
          displayName: check.clean,
          updatedAt: serverTimestamp(),
        });
        this.lastPublicKey = '';
      }
    } catch (err) {
      console.warn('[PlayerManager] publicProfiles/{uid} username update skipped:', err);
    }

    try {
      await updateProfile(user, { displayName: check.clean });
    } catch {
      // Non-fatal if auth profile update is throttled
    }

    return {
      ok: true,
      displayName: check.clean,
      usernameKey: check.key,
      syncedToServer: true,
    };
  }

  public async upsertPublicProfile(
    user: User,
    _level: number,
    personalCityId: string,
    customDisplayName?: string,
    avatarCode?: string
  ): Promise<void> {
    if (!user.emailVerified) return;
    const uid = sanitizeId(user.uid, 'player');
    const pubPath = `publicProfiles/${uid}`;
    const pubRef = doc(db, 'publicProfiles', uid);
    const safeCityId = sanitizeId(personalCityId, buildPersonalCityId(uid));
    const displayName = sanitizeDisplayName(user, customDisplayName);
    const safeAvatarCode = (avatarCode || '#38bdf8').slice(0, 16);
    const key = `${uid}|${displayName}|${safeCityId}|${safeAvatarCode}`;
    if (this.lastPublicKey === key) return;

    try {
      const existingSnap = await getDoc(pubRef);
      if (existingSnap.exists()) {
        const existingData = existingSnap.data();
        if (
          existingData.displayName === displayName &&
          existingData.personalCityId === safeCityId &&
          existingData.avatarColor === safeAvatarCode
        ) {
          this.lastPublicKey = key;
          return;
        }
        await updateDoc(pubRef, {
          displayName,
          personalCityId: safeCityId,
          avatarColor: safeAvatarCode,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(pubRef, {
          uid,
          displayName,
          level: 1,
          personalCityId: safeCityId,
          avatarColor: safeAvatarCode,
          updatedAt: serverTimestamp(),
        });
      }
      this.lastPublicKey = key;
    } catch (err) {
      console.warn(`[PlayerManager] publicProfile sync skipped (${pubPath}):`, err);
    }
  }

  public async syncPublicProfile(user: User | null, data: SaveData): Promise<void> {
    if (!user || !user.emailVerified) return;
    const uid = sanitizeId(user.uid, 'player');
    const personalCityId = sanitizeId(
      data.personalCityId || buildPersonalCityId(uid),
      buildPersonalCityId(uid)
    );
    const displayName = sanitizeDisplayName(user, data.settings?.username);
    const avatarCode = encodeCompactAvatarCode(data.characterConfig);
    await this.upsertPublicProfile(user, data.level ?? 1, personalCityId, displayName, avatarCode);
  }

  /**
   * Saves ONLY non-sensitive profile & session state directly to Firestore `users/{uid}`.
   * Financial balances (`cash`, `bankBalance`, `ownedVehicles`, `completedMissions`, `level`, `xp`)
   * and Personal City buildings are strictly server-owned inside the AES-256-GCM vault!
   */
  public scheduleCloudSave(user: User | null, data: SaveData, immediate = false) {
    if (!user || !user.emailVerified) return;
    const uid = sanitizeId(user.uid, 'player');
    if (this.profileInitializedForUid !== uid) return;

    const fingerprint = JSON.stringify({
      u: (data.settings?.username || '').trim(),
      s: Math.round(data.stamina),
      t: data.tutorialCompleted,
      f: data.totalFishCaught,
      inv: data.inventory.length,
      w: data.lastWorld,
      lc: data.lastCityId,
      px: Math.round(data.lastSafePos.x),
      pz: Math.round(data.lastSafePos.z),
      ch: `${data.characterConfig?.updatedAt || ''}|${encodeCompactAvatarCode(data.characterConfig)}`,
      lang: data.settings?.language,
    });

    if (!immediate && fingerprint === this.lastSavedHash) return;

    const runSave = async () => {
      this.lastSavedHash = fingerprint;
      const userPath = `users/${uid}`;
      const userRef = doc(db, 'users', uid);
      const personalCityId = sanitizeId(data.personalCityId || buildPersonalCityId(uid), buildPersonalCityId(uid));
      const resolvedName = sanitizeDisplayName(user, data.settings?.username);

      // Non-financial fields only — financial & vehicle fields are locked in firestore.rules!
      const patch: Record<string, unknown> = {
        displayName: resolvedName,
        stamina: clampNum(data.stamina, 0, 100, 100),
        tutorialCompleted: Boolean(data.tutorialCompleted),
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

      void this.syncPublicProfile(user, data);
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
