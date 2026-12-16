// Vercel Serverless Economy Validation Endpoint (POST /api/economy/validate)
// Cryptographically verifies Firebase ID Token and validates economy payload bounds.

import { applyCors, getBearerToken, parseJsonBody, type ApiRequest, type ApiResponse } from '../_lib/cors.js';
import { verifyFirebaseIdToken } from '../_lib/firebaseRest.js';

const VALID_KINDS = new Set([
  'job_reward',
  'mission_reward',
  'purchase',
  'bank_deposit',
  'bank_withdraw',
  'rent_income',
]);

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (applyCors(req, res, 'POST, OPTIONS')) return;

  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  const token = getBearerToken(req);
  if (!token) {
    res.status(401).json({ ok: false, error: 'Missing or invalid Bearer authorization token' });
    return;
  }

  let user;
  try {
    user = await verifyFirebaseIdToken(token);
  } catch (err) {
    res.status(401).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Unauthorized Firebase ID token',
    });
    return;
  }

  const payload = parseJsonBody(req);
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
    uid: user.uid,
    kind,
    amount: Math.round(amount),
    nextMoney,
    nextBank,
    verifiedAt: new Date().toISOString(),
  });
}
