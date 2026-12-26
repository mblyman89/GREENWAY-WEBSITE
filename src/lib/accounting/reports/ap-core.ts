/**
 * src/lib/accounting/reports/ap-core.ts   (PR-6 — bible 16 §16.6 "What you owe")
 *
 * OPEN BILLS, REBUILT FROM THE LEDGER. Every report about what Greenway owes is
 * built from posted lines on Accounts Payable (30000), never from a second
 * definition of "owed". Lines are grouped into documents:
 *
 *   manifest:<n>        the vendor bill (the accepted manifest IS the invoice)
 *   vendor-pay:<id>     a payment; its memo names the manifest it pays, so it
 *                       is applied to that bill ("… — <vendor> manifest <n>")
 *   check-paid:<id>     a paper check; each line names the bill it pays
 *   freight:<…>         a freight bill owed to a carrier
 *   anything else       kept as its own line under "Other", so the total ties
 *
 * TIE-OUT: the open documents add to the 30000 balance on the as-of date, to
 * the cent, or the report says so. Aging counts days since the BILL DATE
 * (there are no payment terms on file yet; the page says so plainly).
 *
 * Pure. Integer cents. Read-only.
 */

import { ACCESSORY_BILL_PREFIX } from "@/lib/accounting/accessory-bill-core";
import { billKeyFromLine } from "@/lib/accounting/vendor-check-core";

export const AP_ACCOUNT = "30000";

export type ApLine = {
  journal_date: string;
  journal_no: number;
  source_ref: string | null;
  memo: string | null;
  description: string | null;
  debit_cents: number;
  credit_cents: number;
};

export type ApDocKind = "bill" | "freight" | "payment" | "other";

export type ApDoc = {
  key: string;
  kind: ApDocKind;
  vendor: string;
  /** The invoice / manifest number when there is one. */
  ref: string;
  /** Date of the first charge (the bill date); for an unapplied payment, the payment date. */
  date: string;
  billedCents: number;
  paidCents: number;
  /** billed − paid. Positive = still owed. */
  openCents: number;
  ageDays: number;
  bucket: AgingBucket;
  lastPaymentDate: string | null;
};

export type AgingBucket = "current" | "d31_60" | "d61_90" | "over_90";
export const AGING_BUCKETS: { key: AgingBucket; label: string; short: string }[] = [
  { key: "current", label: "0 – 30 days", short: "0–30" },
  { key: "d31_60", label: "31 – 60 days", short: "31–60" },
  { key: "d61_90", label: "61 – 90 days", short: "61–90" },
  { key: "over_90", label: "Over 90 days", short: "90+" },
];

export function bucketFor(ageDays: number): AgingBucket {
  if (ageDays <= 30) return "current";
  if (ageDays <= 60) return "d31_60";
  if (ageDays <= 90) return "d61_90";
  return "over_90";
}

function dayNo(d: string): number {
  return Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))) / 86_400_000;
}
export function daysBetween(from: string, to: string): number {
  return Math.max(0, Math.round(dayNo(to) - dayNo(from)));
}

const BILL_MEMO = /^Bill\s+—\s+(.+?)\s+—\s+invoice\s+(.+)$/;
const PAY_MEMO = /^Vendor payment\s*(?:\([^)]*\))?\s+—\s+(.+?)\s+manifest\s+(\S+)\s*$/;
const FREIGHT_OWED = /^Owed to\s+(.+?)\.?$/;

const OPENING_KEY = "opening-balance:greenway";
const BEFORE_BOOKS = "Bills from before these books";

/** Which document a line belongs to, and what it tells us about the vendor. */
export function classifyApLine(l: ApLine): { key: string; kind: ApDocKind; vendor: string | null; ref: string } {
  const ref = (l.source_ref ?? "").trim();
  const memo = (l.memo ?? "").trim();
  if (ref.startsWith("manifest:")) {
    const n = ref.slice("manifest:".length);
    const m = BILL_MEMO.exec(memo);
    return { key: `manifest:${n}`, kind: "bill", vendor: m ? m[1].trim() : null, ref: n };
  }
  // GW-053: a paper invoice for accessories. Its reference is an id, so the number comes from the memo.
  if (ref.startsWith(ACCESSORY_BILL_PREFIX)) {
    const m = BILL_MEMO.exec(memo);
    return { key: ref, kind: "bill", vendor: m ? m[1].trim() : null, ref: m ? m[2].trim() : "" };
  }
  const paid = billKeyFromLine(l.description);
  if (ref.startsWith("vendor-pay:") && !paid) {
    const m = PAY_MEMO.exec(memo);
    if (m) return { key: `manifest:${m[2]}`, kind: "payment", vendor: m[1].trim(), ref: m[2] };
    return { key: ref, kind: "payment", vendor: null, ref: "" };
  }
  if (paid) {
    // Bills from before these books are one figure inside the opening balance.
    if (paid.startsWith("sage:")) return { key: OPENING_KEY, kind: "payment", vendor: BEFORE_BOOKS, ref: "" };
    return { key: paid, kind: "payment", vendor: null, ref: paid.startsWith(ACCESSORY_BILL_PREFIX) ? "" : paid.replace(/^manifest:/, "") };
  }
  if (ref === OPENING_KEY) return { key: ref, kind: "other", vendor: BEFORE_BOOKS, ref: "Opening balance" };
  if (ref.startsWith("freight:")) {
    const m = FREIGHT_OWED.exec((l.description ?? "").trim());
    const parts = ref.split(":");
    return { key: ref, kind: "freight", vendor: m ? m[1].trim() : parts[2] ?? null, ref: parts[1] ?? "" };
  }
  return { key: ref || `journal:${l.journal_no}`, kind: "other", vendor: null, ref: ref || `Journal ${l.journal_no}` };
}

export type ApReport = {
  asOf: string;
  docs: ApDoc[]; // open documents only (openCents ≠ 0), oldest first
  ledgerBalanceCents: number; // 30000 credit balance on the as-of date (owed = positive)
  openTotalCents: number;
  ties: boolean;
  problems: string[];
};

export function buildOpenBills(lines: readonly ApLine[], asOf: string): ApReport {
  type Acc = { key: string; kind: ApDocKind; vendor: string | null; ref: string; firstCharge: string | null; firstAny: string; billed: number; paid: number; lastPay: string | null };
  const docs = new Map<string, Acc>();
  let ledger = 0;
  for (const l of lines) {
    if (l.journal_date > asOf) continue;
    const owed = Math.trunc(l.credit_cents) - Math.trunc(l.debit_cents); // credit increases what we owe
    ledger += owed;
    const c = classifyApLine(l);
    let d = docs.get(c.key);
    if (!d) {
      d = { key: c.key, kind: c.kind, vendor: null, ref: c.ref, firstCharge: null, firstAny: l.journal_date, billed: 0, paid: 0, lastPay: null };
      docs.set(c.key, d);
    }
    // A bill's own memo names the vendor best; a payment fills in only if nothing else has.
    if (c.vendor && (!d.vendor || c.kind === "bill")) d.vendor = c.vendor;
    if (c.ref && !d.ref) d.ref = c.ref;
    if (c.kind !== "payment" && d.kind === "payment") d.kind = c.kind;
    if (l.journal_date < d.firstAny) d.firstAny = l.journal_date;
    if (owed > 0) {
      d.billed += owed;
      if (!d.firstCharge || l.journal_date < d.firstCharge) d.firstCharge = l.journal_date;
    } else if (owed < 0) {
      d.paid += -owed;
      if (c.kind === "payment" && (!d.lastPay || l.journal_date > d.lastPay)) d.lastPay = l.journal_date;
    }
  }

  // A practice-month bill paid later is owed inside the opening balance, not a credit.
  const opening = docs.get(OPENING_KEY);
  if (opening) for (const [k, d] of docs) if (d.kind === "payment" && d.billed === 0 && (k.startsWith("manifest:") || k.startsWith(ACCESSORY_BILL_PREFIX))) { opening.paid += d.paid; docs.delete(k); }

  const out: ApDoc[] = [];
  for (const d of docs.values()) {
    const open = d.billed - d.paid;
    if (open === 0) continue;
    const date = d.firstCharge ?? d.firstAny;
    const age = daysBetween(date, asOf);
    out.push({
      key: d.key,
      kind: d.kind,
      vendor: d.vendor ?? (d.kind === "other" ? "Other (not tied to a vendor bill)" : "Unknown vendor"),
      ref: d.ref,
      date,
      billedCents: d.billed,
      paidCents: d.paid,
      openCents: open,
      ageDays: age,
      bucket: bucketFor(age),
      lastPaymentDate: d.lastPay,
    });
  }
  out.sort((a, b) => a.date.localeCompare(b.date) || a.vendor.localeCompare(b.vendor) || a.ref.localeCompare(b.ref));

  const openTotal = out.reduce((s, d) => s + d.openCents, 0);
  const problems: string[] = [];
  if (openTotal !== ledger) {
    problems.push(`The open bills add to a different amount than Accounts Payable on the books (off by ${(Math.abs(openTotal - ledger) / 100).toFixed(2)} dollars). Do not rely on this report until it is fixed.`);
  }
  const overpaid = out.filter((d) => d.openCents < 0);
  if (overpaid.length > 0) {
    problems.push(
      `${overpaid.length} ${overpaid.length === 1 ? "payment is" : "payments are"} more than the bill ${overpaid.length === 1 ? "it pays" : "they pay"}, or not matched to a bill. ${overpaid.length === 1 ? "It shows" : "They show"} as a negative amount (a credit with that vendor).`,
    );
  }
  return { asOf, docs: out, ledgerBalanceCents: ledger, openTotalCents: openTotal, ties: openTotal === ledger, problems };
}

// ---------------------------------------------------------------------------
// AGING SUMMARY — one row per vendor, one column per bucket (QuickBooks A/P Aging Summary)
// ---------------------------------------------------------------------------

export type AgingRow = { vendor: string; buckets: Record<AgingBucket, number>; totalCents: number; billCount: number; oldestDays: number };

export function agingByVendor(r: ApReport): { rows: AgingRow[]; totals: Record<AgingBucket, number>; totalCents: number } {
  const map = new Map<string, AgingRow>();
  for (const d of r.docs) {
    let row = map.get(d.vendor);
    if (!row) {
      row = { vendor: d.vendor, buckets: { current: 0, d31_60: 0, d61_90: 0, over_90: 0 }, totalCents: 0, billCount: 0, oldestDays: 0 };
      map.set(d.vendor, row);
    }
    row.buckets[d.bucket] += d.openCents;
    row.totalCents += d.openCents;
    row.billCount += 1;
    row.oldestDays = Math.max(row.oldestDays, d.ageDays);
  }
  const rows = [...map.values()].sort((a, b) => b.totalCents - a.totalCents || a.vendor.localeCompare(b.vendor));
  const totals = { current: 0, d31_60: 0, d61_90: 0, over_90: 0 } as Record<AgingBucket, number>;
  for (const row of rows) for (const b of AGING_BUCKETS) totals[b.key] += row.buckets[b.key];
  return { rows, totals, totalCents: rows.reduce((s, x) => s + x.totalCents, 0) };
}

// ---------------------------------------------------------------------------
// VENDOR BALANCE — owed now, plus what was billed and paid in the period
// ---------------------------------------------------------------------------

export type VendorBalanceRow = { vendor: string; billedInPeriodCents: number; paidInPeriodCents: number; owedCents: number; openBills: number };

export function vendorBalances(lines: readonly ApLine[], from: string, to: string): { rows: VendorBalanceRow[]; totals: Omit<VendorBalanceRow, "vendor">; ties: boolean; ledgerBalanceCents: number } {
  const open = buildOpenBills(lines, to);
  // Vendor per document key, so payments land on the bill's vendor.
  const vendorOf = new Map<string, string>();
  for (const l of lines) {
    const c = classifyApLine(l);
    if (c.vendor && (c.kind === "bill" || !vendorOf.has(c.key))) vendorOf.set(c.key, c.vendor);
  }
  const map = new Map<string, VendorBalanceRow>();
  const get = (v: string) => {
    let row = map.get(v);
    if (!row) {
      row = { vendor: v, billedInPeriodCents: 0, paidInPeriodCents: 0, owedCents: 0, openBills: 0 };
      map.set(v, row);
    }
    return row;
  };
  for (const l of lines) {
    if (l.journal_date < from || l.journal_date > to) continue;
    const c = classifyApLine(l);
    const v = vendorOf.get(c.key) ?? (c.kind === "other" ? "Other (not tied to a vendor bill)" : "Unknown vendor");
    const owed = Math.trunc(l.credit_cents) - Math.trunc(l.debit_cents);
    if (owed > 0) get(v).billedInPeriodCents += owed;
    else get(v).paidInPeriodCents += -owed;
  }
  for (const d of open.docs) {
    const row = get(d.vendor);
    row.owedCents += d.openCents;
    row.openBills += 1;
  }
  const rows = [...map.values()].filter((r) => r.owedCents !== 0 || r.billedInPeriodCents !== 0 || r.paidInPeriodCents !== 0).sort((a, b) => b.owedCents - a.owedCents || a.vendor.localeCompare(b.vendor));
  const totals = rows.reduce(
    (t, r) => ({ billedInPeriodCents: t.billedInPeriodCents + r.billedInPeriodCents, paidInPeriodCents: t.paidInPeriodCents + r.paidInPeriodCents, owedCents: t.owedCents + r.owedCents, openBills: t.openBills + r.openBills }),
    { billedInPeriodCents: 0, paidInPeriodCents: 0, owedCents: 0, openBills: 0 },
  );
  return { rows, totals, ties: totals.owedCents === open.ledgerBalanceCents, ledgerBalanceCents: open.ledgerBalanceCents };
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

function cell(v: string | number): string {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function usd(c: number): string {
  const a = Math.abs(c);
  return `${c < 0 ? "-" : ""}${Math.floor(a / 100)}.${String(a % 100).padStart(2, "0")}`;
}
function csv(rows: (string | number)[][]): string {
  return rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

export function agingToCsv(r: ApReport, label: string): string {
  const a = agingByVendor(r);
  const out: (string | number)[][] = [["Greenway Marijuana"], ["A/P Aging Summary"], [label], [], ["Vendor", ...AGING_BUCKETS.map((b) => b.label), "Total"]];
  for (const row of a.rows) out.push([row.vendor, ...AGING_BUCKETS.map((b) => usd(row.buckets[b.key])), usd(row.totalCents)]);
  out.push(["TOTAL", ...AGING_BUCKETS.map((b) => usd(a.totals[b.key])), usd(a.totalCents)]);
  return csv(out);
}

export function unpaidBillsToCsv(r: ApReport, label: string): string {
  const out: (string | number)[][] = [["Greenway Marijuana"], ["Unpaid Bills"], [label], [], ["Vendor", "Invoice / manifest", "Bill date", "Days old", "Billed", "Paid", "Still owed"]];
  for (const d of r.docs) out.push([d.vendor, d.ref, d.date, d.ageDays, usd(d.billedCents), usd(d.paidCents), usd(d.openCents)]);
  out.push(["TOTAL", "", "", "", "", "", usd(r.openTotalCents)]);
  return csv(out);
}

export function vendorBalanceToCsv(v: ReturnType<typeof vendorBalances>, label: string): string {
  const out: (string | number)[][] = [["Greenway Marijuana"], ["Vendor Balance"], [label], [], ["Vendor", "Billed in period", "Paid in period", "Owed now", "Open bills"]];
  for (const r of v.rows) out.push([r.vendor, usd(r.billedInPeriodCents), usd(r.paidInPeriodCents), usd(r.owedCents), r.openBills]);
  out.push(["TOTAL", usd(v.totals.billedInPeriodCents), usd(v.totals.paidInPeriodCents), usd(v.totals.owedCents), v.totals.openBills]);
  return csv(out);
}
