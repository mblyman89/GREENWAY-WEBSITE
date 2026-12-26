import "server-only";

/**
 * src/lib/accounting/vendor-check-service.ts  (GW-099)
 *
 * Paper checks the bank has paid, the bills they could have paid, and the draft
 * that ties the two. Everything is read again when a button is pressed: the
 * form only says which check and which bills.
 */
import { pagedAll } from "@/lib/supabase/chunked-in";
import { mustRead, orRefuse } from "@/lib/supabase/must-read";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { submitJournal } from "@/lib/accounting/posting-service";
import { booksStartDay } from "@/lib/accounting/books-start";
import { alreadyExplained } from "@/lib/accounting/bank-expense-service";
import { ROLE_TO_CASH_ACCOUNT } from "@/lib/accounting/bank-expense-core";
import { AP_ACCOUNT, classifyApLine } from "@/lib/accounting/reports/ap-core";
import { ACCESSORY_BILL_PREFIX } from "@/lib/accounting/accessory-bill-core";
import { billKeyFromLine, checkNumber, planVendorCheck, splitUnpaidByChecks, suggestBills, type BankCheck, type OpenBill } from "@/lib/accounting/vendor-check-core";

type Admin = ReturnType<typeof createSupabaseAdminClient>;
type ApEntry = { source_ref: string | null; memo: string | null; journal_date: string; description: string | null; amount_cents: number };

/** Every check the main bank account has ever paid. */
async function bankChecks(admin: Admin): Promise<BankCheck[]> {
  const accts = mustRead("the bank accounts", await admin.from("plaid_accounts").select("account_id, role, books_entity").eq("books_entity", "greenway")) as { account_id: string; role: string | null }[] | null;
  const ids = (accts ?? []).filter((a) => ROLE_TO_CASH_ACCOUNT[a.role ?? ""] === "10200").map((a) => a.account_id);
  if (ids.length === 0) return [];
  const rows = await pagedAll<{ transaction_id: string; name: string | null; date: string; amount_cents: number | string }>(async (from, to) =>
    (mustRead("the bank's checks", await admin.from("plaid_transactions").select("transaction_id, name, date, amount_cents").in("account_id", ids)
      .eq("removed", false).eq("pending", false).ilike("name", "check %").gt("amount_cents", 0).order("transaction_id").range(from, to)) ?? []));
  return rows.flatMap((r) => {
    const number = checkNumber(r.name);
    return number ? [{ transactionId: r.transaction_id, number, date: String(r.date).slice(0, 10), amountCents: Number(r.amount_cents) }] : [];
  });
}

/** Accounts Payable lines in the books (drafts count: they are already spoken for), and those of the practice months. */
async function apEntries(admin: Admin): Promise<ApEntry[]> {
  const ent = mustRead("the set of books", await admin.from("gl_entities").select("id").eq("code", "greenway").maybeSingle()) as { id: string } | null;
  if (!ent) throw new Error("There is no set of books called greenway.");
  type Row = { amount_cents: number | string; description: string | null; gl_journals: { source_ref: string | null; memo: string | null; journal_date: string } };
  const live = await pagedAll<Row>(async (from, to) =>
    ((mustRead("what is owed to vendors", await admin.from("gl_journal_lines")
      .select("id, amount_cents, description, gl_accounts!inner(code), gl_journals!inner(source_ref, memo, journal_date, entity_id, status)")
      .eq("gl_accounts.code", AP_ACCOUNT).eq("gl_journals.entity_id", ent.id).in("gl_journals.status", ["draft", "posted", "reversed"])
      .order("id").range(from, to)) ?? []) as unknown as Row[]));
  type Old = { source_ref: string | null; entry_date: string; row_data: { memo?: string | null } | null; lines: { account_code: string; amount_cents: number | string; description: string | null }[] };
  const old = await pagedAll<Old>(async (from, to) =>
    ((mustRead("the practice months' bills", await admin.from("gl_practice_archive").select("id, source_ref, entry_date, row_data, lines")
      .eq("kind", "entry").eq("entity_code", "greenway").in("status", ["draft", "posted", "reversed"])
      .or("source_ref.like.manifest:%,source_ref.like.nc-invoice:%,source_ref.like.vendor-pay:%,source_ref.like.check-paid:%").order("id").range(from, to)) ?? []) as unknown as Old[]));
  return [
    ...live.map((l) => ({ source_ref: l.gl_journals.source_ref, memo: l.gl_journals.memo, journal_date: String(l.gl_journals.journal_date).slice(0, 10), description: l.description, amount_cents: Number(l.amount_cents) })),
    ...old.flatMap((o) => o.lines.filter((l) => l.account_code === AP_ACCOUNT).map((l) => ({ source_ref: o.source_ref, memo: o.row_data?.memo ?? null, journal_date: String(o.entry_date).slice(0, 10), description: l.description, amount_cents: Number(l.amount_cents) }))),
  ];
}

function openBooksBills(entries: readonly ApEntry[]): { bills: OpenBill[]; usedSage: Set<string> } {
  const docs = new Map<string, OpenBill>();
  const usedSage = new Set<string>();
  const sageNet = new Map<string, number>();
  for (const e of entries) {
    const direct = billKeyFromLine(e.description);
    if (direct?.startsWith("sage:")) { sageNet.set(direct, (sageNet.get(direct) ?? 0) + e.amount_cents); continue; }
    const c = classifyApLine({ ...e, journal_no: 0, debit_cents: 0, credit_cents: 0 });
    if (!c.key.startsWith("manifest:") && !c.key.startsWith(ACCESSORY_BILL_PREFIX)) continue;
    const d = docs.get(c.key) ?? { key: c.key, from: "books" as const, vendor: "", ref: c.ref, date: e.journal_date, openCents: 0 };
    if (c.ref && !d.ref) d.ref = c.ref;
    d.openCents -= e.amount_cents;
    if (c.kind === "bill" && c.vendor) { d.vendor = c.vendor; d.date = e.journal_date; }
    else if (!d.vendor && c.vendor) d.vendor = c.vendor;
    docs.set(c.key, d);
  }
  for (const [k, v] of sageNet) if (v > 0) usedSage.add(k);
  return { bills: [...docs.values()].filter((d) => d.openCents > 0 && d.vendor), usedSage };
}

type SageUnpaid = { bills: OpenBill[]; recorded: Set<string> };
/** Sage's newest unpaid list, and the check numbers Sage already knows about. */
async function sageUnpaid(admin: Admin): Promise<SageUnpaid> {
  const up = mustRead("the Sage uploads", await admin.from("sage_import_uploads").select("id, report_kind, created_at").in("report_kind", ["aged_payables", "sample_payments"])
    .not("records_loaded_at", "is", null).order("created_at", { ascending: false }).range(0, 49)) as { id: string; report_kind: string }[] | null;
  const ap = (up ?? []).find((u) => u.report_kind === "aged_payables");
  const pays = (up ?? []).filter((u) => u.report_kind === "sample_payments").map((u) => u.id);
  const seen = new Map<string, number>();
  type Rec = { party_id: string | null; party_name: string | null; reference: string | null; amount_cents: number | string | null; raw: Record<string, string> };
  const lines = ap ? await pagedAll<Rec>(async (from, to) => ((mustRead("Sage's unpaid bills", await admin.from("sage_records").select("party_id, party_name, reference, amount_cents, raw").eq("upload_id", ap.id).eq("is_total", false).order("line_no").range(from, to)) ?? []) as Rec[])) : [];
  const numbers = pays.length ? await pagedAll<{ n: string | null }>(async (from, to) => ((mustRead("Sage's checks", await admin.from("sage_records").select("n:raw->>\"Check Number\"").in("upload_id", pays).order("upload_id").order("line_no").range(from, to)) ?? []) as unknown as { n: string | null }[])) : [];
  return {
    bills: lines.map((l) => {
      const base = `sage:${l.party_id ?? ""}|${l.reference ?? ""}`.replace(/[()]/g, "");
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      return { key: n === 1 ? base : `${base}#${n}`, from: "sage" as const, vendor: l.party_name ?? l.party_id ?? "Unknown vendor", ref: l.reference ?? "", date: null, openCents: Number(l.amount_cents ?? 0) };
    }),
    recorded: new Set(numbers.map((r) => (r.n ?? "").trim().replace(/^0+/, "")).filter(Boolean)),
  };
}

export type SagePaidView = { listed: number; paidCount: number; paidCents: number; open: OpenBill[]; openCents: number };
/** For the Conversion page: which of Sage's unpaid bills the bank shows a check for. */
export async function readSageUnpaidAgainstBank(): Promise<SagePaidView | { error: string }> {
  try {
    const admin = createSupabaseAdminClient();
    const [s, checks] = await Promise.all([sageUnpaid(admin), bankChecks(admin)]);
    const r = splitUnpaidByChecks(s.bills, checks, s.recorded);
    const sum = (xs: readonly OpenBill[]) => xs.reduce((a, b) => a + b.openCents, 0);
    return { listed: s.bills.length, paidCount: r.paid.length, paidCents: sum(r.paid.map((p) => p.bill)), open: r.open, openCents: sum(r.open) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

export type VendorCheckBoard = { booksStart: string; checks: { check: BankCheck; suggested: OpenBill[] | null }[]; bills: OpenBill[]; filed: number };

export async function readVendorChecks(): Promise<VendorCheckBoard> {
  const admin = createSupabaseAdminClient();
  const booksStart = await booksStartDay(admin);
  const [all, entries, sage] = await Promise.all([bankChecks(admin), apEntries(admin), sageUnpaid(admin)]);
  const inBooks = all.filter((c) => c.date >= booksStart).sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number));
  const explained = inBooks.length ? await alreadyExplained(admin, inBooks.map((c) => c.transactionId)) : { ok: true as const, value: new Set<string>() };
  if (!explained.ok) throw new Error(explained.error);
  const waiting = inBooks.filter((c) => !explained.value.has(c.transactionId));
  const own = openBooksBills(entries);
  // A Sage bill that a check paid before these books start is finished.
  const older = splitUnpaidByChecks(sage.bills, all.filter((c) => c.date < booksStart), sage.recorded).open.filter((b) => b.openCents > 0 && !own.usedSage.has(b.key));
  const bills = [...own.bills, ...older];
  const s = suggestBills(waiting, bills);
  return { booksStart, checks: waiting.map((check) => ({ check, suggested: s.get(check.transactionId) ?? null })), bills, filed: inBooks.length - waiting.length };
}

type Done = { ok: boolean; message: string };
async function file(check: BankCheck, bills: readonly OpenBill[], booksStart: string): Promise<Done> {
  const p = planVendorCheck(check, bills, booksStart);
  if (!p.ok) return p;
  const r = await submitJournal({ ...p.plan, lines: p.plan.lines.map((l) => ({ ...l })) });
  return r.ok ? { ok: true, message: `Check ${check.number}: ${r.outcome === "duplicate" ? "already in the books" : "filed as a draft. Approve it in Drafts"}.` } : { ok: false, message: r.message };
}

export async function fileVendorCheck(transactionId: string, billKeys: readonly string[]): Promise<Done> {
  return orRefuse(async () => {
    if (!isSupabaseServiceConfigured) return { ok: false, message: "Supabase isn't configured." };
    const b = await readVendorChecks();
    const row = b.checks.find((c) => c.check.transactionId === transactionId);
    if (!row) return { ok: false, message: "That check is already in the books, or the bank has withdrawn it. Nothing was filed." };
    const picked = b.bills.filter((x) => billKeys.includes(x.key));
    if (picked.length !== new Set(billKeys).size) return { ok: false, message: "One of those bills is no longer open. Nothing was filed." };
    return file(row.check, picked, b.booksStart);
  });
}

/** Files every check whose bills are certain, as drafts. */
export async function fileSuggestedChecks(): Promise<Done> {
  return orRefuse(async () => {
    if (!isSupabaseServiceConfigured) return { ok: false, message: "Supabase isn't configured." };
    const b = await readVendorChecks();
    let filed = 0;
    const problems: string[] = [];
    for (const c of b.checks) {
      if (!c.suggested) continue;
      const r = await file(c.check, c.suggested, b.booksStart);
      if (r.ok) filed += 1;
      else problems.push(`Check ${c.check.number}: ${r.message}`);
    }
    const said = `${filed} ${filed === 1 ? "check" : "checks"} filed as drafts. Approve them in Drafts.`;
    return problems.length ? { ok: false, message: `${said} ${problems.length} could not be: ${problems.slice(0, 3).join(" ")}` } : { ok: true, message: said };
  });
}
