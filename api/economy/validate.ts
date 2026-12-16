// Vercel Serverless Economy Validation Endpoint (POST /api/economy/validate)
// Validates economy & transfer payloads server-side when deployed to Vercel.

interface ApiRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  setHeader: (name: string, value: string) => void;
  json: (body: unknown) => void;
  end: () => void;
}

const VALID_KINDS = new Set([
  'job_reward',
  'mission_reward',
  'purchase',
  'bank_deposit',
  'bank_withdraw',
  'rent_income',
]);

const DEFAULT_FIREBASE_ORIGINS = new Set([
  'https://direct-setting-dggh3.web.app',
  'https://direct-setting-dggh3.firebaseapp.com',
]);

function getAllowedOrigin(reqOrigin: string | undefined): string | null {
  const raw = `${process.env.ALLOWED_ORIGIN || ''},${process.env.APP_URL || ''}`;
  const configured = raw
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (!reqOrigin) return configured[0] || 'https://direct-setting-dggh3.web.app';
  const normalized = reqOrigin.trim().replace(/\/+$/, '');
  if (configured.includes(normalized) || DEFAULT_FIREBASE_ORIGINS.has(normalized)) {
    return reqOrigin;
  }
  if (/^https:\/\/direct-setting-dggh3--[a-z0-9-]+\.web\.app$/i.test(normalized)) {
    return reqOrigin;
  }
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalized)) {
    return reqOrigin;
  }
  return null;
}

export default function handler(req: ApiRequest, res: ApiResponse) {
  const originHeader = Array.isArray(req.headers.origin)
    ? req.headers.origin[0]
    : req.headers.origin;
  const allowed = getAllowedOrigin(originHeader);
  if (allowed) {
    res.setHeader('Access-Control-Allow-Origin', allowed);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Max-Age', '86400');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  const authHeader = Array.isArray(req.headers.authorization)
    ? req.headers.authorization[0]
    : req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ') || authHeader.length < 24) {
    res.status(401).json({ ok: false, error: 'Missing or invalid Bearer authorization token' });
    return;
  }

  let rawBody = req.body;
  if (typeof rawBody === 'string') {
    try {
      rawBody = JSON.parse(rawBody);
    } catch {
      rawBody = null;
    }
  }
  const payload = (rawBody && typeof rawBody === 'object' ? rawBody : null) as Record<string, unknown> | null;
  if (!payload) {
    res.status(400).json({ ok: false, error: 'Invalid JSON request body' });
    return;
  }

  const kind = typeof payload.kind === 'string' ? payload.kind : '';
  const amount = typeof payload.amount === 'number' ? payload.amount : NaN;
  const currentMoney = typeof payload.currentMoney === 'number' ? payload.currentMoney : NaN;
  const currentBank = typeof payload.currentBank === 'number' ? payload.currentBank : NaN;

  if (!VALID_KINDS.has(kind)) {
    res.status(400).json({ ok: false, error: 'Unsupported transaction kind' });
    return;
  }
  if (!Number.isFinite(amount) || amount <= 0 || amount > 5_000_000) {
    res.status(400).json({ ok: false, error: 'Transaction amount out of allowed bounds' });
    return;
  }
  if (!Number.isFinite(currentMoney) || currentMoney < 0 || !Number.isFinite(currentBank) || currentBank < 0) {
    res.status(400).json({ ok: false, error: 'Invalid balance snapshot' });
    return;
  }

  let nextMoney = currentMoney;
  let nextBank = currentBank;

  if (kind === 'bank_deposit') {
    if (amount > currentMoney) {
      res.status(422).json({ ok: false, error: 'Insufficient cash for deposit' });
      return;
    }
    nextMoney = Math.round(currentMoney - amount);
    nextBank = Math.round(currentBank + amount);
  } else if (kind === 'bank_withdraw') {
    if (amount > currentBank) {
      res.status(422).json({ ok: false, error: 'Insufficient bank balance for withdrawal' });
      return;
    }
    nextBank = Math.round(currentBank - amount);
    nextMoney = Math.round(currentMoney + amount);
  } else if (kind === 'purchase') {
    if (amount > currentMoney) {
      res.status(422).json({ ok: false, error: 'Insufficient cash for purchase' });
      return;
    }
    nextMoney = Math.round(currentMoney - amount);
  } else {
    nextMoney = Math.round(currentMoney + amount);
  }

  res.status(200).json({
    ok: true,
    validated: true,
    kind,
    amount: Math.round(amount),
    nextMoney,
    nextBank,
    verifiedAt: new Date().toISOString(),
  });
}
