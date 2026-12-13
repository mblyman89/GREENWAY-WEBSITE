/* Mock-data page renderer (ATM-R1). Renders real admin pages with mocked loaders to static HTML so pages can be inspected without an admin login. Run: npx vitest run --config vitest.mock.config.ts ; output in $MOCKVIZ_OUT (default /workspace/mockviz). Not part of CI. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { it, vi } from "vitest";
import { writeFileSync, mkdirSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/lib/accounting/books-access", () => ({ requireBooksAccess: async () => ({}) }));
vi.mock("@/lib/auth/session", () => ({ requirePermission: async () => ({}), requireStaff: async () => ({}) }));
vi.mock("@/lib/reports/timezone", () => ({ pacificToday: () => "2026-12-13" }));
vi.mock("next/link", () => ({ default: ({ href, children, ...p }: any) => <a href={String(href)} {...p}>{children}</a> }));
vi.mock("@/components/admin/books/PrintButton", () => ({ PrintButton: () => <button className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-white/80">Print</button> }));

// ---- mock ATM data: Nov 1 – Dec 13 (cut-over 2026-11-01) ----
const days: any[] = []; const loads: any[] = []; const journals: any[] = []; const income: any[] = [];
let n = 4100;
for (let t = Date.parse("2026-10-25T00:00:00Z"); t <= Date.parse("2026-12-12T00:00:00Z"); t += 86400000) {
  const d = new Date(t).toISOString().slice(0, 10);
  const i = (t / 86400000) % 7;
  const wd = 40 + Math.round(18 * Math.abs(Math.sin(t)));
  const sur = wd * 250; const disp = wd * 8500 + Math.round(i) * 1000;
  days.push({ settlementDate: d, terminalId: "HG26499", totalTrx: wd + 5, withdrawalTrx: wd, dispensedCents: d === "2026-12-05" ? null : disp, surchargeCents: sur });
  loads.push({ loadDate: d, cashLoadCents: 240000 + (i % 3) * 20000 });
  if (d >= "2026-11-01" && d <= "2026-11-30") { journals.push({ sourceRef: `atm-settle:HG26499:${d}`, status: "posted", journalNo: n++ }); income.push({ journal_date: d, debit_cents: 0, credit_cents: sur }); }
  if (d >= "2026-12-01" && d <= "2026-12-03") journals.push({ sourceRef: `atm-settle:HG26499:${d}`, status: "draft", journalNo: null });
}
vi.mock("@/lib/accounting/reports/atm-activity-store", () => ({
  loadAtmActivity: async () => ({ ok: true, settlements: days, loads, journals, incomeLines: income, cutover: "2026-11-01", lastSyncAt: "2026-12-13T14:00:26Z" }),
}));
// P&L for the ATM books: 51000 income + some ATM expenses
vi.mock("@/lib/accounting/reports/pl-columns-store", () => ({
  loadPlSource: async () => ({
    ok: true,
    accounts: [
      { code: "51000", name: "ATM Surcharge Income", type: "income", costClass: null },
      { code: "61500", name: "ATM Processing Fees", type: "expense", costClass: null },
      { code: "61600", name: "ATM Armored / Cash Handling", type: "expense", costClass: null },
    ],
    lines: [
      ...income.map((l) => ({ ...l, account_code: "51000" })),
      { journal_date: "2026-11-30", account_code: "61500", debit_cents: 18500, credit_cents: 0 },
      { journal_date: "2026-11-30", account_code: "61600", debit_cents: 9000, credit_cents: 0 },
    ],
  }),
}));

const OUT = process.env.MOCKVIZ_OUT ?? "/workspace/mockviz";
async function page(mod: string, sp: Record<string, string>, out: string) {
  const P = (await import(mod)).default;
  const el = await P({ searchParams: Promise.resolve(sp) });
  const html = renderToStaticMarkup(el);
  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}/${out}.html`, `<!doctype html><html><head><meta charset="utf-8"><script src="https://cdn.tailwindcss.com"></script><style>:root{--gold:#ffd700;--admin-gold:#d4af37;--admin-orange:#f59e0b}body{background:#0b0f0c;color:#fff;font-family:system-ui;padding:24px;max-width:1280px;margin:auto}</style></head><body>${html}</body></html>`);
}

it("renders", async () => {
  await page("@/app/admin/books/reports/atm-activity/page", { period: "custom", from: "2026-11-01", to: "2026-12-13" }, "atm-activity-day");
  await page("@/app/admin/books/reports/atm-activity/page", { period: "custom", from: "2026-09-01", to: "2026-12-13", by: "month" }, "atm-activity-month");
  await page("@/app/admin/books/reports/pl-by-month/page", { period: "custom", from: "2026-11-01", to: "2026-12-13", entity: "atm" }, "atm-pl");
  await page("@/app/admin/books/reports/page", { q: "ATM" }, "reports-center-atm");
}, 60000);
