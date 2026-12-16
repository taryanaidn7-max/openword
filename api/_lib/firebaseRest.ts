// Zero-dependency Firebase Auth ID Token Verifier + Firestore Admin REST Client
// Uses native Node.js `node:crypto` + `fetch` so Vercel deploys in seconds with zero npm packages.

import crypto from 'node:crypto';

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  name: string;
}

interface ServiceAccountCreds {
  project_id: string;
  client_email: string;
  private_key: string;
}

interface CertCache {
  certs: Record<string, string>;
  expiresAt: number;
}

interface TokenCache {
  accessToken: string;
  expiresAt: number;
}

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const VALID_UID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

let certCache: CertCache | null = null;
let saTokenCache: TokenCache | null = null;
let parsedSaCache: ServiceAccountCreds | null = null;

function base64UrlToBuffer(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

function bufferToBase64Url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function getFirebaseProjectId(): string {
  const envId = (process.env.FIREBASE_PROJECT_ID || '').trim();
  if (envId) return envId;
  try {
    const sa = loadServiceAccount();
    if (sa.project_id) return sa.project_id;
  } catch {
    // Fallback below
  }
  return 'city7-adv';
}

export function getFirestoreDatabaseId(): string {
  return (process.env.FIREBASE_DATABASE_ID || '(default)').trim() || '(default)';
}

function loadServiceAccount(): ServiceAccountCreds {
  if (parsedSaCache) return parsedSaCache;
  const rawEnv = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (!rawEnv) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON environment variable is not configured');
  }

  let jsonText = rawEnv;
  if (!rawEnv.startsWith('{')) {
    // Support base64-encoded service account JSON for easy pasting into Vercel Env Vars
    jsonText = Buffer.from(rawEnv, 'base64').toString('utf8');
  }

  const parsed = JSON.parse(jsonText) as Partial<ServiceAccountCreds>;
  if (!parsed.client_email || !parsed.private_key || !parsed.project_id) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is missing project_id, client_email, or private_key');
  }

  parsedSaCache = {
    project_id: parsed.project_id,
    client_email: parsed.client_email,
    private_key: parsed.private_key.replace(/\\n/g, '\n'),
  };
  return parsedSaCache;
}

export function isServiceAccountConfigured(): boolean {
  try {
    loadServiceAccount();
    return true;
  } catch {
    return false;
  }
}

async function fetchGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && certCache && now < certCache.expiresAt) {
    return certCache.certs;
  }

  const res = await fetch(GOOGLE_CERTS_URL);
  if (!res.ok) {
    throw new Error(`Failed to fetch Firebase public certificates (${res.status})`);
  }

  const certs = (await res.json()) as Record<string, string>;
  const cc = res.headers.get('cache-control') || '';
  const match = cc.match(/max-age=(\d+)/i);
  const maxAgeSec = match ? Math.max(60, Math.min(86400, Number(match[1]))) : 3600;

  certCache = {
    certs,
    expiresAt: now + (maxAgeSec - 30) * 1000,
  };
  return certs;
}

/**
 * Cryptographically verifies a Firebase Auth ID Token (RS256) against Google's official X.509 certs.
 */
export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseUser> {
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid JWT format');
  }

  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(base64UrlToBuffer(headerB64).toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  const payload = JSON.parse(base64UrlToBuffer(payloadB64).toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
  };

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported Firebase token signing algorithm');
  }

  const projectId = getFirebaseProjectId();
  const nowSec = Math.floor(Date.now() / 1000);

  if (payload.aud !== projectId) {
    throw new Error('Token audience does not match Firebase project');
  }
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('Token issuer mismatch');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Firebase ID token expired');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Firebase ID token issued in the future');
  }
  if (typeof payload.sub !== 'string' || !VALID_UID_REGEX.test(payload.sub)) {
    throw new Error('Invalid Firebase UID');
  }
  if (payload.email_verified !== true) {
    throw new Error('Verified email required');
  }

  let certs = await fetchGooglePublicCerts(false);
  let pem = certs[header.kid];
  if (!pem) {
    certs = await fetchGooglePublicCerts(true);
    pem = certs[header.kid];
  }
  if (!pem) {
    throw new Error('Unknown Firebase signing key ID');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();

  const signature = base64UrlToBuffer(sigB64);
  if (!verifier.verify(pem, signature)) {
    throw new Error('Firebase ID token signature verification failed');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email.slice(0, 160) : `${payload.sub}@player.local`,
    emailVerified: true,
    name: typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim().slice(0, 60) : 'Warga Kota',
  };
}

/**
 * Mints a short-lived Google OAuth2 access token using the Vercel-configured Service Account.
 */
async function getAdminAccessToken(): Promise<string> {
  const now = Date.now();
  if (saTokenCache && now < saTokenCache.expiresAt) {
    return saTokenCache.accessToken;
  }

  const sa = loadServiceAccount();
  const iat = Math.floor(now / 1000);
  const exp = iat + 3600;

  const headerB64 = bufferToBase64Url(Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' }), 'utf8'));
  const claimB64 = bufferToBase64Url(
    Buffer.from(
      JSON.stringify({
        iss: sa.client_email,
        scope: 'https://www.googleapis.com/auth/datastore',
        aud: OAUTH_TOKEN_URL,
        iat,
        exp,
      }),
      'utf8'
    )
  );

  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${headerB64}.${claimB64}`);
  signer.end();
  const sigB64 = bufferToBase64Url(signer.sign(sa.private_key));
  const assertion = `${headerB64}.${claimB64}.${sigB64}`;

  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion,
  });

  const res = await fetch(OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Service account OAuth exchange failed (${res.status}): ${errText.slice(0, 180)}`);
  }

  const tokenData = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!tokenData.access_token) {
    throw new Error('Missing access_token in Google OAuth response');
  }

  saTokenCache = {
    accessToken: tokenData.access_token,
    expiresAt: now + Math.max(300, (tokenData.expires_in || 3600) - 300) * 1000,
  };
  return saTokenCache.accessToken;
}

// -----------------------------------------------------------------------------
// Firestore REST Value Encoding / Decoding
// -----------------------------------------------------------------------------

type FsValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { timestampValue: string }
  | { stringValue: string }
  | { arrayValue: { values?: FsValue[] } }
  | { mapValue: { fields?: Record<string, FsValue> } };

const ISO_TIMESTAMP_MARKER = '__fsTimestamp__';

export function fsTimestamp(iso = new Date().toISOString()): Record<string, string> {
  return { [ISO_TIMESTAMP_MARKER]: iso };
}

function encodeFsValue(value: unknown): FsValue {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return { integerValue: '0' };
    if (Number.isInteger(value)) return { integerValue: String(value) };
    return { doubleValue: value };
  }
  if (typeof value === 'string') return { stringValue: value };
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map((v) => encodeFsValue(v)) } };
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if (typeof obj[ISO_TIMESTAMP_MARKER] === 'string') {
      return { timestampValue: obj[ISO_TIMESTAMP_MARKER] as string };
    }
    const fields: Record<string, FsValue> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v !== undefined) {
        fields[k] = encodeFsValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(value) };
}

function decodeFsValue(val: FsValue | undefined): unknown {
  if (!val) return undefined;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return val.doubleValue;
  if ('timestampValue' in val) return val.timestampValue;
  if ('stringValue' in val) return val.stringValue;
  if ('arrayValue' in val) {
    return (val.arrayValue.values || []).map((item) => decodeFsValue(item));
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    const fields = val.mapValue.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFsValue(v);
    }
    return out;
  }
  return undefined;
}

function decodeFsDoc(doc: {
  name?: string;
  fields?: Record<string, FsValue>;
  updateTime?: string;
}): { data: Record<string, unknown>; updateTime?: string } {
  const data: Record<string, unknown> = {};
  const fields = doc.fields || {};
  for (const [k, v] of Object.entries(fields)) {
    data[k] = decodeFsValue(v);
  }
  return { data, updateTime: doc.updateTime };
}

function firestoreDocUrl(docPath: string): string {
  const projectId = getFirebaseProjectId();
  const dbId = encodeURIComponent(getFirestoreDatabaseId());
  const cleanPath = docPath.replace(/^\/+/, '');
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${dbId}/documents/${cleanPath}`;
}

export async function fsGetDoc(docPath: string): Promise<{
  exists: boolean;
  data: Record<string, unknown> | null;
  updateTime?: string;
}> {
  const token = await getAdminAccessToken();
  const res = await fetch(firestoreDocUrl(docPath), {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 404) {
    return { exists: false, data: null };
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Firestore GET ${docPath} failed (${res.status}): ${errText.slice(0, 180)}`);
  }
  const raw = (await res.json()) as { fields?: Record<string, FsValue>; updateTime?: string };
  const decoded = decodeFsDoc(raw);
  return { exists: true, data: decoded.data, updateTime: decoded.updateTime };
}

export async function fsWriteDoc(
  docPath: string,
  payload: Record<string, unknown>,
  options?: {
    updateMaskFields?: string[];
    preconditionUpdateTime?: string;
    preconditionExists?: boolean;
  }
): Promise<{ updateTime?: string }> {
  const token = await getAdminAccessToken();
  const url = new URL(firestoreDocUrl(docPath));
  if (options?.updateMaskFields && options.updateMaskFields.length > 0) {
    for (const field of options.updateMaskFields) {
      url.searchParams.append('updateMask.fieldPaths', field);
    }
  }
  if (options?.preconditionUpdateTime) {
    url.searchParams.set('currentDocument.updateTime', options.preconditionUpdateTime);
  } else if (typeof options?.preconditionExists === 'boolean') {
    url.searchParams.set('currentDocument.exists', String(options.preconditionExists));
  }

  const fields: Record<string, FsValue> = {};
  for (const [k, v] of Object.entries(payload)) {
    if (v !== undefined) {
      fields[k] = encodeFsValue(v);
    }
  }

  const res = await fetch(url.toString(), {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields }),
  });

  if (res.status === 412 || res.status === 409) {
    throw new Error('VAULT_CONFLICT');
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Firestore PATCH ${docPath} failed (${res.status}): ${errText.slice(0, 200)}`);
  }
  const raw = (await res.json()) as { updateTime?: string };
  return { updateTime: raw.updateTime };
}

export async function fsDeleteDoc(docPath: string): Promise<void> {
  const token = await getAdminAccessToken();
  const res = await fetch(firestoreDocUrl(docPath), {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 404) return;
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Firestore DELETE ${docPath} failed (${res.status}): ${errText.slice(0, 180)}`);
  }
}

export async function fsListDocs(
  collectionPath: string,
  pageSize = 250
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const token = await getAdminAccessToken();
  const url = new URL(firestoreDocUrl(collectionPath));
  url.searchParams.set('pageSize', String(Math.min(300, Math.max(1, pageSize))));

  const res = await fetch(url.toString(), {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 404) return [];
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Firestore LIST ${collectionPath} failed (${res.status}): ${errText.slice(0, 180)}`);
  }
  const raw = (await res.json()) as {
    documents?: Array<{ name?: string; fields?: Record<string, FsValue> }>;
  };
  return (raw.documents || []).map((doc) => {
    const id = (doc.name || '').split('/').pop() || '';
    return { id, data: decodeFsDoc(doc).data };
  });
}
