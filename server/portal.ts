/**
 * ROOM by Armen GlobalWorks (AGW)
 * Server-Authoritative Multi-Tenant Portal Store & Capability-Based RBAC Engine
 *
 * Design guarantees:
 * - Zero fake/sample organizations, brands, users, or records.
 * - Platform roles (platform_owner / platform_admin) manage platform metadata,
 *   staff assignments, and onboarding — they do NOT implicitly read private
 *   client workspace messages/files/requests without explicit workspace membership
 *   or a time-limited, reason-logged EmergencyAccessGrant.
 * - Every read, mutation, search, announcement delivery, and reply validates the
 *   authenticated actor's active membership against the target workspaceId.
 * - Invitation tokens are stored strictly as SHA-256 hashes (single-use, expiring).
 * - Audit logs record actor, action, scope, target, and outcome without logging
 *   message bodies, file bytes, or secrets.
 */

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  AgwAvailabilityInfo,
  AgwVerificationCode,
  AnnouncementAudienceType,
  AnnouncementReply,
  ApprovalRecord,
  AuditEvent,
  ClientFacingAnnouncement,
  DeliverableVersion,
  EmergencyAccessGrant,
  InboxThreadSummary,
  LegacyQuarantineRecord,
  LifecycleStatus,
  OnboardingRequest,
  PlatformCapability,
  PlatformRole,
  PortalAnnouncement,
  PortalBrand,
  PortalInvitation,
  PortalMeResponse,
  PortalMembership,
  PortalMessage,
  PortalNotification,
  PortalOrganization,
  PortalProject,
  PortalUser,
  PortalWorkspace,
  PublicProfile,
  PublicProfileView,
  StaffAvailabilityStatus,
  WorkRequest,
  WorkRequestStatus,
  WorkspaceCapability,
  WorkspaceRole,
} from '../src/types/portal';
import { MAX_WORKSPACE_MEMBERS } from '../src/types/portal';
import { getServerFeatureFlags, isServerFeatureEnabled } from './featureFlags';
import type { VerifiedActor } from './auth';

export class PortalError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const PLATFORM_ROLE_CAPABILITIES: Record<PlatformRole, PlatformCapability[]> = {
  platform_owner: [
    'platform:settings',
    'staff:manage',
    'staff:assign',
    'org:manage',
    'brand:create',
    'brand:manage',
    'onboarding:review',
    'announcements:all_brands',
    'announcements:manage',
    'agw_codes:issue',
    'agw_codes:revoke',
    'agw_codes:list',
    'client_channel:respond',
    'audit:read',
    'emergency_access:request',
    'legacy:quarantine_manage',
  ],
  platform_admin: [
    'staff:assign',
    'org:manage',
    'brand:create',
    'brand:manage',
    'onboarding:review',
    'announcements:manage',
    'agw_codes:issue',
    'agw_codes:revoke',
    'agw_codes:list',
    'client_channel:respond',
    'audit:read',
    'legacy:quarantine_manage',
  ],
  // Scoped AGW staff role (e.g., Ray Johns: Editor at Armen VisualWorks · Acting Manager at Armen GlobalWorks)
  acting_manager: [
    'agw_codes:issue',
    'agw_codes:list',
    'client_channel:respond',
    'announcements:manage',
  ],
  announcements_manager: [
    'announcements:manage',
    'announcements:all_brands',
  ],
  none: [],
};

const WORKSPACE_ROLE_CAPABILITIES: Record<WorkspaceRole, WorkspaceCapability[]> = {
  account_lead: [
    'workspace:read',
    'members:manage',
    'projects:manage',
    'messages:read',
    'messages:send',
    'internal_notes:read',
    'internal_notes:write',
    'files:upload',
    'files:download',
    'requests:create',
    'requests:respond',
    'keep:read_shared',
    'keep:write_shared',
    'keep:read_internal',
    'keep:write_internal',
    'announcements:create',
    'announcements:publish',
    'meetings:create',
    'meetings:manage',
    'exports:run',
    'audit:read',
  ],
  specialist: [
    'workspace:read',
    'messages:read',
    'messages:send',
    'internal_notes:read',
    'internal_notes:write',
    'files:upload',
    'files:download',
    'requests:create',
    'requests:respond',
    'keep:read_shared',
    'keep:write_shared',
    'keep:read_internal',
    'keep:write_internal',
    'meetings:create',
  ],
  reviewer: [
    'workspace:read',
    'messages:read',
    'internal_notes:read',
    'files:download',
    'keep:read_shared',
    'keep:read_internal',
  ],
  // General brand workspace roles (server-enforced deny-by-default)
  owner: [
    'workspace:read',
    'workspace:settings',
    'workspace:export',
    'workspace:delete',
    'members:manage',
    'projects:manage',
    'messages:read',
    'messages:send',
    'files:upload',
    'files:download',
    'requests:create',
    'requests:respond',
    'requests:approve',
    'agw_channel:redeem',
    'keep:read_shared',
    'keep:write_shared',
    'meetings:create',
    'meetings:manage',
    'exports:run',
    'audit:read',
  ],
  admin: [
    'workspace:read',
    'workspace:settings',
    'workspace:export',
    'members:manage',
    'projects:manage',
    'messages:read',
    'messages:send',
    'files:upload',
    'files:download',
    'requests:create',
    'requests:respond',
    'requests:approve',
    'agw_channel:redeem',
    'keep:read_shared',
    'keep:write_shared',
    'meetings:create',
    'exports:run',
  ],
  editor: [
    'workspace:read',
    'projects:manage',
    'messages:read',
    'messages:send',
    'files:upload',
    'files:download',
    'requests:create',
    'requests:respond',
    'keep:read_shared',
    'keep:write_shared',
    'meetings:create',
  ],
  member: [
    'workspace:read',
    'messages:read',
    'messages:send',
    'files:upload',
    'files:download',
    'requests:respond',
    'keep:read_shared',
    'keep:write_shared',
  ],
  viewer: [
    'workspace:read',
    'messages:read',
    'files:download',
    'keep:read_shared',
  ],
  // Backward-compatible client role aliases
  client_admin: [
    'workspace:read',
    'workspace:settings',
    'workspace:export',
    'members:manage',
    'projects:manage',
    'messages:read',
    'messages:send',
    'files:upload',
    'files:download',
    'requests:respond',
    'requests:approve',
    'agw_channel:redeem',
    'keep:read_shared',
    'keep:write_shared',
    'meetings:create',
    'exports:run',
  ],
  client_collaborator: [
    'workspace:read',
    'messages:read',
    'messages:send',
    'files:upload',
    'files:download',
    'requests:respond',
    'keep:read_shared',
    'keep:write_shared',
  ],
  client_approver: [
    'workspace:read',
    'messages:read',
    'messages:send',
    'files:download',
    'requests:respond',
    'requests:approve',
    'keep:read_shared',
  ],
  client_readonly: [
    'workspace:read',
    'messages:read',
    'files:download',
    'keep:read_shared',
  ],
};

const VALID_CLIENT_ROLES = new Set<string>([
  'owner',
  'admin',
  'editor',
  'member',
  'viewer',
  'client_admin',
  'client_collaborator',
  'client_approver',
  'client_readonly',
]);

const EMERGENCY_CAPABILITIES: WorkspaceCapability[] = [
  'workspace:read',
  'messages:read',
  'files:download',
  'keep:read_shared',
  'audit:read',
];

const ALLOWED_REQUEST_TRANSITIONS: Record<WorkRequestStatus, WorkRequestStatus[]> = {
  draft: ['awaiting_client', 'awaiting_agw', 'in_progress', 'cancelled'],
  awaiting_client: ['awaiting_agw', 'in_progress', 'approved', 'blocked', 'completed', 'cancelled'],
  awaiting_agw: ['awaiting_client', 'in_progress', 'blocked', 'completed', 'cancelled'],
  in_progress: ['awaiting_client', 'awaiting_agw', 'blocked', 'completed', 'cancelled'],
  approved: ['awaiting_client', 'in_progress', 'completed', 'cancelled'],
  blocked: ['awaiting_client', 'awaiting_agw', 'in_progress', 'cancelled'],
  completed: ['in_progress'],
  cancelled: ['draft'],
};

interface PortalStoreState {
  users: PortalUser[];
  organizations: PortalOrganization[];
  brands: PortalBrand[];
  workspaces: PortalWorkspace[];
  projects: PortalProject[];
  memberships: PortalMembership[];
  invitations: PortalInvitation[];
  onboardingRequests: OnboardingRequest[];
  workRequests: WorkRequest[];
  announcements: PortalAnnouncement[];
  announcementReplies: AnnouncementReply[];
  messages: PortalMessage[];
  emergencyGrants: EmergencyAccessGrant[];
  auditEvents: AuditEvent[];
  notifications: PortalNotification[];
  legacyQuarantine: LegacyQuarantineRecord[];
  agwVerificationCodes: AgwVerificationCode[];
  publicProfiles: PublicProfile[];
}

function emptyState(): PortalStoreState {
  return {
    users: [],
    organizations: [],
    brands: [],
    workspaces: [],
    projects: [],
    memberships: [],
    invitations: [],
    onboardingRequests: [],
    workRequests: [],
    announcements: [],
    announcementReplies: [],
    messages: [],
    emergencyGrants: [],
    auditEvents: [],
    notifications: [],
    legacyQuarantine: [],
    agwVerificationCodes: [],
    publicProfiles: [],
  };
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'item';
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export interface PortalStoreOptions {
  filePath?: string; // Omit or pass ':memory:' for ephemeral test isolation
  ownerEmailOverride?: string;
}

export class PortalStore {
  private state: PortalStoreState;
  private filePath: string | null;
  private ownerEmailEnv: string;

  constructor(options?: PortalStoreOptions) {
    if (options?.filePath === ':memory:') {
      this.filePath = null;
    } else {
      this.filePath = options?.filePath || path.join(process.cwd(), '.data', 'portal-store.json');
    }
    this.ownerEmailEnv = (options?.ownerEmailOverride ?? process.env.AGW_OWNER_EMAIL ?? '').trim().toLowerCase();
    this.state = this.loadState();
  }

  private loadState(): PortalStoreState {
    if (!this.filePath) return emptyState();
    try {
      if (!fs.existsSync(this.filePath)) return emptyState();
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PortalStoreState>;
      return { ...emptyState(), ...parsed };
    } catch {
      return emptyState();
    }
  }

  private persist(): void {
    if (!this.filePath) return;
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      }
      const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(this.state, null, 2), { mode: 0o600 });
      fs.renameSync(tmpPath, this.filePath);
    } catch (err) {
      console.warn('[PortalStore] Persistence warning:', err);
    }
  }

  private recordAudit(event: Omit<AuditEvent, 'id' | 'createdAt'>): AuditEvent {
    const entry: AuditEvent = {
      id: makeId('aud'),
      createdAt: new Date().toISOString(),
      ...event,
    };
    this.state.auditEvents.unshift(entry);
    if (this.state.auditEvents.length > 2000) {
      this.state.auditEvents.length = 2000;
    }
    this.persist();
    return entry;
  }

  private notify(entry: Omit<PortalNotification, 'id' | 'createdAt' | 'read'>): void {
    this.state.notifications.unshift({
      id: makeId('ntf'),
      read: false,
      createdAt: new Date().toISOString(),
      ...entry,
    });
    if (this.state.notifications.length > 2000) {
      this.state.notifications.length = 2000;
    }
  }

  // ------------------------------------------------------------------
  // User Identity & Bootstrap
  // ------------------------------------------------------------------

  upsertUserFromActor(actor: VerifiedActor): PortalUser {
    const existing = this.state.users.find((u) => u.id === actor.uid);
    const now = new Date().toISOString();
    if (existing) {
      existing.email = actor.email || existing.email;
      existing.displayName = actor.displayName || existing.displayName;
      existing.avatar = actor.avatar || existing.avatar;
      existing.emailVerified = actor.emailVerified || existing.emailVerified;
      existing.updatedAt = now;
      this.persist();
      return existing;
    }
    const user: PortalUser = {
      id: actor.uid,
      email: actor.email,
      displayName: actor.displayName || 'User',
      avatar: actor.avatar,
      emailVerified: actor.emailVerified,
      isStaff: false,
      platformRole: 'none',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };
    this.state.users.push(user);
    this.persist();
    return user;
  }

  private assertActiveUser(actor: VerifiedActor): PortalUser {
    const user = this.upsertUserFromActor(actor);
    if (user.status !== 'active') {
      throw new PortalError(403, 'ACCOUNT_DISABLED', 'This account has been disabled.');
    }
    return user;
  }

  hasPlatformOwner(): boolean {
    return this.state.users.some((u) => u.platformRole === 'platform_owner' && u.status === 'active');
  }

  canClaimOwner(actor: VerifiedActor): boolean {
    if (this.hasPlatformOwner()) return false;
    if (this.ownerEmailEnv) {
      return actor.emailVerified && actor.email.toLowerCase() === this.ownerEmailEnv;
    }
    return actor.emailVerified;
  }

  claimPlatformOwner(actor: VerifiedActor): PortalUser {
    const user = this.assertActiveUser(actor);
    if (this.hasPlatformOwner()) {
      throw new PortalError(409, 'OWNER_ALREADY_EXISTS', 'An AGW platform owner has already been configured.');
    }
    if (!this.canClaimOwner(actor)) {
      this.recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: 'platform.claim_owner',
        scopeType: 'platform',
        outcome: 'deny',
        summary: 'Unauthorized attempt to claim platform owner role.',
      });
      throw new PortalError(403, 'OWNER_CLAIM_FORBIDDEN', 'This account is not permitted to claim platform ownership.');
    }
    user.platformRole = 'platform_owner';
    user.isStaff = true;
    user.staffTitle = user.staffTitle || 'Owner';
    user.staffSecondaryTitle = user.staffSecondaryTitle || 'Armen GlobalWorks';
    user.availability = user.availability || 'queued';
    user.updatedAt = new Date().toISOString();

    // Ensure AGW master workspace exists with explicit owner membership
    // IMPORTANT: General founder workspaces are NOT silently connected to AGW.
    const existingMaster = this.state.workspaces.find((w) => w.kind === 'agw_master');
    if (!existingMaster) {
      const now = user.updatedAt;
      const orgId = makeId('org');
      const brandId = makeId('brd');
      const wsId = makeId('ws');
      this.state.organizations.push({
        id: orgId,
        name: 'Armen GlobalWorks',
        slug: 'armen-globalworks',
        primaryContactEmail: user.email,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      });
      this.state.workspaces.push({
        id: wsId,
        kind: 'agw_master',
        organizationId: orgId,
        brandId,
        name: 'Armen GlobalWorks',
        status: 'active',
        clientInternalDiscussionEnabled: true,
        memberLimit: MAX_WORKSPACE_MEMBERS,
        agwVerified: true,
        agwChannelActive: false,
        createdAt: now,
        updatedAt: now,
      });
      this.state.brands.push({
        id: brandId,
        organizationId: orgId,
        workspaceId: wsId,
        name: 'Armen GlobalWorks',
        slug: 'armen-globalworks',
        status: 'active',
        createdAt: now,
        updatedAt: now,
      });
      this.state.memberships.push({
        id: makeId('mem'),
        userId: user.id,
        userEmail: user.email,
        userDisplayName: user.displayName,
        scopeType: 'workspace',
        scopeId: wsId,
        workspaceId: wsId,
        organizationId: orgId,
        actorType: 'agw_staff',
        role: 'owner',
        status: 'active',
        grantedBy: user.id,
        createdAt: now,
      });
    }

    this.recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'platform.claim_owner',
      scopeType: 'platform',
      targetType: 'user',
      targetId: user.id,
      outcome: 'allow',
      summary: 'Initial AGW platform owner role claimed (no silent access granted to general brand workspaces).',
    });
    this.persist();
    return user;
  }

  getPlatformCapabilities(user: PortalUser): PlatformCapability[] {
    if (user.status !== 'active') return [];
    return PLATFORM_ROLE_CAPABILITIES[user.platformRole] || [];
  }

  private assertPlatformCapability(actor: VerifiedActor, cap: PlatformCapability): PortalUser {
    const user = this.assertActiveUser(actor);
    const caps = this.getPlatformCapabilities(user);
    if (!caps.includes(cap)) {
      this.recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: `platform.require:${cap}`,
        scopeType: 'platform',
        outcome: 'deny',
        summary: `Denied missing platform capability: ${cap}`,
      });
      throw new PortalError(403, 'FORBIDDEN', 'You do not have permission for this platform action.');
    }
    return user;
  }

  private getActiveEmergencyGrant(userId: string, workspaceId: string): EmergencyAccessGrant | undefined {
    const now = Date.now();
    return this.state.emergencyGrants.find(
      (g) =>
        g.actorUserId === userId &&
        g.workspaceId === workspaceId &&
        !g.revokedAt &&
        new Date(g.expiresAt).getTime() > now
    );
  }

  /**
   * Resolves effective workspace access strictly from explicit membership or
   * an active, reason-logged emergency access grant.
   * NOTE: Platform owner/admin roles DO NOT silently grant workspace content access.
   */
  resolveWorkspaceAccess(
    user: PortalUser,
    workspaceId: string
  ): {
    workspace: PortalWorkspace;
    brand: PortalBrand;
    organization: PortalOrganization;
    role: WorkspaceRole | 'emergency_access';
    actorType: 'agw_staff' | 'client' | 'emergency';
    capabilities: WorkspaceCapability[];
    isEmergencyAccess: boolean;
  } | null {
    if (user.status !== 'active') return null;

    const workspace = this.state.workspaces.find((w) => w.id === workspaceId);
    if (!workspace) return null;
    const brand = this.state.brands.find((b) => b.id === workspace.brandId);
    const organization = this.state.organizations.find((o) => o.id === workspace.organizationId);
    if (!brand || !organization) return null;

    // Disabled workspaces reject access for clients; emergency access also denied on archived unless needed
    const membership = this.state.memberships.find(
      (m) =>
        m.userId === user.id &&
        m.status === 'active' &&
        (m.scopeType === 'workspace' && m.scopeId === workspaceId)
    );

    if (membership) {
      if (workspace.status === 'disabled' && membership.actorType === 'client') {
        return null;
      }
      return {
        workspace,
        brand,
        organization,
        role: membership.role,
        actorType: membership.actorType,
        capabilities: WORKSPACE_ROLE_CAPABILITIES[membership.role] || [],
        isEmergencyAccess: false,
      };
    }

    const grant = this.getActiveEmergencyGrant(user.id, workspaceId);
    if (grant && user.isStaff) {
      return {
        workspace,
        brand,
        organization,
        role: 'emergency_access',
        actorType: 'emergency',
        capabilities: EMERGENCY_CAPABILITIES,
        isEmergencyAccess: true,
      };
    }

    return null;
  }

  private assertWorkspaceCapability(
    actor: VerifiedActor,
    workspaceId: string,
    cap: WorkspaceCapability
  ) {
    const user = this.assertActiveUser(actor);
    const access = this.resolveWorkspaceAccess(user, workspaceId);
    if (!access || !access.capabilities.includes(cap)) {
      this.recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: `workspace.require:${cap}`,
        scopeType: 'workspace',
        scopeId: workspaceId,
        outcome: 'deny',
        summary: `Denied access or missing capability (${cap}) for workspace.`,
      });
      // Uniform 403/404 protection to avoid revealing unauthorized tenant existence
      throw new PortalError(403, 'WORKSPACE_ACCESS_DENIED', 'Access denied for this client space.');
    }
    return { user, access };
  }

  private countWorkspaceSeats(workspaceId: string): {
    activeMembers: number;
    pendingInvites: number;
    total: number;
    limit: number;
  } {
    const ws = this.state.workspaces.find((w) => w.id === workspaceId);
    const limit = ws?.memberLimit || MAX_WORKSPACE_MEMBERS;
    const now = Date.now();
    const activeMembers = this.state.memberships.filter(
      (m) => m.workspaceId === workspaceId && m.actorType === 'client' && m.status === 'active'
    ).length;
    const pendingInvites = this.state.invitations.filter(
      (i) =>
        i.scopeType === 'workspace' &&
        i.scopeId === workspaceId &&
        i.actorType === 'client' &&
        i.status === 'pending' &&
        new Date(i.expiresAt).getTime() > now
    ).length;
    return { activeMembers, pendingInvites, total: activeMembers + pendingInvites, limit };
  }

  private getPublicFeatureFlags() {
    const flags = getServerFeatureFlags();
    const compact: Record<string, { enabled: boolean; stage: 'live' | 'beta' | 'planned'; label: string }> = {};
    for (const key of Object.keys(flags) as Array<keyof typeof flags>) {
      compact[key] = {
        enabled: flags[key].enabled,
        stage: flags[key].stage,
        label: flags[key].label,
      };
    }
    return compact;
  }

  getMe(actor: VerifiedActor | undefined): PortalMeResponse {
    const featureFlags = this.getPublicFeatureFlags();
    if (!actor) {
      return {
        authenticated: false,
        needsOwnerBootstrap: !this.hasPlatformOwner(),
        canClaimOwner: false,
        user: null,
        platformCapabilities: [],
        workspaces: [],
        unreadNotifications: 0,
        featureFlags,
      };
    }
    const user = this.upsertUserFromActor(actor);
    const workspaces = this.state.workspaces
      .map((w) => {
        const access = this.resolveWorkspaceAccess(user, w.id);
        if (!access) return null;
        const seats = this.countWorkspaceSeats(w.id);
        return {
          workspace: access.workspace,
          brand: access.brand,
          organizationName: access.organization.name,
          role: access.role,
          actorType: access.actorType,
          capabilities: access.capabilities,
          isEmergencyAccess: access.isEmergencyAccess,
          memberCount: seats.activeMembers,
          pendingInviteCount: seats.pendingInvites,
          memberLimit: seats.limit,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    const unreadNotifications = this.state.notifications.filter(
      (n) => n.recipientUserId === user.id && !n.read
    ).length;

    return {
      authenticated: true,
      needsOwnerBootstrap: !this.hasPlatformOwner(),
      canClaimOwner: this.canClaimOwner(actor),
      user,
      platformCapabilities: this.getPlatformCapabilities(user),
      workspaces,
      unreadNotifications,
      featureFlags,
    };
  }

  // ------------------------------------------------------------------
  // Organizations, Brands, Workspaces (1:1 Brand <-> Workspace)
  // ------------------------------------------------------------------

  createOrganization(
    actor: VerifiedActor,
    input: { name: string; primaryContactEmail?: string }
  ): PortalOrganization {
    const user = this.assertPlatformCapability(actor, 'org:manage');
    const name = sanitizeText(input.name, 120);
    if (!name) throw new PortalError(400, 'INVALID_NAME', 'Organization name is required.');

    const now = new Date().toISOString();
    const org: PortalOrganization = {
      id: makeId('org'),
      name,
      slug: slugify(name),
      primaryContactEmail: sanitizeText(input.primaryContactEmail, 160).toLowerCase() || undefined,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };
    this.state.organizations.push(org);
    this.recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'organization.create',
      scopeType: 'organization',
      scopeId: org.id,
      targetType: 'organization',
      targetId: org.id,
      outcome: 'allow',
      summary: `Created client organization "${org.name}".`,
    });
    this.persist();
    return org;
  }

  createBrandWithWorkspace(
    actor: VerifiedActor,
    input: { organizationId: string; name: string; description?: string; assignCreatorAsLead?: boolean }
  ): { brand: PortalBrand; workspace: PortalWorkspace } {
    const user = this.assertPlatformCapability(actor, 'brand:create');
    const org = this.state.organizations.find((o) => o.id === input.organizationId);
    if (!org) throw new PortalError(404, 'ORG_NOT_FOUND', 'Organization not found.');

    const name = sanitizeText(input.name, 120);
    if (!name) throw new PortalError(400, 'INVALID_NAME', 'Brand name is required.');
    const slug = slugify(name);

    const dup = this.state.brands.find((b) => b.organizationId === org.id && b.slug === slug);
    if (dup) {
      throw new PortalError(409, 'DUPLICATE_BRAND', 'A brand with this name already exists in this organization.');
    }

    const now = new Date().toISOString();
    const brandId = makeId('brd');
    const workspaceId = makeId('ws');

    const workspace: PortalWorkspace = {
      id: workspaceId,
      kind: 'client_brand',
      organizationId: org.id,
      brandId,
      name,
      status: 'active',
      clientInternalDiscussionEnabled: false,
      memberLimit: MAX_WORKSPACE_MEMBERS,
      agwVerified: false,
      agwChannelActive: false,
      createdAt: now,
      updatedAt: now,
    };

    const brand: PortalBrand = {
      id: brandId,
      organizationId: org.id,
      workspaceId,
      name,
      slug,
      status: 'active',
      description: sanitizeText(input.description, 400) || undefined,
      createdAt: now,
      updatedAt: now,
    };

    this.state.workspaces.push(workspace);
    this.state.brands.push(brand);

    // Explicitly assign creator only when requested (never silently expose all brands)
    if (input.assignCreatorAsLead) {
      this.state.memberships.push({
        id: makeId('mem'),
        userId: user.id,
        userEmail: user.email,
        userDisplayName: user.displayName,
        scopeType: 'workspace',
        scopeId: workspaceId,
        workspaceId,
        organizationId: org.id,
        actorType: 'agw_staff',
        role: 'account_lead',
        status: 'active',
        grantedBy: user.id,
        createdAt: now,
      });
    }

    this.recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'brand.create',
      scopeType: 'workspace',
      scopeId: workspaceId,
      targetType: 'brand',
      targetId: brandId,
      outcome: 'allow',
      summary: `Created brand "${brand.name}" with private workspace.`,
    });
    this.persist();
    return { brand, workspace };
  }

  updateWorkspaceStatus(
    actor: VerifiedActor,
    workspaceId: string,
    status: LifecycleStatus
  ): PortalWorkspace {
    const user = this.assertPlatformCapability(actor, 'brand:manage');
    const ws = this.state.workspaces.find((w) => w.id === workspaceId);
    if (!ws) throw new PortalError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');

    ws.status = status;
    ws.updatedAt = new Date().toISOString();
    const brand = this.state.brands.find((b) => b.id === ws.brandId);
    if (brand) {
      brand.status = status;
      brand.updatedAt = ws.updatedAt;
    }
    this.recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'workspace.status_change',
      scopeType: 'workspace',
      scopeId: workspaceId,
      targetType: 'workspace',
      targetId: workspaceId,
      outcome: 'allow',
      summary: `Changed workspace status to "${status}".`,
    });
    this.persist();
    return ws;
  }

  // ------------------------------------------------------------------
  // Onboarding Requests (Public / External Client Registration)
  // ------------------------------------------------------------------

  submitOnboardingRequest(
    input: {
      organizationName: string;
      brandName: string;
      contactName: string;
      contactEmail: string;
      engagementSummary?: string;
    },
    actor?: VerifiedActor
  ): { id: string; status: 'pending'; submittedAt: string; message: string } {
    const organizationName = sanitizeText(input.organizationName, 120);
    const brandName = sanitizeText(input.brandName, 120);
    const contactName = sanitizeText(input.contactName, 120);
    const contactEmail = sanitizeText(input.contactEmail, 160).toLowerCase();
    const engagementSummary = sanitizeText(input.engagementSummary, 600);

    if (!organizationName || !brandName || !contactName || !contactEmail || !contactEmail.includes('@')) {
      throw new PortalError(
        400,
        'INVALID_ONBOARDING_INPUT',
        'Organization name, brand name, contact name, and a valid email are required.'
      );
    }

    // Store request without disclosing whether another brand with a similar name exists
    const reqRecord: OnboardingRequest = {
      id: makeId('onb'),
      organizationName,
      brandName,
      contactName,
      contactEmail,
      requesterUserId: actor?.uid,
      engagementSummary,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    this.state.onboardingRequests.unshift(reqRecord);

    this.recordAudit({
      actorId: actor?.uid || 'external_registrant',
      actorEmail: contactEmail,
      action: 'onboarding.request_submitted',
      scopeType: 'platform',
      targetType: 'onboarding_request',
      targetId: reqRecord.id,
      outcome: 'allow',
      summary: `Brand onboarding request submitted for "${brandName}".`,
    });
    this.persist();

    return {
      id: reqRecord.id,
      status: 'pending',
      submittedAt: reqRecord.createdAt,
      message: 'Your request has been received. AGW will review and activate your private client space.',
    };
  }

  listOnboardingRequests(actor: VerifiedActor): OnboardingRequest[] {
    this.assertPlatformCapability(actor, 'onboarding:review');
    return this.state.onboardingRequests;
  }

  reviewOnboardingRequest(
    actor: VerifiedActor,
    requestId: string,
    decision: 'approve' | 'reject',
    note?: string
  ): {
    request: OnboardingRequest;
    organization?: PortalOrganization;
    brand?: PortalBrand;
    workspace?: PortalWorkspace;
    invitationToken?: string;
  } {
    const user = this.assertPlatformCapability(actor, 'onboarding:review');
    const reqRecord = this.state.onboardingRequests.find((r) => r.id === requestId);
    if (!reqRecord) throw new PortalError(404, 'ONBOARDING_NOT_FOUND', 'Onboarding request not found.');
    if (reqRecord.status !== 'pending') {
      throw new PortalError(409, 'ALREADY_REVIEWED', 'This onboarding request has already been reviewed.');
    }

    const now = new Date().toISOString();
    reqRecord.reviewedBy = user.id;
    reqRecord.reviewedAt = now;
    reqRecord.reviewNote = sanitizeText(note, 400) || undefined;

    if (decision === 'reject') {
      reqRecord.status = 'rejected';
      this.recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: 'onboarding.reject',
        scopeType: 'platform',
        targetType: 'onboarding_request',
        targetId: reqRecord.id,
        outcome: 'allow',
        summary: `Rejected onboarding request for "${reqRecord.brandName}".`,
      });
      this.persist();
      return { request: reqRecord };
    }

    // Approve -> create Organization + Brand + 1:1 Workspace + first client_admin invitation/membership
    const orgSlug = slugify(reqRecord.organizationName);
    let org = this.state.organizations.find((o) => o.slug === orgSlug);
    if (!org) {
      org = {
        id: makeId('org'),
        name: reqRecord.organizationName,
        slug: orgSlug,
        primaryContactEmail: reqRecord.contactEmail,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      };
      this.state.organizations.push(org);
    }

    const brandId = makeId('brd');
    const workspaceId = makeId('ws');
    const workspace: PortalWorkspace = {
      id: workspaceId,
      kind: 'client_brand',
      organizationId: org.id,
      brandId,
      name: reqRecord.brandName,
      status: 'active',
      clientInternalDiscussionEnabled: false,
      memberLimit: MAX_WORKSPACE_MEMBERS,
      agwVerified: false,
      agwChannelActive: false,
      createdAt: now,
      updatedAt: now,
    };
    const brand: PortalBrand = {
      id: brandId,
      organizationId: org.id,
      workspaceId,
      name: reqRecord.brandName,
      slug: slugify(reqRecord.brandName),
      status: 'active',
      description: reqRecord.engagementSummary || undefined,
      createdAt: now,
      updatedAt: now,
    };
    this.state.workspaces.push(workspace);
    this.state.brands.push(brand);

    // Explicitly grant requesting verified user client_admin if known; always generate invite token for safety
    let invitationToken: string | undefined;
    if (reqRecord.requesterUserId) {
      const reqUser = this.state.users.find((u) => u.id === reqRecord.requesterUserId);
      if (reqUser) {
        this.state.memberships.push({
          id: makeId('mem'),
          userId: reqUser.id,
          userEmail: reqUser.email,
          userDisplayName: reqUser.displayName,
          scopeType: 'workspace',
          scopeId: workspaceId,
          workspaceId,
          organizationId: org.id,
          actorType: 'client',
          role: 'client_admin',
          status: 'active',
          grantedBy: user.id,
          createdAt: now,
        });
        this.notify({
          recipientUserId: reqUser.id,
          workspaceId,
          kind: 'access_change',
          title: `Your client space for ${brand.name} is now active.`,
          targetRoute: `/portal?workspace=${workspaceId}`,
        });
      }
    } else {
      const invite = this.createInvitationInternal(user, {
        email: reqRecord.contactEmail,
        scopeType: 'workspace',
        scopeId: workspaceId,
        actorType: 'client',
        role: 'client_admin',
        expiresInHours: 168,
      });
      invitationToken = invite.rawToken;
    }

    reqRecord.status = 'approved';
    reqRecord.createdOrganizationId = org.id;
    reqRecord.createdBrandId = brand.id;
    reqRecord.createdWorkspaceId = workspace.id;

    this.recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'onboarding.approve',
      scopeType: 'workspace',
      scopeId: workspaceId,
      targetType: 'onboarding_request',
      targetId: reqRecord.id,
      outcome: 'allow',
      summary: `Approved onboarding for "${brand.name}" and provisioned private workspace.`,
    });
    this.persist();
    return { request: reqRecord, organization: org, brand, workspace, invitationToken };
  }

  // ------------------------------------------------------------------
  // Memberships & Invitations (Individual Accounts, Prompt Revocation)
  // ------------------------------------------------------------------

  private createInvitationInternal(
    inviter: PortalUser,
    input: {
      email: string;
      scopeType: 'platform' | 'workspace' | 'project';
      scopeId: string;
      actorType: 'agw_staff' | 'client';
      role: PlatformRole | WorkspaceRole;
      expiresInHours?: number;
    }
  ): { invitation: PortalInvitation; rawToken: string } {
    const email = sanitizeText(input.email, 160).toLowerCase();
    if (!email || !email.includes('@')) {
      throw new PortalError(400, 'INVALID_EMAIL', 'A valid recipient email is required.');
    }
    const rawToken = `rm_inv_${crypto.randomBytes(18).toString('base64url')}`;
    const now = new Date();
    const expires = new Date(now.getTime() + (input.expiresInHours || 72) * 60 * 60 * 1000);

    const invitation: PortalInvitation = {
      id: makeId('inv'),
      tokenHash: hashToken(rawToken),
      email,
      scopeType: input.scopeType,
      scopeId: input.scopeId,
      actorType: input.actorType,
      role: input.role,
      status: 'pending',
      invitedBy: inviter.id,
      createdAt: now.toISOString(),
      expiresAt: expires.toISOString(),
    };
    this.state.invitations.unshift(invitation);
    return { invitation, rawToken };
  }

  createInvitation(
    actor: VerifiedActor,
    input: {
      email: string;
      scopeType: 'platform' | 'workspace';
      scopeId: string;
      actorType: 'agw_staff' | 'client';
      role: PlatformRole | WorkspaceRole;
      expiresInHours?: number;
    }
  ): { invitation: Omit<PortalInvitation, 'tokenHash'>; rawToken: string } {
    let inviter: PortalUser;

    if (input.scopeType === 'platform') {
      inviter = this.assertPlatformCapability(actor, 'staff:manage');
      if (input.actorType !== 'agw_staff') {
        throw new PortalError(400, 'INVALID_ACTOR_TYPE', 'Platform invitations must be for AGW staff.');
      }
      if (input.role === 'platform_owner') {
        throw new PortalError(403, 'FORBIDDEN', 'Platform ownership cannot be granted via routine invitation.');
      }
    } else {
      const ws = this.state.workspaces.find((w) => w.id === input.scopeId);
      if (!ws) throw new PortalError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');

      const actorUser = this.assertActiveUser(actor);
      const platformCaps = this.getPlatformCapabilities(actorUser);
      const canAssignStaff = platformCaps.includes('staff:assign');
      const wsAccess = this.resolveWorkspaceAccess(actorUser, input.scopeId);
      const canManageMembers = Boolean(wsAccess && wsAccess.capabilities.includes('members:manage'));

      if (input.actorType === 'agw_staff' && !canAssignStaff) {
        throw new PortalError(403, 'FORBIDDEN', 'Only authorized AGW administrators can invite staff to workspaces.');
      }
      if (input.actorType === 'client' && !canManageMembers && !canAssignStaff) {
        throw new PortalError(403, 'FORBIDDEN', 'You do not have permission to invite members to this space.');
      }
      // Client admins/owners can only invite client roles, never AGW staff roles
      if (input.actorType === 'client' && !VALID_CLIENT_ROLES.has(input.role)) {
        throw new PortalError(400, 'INVALID_ROLE', 'Invalid workspace role specified.');
      }
      // Enforce 10-person cap (active members + non-expired pending invites)
      if (input.actorType === 'client') {
        const seats = this.countWorkspaceSeats(input.scopeId);
        if (seats.total >= seats.limit) {
          throw new PortalError(
            409,
            'WORKSPACE_MEMBER_LIMIT',
            `This workspace has reached the ${seats.limit}-person limit (${seats.activeMembers} active, ${seats.pendingInvites} pending invites). Remove a member or revoke a pending invite first.`
          );
        }
      }
      inviter = actorUser;
    }

    const { invitation, rawToken } = this.createInvitationInternal(inviter, input);
    this.recordAudit({
      actorId: inviter.id,
      actorEmail: inviter.email,
      action: 'invitation.create',
      scopeType: input.scopeType,
      scopeId: input.scopeId,
      targetType: 'invitation',
      targetId: invitation.id,
      outcome: 'allow',
      summary: `Created ${input.actorType} invitation (${input.role}).`,
    });
    this.persist();

    const { tokenHash: _hidden, ...safeInvitation } = invitation;
    return { invitation: safeInvitation, rawToken };
  }

  acceptInvitation(
    actor: VerifiedActor,
    rawToken: string
  ): { invitationId: string; status: 'accepted'; scopeType: string; scopeId: string; role: string } {
    const user = this.assertActiveUser(actor);
    const token = sanitizeText(rawToken, 200);
    if (!token) throw new PortalError(400, 'INVALID_TOKEN', 'Invitation token is required.');

    const hashed = hashToken(token);
    const invite = this.state.invitations.find((i) => i.tokenHash === hashed);
    if (!invite) {
      throw new PortalError(404, 'INVITATION_NOT_FOUND', 'Invitation not found or invalid.');
    }

    // Idempotency: if already accepted by the same user, return success cleanly
    if (invite.status === 'accepted' && invite.acceptedBy === user.id) {
      return {
        invitationId: invite.id,
        status: 'accepted',
        scopeType: invite.scopeType,
        scopeId: invite.scopeId,
        role: invite.role,
      };
    }

    if (invite.status !== 'pending') {
      throw new PortalError(409, 'INVITATION_UNAVAILABLE', `Invitation is ${invite.status}.`);
    }

    if (new Date(invite.expiresAt).getTime() < Date.now()) {
      invite.status = 'expired';
      this.persist();
      throw new PortalError(410, 'INVITATION_EXPIRED', 'Invitation has expired.');
    }

    if (!user.emailVerified || user.email.toLowerCase() !== invite.email.toLowerCase()) {
      this.recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: 'invitation.accept',
        scopeType: invite.scopeType,
        scopeId: invite.scopeId,
        targetType: 'invitation',
        targetId: invite.id,
        outcome: 'deny',
        summary: 'Invitation acceptance rejected due to email mismatch or unverified email.',
      });
      throw new PortalError(403, 'EMAIL_MISMATCH', 'Sign in with the verified email address this invitation was sent to.');
    }

    const now = new Date().toISOString();
    invite.status = 'accepted';
    invite.acceptedAt = now;
    invite.acceptedBy = user.id;

    if (invite.scopeType === 'platform') {
      user.isStaff = true;
      user.platformRole = invite.role as PlatformRole;
      user.updatedAt = now;
    } else if (invite.scopeType === 'workspace') {
      const ws = this.state.workspaces.find((w) => w.id === invite.scopeId);
      if (!ws) throw new PortalError(404, 'WORKSPACE_NOT_FOUND', 'Target workspace no longer exists.');
      if (invite.actorType === 'agw_staff') {
        user.isStaff = true;
        user.updatedAt = now;
      }
      // Replace any prior revoked membership or insert fresh active record
      const existing = this.state.memberships.find(
        (m) => m.userId === user.id && m.scopeType === 'workspace' && m.scopeId === ws.id
      );
      if (invite.actorType === 'client' && (!existing || existing.status !== 'active')) {
        // Count active client members + OTHER pending invites (this invite already occupies a slot)
        const otherActive = this.state.memberships.filter(
          (m) => m.workspaceId === ws.id && m.actorType === 'client' && m.status === 'active'
        ).length;
        const limit = ws.memberLimit || MAX_WORKSPACE_MEMBERS;
        if (otherActive >= limit) {
          throw new PortalError(
            409,
            'WORKSPACE_MEMBER_LIMIT',
            `This workspace has reached the ${limit}-person limit.`
          );
        }
      }
      if (existing) {
        existing.status = 'active';
        existing.role = invite.role as WorkspaceRole;
        existing.actorType = invite.actorType;
        existing.revokedAt = undefined;
        existing.revokedBy = undefined;
        existing.invitationId = invite.id;
      } else {
        this.state.memberships.push({
          id: makeId('mem'),
          userId: user.id,
          userEmail: user.email,
          userDisplayName: user.displayName,
          scopeType: 'workspace',
          scopeId: ws.id,
          workspaceId: ws.id,
          organizationId: ws.organizationId,
          actorType: invite.actorType,
          role: invite.role as WorkspaceRole,
          status: 'active',
          invitationId: invite.id,
          grantedBy: invite.invitedBy,
          createdAt: now,
        });
      }
    }

    this.recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'invitation.accept',
      scopeType: invite.scopeType,
      scopeId: invite.scopeId,
      targetType: 'invitation',
      targetId: invite.id,
      outcome: 'allow',
      summary: `Accepted ${invite.actorType} invitation (${invite.role}).`,
    });
    this.persist();

    return {
      invitationId: invite.id,
      status: 'accepted',
      scopeType: invite.scopeType,
      scopeId: invite.scopeId,
      role: invite.role,
    };
  }

  assignWorkspaceMembership(
    actor: VerifiedActor,
    input: {
      workspaceId: string;
      userId: string;
      actorType: 'agw_staff' | 'client';
      role: WorkspaceRole;
    }
  ): PortalMembership {
    const admin = this.assertPlatformCapability(actor, 'staff:assign');
    const ws = this.state.workspaces.find((w) => w.id === input.workspaceId);
    if (!ws) throw new PortalError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');

    const target = this.state.users.find((u) => u.id === input.userId);
    if (!target) throw new PortalError(404, 'USER_NOT_FOUND', 'Target user account not found.');

    const now = new Date().toISOString();
    if (input.actorType === 'agw_staff') {
      target.isStaff = true;
      target.updatedAt = now;
    }

    let membership = this.state.memberships.find(
      (m) => m.userId === target.id && m.scopeType === 'workspace' && m.scopeId === ws.id
    );
    if (input.actorType === 'client' && (!membership || membership.status !== 'active')) {
      const seats = this.countWorkspaceSeats(ws.id);
      if (seats.total >= seats.limit) {
        throw new PortalError(
          409,
          'WORKSPACE_MEMBER_LIMIT',
          `This workspace has reached the ${seats.limit}-person limit.`
        );
      }
    }
    if (membership) {
      membership.status = 'active';
      membership.actorType = input.actorType;
      membership.role = input.role;
      membership.revokedAt = undefined;
      membership.revokedBy = undefined;
    } else {
      membership = {
        id: makeId('mem'),
        userId: target.id,
        userEmail: target.email,
        userDisplayName: target.displayName,
        scopeType: 'workspace',
        scopeId: ws.id,
        workspaceId: ws.id,
        organizationId: ws.organizationId,
        actorType: input.actorType,
        role: input.role,
        status: 'active',
        grantedBy: admin.id,
        createdAt: now,
      };
      this.state.memberships.push(membership);
    }

    this.notify({
      recipientUserId: target.id,
      workspaceId: ws.id,
      kind: 'access_change',
      title: `You were assigned to ${ws.name}.`,
      targetRoute: `/portal?workspace=${ws.id}`,
    });

    this.recordAudit({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'membership.assign',
      scopeType: 'workspace',
      scopeId: ws.id,
      targetType: 'membership',
      targetId: membership.id,
      outcome: 'allow',
      summary: `Assigned ${input.actorType} (${input.role}) to workspace.`,
    });
    this.persist();
    return membership;
  }

  revokeMembership(actor: VerifiedActor, membershipId: string): PortalMembership {
    const actorUser = this.assertActiveUser(actor);
    const membership = this.state.memberships.find((m) => m.id === membershipId);
    if (!membership) throw new PortalError(404, 'MEMBERSHIP_NOT_FOUND', 'Membership not found.');

    const platformCaps = this.getPlatformCapabilities(actorUser);
    const canPlatformRevoke = platformCaps.includes('staff:assign');
    const wsAccess = membership.workspaceId ? this.resolveWorkspaceAccess(actorUser, membership.workspaceId) : null;
    const canClientRevoke = Boolean(
      membership.actorType === 'client' && wsAccess?.capabilities.includes('members:manage')
    );

    if (!canPlatformRevoke && !canClientRevoke) {
      throw new PortalError(403, 'FORBIDDEN', 'You do not have permission to revoke this membership.');
    }

    membership.status = 'revoked';
    membership.revokedAt = new Date().toISOString();
    membership.revokedBy = actorUser.id;

    this.recordAudit({
      actorId: actorUser.id,
      actorEmail: actorUser.email,
      action: 'membership.revoke',
      scopeType: membership.scopeType,
      scopeId: membership.scopeId,
      targetType: 'membership',
      targetId: membership.id,
      outcome: 'allow',
      summary: `Revoked ${membership.actorType} membership (${membership.role}).`,
    });
    this.persist();
    return membership;
  }

  // ------------------------------------------------------------------
  // Supervised Emergency Access (Time-Limited, Reason-Required, Audited)
  // ------------------------------------------------------------------

  requestEmergencyAccess(
    actor: VerifiedActor,
    workspaceId: string,
    reason: string,
    durationMinutes = 30
  ): EmergencyAccessGrant {
    const user = this.assertPlatformCapability(actor, 'emergency_access:request');
    const ws = this.state.workspaces.find((w) => w.id === workspaceId);
    if (!ws) throw new PortalError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');

    const cleanReason = sanitizeText(reason, 300);
    if (cleanReason.length < 10) {
      throw new PortalError(400, 'REASON_REQUIRED', 'Please provide a clear reason (at least 10 characters) for emergency access.');
    }

    const boundedMinutes = Math.min(Math.max(durationMinutes, 5), 120);
    const now = new Date();
    const grant: EmergencyAccessGrant = {
      id: makeId('emg'),
      actorUserId: user.id,
      workspaceId,
      reason: cleanReason,
      grantedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + boundedMinutes * 60 * 1000).toISOString(),
    };
    this.state.emergencyGrants.unshift(grant);

    this.recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'emergency_access.granted',
      scopeType: 'workspace',
      scopeId: workspaceId,
      targetType: 'emergency_grant',
      targetId: grant.id,
      outcome: 'allow',
      summary: `Time-limited (${boundedMinutes}m) emergency read access granted. Reason: ${cleanReason}`,
    });
    this.persist();
    return grant;
  }

  // ------------------------------------------------------------------
  // Admin Overview (Platform Metadata Only — No Client Content Bodies)
  // ------------------------------------------------------------------

  getAdminOverview(actor: VerifiedActor) {
    const user = this.assertActiveUser(actor);
    const caps = this.getPlatformCapabilities(user);
    if (
      !caps.includes('org:manage') &&
      !caps.includes('announcements:manage') &&
      !caps.includes('audit:read')
    ) {
      throw new PortalError(403, 'FORBIDDEN', 'AGW control plane access required.');
    }

    return {
      organizations: this.state.organizations,
      brands: this.state.brands,
      workspaces: this.state.workspaces.map((w) => ({
        ...w,
        memberCount: this.state.memberships.filter((m) => m.workspaceId === w.id && m.status === 'active').length,
        openRequestCount: this.state.workRequests.filter(
          (r) => r.workspaceId === w.id && !['completed', 'cancelled', 'approved'].includes(r.status)
        ).length,
      })),
      staffUsers: caps.includes('staff:manage') || caps.includes('staff:assign')
        ? this.state.users.filter((u) => u.isStaff || u.platformRole !== 'none')
        : [],
      allUsers: caps.includes('staff:assign')
        ? this.state.users.map(({ id, email, displayName, isStaff, platformRole, status }) => ({
            id,
            email,
            displayName,
            isStaff,
            platformRole,
            status,
          }))
        : [],
      memberships: caps.includes('staff:assign') ? this.state.memberships : [],
      onboardingRequests: caps.includes('onboarding:review') ? this.state.onboardingRequests : [],
      pendingInvitations: caps.includes('staff:manage') || caps.includes('staff:assign')
        ? this.state.invitations
            .filter((i) => i.status === 'pending')
            .map(({ tokenHash: _h, ...safe }) => safe)
        : [],
      verificationCodes: caps.includes('agw_codes:list')
        ? this.state.agwVerificationCodes.map(({ codeHash: _ch, ...safe }) => safe)
        : [],
      legacyQuarantine: caps.includes('legacy:quarantine_manage') ? this.state.legacyQuarantine : [],
    };
  }

  listAuditEvents(actor: VerifiedActor, limitCount = 100): AuditEvent[] {
    this.assertPlatformCapability(actor, 'audit:read');
    return this.state.auditEvents.slice(0, Math.min(Math.max(limitCount, 1), 500));
  }

  // ------------------------------------------------------------------
  // Workspace Summary, Projects, Requests & Versioned Approvals
  // ------------------------------------------------------------------

  getWorkspaceSummary(actor: VerifiedActor, workspaceId: string) {
    const { access } = this.assertWorkspaceCapability(actor, workspaceId, 'workspace:read');
    const canSeeInternal = access.capabilities.includes('internal_notes:read');

    const projects = this.state.projects.filter((p) => p.workspaceId === workspaceId);
    const requests = this.state.workRequests.filter(
      (r) => r.workspaceId === workspaceId && (r.visibility === 'shared' || canSeeInternal)
    );
    const members = this.state.memberships.filter(
      (m) => m.workspaceId === workspaceId && m.status === 'active'
    );
    const announcements = this.getAnnouncementsForWorkspace(workspaceId, access.actorType);
    const seats = this.countWorkspaceSeats(workspaceId);
    const pendingInvitations = access.capabilities.includes('members:manage')
      ? this.state.invitations
          .filter((i) => i.scopeType === 'workspace' && i.scopeId === workspaceId && i.status === 'pending')
          .map(({ tokenHash: _h, ...safe }) => safe)
      : [];

    return {
      workspace: access.workspace,
      brand: access.brand,
      organization: access.organization,
      role: access.role,
      actorType: access.actorType,
      capabilities: access.capabilities,
      isEmergencyAccess: access.isEmergencyAccess,
      memberCount: seats.activeMembers,
      pendingInviteCount: seats.pendingInvites,
      memberLimit: seats.limit,
      projects,
      requests,
      pendingInvitations,
      members: members.map((m) => ({
        id: m.id,
        userId: m.userId,
        displayName: m.userDisplayName || 'Member',
        actorType: m.actorType,
        role: m.role,
        createdAt: m.createdAt,
      })),
      announcements,
    };
  }

  createProject(
    actor: VerifiedActor,
    workspaceId: string,
    input: { title: string; description?: string; engagementType?: string }
  ): PortalProject {
    const { user, access } = this.assertWorkspaceCapability(actor, workspaceId, 'projects:manage');
    const title = sanitizeText(input.title, 120);
    if (!title) throw new PortalError(400, 'INVALID_TITLE', 'Project title is required.');

    const now = new Date().toISOString();
    const project: PortalProject = {
      id: makeId('prj'),
      workspaceId,
      brandId: access.brand.id,
      organizationId: access.organization.id,
      title,
      description: sanitizeText(input.description, 600),
      engagementType: sanitizeText(input.engagementType, 60) || 'general',
      status: 'active',
      createdBy: user.id,
      createdAt: now,
      updatedAt: now,
    };
    this.state.projects.unshift(project);
    this.recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'project.create',
      scopeType: 'workspace',
      scopeId: workspaceId,
      targetType: 'project',
      targetId: project.id,
      outcome: 'allow',
      summary: `Created project "${project.title}".`,
    });
    this.persist();
    return project;
  }

  createWorkRequest(
    actor: VerifiedActor,
    workspaceId: string,
    input: {
      title: string;
      description?: string;
      requestType?: string;
      projectId?: string;
      responsibleSide?: 'agw' | 'client';
      dueDate?: string;
      visibility?: 'shared' | 'internal';
      initialDeliverable?: { label?: string; fileName?: string; externalRef?: string; state?: 'draft' | 'final' };
    }
  ): WorkRequest {
    const { user, access } = this.assertWorkspaceCapability(actor, workspaceId, 'requests:create');
    const title = sanitizeText(input.title, 160);
    if (!title) throw new PortalError(400, 'INVALID_TITLE', 'Request title is required.');

    if (input.projectId) {
      const validProj = this.state.projects.find((p) => p.id === input.projectId && p.workspaceId === workspaceId);
      if (!validProj) throw new PortalError(400, 'INVALID_PROJECT', 'Project does not belong to this workspace.');
    }

    const visibility = input.visibility === 'internal' && access.capabilities.includes('internal_notes:write')
      ? 'internal'
      : 'shared';

    const now = new Date().toISOString();
    const versions: DeliverableVersion[] = [];
    let currentVersionId: string | undefined;

    if (input.initialDeliverable && (input.initialDeliverable.label || input.initialDeliverable.fileName || input.initialDeliverable.externalRef)) {
      const vId = makeId('ver');
      versions.push({
        id: vId,
        versionNumber: 1,
        label: sanitizeText(input.initialDeliverable.label, 80) || 'Version 1',
        fileName: sanitizeText(input.initialDeliverable.fileName, 160) || undefined,
        externalRef: sanitizeText(input.initialDeliverable.externalRef, 300) || undefined,
        uploadedBy: user.id,
        uploadedByName: user.displayName,
        uploadedAt: now,
        state: input.initialDeliverable.state === 'final' ? 'final' : 'draft',
      });
      currentVersionId = vId;
    }

    const responsibleSide = input.responsibleSide === 'agw' ? 'agw' : 'client';
    const request: WorkRequest = {
      id: makeId('req'),
      workspaceId,
      brandId: access.brand.id,
      projectId: input.projectId || undefined,
      title,
      description: sanitizeText(input.description, 1500),
      requestType: sanitizeText(input.requestType, 60) || 'general',
      status: responsibleSide === 'client' ? 'awaiting_client' : 'awaiting_agw',
      responsibleSide,
      dueDate: sanitizeText(input.dueDate, 40) || undefined,
      visibility,
      currentVersionId,
      versions,
      approvals: [],
      createdBy: user.id,
      createdByName: user.displayName,
      createdAt: now,
      updatedAt: now,
    };
    this.state.workRequests.unshift(request);

    if (visibility === 'shared' && responsibleSide === 'client') {
      const clientMembers = this.state.memberships.filter(
        (m) => m.workspaceId === workspaceId && m.actorType === 'client' && m.status === 'active'
      );
      clientMembers.forEach((cm) => {
        this.notify({
          recipientUserId: cm.userId,
          workspaceId,
          kind: 'request',
          title: `Action requested: ${request.title}`,
          targetRoute: `/portal?workspace=${workspaceId}`,
        });
      });
    }

    this.recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'request.create',
      scopeType: 'workspace',
      scopeId: workspaceId,
      targetType: 'work_request',
      targetId: request.id,
      outcome: 'allow',
      summary: `Created ${visibility} work request (${request.status}).`,
    });
    this.persist();
    return request;
  }

  addDeliverableVersion(
    actor: VerifiedActor,
    workspaceId: string,
    requestId: string,
    input: { label?: string; fileName?: string; externalRef?: string; state?: 'draft' | 'final' }
  ): WorkRequest {
    const { user } = this.assertWorkspaceCapability(actor, workspaceId, 'requests:respond');
    const request = this.state.workRequests.find((r) => r.id === requestId && r.workspaceId === workspaceId);
    if (!request) throw new PortalError(404, 'REQUEST_NOT_FOUND', 'Request not found in this workspace.');

    const now = new Date().toISOString();
    const nextVersionNumber = request.versions.length + 1;
    const version: DeliverableVersion = {
      id: makeId('ver'),
      versionNumber: nextVersionNumber,
      label: sanitizeText(input.label, 80) || `Version ${nextVersionNumber}`,
      fileName: sanitizeText(input.fileName, 160) || undefined,
      externalRef: sanitizeText(input.externalRef, 300) || undefined,
      uploadedBy: user.id,
      uploadedByName: user.displayName,
      uploadedAt: now,
      state: input.state === 'final' ? 'final' : 'draft',
    };

    // Changing the deliverable after approval supersedes prior approvals and reopens review
    for (const appr of request.approvals) {
      if (!appr.supersededByVersionId) {
        appr.supersededByVersionId = version.id;
      }
    }

    request.versions.push(version);
    request.currentVersionId = version.id;
    request.status = 'awaiting_client';
    request.responsibleSide = 'client';
    request.updatedAt = now;

    this.recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'request.new_version',
      scopeType: 'workspace',
      scopeId: workspaceId,
      targetType: 'work_request',
      targetId: request.id,
      outcome: 'allow',
      summary: `Uploaded deliverable v${nextVersionNumber}; prior approvals superseded and review reopened.`,
    });
    this.persist();
    return request;
  }

  approveWorkRequest(
    actor: VerifiedActor,
    workspaceId: string,
    requestId: string,
    input: { versionId?: string; decision: 'approved' | 'changes_requested'; comment?: string }
  ): { request: WorkRequest; approval: ApprovalRecord } {
    const { user } = this.assertWorkspaceCapability(actor, workspaceId, 'requests:approve');
    const request = this.state.workRequests.find((r) => r.id === requestId && r.workspaceId === workspaceId);
    if (!request) throw new PortalError(404, 'REQUEST_NOT_FOUND', 'Request not found in this workspace.');

    const targetVersionId = input.versionId || request.currentVersionId;
    const version = targetVersionId ? request.versions.find((v) => v.id === targetVersionId) : undefined;
    if (request.versions.length > 0 && !version) {
      throw new PortalError(400, 'INVALID_VERSION', 'Approval must reference a valid deliverable version.');
    }
    if (version && request.currentVersionId && version.id !== request.currentVersionId) {
      throw new PortalError(409, 'STALE_VERSION', 'This deliverable version has been superseded by a newer version.');
    }

    const now = new Date().toISOString();
    const approval: ApprovalRecord = {
      id: makeId('apr'),
      requestId: request.id,
      versionId: version?.id || 'item-default',
      versionNumber: version?.versionNumber || 1,
      approverId: user.id,
      approverName: user.displayName,
      decision: input.decision === 'changes_requested' ? 'changes_requested' : 'approved',
      comment: sanitizeText(input.comment, 600) || undefined,
      decidedAt: now,
    };

    request.approvals.unshift(approval);
    request.status = approval.decision === 'approved' ? 'approved' : 'awaiting_agw';
    request.responsibleSide = approval.decision === 'approved' ? 'agw' : 'agw';
    request.updatedAt = now;

    this.recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: `request.${approval.decision}`,
      scopeType: 'workspace',
      scopeId: workspaceId,
      targetType: 'work_request',
      targetId: request.id,
      outcome: 'allow',
      summary: `Recorded "${approval.decision}" on v${approval.versionNumber}.`,
    });
    this.persist();
    return { request, approval };
  }

  updateRequestStatus(
    actor: VerifiedActor,
    workspaceId: string,
    requestId: string,
    status: WorkRequestStatus
  ): WorkRequest {
    const { user, access } = this.assertWorkspaceCapability(actor, workspaceId, 'requests:respond');
    const request = this.state.workRequests.find((r) => r.id === requestId && r.workspaceId === workspaceId);
    if (!request) throw new PortalError(404, 'REQUEST_NOT_FOUND', 'Request not found in this workspace.');

    if (status === 'approved' && !access.capabilities.includes('requests:approve')) {
      throw new PortalError(403, 'APPROVAL_FORBIDDEN', 'Only designated approvers can approve deliverables.');
    }

    const allowed = ALLOWED_REQUEST_TRANSITIONS[request.status] || [];
    if (request.status !== status && !allowed.includes(status)) {
      throw new PortalError(400, 'INVALID_TRANSITION', `Cannot transition from "${request.status}" to "${status}".`);
    }

    request.status = status;
    request.responsibleSide = status === 'awaiting_client' ? 'client' : 'agw';
    request.updatedAt = new Date().toISOString();

    this.recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'request.status_change',
      scopeType: 'workspace',
      scopeId: workspaceId,
      targetType: 'work_request',
      targetId: request.id,
      outcome: 'allow',
      summary: `Updated request status to "${status}".`,
    });
    this.persist();
    return request;
  }

  // ------------------------------------------------------------------
  // Scoped Announcements (Explicit Audience, Preview Count, Private Replies)
  // ------------------------------------------------------------------

  private resolveAudienceWorkspaces(
    audienceType: AnnouncementAudienceType,
    targetIds: string[]
  ): PortalWorkspace[] {
    const activeWorkspaces = this.state.workspaces.filter((w) => w.status === 'active');
    if (audienceType === 'all_active_brands') {
      // ONLY target AGW-verified active client workspaces — NEVER general free founder workspaces
      return activeWorkspaces.filter(
        (w) => w.kind === 'client_brand' && w.agwVerified === true && w.agwChannelActive === true
      );
    }
    if (audienceType === 'selected_organizations') {
      const set = new Set(targetIds);
      return activeWorkspaces.filter((w) => set.has(w.organizationId));
    }
    if (audienceType === 'selected_brands') {
      const set = new Set(targetIds);
      return activeWorkspaces.filter((w) => set.has(w.brandId));
    }
    const set = new Set(targetIds);
    return activeWorkspaces.filter((w) => set.has(w.id));
  }

  previewAnnouncementAudience(
    actor: VerifiedActor,
    audienceType: AnnouncementAudienceType,
    targetIds: string[]
  ) {
    const user = this.assertPlatformCapability(actor, 'announcements:manage');
    if (audienceType === 'all_active_brands' && !this.getPlatformCapabilities(user).includes('announcements:all_brands')) {
      throw new PortalError(403, 'FORBIDDEN', 'You do not have permission to broadcast to all active brands.');
    }
    const resolved = this.resolveAudienceWorkspaces(audienceType, targetIds || []);
    return {
      audienceType,
      recipientCount: resolved.length,
      workspaceNames: resolved.map((w) => ({ id: w.id, name: w.name })),
    };
  }

  createAnnouncement(
    actor: VerifiedActor,
    input: {
      title: string;
      body: string;
      kind?: 'service_notice' | 'update';
      audienceType: AnnouncementAudienceType;
      targetIds?: string[];
      expectsResponse?: boolean;
      publishNow?: boolean;
    }
  ): PortalAnnouncement {
    const user = this.assertPlatformCapability(actor, 'announcements:manage');
    const title = sanitizeText(input.title, 160);
    const body = sanitizeText(input.body, 4000);
    if (!title || !body) {
      throw new PortalError(400, 'INVALID_ANNOUNCEMENT', 'Announcement title and message body are required.');
    }

    if (
      input.audienceType === 'all_active_brands' &&
      !this.getPlatformCapabilities(user).includes('announcements:all_brands')
    ) {
      throw new PortalError(403, 'FORBIDDEN', 'You do not have permission to broadcast to all active brands.');
    }

    const cleanTargets = Array.isArray(input.targetIds)
      ? input.targetIds.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      : [];

    if (input.audienceType !== 'all_active_brands' && cleanTargets.length === 0) {
      throw new PortalError(400, 'EMPTY_AUDIENCE', 'Select at least one recipient organization, brand, or space.');
    }

    const resolved = this.resolveAudienceWorkspaces(input.audienceType, cleanTargets);
    const now = new Date().toISOString();
    const shouldPublish = Boolean(input.publishNow);

    const announcement: PortalAnnouncement = {
      id: makeId('ann'),
      title,
      body,
      kind: input.kind === 'service_notice' ? 'service_notice' : 'update',
      audienceType: input.audienceType,
      targetIds: cleanTargets,
      resolvedWorkspaceIds: resolved.map((w) => w.id),
      recipientCount: resolved.length,
      expectsResponse: Boolean(input.expectsResponse),
      status: shouldPublish ? 'published' : 'draft',
      createdBy: user.id,
      createdByName: user.displayName,
      publishedAt: shouldPublish ? now : undefined,
      createdAt: now,
      updatedAt: now,
    };
    this.state.announcements.unshift(announcement);

    if (shouldPublish) {
      this.fanOutAnnouncementNotifications(announcement);
    }

    this.recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: shouldPublish ? 'announcement.publish' : 'announcement.draft',
      scopeType: 'platform',
      targetType: 'announcement',
      targetId: announcement.id,
      outcome: 'allow',
      summary: `${shouldPublish ? 'Published' : 'Drafted'} announcement (${announcement.audienceType}, ${announcement.recipientCount} brand spaces).`,
    });
    this.persist();
    return announcement;
  }

  private fanOutAnnouncementNotifications(announcement: PortalAnnouncement) {
    for (const wsId of announcement.resolvedWorkspaceIds) {
      const clientMembers = this.state.memberships.filter(
        (m) => m.workspaceId === wsId && m.actorType === 'client' && m.status === 'active'
      );
      for (const cm of clientMembers) {
        this.notify({
          recipientUserId: cm.userId,
          workspaceId: wsId,
          kind: 'announcement',
          title: `Update: ${announcement.title}`,
          targetRoute: `/portal?workspace=${wsId}`,
        });
      }
    }
  }

  publishAnnouncement(actor: VerifiedActor, announcementId: string): PortalAnnouncement {
    const user = this.assertPlatformCapability(actor, 'announcements:manage');
    const ann = this.state.announcements.find((a) => a.id === announcementId);
    if (!ann) throw new PortalError(404, 'NOT_FOUND', 'Announcement not found.');
    if (ann.status === 'published') return ann;

    const resolved = this.resolveAudienceWorkspaces(ann.audienceType, ann.targetIds);
    ann.resolvedWorkspaceIds = resolved.map((w) => w.id);
    ann.recipientCount = resolved.length;
    ann.status = 'published';
    ann.publishedAt = new Date().toISOString();
    ann.updatedAt = ann.publishedAt;
    this.fanOutAnnouncementNotifications(ann);

    this.recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'announcement.publish',
      scopeType: 'platform',
      targetType: 'announcement',
      targetId: ann.id,
      outcome: 'allow',
      summary: `Published announcement to ${ann.recipientCount} brand spaces.`,
    });
    this.persist();
    return ann;
  }

  retractAnnouncement(actor: VerifiedActor, announcementId: string): PortalAnnouncement {
    const user = this.assertPlatformCapability(actor, 'announcements:manage');
    const ann = this.state.announcements.find((a) => a.id === announcementId);
    if (!ann) throw new PortalError(404, 'NOT_FOUND', 'Announcement not found.');
    ann.status = 'retracted';
    ann.retractedAt = new Date().toISOString();
    ann.updatedAt = ann.retractedAt;
    this.recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'announcement.retract',
      scopeType: 'platform',
      targetType: 'announcement',
      targetId: ann.id,
      outcome: 'allow',
      summary: 'Retracted announcement.',
    });
    this.persist();
    return ann;
  }

  listAdminAnnouncements(actor: VerifiedActor): PortalAnnouncement[] {
    this.assertPlatformCapability(actor, 'announcements:manage');
    return this.state.announcements;
  }

  /**
   * Returns announcements strictly scoped to a single workspace, NEVER exposing
   * recipient lists, counts, other brands, or other brands' replies.
   */
  private getAnnouncementsForWorkspace(
    workspaceId: string,
    _actorType: 'agw_staff' | 'client' | 'emergency'
  ): ClientFacingAnnouncement[] {
    return this.state.announcements
      .filter(
        (a) =>
          (a.status === 'published' || a.status === 'retracted') &&
          a.resolvedWorkspaceIds.includes(workspaceId)
      )
      .map((a) => ({
        id: a.id,
        title: a.title,
        body: a.body,
        kind: a.kind,
        expectsResponse: a.expectsResponse,
        status: a.status === 'retracted' ? 'retracted' : 'published',
        publishedByName: a.createdByName,
        publishedAt: a.publishedAt,
        workspaceId,
        replies: this.state.announcementReplies.filter(
          (r) => r.announcementId === a.id && r.workspaceId === workspaceId
        ),
      }));
  }

  replyToAnnouncement(
    actor: VerifiedActor,
    workspaceId: string,
    announcementId: string,
    content: string
  ): AnnouncementReply {
    const { user, access } = this.assertWorkspaceCapability(actor, workspaceId, 'messages:send');
    const ann = this.state.announcements.find(
      (a) => a.id === announcementId && a.status === 'published' && a.resolvedWorkspaceIds.includes(workspaceId)
    );
    if (!ann) throw new PortalError(404, 'ANNOUNCEMENT_NOT_FOUND', 'Announcement not found for this client space.');

    const clean = sanitizeText(content, 2000);
    if (!clean) throw new PortalError(400, 'EMPTY_REPLY', 'Reply text is required.');

    // Replies always route strictly inside the single replying brand's workspace
    const reply: AnnouncementReply = {
      id: makeId('rep'),
      announcementId: ann.id,
      workspaceId,
      authorId: user.id,
      authorName: user.displayName,
      authorType: access.actorType === 'client' ? 'client' : 'agw_staff',
      content: clean,
      createdAt: new Date().toISOString(),
    };
    this.state.announcementReplies.push(reply);

    this.recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'announcement.reply',
      scopeType: 'workspace',
      scopeId: workspaceId,
      targetType: 'announcement',
      targetId: ann.id,
      outcome: 'allow',
      summary: 'Posted private scoped reply to announcement.',
    });
    this.persist();
    return reply;
  }

  // ------------------------------------------------------------------
  // Tenant-Scoped Search & Notifications
  // ------------------------------------------------------------------

  search(actor: VerifiedActor, rawQuery: string) {
    const user = this.assertActiveUser(actor);
    const q = sanitizeText(rawQuery, 120).toLowerCase();
    if (!q) return { query: '', results: [] };

    const authorizedWorkspaces = this.state.workspaces
      .map((w) => this.resolveWorkspaceAccess(user, w.id))
      .filter((a): a is NonNullable<typeof a> => a !== null);

    const results: Array<{
      id: string;
      type: 'project' | 'request' | 'announcement';
      workspaceId: string;
      brandName: string;
      title: string;
      snippet: string;
    }> = [];

    // Pre-filter strictly by authorized workspace before matching any field
    for (const access of authorizedWorkspaces) {
      const wsId = access.workspace.id;
      const canSeeInternal = access.capabilities.includes('internal_notes:read');

      for (const proj of this.state.projects) {
        if (proj.workspaceId !== wsId) continue;
        if (proj.title.toLowerCase().includes(q) || proj.description.toLowerCase().includes(q)) {
          results.push({
            id: proj.id,
            type: 'project',
            workspaceId: wsId,
            brandName: access.brand.name,
            title: proj.title,
            snippet: proj.description,
          });
        }
      }

      for (const req of this.state.workRequests) {
        if (req.workspaceId !== wsId) continue;
        if (req.visibility === 'internal' && !canSeeInternal) continue;
        if (req.title.toLowerCase().includes(q) || req.description.toLowerCase().includes(q)) {
          results.push({
            id: req.id,
            type: 'request',
            workspaceId: wsId,
            brandName: access.brand.name,
            title: req.title,
            snippet: req.description,
          });
        }
      }

      const anns = this.getAnnouncementsForWorkspace(wsId, access.actorType);
      for (const ann of anns) {
        if (ann.title.toLowerCase().includes(q) || ann.body.toLowerCase().includes(q)) {
          results.push({
            id: ann.id,
            type: 'announcement',
            workspaceId: wsId,
            brandName: access.brand.name,
            title: ann.title,
            snippet: ann.body.slice(0, 180),
          });
        }
      }
    }

    return { query: rawQuery.trim(), results };
  }

  getNotifications(actor: VerifiedActor): PortalNotification[] {
    const user = this.assertActiveUser(actor);
    return this.state.notifications.filter((n) => n.recipientUserId === user.id).slice(0, 50);
  }

  // ------------------------------------------------------------------
  // Direct Company Registration & Two-Way Client <-> AGW Messaging
  // ------------------------------------------------------------------

  /**
   * Lets a signed-in company immediately register its private client space
   * and start talking directly with Armen GlobalWorks inside an isolated thread.
   */
  registerCompany(
    actor: VerifiedActor,
    input: {
      companyName: string;
      brandName?: string;
      contactName?: string;
      introMessage?: string;
    }
  ): {
    organization: PortalOrganization;
    brand: PortalBrand;
    workspace: PortalWorkspace;
    initialMessage: PortalMessage | null;
  } {
    const user = this.assertActiveUser(actor);
    const companyName = sanitizeText(input.companyName, 120);
    if (!companyName) {
      throw new PortalError(400, 'INVALID_COMPANY', 'Company name is required.');
    }
    const brandName = sanitizeText(input.brandName, 120) || companyName;
    const contactName = sanitizeText(input.contactName, 120) || user.displayName;
    const introMessage = sanitizeText(input.introMessage, 4000);

    if (contactName && user.displayName !== contactName) {
      user.displayName = contactName;
    }

    const now = new Date().toISOString();
    const org: PortalOrganization = {
      id: makeId('org'),
      name: companyName,
      slug: slugify(companyName),
      primaryContactEmail: user.email,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };
    const workspaceId = makeId('ws');
    const brandId = makeId('brd');
    const workspace: PortalWorkspace = {
      id: workspaceId,
      kind: 'client_brand',
      organizationId: org.id,
      brandId,
      name: brandName,
      status: 'active',
      clientInternalDiscussionEnabled: true,
      memberLimit: MAX_WORKSPACE_MEMBERS,
      agwVerified: false,
      agwChannelActive: false,
      createdAt: now,
      updatedAt: now,
    };
    const brand: PortalBrand = {
      id: brandId,
      organizationId: org.id,
      workspaceId,
      name: brandName,
      slug: slugify(brandName),
      status: 'active',
      description: introMessage ? introMessage.slice(0, 240) : undefined,
      createdAt: now,
      updatedAt: now,
    };

    this.state.organizations.push(org);
    this.state.workspaces.push(workspace);
    this.state.brands.push(brand);

    // Registering founder receives 'owner' role inside ONLY their own private workspace.
    // IMPORTANT: General brands are NOT auto-connected to AGW, do NOT receive AGW messages,
    // and do NOT share workspace data with AGW until an AGW-issued verification code is redeemed.
    this.state.memberships.push({
      id: makeId('mem'),
      userId: user.id,
      userEmail: user.email,
      userDisplayName: contactName,
      scopeType: 'workspace',
      scopeId: workspaceId,
      workspaceId,
      organizationId: org.id,
      actorType: 'client',
      role: 'owner',
      status: 'active',
      grantedBy: user.id,
      createdAt: now,
    });

    let initialMessage: PortalMessage | null = null;
    if (introMessage) {
      initialMessage = {
        id: makeId('msg'),
        workspaceId,
        senderId: user.id,
        senderName: contactName,
        senderAvatar: user.avatar,
        senderType: 'client',
        content: introMessage,
        kind: 'message',
        createdAt: now,
        readBy: [user.id],
      };
      this.state.messages.push(initialMessage);
    }

    this.recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'company.register',
      scopeType: 'workspace',
      scopeId: workspaceId,
      targetType: 'workspace',
      targetId: workspaceId,
      outcome: 'allow',
      summary: `Registered private brand workspace "${companyName}" (not linked to AGW).`,
    });

    this.persist();
    return { organization: org, brand, workspace, initialMessage };
  }

  getInbox(actor: VerifiedActor): InboxThreadSummary[] {
    const user = this.assertActiveUser(actor);
    const threads: InboxThreadSummary[] = [];

    for (const ws of this.state.workspaces) {
      const access = this.resolveWorkspaceAccess(user, ws.id);
      if (!access || !access.capabilities.includes('messages:read')) continue;

      const wsMessages = this.state.messages.filter((m) => m.workspaceId === ws.id);
      const last = wsMessages.length > 0 ? wsMessages[wsMessages.length - 1] : null;
      const unreadCount = wsMessages.filter(
        (m) => m.senderId !== user.id && !m.readBy.includes(user.id)
      ).length;

      threads.push({
        workspace: access.workspace,
        brand: access.brand,
        organizationName: access.organization.name,
        contactEmail: access.organization.primaryContactEmail,
        role: access.role,
        actorType: access.actorType,
        capabilities: access.capabilities,
        isEmergencyAccess: access.isEmergencyAccess,
        lastMessage: last
          ? {
              id: last.id,
              senderName: last.senderName,
              senderType: last.senderType,
              content: last.content,
              kind: last.kind,
              createdAt: last.createdAt,
            }
          : null,
        unreadCount,
        messageCount: wsMessages.length,
        updatedAt: last?.createdAt || access.workspace.updatedAt,
      });
    }

    threads.sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
    return threads;
  }

  listMessages(actor: VerifiedActor, workspaceId: string): PortalMessage[] {
    this.assertWorkspaceCapability(actor, workspaceId, 'messages:read');
    return this.state.messages.filter((m) => m.workspaceId === workspaceId);
  }

  sendMessage(
    actor: VerifiedActor,
    workspaceId: string,
    input: { content: string; kind?: 'message' | 'room_invite'; roomId?: string }
  ): PortalMessage {
    const { user, access } = this.assertWorkspaceCapability(actor, workspaceId, 'messages:send');
    const kind = input.kind === 'room_invite' ? 'room_invite' : 'message';
    const roomId = kind === 'room_invite' ? sanitizeText(input.roomId, 80) : undefined;
    const rawContent = sanitizeText(input.content, 4000);
    const content = rawContent || (kind === 'room_invite' && roomId ? `Started a live video room (${roomId}).` : '');

    if (!content) {
      throw new PortalError(400, 'EMPTY_MESSAGE', 'Message cannot be empty.');
    }
    if (kind === 'room_invite' && !roomId) {
      throw new PortalError(400, 'INVALID_ROOM', 'Room code is required for a room invite.');
    }

    const now = new Date().toISOString();
    const senderType: 'client' | 'agw_staff' = access.actorType === 'client' ? 'client' : 'agw_staff';
    const message: PortalMessage = {
      id: makeId('msg'),
      workspaceId,
      senderId: user.id,
      senderName: user.displayName,
      senderAvatar: user.avatar,
      senderType,
      content,
      kind,
      roomId,
      createdAt: now,
      readBy: [user.id],
    };

    this.state.messages.push(message);
    access.workspace.updatedAt = now;

    // Notify opposite side members inside this workspace only
    const recipients = this.state.memberships.filter(
      (m) =>
        m.workspaceId === workspaceId &&
        m.status === 'active' &&
        m.userId !== user.id
    );
    for (const r of recipients) {
      this.notify({
        recipientUserId: r.userId,
        workspaceId,
        kind: kind === 'room_invite' ? 'meeting' : 'message',
        title:
          kind === 'room_invite'
            ? `${user.displayName} invited you to a live ROOM call`
            : `New message in ${access.brand.name}`,
        targetRoute: `/portal?workspace=${workspaceId}`,
      });
    }

    this.recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: kind === 'room_invite' ? 'message.room_invite' : 'message.send',
      scopeType: 'workspace',
      scopeId: workspaceId,
      targetType: 'message',
      targetId: message.id,
      outcome: 'allow',
      summary: `Sent ${kind} in workspace (body omitted for privacy).`,
    });
    this.persist();
    return message;
  }

  markMessagesRead(actor: VerifiedActor, workspaceId: string): { updated: number } {
    const { user } = this.assertWorkspaceCapability(actor, workspaceId, 'messages:read');
    let updated = 0;
    for (const m of this.state.messages) {
      if (m.workspaceId === workspaceId && !m.readBy.includes(user.id)) {
        m.readBy.push(user.id);
        updated++;
      }
    }
    if (updated > 0) this.persist();
    return { updated };
  }

  // ------------------------------------------------------------------
  // Legacy Record Quarantine
  // ------------------------------------------------------------------

  registerLegacyRecord(recordType: LegacyQuarantineRecord['recordType'], legacyId: string, label: string) {
    if (this.state.legacyQuarantine.some((r) => r.recordType === recordType && r.legacyId === legacyId)) {
      return;
    }
    this.state.legacyQuarantine.push({
      id: makeId('leg'),
      recordType,
      legacyId,
      label: sanitizeText(label, 120) || legacyId,
      status: 'quarantined',
      discoveredAt: new Date().toISOString(),
    });
    this.persist();
  }

  assignLegacyRecord(actor: VerifiedActor, quarantineId: string, workspaceId: string) {
    const user = this.assertPlatformCapability(actor, 'legacy:quarantine_manage');
    const rec = this.state.legacyQuarantine.find((r) => r.id === quarantineId);
    if (!rec) throw new PortalError(404, 'NOT_FOUND', 'Quarantined record not found.');
    const ws = this.state.workspaces.find((w) => w.id === workspaceId);
    if (!ws) throw new PortalError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');

    rec.status = 'assigned';
    rec.assignedWorkspaceId = workspaceId;
    rec.assignedBy = user.id;
    rec.assignedAt = new Date().toISOString();

    this.recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'legacy.assign',
      scopeType: 'workspace',
      scopeId: workspaceId,
      targetType: rec.recordType,
      targetId: rec.legacyId,
      outcome: 'allow',
      summary: `Assigned quarantined ${rec.recordType} to workspace.`,
    });
    this.persist();
    return rec;
  }

  // ------------------------------------------------------------------
  // AGW Client Verification Codes (Strictly Distinct from Room Codes)
  // ------------------------------------------------------------------

  private generateAgwCode(): string {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Ambiguity-free Base32
    const bytes = crypto.randomBytes(16);
    let chars = '';
    for (let i = 0; i < 16; i++) {
      chars += alphabet[bytes[i] % alphabet.length];
    }
    return `AGW-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}-${chars.slice(12, 16)}`;
  }

  private normalizeAgwCode(raw: string): string {
    return raw.trim().toUpperCase().replace(/\s+/g, '');
  }

  issueAgwVerificationCode(
    actor: VerifiedActor,
    input: { label: string; targetBrandHint?: string; expiresInHours?: number; assignedStaffUserId?: string }
  ): { code: Omit<AgwVerificationCode, 'codeHash'>; rawCode: string } {
    if (!isServerFeatureEnabled('agwVerification')) {
      throw new PortalError(503, 'FEATURE_DISABLED', 'AGW verification codes are temporarily disabled.');
    }
    const issuer = this.assertPlatformCapability(actor, 'agw_codes:issue');
    const label = sanitizeText(input.label, 100);
    if (!label) {
      throw new PortalError(400, 'INVALID_LABEL', 'A short label is required (e.g., client engagement name).');
    }

    const hours = Math.min(Math.max(Number(input.expiresInHours) || 72, 1), 168);
    const rawCode = this.generateAgwCode();
    const now = new Date();
    const expires = new Date(now.getTime() + hours * 60 * 60 * 1000);

    const record: AgwVerificationCode = {
      id: makeId('vcd'),
      codeHash: hashToken(rawCode),
      codeHint: rawCode.slice(-4),
      label,
      targetBrandHint: sanitizeText(input.targetBrandHint, 80) || undefined,
      status: 'active',
      issuedBy: issuer.id,
      issuedByName: issuer.displayName,
      assignedStaffUserId: sanitizeText(input.assignedStaffUserId, 80) || issuer.id,
      expiresAt: expires.toISOString(),
      createdAt: now.toISOString(),
    };
    this.state.agwVerificationCodes.unshift(record);

    this.recordAudit({
      actorId: issuer.id,
      actorEmail: issuer.email,
      action: 'agw_code.issue',
      scopeType: 'platform',
      targetType: 'agw_verification_code',
      targetId: record.id,
      outcome: 'allow',
      summary: `Issued one-time AGW verification code (ends in ${record.codeHint}, expires in ${hours}h). Raw code omitted.`,
    });
    this.persist();

    const { codeHash: _hidden, ...safe } = record;
    return { code: safe, rawCode };
  }

  listAgwVerificationCodes(actor: VerifiedActor): Array<Omit<AgwVerificationCode, 'codeHash'>> {
    this.assertPlatformCapability(actor, 'agw_codes:list');
    const now = Date.now();
    return this.state.agwVerificationCodes.map(({ codeHash: _h, ...safe }) => {
      if (safe.status === 'active' && new Date(safe.expiresAt).getTime() < now) {
        return { ...safe, status: 'expired' as const };
      }
      return safe;
    });
  }

  redeemAgwVerificationCode(
    actor: VerifiedActor,
    workspaceId: string,
    rawInput: string
  ): { workspace: PortalWorkspace; verifiedAt: string; assignedStaffName?: string } {
    if (!isServerFeatureEnabled('agwVerification')) {
      throw new PortalError(503, 'FEATURE_DISABLED', 'AGW verification code redemption is temporarily disabled.');
    }
    const { user, access } = this.assertWorkspaceCapability(actor, workspaceId, 'agw_channel:redeem');
    const normalized = this.normalizeAgwCode(typeof rawInput === 'string' ? rawInput : '');

    if (!normalized) {
      throw new PortalError(400, 'CODE_REQUIRED', 'Enter your AGW verification code.');
    }
    // Explicitly prevent confusing normal Room meeting codes with AGW verification codes
    if (/^ROOM[-_]/i.test(normalized) || /^\d{4}$/.test(normalized)) {
      this.recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: 'agw_code.redeem',
        scopeType: 'workspace',
        scopeId: workspaceId,
        outcome: 'deny',
        summary: 'Rejected room meeting code entered in AGW verification field.',
      });
      throw new PortalError(
        400,
        'WRONG_CREDENTIAL_TYPE',
        'That looks like a Room meeting code. Room meeting codes only join calls — AGW client verification requires a separate AGW-XXXX-XXXX-XXXX-XXXX code issued by Armen GlobalWorks.'
      );
    }
    if (!/^AGW-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(normalized)) {
      this.recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: 'agw_code.redeem',
        scopeType: 'workspace',
        scopeId: workspaceId,
        outcome: 'deny',
        summary: 'Rejected malformed AGW verification code (raw value omitted).',
      });
      throw new PortalError(400, 'INVALID_CODE_FORMAT', 'Invalid AGW verification code format.');
    }

    const codeHash = hashToken(normalized);
    const codeRecord = this.state.agwVerificationCodes.find((c) => c.codeHash === codeHash);
    if (!codeRecord) {
      this.recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: 'agw_code.redeem',
        scopeType: 'workspace',
        scopeId: workspaceId,
        outcome: 'deny',
        summary: 'Invalid AGW verification code attempt (raw value omitted).',
      });
      throw new PortalError(404, 'CODE_INVALID', 'This AGW verification code is not valid.');
    }
    if (codeRecord.status === 'redeemed') {
      this.recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: 'agw_code.redeem',
        scopeType: 'workspace',
        scopeId: workspaceId,
        targetType: 'agw_verification_code',
        targetId: codeRecord.id,
        outcome: 'deny',
        summary: `Rejected already-redeemed AGW code (ends in ${codeRecord.codeHint}).`,
      });
      throw new PortalError(409, 'CODE_ALREADY_USED', 'This AGW verification code has already been redeemed.');
    }
    if (codeRecord.status === 'revoked') {
      throw new PortalError(410, 'CODE_REVOKED', 'This AGW verification code has been revoked.');
    }
    if (new Date(codeRecord.expiresAt).getTime() < Date.now()) {
      codeRecord.status = 'expired';
      this.persist();
      throw new PortalError(410, 'CODE_EXPIRED', 'This AGW verification code has expired. Request a new one from Armen GlobalWorks.');
    }
    if (access.workspace.agwVerified && access.workspace.agwChannelActive) {
      throw new PortalError(409, 'ALREADY_VERIFIED', 'This workspace already has an active verified AGW client channel.');
    }

    // Optional target brand hint guard prevents accidental redemption on the wrong workspace
    if (codeRecord.targetBrandHint) {
      const hintSlug = slugify(codeRecord.targetBrandHint);
      const wsSlug = slugify(access.workspace.name);
      if (hintSlug && wsSlug && hintSlug !== wsSlug) {
        this.recordAudit({
          actorId: user.id,
          actorEmail: user.email,
          action: 'agw_code.redeem',
          scopeType: 'workspace',
          scopeId: workspaceId,
          targetType: 'agw_verification_code',
          targetId: codeRecord.id,
          outcome: 'deny',
          summary: `Blocked redemption on mismatched workspace (code ends in ${codeRecord.codeHint}).`,
        });
        throw new PortalError(
          403,
          'WORKSPACE_MISMATCH',
          'This verification code was issued for a different brand workspace. Switch to the intended workspace and try again.'
        );
      }
    }

    // Atomic single-use consumption
    const now = new Date().toISOString();
    codeRecord.status = 'redeemed';
    codeRecord.redeemedAt = now;
    codeRecord.redeemedWorkspaceId = workspaceId;
    codeRecord.redeemedByUserId = user.id;

    access.workspace.agwVerified = true;
    access.workspace.agwChannelActive = true;
    access.workspace.agwVerifiedAt = now;
    access.workspace.agwVerifiedByCodeId = codeRecord.id;
    access.workspace.agwRevokedAt = undefined;
    access.workspace.updatedAt = now;

    // Assign scoped AGW staff liaison ONLY to this verified workspace (never general brand spaces)
    let assignedStaffName: string | undefined;
    const liaison =
      this.state.users.find((u) => u.id === codeRecord.assignedStaffUserId && u.isStaff && u.status === 'active') ||
      this.state.users.find((u) => u.platformRole === 'platform_owner' && u.status === 'active');

    if (liaison && liaison.id !== user.id) {
      assignedStaffName = liaison.displayName;
      const existingStaffMem = this.state.memberships.find(
        (m) => m.userId === liaison.id && m.scopeType === 'workspace' && m.scopeId === workspaceId
      );
      if (existingStaffMem) {
        existingStaffMem.status = 'active';
        existingStaffMem.actorType = 'agw_staff';
        existingStaffMem.role = 'account_lead';
        existingStaffMem.revokedAt = undefined;
        existingStaffMem.revokedBy = undefined;
      } else {
        this.state.memberships.push({
          id: makeId('mem'),
          userId: liaison.id,
          userEmail: liaison.email,
          userDisplayName: liaison.displayName,
          scopeType: 'workspace',
          scopeId: workspaceId,
          workspaceId,
          organizationId: access.organization.id,
          actorType: 'agw_staff',
          role: 'account_lead',
          status: 'active',
          grantedBy: codeRecord.issuedBy,
          createdAt: now,
        });
      }
      this.notify({
        recipientUserId: liaison.id,
        workspaceId,
        kind: 'agw_verification',
        title: `Verified AGW channel unlocked for ${access.brand.name}`,
        targetRoute: `/portal?workspace=${workspaceId}`,
      });
    }

    this.recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'agw_code.redeem',
      scopeType: 'workspace',
      scopeId: workspaceId,
      targetType: 'agw_verification_code',
      targetId: codeRecord.id,
      outcome: 'allow',
      summary: `Redeemed AGW verification code (ends in ${codeRecord.codeHint}); verified badge and direct AGW channel activated.`,
    });
    this.persist();
    return { workspace: access.workspace, verifiedAt: now, assignedStaffName };
  }

  revokeAgwVerificationCode(actor: VerifiedActor, codeId: string): Omit<AgwVerificationCode, 'codeHash'> {
    const revoker = this.assertPlatformCapability(actor, 'agw_codes:revoke');
    const codeRecord = this.state.agwVerificationCodes.find((c) => c.id === codeId);
    if (!codeRecord) {
      throw new PortalError(404, 'CODE_NOT_FOUND', 'Verification code not found.');
    }
    codeRecord.status = 'revoked';
    codeRecord.revokedAt = new Date().toISOString();
    codeRecord.revokedBy = revoker.id;

    this.recordAudit({
      actorId: revoker.id,
      actorEmail: revoker.email,
      action: 'agw_code.revoke',
      scopeType: 'platform',
      targetType: 'agw_verification_code',
      targetId: codeRecord.id,
      outcome: 'allow',
      summary: `Revoked AGW verification code (ends in ${codeRecord.codeHint}).`,
    });
    this.persist();
    const { codeHash: _h, ...safe } = codeRecord;
    return safe;
  }

  revokeAgwClientAccess(actor: VerifiedActor, workspaceId: string): PortalWorkspace {
    const revoker = this.assertPlatformCapability(actor, 'agw_codes:revoke');
    const ws = this.state.workspaces.find((w) => w.id === workspaceId);
    if (!ws) throw new PortalError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');

    const now = new Date().toISOString();
    ws.agwVerified = false;
    ws.agwChannelActive = false;
    ws.agwRevokedAt = now;
    ws.updatedAt = now;

    // Immediately revoke AGW staff memberships on this workspace
    for (const m of this.state.memberships) {
      if (m.workspaceId === workspaceId && m.actorType === 'agw_staff' && m.status === 'active') {
        m.status = 'revoked';
        m.revokedAt = now;
        m.revokedBy = revoker.id;
      }
    }

    this.recordAudit({
      actorId: revoker.id,
      actorEmail: revoker.email,
      action: 'agw_client.revoke',
      scopeType: 'workspace',
      scopeId: workspaceId,
      targetType: 'workspace',
      targetId: workspaceId,
      outcome: 'allow',
      summary: 'Revoked AGW verified badge and live AGW staff channel access. Prior records retained per audit policy.',
    });
    this.persist();
    return ws;
  }

  // ------------------------------------------------------------------
  // Honest AGW Staff Availability (No 24/7 Guarantee)
  // ------------------------------------------------------------------

  getAgwAvailability(): AgwAvailabilityInfo {
    const staffUsers = this.state.users.filter((u) => u.isStaff && u.status === 'active');
    const activeCount = staffUsers.filter((u) => u.availability === 'active').length;
    const roster = staffUsers.map((u) => ({
      displayName: u.displayName,
      primaryTitle:
        u.platformRole === 'acting_manager'
          ? u.staffTitle || 'Editor at Armen VisualWorks'
          : u.staffTitle || 'Owner',
      secondaryTitle:
        u.platformRole === 'acting_manager'
          ? u.staffSecondaryTitle || 'Acting Manager at Armen GlobalWorks'
          : u.staffSecondaryTitle || 'Armen GlobalWorks',
      availability: u.availability || 'queued',
    }));

    if (activeCount > 0) {
      return {
        status: 'active',
        headline: 'Team member currently active',
        note: 'Verified client messages are delivered to your assigned channel. Response times depend on team workload.',
        activeStaffCount: activeCount,
        staffRoster: roster,
      };
    }

    return {
      status: 'queued',
      headline: 'No staff active right now — messages are queued',
      note: 'ROOM does not offer guaranteed 24/7 live response. Messages sent in a verified AGW client channel are saved securely and reviewed when our team is next online.',
      activeStaffCount: 0,
      staffRoster: roster,
    };
  }

  updateStaffAvailability(actor: VerifiedActor, availability: StaffAvailabilityStatus): PortalUser {
    const user = this.assertActiveUser(actor);
    if (!user.isStaff) {
      throw new PortalError(403, 'FORBIDDEN', 'Only AGW staff accounts can update staff availability.');
    }
    user.availability = availability === 'active' || availability === 'away' ? availability : 'queued';
    user.updatedAt = new Date().toISOString();
    this.persist();
    return user;
  }

  // ------------------------------------------------------------------
  // Optional Unlisted Public Profiles (Field-Level Opt-In Only)
  // ------------------------------------------------------------------

  getMyPublicProfile(actor: VerifiedActor): PublicProfile {
    const user = this.assertActiveUser(actor);
    const existing = this.state.publicProfiles.find((p) => p.userId === user.id);
    if (existing) return existing;
    return {
      userId: user.id,
      slug: slugify(user.displayName || user.id),
      visibility: 'unlisted',
      displayName: user.displayName || '',
      bio: '',
      website: '',
      roleTitle: '',
      showDisplayName: false,
      showBio: false,
      showWebsite: false,
      showRole: false,
      updatedAt: new Date().toISOString(),
    };
  }

  updateMyPublicProfile(actor: VerifiedActor, input: Partial<PublicProfile>): PublicProfile {
    if (!isServerFeatureEnabled('publicProfiles')) {
      throw new PortalError(503, 'FEATURE_DISABLED', 'Public profiles are currently disabled.');
    }
    const user = this.assertActiveUser(actor);
    const cleanSlug = slugify(input.slug || user.displayName || user.id);
    const collision = this.state.publicProfiles.find((p) => p.slug === cleanSlug && p.userId !== user.id);
    if (collision) {
      throw new PortalError(409, 'SLUG_TAKEN', 'That profile link name is already in use.');
    }
    let cleanWebsite = sanitizeText(input.website, 200);
    if (cleanWebsite && !/^https?:\/\//i.test(cleanWebsite)) {
      cleanWebsite = '';
    }
    const now = new Date().toISOString();
    const profile: PublicProfile = {
      userId: user.id,
      slug: cleanSlug,
      visibility: input.visibility === 'public' ? 'public' : 'unlisted',
      displayName: sanitizeText(input.displayName, 80),
      bio: sanitizeText(input.bio, 400),
      website: cleanWebsite,
      roleTitle: sanitizeText(input.roleTitle, 80),
      showDisplayName: Boolean(input.showDisplayName),
      showBio: Boolean(input.showBio),
      showWebsite: Boolean(input.showWebsite),
      showRole: Boolean(input.showRole),
      updatedAt: now,
    };
    const idx = this.state.publicProfiles.findIndex((p) => p.userId === user.id);
    if (idx >= 0) {
      this.state.publicProfiles[idx] = profile;
    } else {
      this.state.publicProfiles.push(profile);
    }
    this.recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'profile.update',
      scopeType: 'platform',
      targetType: 'public_profile',
      targetId: profile.slug,
      outcome: 'allow',
      summary: `Updated profile visibility (${profile.visibility}). Email and workspace memberships remain private.`,
    });
    this.persist();
    return profile;
  }

  getPublicProfileBySlug(slug: string): PublicProfileView | null {
    if (!isServerFeatureEnabled('publicProfiles')) return null;
    const target = this.state.publicProfiles.find((p) => p.slug === slugify(slug));
    if (!target || target.visibility !== 'public') return null;
    // STRICT field-level opt-in: NEVER expose email, activity, memberships, messages, notes, or files
    return {
      slug: target.slug,
      ...(target.showDisplayName && target.displayName ? { displayName: target.displayName } : {}),
      ...(target.showBio && target.bio ? { bio: target.bio } : {}),
      ...(target.showWebsite && target.website ? { website: target.website } : {}),
      ...(target.showRole && target.roleTitle ? { roleTitle: target.roleTitle } : {}),
      updatedAt: target.updatedAt,
    };
  }

  // ------------------------------------------------------------------
  // Workspace Export & Confirmed Deletion Request
  // ------------------------------------------------------------------

  exportWorkspaceData(actor: VerifiedActor, workspaceId: string) {
    const { user, access } = this.assertWorkspaceCapability(actor, workspaceId, 'workspace:export');
    const members = this.state.memberships
      .filter((m) => m.workspaceId === workspaceId && m.status === 'active')
      .map((m) => ({
        displayName: m.userDisplayName || 'Member',
        actorType: m.actorType,
        role: m.role,
        joinedAt: m.createdAt,
      }));
    const projects = this.state.projects.filter((p) => p.workspaceId === workspaceId);
    const requests = this.state.workRequests.filter(
      (r) => r.workspaceId === workspaceId && r.visibility === 'shared'
    );
    const messages = this.state.messages
      .filter((m) => m.workspaceId === workspaceId)
      .map((m) => ({
        senderName: m.senderName,
        senderType: m.senderType,
        content: m.content,
        kind: m.kind,
        createdAt: m.createdAt,
      }));
    const announcements = this.getAnnouncementsForWorkspace(workspaceId, access.actorType);

    this.recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'workspace.export',
      scopeType: 'workspace',
      scopeId: workspaceId,
      targetType: 'workspace',
      targetId: workspaceId,
      outcome: 'allow',
      summary: 'Exported workspace records as JSON.',
    });

    return {
      exportedAt: new Date().toISOString(),
      workspace: {
        id: access.workspace.id,
        name: access.workspace.name,
        organizationName: access.organization.name,
        agwVerified: Boolean(access.workspace.agwVerified),
        memberLimit: access.workspace.memberLimit || MAX_WORKSPACE_MEMBERS,
        createdAt: access.workspace.createdAt,
      },
      members,
      projects,
      requests,
      messages,
      announcements,
    };
  }

  requestWorkspaceDeletion(actor: VerifiedActor, workspaceId: string, confirmName: string) {
    const { user, access } = this.assertWorkspaceCapability(actor, workspaceId, 'workspace:delete');
    if (sanitizeText(confirmName, 120).toLowerCase() !== access.workspace.name.trim().toLowerCase()) {
      throw new PortalError(400, 'CONFIRMATION_MISMATCH', 'Please type the exact workspace name to confirm deletion.');
    }
    const now = new Date().toISOString();
    access.workspace.status = 'disabled';
    access.workspace.agwChannelActive = false;
    access.workspace.deletionRequestedAt = now;
    access.workspace.deletionRequestedBy = user.id;
    access.workspace.updatedAt = now;

    this.recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'workspace.deletion_requested',
      scopeType: 'workspace',
      scopeId: workspaceId,
      targetType: 'workspace',
      targetId: workspaceId,
      outcome: 'allow',
      summary: 'Workspace disabled and queued for deletion review. Redacted security audit records retained per policy.',
    });
    this.persist();
    return {
      status: 'disabled_pending_deletion',
      requestedAt: now,
      retentionNote: 'Access is disabled immediately. Permanent record purge follows Armen GlobalWorks retention review; redacted security audit entries are retained.',
    };
  }
}

export const portalStore = new PortalStore();
