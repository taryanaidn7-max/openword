# Firestore Security Specification (Full Anti-Cheat + Encrypted Vault + Real-Time Multiplayer)

## 1. Data Invariants
1. **PII Isolation & Financial Lock (`/users/{userId}`)**:
   - A player's private profile can ONLY be read by the authenticated owner (`request.auth.uid == userId`).
   - On `create`, starter anti-cheat bounds are strictly enforced (`cash <= 200`, `bankBalance <= 500`, `level == 1`, `xp == 0`, `ownedVehicles.size() <= 4`, `completedMissions.size() == 0`).
   - On `update`, financial & ownership fields (`cash`, `bankBalance`, `level`, `xp`, `ownedVehicles`, `completedMissions`) are **client-immutable** and can ONLY be modified by the authoritative Vercel backend via Admin REST.
2. **Server-Only AES-256-GCM Encrypted Vault (`/users/{userId}/vault/{vaultId}`)**:
   - Stores unified player wallet (`cash`, `bankBalance`, `ownedVehicles`, `completedMissions`, `level`, `xp`) AND Personal City building data (`objects`, `buildingCount`, `roadCount`, `npcCount`, `cityLevel`) encrypted with AES-256-GCM + UID AAD.
   - Strictly `allow read, write: if false;` for all browser clients — ONLY the Vercel backend using Service Account Admin credentials can access it.
3. **Personal City Ownership, Access Control & Anti-Cheat Build Lock (`/cities/{cityId}` & `/cities/{cityId}/objects/{objectId}`)**:
   - Visiting players can only read a city if `accessMode == 'public'` OR (`accessMode == 'friends'` and caller UID is in `allowedVisitors`) OR the caller has an `'approved'` visit request (`/visitRequests/{cityId}_{uid}`).
   - Clients can ONLY update social/access fields (`name`, `ownerName`, `accessMode`, `allowedVisitors`, `updatedAt`) on `/cities/{cityId}`.
   - City build metrics (`buildingCount`, `roadCount`, `npcCount`, `cityLevel`) and all `/cities/{cityId}/objects/{objectId}` mutations are strictly server-only (`allow create, update, delete: if false;` for clients) so players cannot forge free buildings!
4. **Temporal & Identity Integrity**:
   - `createdAt` and `updatedAt` must strictly equal `request.time` on creation/update; `createdAt`, `uid`, `ownerId`, and `cityId` are immutable forever.
5. **Owner-Only Character Templates (`/users/{userId}/characterTemplates/{templateId}`)**:
   - Strict owner isolation with parent profile existence check and bounded schema validation.
6. **Real-Time Multiplayer Presence (`/onlinePlayers/{userId}`)**:
   - Each verified user can ONLY write their own presence document (`request.auth.uid == userId`) with bounded coordinates, vehicle strings, and `chatText <= 80` chars.
   - Public discovery reads (`list`) only return currently active players (`resource.data.online == true`).
7. **Searchable Personal City Directory & Confirmed Visit Requests (`/cityDirectory/{cityId}` & `/visitRequests/{requestId}`)**:
   - `/cityDirectory/{cityId}` contains non-PII discovery metadata (`name`, `nameLower`, `ownerName`, `accessMode`, `cityLevel`, `buildingCount`) writable exclusively by the city owner.
   - `/visitRequests/{cityId}_{visitorUid}` uses a deterministic composite ID so visitors can send at most 1 active request per city, and ONLY the city owner (`existing().ownerId == request.auth.uid`) can transition `status` from `'pending'` to `'approved'` or `'rejected'`.

## 2. Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Cross-User PII Read**: User B executes `get('/users/userA')` -> DENIED.
2. **Identity Spoofing on Profile Create**: User B creates `/users/userB` with `{ uid: 'userA', ... }` -> DENIED.
3. **Shadow Ghost Field Injection**: User A updates `/users/userA` adding `{ isAdmin: true }` -> DENIED (`hasOnly` gate).
4. **Direct Client Balance Cheat**: User A updates `/users/userA` setting `{ cash: 9999999 }` or `{ ownedVehicles: ['helicopter'] }` -> DENIED (financial fields locked!).
5. **Starter Profile Money Hack**: User A creates `/users/userA` with `{ cash: 50000 }` -> DENIED (exceeds starter cap `$200`).
6. **Direct Vault Read/Tamper**: User A reads or writes `/users/userA/vault/main` -> DENIED (`allow read, write: if false;`).
7. **Client Forged City Building**: User A creates `/cities/city_userA/objects/obj_free_tower` directly from browser -> DENIED (server-only write!).
8. **Client Forged City Level**: User A updates `/cities/city_userA` setting `{ cityLevel: 99, buildingCount: 500 }` -> DENIED (metrics locked!).
9. **Private City Unauthorized Read**: User B reads `/cities/city_userA` where `accessMode == 'private'` (without approved visit request) -> DENIED.
10. **Unverified Email Write**: User A with `email_verified: false` attempts to create `/cities/city_userA` -> DENIED.
11. **Client Timestamp Forgery**: User A creates `/cities/city_userA` with static timestamp instead of `serverTimestamp()` -> DENIED.
12. **Array Exhaustion Attack**: User A updates `/cities/city_userA` with 60 entries in `allowedVisitors` -> DENIED (`.size() <= 50`).
13. **Transaction History Tampering**: User A attempts to create, update, or delete `/users/userA/transactions/tx_1` -> DENIED.
14. **Cross-User Character Template Theft/Hijack**: User B attempts to read/create/delete `/users/userA/characterTemplates/tpl_001` -> DENIED.
15. **Visitor Self-Approval Exploit**: User B updates `/visitRequests/city_userA_userB` setting `{ status: 'approved' }` -> DENIED (only `ownerId == request.auth.uid` can approve!).
16. **Cross-User Presence Spoofing**: User B writes `/onlinePlayers/userA` -> DENIED (owner-only write!).
