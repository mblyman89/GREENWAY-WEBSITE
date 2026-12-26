/**
 * src/lib/payroll/pay-run-extra-core.ts   (GW-102)   PURE
 *
 * Bonuses and holiday pay on a paycheck.
 *
 * THEY ARE WAGES. They join gross once, so every tax, the books and the W-2 see
 * them. Paid together with regular pay and not shown to the engine separately,
 * the income tax is worked out on the whole check (IRS Pub. 15, section 7).
 *
 * OVERTIME.
 *  - A gift bonus is left out of the overtime rate only when both the fact and
 *    the amount were the owner's choice and nothing was promised (29 CFR 778.211).
 *  - Holiday pay for hours nobody worked is left out (29 CFR 778.218).
 *  - Every other bonus raises the overtime rate. When it can't be tied to
 *    particular weeks, spreading it evenly over the hours is allowed
 *    (29 CFR 778.209(b); the arithmetic is the example in 778.110(b)). The person is then owed the extra half on each
 *    overtime hour. Hours are this pay period's, so a bonus earned over a longer
 *    time is refused at entry: its overtime belongs to weeks not on this check.
 *
 * HOURS. None of these is an hour worked, so overtime and L&I do not count them.
 * ESD does count the hours of a paid holiday (WAC 192-310-040(1)), so holiday pay
 * carries its hours. Bonuses add none (WAC 192-310-040(11)).
 */

export const EXTRA_KINDS = ["gift_bonus", "earned_bonus", "holiday_pay"] as const;
export type ExtraKind = (typeof EXTRA_KINDS)[number];

export const EXTRA_KIND_TEXT: Record<ExtraKind, { readonly label: string; readonly help: string }> = {
  gift_bonus: { label: "Gift bonus", help: "A surprise. You never promised it, and you chose the amount. It does not change overtime." },
  earned_bonus: { label: "Earned bonus", help: "Promised, or paid for sales, attendance or good work in this pay period. It raises overtime pay, and the system adds that part." },
  holiday_pay: { label: "Holiday pay", help: "Pay for a holiday the person did not work. Hours they did work belong on the time card." },
};

export type ExtraLine = {
  readonly id: string;
  readonly employeeId: string;
  readonly kind: ExtraKind;
  readonly amountCents: number;
  /** Holiday pay only: the paid time off. */
  readonly minutes: number | null;
  readonly note: string;
};

export type ExtraPayPart = { readonly label: string; readonly cents: number; readonly hundredthHours: number };
export type ExtraPay = { readonly cents: number; /** The overtime part, inside `cents`. W-2 box 12 code TT. */ readonly overtimeCents: number; readonly parts: readonly ExtraPayPart[]; readonly notes: readonly string[] };
export type ExtraPayResult =
  | { readonly ok: true; readonly value: ExtraPay }
  | { readonly ok: false; readonly message: string; readonly whatToDo: string };

const usd = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** The extra half owed on overtime hours when `bonusCents` is spread evenly over all hours. */
export function overtimeOnBonusCents(bonusCents: number, totalHundredthHours: number, overtimeHundredthHours: number): number {
  if (bonusCents <= 0 || totalHundredthHours <= 0 || overtimeHundredthHours <= 0) return 0;
  // Rounded up: a fraction of a cent goes to the person.
  return Math.ceil((bonusCents * overtimeHundredthHours) / (2 * totalHundredthHours));
}

export function priceExtraPay(input: {
  readonly employeeName: string;
  readonly basis: "hourly" | "salary";
  readonly lines: readonly ExtraLine[];
  readonly totalHundredthHours: number | null;
  readonly overtimeHundredthHours: number | null;
}): ExtraPayResult {
  const parts: ExtraPayPart[] = [];
  const notes: string[] = [];
  let earned = 0;
  let overtimeCents = 0;
  for (const l of input.lines) {
    if (!Number.isSafeInteger(l.amountCents) || l.amountCents <= 0) {
      return {
        ok: false,
        message: `${input.employeeName} has an extra pay line without a proper amount.`,
        whatToDo: "Take that line back on the pay run and enter it again.",
      };
    }
    parts.push({ label: EXTRA_KIND_TEXT[l.kind].label, cents: l.amountCents, hundredthHours: Math.round(((l.minutes ?? 0) * 100) / 60) });
    notes.push(`Includes ${EXTRA_KIND_TEXT[l.kind].label.toLowerCase()} of ${usd(l.amountCents)}: ${l.note}.`);
    if (l.kind === "earned_bonus") earned += l.amountCents;
  }
  if (earned > 0 && input.basis === "hourly") {
    if (input.totalHundredthHours === null || input.overtimeHundredthHours === null) {
      return {
        ok: false,
        message: `${input.employeeName} has an earned bonus, but their hours can't be read, so the overtime on it can't be worked out.`,
        whatToDo: "Fix their time card first, then open this pay run again.",
      };
    }
    const extra = overtimeOnBonusCents(earned, input.totalHundredthHours, input.overtimeHundredthHours);
    if (extra > 0) {
      overtimeCents = extra;
      parts.push({ label: "Overtime on the bonus", cents: extra, hundredthHours: 0 });
      notes.push(`Adds ${usd(extra)} because an earned bonus raises the overtime rate (29 CFR 778.209).`);
    }
  }
  return { ok: true, value: { cents: parts.reduce((s, p) => s + p.cents, 0), overtimeCents, parts, notes } };
}

/** The typed entry, checked. Dollars as typed; cents out. */
export function checkExtraEntry(raw: {
  readonly kind: string;
  readonly amount: string;
  readonly hours: string;
  readonly note: string;
  readonly thisPeriodOnly: boolean;
}): { readonly ok: true; readonly kind: ExtraKind; readonly amountCents: number; readonly minutes: number | null; readonly note: string } | { readonly ok: false; readonly message: string } {
  const kind = EXTRA_KINDS.find((k) => k === raw.kind);
  if (!kind) return { ok: false, message: "Pick what kind of pay this is." };
  const typed = raw.amount.replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(typed)) return { ok: false, message: "Type the amount in dollars, like 100 or 100.50." };
  const [whole, part = ""] = typed.split(".");
  const amountCents = Number(whole) * 100 + Number(part.padEnd(2, "0"));
  if (amountCents < 1) return { ok: false, message: "The amount has to be more than zero." };
  if (amountCents > 10_000_000) return { ok: false, message: "That is more than $100,000.00. Check the amount." };
  const note = raw.note.trim().replace(/\s+/g, " ").replace(/\.+$/, "");
  if (note.length < 3 || note.length > 300) return { ok: false, message: "Write a short reason, so you know next year what this was for." };
  if (kind === "earned_bonus" && !raw.thisPeriodOnly) {
    return {
      ok: false,
      message:
        "An earned bonus here has to be for work in this pay period only. A bonus for a month, quarter or year also raises the overtime already paid in earlier checks, and this system does not work that out yet. Ask your CPA to figure it before you pay it.",
    };
  }
  let minutes: number | null = null;
  if (kind === "holiday_pay") {
    const hours = raw.hours.trim();
    if (!/^\d+(\.\d{1,2})?$/.test(hours) || Number(hours) <= 0 || Number(hours) > 100) {
      return { ok: false, message: "Type the holiday hours, like 8 or 7.5. The state's unemployment report counts them." };
    }
    minutes = Math.max(1, Math.round(Number(hours) * 60));
  }
  return { ok: true, kind, amountCents, minutes, note };
}

export function __runPayRunExtraTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (c: boolean, m: string) => {
    if (c) passed++;
    else {
      failed++;
      console.error(`  FAIL - pay-run-extra-core: ${m}`);
    }
  };
  const line = (kind: ExtraKind, amountCents: number): ExtraLine => ({ id: "1", employeeId: "e", kind, amountCents, minutes: kind === "holiday_pay" ? 480 : null, note: "December" });
  const price = (lines: ExtraLine[], tot: number | null = 8800, ot: number | null = 800, basis: "hourly" | "salary" = "hourly") =>
    priceExtraPay({ employeeName: "Sam", basis, lines, totalHundredthHours: tot, overtimeHundredthHours: ot });
  const cents = (r: ExtraPayResult) => (r.ok ? r.value.cents : -1);
  ok(cents(price([])) === 0, "nothing entered adds nothing");
  ok(cents(price([line("gift_bonus", 10000)])) === 10000, "a gift bonus adds itself only");
  ok(cents(price([line("holiday_pay", 16000)])) === 16000, "holiday pay adds itself only");
  // 29 CFR 778.110(b)'s own example: $46 bonus over 46 hours lifts the rate $1.00, and half of that on 6 hours is $3.00.
  ok(overtimeOnBonusCents(4600, 4600, 600) === 300, "the regulation's own example is $3.00");
  ok(cents(price([line("earned_bonus", 8800)])) === 8800 + 400, "$88 over 88 hours is $1 an hour, half on 8 hours is $4");
  ok(cents(price([line("earned_bonus", 8800)], 8000, 0)) === 8800, "no overtime, nothing added");
  ok(cents(price([line("earned_bonus", 10000)], 0, 0, "salary")) === 10000, "salary has no recorded overtime");
  ok(!price([line("earned_bonus", 100)], null, null).ok, "unknown hours refuse, never guess");
  ok(!price([line("gift_bonus", 0)]).ok, "a zero line refuses");
  ok(cents(price([line("gift_bonus", 100), line("holiday_pay", 200)])) === 300, "lines add up");
  const e = (amount: string, kind = "gift_bonus", thisPeriodOnly = false, hours = "") => checkExtraEntry({ kind, amount, hours, note: "Holiday gift.", thisPeriodOnly });
  const c = e("$1,000.5");
  ok(c.ok && c.amountCents === 100050 && c.note === "Holiday gift", "typed dollars become cents");
  ok(!e("-5").ok && !e("0").ok && !e("1.234").ok && !e("abc").ok && !e("100001").ok, "bad amounts refuse");
  ok(!e("5", "tip").ok, "unknown kind refuses");
  ok(!e("5", "earned_bonus").ok && e("5", "earned_bonus", true).ok, "an earned bonus must be for this period");
  const h = e("160", "holiday_pay", false, "8");
  ok(h.ok && h.minutes === 480 && !e("160", "holiday_pay").ok && !e("160", "holiday_pay", false, "101").ok, "holiday pay needs its hours");
  return { passed, failed };
}
