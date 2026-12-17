// Server-side Vault Loader, Legacy Migrator, Atomic Encrypted Writer & Public Mirror Sync.
// Stores BOTH player wallet/vehicles/missions AND Personal City building objects together
// inside a single AES-256-GCM encrypted Firestore document at `users/{uid}/vault/main`.

import {
  CITY_BUILD_BOUNDS,
  CITY_BUILD_CATALOG,
  MISSION_REWARDS,
  STARTER_VEHICLES,
  VEHICLE_PRICES,
} from './catalog.js';
import {
  fsDeleteDoc,
  fsGetDoc,
  fsListDocs,
  fsTimestamp,
  fsWriteDoc,
  type VerifiedFirebaseUser,
} from './firebaseRest.js';
import {
  decryptVaultEnvelope,
  encryptVaultState,
  type EncryptedVaultEnvelope,
  type EncryptedVaultState,
  type VaultCityObject,
} from './vaultCrypto.js';

export function buildPersonalCityId(uid: string): string {
  const clean = `city_${uid}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  return clean || 'city_player';
}

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, Math.round(v)));
}

export function recomputeCityMetrics(objects: VaultCityObject[]): {
  buildingCount: number;
  roadCount: number;
  npcCount: number;
  cityLevel: number;
} {
  let buildingCount = 0;
  let roadCount = 1; // Starter entrance boulevard always counts as 1 road
  let npcCount = 0;
  let totalLevelScore = 0;

  for (const obj of objects) {
    const def = CITY_BUILD_CATALOG[obj.kind];
    if (!def) continue;
    const lvl = Math.max(1, Math.min(def.maxLevel, Math.floor(obj.level || 1)));
    if (def.roadBonus > 0) {
      roadCount += def.roadBonus;
    } else {
      buildingCount += 1;
    }
    npcCount += def.npcBonus * lvl;
    totalLevelScore += lvl;
  }

  const cityLevel = Math.max(1, Math.min(100, 1 + Math.floor(totalLevelScore / 4)));
  return {
    buildingCount: Math.min(500, buildingCount),
    roadCount: Math.min(500, roadCount),
    npcCount: Math.min(200, npcCount),
    cityLevel,
  };
}

export async function loadOrInitVault(user: VerifiedFirebaseUser): Promise<{
  vault: EncryptedVaultState;
  updateTime?: string;
  migrated: boolean;
}> {
  const vaultPath = `users/${user.uid}/vault/main`;
  const existingVault = await fsGetDoc(vaultPath);

  if (existingVault.exists && existingVault.data) {
    const envelope = existingVault.data as unknown as EncryptedVaultEnvelope;
    const vault = decryptVaultEnvelope(user.uid, envelope);
    vault.ownedProperties = Array.isArray(vault.ownedProperties) ? vault.ownedProperties : [];
    vault.staminaBonusClaimed = Boolean(vault.staminaBonusClaimed);
    vault.rateLimits = {
      lastCourierAt: vault.rateLimits?.lastCourierAt ?? 0,
      lastFishSellAt: vault.rateLimits?.lastFishSellAt ?? 0,
      lastDeliveryAt: vault.rateLimits?.lastDeliveryAt ?? 0,
      lastRentAt: vault.rateLimits?.lastRentAt ?? 0,
      lastServiceAt: vault.rateLimits?.lastServiceAt ?? 0,
      lastPropertyRentAt: vault.rateLimits?.lastPropertyRentAt ?? 0,
      lastTimedMissionAt: vault.rateLimits?.lastTimedMissionAt ?? 0,
    };
    return { vault, updateTime: existingVault.updateTime, migrated: false };
  }

  // First time creating encrypted vault: migrate any existing legitimate profile & city objects
  const cityId = buildPersonalCityId(user.uid);
  const [legacyUser, legacyCity, legacyObjects] = await Promise.all([
    fsGetDoc(`users/${user.uid}`).catch(() => ({ exists: false, data: null })),
    fsGetDoc(`cities/${cityId}`).catch(() => ({ exists: false, data: null })),
    fsListDocs(`cities/${cityId}/objects`, CITY_BUILD_BOUNDS.maxObjects).catch(() => []),
  ]);

  const uData = legacyUser.data || {};
  const cData = legacyCity.data || {};
  const nowIso = new Date().toISOString();

  // Safely clamp migrated values (prevents carrying over hacked values during first migration)
  const cash = clampInt(uData.cash, 0, 500_000, 200);
  const bankBalance = clampInt(uData.bankBalance, 0, 500_000, 500);
  const level = clampInt(uData.level, 1, 200, 1);
  const xp = clampInt(uData.xp, 0, 1_000_000, 0);

  const rawVehicles = Array.isArray(uData.ownedVehicles) ? uData.ownedVehicles : [];
  const ownedSet = new Set<string>([...STARTER_VEHICLES]);
  for (const v of rawVehicles) {
    if (typeof v === 'string' && v in VEHICLE_PRICES) {
      ownedSet.add(v);
    }
  }

  const rawMissions = Array.isArray(uData.completedMissions) ? uData.completedMissions : [];
  const completedMissions = Array.from(
    new Set(rawMissions.filter((m): m is string => typeof m === 'string' && m in MISSION_REWARDS))
  );

  const migratedObjects: VaultCityObject[] = [];
  for (const item of legacyObjects) {
    const d = item.data;
    const kind = typeof d.kind === 'string' ? d.kind : '';
    const def = CITY_BUILD_CATALOG[kind];
    if (!def) continue;
    const x = typeof d.x === 'number' && Number.isFinite(d.x) ? d.x : 0;
    const z = typeof d.z === 'number' && Number.isFinite(d.z) ? d.z : 0;
    if (x < CITY_BUILD_BOUNDS.minX || x > CITY_BUILD_BOUNDS.maxX) continue;
    if (z < CITY_BUILD_BOUNDS.minZ || z > CITY_BUILD_BOUNDS.maxZ) continue;
    migratedObjects.push({
      objectId: item.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || `obj_${migratedObjects.length + 1}`,
      category: def.category,
      kind: def.kind,
      x: Math.round(x * 100) / 100,
      z: Math.round(z * 100) / 100,
      rotY: typeof d.rotY === 'number' && Number.isFinite(d.rotY) ? Math.max(-10, Math.min(10, d.rotY)) : 0,
      level: clampInt(d.level, 1, def.maxLevel, 1),
      createdAt: typeof d.createdAt === 'string' ? d.createdAt : nowIso,
      updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : nowIso,
    });
    if (migratedObjects.length >= CITY_BUILD_BOUNDS.maxObjects) break;
  }

  const metrics = recomputeCityMetrics(migratedObjects);
  const cityName =
    typeof cData.name === 'string' && cData.name.trim().length >= 2
      ? cData.name.trim().slice(0, 64)
      : `Kota ${user.name}`.slice(0, 64);

  const initialVault: EncryptedVaultState = {
    uid: user.uid,
    version: 1,
    cash,
    bankBalance,
    level,
    xp,
    ownedVehicles: Array.from(ownedSet),
    completedMissions,
    tutorialStepsClaimed: Boolean(uData.tutorialCompleted)
      ? ['move', 'drive', 'work', 'earn', 'valley_tunnel', 'personal_city']
      : [],
    tutorialBonusClaimed: Boolean(uData.tutorialCompleted),
    ownedProperties: [],
    staminaBonusClaimed: false,
    personalCity: {
      cityId,
      name: cityName,
      ...metrics,
      objects: migratedObjects,
    },
    rateLimits: {
      lastCourierAt: 0,
      lastFishSellAt: 0,
      lastDeliveryAt: 0,
      lastRentAt: 0,
      lastServiceAt: 0,
      lastPropertyRentAt: 0,
      lastTimedMissionAt: 0,
    },
    updatedAt: nowIso,
  };

  const envelope = encryptVaultState(user.uid, initialVault);
  const written = await fsWriteDoc(
    vaultPath,
    {
      alg: envelope.alg,
      kid: envelope.kid,
      iv: envelope.iv,
      tag: envelope.tag,
      data: envelope.data,
      version: envelope.version,
      updatedAt: fsTimestamp(nowIso),
    },
    { preconditionExists: false }
  );

  // Ensure server-side mirror on users/{uid} & cities/{cityId} matches initial vault
  await syncVaultMirrors(user, initialVault).catch(() => {});

  return { vault: initialVault, updateTime: written.updateTime, migrated: true };
}

export async function saveEncryptedVault(
  user: VerifiedFirebaseUser,
  nextVault: EncryptedVaultState,
  expectedUpdateTime?: string
): Promise<{ updateTime?: string }> {
  const vaultPath = `users/${user.uid}/vault/main`;
  const envelope = encryptVaultState(user.uid, nextVault);
  return fsWriteDoc(
    vaultPath,
    {
      alg: envelope.alg,
      kid: envelope.kid,
      iv: envelope.iv,
      tag: envelope.tag,
      data: envelope.data,
      version: envelope.version,
      updatedAt: fsTimestamp(nextVault.updatedAt),
    },
    expectedUpdateTime ? { preconditionUpdateTime: expectedUpdateTime } : undefined
  );
}

/**
 * Updates read-only mirror fields in `users/{uid}` and `cities/{cityId}` from the server
 * (Admin REST bypasses client rules) so profile summaries and visiting players see accurate stats.
 */
export async function syncVaultMirrors(
  user: VerifiedFirebaseUser,
  vault: EncryptedVaultState,
  cityObjectSync?: {
    upsertObject?: VaultCityObject;
    deleteObjectId?: string;
  }
): Promise<void> {
  const nowTs = fsTimestamp(vault.updatedAt);

  // 1. Update locked financial mirror fields on `users/{uid}` if the profile doc already exists
  const userDoc = await fsGetDoc(`users/${user.uid}`).catch(() => ({ exists: false, data: null }));
  if (userDoc.exists) {
    await fsWriteDoc(
      `users/${user.uid}`,
      {
        cash: vault.cash,
        bankBalance: vault.bankBalance,
        level: vault.level,
        xp: vault.xp,
        ownedVehicles: vault.ownedVehicles,
        completedMissions: vault.completedMissions,
        updatedAt: nowTs,
      },
      {
        updateMaskFields: [
          'cash',
          'bankBalance',
          'level',
          'xp',
          'ownedVehicles',
          'completedMissions',
          'updatedAt',
        ],
      }
    );
  }

  // 2. Sync public city metrics mirror on `cities/{cityId}` so visitors can view the built city
  const cityId = vault.personalCity.cityId;
  const cityDoc = await fsGetDoc(`cities/${cityId}`).catch(() => ({ exists: false, data: null }));
  if (cityDoc.exists) {
    await fsWriteDoc(
      `cities/${cityId}`,
      {
        buildingCount: vault.personalCity.buildingCount,
        roadCount: vault.personalCity.roadCount,
        npcCount: vault.personalCity.npcCount,
        cityLevel: vault.personalCity.cityLevel,
        updatedAt: nowTs,
      },
      {
        updateMaskFields: ['buildingCount', 'roadCount', 'npcCount', 'cityLevel', 'updatedAt'],
      }
    );
  } else {
    await fsWriteDoc(`cities/${cityId}`, {
      cityId,
      ownerId: user.uid,
      ownerName: user.name,
      name: vault.personalCity.name,
      accessMode: 'public',
      allowedVisitors: [],
      bounds: { minX: -120, maxX: 120, minZ: -120, maxZ: 120 },
      buildingCount: vault.personalCity.buildingCount,
      roadCount: vault.personalCity.roadCount,
      npcCount: vault.personalCity.npcCount,
      cityLevel: vault.personalCity.cityLevel,
      createdAt: nowTs,
      updatedAt: nowTs,
    });
  }

  // 3. Mirror individual city building object for public/friend visitors (client write is blocked in rules!)
  if (cityObjectSync?.upsertObject) {
    const o = cityObjectSync.upsertObject;
    await fsWriteDoc(`cities/${cityId}/objects/${o.objectId}`, {
      objectId: o.objectId,
      cityId,
      ownerId: user.uid,
      category: o.category,
      kind: o.kind,
      x: o.x,
      z: o.z,
      rotY: o.rotY,
      level: o.level,
      createdAt: fsTimestamp(o.createdAt),
      updatedAt: fsTimestamp(o.updatedAt),
    });
  } else if (cityObjectSync?.deleteObjectId) {
    await fsDeleteDoc(`cities/${cityId}/objects/${cityObjectSync.deleteObjectId}`);
  }
}

export function sanitizeVaultForClient(vault: EncryptedVaultState) {
  return {
    version: vault.version,
    cash: vault.cash,
    bankBalance: vault.bankBalance,
    level: vault.level,
    xp: vault.xp,
    ownedVehicles: vault.ownedVehicles,
    completedMissions: vault.completedMissions,
    tutorialStepsClaimed: vault.tutorialStepsClaimed,
    tutorialBonusClaimed: vault.tutorialBonusClaimed,
    ownedProperties: vault.ownedProperties ?? [],
    staminaBonusClaimed: Boolean(vault.staminaBonusClaimed),
    personalCity: vault.personalCity,
    updatedAt: vault.updatedAt,
  };
}
