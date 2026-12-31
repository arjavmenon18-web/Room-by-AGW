import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FileText,
  Plus,
  CheckCircle2,
  AlertCircle,
  Lock,
  Printer,
  Trash2,
  Send,
  Ban,
  Receipt,
  X,
} from 'lucide-react';
import { useMeeting } from '../../context/MeetingContext';
import { portalApi } from '../../services/portalApi';
import { invoiceApi } from '../../services/invoiceApi';
import { SUPPORTED_CURRENCIES, calculateInvoiceTotals } from '../../utils/invoiceMath';
import type { PortalMeResponse } from '../../types/portal';
import type {
  DiscountKind,
  InvoiceLineItemInput,
  InvoiceRecord,
} from '../../types/invoices';

export const InvoicesView: React.FC = () => {
  const { firebaseUser, signInWithGoogleAuth, isSigningIn, atmosphere, setView } = useMeeting();
  const isDark = atmosphere === 'obsidian';

  const [me, setMe] = useState<PortalMeResponse | null>(null);
  const [workspaceId, setWorkspaceId] = useState('');
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showBuilder, setShowBuilder] = useState(false);
  const [snapshotHtml, setSnapshotHtml] = useState<string | null>(null);
  const [snapshotTitle, setSnapshotTitle] = useState('');

  // Builder state
  const [currency, setCurrency] = useState('USD');
  const [dueDate, setDueDate] = useState('');
  const [sellerName, setSellerName] = useState('');
  const [sellerEmail, setSellerEmail] = useState('');
  const [sellerAddress, setSellerAddress] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientAddress, setClientAddress] = useState('');
  const [items, setItems] = useState<InvoiceLineItemInput[]>([
    { description: '', quantity: '1', unitPrice: '0.00' },
  ]);
  const [discountKind, setDiscountKind] = useState<DiscountKind>('none');
  const [discountValue, setDiscountValue] = useState('0');
  const [taxEnabled, setTaxEnabled] = useState(false);
  const [taxLabel, setTaxLabel] = useState('Tax');
  const [taxRate, setTaxRate] = useState('0');
  const [taxId, setTaxId] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentInstructions, setPaymentInstructions] = useState('');

  // Inline reason prompt (avoids window.prompt/alert)
  const [actionModal, setActionModal] = useState<{
    mode: 'void' | 'credit';
    invoice: InvoiceRecord;
  } | null>(null);
  const [actionReason, setActionReason] = useState('');

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4500);
  };

  const loadInvoices = useCallback(async (wsId: string) => {
    setError(null);
    try {
      const res = await invoiceApi.listInvoices(wsId);
      setInvoices(res.invoices);
    } catch (err: any) {
      setError(err?.message || 'Unable to load invoices.');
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
        const first = res.workspaces[0];
        if (first) {
          setWorkspaceId(first.workspace.id);
          setSellerName(first.brand.name);
          await loadInvoices(first.workspace.id);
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
  }, [firebaseUser, loadInvoices]);

  const liveTotals = useMemo(() => {
    try {
      return calculateInvoiceTotals({
        currency,
        items: items.map((i) => ({ ...i, description: i.description || 'Item' })),
        discountKind,
        discountValue,
        tax: { enabled: taxEnabled, label: taxLabel, ratePercent: taxRate, taxId },
      }).totals;
    } catch {
      return null;
    }
  }, [currency, items, discountKind, discountValue, taxEnabled, taxLabel, taxRate, taxId]);

  const handleCreateDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workspaceId) return;
    setError(null);
    try {
      const res = await invoiceApi.createDraft(workspaceId, {
        currency,
        dueDate: dueDate || undefined,
        seller: { name: sellerName, email: sellerEmail, address: sellerAddress },
        client: { name: clientName, email: clientEmail, address: clientAddress },
        items,
        discountKind,
        discountValue,
        tax: { enabled: taxEnabled, label: taxLabel, ratePercent: taxRate, taxId },
        notes,
        paymentInstructions,
      });
      setInvoices((prev) => [res.invoice, ...prev]);
      setShowBuilder(false);
      setClientName('');
      setClientEmail('');
      setClientAddress('');
      setItems([{ description: '', quantity: '1', unitPrice: '0.00' }]);
      setNotes('');
      flash('Invoice draft saved.');
    } catch (err: any) {
      setError(err?.message || 'Failed to save draft.');
    }
  };

  const handleIssue = async (inv: InvoiceRecord) => {
    setError(null);
    try {
      const res = await invoiceApi.issueInvoice(workspaceId, inv.id);
      setInvoices((prev) => prev.map((i) => (i.id === inv.id ? res.invoice : i)));
      flash(`Issued immutable snapshot ${res.invoice.number}.`);
    } catch (err: any) {
      setError(err?.message || 'Failed to issue invoice.');
    }
  };

  const handleMarkSent = async (inv: InvoiceRecord) => {
    setError(null);
    try {
      const res = await invoiceApi.markSent(workspaceId, inv.id);
      setInvoices((prev) => prev.map((i) => (i.id === inv.id ? res.invoice : i)));
      flash(`${res.invoice.number} marked as sent.`);
    } catch (err: any) {
      setError(err?.message || 'Failed to update status.');
    }
  };

  const handleDeleteDraft = async (inv: InvoiceRecord) => {
    setError(null);
    try {
      await invoiceApi.deleteDraft(workspaceId, inv.id);
      setInvoices((prev) => prev.filter((i) => i.id !== inv.id));
      flash('Draft deleted.');
    } catch (err: any) {
      setError(err?.message || 'Failed to delete draft.');
    }
  };

  const handleConfirmAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionModal || !actionReason.trim()) return;
    setError(null);
    try {
      if (actionModal.mode === 'void') {
        const res = await invoiceApi.voidInvoice(
          workspaceId,
          actionModal.invoice.id,
          actionReason.trim()
        );
        setInvoices((prev) => prev.map((i) => (i.id === res.invoice.id ? res.invoice : i)));
        flash(`${res.invoice.number} voided.`);
      } else {
        const res = await invoiceApi.createCreditNote(
          workspaceId,
          actionModal.invoice.id,
          actionReason.trim()
        );
        setInvoices((prev) => [
          res.adjustment,
          ...prev.map((i) => (i.id === res.original.id ? res.original : i)),
        ]);
        flash(`Issued linked credit note ${res.adjustment.number}.`);
      }
      setActionModal(null);
      setActionReason('');
    } catch (err: any) {
      setError(err?.message || 'Action failed.');
    }
  };

  const handleOpenSnapshot = async (inv: InvoiceRecord) => {
    setError(null);
    try {
      const html = await invoiceApi.fetchSnapshotHtml(workspaceId, inv.id);
      setSnapshotTitle(inv.number || 'Invoice Snapshot');
      setSnapshotHtml(html);
    } catch (err: any) {
      setError(err?.message || 'Could not load snapshot.');
    }
  };

  const handleDownloadSnapshot = () => {
    if (!snapshotHtml) return;
    const blob = new Blob([snapshotHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${snapshotTitle.replace(/[^A-Za-z0-9_-]/g, '_')}.html`;
    a.click();
    URL.revokeObjectURL(url);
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
          <h1 className="font-serif text-4xl tracking-tight">Invoice Generator</h1>
          <p className={`text-sm leading-relaxed ${muted}`}>
            Sign in with Google to draft invoices with exact minor-unit math, configurable tax
            fields, and immutable SHA-256 printable snapshots.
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
                Invoice Generator
              </h1>
              <span className="neo-pill-badge">Beta · Immutable Snapshots</span>
            </div>
            <p className={`text-xs max-w-2xl ${muted}`}>
              Decimal-safe integer math with sequential numbering and configurable tax fields. No
              jurisdiction-specific VAT rules are hardcoded pending qualified legal/tax review.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {me && me.workspaces.length > 0 && (
              <select
                value={workspaceId}
                onChange={(e) => {
                  const id = e.target.value;
                  setWorkspaceId(id);
                  loadInvoices(id);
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
            {workspaceId && (
              <button
                type="button"
                onClick={() => setShowBuilder((p) => !p)}
                className="neo-btn-primary px-4 py-2 text-xs sm:text-sm"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Draft</span>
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
              Open a private brand workspace in the Portal to create and issue invoices.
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
        ) : (
          <>
            {showBuilder && (
              <form onSubmit={handleCreateDraft} className="neo-card p-6 space-y-5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-serif text-2xl">Draft New Invoice</h2>
                  <button
                    type="button"
                    onClick={() => setShowBuilder(false)}
                    className="neo-btn-secondary px-3 py-1.5 text-xs"
                  >
                    Close
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="neo-card-inset p-4 space-y-2.5">
                    <div className="text-xs font-mono uppercase tracking-wider opacity-75">From (Seller)</div>
                    <input type="text" value={sellerName} onChange={(e) => setSellerName(e.target.value)} placeholder="Business / Studio name" className={inputCls} required />
                    <input type="email" value={sellerEmail} onChange={(e) => setSellerEmail(e.target.value)} placeholder="Billing email (optional)" className={inputCls} />
                    <input type="text" value={sellerAddress} onChange={(e) => setSellerAddress(e.target.value)} placeholder="Address (optional)" className={inputCls} />
                  </div>
                  <div className="neo-card-inset p-4 space-y-2.5">
                    <div className="text-xs font-mono uppercase tracking-wider opacity-75">Bill To (Client)</div>
                    <input type="text" value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Client name / company" className={inputCls} required />
                    <input type="email" value={clientEmail} onChange={(e) => setClientEmail(e.target.value)} placeholder="Client email (optional)" className={inputCls} />
                    <input type="text" value={clientAddress} onChange={(e) => setClientAddress(e.target.value)} placeholder="Client address (optional)" className={inputCls} />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="text-xs font-medium block mb-1">Currency</label>
                    <select value={currency} onChange={(e) => setCurrency(e.target.value)} className={inputCls}>
                      {Object.keys(SUPPORTED_CURRENCIES).map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-medium block mb-1">Due date</label>
                    <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={inputCls} />
                  </div>
                  <div>
                    <label className="text-xs font-medium block mb-1">Discount</label>
                    <div className="flex gap-2">
                      <select value={discountKind} onChange={(e) => setDiscountKind(e.target.value as DiscountKind)} className={`${inputCls} w-28`}>
                        <option value="none">None</option>
                        <option value="percent">%</option>
                        <option value="fixed">Fixed</option>
                      </select>
                      {discountKind !== 'none' && (
                        <input type="text" value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} placeholder="0" className={inputCls} />
                      )}
                    </div>
                  </div>
                </div>

                {/* Line items */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono uppercase tracking-wider opacity-75">Line Items</span>
                    <button
                      type="button"
                      onClick={() =>
                        setItems((prev) => [...prev, { description: '', quantity: '1', unitPrice: '0.00' }])
                      }
                      className="neo-btn-secondary px-3 py-1 text-xs"
                    >
                      + Add Row
                    </button>
                  </div>
                  {items.map((item, idx) => (
                    <div key={idx} className="grid grid-cols-1 sm:grid-cols-[1fr_100px_140px_auto] gap-2 items-center">
                      <input
                        type="text"
                        value={item.description}
                        onChange={(e) =>
                          setItems((prev) => prev.map((r, i) => (i === idx ? { ...r, description: e.target.value } : r)))
                        }
                        placeholder="Service or milestone description"
                        className={inputCls}
                        required
                      />
                      <input
                        type="text"
                        value={item.quantity}
                        onChange={(e) =>
                          setItems((prev) => prev.map((r, i) => (i === idx ? { ...r, quantity: e.target.value } : r)))
                        }
                        placeholder="Qty"
                        className={inputCls}
                        required
                      />
                      <input
                        type="text"
                        value={item.unitPrice}
                        onChange={(e) =>
                          setItems((prev) => prev.map((r, i) => (i === idx ? { ...r, unitPrice: e.target.value } : r)))
                        }
                        placeholder="Unit price"
                        className={inputCls}
                        required
                      />
                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-2 text-red-500 cursor-pointer"
                          aria-label="Remove item"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {/* Configurable Tax */}
                <div className="neo-card-inset p-4 space-y-3">
                  <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={taxEnabled}
                      onChange={(e) => setTaxEnabled(e.target.checked)}
                      className="accent-[#1A7A7E]"
                    />
                    Include user-configured tax line (no hardcoded UAE VAT rules)
                  </label>
                  {taxEnabled && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <input type="text" value={taxLabel} onChange={(e) => setTaxLabel(e.target.value)} placeholder="Label (e.g. Sales Tax)" className={inputCls} />
                      <input type="text" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} placeholder="Rate %" className={inputCls} />
                      <input type="text" value={taxId} onChange={(e) => setTaxId(e.target.value)} placeholder="Tax ID (optional)" className={inputCls} />
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes (optional)" className={inputCls} />
                  <textarea rows={2} value={paymentInstructions} onChange={(e) => setPaymentInstructions(e.target.value)} placeholder="Payment instructions (optional — bank/wire reference)" className={inputCls} />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-current/15">
                  <div className="text-sm font-mono tabular-nums space-x-4">
                    {liveTotals ? (
                      <>
                        <span className={muted}>Subtotal: {liveTotals.formatted.subtotal}</span>
                        {taxEnabled && <span className={muted}>{taxLabel}: {liveTotals.formatted.tax}</span>}
                        <span className="font-bold">Total: {liveTotals.formatted.total}</span>
                      </>
                    ) : (
                      <span className="text-red-500 text-xs">Check numeric values</span>
                    )}
                  </div>
                  <button type="submit" className="neo-btn-primary px-6 py-2.5 text-sm">
                    Save Draft
                  </button>
                </div>
              </form>
            )}

            {/* Invoice List */}
            <div className="neo-card p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-serif text-2xl">Workspace Documents ({invoices.length})</h2>
                <span className={`text-[11px] ${muted}`}>
                  Payment status tracking is manual; no live processor is connected.
                </span>
              </div>
              {invoices.length === 0 ? (
                <div className={`py-14 text-center space-y-2 ${muted}`}>
                  <Receipt className="w-6 h-6 mx-auto opacity-50" />
                  <p className="text-sm">No invoices yet. Create a draft above to get started.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {invoices.map((inv) => (
                    <div key={inv.id} className="neo-card-inset p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-bold">
                            {inv.number || 'DRAFT'}
                          </span>
                          <span className="neo-pill-badge">{inv.status}</span>
                          <span className="neo-pill-badge-neutral">{inv.kind.replace(/_/g, ' ')}</span>
                          {inv.linkedInvoiceNumber && (
                            <span className={`text-[11px] font-mono ${muted}`}>
                              → {inv.linkedInvoiceNumber}
                            </span>
                          )}
                        </div>
                        <div className={`text-xs ${muted}`}>
                          Bill to <strong>{inv.client.name}</strong>
                          {inv.dueDate ? ` · Due ${inv.dueDate}` : ''}
                        </div>
                        {inv.snapshot && (
                          <div className="text-[10px] font-mono opacity-65 truncate">
                            SHA-256: {inv.snapshot.snapshotHash}
                          </div>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <span className="font-mono text-base font-bold tabular-nums mr-2">
                          {inv.computedTotals.formatted.total}
                        </span>
                        {inv.status === 'draft' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleIssue(inv)}
                              className="neo-btn-primary px-3.5 py-1.5 text-xs"
                            >
                              <Lock className="w-3.5 h-3.5" />
                              Issue
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteDraft(inv)}
                              className="neo-btn-secondary px-3 py-1.5 text-xs"
                            >
                              Delete
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => handleOpenSnapshot(inv)}
                              className="neo-btn-primary px-3.5 py-1.5 text-xs"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              Snapshot / PDF
                            </button>
                            {inv.status === 'issued' && (
                              <button
                                type="button"
                                onClick={() => handleMarkSent(inv)}
                                className="neo-btn-secondary px-3 py-1.5 text-xs"
                              >
                                <Send className="w-3 h-3" />
                                Mark Sent
                              </button>
                            )}
                            {inv.kind === 'invoice' && inv.status !== 'voided' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActionModal({ mode: 'credit', invoice: inv });
                                    setActionReason('');
                                  }}
                                  className="neo-btn-secondary px-3 py-1.5 text-xs"
                                >
                                  Credit Note
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActionModal({ mode: 'void', invoice: inv });
                                    setActionReason('');
                                  }}
                                  className="neo-btn-secondary px-3 py-1.5 text-xs"
                                >
                                  <Ban className="w-3 h-3" />
                                  Void
                                </button>
                              </>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </main>

      {/* Void / Credit Note Reason Modal */}
      {actionModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleConfirmAction} className="neo-card w-full max-w-md p-6 space-y-4">
            <h3 className="font-serif text-2xl">
              {actionModal.mode === 'void'
                ? `Void ${actionModal.invoice.number}`
                : `Issue Credit Note for ${actionModal.invoice.number}`}
            </h3>
            <p className={`text-xs ${muted}`}>
              Issued records are never silently edited or deleted. Provide a clear audit reason below.
            </p>
            <textarea
              rows={3}
              value={actionReason}
              onChange={(e) => setActionReason(e.target.value)}
              placeholder="Reason for voiding or crediting..."
              className={inputCls}
              required
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="neo-btn-secondary px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button type="submit" className="neo-btn-primary px-5 py-2 text-xs">
                Confirm
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Immutable Printable Snapshot Preview Modal */}
      {snapshotHtml && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="neo-card w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3 border-b border-current/15">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#1A7A7E]" />
                <span className="text-sm font-semibold">{snapshotTitle} — Immutable Snapshot</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadSnapshot}
                  className="neo-btn-primary px-3.5 py-1.5 text-xs"
                >
                  Download HTML
                </button>
                <button
                  type="button"
                  onClick={() => setSnapshotHtml(null)}
                  className="p-1.5 cursor-pointer"
                  aria-label="Close preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <iframe
              title="Immutable Invoice Snapshot"
              srcDoc={snapshotHtml}
              sandbox="allow-modals"
              className="flex-1 w-full bg-[#F6F3EC]"
            />
          </div>
        </div>
      )}
    </div>
  );
};
