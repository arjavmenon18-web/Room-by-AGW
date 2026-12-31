/**
 * ROOM by Armen GlobalWorks
 * Server-Side Feature Flags (kill switches controllable via environment variables)
 */

import type { FeatureFlagInfo, FeatureFlagKey } from '../src/config/featureFlags';

function envFlag(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const val = raw.trim().toLowerCase();
  if (val === 'true' || val === '1' || val === 'yes') return true;
  if (val === 'false' || val === '0' || val === 'no') return false;
  return fallback;
}

export function getServerFeatureFlags(): Record<FeatureFlagKey, FeatureFlagInfo> {
  const mailConfigured = Boolean(
    process.env.RESEND_API_KEY?.trim() || process.env.POSTMARK_SERVER_TOKEN?.trim()
  );

  return {
    workspaces: {
      key: 'workspaces',
      label: 'Private Brand Workspaces',
      stage: 'live',
      enabled: true,
      description: 'Free private brand workspaces for up to 10 people with server-enforced roles.',
    },
    agwVerification: {
      key: 'agwVerification',
      label: 'Code-Gated AGW Client Channel',
      stage: 'live',
      enabled: envFlag('ROOM_FLAG_AGW_VERIFICATION', true),
      description: 'Optional verified client badge and direct Armen GlobalWorks channel unlocked via a one-time AGW code.',
    },
    approvals: {
      key: 'approvals',
      label: 'Client Feedback, Review & Approval Tools',
      stage: 'beta',
      enabled: envFlag('ROOM_FLAG_APPROVALS', true),
      description: 'Workspace-scoped reviews with SHA-256 revision snapshots, partitioned internal notes, and approval superseding.',
    },
    brandMail: {
      key: 'brandMail',
      label: 'Custom-Domain Email Hosting (Brand Mail)',
      stage: mailConfigured ? 'beta' : 'planned',
      enabled: envFlag('ROOM_FLAG_BRAND_MAIL', true),
      description: mailConfigured
        ? 'Outbound provider adapter configured. Hosted IMAP/mailbox storage remains separate.'
        : 'Configuration required: DNS diagnostics and provider adapters ready, awaiting RESEND_API_KEY or POSTMARK_SERVER_TOKEN.',
    },
    publicProfiles: {
      key: 'publicProfiles',
      label: 'Optional Unlisted Public Profiles',
      stage: 'beta',
      enabled: envFlag('ROOM_FLAG_PUBLIC_PROFILES', true),
      description: 'Unlisted by default with field-level opt-in.',
    },
    invoices: {
      key: 'invoices',
      label: 'Invoice Generator',
      stage: 'beta',
      enabled: envFlag('ROOM_FLAG_INVOICES', true),
      description: 'Decimal-safe invoicing with configurable tax fields, sequential numbering, and immutable printable snapshots. No hardcoded VAT rules.',
    },
    clientFeedback: {
      key: 'clientFeedback',
      label: 'Client Feedback & Reviews',
      stage: 'beta',
      enabled: envFlag('ROOM_FLAG_CLIENT_FEEDBACK', true),
      description: 'Structured review threads, versioned approvals, and revocable testimonial consent.',
    },
    expandedUtilities: {
      key: 'expandedUtilities',
      label: 'More Brand-Management Utilities',
      stage: 'planned',
      enabled: envFlag('ROOM_FLAG_UTILITIES', false),
      description: 'Additional planned brand-management utilities. Not yet live.',
    },
  };
}

export function isServerFeatureEnabled(key: FeatureFlagKey): boolean {
  return Boolean(getServerFeatureFlags()[key]?.enabled);
}
