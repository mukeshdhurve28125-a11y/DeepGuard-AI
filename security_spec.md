# DeepGuard AI — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **User Profile Isolation & Role Integrity (`/users/{userId}`)**:
   - Every profile document ID must match `request.auth.uid` and `data.uid`.
   - PII (`email`) is strictly private to the owner (`request.auth.uid == userId`) or a verified admin.
   - Users creating their own profile must set `role == 'analyst'` and cannot self-assign `'admin'`, nor mutate `role`, `uid`, or `createdAt` later.
2. **Analysis Ownership & State Integrity (`/analyses/{analysisId}`)**:
   - An analysis document can only be created by a verified signed-in user with `data.userId == request.auth.uid`.
   - `createdAt` and `updatedAt` must equal `request.time` on creation; `userId`, `id`, and `createdAt` are immutable on update.
   - Once `status == 'archived'`, the document reaches terminal lock and cannot be mutated by non-admins.
   - `list` queries are strictly constrained by `resource.data.userId == request.auth.uid || isAdmin()`.
3. **Report Relational Consistency (`/reports/{reportId}`)**:
   - A report cannot exist without a valid parent document in `/analyses/{analysisId}` owned by the same user (`exists()` + `get()` verification on create).
   - `userId`, `analysisId`, and `createdAt` are immutable.
4. **Settings Ownership & Bounds (`/settings/{settingId}`)**:
   - Settings documents are scoped to `ownerId == request.auth.uid` (or `isAdmin()`).
   - `maxUploadMb` is strictly bounded (`>= 1 && <= 500`), endpoint URLs bounded to `<= 512` chars, and model names bounded to `<= 120` chars.
5. **No Unauthenticated Writes or Unverified Emails**:
   - Every create/update requires `request.auth != null && request.auth.token.email_verified == true`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Identity Spoofing on Analysis Create**: `{ id: "DG-1", userId: "victim-uid", ... }` by attacker UID -> `PERMISSION_DENIED`.
2. **Privilege Escalation on User Create**: `/users/attackerUid` with `{ role: "admin", ... }` -> `PERMISSION_DENIED`.
3. **Self-Role Upgrade on User Update**: Updating `/users/attackerUid` changing `role` from `"analyst"` to `"admin"` -> `PERMISSION_DENIED`.
4. **Ghost Field / Shadow Write**: `/analyses/DG-2` containing extra `"isVerifiedByAdmin": true` -> `PERMISSION_DENIED` (`hasOnly` rejection).
5. **Unverified Email Spoof**: Signed-in token with `email: "mukeshdhurve28125@gmail.com"` and `email_verified: false` -> `PERMISSION_DENIED`.
6. **PII Blanket Read**: Attacker reads `get(/users/victimUid)` or `list(/users)` -> `PERMISSION_DENIED`.
7. **Query Trust Bypass**: Attacker runs `list(/analyses)` without `where("userId", "==", attackerUid)` -> `PERMISSION_DENIED`.
8. **Orphaned Report Write**: Creating `/reports/REP-1` referencing non-existent `analysisId: "DOES_NOT_EXIST"` -> `PERMISSION_DENIED`.
9. **Cross-Owner Report Hijack**: Creating `/reports/REP-2` referencing `analysisId` owned by `victimUid` -> `PERMISSION_DENIED`.
10. **ID Poisoning / Resource Exhaustion**: Writing `/analyses/${"a".repeat(512)}` or invalid characters `../admin` -> `PERMISSION_DENIED` (`isValidId`).
11. **Timestamp Forgery**: Creating `/analyses/DG-3` with client-backdated `createdAt: "2020-01-01T00:00:00Z"` instead of server `request.time` -> `PERMISSION_DENIED`.
12. **Terminal Lock Bypass**: Updating an analysis after `status` became `"archived"` -> `PERMISSION_DENIED`.
