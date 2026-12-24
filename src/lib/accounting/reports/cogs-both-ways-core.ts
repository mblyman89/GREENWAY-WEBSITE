/**
 * src/lib/accounting/reports/cogs-both-ways-core.ts   (pure: no database, no React)
 *
 * Owner, 2026-12-24: "I would like to add the screen to show the cost of goods
 * sold both ways, our way and the conservative way."
 *
 * One period, two answers to one question: how much cost of goods sold do we
 * claim against sales on the federal return?
 *
 *   Conservative  what the product itself cost (line class cogs_direct).
 *   Our way       that, plus the share of handling pay the owner assigns to
 *                 cost of goods sold (cogs_direct + cogs_allocable). This is
 *                 the owner's decision OD-28.
 *
 * It reads the cost class stored ON EACH POSTED LINE, not the account's
 * default, because the posted line is what the books actually say. It never
 * changes either figure and never chooses between them. The year-end Form
 * 1125-A arithmetic lives in cogs-position-core; this is the running view of
 * the same two positions.
 */
import { centsToCsv, csvLines, type PlAccountFact, type PlLedgerLine } from "./pl-columns-core";

export type BothWaysRow = {
  code: string;
  name: string;
  conservativeCents: number;
  ourWayCents: number;
  differenceCents: number;
};

export type RateExample = { ratePct: number; taxCents: number };

export type CogsBothWays = {
  salesCents: number;
  otherIncomeCents: number;
  rows: BothWaysRow[];
  conservativeCents: number;
  ourWayCents: number;
  /** The extra cost our way claims: exactly the allocable handling cost. */
  differenceCents: number;
  /** Sales plus other income, minus each cost of goods sold figure. */
  conservativeTaxableCents: number;
  ourWayTaxableCents: number;
  /** Federal income tax on the difference at a few published bracket rates. */
  examples: RateExample[];
  headline: string;
  problems: string[];
};

/** Individual income tax brackets an S-corporation owner can land in (Rev. Proc. tables). */
export const EXAMPLE_RATES_PCT: readonly number[] = [24, 32, 35, 37];

export function buildCogsBothWays(input: {
  lines: readonly PlLedgerLine[];
  accounts: readonly PlAccountFact[];
  from: string;
  to: string;
}): CogsBothWays {
  const facts = new Map(input.accounts.map((a) => [a.code, a]));
  const rows = new Map<string, BothWaysRow>();
  const unclassified = new Map<string, number>();
  const missing = new Set<string>();
  let salesCents = 0;
  let otherIncomeCents = 0;

  for (const l of input.lines) {
    if (l.journal_date < input.from || l.journal_date > input.to) continue;
    const f = facts.get(l.account_code);
    if (!f) {
      missing.add(l.account_code);
      continue;
    }
    const cost = l.debit_cents - l.credit_cents;
    if (f.type === "income") {
      salesCents -= cost;
      continue;
    }
    if (f.type === "other_income") {
      otherIncomeCents -= cost;
      continue;
    }
    if (f.type !== "cogs" && f.type !== "expense" && f.type !== "other_expense") continue;
    const cls = l.cost_class ?? null;
    if (cls !== "cogs_direct" && cls !== "cogs_allocable") {
      if (f.type === "cogs") unclassified.set(f.code, (unclassified.get(f.code) ?? 0) + cost);
      continue;
    }
    const row = rows.get(f.code) ?? { code: f.code, name: f.name, conservativeCents: 0, ourWayCents: 0, differenceCents: 0 };
    row.ourWayCents += cost;
    if (cls === "cogs_direct") row.conservativeCents += cost;
    else row.differenceCents += cost;
    rows.set(f.code, row);
  }

  const list = [...rows.values()]
    .filter((r) => r.conservativeCents !== 0 || r.ourWayCents !== 0 || r.differenceCents !== 0)
    .sort((a, b) => a.code.localeCompare(b.code));
  const conservativeCents = list.reduce((t, r) => t + r.conservativeCents, 0);
  const ourWayCents = list.reduce((t, r) => t + r.ourWayCents, 0);
  const differenceCents = ourWayCents - conservativeCents;
  const base = salesCents + otherIncomeCents;

  const problems: string[] = [];
  if (missing.size > 0) problems.push(`Some lines point at accounts that are not in the chart: ${[...missing].sort().join(", ")}. They are not counted here.`);
  for (const [code, cents] of unclassified) {
    if (cents !== 0) {
      problems.push(`Account ${code} has ${dollars(cents)} posted with no cost of goods sold class, so neither column counts it. Open the ledger for that account to see the entries.`);
    }
  }

  let headline: string;
  if (list.length === 0) headline = "No cost of goods sold is posted in this period yet, so there is nothing to compare.";
  else if (differenceCents === 0)
    headline =
      "Both ways give the same answer for this period. No handling pay has been posted to cost of goods sold yet. That starts when payroll runs here in January 2027; Sage's payroll through December 31 was not split this way.";
  else if (differenceCents > 0)
    headline = `Our way claims ${dollars(differenceCents)} more cost of goods sold than the conservative way. That is the handling pay you assign to product.`;
  else
    headline = `Our way is ${dollars(-differenceCents)} lower than the conservative way, which usually means handling pay was reversed in this period without the original entry being in it. Check the rows below.`;

  return {
    salesCents,
    otherIncomeCents,
    rows: list,
    conservativeCents,
    ourWayCents,
    differenceCents,
    conservativeTaxableCents: base - conservativeCents,
    ourWayTaxableCents: base - ourWayCents,
    examples: differenceCents > 0 ? EXAMPLE_RATES_PCT.map((ratePct) => ({ ratePct, taxCents: Math.round((differenceCents * ratePct) / 100) })) : [],
    headline,
    problems,
  };
}

function dollars(c: number): string {
  const a = Math.abs(c);
  const s = `$${Math.floor(a / 100).toLocaleString("en-US")}.${String(a % 100).padStart(2, "0")}`;
  return c < 0 ? `(${s})` : s;
}

export function cogsBothWaysToCsv(r: CogsBothWays, periodLabel: string): string {
  const out: (string | number)[][] = [
    ["Greenway Marijuana"],
    ["Cost of Goods Sold, Both Ways"],
    [periodLabel],
    [],
    ["Account", "Conservative", "Our way", "Difference"],
  ];
  for (const x of r.rows) out.push([`${x.code} ${x.name}`, centsToCsv(x.conservativeCents), centsToCsv(x.ourWayCents), centsToCsv(x.differenceCents)]);
  out.push(["Total cost of goods sold", centsToCsv(r.conservativeCents), centsToCsv(r.ourWayCents), centsToCsv(r.differenceCents)]);
  out.push(["Sales and other income", centsToCsv(r.salesCents + r.otherIncomeCents), centsToCsv(r.salesCents + r.otherIncomeCents), centsToCsv(0)]);
  out.push([
    "Left to tax under 280E",
    centsToCsv(r.conservativeTaxableCents),
    centsToCsv(r.ourWayTaxableCents),
    centsToCsv(r.ourWayTaxableCents - r.conservativeTaxableCents),
  ]);
  return csvLines(out);
}

export function __runCogsBothWaysTests(): { passed: number; failed: number; failures: string[] } {
  let passed = 0;
  const failures: string[] = [];
  const ok = (name: string, cond: boolean) => {
    if (cond) passed++;
    else failures.push(name);
  };
  const accounts: PlAccountFact[] = [
    { code: "50010", name: "Sales", type: "income", costClass: "none" },
    { code: "60010", name: "Flower cost", type: "cogs", costClass: "cogs_direct" },
    { code: "61000", name: "Payroll handling", type: "cogs", costClass: "cogs_allocable" },
    { code: "70010", name: "Rent", type: "expense", costClass: "nondeductible_280e" },
    { code: "10100", name: "Bank", type: "asset", costClass: "none" },
  ];
  const l = (account_code: string, debit_cents: number, credit_cents: number, cost_class: string | null, journal_date = "2027-01-08"): PlLedgerLine => ({
    journal_date,
    account_code,
    debit_cents,
    credit_cents,
    cost_class,
  });
  const base = [l("50010", 0, 100_000, "none"), l("60010", 40_000, 0, "cogs_direct"), l("70010", 9_000, 0, "nondeductible_280e"), l("10100", 51_000, 0, "none")];
  const span = { from: "2027-01-01", to: "2027-01-31" };

  const same = buildCogsBothWays({ lines: base, accounts, ...span });
  ok("no handling pay: equal", same.conservativeCents === 40_000 && same.ourWayCents === 40_000 && same.differenceCents === 0);
  ok("equal says why", /same answer/.test(same.headline) && same.examples.length === 0);

  const two = buildCogsBothWays({ lines: [...base, l("61000", 10_000, 0, "cogs_allocable")], accounts, ...span });
  ok("ours adds handling", two.ourWayCents === 50_000 && two.conservativeCents === 40_000 && two.differenceCents === 10_000);
  ok("taxable each way", two.conservativeTaxableCents === 60_000 && two.ourWayTaxableCents === 50_000);
  ok("rent never counted", !two.rows.some((r) => r.code === "70010"));
  ok("rows add to totals", two.rows.reduce((t, r) => t + r.differenceCents, 0) === two.differenceCents);
  ok("example tax", two.examples.find((e) => e.ratePct === 37)?.taxCents === 3_700);

  const lineWins = buildCogsBothWays({ lines: [...base, l("61000", 10_000, 0, "cogs_direct")], accounts, ...span });
  ok("the posted line's class wins over the account default", lineWins.conservativeCents === 50_000 && lineWins.differenceCents === 0);

  const none = buildCogsBothWays({ lines: [...base, l("60010", 500, 0, null)], accounts, ...span });
  ok("unclassified is named, not counted", none.ourWayCents === 40_000 && none.problems.length === 1 && none.problems[0].includes("60010"));
  const out = buildCogsBothWays({ lines: [l("60010", 500, 0, "cogs_direct", "2026-12-31")], accounts, ...span });
  ok("outside the period is ignored", out.rows.length === 0 && /nothing to compare/.test(out.headline));
  ok("missing account is reported", buildCogsBothWays({ lines: [l("99999", 1, 0, "cogs_direct")], accounts, ...span }).problems.length === 1);
  ok("csv total row", cogsBothWaysToCsv(two, "January 2027").includes("Total cost of goods sold,400.00,500.00,100.00"));

  return { passed, failed: failures.length, failures };
}
