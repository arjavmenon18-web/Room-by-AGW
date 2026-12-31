import { getAuthHeaders } from '../utils/authHeaders';
import type {
  AgwSyncOutboxEvent,
  CommentVisibility,
  FeedbackReviewItem,
  ReviewAudience,
  TestimonialConsent,
} from '../types/feedback';

async function parseJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as any)?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const feedbackApi = {
  async listWorkspaceFeedback(workspaceId: string): Promise<{
    success: boolean;
    reviews: FeedbackReviewItem[];
    testimonials: TestimonialConsent[];
    outbox: AgwSyncOutboxEvent[];
  }> {
    const res = await fetch(`/api/feedback/workspaces/${encodeURIComponent(workspaceId)}/reviews`, {
      headers: await getAuthHeaders(),
    });
    return parseJson(res);
  },

  async createReview(
    workspaceId: string,
    payload: {
      title: string;
      purpose: string;
      audience: ReviewAudience;
      initialLabel?: string;
      initialSummary?: string;
      submitNow?: boolean;
      attachments?: Array<{ fileName: string; mimeType: string; sizeBytes: number; safeUrl: string }>;
    }
  ): Promise<{ success: boolean; review: FeedbackReviewItem }> {
    const res = await fetch(`/api/feedback/workspaces/${encodeURIComponent(workspaceId)}/reviews`, {
      method: 'POST',
      headers: await getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    return parseJson(res);
  },

  async addRevision(
    workspaceId: string,
    reviewId: string,
    payload: {
      label?: string;
      summary: string;
      submitNow?: boolean;
      attachments?: Array<{ fileName: string; mimeType: string; sizeBytes: number; safeUrl: string }>;
    }
  ): Promise<{ success: boolean; review: FeedbackReviewItem }> {
    const res = await fetch(
      `/api/feedback/workspaces/${encodeURIComponent(workspaceId)}/reviews/${encodeURIComponent(reviewId)}/revisions`,
      {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify(payload),
      }
    );
    return parseJson(res);
  },

  async submitReview(
    workspaceId: string,
    reviewId: string
  ): Promise<{ success: boolean; review: FeedbackReviewItem }> {
    const res = await fetch(
      `/api/feedback/workspaces/${encodeURIComponent(workspaceId)}/reviews/${encodeURIComponent(reviewId)}/submit`,
      {
        method: 'POST',
        headers: await getAuthHeaders(),
      }
    );
    return parseJson(res);
  },

  async decideRevision(
    workspaceId: string,
    reviewId: string,
    payload: { revisionId?: string; decision: 'approved' | 'changes_requested'; note?: string }
  ): Promise<{ success: boolean; review: FeedbackReviewItem }> {
    const res = await fetch(
      `/api/feedback/workspaces/${encodeURIComponent(workspaceId)}/reviews/${encodeURIComponent(reviewId)}/decide`,
      {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify(payload),
      }
    );
    return parseJson(res);
  },

  async addComment(
    workspaceId: string,
    reviewId: string,
    payload: { body: string; visibility: CommentVisibility; revisionId?: string }
  ): Promise<{ success: boolean; review: FeedbackReviewItem }> {
    const res = await fetch(
      `/api/feedback/workspaces/${encodeURIComponent(workspaceId)}/reviews/${encodeURIComponent(reviewId)}/comments`,
      {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify(payload),
      }
    );
    return parseJson(res);
  },

  async recordConsent(
    workspaceId: string,
    payload: {
      quote: string;
      attribution: string;
      scope: TestimonialConsent['scope'];
      consentConfirmed: boolean;
    }
  ): Promise<{ success: boolean; testimonial: TestimonialConsent }> {
    const res = await fetch(
      `/api/feedback/workspaces/${encodeURIComponent(workspaceId)}/testimonials`,
      {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify(payload),
      }
    );
    return parseJson(res);
  },

  async withdrawConsent(
    workspaceId: string,
    testimonialId: string
  ): Promise<{ success: boolean; testimonial: TestimonialConsent }> {
    const res = await fetch(
      `/api/feedback/workspaces/${encodeURIComponent(workspaceId)}/testimonials/${encodeURIComponent(testimonialId)}/withdraw`,
      {
        method: 'POST',
        headers: await getAuthHeaders(),
      }
    );
    return parseJson(res);
  },
};
