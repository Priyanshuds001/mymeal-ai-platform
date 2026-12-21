/**
 * Invoice numbers and lines (spec 010 AC-SUB-13). An invoice is never edited; a correction is a new document.
 * Tax lines wait for the business details in "Needs from you" (legal name, GSTIN, tax rate and service code).
 */
import { KIND_LABEL, formatRupees, type BillingKind } from "./plans";

/** INV-0412. The sequence is gap-free and kept by the database; this only writes it. */
export function invoiceNumber(sequence: number): string {
  if (!Number.isInteger(sequence) || sequence < 1) throw new Error("invoice_sequence_invalid");
  return `INV-${String(sequence).padStart(4, "0")}`;
}

/** Reads the sequence back from a number, or null when it is not one of ours. */
export function sequenceOf(number: string): number | null {
  const m = /^INV-(\d{4,})$/.exec(number);
  return m ? Number(m[1]) : null;
}

export interface InvoiceLine {
  description: string;
  amountPaise: number;
}

export function invoiceLines(kind: BillingKind, periodFrom: string, periodTo: string, amountPaise: number): InvoiceLine[] {
  return [{ description: `MyMeal AI ${KIND_LABEL[kind].toLowerCase()} plan, ${periodFrom} to ${periodTo}`, amountPaise }];
}

const SHORT = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", day: "numeric", month: "short" });
/** "14 Dec · ₹1,500", the row under Invoices on the Subscription screen. */
export const invoiceRow = (issuedOnIso: string, amountPaise: number): string => `${SHORT.format(new Date(`${issuedOnIso}T00:00:00Z`))} · ${formatRupees(amountPaise)}`;
