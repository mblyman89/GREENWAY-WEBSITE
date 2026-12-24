/**
 * src/lib/accounting/repeating-entries-core.ts   (pure: no database, no React)   GAPS-1
 *
 * Michael, 2026-12-24: "I want the order to be finish the remaining pieces, the
 * eight places you outlined."
 * This is the fifth: Sage's "recurring entries" and QuickBooks' "memorized
 * transactions". An entry that is the same every month is typed once. When its
 * day comes round it waits in a list; one press makes the DRAFT. Nothing is made
 * on its own and nothing here posts: the owner approves it like any other draft.
 *
 * One month can never be made twice: each draft carries the reference
 * repeat:<id>:<month>, and the ledger refuses a second entry with the same one.
 */
import { dollarsToCents, isEntityCode, type EntityCode } from "./ledger-core";

export type RepeatEvery = 1 | 3 | 12;
export type RepeatLine = { accountCode: string; /** + debit, − credit */ amountCents: number; description: string | null };
export type RepeatingEntry = {
  id: string;
  name: string;
  entityCode: EntityCode;
  memo: string;
  /** 1 to 31. A short month uses its last day. */
  day: number;
  every: RepeatEvery;
  /** First month, YYYY-MM. */
  start: string;
  /** Last month, or null to keep going. */
  end: string | null;
  lines: RepeatLine[];
  active: boolean;
  /** Months already dealt with: "made" or "skipped". */
  handled: Record<string, "made" | "skipped">;
};

export const EVERY_LABELS: Readonly<Record<RepeatEvery, string>> = { 1: "Every month", 3: "Every 3 months", 12: "Once a year" };
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export function parseRepeatingEntries(raw: unknown): RepeatingEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: RepeatingEntry[] = [];
  for (const v of raw) {
    if (!v || typeof v !== "object") continue;
    const o = v as Record<string, unknown>;
    const lines = Array.isArray(o.lines) ? (o.lines as Record<string, unknown>[]).filter((l) => l && typeof l.accountCode === "string" && Number.isSafeInteger(l.amountCents)).map((l) => ({ accountCode: String(l.accountCode), amountCents: Number(l.amountCents), description: typeof l.description === "string" ? l.description : null })) : [];
    const every = Number(o.every);
    if (typeof o.id !== "string" || typeof o.start !== "string" || !MONTH.test(o.start) || ![1, 3, 12].includes(every) || lines.length < 2) continue;
    const entityCode = String(o.entityCode ?? "");
    if (!isEntityCode(entityCode)) continue;
    const handled: Record<string, "made" | "skipped"> = {};
    for (const [k, h] of Object.entries((o.handled as Record<string, unknown>) ?? {})) if (MONTH.test(k) && (h === "made" || h === "skipped")) handled[k] = h;
    out.push({
      id: o.id, name: String(o.name ?? ""), entityCode, memo: String(o.memo ?? ""), day: Math.min(31, Math.max(1, Number(o.day) || 1)), every: every as RepeatEvery,
      start: o.start, end: typeof o.end === "string" && MONTH.test(o.end) ? o.end : null, lines, active: o.active !== false, handled,
    });
  }
  return out;
}

function addMonths(month: string, n: number): string {
  const total = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

/** The date of this entry in a month; a short month uses its last day. */
export function dateIn(month: string, day: number): string {
  const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  return `${month}-${String(Math.min(day, last)).padStart(2, "0")}`;
}

export const repeatRef = (id: string, month: string): string => `repeat:${id}:${month}`;

export type DueRepeat = { entry: RepeatingEntry; month: string; date: string };

/** Every month whose day has come and that has not been made or skipped, oldest first. */
export function dueRepeats(entries: readonly RepeatingEntry[], today: string): DueRepeat[] {
  const out: DueRepeat[] = [];
  for (const entry of entries) {
    if (!entry.active) continue;
    for (let i = 0; i < 240; i += 1) {
      const month = addMonths(entry.start, i * entry.every);
      if (entry.end !== null && month > entry.end) break;
      const date = dateIn(month, entry.day);
      if (date > today) break;
      if (!entry.handled[month]) out.push({ entry, month, date });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.entry.name.localeCompare(b.entry.name));
}

/** The next date after today, or null when it is stopped or finished. */
export function nextRepeatDate(entry: RepeatingEntry, today: string): string | null {
  if (!entry.active) return null;
  for (let i = 0; i < 240; i += 1) {
    const month = addMonths(entry.start, i * entry.every);
    if (entry.end !== null && month > entry.end) return null;
    const date = dateIn(month, entry.day);
    if (date > today) return date;
  }
  return null;
}

export type RepeatForm = { name: string; entityCode: string; memo: string; day: string; every: string; start: string; end: string; rows: { accountCode: string; debit: string; credit: string; description: string }[] };

/** Check the typed form. Every refusal says what to change. */
export function readRepeatForm(f: RepeatForm, id: string): { ok: true; entry: RepeatingEntry } | { ok: false; error: string } {
  const no = (error: string) => ({ ok: false as const, error });
  const name = f.name.trim().slice(0, 80);
  if (!name) return no("Give it a name, like Office rent.");
  if (!isEntityCode(f.entityCode)) return no("Pick which books it belongs to.");
  const day = Number(f.day);
  if (!Number.isInteger(day) || day < 1 || day > 31) return no("Pick a day of the month from 1 to 31. Use 31 for the last day.");
  const every = Number(f.every);
  if (every !== 1 && every !== 3 && every !== 12) return no("Pick how often it repeats.");
  if (!MONTH.test(f.start)) return no("Pick the first month.");
  if (f.end && (!MONTH.test(f.end) || f.end < f.start)) return no("The last month must be the same as or after the first month.");
  const lines: RepeatLine[] = [];
  for (const [i, r] of f.rows.entries()) {
    const used = r.accountCode || r.debit.trim() || r.credit.trim();
    if (!used) continue;
    if (!r.accountCode) return no(`Line ${i + 1}: pick an account.`);
    const debit = r.debit.trim() ? dollarsToCents(r.debit) : 0;
    const credit = r.credit.trim() ? dollarsToCents(r.credit) : 0;
    if (debit === null || credit === null || debit < 0 || credit < 0) return no(`Line ${i + 1}: that amount could not be read. Type it like 1250.00.`);
    if ((debit > 0) === (credit > 0)) return no(`Line ${i + 1}: put an amount in the debit box or the credit box, not both.`);
    lines.push({ accountCode: r.accountCode, amountCents: debit - credit, description: r.description.trim().slice(0, 200) || null });
  }
  if (lines.length < 2) return no("An entry needs at least two lines.");
  const off = lines.reduce((s, l) => s + l.amountCents, 0);
  if (off !== 0) return no(`Debits and credits must match. They are off by $${(Math.abs(off) / 100).toFixed(2)}.`);
  return { ok: true, entry: { id, name, entityCode: f.entityCode, memo: f.memo.trim().slice(0, 200) || name, day, every, start: f.start, end: f.end || null, lines, active: true, handled: {} } };
}

export function __runRepeatingEntriesTests(): { passed: number; failed: number; failures: string[] } {
  let passed = 0;
  const failures: string[] = [];
  const ok = (n: string, c: boolean) => (c ? (passed += 1) : failures.push(n));
  const row = (accountCode: string, debit: string, credit: string) => ({ accountCode, debit, credit, description: "" });
  const form: RepeatForm = { name: "Rent", entityCode: "greenway", memo: "", day: "31", every: "1", start: "2027-01", end: "", rows: [row("70010", "2,500.00", ""), row("10200", "", "2500"), row("", "", "")] };
  const r = readRepeatForm(form, "a1");
  ok("good form is accepted", r.ok);
  if (!r.ok) return { passed, failed: failures.length, failures };
  const e = r.entry;
  ok("debit is plus, credit is minus", e.lines[0].amountCents === 250_000 && e.lines[1].amountCents === -250_000);
  ok("memo falls back to the name", e.memo === "Rent");
  ok("short month uses its last day", dateIn("2027-02", 31) === "2027-02-28");
  ok("leap year", dateIn("2028-02", 31) === "2028-02-29");
  ok("nothing due before its day", dueRepeats([e], "2027-01-30").length === 0);
  const due = dueRepeats([e], "2027-03-31");
  ok("every missed month waits", due.map((d) => d.date).join() === "2027-01-31,2027-02-28,2027-03-31");
  ok("made and skipped months leave the list", dueRepeats([{ ...e, handled: { "2027-01": "made", "2027-02": "skipped" } }], "2027-03-31").map((d) => d.month).join() === "2027-03");
  ok("stopped entry is quiet", dueRepeats([{ ...e, active: false }], "2027-03-31").length === 0);
  ok("last month is respected", dueRepeats([{ ...e, end: "2027-02" }], "2027-06-30").length === 2);
  ok("every 3 months crosses the year", dueRepeats([{ ...e, every: 3, start: "2026-11" }], "2027-05-31").map((d) => d.month).join() === "2026-11,2027-02,2027-05");
  ok("next date", nextRepeatDate(e, "2027-01-31") === "2027-02-28");
  ok("finished has no next date", nextRepeatDate({ ...e, end: "2027-01" }, "2027-02-01") === null);
  ok("unbalanced is refused", !readRepeatForm({ ...form, rows: [row("70010", "10", ""), row("10200", "", "9.99")] }, "x").ok);
  ok("both boxes filled is refused", !readRepeatForm({ ...form, rows: [row("70010", "10", "10"), row("10200", "", "10")] }, "x").ok);
  ok("amount with no account is refused", !readRepeatForm({ ...form, rows: [row("", "10", ""), row("10200", "", "10")] }, "x").ok);
  ok("unreadable amount is refused", !readRepeatForm({ ...form, rows: [row("70010", "ten", ""), row("10200", "", "10")] }, "x").ok);
  ok("saves and reads back the same", JSON.stringify(parseRepeatingEntries(JSON.parse(JSON.stringify([e])))) === JSON.stringify([e]));
  ok("junk reads as nothing", parseRepeatingEntries({ a: 1 }).length === 0 && parseRepeatingEntries([null, { id: 3 }]).length === 0);
  ok("one reference per month", repeatRef("a1", "2027-01") === "repeat:a1:2027-01");
  return { passed, failed: failures.length, failures };
}
