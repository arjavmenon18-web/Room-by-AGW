import express from 'express';
import type { Response } from 'express';
import {
  createRequireAuthMiddleware,
  verifyFirebaseIdToken,
  type AuthedRequest,
  type TokenVerifier,
} from './auth';
import { InvoiceError, InvoiceStore, invoiceStore } from './invoices';
import { isServerFeatureEnabled } from './featureFlags';

function handleError(res: Response, err: unknown) {
  if (err instanceof InvoiceError) {
    return res.status(err.status).json({
      success: false,
      code: err.code,
      error: err.message,
    });
  }
  console.error('[InvoiceAPI] Unexpected error:', err);
  return res.status(500).json({
    success: false,
    code: 'INTERNAL_ERROR',
    error: 'An unexpected error occurred.',
  });
}

export function createInvoiceRouter(options?: {
  store?: InvoiceStore;
  verifier?: TokenVerifier;
}) {
  const router = express.Router();
  const store = options?.store || invoiceStore;
  const requireAuth = createRequireAuthMiddleware(options?.verifier || verifyFirebaseIdToken);

  router.use((_req, res, next) => {
    if (!isServerFeatureEnabled('invoices')) {
      return res.status(503).json({
        success: false,
        code: 'FEATURE_DISABLED',
        error: 'Invoice Generator is currently disabled by feature flag.',
      });
    }
    next();
  });

  router.get('/workspaces/:workspaceId/invoices', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      res.json({ success: true, invoices: store.listInvoices(req.actor!, req.params.workspaceId) });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/workspaces/:workspaceId/invoices', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const invoice = store.createDraft(req.actor!, req.params.workspaceId, req.body || {});
      res.status(201).json({ success: true, invoice });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.patch('/workspaces/:workspaceId/invoices/:invoiceId', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const invoice = store.updateDraft(
        req.actor!,
        req.params.workspaceId,
        req.params.invoiceId,
        req.body || {}
      );
      res.json({ success: true, invoice });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.delete('/workspaces/:workspaceId/invoices/:invoiceId', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      store.deleteDraft(req.actor!, req.params.workspaceId, req.params.invoiceId);
      res.json({ success: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/workspaces/:workspaceId/invoices/:invoiceId/issue', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const invoice = store.issueInvoice(req.actor!, req.params.workspaceId, req.params.invoiceId);
      res.json({ success: true, invoice });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/workspaces/:workspaceId/invoices/:invoiceId/mark-sent', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const invoice = store.markSent(
        req.actor!,
        req.params.workspaceId,
        req.params.invoiceId,
        req.body?.note
      );
      res.json({ success: true, invoice });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/workspaces/:workspaceId/invoices/:invoiceId/void', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const invoice = store.voidInvoice(
        req.actor!,
        req.params.workspaceId,
        req.params.invoiceId,
        String(req.body?.reason || '')
      );
      res.json({ success: true, invoice });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/workspaces/:workspaceId/invoices/:invoiceId/adjust', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const result = store.createLinkedAdjustment(
        req.actor!,
        req.params.workspaceId,
        req.params.invoiceId,
        req.body || {}
      );
      res.status(201).json({ success: true, ...result });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.get('/workspaces/:workspaceId/invoices/:invoiceId/snapshot.html', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const html = store.renderPrintableHtml(
        req.actor!,
        req.params.workspaceId,
        req.params.invoiceId
      );
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'");
      res.send(html);
    } catch (err) {
      handleError(res, err);
    }
  });

  return router;
}
