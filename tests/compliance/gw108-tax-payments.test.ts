/** GW-108: a tax payment that never reached the books is named, by return and month. */
import { describe, expect, it } from "vitest";
import { taxPaymentsMissing } from "@/lib/accounting/books-health-core";
import { dorDueDate, liqDueDate } from "@/lib/compliance/taxes-owed-core";

const ask = (todayIso: string, refs: string[] = [], booksStart = "2026-11-01") =>
  taxPaymentsMissing({ todayIso, booksStart, refs, liqDue: liqDueDate, dorDue: dorDueDate }).map((x) => `${x.form} ${x.month}`);

describe("GW-108", () => {
  it("counts the month before the books began, because its tax left this bank", () => {
    expect(ask("2026-12-25")).toEqual(["LIQ-1295 2026-10", "DOR return 2026-10"]);
  });
  it("waits five days after the due date", () => {
    // November's LIQ-1295 was due Monday 12/21: silent on 12/26, named on 12/27.
    expect(ask("2026-12-26")).not.toContain("LIQ-1295 2026-11");
    expect(ask("2026-12-27")).toContain("LIQ-1295 2026-11");
  });
  it("is answered by an entry, in one or both sets of books", () => {
    const refs = ["excise-remit:2026-10", "excise-remit:2026-11", "dor-remit:2026-10", "dor-remit:2026-11:greenway", "dor-remit:2026-11:atm"];
    expect(ask("2027-01-05", refs)).toEqual([]);
  });
  it("after the year-end step it still asks for December, never November", () => {
    expect(ask("2027-02-10", [], "2027-01-01")).toEqual(["LIQ-1295 2026-12", "DOR return 2026-12"]);
  });
});
