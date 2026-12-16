// Shared CORS & request helpers for Vercel Serverless Functions (zero external deps)

export interface ApiRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
}

export interface ApiResponse {
  status: (code: number) => ApiResponse;
  setHeader: (name: string, value: string) => void;
  json: (body: unknown) => void;
  end: () => void;
}

const DEFAULT_FIREBASE_ORIGINS = new Set([
  'https://city7-adv.web.app',
  'https://city7-adv.firebaseapp.com',
]);

export function getAllowedOrigin(reqOrigin: string | undefined): string | null {
  const raw = `${process.env.ALLOWED_ORIGIN || ''},${process.env.APP_URL || ''}`;
  const configured = raw
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (!reqOrigin) return configured[0] || 'https://city7-adv.web.app';
  const normalized = reqOrigin.trim().replace(/\/+$/, '');
  if (configured.includes(normalized) || DEFAULT_FIREBASE_ORIGINS.has(normalized)) {
    return reqOrigin;
  }
  if (/^https:\/\/city7-adv--[a-z0-9-]+\.web\.app$/i.test(normalized)) {
    return reqOrigin;
  }
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalized)) {
    return reqOrigin;
  }
  return null;
}

export function applyCors(req: ApiRequest, res: ApiResponse, methods: string): boolean {
  const originHeader = Array.isArray(req.headers.origin)
    ? req.headers.origin[0]
    : req.headers.origin;
  const allowed = getAllowedOrigin(originHeader);
  if (allowed) {
    res.setHeader('Access-Control-Allow-Origin', allowed);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', methods);
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Max-Age', '86400');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}

export function getBearerToken(req: ApiRequest): string | null {
  const authHeader = Array.isArray(req.headers.authorization)
    ? req.headers.authorization[0]
    : req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token.length >= 24 ? token : null;
}

export function parseJsonBody(req: ApiRequest): Record<string, unknown> | null {
  let raw = req.body;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  return raw as Record<string, unknown>;
}
