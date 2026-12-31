import type {
  ComputedInvoiceLineItem,
  DiscountKind,
  InvoiceLineItemInput,
  InvoiceTaxConfig,
  InvoiceTotals,
} from '../types/invoices';

export const SUPPORTED_CURRENCIES: Record<string, { minorDigits: number; symbol: string }> = {
  USD: { minorDigits: 2, symbol: '$' },
  EUR: { minorDigits: 2, symbol: '€' },
  GBP: { minorDigits: 2, symbol: '£' },
  AED: { minorDigits: 2, symbol: 'AED ' },
  CAD: { minorDigits: 2, symbol: 'CA$' },
  AUD: { minorDigits: 2, symbol: 'A$' },
  JPY: { minorDigits: 0, symbol: '¥' },
};

export function getCurrencyDigits(currency: string): number {
  return SUPPORTED_CURRENCIES[currency.toUpperCase()]?.minorDigits ?? 2;
}

/**
 * Parses a decimal string into `{ value: BigInt, scale: number }` without floating point.
 */
export function parseDecimal(raw: string | number): { value: bigint; scale: number } {
  const str = String(raw ?? '0').trim();
  if (!str) return { value: 0n, scale: 0 };
  const match = str.match(/^(-)?(\d+)(?:\.(\d+))?$/);
  if (!match) {
    throw new Error(`Invalid decimal value: "${str}"`);
  }
  const neg = Boolean(match[1]);
  const intPart = match[2];
  const fracPart = match[3] || '';
  const combined = BigInt(`${intPart}${fracPart}`);
  return {
    value: neg ? -combined : combined,
    scale: fracPart.length,
  };
}

/**
 * Deterministic half-up division of BigInt numerator by positive BigInt denominator.
 */
export function divRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) throw new Error('Denominator must be positive');
  const negative = numerator < 0n;
  const absNum = negative ? -numerator : numerator;
  const quotient = absNum / denominator;
  const remainder = absNum % denominator;
  const rounded = remainder * 2n >= denominator ? quotient + 1n : quotient;
  return negative ? -rounded : rounded;
}

function pow10(exp: number): bigint {
  return 10n ** BigInt(exp);
}

/**
 * Multiplies a decimal string by an integer minor-unit factor with half-up rounding.
 */
export function decimalToMinorUnits(raw: string | number, minorDigits: number): number {
  const { value, scale } = parseDecimal(raw);
  if (scale <= minorDigits) {
    return Number(value * pow10(minorDigits - scale));
  }
  const scaled = divRoundHalfUp(value, pow10(scale - minorDigits));
  return Number(scaled);
}

/**
 * Computes `minorAmount * percentDecimal / 100` using exact integer BigInt math + half-up rounding.
 */
export function multiplyMinorByPercent(minorAmount: bigint, percentRaw: string): bigint {
  const { value, scale } = parseDecimal(percentRaw || '0');
  const denominator = pow10(scale) * 100n;
  return divRoundHalfUp(minorAmount * value, denominator);
}

/**
 * Computes `quantity * unitPrice` into integer minor units using exact BigInt arithmetic + half-up rounding.
 */
export function computeLineTotalMinor(
  quantityRaw: string,
  unitPriceRaw: string,
  minorDigits: number
): { unitPriceMinor: number; lineTotalMinor: number } {
  const q = parseDecimal(quantityRaw);
  const p = parseDecimal(unitPriceRaw);
  if (q.value < 0n) throw new Error('Quantity cannot be negative.');
  const unitPriceMinor = decimalToMinorUnits(unitPriceRaw, minorDigits);
  const targetScale = q.scale + p.scale;
  const numerator = q.value * p.value;
  let totalMinorBig: bigint;
  if (targetScale <= minorDigits) {
    totalMinorBig = numerator * pow10(minorDigits - targetScale);
  } else {
    totalMinorBig = divRoundHalfUp(numerator, pow10(targetScale - minorDigits));
  }
  return { unitPriceMinor, lineTotalMinor: Number(totalMinorBig) };
}

export function formatMinorCurrency(minor: number, currency: string): string {
  const code = (currency || 'USD').toUpperCase();
  const digits = getCurrencyDigits(code);
  const negative = minor < 0;
  const abs = Math.abs(Math.round(minor));
  const major = abs / Math.pow(10, digits);
  try {
    const formatted = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: SUPPORTED_CURRENCIES[code] ? code : 'USD',
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(major);
    return negative ? `-${formatted}` : formatted;
  } catch {
    return `${negative ? '-' : ''}${code} ${major.toFixed(digits)}`;
  }
}

export function calculateInvoiceTotals(params: {
  currency: string;
  items: InvoiceLineItemInput[];
  discountKind: DiscountKind;
  discountValue: string;
  tax: InvoiceTaxConfig;
  allowNegativeUnitPrice?: boolean;
}): { computedItems: ComputedInvoiceLineItem[]; totals: InvoiceTotals } {
  const currency = (params.currency || 'USD').toUpperCase();
  if (!SUPPORTED_CURRENCIES[currency]) {
    throw new Error(`Unsupported currency: ${currency}`);
  }
  const minorDigits = getCurrencyDigits(currency);

  let subtotalBig = 0n;
  const computedItems: ComputedInvoiceLineItem[] = params.items.map((item, idx) => {
    const desc = String(item.description || '').trim();
    if (!desc) throw new Error(`Line item ${idx + 1} requires a description.`);
    const { unitPriceMinor, lineTotalMinor } = computeLineTotalMinor(
      item.quantity,
      item.unitPrice,
      minorDigits
    );
    if (!params.allowNegativeUnitPrice && unitPriceMinor < 0) {
      throw new Error(`Line item ${idx + 1} unit price cannot be negative.`);
    }
    subtotalBig += BigInt(lineTotalMinor);
    return {
      id: item.id || `li_${idx + 1}`,
      description: desc.slice(0, 240),
      quantity: String(item.quantity).trim(),
      unitPriceMinor,
      lineTotalMinor,
    };
  });

  // Discount (percentage or fixed minor amount)
  let discountBig = 0n;
  if (params.discountKind === 'percent') {
    const pct = parseDecimal(params.discountValue || '0');
    const pctFloat = Number(pct.value) / Math.pow(10, pct.scale);
    if (pctFloat < 0 || pctFloat > 100) {
      throw new Error('Percentage discount must be between 0 and 100.');
    }
    discountBig = multiplyMinorByPercent(subtotalBig, params.discountValue || '0');
  } else if (params.discountKind === 'fixed') {
    const fixedMinor = BigInt(decimalToMinorUnits(params.discountValue || '0', minorDigits));
    if (fixedMinor < 0n) throw new Error('Fixed discount cannot be negative.');
    discountBig = fixedMinor;
  }

  // Never let discount flip sign past absolute subtotal
  const absSubtotal = subtotalBig < 0n ? -subtotalBig : subtotalBig;
  if (discountBig > absSubtotal) {
    discountBig = absSubtotal;
  }
  const signedDiscount = subtotalBig < 0n ? -discountBig : discountBig;
  const taxableBaseBig = subtotalBig - signedDiscount;

  // Configurable tax calculation (no hardcoded jurisdictions)
  let taxBig = 0n;
  if (params.tax.enabled) {
    const rate = parseDecimal(params.tax.ratePercent || '0');
    const rateFloat = Number(rate.value) / Math.pow(10, rate.scale);
    if (rateFloat < 0 || rateFloat > 100) {
      throw new Error('Tax rate must be between 0% and 100%.');
    }
    taxBig = multiplyMinorByPercent(taxableBaseBig, params.tax.ratePercent || '0');
  }

  const totalBig = taxableBaseBig + taxBig;
  const subtotalMinor = Number(subtotalBig);
  const discountMinor = Number(discountBig);
  const taxableBaseMinor = Number(taxableBaseBig);
  const taxMinor = Number(taxBig);
  const totalMinor = Number(totalBig);

  return {
    computedItems,
    totals: {
      currency,
      minorUnitDigits: minorDigits,
      subtotalMinor,
      discountMinor,
      taxableBaseMinor,
      taxMinor,
      totalMinor,
      formatted: {
        subtotal: formatMinorCurrency(subtotalMinor, currency),
        discount: formatMinorCurrency(discountMinor, currency),
        taxableBase: formatMinorCurrency(taxableBaseMinor, currency),
        tax: formatMinorCurrency(taxMinor, currency),
        total: formatMinorCurrency(totalMinor, currency),
      },
    },
  };
}
