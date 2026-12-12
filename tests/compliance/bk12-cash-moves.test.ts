import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { planAtmVaultLoad, tillOpenSourceRef } from "@/lib/accounting/cash-moves-core";
import { buildTillOpenJournal } from "@/lib/accounting/register-cash-journal-core";

const read = (p: string) => readFileSync(p, "utf8");
const sum = (ls: { amountCents: number }[]) => ls.reduce((s, l) => s + l.amountCents, 0);

describe("BK12 till open from vault", () => {
  it("the session-scoped ref is stable and the journal is Dr 10110 / Cr 10100", () => {
    expect(tillOpenSourceRef("abc")).toBe("till-open:abc");
    const r = buildTillOpenJournal({ journalDate: "2026-11-02", registerName: "R1", floatMinor: 16750, fromVault: true, sourceRef: tillOpenSourceRef("abc") });
    expect(r.kind).toBe("journal");
    if (r.kind !== "journal") return;
    expect(r.journal.sourceRef).toBe("till-open:abc");
    expect(r.journal.lines.map((l) => [l.accountCode, l.amountCents])).toEqual([["10110", 16750], ["10100", -16750]]);
  });
});

describe("BK12 ATM vault load", () => {
  it("plans a balanced pair on two books through 36000", () => {
    const r = planAtmVaultLoad({ loadDate: "2026-11-03", amountCents: 2000000 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(sum(r.plan.greenway.lines)).toBe(0);
    expect(sum(r.plan.atm.lines)).toBe(0);
    expect(r.plan.greenway.lines.map((l) => l.accountCode)).toEqual(["36000", "10100"]);
    expect(r.plan.atm.lines.map((l) => l.accountCode)).toEqual(["10300", "36000"]);
    expect(r.plan.greenway.sourceRef).not.toBe(r.plan.atm.sourceRef);
  });

  it("the ref is deterministic and the occurrence separates same-day loads", () => {
    const a = planAtmVaultLoad({ loadDate: "2026-11-03", amountCents: 100 });
    const b = planAtmVaultLoad({ loadDate: "2026-11-03", amountCents: 100 });
    const c = planAtmVaultLoad({ loadDate: "2026-11-03", amountCents: 100, occurrence: 2 });
    if (!a.ok || !b.ok || !c.ok) throw new Error("planned");
    expect(a.plan.ref).toBe(b.plan.ref);
    expect(c.plan.ref).not.toBe(a.plan.ref);
    expect(a.plan.ref).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it("refuses bad input", () => {
    expect(planAtmVaultLoad({ loadDate: "2026-02-30", amountCents: 100 }).ok).toBe(false);
    expect(planAtmVaultLoad({ loadDate: "2026-11-03", amountCents: 0 }).ok).toBe(false);
    expect(planAtmVaultLoad({ loadDate: "2026-11-03", amountCents: 1.5 }).ok).toBe(false);
    expect(planAtmVaultLoad({ loadDate: "2026-11-03", amountCents: 100, occurrence: 0 }).ok).toBe(false);
  });
});

describe("BK12 wiring", () => {
  it("is gated, audited, drafts only, in the nav", () => {
    const svc = read("src/lib/accounting/cash-moves-service.ts");
    expect(svc).toContain("submitIntercompanyPair(");
    expect(svc).toContain("buildTillOpenJournal(");
    expect(svc).not.toMatch(/autoPost/);
    const act = read("src/app/admin/books/cash-moves/actions.ts");
    expect(act.match(/requireBooksAccess\(\)/g)?.length).toBe(2);
    expect(act.match(/recordAudit\(/g)?.length).toBe(2);
    expect(read("src/components/admin/admin-nav-data.ts")).toContain('"/admin/books/cash-moves"');
  });
});
