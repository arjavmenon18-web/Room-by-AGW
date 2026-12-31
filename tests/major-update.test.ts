/**
 * Comprehensive verification suite for ROOM Major-Update modules:
 * 1. Brand Mail DNS evaluator, workspace isolation, fail-closed signed webhooks, config-required dispatch & suppression
 * 2. Feedback, reviews, immutable SHA-256 revisions, partitioned comments, testimonial consent & AGW outbox
 * 3. Invoice decimal-safe BigInt math, sequential numbering, immutability, void/credit note & XSS-safe printable HTML
 *
 * Run: npx tsx tests/major-update.test.ts
 */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import express from 'express';
import type { VerifiedActor } from '../server/auth';
import { PortalStore } from '../server/portal';
import { BrandMailStore, evaluateDnsRecords } from '../server/brandMail';
import { createBrandMailRouter, verifySignedWebhook } from '../server/brandMailRoutes';
import { FeedbackStore, computeRevisionHash } from '../server/feedback';
import { createFeedbackRouter } from '../server/feedbackRoutes';
import { InvoiceStore } from '../server/invoices';
import { createInvoiceRouter } from '../server/invoiceRoutes';
import {
  calculateInvoiceTotals,
  computeLineTotalMinor,
  divRoundHalfUp,
  multiplyMinorByPercent,
} from '../src/utils/invoiceMath';

const ACTORS: Record<string, VerifiedActor> = {
  owner: {
    uid: 'uid-owner',
    email: 'owner@armenglobalworks.example',
    emailVerified: true,
    displayName: 'AGW Owner',
  },
  staffA: {
    uid: 'uid-staff-a',
    email: 'staffa@armenglobalworks.example',
    emailVerified: true,
    displayName: 'Staff Alpha',
  },
  clientA: {
    uid: 'uid-client-a',
    email: 'admin@brand-a.example',
    emailVerified: true,
    displayName: 'Brand A Admin',
  },
  clientB: {
    uid: 'uid-client-b',
    email: 'admin@brand-b.example',
    emailVerified: true,
    displayName: 'Brand B Admin',
  },
  viewerA: {
    uid: 'uid-viewer-a',
    email: 'viewer@brand-a.example',
    emailVerified: true,
    displayName: 'Brand A Viewer',
  },
};

function signWebhookPayload(secret: string, timestamp: string, rawBody: string): string {
  return crypto.createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
}

async function run() {
  let passed = 0;
  async function test(name: string, fn: () => Promise<void> | void) {
    await fn();
    passed++;
    console.log(`PASS: ${name}`);
  }

  // Shared isolated :memory: stores
  const pStore = new PortalStore({
    filePath: ':memory:',
    ownerEmailOverride: ACTORS.owner.email,
  });
  const mailStore = new BrandMailStore({ filePath: ':memory:' });
  const feedbackStore = new FeedbackStore({ filePath: ':memory:', pStore });
  const invoiceStore = new InvoiceStore({ filePath: ':memory:', pStore });

  // Bootstrap owner & two isolated workspaces (Brand A = AGW verified, Brand B = unverified general)
  pStore.claimPlatformOwner(ACTORS.owner);
  const staffAUser = pStore.upsertUserFromActor(ACTORS.staffA);
  const clientAUser = pStore.upsertUserFromActor(ACTORS.clientA);
  const clientBUser = pStore.upsertUserFromActor(ACTORS.clientB);
  const viewerAUser = pStore.upsertUserFromActor(ACTORS.viewerA);

  const regA = pStore.registerCompany(ACTORS.clientA, {
    companyName: 'Alpha Studio LLC',
    brandName: 'Brand Alpha',
    contactName: 'Client A',
  });
  const wsAId = regA.workspace.id;

  const regB = pStore.registerCompany(ACTORS.clientB, {
    companyName: 'Beta Studio LLC',
    brandName: 'Brand Beta',
    contactName: 'Client B',
  });
  const wsBId = regB.workspace.id;

  // Assign viewerA as read-only viewer in wsA
  pStore.assignWorkspaceMembership(ACTORS.owner, {
    workspaceId: wsAId,
    userId: viewerAUser.id,
    actorType: 'client',
    role: 'viewer',
  });

  // Verify wsA with a real AGW code and attach staffA as account_lead
  const codeA = pStore.issueAgwVerificationCode(ACTORS.owner, {
    label: 'Alpha Verification',
    targetBrandHint: 'Brand Alpha',
  });
  pStore.redeemAgwVerificationCode(ACTORS.clientA, wsAId, codeA.rawCode);
  pStore.assignWorkspaceMembership(ACTORS.owner, {
    workspaceId: wsAId,
    userId: staffAUser.id,
    actorType: 'agw_staff',
    role: 'account_lead',
  });

  // Sanity check roles
  assert.ok(clientAUser.id && clientBUser.id);

  // Express app with rawBody capture for signed webhook tests
  const app = express();
  app.use(
    express.json({
      limit: '1mb',
      verify: (req: any, _res, buf) => {
        if (req.originalUrl && req.originalUrl.includes('/webhooks/')) {
          req.rawBody = buf.toString('utf8');
        }
      },
    })
  );

  const verifier = async (token: string) => ACTORS[token] || null;
  const WEBHOOK_SECRET = 'whsec_test_secret_123456';

  app.use('/api/brand-mail', createBrandMailRouter({ store: mailStore, pStore, verifier, webhookSecretOverride: '' }));
  app.use(
    '/api/brand-mail-signed',
    createBrandMailRouter({ store: mailStore, pStore, verifier, webhookSecretOverride: WEBHOOK_SECRET })
  );
  app.use('/api/feedback', createFeedbackRouter({ store: feedbackStore, verifier }));
  app.use('/api/invoices', createInvoiceRouter({ store: invoiceStore, verifier }));

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  async function api<T = any>(
    method: string,
    path: string,
    opts?: { token?: string; body?: unknown; rawBody?: string; headers?: Record<string, string> }
  ): Promise<{ status: number; body: T; text: string }> {
    const headers: Record<string, string> = { ...(opts?.headers || {}) };
    if (opts?.token) headers.Authorization = `Bearer ${opts.token}`;
    let payload: string | undefined;
    if (opts?.rawBody !== undefined) {
      payload = opts.rawBody;
      if (!headers['Content-Type']) headers['Content-Type'] = 'application/json';
    } else if (opts?.body !== undefined) {
      payload = JSON.stringify(opts.body);
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(`${baseUrl}${path}`, { method, headers, body: payload });
    const text = await res.text();
    let json: any = {};
    try {
      json = JSON.parse(text);
    } catch {
      // non-JSON response (e.g. HTML snapshot)
    }
    return { status: res.status, body: json, text };
  }

  try {
    // ------------------------------------------------------------------
    // 1. BRAND MAIL TESTS
    // ------------------------------------------------------------------
    await test('Brand Mail evaluateDnsRecords: valid pass, missing TXT, multiple-SPF conflict, +all warning, DMARC p=none warning, MX', () => {
      const ok = evaluateDnsRecords({
        domain: 'alpha.example.com',
        dkimSelector: 'resend',
        expectedVerifyToken: 'room-verify=abc123',
        rootTxtRecords: ['v=spf1 include:_spf.resend.com ~all'],
        verifyTxtRecords: ['room-verify=abc123'],
        dkimTxtRecords: ['v=DKIM1; k=rsa; p=MIGfMA0GCSqGSIb3DQEBAQUAA4GN'],
        dmarcTxtRecords: ['v=DMARC1; p=quarantine; rua=mailto:dmarc@alpha.example.com'],
        mxRecords: [{ exchange: 'mx1.example.com', priority: 10 }],
      });
      assert.equal(ok.overallStatus, 'verified');
      assert.equal(ok.ownershipVerified, true);
      assert.equal(ok.hasSpfConflict, false);
      assert.equal(ok.records.find((r) => r.type === 'MX')?.status, 'pass');

      const conflict = evaluateDnsRecords({
        domain: 'alpha.example.com',
        dkimSelector: 'resend',
        expectedVerifyToken: 'room-verify=abc123',
        rootTxtRecords: [
          'v=spf1 include:_spf.google.com ~all',
          'v=spf1 include:_spf.resend.com ~all',
        ],
        verifyTxtRecords: [],
        dkimTxtRecords: [],
        dmarcTxtRecords: ['v=DMARC1; p=none;'],
        mxRecords: [],
      });
      assert.equal(conflict.ownershipVerified, false);
      assert.equal(conflict.hasSpfConflict, true);
      assert.equal(conflict.records.find((r) => r.type === 'SPF')?.status, 'conflict');
      assert.equal(conflict.records.find((r) => r.type === 'TXT_VERIFY')?.status, 'missing');
      assert.equal(conflict.records.find((r) => r.type === 'DMARC')?.status, 'warning');
      assert.equal(conflict.records.find((r) => r.type === 'MX')?.status, 'missing');

      const plusAll = evaluateDnsRecords({
        domain: 'alpha.example.com',
        dkimSelector: 'resend',
        rootTxtRecords: ['v=spf1 +all'],
        verifyTxtRecords: [],
        dkimTxtRecords: [],
        dmarcTxtRecords: [],
        mxRecords: [],
      });
      assert.equal(plusAll.records.find((r) => r.type === 'SPF')?.status, 'warning');
    });

    await test('Brand Mail isolates workspace state and enforces cross-tenant denial', async () => {
      const updA = await api('PUT', '/api/brand-mail/identity', {
        token: 'clientA',
        body: { workspaceId: wsAId, handle: 'alpha-studio', brandName: 'Alpha Studio' },
      });
      assert.equal(updA.status, 200);
      assert.equal(updA.body.identity.brandName, 'Alpha Studio');

      const stateB = await api('GET', `/api/brand-mail/state?workspaceId=${wsBId}`, { token: 'clientB' });
      assert.equal(stateB.status, 200);
      assert.notEqual(stateB.body.identity.handle, 'alpha-studio');

      const crossDeny = await api('GET', `/api/brand-mail/state?workspaceId=${wsAId}`, { token: 'clientB' });
      assert.equal(crossDeny.status, 403);
    });

    await test('Brand Mail unconfigured dispatch returns honest configuration_required and suppression blocks send', async () => {
      const prevResend = process.env.RESEND_API_KEY;
      const prevPostmark = process.env.POSTMARK_SERVER_TOKEN;
      delete process.env.RESEND_API_KEY;
      delete process.env.POSTMARK_SERVER_TOKEN;
      try {
        const res = await mailStore.dispatchEmail(
          {
            fromAlias: 'hello',
            to: 'recipient@example.com',
            subject: 'Hello',
            body: 'Test body',
            includeSignature: false,
            attachments: [],
          },
          wsAId
        );
        assert.equal(res.delivered, false);
        assert.equal(res.queued, false);
        assert.equal(res.status, 'configuration_required');

        mailStore.addSuppression('bounced@example.com', 'hard_bounce', wsAId);
        assert.equal(mailStore.isSuppressed('bounced@example.com', wsAId), true);
        assert.equal(mailStore.isSuppressed('bounced@example.com', wsBId), false);

        const blocked = await mailStore.dispatchEmail(
          {
            fromAlias: 'hello',
            to: 'bounced@example.com',
            subject: 'Blocked',
            body: 'Should not send',
            includeSignature: false,
            attachments: [],
          },
          wsAId
        );
        assert.equal(blocked.delivered, false);
        assert.equal(blocked.status, 'suppressed');
      } finally {
        if (prevResend !== undefined) process.env.RESEND_API_KEY = prevResend;
        if (prevPostmark !== undefined) process.env.POSTMARK_SERVER_TOKEN = prevPostmark;
      }
    });

    await test('Brand Mail webhooks fail closed (503 unset, 401 stale/bad HMAC, 200 valid HMAC)', async () => {
      const raw = JSON.stringify({
        workspaceId: wsAId,
        fromEmail: 'lead@client.example',
        toEmail: 'hello@room.armenworks.com',
        subject: 'Inbound inquiry',
        text: 'Checking in on launch.',
      });
      const nowSec = String(Math.floor(Date.now() / 1000));
      const staleSec = String(Math.floor(Date.now() / 1000) - 600);
      const validSig = signWebhookPayload(WEBHOOK_SECRET, nowSec, raw);

      // Secret unset -> 503 fail closed
      const unsetRes = await api('POST', '/api/brand-mail/webhooks/inbound', {
        rawBody: raw,
        headers: { 'x-webhook-timestamp': nowSec, 'x-webhook-signature': validSig },
      });
      assert.equal(unsetRes.status, 503);

      // Missing signature -> 401
      const missingRes = await api('POST', '/api/brand-mail-signed/webhooks/inbound', { rawBody: raw });
      assert.equal(missingRes.status, 401);

      // Stale timestamp (>300s) -> 401
      const staleSig = signWebhookPayload(WEBHOOK_SECRET, staleSec, raw);
      const staleRes = await api('POST', '/api/brand-mail-signed/webhooks/inbound', {
        rawBody: raw,
        headers: { 'x-webhook-timestamp': staleSec, 'x-webhook-signature': staleSig },
      });
      assert.equal(staleRes.status, 401);

      // Invalid HMAC -> 401
      const badRes = await api('POST', '/api/brand-mail-signed/webhooks/inbound', {
        rawBody: raw,
        headers: { 'x-webhook-timestamp': nowSec, 'x-webhook-signature': 'deadbeef' },
      });
      assert.equal(badRes.status, 401);

      // Valid signature -> 200
      const okRes = await api('POST', '/api/brand-mail-signed/webhooks/inbound', {
        rawBody: raw,
        headers: { 'x-webhook-timestamp': nowSec, 'x-webhook-signature': validSig },
      });
      assert.equal(okRes.status, 200);
      assert.equal(okRes.body.success, true);

      // Direct unit check on verifySignedWebhook helper
      const fakeReq: any = {
        rawBody: raw,
        body: JSON.parse(raw),
        header: (name: string) =>
          name.toLowerCase() === 'x-webhook-timestamp'
            ? nowSec
            : name.toLowerCase() === 'x-webhook-signature'
            ? `sha256=${validSig}`
            : undefined,
      };
      assert.equal(verifySignedWebhook(fakeReq, '').status, 503);
      assert.equal(verifySignedWebhook(fakeReq, WEBHOOK_SECRET).ok, true);
    });

    await test('Brand Mail AI polish requires explicit consentToExternalAi: true', async () => {
      const noConsent = await api('POST', '/api/brand-mail/polish', {
        token: 'clientA',
        body: { workspaceId: wsAId, draft: 'hello world', tone: 'warm' },
      });
      assert.equal(noConsent.status, 400);
      assert.equal(noConsent.body.code, 'AI_CONSENT_REQUIRED');
    });

    // ------------------------------------------------------------------
    // 2. FEEDBACK, REVIEWS & VERSIONED APPROVALS
    // ------------------------------------------------------------------
    let reviewAId = '';
    let rev1Hash = '';

    await test('Feedback enforces required purpose, AGW audience verification, and attachment MIME/size/URL validation', async () => {
      const noPurpose = await api('POST', `/api/feedback/workspaces/${wsAId}/reviews`, {
        token: 'clientA',
        body: { title: 'Homepage Copy', purpose: '' },
      });
      assert.equal(noPurpose.status, 400);
      assert.equal(noPurpose.body.code, 'PURPOSE_REQUIRED');

      // Unverified workspace wsB cannot target agw_verified audience
      const badAud = await api('POST', `/api/feedback/workspaces/${wsBId}/reviews`, {
        token: 'clientB',
        body: { title: 'Unverified AGW review', purpose: 'Client sign-off', audience: 'agw_verified' },
      });
      assert.equal(badAud.status, 403);
      assert.equal(badAud.body.code, 'AGW_NOT_VERIFIED');

      // Disallowed executable MIME type rejected
      const badMime = await api('POST', `/api/feedback/workspaces/${wsAId}/reviews`, {
        token: 'clientA',
        body: {
          title: 'Bad Attachment',
          purpose: 'Check validation',
          initialSummary: 'Test',
          attachments: [
            {
              fileName: 'evil.exe',
              mimeType: 'application/x-msdownload',
              sizeBytes: 1200,
              url: 'https://example.com/evil.exe',
            },
          ],
        },
      });
      assert.equal(badMime.status, 400);
      assert.equal(badMime.body.code, 'UNSUPPORTED_MIME');

      // javascript: attachment URL rejected
      const badUrl = await api('POST', `/api/feedback/workspaces/${wsAId}/reviews`, {
        token: 'clientA',
        body: {
          title: 'Bad URL',
          purpose: 'Check URL',
          initialSummary: 'Test',
          attachments: [
            {
              fileName: 'doc.pdf',
              mimeType: 'application/pdf',
              sizeBytes: 1200,
              url: 'javascript:alert(1)',
            },
          ],
        },
      });
      assert.equal(badUrl.status, 400);
      assert.equal(badUrl.body.code, 'INVALID_ATTACHMENT_URL');
    });

    await test('Feedback computes immutable SHA-256 revision hash and supersedes prior approval on new revision', async () => {
      const created = await api('POST', `/api/feedback/workspaces/${wsAId}/reviews`, {
        token: 'staffA',
        body: {
          title: 'Brand Kit PDF',
          purpose: 'Final deliverable sign-off',
          audience: 'agw_verified',
          initialLabel: 'v1',
          initialSummary: 'Initial brand kit PDF',
          attachments: [
            {
              fileName: 'brand-kit-v1.pdf',
              mimeType: 'application/pdf',
              sizeBytes: 245000,
              url: 'https://example.com/brand-kit-v1.pdf',
            },
          ],
          submitNow: true,
        },
      });
      assert.equal(created.status, 201);
      reviewAId = created.body.review.id;
      const rev1 = created.body.review.revisions[0];
      rev1Hash = rev1.contentHash;
      assert.match(rev1Hash, /^[a-f0-9]{64}$/);
      assert.equal(
        rev1Hash,
        computeRevisionHash({
          reviewId: reviewAId,
          versionNumber: 1,
          label: 'v1',
          summary: 'Initial brand kit PDF',
          attachments: rev1.attachments,
        })
      );

      // Client A approves v1
      const approved = await api('POST', `/api/feedback/workspaces/${wsAId}/reviews/${reviewAId}/decide`, {
        token: 'clientA',
        body: { revisionId: rev1.id, decision: 'approved', note: 'Approved v1' },
      });
      assert.equal(approved.status, 200);
      assert.equal(approved.body.review.status, 'approved');

      // Adding v2 supersedes v1 and its prior approval
      const v2 = await api('POST', `/api/feedback/workspaces/${wsAId}/reviews/${reviewAId}/revisions`, {
        token: 'staffA',
        body: { label: 'v2', summary: 'Updated typography spacing' },
      });
      assert.equal(v2.status, 201);
      assert.equal(v2.body.review.status, 'submitted');
      assert.equal(v2.body.review.revisions[0].status, 'superseded');
      assert.ok(v2.body.review.decisions[0].supersededAt);
      assert.notEqual(v2.body.review.revisions[1].contentHash, rev1Hash);

      // Approving superseded v1 returns 409
      const stale = await api('POST', `/api/feedback/workspaces/${wsAId}/reviews/${reviewAId}/decide`, {
        token: 'clientA',
        body: { revisionId: rev1.id, decision: 'approved' },
      });
      assert.equal(stale.status, 409);
      assert.equal(stale.body.code, 'REVISION_SUPERSEDED');
    });

    await test('Feedback partitions internal comments, blocks unauthorized writers, and denies cross-tenant access', async () => {
      // Client cannot post internal-only comment
      const clientInternal = await api('POST', `/api/feedback/workspaces/${wsAId}/reviews/${reviewAId}/comments`, {
        token: 'clientA',
        body: { body: 'Attempt internal note', visibility: 'internal' },
      });
      assert.equal(clientInternal.status, 403);
      assert.equal(clientInternal.body.code, 'INTERNAL_COMMENT_FORBIDDEN');

      // Staff posts internal note + client_visible note
      const staffInternal = await api('POST', `/api/feedback/workspaces/${wsAId}/reviews/${reviewAId}/comments`, {
        token: 'staffA',
        body: { body: 'SecretAgwInternalNote44', visibility: 'internal' },
      });
      assert.equal(staffInternal.status, 201);

      const staffPublic = await api('POST', `/api/feedback/workspaces/${wsAId}/reviews/${reviewAId}/comments`, {
        token: 'staffA',
        body: { body: 'Visible to client', visibility: 'client_visible' },
      });
      assert.equal(staffPublic.status, 201);

      // Client A listing omits internal comment
      const listClient = await api('GET', `/api/feedback/workspaces/${wsAId}/reviews`, { token: 'clientA' });
      assert.equal(listClient.status, 200);
      assert.equal(JSON.stringify(listClient.body).includes('SecretAgwInternalNote44'), false);
      assert.equal(JSON.stringify(listClient.body).includes('Visible to client'), true);

      // Staff A sees internal comment
      const listStaff = await api('GET', `/api/feedback/workspaces/${wsAId}/reviews`, { token: 'staffA' });
      assert.equal(JSON.stringify(listStaff.body).includes('SecretAgwInternalNote44'), true);

      // Cross-tenant Brand B denied
      const cross = await api('GET', `/api/feedback/workspaces/${wsAId}/reviews`, { token: 'clientB' });
      assert.equal(cross.status, 403);
    });

    await test('Feedback testimonial consent requires explicit opt-in, supports withdrawal, and AGW outbox skips unverified workspaces', async () => {
      const noConsent = await api('POST', `/api/feedback/workspaces/${wsAId}/testimonials`, {
        token: 'clientA',
        body: { quote: 'Great work', attribution: 'Brand Alpha', scope: 'website_quote', consentConfirmed: false },
      });
      assert.equal(noConsent.status, 400);
      assert.equal(noConsent.body.code, 'CONSENT_REQUIRED');

      const granted = await api('POST', `/api/feedback/workspaces/${wsAId}/testimonials`, {
        token: 'clientA',
        body: { quote: 'Clear process.', attribution: 'Brand Alpha', scope: 'website_quote', consentConfirmed: true },
      });
      assert.equal(granted.status, 201);
      assert.equal(granted.body.testimonial.status, 'active');

      const withdrawn = await api(
        'POST',
        `/api/feedback/workspaces/${wsAId}/testimonials/${granted.body.testimonial.id}/withdraw`,
        { token: 'clientA' }
      );
      assert.equal(withdrawn.status, 200);
      assert.equal(withdrawn.body.testimonial.status, 'withdrawn');

      // AGW-verified wsA has outbox events; unverified wsB must have zero
      const outboxA = feedbackStore.listOutbox(ACTORS.clientA, wsAId);
      assert(outboxA.length >= 2);
      feedbackStore.recordTestimonialConsent(ACTORS.clientB, wsBId, {
        quote: 'Internal quote',
        attribution: 'Brand Beta',
        scope: 'internal_only',
        consentConfirmed: true,
      });
      const outboxB = feedbackStore.listOutbox(ACTORS.clientB, wsBId);
      assert.equal(outboxB.length, 0);
    });

    // ------------------------------------------------------------------
    // 3. INVOICE GENERATOR & DECIMAL-SAFE MATH
    // ------------------------------------------------------------------
    await test('invoiceMath uses exact BigInt half-up rounding, multi-item decimals, discounts, configurable tax, and JPY 0-digit currency', () => {
      // Exact half-up at .005 boundary
      assert.equal(divRoundHalfUp(1005n, 10n), 101n);
      assert.equal(divRoundHalfUp(1004n, 10n), 100n);
      assert.equal(multiplyMinorByPercent(1000n, '0.55'), 6n); // 5.5 -> 6

      // 1.5 * 33.33 = 49.995 -> half-up 50.00 (5000 minor units)
      const li = computeLineTotalMinor('1.5', '33.33', 2);
      assert.equal(li.lineTotalMinor, 5000);

      // Percentage discount + custom configurable tax (no hardcoded UAE VAT)
      const pctRes = calculateInvoiceTotals({
        currency: 'USD',
        items: [
          { id: '1', description: 'Design sprint', quantity: '1.5', unitPrice: '33.33' },
          { id: '2', description: 'QA review', quantity: '2', unitPrice: '25.00' },
        ],
        discountKind: 'percent',
        discountValue: '10',
        tax: { enabled: true, label: 'Sales Tax', ratePercent: '7.5', taxId: 'US-123' },
      });
      assert.equal(pctRes.totals.subtotalMinor, 10000);
      assert.equal(pctRes.totals.discountMinor, 1000);
      assert.equal(pctRes.totals.taxableBaseMinor, 9000);
      assert.equal(pctRes.totals.taxMinor, 675);
      assert.equal(pctRes.totals.totalMinor, 9675);

      // Fixed discount + zero-decimal JPY
      const jpyRes = calculateInvoiceTotals({
        currency: 'JPY',
        items: [{ id: '1', description: 'Retainer', quantity: '1', unitPrice: '10000' }],
        discountKind: 'fixed',
        discountValue: '500',
        tax: { enabled: true, label: 'Consumption Tax', ratePercent: '10' },
      });
      assert.equal(jpyRes.totals.minorUnitDigits, 0);
      assert.equal(jpyRes.totals.subtotalMinor, 10000);
      assert.equal(jpyRes.totals.discountMinor, 500);
      assert.equal(jpyRes.totals.taxMinor, 950);
      assert.equal(jpyRes.totals.totalMinor, 10450);
    });

    await test('InvoiceStore enforces sequential numbering, immutability (409), void reason, credit note linking, XSS escaping, and cross-tenant denial', async () => {
      const year = new Date().getUTCFullYear();
      const draft1 = await api('POST', `/api/invoices/workspaces/${wsAId}/invoices`, {
        token: 'clientA',
        body: {
          currency: 'USD',
          seller: { name: 'Alpha Studio <script>alert(1)</script>' },
          client: { name: 'Client Corp' },
          items: [{ description: 'Brand Audit <img src=x onerror=alert(1)>', quantity: '1', unitPrice: '1000.00' }],
          tax: { enabled: true, label: 'Custom Tax', ratePercent: '5' },
          notes: 'Thank you',
        },
      });
      assert.equal(draft1.status, 201);
      const inv1Id = draft1.body.invoice.id;
      assert.equal(draft1.body.invoice.number, null);

      const draft2 = await api('POST', `/api/invoices/workspaces/${wsAId}/invoices`, {
        token: 'clientA',
        body: {
          currency: 'USD',
          seller: { name: 'Alpha Studio' },
          client: { name: 'Client Corp' },
          items: [{ description: 'Phase 2', quantity: '1', unitPrice: '500.00' }],
        },
      });
      assert.equal(draft2.status, 201);

      // Issue sequentially
      const issued1 = await api('POST', `/api/invoices/workspaces/${wsAId}/invoices/${inv1Id}/issue`, {
        token: 'clientA',
      });
      assert.equal(issued1.status, 200);
      assert.equal(issued1.body.invoice.number, `INV-${year}-0001`);
      assert.match(issued1.body.invoice.snapshot.snapshotHash, /^[a-f0-9]{64}$/);

      const issued2 = await api('POST', `/api/invoices/workspaces/${wsAId}/invoices/${draft2.body.invoice.id}/issue`, {
        token: 'clientA',
      });
      assert.equal(issued2.status, 200);
      assert.equal(issued2.body.invoice.number, `INV-${year}-0002`);

      // Editing or deleting an issued invoice returns 409 INVOICE_IMMUTABLE
      const editIssued = await api('PATCH', `/api/invoices/workspaces/${wsAId}/invoices/${inv1Id}`, {
        token: 'clientA',
        body: { notes: 'Tamper attempt' },
      });
      assert.equal(editIssued.status, 409);
      assert.equal(editIssued.body.code, 'INVOICE_IMMUTABLE');

      const delIssued = await api('DELETE', `/api/invoices/workspaces/${wsAId}/invoices/${inv1Id}`, {
        token: 'clientA',
      });
      assert.equal(delIssued.status, 409);
      assert.equal(delIssued.body.code, 'INVOICE_IMMUTABLE');

      // Void requires a reason
      const voidNoReason = await api(
        'POST',
        `/api/invoices/workspaces/${wsAId}/invoices/${draft2.body.invoice.id}/void`,
        { token: 'clientA', body: { reason: '' } }
      );
      assert.equal(voidNoReason.status, 400);
      assert.equal(voidNoReason.body.code, 'REASON_REQUIRED');

      const voidOk = await api(
        'POST',
        `/api/invoices/workspaces/${wsAId}/invoices/${draft2.body.invoice.id}/void`,
        { token: 'clientA', body: { reason: 'Duplicate billing' } }
      );
      assert.equal(voidOk.status, 200);
      assert.equal(voidOk.body.invoice.status, 'voided');

      // Linked credit note marks original as adjusted and assigns CN-YYYY-0001
      const cn = await api('POST', `/api/invoices/workspaces/${wsAId}/invoices/${inv1Id}/adjust`, {
        token: 'clientA',
        body: { kind: 'credit_note', reason: 'Partial goodwill credit' },
      });
      assert.equal(cn.status, 201);
      assert.equal(cn.body.adjustment.number, `CN-${year}-0001`);
      assert.equal(cn.body.adjustment.linkedInvoiceId, inv1Id);
      assert.equal(cn.body.original.status, 'adjusted');

      // Printable HTML snapshot escapes <script> and <img onerror>
      const htmlRes = await api('GET', `/api/invoices/workspaces/${wsAId}/invoices/${inv1Id}/snapshot.html`, {
        token: 'clientA',
      });
      assert.equal(htmlRes.status, 200);
      assert.equal(htmlRes.text.includes('<script>alert(1)</script>'), false);
      assert.equal(htmlRes.text.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), true);
      assert.equal(htmlRes.text.includes('<img src=x onerror=alert(1)>'), false);

      // Viewer role cannot create invoices; Brand B cannot access Brand A invoices
      const viewerWrite = await api('POST', `/api/invoices/workspaces/${wsAId}/invoices`, {
        token: 'viewerA',
        body: {
          seller: { name: 'Alpha' },
          client: { name: 'C' },
          items: [{ description: 'Nope', quantity: '1', unitPrice: '10' }],
        },
      });
      assert.equal(viewerWrite.status, 403);

      const crossInv = await api('GET', `/api/invoices/workspaces/${wsAId}/invoices`, { token: 'clientB' });
      assert.equal(crossInv.status, 403);

      // Verify store-level direct count sanity
      assert.equal(invoiceStore.listInvoices(ACTORS.clientA, wsAId).length, 3);
    });

    console.log(`\nALL ${passed} MAJOR-UPDATE TESTS PASSED`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

run().catch((err) => {
  console.error('TEST FAILURE:', err);
  process.exit(1);
});
