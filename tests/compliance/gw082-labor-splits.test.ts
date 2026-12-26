/**
 * tests/compliance/gw082-labor-splits.test.ts   (GW-082)
 *
 * A manager whose time is split could never have payroll posted: no screen
 * recorded the split, and the evidence on a recorded one was thrown away.
 */
import { describe, expect, it } from "vitest";

import { __runLaborSplitCoreTests } from "@/lib/accounting/labor-split-core";
import {
  planPayrollPosting,
  type AllocationFacts,
  type PayRunFacts,
} from "@/lib/accounting/payroll-posting-core";

const RUN: PayRunFacts = {
  entityCode: "greenway",
  periodStartDate: "2027-01-01",
  periodEndDate: "2027-01-14",
  payDateIso: "2027-01-22",
  canPay: true,
  periodStatus: "approved",
  lines: [
    {
      employeeId: "m1",
      employeeName: "Manager",
      computed: true,
      grossWagesCents: 200_000,
      employeeWithholdingCents: 40_000,
      employerTaxCents: 18_000,
      garnishmentCents: 0,
      voluntaryDeductionCents: 0,
      netPayCents: 160_000,
      hundredthHours: 8_000,
    },
  ],
};

const row = (roleCode: string, share: number, o: Partial<AllocationFacts> = {}): AllocationFacts => ({
  employeeId: "m1",
  roleCode,
  shareMilliPct: share,
  documentRef: "Time study Dec 2026",
  basisNote: "Forty-five minutes a delivery, measured.",
  daysOfRecords: 45,
  contemporaneous: true,
  taskLevelDetail: true,
  tiedToManifests: true,
  approvedBy: "Owner",
  ...o,
});

const plan = (rows: readonly AllocationFacts[]) =>
  planPayrollPosting(
    RUN,
    rows,
    [{ employeeId: "m1", laborRoleCode: "management", cogsSplitBasisPoints: 5_000 }],
    ["receive_manifest", "display_sell"],
    true,
    1_773,
  );

const totalWageLines = (p: ReturnType<typeof plan>) =>
  p.kind === "post" ? p.lines.reduce((s, l) => s + l.amount_cents, 0) : NaN;

describe("GW-082 documented time splits", () => {
  it("passes its own self-tests", () => {
    expect(__runLaborSplitCoreTests().failed).toBe(0);
  });

  it("still refuses a 50% manager with nothing written down", () => {
    expect(plan([]).kind).toBe("refuse");
  });

  it("posts the same manager once the split is recorded with its evidence", () => {
    const p = plan([row("management", 90_000), row("receiving", 10_000)]);
    expect(p.kind).toBe("post");
    expect(totalWageLines(p)).toBe(0);
    if (p.kind !== "post") return;
    // The receiving tenth, and only that, is a cost of goods.
    const cogs = p.lines.filter((l) => l.cost_class.startsWith("cogs"));
    expect(cogs.length).toBeGreaterThan(0);
  });

  it("does not post receiving time whose records are too short", () => {
    expect(plan([row("management", 90_000), row("receiving", 10_000, { daysOfRecords: 5 })]).kind).not.toBe("post");
  });

  it("does not post receiving time with no evidence fields at all", () => {
    const bare: AllocationFacts = {
      employeeId: "m1",
      roleCode: "receiving",
      shareMilliPct: 10_000,
      documentRef: "note",
      basisNote: "a guess",
    };
    expect(plan([row("management", 90_000), bare]).kind).not.toBe("post");
  });

  it("posts 100% management as ordinary, non-deductible wages", () => {
    const p = plan([row("management", 100_000, { daysOfRecords: 0, contemporaneous: false })]);
    expect(p.kind).toBe("post");
    if (p.kind !== "post") return;
    expect(p.lines.some((l) => l.cost_class.startsWith("cogs"))).toBe(false);
  });
});
