import crypto from 'crypto';
import express from 'express';
import { GoogleGenAI } from '@google/genai';
import { BrandMailStore, brandMailStore } from './brandMail';
import { isServerFeatureEnabled } from './featureFlags';
import { portalStore, PortalStore } from './portal';
import {
  createRateLimiter,
  createRequireAuthMiddleware,
  verifyFirebaseIdToken,
  type AuthedRequest,
  type TokenVerifier,
} from './auth';
import { sanitizeExternalUrl } from '../src/utils/brandSignature';
import type { MailAttachment, PolishTone } from '../src/types/brandMail';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_ALIASES = new Set(['primary', 'hello', 'billing', 'support']);
const VALID_NOTE_TAGS = new Set(['Follow-up', 'Billing', 'Client Context', 'Approval']);
const VALID_TONES = new Set<PolishTone>(['warm', 'executive', 'concise']);
const MAX_WEBHOOK_SKEW_SECONDS = 300; // 5-minute replay protection window

function getGenAIClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function sanitizeAttachments(raw: unknown): MailAttachment[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 8)
    .map((item: any) => {
      if (!item || typeof item !== 'object') return null;
      const kind =
        item.kind === 'invoice' || item.kind === 'portal_approval' || item.kind === 'video_room'
          ? item.kind
          : null;
      if (!kind) return null;
      const url = sanitizeExternalUrl(String(item.url || ''));
      if (!url) return null;
      return {
        id: String(item.id || `att-${crypto.randomBytes(3).toString('hex')}`).slice(0, 40),
        kind,
        title: String(item.title || '').trim().slice(0, 120),
        subtitle: String(item.subtitle || '').trim().slice(0, 180),
        url,
        amountFormatted: item.amountFormatted
          ? String(item.amountFormatted).trim().slice(0, 32)
          : undefined,
        statusLabel: item.statusLabel ? String(item.statusLabel).trim().slice(0, 40) : undefined,
      } satisfies MailAttachment;
    })
    .filter(Boolean) as MailAttachment[];
}

export interface WebhookVerifyResult {
  ok: boolean;
  status: number;
  error?: string;
}

/**
 * Fail-closed webhook authenticator:
 * - Returns 503 if BRAND_MAIL_WEBHOOK_SECRET is unset.
 * - Requires timestamp header within ±5 min to prevent replay attacks.
 * - Verifies HMAC-SHA256(`timestamp.rawBody`, secret) using constant-time compare.
 */
export function verifySignedWebhook(
  req: express.Request,
  secretOverride?: string
): WebhookVerifyResult {
  const secret = (secretOverride ?? process.env.BRAND_MAIL_WEBHOOK_SECRET ?? '').trim();
  if (!secret) {
    return {
      ok: false,
      status: 503,
      error: 'Webhook verification is not configured on this server (BRAND_MAIL_WEBHOOK_SECRET unset).',
    };
  }

  const tsRaw = String(req.header('x-webhook-timestamp') || req.header('svix-timestamp') || '').trim();
  const sigRaw = String(req.header('x-webhook-signature') || '').trim();
  if (!tsRaw || !sigRaw) {
    return {
      ok: false,
      status: 401,
      error: 'Missing webhook timestamp or signature header.',
    };
  }

  const tsNum = Number(tsRaw);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(tsNum) || Math.abs(nowSec - tsNum) > MAX_WEBHOOK_SKEW_SECONDS) {
    return {
      ok: false,
      status: 401,
      error: 'Webhook timestamp is expired or invalid.',
    };
  }

  const rawBody =
    typeof (req as any).rawBody === 'string'
      ? (req as any).rawBody
      : JSON.stringify(req.body || {});
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${tsRaw}.${rawBody}`)
    .digest('hex');

  const normalizedSig = sigRaw.replace(/^sha256=/i, '');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(normalizedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return {
      ok: false,
      status: 401,
      error: 'Invalid webhook signature.',
    };
  }

  return { ok: true, status: 200 };
}

function resolveRequestedWorkspaceId(
  req: AuthedRequest,
  pStore: PortalStore
): { workspaceId?: string; error?: { status: number; message: string } } {
  const raw =
    (typeof req.query.workspaceId === 'string' && req.query.workspaceId.trim()) ||
    (typeof req.body?.workspaceId === 'string' && req.body.workspaceId.trim()) ||
    '';
  if (!raw || raw === 'sample-preview') {
    return { workspaceId: 'sample-preview' };
  }
  if (!req.actor) {
    return { error: { status: 401, message: 'Sign in required to access workspace Brand Mail.' } };
  }
  const user = pStore.upsertUserFromActor(req.actor);
  const access = pStore.resolveWorkspaceAccess(user, raw);
  if (!access) {
    return { error: { status: 403, message: 'Access denied for this workspace Brand Mail.' } };
  }
  return { workspaceId: raw };
}

export function createBrandMailRouter(options?: {
  verifier?: TokenVerifier;
  store?: BrandMailStore;
  pStore?: PortalStore;
  webhookSecretOverride?: string;
}) {
  const router = express.Router();
  const store = options?.store || brandMailStore;
  const pStore = options?.pStore || portalStore;
  const requireAuth = createRequireAuthMiddleware(options?.verifier || verifyFirebaseIdToken);
  const polishLimiter = createRateLimiter(20, 15 * 60 * 1000);
  const dnsLimiter = createRateLimiter(20, 15 * 60 * 1000);

  // Kill-switch feature flag guard
  router.use((_req, res, next) => {
    if (!isServerFeatureEnabled('brandMail')) {
      return res.status(503).json({
        error: 'Brand Mail & Identity is currently disabled by feature flag.',
        code: 'FEATURE_DISABLED',
      });
    }
    next();
  });

  // Read-only sample preview (unauth) or workspace-scoped state (when workspaceId provided)
  router.get('/state', (req: AuthedRequest, res) => {
    const requestedWs = typeof req.query.workspaceId === 'string' ? req.query.workspaceId.trim() : '';
    if (requestedWs && requestedWs !== 'sample-preview') {
      return requireAuth(req, res, () => {
        const resolved = resolveRequestedWorkspaceId(req, pStore);
        if (resolved.error) {
          return res.status(resolved.error.status).json({ error: resolved.error.message });
        }
        return res.json(store.getState(resolved.workspaceId));
      });
    }
    return res.json(store.getState('sample-preview'));
  });

  router.put('/identity', requireAuth, (req: AuthedRequest, res) => {
    const resolved = resolveRequestedWorkspaceId(req, pStore);
    if (resolved.error) {
      return res.status(resolved.error.status).json({ error: resolved.error.message });
    }
    const body = req.body || {};
    const result = store.updateIdentity(
      {
        handle: typeof body.handle === 'string' ? body.handle : undefined,
        customDomain: typeof body.customDomain === 'string' ? body.customDomain : undefined,
        dkimSelector: typeof body.dkimSelector === 'string' ? body.dkimSelector : undefined,
        brandName: typeof body.brandName === 'string' ? body.brandName : undefined,
        tagline: typeof body.tagline === 'string' ? body.tagline : undefined,
        primaryColor: typeof body.primaryColor === 'string' ? body.primaryColor : undefined,
        website: typeof body.website === 'string' ? body.website : undefined,
        logoUrl: typeof body.logoUrl === 'string' ? body.logoUrl : undefined,
        senderName: typeof body.senderName === 'string' ? body.senderName : undefined,
        senderRole: typeof body.senderRole === 'string' ? body.senderRole : undefined,
        videoRoomUrl: typeof body.videoRoomUrl === 'string' ? body.videoRoomUrl : undefined,
        aliases: Array.isArray(body.aliases) ? body.aliases : undefined,
      },
      resolved.workspaceId
    );
    if (result.error) {
      return res.status(400).json({ error: result.error });
    }
    return res.json({ identity: result.identity });
  });

  // DNS Ownership Challenge generation
  router.post('/dns/challenge', requireAuth, dnsLimiter, (req: AuthedRequest, res) => {
    const resolved = resolveRequestedWorkspaceId(req, pStore);
    if (resolved.error) {
      return res.status(resolved.error.status).json({ error: resolved.error.message });
    }
    const result = store.issueDomainChallenge(
      {
        domain: String(req.body?.domain || ''),
        dkimSelector: typeof req.body?.dkimSelector === 'string' ? req.body.dkimSelector : undefined,
      },
      resolved.workspaceId
    );
    if (result.error) {
      return res.status(400).json({ error: result.error });
    }
    return res.status(201).json({ success: true, challenge: result.challenge });
  });

  // Live DNS verification checker (ownership TXT, SPF + conflict check, DKIM, DMARC, MX)
  router.post('/dns/check', requireAuth, dnsLimiter, async (req: AuthedRequest, res) => {
    try {
      const resolved = resolveRequestedWorkspaceId(req, pStore);
      if (resolved.error) {
        return res.status(resolved.error.status).json({ error: resolved.error.message });
      }
      const check = await store.checkDomainDns(resolved.workspaceId, {
        domain: typeof req.body?.domain === 'string' ? req.body.domain : undefined,
        dkimSelector: typeof req.body?.dkimSelector === 'string' ? req.body.dkimSelector : undefined,
      });
      if (check.error) {
        return res.status(400).json({ error: check.error });
      }
      return res.json({ success: true, result: check.result });
    } catch (err: any) {
      console.error('Brand mail DNS check error:', err);
      return res.status(502).json({ error: 'Unable to complete DNS lookup right now.' });
    }
  });

  router.get('/events', requireAuth, (req: AuthedRequest, res) => {
    const resolved = resolveRequestedWorkspaceId(req, pStore);
    if (resolved.error) {
      return res.status(resolved.error.status).json({ error: resolved.error.message });
    }
    return res.json({
      success: true,
      events: store.listEvents(resolved.workspaceId),
      suppressions: store.listSuppressions(resolved.workspaceId),
    });
  });

  router.post('/suppressions', requireAuth, (req: AuthedRequest, res) => {
    const resolved = resolveRequestedWorkspaceId(req, pStore);
    if (resolved.error) {
      return res.status(resolved.error.status).json({ error: resolved.error.message });
    }
    const email = String(req.body?.email || '').trim();
    if (!EMAIL_REGEX.test(email)) {
      return res.status(400).json({ error: 'Enter a valid email address to suppress.' });
    }
    const entry = store.addSuppression(email, 'manual', resolved.workspaceId);
    return res.status(201).json({ success: true, entry });
  });

  router.post('/send', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const resolved = resolveRequestedWorkspaceId(req, pStore);
      if (resolved.error) {
        return res.status(resolved.error.status).json({ error: resolved.error.message });
      }
      const body = req.body || {};
      const fromAlias = VALID_ALIASES.has(body.fromAlias) ? body.fromAlias : 'primary';
      const to = String(body.to || '').trim();
      const subject = String(body.subject || '').trim().slice(0, 200);
      const text = String(body.body || '').trim().slice(0, 20000);
      const threadId = typeof body.threadId === 'string' ? body.threadId.trim() : undefined;
      const draftId = typeof body.draftId === 'string' ? body.draftId.trim() : undefined;

      if (!EMAIL_REGEX.test(to)) {
        return res.status(400).json({ error: 'Please enter a valid recipient email address.' });
      }
      if (!subject) {
        return res.status(400).json({ error: 'Please include a subject line.' });
      }
      if (!text) {
        return res.status(400).json({ error: 'Please write a message before sending.' });
      }

      const attachments = sanitizeAttachments(body.attachments);
      const result = await store.sendMessage(
        {
          threadId,
          draftId,
          fromAlias,
          to,
          subject,
          body: text,
          includeSignature: body.includeSignature !== false,
          attachments,
        },
        resolved.workspaceId
      );

      return res.json({
        success: true,
        thread: result.thread,
        delivery: result.delivery,
      });
    } catch (err: any) {
      console.error('Brand mail send error:', err);
      return res.status(502).json({
        error: err?.message || 'Unable to send email through the configured provider.',
      });
    }
  });

  router.post('/drafts', requireAuth, (req: AuthedRequest, res) => {
    const resolved = resolveRequestedWorkspaceId(req, pStore);
    if (resolved.error) {
      return res.status(resolved.error.status).json({ error: resolved.error.message });
    }
    const body = req.body || {};
    const fromAlias = VALID_ALIASES.has(body.fromAlias) ? body.fromAlias : 'primary';
    const draft = store.saveDraft(
      {
        id: typeof body.id === 'string' ? body.id.trim() : undefined,
        fromAlias,
        to: String(body.to || '').trim().slice(0, 160),
        subject: String(body.subject || '').trim().slice(0, 200),
        body: String(body.body || '').slice(0, 20000),
        attachments: sanitizeAttachments(body.attachments),
        includeSignature: body.includeSignature !== false,
      },
      resolved.workspaceId
    );
    return res.json({ success: true, draft });
  });

  router.delete('/drafts/:id', requireAuth, (req: AuthedRequest, res) => {
    const resolved = resolveRequestedWorkspaceId(req, pStore);
    if (resolved.error) {
      return res.status(resolved.error.status).json({ error: resolved.error.message });
    }
    const removed = store.deleteDraft(req.params.id, resolved.workspaceId);
    if (!removed) return res.status(404).json({ error: 'Draft not found.' });
    return res.json({ success: true });
  });

  router.post('/threads/:id/read', requireAuth, (req: AuthedRequest, res) => {
    const resolved = resolveRequestedWorkspaceId(req, pStore);
    if (resolved.error) {
      return res.status(resolved.error.status).json({ error: resolved.error.message });
    }
    const unread = Boolean(req.body?.unread);
    const thread = store.markRead(req.params.id, unread, resolved.workspaceId);
    if (!thread) return res.status(404).json({ error: 'Thread not found.' });
    return res.json({ success: true, thread });
  });

  router.post('/threads/:id/notes', requireAuth, (req: AuthedRequest, res) => {
    const resolved = resolveRequestedWorkspaceId(req, pStore);
    if (resolved.error) {
      return res.status(resolved.error.status).json({ error: resolved.error.message });
    }
    const body = req.body || {};
    const noteBody = String(body.body || '').trim();
    if (!noteBody) {
      return res.status(400).json({ error: 'Internal note text cannot be empty.' });
    }
    const tag = VALID_NOTE_TAGS.has(body.tag) ? body.tag : 'Client Context';
    const authorName =
      String(body.authorName || '').trim() ||
      req.actor?.displayName ||
      store.getIdentity(resolved.workspaceId).senderName;
    const thread = store.addInternalNote(
      req.params.id,
      {
        authorName,
        body: noteBody,
        tag,
      },
      resolved.workspaceId
    );
    if (!thread) return res.status(404).json({ error: 'Thread not found.' });
    return res.json({ success: true, thread });
  });

  // Fail-closed signed inbound webhook
  router.post('/webhooks/inbound', (req, res) => {
    const auth = verifySignedWebhook(req, options?.webhookSecretOverride);
    if (!auth.ok) {
      return res.status(auth.status).json({ error: auth.error });
    }
    const body = req.body || {};
    const data = body.data || body;
    const workspaceId =
      typeof data.workspaceId === 'string' && data.workspaceId.trim()
        ? data.workspaceId.trim()
        : 'sample-preview';
    const fromEmail = String(
      data.fromEmail || data.From || (Array.isArray(data.from) ? data.from[0] : data.from) || ''
    ).trim();
    const toEmail = String(
      data.toEmail || data.To || (Array.isArray(data.to) ? data.to[0] : data.to) || ''
    ).trim();
    const subject = String(data.subject || data.Subject || '').trim();
    const text = String(data.text || data.TextBody || data.plain || '').trim();

    if (!fromEmail || !text) {
      return res.status(400).json({ error: 'Missing required inbound email fields.' });
    }

    const thread = store.ingestInboundWebhook(
      {
        fromEmail,
        fromName: typeof data.fromName === 'string' ? data.fromName : undefined,
        toEmail:
          toEmail ||
          `${store.getIdentity(workspaceId).handle}@${store.getIdentity(workspaceId).domain}`,
        subject,
        text,
      },
      workspaceId
    );

    return res.status(200).json({ success: true, threadId: thread.id });
  });

  // Fail-closed signed delivery / bounce / complaint webhook
  router.post('/webhooks/events', (req, res) => {
    const auth = verifySignedWebhook(req, options?.webhookSecretOverride);
    if (!auth.ok) {
      return res.status(auth.status).json({ error: auth.error });
    }
    const body = req.body || {};
    const workspaceId =
      typeof body.workspaceId === 'string' && body.workspaceId.trim()
        ? body.workspaceId.trim()
        : 'sample-preview';
    const eventType = body.eventType;
    const validEvents = new Set(['delivered', 'bounced', 'complained', 'queued']);
    if (!validEvents.has(eventType)) {
      return res.status(400).json({ error: 'Unsupported eventType.' });
    }
    const recipientEmail = String(body.recipientEmail || '').trim();
    if (!EMAIL_REGEX.test(recipientEmail)) {
      return res.status(400).json({ error: 'Valid recipientEmail is required.' });
    }
    const provider = body.provider === 'resend' || body.provider === 'postmark' ? body.provider : 'preview';
    const event = store.recordDeliveryEvent(
      {
        provider,
        eventType,
        recipientEmail,
        messageId: typeof body.messageId === 'string' ? body.messageId : undefined,
        summary: String(body.summary || `Provider reported ${eventType}`).slice(0, 200),
      },
      workspaceId
    );
    return res.status(200).json({ success: true, event });
  });

  // Server-side AI email polisher — strictly opt-in via consentToExternalAi: true
  router.post('/polish', requireAuth, polishLimiter, async (req: AuthedRequest, res) => {
    try {
      const body = req.body || {};
      if (body.consentToExternalAi !== true) {
        return res.status(400).json({
          error:
            'Explicit opt-in required: confirm sending this draft text to external AI processing before polishing.',
          code: 'AI_CONSENT_REQUIRED',
        });
      }

      const resolved = resolveRequestedWorkspaceId(req, pStore);
      if (resolved.error) {
        return res.status(resolved.error.status).json({ error: resolved.error.message });
      }

      const draft = String(body.draft || '').trim();
      const subject = String(body.subject || '').trim();
      const tone: PolishTone = VALID_TONES.has(body.tone) ? body.tone : 'warm';
      const context = String(body.context || '').trim().slice(0, 1200);

      if (!draft) {
        return res.status(400).json({ error: 'Write a quick draft first so AI can polish it.' });
      }

      const ai = getGenAIClient();
      if (!ai) {
        return res.status(503).json({
          error:
            'AI polishing key is not configured on this server yet.',
        });
      }

      const identity = store.getIdentity(resolved.workspaceId);
      const toneGuide =
        tone === 'executive'
          ? 'composed, clear, confident, executive business tone'
          : tone === 'concise'
          ? 'very brief, scannable, action-focused tone under 90 words'
          : 'warm, clear, respectful, founder-to-client tone';

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: `You rewrite rough email drafts for "${identity.brandName}" (${
          identity.tagline || 'modern brand studio'
        }) written by ${identity.senderName}${
          identity.senderRole ? `, ${identity.senderRole}` : ''
        }. Use a ${toneGuide}. Preserve all factual details, dates, amounts, and names exactly — never invent promises, figures, or fake details. Do NOT include a full email signature block at the bottom.`,
        input: [
          subject ? `Current subject: ${subject}` : 'No subject yet.',
          context ? `Recent thread context:\n${context}` : '',
          `Rough draft to polish:\n${draft}`,
        ]
          .filter(Boolean)
          .join('\n\n'),
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              subject: {
                type: 'string',
                description: 'A crisp, natural email subject line (keep original if already good).',
              },
              body: {
                type: 'string',
                description: 'The polished email body with clean paragraph breaks and no HTML tags.',
              },
            },
            required: ['subject', 'body'],
          },
        },
      });

      const raw = (interaction.output_text || '').trim();
      if (!raw) {
        return res.status(502).json({ error: 'Empty AI response. Please try again.' });
      }
      const parsed = JSON.parse(raw) as { subject?: string; body?: string };
      return res.json({
        success: true,
        subject: (parsed.subject || subject).trim(),
        body: (parsed.body || draft).trim(),
      });
    } catch (err: any) {
      console.error('Brand mail AI polish error:', err);
      const msg = err?.message || 'Unable to polish draft right now.';
      const status = /API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)
        ? 403
        : /RESOURCE_EXHAUSTED|429/i.test(msg)
        ? 429
        : 500;
      return res.status(status).json({ error: msg });
    }
  });

  return router;
}
