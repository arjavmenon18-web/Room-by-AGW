import React, { useMemo, useState } from 'react';
import {
  X,
  Send,
  FileText,
  FileCheck2,
  Video,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Save,
  Trash2,
} from 'lucide-react';
import type {
  BrandIdentity,
  InvoiceReference,
  MailAttachment,
  MailDraft,
  PolishTone,
} from '../../types/brandMail';
import {
  buildSignaturePreviewDocument,
  getBrandAddress,
} from '../../utils/brandSignature';
import { brandMailApi } from '../../services/brandMailApi';
import { getAuthHeaders } from '../../utils/authHeaders';

interface BrandMailComposerProps {
  identity: BrandIdentity;
  invoices: InvoiceReference[];
  initialDraft?: MailDraft | null;
  isDark: boolean;
  onClose: () => void;
  onSent: (notice: string, threadId: string) => void;
  onDraftSaved: (draft: MailDraft) => void;
  onDraftDeleted?: (draftId: string) => void;
}

export const BrandMailComposer: React.FC<BrandMailComposerProps> = ({
  identity,
  invoices,
  initialDraft,
  isDark,
  onClose,
  onSent,
  onDraftSaved,
  onDraftDeleted,
}) => {
  const [fromAlias, setFromAlias] = useState<'primary' | 'hello' | 'billing' | 'support'>(
    initialDraft?.fromAlias || 'hello'
  );
  const [to, setTo] = useState(initialDraft?.to || '');
  const [subject, setSubject] = useState(initialDraft?.subject || '');
  const [body, setBody] = useState(initialDraft?.body || '');
  const [attachments, setAttachments] = useState<MailAttachment[]>(initialDraft?.attachments || []);
  const [includeSignature, setIncludeSignature] = useState(initialDraft?.includeSignature ?? true);
  const [showSigPreview, setShowSigPreview] = useState(false);

  const [showInvoicePicker, setShowInvoicePicker] = useState(false);
  const [polishTone, setPolishTone] = useState<PolishTone>('warm');
  const [aiConsent, setAiConsent] = useState(false);
  const [polishing, setPolishing] = useState(false);
  const [sending, setSending] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sigDoc = useMemo(
    () => buildSignaturePreviewDocument(identity, fromAlias, 'desktop', isDark),
    [identity, fromAlias, isDark]
  );

  const attachInvoice = (inv: InvoiceReference) => {
    const id = `att-inv-${inv.id}`;
    if (attachments.some((a) => a.id === id)) {
      setShowInvoicePicker(false);
      return;
    }
    setAttachments((prev) => [
      ...prev,
      {
        id,
        kind: 'invoice',
        title: `${inv.number} · ${inv.title}`,
        subtitle: `${inv.clientName} · Due ${inv.dueDate}`,
        url: inv.url,
        amountFormatted: inv.amountFormatted,
        statusLabel: inv.status,
      },
    ]);
    if (!to && inv.clientName) {
      // leave recipient blank so user supplies real address
    }
    setShowInvoicePicker(false);
  };

  const attachPortalApproval = () => {
    const id = `att-portal-${Date.now()}`;
    setAttachments((prev) => [
      ...prev,
      {
        id,
        kind: 'portal_approval',
        title: 'Client Portal Approval Link',
        subtitle: `Review & sign off inside ${identity.brandName} workspace`,
        url: 'https://room.armenworks.com/portal',
        statusLabel: 'Awaiting sign-off',
      },
    ]);
  };

  const attachInstantRoom = async () => {
    setCreatingRoom(true);
    setError(null);
    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify({
          name: subject.trim() || `${identity.brandName} Call`,
          hostName: identity.senderName,
        }),
      });
      const data = await res.json().catch(() => ({}));
      const url =
        data?.room?.id
          ? `${window.location.origin}/join/${data.room.id}`
          : identity.videoRoomUrl || `https://${identity.domain}/join/${identity.handle}`;
      setAttachments((prev) => [
        ...prev,
        {
          id: `att-room-${Date.now()}`,
          kind: 'video_room',
          title: 'Instant Video Room Invite',
          subtitle: url,
          url,
          statusLabel: 'Ready',
        },
      ]);
    } catch {
      const fallbackUrl = identity.videoRoomUrl || `https://${identity.domain}/join/${identity.handle}`;
      setAttachments((prev) => [
        ...prev,
        {
          id: `att-room-${Date.now()}`,
          kind: 'video_room',
          title: 'Instant Video Room Invite',
          subtitle: fallbackUrl,
          url: fallbackUrl,
          statusLabel: 'Ready',
        },
      ]);
    } finally {
      setCreatingRoom(false);
    }
  };

  const removeAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  const handlePolish = async () => {
    if (!body.trim()) {
      setError('Write a rough note first so AI can polish it.');
      return;
    }
    if (!aiConsent) {
      setError('Please confirm sending this draft text to external AI processing before polishing.');
      return;
    }
    setPolishing(true);
    setError(null);
    try {
      const res = await brandMailApi.polishEmail({
        subject,
        draft: body,
        tone: polishTone,
        consentToExternalAi: true,
      });
      setSubject(res.subject);
      setBody(res.body);
    } catch (err: any) {
      setError(err?.message || 'Could not polish draft with AI.');
    } finally {
      setPolishing(false);
    }
  };

  const handleSaveDraft = async () => {
    setSavingDraft(true);
    setError(null);
    try {
      const res = await brandMailApi.saveDraft({
        id: initialDraft?.id,
        fromAlias,
        to,
        subject,
        body,
        attachments,
        includeSignature,
      });
      onDraftSaved(res.draft);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to save draft.');
    } finally {
      setSavingDraft(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError(null);
    try {
      const res = await brandMailApi.sendEmail({
        draftId: initialDraft?.id,
        fromAlias,
        to,
        subject,
        body,
        attachments,
        includeSignature,
      });
      onSent(res.delivery.notice, res.thread.id);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to send email.');
    } finally {
      setSending(false);
    }
  };

  const hairline = isDark ? 'border-[#292620]' : 'border-[#e3ddd0]';
  const surface = isDark ? 'bg-[#1a1816] text-[#f5f1ea]' : 'bg-[#fdfcf9] text-[#1a1917]';
  const surfaceMuted = isDark ? 'bg-[#141312]' : 'bg-[#f4f0e7]';
  const muted = isDark ? 'text-[#9e9688]' : 'text-[#666056]';
  const inputCls = isDark
    ? 'bg-transparent text-[#f5f1ea] placeholder:text-[#6e675b]'
    : 'bg-transparent text-[#1a1917] placeholder:text-[#9c9488]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Compose Brand Email"
    >
      <form
        onSubmit={handleSend}
        className={`w-full max-w-2xl max-h-[92vh] rounded-2xl border shadow-2xl flex flex-col overflow-hidden ${surface} ${hairline}`}
      >
        {/* Header */}
        <div className={`px-5 py-4 border-b flex items-center justify-between gap-4 ${hairline} ${surfaceMuted}`}>
          <div className="min-w-0">
            <h2 className="font-serif text-xl font-normal tracking-tight truncate">
              {initialDraft ? 'Edit draft' : 'New brand email'}
            </h2>
            <p className={`text-[11px] font-mono truncate ${muted}`}>
              Sending as {getBrandAddress(identity, fromAlias)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`p-2 rounded-lg transition-colors shrink-0 ${muted} hover:text-[#148b94]`}
            aria-label="Close composer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Fields */}
        <div className="flex-1 overflow-y-auto">
          <div className={`divide-y ${isDark ? 'divide-[#26231e]' : 'divide-[#ece6da]'}`}>
            <div className="px-5 py-2.5 flex items-center gap-3 text-sm">
              <span className={`w-16 text-xs shrink-0 ${muted}`}>From</span>
              <select
                value={fromAlias}
                onChange={(e) => setFromAlias(e.target.value as any)}
                className={`flex-1 min-w-0 py-1 font-mono text-xs outline-none cursor-pointer ${
                  isDark ? 'bg-[#1a1816] text-[#f5f1ea]' : 'bg-[#fdfcf9] text-[#1a1917]'
                }`}
              >
                <option value="primary">{getBrandAddress(identity, 'primary')} (Primary)</option>
                {identity.aliases
                  .filter((a) => a.enabled)
                  .map((a) => (
                    <option key={a.key} value={a.key}>
                      {getBrandAddress(identity, a.key)} ({a.label})
                    </option>
                  ))}
              </select>
            </div>

            <div className="px-5 py-2.5 flex items-center gap-3 text-sm">
              <span className={`w-16 text-xs shrink-0 ${muted}`}>To</span>
              <input
                type="email"
                required
                value={to}
                onChange={(e) => setTo(e.target.value)}
                placeholder="client@company.com"
                className={`flex-1 min-w-0 py-1 text-sm outline-none ${inputCls}`}
              />
            </div>

            <div className="px-5 py-2.5 flex items-center gap-3 text-sm">
              <span className={`w-16 text-xs shrink-0 ${muted}`}>Subject</span>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Subject line"
                className={`flex-1 min-w-0 py-1 text-sm font-medium outline-none ${inputCls}`}
              />
            </div>
          </div>

          <div className={`border-t px-5 py-4 space-y-4 ${hairline}`}>
            <textarea
              required
              rows={8}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Write your message — or jot a rough draft and click Polish with AI..."
              className={`w-full text-sm leading-relaxed outline-none resize-y ${inputCls}`}
            />

            {/* Attached Items */}
            {attachments.length > 0 && (
              <div className="space-y-2">
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className={`px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-3 ${surfaceMuted} ${hairline}`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {att.kind === 'invoice' ? (
                        <FileText className="w-4 h-4 text-[#148b94] shrink-0" />
                      ) : att.kind === 'portal_approval' ? (
                        <FileCheck2 className="w-4 h-4 text-[#148b94] shrink-0" />
                      ) : (
                        <Video className="w-4 h-4 text-[#148b94] shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-medium truncate">{att.title}</div>
                        <div className={`text-[11px] truncate ${muted}`}>
                          {att.subtitle}
                          {att.amountFormatted ? ` · ${att.amountFormatted}` : ''}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeAttachment(att.id)}
                      className={`p-1 rounded-lg ${muted} hover:text-red-500 shrink-0`}
                      aria-label="Remove attachment"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Quick Attach + Polish with AI Bar */}
            <div className={`pt-3 border-t flex flex-wrap items-center justify-between gap-2 ${hairline}`}>
              <div className="flex flex-wrap items-center gap-1.5 relative">
                <button
                  type="button"
                  onClick={() => setShowInvoicePicker((p) => !p)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${surfaceMuted} ${hairline} hover:border-[#148b94]`}
                >
                  <FileText className="w-3.5 h-3.5 text-[#148b94]" />
                  <span>Invoice</span>
                </button>
                <button
                  type="button"
                  onClick={attachPortalApproval}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${surfaceMuted} ${hairline} hover:border-[#148b94]`}
                >
                  <FileCheck2 className="w-3.5 h-3.5 text-[#148b94]" />
                  <span>Portal approval</span>
                </button>
                <button
                  type="button"
                  onClick={attachInstantRoom}
                  disabled={creatingRoom}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${surfaceMuted} ${hairline} hover:border-[#148b94] disabled:opacity-60`}
                >
                  <Video className="w-3.5 h-3.5 text-[#148b94]" />
                  <span>{creatingRoom ? 'Creating...' : 'Video room'}</span>
                </button>

                {showInvoicePicker && (
                  <div
                    className={`absolute left-0 bottom-full mb-2 w-72 rounded-xl border shadow-xl z-20 overflow-hidden ${surface} ${hairline}`}
                  >
                    <div className={`px-3 py-2 border-b text-[11px] font-medium ${hairline} ${surfaceMuted} ${muted}`}>
                      Insert from ROOM Invoice Generator
                    </div>
                    <div className={`divide-y max-h-48 overflow-y-auto ${isDark ? 'divide-[#26231e]' : 'divide-[#ece6da]'}`}>
                      {invoices.map((inv) => (
                        <button
                          key={inv.id}
                          type="button"
                          onClick={() => attachInvoice(inv)}
                          className={`w-full text-left px-3 py-2.5 transition-colors ${
                            isDark ? 'hover:bg-[#23201b]' : 'hover:bg-[#f4f0e7]'
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs font-medium">
                            <span className="font-mono">{inv.number}</span>
                            <span className="font-mono tabular-nums text-[#148b94]">
                              {inv.amountFormatted}
                            </span>
                          </div>
                          <div className={`text-[11px] truncate ${muted}`}>
                            {inv.clientName} · {inv.status}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <label className={`inline-flex items-center gap-1.5 text-[11px] cursor-pointer pr-1 ${muted}`}>
                  <input
                    type="checkbox"
                    checked={aiConsent}
                    onChange={(e) => setAiConsent(e.target.checked)}
                    className="accent-[#1A7A7E]"
                  />
                  <span>Allow external AI processing</span>
                </label>
                <select
                  value={polishTone}
                  onChange={(e) => setPolishTone(e.target.value as PolishTone)}
                  aria-label="AI tone"
                  className={`px-2 py-1.5 rounded-lg border text-[11px] outline-none ${surfaceMuted} ${hairline} ${muted}`}
                >
                  <option value="warm">Warm</option>
                  <option value="executive">Executive</option>
                  <option value="concise">Concise</option>
                </select>
                <button
                  type="button"
                  onClick={handlePolish}
                  disabled={polishing || !aiConsent}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    isDark
                      ? 'bg-[#148b94]/15 border-[#148b94]/40 text-[#66d5dd] hover:bg-[#148b94]/25'
                      : 'bg-[#148b94]/10 border-[#148b94]/35 text-[#0f7279] hover:bg-[#148b94]/15'
                  } disabled:opacity-60`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{polishing ? 'Polishing...' : 'Polish with AI'}</span>
                </button>
              </div>
            </div>

            {error && (
              <p className="text-xs text-red-500 bg-red-500/10 border border-red-500/20 rounded-xl px-3.5 py-2.5">
                {error}
              </p>
            )}

            {/* Auto-Appended Signature Toggle + Sandboxed Preview */}
            <div className={`rounded-xl border overflow-hidden ${hairline} ${surfaceMuted}`}>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeSignature}
                    onChange={(e) => setIncludeSignature(e.target.checked)}
                    className="accent-[#148b94]"
                  />
                  <span>Append ROOM Brand Signature automatically</span>
                </label>
                {includeSignature && (
                  <button
                    type="button"
                    onClick={() => setShowSigPreview((p) => !p)}
                    className={`inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap shrink-0 ${muted} hover:text-[#148b94]`}
                  >
                    <span>{showSigPreview ? 'Hide preview' : 'Preview'}</span>
                    {showSigPreview ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
              </div>
              {includeSignature && showSigPreview && (
                <div className={`border-t ${hairline}`}>
                  <iframe
                    title="Outgoing email signature preview"
                    sandbox=""
                    srcDoc={sigDoc}
                    className="w-full h-[210px] border-0 bg-white dark:bg-[#181715]"
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className={`px-5 py-3.5 border-t flex items-center justify-between gap-3 ${hairline} ${surfaceMuted}`}>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSaveDraft}
              disabled={savingDraft}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${hairline} ${muted} hover:text-[#148b94]`}
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingDraft ? 'Saving...' : 'Save draft'}</span>
            </button>
            {initialDraft && onDraftDeleted && (
              <button
                type="button"
                onClick={async () => {
                  await brandMailApi.deleteDraft(initialDraft.id);
                  onDraftDeleted(initialDraft.id);
                  onClose();
                }}
                className={`p-2 rounded-xl ${muted} hover:text-red-500 transition-colors`}
                aria-label="Delete draft"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={sending}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#148b94] hover:bg-[#107880] disabled:opacity-60 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{sending ? 'Sending...' : 'Send email'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
