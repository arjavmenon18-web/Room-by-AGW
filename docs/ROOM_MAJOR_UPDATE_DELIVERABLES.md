# ROOM Major-Update Deliverables

**Product:** ROOM by Armen GlobalWorks (`https://room.armenworks.com`)
**Updated:** December 30, 2026
**Scope:** Hardened Firestore rules & blueprint, Brand Mail DNS diagnostics & provider adapter, Feedback/Reviews & versioned approvals, Invoice Generator with immutable printable snapshots, legal copy alignment, and launch readiness assessment.

---

## 1. Confirmed Decisions & Scope

- **Priority modules implemented:**
  1. Hardened `firestore.rules`, strict `firebase-blueprint.json`, `security_spec.md`, ESLint security rules config, and owner/member-scoped client queries in `src/services/firebase.ts`.
  2. Brand Mail DNS verification engine (ownership TXT, SPF + multiple-SPF conflict detection, DKIM, DMARC, MX), Resend/Postmark outbound adapters with honest `configuration_required` posture, fail-closed signed webhooks, bounce/complaint suppression list, and explicit opt-in AI polish consent gate.
  3. Feedback, Reviews & Versioned Approvals with immutable SHA-256 revision hashes, approval superseding, allowlisted attachment metadata validation, partitioned `client_visible` vs. `internal` comments, standalone revocable testimonial consent, and AGW-verified-only outbox events.
  4. Invoice Generator with exact BigInt decimal-safe minor-unit arithmetic (`USD`, `EUR`, `GBP`, `AED`, `CAD`, `AUD`, `JPY`), configurable tax fields (**no hardcoded UAE VAT rules**), sequential per-workspace numbering (`INV-YYYY-0001`, `CN-YYYY-0001`, `ADJ-YYYY-0001`), one-way immutable issuance snapshots (`409 INVOICE_IMMUTABLE`), void reason requirement, linked credit notes/adjustments, and XSS-escaped printable HTML snapshots.
- **Persistence choice:** Keep **Firebase Firestore** (hardened rules prepared and linted locally) plus atomic server-side `.data/*.json` stores (`portal-store.json`, `brand-mail-store.json`, `feedback-store.json`, `invoices-store.json`, `0600` perms, tmp+rename writes).
- **Email posture:** Outbound API adapters explicitly distinguish API delivery from hosted IMAP/mailbox storage and never report `delivered: true` when provider keys are unset.

---

## 2. Current-State Feature Matrix

| Area / Feature | Stage | Verified Evidence |
| --- | --- | --- |
| Private Brand Workspaces (up to 10 people) | **Live** | `tests/portal-security.test.ts` (17/17 pass), live `/api/portal/features` smoke check |
| Code-Gated AGW Client Channel (`AGW-XXXX-...`) | **Live** | Hash-only storage, rejects Room meeting codes, single-use, brand hint check, instant revocation (verified in `tests/portal-security.test.ts`) |
| Optional Unlisted Public Profiles | **Beta** | Defaults `unlisted`, field-level opt-in only, omits email/memberships (verified in `tests/portal-security.test.ts`) |
| Feedback, Reviews & Versioned Approvals (`/feedback`) | **Beta** | Verified in `tests/major-update.test.ts` (SHA-256 hash, superseding, comment partitioning, consent, cross-tenant denial) + auth check `401` on running server |
| Invoice Generator & Immutable Snapshots (`/invoices`) | **Beta** | Verified in `tests/major-update.test.ts` (BigInt half-up rounding, sequential numbers, `409` immutability, void/credit note, XSS escaping) + auth check `401` on running server |
| Brand Mail & Identity (`/mail`) | **Configuration Required / Planned** | DNS diagnostics, suppression list, fail-closed webhooks (`503` unset), opt-in AI consent gate verified in `tests/major-update.test.ts` & running server. External email sending inactive until env keys + DNS records are configured. |
| Firestore Rules & Client Queries | **Hardened Locally (Deploy Pending)** | `firestore.rules` passed `@firebase/eslint-plugin-security-rules` (exit `0`, 0 errors/0 warnings) and `tests/firestore-rules.spec.ts` (9/9 pass). Live deployment, composite indexes, and Java 17+ Emulator runtime tests remain pending. |
| Chat, Keep & Live Video Rooms | **Beta** | Client queries scoped by `memberIds` / `createdById` / `hostId`; `POST /api/rooms` & `/api/ai/*` require auth & rate limits. Room state remains in memory. |
| Expanded Brand-Management Utilities | **Planned** (`enabled: false`) | Gated behind feature flag; roadmap card only. |
| Privacy Policy & Terms (`/privacy`, `/terms`) | **Aligned** | Reflects hardened rules status, Brand Mail outbound-only `Configuration Required` state, revocable testimonial consent, configurable tax disclaimer, and pending UAE legal/tax review. |

---

## 3. Data Stores, Migration & Composite Index Notes

- **Additive server stores (`.data/`, mode `0600`):**
  - `.data/portal-store.json` (existing)
  - `.data/brand-mail-store.json` (per-workspace buckets; `sample-preview` preserved for unauthenticated read-only preview)
  - `.data/feedback-store.json`
  - `.data/invoices-store.json`
  - No existing user data was overwritten or deleted.
- **Firestore Composite Index Reminder:** Client queries using `where(...)` combined with `orderBy(...)` in `src/services/firebase.ts` (e.g., `createdById == uid` + `orderBy('createdAt', 'desc')` on `keepItems`, `memberIds array-contains uid` + `orderBy` on `conversations`/`projects`, `hostId == uid` + `orderBy` on `meetingRecords`) may require composite indexes created in Firebase Console (`gen-lang-client-0933481799`) when the hardened rules are deployed.

---

## 4. Verified Test & Build Results

- `npx tsx tests/firestore-rules.spec.ts`: **9/9 PASS** (static spec & blueprint parity; emulator runtime skipped because Java 17+ is not installed in this container)
- `npx tsx tests/portal-security.test.ts`: **17/17 PASS**
- `npx tsx tests/major-update.test.ts`: **11/11 PASS**
- `npx eslint firestore.rules`: **exit 0** (0 errors, 0 warnings)
- `compile_applet` (Vite build): **Build succeeded**
- `lint_applet` (`tsc --noEmit`): **0 errors**
- Live `http://localhost:3000` smoke checks executed after restart (see turn response for exact HTTP status codes).

---

## 5. External Setup & Review Checklist (Non-Secret)

1. **Brand Mail outbound provider (optional, enables Beta sending):**
   - Set either `RESEND_API_KEY` or `POSTMARK_SERVER_TOKEN` in server environment variables (never in client code or `.env.example`).
   - Set `BRAND_MAIL_FROM_DOMAIN` (default `room.armenworks.com`).
   - Set `BRAND_MAIL_WEBHOOK_SECRET` to activate `/api/brand-mail/webhooks/inbound` and `/api/brand-mail/webhooks/events` (currently fail closed with `503`).
   - Note: Outbound APIs do not provide hosted IMAP/mailbox storage; configure MX records separately for inbound mail hosting.
2. **Customer Domain DNS Records:**
   - Generate a challenge token in **Brand Mail → DNS & Delivery** and add `_room-verify.<domain>` TXT record.
   - Ensure a **single** SPF record (`v=spf1 ... ~all` or `-all`) on the root domain (multiple SPF records are flagged as conflicts).
   - Add provider DKIM record at `<selector>._domainkey.<domain>` and DMARC record at `_dmarc.<domain>`.
3. **Firebase Console & Rules Deployment (`gen-lang-client-0933481799`):**
   - Run Firestore Emulator runtime tests in CI/local with **Java 17+**.
   - Review and deploy hardened `firestore.rules`.
   - Create any requested composite indexes reported by Firestore client queries.
   - Verify `room.armenworks.com` is listed in **Firebase Authentication → Authorized Domains** and confirm real Google OAuth sign-in in desktop and mobile browsers.
4. **Durability & Multi-Instance Scaling:**
   - Before high-scale commercial use, plan automated encrypted backups of `.data/*.json` and/or migrate server-side stores behind a managed replicated database.
5. **Legal & Tax Review:**
   - Complete qualified **UAE legal and tax adviser** review of Privacy Policy, Terms, retention periods, and invoice/tax compliance before making statutory VAT or commercial compliance claims.

---

## 6. Honest Go / No-Go Verdict

- **Internal / Controlled Beta:** **GO** — All core workspaces, AGW code verification, Feedback/Approvals, Invoice Generator, Brand Mail DNS diagnostics, and security tests pass locally with zero TypeScript, build, or ESLint errors.
- **Unrestricted Public / Commercial Production Launch:** **NO-GO** until (a) hardened `firestore.rules` pass Java 17+ Emulator tests and are deployed with composite indexes, (b) `room.armenworks.com` Authorized Domains & live Google OAuth are verified, (c) backup/replicated persistence is in place for `.data/*.json`, (d) Brand Mail keys/webhooks/DNS are configured if advertising live outbound email, and (e) UAE legal/tax review signs off.
