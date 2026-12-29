/**
 * ROOM by Armen GlobalWorks (AGW)
 * Multi-Tenant Client Portal Domain Model & Capability-Based RBAC Types
 */

export type PlatformRole =
  | 'platform_owner'
  | 'platform_admin'
  | 'announcements_manager'
  | 'none';

export type StaffWorkspaceRole =
  | 'account_lead'
  | 'specialist'
  | 'reviewer';

export type ClientWorkspaceRole =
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
  | 'audit:read'
  | 'emergency_access:request'
  | 'legacy:quarantine_manage';

export type WorkspaceCapability =
  | 'workspace:read'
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

export interface PortalUser {
  id: string; // Firebase Auth UID or server-verified account ID
  email: string;
  displayName: string;
  avatar?: string;
  emailVerified: boolean;
  isStaff: boolean;
  platformRole: PlatformRole;
  status: 'active' | 'disabled';
  createdAt: string;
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
  workspaceId: string; // 1:1 with private client space
  name: string;
  slug: string;
  status: LifecycleStatus;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PortalWorkspace {
  id: string;
  kind: 'client_brand';
  organizationId: string;
  brandId: string;
  name: string;
  status: LifecycleStatus;
  clientInternalDiscussionEnabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PortalProject {
  id: string;
  workspaceId: string;
  brandId: string;
  organizationId: string;
  title: string;
  description: string;
  engagementType: string; // Configurable label (e.g., campaign, design, distribution, audio)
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
  requestType: string; // e.g., brief, review, copy_approval, asset_supply, general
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
  targetIds: string[]; // org IDs, brand IDs, or workspace IDs depending on audienceType
  resolvedWorkspaceIds: string[]; // server-computed audience snapshot at publish time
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
  kind: 'invitation' | 'request' | 'approval' | 'announcement' | 'meeting' | 'access_change' | 'message';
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
  }>;
  unreadNotifications: number;
}
