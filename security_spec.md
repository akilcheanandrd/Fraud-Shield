# FraudShield Firestore Security Spec (Phase 0)

## Data Invariants
1. Default-deny catch-all at `/databases/{database}/documents/{document=**}`.
2. All document IDs (`userId`, `scenarioId`, `decisionId`, `adminId`) must match `^[a-zA-Z0-9_\-]+$` and be `<= 128` chars.
3. No PII (`email`) is stored in `/users/{userId}`; PII lives exclusively in `/users/{userId}/private/profile`, readable only by owner or verified admin.
4. All writes require `request.auth != null && request.auth.token.email_verified == true`.
5. `ownerId` must equal `request.auth.uid` on create and remain immutable on update.
6. Timestamps (`createdAt`, `updatedAt`) must equal `request.time`.
7. Self-assigned admin roles are forbidden: `UserPrivateProfile.role` only permits `'analyst'` during client creation; admin status comes solely from `/admins/{uid}` or the verified bootstrapped admin email (`akilcheanand.rd.2025.csd@rajalakshmi.edu.in`).
8. All `list` operations explicitly enforce `resource.data.ownerId == request.auth.uid` (no blanket `list`).
9. Sub-collection writes (`scenarios`, `decisions`) verify parent `/users/{userId}` ownership.
10. Decisions are immutable audit snapshots after creation (no client updates allowed except admin).

## The Dirty Dozen Adversarial Payloads
1. **Unauthenticated Write**: Create `/users/u1` with `request.auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: Write as `akilcheanand.rd.2025.csd@rajalakshmi.edu.in` with `email_verified: false` -> `PERMISSION_DENIED`.
3. **Shadow Field Injection**: Create `/users/u1` containing extra key `isAdmin: true` -> `PERMISSION_DENIED`.
4. **Role Escalation**: Create `/users/u1/private/profile` with `role: "admin"` -> `PERMISSION_DENIED`.
5. **Cross-User PII Read**: Authenticated user `u2` attempts `get` on `/users/u1/private/profile` -> `PERMISSION_DENIED`.
6. **Owner Spoofing**: User `u1` creates `/users/u1/scenarios/s1` with `ownerId: "u2"` -> `PERMISSION_DENIED`.
7. **Timestamp Forgery**: Create `/users/u1/decisions/d1` with client-supplied past timestamp instead of `request.time` -> `PERMISSION_DENIED`.
8. **ID Poisoning**: Write to `/users/u1/scenarios/<200-char junk id>` -> `PERMISSION_DENIED`.
9. **Value Poisoning**: Update `/users/u1` setting `preferredCurrency: "usd-invalid"` or `displayName` > 80 chars -> `PERMISSION_DENIED`.
10. **Immutable Field Mutation**: Update `/users/u1` changing `createdAt` or `ownerId` -> `PERMISSION_DENIED`.
11. **Blanket List Scraping**: User `u2` attempts `list` on `/users/u1/scenarios` -> `PERMISSION_DENIED`.
12. **Decision Tampering**: Non-admin user `u1` attempts `update` or `delete` on `/users/u1/decisions/d1` -> `PERMISSION_DENIED`.
