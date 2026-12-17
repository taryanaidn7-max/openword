// AES-256-GCM Vault Encryption for unified Player Wallet + Personal City Building State.
// Binds the player's Firebase UID as GCM Additional Authenticated Data (AAD) so ciphertext
// cannot be modified by even 1 bit or transplanted across user accounts.

import crypto from 'node:crypto';
import type { CityObjectCategory } from './catalog.js';

export interface VaultCityObject {
  objectId: string;
  category: CityObjectCategory;
  kind: string;
  x: number;
  z: number;
  rotY: number;
  level: number;
  createdAt: string;
  updatedAt: string;
}

export interface VaultPersonalCity {
  cityId: string;
  name: string;
  cityLevel: number;
  buildingCount: number;
  roadCount: number;
  npcCount: number;
  objects: VaultCityObject[];
}

export interface VaultOwnedProperty {
  propertyId: string;
  kind: string;
  purchasedAt: string;
  lastRentRoll?: number;
}

export interface VaultRateLimits {
  lastCourierAt: number;
  lastFishSellAt: number;
  lastDeliveryAt: number;
  lastRentAt: number;
  lastServiceAt?: number;
  lastPropertyRentAt?: number;
  lastTimedMissionAt?: number;
}

export interface EncryptedVaultState {
  uid: string;
  version: number;
  cash: number;
  bankBalance: number;
  level: number;
  xp: number;
  ownedVehicles: string[];
  completedMissions: string[];
  tutorialStepsClaimed: string[];
  tutorialBonusClaimed: boolean;
  ownedProperties?: VaultOwnedProperty[];
  staminaBonusClaimed?: boolean;
  personalCity: VaultPersonalCity;
  rateLimits: VaultRateLimits;
  updatedAt: string;
}

export interface EncryptedVaultEnvelope {
  alg: 'AES-256-GCM';
  kid: 'v1';
  iv: string;
  tag: string;
  data: string;
  version: number;
  updatedAt: string;
}

const KEY_DERIVATION_DOMAIN = 'mini-life-city:vault-aes256-gcm:v1:';
const AAD_PREFIX = 'mini-life-city:uid-aad:v1:';

function deriveVaultKey(): Buffer {
  const raw = (process.env.VAULT_ENCRYPTION_KEY || '').trim();
  if (raw.length < 16) {
    throw new Error('VAULT_ENCRYPTION_KEY is missing or shorter than 16 characters');
  }
  // Deterministically stretch secret into a full 32-byte (256-bit) AES key
  return crypto
    .createHash('sha256')
    .update(KEY_DERIVATION_DOMAIN, 'utf8')
    .update(raw, 'utf8')
    .digest();
}

export function isVaultCryptoConfigured(): boolean {
  return (process.env.VAULT_ENCRYPTION_KEY || '').trim().length >= 16;
}

export function encryptVaultState(uid: string, state: EncryptedVaultState): EncryptedVaultEnvelope {
  const key = deriveVaultKey();
  const iv = crypto.randomBytes(12); // 96-bit recommended nonce for AES-GCM
  const aad = Buffer.from(`${AAD_PREFIX}${uid}`, 'utf8');

  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(aad);

  const plaintext = Buffer.from(JSON.stringify(state), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    alg: 'AES-256-GCM',
    kid: 'v1',
    iv: iv.toString('base64'),
    tag: authTag.toString('base64'),
    data: encrypted.toString('base64'),
    version: state.version,
    updatedAt: state.updatedAt,
  };
}

export function decryptVaultEnvelope(uid: string, envelope: EncryptedVaultEnvelope): EncryptedVaultState {
  if (
    !envelope ||
    envelope.alg !== 'AES-256-GCM' ||
    typeof envelope.iv !== 'string' ||
    typeof envelope.tag !== 'string' ||
    typeof envelope.data !== 'string'
  ) {
    throw new Error('Malformed encrypted vault envelope');
  }

  const key = deriveVaultKey();
  const iv = Buffer.from(envelope.iv, 'base64');
  const authTag = Buffer.from(envelope.tag, 'base64');
  const ciphertext = Buffer.from(envelope.data, 'base64');
  const aad = Buffer.from(`${AAD_PREFIX}${uid}`, 'utf8');

  if (iv.length !== 12 || authTag.length !== 16 || ciphertext.length === 0) {
    throw new Error('Invalid AES-GCM envelope parameters');
  }

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(aad);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  const parsed = JSON.parse(decrypted.toString('utf8')) as EncryptedVaultState;

  if (!parsed || parsed.uid !== uid) {
    throw new Error('Vault UID integrity mismatch');
  }

  return parsed;
}
