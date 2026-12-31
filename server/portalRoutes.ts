/**
 * ROOM by Armen GlobalWorks (AGW)
 * Express Router for Multi-Tenant Client Portal API (/api/portal/*)
 */

import express from 'express';
import type { Response } from 'express';
import {
  createOptionalAuthMiddleware,
  createRateLimiter,
  createRequireAuthMiddleware,
  verifyFirebaseIdToken,
  type AuthedRequest,
  type TokenVerifier,
} from './auth';
import { PortalError, PortalStore, portalStore } from './portal';
import { getServerFeatureFlags } from './featureFlags';

function handlePortalError(res: Response, err: unknown) {
  if (err instanceof PortalError) {
    return res.status(err.status).json({
      success: false,
      code: err.code,
      error: err.message,
    });
  }
  console.error('[PortalAPI] Unexpected error:', err);
  return res.status(500).json({
    success: false,
    code: 'INTERNAL_ERROR',
    error: 'An unexpected error occurred.',
  });
}

export function createPortalRouter(options?: {
  store?: PortalStore;
  verifier?: TokenVerifier;
}) {
  const router = express.Router();
  const store = options?.store || portalStore;
  const verifier = options?.verifier || verifyFirebaseIdToken;
  const optionalAuth = createOptionalAuthMiddleware(verifier);
  const requireAuth = createRequireAuthMiddleware(verifier);
  const onboardingLimiter = createRateLimiter(12, 15 * 60 * 1000);
  const inviteAcceptLimiter = createRateLimiter(20, 15 * 60 * 1000);
  const registerCompanyLimiter = createRateLimiter(8, 15 * 60 * 1000);
  const agwCodeRedeemLimiter = createRateLimiter(10, 15 * 60 * 1000);

  // Public feature flags & honest AGW availability status (no PII leaked)
  router.get('/features', (_req, res: Response) => {
    res.json({ success: true, features: getServerFeatureFlags() });
  });

  router.get('/agw-availability', (_req, res: Response) => {
    try {
      res.json({ success: true, ...store.getAgwAvailability() });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.patch('/staff/availability', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const { availability } = req.body || {};
      const user = store.updateStaffAvailability(req.actor!, availability);
      res.json({ success: true, availability: user.availability });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  // Identity & scoped workspace bootstrap
  router.get('/me', optionalAuth, (req: AuthedRequest, res: Response) => {
    try {
      res.json({ success: true, ...store.getMe(req.actor) });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  // One-time AGW Platform Owner bootstrap (atomic, locks after first owner)
  router.post('/bootstrap-owner', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const user = store.claimPlatformOwner(req.actor!);
      res.json({ success: true, user });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  // Immediate company self-registration for signed-in clients to talk directly with AGW
  router.post('/register-company', registerCompanyLimiter, requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const result = store.registerCompany(req.actor!, req.body || {});
      res.status(201).json({ success: true, ...result });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  // Scoped inbox listing (Client sees only their company thread; AGW sees assigned/managed clients)
  router.get('/inbox', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      res.json({ success: true, threads: store.getInbox(req.actor!) });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  // Direct two-way messaging inside an authorized workspace
  router.get('/workspaces/:workspaceId/messages', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      res.json({ success: true, messages: store.listMessages(req.actor!, req.params.workspaceId) });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.post('/workspaces/:workspaceId/messages', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const message = store.sendMessage(req.actor!, req.params.workspaceId, req.body || {});
      res.status(201).json({ success: true, message });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.post('/workspaces/:workspaceId/messages/read', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      res.json({ success: true, ...store.markMessagesRead(req.actor!, req.params.workspaceId) });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  // External client brand registration / onboarding request (rate-limited, private)
  router.post('/onboarding/requests', onboardingLimiter, optionalAuth, (req: AuthedRequest, res: Response) => {
    try {
      const result = store.submitOnboardingRequest(req.body || {}, req.actor);
      res.status(201).json({ success: true, ...result });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.get('/onboarding/requests', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      res.json({ success: true, requests: store.listOnboardingRequests(req.actor!) });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.post('/onboarding/requests/:id/review', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const { decision, note } = req.body || {};
      if (decision !== 'approve' && decision !== 'reject') {
        return res.status(400).json({ success: false, code: 'INVALID_DECISION', error: 'Decision must be approve or reject.' });
      }
      const result = store.reviewOnboardingRequest(req.actor!, req.params.id, decision, note);
      res.json({ success: true, ...result });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  // Invitations (hashed, single-use, expiring, idempotent)
  router.post('/invitations', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const result = store.createInvitation(req.actor!, req.body || {});
      res.status(201).json({ success: true, ...result });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.post('/invitations/accept', inviteAcceptLimiter, requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const { token } = req.body || {};
      const result = store.acceptInvitation(req.actor!, token);
      res.json({ success: true, ...result });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  // AGW Control Plane (platform metadata only — no client content bodies)
  router.get('/admin/overview', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      res.json({ success: true, ...store.getAdminOverview(req.actor!) });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.post('/admin/organizations', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const org = store.createOrganization(req.actor!, req.body || {});
      res.status(201).json({ success: true, organization: org });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.post('/admin/brands', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const result = store.createBrandWithWorkspace(req.actor!, req.body || {});
      res.status(201).json({ success: true, ...result });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.patch('/admin/workspaces/:id/status', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const { status } = req.body || {};
      if (!['active', 'pending_review', 'disabled', 'archived'].includes(status)) {
        return res.status(400).json({ success: false, code: 'INVALID_STATUS', error: 'Invalid workspace status.' });
      }
      const ws = store.updateWorkspaceStatus(req.actor!, req.params.id, status);
      res.json({ success: true, workspace: ws });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.post('/admin/memberships', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const membership = store.assignWorkspaceMembership(req.actor!, req.body || {});
      res.status(201).json({ success: true, membership });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.delete('/memberships/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const membership = store.revokeMembership(req.actor!, req.params.id);
      res.json({ success: true, membership });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.post('/admin/emergency-access', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const { workspaceId, reason, durationMinutes } = req.body || {};
      const grant = store.requestEmergencyAccess(req.actor!, workspaceId, reason, durationMinutes);
      res.status(201).json({ success: true, grant });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.get('/admin/audit', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const limit = Number(req.query.limit) || 100;
      res.json({ success: true, events: store.listAuditEvents(req.actor!, limit) });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.post('/admin/legacy/:id/assign', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const { workspaceId } = req.body || {};
      const record = store.assignLegacyRecord(req.actor!, req.params.id, workspaceId);
      res.json({ success: true, record });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  // Scoped Announcements
  router.get('/admin/announcements', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      res.json({ success: true, announcements: store.listAdminAnnouncements(req.actor!) });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.post('/admin/announcements/preview', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const { audienceType, targetIds } = req.body || {};
      const preview = store.previewAnnouncementAudience(req.actor!, audienceType, targetIds || []);
      res.json({ success: true, preview });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.post('/admin/announcements', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const announcement = store.createAnnouncement(req.actor!, req.body || {});
      res.status(201).json({ success: true, announcement });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.post('/admin/announcements/:id/publish', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const announcement = store.publishAnnouncement(req.actor!, req.params.id);
      res.json({ success: true, announcement });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.post('/admin/announcements/:id/retract', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const announcement = store.retractAnnouncement(req.actor!, req.params.id);
      res.json({ success: true, announcement });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  // Authorized Client / Assigned Staff Workspace Endpoints
  router.get('/workspaces', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const me = store.getMe(req.actor);
      res.json({ success: true, workspaces: me.workspaces });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.get('/workspaces/:workspaceId/summary', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const summary = store.getWorkspaceSummary(req.actor!, req.params.workspaceId);
      res.json({ success: true, ...summary });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.post('/workspaces/:workspaceId/projects', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const project = store.createProject(req.actor!, req.params.workspaceId, req.body || {});
      res.status(201).json({ success: true, project });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.post('/workspaces/:workspaceId/requests', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const request = store.createWorkRequest(req.actor!, req.params.workspaceId, req.body || {});
      res.status(201).json({ success: true, request });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.post('/workspaces/:workspaceId/requests/:requestId/versions', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const request = store.addDeliverableVersion(
        req.actor!,
        req.params.workspaceId,
        req.params.requestId,
        req.body || {}
      );
      res.json({ success: true, request });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.post('/workspaces/:workspaceId/requests/:requestId/approve', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const result = store.approveWorkRequest(
        req.actor!,
        req.params.workspaceId,
        req.params.requestId,
        req.body || {}
      );
      res.json({ success: true, ...result });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.patch('/workspaces/:workspaceId/requests/:requestId/status', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const { status } = req.body || {};
      const request = store.updateRequestStatus(
        req.actor!,
        req.params.workspaceId,
        req.params.requestId,
        status
      );
      res.json({ success: true, request });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.post('/workspaces/:workspaceId/announcements/:announcementId/reply', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const { content } = req.body || {};
      const reply = store.replyToAnnouncement(
        req.actor!,
        req.params.workspaceId,
        req.params.announcementId,
        content
      );
      res.status(201).json({ success: true, reply });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  // Scoped Search & Notifications
  router.get('/search', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      res.json({ success: true, ...store.search(req.actor!, q) });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.get('/notifications', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      res.json({ success: true, notifications: store.getNotifications(req.actor!) });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  // AGW Client Verification Codes (strictly distinct from Room meeting codes)
  router.post('/admin/agw-codes', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const result = store.issueAgwVerificationCode(req.actor!, req.body || {});
      res.status(201).json({ success: true, ...result });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.get('/admin/agw-codes', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      res.json({ success: true, codes: store.listAgwVerificationCodes(req.actor!) });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.post('/admin/agw-codes/:codeId/revoke', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const code = store.revokeAgwVerificationCode(req.actor!, req.params.codeId);
      res.json({ success: true, code });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.post('/admin/workspaces/:workspaceId/agw-revoke', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const workspace = store.revokeAgwClientAccess(req.actor!, req.params.workspaceId);
      res.json({ success: true, workspace });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.post('/agw-codes/redeem', agwCodeRedeemLimiter, requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const { workspaceId, code } = req.body || {};
      const result = store.redeemAgwVerificationCode(req.actor!, workspaceId, code);
      res.json({ success: true, ...result });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  // Optional Unlisted Public Profiles (default unlisted; field-level opt-in)
  router.get('/profile', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      res.json({ success: true, profile: store.getMyPublicProfile(req.actor!) });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.put('/profile', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      res.json({ success: true, profile: store.updateMyPublicProfile(req.actor!, req.body || {}) });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.get('/profiles/:slug', (req: express.Request, res: Response) => {
    try {
      const profile = store.getPublicProfileBySlug(req.params.slug);
      if (!profile) {
        return res.status(404).json({ success: false, code: 'PROFILE_NOT_FOUND', error: 'Profile not found or unlisted.' });
      }
      res.json({ success: true, profile });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  // Workspace Export & Confirmed Deletion Request
  router.get('/workspaces/:workspaceId/export', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const data = store.exportWorkspaceData(req.actor!, req.params.workspaceId);
      res.json({ success: true, export: data });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  router.post('/workspaces/:workspaceId/delete-request', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const { confirmName } = req.body || {};
      const result = store.requestWorkspaceDeletion(req.actor!, req.params.workspaceId, confirmName);
      res.json({ success: true, ...result });
    } catch (err) {
      handlePortalError(res, err);
    }
  });

  return router;
}
