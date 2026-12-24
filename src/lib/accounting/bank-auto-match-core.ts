/**
 * src/lib/accounting/bank-auto-match-core.ts   (BA-6)
 *
 * PURE pairing rules behind the existing "Auto-match posted bank entries"
 * button, for the two kinds of posted entry whose source ref does NOT carry a
 * Plaid transaction id:
 *
 *   1. ATM settled days  (`atm-settle:<terminal>:<date>`, ATM books)
 *      The entry is Dr 10300 surcharge / Cr 51000, plus Dr 10300 dispensed /
 *      Cr 10300 dispensed. Its NET cash movement is the surcharge, and the bank
 *      pays the day as separate "DLY SETTLE MVNT - <terminal>" lines (one for
 *      the surcharge, one for the dispensed cash), one to five days later.
 *        - The surcharge line is MATCHED to the entry (the amount equals the
 *          entry's net cash, so gl_post_bank_match accepts it).
 *        - The dispensed line is EXPLAINED by the same entry's dispensed leg.
 *          The database allows one live match per entry, and the leg nets to
 *          zero in 10300, so it is reported as explained, never force-matched.
 *
 *   2. ATM sweeps and distributions  (`atm-sweep:<date>:<to>:<cents>#<n>:<side>`)
 *      Each half of the intercompany pair is matched to its own bank line:
 *      the ATM half to "TRANSFER FROM X6228 TO X<to>" leaving the ATM account,
 *      the Greenway half to the same transfer arriving in the main account.
 *
 * Rules (no guessing, bible rule 3): exact amount and direction, the bank
 * description must name the terminal / destination, the bank date must fall in
 * a short window, every bank line is used at most once, entries are paired
 * oldest first, and ties break on transaction id so the result is the same on
 * every run. Anything that does not pair cleanly stays unmatched and visible.
 */

/** Bank date may trail the ATM day by this many days (weekends + holidays). */
export const ATM_SETTLE_LAG_DAYS = 5;
/** A transfer posts on both accounts within this many days. */
export const SWEEP_LAG_DAYS = 3;

export type AutoBankLine = {
  transactionId: string;
  /** Plaid role of the account the line is on: "atm", "main", ... */
  role: string;
  date: string;
  /** Plaid sign: positive = money OUT. */
  amountCents: number;
  name: string;
  /** True when the line already has a live match (to anything). */
  matched: boolean;
};

export type AtmSettleEntry = {
  journalId: string;
  journalDate: string;
  sourceRef: string;
  /** Net of every 10300 line (ledger sign: + = money in). */
  netCashCents: number;
  /** Each positive (money in) 10300 line on the entry. */
  inLegsCents: number[];
  /** The bank line this entry is already matched to, if any. */
  matchedTransactionId: string | null;
};

export type SweepEntry = {
  journalId: string;
  journalDate: string;
  sourceRef: string;
  /** The bank line this entry is already matched to, if any. */
  matchedTransactionId: string | null;
};

export type AutoPair = {
  journalId: string;
  transactionId: string;
  eventKind: "atm_vault" | "own_transfer" | "owner_draw";
};

export type ExplainedLine = { transactionId: string; date: string; journalId: string; sourceRef: string };

function dayNo(iso: string): number {
  return Math.floor(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000);
}

/** `atm-settle:HG26499:2026-11-01` -> terminal "HG26499", or null. */
export function atmSettleTerminal(ref: string): string | null {
  const m = /^atm-settle:([^:]+):(\d{4}-\d{2}-\d{2})$/.exec(ref ?? "");
  return m ? (m[1] as string).toUpperCase() : null;
}

export type SweepRef = { date: string; to: string; cents: number; occurrence: number; side: "atm" | "greenway" };

/** `atm-sweep:2026-11-02:6048:1722801#1:atm` -> its parts, or null. */
export function parseSweepRef(ref: string): SweepRef | null {
  const m = /^atm-sweep:(\d{4}-\d{2}-\d{2}):(\d{4}):(\d+)#(\d+):(atm|greenway)$/.exec(ref ?? "");
  if (!m) return null;
  const cents = Number(m[3]);
  const occurrence = Number(m[4]);
  if (!Number.isSafeInteger(cents) || cents <= 0 || occurrence < 1) return null;
  return { date: m[1] as string, to: m[2] as string, cents, occurrence, side: m[5] as "atm" | "greenway" };
}

const byDateThenId = (a: AutoBankLine, b: AutoBankLine) =>
  a.date < b.date ? -1 : a.date > b.date ? 1 : a.transactionId < b.transactionId ? -1 : a.transactionId > b.transactionId ? 1 : 0;

/**
 * Pair ATM settled days with the bank's settlement lines. An entry that is
 * already matched keeps its line (it is reserved first and never re-paired);
 * only free entries are paired, and only with free lines. Returned pairs are
 * NEW matches to write.
 */
export function pairAtmSettlements(
  entries: readonly AtmSettleEntry[],
  lines: readonly AutoBankLine[],
): { pairs: AutoPair[]; explained: ExplainedLine[] } {
  const pool = lines.filter((l) => l.role === "atm").slice().sort(byDateThenId);
  const used = new Set<string>(entries.map((e) => e.matchedTransactionId).filter((x): x is string => !!x));
  const pairs: AutoPair[] = [];
  const explained: ExplainedLine[] = [];
  const take = (terminal: string, from: string, ledgerCents: number, freeOnly: boolean): AutoBankLine | null => {
    const start = dayNo(from);
    for (const l of pool) {
      if (used.has(l.transactionId)) continue;
      if (freeOnly && l.matched) continue;
      if (-l.amountCents !== ledgerCents) continue;
      if (!l.name.toUpperCase().includes("SETTLE") || !l.name.toUpperCase().includes(terminal)) continue;
      const gap = dayNo(l.date) - start;
      if (gap < 0 || gap > ATM_SETTLE_LAG_DAYS) continue;
      used.add(l.transactionId);
      return l;
    }
    return null;
  };
  const ordered = entries.slice().sort((a, b) => (a.journalDate < b.journalDate ? -1 : a.journalDate > b.journalDate ? 1 : a.journalId < b.journalId ? -1 : 1));
  for (const e of ordered) {
    const terminal = atmSettleTerminal(e.sourceRef);
    if (!terminal || e.netCashCents <= 0) continue;
    if (!e.matchedTransactionId) {
      const hit = take(terminal, e.journalDate, e.netCashCents, true);
      if (hit) pairs.push({ journalId: e.journalId, transactionId: hit.transactionId, eventKind: "atm_vault" });
    }
    // Every other money-in leg (the dispensed cash) is explained by this entry.
    const legs = e.inLegsCents.slice();
    const i = legs.indexOf(e.netCashCents);
    if (i >= 0) legs.splice(i, 1);
    for (const leg of legs) {
      if (leg <= 0) continue;
      const l = take(terminal, e.journalDate, leg, true);
      if (l) explained.push({ transactionId: l.transactionId, date: l.date, journalId: e.journalId, sourceRef: e.sourceRef });
    }
  }
  return { pairs, explained };
}

/** Pair each posted half of an ATM sweep / distribution with its bank line. */
export function pairSweeps(entries: readonly SweepEntry[], lines: readonly AutoBankLine[]): AutoPair[] {
  const used = new Set<string>(entries.map((e) => e.matchedTransactionId).filter((x): x is string => !!x));
  const out: AutoPair[] = [];
  const parsed = entries
    .map((e) => ({ e, r: parseSweepRef(e.sourceRef) }))
    .filter((x): x is { e: SweepEntry; r: SweepRef } => x.r !== null && !x.e.matchedTransactionId)
    .sort((a, b) => (a.r.date < b.r.date ? -1 : a.r.date > b.r.date ? 1 : a.r.occurrence - b.r.occurrence || (a.e.journalId < b.e.journalId ? -1 : 1)));
  for (const { e, r } of parsed) {
    const role = r.side === "atm" ? "atm" : "main";
    const want = r.side === "atm" ? r.cents : -r.cents; // Plaid sign: out of ATM, into main
    const desc = new RegExp(`^TRANSFER\\s+FROM\\s+X6228\\s+TO\\s+X${r.to}\\s*$`, "i");
    const start = dayNo(r.date);
    const cands = lines
      .filter((l) => l.role === role && !l.matched && !used.has(l.transactionId) && l.amountCents === want && desc.test(l.name.trim()))
      .map((l) => ({ l, gap: Math.abs(dayNo(l.date) - start) }))
      .filter((x) => x.gap <= SWEEP_LAG_DAYS)
      .sort((a, b) => a.gap - b.gap || (a.l.transactionId < b.l.transactionId ? -1 : 1));
    const hit = cands[0]?.l;
    if (!hit) continue;
    used.add(hit.transactionId);
    out.push({
      journalId: e.journalId,
      transactionId: hit.transactionId,
      eventKind: r.to === "6048" ? "own_transfer" : "owner_draw",
    });
  }
  return out;
}
