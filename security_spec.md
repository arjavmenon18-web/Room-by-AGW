# ROOM Firestore Security Specification

## 1. Security Posture & Principles
- **Default Deny**: Any unmatched path is unconditionally denied (`allow read, write: if false;`).
- **Authentication Required**: No unauthenticated read or write access is permitted on user, workspace, chat, Keep, meeting archive, or project records.
- **Verified Account Gate**: Persistent account-owned records (`conversations`, `keepItems`, `meetingRecords`, `projects`) require a verified email (`request.auth.token.email_verified == true`) and non-anonymous sign-in provider.
- **Live Room Continuity**: Video room sessions (`rooms`, `rooms/messages`, `rooms/participants`) allow authenticated sessions (including anonymous room guests) while strictly scoping ownership, deletion, sender identity, and participant self-updates.
- **Strict Tenant & Owner Isolation**:
  - `users/{userId}` and `users/{userId}/private/{docId}` are readable and writable **only** by `request.auth.uid == userId`.
  - `keepItems/{itemId}` enforces `createdById == request.auth.uid` for read, list, create, update, and delete.
  - `meetingRecords/{recordId}` enforces `hostId == request.auth.uid` for read, list, create, update, and delete.
  - `conversations/{conversationId}` and subcollection `messages` enforce `request.auth.uid in memberIds` (and `ownerId` immutability).
  - `projects/{projectId}` enforces `request.auth.uid in memberIds` (and `ownerId` immutability).
  - `rooms/{roomId}` restricts `list` and `delete` to `hostId == request.auth.uid`; guests may `get` a specific room by code and update collaborative `notes`/`updatedAt` only.

## 2. Data Invariants
1. **Valid Document IDs**: All document IDs match `^[A-Za-z0-9_-]{1,128}$`.
2. **Immutable Ownership**: `hostId`, `ownerId`, `createdById`, and `conversationId` cannot change on `update`.
3. **Sender Integrity**: `messages.create` requires `senderId == request.auth.uid`.
4. **Action-Key Whitelisting**: Collaborative room updates (`notes`, `updatedAt`) and Keep status updates (`status`, `confirmedAt`, `updatedAt`) use `affectedKeys().hasOnly(...)`.
5. **String & Collection Bounds**: All strings enforce explicit `size()` caps; arrays enforce upper bounds (`<= 25` members, `<= 50` agenda/files, `<= 200` timeline).
6. **Server Timestamps**: Any room `updatedAt` updated through collaborative writes must equal `request.time`.
7. **Zero Plaintext PII Exposure**: No public listing of `users` or emails.

## 3. Dirty Dozen Negative Test Payloads
1. Unauthenticated `get`/`list` on `/rooms`, `/keepItems`, `/conversations`, `/users`, `/meetingRecords`, `/projects` → **DENY**.
2. User A attempting `get`/`update`/`delete` on User B's `/users/{userB}` or `/users/{userB}/private/info` → **DENY**.
3. User A attempting `list` on `/keepItems` without `where('createdById', '==', uidA)` → **DENY**.
4. User A creating `/keepItems/k1` with spoofed `createdById: userB` → **DENY**.
5. User A updating `/keepItems/k1` to reassign `createdById` → **DENY**.
6. Non-member User C reading `/conversations/{convId}/messages/{msgId}` → **DENY**.
7. Member User A sending `/conversations/{convId}/messages/m1` with spoofed `senderId: userB` → **DENY**.
8. Anonymous guest attempting to read/write `/keepItems`, `/conversations`, `/meetingRecords`, or `/projects` → **DENY**.
9. Guest attempting to overwrite `hostId`, `isLocked`, or `permissions` on `/rooms/{roomId}` → **DENY**.
10. Guest attempting to delete `/rooms/{roomId}` or another participant's presence doc → **DENY**.
11. Creating a document with an oversized `content` string (> max length) or invalid enum `status` → **DENY**.
12. Accessing an undeclared path `/secrets/api-keys` or `/adminOnly/dump` → **DENY**.

## 4. Rollout & Verification Note
- Local static validation via `@firebase/eslint-plugin-security-rules` (ESLint) and `tests/firestore-rules.spec.ts` covers structure, invariants, and blueprint alignment.
- Full runtime Firestore Emulator tests require Java (not installed in this build container); run `firebase emulators:exec` in CI or local dev with Java 17+ prior to production deployment.
