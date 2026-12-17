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
  normalizeRemoteCharacterConfig,
  sanitizeCompactCharacterConfig,
} from '../character/compactAvatarCodec';
import {
  CityVisitRequest,
  LocalPresenceSnapshot,
  PersonalCityMeta,
  RemotePlayerState,
  VehicleType,
  VEHICLE_SPECS,
  WorldMode,
} from '../game/types';
import type { CharacterConfig } from '../types/character';
import { buildPersonalCityId } from './PlayerManager';

const PRESENCE_STALE_MS = 10 * 60_000;
const CHAT_TTL_MS = 9_000;
const WS_WRITE_INTERVAL_MS = 75;
const WS_WALK_WRITE_INTERVAL_MS = 100;
const FIRESTORE_ACTIVE_WALK_MS = 340;
const FIRESTORE_ACTIVE_VEHICLE_MS = 230;
const FIRESTORE_SOLO_WALK_MS = 2_400;
const FIRESTORE_SOLO_VEHICLE_MS = 1_400;
const FIRESTORE_MIRROR_ACTIVE_WALK_MS = 450;
const FIRESTORE_MIRROR_ACTIVE_VEHICLE_MS = 300;
const FIRESTORE_MIRROR_SOLO_WALK_MS = 2_800;
const FIRESTORE_MIRROR_SOLO_VEHICLE_MS = 1_600;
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

  const parsedRemoteChar = normalizeRemoteCharacterConfig(data.characterConfig);
  const avatarCode =
    typeof data.avatarCode === 'string' && /^[A-Za-z0-9_-]{16}$/.test(data.avatarCode)
      ? data.avatarCode
      : undefined;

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
    avatarCode,
    characterConfig: parsedRemoteChar,
    chatText: typeof data.chatText === 'string' ? data.chatText : '',
    chatAtMs,
    online: true,
    updatedAtMs: serverUpdatedMs > 0 ? serverUpdatedMs : updatedAtMs,
  };

  const signature = `${serverUpdatedMs}|${updatedAtMs}|${x}|${y}|${z}|${yaw}|${worldMode}|${cityId}|${String(data.vehicleType ?? '')}|${chatAtMs}|${state.displayName}|${avatarCode ?? ''}|${state.shirtColor}|${state.pantsColor}|${state.skinColor}`;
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

function formatSyncError(err: unknown, stage: 'list' | 'write', serverStatus?: number | null): string {
  const raw = err instanceof Error ? err.message : String(err);
  const code =
    err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
      ? (err as { code: string }).code
      : '';
  const lower = `${code} ${raw}`.toLowerCase();
  const serverNote = serverStatus ? ` · server:${serverStatus}` : '';
  if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
    return `Izin Firestore ditolak untuk onlinePlayers (${stage}${serverNote}). Pastikan isi terbaru firestore.rules (bagian onlinePlayers) sudah di-Publish di Firebase Console project city7-adv.`;
  }
  if (lower.includes('resource-exhausted') || lower.includes('quota')) {
    return 'Kuota harian Firestore tercapai. Coba lagi setelah reset kuota.';
  }
  return `Koneksi sinkronisasi multiplayer terganggu (${stage}: ${code || 'network'}). Mencoba menyambung ulang...`;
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
  avatarCode?: string;
  characterConfig?: CharacterConfig;
  chatText: string;
  chatAtMs: number;
  online: true;
  updatedAtMs: number;
}

const RAW_BACKEND_BASE = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

class MultiplayerManagerImpl {
  // Primary Shared Server transport (WebSocket + automatic HTTP /api/multiplayer/sync fallback)
  private ws: WebSocket | null = null;
  private wsAuthed = false;
  private serverProbeSettled = false;
  private serverTransportActive = false;
  private serverTransportUnavailable = false;
  private useExternalBackendSync = false;
  private lastServerStatus: number | null = null;
  private serverPlayers = new Map<string, { state: RemotePlayerState; localSeenMs: number }>();
  private firestorePlayers = new Map<string, RemotePlayerState>();
  private recentWsLeaves = new Map<string, number>();
  private publicProfileCache = new Map<string, { avatarCode: string; colorSig: string; fetchedAtMs: number }>();
  private publicProfileInflight = new Set<string>();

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
    appearanceSig: string;
  } | null = null;
  private lastFsWrittenSnap: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    worldMode: WorldMode;
    cityId: string;
    encodedVehicle: string;
    isMoving: boolean;
    appearanceSig: string;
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

  private ensureRemotePublicAvatar(uid: string, colorSig: string) {
    if (!uid || this.publicProfileInflight.has(uid)) return;
    const now = Date.now();
    const cached = this.publicProfileCache.get(uid);
    const cacheTtl = cached?.avatarCode ? 30_000 : 3_000;
    if (cached && cached.colorSig === colorSig && now - cached.fetchedAtMs < cacheTtl) {
      return;
    }
    this.publicProfileInflight.add(uid);
    void getDoc(doc(db, 'publicProfiles', uid))
      .then((snap) => {
        if (!snap.exists()) {
          this.publicProfileCache.set(uid, { avatarCode: '', colorSig, fetchedAtMs: Date.now() });
          return;
        }
        const data = snap.data();
        const rawCode = typeof data.avatarColor === 'string' ? data.avatarColor.trim() : '';
        this.publicProfileCache.set(uid, { avatarCode: rawCode, colorSig, fetchedAtMs: Date.now() });
        this.emitMergedPlayers();
      })
      .catch(() => {
        this.publicProfileCache.set(uid, { avatarCode: cached?.avatarCode ?? '', colorSig, fetchedAtMs: Date.now() });
      })
      .finally(() => {
        this.publicProfileInflight.delete(uid);
      });
  }

  private emitMergedPlayers() {
    if (!this.playersCallback) return;
    const now = Date.now();
    const merged = new Map<string, RemotePlayerState>();

    // Add cross-origin Firestore players first (skipping players who just explicitly left via WS)
    for (const [uid, p] of this.firestorePlayers.entries()) {
      if (uid === this.currentUid) continue;
      const leftAt = this.recentWsLeaves.get(uid);
      if (leftAt && now - leftAt < 6_000) continue;
      const copy = { ...p };
      if (!copy.characterConfig && !copy.avatarCode) {
        const colorSig = `${copy.displayName}|${copy.shirtColor}|${copy.pantsColor}|${copy.skinColor}`;
        const cached = this.publicProfileCache.get(uid);
        if (cached?.avatarCode) {
          copy.avatarCode = cached.avatarCode;
        }
        this.ensureRemotePublicAvatar(uid, colorSig);
      }
      merged.set(uid, copy);
    }

    // Shared server players override with lower-latency live state
    for (const [uid, rec] of this.serverPlayers.entries()) {
      if (uid === this.currentUid) continue;
      if (now - rec.localSeenMs > PRESENCE_STALE_MS) {
        this.serverPlayers.delete(uid);
        continue;
      }
      const copy = { ...rec.state };
      if (!copy.characterConfig && !copy.avatarCode) {
        const cached = this.publicProfileCache.get(uid);
        if (cached?.avatarCode) {
          copy.avatarCode = cached.avatarCode;
        }
      }
      merged.set(uid, copy);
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
    this.lastFsWrittenSnap = null;
    this.latestOutgoingPayload = null;
    this.activeChatText = '';
    this.activeChatAtMs = 0;
    this.writingFirestore = false;
    this.queuedForceFirestore = null;
    this.serverClockOffsetMs = null;
    this.remoteSeenLocal.clear();
    this.serverPlayers.clear();
    this.firestorePlayers.clear();
    this.recentWsLeaves.clear();
    this.publicProfileCache.clear();
    this.publicProfileInflight.clear();
    this.firestoreSyncError = null;
    this.serverProbeSettled = false;
    this.serverTransportActive = false;
    this.serverTransportUnavailable = false;
    this.useExternalBackendSync = false;
  }

  private buildPayload(
    user: User,
    snap: LocalPresenceSnapshot,
    nowMs: number
  ): {
    payload: OutgoingPresencePayload;
    encodedVehicle: string;
    safeCityId: string;
    appearanceSig: string;
  } {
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
      snap.displayName || user.displayName || user.email?.split('@')[0] || 'Pemain',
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

    const shirtColor = Math.max(0, Math.min(0xffffff, Math.round(snap.shirtColor || 0x2563eb)));
    const pantsColor = Math.max(0, Math.min(0xffffff, Math.round(snap.pantsColor || 0x1e293b)));
    const skinColor = Math.max(0, Math.min(0xffffff, Math.round(snap.skinColor || 0xfcd34d)));
    const avatarCode =
      typeof snap.avatarCode === 'string' && /^[A-Za-z0-9_-]{16}$/.test(snap.avatarCode)
        ? snap.avatarCode
        : undefined;
    const compactChar = sanitizeCompactCharacterConfig(snap.characterConfig);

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
      shirtColor,
      pantsColor,
      skinColor,
      ...(avatarCode ? { avatarCode } : {}),
      ...(compactChar ? { characterConfig: compactChar } : {}),
      chatText: this.activeChatText,
      chatAtMs: this.activeChatAtMs,
      online: true,
      updatedAtMs: nowMs,
    };

    const appearanceSig = `${displayName}|${avatarCode || ''}|${shirtColor}|${pantsColor}|${skinColor}`;
    return { payload, encodedVehicle, safeCityId, appearanceSig };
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

    const { payload, encodedVehicle, safeCityId, appearanceSig } = this.buildPayload(user, snap, nowMs);
    this.latestOutgoingPayload = payload;

    const prev = this.lastWrittenSnap;
    const stateChanged =
      !prev ||
      prev.worldMode !== snap.worldMode ||
      prev.cityId !== safeCityId ||
      prev.encodedVehicle !== encodedVehicle ||
      prev.isMoving !== snap.isMoving ||
      prev.appearanceSig !== appearanceSig;

    const force = Boolean(options?.force || options?.chatText !== undefined || stateChanged);
    const movedDist = prev ? Math.hypot(payload.x - prev.x, payload.z - prev.z) : 999;
    const verticalMove = prev ? Math.abs(payload.y - prev.y) : 999;
    const yawDiff = prev ? Math.abs(payload.yaw - prev.yaw) : 999;

    // 1. Real-time Shared Server WebSocket publish (65-100ms low-latency updates)
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.wsAuthed) {
      const wsInterval = snap.vehicleType || snap.passengerOfUid ? WS_WRITE_INTERVAL_MS : WS_WALK_WRITE_INTERVAL_MS;
      const wsElapsed = nowMs - this.lastWsWriteMs;
      const shouldSendWs =
        force ||
        (wsElapsed >= wsInterval &&
          (movedDist >= 0.08 || verticalMove >= 0.08 || yawDiff >= 0.035 || wsElapsed >= HEARTBEAT_INTERVAL_MS));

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
            appearanceSig,
          };
        } catch {
          // Handled by WS reconnect / HTTP fallback
        }
      }
    } else if (!this.serverTransportUnavailable) {
      // 2. Shared Server HTTP fallback while WS is disconnected
      if (this.serverTransportActive && force) {
        void this.syncViaHttpOnce(user, payload);
      }
      if (this.serverTransportActive) {
        this.lastWrittenSnap = {
          x: payload.x,
          y: payload.y,
          z: payload.z,
          yaw: payload.yaw,
          worldMode: snap.worldMode,
          cityId: safeCityId,
          encodedVehicle,
          isMoving: snap.isMoving,
          appearanceSig,
        };
      }
    }

    // 3. Cross-origin Firestore bridge (adaptive fast rate when peers are online, low-quota rate when solo)
    if (!this.serverProbeSettled && !this.serverTransportUnavailable) {
      return;
    }

    const fsPrev = this.lastFsWrittenSnap;
    const fsStateChanged =
      !fsPrev ||
      fsPrev.worldMode !== snap.worldMode ||
      fsPrev.cityId !== safeCityId ||
      fsPrev.encodedVehicle !== encodedVehicle ||
      fsPrev.isMoving !== snap.isMoving ||
      fsPrev.appearanceSig !== appearanceSig;
    const fsMovedDist = fsPrev ? Math.hypot(payload.x - fsPrev.x, payload.z - fsPrev.z) : 999;
    const fsVerticalMove = fsPrev ? Math.abs(payload.y - fsPrev.y) : 999;
    const fsYawDiff = fsPrev ? Math.abs(payload.yaw - fsPrev.yaw) : 999;

    const hasVehicle = Boolean(snap.vehicleType || snap.passengerOfUid);
    const hasPeers = this.serverPlayers.size > 0 || this.firestorePlayers.size > 0;
    const fsInterval = this.serverTransportActive
      ? hasPeers
        ? hasVehicle
          ? FIRESTORE_MIRROR_ACTIVE_VEHICLE_MS
          : FIRESTORE_MIRROR_ACTIVE_WALK_MS
        : hasVehicle
          ? FIRESTORE_MIRROR_SOLO_VEHICLE_MS
          : FIRESTORE_MIRROR_SOLO_WALK_MS
      : hasPeers
        ? hasVehicle
          ? FIRESTORE_ACTIVE_VEHICLE_MS
          : FIRESTORE_ACTIVE_WALK_MS
        : hasVehicle
          ? FIRESTORE_SOLO_VEHICLE_MS
          : FIRESTORE_SOLO_WALK_MS;
    const minDist = hasPeers ? 0.2 : 0.8;
    const minVert = hasPeers ? 0.18 : 0.6;
    const minYaw = hasPeers ? 0.08 : 0.25;
    const fsForce = Boolean(options?.force || options?.chatText !== undefined || fsStateChanged);
    const fsElapsed = nowMs - this.lastFsWriteMs;

    if (!fsForce && fsElapsed < fsInterval) return;
    if (
      !fsForce &&
      !fsStateChanged &&
      fsMovedDist < minDist &&
      fsVerticalMove < minVert &&
      fsYawDiff < minYaw &&
      fsElapsed < HEARTBEAT_INTERVAL_MS
    ) {
      return;
    }

    if (this.writingFirestore) {
      if (fsForce) {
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
    const firestoreDoc = {
      uid: payload.uid,
      displayName: payload.displayName,
      level: payload.level,
      personalCityId: payload.personalCityId,
      worldMode: payload.worldMode,
      cityId: payload.cityId,
      x: payload.x,
      y: payload.y,
      z: payload.z,
      yaw: payload.yaw,
      speedKmh: payload.speedKmh,
      vehicleType: payload.vehicleType,
      isMoving: payload.isMoving,
      shirtColor: payload.shirtColor,
      pantsColor: payload.pantsColor,
      skinColor: payload.skinColor,
      chatText: payload.chatText,
      chatAtMs: payload.chatAtMs,
      online: true as const,
      updatedAtMs: payload.updatedAtMs,
      updatedAt: serverTimestamp(),
    };
    const appearanceSig = `${payload.displayName}|${payload.avatarCode || ''}|${payload.shirtColor}|${payload.pantsColor}|${payload.skinColor}`;

    try {
      await setDoc(doc(db, 'onlinePlayers', user.uid), firestoreDoc);
      this.lastFsWriteMs = payload.updatedAtMs;
      this.lastFsWrittenSnap = {
        x: payload.x,
        y: payload.y,
        z: payload.z,
        yaw: payload.yaw,
        worldMode: payload.worldMode,
        cityId: payload.cityId,
        encodedVehicle,
        isMoving: payload.isMoving,
        appearanceSig,
      };
      if (!this.serverTransportActive) {
        this.lastWrittenSnap = { ...this.lastFsWrittenSnap };
      }
      this.firestoreSyncError = null;
      this.emitSyncError();
    } catch (err) {
      if (!this.serverTransportActive) {
        console.warn('[Multiplayer] Firestore presence update failed:', err);
        this.firestoreSyncError = formatSyncError(err, 'write', this.lastServerStatus);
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

  private async postSyncEndpoint(
    url: string,
    token: string,
    statePayload: OutgoingPresencePayload | null,
    isCrossOrigin: boolean
  ): Promise<Response> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };
    if (!isCrossOrigin) {
      headers['X-Firebase-Token'] = token;
    }
    return fetch(url, {
      method: 'POST',
      mode: isCrossOrigin ? 'cors' : 'same-origin',
      headers,
      body: JSON.stringify({ token, state: statePayload }),
    });
  }

  private async syncViaHttpOnce(user: User, statePayload: OutgoingPresencePayload | null): Promise<boolean> {
    if (this.serverTransportUnavailable) return false;
    try {
      let token = await user.getIdToken();
      let isCrossOrigin = this.useExternalBackendSync && Boolean(RAW_BACKEND_BASE);
      let endpoint = isCrossOrigin ? `${RAW_BACKEND_BASE}/api/multiplayer/sync` : '/api/multiplayer/sync';

      let resp = await this.postSyncEndpoint(endpoint, token, statePayload, isCrossOrigin);

      if (resp.status === 401) {
        token = await user.getIdToken(true);
        resp = await this.postSyncEndpoint(endpoint, token, statePayload, isCrossOrigin);
      }

      // If same-origin returns 404/405 (static Firebase Hosting), try external Vercel API if configured
      if ((resp.status === 404 || resp.status === 405) && !isCrossOrigin && RAW_BACKEND_BASE) {
        this.useExternalBackendSync = true;
        isCrossOrigin = true;
        endpoint = `${RAW_BACKEND_BASE}/api/multiplayer/sync`;
        resp = await this.postSyncEndpoint(endpoint, token, statePayload, true);
      }

      if (resp.status === 404 || resp.status === 405 || resp.status === 503) {
        this.lastServerStatus = resp.status;
        this.serverProbeSettled = true;
        this.serverTransportUnavailable = true;
        this.serverTransportActive = false;
        this.emitSyncError();
        return false;
      }

      if (!resp.ok) {
        this.lastServerStatus = resp.status;
        return false;
      }

      this.lastServerStatus = resp.status;

      const data = (await resp.json()) as { ok?: boolean; players?: Record<string, unknown>[] };
      if (!data.ok || !Array.isArray(data.players)) return false;

      this.serverProbeSettled = true;
      this.serverTransportActive = true;
      this.serverTransportUnavailable = false;
      this.firestoreSyncError = null;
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
      this.serverProbeSettled = true;
      this.serverTransportActive = false;
      this.emitSyncError();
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
        const isCrossOrigin = this.useExternalBackendSync && Boolean(RAW_BACKEND_BASE);
        const endpoint = isCrossOrigin ? `${RAW_BACKEND_BASE}/api/multiplayer/offline` : '/api/multiplayer/offline';
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        };
        if (!isCrossOrigin) headers['X-Firebase-Token'] = token;
        void fetch(endpoint, {
          method: 'POST',
          mode: isCrossOrigin ? 'cors' : 'same-origin',
          headers,
          body: JSON.stringify({ token }),
          keepalive: true,
        });
      }
    } catch {
      // Best effort
    }

    if (!this.serverTransportActive || this.lastFsWriteMs > 0) {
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
    this.firestoreSyncError = null;
    this.serverProbeSettled = false;
    this.serverTransportActive = false;
    this.serverTransportUnavailable = false;
    this.useExternalBackendSync = false;

    let disposed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let httpPollTimer: ReturnType<typeof setInterval> | null = null;
    let wsWatchdogTimer: ReturnType<typeof setTimeout> | null = null;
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
              // On initial load, only filter genuinely ancient orphaned docs if clock offset is known or within 1 hour
              if (this.serverClockOffsetMs !== null && serverUpdatedMs > 0) {
                const refMs = serverUpdatedMs - this.serverClockOffsetMs;
                effectiveAgeMs = Math.max(0, now - refMs);
              } else {
                const refMs = serverUpdatedMs > 0 ? serverUpdatedMs : state.updatedAtMs;
                const rawAge = refMs > 0 ? now - refMs : 0;
                effectiveAgeMs = rawAge > 0 && rawAge < 3_600_000 ? rawAge : 0;
              }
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
            this.firestoreSyncError = formatSyncError(err, 'list', this.lastServerStatus);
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
      }, 240);
    };

    const connectWebSocket = async () => {
      if (disposed || this.serverTransportUnavailable || this.useExternalBackendSync) return;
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
            this.serverProbeSettled = true;
            this.serverTransportActive = true;
            this.serverTransportUnavailable = false;
            this.firestoreSyncError = null;
            this.emitSyncError();
            this.serverPlayers.clear();
            for (const raw of msg.players as Record<string, unknown>[]) {
              const parsed = parseRemotePlayerDoc(String(raw.uid || ''), raw);
              if (!parsed || parsed.state.uid === currentUid) continue;
              this.recentWsLeaves.delete(parsed.state.uid);
              this.serverPlayers.set(parsed.state.uid, { state: parsed.state, localSeenMs: now });
            }
            this.emitMergedPlayers();
            if (this.latestOutgoingPayload) {
              ws.send(JSON.stringify({ type: 'presence', state: this.latestOutgoingPayload }));
              if (this.lastFsWriteMs === 0) {
                void this.writeFirestorePresence(user, this.latestOutgoingPayload, this.latestOutgoingPayload.vehicleType);
              }
            }
          } else if (msg.type === 'player_update' && msg.player && typeof msg.player === 'object') {
            const raw = msg.player as Record<string, unknown>;
            const parsed = parseRemotePlayerDoc(String(raw.uid || ''), raw);
            if (parsed && parsed.state.uid !== currentUid) {
              this.recentWsLeaves.delete(parsed.state.uid);
              this.serverPlayers.set(parsed.state.uid, { state: parsed.state, localSeenMs: now });
              this.emitMergedPlayers();
            }
          } else if (msg.type === 'player_leave' && typeof msg.uid === 'string') {
            this.recentWsLeaves.set(msg.uid, now);
            this.firestorePlayers.delete(msg.uid);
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
            if (!this.useExternalBackendSync) {
              reconnectTimer = setTimeout(() => {
                void connectWebSocket();
              }, 3500);
            }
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

    // Always mirror Firestore onlinePlayers so players across ais-dev, ais-pre, and city7-adv.web.app all meet seamlessly
    startFirestoreMirror();

    // Start immediate HTTP sync + WebSocket connection in parallel for low-latency same-origin play
    void this.syncViaHttpOnce(user, this.latestOutgoingPayload).then((ok) => {
      if (disposed) return;
      if (this.latestOutgoingPayload && this.lastFsWriteMs === 0) {
        void this.writeFirestorePresence(user, this.latestOutgoingPayload, this.latestOutgoingPayload.vehicleType);
      }
      if (ok && (!this.ws || !this.wsAuthed)) {
        startHttpFallbackLoop();
      }
    });
    void connectWebSocket();

    // Ensure HTTP polling runs if WebSocket handshake takes >1.4s behind a strict proxy
    wsWatchdogTimer = setTimeout(() => {
      if (!disposed && !this.serverTransportUnavailable && !this.wsAuthed) {
        startHttpFallbackLoop();
      }
    }, 1400);

    // Guarantee Firestore mirror can always write even if server probe stalls or errors
    const probeFallbackTimer = setTimeout(() => {
      if (disposed) return;
      if (!this.serverProbeSettled) {
        this.serverProbeSettled = true;
      }
      if (this.latestOutgoingPayload && this.lastFsWriteMs === 0 && !this.writingFirestore) {
        void this.writeFirestorePresence(user, this.latestOutgoingPayload, this.latestOutgoingPayload.vehicleType);
      }
    }, 2500);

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
      if (wsWatchdogTimer) clearTimeout(wsWatchdogTimer);
      clearTimeout(probeFallbackTimer);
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
      if (this.serverClockOffsetMs !== null && p.updatedAtMs > 0) {
        const refMs = p.updatedAtMs - this.serverClockOffsetMs;
        return now - refMs <= PRESENCE_STALE_MS;
      }
      const rawAge = p.updatedAtMs > 0 ? now - p.updatedAtMs : 0;
      const effectiveAge = rawAge > 0 && rawAge < 3_600_000 ? rawAge : 0;
      return effectiveAge <= PRESENCE_STALE_MS;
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
