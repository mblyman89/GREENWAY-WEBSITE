/* books-overhaul AFTER-shots. Renders the re-tabbed books pages with MOCKED
 * loaders (no database, no login) so they can be compared with the labelled
 * before-shots in docs/books-overhaul/shots/before. Output names reuse the
 * before labels (NN-slug__tab.html). Run:
 *   MOCKVIZ_OUT=/workspace/after npx vitest run --config vitest.mock.config.ts tests/mockviz/books-overhaul-after.test.tsx
 * Not part of CI. Sample rows are illustrative, not production data. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { it, vi } from "vitest";
import { writeFileSync, mkdirSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/lib/accounting/books-access", () => ({ requireBooksAccess: async () => ({}) }));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseServiceConfigured: true }));
vi.mock("@/lib/reports/timezone", () => ({ pacificToday: () => "2026-12-13", addPacificDays: (d: string) => d }));
vi.mock("next/link", () => ({ default: ({ href, children, prefetch: _p, ...p }: any) => <a href={String(href)} {...p}>{children}</a> }));

const ACCTS: any[] = [
  ["10100", "Cash - Vault", "asset", "debit"], ["10110", "Cash - Tills", "asset", "debit"], ["10200", "Bank - Operating", "asset", "debit"],
  ["12000", "Inventory - Flower", "asset", "debit"], ["12100", "Inventory - Concentrate", "asset", "debit"],
  ["20000", "Accounts Payable", "liability", "credit"], ["21000", "Sales Tax Payable", "liability", "credit"], ["21100", "Excise Tax Payable", "liability", "credit"],
  ["30000", "Owner Equity", "equity", "credit"], ["36000", "Due To / From Affiliates", "equity", "credit"],
  ["40000", "Sales - Cannabis", "income", "credit"], ["50000", "Cost of Goods Sold", "expense", "debit"], ["60000", "Rent", "expense", "debit"],
].map(([code, name, account_type, normal_balance]) => ({ code, name, account_type, normal_balance, cost_class: null, active: true, is_contra: false, allowed_entity_codes: null }));

vi.mock("@/lib/accounting/ledger-store", async (orig) => {
  const real: any = await orig();
  return { ...real, listAccounts: async () => ({ ok: true, data: ACCTS }), getManualAccountUsage: async () => ({ ok: true, data: new Map() }) };
});
vi.mock("@/lib/accounting/period-service", () => {
  const rows: any[] = [];
  for (const e of ["greenway", "atm", "landholding", "personal"]) for (let m = 1; m <= 12; m++)
    rows.push({ id: `${e}-${m}`, entityCode: e, fiscalYear: 2026, periodNo: m, startDate: `2026-${String(m).padStart(2, "0")}-01`, endDate: "", status: "open", closeNote: null, drafts: e === "greenway" && m >= 11 ? 23 : 0 });
  return { listPeriods: async () => ({ ok: true, rows }) };
});
vi.mock("@/lib/registers/store", () => ({
  recentSessions: async () => [1, 2, 3, 4, 5, 6].map((i) => ({ id: `s${i}`, business_day: `2026-12-${String(14 - i).padStart(2, "0")}`, register_name: i % 2 ? "Register 1" : "Register 2", status: "closed", opening_count_minor: 30000 })),
}));
vi.mock("@/lib/accounting/unbooked-sales-store", () => ({
  readUnbooked: async () => ({
    refused: [{ orderId: "o1", orderNumber: "GWY-SAMPLE1", at: "2026-12-02T20:00:00Z", totalCents: 4599, note: "Sample: no lot or cost for one line." }],
    flagged: [{ orderId: "o2", orderNumber: "GWY-SAMPLE2", at: "2026-12-03T20:00:00Z", totalCents: 2500, note: "Sample: lot topped up because the count said zero." }],
  }),
}));
vi.mock("@/lib/accounting/intercompany-service", () => ({
  listTransferProposals: async () => [
    { naturalKey: "k1", kind: "intercompany", journalDate: "2026-12-01", linesA: [{ amountCents: 1500000 }], memo: "Sample: ATM 6228 → store 6048 (Due To / From)", refusal: null },
    { naturalKey: "k2", kind: "distribution", journalDate: "2026-12-05", linesA: [{ amountCents: 300000 }], memo: "Sample: ATM 6228 → owner 3557 (distribution)", refusal: null },
  ],
}));
vi.mock("@/app/admin/books/periods/actions", () => ({ closePeriodAction: async () => {}, reopenPeriodAction: async () => {}, reverseJournalAction: async () => {} }));
vi.mock("@/app/admin/books/cash-moves/actions", () => ({ draftAtmLoadAction: async () => {}, draftTillOpenAction: async () => {} }));
vi.mock("@/app/admin/books/unbooked-sales/actions", () => ({ repostUnbookedAction: async () => {} }));
vi.mock("@/app/admin/books/intercompany/actions", () => ({ draftTransferAction: async () => {} }));

const OUT = process.env.MOCKVIZ_OUT ?? "/workspace/after";
const CSS = ":root{--admin-accent:#22c55e;--admin-gold:#d4af37;--admin-orange:#f59e0b;--admin-text:#fff;--admin-text-muted:rgba(255,255,255,.55);--admin-danger:#f87171}body{background:#0b0f0c;color:#fff;font-family:system-ui;padding:24px;max-width:1280px;margin:auto}";
async function page(slug: string, sp: Record<string, string>, out: string) {
  const P = (await import(`@/app/admin/books/${slug}/page`)).default;
  const el = await P({ searchParams: Promise.resolve(sp) });
  const html = renderToStaticMarkup(el);
  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}/${out}.html`, `<!doctype html><html><head><meta charset="utf-8"><script src="https://cdn.tailwindcss.com"></script><style>${CSS}</style></head><body><div style="font:12px monospace;color:#facc15;margin-bottom:12px">AFTER · ${out} · mock data</div>${html}</body></html>`);
}

it("renders after-shots", async () => {
  await page("accounts", {}, "04-books_accounts__accounts");
  await page("accounts", { tab: "help" }, "04-books_accounts__help");
  await page("bills", {}, "06-books_bills__walk");
  await page("bills", { tab: "plain" }, "06-books_bills__plain");
  await page("cash-moves", {}, "07-books_cash-moves__floats");
  await page("cash-moves", { tab: "atm" }, "07-books_cash-moves__atm");
  await page("intercompany", {}, "20-books_intercompany__store");
  await page("intercompany", { tab: "help" }, "20-books_intercompany__help");
  await page("journal", {}, "21-books_journal__write");
  await page("journal", { tab: "help" }, "21-books_journal__help");
  await page("ledger", {}, "24-books_ledger__picker");
  await page("periods", { year: "2026" }, "31-books_periods__months");
  await page("periods", { year: "2026", tab: "reverse" }, "31-books_periods__reverse");
  await page("unbooked-sales", {}, "unbooked-sales__refused");
  await page("unbooked-sales", { tab: "help" }, "unbooked-sales__help");
}, 120000);
