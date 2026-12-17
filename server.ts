import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Read Firebase project ID from firebase-applet-config.json (never hardcoded)
let FIREBASE_PROJECT_ID = 'city7-adv';
try {
  const cfgRaw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
  const parsed = JSON.parse(cfgRaw) as { projectId?: string };
  if (typeof parsed.projectId === 'string' && parsed.projectId.trim()) {
    FIREBASE_PROJECT_ID = parsed.projectId.trim();
  }
} catch {
  // Fall back to default project ID if config file is missing
}

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const PLAYER_STALE_MS = 45_000;
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

interface VerifiedFirebaseUser {
  uid: string;
  name: string;
  email: string;
}

interface ServerPlayerRecord {
  uid: string;
  displayName: string;
  level: number;
  personalCityId: string;
  worldMode: 'adventure_city' | 'personal_city';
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
  characterConfig?: Record<string, unknown>;
  chatText: string;
  chatAtMs: number;
  online: true;
  updatedAtMs: number;
}

interface AuthenticatedSocket {
  ws: WebSocket;
  uid: string;
  name: string;
}

let cachedCerts: Record<string, string> = {};
let cachedCertsExpireAt = 0;

async function fetchGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < cachedCertsExpireAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(GOOGLE_CERTS_URL);
  if (!resp.ok) {
    throw new Error(`Failed to fetch Firebase public certs (${resp.status})`);
  }
  const cc = resp.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cc);
  const maxAgeSec = maxAgeMatch ? Math.max(60, Math.min(21600, Number(maxAgeMatch[1]))) : 3600;
  cachedCerts = (await resp.json()) as Record<string, string>;
  cachedCertsExpireAt = now + maxAgeSec * 1000;
  return cachedCerts;
}

function base64UrlToBuffer(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64');
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseUser | null> {
  if (typeof idToken !== 'string' || idToken.length < 40 || idToken.length > 8192) {
    return null;
  }
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;

  try {
    const header = JSON.parse(base64UrlToBuffer(parts[0]).toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(base64UrlToBuffer(parts[1]).toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      name?: string;
      email?: string;
    };

    if (header.alg !== 'RS256' || typeof header.kid !== 'string') return null;
    if (payload.aud !== FIREBASE_PROJECT_ID) return null;
    if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return null;
    if (typeof payload.sub !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(payload.sub)) return null;

    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 120) {
      return null;
    }

    let certs = await fetchGooglePublicCerts();
    let pem = certs[header.kid];
    if (!pem) {
      cachedCertsExpireAt = 0;
      certs = await fetchGooglePublicCerts();
      pem = certs[header.kid];
    }
    if (!pem) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const signature = base64UrlToBuffer(parts[2]);
    if (!verifier.verify(pem, signature)) {
      return null;
    }

    const email = typeof payload.email === 'string' ? payload.email : '';
    const fallbackName = email ? email.split('@')[0] : 'Pemain';
    const rawName = typeof payload.name === 'string' && payload.name.trim() ? payload.name : fallbackName;
    return {
      uid: payload.sub,
      name: rawName.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 60) || 'Pemain',
      email,
    };
  } catch {
    return null;
  }
}

function clampNum(raw: unknown, min: number, max: number, fallback: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  return Math.max(min, Math.min(max, raw));
}

function sanitizeSafeId(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  return clean.length > 0 ? clean : fallback;
}

function sanitizePlayerPayload(
  authUser: VerifiedFirebaseUser,
  raw: Record<string, unknown>
): ServerPlayerRecord {
  const now = Date.now();
  const worldMode = raw.worldMode === 'personal_city' ? 'personal_city' : 'adventure_city';
  const rawName = typeof raw.displayName === 'string' ? raw.displayName : authUser.name;
  const displayName = rawName.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 60) || authUser.name;
  const rawVeh = typeof raw.vehicleType === 'string' ? raw.vehicleType.trim().slice(0, 32) : 'none';
  const vehicleType = rawVeh.length > 0 ? rawVeh : 'none';
  const rawChat = typeof raw.chatText === 'string' ? raw.chatText.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 80) : '';
  const rawChatAt = clampNum(raw.chatAtMs, 0, now + 300_000, 0);
  const existing = onlinePlayers.get(authUser.uid);

  let chatText = rawChat;
  let chatAtMs = 0;
  if (rawChat) {
    if (existing && existing.chatText === rawChat && existing.chatAtMs > 0) {
      chatAtMs = existing.chatAtMs;
    } else {
      chatAtMs = rawChatAt > 0 ? now : 0;
    }
    if (chatAtMs > 0 && now - chatAtMs > 9_500) {
      chatText = '';
      chatAtMs = 0;
    }
  }

  const rawAvatarCode =
    typeof raw.avatarCode === 'string' && /^[A-Za-z0-9_-]{16}$/.test(raw.avatarCode)
      ? raw.avatarCode
      : undefined;
  let safeCharCfg: Record<string, unknown> | undefined;
  if (raw.characterConfig && typeof raw.characterConfig === 'object' && !Array.isArray(raw.characterConfig)) {
    try {
      const json = JSON.stringify(raw.characterConfig);
      if (json.length <= 16_384) {
        safeCharCfg = JSON.parse(json) as Record<string, unknown>;
      }
    } catch {
      // Ignore malformed character config
    }
  }

  return {
    uid: authUser.uid,
    displayName,
    level: Math.round(clampNum(raw.level, 1, 999, 1)),
    personalCityId: sanitizeSafeId(raw.personalCityId, `city_${authUser.uid}`),
    worldMode,
    cityId: worldMode === 'personal_city' ? sanitizeSafeId(raw.cityId, `city_${authUser.uid}`) : 'adventure_city',
    x: Number(clampNum(raw.x, -99999, 99999, 0).toFixed(2)),
    y: Number(clampNum(raw.y, -50, 500, 0).toFixed(2)),
    z: Number(clampNum(raw.z, -99999, 99999, 14).toFixed(2)),
    yaw: Number(clampNum(raw.yaw, -10, 10, 0).toFixed(3)),
    speedKmh: Math.round(clampNum(raw.speedKmh, 0, 500, 0)),
    vehicleType,
    isMoving: raw.isMoving === true,
    shirtColor: Math.round(clampNum(raw.shirtColor, 0, 0xffffff, 0x2563eb)),
    pantsColor: Math.round(clampNum(raw.pantsColor, 0, 0xffffff, 0x1e293b)),
    skinColor: Math.round(clampNum(raw.skinColor, 0, 0xffffff, 0xfcd34d)),
    ...(rawAvatarCode ? { avatarCode: rawAvatarCode } : {}),
    ...(safeCharCfg ? { characterConfig: safeCharCfg } : {}),
    chatText,
    chatAtMs,
    online: true,
    updatedAtMs: now,
  };
}

// Authoritative shared server state
const onlinePlayers = new Map<string, ServerPlayerRecord>();
const socketsByUid = new Map<string, Set<AuthenticatedSocket>>();
const disconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();

function pruneStalePlayers(): string[] {
  const now = Date.now();
  const removed: string[] = [];
  for (const [uid, rec] of onlinePlayers.entries()) {
    if (now - rec.updatedAtMs > PLAYER_STALE_MS) {
      onlinePlayers.delete(uid);
      removed.push(uid);
    }
  }
  return removed;
}

function getOtherPlayers(excludeUid: string): ServerPlayerRecord[] {
  pruneStalePlayers();
  const list: ServerPlayerRecord[] = [];
  for (const [uid, rec] of onlinePlayers.entries()) {
    if (uid !== excludeUid) list.push(rec);
  }
  list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  return list;
}

function broadcastMessage(payload: Record<string, unknown>, excludeUid?: string) {
  const encoded = JSON.stringify(payload);
  for (const [uid, sockSet] of socketsByUid.entries()) {
    if (excludeUid && uid === excludeUid) continue;
    for (const sock of sockSet) {
      if (sock.ws.readyState === WebSocket.OPEN) {
        sock.ws.send(encoded);
      }
    }
  }
}

function removePlayerNow(uid: string) {
  const timer = disconnectTimers.get(uid);
  if (timer) {
    clearTimeout(timer);
    disconnectTimers.delete(uid);
  }
  if (onlinePlayers.delete(uid)) {
    broadcastMessage({ type: 'player_leave', uid }, uid);
  }
}

function upsertPlayerAndBroadcast(record: ServerPlayerRecord) {
  const timer = disconnectTimers.get(record.uid);
  if (timer) {
    clearTimeout(timer);
    disconnectTimers.delete(record.uid);
  }
  onlinePlayers.set(record.uid, record);
  broadcastMessage({ type: 'player_update', player: record }, record.uid);
}

setInterval(() => {
  const removed = pruneStalePlayers();
  for (const uid of removed) {
    broadcastMessage({ type: 'player_leave', uid });
  }
}, 10_000);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    pruneStalePlayers();
    res.json({
      ok: true,
      onlineCount: onlinePlayers.size,
      serverTimeMs: Date.now(),
    });
  });

  const extractRequestToken = (req: Request): string => {
    const body = (req.body || {}) as { token?: unknown };
    if (typeof body.token === 'string' && body.token.trim().length >= 24) {
      return body.token.trim();
    }
    const headerToken = req.headers['x-firebase-token'];
    if (typeof headerToken === 'string' && headerToken.trim().length >= 24) {
      return headerToken.trim();
    }
    const authHeader = req.headers.authorization || '';
    return authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  };

  // HTTP fallback & snapshot sync endpoint (shares exact same state with WebSocket clients)
  app.post('/api/multiplayer/sync', async (req: Request, res: Response) => {
    const token = extractRequestToken(req);
    const user = await verifyFirebaseIdToken(token);
    if (!user) {
      res.status(401).json({ ok: false, error: 'Unauthorized' });
      return;
    }

    const body = (req.body || {}) as { state?: Record<string, unknown> };
    if (body.state && typeof body.state === 'object') {
      const rec = sanitizePlayerPayload(user, body.state);
      upsertPlayerAndBroadcast(rec);
    }

    res.json({
      ok: true,
      serverTimeMs: Date.now(),
      players: getOtherPlayers(user.uid),
    });
  });

  app.post('/api/multiplayer/offline', async (req: Request, res: Response) => {
    const token = extractRequestToken(req);
    const user = await verifyFirebaseIdToken(token);
    if (!user) {
      res.status(401).json({ ok: false, error: 'Unauthorized' });
      return;
    }
    removePlayerNow(user.uid);
    res.json({ ok: true });
  });

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { index: false }));
    app.use((req: Request, res: Response, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/ws/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws/multiplayer' });

  wss.on('connection', (ws) => {
    let authed: AuthenticatedSocket | null = null;
    let verifiedUser: VerifiedFirebaseUser | null = null;

    const authTimeout = setTimeout(() => {
      if (!authed && ws.readyState === WebSocket.OPEN) {
        ws.close(4001, 'Auth timeout');
      }
    }, 10_000);

    ws.on('message', async (rawBuf) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(rawBuf)) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === 'auth') {
        const token = typeof msg.token === 'string' ? msg.token : '';
        const user = await verifyFirebaseIdToken(token);
        if (!user) {
          ws.send(JSON.stringify({ type: 'auth_error', error: 'Invalid token' }));
          ws.close(4003, 'Invalid token');
          return;
        }
        clearTimeout(authTimeout);
        verifiedUser = user;
        authed = { ws, uid: user.uid, name: user.name };
        let set = socketsByUid.get(user.uid);
        if (!set) {
          set = new Set<AuthenticatedSocket>();
          socketsByUid.set(user.uid, set);
        }
        set.add(authed);

        const pendingTimer = disconnectTimers.get(user.uid);
        if (pendingTimer) {
          clearTimeout(pendingTimer);
          disconnectTimers.delete(user.uid);
        }

        if (msg.state && typeof msg.state === 'object') {
          const rec = sanitizePlayerPayload(user, msg.state as Record<string, unknown>);
          upsertPlayerAndBroadcast(rec);
        }

        ws.send(
          JSON.stringify({
            type: 'snapshot',
            serverTimeMs: Date.now(),
            players: getOtherPlayers(user.uid),
          })
        );
        return;
      }

      if (!authed || !verifiedUser) return;

      if (msg.type === 'presence' && msg.state && typeof msg.state === 'object') {
        const rec = sanitizePlayerPayload(verifiedUser, msg.state as Record<string, unknown>);
        upsertPlayerAndBroadcast(rec);
      } else if (msg.type === 'offline') {
        removePlayerNow(verifiedUser.uid);
      } else if (msg.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong', serverTimeMs: Date.now() }));
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      if (!authed) return;
      const set = socketsByUid.get(authed.uid);
      if (set) {
        set.delete(authed);
        if (set.size === 0) {
          socketsByUid.delete(authed.uid);
          const uidToRemove = authed.uid;
          const timer = setTimeout(() => {
            if (!socketsByUid.has(uidToRemove)) {
              removePlayerNow(uidToRemove);
            }
          }, 4_500);
          disconnectTimers.set(uidToRemove, timer);
        }
      }
    });
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`[City7 Server] Listening on http://0.0.0.0:${PORT} (mode=${IS_PROD ? 'prod' : 'dev'}, ws=/ws/multiplayer)`);
  });
}

void startServer();
