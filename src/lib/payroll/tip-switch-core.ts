/**
 * src/lib/payroll/tip-switch-core.ts   (GW-154)
 *
 * The owner's switch for taxing cash tips on paychecks. Off until he turns it
 * on. Pure: no database, no clock.
 *
 * Once on, every tip in the pay period has to be known. A drawer closed with
 * the tip box left blank is a question, not a zero, so the pay run stops and
 * says which count is missing.
 */

export type TipSwitchRow = {
  readonly savedSeq: number;
  readonly taxTips: boolean;
  readonly fromPayday: string;
  readonly reason: string;
  readonly setByName: string;
  readonly setAt: string;
};

export type TipDecision = { readonly on: boolean; readonly fromPayday: string | null };

/** Off when nothing was ever saved. Otherwise the last saved row that has started by this payday. */
export function tipSwitchOn(rows: readonly TipSwitchRow[], payday: string): TipDecision {
  let found: TipSwitchRow | null = null;
  for (const r of rows) {
    if (r.fromPayday <= payday && (found === null || r.savedSeq > found.savedSeq)) found = r;
  }
  return found === null ? { on: false, fromPayday: null } : { on: found.taxTips, fromPayday: found.fromPayday };
}

/** What the owner reads before he chooses. Each line has its source beside it. */
export const TIP_SWITCH_FACTS: readonly { readonly text: string; readonly source: string }[] = [
  {
    text: "Off: tips are still counted and tracked, but no tax comes out of paychecks for them and they are left off the 941, the W-2s and the state reports.",
    source: "How this program works",
  },
  {
    text: "Staff who get $20 or more in cash tips in a month must report them to you in writing by the 10th of the next month. An agreement that they report on their own 1040 does not replace that.",
    source: "26 USC 6053(a)",
  },
  {
    text: "You must take tax out of tips once a worker reports them to you in writing. If the IRS finds unreported tips, it can send the store a bill for its 7.65% share, and the worker can owe a penalty of half the Social Security and Medicare tax.",
    source: "26 USC 3102(c), 3121(q), 6652(b)",
  },
  {
    text: "On: the tips from closed drawers are taxed with the paycheck for the same pay period. The tax comes out of wages, because staff already have the cash. They go on the 941, the W-2 and the state unemployment report. Paid Leave and WA Cares leave tips out.",
    source: "26 USC 3121(a), RCW 50.04.320(3), RCW 50A.05.010, RCW 50B.04.010",
  },
];

export type TipChoice =
  | { readonly ok: true; readonly taxTips: boolean; readonly fromPayday: string; readonly reason: string }
  | { readonly ok: false; readonly message: string };

export function checkTipChoice(input: {
  readonly taxTips: string;
  readonly fromPayday: string;
  readonly reason: string;
  /** Pay dates on the payroll calendar. */
  readonly paydays: readonly string[];
  /** The newest payday already in the books, if any. */
  readonly lastPostedPayday: string | null;
  readonly rows: readonly TipSwitchRow[];
}): TipChoice {
  if (input.taxTips !== "on" && input.taxTips !== "off") return { ok: false, message: "Pick on or off." };
  if (!input.paydays.includes(input.fromPayday) || input.fromPayday < "2027-01-01") {
    return { ok: false, message: "Pick a payday from the list." };
  }
  if (input.lastPostedPayday !== null && input.fromPayday <= input.lastPostedPayday) {
    return { ok: false, message: `The ${input.lastPostedPayday} payday is already in the books, so its checks can't change. Pick a later payday.` };
  }
  const reason = input.reason.trim().replace(/\s+/g, " ");
  if (reason.length < 3 || reason.length > 300) return { ok: false, message: "Write a short reason, 3 to 300 letters." };
  const taxTips = input.taxTips === "on";
  // Same as today, and nothing saved for later would be replaced: nothing to save.
  if (tipSwitchOn(input.rows, input.fromPayday).on === taxTips && !input.rows.some((r) => r.fromPayday > input.fromPayday)) {
    return { ok: false, message: `Tips are already ${taxTips ? "taxed" : "not taxed"} on that payday. Nothing was changed.` };
  }
  return { ok: true, taxTips, fromPayday: input.fromPayday, reason };
}

export type TipsOnRun =
  | { readonly ok: true; readonly byEmployeeId: ReadonlyMap<string, number> }
  | { readonly ok: false; readonly message: string; readonly whatToDo: string };

/** The tips to tax on one pay run, or the reason they can't be known yet. */
export function tipsForRun(input: {
  readonly complete: boolean;
  readonly employees: readonly { readonly employeeId: string; readonly totalMinor: number }[];
  readonly closesNotRecorded: number;
  readonly closesWithNoCloser: number;
  readonly peopleInRun: readonly string[];
}): TipsOnRun {
  const fix = "Open Employee, then Tip Tracker, pick this pay period's dates and fill in what is missing. Then open this pay run again.";
  if (!input.complete) {
    return { ok: false, message: "The drawer closes for this pay period could not all be read, so the tips are not known.", whatToDo: "Reload the page. Nothing was calculated or saved." };
  }
  if (input.closesNotRecorded > 0) {
    return { ok: false, message: `${input.closesNotRecorded} drawer close${input.closesNotRecorded === 1 ? " has" : "s have"} no tip count, and tips are taxed on this payday.`, whatToDo: fix };
  }
  if (input.closesWithNoCloser > 0) {
    return { ok: false, message: `${input.closesWithNoCloser} drawer close${input.closesWithNoCloser === 1 ? " does" : "s do"} not say who closed it, so the tips belong to nobody yet.`, whatToDo: "Fix who closed that drawer first, or turn tips off for this payday. Then open this pay run again." };
  }
  const inRun = new Set(input.peopleInRun);
  const stray = input.employees.filter((e) => e.totalMinor > 0 && !inRun.has(e.employeeId));
  if (stray.length > 0) {
    return { ok: false, message: `${stray.length} ${stray.length === 1 ? "person" : "people"} with tips in this pay period ${stray.length === 1 ? "is" : "are"} not in this pay run, so the tips would not be taxed.`, whatToDo: "Make that person active again on the Employees screen, then open this pay run again." };
  }
  return { ok: true, byEmployeeId: new Map(input.employees.filter((e) => e.totalMinor > 0).map((e) => [e.employeeId, e.totalMinor])) };
}

/** First and last day of a month typed as 2027-01. */
export function tipMonth(month: string): { readonly from: string; readonly to: string; readonly dueBy: string } | null {
  const m = /^(20\d{2})-(0[1-9]|1[0-2])$/.exec(month);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const next = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`;
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}`, dueBy: `${next}-10` };
}

export function __runTipSwitchCoreTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (c: boolean, m: string) => {
    if (c) passed++;
    else {
      failed++;
      console.error(`  FAIL - tip-switch-core: ${m}`);
    }
  };
  const row = (savedSeq: number, taxTips: boolean, fromPayday: string): TipSwitchRow => ({ savedSeq, taxTips, fromPayday, reason: "test", setByName: "Owner", setAt: "2026-12-25T00:00:00Z" });
  ok(!tipSwitchOn([], "2027-01-08").on, "nothing saved is off");
  const on = [row(1, true, "2027-02-05")];
  ok(!tipSwitchOn(on, "2027-01-22").on && tipSwitchOn(on, "2027-02-05").on, "starts on its own payday, not before");
  const offAgain = [row(2, false, "2027-02-19"), ...on];
  ok(tipSwitchOn(offAgain, "2027-02-05").on && !tipSwitchOn(offAgain, "2027-02-19").on, "off later keeps earlier paydays on");
  ok(!tipSwitchOn([row(2, false, "2027-01-08"), ...on], "2027-03-05").on, "the last saved row wins over a later start saved earlier");
  const choose = (o: Partial<Parameters<typeof checkTipChoice>[0]> = {}) =>
    checkTipChoice({ taxTips: "on", fromPayday: "2027-01-22", reason: " Grandpa  agreed ", paydays: ["2026-12-25", "2027-01-08", "2027-01-22", "2027-02-05"], lastPostedPayday: "2027-01-08", rows: [], ...o });
  const good = choose();
  ok(good.ok && good.taxTips && good.reason === "Grandpa agreed", "a good choice is cleaned and kept");
  ok(!choose({ fromPayday: "2027-01-08" }).ok, "a posted payday can't change");
  ok(!choose({ fromPayday: "2027-01-23" }).ok && !choose({ fromPayday: "2026-12-25", lastPostedPayday: null }).ok, "only real 2027 paydays");
  ok(!choose({ reason: " a " }).ok && !choose({ taxTips: "yes" }).ok, "a reason and a clear choice are needed");
  ok(!choose({ taxTips: "off" }).ok, "off when already off saves nothing");
  ok(choose({ taxTips: "off", rows: [row(1, true, "2027-02-05")] }).ok, "off cancels a later on");
  const run = (o: Partial<Parameters<typeof tipsForRun>[0]> = {}) =>
    tipsForRun({ complete: true, employees: [{ employeeId: "a", totalMinor: 4500 }, { employeeId: "b", totalMinor: 0 }], closesNotRecorded: 0, closesWithNoCloser: 0, peopleInRun: ["a"], ...o });
  const r = run();
  ok(r.ok && r.byEmployeeId.get("a") === 4500 && !r.byEmployeeId.has("b"), "tips go to the person who closed");
  ok(!run({ complete: false }).ok && !run({ closesNotRecorded: 1 }).ok && !run({ closesWithNoCloser: 1 }).ok, "anything unknown stops the run");
  ok(!run({ peopleInRun: ["c"] }).ok, "tips for somebody not in the run stop it");
  ok(tipMonth("2027-02")?.to === "2027-02-28" && tipMonth("2027-12")?.dueBy === "2028-01-10" && tipMonth("2027-13") === null, "month ends and due dates");
  return { passed, failed };
}
