// Vercel Serverless Encrypted Vault Reader (GET /api/vault/state)
// Cryptographically verifies Firebase ID Token, decrypts AES-256-GCM vault (wallet + personal city),
// and returns the authoritative state only to the authenticated owner.

import { applyCors, getBearerToken, type ApiRequest, type ApiResponse } from '../_lib/cors.js';
import { isServiceAccountConfigured, verifyFirebaseIdToken } from '../_lib/firebaseRest.js';
import { isVaultCryptoConfigured } from '../_lib/vaultCrypto.js';
import { loadOrInitVault, sanitizeVaultForClient } from '../_lib/vaultStore.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (applyCors(req, res, 'GET, OPTIONS')) return;

  if (req.method !== 'GET') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  if (!isVaultCryptoConfigured() || !isServiceAccountConfigured()) {
    res.status(503).json({
      ok: false,
      code: 'VAULT_NOT_CONFIGURED',
      error: 'Encrypted vault backend env vars are not configured yet.',
    });
    return;
  }

  const token = getBearerToken(req);
  if (!token) {
    res.status(401).json({ ok: false, error: 'Missing Bearer Firebase ID token' });
    return;
  }

  let user;
  try {
    user = await verifyFirebaseIdToken(token);
  } catch (err) {
    res.status(401).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Unauthorized Firebase token',
    });
    return;
  }

  try {
    const { vault, migrated } = await loadOrInitVault(user);
    res.status(200).json({
      ok: true,
      encrypted: true,
      migrated,
      vault: sanitizeVaultForClient(vault),
    });
  } catch (err) {
    console.error('[VaultState] Failed to load encrypted vault:', err);
    res.status(500).json({
      ok: false,
      error: 'Failed to decrypt or initialize secure player vault',
    });
  }
}
