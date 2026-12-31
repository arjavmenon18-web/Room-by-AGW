export type ReviewStatus =
  | 'draft'
  | 'submitted'
  | 'changes_requested'
  | 'approved'
  | 'superseded';

export type ReviewAudience = 'workspace_only' | 'agw_verified';

export type CommentVisibility = 'client_visible' | 'internal';

export interface ValidatedAttachmentMeta {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  safeUrl: string;
  uploadedAt: string;
}

export interface ReviewRevision {
  id: string;
  versionNumber: number;
  label: string;
  summary: string;
  contentHash: string; // SHA-256 of canonical revision snapshot
  attachments: ValidatedAttachmentMeta[];
  createdBy: string;
  createdByName: string;
  createdAt: string;
  supersededByRevisionId?: string;
  status: 'active' | 'approved' | 'changes_requested' | 'superseded';
}

export interface ReviewComment {
  id: string;
  reviewId: string;
  revisionId?: string;
  authorId: string;
  authorName: string;
  visibility: CommentVisibility;
  body: string;
  createdAt: string;
}

export interface ReviewDecision {
  id: string;
  reviewId: string;
  revisionId: string;
  versionNumber: number;
  revisionHash: string;
  decidedBy: string;
  decidedByName: string;
  decision: 'approved' | 'changes_requested';
  note?: string;
  decidedAt: string;
  supersededAt?: string;
}

export interface FeedbackReviewItem {
  id: string;
  workspaceId: string;
  title: string;
  purpose: string;
  audience: ReviewAudience;
  status: ReviewStatus;
  currentRevisionId?: string;
  revisions: ReviewRevision[];
  comments: ReviewComment[];
  decisions: ReviewDecision[];
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface TestimonialConsent {
  id: string;
  workspaceId: string;
  authorUserId: string;
  authorName: string;
  attribution: string;
  quote: string;
  scope: 'portfolio_case_study' | 'website_quote' | 'internal_only';
  status: 'active' | 'withdrawn';
  grantedAt: string;
  withdrawnAt?: string;
}

export interface AgwSyncOutboxEvent {
  id: string;
  idempotencyKey: string;
  workspaceId: string;
  eventType: 'review_submitted' | 'revision_approved' | 'changes_requested' | 'consent_updated';
  targetId: string;
  status: 'pending' | 'dispatched';
  createdAt: string;
}

export interface FeedbackAuditEntry {
  id: string;
  workspaceId: string;
  actorId: string;
  action: string;
  targetId?: string;
  outcome: 'allow' | 'deny';
  summary: string;
  createdAt: string;
}
