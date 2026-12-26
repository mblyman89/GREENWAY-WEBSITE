/**
 * src/lib/accounting/vendor-rule-store.ts   (BA-12)  SERVER-ONLY
 *
 * Reads and writes the owner's vendor rules.
 *
 * Michael, verbatim: "creating ways for me to match expenses to vendors and
 * their ledger accounts so future expenses can be auto booked."
 *
 * Existing tables, no new ones: the rule is a `gl_account_rules` row (0173), the
 * permission to post by itself is a `gl_posting_templates` row (0174). Every
 * decision is in vendor-rule-core. Every caller sits behind requireBooksAccess().
 */
import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { chunkedIn, pagedAllChecked } from "@/lib/supabase/chunked-in";
import {
  accountsForOneOff,
  asRuleEntity,
  autoPostTemplateCode,
  checkAutoPostLimits,
  checkRule,
  isPersonalRule,
  OWNER_CONTAINS_PRIORITY,
  OWNER_EXACT_PRIORITY,
  type PastCharge,
  type RuleDraft,
  type RuleEntity,
  type VendorRule,
} from "@/lib/accounting/vendor-rule-core";
import { formatCents } from "@/lib/accounting/bank-match-core";
import { merchantTextFor } from "@/lib/accounting/bank-expense-core";
import { pacificToday } from "@/lib/reports/timezone";

type Admin = ReturnType<typeof createSupabaseAdminClient>;
export type Read<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string };
export type Wrote = { readonly ok: boolean; readonly message: string };

/** How far back the previews and the usual amount look. */
export const HISTORY_DAYS = 400;

const yes = <T,>(value: T): Read<T> => ({ ok: true, value });
const no = (error: string): { readonly ok: false; readonly error: string } => ({ ok: false, error });

export async function readAll<Row>(
  what: string,
  page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<Read<Row[]>> {
  let lastError = "";
  const { rows, verdict } = await pagedAllChecked<Row>(
    async (from, to) => {
      const { data, error } = await page(from, to);
      if (error) lastError = error.message;
      return { rows: (data ?? []) as Row[], ok: !error };
    },
    { maxRows: 50_000 },
  );
  return verdict.complete ? yes(rows) : no(`Could not read ${what}: ${lastError || "the read did not finish"}.`);
}

type EntityMaps = { readonly idOf: Map<string, string>; readonly codeOf: Map<string, string> };

async function entities(db: Admin): Promise<Read<EntityMaps>> {
  const { data, error } = await db.from("gl_entities").select("id,code");
  if (error) return no(`Could not read the sets of books: ${error.message}.`);
  const rows = (data ?? []) as { id: string; code: string }[];
  return yes({ idOf: new Map(rows.map((r) => [r.code, r.id])), codeOf: new Map(rows.map((r) => [r.id, r.code])) });
}

export type LedgerChoice = { readonly code: string; readonly name: string };

/** The accounts a bank charge can go to, with their names from the chart. */
export async function loadAccountChoices(db: Admin = createSupabaseAdminClient()): Promise<Read<LedgerChoice[]>> {
  const { data, error } = await db
    .from("gl_accounts")
    .select("code,name")
    .in("code", [...accountsForOneOff()])
    .eq("active", true)
    .order("code");
  if (error) return no(`Could not read the chart of accounts: ${error.message}.`);
  return yes((data ?? []) as LedgerChoice[]);
}

export async function loadVendorRules(db: Admin = createSupabaseAdminClient()): Promise<Read<VendorRule[]>> {
  type Row = {
    id: string;
    match_kind: string;
    match_value: string;
    account_id: string;
    entity_id: string | null;
    cost_class: VendorRule["costClass"];
    times_applied: number | string;
    last_applied_at: string | null;
    active: boolean;
  };
  const rules = await readAll<Row>("your vendor rules", (from, to) =>
    db
      .from("gl_account_rules")
      .select("id,match_kind,match_value,account_id,entity_id,cost_class,times_applied,last_applied_at,active")
      .in("match_kind", ["merchant_exact", "merchant_contains"])
      .order("match_value")
      .order("id")
      .range(from, to),
  );
  if (!rules.ok) return rules;
  if (rules.value.length === 0) return yes([]);

  const ents = await entities(db);
  if (!ents.ok) return ents;
  const accounts = new Map<string, LedgerChoice>();
  const templates = new Map<string, NonNullable<VendorRule["autoPost"]>>();
  try {
    const ids = [...new Set(rules.value.map((r) => r.account_id))];
    for (const a of await chunkedIn<string, { id: string; code: string; name: string }>(ids, async (chunk, from, to) => {
      const { data, error } = await db.from("gl_accounts").select("id,code,name").in("id", chunk).order("id").range(from, to);
      if (error) throw new Error(`the chart of accounts: ${error.message}`);
      return (data ?? []) as { id: string; code: string; name: string }[];
    })) {
      accounts.set(a.id, { code: a.code, name: a.name });
    }
    type Tpl = { code: string; is_active: boolean; tol_milli_pct: number; max_autopost_cents: number | string };
    const codes = rules.value.map((r) => autoPostTemplateCode(r.id));
    for (const t of await chunkedIn<string, Tpl>(codes, async (chunk, from, to) => {
      const { data, error } = await db
        .from("gl_posting_templates")
        .select("code,is_active,tol_milli_pct,max_autopost_cents")
        .in("code", chunk)
        .order("code")
        .range(from, to);
      if (error) throw new Error(`the auto-post approvals: ${error.message}`);
      return (data ?? []) as Tpl[];
    })) {
      templates.set(t.code, { templateCode: t.code, active: t.is_active, tolMilliPct: t.tol_milli_pct, maxCents: Number(t.max_autopost_cents) });
    }
  } catch (e) {
    return no(`Could not read ${e instanceof Error ? e.message : "the rule details"}.`);
  }

  const out: VendorRule[] = [];
  for (const r of rules.value) {
    const entity = asRuleEntity(r.entity_id ? ents.value.codeOf.get(r.entity_id) : null);
    const account = accounts.get(r.account_id);
    // A rule for no particular business, or for one this screen does not offer,
    // is not used: guessing whose cost it is would be D-80 again.
    if (!entity || !account) continue;
    out.push({
      id: r.id,
      matchKind: r.match_kind as VendorRule["matchKind"],
      matchValue: r.match_value,
      account: account.code,
      accountName: account.name,
      entity,
      costClass: r.cost_class,
      active: r.active,
      timesApplied: Number(r.times_applied),
      lastAppliedAt: r.last_applied_at,
      autoPost: templates.get(autoPostTemplateCode(r.id)) ?? null,
    });
  }
  return yes(out);
}

function daysBefore(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
}

/** Settled money-out lines on every business account, for previews and usual amounts. */
export async function loadPastCharges(db: Admin = createSupabaseAdminClient(), today: string = pacificToday()): Promise<Read<PastCharge[]>> {
  const { data: accts, error } = await db.from("plaid_accounts").select("account_id,books_entity");
  if (error) return no(`Could not read the bank accounts: ${error.message}.`);
  const booksOf = new Map<string, RuleEntity>();
  for (const a of (accts ?? []) as { account_id: string; books_entity: string | null }[]) {
    const e = asRuleEntity(a.books_entity);
    if (e) booksOf.set(a.account_id, e);
  }
  if (booksOf.size === 0) return yes([]);
  type Row = {
    transaction_id: string;
    account_id: string;
    amount_cents: number | string;
    date: string;
    merchant_name: string | null;
    name: string | null;
    personal_finance_category_detailed: string | null;
  };
  const rows = await readAll<Row>("the bank feed", (from, to) =>
    db
      .from("plaid_transactions")
      .select("transaction_id,account_id,amount_cents,date,merchant_name,name,personal_finance_category_detailed")
      .in("account_id", [...booksOf.keys()])
      .eq("removed", false)
      .eq("pending", false)
      .gt("amount_cents", 0)
      .gte("date", daysBefore(today, HISTORY_DAYS))
      .order("transaction_id")
      .range(from, to),
  );
  if (!rows.ok) return rows;
  return yes(
    rows.value.map((r) => ({
      transactionId: r.transaction_id,
      payee: merchantTextFor({ merchantName: r.merchant_name, name: r.name }) ?? "",
      amountCents: Number(r.amount_cents),
      date: r.date,
      entity: booksOf.get(r.account_id) as RuleEntity,
      category: r.personal_finance_category_detailed,
    })),
  );
}

async function templateOff(db: Admin, ruleId: string, why: string): Promise<string | null> {
  const { error } = await db
    .from("gl_posting_templates")
    .update({ is_active: false, change_reason: `${why} (${new Date().toISOString()})` })
    .eq("code", autoPostTemplateCode(ruleId))
    .eq("is_active", true);
  return error ? error.message : null;
}

/** Save a rule the owner has just previewed. The same checks run again here. */
export async function saveVendorRule(draft: RuleDraft, actorId: string | null): Promise<Wrote> {
  const db = createSupabaseAdminClient();
  const rules = await loadVendorRules(db);
  if (!rules.ok) return { ok: false, message: rules.error };
  const history = await loadPastCharges(db);
  if (!history.ok) return { ok: false, message: history.error };
  const check = checkRule(draft, rules.value, history.value);
  if (!check.ok) return { ok: false, message: check.message };

  const ents = await entities(db);
  if (!ents.ok) return { ok: false, message: ents.error };
  const entityId = ents.value.idOf.get(draft.entity);
  if (!entityId) return { ok: false, message: `There is no set of books called ${draft.entity}.` };
  const { data: acct, error: acctError } = await db
    .from("gl_accounts")
    .select("id,name")
    .eq("code", draft.account)
    .eq("active", true)
    .maybeSingle();
  if (acctError) return { ok: false, message: `Could not read the chart of accounts: ${acctError.message}.` };
  if (!acct) return { ok: false, message: `Account ${draft.account} is not in the chart of accounts, or is switched off.` };
  const account = acct as { id: string; name: string };

  const existing = rules.value.find(
    (r) => r.matchKind === draft.matchKind && r.matchValue === check.matchValue && r.entity === draft.entity,
  );
  // The approval was for the old account, so it cannot carry over to the new one.
  // Switched off BEFORE the account changes, so nothing can post in between.
  const moved = existing !== undefined && existing.account !== draft.account;
  if (moved && existing.autoPost?.active) {
    const err = await templateOff(db, existing.id, `Account changed from ${existing.account} to ${draft.account}`);
    if (err) return { ok: false, message: `Could not switch off automatic posting first, so nothing was changed: ${err}` };
  }
  const row = {
    account_id: account.id,
    cost_class: check.costClass,
    priority: draft.matchKind === "merchant_exact" ? OWNER_EXACT_PRIORITY : OWNER_CONTAINS_PRIORITY,
    source: "owner",
    active: true,
  };
  const { error } = existing
    ? await db.from("gl_account_rules").update(row).eq("id", existing.id)
    : await db
        .from("gl_account_rules")
        .insert({ ...row, match_kind: draft.matchKind, match_value: check.matchValue, entity_id: entityId, created_by: actorId });
  if (error) return { ok: false, message: `The rule was not saved: ${error.message}` };
  return {
    ok: true,
    message:
      `Saved. ${check.matchValue} now goes to ${draft.account} ${account.name}. ` +
      (moved && existing?.autoPost?.active ? "Automatic posting was switched off because the account changed. " : "") +
      "Entries already filed are not changed.",
  };
}

async function ruleById(db: Admin, ruleId: string): Promise<Read<VendorRule>> {
  const rules = await loadVendorRules(db);
  if (!rules.ok) return rules;
  const rule = rules.value.find((r) => r.id === ruleId);
  return rule ? yes(rule) : no("That rule could not be found. Refresh the page.");
}

/** Turn a rule off (it stops filing and posting) or back on (posting stays off). */
export async function setVendorRuleActive(ruleId: string, active: boolean): Promise<Wrote> {
  const db = createSupabaseAdminClient();
  const found = await ruleById(db, ruleId);
  if (!found.ok) return { ok: false, message: found.error };
  if (!active) {
    const err = await templateOff(db, ruleId, "Rule turned off by the owner");
    if (err) return { ok: false, message: `Could not switch off automatic posting, so the rule was left as it was: ${err}` };
  }
  const { error } = await db.from("gl_account_rules").update({ active }).eq("id", ruleId);
  if (error) return { ok: false, message: `The rule was not changed: ${error.message}` };
  return { ok: true, message: active ? `${found.value.matchValue} is on again. Its charges are filed as drafts.` : `${found.value.matchValue} is off.` };
}

/** The owner approves (or re-approves with new limits) automatic posting for one rule. */
export async function approveAutoPost(ruleId: string, percent: number, maxCents: number | null, actorId: string): Promise<Wrote> {
  const limits = checkAutoPostLimits(percent, maxCents);
  if (!limits.ok) return { ok: false, message: limits.message };
  const db = createSupabaseAdminClient();
  const found = await ruleById(db, ruleId);
  if (!found.ok) return { ok: false, message: found.error };
  const rule = found.value;
  if (!rule.active) return { ok: false, message: "Turn the rule on first." };
  if (isPersonalRule(rule)) return { ok: false, message: "A personal rule always waits for you, so you see what you took out." };
  const ents = await entities(db);
  if (!ents.ok) return { ok: false, message: ents.error };
  const entityId = ents.value.idOf.get(rule.entity);
  if (!entityId) return { ok: false, message: `There is no set of books called ${rule.entity}.` };

  const now = new Date().toISOString();
  const row = {
    description: `Bank charges from ${rule.matchValue} to ${rule.account} ${rule.accountName}`,
    is_active: true,
    approved_by: actorId,
    approved_at: now,
    tol_abs_cents: 0,
    tol_milli_pct: limits.tolMilliPct,
    max_autopost_cents: limits.maxCents,
    change_reason: `Owner approved: up to ${formatCents(limits.maxCents)}, within ${percent}% of the usual amount (${now})`,
  };
  const { error } = rule.autoPost
    ? await db.from("gl_posting_templates").update(row).eq("code", rule.autoPost.templateCode)
    : await db.from("gl_posting_templates").insert({
        ...row,
        code: autoPostTemplateCode(rule.id),
        entity_id: entityId,
        source_kind: "bank",
        // Older charges still come in as drafts; only charges from today post themselves.
        effective_from: pacificToday(),
        created_by: actorId,
      });
  if (error) return { ok: false, message: `Automatic posting was not turned on: ${error.message}` };
  return {
    ok: true,
    message: `${rule.matchValue} now posts by itself up to ${formatCents(limits.maxCents)} when it is within ${percent}% of its usual amount. Anything else waits as a draft.`,
  };
}

export async function stopAutoPost(ruleId: string): Promise<Wrote> {
  const err = await templateOff(createSupabaseAdminClient(), ruleId, "Automatic posting turned off by the owner");
  return err ? { ok: false, message: `Automatic posting was not turned off: ${err}` } : { ok: true, message: "Automatic posting is off. Its charges are filed as drafts." };
}

/** Keep the "used N times" count. A failure here never undoes a filed entry. */
export async function countRuleUses(uses: ReadonlyMap<string, number>, rules: readonly VendorRule[], db: Admin): Promise<string | null> {
  const failed: string[] = [];
  for (const [id, n] of uses) {
    const rule = rules.find((r) => r.id === id);
    if (!rule || n <= 0) continue;
    const { error } = await db
      .from("gl_account_rules")
      .update({ times_applied: rule.timesApplied + n, last_applied_at: new Date().toISOString() })
      .eq("id", id);
    if (error) failed.push(rule.matchValue);
  }
  return failed.length ? `The entries were filed, but the use count was not updated for ${failed.join(", ")}.` : null;
}
