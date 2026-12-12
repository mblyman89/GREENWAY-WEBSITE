import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/atm/store", () => ({ listAtmSweepProposals: vi.fn() }));
vi.mock("@/lib/accounting/posting-service", () => ({ submitIntercompanyPair: vi.fn(), submitJournal: vi.fn() }));

import { buildSweepProposals, withOccurrences } from "@/lib/atm/atm-sweep-core";
import { pickProposal } from "@/lib/accounting/intercompany-service";

const read = (p: string) => readFileSync(p, "utf8");

const proposals = buildSweepProposals(
  withOccurrences([
    { processedDate: "2026-11-05", description: "TRANSFER FROM X6228 TO X6048", amountCents: 1142750, creditOrDebit: "Debit" },
    { processedDate: "2026-11-06", description: "TRANSFER FROM X6228 TO X3557", amountCents: 500000, creditOrDebit: "Debit" },
    { processedDate: "2026-11-07", description: "TRANSFER FROM X6228 TO X9999", amountCents: 100, creditOrDebit: "Debit" },
  ]),
);

describe("BK11 intercompany door", () => {
  it("a 6228 -> 6048 sweep is a balanced two-entity pair through 36000", () => {
    const p = proposals[0]!;
    expect(p.kind).toBe("intercompany");
    expect(p.entityA).toBe("atm");
    expect(p.entityB).toBe("greenway");
    expect(p.linesA.reduce((s, l) => s + l.amountCents, 0)).toBe(0);
    expect(p.linesB.reduce((s, l) => s + l.amountCents, 0)).toBe(0);
    expect(p.linesB.map((l) => l.accountCode).sort()).toEqual(["10200", "36000"]);
    expect(p.linesA.map((l) => l.accountCode).sort()).toEqual(["10300", "36000"]);
  });

  it("pickProposal finds by natural key and never returns a refused row", () => {
    expect(pickProposal(proposals, proposals[0]!.naturalKey)).toBe(proposals[0]);
    expect(pickProposal(proposals, proposals[1]!.naturalKey)?.kind).toBe("distribution");
    expect(proposals[2]!.refusal).not.toBeNull();
    expect(pickProposal(proposals, "")).toBeNull();
    expect(pickProposal(proposals, proposals[2]!.naturalKey)).toBeNull();
  });

  it("the ref is deterministic, so a second press is a duplicate", () => {
    const again = buildSweepProposals(
      withOccurrences([{ processedDate: "2026-11-05", description: "TRANSFER FROM X6228 TO X6048", amountCents: 1142750, creditOrDebit: "Debit" }]),
    );
    expect(again[0]!.ref).toBe(proposals[0]!.ref);
    expect(again[0]!.sourceRefB).toBe(proposals[0]!.sourceRefB);
  });

  it("is wired: gated, audited, drafts only, in the nav", () => {
    const svc = read("src/lib/accounting/intercompany-service.ts");
    expect(svc).toContain("submitIntercompanyPair(");
    expect(svc).not.toMatch(/autoPost/);
    const act = read("src/app/admin/books/intercompany/actions.ts");
    expect(act).toContain("requireBooksAccess()");
    expect(act).toContain("recordAudit(");
    expect(read("src/app/admin/books/intercompany/page.tsx")).toContain("draftTransferAction");
    expect(read("src/components/admin/admin-nav-data.ts")).toContain('"/admin/books/intercompany"');
  });
});
