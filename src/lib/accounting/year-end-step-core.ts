/**
 * GW-134: what the year-end step shows before it is pressed. PURE.
 * The database decides (gl_year_end_preview, 0403); this only puts its answer
 * in words. An answer it cannot read is a refusal, never "ready".
 */
export const YEAR_END_PHRASE = "START THE 2027 BOOKS";

export type YearEndKindRow = { books: string; kind: string; posted: number; drafts: number };
export type YearEndBalance = { books: string; account: string; cents: number };
export type YearEndView = {
  state: "done" | "ready" | "waiting" | "unreadable";
  headline: string;
  clears: string[];
  keeps: string[];
  blockers: string[];
  kinds: YearEndKindRow[];
  balances: YearEndBalance[];
};

const n = (v: unknown): number | null => {
  const x = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof x === "number" && Number.isSafeInteger(x) && x >= 0 ? x : null;
};
const many = (c: number, one: string, more: string) => `${c.toLocaleString("en-US")} ${c === 1 ? one : more}`;
export const mdy = (iso: unknown): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ""));
  return m ? `${m[2]}/${m[3]}/${m[1]}` : "an unknown day";
};

const unreadable = (why: string): YearEndView => ({ state: "unreadable", headline: `The preview could not be read, so nothing can be pressed. ${why}`.trim(), clears: [], keeps: [], blockers: [], kinds: [], balances: [] });

export function yearEndView(raw: unknown): YearEndView {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return unreadable("");
  const r = raw as Record<string, unknown>;
  if (r.done === true) {
    const was = n((r.summary as Record<string, unknown> | null)?.entries);
    return { ...unreadable(""), state: "done", headline: `Done on ${mdy(r.ran_at)}. The books start on ${mdy(r.opens_on)}.${was === null ? "" : ` ${many(was, "practice entry is", "practice entries are")} in the archive.`}` };
  }
  const entries = n(r.entries), posted = n(r.posted), drafts = n(r.drafts), matches = n(r.bank_matches), recs = n(r.reconciliations), kept = n(r.kept_2027), rows = n(r.kept_opening_rows);
  if (r.done !== false || entries === null || posted === null || drafts === null || matches === null || recs === null || kept === null || rows === null || !Array.isArray(r.blockers)) return unreadable("A figure is missing.");
  if (posted + drafts !== entries) return unreadable("The counts do not add up.");
  const blockers = r.blockers.map(String).filter((b) => b.trim() !== "");
  if (blockers.length !== r.blockers.length) return unreadable("A reason is blank.");
  return {
    state: blockers.length ? "waiting" : "ready",
    headline: blockers.length ? "Not yet. The database will refuse this until:" : "Everything is ready. Read the lists below before you press it.",
    clears: [
      entries === 0 ? "No practice entries." : `${many(entries, "practice entry", "practice entries")} dated ${mdy(r.first_day)} to ${mdy(r.last_day)}: ${posted.toLocaleString("en-US")} posted, ${drafts.toLocaleString("en-US")} waiting.`,
      `${many(matches, "bank match", "bank matches")} and ${many(recs, "reconciliation", "reconciliations")} made against them.`,
    ],
    keeps: [
      "Every sale, delivery, count, lot, payroll run, bank line and receipt.",
      "The chart of accounts, rules and settings.",
      `${many(rows, "opening balance line", "opening balance lines")} on the worksheet.`,
      `${many(kept, "entry", "entries")} already dated in 2027.`,
      "A full copy of everything cleared, with every line. It can be read but not changed.",
    ],
    blockers,
    kinds: Array.isArray(r.by_kind) ? (r.by_kind as YearEndKindRow[]) : [],
    balances: Array.isArray(r.practice_balances) ? (r.practice_balances as YearEndBalance[]) : [],
  };
}

/** Same rule as the database: the exact words, spaces around them ignored. */
export function yearEndPhraseOk(typed: unknown): boolean {
  return String(typed ?? "").trim() === YEAR_END_PHRASE;
}

export function __runYearEndStepTests(): { passed: number; failed: number } {
  let passed = 0;
  const ok = (what: string, c: boolean) => {
    if (!c) throw new Error(`year-end-step-core: ${what}`);
    passed++;
  };
  const base = { done: false, opens_on: "2027-01-01", entries: 5, posted: 4, drafts: 1, first_day: "2026-11-05", last_day: "2026-12-31", bank_matches: 0, reconciliations: 1, kept_2027: 1, kept_opening_rows: 0, by_kind: [], practice_balances: [], blockers: [] as string[] };
  const v = yearEndView(base);
  ok("ready", v.state === "ready" && v.clears[0] === "5 practice entries dated 11/05/2026 to 12/31/2026: 4 posted, 1 waiting.");
  ok("singular", v.clears[1] === "0 bank matches and 1 reconciliation made against them." && v.keeps[3] === "1 entry already dated in 2027.");
  const w = yearEndView({ ...base, blockers: ["Today is 12/25/2026."] });
  ok("waiting shows the reason", w.state === "waiting" && w.blockers.length === 1);
  ok("numbers as text are read", yearEndView({ ...base, entries: "5" }).state === "ready");
  ok("a missing figure is not zero", yearEndView({ ...base, kept_2027: null }).state === "unreadable");
  ok("counts must add up", yearEndView({ ...base, drafts: 2 }).state === "unreadable");
  ok("missing reasons are not 'no reasons'", yearEndView({ ...base, blockers: null }).state === "unreadable");
  ok("a blank reason still stops it", yearEndView({ ...base, blockers: [" "] }).state === "unreadable");
  ok("nothing at all", yearEndView(null).state === "unreadable" && yearEndView([]).state === "unreadable");
  const d = yearEndView({ done: true, ran_at: "2027-01-02T17:00:00Z", opens_on: "2027-01-01", summary: { entries: 18000 } });
  ok("done", d.state === "done" && d.headline === "Done on 01/02/2027. The books start on 01/01/2027. 18,000 practice entries are in the archive.");
  ok("empty books", yearEndView({ ...base, entries: 0, posted: 0, drafts: 0 }).clears[0] === "No practice entries.");
  ok("phrase", yearEndPhraseOk(` ${YEAR_END_PHRASE} `) && !yearEndPhraseOk("start the 2027 books") && !yearEndPhraseOk(null));
  return { passed, failed: 0 };
}
