import React, { useState } from 'react';
import { BadgeCheck, KeyRound, Clock, ShieldCheck, AlertCircle } from 'lucide-react';
import { portalApi } from '../../services/portalApi';
import { AgwEmblem } from '../AgwEmblem';
import type { AgwAvailabilityInfo } from '../../types/portal';

interface AgwVerificationCardProps {
  workspaceId: string;
  workspaceName: string;
  agwVerified: boolean;
  agwChannelActive: boolean;
  canRedeem: boolean;
  availability: AgwAvailabilityInfo | null;
  isDark: boolean;
  onVerified: () => Promise<void> | void;
}

export const AgwVerificationCard: React.FC<AgwVerificationCardProps> = ({
  workspaceId,
  workspaceName,
  agwVerified,
  agwChannelActive,
  canRedeem,
  availability,
  isDark,
  onVerified,
}) => {
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const cardClass = isDark
    ? 'bg-[#1a1816] border-[#2d2923] text-[#f5f1ea]'
    : 'bg-[#fdfcf9] border-[#e2dcd0] text-[#1a1917]';
  const inputClass = isDark
    ? 'bg-[#141312] border-[#312d26] text-[#f5f1ea] placeholder:text-[#7a7366]'
    : 'bg-white border-[#d9d2c4] text-[#1a1917] placeholder:text-[#968e82]';

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await portalApi.redeemAgwCode(workspaceId, code.trim());
      setCode('');
      setSuccess(
        `Verified client status activated for ${workspaceName}.${
          res.assignedStaffName ? ` Assigned contact: ${res.assignedStaffName}.` : ''
        }`
      );
      await onVerified();
    } catch (err: any) {
      setError(err?.message || 'Could not redeem verification code.');
    } finally {
      setSubmitting(false);
    }
  };

  if (agwVerified && agwChannelActive) {
    return (
      <div className={`p-5 rounded-2xl border space-y-3 ${cardClass}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[#148b94]">
            <BadgeCheck className="w-5 h-5 shrink-0" />
            <span className="text-sm font-medium">Verified Armen GlobalWorks Client</span>
          </div>
          <AgwEmblem className="h-5 w-auto opacity-85" />
        </div>
        <p className="text-xs text-[#8a8479] leading-relaxed">
          This workspace has an active, optional direct channel with Armen GlobalWorks. Your team&rsquo;s separate private workspace data is not shared with other brands.
        </p>
        {availability && (
          <div className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
            isDark ? 'bg-[#141312] border-[#2e2a24]' : 'bg-[#f4f0e7] border-[#e2dcd0]'
          }`}>
            <Clock className="w-4 h-4 text-[#148b94] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-medium">{availability.headline}</div>
              <p className="text-[11px] text-[#8a8479] leading-relaxed">{availability.note}</p>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`p-5 rounded-2xl border space-y-4 ${cardClass}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[#148b94]">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span className="text-[11px] font-mono uppercase tracking-[0.16em]">
              Optional AGW Client Verification
            </span>
          </div>
          <h3 className="text-sm font-medium">
            Connect <span className="text-[#148b94]">{workspaceName}</span> to Armen GlobalWorks
          </h3>
          <p className="text-xs text-[#8a8479] leading-relaxed">
            General brand workspaces are completely separate from Armen GlobalWorks. Only enter a code below if our team issued you a one-time client verification code.
          </p>
        </div>
        <AgwEmblem className="h-5 w-auto opacity-80 shrink-0" />
      </div>

      <div className={`p-3 rounded-xl border text-[11px] leading-relaxed ${
        isDark ? 'bg-[#141312] border-[#2e2a24] text-[#a69f92]' : 'bg-[#f4f0e7] border-[#e2dcd0] text-[#5e584e]'
      }`}>
        <strong className={isDark ? 'text-[#f5f1ea]' : 'text-[#1a1917]'}>Different from a meeting code:</strong>{' '}
        Room meeting codes (like <span className="font-mono">Room-agw-1234</span>) only join video calls. AGW client verification uses a separate one-time code (<span className="font-mono">AGW-XXXX-XXXX-XXXX-XXXX</span>).
      </div>

      {error && (
        <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl border border-red-500/30 bg-red-500/10 text-red-500 text-xs">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl border border-[#148b94]/30 bg-[#148b94]/10 text-[#148b94] text-xs">
          <BadgeCheck className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{success}</span>
        </div>
      )}

      {canRedeem ? (
        <form onSubmit={handleRedeem} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <KeyRound className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#8a8479]" />
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="AGW-XXXX-XXXX-XXXX-XXXX"
              autoComplete="off"
              spellCheck={false}
              className={`w-full pl-9 pr-3 py-2.5 rounded-xl border text-xs font-mono outline-none focus:border-[#148b94] ${inputClass}`}
            />
          </div>
          <button
            type="submit"
            disabled={submitting || !code.trim()}
            className="px-4 py-2.5 rounded-xl bg-[#148b94] text-white text-xs font-medium hover:bg-[#10777f] transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            {submitting ? 'Verifying…' : 'Verify workspace'}
          </button>
        </form>
      ) : (
        <p className="text-xs text-[#8a8479]">
          Only a workspace owner or admin can redeem an AGW verification code for this workspace.
        </p>
      )}
    </div>
  );
};
