import { applyCors, getBearerToken, parseJsonBody, type ApiRequest, type ApiResponse } from '../_lib/cors.js';
import {
  fsTimestamp,
  fsWriteDoc,
  isServiceAccountConfigured,
  verifyFirebaseIdToken,
} from '../_lib/firebaseRest.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (applyCors(req, res, 'POST, OPTIONS')) return;

  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  if (!isServiceAccountConfigured()) {
    res.status(503).json({ ok: false, error: 'Service account not configured' });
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

  try {
    const now = Date.now();
    await fsWriteDoc(
      `onlinePlayers/${user.uid}`,
      {
        online: false,
        chatText: '',
        updatedAtMs: now,
        updatedAt: fsTimestamp(new Date(now).toISOString()),
      },
      { updateMaskFields: ['online', 'chatText', 'updatedAtMs', 'updatedAt'] }
    );
    res.status(200).json({ ok: true });
  } catch {
    res.status(200).json({ ok: true });
  }
}
