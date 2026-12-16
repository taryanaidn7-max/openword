// Vercel Serverless Health Check Endpoint (GET /api/health)
// Reports API availability and whether Full Anti-Cheat AES-256-GCM Vault env vars are active.

import { applyCors, type ApiRequest, type ApiResponse } from './_lib/cors.js';
import { getFirebaseProjectId, isServiceAccountConfigured } from './_lib/firebaseRest.js';
import { isVaultCryptoConfigured } from './_lib/vaultCrypto.js';

export default function handler(req: ApiRequest, res: ApiResponse) {
  if (applyCors(req, res, 'GET, OPTIONS')) return;

  if (req.method !== 'GET') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  const cryptoReady = isVaultCryptoConfigured();
  const adminReady = isServiceAccountConfigured();

  res.status(200).json({
    ok: true,
    service: 'mini-life-city-api',
    version: '2.0.0',
    projectId: getFirebaseProjectId(),
    antiCheatMode: cryptoReady && adminReady ? 'full-encrypted-vault' : 'setup-required',
    vaultReady: cryptoReady && adminReady,
    checks: {
      vaultEncryptionKey: cryptoReady,
      firebaseServiceAccount: adminReady,
    },
    timestamp: new Date().toISOString(),
  });
}
