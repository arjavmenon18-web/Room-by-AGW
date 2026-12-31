import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  AgwSyncOutboxEvent,
  CommentVisibility,
  FeedbackAuditEntry,
  FeedbackReviewItem,
  ReviewAudience,
  ReviewComment,
  ReviewDecision,
  ReviewRevision,
  TestimonialConsent,
  ValidatedAttachmentMeta,
} from '../src/types/feedback';
import type { VerifiedActor } from './auth';
import { PortalStore, portalStore } from './portal';

export class FeedbackError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/svg+xml',
  'text/plain',
  'text/markdown',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip',
]);

const MAX_ATTACHMENT_BYTES = 50 * 1024 * 1024; // 50 MB metadata ceiling

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function cleanText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function sanitizeSafeUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function validateAttachments(raw: unknown): ValidatedAttachmentMeta[] {
  if (!Array.isArray(raw)) return [];
  const result: ValidatedAttachmentMeta[] = [];
  for (const entry of raw.slice(0, 10)) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const fileName = cleanText(item.fileName, 160);
    const mimeType = cleanText(item.mimeType, 120).toLowerCase();
    const sizeBytes = Number(item.sizeBytes);
    const safeUrl = sanitizeSafeUrl(item.safeUrl || item.url);

    if (!fileName) {
      throw new FeedbackError(400, 'INVALID_ATTACHMENT', 'Attachment file name is required.');
    }
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      throw new FeedbackError(
        400,
        'UNSUPPORTED_MIME',
        `Attachment type "${mimeType || 'unknown'}" is not allowed.`
      );
    }
    if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > MAX_ATTACHMENT_BYTES) {
      throw new FeedbackError(
        400,
        'INVALID_FILE_SIZE',
        'Attachment size must be between 1 byte and 50 MB.'
      );
    }
    if (!safeUrl) {
      throw new FeedbackError(400, 'INVALID_ATTACHMENT_URL', 'Attachment URL must use https:// or http://.');
    }
    result.push({
      id: makeId('att'),
      fileName,
      mimeType,
      sizeBytes: Math.round(sizeBytes),
      safeUrl,
      uploadedAt: new Date().toISOString(),
    });
  }
  return result;
}

export function computeRevisionHash(payload: {
  reviewId: string;
  versionNumber: number;
  label: string;
  summary: string;
  attachments: Array<{ fileName: string; mimeType: string; sizeBytes: number; safeUrl: string }>;
}): string {
  const canonical = JSON.stringify({
    reviewId: payload.reviewId,
    versionNumber: payload.versionNumber,
    label: payload.label,
    summary: payload.summary,
    attachments: payload.attachments.map((a) => ({
      fileName: a.fileName,
      mimeType: a.mimeType,
      sizeBytes: a.sizeBytes,
      safeUrl: a.safeUrl,
    })),
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

interface FeedbackStoreState {
  reviews: FeedbackReviewItem[];
  testimonials: TestimonialConsent[];
  outbox: AgwSyncOutboxEvent[];
  audit: FeedbackAuditEntry[];
}

function emptyState(): FeedbackStoreState {
  return { reviews: [], testimonials: [], outbox: [], audit: [] };
}

export class FeedbackStore {
  private state: FeedbackStoreState;
  private filePath: string | null;
  private pStore: PortalStore;

  constructor(options?: { filePath?: string; pStore?: PortalStore }) {
    this.pStore = options?.pStore || portalStore;
    if (options?.filePath === ':memory:') {
      this.filePath = null;
    } else {
      this.filePath = options?.filePath || path.join(process.cwd(), '.data', 'feedback-store.json');
    }
    this.state = this.load();
  }

  private load(): FeedbackStoreState {
    if (!this.filePath) return emptyState();
    try {
      if (!fs.existsSync(this.filePath)) return emptyState();
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Partial<FeedbackStoreState>;
      return {
        reviews: Array.isArray(parsed.reviews) ? parsed.reviews : [],
        testimonials: Array.isArray(parsed.testimonials) ? parsed.testimonials : [],
        outbox: Array.isArray(parsed.outbox) ? parsed.outbox : [],
        audit: Array.isArray(parsed.audit) ? parsed.audit : [],
      };
    } catch {
      return emptyState();
    }
  }

  private persist(): void {
    if (!this.filePath) return;
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const tmp = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), { mode: 0o600 });
      fs.renameSync(tmp, this.filePath);
    } catch (err) {
      console.warn('[FeedbackStore] Persistence warning:', err);
    }
  }

  private auditLog(entry: Omit<FeedbackAuditEntry, 'id' | 'createdAt'>): void {
    this.state.audit.unshift({
      id: makeId('faud'),
      createdAt: new Date().toISOString(),
      ...entry,
    });
    if (this.state.audit.length > 2000) this.state.audit.length = 2000;
    this.persist();
  }

  private enqueueAgwOutbox(params: {
    idempotencyKey: string;
    workspaceId: string;
    agwVerified: boolean;
    eventType: AgwSyncOutboxEvent['eventType'];
    targetId: string;
  }): AgwSyncOutboxEvent | null {
    if (!params.agwVerified) return null;
    const existing = this.state.outbox.find((e) => e.idempotencyKey === params.idempotencyKey);
    if (existing) return existing;
    const event: AgwSyncOutboxEvent = {
      id: makeId('obx'),
      idempotencyKey: params.idempotencyKey,
      workspaceId: params.workspaceId,
      eventType: params.eventType,
      targetId: params.targetId,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    this.state.outbox.unshift(event);
    return event;
  }

  private requireAccess(actor: VerifiedActor, workspaceId: string) {
    const user = this.pStore.upsertUserFromActor(actor);
    const access = this.pStore.resolveWorkspaceAccess(user, workspaceId);
    if (!access) {
      this.auditLog({
        workspaceId,
        actorId: user.id,
        action: 'feedback.access',
        outcome: 'deny',
        summary: 'Denied cross-tenant feedback access.',
      });
      throw new FeedbackError(403, 'WORKSPACE_ACCESS_DENIED', 'Access denied for this workspace.');
    }
    return {
      user,
      access,
      canInternalNotes: access.capabilities.includes('internal_notes:read'),
      canWriteInternal: access.capabilities.includes('internal_notes:write'),
      canApprove: access.capabilities.includes('requests:approve') || access.role === 'owner' || access.role === 'admin' || access.role === 'client_admin' || access.role === 'client_approver',
    };
  }

  private sanitizeReviewForViewer(review: FeedbackReviewItem, canInternalNotes: boolean): FeedbackReviewItem {
    return {
      ...review,
      comments: canInternalNotes
        ? review.comments
        : review.comments.filter((c) => c.visibility === 'client_visible'),
    };
  }

  listReviews(actor: VerifiedActor, workspaceId: string): FeedbackReviewItem[] {
    const { canInternalNotes } = this.requireAccess(actor, workspaceId);
    return this.state.reviews
      .filter((r) => r.workspaceId === workspaceId)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .map((r) => this.sanitizeReviewForViewer(r, canInternalNotes));
  }

  createReview(
    actor: VerifiedActor,
    workspaceId: string,
    input: {
      title: string;
      purpose: string;
      audience?: ReviewAudience;
      initialLabel?: string;
      initialSummary?: string;
      attachments?: unknown;
      submitNow?: boolean;
    }
  ): FeedbackReviewItem {
    const { user, access, canInternalNotes } = this.requireAccess(actor, workspaceId);
    const title = cleanText(input.title, 160);
    const purpose = cleanText(input.purpose, 240);
    if (!title) throw new FeedbackError(400, 'INVALID_TITLE', 'Review title is required.');
    if (!purpose) {
      throw new FeedbackError(
        400,
        'PURPOSE_REQUIRED',
        'Clearly specify the purpose of this feedback/review request.'
      );
    }

    const audience: ReviewAudience =
      input.audience === 'agw_verified' ? 'agw_verified' : 'workspace_only';
    if (audience === 'agw_verified' && !access.workspace.agwVerified) {
      throw new FeedbackError(
        403,
        'AGW_NOT_VERIFIED',
        'This workspace is not AGW-verified. Redeem an AGW verification code first or keep audience workspace-only.'
      );
    }

    const now = new Date().toISOString();
    const reviewId = makeId('revq');
    const revisions: ReviewRevision[] = [];
    let currentRevisionId: string | undefined;

    if (input.initialSummary || input.initialLabel || (Array.isArray(input.attachments) && input.attachments.length > 0)) {
      const attachments = validateAttachments(input.attachments);
      const label = cleanText(input.initialLabel, 120) || 'v1';
      const summary = cleanText(input.initialSummary, 2000);
      const contentHash = computeRevisionHash({
        reviewId,
        versionNumber: 1,
        label,
        summary,
        attachments,
      });
      const rev: ReviewRevision = {
        id: makeId('rev'),
        versionNumber: 1,
        label,
        summary,
        contentHash,
        attachments,
        createdBy: user.id,
        createdByName: user.displayName,
        createdAt: now,
        status: 'active',
      };
      revisions.push(rev);
      currentRevisionId = rev.id;
    }

    const review: FeedbackReviewItem = {
      id: reviewId,
      workspaceId,
      title,
      purpose,
      audience,
      status: input.submitNow && revisions.length > 0 ? 'submitted' : 'draft',
      currentRevisionId,
      revisions,
      comments: [],
      decisions: [],
      createdBy: user.id,
      createdByName: user.displayName,
      createdAt: now,
      updatedAt: now,
    };
    this.state.reviews.unshift(review);

    if (review.status === 'submitted' && audience === 'agw_verified') {
      this.enqueueAgwOutbox({
        idempotencyKey: `review_submitted:${review.id}:${review.currentRevisionId}`,
        workspaceId,
        agwVerified: Boolean(access.workspace.agwVerified),
        eventType: 'review_submitted',
        targetId: review.id,
      });
    }

    this.auditLog({
      workspaceId,
      actorId: user.id,
      action: 'feedback.review_create',
      targetId: review.id,
      outcome: 'allow',
      summary: `Created review item (${review.audience}, status=${review.status}).`,
    });

    return this.sanitizeReviewForViewer(review, canInternalNotes);
  }

  addRevision(
    actor: VerifiedActor,
    workspaceId: string,
    reviewId: string,
    input: {
      label?: string;
      summary: string;
      attachments?: unknown;
      submitNow?: boolean;
    }
  ): FeedbackReviewItem {
    const { user, access, canInternalNotes } = this.requireAccess(actor, workspaceId);
    const review = this.state.reviews.find((r) => r.id === reviewId && r.workspaceId === workspaceId);
    if (!review) throw new FeedbackError(404, 'REVIEW_NOT_FOUND', 'Review item not found.');

    const summary = cleanText(input.summary, 2000);
    if (!summary) throw new FeedbackError(400, 'INVALID_SUMMARY', 'Revision summary is required.');
    const attachments = validateAttachments(input.attachments);
    const nextVersion = review.revisions.length + 1;
    const label = cleanText(input.label, 120) || `v${nextVersion}`;
    const now = new Date().toISOString();
    const revId = makeId('rev');

    // Supersede any previous active/approved/changes_requested revisions
    for (const prev of review.revisions) {
      if (prev.status !== 'superseded') {
        prev.status = 'superseded';
        prev.supersededByRevisionId = revId;
      }
    }
    for (const dec of review.decisions) {
      if (!dec.supersededAt) {
        dec.supersededAt = now;
      }
    }

    const contentHash = computeRevisionHash({
      reviewId: review.id,
      versionNumber: nextVersion,
      label,
      summary,
      attachments,
    });
    const rev: ReviewRevision = {
      id: revId,
      versionNumber: nextVersion,
      label,
      summary,
      contentHash,
      attachments,
      createdBy: user.id,
      createdByName: user.displayName,
      createdAt: now,
      status: 'active',
    };
    review.revisions.push(rev);
    review.currentRevisionId = rev.id;
    review.status = input.submitNow === false ? 'draft' : 'submitted';
    review.updatedAt = now;

    if (review.status === 'submitted' && review.audience === 'agw_verified') {
      this.enqueueAgwOutbox({
        idempotencyKey: `review_submitted:${review.id}:${rev.id}`,
        workspaceId,
        agwVerified: Boolean(access.workspace.agwVerified),
        eventType: 'review_submitted',
        targetId: review.id,
      });
    }

    this.auditLog({
      workspaceId,
      actorId: user.id,
      action: 'feedback.revision_add',
      targetId: review.id,
      outcome: 'allow',
      summary: `Added revision v${nextVersion} (prior approvals superseded).`,
    });

    return this.sanitizeReviewForViewer(review, canInternalNotes);
  }

  submitReview(actor: VerifiedActor, workspaceId: string, reviewId: string): FeedbackReviewItem {
    const { user, access, canInternalNotes } = this.requireAccess(actor, workspaceId);
    const review = this.state.reviews.find((r) => r.id === reviewId && r.workspaceId === workspaceId);
    if (!review) throw new FeedbackError(404, 'REVIEW_NOT_FOUND', 'Review item not found.');
    if (!review.currentRevisionId) {
      throw new FeedbackError(400, 'REVISION_REQUIRED', 'Add at least one deliverable revision before submitting.');
    }
    if (review.status !== 'draft' && review.status !== 'changes_requested') {
      throw new FeedbackError(409, 'INVALID_STATE', `Cannot submit review from state "${review.status}".`);
    }

    review.status = 'submitted';
    review.updatedAt = new Date().toISOString();
    if (review.audience === 'agw_verified') {
      this.enqueueAgwOutbox({
        idempotencyKey: `review_submitted:${review.id}:${review.currentRevisionId}`,
        workspaceId,
        agwVerified: Boolean(access.workspace.agwVerified),
        eventType: 'review_submitted',
        targetId: review.id,
      });
    }

    this.auditLog({
      workspaceId,
      actorId: user.id,
      action: 'feedback.review_submit',
      targetId: review.id,
      outcome: 'allow',
      summary: 'Submitted revision for review.',
    });
    return this.sanitizeReviewForViewer(review, canInternalNotes);
  }

  decideRevision(
    actor: VerifiedActor,
    workspaceId: string,
    reviewId: string,
    input: {
      revisionId?: string;
      decision: 'approved' | 'changes_requested';
      note?: string;
    }
  ): { review: FeedbackReviewItem; decision: ReviewDecision } {
    const { user, access, canApprove, canInternalNotes } = this.requireAccess(actor, workspaceId);
    if (!canApprove) {
      throw new FeedbackError(403, 'APPROVAL_FORBIDDEN', 'Your workspace role does not allow approving deliverables.');
    }
    const review = this.state.reviews.find((r) => r.id === reviewId && r.workspaceId === workspaceId);
    if (!review) throw new FeedbackError(404, 'REVIEW_NOT_FOUND', 'Review item not found.');

    const targetRevId = input.revisionId || review.currentRevisionId;
    const rev = review.revisions.find((r) => r.id === targetRevId);
    if (!rev) throw new FeedbackError(404, 'REVISION_NOT_FOUND', 'Revision not found.');
    if (rev.status === 'superseded') {
      throw new FeedbackError(409, 'REVISION_SUPERSEDED', 'Cannot approve or reject a superseded revision.');
    }
    if (input.decision !== 'approved' && input.decision !== 'changes_requested') {
      throw new FeedbackError(400, 'INVALID_DECISION', 'Decision must be approved or changes_requested.');
    }

    const now = new Date().toISOString();
    const decision: ReviewDecision = {
      id: makeId('dec'),
      reviewId: review.id,
      revisionId: rev.id,
      versionNumber: rev.versionNumber,
      revisionHash: rev.contentHash,
      decidedBy: user.id,
      decidedByName: user.displayName,
      decision: input.decision,
      note: cleanText(input.note, 600) || undefined,
      decidedAt: now,
    };
    review.decisions.push(decision);
    rev.status = input.decision === 'approved' ? 'approved' : 'changes_requested';
    review.status = input.decision === 'approved' ? 'approved' : 'changes_requested';
    review.updatedAt = now;

    if (review.audience === 'agw_verified') {
      this.enqueueAgwOutbox({
        idempotencyKey: `${input.decision}:${review.id}:${rev.id}:${decision.id}`,
        workspaceId,
        agwVerified: Boolean(access.workspace.agwVerified),
        eventType: input.decision === 'approved' ? 'revision_approved' : 'changes_requested',
        targetId: review.id,
      });
    }

    this.auditLog({
      workspaceId,
      actorId: user.id,
      action: `feedback.decision_${input.decision}`,
      targetId: review.id,
      outcome: 'allow',
      summary: `Recorded ${input.decision} on revision v${rev.versionNumber}.`,
    });

    return { review: this.sanitizeReviewForViewer(review, canInternalNotes), decision };
  }

  addComment(
    actor: VerifiedActor,
    workspaceId: string,
    reviewId: string,
    input: { body: string; visibility?: CommentVisibility; revisionId?: string }
  ): FeedbackReviewItem {
    const { user, canWriteInternal, canInternalNotes } = this.requireAccess(actor, workspaceId);
    const review = this.state.reviews.find((r) => r.id === reviewId && r.workspaceId === workspaceId);
    if (!review) throw new FeedbackError(404, 'REVIEW_NOT_FOUND', 'Review item not found.');

    const body = cleanText(input.body, 2000);
    if (!body) throw new FeedbackError(400, 'EMPTY_COMMENT', 'Comment text cannot be empty.');

    const visibility: CommentVisibility = input.visibility === 'internal' ? 'internal' : 'client_visible';
    if (visibility === 'internal' && !canWriteInternal) {
      throw new FeedbackError(
        403,
        'INTERNAL_COMMENT_FORBIDDEN',
        'Only authorized internal staff can post internal-only comments.'
      );
    }

    const comment: ReviewComment = {
      id: makeId('cmt'),
      reviewId: review.id,
      revisionId: input.revisionId || review.currentRevisionId,
      authorId: user.id,
      authorName: user.displayName,
      visibility,
      body,
      createdAt: new Date().toISOString(),
    };
    review.comments.push(comment);
    review.updatedAt = comment.createdAt;

    this.auditLog({
      workspaceId,
      actorId: user.id,
      action: 'feedback.comment_add',
      targetId: review.id,
      outcome: 'allow',
      summary: `Posted ${visibility} comment on review item.`,
    });

    return this.sanitizeReviewForViewer(review, canInternalNotes);
  }

  listTestimonials(actor: VerifiedActor, workspaceId: string): TestimonialConsent[] {
    this.requireAccess(actor, workspaceId);
    return this.state.testimonials.filter((t) => t.workspaceId === workspaceId);
  }

  recordTestimonialConsent(
    actor: VerifiedActor,
    workspaceId: string,
    input: {
      quote: string;
      attribution: string;
      scope: TestimonialConsent['scope'];
      consentConfirmed: boolean;
    }
  ): TestimonialConsent {
    const { user, access } = this.requireAccess(actor, workspaceId);
    if (input.consentConfirmed !== true) {
      throw new FeedbackError(
        400,
        'CONSENT_REQUIRED',
        'Explicit consent confirmation is required to save a testimonial.'
      );
    }
    const quote = cleanText(input.quote, 1200);
    const attribution = cleanText(input.attribution, 160);
    if (!quote || !attribution) {
      throw new FeedbackError(400, 'INVALID_TESTIMONIAL', 'Quote and attribution are required.');
    }
    const validScopes: TestimonialConsent['scope'][] = [
      'portfolio_case_study',
      'website_quote',
      'internal_only',
    ];
    const scope = validScopes.includes(input.scope) ? input.scope : 'internal_only';
    const record: TestimonialConsent = {
      id: makeId('tst'),
      workspaceId,
      authorUserId: user.id,
      authorName: user.displayName,
      attribution,
      quote,
      scope,
      status: 'active',
      grantedAt: new Date().toISOString(),
    };
    this.state.testimonials.unshift(record);

    this.enqueueAgwOutbox({
      idempotencyKey: `consent_granted:${record.id}`,
      workspaceId,
      agwVerified: Boolean(access.workspace.agwVerified),
      eventType: 'consent_updated',
      targetId: record.id,
    });

    this.auditLog({
      workspaceId,
      actorId: user.id,
      action: 'feedback.consent_grant',
      targetId: record.id,
      outcome: 'allow',
      summary: `Granted testimonial consent (${scope}).`,
    });
    return record;
  }

  withdrawTestimonialConsent(
    actor: VerifiedActor,
    workspaceId: string,
    testimonialId: string
  ): TestimonialConsent {
    const { user, access } = this.requireAccess(actor, workspaceId);
    const rec = this.state.testimonials.find(
      (t) => t.id === testimonialId && t.workspaceId === workspaceId
    );
    if (!rec) throw new FeedbackError(404, 'TESTIMONIAL_NOT_FOUND', 'Testimonial record not found.');
    if (rec.status === 'withdrawn') return rec;

    rec.status = 'withdrawn';
    rec.withdrawnAt = new Date().toISOString();

    this.enqueueAgwOutbox({
      idempotencyKey: `consent_withdrawn:${rec.id}`,
      workspaceId,
      agwVerified: Boolean(access.workspace.agwVerified),
      eventType: 'consent_updated',
      targetId: rec.id,
    });

    this.auditLog({
      workspaceId,
      actorId: user.id,
      action: 'feedback.consent_withdraw',
      targetId: rec.id,
      outcome: 'allow',
      summary: 'Withdrew testimonial consent.',
    });
    return rec;
  }

  listOutbox(actor: VerifiedActor, workspaceId: string): AgwSyncOutboxEvent[] {
    this.requireAccess(actor, workspaceId);
    return this.state.outbox.filter((o) => o.workspaceId === workspaceId);
  }

  listAudit(actor: VerifiedActor, workspaceId: string): FeedbackAuditEntry[] {
    this.requireAccess(actor, workspaceId);
    return this.state.audit.filter((a) => a.workspaceId === workspaceId).slice(0, 100);
  }
}

export const feedbackStore = new FeedbackStore();
