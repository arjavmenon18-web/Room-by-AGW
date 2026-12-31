import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  Plus,
  MessageSquare,
  FileCheck2,
  ShieldCheck,
  GitBranch,
  Quote,
  Ban,
} from 'lucide-react';
import { useMeeting } from '../../context/MeetingContext';
import { portalApi } from '../../services/portalApi';
import { feedbackApi } from '../../services/feedbackApi';
import type { PortalMeResponse } from '../../types/portal';
import type {
  AgwSyncOutboxEvent,
  CommentVisibility,
  FeedbackReviewItem,
  ReviewAudience,
  TestimonialConsent,
} from '../../types/feedback';

export const FeedbackView: React.FC = () => {
  const { firebaseUser, signInWithGoogleAuth, isSigningIn, atmosphere, setView } = useMeeting();
  const isDark = atmosphere === 'obsidian';

  const [me, setMe] = useState<PortalMeResponse | null>(null);
  const [workspaceId, setWorkspaceId] = useState<string>('');
  const [reviews, setReviews] = useState<FeedbackReviewItem[]>([]);
  const [testimonials, setTestimonials] = useState<TestimonialConsent[]>([]);
  const [outbox, setOutbox] = useState<AgwSyncOutboxEvent[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<'reviews' | 'testimonials'>('reviews');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // New review form
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newPurpose, setNewPurpose] = useState('');
  const [newAudience, setNewAudience] = useState<ReviewAudience>('workspace_only');
  const [newLabel, setNewLabel] = useState('v1');
  const [newSummary, setNewSummary] = useState('');
  const [newFileName, setNewFileName] = useState('');
  const [newFileUrl, setNewFileUrl] = useState('');

  // New revision form
  const [revLabel, setRevLabel] = useState('');
  const [revSummary, setRevSummary] = useState('');

  // Comment & decision forms
  const [commentBody, setCommentBody] = useState('');
  const [commentVisibility, setCommentVisibility] = useState<CommentVisibility>('client_visible');
  const [decisionNote, setDecisionNote] = useState('');

  // Testimonial consent form
  const [tstQuote, setTstQuote] = useState('');
  const [tstAttribution, setTstAttribution] = useState('');
  const [tstScope, setTstScope] = useState<TestimonialConsent['scope']>('internal_only');
  const [tstConfirmed, setTstConfirmed] = useState(false);

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4500);
  };

  const activeWorkspace = useMemo(
    () => me?.workspaces.find((w) => w.workspace.id === workspaceId) || null,
    [me, workspaceId]
  );

  const canInternal = Boolean(activeWorkspace?.capabilities.includes('internal_notes:write'));
  const canApprove = Boolean(
    activeWorkspace &&
      (activeWorkspace.capabilities.includes('requests:approve') ||
        ['owner', 'admin', 'client_admin', 'client_approver'].includes(activeWorkspace.role))
  );

  const loadWorkspaceData = useCallback(async (wsId: string) => {
    setError(null);
    try {
      const res = await feedbackApi.listWorkspaceFeedback(wsId);
      setReviews(res.reviews);
      setTestimonials(res.testimonials);
      setOutbox(res.outbox);
      setSelectedId((prev) =>
        prev && res.reviews.some((r) => r.id === prev) ? prev : res.reviews[0]?.id || null
      );
    } catch (err: any) {
      setError(err?.message || 'Unable to load feedback items.');
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const res = await portalApi.getMe();
        if (!active) return;
        setMe(res);
        const firstWs = res.workspaces[0]?.workspace.id || '';
        setWorkspaceId(firstWs);
        if (firstWs) {
          await loadWorkspaceData(firstWs);
        }
      } catch (err: any) {
        if (active) setError(err?.message || 'Unable to load workspaces.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [firebaseUser, loadWorkspaceData]);

  const selected = useMemo(
    () => reviews.find((r) => r.id === selectedId) || null,
    [reviews, selectedId]
  );

  const handleCreateReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workspaceId) return;
    setError(null);
    try {
      const attachments =
        newFileName.trim() && newFileUrl.trim()
          ? [
              {
                fileName: newFileName.trim(),
                mimeType: 'application/pdf',
                sizeBytes: 256000,
                safeUrl: newFileUrl.trim(),
              },
            ]
          : [];
      const res = await feedbackApi.createReview(workspaceId, {
        title: newTitle.trim(),
        purpose: newPurpose.trim(),
        audience: newAudience,
        initialLabel: newLabel.trim() || 'v1',
        initialSummary: newSummary.trim() || undefined,
        attachments,
        submitNow: Boolean(newSummary.trim()),
      });
      setReviews((prev) => [res.review, ...prev]);
      setSelectedId(res.review.id);
      setShowCreate(false);
      setNewTitle('');
      setNewPurpose('');
      setNewSummary('');
      setNewFileName('');
      setNewFileUrl('');
      flash('Review request created with SHA-256 revision integrity hash.');
    } catch (err: any) {
      setError(err?.message || 'Failed to create review.');
    }
  };

  const handleAddRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workspaceId || !selected || !revSummary.trim()) return;
    setError(null);
    try {
      const res = await feedbackApi.addRevision(workspaceId, selected.id, {
        label: revLabel.trim() || undefined,
        summary: revSummary.trim(),
        submitNow: true,
      });
      setReviews((prev) => prev.map((r) => (r.id === res.review.id ? res.review : r)));
      setRevLabel('');
      setRevSummary('');
      flash('New revision added. Any prior approval has been marked superseded.');
    } catch (err: any) {
      setError(err?.message || 'Failed to add revision.');
    }
  };

  const handleDecide = async (decision: 'approved' | 'changes_requested') => {
    if (!workspaceId || !selected) return;
    setError(null);
    try {
      const res = await feedbackApi.decideRevision(workspaceId, selected.id, {
        decision,
        note: decisionNote.trim() || undefined,
      });
      setReviews((prev) => prev.map((r) => (r.id === res.review.id ? res.review : r)));
      setDecisionNote('');
      flash(
        decision === 'approved'
          ? 'Approved current revision with immutable hash stamp.'
          : 'Changes requested recorded on current revision.'
      );
    } catch (err: any) {
      setError(err?.message || 'Failed to record decision.');
    }
  };

  const handleComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workspaceId || !selected || !commentBody.trim()) return;
    setError(null);
    try {
      const res = await feedbackApi.addComment(workspaceId, selected.id, {
        body: commentBody.trim(),
        visibility: canInternal ? commentVisibility : 'client_visible',
      });
      setReviews((prev) => prev.map((r) => (r.id === res.review.id ? res.review : r)));
      setCommentBody('');
      flash('Comment posted.');
    } catch (err: any) {
      setError(err?.message || 'Failed to post comment.');
    }
  };

  const handleGrantConsent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workspaceId) return;
    setError(null);
    try {
      const res = await feedbackApi.recordConsent(workspaceId, {
        quote: tstQuote.trim(),
        attribution: tstAttribution.trim(),
        scope: tstScope,
        consentConfirmed: tstConfirmed,
      });
      setTestimonials((prev) => [res.testimonial, ...prev]);
      setTstQuote('');
      setTstAttribution('');
      setTstConfirmed(false);
      flash('Explicit testimonial consent recorded.');
    } catch (err: any) {
      setError(err?.message || 'Failed to record testimonial consent.');
    }
  };

  const handleWithdrawConsent = async (id: string) => {
    if (!workspaceId) return;
    setError(null);
    try {
      const res = await feedbackApi.withdrawConsent(workspaceId, id);
      setTestimonials((prev) => prev.map((t) => (t.id === id ? res.testimonial : t)));
      flash('Testimonial consent withdrawn.');
    } catch (err: any) {
      setError(err?.message || 'Failed to withdraw consent.');
    }
  };

  const muted = isDark ? 'text-[#9FB2B2]' : 'text-[#3E5A5C]';
  const inputCls = isDark
    ? 'w-full px-3 py-2 rounded-xl border border-[#3D6B6D] bg-[#141A1A] text-sm text-[#EAE6DC] outline-none focus:border-[#71C2C5]'
    : 'w-full px-3 py-2 rounded-xl border-[1.5px] border-[#10383A]/35 bg-[#FCFBF7] text-sm text-[#10383A] outline-none focus:border-[#1A7A7E]';

  if (loading) {
    return (
      <div className="min-h-[calc(100vh-65px)] room-surface-depth max-w-6xl mx-auto px-6 py-12">
        <div className="neo-card p-8 animate-pulse h-64" />
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <div className="min-h-[calc(100vh-65px)] room-surface-depth px-6 py-16">
        <div className="max-w-xl mx-auto neo-card p-8 space-y-5 text-center">
          <span className="neo-pill-badge">Beta · Auth Required</span>
          <h1 className="font-serif text-4xl tracking-tight">Feedback &amp; Approvals</h1>
          <p className={`text-sm leading-relaxed ${muted}`}>
            Sign in with Google to access workspace-scoped review threads, SHA-256 versioned
            deliverable approvals, and explicit testimonial consent records.
          </p>
          <button
            type="button"
            onClick={() => signInWithGoogleAuth()}
            disabled={isSigningIn}
            className="neo-btn-primary px-6 py-2.5 text-sm"
          >
            {isSigningIn ? 'Signing in…' : 'Sign in with Google'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-65px)] room-surface-depth">
      <main className="max-w-7xl mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6">
        <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-serif text-3xl sm:text-4xl font-normal tracking-tight">
                Feedback &amp; Approvals
              </h1>
              <span className="neo-pill-badge">Beta · Versioned</span>
            </div>
            <p className={`text-xs max-w-2xl ${muted}`}>
              Structured review items with visible audience and purpose, SHA-256 revision snapshots,
              partitioned internal notes, and revocable testimonial consent.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {me && me.workspaces.length > 0 && (
              <select
                value={workspaceId}
                onChange={(e) => {
                  const id = e.target.value;
                  setWorkspaceId(id);
                  loadWorkspaceData(id);
                }}
                aria-label="Select workspace"
                className={`px-3 py-2 rounded-full border-[1.5px] text-xs font-semibold outline-none ${
                  isDark
                    ? 'border-[#3D6B6D] bg-[#181E1E] text-[#EAE6DC]'
                    : 'border-[#10383A] bg-[#FCFBF7] text-[#10383A]'
                }`}
              >
                {me.workspaces.map((w) => (
                  <option key={w.workspace.id} value={w.workspace.id}>
                    {w.brand.name}
                  </option>
                ))}
              </select>
            )}
            <div className={`inline-flex items-center p-1 rounded-full border-[1.5px] ${isDark ? 'border-[#3D6B6D] bg-[#181E1E]' : 'border-[#10383A] bg-[#FCFBF7] shadow-[0_2px_0_#10383A]'}`}>
              <button
                type="button"
                onClick={() => setTab('reviews')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                  tab === 'reviews'
                    ? isDark
                      ? 'bg-[#1A3132] text-[#E6F2F2]'
                      : 'bg-[#E6F2F2] text-[#10383A] border border-[#10383A]'
                    : muted
                }`}
              >
                Reviews ({reviews.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('testimonials')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                  tab === 'testimonials'
                    ? isDark
                      ? 'bg-[#1A3132] text-[#E6F2F2]'
                      : 'bg-[#E6F2F2] text-[#10383A] border border-[#10383A]'
                    : muted
                }`}
              >
                Consent ({testimonials.length})
              </button>
            </div>
            {workspaceId && tab === 'reviews' && (
              <button
                type="button"
                onClick={() => setShowCreate((p) => !p)}
                className="neo-btn-primary px-4 py-2 text-xs sm:text-sm"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Review</span>
              </button>
            )}
          </div>
        </header>

        {notice && (
          <div className="neo-card-inset px-4 py-2.5 text-xs flex items-center gap-2 text-[#1A7A7E]">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div className="px-4 py-2.5 rounded-xl border border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-300 text-xs flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {error}
            </span>
            <button type="button" onClick={() => setError(null)} className="underline">
              Dismiss
            </button>
          </div>
        )}

        {!workspaceId ? (
          <div className="neo-card p-8 text-center space-y-4">
            <p className={`text-sm ${muted}`}>
              Register or open a private brand workspace in the Portal first to create review items.
            </p>
            <button
              type="button"
              onClick={() => {
                try {
                  window.history.pushState(null, '', '/portal');
                } catch {}
                setView('portal');
              }}
              className="neo-btn-primary px-5 py-2.5 text-sm"
            >
              Open Portal
            </button>
          </div>
        ) : tab === 'testimonials' ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form onSubmit={handleGrantConsent} className="neo-card p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Quote className="w-4 h-4 text-[#1A7A7E]" />
                <h2 className="font-serif text-2xl">Record Testimonial Consent</h2>
              </div>
              <p className={`text-xs ${muted}`}>
                Testimonials are stored strictly as standalone opt-in consent records and can be
                withdrawn at any time.
              </p>
              <textarea
                rows={3}
                value={tstQuote}
                onChange={(e) => setTstQuote(e.target.value)}
                placeholder="Approved testimonial quote..."
                className={inputCls}
                required
              />
              <input
                type="text"
                value={tstAttribution}
                onChange={(e) => setTstAttribution(e.target.value)}
                placeholder="Attribution (e.g. Name, Role, Company)"
                className={inputCls}
                required
              />
              <select
                value={tstScope}
                onChange={(e) => setTstScope(e.target.value as TestimonialConsent['scope'])}
                className={inputCls}
              >
                <option value="internal_only">Internal reference only</option>
                <option value="portfolio_case_study">Portfolio case study</option>
                <option value="website_quote">Public website quote</option>
              </select>
              <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={tstConfirmed}
                  onChange={(e) => setTstConfirmed(e.target.checked)}
                  className="mt-0.5 accent-[#1A7A7E]"
                />
                <span>
                  I explicitly consent to storing this quote under the selected scope and understand
                  I can withdraw consent at any time.
                </span>
              </label>
              <button type="submit" className="neo-btn-primary px-5 py-2 text-xs">
                Save Consent Record
              </button>
            </form>

            <div className="neo-card p-6 space-y-4">
              <h2 className="font-serif text-2xl">Consent Ledger</h2>
              {testimonials.length === 0 ? (
                <p className={`text-xs ${muted}`}>No testimonial consent records yet.</p>
              ) : (
                <div className="space-y-3">
                  {testimonials.map((t) => (
                    <div key={t.id} className="neo-card-inset p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="neo-pill-badge">{t.scope.replace(/_/g, ' ')}</span>
                        <span className="neo-pill-badge-neutral">{t.status}</span>
                      </div>
                      <p className="text-sm italic">&ldquo;{t.quote}&rdquo;</p>
                      <div className={`text-xs ${muted}`}>
                        — {t.attribution} · Granted {new Date(t.grantedAt).toLocaleDateString()}
                      </div>
                      {t.status === 'active' && (
                        <button
                          type="button"
                          onClick={() => handleWithdrawConsent(t.id)}
                          className="neo-btn-secondary px-3 py-1 text-xs inline-flex items-center gap-1"
                        >
                          <Ban className="w-3 h-3" />
                          Withdraw Consent
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {showCreate && (
              <form onSubmit={handleCreateReview} className="neo-card p-6 space-y-4">
                <h2 className="font-serif text-2xl">Create Review Item</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="Deliverable title (e.g. Homepage Hero Copy)"
                    className={inputCls}
                    required
                  />
                  <select
                    value={newAudience}
                    onChange={(e) => setNewAudience(e.target.value as ReviewAudience)}
                    className={inputCls}
                  >
                    <option value="workspace_only">Audience: Workspace members only</option>
                    <option
                      value="agw_verified"
                      disabled={!activeWorkspace?.workspace.agwVerified}
                    >
                      Audience: Verified AGW channel (requires AGW code)
                    </option>
                  </select>
                </div>
                <input
                  type="text"
                  value={newPurpose}
                  onChange={(e) => setNewPurpose(e.target.value)}
                  placeholder="Purpose (required — e.g. Final sign-off before print production)"
                  className={inputCls}
                  required
                />
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <input
                    type="text"
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder="Revision label (e.g. v1)"
                    className={inputCls}
                  />
                  <input
                    type="text"
                    value={newFileName}
                    onChange={(e) => setNewFileName(e.target.value)}
                    placeholder="Attachment file name (optional)"
                    className={inputCls}
                  />
                  <input
                    type="url"
                    value={newFileUrl}
                    onChange={(e) => setNewFileUrl(e.target.value)}
                    placeholder="Attachment https:// link (optional)"
                    className={inputCls}
                  />
                </div>
                <textarea
                  rows={2}
                  value={newSummary}
                  onChange={(e) => setNewSummary(e.target.value)}
                  placeholder="Summary of what reviewers should inspect in this version..."
                  className={inputCls}
                />
                <div className="flex gap-2">
                  <button type="submit" className="neo-btn-primary px-5 py-2 text-xs">
                    Create Review
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCreate(false)}
                    className="neo-btn-secondary px-4 py-2 text-xs"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-6">
              <aside className="neo-card p-4 space-y-2 h-fit">
                <div className="flex items-center justify-between px-2 pb-1">
                  <span className="text-xs font-mono uppercase tracking-wider opacity-70">
                    Review Queue
                  </span>
                  {outbox.length > 0 && (
                    <span className="neo-pill-badge-neutral">{outbox.length} sync queued</span>
                  )}
                </div>
                {reviews.length === 0 ? (
                  <p className={`px-2 py-6 text-xs text-center ${muted}`}>
                    No reviews yet. Click &ldquo;New Review&rdquo; to start a versioned sign-off thread.
                  </p>
                ) : (
                  reviews.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setSelectedId(r.id)}
                      className={`w-full text-left p-3.5 rounded-2xl border transition-all cursor-pointer space-y-1.5 ${
                        selectedId === r.id
                          ? isDark
                            ? 'bg-[#1A3132] border-[#71C2C5]'
                            : 'bg-[#E6F2F2] border-[#10383A] shadow-[0_2px_0_#10383A]'
                          : isDark
                          ? 'bg-transparent border-transparent hover:bg-[#1E2626]'
                          : 'bg-transparent border-transparent hover:bg-[#EFECE4]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold truncate">{r.title}</span>
                        <span className="neo-pill-badge-neutral shrink-0">
                          {r.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <p className={`text-[11px] truncate ${muted}`}>{r.purpose}</p>
                      <div className="flex items-center gap-2 text-[10px] font-mono opacity-75">
                        <span>{r.revisions.length} rev</span>
                        <span>·</span>
                        <span>{r.audience === 'agw_verified' ? 'AGW Verified' : 'Workspace'}</span>
                      </div>
                    </button>
                  ))
                )}
              </aside>

              <section className="neo-card p-6 space-y-6">
                {!selected ? (
                  <div className={`py-16 text-center text-sm ${muted}`}>
                    Select a review item on the left to inspect revisions, hashes, and feedback.
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-current/15 pb-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="neo-pill-badge">{selected.status.replace(/_/g, ' ')}</span>
                          <span className="neo-pill-badge-neutral">
                            {selected.audience === 'agw_verified'
                              ? 'Audience: Verified AGW channel'
                              : 'Audience: Workspace only'}
                          </span>
                        </div>
                        <h2 className="font-serif text-3xl tracking-tight">{selected.title}</h2>
                        <p className={`text-xs ${muted}`}>
                          <strong>Purpose:</strong> {selected.purpose}
                        </p>
                      </div>
                    </div>

                    {/* Versioned Revisions */}
                    <div className="space-y-3">
                      <h3 className="text-xs font-mono uppercase tracking-wider flex items-center gap-1.5 opacity-80">
                        <GitBranch className="w-3.5 h-3.5 text-[#1A7A7E]" />
                        Revisions &amp; Integrity Hashes
                      </h3>
                      {selected.revisions.map((rev) => (
                        <div key={rev.id} className="neo-card-inset p-4 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm font-semibold">
                              v{rev.versionNumber} · {rev.label}
                            </span>
                            <span className="neo-pill-badge-neutral">{rev.status}</span>
                          </div>
                          <p className={`text-xs leading-relaxed ${muted}`}>{rev.summary}</p>
                          <div className="text-[10px] font-mono break-all opacity-75">
                            SHA-256: {rev.contentHash}
                          </div>
                        </div>
                      ))}

                      <form onSubmit={handleAddRevision} className="neo-card-inset p-4 space-y-2.5">
                        <div className="text-xs font-semibold">Upload New Revision (supersedes prior approval)</div>
                        <div className="grid grid-cols-1 sm:grid-cols-[140px_1fr_auto] gap-2">
                          <input
                            type="text"
                            value={revLabel}
                            onChange={(e) => setRevLabel(e.target.value)}
                            placeholder={`v${selected.revisions.length + 1}`}
                            className={inputCls}
                          />
                          <input
                            type="text"
                            value={revSummary}
                            onChange={(e) => setRevSummary(e.target.value)}
                            placeholder="What changed in this revision?"
                            className={inputCls}
                            required
                          />
                          <button type="submit" className="neo-btn-secondary px-4 py-2 text-xs">
                            Add Revision
                          </button>
                        </div>
                      </form>
                    </div>

                    {/* Approval Action */}
                    {canApprove && selected.currentRevisionId && (
                      <div className="neo-card-inset p-4 space-y-3">
                        <div className="flex items-center gap-1.5 text-xs font-semibold">
                          <FileCheck2 className="w-4 h-4 text-[#1A7A7E]" />
                          Record Decision on Current Revision
                        </div>
                        <input
                          type="text"
                          value={decisionNote}
                          onChange={(e) => setDecisionNote(e.target.value)}
                          placeholder="Optional decision note..."
                          className={inputCls}
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => handleDecide('approved')}
                            className="neo-btn-primary px-4 py-2 text-xs"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Approve Current Version
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDecide('changes_requested')}
                            className="neo-btn-secondary px-4 py-2 text-xs"
                          >
                            Request Changes
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Partitioned Comments */}
                    <div className="space-y-3">
                      <h3 className="text-xs font-mono uppercase tracking-wider flex items-center gap-1.5 opacity-80">
                        <MessageSquare className="w-3.5 h-3.5 text-[#1A7A7E]" />
                        Threaded Feedback ({selected.comments.length})
                      </h3>
                      <div className="space-y-2">
                        {selected.comments.map((c) => (
                          <div key={c.id} className="neo-card-inset p-3.5 space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-semibold">{c.authorName}</span>
                              <span className="neo-pill-badge-neutral">
                                {c.visibility === 'internal' ? 'Internal only' : 'Client visible'}
                              </span>
                            </div>
                            <p className="text-xs leading-relaxed">{c.body}</p>
                          </div>
                        ))}
                      </div>
                      <form onSubmit={handleComment} className="space-y-2">
                        <textarea
                          rows={2}
                          value={commentBody}
                          onChange={(e) => setCommentBody(e.target.value)}
                          placeholder="Leave feedback..."
                          className={inputCls}
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {canInternal ? (
                            <select
                              value={commentVisibility}
                              onChange={(e) =>
                                setCommentVisibility(e.target.value as CommentVisibility)
                              }
                              className="px-3 py-1.5 rounded-full border border-[#10383A]/40 bg-transparent text-xs"
                            >
                              <option value="client_visible">Client visible</option>
                              <option value="internal">Internal only (AGW staff)</option>
                            </select>
                          ) : (
                            <span className={`text-[11px] ${muted}`}>Visible to workspace members</span>
                          )}
                          <button type="submit" className="neo-btn-primary px-4 py-2 text-xs">
                            Post Comment
                          </button>
                        </div>
                      </form>
                    </div>
                  </>
                )}
              </section>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
