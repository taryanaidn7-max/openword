# Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **PII Isolation (`/users/{userId}`)**: A player's private profile (including `email`, `cash`, `bankBalance`, `inventory`) can ONLY be read or written by the authenticated verified owner (`request.auth.uid == userId`).
2. **Identity Integrity**: Every document with `uid`, `userId`, or `ownerId` must strictly match `request.auth.uid` on creation and remain immutable on update.
3. **Personal City Ownership & Access Control (`/cities/{cityId}`)**:
   - Only the city owner can update or delete their city metadata or build objects inside `/cities/{cityId}/objects/{objectId}`.
   - Visiting players can only read a city if `accessMode == 'public'` OR (`accessMode == 'friends'` and caller UID is in `allowedVisitors`).
   - `private` cities are strictly invisible to non-owners on both `get` and `list`.
4. **Master Gate Relational Sync (`/cities/{cityId}/objects/{objectId}`)**:
   - Every object placed in a city requires the parent `/cities/{cityId}` document to exist and belong to `request.auth.uid`.
   - Object coordinates (`x`, `z`) must remain inside the city's buildable valley bounds (`-120..120`).
5. **Temporal Integrity**: `createdAt` and `updatedAt` must strictly equal `request.time` on creation/update; `createdAt` is immutable forever.
6. **Append-Only Ledger (`/users/{userId}/transactions/{txId}`)**: Transactions can only be created by the owner and cannot be altered or erased.
7. **Owner-Only Character Templates (`/users/{userId}/characterTemplates/{templateId}`)**:
   - Each saved character template belongs strictly to its authenticated, verified owner (`userId == request.auth.uid`) and requires the parent `/users/{userId}` document to exist.
   - Non-owners cannot read, list, create, update, or delete another user's templates.
   - `templateId`, `userId`, and `createdAt` are immutable after creation; `name` is bounded to 1–64 chars and `config` must be a valid map.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Cross-User PII Read**: User B executes `get('/users/userA')` -> DENIED.
2. **Identity Spoofing on Profile Create**: User B creates `/users/userB` with `{ uid: 'userA', ... }` -> DENIED.
3. **Shadow Ghost Field Injection**: User A updates `/users/userA` adding `{ isAdmin: true }` -> DENIED (`hasOnly` gate).
4. **Unverified Email Write**: User A with `email_verified: false` attempts to create `/cities/city_userA` -> DENIED.
5. **Client Timestamp Forgery**: User A creates `/cities/city_userA` with `createdAt: '2020-01-01T00:00:00Z'` instead of `serverTimestamp()` -> DENIED.
6. **Private City Unauthorized Read**: User B reads `/cities/city_userA` where `accessMode == 'private'` -> DENIED.
7. **Foreign City Build Hijack**: User B creates `/cities/city_userA/objects/obj_hijack` -> DENIED (Master Gate `ownerId` mismatch).
8. **Out-of-Bounds City Object**: User A creates `/cities/city_userA/objects/obj_oob` with `{ x: 9999, z: 9999 }` -> DENIED.
9. **Immutable Owner Transfer Attempt**: User A updates `/cities/city_userA` attempting to change `ownerId` or `createdAt` -> DENIED.
10. **ID Poisoning Attack**: User A attempts to write `/cities/<200-char-junk-id!@#>` -> DENIED (`isValidId`).
11. **Array Exhaustion Attack**: User A updates `/cities/city_userA` with 60 entries in `allowedVisitors` -> DENIED (`.size() <= 50`).
12. **Transaction History Tampering**: User A attempts to update or delete `/users/userA/transactions/tx_1` -> DENIED.
13. **Cross-User Character Template Theft/Hijack**: User B attempts to read/create/delete `/users/userA/characterTemplates/tpl_1` -> DENIED.
14. **Template Shadow Field / Oversized Name Injection**: User A writes `/users/userA/characterTemplates/tpl_1` with `{ isFeatured: true }` or 200-char name -> DENIED.
