import { getAuthHeaders } from '../utils/authHeaders';
import type {
  DiscountKind,
  InvoiceDocumentKind,
  InvoiceLineItemInput,
  InvoiceParty,
  InvoiceRecord,
  InvoiceTaxConfig,
} from '../types/invoices';

async function parseJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as any)?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const invoiceApi = {
  async listInvoices(workspaceId: string): Promise<{ success: boolean; invoices: InvoiceRecord[] }> {
    const res = await fetch(`/api/invoices/workspaces/${encodeURIComponent(workspaceId)}/invoices`, {
      headers: await getAuthHeaders(),
    });
    return parseJson(res);
  },

  async createDraft(
    workspaceId: string,
    payload: {
      kind?: InvoiceDocumentKind;
      currency: string;
      dueDate?: string;
      seller: InvoiceParty;
      client: InvoiceParty;
      items: InvoiceLineItemInput[];
      discountKind: DiscountKind;
      discountValue: string;
      tax: InvoiceTaxConfig;
      notes?: string;
      paymentInstructions?: string;
    }
  ): Promise<{ success: boolean; invoice: InvoiceRecord }> {
    const res = await fetch(`/api/invoices/workspaces/${encodeURIComponent(workspaceId)}/invoices`, {
      method: 'POST',
      headers: await getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    return parseJson(res);
  },

  async deleteDraft(workspaceId: string, invoiceId: string): Promise<{ success: boolean }> {
    const res = await fetch(
      `/api/invoices/workspaces/${encodeURIComponent(workspaceId)}/invoices/${encodeURIComponent(invoiceId)}`,
      { method: 'DELETE', headers: await getAuthHeaders() }
    );
    return parseJson(res);
  },

  async issueInvoice(
    workspaceId: string,
    invoiceId: string
  ): Promise<{ success: boolean; invoice: InvoiceRecord }> {
    const res = await fetch(
      `/api/invoices/workspaces/${encodeURIComponent(workspaceId)}/invoices/${encodeURIComponent(invoiceId)}/issue`,
      { method: 'POST', headers: await getAuthHeaders() }
    );
    return parseJson(res);
  },

  async markSent(
    workspaceId: string,
    invoiceId: string
  ): Promise<{ success: boolean; invoice: InvoiceRecord }> {
    const res = await fetch(
      `/api/invoices/workspaces/${encodeURIComponent(workspaceId)}/invoices/${encodeURIComponent(invoiceId)}/mark-sent`,
      { method: 'POST', headers: await getAuthHeaders(), body: JSON.stringify({}) }
    );
    return parseJson(res);
  },

  async voidInvoice(
    workspaceId: string,
    invoiceId: string,
    reason: string
  ): Promise<{ success: boolean; invoice: InvoiceRecord }> {
    const res = await fetch(
      `/api/invoices/workspaces/${encodeURIComponent(workspaceId)}/invoices/${encodeURIComponent(invoiceId)}/void`,
      { method: 'POST', headers: await getAuthHeaders(), body: JSON.stringify({ reason }) }
    );
    return parseJson(res);
  },

  async createCreditNote(
    workspaceId: string,
    invoiceId: string,
    reason: string
  ): Promise<{ success: boolean; original: InvoiceRecord; adjustment: InvoiceRecord }> {
    const res = await fetch(
      `/api/invoices/workspaces/${encodeURIComponent(workspaceId)}/invoices/${encodeURIComponent(invoiceId)}/adjust`,
      {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify({ kind: 'credit_note', reason }),
      }
    );
    return parseJson(res);
  },

  async fetchSnapshotHtml(workspaceId: string, invoiceId: string): Promise<string> {
    const res = await fetch(
      `/api/invoices/workspaces/${encodeURIComponent(workspaceId)}/invoices/${encodeURIComponent(invoiceId)}/snapshot.html`,
      { headers: await getAuthHeaders() }
    );
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error((data as any)?.error || `Unable to load snapshot (${res.status})`);
    }
    return res.text();
  },
};
