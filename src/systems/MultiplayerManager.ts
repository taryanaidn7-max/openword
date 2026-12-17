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

const PRESENCE_STALE_MS = 95_000;
const CHAT_TTL_MS = 9_000;
const WS_WRITE_INTERVAL_MS = 180;
const WS_WALK_WRITE_INTERVAL_MS = 320;
const FIRESTORE_WRITE_INTERVAL_MS = 1_200;
const FIRESTORE_VEHICLE_WRITE_INTERVAL_MS = 450;
const HEARTBEAT_INTERVAL_MS = 12_000;

function sanitizeShortText(raw: string, fallback: string, maxLen: number): string {
  const clean = raw.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
  return clean.length > 0 ? clean : fallback;
}

function sanitizeSafeId(raw: string | undefined, fallback: string): string {
  const clean = (raw || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  return clean.length > 0 ? clean : fallback;
}

function normalizeYaw(raw: number): number {
  if (!Number.isFinite(raw)) return 0;
  return Number(Math.atan2(Math.sin(raw), Math.cos(raw)).toFixed(3));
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

function extractServerTimestampMs(raw: unknown): number {
  if (raw && typeof raw === 'object' && typeof (raw as { toMillis?: unknown }).toMillis === 'function') {
    const ms = (raw as { toMillis: () => number }).toMillis();
    return Number.isFinite(ms) ? ms : 0;
  }
  return 0;
}

function parseRemotePlayerDoc(
  id: string,
  data: Record<string, unknown>
): { state: RemotePlayerState; serverUpdatedMs: number; signature: string } | null {
  if (data.online !== true) return null;
  const uid = typeof data.uid === 'string' ? data.uid : id;
  if (!uid) return null;
  const updatedAtMs = typeof data.updatedAtMs === 'number' && Number.isFinite(data.updatedAtMs) ? data.updatedAtMs : 0;
  const serverUpdatedMs = extractServerTimestampMs(data.updatedAt);
  const worldMode: WorldMode = data.worldMode === 'personal_city' ? 'personal_city' : 'adventure_city';
  const decoded = decodeVehicleField(data.vehicleType);
  const x = typeof data.x === 'number' && Number.isFinite(data.x) ? data.x : 0;
  const y = typeof data.y === 'number' && Number.isFinite(data.y) ? data.y : 0;
  const z = typeof data.z === 'number' && Number.isFinite(data.z) ? data.z : 14;
  const yaw = typeof data.yaw === 'number' && Number.isFinite(data.yaw) ? data.yaw : 0;
  const chatAtMs = typeof data.chatAtMs === 'number' ? data.chatAtMs : 0;
  const cityId = typeof data.cityId === 'string' ? data.cityId : 'adventure_city';

  const state: RemotePlayerState = {
    uid,
    displayName: typeof data.displayName === 'string' ? data.displayName : 'Pemain',
    level: typeof data.level === 'number' ? Math.max(1, Math.min(999, Math.round(data.level))) : 1,
    personalCityId: typeof data.personalCityId === 'string' ? data.personalCityId : buildPersonalCityId(uid),
    worldMode,
    cityId,
    x,
    y,
    z,
    yaw,
    speedKmh: typeof data.speedKmh === 'number' && Number.isFinite(data.speedKmh) ? Math.max(0, Math.round(data.speedKmh)) : 0,
    vehicleType: decoded.vehicleType,
    passengerOfUid: decoded.passengerOfUid,
    passengerSeatIndex: decoded.passengerSeatIndex,
    isMoving: data.isMoving === true,
    shirtColor: typeof data.shirtColor === 'number' ? data.shirtColor : 0x2563eb,
    pantsColor: typeof data.pantsColor === 'number' ? data.pantsColor : 0x1e293b,
    skinColor: typeof data.skinColor === 'number' ? data.skinColor : 0xfcd34d,
    chatText: typeof data.chatText === 'string' ? data.chatText : '',
    chatAtMs,
    online: true,
    updatedAtMs: serverUpdatedMs > 0 ? serverUpdatedMs : updatedAtMs,
  };

  const signature = `${serverUpdatedMs}|${updatedAtMs}|${x}|${y}|${z}|${yaw}|${worldMode}|${cityId}|${String(data.vehicleType ?? '')}|${chatAtMs}`;
  return { state, serverUpdatedMs, signature };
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

function formatSyncError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
    return 'Izin Firestore ditolak untuk onlinePlayers. Pastikan Firestore Rules terbaru sudah dipublikasikan.';
  }
  if (lower.includes('resource-exhausted') || lower.includes('quota')) {
    return 'Kuota harian Firestore tercapai. Coba lagi setelah reset kuota.';
  }
  return 'Koneksi sinkronisasi multiplayer terganggu. Mencoba menyambung ulang...';
}

interface OutgoingPresencePayload {
  uid: string;
  displayName: string;
  level: number;
  personalCityId: string;
  worldMode: WorldMode;
  cityId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speedKmh: number;
  vehicleType: string;
  isMoving: boolean;
  shirtColor: number;
  pantsColor: number;
  skinColor: number;
  chatText: string;
  chatAtMs: number;
  online: true;
  updatedAtMs: number;
}

class MultiplayerManagerImpl {
  // Primary Shared Server transport (WebSocket + automatic HTTP /api/multiplayer/sync fallback)
  private ws: WebSocket | null = null;
  private wsAuthed = false;
  private serverTransportActive = false;
  private serverTransportUnavailable = false;
  private serverPlayers = new Map<string, { state: RemotePlayerState; localSeenMs: number }>();
  private firestorePlayers = new Map<string, RemotePlayerState>();

  private lastWsWriteMs = 0;
  private lastFsWriteMs = 0;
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
  private latestOutgoingPayload: OutgoingPresencePayload | null = null;
  private activeChatText = '';
  private activeChatAtMs = 0;
  private writingFirestore = false;
  private queuedForceFirestore: {
    user: User;
    payload: OutgoingPresencePayload;
  } | null = null;

  private currentUid = '';
  private playersCallback: ((players: RemotePlayerState[]) => void) | null = null;
  private serverClockOffsetMs: number | null = null;
  private remoteSeenLocal = new Map<string, { sig: string; localMs: number }>();
  private syncErrorListener: ((err: string | null) => void) | null = null;
  private firestoreSyncError: string | null = null;

  public setSyncErrorListener(cb: ((err: string | null) => void) | null) {
    this.syncErrorListener = cb;
    this.emitSyncError();
  }

  private emitSyncError() {
    if (this.serverTransportActive) {
      this.syncErrorListener?.(null);
    } else {
      this.syncErrorListener?.(this.firestoreSyncError);
    }
  }

  private emitMergedPlayers() {
    if (!this.playersCallback) return;
    const now = Date.now();
    const merged = new Map<string, RemotePlayerState>();

    // Add Firestore players first
    for (const [uid, p] of this.firestorePlayers.entries()) {
      if (uid === this.currentUid) continue;
      merged.set(uid, { ...p });
    }

    // Shared server players override with lower-latency live state
    for (const [uid, rec] of this.serverPlayers.entries()) {
      if (uid === this.currentUid) continue;
      if (now - rec.localSeenMs > PRESENCE_STALE_MS) {
        this.serverPlayers.delete(uid);
        continue;
      }
      merged.set(uid, { ...rec.state });
    }

    const out = Array.from(merged.values());
    for (const p of out) {
      if (p.passengerOfUid) {
        if (this.currentUid && this.currentUid.startsWith(p.passengerOfUid)) {
          p.passengerOfUid = this.currentUid;
        } else {
          const target = out.find((d) => d.uid === p.passengerOfUid || d.uid.startsWith(p.passengerOfUid!));
          if (target) p.passengerOfUid = target.uid;
        }
      }
    }

    out.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    this.playersCallback(out);
  }

  public resetSession() {
    this.lastWsWriteMs = 0;
    this.lastFsWriteMs = 0;
    this.lastWrittenSnap = null;
    this.latestOutgoingPayload = null;
    this.activeChatText = '';
    this.activeChatAtMs = 0;
    this.writingFirestore = false;
    this.queuedForceFirestore = null;
    this.serverClockOffsetMs = null;
    this.remoteSeenLocal.clear();
    this.serverPlayers.clear();
    this.firestorePlayers.clear();
    this.firestoreSyncError = null;
  }

  private buildPayload(
    user: User,
    snap: LocalPresenceSnapshot,
    nowMs: number
  ): { payload: OutgoingPresencePayload; encodedVehicle: string; safeCityId: string } {
    const encodedVehicle = snap.passengerOfUid
      ? `r${Math.max(0, Math.min(5, Math.floor(snap.passengerSeatIndex ?? 0)))}:${snap.passengerOfUid.slice(0, 28)}`
      : snap.vehicleType ?? 'none';

    const safeCityId =
      snap.worldMode === 'personal_city'
        ? sanitizeSafeId(snap.cityId, buildPersonalCityId(user.uid))
        : 'adventure_city';

    const safeX = Number.isFinite(snap.x) ? Math.max(-99999, Math.min(99999, Number(snap.x.toFixed(2)))) : 0;
    const safeY = Number.isFinite(snap.y) ? Math.max(-50, Math.min(500, Number(snap.y.toFixed(2)))) : 0;
    const safeZ = Number.isFinite(snap.z) ? Math.max(-99999, Math.min(99999, Number(snap.z.toFixed(2)))) : 14;
    const safeYaw = normalizeYaw(snap.yaw);

    const displayName = sanitizeShortText(
      user.displayName || user.email?.split('@')[0] || 'Pemain',
      'Pemain',
      60
    );
    const fallbackPersonalCity = buildPersonalCityId(user.uid);
    const personalCityId = sanitizeSafeId(
      snap.personalCityId && snap.personalCityId !== 'city_local_preview'
        ? snap.personalCityId
        : fallbackPersonalCity,
      fallbackPersonalCity
    );

    const payload: OutgoingPresencePayload = {
      uid: user.uid,
      displayName,
      level: Math.max(1, Math.min(999, Math.round(snap.level || 1))),
      personalCityId,
      worldMode: snap.worldMode,
      cityId: safeCityId,
      x: safeX,
      y: safeY,
      z: safeZ,
      yaw: safeYaw,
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
    };

    return { payload, encodedVehicle, safeCityId };
  }

  public async publishPresence(
    user: User,
    snap: LocalPresenceSnapshot,
    options?: { chatText?: string; force?: boolean }
  ): Promise<void> {
    if (!user.emailVerified) return;

    const nowMs = Date.now();
    if (options?.chatText !== undefined) {
      const cleanChat = options.chatText.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 80);
      this.activeChatText = cleanChat;
      this.activeChatAtMs = cleanChat ? nowMs : 0;
    } else if (this.activeChatText && nowMs - this.activeChatAtMs > CHAT_TTL_MS) {
      this.activeChatText = '';
      this.activeChatAtMs = 0;
    }

    const { payload, encodedVehicle, safeCityId } = this.buildPayload(user, snap, nowMs);
    this.latestOutgoingPayload = payload;

    const prev = this.lastWrittenSnap;
    const stateChanged =
      !prev ||
      prev.worldMode !== snap.worldMode ||
      prev.cityId !== safeCityId ||
      prev.encodedVehicle !== encodedVehicle ||
      prev.isMoving !== snap.isMoving;

    const force = Boolean(options?.force || options?.chatText !== undefined || stateChanged);
    const movedDist = prev ? Math.hypot(payload.x - prev.x, payload.z - prev.z) : 999;
    const verticalMove = prev ? Math.abs(payload.y - prev.y) : 999;
    const yawDiff = prev ? Math.abs(payload.yaw - prev.yaw) : 999;

    // 1. Real-time Shared Server WebSocket publish (low latency, zero Firestore quota!)
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.wsAuthed) {
      const wsInterval = snap.vehicleType || snap.passengerOfUid ? WS_WRITE_INTERVAL_MS : WS_WALK_WRITE_INTERVAL_MS;
      const wsElapsed = nowMs - this.lastWsWriteMs;
      const shouldSendWs =
        force ||
        (wsElapsed >= wsInterval && (movedDist >= 0.25 || verticalMove >= 0.25 || yawDiff >= 0.1 || wsElapsed >= HEARTBEAT_INTERVAL_MS));

      if (shouldSendWs) {
        try {
          this.ws.send(JSON.stringify({ type: 'presence', state: payload }));
          this.lastWsWriteMs = nowMs;
          this.lastWrittenSnap = {
            x: payload.x,
            y: payload.y,
            z: payload.z,
            yaw: payload.yaw,
            worldMode: snap.worldMode,
            cityId: safeCityId,
            encodedVehicle,
            isMoving: snap.isMoving,
          };
        } catch {
          // Handled by WS reconnect / HTTP fallback
        }
      }
      // When Shared Server WS is healthy, skip redundant Firestore writes to save quota and avoid permission noise
      return;
    }

    // 2. If Shared Server HTTP fallback is active (WS blocked by proxy), push immediately via HTTP on force
    if (this.serverTransportActive && !this.serverTransportUnavailable) {
      if (force) {
        void this.syncViaHttpOnce(user, payload);
      }
      this.lastWrittenSnap = {
        x: payload.x,
        y: payload.y,
        z: payload.z,
        yaw: payload.yaw,
        worldMode: snap.worldMode,
        cityId: safeCityId,
        encodedVehicle,
        isMoving: snap.isMoving,
      };
      return;
    }

    // 3. Static-hosting Firestore fallback (e.g. Firebase Hosting without Express server)
    const fsInterval = snap.vehicleType || snap.passengerOfUid ? FIRESTORE_VEHICLE_WRITE_INTERVAL_MS : FIRESTORE_WRITE_INTERVAL_MS;
    const fsElapsed = nowMs - this.lastFsWriteMs;
    if (!force && fsElapsed < fsInterval) return;
    if (!force && !stateChanged && movedDist < 0.7 && verticalMove < 0.6 && yawDiff < 0.22 && fsElapsed < HEARTBEAT_INTERVAL_MS) {
      return;
    }

    if (this.writingFirestore) {
      if (force) {
        this.queuedForceFirestore = { user, payload };
      }
      return;
    }

    await this.writeFirestorePresence(user, payload, encodedVehicle);
  }

  private async writeFirestorePresence(
    user: User,
    payload: OutgoingPresencePayload,
    encodedVehicle: string
  ): Promise<void> {
    this.writingFirestore = true;
    try {
      await setDoc(doc(db, 'onlinePlayers', user.uid), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
      this.lastFsWriteMs = payload.updatedAtMs;
      this.lastWrittenSnap = {
        x: payload.x,
        y: payload.y,
        z: payload.z,
        yaw: payload.yaw,
        worldMode: payload.worldMode,
        cityId: payload.cityId,
        encodedVehicle,
        isMoving: payload.isMoving,
      };
      this.firestoreSyncError = null;
      this.emitSyncError();
    } catch (err) {
      if (!this.serverTransportActive) {
        console.warn('[Multiplayer] Firestore presence update failed:', err);
        this.firestoreSyncError = formatSyncError(err);
        this.emitSyncError();
      }
    } finally {
      this.writingFirestore = false;
      const queued = this.queuedForceFirestore;
      if (queued) {
        this.queuedForceFirestore = null;
        void this.writeFirestorePresence(queued.user, queued.payload, queued.payload.vehicleType);
      }
    }
  }

  private async syncViaHttpOnce(user: User, statePayload: OutgoingPresencePayload | null): Promise<boolean> {
    if (this.serverTransportUnavailable) return false;
    try {
      const token = await user.getIdToken();
      const resp = await fetch('/api/multiplayer/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ state: statePayload }),
      });

      if (resp.status === 404 || resp.status === 405) {
        // Static hosting without Express backend -> switch cleanly to Firestore-only mode
        this.serverTransportUnavailable = true;
        this.serverTransportActive = false;
        this.emitSyncError();
        return false;
      }
      if (!resp.ok) return false;

      const data = (await resp.json()) as { ok?: boolean; players?: Record<string, unknown>[] };
      if (!data.ok || !Array.isArray(data.players)) return false;

      this.serverTransportActive = true;
      this.emitSyncError();

      const now = Date.now();
      const seen = new Set<string>();
      for (const raw of data.players) {
        const parsed = parseRemotePlayerDoc(String(raw.uid || ''), raw);
        if (!parsed || parsed.state.uid === user.uid) continue;
        seen.add(parsed.state.uid);
        this.serverPlayers.set(parsed.state.uid, { state: parsed.state, localSeenMs: now });
      }
      for (const uid of this.serverPlayers.keys()) {
        if (!seen.has(uid)) this.serverPlayers.delete(uid);
      }
      this.emitMergedPlayers();
      return true;
    } catch {
      return false;
    }
  }

  public async markOffline(user: User | null): Promise<void> {
    if (!user || !user.emailVerified) return;

    try {
      if (this.ws && this.ws.readyState === WebSocket.OPEN && this.wsAuthed) {
        this.ws.send(JSON.stringify({ type: 'offline' }));
      } else if (!this.serverTransportUnavailable) {
        const token = await user.getIdToken();
        void fetch('/api/multiplayer/offline', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          keepalive: true,
        });
      }
    } catch {
      // Best effort
    }

    if (!this.serverTransportActive) {
      try {
        const ref = doc(db, 'onlinePlayers', user.uid);
        const snap = await getDoc(ref);
        if (snap.exists()) {
          await updateDoc(ref, {
            online: false,
            chatText: '',
            updatedAtMs: Date.now(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // Best-effort offline flag on logout/unload
      }
    }

    this.resetSession();
  }

  public subscribeOnlinePlayers(
    user: User,
    onPlayersChanged: (players: RemotePlayerState[]) => void
  ): Unsubscribe {
    const currentUid = user.uid;
    this.currentUid = currentUid;
    this.playersCallback = onPlayersChanged;
    this.serverPlayers.clear();
    this.firestorePlayers.clear();

    let disposed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let httpPollTimer: ReturnType<typeof setInterval> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let unsubFirestore: Unsubscribe | null = null;

    const startFirestoreMirror = () => {
      if (unsubFirestore || disposed) return;
      const q = query(
        collection(db, 'onlinePlayers'),
        where('online', '==', true),
        limit(50)
      );

      let initialSnapshotDone = false;
      unsubFirestore = onSnapshot(
        q,
        (snapshot) => {
          if (disposed) return;
          const now = Date.now();
          this.firestoreSyncError = null;
          this.emitSyncError();

          snapshot.forEach((docSnap) => {
            if (docSnap.id === currentUid && !docSnap.metadata.hasPendingWrites) {
              const serverMs = extractServerTimestampMs(docSnap.data().updatedAt);
              if (serverMs > 0) {
                this.serverClockOffsetMs = serverMs - now;
              }
            }
          });

          const seenIds = new Set<string>();
          this.firestorePlayers.clear();

          snapshot.forEach((docSnap) => {
            if (docSnap.id === currentUid) return;
            const parsed = parseRemotePlayerDoc(docSnap.id, docSnap.data());
            if (!parsed) return;

            const { state, serverUpdatedMs, signature } = parsed;
            seenIds.add(state.uid);

            const prevSeen = this.remoteSeenLocal.get(state.uid);
            let effectiveAgeMs = 0;

            if (prevSeen && prevSeen.sig !== signature) {
              this.remoteSeenLocal.set(state.uid, { sig: signature, localMs: now });
              effectiveAgeMs = 0;
            } else if (prevSeen) {
              effectiveAgeMs = now - prevSeen.localMs;
            } else if (initialSnapshotDone) {
              this.remoteSeenLocal.set(state.uid, { sig: signature, localMs: now });
              effectiveAgeMs = 0;
            } else {
              const refMs =
                serverUpdatedMs > 0
                  ? serverUpdatedMs - (this.serverClockOffsetMs ?? 0)
                  : state.updatedAtMs;
              const rawAge = refMs > 0 ? now - refMs : 0;
              effectiveAgeMs = Math.max(0, rawAge);
              if (effectiveAgeMs <= PRESENCE_STALE_MS) {
                this.remoteSeenLocal.set(state.uid, {
                  sig: signature,
                  localMs: now - effectiveAgeMs,
                });
              }
            }

            if (effectiveAgeMs > PRESENCE_STALE_MS) return;
            this.firestorePlayers.set(state.uid, state);
          });

          for (const uid of this.remoteSeenLocal.keys()) {
            if (!seenIds.has(uid)) {
              this.remoteSeenLocal.delete(uid);
            }
          }

          initialSnapshotDone = true;
          this.emitMergedPlayers();
        },
        (err) => {
          if (disposed) return;
          if (!this.serverTransportActive) {
            console.warn('[Multiplayer] Firestore listener error:', err);
            this.firestoreSyncError = formatSyncError(err);
            this.emitSyncError();
          }
        }
      );
    };

    const startHttpFallbackLoop = () => {
      if (httpPollTimer || disposed || this.serverTransportUnavailable) return;
      void this.syncViaHttpOnce(user, this.latestOutgoingPayload);
      httpPollTimer = setInterval(() => {
        if (disposed || this.serverTransportUnavailable) {
          if (httpPollTimer) {
            clearInterval(httpPollTimer);
            httpPollTimer = null;
          }
          return;
        }
        if (this.ws && this.ws.readyState === WebSocket.OPEN && this.wsAuthed) {
          return;
        }
        void this.syncViaHttpOnce(user, this.latestOutgoingPayload);
      }, 750);
    };

    const connectWebSocket = async () => {
      if (disposed || this.serverTransportUnavailable) return;
      try {
        const token = await user.getIdToken();
        if (disposed) return;
        const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${wsProto}//${window.location.host}/ws/multiplayer`;
        const ws = new WebSocket(wsUrl);
        this.ws = ws;
        this.wsAuthed = false;

        ws.addEventListener('open', () => {
          if (disposed || this.ws !== ws) {
            ws.close();
            return;
          }
          ws.send(
            JSON.stringify({
              type: 'auth',
              token,
              state: this.latestOutgoingPayload,
            })
          );
        });

        ws.addEventListener('message', (event) => {
          if (disposed || this.ws !== ws) return;
          let msg: Record<string, unknown>;
          try {
            msg = JSON.parse(String(event.data)) as Record<string, unknown>;
          } catch {
            return;
          }

          const now = Date.now();
          if (msg.type === 'snapshot' && Array.isArray(msg.players)) {
            this.wsAuthed = true;
            this.serverTransportActive = true;
            this.emitSyncError();
            this.serverPlayers.clear();
            for (const raw of msg.players as Record<string, unknown>[]) {
              const parsed = parseRemotePlayerDoc(String(raw.uid || ''), raw);
              if (!parsed || parsed.state.uid === currentUid) continue;
              this.serverPlayers.set(parsed.state.uid, { state: parsed.state, localSeenMs: now });
            }
            this.emitMergedPlayers();
            // Send latest position immediately upon auth if we already have one
            if (this.latestOutgoingPayload) {
              ws.send(JSON.stringify({ type: 'presence', state: this.latestOutgoingPayload }));
            }
          } else if (msg.type === 'player_update' && msg.player && typeof msg.player === 'object') {
            const raw = msg.player as Record<string, unknown>;
            const parsed = parseRemotePlayerDoc(String(raw.uid || ''), raw);
            if (parsed && parsed.state.uid !== currentUid) {
              this.serverPlayers.set(parsed.state.uid, { state: parsed.state, localSeenMs: now });
              this.emitMergedPlayers();
            }
          } else if (msg.type === 'player_leave' && typeof msg.uid === 'string') {
            if (this.serverPlayers.delete(msg.uid)) {
              this.emitMergedPlayers();
            }
          }
        });

        ws.addEventListener('close', () => {
          if (this.ws === ws) {
            this.ws = null;
            this.wsAuthed = false;
          }
          if (!disposed && !this.serverTransportUnavailable) {
            startHttpFallbackLoop();
            reconnectTimer = setTimeout(() => {
              void connectWebSocket();
            }, 3500);
          }
        });

        ws.addEventListener('error', () => {
          if (!disposed && !this.serverTransportUnavailable) {
            startHttpFallbackLoop();
          }
        });
      } catch {
        if (!disposed && !this.serverTransportUnavailable) {
          startHttpFallbackLoop();
        }
      }
    };

    // Start immediate HTTP sync + WebSocket connection in parallel for sub-second first join!
    void this.syncViaHttpOnce(user, this.latestOutgoingPayload).then((ok) => {
      if (disposed) return;
      if (!ok && this.serverTransportUnavailable) {
        startFirestoreMirror();
      }
    });
    void connectWebSocket();

    pingTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN && this.wsAuthed) {
        this.ws.send(JSON.stringify({ type: 'ping' }));
      }
    }, 15_000);

    return () => {
      disposed = true;
      this.playersCallback = null;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (httpPollTimer) clearInterval(httpPollTimer);
      if (pingTimer) clearInterval(pingTimer);
      if (unsubFirestore) unsubFirestore();
      if (this.ws) {
        try {
          this.ws.close();
        } catch {
          // Ignore close errors
        }
        this.ws = null;
        this.wsAuthed = false;
      }
    };
  }

  public filterFreshPlayers(players: RemotePlayerState[]): RemotePlayerState[] {
    const now = Date.now();
    return players.filter((p) => {
      if (!p.online) return false;
      const srv = this.serverPlayers.get(p.uid);
      if (srv) {
        return now - srv.localSeenMs <= PRESENCE_STALE_MS;
      }
      const seen = this.remoteSeenLocal.get(p.uid);
      if (seen) {
        return now - seen.localMs <= PRESENCE_STALE_MS;
      }
      const refMs = p.updatedAtMs > 0 ? p.updatedAtMs - (this.serverClockOffsetMs ?? 0) : 0;
      return refMs === 0 || now - refMs <= PRESENCE_STALE_MS;
    });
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
