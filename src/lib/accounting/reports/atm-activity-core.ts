/**
 * src/lib/accounting/reports/atm-activity-core.ts   (ATM-R1 — bible 16 §16.6)
 *
 * Owner request (verbatim, 2026-12-13): "Before we move on to payroll, I would
 * like to add the atm business activity to the reports and to make sure that
 * the atm is fully connected everywhere it needs to be to allow my viewing the
 * atm reports."
 *
 * ATM ACTIVITY — what the machine did (PAI settlements + cash loads) side by
 * side with what reached the ATM business's own books (entity `atm`, source
 * kind `atm`, ref `atm-settle:<TERMINAL>:<date>` — atm-posting-core.ts).
 *
 * Why both: atm-posting-core's header records that the ATM screens once showed
 * figures no journal supported. This report never hides that gap — every day
 * says whether it is booked, waiting as a draft, not filed yet, or before the
 * books cut-over (Sage's era), and the surcharge earned is tied to account
 * 51000 in the ledger. PURE: no I/O. Money in integer cents (rule 8); dates are
 * PAI's own settlement / load dates (Pacific business days, rule 9).
 */

import { atmSettlementSourceRef, ACCOUNT_ATM_SURCHARGE_INCOME } from "@/lib/atm/atm-posting-core";

export type AtmSettlementFact = {
  settlementDate: string; // YYYY-MM-DD
  terminalId: string;
  totalTrx: number | null;
  withdrawalTrx: number | null;
  dispensedCents: number | null; // terminal_transaction_cents
  surchargeCents: number | null;
};

export type AtmLoadFact = { loadDate: string | null; cashLoadCents: number };

/** One ATM journal as the books hold it (gl_journals, entity atm, source_kind atm). */
export type AtmJournalFact = { sourceRef: string; status: string; journalNo: number | null };

/** A posted ledger line on 51000 for the atm entity (credit = income). */
export type AtmIncomeLine = { journal_date: string; debit_cents: number; credit_cents: number };

export type AtmBookState = "booked" | "draft" | "not_filed" | "before_cutover" | "cannot_file";

export const BOOK_STATE_LABEL: Record<AtmBookState, string> = {
  booked: "In the books",
  draft: "Waiting for your approval",
  not_filed: "Not filed yet",
  before_cutover: "Sage era (before cut-over)",
  cannot_file: "Missing figures",
};

export type AtmGroupBy = "day" | "month";

export type AtmRow = {
  key: string;
  from: string;
  to: string;
  days: number;
  transactions: number;
  withdrawals: number;
  dispensedCents: number;
  surchargeCents: number;
  loadedCents: number;
  loads: number;
  /** Day rows: the state. Month rows: the worst state inside the month. */
  state: AtmBookState;
  counts: Record<AtmBookState, number>;
  journalNo: number | null;
};

export type AtmActivity = {
  rows: AtmRow[];
  totals: Omit<AtmRow, "key" | "from" | "to" | "state" | "journalNo">;
  avgWithdrawalCents: number;
  avgSurchargeCents: number;
  /** Surcharge on days that are posted (what the books SHOULD show). */
  bookedSurchargeCents: number;
  /** Surcharge the machine earned on or after cut-over that is not in the books. */
  unbookedSurchargeCents: number;
  /** Net credits to 51000 for the atm entity in the period (what the books DO show). */
  ledgerSurchargeCents: number | null;
  ties: boolean | null;
  problems: string[];
};

const zeroCounts = (): Record<AtmBookState, number> => ({ booked: 0, draft: 0, not_filed: 0, before_cutover: 0, cannot_file: 0 });

/** Worst-first, so a month row shows what needs attention. */
const SEVERITY: AtmBookState[] = ["cannot_file", "not_filed", "draft", "booked", "before_cutover"];

export function bookStateFor(
  s: AtmSettlementFact,
  cutover: string | null,
  journals: ReadonlyMap<string, AtmJournalFact>,
): { state: AtmBookState; journalNo: number | null } {
  const j = journals.get(atmSettlementSourceRef(s.terminalId, s.settlementDate));
  if (j && (j.status === "posted" || j.status === "reversed")) return { state: j.status === "posted" ? "booked" : "not_filed", journalNo: j.journalNo };
  if (j && j.status === "draft") return { state: "draft", journalNo: j.journalNo };
  if (cutover && s.settlementDate < cutover) return { state: "before_cutover", journalNo: null };
  if (s.surchargeCents === null || s.dispensedCents === null) return { state: "cannot_file", journalNo: null };
  return { state: "not_filed", journalNo: null };
}

function lastDayOfMonth(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
}

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export function defaultAtmGroupBy(from: string, to: string): AtmGroupBy {
  return daysBetween(from, to) > 62 ? "month" : "day";
}

export function buildAtmActivity(input: {
  settlements: readonly AtmSettlementFact[];
  loads: readonly AtmLoadFact[];
  journals: readonly AtmJournalFact[];
  incomeLines: readonly AtmIncomeLine[] | null;
  cutover: string | null;
  from: string;
  to: string;
  groupBy: AtmGroupBy;
}): AtmActivity {
  const { from, to, groupBy, cutover } = input;
  const jmap = new Map<string, AtmJournalFact>();
  for (const j of input.journals) {
    const prev = jmap.get(j.sourceRef);
    // A posted entry outranks a reversed one for the same day (re-filed after a reversal).
    if (!prev || prev.status !== "posted") jmap.set(j.sourceRef, j);
  }
  const keyOf = (d: string) => (groupBy === "month" ? d.slice(0, 7) : d);
  const rows = new Map<string, AtmRow>();
  const row = (d: string): AtmRow => {
    const k = keyOf(d);
    let r = rows.get(k);
    if (!r) {
      const rf = groupBy === "month" ? (`${k}-01` < from ? from : `${k}-01`) : k;
      const rtRaw = groupBy === "month" ? lastDayOfMonth(k) : k;
      r = { key: k, from: rf, to: rtRaw > to ? to : rtRaw, days: 0, transactions: 0, withdrawals: 0, dispensedCents: 0, surchargeCents: 0, loadedCents: 0, loads: 0, state: "before_cutover", counts: zeroCounts(), journalNo: null };
      rows.set(k, r);
    }
    return r;
  };

  const problems: string[] = [];
  let bookedSurcharge = 0;
  let unbookedSurcharge = 0;
  const seen = new Set<string>();
  for (const s of input.settlements) {
    if (s.settlementDate < from || s.settlementDate > to) continue;
    const dup = `${s.terminalId.trim().toUpperCase()}|${s.settlementDate}`;
    if (seen.has(dup)) continue;
    seen.add(dup);
    const r = row(s.settlementDate);
    const st = bookStateFor(s, cutover, jmap);
    r.days += 1;
    r.transactions += s.totalTrx ?? 0;
    r.withdrawals += s.withdrawalTrx ?? 0;
    r.dispensedCents += s.dispensedCents ?? 0;
    r.surchargeCents += s.surchargeCents ?? 0;
    r.counts[st.state] += 1;
    if (groupBy === "day") r.journalNo = st.journalNo;
    if (st.state === "booked") bookedSurcharge += s.surchargeCents ?? 0;
    if (st.state === "not_filed" || st.state === "draft" || st.state === "cannot_file") unbookedSurcharge += s.surchargeCents ?? 0;
  }
  for (const l of input.loads) {
    if (!l.loadDate || l.loadDate < from || l.loadDate > to) continue;
    const r = row(l.loadDate);
    r.loadedCents += l.cashLoadCents;
    r.loads += 1;
  }

  const out = [...rows.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
  for (const r of out) {
    const worst = SEVERITY.find((s) => r.counts[s] > 0);
    r.state = worst ?? "before_cutover";
    if (r.days === 0) r.state = "before_cutover";
  }

  const totals = { days: 0, transactions: 0, withdrawals: 0, dispensedCents: 0, surchargeCents: 0, loadedCents: 0, loads: 0, counts: zeroCounts() };
  for (const r of out) {
    totals.days += r.days;
    totals.transactions += r.transactions;
    totals.withdrawals += r.withdrawals;
    totals.dispensedCents += r.dispensedCents;
    totals.surchargeCents += r.surchargeCents;
    totals.loadedCents += r.loadedCents;
    totals.loads += r.loads;
    for (const k of Object.keys(totals.counts) as AtmBookState[]) totals.counts[k] += r.counts[k];
  }

  let ledger: number | null = null;
  if (input.incomeLines) {
    ledger = 0;
    for (const l of input.incomeLines) {
      if (l.journal_date < from || l.journal_date > to) continue;
      ledger += l.credit_cents - l.debit_cents;
    }
  }
  const ties = ledger === null ? null : ledger === bookedSurcharge;
  if (ledger === null) problems.push(`The ATM business's income account (${ACCOUNT_ATM_SURCHARGE_INCOME}) could not be read just now, so the books tie-out is not shown.`);
  else if (!ties) problems.push(`The books show surcharge income that does not match the days filed (${ACCOUNT_ATM_SURCHARGE_INCOME} differs from the booked days). Open the ATM ledger to see the entries behind it.`);
  if (totals.counts.cannot_file > 0) problems.push(`${totals.counts.cannot_file} day(s) are missing a surcharge or dispensed figure from PAI and cannot be filed until the next sync fills them in.`);

  return {
    rows: out,
    totals,
    avgWithdrawalCents: totals.withdrawals ? Math.round(totals.dispensedCents / totals.withdrawals) : 0,
    avgSurchargeCents: totals.withdrawals ? Math.round(totals.surchargeCents / totals.withdrawals) : 0,
    bookedSurchargeCents: bookedSurcharge,
    unbookedSurchargeCents: unbookedSurcharge,
    ledgerSurchargeCents: ledger,
    ties,
    problems,
  };
}

export function atmRowLabel(r: AtmRow, groupBy: AtmGroupBy): string {
  if (groupBy === "month") {
    const [y, m] = r.key.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  }
  const [y, m, d] = r.key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

function cell(s: string): string {
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
const dollars = (c: number) => (c / 100).toFixed(2);

export function atmActivityToCsv(a: AtmActivity, periodLabel: string, groupBy: AtmGroupBy): string {
  const lines = [
    `ATM Activity,${cell(periodLabel)}`,
    [groupBy === "day" ? "Day" : "Month", "Transactions", "Withdrawals", "Cash dispensed", "Surcharge earned", "Cash loaded", "Loads", "In the books"].join(","),
  ];
  for (const r of a.rows) {
    lines.push([r.key, r.transactions, r.withdrawals, dollars(r.dispensedCents), dollars(r.surchargeCents), dollars(r.loadedCents), r.loads, cell(BOOK_STATE_LABEL[r.state])].join(","));
  }
  const t = a.totals;
  lines.push(["Total", t.transactions, t.withdrawals, dollars(t.dispensedCents), dollars(t.surchargeCents), dollars(t.loadedCents), t.loads, ""].join(","));
  lines.push(`Surcharge in the books (${ACCOUNT_ATM_SURCHARGE_INCOME}),${a.ledgerSurchargeCents === null ? "unavailable" : dollars(a.ledgerSurchargeCents)}`);
  lines.push(`Surcharge not yet filed,${dollars(a.unbookedSurchargeCents)}`);
  return lines.join("\r\n") + "\r\n";
}
