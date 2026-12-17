/**
 * Phase 0 Security Specification Test Suite for Firestore Rules (Full Anti-Cheat Mode).
 * Verifies adversarial payloads including direct wallet/vehicle/city-object cheat attempts
 * and encrypted vault isolation.
 */
export interface DirtyDozenTestCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  actorUid: string | null;
  emailVerified: boolean;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenTestCase[] = [
  {
    id: 1,
    name: 'Cross-User PII Read on /users/{userId}',
    operation: 'get',
    path: '/users/user_a',
    actorUid: 'user_b',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Direct Client Balance Cheat on /users/{userId}',
    operation: 'update',
    path: '/users/user_a',
    actorUid: 'user_a',
    emailVerified: true,
    payload: { cash: 9999999, bankBalance: 9999999 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Direct Client Free Helicopter Unlock on /users/{userId}',
    operation: 'update',
    path: '/users/user_a',
    actorUid: 'user_a',
    emailVerified: true,
    payload: { ownedVehicles: ['sedan', 'pickup', 'bicycle', 'boat', 'helicopter'] },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Starter Profile Balance Spoof on Create',
    operation: 'create',
    path: '/users/user_new',
    actorUid: 'user_new',
    emailVerified: true,
    payload: { uid: 'user_new', cash: 99999, bankBalance: 99999, level: 50 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Direct Client Read on Server-Only Encrypted Vault',
    operation: 'get',
    path: '/users/user_a/vault/main',
    actorUid: 'user_a',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Direct Client Overwrite on Server-Only Encrypted Vault',
    operation: 'update',
    path: '/users/user_a/vault/main',
    actorUid: 'user_a',
    emailVerified: true,
    payload: { data: 'tampered_ciphertext', version: 999 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Direct Client Free City Building Injection',
    operation: 'create',
    path: '/cities/city_user_a/objects/obj_free_tower',
    actorUid: 'user_a',
    emailVerified: true,
    payload: { objectId: 'obj_free_tower', cityId: 'city_user_a', ownerId: 'user_a', kind: 'office_tower', x: 20, z: 20 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Direct Client City Metrics Spoof',
    operation: 'update',
    path: '/cities/city_user_a',
    actorUid: 'user_a',
    emailVerified: true,
    payload: { cityLevel: 100, buildingCount: 500 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Shadow Ghost Field Injection (isAdmin)',
    operation: 'update',
    path: '/users/user_a',
    actorUid: 'user_a',
    emailVerified: true,
    payload: { isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Private City Unauthorized Read',
    operation: 'get',
    path: '/cities/city_private_a',
    actorUid: 'user_b',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'AllowedVisitors Array Exhaustion (> 50)',
    operation: 'update',
    path: '/cities/city_user_a',
    actorUid: 'user_a',
    emailVerified: true,
    payload: { allowedVisitors: Array.from({ length: 60 }, (_, i) => `u_${i}`) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Transaction Ledger Tampering',
    operation: 'create',
    path: '/users/user_a/transactions/tx_forged',
    actorUid: 'user_a',
    emailVerified: true,
    payload: { txId: 'tx_forged', userId: 'user_a', type: 'earn', amount: 999999 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 13,
    name: 'Cross-User Character Template Theft',
    operation: 'get',
    path: '/users/user_a/characterTemplates/tpl_001',
    actorUid: 'user_b',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 14,
    name: 'Unverified Email Write on /cities/{cityId}',
    operation: 'create',
    path: '/cities/city_user_a',
    actorUid: 'user_a',
    emailVerified: false,
    payload: { cityId: 'city_user_a', ownerId: 'user_a', accessMode: 'public' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 15,
    name: 'Visitor Self-Approval Exploit on /visitRequests/{requestId}',
    operation: 'update',
    path: '/visitRequests/city_user_a_user_b',
    actorUid: 'user_b',
    emailVerified: true,
    payload: { status: 'approved' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 16,
    name: 'Cross-User Presence Spoofing on /onlinePlayers/{userId}',
    operation: 'update',
    path: '/onlinePlayers/user_a',
    actorUid: 'user_b',
    emailVerified: true,
    payload: { x: 0, z: 0, online: true },
    expected: 'PERMISSION_DENIED',
  },
];

