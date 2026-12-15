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

function getAllowedOrigin(reqOrigin: string | undefined): string | null {
  const configured = (process.env.ALLOWED_ORIGIN || process.env.APP_URL || '').trim();
  if (!reqOrigin) return configured || null;
  if (configured && reqOrigin === configured) return reqOrigin;
  // Allow localhost development origin explicitly when running local preview
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(reqOrigin)) {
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
