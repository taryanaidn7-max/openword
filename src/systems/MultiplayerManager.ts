import { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  CityVisitRequest,
  LocalPresenceSnapshot,
  PersonalCityMeta,
  RemotePlayerState,
  VehicleType,
  VEHICLE_SPECS,
  WorldMode,
} from '../game/types';
import { buildPersonalCityId } from './PlayerManager';

const PRESENCE_STALE_MS = 48_000;
const CHAT_TTL_MS = 9_000;
const MIN_WRITE_INTERVAL_MS = 950;
const VEHICLE_WRITE_INTERVAL_MS = 350;
const HEARTBEAT_INTERVAL_MS = 14_000;

function sanitizeShortText(raw: string, fallback: string, maxLen: number): string {
  const clean = raw.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
  return clean.length > 0 ? clean : fallback;
}

function isValidVehicleType(v: unknown): v is VehicleType {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(VEHICLE_SPECS, v);
}

function decodeVehicleField(raw: unknown): {
  vehicleType: VehicleType | null;
  passengerOfUid: string | null;
  passengerSeatIndex: number;
} {
  if (typeof raw === 'string') {
    const rideMatch = /^r([0-9]):(.+)$/.exec(raw);
    if (rideMatch) {
      return {
        vehicleType: null,
        passengerOfUid: rideMatch[2],
        passengerSeatIndex: Math.max(0, Math.min(5, Number(rideMatch[1]) || 0)),
      };
    }
    if (isValidVehicleType(raw)) {
      return { vehicleType: raw, passengerOfUid: null, passengerSeatIndex: 0 };
    }
  }
  return { vehicleType: null, passengerOfUid: null, passengerSeatIndex: 0 };
}

function parseRemotePlayerDoc(id: string, data: Record<string, unknown>): RemotePlayerState | null {
  if (data.online !== true) return null;
  const uid = typeof data.uid === 'string' ? data.uid : id;
  if (!uid) return null;
  const updatedAtMs = typeof data.updatedAtMs === 'number' && Number.isFinite(data.updatedAtMs) ? data.updatedAtMs : 0;
  const worldMode: WorldMode = data.worldMode === 'personal_city' ? 'personal_city' : 'adventure_city';
  const decoded = decodeVehicleField(data.vehicleType);

  return {
    uid,
    displayName: typeof data.displayName === 'string' ? data.displayName : 'Pemain',
    level: typeof data.level === 'number' ? Math.max(1, Math.min(999, Math.round(data.level))) : 1,
    personalCityId: typeof data.personalCityId === 'string' ? data.personalCityId : buildPersonalCityId(uid),
    worldMode,
    cityId: typeof data.cityId === 'string' ? data.cityId : 'adventure_city',
    x: typeof data.x === 'number' && Number.isFinite(data.x) ? data.x : 0,
    y: typeof data.y === 'number' && Number.isFinite(data.y) ? data.y : 0,
    z: typeof data.z === 'number' && Number.isFinite(data.z) ? data.z : 14,
    yaw: typeof data.yaw === 'number' && Number.isFinite(data.yaw) ? data.yaw : 0,
    speedKmh: typeof data.speedKmh === 'number' && Number.isFinite(data.speedKmh) ? Math.max(0, Math.round(data.speedKmh)) : 0,
    vehicleType: decoded.vehicleType,
    passengerOfUid: decoded.passengerOfUid,
    passengerSeatIndex: decoded.passengerSeatIndex,
    isMoving: data.isMoving === true,
    shirtColor: typeof data.shirtColor === 'number' ? data.shirtColor : 0x2563eb,
    pantsColor: typeof data.pantsColor === 'number' ? data.pantsColor : 0x1e293b,
    skinColor: typeof data.skinColor === 'number' ? data.skinColor : 0xfcd34d,
    chatText: typeof data.chatText === 'string' ? data.chatText : '',
    chatAtMs: typeof data.chatAtMs === 'number' ? data.chatAtMs : 0,
    online: true,
    updatedAtMs,
  };
}

function parseVisitRequestDoc(id: string, data: Record<string, unknown>): CityVisitRequest | null {
  const statusRaw = data.status;
  const status: CityVisitRequest['status'] =
    statusRaw === 'approved' || statusRaw === 'rejected' || statusRaw === 'cancelled'
      ? statusRaw
      : 'pending';
  const cityId = typeof data.cityId === 'string' ? data.cityId : '';
  const ownerId = typeof data.ownerId === 'string' ? data.ownerId : '';
  const visitorUid = typeof data.visitorUid === 'string' ? data.visitorUid : '';
  if (!cityId || !ownerId || !visitorUid) return null;

  return {
    requestId: typeof data.requestId === 'string' ? data.requestId : id,
    cityId,
    cityName: typeof data.cityName === 'string' ? data.cityName : 'Kota Pribadi',
    ownerId,
    visitorUid,
    visitorName: typeof data.visitorName === 'string' ? data.visitorName : 'Pemain',
    status,
    createdAtMs: typeof data.createdAtMs === 'number' ? data.createdAtMs : 0,
    updatedAtMs: typeof data.updatedAtMs === 'number' ? data.updatedAtMs : 0,
  };
}

export function buildVisitRequestId(cityId: string, visitorUid: string): string {
  return `${cityId}_${visitorUid}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

class MultiplayerManagerImpl {
  private lastWriteMs = 0;
  private lastWrittenSnap: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    worldMode: WorldMode;
    cityId: string;
    encodedVehicle: string;
    isMoving: boolean;
  } | null = null;
  private activeChatText = '';
  private activeChatAtMs = 0;
  private writingPresence = false;

  public resetSession() {
    this.lastWriteMs = 0;
    this.lastWrittenSnap = null;
    this.activeChatText = '';
    this.activeChatAtMs = 0;
    this.writingPresence = false;
  }

  public async publishPresence(
    user: User,
    snap: LocalPresenceSnapshot,
    options?: { chatText?: string; force?: boolean }
  ): Promise<void> {
    if (!user.emailVerified || this.writingPresence) return;

    const nowMs = Date.now();
    if (options?.chatText !== undefined) {
      const cleanChat = options.chatText.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 80);
      this.activeChatText = cleanChat;
      this.activeChatAtMs = cleanChat ? nowMs : 0;
    } else if (this.activeChatText && nowMs - this.activeChatAtMs > CHAT_TTL_MS) {
      this.activeChatText = '';
      this.activeChatAtMs = 0;
    }

    const encodedVehicle = snap.passengerOfUid
      ? `r${Math.max(0, Math.min(5, Math.floor(snap.passengerSeatIndex ?? 0)))}:${snap.passengerOfUid.slice(0, 28)}`
      : snap.vehicleType ?? 'none';

    const prev = this.lastWrittenSnap;
    const stateChanged =
      !prev ||
      prev.worldMode !== snap.worldMode ||
      prev.cityId !== snap.cityId ||
      prev.encodedVehicle !== encodedVehicle ||
      prev.isMoving !== snap.isMoving;

    const force = Boolean(options?.force || options?.chatText !== undefined || stateChanged);
    const minInterval = snap.vehicleType || snap.passengerOfUid ? VEHICLE_WRITE_INTERVAL_MS : MIN_WRITE_INTERVAL_MS;
    const elapsed = nowMs - this.lastWriteMs;
    if (!force && elapsed < minInterval) return;

    const movedDist = prev ? Math.hypot(snap.x - prev.x, snap.z - prev.z) : 999;
    const verticalMove = prev ? Math.abs(snap.y - prev.y) : 999;
    const yawDiff = prev ? Math.abs(snap.yaw - prev.yaw) : 999;

    if (!force && !stateChanged && movedDist < 0.7 && verticalMove < 0.6 && yawDiff < 0.22 && elapsed < HEARTBEAT_INTERVAL_MS) {
      return;
    }

    const displayName = sanitizeShortText(
      user.displayName || user.email?.split('@')[0] || 'Pemain',
      'Pemain',
      60
    );
    const cityId = (snap.worldMode === 'personal_city' ? snap.cityId : 'adventure_city').slice(0, 128) || 'adventure_city';
    const personalCityId = (snap.personalCityId || buildPersonalCityId(user.uid)).slice(0, 128);

    const payload = {
      uid: user.uid,
      displayName,
      level: Math.max(1, Math.min(999, Math.round(snap.level || 1))),
      personalCityId,
      worldMode: snap.worldMode,
      cityId,
      x: Math.max(-99999, Math.min(99999, Number(snap.x.toFixed(2)))),
      y: Math.max(-50, Math.min(500, Number(snap.y.toFixed(2)))),
      z: Math.max(-99999, Math.min(99999, Number(snap.z.toFixed(2)))),
      yaw: Math.max(-10, Math.min(10, Number(snap.yaw.toFixed(3)))),
      speedKmh: Math.max(0, Math.min(500, Math.round(snap.speedKmh || 0))),
      vehicleType: encodedVehicle,
      isMoving: Boolean(snap.isMoving),
      shirtColor: Math.max(0, Math.min(0xffffff, Math.round(snap.shirtColor || 0x2563eb))),
      pantsColor: Math.max(0, Math.min(0xffffff, Math.round(snap.pantsColor || 0x1e293b))),
      skinColor: Math.max(0, Math.min(0xffffff, Math.round(snap.skinColor || 0xfcd34d))),
      chatText: this.activeChatText,
      chatAtMs: this.activeChatAtMs,
      online: true,
      updatedAtMs: nowMs,
      updatedAt: serverTimestamp(),
    };

    this.writingPresence = true;
    try {
      await setDoc(doc(db, 'onlinePlayers', user.uid), payload);
      this.lastWriteMs = nowMs;
      this.lastWrittenSnap = {
        x: snap.x,
        y: snap.y,
        z: snap.z,
        yaw: snap.yaw,
        worldMode: snap.worldMode,
        cityId,
        encodedVehicle,
        isMoving: snap.isMoving,
      };
    } catch (err) {
      // Presence sync is best-effort; avoid crashing game loop on transient network drops
      console.warn('[Multiplayer] Presence update failed:', err);
    } finally {
      this.writingPresence = false;
    }
  }

  public async markOffline(user: User | null): Promise<void> {
    if (!user || !user.emailVerified) return;
    try {
      const ref = doc(db, 'onlinePlayers', user.uid);
      const snap = await getDoc(ref);
      if (!snap.exists()) return;
      await updateDoc(ref, {
        online: false,
        chatText: '',
        updatedAtMs: Date.now(),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Best-effort offline flag on logout/unload
    } finally {
      this.resetSession();
    }
  }

  public subscribeOnlinePlayers(
    currentUid: string,
    onPlayersChanged: (players: RemotePlayerState[]) => void
  ): Unsubscribe {
    const q = query(
      collection(db, 'onlinePlayers'),
      where('online', '==', true),
      limit(25)
    );

    return onSnapshot(
      q,
      (snapshot) => {
        const now = Date.now();
        const out: RemotePlayerState[] = [];
        snapshot.forEach((docSnap) => {
          if (docSnap.id === currentUid) return;
          const parsed = parseRemotePlayerDoc(docSnap.id, docSnap.data());
          if (!parsed) return;
          if (parsed.updatedAtMs > 0 && now - parsed.updatedAtMs > PRESENCE_STALE_MS) return;
          out.push(parsed);
        });
        for (const p of out) {
          if (p.passengerOfUid) {
            if (currentUid.startsWith(p.passengerOfUid)) {
              p.passengerOfUid = currentUid;
            } else {
              const target = out.find((d) => d.uid === p.passengerOfUid || d.uid.startsWith(p.passengerOfUid!));
              if (target) p.passengerOfUid = target.uid;
            }
          }
        }
        out.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
        onPlayersChanged(out);
      },
      (err) => {
        console.warn('[Multiplayer] Online players listener error:', err);
      }
    );
  }

  public filterFreshPlayers(players: RemotePlayerState[]): RemotePlayerState[] {
    const now = Date.now();
    return players.filter((p) => p.online && (p.updatedAtMs === 0 || now - p.updatedAtMs <= PRESENCE_STALE_MS));
  }

  public async sendVisitRequest(user: User, city: PersonalCityMeta): Promise<CityVisitRequest> {
    const requestId = buildVisitRequestId(city.cityId, user.uid);
    const reqPath = `visitRequests/${requestId}`;
    const reqRef = doc(db, 'visitRequests', requestId);
    const visitorName = sanitizeShortText(
      user.displayName || user.email?.split('@')[0] || 'Pemain',
      'Pemain',
      60
    );
    const cityName = sanitizeShortText(city.name, 'Kota Pribadi', 64);
    const nowMs = Date.now();

    let existingSnap;
    try {
      existingSnap = await getDoc(reqRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, reqPath);
    }

    if (existingSnap.exists()) {
      try {
        await updateDoc(reqRef, {
          cityName,
          visitorName,
          status: 'pending',
          updatedAtMs: nowMs,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, reqPath);
      }
    } else {
      try {
        await setDoc(reqRef, {
          requestId,
          cityId: city.cityId,
          cityName,
          ownerId: city.ownerId,
          visitorUid: user.uid,
          visitorName,
          status: 'pending',
          createdAtMs: nowMs,
          updatedAtMs: nowMs,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, reqPath);
      }
    }

    return {
      requestId,
      cityId: city.cityId,
      cityName,
      ownerId: city.ownerId,
      visitorUid: user.uid,
      visitorName,
      status: 'pending',
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    };
  }

  public watchVisitRequest(
    requestId: string,
    onUpdate: (req: CityVisitRequest | null) => void
  ): Unsubscribe {
    const reqRef = doc(db, 'visitRequests', requestId);
    return onSnapshot(
      reqRef,
      (snap) => {
        if (!snap.exists()) {
          onUpdate(null);
          return;
        }
        onUpdate(parseVisitRequestDoc(snap.id, snap.data()));
      },
      (err) => {
        console.warn('[VisitRequest] Watch request error:', err);
      }
    );
  }

  public subscribeIncomingVisitRequests(
    ownerUid: string,
    onRequests: (requests: CityVisitRequest[]) => void
  ): Unsubscribe {
    const q = query(
      collection(db, 'visitRequests'),
      where('ownerId', '==', ownerUid),
      where('status', '==', 'pending'),
      limit(10)
    );

    return onSnapshot(
      q,
      (snapshot) => {
        const out: CityVisitRequest[] = [];
        snapshot.forEach((d) => {
          const parsed = parseVisitRequestDoc(d.id, d.data());
          if (parsed && parsed.status === 'pending') {
            out.push(parsed);
          }
        });
        out.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
        onRequests(out);
      },
      (err) => {
        console.warn('[VisitRequest] Incoming requests listener error:', err);
      }
    );
  }

  public async respondToVisitRequest(
    requestId: string,
    decision: 'approved' | 'rejected'
  ): Promise<void> {
    const reqPath = `visitRequests/${requestId}`;
    const reqRef = doc(db, 'visitRequests', requestId);
    try {
      await updateDoc(reqRef, {
        status: decision,
        updatedAtMs: Date.now(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, reqPath);
    }
  }

  public async cancelVisitRequest(requestId: string): Promise<void> {
    const reqPath = `visitRequests/${requestId}`;
    const reqRef = doc(db, 'visitRequests', requestId);
    try {
      await updateDoc(reqRef, {
        status: 'cancelled',
        updatedAtMs: Date.now(),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Ignore if already deleted/closed
    }
  }
}

export const multiplayerManager = new MultiplayerManagerImpl();
