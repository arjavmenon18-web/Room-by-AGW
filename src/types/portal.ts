/**
 * ROOM by Armen GlobalWorks
 * Multi-Tenant Workspace, Optional Code-Gated AGW Client Channel & Capability RBAC Types
 */

export const MAX_WORKSPACE_MEMBERS = 10;

export type PlatformRole =
  | 'platform_owner'
  | 'platform_admin'
  | 'acting_manager' // Scoped AGW staff role (e.g., Ray Johns: routine client communication)
  | 'announcements_manager'
  | 'none';

export type StaffWorkspaceRole =
  | 'account_lead'
  | 'specialist'
  | 'reviewer';

// General brand workspace roles (new spec) + backward-compatible client aliases
export type ClientWorkspaceRole =
  | 'owner'
  | 'admin'
  | 'editor'
  | 'member'
  | 'viewer'
  | 'client_admin'
  | 'client_collaborator'
  | 'client_approver'
  | 'client_readonly';

export type WorkspaceRole = StaffWorkspaceRole | ClientWorkspaceRole;

export type PlatformCapability =
  | 'platform:settings'
  | 'staff:manage'
  | 'staff:assign'
  | 'org:manage'
  | 'brand:create'
  | 'brand:manage'
  | 'onboarding:review'
  | 'announcements:all_brands'
  | 'announcements:manage'
  | 'agw_codes:issue'
  | 'agw_codes:revoke'
  | 'agw_codes:list'
  | 'client_channel:respond'
  | 'audit:read'
  | 'emergency_access:request'
  | 'legacy:quarantine_manage';

export type WorkspaceCapability =
  | 'workspace:read'
  | 'workspace:settings'
  | 'workspace:export'
  | 'workspace:delete'
  | 'members:manage'
  | 'projects:manage'
  | 'messages:read'
  | 'messages:send'
  | 'internal_notes:read'
  | 'internal_notes:write'
  | 'files:upload'
  | 'files:download'
  | 'requests:create'
  | 'requests:respond'
  | 'requests:approve'
  | 'agw_channel:redeem'
  | 'keep:read_shared'
  | 'keep:write_shared'
  | 'keep:read_internal'
  | 'keep:write_internal'
  | 'announcements:create'
  | 'announcements:publish'
  | 'meetings:create'
  | 'meetings:manage'
  | 'exports:run'
  | 'audit:read';

export type RecordVisibility = 'private' | 'shared' | 'internal';

export type LifecycleStatus = 'active' | 'pending_review' | 'disabled' | 'archived';

export type StaffAvailabilityStatus = 'active' | 'away' | 'queued';

export interface StaffProfile {
  userId: string;
  displayName: string;
  primaryTitle: string;
  secondaryTitle?: string;
  availability: StaffAvailabilityStatus;
  updatedAt: string;
}

export interface PortalUser {
  id: string; // Firebase Auth UID or server-verified account ID
  email: string;
  displayName: string;
  avatar?: string;
  emailVerified: boolean;
  isStaff: boolean;
  platformRole: PlatformRole;
  staffTitle?: string;
  staffSecondaryTitle?: string;
  availability?: StaffAvailabilityStatus;
  status: 'active' | 'disabled';
  createdAt: string;
  updatedAt: string;
}

export interface PublicProfile {
  userId: string;
  slug: string;
  visibility: 'unlisted' | 'public';
  displayName: string;
  bio: string;
  website: string;
  roleTitle: string;
  showDisplayName: boolean;
  showBio: boolean;
  showWebsite: boolean;
  showRole: boolean;
  updatedAt: string;
}

export interface PublicProfileView {
  slug: string;
  displayName?: string;
  bio?: string;
  website?: string;
  roleTitle?: string;
  updatedAt: string;
}

export interface PortalOrganization {
  id: string;
  name: string;
  slug: string;
  primaryContactEmail?: string;
  status: LifecycleStatus;
  createdAt: string;
  updatedAt: string;
}

export interface PortalBrand {
  id: string;
  organizationId: string;
  workspaceId: string; // 1:1 with private brand workspace
  name: string;
  slug: string;
  status: LifecycleStatus;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PortalWorkspace {
  id: string;
  kind: 'client_brand' | 'agw_master';
  organizationId: string;
  brandId: string;
  name: string;
  status: LifecycleStatus;
  clientInternalDiscussionEnabled: boolean;
  memberLimit?: number; // Defaults to MAX_WORKSPACE_MEMBERS (10)
  // Optional AGW verified client relationship (ONLY activated via code redemption)
  agwVerified?: boolean;
  agwChannelActive?: boolean;
  agwVerifiedAt?: string;
  agwVerifiedByCodeId?: string;
  agwRevokedAt?: string;
  deletionRequestedAt?: string;
  deletionRequestedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AgwVerificationCode {
  id: string;
  codeHash: string; // SHA-256 hash; raw verification code is NEVER stored
  codeHint: string; // Last 4 characters only for operator identification
  label: string;
  targetBrandHint?: string;
  status: 'active' | 'redeemed' | 'expired' | 'revoked';
  issuedBy: string;
  issuedByName: string;
  assignedStaffUserId?: string;
  expiresAt: string;
  redeemedAt?: string;
  redeemedWorkspaceId?: string;
  redeemedByUserId?: string;
  revokedAt?: string;
  revokedBy?: string;
  createdAt: string;
}

export interface PortalProject {
  id: string;
  workspaceId: string;
  brandId: string;
  organizationId: string;
  title: string;
  description: string;
  engagementType: string;
  status: 'active' | 'paused' | 'completed' | 'archived';
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface PortalMembership {
  id: string;
  userId: string;
  userEmail?: string;
  userDisplayName?: string;
  scopeType: 'organization' | 'workspace' | 'project';
  scopeId: string;
  workspaceId?: string;
  organizationId?: string;
  actorType: 'agw_staff' | 'client';
  role: WorkspaceRole;
  status: 'active' | 'revoked';
  invitationId?: string;
  grantedBy: string;
  createdAt: string;
  revokedAt?: string;
  revokedBy?: string;
}

export interface PortalInvitation {
  id: string;
  tokenHash: string; // SHA-256 hash; raw token is never persisted
  email: string;
  scopeType: 'platform' | 'workspace' | 'project';
  scopeId: string;
  actorType: 'agw_staff' | 'client';
  role: PlatformRole | WorkspaceRole;
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  invitedBy: string;
  createdAt: string;
  expiresAt: string;
  acceptedAt?: string;
  acceptedBy?: string;
}

export interface OnboardingRequest {
  id: string;
  organizationName: string;
  brandName: string;
  contactName: string;
  contactEmail: string;
  requesterUserId?: string;
  engagementSummary: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNote?: string;
  createdOrganizationId?: string;
  createdBrandId?: string;
  createdWorkspaceId?: string;
  createdAt: string;
}

export type WorkRequestStatus =
  | 'draft'
  | 'awaiting_client'
  | 'awaiting_agw'
  | 'in_progress'
  | 'approved'
  | 'blocked'
  | 'completed'
  | 'cancelled';

export interface DeliverableVersion {
  id: string;
  versionNumber: number;
  label: string;
  fileName?: string;
  externalRef?: string;
  mimeType?: string;
  sizeBytes?: number;
  uploadedBy: string;
  uploadedByName: string;
  uploadedAt: string;
  state: 'draft' | 'final';
}

export interface ApprovalRecord {
  id: string;
  requestId: string;
  versionId: string;
  versionNumber: number;
  approverId: string;
  approverName: string;
  decision: 'approved' | 'changes_requested';
  comment?: string;
  decidedAt: string;
  supersededByVersionId?: string;
}

export interface WorkRequest {
  id: string;
  workspaceId: string;
  brandId: string;
  projectId?: string;
  title: string;
  description: string;
  requestType: string;
  status: WorkRequestStatus;
  responsibleSide: 'agw' | 'client';
  assignedToUserId?: string;
  dueDate?: string;
  visibility: 'shared' | 'internal';
  currentVersionId?: string;
  versions: DeliverableVersion[];
  approvals: ApprovalRecord[];
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export type AnnouncementAudienceType =
  | 'all_active_brands'
  | 'selected_organizations'
  | 'selected_brands'
  | 'selected_workspaces';

export interface AnnouncementReply {
  id: string;
  announcementId: string;
  workspaceId: string;
  authorId: string;
  authorName: string;
  authorType: 'agw_staff' | 'client';
  content: string;
  createdAt: string;
}

export interface PortalAnnouncement {
  id: string;
  title: string;
  body: string;
  kind: 'service_notice' | 'update';
  audienceType: AnnouncementAudienceType;
  targetIds: string[];
  resolvedWorkspaceIds: string[];
  recipientCount: number;
  expectsResponse: boolean;
  status: 'draft' | 'published' | 'retracted' | 'archived';
  createdBy: string;
  createdByName: string;
  publishedAt?: string;
  retractedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ClientFacingAnnouncement {
  id: string;
  title: string;
  body: string;
  kind: 'service_notice' | 'update';
  expectsResponse: boolean;
  status: 'published' | 'retracted';
  publishedByName: string;
  publishedAt?: string;
  workspaceId: string;
  replies: AnnouncementReply[];
}

export interface EmergencyAccessGrant {
  id: string;
  actorUserId: string;
  workspaceId: string;
  reason: string;
  grantedAt: string;
  expiresAt: string;
  revokedAt?: string;
}

export interface AuditEvent {
  id: string;
  actorId: string;
  actorEmail?: string;
  action: string;
  scopeType: 'platform' | 'organization' | 'workspace' | 'project' | 'room';
  scopeId?: string;
  targetType?: string;
  targetId?: string;
  outcome: 'allow' | 'deny';
  summary: string;
  createdAt: string;
}

export interface PortalNotification {
  id: string;
  recipientUserId: string;
  workspaceId?: string;
  kind: 'invitation' | 'request' | 'approval' | 'announcement' | 'meeting' | 'access_change' | 'message' | 'agw_verification';
  title: string;
  targetRoute: string;
  read: boolean;
  createdAt: string;
}

export interface PortalMessage {
  id: string;
  workspaceId: string;
  senderId: string;
  senderName: string;
  senderAvatar?: string;
  senderType: 'client' | 'agw_staff';
  content: string;
  kind: 'message' | 'room_invite';
  roomId?: string;
  createdAt: string;
  readBy: string[];
}

export interface InboxThreadSummary {
  workspace: PortalWorkspace;
  brand: PortalBrand;
  organizationName: string;
  contactEmail?: string;
  role: WorkspaceRole | 'emergency_access';
  actorType: 'agw_staff' | 'client' | 'emergency';
  capabilities: WorkspaceCapability[];
  isEmergencyAccess?: boolean;
  agwVerified?: boolean;
  agwChannelActive?: boolean;
  lastMessage: {
    id: string;
    senderName: string;
    senderType: 'client' | 'agw_staff';
    content: string;
    kind: 'message' | 'room_invite';
    createdAt: string;
  } | null;
  unreadCount: number;
  messageCount: number;
  updatedAt: string;
}

export interface LegacyQuarantineRecord {
  id: string;
  recordType: 'room' | 'conversation' | 'keep_item' | 'meeting_record';
  legacyId: string;
  label: string;
  status: 'quarantined' | 'assigned';
  assignedWorkspaceId?: string;
  assignedBy?: string;
  assignedAt?: string;
  discoveredAt: string;
}

export interface AgwAvailabilityInfo {
  status: StaffAvailabilityStatus;
  headline: string;
  note: string;
  activeStaffCount: number;
  staffRoster: Array<{
    displayName: string;
    primaryTitle: string;
    secondaryTitle?: string;
    availability: StaffAvailabilityStatus;
  }>;
}

export interface PortalMeResponse {
  authenticated: boolean;
  needsOwnerBootstrap: boolean;
  canClaimOwner: boolean;
  user: PortalUser | null;
  platformCapabilities: PlatformCapability[];
  workspaces: Array<{
    workspace: PortalWorkspace;
    brand: PortalBrand;
    organizationName: string;
    role: WorkspaceRole | 'emergency_access';
    actorType: 'agw_staff' | 'client' | 'emergency';
    capabilities: WorkspaceCapability[];
    isEmergencyAccess?: boolean;
    memberCount?: number;
    pendingInviteCount?: number;
    memberLimit?: number;
  }>;
  unreadNotifications: number;
  featureFlags?: Record<string, { enabled: boolean; stage: 'live' | 'beta' | 'planned'; label: string }>;
}
