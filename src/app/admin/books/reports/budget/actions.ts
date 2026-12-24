"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { recordAudit } from "@/lib/auth/audit";
import { requireBooksAccess } from "@/lib/accounting/books-access";
import { changeBooksSetting } from "@/lib/accounting/books-settings-store";
import { dollarsToCents } from "@/lib/accounting/ledger-core";
import { loadPlSource } from "@/lib/accounting/reports/pl-columns-store";
import { buildPlColumns, monthColumns } from "@/lib/accounting/reports/pl-columns-core";
import { isBudgetAccount, parseBudgetYear, readBudgetRow, spreadYear, type BudgetYear } from "@/lib/accounting/reports/budget-core";

const BASE = "/admin/books/reports/budget";

function yearOf(formData: FormData): number {
  const y = Number(formData.get("year"));
  return Number.isInteger(y) && y >= 2026 && y <= 2100 ? y : 0;
}
function back(year: number, m: Record<string, string>): never {
  redirect(`${BASE}?${new URLSearchParams({ period: "custom", from: `${year || 2027}-01-01`, to: `${year || 2027}-12-31`, edit: "1", ...m }).toString()}`);
}
const save = (year: number, byId: string, change: (b: BudgetYear) => BudgetYear) =>
  changeBooksSetting({ key: `books_budget_${year}`, label: `Budget ${year}`, what: `the ${year} budget`, byId, parse: parseBudgetYear }, change);

/** One account: twelve months, or one yearly amount split evenly. */
export async function saveBudgetRowAction(formData: FormData): Promise<void> {
  const session = await requireBooksAccess();
  const year = yearOf(formData);
  const code = String(formData.get("code") ?? "");
  if (!year || !/^\d{4,6}$/.test(code)) back(year, { err: "Pick an account first." });
  const whole = String(formData.get("whole") ?? "").trim();
  let months: number[] | null;
  if (whole) {
    const c = dollarsToCents(whole);
    if (c === null) back(year, { err: "That yearly amount could not be read. Type it like 30000." });
    months = spreadYear(c);
  } else {
    const read = readBudgetRow(formData.getAll("month").map(String));
    if (!read.ok) back(year, { err: read.error });
    months = read.months;
  }
  const saved = await save(year, session.userId, (b) => {
    const next = { ...b };
    if (months) next[code] = months;
    else delete next[code];
    return next;
  });
  if (!saved.ok) back(year, { err: saved.error });
  await recordAudit({ actorId: session.userId, actorEmail: session.email, action: "books.budget.save", entityType: "site_settings", entityId: `books_budget_${year}`, after: { code, months } });
  revalidatePath(BASE);
  back(year, { ok: `Saved the ${year} budget for ${code}.` });
}

/** Fill accounts that have no budget yet from last year's posted figures. Never overwrites one already typed. */
export async function fillFromLastYearAction(formData: FormData): Promise<void> {
  const session = await requireBooksAccess();
  const year = yearOf(formData);
  if (!year) back(year, { err: "Pick a year first." });
  const [from, to] = [`${year - 1}-01-01`, `${year - 1}-12-31`];
  const source = await loadPlSource("greenway", from, to);
  if (!source.ok) back(year, { err: "Last year's books could not be read. Nothing was changed." });
  const pl = buildPlColumns({ lines: source.lines, accounts: source.accounts, columns: monthColumns(from, to), totalSpan: { from, to } });
  const allowed = new Set(source.accounts.filter(isBudgetAccount).map((a) => a.code));
  let added = 0;
  const saved = await save(year, session.userId, (b) => {
    const next = { ...b };
    for (const r of pl.sections.flatMap((s) => s.rows)) {
      if (r.accountCode && allowed.has(r.accountCode) && !next[r.accountCode] && r.cents.length === 12) {
        next[r.accountCode] = r.cents;
        added += 1;
      }
    }
    return next;
  });
  if (!saved.ok) back(year, { err: saved.error });
  await recordAudit({ actorId: session.userId, actorEmail: session.email, action: "books.budget.copy_last_year", entityType: "site_settings", entityId: `books_budget_${year}`, after: { added } });
  revalidatePath(BASE);
  back(year, { ok: added ? `Filled ${added} ${added === 1 ? "account" : "accounts"} from ${year - 1}. Change any you like.` : `Nothing to fill: ${year - 1} has no posted figures for accounts without a budget.` });
}
