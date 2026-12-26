/**
 * src/app/admin/books/bank/VendorRulesTab.tsx   (BA-12)
 *
 * Michael, verbatim: "creating ways for me to match expenses to vendors and
 * their ledger accounts so future expenses can be auto booked. Like recurring
 * utilities". And: "I like to have my hand held."
 *
 * Three steps, top to bottom: the vendors still waiting for a rule, one rule
 * tested against past charges before it is saved, and the rules already saved
 * with automatic posting as a separate, limited approval.
 *
 * The test is a plain GET, so looking never writes. Every check is in
 * vendor-rule-core and runs again when the rule is saved.
 */
import Link from "next/link";

import { formatCents } from "@/lib/accounting/bank-match-core";
import {
  asRuleEntity,
  checkRule,
  isPersonalRule,
  MIN_PRIOR_CHARGES,
  payeesToSetUp,
  RULE_ENTITIES,
  usualAmountCents,
  type RuleEntity,
} from "@/lib/accounting/vendor-rule-core";
import { HISTORY_DAYS, loadAccountChoices, loadPastCharges, loadVendorRules } from "@/lib/accounting/vendor-rule-store";
import { pacificToday } from "@/lib/reports/timezone";
import { approveAutoPostAction, saveVendorRuleAction, setVendorRuleActiveAction, stopAutoPostAction } from "./actions";

const BOOKS_NAME: Record<RuleEntity, string> = {
  greenway: "Greenway (the store)",
  atm: "ATM company",
  landholding: "Landholding (the building)",
};
const field = "rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white";
const card = "rounded-2xl border border-white/10 bg-white/[0.02] p-5";
const quiet = "rounded-lg border border-white/15 px-3 py-1.5 text-xs text-white/75 transition hover:bg-white/5";
const strong = "rounded-lg bg-emerald-500/90 px-4 py-2 text-sm font-semibold text-black";

export default async function VendorRulesTab(props: { payee?: string; account?: string; entity?: string; kind?: string }) {
  const [rules, history, choices] = await Promise.all([loadVendorRules(), loadPastCharges(), loadAccountChoices()]);
  if (!rules.ok || !history.ok || !choices.ok) {
    const why = [rules, history, choices].flatMap((r) => (r.ok ? [] : [r.error]));
    return <p className="rounded-xl border border-rose-400/30 bg-rose-400/10 p-3 text-sm text-rose-200">{why.join(" ")}</p>;
  }
  const today = pacificToday();
  const todo = payeesToSetUp(history.value, rules.value);
  const entity = asRuleEntity(props.entity) ?? "greenway";
  const kind = props.kind === "contains" ? "contains" : "exact";
  const payee = props.payee?.trim() ?? "";
  const account = props.account?.trim() ?? "";
  // Only an account this screen offers; anything typed into the address is ignored.
  const picked = choices.value.find((c) => c.code === account) ?? null;
  const check =
    payee !== "" && picked
      ? checkRule({ matchKind: kind === "contains" ? "merchant_contains" : "merchant_exact", payee, account: picked.code, entity }, rules.value, history.value)
      : null;

  return (
    <div className="space-y-6">
      <section className={card}>
        <h2 className="text-sm font-semibold text-white/90">1. Vendors waiting for a rule ({todo.length})</h2>
        <p className="mt-1 max-w-3xl text-sm text-white/60">
          These were charged at least twice in the last {HISTORY_DAYS} days and the system does not know where they go.
          Press Set up on one. Taxes, card bills, checks and transfers are left out because they are not expenses.
        </p>
        {todo.length === 0 ? (
          <p className="mt-3 text-sm text-emerald-300">Every repeat vendor has a place to go.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm text-white/75">
              <thead className="text-xs text-white/45">
                <tr>
                  <th className="py-1.5 pr-3 font-medium">Vendor</th>
                  <th className="pr-3 font-medium">Paid by</th>
                  <th className="pr-3 text-right font-medium">Charges</th>
                  <th className="pr-3 text-right font-medium">Range</th>
                  <th className="pr-3 font-medium">Last</th>
                  <th className="pr-3 font-medium">Suggested</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {todo.map((t) => (
                  <tr key={`${t.entity}|${t.payee}`} className="border-t border-white/5 align-top">
                    <td className="py-2 pr-3">
                      {t.payee}
                      {t.buildingCost && (
                        <p className="max-w-xs text-xs text-amber-200/80">
                          Sage books this as a building cost, but this account belongs to {BOOKS_NAME[t.entity]}. Ask your CPA
                          which company it belongs to before you save a rule.
                        </p>
                      )}
                    </td>
                    <td className="pr-3">{BOOKS_NAME[t.entity]}</td>
                    <td className="pr-3 text-right">{t.count}</td>
                    <td className="whitespace-nowrap pr-3 text-right">
                      {t.lowCents === t.highCents ? formatCents(t.lowCents) : `${formatCents(t.lowCents)} to ${formatCents(t.highCents)}`}
                    </td>
                    <td className="whitespace-nowrap pr-3">{t.lastDate}</td>
                    <td className="pr-3">{choices.value.find((c) => c.code === t.suggestedAccount)?.name ?? "You choose"}</td>
                    <td className="py-1.5 text-right">
                      <Link
                        href={`/admin/books/bank?tab=rules&payee=${encodeURIComponent(t.payee)}&entity=${t.entity}&account=${t.suggestedAccount ?? ""}#new-rule`}
                        className={quiet}
                      >
                        Set up
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section id="new-rule" className={card}>
        <h2 className="text-sm font-semibold text-white/90">2. Test a rule, then save it</h2>
        <p className="mt-1 max-w-3xl text-sm text-white/60">
          Testing changes nothing. It shows the past charges the rule would have caught, so you can see it is right first.
        </p>
        <form method="get" action="/admin/books/bank#new-rule" className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <input type="hidden" name="tab" value="rules" />
          <label className="text-xs text-white/60">
            Vendor name, as the bank shows it
            <input name="payee" required defaultValue={payee} className={`${field} mt-1 w-full`} />
          </label>
          <label className="text-xs text-white/60">
            Match
            <select name="kind" defaultValue={kind} className={`${field} mt-1 w-full`}>
              <option value="exact">This exact name (safest)</option>
              <option value="contains">Any name containing this</option>
            </select>
          </label>
          <label className="text-xs text-white/60">
            Which business pays it
            <select name="entity" defaultValue={entity} className={`${field} mt-1 w-full`}>
              {RULE_ENTITIES.map((e) => (
                <option key={e} value={e}>
                  {BOOKS_NAME[e]}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-white/60">
            Ledger account
            <select name="account" required defaultValue={picked?.code ?? ""} className={`${field} mt-1 w-full`}>
              <option value="">Choose an account</option>
              {choices.value.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} {c.name}
                </option>
              ))}
            </select>
          </label>
          <button className={`${quiet} sm:col-span-2 lg:col-span-4`}>Test it</button>
        </form>

        {check && !check.ok && (
          <div className="mt-3 rounded-xl border border-amber-400/25 bg-amber-400/[0.06] p-3 text-sm text-amber-200/90">
            {check.message}{" "}
            {check.href && (
              <Link href={check.href} className="font-semibold underline">
                {check.linkLabel}
              </Link>
            )}
          </div>
        )}
        {check?.ok && picked && (
          <div className="mt-3 rounded-xl border border-emerald-400/25 bg-emerald-400/[0.05] p-4 text-sm text-white/75">
            <p>
              <strong className="text-white">{check.matchValue}</strong> will go to{" "}
              <strong className="text-white">
                {picked.code} {picked.name}
              </strong>
              . It would have caught {check.caught.length} past charge{check.caught.length === 1 ? "" : "s"}
              {check.caught.length === 0 ? ". Check the spelling against the bank before saving." : ":"}
            </p>
            <ul className="mt-2 space-y-0.5 text-xs text-white/60">
              {check.caught.slice(0, 12).map((c) => (
                <li key={c.transactionId}>
                  {c.date} · {c.payee} · {formatCents(c.amountCents)}
                </li>
              ))}
              {check.caught.length > 12 && <li>and {check.caught.length - 12} more</li>}
            </ul>
            {isPersonalRule({ account: picked.code }) && (
              <p className="mt-2 text-xs text-amber-200/90">
                This says the vendor is always personal: money you took out, not a store expense. The entry says "Personal"
                instead of the vendor&apos;s name. If the store also buys from them, do not save this.
              </p>
            )}
            <form action={saveVendorRuleAction} className="mt-3">
              <input type="hidden" name="payee" value={payee} />
              <input type="hidden" name="kind" value={kind} />
              <input type="hidden" name="entity" value={entity} />
              <input type="hidden" name="account" value={picked.code} />
              <button className={strong}>Save this rule</button>
            </form>
          </div>
        )}
      </section>

      <section className={card}>
        <h2 className="text-sm font-semibold text-white/90">3. Your rules ({rules.value.length})</h2>
        <p className="mt-1 max-w-3xl text-sm text-white/60">
          A rule files its charges as drafts. If you want one to post by itself, turn that on here with a limit. It then runs
          each morning after the bank refresh, and whenever you press File charges. A charge over your limit or too far
          from the usual amount waits in Drafts instead.
        </p>
        <ul className="mt-3 space-y-3">
          {rules.value.map((r) => {
            const usual = usualAmountCents(r, history.value, today);
            const auto = r.autoPost?.active === true;
            return (
              <li key={r.id} className="rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-white/75">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong className="text-white">{r.matchValue}</strong>
                    {r.matchKind === "merchant_contains" ? " (any name containing this)" : ""} to {r.account} {r.accountName}
                    {!r.active && <span className="ml-2 rounded bg-white/10 px-1.5 text-[10px]">OFF</span>}
                    {auto && <span className="ml-2 rounded bg-emerald-400/20 px-1.5 text-[10px] text-emerald-200">AUTO</span>}
                  </span>
                  <form action={setVendorRuleActiveAction}>
                    <input type="hidden" name="rule_id" value={r.id} />
                    <input type="hidden" name="active" value={r.active ? "no" : "yes"} />
                    <button className={quiet}>{r.active ? "Turn rule off" : "Turn rule on"}</button>
                  </form>
                </div>
                <p className="mt-1 text-xs text-white/50">
                  {BOOKS_NAME[r.entity]} · used {r.timesApplied} time{r.timesApplied === 1 ? "" : "s"} ·{" "}
                  {usual === null ? `no usual amount yet (needs ${MIN_PRIOR_CHARGES} charges)` : `usually ${formatCents(usual)}`}
                </p>
                {r.active && isPersonalRule(r) && <p className="mt-1 text-xs text-white/50">Always personal. Each charge waits in Drafts as money you took out.</p>}
                {r.active && !isPersonalRule(r) && (
                  <div className="mt-2 flex flex-wrap items-end gap-2">
                    <form action={approveAutoPostAction} className="flex flex-wrap items-end gap-2">
                      <input type="hidden" name="rule_id" value={r.id} />
                      <label className="text-xs text-white/55">
                        Never more than $
                        <input
                          name="max"
                          required
                          inputMode="decimal"
                          defaultValue={r.autoPost ? (r.autoPost.maxCents / 100).toFixed(2) : ""}
                          className={`${field} ml-1 w-28 py-1`}
                        />
                      </label>
                      <label className="text-xs text-white/55">
                        and within
                        <input
                          name="percent"
                          type="number"
                          min={0}
                          max={100}
                          step={1}
                          required
                          defaultValue={r.autoPost ? r.autoPost.tolMilliPct / 1000 : 25}
                          className={`${field} mx-1 w-20 py-1`}
                        />
                        % of the usual amount
                      </label>
                      <button className={quiet}>{auto ? "Change limits" : "Let it post by itself"}</button>
                    </form>
                    {auto && (
                      <form action={stopAutoPostAction}>
                        <input type="hidden" name="rule_id" value={r.id} />
                        <button className={quiet}>Stop automatic posting</button>
                      </form>
                    )}
                  </div>
                )}
              </li>
            );
          })}
          {rules.value.length === 0 && <li className="text-sm text-white/50">None yet. Start with step 1.</li>}
        </ul>
      </section>
    </div>
  );
}
