export type MailFolder = 'inbox' | 'sent' | 'approvals' | 'drafts';

export type MailAliasKey = 'all' | 'primary' | 'hello' | 'billing' | 'support';

export type AttachmentKind = 'invoice' | 'portal_approval' | 'video_room';

export type PolishTone = 'warm' | 'executive' | 'concise';

export type DnsRecordStatus = 'pass' | 'warning' | 'missing' | 'conflict' | 'error';

export interface DnsCheckRecord {
  type: 'TXT_VERIFY' | 'SPF' | 'DKIM' | 'DMARC' | 'MX';
  host: string;
  expectedSummary: string;
  foundValues: string[];
  status: DnsRecordStatus;
  guidance: string;
}

export interface DnsCheckResult {
  domain: string;
  dkimSelector: string;
  checkedAt: string;
  overallStatus: 'verified' | 'partial' | 'unverified' | 'dns_error';
  ownershipVerified: boolean;
  hasSpfConflict: boolean;
  records: DnsCheckRecord[];
}

export interface DomainChallenge {
  domain: string;
  dkimSelector: string;
  txtHost: string;
  txtValue: string;
  tokenHint: string;
  issuedAt: string;
  verifiedAt?: string;
  lastCheck?: DnsCheckResult;
}

export interface MailDeliveryEvent {
  id: string;
  workspaceId: string;
  provider: 'resend' | 'postmark' | 'preview';
  eventType: 'queued' | 'delivered' | 'bounced' | 'complained' | 'configuration_required' | 'suppressed';
  recipientDomain: string;
  messageId?: string;
  summary: string;
  createdAt: string;
}

export interface SuppressionEntry {
  id: string;
  emailHash: string;
  maskedEmail: string;
  reason: 'hard_bounce' | 'complaint' | 'manual';
  createdAt: string;
}

export interface MailAliasConfig {
  key: 'hello' | 'billing' | 'support';
  label: string;
  localPart: string;
  description: string;
  enabled: boolean;
}

export interface BrandIdentity {
  handle: string; // e.g. "acme" -> acme@room.armenworks.com
  domain: string; // "room.armenworks.com"
  customDomain?: string;
  dkimSelector?: string;
  brandName: string;
  tagline: string;
  primaryColor: string; // "#1A7A7E"
  website: string;
  logoUrl: string;
  senderName: string;
  senderRole: string;
  videoRoomUrl: string;
  aliases: MailAliasConfig[];
  status: 'active' | 'pending' | 'configuration_required';
  connectedWorkspace: string;
  updatedAt: string;
}

export interface MailAttachment {
  id: string;
  kind: AttachmentKind;
  title: string;
  subtitle: string;
  url: string;
  amountFormatted?: string;
  statusLabel?: string;
}

export interface InternalTeamNote {
  id: string;
  authorName: string;
  body: string;
  tag: 'Follow-up' | 'Billing' | 'Client Context' | 'Approval';
  createdAt: string;
}

export interface MailMessage {
  id: string;
  direction: 'inbound' | 'outbound';
  fromName: string;
  fromAddress: string;
  toAddress: string;
  subject: string;
  body: string;
  includeSignature?: boolean;
  attachments?: MailAttachment[];
  createdAt: string;
  deliveryProvider?: 'resend' | 'postmark' | 'preview';
  deliveryStatus?: 'delivered' | 'queued' | 'configuration_required' | 'suppressed';
}

export interface MailThread {
  id: string;
  folder: Exclude<MailFolder, 'drafts'>;
  alias: 'primary' | 'hello' | 'billing' | 'support';
  subject: string;
  participantName: string;
  participantEmail: string;
  participantCompany?: string;
  preview: string;
  unread: boolean;
  needsApproval?: boolean;
  updatedAt: string;
  messages: MailMessage[];
  internalNotes: InternalTeamNote[];
}

export interface MailDraft {
  id: string;
  fromAlias: 'primary' | 'hello' | 'billing' | 'support';
  to: string;
  subject: string;
  body: string;
  attachments: MailAttachment[];
  includeSignature: boolean;
  updatedAt: string;
}

export interface InvoiceReference {
  id: string;
  number: string;
  clientName: string;
  title: string;
  amountFormatted: string;
  dueDate: string;
  status: 'Draft' | 'Sent' | 'Paid';
  url: string;
}

export interface BrandMailProviderStatus {
  activeProvider: 'resend' | 'postmark' | 'preview';
  configured: boolean;
  mode: 'configured_outbound' | 'configuration_required';
  hostedInboxAvailable: boolean;
  webhookConfigured: boolean;
  webhookPath: string;
  eventsWebhookPath: string;
  domain: string;
}

export interface BrandMailStateResponse {
  workspaceId: string;
  identity: BrandIdentity;
  threads: MailThread[];
  drafts: MailDraft[];
  invoices: InvoiceReference[];
  providerStatus: BrandMailProviderStatus;
  domainChallenge?: DomainChallenge | null;
  recentEvents?: MailDeliveryEvent[];
  suppressionCount?: number;
  geminiConfigured: boolean;
  previewMode?: boolean;
  stage?: string;
}
