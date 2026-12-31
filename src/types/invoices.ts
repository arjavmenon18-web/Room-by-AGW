export type InvoiceDocumentKind = 'invoice' | 'credit_note' | 'adjustment';

export type InvoiceStatus = 'draft' | 'issued' | 'sent' | 'voided' | 'adjusted';

export type DiscountKind = 'none' | 'percent' | 'fixed';

export interface InvoiceTaxConfig {
  enabled: boolean;
  label: string; // User-configurable, e.g. "Tax", "Sales Tax", "GST" — no hardcoded UAE VAT rules
  ratePercent: string; // Decimal string e.g. "5", "8.25", "0"
  taxId?: string;
}

export interface InvoiceLineItemInput {
  id?: string;
  description: string;
  quantity: string; // Decimal string e.g. "2", "1.5"
  unitPrice: string; // Major currency decimal string e.g. "1250.50"
}

export interface ComputedInvoiceLineItem {
  id: string;
  description: string;
  quantity: string;
  unitPriceMinor: number;
  lineTotalMinor: number;
}

export interface InvoiceTotals {
  currency: string;
  minorUnitDigits: number;
  subtotalMinor: number;
  discountMinor: number;
  taxableBaseMinor: number;
  taxMinor: number;
  totalMinor: number;
  formatted: {
    subtotal: string;
    discount: string;
    taxableBase: string;
    tax: string;
    total: string;
  };
}

export interface InvoiceParty {
  name: string;
  email?: string;
  address?: string;
  registrationId?: string;
}

export interface InvoiceStatusEvent {
  id: string;
  fromStatus: InvoiceStatus | 'none';
  toStatus: InvoiceStatus;
  actorId: string;
  actorName: string;
  note?: string;
  createdAt: string;
}

export interface InvoiceSnapshot {
  number: string;
  kind: InvoiceDocumentKind;
  currency: string;
  issueDate: string;
  dueDate?: string;
  seller: InvoiceParty;
  client: InvoiceParty;
  items: ComputedInvoiceLineItem[];
  discountKind: DiscountKind;
  discountValue: string;
  tax: InvoiceTaxConfig;
  totals: InvoiceTotals;
  notes?: string;
  paymentInstructions?: string;
  linkedInvoiceId?: string;
  linkedInvoiceNumber?: string;
  taxDisclaimer: string;
  issuedAt: string;
  issuedBy: string;
  issuedByName: string;
  snapshotHash: string; // SHA-256 of immutable canonical payload
}

export interface InvoiceRecord {
  id: string;
  workspaceId: string;
  kind: InvoiceDocumentKind;
  number: string | null; // Assigned transactionally on issue (drafts have null)
  status: InvoiceStatus;
  currency: string;
  issueDate?: string;
  dueDate?: string;
  seller: InvoiceParty;
  client: InvoiceParty;
  items: InvoiceLineItemInput[];
  discountKind: DiscountKind;
  discountValue: string;
  tax: InvoiceTaxConfig;
  computedTotals: InvoiceTotals;
  notes?: string;
  paymentInstructions?: string;
  linkedInvoiceId?: string;
  linkedInvoiceNumber?: string;
  voidReason?: string;
  snapshot: InvoiceSnapshot | null;
  history: InvoiceStatusEvent[];
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}
