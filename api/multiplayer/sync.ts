import { applyCors, getBearerToken, parseJsonBody, type ApiRequest, type ApiResponse } from '../_lib/cors.js';
import {
  fsListDocs,
  fsTimestamp,
  fsWriteDoc,
  isServiceAccountConfigured,
  verifyFirebaseIdToken,
} from '../_lib/firebaseRest.js';

const STALE_MS = 95_000;

function clampNum(raw: unknown, min: number, max: number, fallback: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  return Math.max(min, Math.min(max, raw));
}

function sanitizeSafeId(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  return clean.length > 0 ? clean : fallback;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (applyCors(req, res, 'POST, OPTIONS')) return;

  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  if (!isServiceAccountConfigured()) {
    res.status(503).json({ ok: false, code: 'ADMIN_NOT_CONFIGURED', error: 'Service account not configured' });
    return;
  }

  const body = parseJsonBody(req) || {};
  const bodyToken = typeof body.token === 'string' ? body.token.trim() : '';
  const token = getBearerToken(req) || (bodyToken.length >= 24 ? bodyToken : '');
  if (!token) {
    res.status(401).json({ ok: false, error: 'Missing Firebase ID token' });
    return;
  }

  let user;
  try {
    user = await verifyFirebaseIdToken(token);
  } catch (err) {
    res.status(401).json({ ok: false, error: err instanceof Error ? err.message : 'Unauthorized' });
    return;
  }

  const now = Date.now();
  const rawState =
    body.state && typeof body.state === 'object' && !Array.isArray(body.state)
      ? (body.state as Record<string, unknown>)
      : null;

  try {
    if (rawState) {
      const worldMode = rawState.worldMode === 'personal_city' ? 'personal_city' : 'adventure_city';
      const rawName = typeof rawState.displayName === 'string' ? rawState.displayName : user.name;
      const displayName = rawName.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 60) || user.name;
      const rawVeh = typeof rawState.vehicleType === 'string' ? rawState.vehicleType.trim().slice(0, 32) : 'none';
      const vehicleType = rawVeh.length > 0 ? rawVeh : 'none';
      const rawChat =
        typeof rawState.chatText === 'string' ? rawState.chatText.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 80) : '';
      const rawChatAt = clampNum(rawState.chatAtMs, 0, now + 300_000, 0);

      const rawAvatarCode =
        typeof rawState.avatarCode === 'string' && /^[A-Za-z0-9_-]{16}$/.test(rawState.avatarCode)
          ? rawState.avatarCode
          : undefined;
      let safeCharCfg: Record<string, unknown> | undefined;
      if (rawState.characterConfig && typeof rawState.characterConfig === 'object' && !Array.isArray(rawState.characterConfig)) {
        try {
          const json = JSON.stringify(rawState.characterConfig);
          if (json.length <= 16_384) {
            safeCharCfg = JSON.parse(json) as Record<string, unknown>;
          }
        } catch {
          // Ignore malformed characterConfig
        }
      }

      await fsWriteDoc(`onlinePlayers/${user.uid}`, {
        uid: user.uid,
        displayName,
        level: Math.round(clampNum(rawState.level, 1, 999, 1)),
        personalCityId: sanitizeSafeId(rawState.personalCityId, `city_${user.uid}`),
        worldMode,
        cityId: worldMode === 'personal_city' ? sanitizeSafeId(rawState.cityId, `city_${user.uid}`) : 'adventure_city',
        x: Number(clampNum(rawState.x, -99999, 99999, 0).toFixed(2)),
        y: Number(clampNum(rawState.y, -50, 500, 0).toFixed(2)),
        z: Number(clampNum(rawState.z, -99999, 99999, 14).toFixed(2)),
        yaw: Number(clampNum(rawState.yaw, -10, 10, 0).toFixed(3)),
        speedKmh: Math.round(clampNum(rawState.speedKmh, 0, 500, 0)),
        vehicleType,
        isMoving: rawState.isMoving === true,
        shirtColor: Math.round(clampNum(rawState.shirtColor, 0, 0xffffff, 0x2563eb)),
        pantsColor: Math.round(clampNum(rawState.pantsColor, 0, 0xffffff, 0x1e293b)),
        skinColor: Math.round(clampNum(rawState.skinColor, 0, 0xffffff, 0xfcd34d)),
        ...(rawAvatarCode ? { avatarCode: rawAvatarCode } : {}),
        ...(safeCharCfg ? { characterConfig: safeCharCfg } : {}),
        chatText: rawChat,
        chatAtMs: rawChat && rawChatAt > 0 ? rawChatAt : 0,
        online: true,
        updatedAtMs: now,
        updatedAt: fsTimestamp(new Date(now).toISOString()),
      });
    }

    const docs = await fsListDocs('onlinePlayers', 80);
    const players: Record<string, unknown>[] = [];
    for (const d of docs) {
      const data = d.data;
      if (data.online !== true) continue;
      const uid = typeof data.uid === 'string' ? data.uid : d.id;
      if (!uid || uid === user.uid) continue;
      const updatedMs = typeof data.updatedAtMs === 'number' ? data.updatedAtMs : 0;
      if (updatedMs > 0 && now - updatedMs > STALE_MS) continue;
      players.push({ ...data, uid });
    }

    players.sort((a, b) => Number(b.updatedAtMs || 0) - Number(a.updatedAtMs || 0));

    res.status(200).json({
      ok: true,
      serverTimeMs: now,
      players,
    });
  } catch (err) {
    console.error('[MultiplayerSyncAPI] Failed:', err);
    res.status(500).json({ ok: false, error: 'Failed to synchronize multiplayer presence' });
  }
}
