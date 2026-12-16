// Vercel Serverless Health Check Endpoint (GET /api/health)
// Designed for deployment to Vercel alongside Firebase Hosting frontend.

interface ApiRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  setHeader: (name: string, value: string) => void;
  json: (body: unknown) => void;
  end: () => void;
}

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
  // Allow localhost development origin explicitly when running local preview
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
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Max-Age', '86400');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'GET') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  res.status(200).json({
    ok: true,
    service: 'mini-life-city-api',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  });
}
