import crypto from 'crypto';
import dns from 'dns';
import fs from 'fs';
import path from 'path';
import type {
  BrandIdentity,
  BrandMailProviderStatus,
  BrandMailStateResponse,
  DnsCheckRecord,
  DnsCheckResult,
  DomainChallenge,
  InvoiceReference,
  MailAttachment,
  MailDeliveryEvent,
  MailDraft,
  MailMessage,
  MailThread,
  SuppressionEntry,
} from '../src/types/brandMail';
import {
  escapeHtml,
  generateEmailSignatureHtml,
  getBrandAddress,
  normalizeHexColor,
  sanitizeExternalUrl,
  sanitizeHandle,
  sanitizeImageSrc,
} from '../src/utils/brandSignature';

const RESERVED_HANDLES = new Set([
  'admin',
  'administrator',
  'root',
  'postmaster',
  'abuse',
  'security',
  'system',
  'noreply',
  'no-reply',
  'room',
  'agw',
  'armen',
  'armenglobalworks',
  'support',
  'billing',
  'hello',
  'mail',
  'api',
  'www',
]);

const DOMAIN_REGEX = /^(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/;
const SELECTOR_REGEX = /^[a-z0-9_-]{1,63}$/i;
const BRAND_MAIL_DOMAIN = (process.env.BRAND_MAIL_FROM_DOMAIN || 'room.armenworks.com').trim();
const DEFAULT_WORKSPACE_KEY = 'sample-preview';

export interface MailProviderResult {
  provider: 'resend' | 'postmark' | 'preview';
  messageId: string;
  delivered: boolean;
  queued: boolean;
  status: 'delivered' | 'queued' | 'configuration_required' | 'suppressed';
  notice: string;
}

interface WorkspaceMailBucket {
  workspaceId: string;
  identity: BrandIdentity;
  threads: MailThread[];
  drafts: MailDraft[];
  invoices: InvoiceReference[];
  domainChallenge: (DomainChallenge & { tokenHash: string }) | null;
  events: MailDeliveryEvent[];
  suppressions: SuppressionEntry[];
}

interface BrandMailDiskState {
  workspaces: Record<string, WorkspaceMailBucket>;
}

export function hashEmail(email: string): string {
  return crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}

export function maskEmail(email: string): string {
  const clean = email.trim().toLowerCase();
  const [local, domain] = clean.split('@');
  if (!domain) return '***';
  const visible = local.slice(0, 2);
  return `${visible}***@${domain}`;
}

export function sanitizeDomain(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0]
    .replace(/\.+$/, '');
}

/**
 * Pure DNS evaluation engine — unit-testable without network access.
 * Checks: ownership challenge TXT, SPF (including multiple-SPF conflict detection),
 * DKIM selector TXT, DMARC TXT, and MX records.
 */
export function evaluateDnsRecords(params: {
  domain: string;
  dkimSelector: string;
  expectedVerifyToken?: string;
  rootTxtRecords: string[];
  verifyTxtRecords: string[];
  dkimTxtRecords: string[];
  dmarcTxtRecords: string[];
  mxRecords: Array<{ exchange: string; priority: number }>;
  lookupErrors?: Partial<Record<'rootTxt' | 'verifyTxt' | 'dkim' | 'dmarc' | 'mx', string>>;
}): DnsCheckResult {
  const {
    domain,
    dkimSelector,
    expectedVerifyToken,
    rootTxtRecords,
    verifyTxtRecords,
    dkimTxtRecords,
    dmarcTxtRecords,
    mxRecords,
    lookupErrors = {},
  } = params;

  const records: DnsCheckRecord[] = [];
  const verifyHost = `_room-verify.${domain}`;
  const dkimHost = `${dkimSelector}._domainkey.${domain}`;
  const dmarcHost = `_dmarc.${domain}`;

  // 1. Ownership challenge TXT
  const allVerifyCandidates = [...verifyTxtRecords, ...rootTxtRecords];
  const matchedVerify = expectedVerifyToken
    ? allVerifyCandidates.filter((t) => t.trim() === expectedVerifyToken.trim())
    : [];
  const ownershipVerified = Boolean(expectedVerifyToken && matchedVerify.length > 0);
  records.push({
    type: 'TXT_VERIFY',
    host: verifyHost,
    expectedSummary: expectedVerifyToken ? 'room-verify=<unique-token>' : 'Generate a challenge token first',
    foundValues: expectedVerifyToken ? verifyTxtRecords.slice(0, 5) : [],
    status: lookupErrors.verifyTxt
      ? 'error'
      : !expectedVerifyToken
      ? 'missing'
      : ownershipVerified
      ? 'pass'
      : 'missing',
    guidance: lookupErrors.verifyTxt
      ? `DNS lookup issue (${lookupErrors.verifyTxt}). Retry after DNS propagation.`
      : !expectedVerifyToken
      ? 'Generate a domain verification challenge before checking ownership.'
      : ownershipVerified
      ? 'Domain ownership challenge verified.'
      : `Add a TXT record at ${verifyHost} with the generated verification token.`,
  });

  // 2. SPF validation + multiple-SPF conflict check
  const spfRecords = rootTxtRecords.filter((t) => /^v=spf1(\s|$)/i.test(t.trim()));
  const hasSpfConflict = spfRecords.length > 1;
  let spfStatus: DnsCheckRecord['status'] = 'missing';
  let spfGuidance = `Add a single TXT record on ${domain}, e.g. "v=spf1 include:_spf.your-provider.com ~all".`;
  if (lookupErrors.rootTxt) {
    spfStatus = 'error';
    spfGuidance = `TXT lookup issue (${lookupErrors.rootTxt}).`;
  } else if (hasSpfConflict) {
    spfStatus = 'conflict';
    spfGuidance = `Conflict detected: ${spfRecords.length} SPF records found on ${domain}. RFC 7208 allows only one v=spf1 record — merge them into a single record.`;
  } else if (spfRecords.length === 1) {
    const rec = spfRecords[0].toLowerCase();
    if (rec.includes('+all')) {
      spfStatus = 'warning';
      spfGuidance = 'SPF contains "+all", which allows any server to send as your domain. Replace with "~all" or "-all".';
    } else if (rec.includes('~all') || rec.includes('-all')) {
      spfStatus = 'pass';
      spfGuidance = 'Single valid SPF policy found.';
    } else {
      spfStatus = 'warning';
      spfGuidance = 'SPF record found, but consider ending with "~all" or "-all".';
    }
  }
  records.push({
    type: 'SPF',
    host: domain,
    expectedSummary: 'Single TXT record starting with "v=spf1" ending in ~all or -all',
    foundValues: spfRecords.slice(0, 5),
    status: spfStatus,
    guidance: spfGuidance,
  });

  // 3. DKIM selector TXT
  const validDkim = dkimTxtRecords.filter((t) => /v=dkim1|p=/i.test(t));
  records.push({
    type: 'DKIM',
    host: dkimHost,
    expectedSummary: 'TXT record with "v=DKIM1; k=rsa; p=..." from your email provider',
    foundValues: dkimTxtRecords.slice(0, 3).map((v) => (v.length > 120 ? `${v.slice(0, 120)}...` : v)),
    status: lookupErrors.dkim ? 'error' : validDkim.length > 0 ? 'pass' : 'missing',
    guidance: lookupErrors.dkim
      ? `DKIM lookup issue (${lookupErrors.dkim}).`
      : validDkim.length > 0
      ? `DKIM key record detected for selector "${dkimSelector}".`
      : `Add the DKIM TXT/CNAME record supplied by Resend or Postmark at ${dkimHost}.`,
  });

  // 4. DMARC TXT
  const dmarcMatches = dmarcTxtRecords.filter((t) => /^v=dmarc1/i.test(t.trim()));
  let dmarcStatus: DnsCheckRecord['status'] = 'missing';
  let dmarcGuidance = `Add a TXT record at ${dmarcHost}, e.g. "v=DMARC1; p=quarantine; rua=mailto:postmaster@${domain}".`;
  if (lookupErrors.dmarc) {
    dmarcStatus = 'error';
    dmarcGuidance = `DMARC lookup issue (${lookupErrors.dmarc}).`;
  } else if (dmarcMatches.length > 1) {
    dmarcStatus = 'conflict';
    dmarcGuidance = 'Multiple DMARC records found. Keep only one record at _dmarc.';
  } else if (dmarcMatches.length === 1) {
    const rec = dmarcMatches[0].toLowerCase();
    if (rec.includes('p=none')) {
      dmarcStatus = 'warning';
      dmarcGuidance = 'DMARC is in monitoring mode (p=none). Move to p=quarantine or p=reject once SPF/DKIM pass reliably.';
    } else {
      dmarcStatus = 'pass';
      dmarcGuidance = 'DMARC enforcement policy detected.';
    }
  }
  records.push({
    type: 'DMARC',
    host: dmarcHost,
    expectedSummary: 'Single TXT record starting with "v=DMARC1"',
    foundValues: dmarcMatches.slice(0, 3),
    status: dmarcStatus,
    guidance: dmarcGuidance,
  });

  // 5. MX records (informational for inbound mail hosting)
  const mxFormatted = mxRecords
    .slice()
    .sort((a, b) => a.priority - b.priority)
    .map((m) => `${m.priority} ${m.exchange}`);
  records.push({
    type: 'MX',
    host: domain,
    expectedSummary: 'MX records pointing to your inbound mail host (separate from outbound API)',
    foundValues: mxFormatted.slice(0, 6),
    status: lookupErrors.mx ? 'error' : mxRecords.length > 0 ? 'pass' : 'missing',
    guidance: lookupErrors.mx
      ? `MX lookup issue (${lookupErrors.mx}).`
      : mxRecords.length > 0
      ? 'MX records detected. Remember: outbound API keys (Resend/Postmark) do not replace hosted IMAP/mailbox storage.'
      : 'No MX records detected. Outbound API sending can still work, but inbound mail hosting requires MX records.',
  });

  const hasError = records.some((r) => r.status === 'error');
  const allCorePass =
    ownershipVerified &&
    spfStatus === 'pass' &&
    validDkim.length > 0 &&
    (dmarcStatus === 'pass' || dmarcStatus === 'warning');
  const anyPass = records.some((r) => r.status === 'pass');

  return {
    domain,
    dkimSelector,
    checkedAt: new Date().toISOString(),
    overallStatus: hasError
      ? 'dns_error'
      : allCorePass
      ? 'verified'
      : anyPass
      ? 'partial'
      : 'unverified',
    ownershipVerified,
    hasSpfConflict,
    records,
  };
}

async function resolveTxtSafe(host: string): Promise<{ values: string[]; error?: string }> {
  try {
    const chunks = await dns.promises.resolveTxt(host);
    return { values: chunks.map((parts) => parts.join('')) };
  } catch (err: any) {
    const code = err?.code || '';
    if (code === 'ENODATA' || code === 'ENOTFOUND' || code === 'NXDOMAIN') {
      return { values: [] };
    }
    return { values: [], error: code || 'LOOKUP_FAILED' };
  }
}

async function resolveMxSafe(
  host: string
): Promise<{ values: Array<{ exchange: string; priority: number }>; error?: string }> {
  try {
    const records = await dns.promises.resolveMx(host);
    return { values: records };
  } catch (err: any) {
    const code = err?.code || '';
    if (code === 'ENODATA' || code === 'ENOTFOUND' || code === 'NXDOMAIN') {
      return { values: [] };
    }
    return { values: [], error: code || 'LOOKUP_FAILED' };
  }
}

export async function runLiveDnsCheck(
  domain: string,
  dkimSelector: string,
  expectedVerifyToken?: string
): Promise<DnsCheckResult> {
  const cleanDomain = sanitizeDomain(domain);
  const cleanSelector = SELECTOR_REGEX.test(dkimSelector) ? dkimSelector : 'resend';
  const [rootTxt, verifyTxt, dkimTxt, dmarcTxt, mx] = await Promise.all([
    resolveTxtSafe(cleanDomain),
    resolveTxtSafe(`_room-verify.${cleanDomain}`),
    resolveTxtSafe(`${cleanSelector}._domainkey.${cleanDomain}`),
    resolveTxtSafe(`_dmarc.${cleanDomain}`),
    resolveMxSafe(cleanDomain),
  ]);

  return evaluateDnsRecords({
    domain: cleanDomain,
    dkimSelector: cleanSelector,
    expectedVerifyToken,
    rootTxtRecords: rootTxt.values,
    verifyTxtRecords: verifyTxt.values,
    dkimTxtRecords: dkimTxt.values,
    dmarcTxtRecords: dmarcTxt.values,
    mxRecords: mx.values,
    lookupErrors: {
      rootTxt: rootTxt.error,
      verifyTxt: verifyTxt.error,
      dkim: dkimTxt.error,
      dmarc: dmarcTxt.error,
      mx: mx.error,
    },
  });
}

function buildSampleBucket(workspaceId: string): WorkspaceMailBucket {
  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 60 * 60 * 1000).toISOString();
  const minsAgo = (m: number) => new Date(now - m * 60 * 1000).toISOString();
  const configured = Boolean(process.env.RESEND_API_KEY?.trim() || process.env.POSTMARK_SERVER_TOKEN?.trim());

  const identity: BrandIdentity = {
    handle: 'northstar-studio',
    domain: BRAND_MAIL_DOMAIN,
    brandName: 'Northstar Studio',
    tagline: 'Independent Brand & Design Direction',
    primaryColor: '#1A7A7E',
    website: 'https://northstar.example',
    logoUrl: '/room-logo-120.png',
    senderName: 'Maya Patel',
    senderRole: 'Founder & Creative Director',
    videoRoomUrl: 'https://room.armenworks.com/join/northstar-studio',
    aliases: [
      {
        key: 'hello',
        label: 'General inquiries',
        localPart: 'hello',
        description: 'New client leads, introductions, and partnerships',
        enabled: true,
      },
      {
        key: 'billing',
        label: 'Billing & invoices',
        localPart: 'billing',
        description: 'Invoices, payment confirmations, and finance updates',
        enabled: true,
      },
      {
        key: 'support',
        label: 'Client support',
        localPart: 'support',
        description: 'Revisions, workspace access, and delivery follow-ups',
        enabled: true,
      },
    ],
    status: configured ? 'active' : 'configuration_required',
    connectedWorkspace: 'Sample Preview Workspace',
    updatedAt: hoursAgo(2),
  };

  return {
    workspaceId,
    identity,
    invoices: [
      {
        id: 'inv-1042',
        number: 'INV-1042',
        clientName: 'Solstice Goods',
        title: 'Packaging System & Brand Guide (Milestone 2)',
        amountFormatted: '$3,400.00',
        dueDate: 'Jan 12, 2027',
        status: 'Sent',
        url: 'https://room.armenworks.com/invoices',
      },
      {
        id: 'inv-1043',
        number: 'INV-1043',
        clientName: 'Kestrel Coffee Co.',
        title: 'Seasonal Campaign Art Direction',
        amountFormatted: '$1,850.00',
        dueDate: 'Jan 19, 2027',
        status: 'Draft',
        url: 'https://room.armenworks.com/invoices',
      },
    ],
    threads: [
      {
        id: 'thr-101',
        folder: 'inbox',
        alias: 'hello',
        subject: 'Q1 launch scope & timeline question',
        participantName: 'Hannah Brooks',
        participantEmail: 'hannah@solsticegoods.example',
        participantCompany: 'Solstice Goods',
        preview: 'Sample preview: we reviewed the revised typography direction and want to walk through packaging proofs.',
        unread: true,
        needsApproval: true,
        updatedAt: minsAgo(28),
        messages: [
          {
            id: 'msg-101-a',
            direction: 'inbound',
            fromName: 'Hannah Brooks',
            fromAddress: 'hannah@solsticegoods.example',
            toAddress: getBrandAddress(identity, 'hello'),
            subject: 'Q1 launch scope & timeline question',
            body: `Hi Maya,\n\nWe reviewed the revised typography and box dielines this morning and loved the direction.\n\nCould we hop on a quick 20-minute walkthrough before Thursday to lock in the final colorway?\n\nThanks,\nHannah`,
            createdAt: minsAgo(28),
            deliveryProvider: 'preview',
          },
        ],
        internalNotes: [
          {
            id: 'note-101-a',
            authorName: 'Devon Kim',
            body: 'Print vendor needs final matte foil spec by Friday 2 PM to hold the February slot.',
            tag: 'Client Context',
            createdAt: minsAgo(16),
          },
        ],
      },
      {
        id: 'thr-102',
        folder: 'approvals',
        alias: 'support',
        subject: 'Sign-off needed: Homepage hero copy v3',
        participantName: 'Tomas Rivera',
        participantEmail: 'tomas@verbenainteriors.example',
        participantCompany: 'Verbena Interiors',
        preview: 'Sample preview: please approve version 3 inside the Feedback & Approvals view.',
        unread: true,
        needsApproval: true,
        updatedAt: hoursAgo(3),
        messages: [
          {
            id: 'msg-102-a',
            direction: 'outbound',
            fromName: 'Maya Patel',
            fromAddress: getBrandAddress(identity, 'support'),
            toAddress: 'tomas@verbenainteriors.example',
            subject: 'Sign-off needed: Homepage hero copy v3',
            body: `Hi Tomas,\n\nI have uploaded v3 of the homepage hero copy inside ROOM. Once signed off there, we will wrap up the final export package.`,
            includeSignature: true,
            attachments: [
              {
                id: 'att-portal-v3',
                kind: 'portal_approval',
                title: 'Approval Review: Homepage Copy v3',
                subtitle: 'Review & approve deliverable version 3',
                url: 'https://room.armenworks.com/feedback',
                statusLabel: 'Awaiting sign-off',
              },
            ],
            createdAt: hoursAgo(5),
            deliveryProvider: 'preview',
            deliveryStatus: 'configuration_required',
          },
        ],
        internalNotes: [],
      },
    ],
    drafts: [
      {
        id: 'drf-201',
        fromAlias: 'billing',
        to: 'nolan@kestrelcoffee.example',
        subject: 'Seasonal Campaign — Draft Invoice Review',
        body: `Hi Nolan,\n\nSharing the draft invoice for our seasonal campaign art direction milestone. Let me know if you need a PO number added before issuing.`,
        attachments: [],
        includeSignature: true,
        updatedAt: hoursAgo(4),
      },
    ],
    domainChallenge: null,
    events: [],
    suppressions: [],
  };
}

function buildWorkspaceBucket(workspaceId: string, nameHint?: string): WorkspaceMailBucket {
  const configured = Boolean(process.env.RESEND_API_KEY?.trim() || process.env.POSTMARK_SERVER_TOKEN?.trim());
  const cleanHandle = sanitizeHandle(nameHint || workspaceId).slice(0, 24) || 'brand';
  const safeHandle = RESERVED_HANDLES.has(cleanHandle) ? `${cleanHandle}-ws` : cleanHandle;
  return {
    workspaceId,
    identity: {
      handle: safeHandle,
      domain: BRAND_MAIL_DOMAIN,
      brandName: (nameHint || 'Brand Workspace').slice(0, 80),
      tagline: '',
      primaryColor: '#1A7A7E',
      website: '',
      logoUrl: '/room-logo-120.png',
      senderName: 'Workspace Owner',
      senderRole: '',
      videoRoomUrl: `https://${BRAND_MAIL_DOMAIN}/join/${safeHandle}`,
      aliases: [
        { key: 'hello', label: 'General inquiries', localPart: 'hello', description: 'Client introductions', enabled: true },
        { key: 'billing', label: 'Billing & invoices', localPart: 'billing', description: 'Invoice notices', enabled: true },
        { key: 'support', label: 'Client support', localPart: 'support', description: 'Delivery follow-ups', enabled: true },
      ],
      status: configured ? 'active' : 'configuration_required',
      connectedWorkspace: workspaceId,
      updatedAt: new Date().toISOString(),
    },
    threads: [],
    drafts: [],
    invoices: [],
    domainChallenge: null,
    events: [],
    suppressions: [],
  };
}

export interface BrandMailStoreOptions {
  filePath?: string; // ':memory:' for isolated tests
}

export class BrandMailStore {
  private filePath: string | null;
  private disk: BrandMailDiskState;

  constructor(options?: BrandMailStoreOptions) {
    if (options?.filePath === ':memory:') {
      this.filePath = null;
    } else {
      this.filePath = options?.filePath || path.join(process.cwd(), '.data', 'brand-mail-store.json');
    }
    this.disk = this.load();
    if (!this.disk.workspaces[DEFAULT_WORKSPACE_KEY]) {
      this.disk.workspaces[DEFAULT_WORKSPACE_KEY] = buildSampleBucket(DEFAULT_WORKSPACE_KEY);
      this.persist();
    }
  }

  private load(): BrandMailDiskState {
    if (!this.filePath) return { workspaces: {} };
    try {
      if (!fs.existsSync(this.filePath)) return { workspaces: {} };
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Partial<BrandMailDiskState>;
      if (parsed && parsed.workspaces && typeof parsed.workspaces === 'object') {
        return { workspaces: parsed.workspaces };
      }
      return { workspaces: {} };
    } catch {
      return { workspaces: {} };
    }
  }

  private persist(): void {
    if (!this.filePath) return;
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      }
      const tmp = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.disk, null, 2), { mode: 0o600 });
      fs.renameSync(tmp, this.filePath);
    } catch (err) {
      console.warn('[BrandMailStore] Persistence warning:', err);
    }
  }

  private getBucket(workspaceId?: string): WorkspaceMailBucket {
    const key = (workspaceId || DEFAULT_WORKSPACE_KEY).trim() || DEFAULT_WORKSPACE_KEY;
    if (!this.disk.workspaces[key]) {
      this.disk.workspaces[key] =
        key === DEFAULT_WORKSPACE_KEY ? buildSampleBucket(key) : buildWorkspaceBucket(key);
      this.persist();
    }
    return this.disk.workspaces[key];
  }

  getProviderStatus(): BrandMailProviderStatus {
    const webhookConfigured = Boolean(process.env.BRAND_MAIL_WEBHOOK_SECRET?.trim());
    if (process.env.RESEND_API_KEY?.trim()) {
      return {
        activeProvider: 'resend',
        configured: true,
        mode: 'configured_outbound',
        hostedInboxAvailable: false,
        webhookConfigured,
        webhookPath: '/api/brand-mail/webhooks/inbound',
        eventsWebhookPath: '/api/brand-mail/webhooks/events',
        domain: BRAND_MAIL_DOMAIN,
      };
    }
    if (process.env.POSTMARK_SERVER_TOKEN?.trim()) {
      return {
        activeProvider: 'postmark',
        configured: true,
        mode: 'configured_outbound',
        hostedInboxAvailable: false,
        webhookConfigured,
        webhookPath: '/api/brand-mail/webhooks/inbound',
        eventsWebhookPath: '/api/brand-mail/webhooks/events',
        domain: BRAND_MAIL_DOMAIN,
      };
    }
    return {
      activeProvider: 'preview',
      configured: false,
      mode: 'configuration_required',
      hostedInboxAvailable: false,
      webhookConfigured,
      webhookPath: '/api/brand-mail/webhooks/inbound',
      eventsWebhookPath: '/api/brand-mail/webhooks/events',
      domain: BRAND_MAIL_DOMAIN,
    };
  }

  getState(workspaceId?: string): BrandMailStateResponse {
    const bucket = this.getBucket(workspaceId);
    const providerStatus = this.getProviderStatus();
    const challengePublic: DomainChallenge | null = bucket.domainChallenge
      ? {
          domain: bucket.domainChallenge.domain,
          dkimSelector: bucket.domainChallenge.dkimSelector,
          txtHost: bucket.domainChallenge.txtHost,
          txtValue: bucket.domainChallenge.txtValue,
          tokenHint: bucket.domainChallenge.tokenHint,
          issuedAt: bucket.domainChallenge.issuedAt,
          verifiedAt: bucket.domainChallenge.verifiedAt,
          lastCheck: bucket.domainChallenge.lastCheck,
        }
      : null;

    return {
      workspaceId: bucket.workspaceId,
      identity: {
        ...bucket.identity,
        status: providerStatus.configured ? bucket.identity.status : 'configuration_required',
        aliases: bucket.identity.aliases.map((a) => ({ ...a })),
      },
      threads: [...bucket.threads].sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      ),
      drafts: [...bucket.drafts].sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      ),
      invoices: [...bucket.invoices],
      providerStatus,
      domainChallenge: challengePublic,
      recentEvents: bucket.events.slice(0, 25),
      suppressionCount: bucket.suppressions.length,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      previewMode: !providerStatus.configured,
      stage: providerStatus.configured ? 'beta' : 'planned',
    };
  }

  getIdentity(workspaceId?: string): BrandIdentity {
    return this.getBucket(workspaceId).identity;
  }

  updateIdentity(
    input: Partial<BrandIdentity>,
    workspaceId?: string
  ): { identity?: BrandIdentity; error?: string } {
    const bucket = this.getBucket(workspaceId);
    const rawHandle = typeof input.handle === 'string' ? input.handle : bucket.identity.handle;
    const handle = sanitizeHandle(rawHandle);
    if (handle.length < 2) {
      return { error: 'Brand handle must be at least 2 letters or numbers.' };
    }
    if (RESERVED_HANDLES.has(handle)) {
      return { error: `"${handle}" is a reserved handle. Please choose another brand name.` };
    }

    const brandName = (input.brandName ?? bucket.identity.brandName).trim().slice(0, 80);
    if (!brandName) {
      return { error: 'Brand name is required.' };
    }

    let customDomain = bucket.identity.customDomain;
    if (typeof input.customDomain === 'string') {
      const cleaned = sanitizeDomain(input.customDomain);
      if (cleaned && !DOMAIN_REGEX.test(cleaned)) {
        return { error: 'Custom domain must be a valid hostname (e.g. studio.example.com).' };
      }
      customDomain = cleaned || undefined;
    }

    const dkimSelector =
      typeof input.dkimSelector === 'string' && SELECTOR_REGEX.test(input.dkimSelector.trim())
        ? input.dkimSelector.trim()
        : bucket.identity.dkimSelector || 'resend';

    const providerConfigured = this.getProviderStatus().configured;
    const updatedAt = new Date().toISOString();
    bucket.identity = {
      ...bucket.identity,
      handle,
      domain: BRAND_MAIL_DOMAIN,
      customDomain,
      dkimSelector,
      brandName,
      tagline: (input.tagline ?? bucket.identity.tagline).trim().slice(0, 140),
      primaryColor: normalizeHexColor(input.primaryColor ?? bucket.identity.primaryColor),
      website: sanitizeExternalUrl(input.website ?? bucket.identity.website),
      logoUrl: sanitizeImageSrc(input.logoUrl ?? bucket.identity.logoUrl),
      senderName: (input.senderName ?? bucket.identity.senderName).trim().slice(0, 80) || 'Founder',
      senderRole: (input.senderRole ?? bucket.identity.senderRole).trim().slice(0, 80),
      videoRoomUrl:
        sanitizeExternalUrl(input.videoRoomUrl ?? bucket.identity.videoRoomUrl) ||
        `https://${BRAND_MAIL_DOMAIN}/join/${handle}`,
      aliases: Array.isArray(input.aliases)
        ? bucket.identity.aliases.map((existing) => {
            const match = input.aliases?.find((a) => a.key === existing.key);
            return match ? { ...existing, enabled: Boolean(match.enabled) } : existing;
          })
        : bucket.identity.aliases,
      status: providerConfigured ? 'pending' : 'configuration_required',
      updatedAt,
    };

    this.persist();
    return { identity: bucket.identity };
  }

  issueDomainChallenge(
    input: { domain: string; dkimSelector?: string },
    workspaceId?: string
  ): { challenge?: DomainChallenge; error?: string } {
    const bucket = this.getBucket(workspaceId);
    const domain = sanitizeDomain(input.domain);
    if (!DOMAIN_REGEX.test(domain)) {
      return { error: 'Enter a valid domain name (for example, mail.yourbrand.com).' };
    }
    const dkimSelector =
      input.dkimSelector && SELECTOR_REGEX.test(input.dkimSelector.trim())
        ? input.dkimSelector.trim()
        : 'resend';

    const rawToken = `room-verify=${crypto.randomBytes(16).toString('hex')}`;
    const issuedAt = new Date().toISOString();
    bucket.domainChallenge = {
      domain,
      dkimSelector,
      txtHost: `_room-verify.${domain}`,
      txtValue: rawToken,
      tokenHash: hashEmail(rawToken),
      tokenHint: rawToken.slice(-6),
      issuedAt,
    };
    bucket.identity.customDomain = domain;
    bucket.identity.dkimSelector = dkimSelector;
    bucket.identity.updatedAt = issuedAt;
    this.persist();

    return {
      challenge: {
        domain,
        dkimSelector,
        txtHost: bucket.domainChallenge.txtHost,
        txtValue: bucket.domainChallenge.txtValue,
        tokenHint: bucket.domainChallenge.tokenHint,
        issuedAt,
      },
    };
  }

  async checkDomainDns(
    workspaceId?: string,
    override?: { domain?: string; dkimSelector?: string; evaluator?: () => Promise<DnsCheckResult> }
  ): Promise<{ result?: DnsCheckResult; error?: string }> {
    const bucket = this.getBucket(workspaceId);
    const domain = sanitizeDomain(
      override?.domain || bucket.domainChallenge?.domain || bucket.identity.customDomain || ''
    );
    if (!DOMAIN_REGEX.test(domain)) {
      return { error: 'Issue a domain challenge or provide a valid domain before running DNS checks.' };
    }
    const dkimSelector =
      override?.dkimSelector && SELECTOR_REGEX.test(override.dkimSelector.trim())
        ? override.dkimSelector.trim()
        : bucket.domainChallenge?.dkimSelector || bucket.identity.dkimSelector || 'resend';

    const expectedToken =
      bucket.domainChallenge?.domain === domain ? bucket.domainChallenge.txtValue : undefined;

    const result = override?.evaluator
      ? await override.evaluator()
      : await runLiveDnsCheck(domain, dkimSelector, expectedToken);

    if (bucket.domainChallenge && bucket.domainChallenge.domain === domain) {
      bucket.domainChallenge.lastCheck = result;
      if (result.ownershipVerified && !bucket.domainChallenge.verifiedAt) {
        bucket.domainChallenge.verifiedAt = result.checkedAt;
      }
      if (result.overallStatus === 'verified' && this.getProviderStatus().configured) {
        bucket.identity.status = 'active';
      }
      this.persist();
    }

    return { result };
  }

  listSuppressions(workspaceId?: string): SuppressionEntry[] {
    return this.getBucket(workspaceId).suppressions;
  }

  addSuppression(
    email: string,
    reason: SuppressionEntry['reason'],
    workspaceId?: string
  ): SuppressionEntry {
    const bucket = this.getBucket(workspaceId);
    const h = hashEmail(email);
    const existing = bucket.suppressions.find((s) => s.emailHash === h);
    if (existing) return existing;
    const entry: SuppressionEntry = {
      id: `sup_${crypto.randomBytes(4).toString('hex')}`,
      emailHash: h,
      maskedEmail: maskEmail(email),
      reason,
      createdAt: new Date().toISOString(),
    };
    bucket.suppressions.unshift(entry);
    this.persist();
    return entry;
  }

  isSuppressed(email: string, workspaceId?: string): boolean {
    const bucket = this.getBucket(workspaceId);
    const h = hashEmail(email);
    return bucket.suppressions.some((s) => s.emailHash === h);
  }

  recordDeliveryEvent(
    input: {
      provider: 'resend' | 'postmark' | 'preview';
      eventType: MailDeliveryEvent['eventType'];
      recipientEmail: string;
      messageId?: string;
      summary: string;
    },
    workspaceId?: string
  ): MailDeliveryEvent {
    const bucket = this.getBucket(workspaceId);
    const recipientDomain = input.recipientEmail.includes('@')
      ? input.recipientEmail.split('@')[1].toLowerCase()
      : 'unknown';

    const event: MailDeliveryEvent = {
      id: `evt_${crypto.randomBytes(5).toString('hex')}`,
      workspaceId: bucket.workspaceId,
      provider: input.provider,
      eventType: input.eventType,
      recipientDomain,
      messageId: input.messageId,
      summary: input.summary.slice(0, 200),
      createdAt: new Date().toISOString(),
    };
    bucket.events.unshift(event);
    if (bucket.events.length > 200) bucket.events.length = 200;

    if (input.eventType === 'bounced') {
      this.addSuppression(input.recipientEmail, 'hard_bounce', workspaceId);
    } else if (input.eventType === 'complained') {
      this.addSuppression(input.recipientEmail, 'complaint', workspaceId);
    }
    this.persist();
    return event;
  }

  listEvents(workspaceId?: string): MailDeliveryEvent[] {
    return this.getBucket(workspaceId).events.slice(0, 50);
  }

  async dispatchEmail(
    params: {
      fromAlias: 'primary' | 'hello' | 'billing' | 'support';
      to: string;
      subject: string;
      body: string;
      includeSignature: boolean;
      attachments: MailAttachment[];
    },
    workspaceId?: string
  ): Promise<MailProviderResult> {
    const bucket = this.getBucket(workspaceId);
    if (this.isSuppressed(params.to, workspaceId)) {
      this.recordDeliveryEvent(
        {
          provider: this.getProviderStatus().activeProvider,
          eventType: 'suppressed',
          recipientEmail: params.to,
          summary: 'Outbound send blocked because recipient is on the suppression list.',
        },
        workspaceId
      );
      return {
        provider: this.getProviderStatus().activeProvider,
        messageId: `sup_${crypto.randomBytes(4).toString('hex')}`,
        delivered: false,
        queued: false,
        status: 'suppressed',
        notice: 'Send skipped: recipient address is suppressed due to a prior bounce or complaint.',
      };
    }

    const fromAddress = getBrandAddress(bucket.identity, params.fromAlias);
    const fromHeader = `${bucket.identity.senderName} (${bucket.identity.brandName}) <${fromAddress}>`;
    const signatureHtml = params.includeSignature
      ? generateEmailSignatureHtml(bucket.identity, params.fromAlias)
      : '';
    const escapedBody = escapeHtml(params.body).replace(/\n/g, '<br />');
    const attachmentHtml =
      params.attachments.length > 0
        ? `<div style="margin:18px 0;padding:12px 14px;background:#f7f4ee;border:1px solid #e5dfd3;border-radius:10px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:12px;color:#3d3932;">${params.attachments
            .map(
              (a) =>
                `<div style="margin:4px 0;"><strong>${escapeHtml(a.title)}</strong> &mdash; <a href="${escapeHtml(sanitizeExternalUrl(a.url) || '#')}" style="color:#1A7A7E;">Open link</a></div>`
            )
            .join('')}</div>`
        : '';

    const html = `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:14px;line-height:1.6;color:#1a1917;">${escapedBody}${attachmentHtml}${
      signatureHtml ? `<div style="margin-top:24px;">${signatureHtml}</div>` : ''
    }</div>`;

    const resendKey = process.env.RESEND_API_KEY?.trim();
    if (resendKey) {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromHeader,
          to: [params.to],
          subject: params.subject,
          html,
          text: params.body,
        }),
      });
      if (!response.ok) {
        const errText = await response.text().catch(() => 'Resend API error');
        throw new Error(`Email provider (Resend) returned ${response.status}: ${errText}`);
      }
      const data = (await response.json()) as { id?: string };
      const messageId = data.id || `resend_${Date.now()}`;
      this.recordDeliveryEvent(
        {
          provider: 'resend',
          eventType: 'queued',
          recipientEmail: params.to,
          messageId,
          summary: 'Accepted by Resend outbound API.',
        },
        workspaceId
      );
      return {
        provider: 'resend',
        messageId,
        delivered: false,
        queued: true,
        status: 'queued',
        notice: `Accepted by Resend for outbound delivery from ${fromAddress}. Final delivery status arrives via webhook.`,
      };
    }

    const postmarkToken = process.env.POSTMARK_SERVER_TOKEN?.trim();
    if (postmarkToken) {
      const response = await fetch('https://api.postmarkapp.com/email', {
        method: 'POST',
        headers: {
          'X-Postmark-Server-Token': postmarkToken,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          From: fromHeader,
          To: params.to,
          Subject: params.subject,
          HtmlBody: html,
          TextBody: params.body,
        }),
      });
      if (!response.ok) {
        const errText = await response.text().catch(() => 'Postmark API error');
        throw new Error(`Email provider (Postmark) returned ${response.status}: ${errText}`);
      }
      const data = (await response.json()) as { MessageID?: string };
      const messageId = data.MessageID || `pm_${Date.now()}`;
      this.recordDeliveryEvent(
        {
          provider: 'postmark',
          eventType: 'queued',
          recipientEmail: params.to,
          messageId,
          summary: 'Accepted by Postmark outbound API.',
        },
        workspaceId
      );
      return {
        provider: 'postmark',
        messageId,
        delivered: false,
        queued: true,
        status: 'queued',
        notice: `Accepted by Postmark for outbound delivery from ${fromAddress}. Final delivery status arrives via webhook.`,
      };
    }

    // Honest configuration-required posture — NEVER claim delivered: true when unconfigured
    const messageId = `cfg_${crypto.randomBytes(6).toString('hex')}`;
    this.recordDeliveryEvent(
      {
        provider: 'preview',
        eventType: 'configuration_required',
        recipientEmail: params.to,
        messageId,
        summary: 'Saved locally only — outbound email provider credentials not configured.',
      },
      workspaceId
    );
    return {
      provider: 'preview',
      messageId,
      delivered: false,
      queued: false,
      status: 'configuration_required',
      notice:
        'Not sent externally (Configuration Required). Add RESEND_API_KEY or POSTMARK_SERVER_TOKEN on the server to enable outbound sending.',
    };
  }

  async sendMessage(
    input: {
      threadId?: string;
      draftId?: string;
      fromAlias: 'primary' | 'hello' | 'billing' | 'support';
      to: string;
      subject: string;
      body: string;
      includeSignature: boolean;
      attachments: MailAttachment[];
    },
    workspaceId?: string
  ): Promise<{ thread: MailThread; delivery: MailProviderResult }> {
    const bucket = this.getBucket(workspaceId);
    const cleanTo = input.to.trim();
    const cleanSubject = input.subject.trim();
    const cleanBody = input.body.trim();
    const fromAddress = getBrandAddress(bucket.identity, input.fromAlias);
    const nowIso = new Date().toISOString();

    const delivery = await this.dispatchEmail(
      {
        fromAlias: input.fromAlias,
        to: cleanTo,
        subject: cleanSubject,
        body: cleanBody,
        includeSignature: input.includeSignature,
        attachments: input.attachments,
      },
      workspaceId
    );

    const newMsg: MailMessage = {
      id: `msg-${crypto.randomBytes(4).toString('hex')}`,
      direction: 'outbound',
      fromName: bucket.identity.senderName,
      fromAddress,
      toAddress: cleanTo,
      subject: cleanSubject,
      body: cleanBody,
      includeSignature: input.includeSignature,
      attachments: input.attachments,
      createdAt: nowIso,
      deliveryProvider: delivery.provider,
      deliveryStatus: delivery.status,
    };

    if (input.draftId) {
      bucket.drafts = bucket.drafts.filter((d) => d.id !== input.draftId);
    }

    if (input.threadId) {
      const existing = bucket.threads.find((t) => t.id === input.threadId);
      if (existing) {
        existing.messages.push(newMsg);
        existing.preview = cleanBody.replace(/\s+/g, ' ').slice(0, 140);
        existing.updatedAt = nowIso;
        existing.unread = false;
        this.persist();
        return { thread: existing, delivery };
      }
    }

    const thread: MailThread = {
      id: `thr-${crypto.randomBytes(4).toString('hex')}`,
      folder: input.attachments.some((a) => a.kind === 'portal_approval') ? 'approvals' : 'sent',
      alias: input.fromAlias,
      subject: cleanSubject,
      participantName: cleanTo.split('@')[0].replace(/[._-]/g, ' '),
      participantEmail: cleanTo,
      preview: cleanBody.replace(/\s+/g, ' ').slice(0, 140),
      unread: false,
      needsApproval: input.attachments.some((a) => a.kind === 'portal_approval'),
      updatedAt: nowIso,
      messages: [newMsg],
      internalNotes: [],
    };
    bucket.threads.unshift(thread);
    this.persist();
    return { thread, delivery };
  }

  saveDraft(
    input: {
      id?: string;
      fromAlias: 'primary' | 'hello' | 'billing' | 'support';
      to: string;
      subject: string;
      body: string;
      attachments: MailAttachment[];
      includeSignature: boolean;
    },
    workspaceId?: string
  ): MailDraft {
    const bucket = this.getBucket(workspaceId);
    const nowIso = new Date().toISOString();
    if (input.id) {
      const existing = bucket.drafts.find((d) => d.id === input.id);
      if (existing) {
        existing.fromAlias = input.fromAlias;
        existing.to = input.to;
        existing.subject = input.subject;
        existing.body = input.body;
        existing.attachments = input.attachments;
        existing.includeSignature = input.includeSignature;
        existing.updatedAt = nowIso;
        this.persist();
        return existing;
      }
    }
    const draft: MailDraft = {
      id: `drf-${crypto.randomBytes(4).toString('hex')}`,
      fromAlias: input.fromAlias,
      to: input.to,
      subject: input.subject,
      body: input.body,
      attachments: input.attachments,
      includeSignature: input.includeSignature,
      updatedAt: nowIso,
    };
    bucket.drafts.unshift(draft);
    this.persist();
    return draft;
  }

  deleteDraft(draftId: string, workspaceId?: string): boolean {
    const bucket = this.getBucket(workspaceId);
    const before = bucket.drafts.length;
    bucket.drafts = bucket.drafts.filter((d) => d.id !== draftId);
    const removed = bucket.drafts.length < before;
    if (removed) this.persist();
    return removed;
  }

  markRead(threadId: string, unread = false, workspaceId?: string): MailThread | null {
    const bucket = this.getBucket(workspaceId);
    const thread = bucket.threads.find((t) => t.id === threadId);
    if (!thread) return null;
    thread.unread = unread;
    this.persist();
    return thread;
  }

  addInternalNote(
    threadId: string,
    input: {
      authorName: string;
      body: string;
      tag: 'Follow-up' | 'Billing' | 'Client Context' | 'Approval';
    },
    workspaceId?: string
  ): MailThread | null {
    const bucket = this.getBucket(workspaceId);
    const thread = bucket.threads.find((t) => t.id === threadId);
    if (!thread) return null;
    thread.internalNotes.push({
      id: `note-${crypto.randomBytes(4).toString('hex')}`,
      authorName: input.authorName.trim().slice(0, 60) || bucket.identity.senderName,
      body: input.body.trim().slice(0, 600),
      tag: input.tag,
      createdAt: new Date().toISOString(),
    });
    this.persist();
    return thread;
  }

  ingestInboundWebhook(
    payload: {
      fromEmail: string;
      fromName?: string;
      toEmail: string;
      subject: string;
      text: string;
    },
    workspaceId?: string
  ): MailThread {
    const bucket = this.getBucket(workspaceId);
    const nowIso = new Date().toISOString();
    const toLower = payload.toEmail.toLowerCase();
    const alias: MailThread['alias'] = toLower.startsWith('billing')
      ? 'billing'
      : toLower.startsWith('support')
      ? 'support'
      : toLower.startsWith('hello')
      ? 'hello'
      : 'primary';

    const cleanSubject = payload.subject.trim() || '(No subject)';
    const normalizedSubject = cleanSubject.replace(/^(re|fwd):\s*/i, '').toLowerCase();
    const existing = bucket.threads.find(
      (t) =>
        t.participantEmail.toLowerCase() === payload.fromEmail.toLowerCase() &&
        t.subject.replace(/^(re|fwd):\s*/i, '').toLowerCase() === normalizedSubject
    );

    const msg: MailMessage = {
      id: `inb-${crypto.randomBytes(4).toString('hex')}`,
      direction: 'inbound',
      fromName: payload.fromName?.trim() || payload.fromEmail.split('@')[0],
      fromAddress: payload.fromEmail.trim(),
      toAddress: payload.toEmail.trim(),
      subject: cleanSubject,
      body: payload.text.trim(),
      createdAt: nowIso,
      deliveryProvider: this.getProviderStatus().activeProvider,
    };

    if (existing) {
      existing.messages.push(msg);
      existing.preview = msg.body.replace(/\s+/g, ' ').slice(0, 140);
      existing.updatedAt = nowIso;
      existing.unread = true;
      this.persist();
      return existing;
    }

    const thread: MailThread = {
      id: `thr-${crypto.randomBytes(4).toString('hex')}`,
      folder: 'inbox',
      alias,
      subject: cleanSubject,
      participantName: msg.fromName,
      participantEmail: msg.fromAddress,
      preview: msg.body.replace(/\s+/g, ' ').slice(0, 140),
      unread: true,
      updatedAt: nowIso,
      messages: [msg],
      internalNotes: [],
    };
    bucket.threads.unshift(thread);
    this.persist();
    return thread;
  }
}

export const brandMailStore = new BrandMailStore();
