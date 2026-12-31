import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  DiscountKind,
  InvoiceDocumentKind,
  InvoiceLineItemInput,
  InvoiceParty,
  InvoiceRecord,
  InvoiceSnapshot,
  InvoiceTaxConfig,
} from '../src/types/invoices';
import { calculateInvoiceTotals, formatMinorCurrency } from '../src/utils/invoiceMath';
import type { VerifiedActor } from './auth';
import { PortalStore, portalStore } from './portal';

export class InvoiceError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const TAX_DISCLAIMER =
  'Tax fields are user-configured only. No jurisdiction-specific VAT or statutory tax rules are automatically applied pending qualified legal and tax review.';

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function cleanText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function escapeHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeParty(raw: unknown, fieldName: string): InvoiceParty {
  if (!raw || typeof raw !== 'object') {
    throw new InvoiceError(400, 'INVALID_PARTY', `${fieldName} details are required.`);
  }
  const obj = raw as Record<string, unknown>;
  const name = cleanText(obj.name, 160);
  if (!name) throw new InvoiceError(400, 'INVALID_PARTY', `${fieldName} name is required.`);
  return {
    name,
    email: cleanText(obj.email, 160) || undefined,
    address: cleanText(obj.address, 400) || undefined,
    registrationId: cleanText(obj.registrationId, 80) || undefined,
  };
}

function sanitizeTaxConfig(raw: unknown): InvoiceTaxConfig {
  if (!raw || typeof raw !== 'object') {
    return { enabled: false, label: 'Tax', ratePercent: '0' };
  }
  const obj = raw as Record<string, unknown>;
  return {
    enabled: Boolean(obj.enabled),
    label: cleanText(obj.label, 60) || 'Tax',
    ratePercent: String(obj.ratePercent ?? '0').trim() || '0',
    taxId: cleanText(obj.taxId, 80) || undefined,
  };
}

function sanitizeLineItems(raw: unknown): InvoiceLineItemInput[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new InvoiceError(400, 'ITEMS_REQUIRED', 'At least one line item is required.');
  }
  return raw.slice(0, 50).map((entry, idx) => {
    const item = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
    return {
      id: cleanText(item.id, 40) || `li_${idx + 1}`,
      description: cleanText(item.description, 240),
      quantity: String(item.quantity ?? '1').trim(),
      unitPrice: String(item.unitPrice ?? '0').trim(),
    };
  });
}

function computeSnapshotHash(payload: Omit<InvoiceSnapshot, 'snapshotHash'>): string {
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

interface InvoiceStoreState {
  invoices: InvoiceRecord[];
  // Per-workspace, per-kind, per-year monotonic counters for transactional sequential numbering
  counters: Record<string, number>;
}

function emptyState(): InvoiceStoreState {
  return { invoices: [], counters: {} };
}

export class InvoiceStore {
  private state: InvoiceStoreState;
  private filePath: string | null;
  private pStore: PortalStore;

  constructor(options?: { filePath?: string; pStore?: PortalStore }) {
    this.pStore = options?.pStore || portalStore;
    if (options?.filePath === ':memory:') {
      this.filePath = null;
    } else {
      this.filePath = options?.filePath || path.join(process.cwd(), '.data', 'invoices-store.json');
    }
    this.state = this.load();
  }

  private load(): InvoiceStoreState {
    if (!this.filePath) return emptyState();
    try {
      if (!fs.existsSync(this.filePath)) return emptyState();
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Partial<InvoiceStoreState>;
      return {
        invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
        counters: parsed.counters && typeof parsed.counters === 'object' ? parsed.counters : {},
      };
    } catch {
      return emptyState();
    }
  }

  private persist(): void {
    if (!this.filePath) return;
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const tmp = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), { mode: 0o600 });
      fs.renameSync(tmp, this.filePath);
    } catch (err) {
      console.warn('[InvoiceStore] Persistence warning:', err);
    }
  }

  private requireAccess(actor: VerifiedActor, workspaceId: string) {
    const user = this.pStore.upsertUserFromActor(actor);
    const access = this.pStore.resolveWorkspaceAccess(user, workspaceId);
    if (!access) {
      throw new InvoiceError(403, 'WORKSPACE_ACCESS_DENIED', 'Access denied for this workspace.');
    }
    const canManage =
      access.role === 'owner' ||
      access.role === 'admin' ||
      access.role === 'editor' ||
      access.role === 'client_admin' ||
      access.role === 'account_lead' ||
      access.role === 'specialist';
    return { user, access, canManage };
  }

  private nextSequentialNumber(workspaceId: string, kind: InvoiceDocumentKind, year: number): string {
    const prefix = kind === 'credit_note' ? 'CN' : kind === 'adjustment' ? 'ADJ' : 'INV';
    const key = `${workspaceId}:${prefix}:${year}`;
    const next = (this.state.counters[key] || 0) + 1;
    this.state.counters[key] = next;
    return `${prefix}-${year}-${String(next).padStart(4, '0')}`;
  }

  listInvoices(actor: VerifiedActor, workspaceId: string): InvoiceRecord[] {
    this.requireAccess(actor, workspaceId);
    return this.state.invoices
      .filter((i) => i.workspaceId === workspaceId)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }

  getInvoice(actor: VerifiedActor, workspaceId: string, invoiceId: string): InvoiceRecord {
    this.requireAccess(actor, workspaceId);
    const rec = this.state.invoices.find((i) => i.id === invoiceId && i.workspaceId === workspaceId);
    if (!rec) throw new InvoiceError(404, 'INVOICE_NOT_FOUND', 'Invoice record not found.');
    return rec;
  }

  createDraft(
    actor: VerifiedActor,
    workspaceId: string,
    input: {
      kind?: InvoiceDocumentKind;
      currency?: string;
      dueDate?: string;
      seller: unknown;
      client: unknown;
      items: unknown;
      discountKind?: DiscountKind;
      discountValue?: string;
      tax?: unknown;
      notes?: string;
      paymentInstructions?: string;
    }
  ): InvoiceRecord {
    const { user, canManage } = this.requireAccess(actor, workspaceId);
    if (!canManage) {
      throw new InvoiceError(403, 'INVOICE_WRITE_FORBIDDEN', 'Your workspace role cannot create invoices.');
    }
    const kind: InvoiceDocumentKind =
      input.kind === 'credit_note' || input.kind === 'adjustment' ? input.kind : 'invoice';
    const seller = sanitizeParty(input.seller, 'Seller');
    const client = sanitizeParty(input.client, 'Client');
    const items = sanitizeLineItems(input.items);
    const tax = sanitizeTaxConfig(input.tax);
    const discountKind: DiscountKind =
      input.discountKind === 'percent' || input.discountKind === 'fixed' ? input.discountKind : 'none';
    const discountValue = String(input.discountValue ?? '0').trim() || '0';
    const currency = String(input.currency || 'USD').trim().toUpperCase();

    let computedTotals;
    try {
      computedTotals = calculateInvoiceTotals({
        currency,
        items,
        discountKind,
        discountValue,
        tax,
        allowNegativeUnitPrice: kind !== 'invoice',
      }).totals;
    } catch (err: any) {
      throw new InvoiceError(400, 'CALCULATION_ERROR', err?.message || 'Invalid invoice numbers.');
    }

    const now = new Date().toISOString();
    const record: InvoiceRecord = {
      id: makeId('inv'),
      workspaceId,
      kind,
      number: null,
      status: 'draft',
      currency,
      dueDate: cleanText(input.dueDate, 40) || undefined,
      seller,
      client,
      items,
      discountKind,
      discountValue,
      tax,
      computedTotals,
      notes: cleanText(input.notes, 1500) || undefined,
      paymentInstructions: cleanText(input.paymentInstructions, 800) || undefined,
      snapshot: null,
      history: [
        {
          id: makeId('iev'),
          fromStatus: 'none',
          toStatus: 'draft',
          actorId: user.id,
          actorName: user.displayName,
          note: 'Draft created.',
          createdAt: now,
        },
      ],
      createdBy: user.id,
      createdByName: user.displayName,
      createdAt: now,
      updatedAt: now,
    };

    this.state.invoices.unshift(record);
    this.persist();
    return record;
  }

  updateDraft(
    actor: VerifiedActor,
    workspaceId: string,
    invoiceId: string,
    input: {
      currency?: string;
      dueDate?: string;
      seller?: unknown;
      client?: unknown;
      items?: unknown;
      discountKind?: DiscountKind;
      discountValue?: string;
      tax?: unknown;
      notes?: string;
      paymentInstructions?: string;
    }
  ): InvoiceRecord {
    const { canManage } = this.requireAccess(actor, workspaceId);
    if (!canManage) {
      throw new InvoiceError(403, 'INVOICE_WRITE_FORBIDDEN', 'Your workspace role cannot edit invoices.');
    }
    const rec = this.state.invoices.find((i) => i.id === invoiceId && i.workspaceId === workspaceId);
    if (!rec) throw new InvoiceError(404, 'INVOICE_NOT_FOUND', 'Invoice record not found.');
    if (rec.status !== 'draft') {
      throw new InvoiceError(
        409,
        'INVOICE_IMMUTABLE',
        'Issued invoices are immutable and cannot be edited. Issue a linked void or credit note instead.'
      );
    }

    const seller = input.seller ? sanitizeParty(input.seller, 'Seller') : rec.seller;
    const client = input.client ? sanitizeParty(input.client, 'Client') : rec.client;
    const items = input.items ? sanitizeLineItems(input.items) : rec.items;
    const tax = input.tax ? sanitizeTaxConfig(input.tax) : rec.tax;
    const discountKind =
      input.discountKind === 'none' || input.discountKind === 'percent' || input.discountKind === 'fixed'
        ? input.discountKind
        : rec.discountKind;
    const discountValue = input.discountValue !== undefined ? String(input.discountValue).trim() : rec.discountValue;
    const currency = input.currency ? String(input.currency).trim().toUpperCase() : rec.currency;

    let computedTotals;
    try {
      computedTotals = calculateInvoiceTotals({
        currency,
        items,
        discountKind,
        discountValue,
        tax,
        allowNegativeUnitPrice: rec.kind !== 'invoice',
      }).totals;
    } catch (err: any) {
      throw new InvoiceError(400, 'CALCULATION_ERROR', err?.message || 'Invalid invoice numbers.');
    }

    rec.seller = seller;
    rec.client = client;
    rec.items = items;
    rec.tax = tax;
    rec.discountKind = discountKind;
    rec.discountValue = discountValue;
    rec.currency = currency;
    rec.dueDate = input.dueDate !== undefined ? cleanText(input.dueDate, 40) || undefined : rec.dueDate;
    rec.notes = input.notes !== undefined ? cleanText(input.notes, 1500) || undefined : rec.notes;
    rec.paymentInstructions =
      input.paymentInstructions !== undefined
        ? cleanText(input.paymentInstructions, 800) || undefined
        : rec.paymentInstructions;
    rec.computedTotals = computedTotals;
    rec.updatedAt = new Date().toISOString();
    this.persist();
    return rec;
  }

  deleteDraft(actor: VerifiedActor, workspaceId: string, invoiceId: string): void {
    const { canManage } = this.requireAccess(actor, workspaceId);
    if (!canManage) {
      throw new InvoiceError(403, 'INVOICE_WRITE_FORBIDDEN', 'Your workspace role cannot delete drafts.');
    }
    const idx = this.state.invoices.findIndex((i) => i.id === invoiceId && i.workspaceId === workspaceId);
    if (idx === -1) throw new InvoiceError(404, 'INVOICE_NOT_FOUND', 'Invoice record not found.');
    if (this.state.invoices[idx].status !== 'draft') {
      throw new InvoiceError(
        409,
        'INVOICE_IMMUTABLE',
        'Issued invoices cannot be deleted. Use Void or issue a Credit Note instead.'
      );
    }
    this.state.invoices.splice(idx, 1);
    this.persist();
  }

  /**
   * One-way transactional issue: assigns sequential per-workspace number, freezes snapshot + SHA-256 hash.
   */
  issueInvoice(actor: VerifiedActor, workspaceId: string, invoiceId: string): InvoiceRecord {
    const { user, canManage } = this.requireAccess(actor, workspaceId);
    if (!canManage) {
      throw new InvoiceError(403, 'INVOICE_ISSUE_FORBIDDEN', 'Your workspace role cannot issue invoices.');
    }
    const rec = this.state.invoices.find((i) => i.id === invoiceId && i.workspaceId === workspaceId);
    if (!rec) throw new InvoiceError(404, 'INVOICE_NOT_FOUND', 'Invoice record not found.');
    if (rec.status !== 'draft') {
      throw new InvoiceError(409, 'ALREADY_ISSUED', 'This document has already been issued.');
    }

    const { computedItems, totals } = calculateInvoiceTotals({
      currency: rec.currency,
      items: rec.items,
      discountKind: rec.discountKind,
      discountValue: rec.discountValue,
      tax: rec.tax,
      allowNegativeUnitPrice: rec.kind !== 'invoice',
    });

    const nowDate = new Date();
    const nowIso = nowDate.toISOString();
    const issueDate = nowIso.slice(0, 10);
    const assignedNumber = this.nextSequentialNumber(workspaceId, rec.kind, nowDate.getUTCFullYear());

    const snapshotBase: Omit<InvoiceSnapshot, 'snapshotHash'> = {
      number: assignedNumber,
      kind: rec.kind,
      currency: rec.currency,
      issueDate,
      dueDate: rec.dueDate,
      seller: { ...rec.seller },
      client: { ...rec.client },
      items: computedItems,
      discountKind: rec.discountKind,
      discountValue: rec.discountValue,
      tax: { ...rec.tax },
      totals,
      notes: rec.notes,
      paymentInstructions: rec.paymentInstructions,
      linkedInvoiceId: rec.linkedInvoiceId,
      linkedInvoiceNumber: rec.linkedInvoiceNumber,
      taxDisclaimer: TAX_DISCLAIMER,
      issuedAt: nowIso,
      issuedBy: user.id,
      issuedByName: user.displayName,
    };

    const snapshotHash = computeSnapshotHash(snapshotBase);
    rec.number = assignedNumber;
    rec.issueDate = issueDate;
    rec.status = 'issued';
    rec.computedTotals = totals;
    rec.snapshot = { ...snapshotBase, snapshotHash };
    rec.updatedAt = nowIso;
    rec.history.push({
      id: makeId('iev'),
      fromStatus: 'draft',
      toStatus: 'issued',
      actorId: user.id,
      actorName: user.displayName,
      note: `Issued immutable snapshot ${assignedNumber}.`,
      createdAt: nowIso,
    });

    this.persist();
    return rec;
  }

  markSent(actor: VerifiedActor, workspaceId: string, invoiceId: string, note?: string): InvoiceRecord {
    const { user, canManage } = this.requireAccess(actor, workspaceId);
    if (!canManage) {
      throw new InvoiceError(403, 'INVOICE_WRITE_FORBIDDEN', 'Your workspace role cannot update invoice status.');
    }
    const rec = this.state.invoices.find((i) => i.id === invoiceId && i.workspaceId === workspaceId);
    if (!rec) throw new InvoiceError(404, 'INVOICE_NOT_FOUND', 'Invoice record not found.');
    if (rec.status !== 'issued') {
      throw new InvoiceError(409, 'INVALID_STATUS_TRANSITION', 'Only issued invoices can be marked as sent.');
    }
    const nowIso = new Date().toISOString();
    rec.status = 'sent';
    rec.updatedAt = nowIso;
    rec.history.push({
      id: makeId('iev'),
      fromStatus: 'issued',
      toStatus: 'sent',
      actorId: user.id,
      actorName: user.displayName,
      note: cleanText(note, 240) || 'Manually marked as sent to client.',
      createdAt: nowIso,
    });
    this.persist();
    return rec;
  }

  voidInvoice(actor: VerifiedActor, workspaceId: string, invoiceId: string, reason: string): InvoiceRecord {
    const { user, canManage } = this.requireAccess(actor, workspaceId);
    if (!canManage) {
      throw new InvoiceError(403, 'INVOICE_WRITE_FORBIDDEN', 'Your workspace role cannot void invoices.');
    }
    const rec = this.state.invoices.find((i) => i.id === invoiceId && i.workspaceId === workspaceId);
    if (!rec) throw new InvoiceError(404, 'INVOICE_NOT_FOUND', 'Invoice record not found.');
    if (rec.status === 'draft' || rec.status === 'voided') {
      throw new InvoiceError(409, 'INVALID_STATUS_TRANSITION', `Cannot void an invoice in status "${rec.status}".`);
    }
    const cleanReason = cleanText(reason, 400);
    if (!cleanReason) {
      throw new InvoiceError(400, 'REASON_REQUIRED', 'A reason is required to void an issued invoice.');
    }
    const prev = rec.status;
    const nowIso = new Date().toISOString();
    rec.status = 'voided';
    rec.voidReason = cleanReason;
    rec.updatedAt = nowIso;
    rec.history.push({
      id: makeId('iev'),
      fromStatus: prev,
      toStatus: 'voided',
      actorId: user.id,
      actorName: user.displayName,
      note: `Voided: ${cleanReason}`,
      createdAt: nowIso,
    });
    this.persist();
    return rec;
  }

  createLinkedAdjustment(
    actor: VerifiedActor,
    workspaceId: string,
    invoiceId: string,
    input: {
      kind?: 'credit_note' | 'adjustment';
      reason: string;
      items?: unknown;
    }
  ): { original: InvoiceRecord; adjustment: InvoiceRecord } {
    const { user, canManage } = this.requireAccess(actor, workspaceId);
    if (!canManage) {
      throw new InvoiceError(403, 'INVOICE_WRITE_FORBIDDEN', 'Your workspace role cannot issue credit notes.');
    }
    const original = this.state.invoices.find((i) => i.id === invoiceId && i.workspaceId === workspaceId);
    if (!original || !original.snapshot) {
      throw new InvoiceError(404, 'INVOICE_NOT_FOUND', 'Issued source invoice not found.');
    }
    const reason = cleanText(input.reason, 400);
    if (!reason) throw new InvoiceError(400, 'REASON_REQUIRED', 'Provide a reason for the credit note or adjustment.');

    const kind: InvoiceDocumentKind = input.kind === 'adjustment' ? 'adjustment' : 'credit_note';
    const items = input.items
      ? sanitizeLineItems(input.items)
      : original.snapshot.items.map((li) => ({
          id: makeId('li'),
          description: `${kind === 'credit_note' ? 'Credit' : 'Adjustment'}: ${li.description}`,
          quantity: li.quantity,
          unitPrice: `-${(Math.abs(li.unitPriceMinor) / Math.pow(10, original.snapshot!.totals.minorUnitDigits)).toFixed(original.snapshot!.totals.minorUnitDigits)}`,
        }));

    const { computedItems, totals } = calculateInvoiceTotals({
      currency: original.snapshot.currency,
      items,
      discountKind: 'none',
      discountValue: '0',
      tax: original.snapshot.tax,
      allowNegativeUnitPrice: true,
    });

    const now = new Date();
    const nowIso = now.toISOString();
    const issueDate = nowIso.slice(0, 10);
    const assignedNumber = this.nextSequentialNumber(workspaceId, kind, now.getUTCFullYear());

    const snapshotBase: Omit<InvoiceSnapshot, 'snapshotHash'> = {
      number: assignedNumber,
      kind,
      currency: original.snapshot.currency,
      issueDate,
      seller: { ...original.snapshot.seller },
      client: { ...original.snapshot.client },
      items: computedItems,
      discountKind: 'none',
      discountValue: '0',
      tax: { ...original.snapshot.tax },
      totals,
      notes: reason,
      linkedInvoiceId: original.id,
      linkedInvoiceNumber: original.number || undefined,
      taxDisclaimer: TAX_DISCLAIMER,
      issuedAt: nowIso,
      issuedBy: user.id,
      issuedByName: user.displayName,
    };

    const adj: InvoiceRecord = {
      id: makeId('inv'),
      workspaceId,
      kind,
      number: assignedNumber,
      status: 'issued',
      currency: original.snapshot.currency,
      issueDate,
      seller: { ...original.snapshot.seller },
      client: { ...original.snapshot.client },
      items,
      discountKind: 'none',
      discountValue: '0',
      tax: { ...original.snapshot.tax },
      computedTotals: totals,
      notes: reason,
      linkedInvoiceId: original.id,
      linkedInvoiceNumber: original.number || undefined,
      snapshot: { ...snapshotBase, snapshotHash: computeSnapshotHash(snapshotBase) },
      history: [
        {
          id: makeId('iev'),
          fromStatus: 'none',
          toStatus: 'issued',
          actorId: user.id,
          actorName: user.displayName,
          note: `Issued linked ${kind} for ${original.number}: ${reason}`,
          createdAt: nowIso,
        },
      ],
      createdBy: user.id,
      createdByName: user.displayName,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const prevStatus = original.status;
    original.status = 'adjusted';
    original.updatedAt = nowIso;
    original.history.push({
      id: makeId('iev'),
      fromStatus: prevStatus,
      toStatus: 'adjusted',
      actorId: user.id,
      actorName: user.displayName,
      note: `Linked ${kind} ${assignedNumber} issued.`,
      createdAt: nowIso,
    });

    this.state.invoices.unshift(adj);
    this.persist();
    return { original, adjustment: adj };
  }

  /**
   * Renders a printable/PDF-ready HTML document strictly from the immutable issued snapshot.
   * All interpolated fields are HTML-escaped to prevent script injection.
   */
  renderPrintableHtml(actor: VerifiedActor, workspaceId: string, invoiceId: string): string {
    const rec = this.getInvoice(actor, workspaceId, invoiceId);
    const snap = rec.snapshot;
    if (!snap) {
      throw new InvoiceError(409, 'DRAFT_NOT_ISSUED', 'Issue this invoice first to generate an immutable printable snapshot.');
    }

    const kindLabel =
      snap.kind === 'credit_note'
        ? 'Credit Note'
        : snap.kind === 'adjustment'
        ? 'Invoice Adjustment'
        : 'Invoice';

    const rowsHtml = snap.items
      .map(
        (item) => `
          <tr>
            <td>${escapeHtml(item.description)}</td>
            <td style="text-align:right;font-variant-numeric:tabular-nums;">${escapeHtml(item.quantity)}</td>
            <td style="text-align:right;font-variant-numeric:tabular-nums;">${escapeHtml(formatMinorCurrency(item.unitPriceMinor, snap.currency))}</td>
            <td style="text-align:right;font-variant-numeric:tabular-nums;font-weight:600;">${escapeHtml(formatMinorCurrency(item.lineTotalMinor, snap.currency))}</td>
          </tr>`
      )
      .join('');

    const voidBanner =
      rec.status === 'voided'
        ? `<div style="margin:16px 0;padding:12px 16px;border:2px solid #991b1b;background:#fef2f2;color:#991b1b;border-radius:10px;font-weight:600;">VOIDED — ${escapeHtml(rec.voidReason || 'See audit history')}</div>`
        : '';

    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(kindLabel)} ${escapeHtml(snap.number)} — ${escapeHtml(snap.seller.name)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #10383A; background: #F6F3EC; margin: 0; padding: 32px; }
    .sheet { max-width: 780px; margin: 0 auto; background: #FCFBF7; border: 1.5px solid #10383A; border-radius: 20px; padding: 40px; box-shadow: 0 4px 0 #10383A; }
    .header { display: flex; justify-content: space-between; gap: 24px; border-bottom: 1.5px solid #10383A; padding-bottom: 24px; margin-bottom: 28px; }
    h1 { font-family: Georgia, serif; font-weight: 400; font-size: 32px; margin: 0 0 6px; }
    .badge { display: inline-block; padding: 4px 12px; border: 1px solid #10383A; border-radius: 9999px; background: #E6F2F2; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-bottom: 28px; font-size: 13px; line-height: 1.55; }
    table { width: 100%; border-collapse: collapse; margin: 20px 0; font-size: 13px; }
    th { text-align: left; border-bottom: 1.5px solid #10383A; padding: 10px 8px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; }
    td { border-bottom: 1px solid rgba(16,56,58,0.18); padding: 12px 8px; }
    .totals { max-width: 300px; margin-left: auto; font-size: 13px; }
    .totals div { display: flex; justify-content: space-between; padding: 5px 0; }
    .totals .grand { border-top: 1.5px solid #10383A; margin-top: 8px; padding-top: 10px; font-size: 17px; font-weight: 700; }
    .footer { margin-top: 32px; padding-top: 16px; border-top: 1px dashed rgba(16,56,58,0.3); font-size: 11px; color: #3E5A5C; line-height: 1.5; }
    .print-bar { max-width: 780px; margin: 0 auto 16px; text-align: right; }
    .print-btn { background: #1A7A7E; color: #fff; border: 1.5px solid #10383A; border-radius: 9999px; padding: 8px 18px; font-weight: 600; cursor: pointer; box-shadow: 0 3px 0 #10383A; }
    @media print { body { background: #fff; padding: 0; } .sheet { box-shadow: none; border: none; padding: 20px; } .print-bar { display: none; } }
  </style>
</head>
<body>
  <div class="print-bar">
    <button class="print-btn" onclick="window.print()">Print / Save as PDF</button>
  </div>
  <main class="sheet">
    ${voidBanner}
    <div class="header">
      <div>
        <span class="badge">${escapeHtml(kindLabel)} · ${escapeHtml(rec.status)}</span>
        <h1>${escapeHtml(snap.number)}</h1>
        ${snap.linkedInvoiceNumber ? `<div style="font-size:12px;">References invoice: <strong>${escapeHtml(snap.linkedInvoiceNumber)}</strong></div>` : ''}
      </div>
      <div style="text-align:right;font-size:13px;line-height:1.6;">
        <div><strong>Issued:</strong> ${escapeHtml(snap.issueDate)}</div>
        ${snap.dueDate ? `<div><strong>Due:</strong> ${escapeHtml(snap.dueDate)}</div>` : ''}
        <div><strong>Currency:</strong> ${escapeHtml(snap.currency)}</div>
      </div>
    </div>
    <section class="grid">
      <div>
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;opacity:0.7;margin-bottom:4px;">From</div>
        <strong>${escapeHtml(snap.seller.name)}</strong><br/>
        ${snap.seller.address ? `${escapeHtml(snap.seller.address)}<br/>` : ''}
        ${snap.seller.email ? `${escapeHtml(snap.seller.email)}<br/>` : ''}
        ${snap.seller.registrationId ? `ID: ${escapeHtml(snap.seller.registrationId)}` : ''}
      </div>
      <div>
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;opacity:0.7;margin-bottom:4px;">Bill To</div>
        <strong>${escapeHtml(snap.client.name)}</strong><br/>
        ${snap.client.address ? `${escapeHtml(snap.client.address)}<br/>` : ''}
        ${snap.client.email ? `${escapeHtml(snap.client.email)}<br/>` : ''}
        ${snap.client.registrationId ? `ID: ${escapeHtml(snap.client.registrationId)}` : ''}
      </div>
    </section>
    <table>
      <thead>
        <tr>
          <th>Description</th>
          <th style="text-align:right;">Qty</th>
          <th style="text-align:right;">Unit Price</th>
          <th style="text-align:right;">Amount</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    <div class="totals">
      <div><span>Subtotal</span><span>${escapeHtml(snap.totals.formatted.subtotal)}</span></div>
      ${snap.totals.discountMinor > 0 ? `<div><span>Discount</span><span>-${escapeHtml(snap.totals.formatted.discount)}</span></div>` : ''}
      ${snap.tax.enabled ? `<div><span>${escapeHtml(snap.tax.label)} (${escapeHtml(snap.tax.ratePercent)}%)</span><span>${escapeHtml(snap.totals.formatted.tax)}</span></div>` : ''}
      <div class="grand"><span>Total</span><span>${escapeHtml(snap.totals.formatted.total)}</span></div>
    </div>
    ${snap.notes ? `<div style="margin-top:24px;font-size:13px;"><strong>Notes:</strong> ${escapeHtml(snap.notes)}</div>` : ''}
    ${snap.paymentInstructions ? `<div style="margin-top:12px;font-size:13px;"><strong>Payment instructions:</strong> ${escapeHtml(snap.paymentInstructions)}</div>` : ''}
    <div class="footer">
      <div>${escapeHtml(snap.taxDisclaimer)}</div>
      ${snap.tax.taxId ? `<div>Configured Tax ID: ${escapeHtml(snap.tax.taxId)}</div>` : ''}
      <div style="font-family:monospace;margin-top:6px;">Immutable Snapshot SHA-256: ${escapeHtml(snap.snapshotHash)}</div>
    </div>
  </main>
</body>
</html>`;
  }
}

export const invoiceStore = new InvoiceStore();
