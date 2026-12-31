import React, { useState } from 'react';
import { ShieldCheck, AlertTriangle, CheckCircle2, RefreshCw, Copy } from 'lucide-react';
import { brandMailApi } from '../../services/brandMailApi';
import type {
  BrandMailProviderStatus,
  DnsCheckResult,
  DomainChallenge,
  MailDeliveryEvent,
} from '../../types/brandMail';

interface DnsVerificationPanelProps {
  workspaceId?: string;
  initialDomain?: string;
  initialSelector?: string;
  challenge: DomainChallenge | null;
  providerStatus: BrandMailProviderStatus;
  events: MailDeliveryEvent[];
  suppressionCount: number;
  isDark: boolean;
  onChallengeIssued: (c: DomainChallenge) => void;
  onCheckComplete: (r: DnsCheckResult) => void;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export const DnsVerificationPanel: React.FC<DnsVerificationPanelProps> = ({
  workspaceId,
  initialDomain,
  initialSelector,
  challenge,
  providerStatus,
  events,
  suppressionCount,
  isDark,
  onChallengeIssued,
  onCheckComplete,
  onError,
  onNotice,
}) => {
  const [domain, setDomain] = useState(challenge?.domain || initialDomain || '');
  const [selector, setSelector] = useState(challenge?.dkimSelector || initialSelector || 'resend');
  const [checking, setChecking] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [latestResult, setLatestResult] = useState<DnsCheckResult | null>(challenge?.lastCheck || null);

  const muted = isDark ? 'text-[#9FB2B2]' : 'text-[#3E5A5C]';
  const inputCls = isDark
    ? 'w-full px-3 py-2 rounded-xl border border-[#3D6B6D] bg-[#141A1A] text-sm text-[#EAE6DC] outline-none focus:border-[#71C2C5]'
    : 'w-full px-3 py-2 rounded-xl border-[1.5px] border-[#10383A]/35 bg-[#FCFBF7] text-sm text-[#10383A] outline-none focus:border-[#1A7A7E]';

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!domain.trim()) return;
    setIssuing(true);
    try {
      const res = await brandMailApi.issueDnsChallenge(
        { domain: domain.trim(), dkimSelector: selector.trim() || 'resend' },
        workspaceId
      );
      onChallengeIssued(res.challenge);
      onNotice(`Generated DNS TXT verification token for ${res.challenge.domain}.`);
    } catch (err: any) {
      onError(err?.message || 'Sign in required to generate a DNS challenge.');
    } finally {
      setIssuing(false);
    }
  };

  const handleCheck = async () => {
    setChecking(true);
    try {
      const res = await brandMailApi.checkDns(
        { domain: domain.trim() || challenge?.domain, dkimSelector: selector.trim() || 'resend' },
        workspaceId
      );
      setLatestResult(res.result);
      onCheckComplete(res.result);
      onNotice(`DNS check finished (${res.result.overallStatus}).`);
    } catch (err: any) {
      onError(err?.message || 'Unable to run DNS check right now.');
    } finally {
      setChecking(false);
    }
  };

  const copyText = (text: string) => {
    navigator.clipboard?.writeText(text).then(
      () => onNotice('Copied DNS record value.'),
      () => {}
    );
  };

  return (
    <div className="space-y-6">
      {/* Honest provider status banner */}
      <div className="neo-card p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#1A7A7E]" />
            <h2 className="font-serif text-2xl">Provider &amp; DNS Status</h2>
          </div>
          <span className="neo-pill-badge">
            {providerStatus.configured
              ? `Outbound API: ${providerStatus.activeProvider}`
              : 'Configuration Required'}
          </span>
        </div>
        <p className={`text-xs leading-relaxed ${muted}`}>
          {providerStatus.configured
            ? `Outbound sending adapter (${providerStatus.activeProvider}) is configured.`
            : 'No outbound provider credentials (RESEND_API_KEY or POSTMARK_SERVER_TOKEN) are configured on this server. Messages are saved locally and never reported as externally delivered.'}{' '}
          <strong>Important distinction:</strong> Outbound API keys handle sending only — they do
          not provide hosted IMAP/mailbox storage.
        </p>
        <div className="flex flex-wrap gap-2 text-[11px] font-mono">
          <span className="neo-pill-badge-neutral">
            Webhook HMAC: {providerStatus.webhookConfigured ? 'configured' : 'unset (fail-closed 503)'}
          </span>
          <span className="neo-pill-badge-neutral">Hosted inbox: not active</span>
          <span className="neo-pill-badge-neutral">Suppressions: {suppressionCount}</span>
        </div>
      </div>

      {/* Challenge & Checker */}
      <div className="neo-card p-6 space-y-5">
        <h3 className="font-serif text-2xl">Custom Domain DNS Diagnostics</h3>
        <form onSubmit={handleGenerate} className="grid grid-cols-1 md:grid-cols-[1fr_180px_auto_auto] gap-3 items-end">
          <div>
            <label className="text-xs font-medium block mb-1">Custom domain</label>
            <input
              type="text"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              placeholder="mail.yourbrand.com"
              className={inputCls}
              required
            />
          </div>
          <div>
            <label className="text-xs font-medium block mb-1">DKIM selector</label>
            <input
              type="text"
              value={selector}
              onChange={(e) => setSelector(e.target.value)}
              placeholder="resend"
              className={inputCls}
            />
          </div>
          <button type="submit" disabled={issuing} className="neo-btn-primary px-4 py-2 text-xs">
            {issuing ? 'Generating…' : 'Generate Challenge'}
          </button>
          <button
            type="button"
            disabled={checking || (!domain.trim() && !challenge?.domain)}
            onClick={handleCheck}
            className="neo-btn-secondary px-4 py-2 text-xs inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
            Check DNS
          </button>
        </form>

        {challenge && (
          <div className="neo-card-inset p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold">Ownership TXT Record to Add</span>
              <span className="neo-pill-badge-neutral">
                {challenge.verifiedAt ? 'Ownership verified' : 'Pending verification'}
              </span>
            </div>
            <div className="text-xs font-mono space-y-1 break-all">
              <div><strong>Host:</strong> {challenge.txtHost}</div>
              <div className="flex items-center gap-2">
                <span><strong>Value:</strong> {challenge.txtValue}</span>
                <button
                  type="button"
                  onClick={() => copyText(challenge.txtValue)}
                  className="p-1 cursor-pointer"
                  aria-label="Copy TXT value"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {latestResult && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-mono uppercase tracking-wider opacity-75">
                Last check for {latestResult.domain} · {new Date(latestResult.checkedAt).toLocaleString()}
              </span>
              <span className="neo-pill-badge">{latestResult.overallStatus}</span>
            </div>
            {latestResult.hasSpfConflict && (
              <div className="px-4 py-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Multiple SPF records detected. Merge them into a single TXT record starting with v=spf1.
              </div>
            )}
            <div className="grid grid-cols-1 gap-2.5">
              {latestResult.records.map((rec) => (
                <div key={rec.type} className="neo-card-inset p-3.5 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold font-mono">
                      {rec.type} · {rec.host}
                    </span>
                    <span className="neo-pill-badge-neutral inline-flex items-center gap-1">
                      {rec.status === 'pass' ? (
                        <CheckCircle2 className="w-3 h-3 text-[#1A7A7E]" />
                      ) : rec.status === 'conflict' || rec.status === 'error' ? (
                        <AlertTriangle className="w-3 h-3 text-amber-600" />
                      ) : null}
                      {rec.status}
                    </span>
                  </div>
                  <p className={`text-xs ${muted}`}>{rec.guidance}</p>
                  {rec.foundValues.length > 0 && (
                    <div className="text-[10px] font-mono opacity-75 break-all">
                      Found: {rec.foundValues.join(' | ')}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Delivery Event Ledger */}
      <div className="neo-card p-6 space-y-3">
        <h3 className="font-serif text-2xl">Recent Delivery Events</h3>
        {events.length === 0 ? (
          <p className={`text-xs ${muted}`}>No outbound events logged yet.</p>
        ) : (
          <div className="space-y-2">
            {events.map((evt) => (
              <div key={evt.id} className="neo-card-inset p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-semibold font-mono">{evt.eventType}</span>
                  <span className={`ml-2 ${muted}`}>{evt.summary}</span>
                </div>
                <span className="text-[10px] font-mono opacity-70">
                  {evt.provider} · {new Date(evt.createdAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
