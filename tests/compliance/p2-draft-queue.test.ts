import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

import {
  buildQueueView,
  parseQueueFilter,
  sanitizeBulkIds,
  summarizeBulk,
  flagsFor,
  mediansByKind,
  kindLabel,
  EMPTY_FILTER,
  BULK_CAP,
  type QueueDraft,
} from "@/lib/accounting/draft-queue-core";

let n = 0;
function d(p: Partial<QueueDraft> & { cents?: number } = {}): QueueDraft {
  const cents = p.cents ?? 10000;
  n += 1;
  return {
    journalId: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    journalDate: p.journalDate ?? "2026-12-01",
    sourceKind: p.sourceKind ?? "bank",
    memo: p.memo ?? "Close Sales Register 1",
    totalCents: cents,
    assumptionNote: p.assumptionNote ?? null,
    lines: p.lines ?? [
      { accountCode: "10100", amountCents: cents },
      { accountCode: "10110", amountCents: -cents },
    ],
    plan: p.plan ?? { ok: true, action: "post_only" },
  };
}

describe("P2 draft queue — flags", () => {
  it("a plain balanced post_only draft is routine", () => {
    const v = buildQueueView([d()], EMPTY_FILTER);
    expect(v.rows[0].routine).toBe(true);
    expect(v.routineIds).toHaveLength(1);
  });
  it("refused, unbalanced, over-limit, 20890 and assumption drafts are never routine", () => {
    const rows = buildQueueView(
      [
        d({ plan: { ok: false, action: "refuse" } }),
        d({ lines: [{ accountCode: "10100", amountCents: 5 }, { accountCode: "10110", amountCents: -4 }] }),
        d({ plan: { ok: true, action: "approve_then_post" } }),
        d({ lines: [{ accountCode: "20890", amountCents: 5 }, { accountCode: "30000", amountCents: -5 }] }),
        d({ assumptionNote: "Assumed cost from last receipt" }),
      ],
      EMPTY_FILTER,
    ).rows;
    expect(rows.map((r) => r.routine)).toEqual([false, false, false, false, false]);
    expect(rows[0].flags).toContain("REFUSED");
    expect(rows[1].flags).toContain("UNBALANCED");
    expect(rows[1].postable).toBe(false);
    expect(rows[2].flags).toEqual(["NEEDS_APPROVAL"]);
    expect(rows[2].postable).toBe(true);
    expect(rows[3].flags).toContain("UNCLASSIFIED");
    expect(rows[4].flags).toContain("ASSUMPTION");
  });
  it("LARGE_FOR_KIND needs ≥5 of a kind and > 3× the median", () => {
    const few = [d({ cents: 100 }), d({ cents: 100 }), d({ cents: 10000 })];
    expect(mediansByKind(few).size).toBe(0);
    const many = [100, 110, 120, 130, 140, 1000].map((c) => d({ cents: c }));
    const med = mediansByKind(many);
    expect(med.get("bank")).toBe(125);
    expect(flagsFor(many[5], med)).toContain("LARGE_FOR_KIND");
    expect(flagsFor(many[4], med)).not.toContain("LARGE_FOR_KIND");
  });
});

describe("P2 draft queue — filters", () => {
  const set = [
    d({ sourceKind: "bank", journalDate: "2026-12-01", cents: 500 }),
    d({ sourceKind: "pos_sale", journalDate: "2026-12-05", cents: 2500 }),
    d({ sourceKind: "pos_sale", journalDate: "2026-12-09", cents: 9000, plan: { ok: true, action: "approve_then_post" } }),
  ];
  it("parses URL params defensively", () => {
    const f = parseQueueFilter({ kind: "pos_sale", from: "2026-12-02", to: "bad", min: "$10", max: "x", show: "flagged" });
    expect(f).toEqual({ kind: "pos_sale", from: "2026-12-02", to: null, minCents: 1000, maxCents: null, show: "flagged" });
    expect(parseQueueFilter({ kind: "DROP TABLE" }).kind).toBeNull();
  });
  it("filters by kind/date/amount/show; kind chips always count the whole queue", () => {
    const v = buildQueueView(set, parseQueueFilter({ kind: "pos_sale", from: "2026-12-02", min: "20" }));
    expect(v.rows).toHaveLength(2);
    expect(v.kinds.map((k) => [k.kind, k.count])).toEqual([["pos_sale", 2], ["bank", 1]]);
    expect(v.shownTotalCents).toBe(11500);
    expect(v.routineIds).toHaveLength(1);
    expect(v.flaggedCount).toBe(1);
    expect(buildQueueView(set, parseQueueFilter({ show: "routine" })).rows).toHaveLength(2);
    expect(buildQueueView(set, parseQueueFilter({ show: "flagged" })).rows).toHaveLength(1);
  });
});

describe("P2 draft queue — bulk", () => {
  it("sanitizes ids: uuid strings only, deduped, capped", () => {
    const id = "00000000-0000-4000-8000-000000000001";
    expect(sanitizeBulkIds([id, id, 5, "x", null])).toEqual([id]);
    expect(sanitizeBulkIds("nope")).toEqual([]);
    const many = Array.from({ length: 300 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    expect(sanitizeBulkIds(many)).toHaveLength(BULK_CAP);
  });
  it("summarizes posted/refused with grouped reasons", () => {
    const s = summarizeBulk([
      { journalId: "a", ok: true, code: "GL_OK", message: "" },
      { journalId: "b", ok: false, code: "GL_PERIOD_CLOSED", message: "closed" },
      { journalId: "c", ok: false, code: "GL_PERIOD_CLOSED", message: "closed" },
    ]);
    expect(s.posted).toBe(1);
    expect(s.refused).toBe(2);
    expect(s.reasons).toEqual([{ code: "GL_PERIOD_CLOSED", count: 2, example: "closed" }]);
    expect(summarizeBulk([]).message).toMatch(/Nothing was selected/);
  });
  it("labels every source_kind in the 0172 check constraint", () => {
    for (const k of ["manual", "pos_sale", "purchase", "bank", "reversal", "close"]) expect(kindLabel(k)).not.toMatch(/_/);
    expect(kindLabel("some_new_kind")).toBe("Some new kind");
  });
});

describe("P2 draft queue — wiring", () => {
  const actions = readFileSync("src/app/admin/books/drafts/actions.ts", "utf8");
  it("bulk action gates, sanitizes, calls approveAndPostJournal per id, and audits", () => {
    expect(actions).toMatch(/export async function bulkPostDraftsAction/);
    expect(actions).toMatch(/requireBooksAccess\(\)/);
    expect(actions).toMatch(/sanitizeBulkIds\(/);
    expect(actions).toMatch(/approveAndPostJournal\(id/);
    expect(actions).toMatch(/books\.drafts\.bulk_post/);
  });
  it("never auto-posts (rule 3): no autoPost anywhere in the queue files", () => {
    const core = readFileSync("src/lib/accounting/draft-queue-core.ts", "utf8");
    expect(actions + core).not.toMatch(/autoPost\s*:\s*true/);
  });
});
