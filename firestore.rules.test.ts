/**
 * Phase 0 Security Specification Test Suite for Firestore Rules.
 * Verifies the "Dirty Dozen" adversarial payloads against the Eight Pillars.
 * Run with Firebase Emulator Suite (`@firebase/rules-unit-testing`) when testing locally.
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
    name: 'Identity Spoofing on UserProfile Create',
    operation: 'create',
    path: '/users/user_b',
    actorUid: 'user_b',
    emailVerified: true,
    payload: { uid: 'user_a', displayName: 'Spoofer', email: 'b@example.com' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Shadow Ghost Field Injection (isAdmin)',
    operation: 'update',
    path: '/users/user_a',
    actorUid: 'user_a',
    emailVerified: true,
    payload: { isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Unverified Email Write on /cities/{cityId}',
    operation: 'create',
    path: '/cities/city_user_a',
    actorUid: 'user_a',
    emailVerified: false,
    payload: { cityId: 'city_user_a', ownerId: 'user_a', accessMode: 'public' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Client Timestamp Forgery on PersonalCity Create',
    operation: 'create',
    path: '/cities/city_user_a',
    actorUid: 'user_a',
    emailVerified: true,
    payload: { createdAt: '2020-01-01T00:00:00Z', updatedAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Private City Unauthorized Read',
    operation: 'get',
    path: '/cities/city_private_a',
    actorUid: 'user_b',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Foreign City Object Build Hijack',
    operation: 'create',
    path: '/cities/city_user_a/objects/obj_hijack',
    actorUid: 'user_b',
    emailVerified: true,
    payload: { objectId: 'obj_hijack', cityId: 'city_user_a', ownerId: 'user_b', x: 0, z: 0 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Out-of-Bounds City Object Placement',
    operation: 'create',
    path: '/cities/city_user_a/objects/obj_oob',
    actorUid: 'user_a',
    emailVerified: true,
    payload: { objectId: 'obj_oob', cityId: 'city_user_a', ownerId: 'user_a', x: 9999, z: 9999 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Immutable OwnerId Transfer Attempt',
    operation: 'update',
    path: '/cities/city_user_a',
    actorUid: 'user_a',
    emailVerified: true,
    payload: { ownerId: 'user_b' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'ID Poisoning via Invalid Characters',
    operation: 'create',
    path: '/cities/bad!@#id$%^',
    actorUid: 'user_a',
    emailVerified: true,
    payload: { cityId: 'bad!@#id$%^', ownerId: 'user_a' },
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
    name: 'Append-Only Transaction Tampering',
    operation: 'delete',
    path: '/users/user_a/transactions/tx_001',
    actorUid: 'user_a',
    emailVerified: true,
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
    name: 'Character Template Shadow Field Injection',
    operation: 'create',
    path: '/users/user_a/characterTemplates/tpl_shadow',
    actorUid: 'user_a',
    emailVerified: true,
    payload: {
      templateId: 'tpl_shadow',
      userId: 'user_a',
      name: 'Shadow Hero',
      baseModel: 'base_01',
      personality: 'cheerful',
      emotion: 'happy',
      config: {},
      isFeatured: true,
    },
    expected: 'PERMISSION_DENIED',
  },
];
