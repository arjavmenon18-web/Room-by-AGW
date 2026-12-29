/**
 * Release-blocker security & multi-tenant isolation test suite for ROOM Portal API.
 * Uses an ephemeral :memory: PortalStore, injectable TokenVerifier, and real HTTP calls.
 * Run: npx tsx tests/portal-security.test.ts
 */

import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import type { VerifiedActor } from '../server/auth';
import { PortalStore } from '../server/portal';
import { createPortalRouter } from '../server/portalRoutes';
import { roomManager } from '../server/rooms';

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
  staffAB: {
    uid: 'uid-staff-ab',
    email: 'staffab@armenglobalworks.example',
    emailVerified: true,
    displayName: 'Staff Dual',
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
  stranger: {
    uid: 'uid-stranger',
    email: 'other@unknown.example',
    emailVerified: true,
    displayName: 'Uninvited User',
  },
  unverifiedA: {
    uid: 'uid-unverified-a',
    email: 'invitee@brand-a.example',
    emailVerified: false,
    displayName: 'Unverified Invitee',
  },
  verifiedInvitee: {
    uid: 'uid-invitee-a',
    email: 'invitee@brand-a.example',
    emailVerified: true,
    displayName: 'Verified Invitee',
  },
};

interface ApiResult<T = any> {
  status: number;
  body: T;
}

async function run() {
  const store = new PortalStore({
    filePath: ':memory:',
    ownerEmailOverride: ACTORS.owner.email,
  });

  const app = express();
  app.use(express.json());
  app.use(
    '/api/portal',
    createPortalRouter({
      store,
      verifier: async (token) => ACTORS[token] || null,
    })
  );

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}/api/portal`;

  async function api<T = any>(
    method: string,
    path: string,
    token?: string,
    body?: unknown
  ): Promise<ApiResult<T>> {
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, body: json };
  }

  let passed = 0;
  async function test(name: string, fn: () => Promise<void> | void) {
    await fn();
    passed++;
    console.log(`PASS: ${name}`);
  }

  try {
    // ------------------------------------------------------------------
    // 1. Unauthenticated access & one-time owner bootstrap
    // ------------------------------------------------------------------
    let wsAId = '';
    let wsBId = '';
    let orgAId = '';
    let orgBId = '';
    let brandAId = '';
    let brandBId = '';
    let reqAId = '';
    let reqAVersion1Id = '';
    let reqAVersion2Id = '';
    let staffBMembershipId = '';
    let annSelectedId = '';
    let inviteRawToken = '';
    let expiredRawToken = '';

    await test('Unauthenticated /me leaks no data and /admin/overview returns 401', async () => {
      const me = await api('GET', '/me');
      assert.equal(me.status, 200);
      assert.equal(me.body.authenticated, false);
      assert.equal(me.body.needsOwnerBootstrap, true);
      assert.deepEqual(me.body.workspaces, []);

      const overview = await api('GET', '/admin/overview');
      assert.equal(overview.status, 401);
    });

    await test('First-run owner claim enforces AGW_OWNER_EMAIL and locks after claim', async () => {
      const denied = await api('POST', '/bootstrap-owner', 'stranger');
      assert.equal(denied.status, 403);

      const claimed = await api('POST', '/bootstrap-owner', 'owner');
      assert.equal(claimed.status, 200);
      assert.equal(claimed.body.user.platformRole, 'platform_owner');

      const second = await api('POST', '/bootstrap-owner', 'staffA');
      assert.equal(second.status, 409);
    });

    // Provision Org A / Brand A and Org B / Brand B (without silently assigning owner)
    await test('Provision separate Orgs and 1:1 Brand workspaces', async () => {
      const oA = await api('POST', '/admin/organizations', 'owner', { name: 'Alpha Holdings' });
      assert.equal(oA.status, 201);
      orgAId = oA.body.organization.id;

      const oB = await api('POST', '/admin/organizations', 'owner', { name: 'Beta Group' });
      assert.equal(oB.status, 201);
      orgBId = oB.body.organization.id;

      const bA = await api('POST', '/admin/brands', 'owner', {
        organizationId: orgAId,
        name: 'Brand Alpha',
        assignCreatorAsLead: false,
      });
      assert.equal(bA.status, 201);
      brandAId = bA.body.brand.id;
      wsAId = bA.body.workspace.id;

      const bB = await api('POST', '/admin/brands', 'owner', {
        organizationId: orgBId,
        name: 'Brand Beta',
        assignCreatorAsLead: false,
      });
      assert.equal(bB.status, 201);
      brandBId = bB.body.brand.id;
      wsBId = bB.body.workspace.id;
      assert.notEqual(wsAId, wsBId);

      // Register users via /me before assigning memberships
      for (const key of ['staffA', 'staffAB', 'clientA', 'clientB']) {
        const res = await api('GET', '/me', key);
        assert.equal(res.status, 200);
      }

      const ov = await api('GET', '/admin/overview', 'owner');
      assert.equal(ov.status, 200);
      const userIdByEmail = (email: string) =>
        ov.body.allUsers.find((u: any) => u.email === email)?.id as string;

      // Assign staffA only to Brand A
      const m1 = await api('POST', '/admin/memberships', 'owner', {
        workspaceId: wsAId,
        userId: userIdByEmail(ACTORS.staffA.email),
        actorType: 'agw_staff',
        role: 'account_lead',
      });
      assert.equal(m1.status, 201);

      // Assign staffAB to both Brand A and Brand B
      const m2 = await api('POST', '/admin/memberships', 'owner', {
        workspaceId: wsAId,
        userId: userIdByEmail(ACTORS.staffAB.email),
        actorType: 'agw_staff',
        role: 'specialist',
      });
      assert.equal(m2.status, 201);

      const m3 = await api('POST', '/admin/memberships', 'owner', {
        workspaceId: wsBId,
        userId: userIdByEmail(ACTORS.staffAB.email),
        actorType: 'agw_staff',
        role: 'specialist',
      });
      assert.equal(m3.status, 201);
      staffBMembershipId = m3.body.membership.id;

      // Assign clientA -> wsA, clientB -> wsB
      const m4 = await api('POST', '/admin/memberships', 'owner', {
        workspaceId: wsAId,
        userId: userIdByEmail(ACTORS.clientA.email),
        actorType: 'client',
        role: 'client_admin',
      });
      assert.equal(m4.status, 201);

      const m5 = await api('POST', '/admin/memberships', 'owner', {
        workspaceId: wsBId,
        userId: userIdByEmail(ACTORS.clientB.email),
        actorType: 'client',
        role: 'client_admin',
      });
      assert.equal(m5.status, 201);
    });

    // ------------------------------------------------------------------
    // 2. Platform owner does NOT silently read private client workspaces
    // ------------------------------------------------------------------
    await test('Platform owner cannot silently read private workspace without assignment or emergency grant', async () => {
      const denied = await api('GET', `/workspaces/${wsAId}/summary`, 'owner');
      assert.equal(denied.status, 403);

      const shortReason = await api('POST', '/admin/emergency-access', 'owner', {
        workspaceId: wsAId,
        reason: 'too short',
        durationMinutes: 15,
      });
      assert.equal(shortReason.status, 400);

      const grant = await api('POST', '/admin/emergency-access', 'owner', {
        workspaceId: wsAId,
        reason: 'Investigating client reported billing access issue.',
        durationMinutes: 15,
      });
      assert.equal(grant.status, 201);

      const allowed = await api('GET', `/workspaces/${wsAId}/summary`, 'owner');
      assert.equal(allowed.status, 200);
      assert.equal(allowed.body.isEmergencyAccess, true);

      // Still cannot read Brand B without a grant for Brand B
      const stillDeniedB = await api('GET', `/workspaces/${wsBId}/summary`, 'owner');
      assert.equal(stillDeniedB.status, 403);
    });

    // ------------------------------------------------------------------
    // 3. Seed workspace projects & requests, verify strict tenant isolation
    // ------------------------------------------------------------------
    await test('Create Brand A & B projects/requests and isolate clients & single-brand staff', async () => {
      const pA = await api('POST', `/workspaces/${wsAId}/projects`, 'staffA', {
        title: 'Alpha Confidential Launch',
        description: 'Secret Alpha launch roadmap',
      });
      assert.equal(pA.status, 201);

      const rA = await api('POST', `/workspaces/${wsAId}/requests`, 'staffA', {
        title: 'Alpha Hero Deliverable',
        description: 'SecretAlphaToken123 final cut for approval',
        projectId: pA.body.project.id,
        responsibleSide: 'client',
        visibility: 'shared',
        initialDeliverable: { label: 'Cut v1', fileName: 'alpha-v1.mp4', state: 'final' },
      });
      assert.equal(rA.status, 201);
      reqAId = rA.body.request.id;
      reqAVersion1Id = rA.body.request.currentVersionId;

      // Internal staff-only request in Brand A
      const rAInternal = await api('POST', `/workspaces/${wsAId}/requests`, 'staffA', {
        title: 'Internal AGW Pricing Note',
        description: 'InternalMarginOnly999',
        visibility: 'internal',
      });
      assert.equal(rAInternal.status, 201);

      // Client A sees shared request but NEVER internal request
      const sumA = await api('GET', `/workspaces/${wsAId}/summary`, 'clientA');
      assert.equal(sumA.status, 200);
      assert.equal(sumA.body.requests.length, 1);
      assert.equal(sumA.body.requests[0].id, reqAId);

      // Client A cannot access Brand B by guessing wsBId
      const clientABlocked = await api('GET', `/workspaces/${wsBId}/summary`, 'clientA');
      assert.equal(clientABlocked.status, 403);

      // Client B cannot access Brand A by guessing wsAId, approving reqA, or searching SecretAlphaToken123
      const clientBBlocked = await api('GET', `/workspaces/${wsAId}/summary`, 'clientB');
      assert.equal(clientBBlocked.status, 403);

      const clientBApprove = await api('POST', `/workspaces/${wsAId}/requests/${reqAId}/approve`, 'clientB', {
        versionId: reqAVersion1Id,
        decision: 'approved',
      });
      assert.equal(clientBApprove.status, 403);

      const searchB = await api('GET', '/search?q=SecretAlphaToken123', 'clientB');
      assert.equal(searchB.status, 200);
      assert.equal(searchB.body.results.length, 0);

      // Client A search also excludes internal notes
      const searchAInternal = await api('GET', '/search?q=InternalMarginOnly999', 'clientA');
      assert.equal(searchAInternal.status, 200);
      assert.equal(searchAInternal.body.results.length, 0);

      // Staff A (assigned only to Brand A) cannot read Brand B
      const staffABlocked = await api('GET', `/workspaces/${wsBId}/summary`, 'staffA');
      assert.equal(staffABlocked.status, 403);

      // Staff A cannot create request inside Brand B
      const staffACreateB = await api('POST', `/workspaces/${wsBId}/requests`, 'staffA', {
        title: 'Unauthorized Cross-Tenant Request',
      });
      assert.equal(staffACreateB.status, 403);
    });

    // ------------------------------------------------------------------
    // 4. Dual-brand staff boundaries & immediate revocation
    // ------------------------------------------------------------------
    await test('Dual-brand staff sees both workspaces; revoking Brand B immediately blocks B while keeping A', async () => {
      const before = await api('GET', '/workspaces', 'staffAB');
      assert.equal(before.status, 200);
      assert.equal(before.body.workspaces.length, 2);

      const rev = await api('DELETE', `/memberships/${staffBMembershipId}`, 'owner');
      assert.equal(rev.status, 200);

      const deniedB = await api('GET', `/workspaces/${wsBId}/summary`, 'staffAB');
      assert.equal(deniedB.status, 403);

      const stillA = await api('GET', `/workspaces/${wsAId}/summary`, 'staffAB');
      assert.equal(stillA.status, 200);
    });

    // ------------------------------------------------------------------
    // 5. Versioned approvals & superseding on new deliverable version
    // ------------------------------------------------------------------
    await test('Approval binds to exact version; new version supersedes prior approval and blocks stale approval', async () => {
      const apr1 = await api('POST', `/workspaces/${wsAId}/requests/${reqAId}/approve`, 'clientA', {
        versionId: reqAVersion1Id,
        decision: 'approved',
        comment: 'Looks great for launch.',
      });
      assert.equal(apr1.status, 200);
      assert.equal(apr1.body.approval.versionId, reqAVersion1Id);
      assert.equal(apr1.body.request.status, 'approved');

      const v2 = await api('POST', `/workspaces/${wsAId}/requests/${reqAId}/versions`, 'staffA', {
        label: 'Cut v2',
        fileName: 'alpha-v2.mp4',
        state: 'final',
      });
      assert.equal(v2.status, 200);
      reqAVersion2Id = v2.body.request.currentVersionId;
      assert.notEqual(reqAVersion2Id, reqAVersion1Id);
      assert.equal(v2.body.request.status, 'awaiting_client');
      assert.equal(v2.body.request.approvals[0].supersededByVersionId, reqAVersion2Id);

      // Approving stale v1 must fail with 409
      const stale = await api('POST', `/workspaces/${wsAId}/requests/${reqAId}/approve`, 'clientA', {
        versionId: reqAVersion1Id,
        decision: 'approved',
      });
      assert.equal(stale.status, 409);

      // Approving current v2 succeeds
      const apr2 = await api('POST', `/workspaces/${wsAId}/requests/${reqAId}/approve`, 'clientA', {
        versionId: reqAVersion2Id,
        decision: 'approved',
      });
      assert.equal(apr2.status, 200);
      assert.equal(apr2.body.approval.versionId, reqAVersion2Id);
    });

    // ------------------------------------------------------------------
    // 6. Scoped announcements, preview counts, zero audience leakage, private replies
    // ------------------------------------------------------------------
    await test('Announcements preview accurately, hide recipients from clients, and scope replies privately', async () => {
      const previewAll = await api('POST', '/admin/announcements/preview', 'owner', {
        audienceType: 'all_active_brands',
        targetIds: [],
      });
      assert.equal(previewAll.status, 200);
      assert.equal(previewAll.body.preview.recipientCount, 2);

      const previewOne = await api('POST', '/admin/announcements/preview', 'owner', {
        audienceType: 'selected_workspaces',
        targetIds: [wsAId],
      });
      assert.equal(previewOne.status, 200);
      assert.equal(previewOne.body.preview.recipientCount, 1);

      const ann = await api('POST', '/admin/announcements', 'owner', {
        title: 'Alpha Scheduled Update',
        body: 'Maintenance window for Alpha space.',
        kind: 'service_notice',
        audienceType: 'selected_workspaces',
        targetIds: [wsAId],
        expectsResponse: true,
        publishNow: true,
      });
      assert.equal(ann.status, 201);
      annSelectedId = ann.body.announcement.id;

      // Client A sees announcement without recipientCount or targetIds or other brands
      const sumA = await api('GET', `/workspaces/${wsAId}/summary`, 'clientA');
      assert.equal(sumA.status, 200);
      const clientAnn = sumA.body.announcements.find((a: any) => a.id === annSelectedId);
      assert(clientAnn);
      assert.equal('recipientCount' in clientAnn, false);
      assert.equal('resolvedWorkspaceIds' in clientAnn, false);
      assert.equal('targetIds' in clientAnn, false);

      // Client B does NOT see Brand A's announcement and cannot reply to it
      const sumB = await api('GET', `/workspaces/${wsBId}/summary`, 'clientB');
      assert.equal(sumB.body.announcements.some((a: any) => a.id === annSelectedId), false);

      const replyB = await api('POST', `/workspaces/${wsBId}/announcements/${annSelectedId}/reply`, 'clientB', {
        content: 'Should be blocked',
      });
      assert.equal(replyB.status, 404);

      // Client A reply stays strictly inside Brand A workspace
      const replyA = await api('POST', `/workspaces/${wsAId}/announcements/${annSelectedId}/reply`, 'clientA', {
        content: 'Confirmed for Brand Alpha.',
      });
      assert.equal(replyA.status, 201);
      assert.equal(replyA.body.reply.workspaceId, wsAId);

      // Also verify all-brands announcement replies stay isolated
      const annAll = await api('POST', '/admin/announcements', 'owner', {
        title: 'General Portal Notice',
        body: 'Routine service check.',
        audienceType: 'all_active_brands',
        expectsResponse: true,
        publishNow: true,
      });
      assert.equal(annAll.status, 201);
      const allId = annAll.body.announcement.id;

      const rA = await api('POST', `/workspaces/${wsAId}/announcements/${allId}/reply`, 'clientA', {
        content: 'Private reply from Alpha only',
      });
      assert.equal(rA.status, 201);

      const sumBAll = await api('GET', `/workspaces/${wsBId}/summary`, 'clientB');
      const bViewOfAll = sumBAll.body.announcements.find((a: any) => a.id === allId);
      assert(bViewOfAll);
      assert.equal(bViewOfAll.replies.length, 0);
    });

    // ------------------------------------------------------------------
    // 7. Invitations: hashed storage, email verification, single-use, idempotency, expiry
    // ------------------------------------------------------------------
    await test('Invitations store hashes only, enforce verified email, single-use, idempotency, and expiry', async () => {
      const inv = await api('POST', '/invitations', 'clientA', {
        email: ACTORS.verifiedInvitee.email,
        scopeType: 'workspace',
        scopeId: wsAId,
        actorType: 'client',
        role: 'client_collaborator',
      });
      assert.equal(inv.status, 201);
      assert.equal('tokenHash' in inv.body.invitation, false);
      inviteRawToken = inv.body.rawToken;

      // Client admin cannot invite AGW staff
      const esc = await api('POST', '/invitations', 'clientA', {
        email: 'bad@armenglobalworks.example',
        scopeType: 'workspace',
        scopeId: wsAId,
        actorType: 'agw_staff',
        role: 'account_lead',
      });
      assert.equal(esc.status, 403);

      // Unverified email rejected
      const unver = await api('POST', '/invitations/accept', 'unverifiedA', {
        token: inviteRawToken,
      });
      assert.equal(unver.status, 403);

      // Wrong verified email rejected
      const wrong = await api('POST', '/invitations/accept', 'clientB', {
        token: inviteRawToken,
      });
      assert.equal(wrong.status, 403);

      // Correct verified email accepts
      const ok = await api('POST', '/invitations/accept', 'verifiedInvitee', {
        token: inviteRawToken,
      });
      assert.equal(ok.status, 200);
      assert.equal(ok.body.status, 'accepted');

      // Idempotent for same user
      const idem = await api('POST', '/invitations/accept', 'verifiedInvitee', {
        token: inviteRawToken,
      });
      assert.equal(idem.status, 200);

      // Rejected for another user (single-use)
      const reuse = await api('POST', '/invitations/accept', 'stranger', {
        token: inviteRawToken,
      });
      assert.equal(reuse.status, 409);

      // Expired invitation rejected with 410
      const expInv = await api('POST', '/invitations', 'owner', {
        email: ACTORS.stranger.email,
        scopeType: 'workspace',
        scopeId: wsAId,
        actorType: 'client',
        role: 'client_readonly',
        expiresInHours: -1,
      });
      assert.equal(expInv.status, 201);
      expiredRawToken = expInv.body.rawToken;

      const expRes = await api('POST', '/invitations/accept', 'stranger', {
        token: expiredRawToken,
      });
      assert.equal(expRes.status, 410);
    });

    // ------------------------------------------------------------------
    // 8. Disabling workspace blocks client immediately
    // ------------------------------------------------------------------
    await test('Disabling a workspace immediately blocks client access', async () => {
      const dis = await api('PATCH', `/admin/workspaces/${wsBId}/status`, 'owner', {
        status: 'disabled',
      });
      assert.equal(dis.status, 200);

      const blocked = await api('GET', `/workspaces/${wsBId}/summary`, 'clientB');
      assert.equal(blocked.status, 403);
    });

    // ------------------------------------------------------------------
    // 9. Audit log privacy & room host-overwrite / quarantine safeguards
    // ------------------------------------------------------------------
    await test('Audit log records allow/deny events without leaking message bodies or invite tokens', async () => {
      const audit = await api('GET', '/admin/audit?limit=100', 'owner');
      assert.equal(audit.status, 200);
      const events = audit.body.events as any[];
      assert(events.some((e) => e.outcome === 'deny'));
      assert(events.some((e) => e.outcome === 'allow'));
      const serialized = JSON.stringify(events);
      assert.equal(serialized.includes('SecretAlphaToken123'), false);
      assert.equal(serialized.includes('InternalMarginOnly999'), false);
      assert.equal(serialized.includes(inviteRawToken), false);
    });

    await test('RoomManager prevents host takeover and quarantines unscoped rooms', async () => {
      const testRoomId = 'Room-agw-9876';
      const created = roomManager.createRoom({
        id: testRoomId,
        name: 'Original Room',
        hostId: 'usr-original-host',
        hostName: 'Original Host',
      });
      assert.equal(created.hostId, 'usr-original-host');
      assert.equal(created.quarantined, true);

      const attemptedTakeover = roomManager.createRoom({
        id: testRoomId,
        name: 'Hijacked Name',
        hostId: 'usr-attacker',
        hostName: 'Attacker',
      });
      assert.equal(attemptedTakeover.hostId, 'usr-original-host');
      assert.equal(attemptedTakeover.name, 'Original Room');

      // Explicit legacy quarantine assignment works via portal API
      store.registerLegacyRecord('room', testRoomId, 'Legacy Room 9876');
      const ov = await api('GET', '/admin/overview', 'owner');
      const qRec = ov.body.legacyQuarantine.find((r: any) => r.legacyId === testRoomId);
      assert(qRec);
      const assigned = await api('POST', `/admin/legacy/${qRec.id}/assign`, 'owner', {
        workspaceId: wsAId,
      });
      assert.equal(assigned.status, 200);
      assert.equal(assigned.body.record.status, 'assigned');
      assert.equal(assigned.body.record.assignedWorkspaceId, wsAId);
    });

    await test('Company self-registration opens private two-way thread with AGW and isolates other clients', async () => {
      const reg = await api('POST', '/register-company', 'stranger', {
        companyName: 'New Client Studio',
        brandName: 'Client Studio',
        contactName: 'Taylor',
        introMessage: 'PrivateHelloMessage777',
      });
      assert.equal(reg.status, 201);
      const newWsId = reg.body.workspace.id;
      assert(newWsId);
      assert.equal(reg.body.initialMessage.content, 'PrivateHelloMessage777');

      // AGW owner immediately sees the company in /inbox with 1 unread message
      const ownerInbox = await api('GET', '/inbox', 'owner');
      assert.equal(ownerInbox.status, 200);
      const ownerThread = ownerInbox.body.threads.find((t: any) => t.workspace.id === newWsId);
      assert(ownerThread);
      assert.equal(ownerThread.unreadCount, 1);

      // Client A cannot see or access the new company's inbox or messages
      const clientAInbox = await api('GET', '/inbox', 'clientA');
      assert.equal(clientAInbox.body.threads.some((t: any) => t.workspace.id === newWsId), false);
      const clientARead = await api('GET', `/workspaces/${newWsId}/messages`, 'clientA');
      assert.equal(clientARead.status, 403);
      const clientASend = await api('POST', `/workspaces/${newWsId}/messages`, 'clientA', {
        content: 'Unauthorized intrusion',
      });
      assert.equal(clientASend.status, 403);

      // Owner reads & replies + sends a video room invite
      const ownerRead = await api('POST', `/workspaces/${newWsId}/messages/read`, 'owner');
      assert.equal(ownerRead.status, 200);
      assert.equal(ownerRead.body.updated, 1);

      const ownerReply = await api('POST', `/workspaces/${newWsId}/messages`, 'owner', {
        content: 'Welcome aboard from AGW!',
        kind: 'message',
      });
      assert.equal(ownerReply.status, 201);
      assert.equal(ownerReply.body.message.senderType, 'agw_staff');

      const ownerCall = await api('POST', `/workspaces/${newWsId}/messages`, 'owner', {
        content: 'Hop into our call',
        kind: 'room_invite',
        roomId: 'Room-agw-1122',
      });
      assert.equal(ownerCall.status, 201);
      assert.equal(ownerCall.body.message.roomId, 'Room-agw-1122');

      // Registering client sees all 3 messages in their thread
      const clientMsgs = await api('GET', `/workspaces/${newWsId}/messages`, 'stranger');
      assert.equal(clientMsgs.status, 200);
      assert.equal(clientMsgs.body.messages.length, 3);

      // Private message body must never appear in audit logs
      const audit = await api('GET', '/admin/audit?limit=100', 'owner');
      assert.equal(JSON.stringify(audit.body.events).includes('PrivateHelloMessage777'), false);
    });

    console.log(`\nALL ${passed} SECURITY & ISOLATION TESTS PASSED`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

run().catch((err) => {
  console.error('TEST FAILURE:', err);
  process.exit(1);
});
