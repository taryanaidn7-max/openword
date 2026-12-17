import { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { loadGameData } from '../game/SaveManager';
import {
  CityAccessMode,
  CityBuildObject,
  CityDirectoryEntry,
  CityObjectCategory,
  PersonalCityMeta,
} from '../game/types';
import { buildPersonalCityId, resolvePlayerDisplayName } from './PlayerManager';

const DEFAULT_CITY_BOUNDS = {
  minX: -120,
  maxX: 120,
  minZ: -120,
  maxZ: 120,
};

function sanitizeCityName(raw: string, fallback: string): string {
  const trimmed = raw.trim().slice(0, 64);
  return trimmed.length >= 2 ? trimmed : fallback;
}

function parseCityDoc(id: string, data: Record<string, unknown>): PersonalCityMeta {
  const access: CityAccessMode =
    data.accessMode === 'friends' || data.accessMode === 'private'
      ? data.accessMode
      : 'public';
  const b = (data.bounds as Record<string, number> | undefined) || DEFAULT_CITY_BOUNDS;
  return {
    cityId: typeof data.cityId === 'string' ? data.cityId : id,
    ownerId: typeof data.ownerId === 'string' ? data.ownerId : '',
    ownerName: typeof data.ownerName === 'string' ? data.ownerName : 'Warga Kota',
    name: typeof data.name === 'string' ? data.name : 'Lembah Kota Pribadi',
    accessMode: access,
    allowedVisitors: Array.isArray(data.allowedVisitors)
      ? data.allowedVisitors.filter((v): v is string => typeof v === 'string').slice(0, 50)
      : [],
    bounds: {
      minX: typeof b.minX === 'number' ? b.minX : DEFAULT_CITY_BOUNDS.minX,
      maxX: typeof b.maxX === 'number' ? b.maxX : DEFAULT_CITY_BOUNDS.maxX,
      minZ: typeof b.minZ === 'number' ? b.minZ : DEFAULT_CITY_BOUNDS.minZ,
      maxZ: typeof b.maxZ === 'number' ? b.maxZ : DEFAULT_CITY_BOUNDS.maxZ,
    },
    buildingCount: typeof data.buildingCount === 'number' ? data.buildingCount : 0,
    roadCount: typeof data.roadCount === 'number' ? data.roadCount : 1,
    npcCount: typeof data.npcCount === 'number' ? data.npcCount : 0,
    cityLevel: typeof data.cityLevel === 'number' ? data.cityLevel : 1,
  };
}

function parseDirectoryDoc(id: string, data: Record<string, unknown>): PersonalCityMeta {
  const access: CityAccessMode =
    data.accessMode === 'friends' || data.accessMode === 'private'
      ? data.accessMode
      : 'public';
  const cityLevel = typeof data.cityLevel === 'number' ? data.cityLevel : 1;
  const buildingCount = typeof data.buildingCount === 'number' ? data.buildingCount : 0;
  return {
    cityId: typeof data.cityId === 'string' ? data.cityId : id,
    ownerId: typeof data.ownerId === 'string' ? data.ownerId : '',
    ownerName: typeof data.ownerName === 'string' ? data.ownerName : 'Warga Kota',
    name: typeof data.name === 'string' ? data.name : 'Lembah Kota Pribadi',
    accessMode: access,
    allowedVisitors: [],
    bounds: { ...DEFAULT_CITY_BOUNDS },
    buildingCount,
    roadCount: 1,
    npcCount: 0,
    cityLevel,
  };
}

function parseCityObjectDoc(id: string, data: Record<string, unknown>): CityBuildObject | null {
  const kind = typeof data.kind === 'string' ? data.kind : '';
  if (!kind) return null;
  const catRaw = data.category;
  const category: CityObjectCategory =
    catRaw === 'residential' ||
    catRaw === 'commercial' ||
    catRaw === 'public' ||
    catRaw === 'infrastructure'
      ? catRaw
      : 'residential';
  const x = typeof data.x === 'number' && Number.isFinite(data.x) ? data.x : 0;
  const z = typeof data.z === 'number' && Number.isFinite(data.z) ? data.z : 0;
  const rotY = typeof data.rotY === 'number' && Number.isFinite(data.rotY) ? data.rotY : 0;
  const level =
    typeof data.level === 'number' && Number.isFinite(data.level)
      ? Math.max(1, Math.min(20, Math.round(data.level)))
      : 1;

  return {
    objectId: typeof data.objectId === 'string' ? data.objectId : id,
    category,
    kind,
    x,
    z,
    rotY,
    level,
  };
}

export function createOfflineDemoCity(): PersonalCityMeta {
  return {
    cityId: 'city_local_preview',
    ownerId: 'local_guest',
    ownerName: 'Tamu',
    name: 'Lembah Kota Pribadi (Lokal)',
    accessMode: 'private',
    allowedVisitors: [],
    bounds: { ...DEFAULT_CITY_BOUNDS },
    buildingCount: 0,
    roadCount: 1,
    npcCount: 0,
    cityLevel: 1,
  };
}

class CityPortalManagerImpl {
  private async upsertDirectoryEntry(user: User, city: PersonalCityMeta): Promise<void> {
    if (!user.emailVerified || !city.cityId || city.cityId === 'city_local_preview') return;
    if (city.ownerId !== user.uid) return;
    const dirRef = doc(db, 'cityDirectory', city.cityId);
    const cleanName = sanitizeCityName(city.name, 'Lembah Kota Pribadi');
    const cleanOwner =
      (city.ownerName || user.displayName || user.email?.split('@')[0] || 'Warga Kota').trim().slice(0, 60) ||
      'Warga Kota';
    const entry: CityDirectoryEntry & { updatedAt: ReturnType<typeof serverTimestamp> } = {
      cityId: city.cityId,
      ownerId: user.uid,
      ownerName: cleanOwner,
      name: cleanName,
      nameLower: cleanName.toLowerCase(),
      accessMode: city.accessMode,
      cityLevel: Math.max(1, Math.min(100, Math.round(city.cityLevel || 1))),
      buildingCount: Math.max(0, Math.min(500, Math.round(city.buildingCount || 0))),
      allowVisitRequests: true,
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(dirRef, entry);
    } catch (err) {
      // Directory sync is best-effort so core city loading never fails
      console.warn('[CityPortal] Directory sync skipped:', err);
    }
  }

  public async syncOwnCityDirectory(user: User | null, city: PersonalCityMeta | null): Promise<void> {
    if (!user || !city) return;
    await this.upsertDirectoryEntry(user, city);
  }

  public async ensureOwnPersonalCity(user: User): Promise<PersonalCityMeta> {
    const cityId = buildPersonalCityId(user.uid);
    const cityPath = `cities/${cityId}`;
    const cityRef = doc(db, 'cities', cityId);

    let snap;
    try {
      snap = await getDoc(cityRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, cityPath);
    }

    if (snap.exists()) {
      const existingMeta = parseCityDoc(cityId, snap.data());
      void this.upsertDirectoryEntry(user, existingMeta);
      return existingMeta;
    }

    const savedUsername = loadGameData().settings?.username;
    const ownerName = resolvePlayerDisplayName(savedUsername, user);
    const cityName = sanitizeCityName(`Kota ${ownerName}`, 'Kota Lembah Baru');

    const payload = {
      cityId,
      ownerId: user.uid,
      ownerName,
      name: cityName,
      accessMode: 'public' as CityAccessMode,
      allowedVisitors: [] as string[],
      bounds: { ...DEFAULT_CITY_BOUNDS },
      buildingCount: 0,
      roadCount: 1,
      npcCount: 0,
      cityLevel: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(cityRef, payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, cityPath);
    }

    const createdMeta: PersonalCityMeta = {
      cityId,
      ownerId: user.uid,
      ownerName,
      name: cityName,
      accessMode: 'public',
      allowedVisitors: [],
      bounds: { ...DEFAULT_CITY_BOUNDS },
      buildingCount: 0,
      roadCount: 1,
      npcCount: 0,
      cityLevel: 1,
    };
    void this.upsertDirectoryEntry(user, createdMeta);
    return createdMeta;
  }

  public async getCityMetaById(cityId: string): Promise<PersonalCityMeta | null> {
    if (!cityId || cityId === 'city_local_preview') return null;
    try {
      const snap = await getDoc(doc(db, 'cities', cityId));
      if (!snap.exists()) return null;
      return parseCityDoc(snap.id, snap.data());
    } catch (err) {
      console.warn(`[CityPortal] Failed to fetch city ${cityId}:`, err);
      return null;
    }
  }

  public async loadCityObjectsForVisitor(cityId: string): Promise<CityBuildObject[]> {
    if (!cityId || cityId === 'city_local_preview') return [];
    const path = `cities/${cityId}/objects`;
    try {
      const q = query(collection(db, 'cities', cityId, 'objects'), limit(250));
      const snaps = await getDocs(q);
      const out: CityBuildObject[] = [];
      snaps.forEach((d) => {
        const parsed = parseCityObjectDoc(d.id, d.data());
        if (parsed) out.push(parsed);
      });
      return out;
    } catch (err) {
      console.warn(`[CityPortal] Could not load objects for ${path}:`, err);
      return [];
    }
  }

  public async listPermittedDestinations(user: User | null): Promise<{
    ownCity: PersonalCityMeta;
    visitableCities: PersonalCityMeta[];
  }> {
    if (!user) {
      return {
        ownCity: createOfflineDemoCity(),
        visitableCities: [],
      };
    }

    const ownCity = await this.ensureOwnPersonalCity(user);
    const seen = new Map<string, PersonalCityMeta>();

    // 1. Searchable global city directory (includes public, friends & requestable cities)
    try {
      const dirQ = query(
        collection(db, 'cityDirectory'),
        where('allowVisitRequests', '==', true),
        limit(40)
      );
      const dirSnaps = await getDocs(dirQ);
      dirSnaps.forEach((d) => {
        if (d.id !== ownCity.cityId) {
          seen.set(d.id, parseDirectoryDoc(d.id, d.data()));
        }
      });
    } catch (err) {
      console.warn('[CityPortal] Directory list fallback:', err);
    }

    // 2. Public cities across the online world (bounded by limit(25) for quota safety)
    try {
      const publicQ = query(
        collection(db, 'cities'),
        where('accessMode', '==', 'public'),
        limit(25)
      );
      const publicSnaps = await getDocs(publicQ);
      publicSnaps.forEach((d) => {
        if (d.id !== ownCity.cityId) {
          seen.set(d.id, parseCityDoc(d.id, d.data()));
        }
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'cities');
    }

    // 3. Friends-only cities where caller is in allowedVisitors
    try {
      const friendsQ = query(
        collection(db, 'cities'),
        where('accessMode', '==', 'friends'),
        where('allowedVisitors', 'array-contains', user.uid),
        limit(15)
      );
      const friendSnaps = await getDocs(friendsQ);
      friendSnaps.forEach((d) => {
        if (d.id !== ownCity.cityId) {
          seen.set(d.id, parseCityDoc(d.id, d.data()));
        }
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'cities');
    }

    return {
      ownCity,
      visitableCities: Array.from(seen.values()),
    };
  }

  public async updateOwnCitySettings(
    user: User,
    cityId: string,
    updates: { name: string; accessMode: CityAccessMode; allowedVisitors?: string[] }
  ): Promise<void> {
    const cityPath = `cities/${cityId}`;
    const cityRef = doc(db, 'cities', cityId);
    const savedUsername = loadGameData().settings?.username;
    const ownerName = resolvePlayerDisplayName(savedUsername, user);
    const cleanName = sanitizeCityName(updates.name, 'Lembah Kota Pribadi');
    const cleanVisitors = (updates.allowedVisitors || [])
      .map((v) => v.trim())
      .filter((v) => /^[a-zA-Z0-9_-]{1,128}$/.test(v))
      .slice(0, 50);

    try {
      await updateDoc(cityRef, {
        name: cleanName,
        ownerName,
        accessMode: updates.accessMode,
        allowedVisitors: cleanVisitors,
        updatedAt: serverTimestamp(),
      });
      await this.upsertDirectoryEntry(user, {
        cityId,
        ownerId: user.uid,
        ownerName,
        name: cleanName,
        accessMode: updates.accessMode,
        allowedVisitors: cleanVisitors,
        bounds: { ...DEFAULT_CITY_BOUNDS },
        buildingCount: 0,
        roadCount: 1,
        npcCount: 0,
        cityLevel: 1,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, cityPath);
    }
  }
}

export const cityPortalManager = new CityPortalManagerImpl();
