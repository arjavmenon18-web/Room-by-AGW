/**
 * ROOM by Armen GlobalWorks
 * Shared Feature Flags & Public Readiness Metadata
 */

export type FeatureStage = 'live' | 'beta' | 'planned';

export interface FeatureFlagInfo {
  key: FeatureFlagKey;
  label: string;
  stage: FeatureStage;
  enabled: boolean;
  description: string;
}

export type FeatureFlagKey =
  | 'workspaces'
  | 'agwVerification'
  | 'approvals'
  | 'brandMail'
  | 'publicProfiles'
  | 'invoices'
  | 'clientFeedback'
  | 'expandedUtilities';

function parseEnvBool(raw: unknown, fallback: boolean): boolean {
  if (typeof raw !== 'string') return fallback;
  const val = raw.trim().toLowerCase();
  if (val === 'true' || val === '1' || val === 'yes') return true;
  if (val === 'false' || val === '0' || val === 'no') return false;
  return fallback;
}

const env = typeof import.meta !== 'undefined' && (import.meta as any).env ? (import.meta as any).env : {};

export const CLIENT_FEATURE_FLAGS: Record<FeatureFlagKey, FeatureFlagInfo> = {
  workspaces: {
    key: 'workspaces',
    label: 'Private Brand Workspaces',
    stage: 'live',
    enabled: true,
    description: 'Free private brand workspaces for up to 10 people with role-based invites.',
  },
  agwVerification: {
    key: 'agwVerification',
    label: 'Code-Gated AGW Client Channel',
    stage: 'live',
    enabled: parseEnvBool(env.VITE_FLAG_AGW_VERIFICATION, true),
    description: 'Optional verified client status and direct Armen GlobalWorks channel unlocked via a one-time AGW code.',
  },
  approvals: {
    key: 'approvals',
    label: 'Client Feedback, Review & Approval Tools',
    stage: 'beta',
    enabled: parseEnvBool(env.VITE_FLAG_APPROVALS, true),
    description: 'Workspace-scoped reviews with SHA-256 revision snapshots, partitioned internal notes, and approval superseding.',
  },
  brandMail: {
    key: 'brandMail',
    label: 'Custom-Domain Email Hosting (Brand Mail)',
    stage: 'planned',
    enabled: parseEnvBool(env.VITE_FLAG_BRAND_MAIL, true),
    description: 'Configuration required: DNS diagnostics and provider adapters ready; hosted email is not yet active.',
  },
  publicProfiles: {
    key: 'publicProfiles',
    label: 'Optional Unlisted Public Profiles',
    stage: 'beta',
    enabled: parseEnvBool(env.VITE_FLAG_PUBLIC_PROFILES, true),
    description: 'Unlisted by default with field-level opt-in. Emails, memberships, notes, and messages stay private.',
  },
  invoices: {
    key: 'invoices',
    label: 'Invoice Generator',
    stage: 'beta',
    enabled: parseEnvBool(env.VITE_FLAG_INVOICES, true),
    description: 'Decimal-safe invoicing with configurable tax fields, sequential numbering, and immutable printable snapshots.',
  },
  clientFeedback: {
    key: 'clientFeedback',
    label: 'Client Feedback & Reviews',
    stage: 'beta',
    enabled: parseEnvBool(env.VITE_FLAG_CLIENT_FEEDBACK, true),
    description: 'Structured review threads, versioned approvals, and revocable testimonial consent.',
  },
  expandedUtilities: {
    key: 'expandedUtilities',
    label: 'More Brand-Management Utilities',
    stage: 'planned',
    enabled: parseEnvBool(env.VITE_FLAG_UTILITIES, false),
    description: 'Additional planned brand-management utilities. Not yet live.',
  },
};

export function isClientFeatureEnabled(key: FeatureFlagKey): boolean {
  return Boolean(CLIENT_FEATURE_FLAGS[key]?.enabled);
}
