import express from 'express';
import type { Response } from 'express';
import {
  createRequireAuthMiddleware,
  verifyFirebaseIdToken,
  type AuthedRequest,
  type TokenVerifier,
} from './auth';
import { FeedbackError, FeedbackStore, feedbackStore } from './feedback';
import { isServerFeatureEnabled } from './featureFlags';

function handleError(res: Response, err: unknown) {
  if (err instanceof FeedbackError) {
    return res.status(err.status).json({
      success: false,
      code: err.code,
      error: err.message,
    });
  }
  console.error('[FeedbackAPI] Unexpected error:', err);
  return res.status(500).json({
    success: false,
    code: 'INTERNAL_ERROR',
    error: 'An unexpected error occurred.',
  });
}

export function createFeedbackRouter(options?: {
  store?: FeedbackStore;
  verifier?: TokenVerifier;
}) {
  const router = express.Router();
  const store = options?.store || feedbackStore;
  const requireAuth = createRequireAuthMiddleware(options?.verifier || verifyFirebaseIdToken);

  router.use((_req, res, next) => {
    if (!isServerFeatureEnabled('clientFeedback')) {
      return res.status(503).json({
        success: false,
        code: 'FEATURE_DISABLED',
        error: 'Feedback & Approvals module is currently disabled by feature flag.',
      });
    }
    next();
  });

  router.get('/workspaces/:workspaceId/reviews', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const reviews = store.listReviews(req.actor!, req.params.workspaceId);
      const testimonials = store.listTestimonials(req.actor!, req.params.workspaceId);
      const outbox = store.listOutbox(req.actor!, req.params.workspaceId);
      res.json({ success: true, reviews, testimonials, outbox });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/workspaces/:workspaceId/reviews', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const review = store.createReview(req.actor!, req.params.workspaceId, req.body || {});
      res.status(201).json({ success: true, review });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/workspaces/:workspaceId/reviews/:reviewId/revisions', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const review = store.addRevision(
        req.actor!,
        req.params.workspaceId,
        req.params.reviewId,
        req.body || {}
      );
      res.status(201).json({ success: true, review });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/workspaces/:workspaceId/reviews/:reviewId/submit', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const review = store.submitReview(req.actor!, req.params.workspaceId, req.params.reviewId);
      res.json({ success: true, review });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/workspaces/:workspaceId/reviews/:reviewId/decide', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const result = store.decideRevision(
        req.actor!,
        req.params.workspaceId,
        req.params.reviewId,
        req.body || {}
      );
      res.json({ success: true, ...result });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/workspaces/:workspaceId/reviews/:reviewId/comments', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const review = store.addComment(
        req.actor!,
        req.params.workspaceId,
        req.params.reviewId,
        req.body || {}
      );
      res.status(201).json({ success: true, review });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/workspaces/:workspaceId/testimonials', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const testimonial = store.recordTestimonialConsent(
        req.actor!,
        req.params.workspaceId,
        req.body || {}
      );
      res.status(201).json({ success: true, testimonial });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/workspaces/:workspaceId/testimonials/:testimonialId/withdraw', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const testimonial = store.withdrawTestimonialConsent(
        req.actor!,
        req.params.workspaceId,
        req.params.testimonialId
      );
      res.json({ success: true, testimonial });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.get('/workspaces/:workspaceId/audit', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      res.json({ success: true, events: store.listAudit(req.actor!, req.params.workspaceId) });
    } catch (err) {
      handleError(res, err);
    }
  });

  return router;
}
