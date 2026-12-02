/** Mirrors biz_documents_before_write (the DB is the source of truth). Amounts in agorot. */
export type DocLine = { description: string; qty: number; unit_price: number };

const roundHalfAway = (n: number) => Math.sign(n) * Math.round(Math.abs(n));

export function docTotals(items: DocLine[], discount: number, vatExempt: boolean, vatRate = 0.18) {
  const raw = items.reduce((s, i) => s + i.qty * i.unit_price, 0);
  const subtotal = Math.max(roundHalfAway(raw) - discount, 0);
  const vat = vatExempt ? 0 : roundHalfAway(subtotal * vatRate);
  return { subtotal, vat, total: subtotal + vat };
}

export const shekelFmt = (agorot: number, locale: string) =>
  new Intl.NumberFormat(locale === "ar" ? "ar-IL-u-nu-latn" : `${locale}-IL`, { style: "currency", currency: "ILS", maximumFractionDigits: 2 }).format(agorot / 100);

export const minutesFmt = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
