/**
 * src/lib/payroll/payday-ready-core.ts   (GW-104)   -   PURE
 *
 * One list for the next payday: what is done, what stops the pay run, and what
 * can wait a little. It reads facts and never fixes anything. The pay run does
 * its own refusing; this only says it earlier, with a link.
 */
import { firstDayUnderMinimum, type DatedRate } from "./pay-rate-core";

export type PaydayPerson = {
  readonly name: string;
  readonly hasW4: boolean;
  readonly hasPay: boolean;
  readonly hasSsn: boolean;
  readonly hasBank: boolean;
  readonly hasW2Name: boolean;
  readonly hasOpeningSick: boolean;
  readonly hiredOn: string | null;
  readonly rates: readonly DatedRate[];
};

export type PaydayFacts = {
  readonly today: string;
  readonly startDate: string;
  readonly endDate: string;
  readonly payDate: string;
  readonly approved: boolean;
  readonly people: readonly PaydayPerson[];
  /** Labels from payRunRatesOn, or null when the rates could not be read. */
  readonly missingRates: readonly string[] | null;
  /** The minimum wage on each day it matters inside the period. */
  readonly minimums: readonly { readonly day: string; readonly minimumMilliCents: number }[];
  readonly hasSickPolicy: boolean;
  /** The day an opening sick balance is as of. */
  readonly openingAsOf: string | null;
};

/** stop: the pay run or the pay file can't go out. soon: it can, but the form or balance needs it. */
export type PaydayItem = {
  readonly id: string;
  readonly title: string;
  readonly state: "done" | "stop" | "soon" | "later" | "unknown";
  readonly detail: string;
  readonly href: string;
};

const SETUP = "/admin/books/payroll-setup";
const names = (list: readonly PaydayPerson[]) => list.map((p) => p.name).join(", ");

/** The days a rate has to be checked: the first and last day, and January 1 when it falls inside. */
export function minimumWageDays(startDate: string, endDate: string): string[] {
  const jan1 = `${endDate.slice(0, 4)}-01-01`;
  return [...new Set([startDate, ...(startDate < jan1 && jan1 <= endDate ? [jan1] : []), endDate])];
}

export function paydayItems(f: PaydayFacts): PaydayItem[] {
  if (f.people.length === 0) {
    return [{ id: "people", title: "People on this payroll", state: "stop", detail: "Nobody is set up to be paid on this payday.", href: SETUP }];
  }
  const each = (id: string, title: string, href: string, missing: readonly PaydayPerson[], bad: "stop" | "soon", good: string, why: string): PaydayItem => ({
    id,
    title,
    href,
    state: missing.length === 0 ? "done" : bad,
    detail: missing.length === 0 ? good : `${missing.length} of ${f.people.length} still to do. ${why} ${names(missing)}.`,
  });

  const under = f.people.flatMap((p) => {
    const hit = firstDayUnderMinimum(p.rates, f.minimums);
    return hit ? [{ p, hit }] : [];
  });
  const wage: PaydayItem =
    f.minimums.length === 0
      ? { id: "wage", title: "Minimum wage", state: "unknown", detail: "The minimum wage for this period could not be read, so it was not checked.", href: "/admin/books/payroll-rates" }
      : {
          id: "wage",
          title: "Minimum wage",
          href: SETUP,
          state: under.length === 0 ? "done" : "stop",
          detail:
            under.length === 0
              ? "Every hourly rate is at or above the Washington minimum."
              : `${under.map(({ p, hit }) => `${p.name} needs at least $${(hit.minimumMilliCents / 100_000).toFixed(2)} from ${hit.day}`).join(". ")}. Use Raises.`,
        };

  const rates: PaydayItem = {
    id: "rates",
    title: "Tax and L&I rates",
    href: "/admin/books/payroll-rates",
    state: f.missingRates === null ? "unknown" : f.missingRates.length === 0 ? "done" : "stop",
    detail:
      f.missingRates === null
        ? "The rates could not be read, so they were not checked."
        : f.missingRates.length === 0
          ? `Every rate for ${f.payDate} is on file.`
          : `Missing for ${f.payDate}: ${f.missingRates.join(", ")}. They come in the letters from the state.`,
  };

  const opening = f.openingAsOf;
  const needsOpening = opening === null ? [] : f.people.filter((p) => !p.hasOpeningSick && (p.hiredOn === null || p.hiredOn <= opening));

  return [
    each("setup", "W-4, Social Security number and pay rate", SETUP, f.people.filter((p) => !p.hasW4 || !p.hasSsn || !p.hasPay), "stop", "On file for everyone.", "Something is missing for"),
    wage,
    rates,
    each("bank", "Bank details", "/admin/settings/banking", f.people.filter((p) => !p.hasBank), "stop", "On file for everyone.", "Without them the direct deposit file can't include"),
    {
      id: "hours",
      title: "Hours checked and approved",
      href: "/admin/books/timesheets",
      state: f.approved ? "done" : f.today <= f.endDate ? "later" : "stop",
      detail: f.approved ? "Approved." : f.today <= f.endDate ? `The period ends ${f.endDate}. Approve the hours after that.` : "The period is over. Check the hours and approve them.",
    },
    {
      id: "sick-rules",
      title: "Sick leave rules",
      href: "/admin/books/sick-leave-balances",
      state: f.hasSickPolicy ? "done" : "stop",
      detail: f.hasSickPolicy ? "Saved." : "Save the rules once, so sick hours can be earned.",
    },
    each("sick-opening", "Sick leave balances from Sage", "/admin/books/sick-leave-balances", needsOpening, "soon", "Nobody is waiting for one.", `Type each balance as of ${opening ?? "the last Sage payday"}. If Sage shows zero, skip that person. Not entered:`),
    each("w2-names", "Names for the W-2", SETUP, f.people.filter((p) => !p.hasW2Name), "soon", "Typed for everyone.", "The check can go out, but the state wage file and the W-2 can't. Missing for"),
  ];
}

export function paydayHeadline(items: readonly PaydayItem[], payDate: string): { readonly tone: "green" | "gold" | "danger"; readonly text: string } {
  const stops = items.filter((i) => i.state === "stop" || i.state === "unknown").length;
  if (stops > 0) return { tone: "danger", text: `${stops} ${stops === 1 ? "thing" : "things"} to finish before the ${payDate} payday` };
  if (items.some((i) => i.state !== "done")) return { tone: "gold", text: `Nothing blocks the ${payDate} payday. A few things are still open` };
  return { tone: "green", text: `Ready for the ${payDate} payday` };
}

export function __runPaydayReadyCoreTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (c: boolean, m: string) => {
    if (c) passed++;
    else {
      failed++;
      console.error(`  FAIL - payday-ready-core: ${m}`);
    }
  };
  const person = (o: Partial<PaydayPerson> = {}): PaydayPerson => ({
    name: "A", hasW4: true, hasPay: true, hasSsn: true, hasBank: true, hasW2Name: true, hasOpeningSick: true, hiredOn: "2020-01-01",
    rates: [{ startsOn: "2020-01-01", endsOn: null, milliCents: 1_800_000 }], ...o,
  });
  const facts = (o: Partial<PaydayFacts> = {}): PaydayFacts => ({
    today: "2027-01-05", startDate: "2026-12-21", endDate: "2027-01-03", payDate: "2027-01-08", approved: true, people: [person()], missingRates: [],
    minimums: [{ day: "2026-12-21", minimumMilliCents: 1_713_000 }, { day: "2027-01-01", minimumMilliCents: 1_773_000 }], hasSickPolicy: true, openingAsOf: "2026-12-20", ...o,
  });
  const at = (id: string, o: Partial<PaydayFacts>) => paydayItems(facts(o)).find((i) => i.id === id);
  ok(paydayItems(facts()).every((i) => i.state === "done"), "all done");
  ok(paydayHeadline(paydayItems(facts()), "2027-01-08").tone === "green", "green only when all is done");
  ok(minimumWageDays("2026-12-21", "2027-01-03").join() === "2026-12-21,2027-01-01,2027-01-03", "January 1 inside the period is checked");
  ok(minimumWageDays("2027-01-04", "2027-01-17").join() === "2027-01-04,2027-01-17", "no January 1 when it is outside");
  const low = person({ name: "Low", rates: [{ startsOn: "2020-01-01", endsOn: null, milliCents: 1_750_000 }] });
  ok(at("wage", { people: [low] })?.state === "stop" && (at("wage", { people: [low] })?.detail ?? "").includes("Low needs at least $17.73 from 2027-01-01"), "a rate that falls under on January 1 stops");
  ok(at("wage", { people: [person({ rates: [{ startsOn: "2020-01-01", endsOn: "2026-12-31", milliCents: 1_750_000 }, { startsOn: "2027-01-01", endsOn: null, milliCents: 1_773_000 }] })] })?.state === "done", "a dated raise clears it");
  ok(at("wage", { minimums: [] })?.state === "unknown" && at("rates", { missingRates: null })?.state === "unknown", "unread is never done");
  ok(paydayHeadline(paydayItems(facts({ missingRates: null })), "2027-01-08").tone === "danger", "unread is never ready");
  ok(at("rates", { missingRates: ["L&I employee rate"] })?.state === "stop", "a missing rate stops");
  ok(at("setup", { people: [person({ hasW4: false })] })?.state === "stop" && at("bank", { people: [person({ hasBank: false })] })?.state === "stop", "missing setup and bank stop");
  ok(at("w2-names", { people: [person({ hasW2Name: false })] })?.state === "soon", "a W-2 name does not stop a check");
  ok(at("hours", { approved: false, today: "2027-01-03" })?.state === "later" && at("hours", { approved: false })?.state === "stop", "hours wait for the period to end");
  ok(at("sick-opening", { people: [person({ hasOpeningSick: false })] })?.state === "soon", "an old hire needs a balance");
  ok(at("sick-opening", { people: [person({ hasOpeningSick: false, hiredOn: "2027-01-02" })] })?.state === "done", "a new hire does not");
  ok(paydayItems(facts({ people: [] }))[0]?.state === "stop", "nobody to pay is not ready");
  return { passed, failed };
}
