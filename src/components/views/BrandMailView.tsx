import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Inbox,
  Send,
  FileCheck2,
  FileText,
  PenSquare,
  Search,
  Sparkles,
  Video,
  StickyNote,
  Palette,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { useMeeting } from '../../context/MeetingContext';
import { brandMailApi } from '../../services/brandMailApi';
import { getBrandAddress, sanitizeExternalUrl } from '../../utils/brandSignature';
import { BrandIdentityPanel } from '../brand-mail/BrandIdentityPanel';
import { BrandMailComposer } from '../brand-mail/BrandMailComposer';
import { DnsVerificationPanel } from '../brand-mail/DnsVerificationPanel';
import type {
  BrandIdentity,
  BrandMailStateResponse,
  InvoiceReference,
  MailAliasKey,
  MailAttachment,
  MailDraft,
  MailFolder,
  MailThread,
  PolishTone,
} from '../../types/brandMail';

function formatShortTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export const BrandMailView: React.FC = () => {
  const { atmosphere, joinRoomById } = useMeeting();
  const isDark = atmosphere === 'obsidian';

  const [mode, setMode] = useState<'inbox' | 'identity' | 'dns'>('inbox');
  const [data, setData] = useState<BrandMailStateResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [folder, setFolder] = useState<MailFolder>('inbox');
  const [aliasFilter, setAliasFilter] = useState<MailAliasKey>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [mobileShowDetail, setMobileShowDetail] = useState(false);

  const [composerOpen, setComposerOpen] = useState(false);
  const [editingDraft, setEditingDraft] = useState<MailDraft | null>(null);
  const [savingIdentity, setSavingIdentity] = useState(false);

  // Reply box state
  const [replyText, setReplyText] = useState('');
  const [replyAlias, setReplyAlias] = useState<'primary' | 'hello' | 'billing' | 'support'>('hello');
  const [replyAttachments, setReplyAttachments] = useState<MailAttachment[]>([]);
  const [replyIncludeSig, setReplyIncludeSig] = useState(true);
  const [replyTone, setReplyTone] = useState<PolishTone>('warm');
  const [polishingReply, setPolishingReply] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);
  const [showReplyInvoices, setShowReplyInvoices] = useState(false);

  // Internal team note state
  const [noteText, setNoteText] = useState('');
  const [noteTag, setNoteTag] = useState<'Follow-up' | 'Billing' | 'Client Context' | 'Approval'>(
    'Client Context'
  );
  const [addingNote, setAddingNote] = useState(false);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4500);
  };

  const loadState = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await brandMailApi.getState();
      setData(res);
      setSelectedThreadId((prev) =>
        prev && res.threads.some((t) => t.id === prev) ? prev : res.threads[0]?.id || null
      );
      setReplyAlias(res.threads[0]?.alias || 'hello');
    } catch (err: any) {
      setError(err?.message || 'Could not load Brand Mail.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const identity = data?.identity;
  const threads = data?.threads || [];
  const drafts = data?.drafts || [];
  const invoices = data?.invoices || [];

  const counts = useMemo(() => {
    return {
      inboxUnread: threads.filter((t) => t.folder === 'inbox' && t.unread).length,
      sent: threads.filter((t) => t.folder === 'sent').length,
      approvals: threads.filter((t) => t.folder === 'approvals' || t.needsApproval).length,
      drafts: drafts.length,
    };
  }, [threads, drafts]);

  const filteredThreads = useMemo(() => {
    if (folder === 'drafts') return [];
    const q = searchQuery.trim().toLowerCase();
    return threads.filter((t) => {
      if (folder === 'approvals') {
        if (t.folder !== 'approvals' && !t.needsApproval) return false;
      } else if (t.folder !== folder) {
        return false;
      }
      if (aliasFilter !== 'all' && t.alias !== aliasFilter) return false;
      if (!q) return true;
      return (
        t.subject.toLowerCase().includes(q) ||
        t.participantName.toLowerCase().includes(q) ||
        t.participantEmail.toLowerCase().includes(q) ||
        t.preview.toLowerCase().includes(q) ||
        (t.participantCompany || '').toLowerCase().includes(q)
      );
    });
  }, [threads, folder, aliasFilter, searchQuery]);

  const filteredDrafts = useMemo(() => {
    if (folder !== 'drafts') return [];
    const q = searchQuery.trim().toLowerCase();
    return drafts.filter((d) => {
      if (aliasFilter !== 'all' && d.fromAlias !== aliasFilter) return false;
      if (!q) return true;
      return (
        d.subject.toLowerCase().includes(q) ||
        d.to.toLowerCase().includes(q) ||
        d.body.toLowerCase().includes(q)
      );
    });
  }, [drafts, folder, aliasFilter, searchQuery]);

  const selectedThread: MailThread | null = useMemo(() => {
    if (folder === 'drafts') return null;
    const found = filteredThreads.find((t) => t.id === selectedThreadId);
    return found || filteredThreads[0] || null;
  }, [folder, filteredThreads, selectedThreadId]);

  const handleSelectThread = async (thread: MailThread) => {
    setSelectedThreadId(thread.id);
    setReplyAlias(thread.alias);
    setReplyAttachments([]);
    setReplyText('');
    setMobileShowDetail(true);

    if (thread.unread) {
      setData((prev) =>
        prev
          ? {
              ...prev,
              threads: prev.threads.map((t) => (t.id === thread.id ? { ...t, unread: false } : t)),
            }
          : prev
      );
      try {
        await brandMailApi.markRead(thread.id, false);
      } catch {
        // non-blocking
      }
    }
  };

  const handleSaveIdentity = async (next: Partial<BrandIdentity>) => {
    setSavingIdentity(true);
    setError(null);
    try {
      const res = await brandMailApi.saveIdentity(next);
      setData((prev) => (prev ? { ...prev, identity: res.identity } : prev));
      flashNotice(`Saved brand identity for ${getBrandAddress(res.identity, 'primary')}.`);
    } catch (err: any) {
      const msg = err?.message || 'Unable to save brand identity.';
      setError(/auth|sign in|401|token/i.test(msg) ? 'Please sign in with Google before saving Brand Mail changes.' : msg);
    } finally {
      setSavingIdentity(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedThread || !replyText.trim()) return;
    setSendingReply(true);
    setError(null);
    try {
      const res = await brandMailApi.sendEmail({
        threadId: selectedThread.id,
        fromAlias: replyAlias,
        to: selectedThread.participantEmail,
        subject: selectedThread.subject.startsWith('Re:')
          ? selectedThread.subject
          : `Re: ${selectedThread.subject}`,
        body: replyText,
        includeSignature: replyIncludeSig,
        attachments: replyAttachments,
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              threads: prev.threads.map((t) => (t.id === res.thread.id ? res.thread : t)),
            }
          : prev
      );
      setReplyText('');
      setReplyAttachments([]);
      flashNotice(res.delivery.notice);
    } catch (err: any) {
      const msg = err?.message || 'Failed to send reply.';
      setError(/auth|sign in|401|token/i.test(msg) ? 'Please sign in with Google to send replies.' : msg);
    } finally {
      setSendingReply(false);
    }
  };

  const handlePolishReply = async () => {
    if (!selectedThread || !replyText.trim()) {
      setError('Type a quick reply note first so AI can polish it.');
      return;
    }
    setPolishingReply(true);
    setError(null);
    try {
      const lastMsg = selectedThread.messages[selectedThread.messages.length - 1];
      const res = await brandMailApi.polishEmail({
        subject: selectedThread.subject,
        draft: replyText,
        tone: replyTone,
        context: lastMsg ? `${lastMsg.fromName}: ${lastMsg.body.slice(0, 600)}` : undefined,
        consentToExternalAi: true,
      });
      setReplyText(res.body);
    } catch (err: any) {
      setError(err?.message || 'Unable to polish reply with AI.');
    } finally {
      setPolishingReply(false);
    }
  };

  const handleAddInternalNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedThread || !noteText.trim()) return;
    setAddingNote(true);
    setError(null);
    try {
      const res = await brandMailApi.addInternalNote(selectedThread.id, {
        body: noteText,
        tag: noteTag,
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              threads: prev.threads.map((t) => (t.id === res.thread.id ? res.thread : t)),
            }
          : prev
      );
      setNoteText('');
      flashNotice('Internal team note added.');
    } catch (err: any) {
      setError(err?.message || 'Failed to save internal note.');
    } finally {
      setAddingNote(false);
    }
  };

  const attachReplyInvoice = (inv: InvoiceReference) => {
    const id = `att-inv-${inv.id}`;
    if (!replyAttachments.some((a) => a.id === id)) {
      setReplyAttachments((prev) => [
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
    }
    setShowReplyInvoices(false);
  };

  const getJoinRoomCode = (att: MailAttachment): string | null => {
    if (att.kind !== 'video_room') return null;
    const joinMatch = att.url.match(/\/join\/([A-Za-z0-9-_]+)/i);
    return joinMatch?.[1] || null;
  };

  const hairline = isDark ? 'border-[#27231e]' : 'border-[#e3ddd0]';
  const surface = isDark ? 'bg-[#1a1816]' : 'bg-[#fdfcf9]';
  const surfaceMuted = isDark ? 'bg-[#141312]' : 'bg-[#f4f0e7]';
  const heading = isDark ? 'text-[#f5f1ea]' : 'text-[#1a1917]';
  const muted = isDark ? 'text-[#9e9688]' : 'text-[#666056]';
  const subtle = isDark ? 'text-[#7f776a]' : 'text-[#847c6f]';

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-5 sm:px-8 py-10 space-y-5">
        <div className={`h-10 w-64 rounded-xl animate-pulse ${surfaceMuted}`} />
        <div className={`h-[520px] rounded-2xl border animate-pulse ${hairline} ${surface}`} />
      </div>
    );
  }

  if (!data || !identity) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-16 text-center space-y-4">
        <p className={`text-sm ${muted}`}>{error || 'Brand Mail could not be initialized.'}</p>
        <button
          type="button"
          onClick={loadState}
          className="px-4 py-2 rounded-xl bg-[#148b94] text-white text-sm font-medium"
        >
          Retry
        </button>
      </div>
    );
  }

  const primaryAddress = getBrandAddress(identity, 'primary');

  return (
    <div
      className={`min-h-[calc(100vh-65px)] room-surface-depth transition-colors ${
        isDark ? 'text-[#eae5dc]' : 'text-[#1a1917]'
      }`}
    >
      <main className="max-w-7xl mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-5">
        {/* Top Module Header */}
        <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className={`font-serif text-3xl sm:text-4xl font-normal tracking-tight ${heading}`}>
                Brand Mail &amp; Identity
              </h1>
              <span className={`text-xs font-mono ${subtle}`}>
                {primaryAddress}
              </span>
              <span className="neo-pill-badge">
                {data.providerStatus.configured ? 'Beta · Outbound API' : 'Configuration Required'}
              </span>
            </div>
            <p className={`text-xs ${muted}`}>
              {data.providerStatus.configured
                ? `Outbound API (${data.providerStatus.activeProvider}) is configured. Note: outbound API sending is separate from hosted IMAP/mailbox storage.`
                : 'Custom-domain email hosting is not yet active. Add RESEND_API_KEY or POSTMARK_SERVER_TOKEN to enable outbound sending, or run DNS diagnostics below.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className={`inline-flex items-center p-1 rounded-full border-[1.5px] ${isDark ? 'border-[#3D6B6D] bg-[#181E1E]' : 'border-[#10383A] bg-[#FCFBF7] shadow-[0_2px_0_#10383A]'}`}>
              <button
                type="button"
                onClick={() => setMode('inbox')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === 'inbox'
                    ? isDark
                      ? 'bg-[#1A3132] text-[#E6F2F2]'
                      : 'bg-[#E6F2F2] text-[#10383A] border border-[#10383A]'
                    : muted
                }`}
              >
                <Inbox className="w-3.5 h-3.5" />
                <span>Unified Inbox</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('identity')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === 'identity'
                    ? isDark
                      ? 'bg-[#1A3132] text-[#E6F2F2]'
                      : 'bg-[#E6F2F2] text-[#10383A] border border-[#10383A]'
                    : muted
                }`}
              >
                <Palette className="w-3.5 h-3.5" />
                <span>Brand Kit &amp; Signature</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('dns')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === 'dns'
                    ? isDark
                      ? 'bg-[#1A3132] text-[#E6F2F2]'
                      : 'bg-[#E6F2F2] text-[#10383A] border border-[#10383A]'
                    : muted
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>DNS &amp; Delivery</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setEditingDraft(null);
                setComposerOpen(true);
              }}
              className="neo-btn-primary px-4 py-2 text-xs sm:text-sm"
            >
              <PenSquare className="w-3.5 h-3.5" />
              <span>Compose</span>
            </button>
          </div>
        </header>

        {/* Feedback banners */}
        {notice && (
          <div
            className={`px-4 py-2.5 rounded-xl border text-xs flex items-center gap-2 ${
              isDark
                ? 'bg-[#148b94]/15 border-[#148b94]/35 text-[#88e2e8]'
                : 'bg-[#148b94]/10 border-[#148b94]/30 text-[#0f7279]'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div className="px-4 py-2.5 rounded-xl border border-red-500/25 bg-red-500/10 text-red-500 text-xs flex items-center justify-between gap-3">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className="underline text-[11px]">
              Dismiss
            </button>
          </div>
        )}

        {mode === 'identity' ? (
          <BrandIdentityPanel
            identity={identity}
            isDark={isDark}
            onSave={handleSaveIdentity}
            saving={savingIdentity}
          />
        ) : mode === 'dns' ? (
          <DnsVerificationPanel
            initialDomain={identity.customDomain}
            initialSelector={identity.dkimSelector}
            challenge={data.domainChallenge || null}
            providerStatus={data.providerStatus}
            events={data.recentEvents || []}
            suppressionCount={data.suppressionCount || 0}
            isDark={isDark}
            onChallengeIssued={(challenge) =>
              setData((prev) => (prev ? { ...prev, domainChallenge: challenge } : prev))
            }
            onCheckComplete={(result) =>
              setData((prev) =>
                prev && prev.domainChallenge
                  ? { ...prev, domainChallenge: { ...prev.domainChallenge, lastCheck: result } }
                  : prev
              )
            }
            onError={(msg) => setError(msg)}
            onNotice={(msg) => flashNotice(msg)}
          />
        ) : (
          /* Unified Zoho-Style 3-Pane Inbox Workspace */
          <div
            className="neo-card overflow-hidden grid grid-cols-1 md:grid-cols-[228px_310px_1fr] min-h-[620px]"
          >
            {/* Left Sidebar: Folders + Team Alias Switcher */}
            <aside
              className={`border-b md:border-b-0 md:border-r p-4 flex flex-col justify-between gap-6 ${hairline} ${surfaceMuted}`}
            >
              <div className="space-y-6">
                <div className="space-y-1">
                  <p className={`px-2.5 pb-1 text-[11px] font-medium ${subtle}`}>Folders</p>
                  {(
                    [
                      { key: 'inbox', label: 'Inbox', icon: Inbox, count: counts.inboxUnread },
                      { key: 'sent', label: 'Sent', icon: Send, count: counts.sent },
                      {
                        key: 'approvals',
                        label: 'Client Approvals',
                        icon: FileCheck2,
                        count: counts.approvals,
                      },
                      { key: 'drafts', label: 'Drafts', icon: FileText, count: counts.drafts },
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon;
                    const active = folder === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => {
                          setFolder(item.key);
                          setMobileShowDetail(false);
                        }}
                        className={`w-full px-2.5 py-2 rounded-xl text-xs font-medium flex items-center justify-between transition-colors ${
                          active
                            ? isDark
                              ? 'bg-[#26221c] text-[#f5f1ea]'
                              : 'bg-white text-[#1a1917] shadow-xs'
                            : `${muted} hover:text-[#148b94]`
                        }`}
                      >
                        <span className="flex items-center gap-2.5 truncate">
                          <Icon
                            className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#148b94]' : ''}`}
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.count > 0 && (
                          <span
                            className={`font-mono text-[11px] tabular-nums ${
                              item.key === 'inbox' && item.count > 0 ? 'text-[#148b94]' : subtle
                            }`}
                          >
                            {item.count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Team Alias Switcher */}
                <div className={`pt-4 border-t space-y-1 ${hairline}`}>
                  <p className={`px-2.5 pb-1 text-[11px] font-medium ${subtle}`}>Team aliases</p>
                  <button
                    type="button"
                    onClick={() => setAliasFilter('all')}
                    className={`w-full px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between transition-colors ${
                      aliasFilter === 'all'
                        ? isDark
                          ? 'bg-[#26221c] text-[#f5f1ea]'
                          : 'bg-white text-[#1a1917]'
                        : `${muted} hover:text-[#148b94]`
                    }`}
                  >
                    <span>All addresses</span>
                  </button>
                  {identity.aliases
                    .filter((a) => a.enabled)
                    .map((a) => (
                      <button
                        key={a.key}
                        type="button"
                        onClick={() => setAliasFilter(a.key)}
                        className={`w-full px-2.5 py-1.5 rounded-lg text-xs font-mono flex items-center justify-between transition-colors ${
                          aliasFilter === a.key
                            ? 'bg-[#148b94]/12 text-[#148b94]'
                            : `${muted} hover:text-[#148b94]`
                        }`}
                      >
                        <span>{a.localPart}@</span>
                      </button>
                    ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setMode('identity')}
                className={`text-left p-3 rounded-xl border transition-colors ${hairline} ${surface} hover:border-[#148b94]/60`}
              >
                <div className={`text-[11px] ${subtle}`}>Preview identity · Planned</div>
                <div className={`text-xs font-medium truncate mt-0.5 ${heading}`}>
                  {identity.brandName}
                </div>
                <div className={`text-[11px] font-mono truncate mt-0.5 ${muted}`}>
                  {primaryAddress}
                </div>
              </button>
            </aside>

            {/* Middle Column: Thread or Draft List */}
            <section
              className={`border-b md:border-b-0 md:border-r flex flex-col ${hairline} ${
                mobileShowDetail ? 'hidden md:flex' : 'flex'
              }`}
            >
              <div className={`p-3 border-b ${hairline}`}>
                <div className={`flex items-center gap-2 px-3 py-2 rounded-xl border ${hairline} ${surfaceMuted}`}>
                  <Search className={`w-3.5 h-3.5 shrink-0 ${subtle}`} />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search threads..."
                    className={`w-full bg-transparent text-xs outline-none ${heading} placeholder:text-[#8a8275]`}
                  />
                </div>
              </div>

              <div className={`flex-1 overflow-y-auto divide-y ${isDark ? 'divide-[#24211c]' : 'divide-[#ece6da]'}`}>
                {folder === 'drafts' ? (
                  filteredDrafts.length === 0 ? (
                    <div className={`p-8 text-center text-xs ${subtle}`}>
                      No drafts saved yet.
                    </div>
                  ) : (
                    filteredDrafts.map((drf) => (
                      <button
                        key={drf.id}
                        type="button"
                        onClick={() => {
                          setEditingDraft(drf);
                          setComposerOpen(true);
                        }}
                        className={`w-full text-left p-4 space-y-1 transition-colors ${
                          isDark ? 'hover:bg-[#22201b]' : 'hover:bg-[#f4f0e7]/70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium truncate">
                            {drf.to || 'No recipient yet'}
                          </span>
                          <span className={`font-mono text-[11px] tabular-nums shrink-0 ${subtle}`}>
                            {formatShortTime(drf.updatedAt)}
                          </span>
                        </div>
                        <div className={`text-xs font-medium truncate ${heading}`}>
                          {drf.subject || '(No subject)'}
                        </div>
                        <div className={`text-[11px] line-clamp-2 ${muted}`}>{drf.body}</div>
                      </button>
                    ))
                  )
                ) : filteredThreads.length === 0 ? (
                  <div className={`p-8 text-center text-xs space-y-2 ${subtle}`}>
                    <Mail className="w-5 h-5 mx-auto opacity-50" />
                    <p>No conversations match this filter.</p>
                  </div>
                ) : (
                  filteredThreads.map((t) => {
                    const active = selectedThread?.id === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => handleSelectThread(t)}
                        className={`w-full text-left p-4 space-y-1.5 transition-colors ${
                          active
                            ? isDark
                              ? 'bg-[#23201b]'
                              : 'bg-[#f4f0e7]'
                            : isDark
                            ? 'hover:bg-[#1f1d19]'
                            : 'hover:bg-[#f7f4ee]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {t.unread && (
                              <span
                                className="w-2 h-2 rounded-full bg-[#148b94] shrink-0"
                                aria-label="Unread"
                              />
                            )}
                            <span
                              className={`text-xs truncate ${
                                t.unread ? `font-semibold ${heading}` : `font-medium ${muted}`
                              }`}
                            >
                              {t.participantName}
                            </span>
                          </div>
                          <span className={`font-mono text-[11px] tabular-nums shrink-0 ${subtle}`}>
                            {formatShortTime(t.updatedAt)}
                          </span>
                        </div>

                        <div
                          className={`text-xs truncate ${
                            t.unread ? `font-semibold ${heading}` : heading
                          }`}
                        >
                          {t.subject}
                        </div>

                        <p className={`text-[11px] leading-relaxed line-clamp-2 ${muted}`}>
                          {t.preview}
                        </p>

                        <div className={`flex items-center gap-2 text-[10px] pt-0.5 ${subtle}`}>
                          <span className="font-mono">
                            {t.alias === 'primary' ? 'primary' : `${t.alias}@`}
                          </span>
                          {t.internalNotes.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                {t.internalNotes.length} note{t.internalNotes.length > 1 ? 's' : ''}
                              </span>
                            </>
                          )}
                          {t.needsApproval && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#148b94]">Approval</span>
                            </>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </section>

            {/* Right Column: Thread Detail + Internal Notes + Inline Reply */}
            <section
              className={`flex flex-col min-w-0 ${!mobileShowDetail ? 'hidden md:flex' : 'flex'}`}
            >
              {!selectedThread ? (
                <div className={`flex-1 flex flex-col items-center justify-center p-10 text-center space-y-2 ${subtle}`}>
                  <Inbox className="w-6 h-6 opacity-40" />
                  <p className="text-sm">
                    {folder === 'drafts'
                      ? 'Select a draft on the left to continue editing, or start a new email.'
                      : 'Select a conversation to read messages and reply.'}
                  </p>
                </div>
              ) : (
                <>
                  {/* Thread Header */}
                  <div className={`px-5 py-4 border-b flex items-start justify-between gap-4 ${hairline}`}>
                    <div className="space-y-1 min-w-0">
                      <button
                        type="button"
                        onClick={() => setMobileShowDetail(false)}
                        className={`md:hidden inline-flex items-center gap-1 text-xs mb-1 ${muted}`}
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Back</span>
                      </button>
                      <h2 className={`font-serif text-2xl font-normal tracking-tight ${heading}`}>
                        {selectedThread.subject}
                      </h2>
                      <div className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-xs ${muted}`}>
                        <span className={heading}>{selectedThread.participantName}</span>
                        <span>&lt;{selectedThread.participantEmail}&gt;</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[11px]">
                          via {getBrandAddress(identity, selectedThread.alias)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Scrollable Messages & Internal Notes */}
                  <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
                    {selectedThread.messages.map((msg) => (
                      <article
                        key={msg.id}
                        className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${
                          msg.direction === 'outbound'
                            ? isDark
                              ? 'bg-[#1f2424] border-[#148b94]/25'
                              : 'bg-[#f4f8f8] border-[#148b94]/20'
                            : `${surfaceMuted} ${hairline}`
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className={`font-semibold truncate ${heading}`}>
                              {msg.fromName}
                            </span>
                            <span className={`font-mono text-[11px] truncate ${subtle}`}>
                              {msg.fromAddress}
                            </span>
                          </div>
                          <span className={`font-mono text-[11px] tabular-nums shrink-0 ${subtle}`}>
                            {formatShortTime(msg.createdAt)}
                          </span>
                        </div>

                        <p className={`text-sm leading-relaxed whitespace-pre-wrap ${isDark ? 'text-[#e6e0d5]' : 'text-[#282520]'}`}>
                          {msg.body}
                        </p>

                        {msg.attachments && msg.attachments.length > 0 && (
                          <div className="pt-2 space-y-2">
                            {msg.attachments.map((att) => {
                              const roomCode = getJoinRoomCode(att);
                              const safeUrl = sanitizeExternalUrl(att.url) || '#';
                              const inner = (
                                <>
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    {att.kind === 'invoice' ? (
                                      <FileText className="w-4 h-4 text-[#148b94] shrink-0" />
                                    ) : att.kind === 'portal_approval' ? (
                                      <FileCheck2 className="w-4 h-4 text-[#148b94] shrink-0" />
                                    ) : (
                                      <Video className="w-4 h-4 text-[#148b94] shrink-0" />
                                    )}
                                    <div className="min-w-0">
                                      <div className={`text-xs font-medium truncate ${heading}`}>
                                        {att.title}
                                      </div>
                                      <div className={`text-[11px] truncate ${muted}`}>
                                        {att.subtitle}
                                        {att.amountFormatted ? ` · ${att.amountFormatted}` : ''}
                                      </div>
                                    </div>
                                  </div>
                                  <ExternalLink className={`w-3.5 h-3.5 shrink-0 ${subtle}`} />
                                </>
                              );
                              const attClass = `w-full text-left px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-3 transition-colors ${surface} ${hairline} hover:border-[#148b94]`;
                              return roomCode ? (
                                <button
                                  key={att.id}
                                  type="button"
                                  onClick={() => joinRoomById(roomCode)}
                                  className={attClass}
                                >
                                  {inner}
                                </button>
                              ) : (
                                <a
                                  key={att.id}
                                  href={safeUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className={attClass}
                                >
                                  {inner}
                                </a>
                              );
                            })}
                          </div>
                        )}

                        {msg.direction === 'outbound' && msg.includeSignature && (
                          <div className={`pt-2 border-t text-[11px] ${hairline} ${subtle}`}>
                            ROOM Brand Signature appended ({identity.brandName} ·{' '}
                            {msg.fromAddress})
                          </div>
                        )}
                      </article>
                    ))}

                    {/* Internal Team Notes (Never sent to client) */}
                    <div className={`pt-4 border-t space-y-3 ${hairline}`}>
                      <div className="flex items-center justify-between">
                        <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${heading}`}>
                          <StickyNote className="w-3.5 h-3.5 text-[#148b94]" />
                          <span>Internal team notes</span>
                        </span>
                        <span className={`text-[11px] ${subtle}`}>
                          Visible to your team only — never emailed
                        </span>
                      </div>

                      {selectedThread.internalNotes.map((note) => (
                        <div
                          key={note.id}
                          className={`rounded-xl border px-3.5 py-2.5 text-xs space-y-1 ${
                            isDark
                              ? 'bg-[#211d16] border-[#3d3424] text-[#e5dccb]'
                              : 'bg-[#fbf7ee] border-[#e6dcc6] text-[#3c3529]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-medium">
                              {note.authorName} · <span className="text-[#148b94]">{note.tag}</span>
                            </span>
                            <span className={`font-mono tabular-nums ${subtle}`}>
                              {formatShortTime(note.createdAt)}
                            </span>
                          </div>
                          <p className="leading-relaxed">{note.body}</p>
                        </div>
                      ))}

                      <form onSubmit={handleAddInternalNote} className="flex flex-col sm:flex-row gap-2">
                        <select
                          value={noteTag}
                          onChange={(e) => setNoteTag(e.target.value as any)}
                          className={`px-2.5 py-2 rounded-xl border text-xs outline-none shrink-0 ${surfaceMuted} ${hairline} ${heading}`}
                        >
                          <option value="Client Context">Client Context</option>
                          <option value="Follow-up">Follow-up</option>
                          <option value="Billing">Billing</option>
                          <option value="Approval">Approval</option>
                        </select>
                        <input
                          type="text"
                          value={noteText}
                          onChange={(e) => setNoteText(e.target.value)}
                          placeholder="Add an internal note for your team..."
                          className={`flex-1 min-w-0 px-3 py-2 rounded-xl border text-xs outline-none ${surfaceMuted} ${hairline} ${heading} placeholder:text-[#8a8275]`}
                        />
                        <button
                          type="submit"
                          disabled={addingNote || !noteText.trim()}
                          className={`px-3.5 py-2 rounded-xl border text-xs font-medium whitespace-nowrap shrink-0 transition-colors disabled:opacity-50 ${hairline} ${surface} ${heading} hover:border-[#148b94]`}
                        >
                          Add note
                        </button>
                      </form>
                    </div>
                  </div>

                  {/* Inline Reply Composer */}
                  <form onSubmit={handleSendReply} className={`border-t p-4 space-y-3 ${hairline} ${surfaceMuted}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-2">
                        <span className={subtle}>Reply from</span>
                        <select
                          value={replyAlias}
                          onChange={(e) => setReplyAlias(e.target.value as any)}
                          className={`px-2 py-1 rounded-lg border font-mono text-[11px] outline-none ${surface} ${hairline} ${heading}`}
                        >
                          <option value="primary">{getBrandAddress(identity, 'primary')}</option>
                          {identity.aliases
                            .filter((a) => a.enabled)
                            .map((a) => (
                              <option key={a.key} value={a.key}>
                                {getBrandAddress(identity, a.key)}
                              </option>
                            ))}
                        </select>
                      </div>

                      <label className={`inline-flex items-center gap-1.5 cursor-pointer ${muted}`}>
                        <input
                          type="checkbox"
                          checked={replyIncludeSig}
                          onChange={(e) => setReplyIncludeSig(e.target.checked)}
                          className="accent-[#148b94]"
                        />
                        <span>Include brand signature</span>
                      </label>
                    </div>

                    <textarea
                      rows={3}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder={`Reply to ${selectedThread.participantName}...`}
                      className={`w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none resize-y ${surface} ${hairline} ${heading} placeholder:text-[#8a8275]`}
                    />

                    {replyAttachments.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {replyAttachments.map((att) => (
                          <span
                            key={att.id}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] ${surface} ${hairline}`}
                          >
                            <span className="truncate max-w-[180px]">{att.title}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setReplyAttachments((prev) => prev.filter((a) => a.id !== att.id))
                              }
                              className={`${subtle} hover:text-red-500`}
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 relative">
                        <button
                          type="button"
                          onClick={() => setShowReplyInvoices((p) => !p)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs whitespace-nowrap shrink-0 ${surface} ${hairline} ${muted} hover:border-[#148b94]`}
                        >
                          <FileText className="w-3.5 h-3.5 text-[#148b94]" />
                          <span>Invoice</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setReplyAttachments((prev) => [
                              ...prev,
                              {
                                id: `att-portal-${Date.now()}`,
                                kind: 'portal_approval',
                                title: 'Client Portal Approval Link',
                                subtitle: `Sign off in ${identity.brandName} workspace`,
                                url: 'https://room.armenworks.com/portal',
                                statusLabel: 'Awaiting sign-off',
                              },
                            ])
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs whitespace-nowrap shrink-0 ${surface} ${hairline} ${muted} hover:border-[#148b94]`}
                        >
                          <FileCheck2 className="w-3.5 h-3.5 text-[#148b94]" />
                          <span>Approval</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setReplyAttachments((prev) => [
                              ...prev,
                              {
                                id: `att-room-${Date.now()}`,
                                kind: 'video_room',
                                title: 'Instant Video Room Invite',
                                subtitle: identity.videoRoomUrl,
                                url: identity.videoRoomUrl,
                                statusLabel: 'Ready',
                              },
                            ])
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs whitespace-nowrap shrink-0 ${surface} ${hairline} ${muted} hover:border-[#148b94]`}
                        >
                          <Video className="w-3.5 h-3.5 text-[#148b94]" />
                          <span>Video room</span>
                        </button>

                        {showReplyInvoices && (
                          <div
                            className={`absolute left-0 bottom-full mb-2 w-64 rounded-xl border shadow-xl z-20 overflow-hidden ${surface} ${hairline}`}
                          >
                            {invoices.map((inv) => (
                              <button
                                key={inv.id}
                                type="button"
                                onClick={() => attachReplyInvoice(inv)}
                                className={`w-full text-left px-3 py-2 text-xs border-b last:border-b-0 ${hairline} ${
                                  isDark ? 'hover:bg-[#23201b]' : 'hover:bg-[#f4f0e7]'
                                }`}
                              >
                                <div className="flex justify-between font-mono">
                                  <span>{inv.number}</span>
                                  <span className="text-[#148b94] tabular-nums">
                                    {inv.amountFormatted}
                                  </span>
                                </div>
                                <div className={`text-[11px] truncate ${muted}`}>{inv.clientName}</div>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <select
                          value={replyTone}
                          onChange={(e) => setReplyTone(e.target.value as PolishTone)}
                          aria-label="Reply tone"
                          className={`px-2 py-1.5 rounded-lg border text-[11px] outline-none ${surface} ${hairline} ${muted}`}
                        >
                          <option value="warm">Warm</option>
                          <option value="executive">Executive</option>
                          <option value="concise">Concise</option>
                        </select>
                        <button
                          type="button"
                          onClick={handlePolishReply}
                          disabled={polishingReply}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 disabled:opacity-60 ${
                            isDark
                              ? 'bg-[#148b94]/15 border-[#148b94]/40 text-[#66d5dd]'
                              : 'bg-[#148b94]/10 border-[#148b94]/35 text-[#0f7279]'
                          }`}
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>{polishingReply ? 'Polishing...' : 'Polish with AI'}</span>
                        </button>
                        <button
                          type="submit"
                          disabled={sendingReply || !replyText.trim()}
                          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#148b94] hover:bg-[#107880] disabled:opacity-50 text-white text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{sendingReply ? 'Sending...' : 'Send reply'}</span>
                        </button>
                      </div>
                    </div>
                  </form>
                </>
              )}
            </section>
          </div>
        )}
      </main>

      {composerOpen && (
        <BrandMailComposer
          identity={identity}
          invoices={invoices}
          initialDraft={editingDraft}
          isDark={isDark}
          onClose={() => {
            setComposerOpen(false);
            setEditingDraft(null);
          }}
          onSent={(deliveryNotice, threadId) => {
            flashNotice(deliveryNotice);
            loadState().then(() => {
              setSelectedThreadId(threadId);
              setMode('inbox');
            });
          }}
          onDraftSaved={(draft) => {
            setData((prev) => {
              if (!prev) return prev;
              const exists = prev.drafts.some((d) => d.id === draft.id);
              return {
                ...prev,
                drafts: exists
                  ? prev.drafts.map((d) => (d.id === draft.id ? draft : d))
                  : [draft, ...prev.drafts],
              };
            });
            flashNotice('Draft saved.');
          }}
          onDraftDeleted={(draftId) => {
            setData((prev) =>
              prev ? { ...prev, drafts: prev.drafts.filter((d) => d.id !== draftId) } : prev
            );
            flashNotice('Draft deleted.');
          }}
        />
      )}
    </div>
  );
};
