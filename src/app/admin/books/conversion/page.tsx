/**
 * src/app/admin/books/conversion/page.tsx   (slice books-02)
 *
 * THE CONVERSION SCREEN. One page that answers, at a glance, the only question
 * that matters between now and 1 January 2027: "is it safe to switch off Sage?"
 *
 * ---------------------------------------------------------------------------
 * WHAT THE OWNER SAID (Michael, 2026-08-17, verbatim)
 * ---------------------------------------------------------------------------
 *   "I am cutting over from Cultivera pos and sage on November 1st 2026. I will
 *    drop Cultivera completely. I will keep sage and run both books in parallel
 *    until year end. If all goes well, we will drop sage and use our platform
 *    exclusively."
 *
 * "If all goes well" is doing a lot of work in that sentence, and the whole
 * purpose of this page is to refuse to leave it undefined. `canRetireLegacySystem`
 * decides what it means, this page shows the answer, and the answer is allowed
 * to be "no" for months.
 *
 * ---------------------------------------------------------------------------
 * BK8 UPDATE: the worksheet now has doors (actions.ts) -- stage, exclude,
 * remove, and the two buttons that call the security-definer functions. The
 * reasoning below still holds: the page never bypasses them.
 *
 * WHY THIS PAGE WAS READ-ONLY
 * ---------------------------------------------------------------------------
 * Nothing here posts anything. Blessing the opening balances is a `security
 * definer` database function (0176) that runs the real validations; a screen
 * that could bypass it would be the single most dangerous button in the
 * application, because a wrong opening balance can never be found again — every
 * number afterwards is measured from it, and it balances either way.
 *
 * OWNER-ONLY, like every other set of books, via `requireBooksAccess()` and
 * again in Postgres via `is_owner()` (migration 0185).
 */
import Link from "next/link";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import {
  getConversionConfig,
  getOpeningBalanceSummary,
  listOpeningBalanceRows,
  ENTITY_LABELS,
  isEntityCode,
  type OpeningBalanceRow,
} from "@/lib/accounting/ledger-store";
import {
  CUTOVER_DATE,
  OPENING_BALANCE_DATE,
  PARALLEL_RUN_END,
  EVIDENCE_KINDS,
  formatCents,
  reviewOpeningBalances,
  accountTypeForCode,
  type OpeningRow,
  type EvidenceKind,
  type CutoverSeverity,
} from "@/lib/accounting/cutover-core";
import { RefusalNotice } from "@/components/admin/books/RefusalNotice";
import {
  stageOpeningRowAction,
  excludeOpeningRowAction,
  deleteOpeningRowAction,
  blessOpeningBalancesAction,
  yearEndStepAction,
  closeOpeningEquityAction,
  approveOpeningInventoryAction,
} from "./actions";
import { previewOpeningInventory, readOpeningBlockers } from "@/lib/accounting/opening-balance-service";
import { buildCutoverChecklist, checklistProgress, type ChecklistStatus } from "@/lib/accounting/cutover-checklist-core";
import { readYearEndPreview } from "@/lib/accounting/year-end-step-service";
import { YEAR_END_PHRASE } from "@/lib/accounting/year-end-step-core";
import { listSageUploads } from "@/lib/accounting/sage-helper";
import { readSageOpeningMap } from "@/lib/accounting/sage-opening-map";
import { readSageUnpaidAgainstBank } from "@/lib/accounting/vendor-check-service";
import { SageOpeningSection } from "./sage-opening-section";
import { listLoans } from "@/lib/loans/loan-store";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/** BA-7: payroll year-to-date rows for the cut-over year (read-only count). */
async function countPayrollYtd(year: number): Promise<number> {
  try {
    const { count } = await createSupabaseAdminClient()
      .from("payroll_ytd_accumulators")
      .select("*", { count: "exact", head: true })
      .eq("tax_year", year);
    return count ?? 0;
  } catch {
    return 0;
  }
}

const CHECK_TONE: Record<ChecklistStatus, string> = {
  done: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
  todo: "border-[var(--admin-orange)]/45 bg-[var(--admin-orange)]/[0.08] text-white/85",
  not_needed: "border-white/10 bg-white/[0.03] text-white/45",
};
const CHECK_LABEL: Record<ChecklistStatus, string> = { done: "Done", todo: "To do", not_needed: "Not needed" };

export const dynamic = "force-dynamic";

const SEVERITY_CLS: Record<CutoverSeverity, string> = {
  block: "border-[var(--admin-orange)]/45 bg-[var(--admin-orange)]/[0.08]",
  warn: "border-[var(--admin-gold)]/35 bg-[var(--admin-gold)]/[0.06]",
  note: "border-white/10 bg-white/[0.02]",
};

const SEVERITY_LABEL: Record<CutoverSeverity, string> = {
  block: "Must fix",
  warn: "Worth a look",
  note: "For the record",
};

/**
 * Map a stored worksheet row onto the pure reviewer's input shape.
 *
 * The account TYPE is not stored on the worksheet row; it lives on
 * `gl_accounts`. accountTypeForCode (cutover-core) reads it from this chart's
 * blocks (1-2 assets, 3 liabilities, 4 equity, 5 revenue, 6 COGS, 7 expense,
 * 8 other). BA-2 replaced a local guess here that filed block 2 (inventory) as
 * a liability and block 4 (equity) as income, which would have raised a false
 * P&L warning on the very first equity row.
 */
function toOpeningRow(r: OpeningBalanceRow): OpeningRow {
  return {
    accountCode: r.account_code,
    accountName: r.account_code,
    accountType: accountTypeForCode(r.account_code),
    amountCents: r.amount_cents,
    evidenceKind: r.evidence_kind as EvidenceKind,
    evidenceRef: r.evidence_ref,
    evidenceNote: r.evidence_note,
    status: (r.status === "excluded"
      ? "excluded"
      : r.status === "posted"
        ? "posted"
        : "staged") as OpeningRow["status"],
    exclusionReason: r.exclusion_reason,
  };
}

export default async function ConversionPage({
  searchParams,
}: {
  searchParams: Promise<{ entity?: string; ok?: string; error?: string }>;
}) {
  await requireBooksAccess();
  const sp = await searchParams;
  const entity = sp.entity && isEntityCode(sp.entity) ? sp.entity : "greenway";

  if (!isSupabaseServiceConfigured) {
    return (
      <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6 text-sm text-white/50">
        Supabase isn&apos;t configured in this environment, so the conversion
        status is unavailable.
      </div>
    );
  }

  const [configResult, summaryResult, rowsResult, inventoryPreview, openingBlockers, sageUploads, loans, yearEnd] = await Promise.all([
    getConversionConfig(),
    getOpeningBalanceSummary(entity),
    listOpeningBalanceRows(entity),
    // BA-2: the shelf as it stands right now (read only; nothing is written).
    entity === "greenway" ? previewOpeningInventory(entity) : Promise.resolve(null),
    // GW-134: why the opening balances may not be posted yet (empty = they may).
    readOpeningBlockers(entity),
    // BA-7: facts for the cut-over checklist (read only).
    listSageUploads(200),
    listLoans(),
    // GW-134: what the year-end step would clear. Reading it changes nothing.
    readYearEndPreview(),
  ]);

  const cutover =
    configResult.ok ? configResult.data.cutover_date : CUTOVER_DATE;
  const openingDate =
    configResult.ok ? configResult.data.opening_balance_date : OPENING_BALANCE_DATE;
  const runEnd =
    configResult.ok ? configResult.data.parallel_run_end : PARALLEL_RUN_END;

  const review = rowsResult.ok
    ? reviewOpeningBalances(rowsResult.data.map(toOpeningRow))
    : null;

  // I-02: Sage's trial balance beside the document that proves each amount.
  const [sageOpening, sagePaid] = await Promise.all([readSageOpeningMap(entity, sageUploads), entity === "greenway" ? readSageUnpaidAgainstBank() : null]);

  // BA-7: the Sage → Greenway checklist, every status read from live data.
  const liveRows = rowsResult.ok ? rowsResult.data.filter((r) => r.status !== "excluded") : [];
  const rowsByEvidence: Record<string, number> = {};
  for (const r of liveRows) rowsByEvidence[r.evidence_kind] = (rowsByEvidence[r.evidence_kind] ?? 0) + 1;
  const latestUploadAt: Record<string, string> = {};
  for (const u of sageUploads) if (!latestUploadAt[u.report_kind] || u.created_at > latestUploadAt[u.report_kind]) latestUploadAt[u.report_kind] = u.created_at;
  const checklist = buildCutoverChecklist({
    openingDate,
    entity,
    rowsByEvidence,
    accountCodes: rowsResult.ok ? rowsResult.data.map((r) => r.account_code) : [],
    latestUploadAt,
    loanCount: entity === "greenway" ? loans.length : 0,
    payrollYtdRows: entity === "greenway" ? await countPayrollYtd(Number(cutover.slice(0, 4))) : 0,
  });
  const progress = checklistProgress(checklist);

  return (
    <div className="space-y-6">
      {/* ---------------------------------------------------------------- */}
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold text-white">
          Leaving Cultivera and Sage
        </h1>
        <p className="max-w-3xl text-sm leading-relaxed text-white/60">
          You start keeping the books on this platform on{" "}
          <strong className="text-white/90">{cutover}</strong>. The opening
          balance sheet is dated{" "}
          <strong className="text-white/90">{openingDate}</strong> — the close
          of business the day before — because a balance sheet describes a
          moment, and the moment you want is the instant before the first new
          transaction. You then keep Sage running alongside until{" "}
          <strong className="text-white/90">{runEnd}</strong>, and the two are
          compared. Sage is not switched off until they agree.
        </p>
      </header>

      {/* Entity switcher --------------------------------------------------- */}
      <nav className="flex flex-wrap gap-2">
        {(Object.keys(ENTITY_LABELS) as Array<keyof typeof ENTITY_LABELS>).map(
          (code) => (
            <Link
              key={code}
              href={`/admin/books/conversion?entity=${code}`}
              className={`rounded-full border px-4 py-1.5 text-xs transition ${
                code === entity
                  ? "border-[var(--admin-accent)]/50 bg-[var(--admin-accent)]/10 text-white"
                  : "border-white/10 bg-white/[0.02] text-white/55 hover:text-white/80"
              }`}
            >
              {ENTITY_LABELS[code]}
            </Link>
          ),
        )}
      </nav>

      {!configResult.ok && <RefusalNotice refusal={configResult.refusal} />}
      {sp.ok && (
        <p className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-3 text-sm text-emerald-200">{sp.ok}</p>
      )}
      {sp.error && (
        <p className="rounded-xl border border-[var(--admin-orange)]/45 bg-[var(--admin-orange)]/[0.08] p-3 text-sm text-white/85">{sp.error}</p>
      )}

      {/* ---------------------------------------------------------------- */}
      {/* THE THREE STEPS                                                   */}
      {/* ---------------------------------------------------------------- */}
      <section className="grid gap-4 md:grid-cols-3">
        <article className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
          <p className="text-[11px] uppercase tracking-wide text-white/40">
            Step one
          </p>
          <h2 className="mt-1 text-base font-semibold text-white">
            Write down what you own and owe
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-white/55">
            One row per account, as at {openingDate}, each pointing at a
            document you could physically pick up. This is the only part of the
            conversion that cannot be checked afterwards, so it is the part with
            the most argument built into it.
          </p>
        </article>

        <article className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
          <p className="text-[11px] uppercase tracking-wide text-white/40">
            Step two
          </p>
          <h2 className="mt-1 text-base font-semibold text-white">
            Run both systems side by side
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-white/55">
            From {cutover} to {runEnd} every transaction is recorded in both
            places. It is genuinely double work for two months, and it is the
            only real evidence you will ever get that nothing was lost or
            counted twice in the move.
          </p>
        </article>

        <article className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
          <p className="text-[11px] uppercase tracking-wide text-white/40">
            Step three
          </p>
          <h2 className="mt-1 text-base font-semibold text-white">
            Switch Sage off — only if they agree
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-white/55">
            Account by account, to the cent, with no rounding allowance. If the
            two systems agree completely, they are <em>consistent</em>. That is
            not the same as <em>correct</em>, and this platform will never tell
            you it is.
          </p>
        </article>
      </section>

      {/* BA-7: WHAT TO BRING OVER FROM SAGE ------------------------------ */}
      <section id="sage-checklist" className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-white">What to bring over from Sage — {ENTITY_LABELS[entity]}</h2>
          <span className="text-sm text-white/60" data-testid="cutover-progress">
            {progress.done} of {progress.needed} done
          </span>
        </div>
        <p className="max-w-3xl text-sm text-white/55">
          Every piece of opening data, where it is in Sage 50 (exact menu path), and where it goes here.
          Each status is read live from the books, so a line only turns green when the data is really in.
          Do this for each business (switch above).
        </p>
        <ol className="space-y-2">
          {checklist.map((c, i) => (
            <li key={c.id} className={`rounded-xl border p-3 text-sm ${CHECK_TONE[c.status]}`} data-testid={`cutover-item-${c.id}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-semibold text-white">{i + 1}. {c.what}</p>
                <span className="text-xs uppercase tracking-wide">{CHECK_LABEL[c.status]}</span>
              </div>
              <p className="mt-1 text-white/60">{c.why}</p>
              <p className="mt-1"><span className="text-white/45">In Sage:</span> <strong className="text-white/85">{c.sagePath}</strong>. {c.sageOptions}</p>
              <p className="mt-1"><span className="text-white/45">Here:</span> {c.whereHere} <Link href={c.href} className="underline">Open →</Link></p>
              <p className="mt-1 text-xs text-white/55">{c.statusWhy}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* THE OPENING BALANCE WORKSHEET                                     */}
      {/* ---------------------------------------------------------------- */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-white">
          Your opening balance sheet — {ENTITY_LABELS[entity]}
        </h2>

        {!rowsResult.ok && <RefusalNotice refusal={rowsResult.refusal} />}

        {rowsResult.ok && review && (
          <>
            <div className="grid gap-3 sm:grid-cols-4">
              <Stat label="Rows entered" value={String(review.stagedCount)} />
              <Stat label="Total debits" value={formatCents(review.debitCents)} />
              <Stat
                label="Total credits"
                value={formatCents(review.creditCents)}
              />
              <Stat
                label="Out by"
                value={formatCents(Math.abs(review.differenceCents))}
                tone={review.differenceCents === 0 ? "good" : "warn"}
              />
            </div>

            {review.stagedCount === 0 ? (
              <p className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 text-sm leading-relaxed text-white/55">
                Nothing has been entered yet. That is exactly right for today —
                you cannot write down closing balances for {openingDate} until{" "}
                {openingDate} has happened. When it does, take the final Sage
                trial balance and enter it here one account at a time.
              </p>
            ) : (
              <div className="space-y-3">
                {review.findings.length === 0 && (
                  <p className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 text-sm leading-relaxed text-white/55">
                    Nothing to raise. The worksheet balances, every row has a
                    document behind it, and there are no income or expense
                    accounts on it. Read it once more against the Sage trial
                    balance before you post it — after that it becomes the
                    starting point for every number in the business.
                  </p>
                )}
                {review.findings.map((f) => (
                  <article
                    key={f.code}
                    className={`rounded-2xl border p-5 ${SEVERITY_CLS[f.severity]}`}
                  >
                    <p className="text-[11px] uppercase tracking-wide text-white/45">
                      {SEVERITY_LABEL[f.severity]}
                    </p>
                    <p className="mt-1.5 text-sm leading-relaxed text-white/80">
                      {f.concern}
                    </p>
                    <p className="mt-2 text-sm leading-relaxed text-white/55">
                      {f.suggestion}
                    </p>
                    {f.accountCodes.length > 0 && (
                      <p className="mt-2 font-mono text-xs text-white/40">
                        {f.accountCodes.join(", ")}
                      </p>
                    )}
                  </article>
                ))}
              </div>
            )}
          </>
        )}

        {summaryResult.ok && (
          <p className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 text-sm leading-relaxed text-white/55">
            <span className="text-white/75">The database&apos;s own view: </span>
            {summaryResult.data.verdict}
            {summaryResult.data.frozen && (
              <span className="mt-2 block text-white/75">
                These balances have been posted and are now frozen. That is
                intentional — an opening balance that can still be edited is not
                an opening balance.
              </span>
            )}
          </p>
        )}
      </section>

      {/* BA-2: APPROVE THE OPENING INVENTORY -------------------------------- */}
      {/* Owner, verbatim: "Can you build it so I can just approve the beginning
          inventory balances and they move into the correct places in the books?" */}
      {inventoryPreview && (
        <section id="opening-inventory" className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.02] p-5">
          <h2 className="text-base font-semibold text-white">Opening inventory: approve the shelf</h2>
          <p className="max-w-3xl text-sm leading-relaxed text-white/55">
            The system already holds every product on the shelf: what came over from Cultivera, corrected by the
            full store audit, plus every sale and delivery since. Approving it stages one row per inventory
            account (the same category accounts receiving and sales use) and one matching credit to 40400
            Opening Balance Equity, because the stock was already paid for. Nothing is posted until you press
            Post opening balances below.
          </p>
          {!inventoryPreview.ok ? (
            <p className="rounded-xl border border-[var(--admin-orange)]/45 bg-[var(--admin-orange)]/[0.08] p-3 text-sm text-white/85">{inventoryPreview.message}</p>
          ) : (
            <>
              <p
                className={`rounded-xl border p-3 text-sm ${
                  inventoryPreview.timing.verdict === "right"
                    ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-100"
                    : "border-[var(--admin-gold)]/35 bg-[var(--admin-gold)]/[0.06] text-white/80"
                }`}
              >
                <strong>Read {inventoryPreview.evidenceRef.replace("inventory-snapshot:", "")}.</strong>{" "}
                {inventoryPreview.timing.message}
              </p>
              {!inventoryPreview.plan.ok ? (
                <p className="rounded-xl border border-[var(--admin-orange)]/45 bg-[var(--admin-orange)]/[0.08] p-3 text-sm text-white/85">{inventoryPreview.plan.message}</p>
              ) : (
                <>
                  <p className="text-sm text-white/75">{inventoryPreview.summary}</p>
                  <div className="grid gap-3 sm:grid-cols-4">
                    <Stat label="Inventory value" value={formatCents(inventoryPreview.plan.totalInventoryCents)} />
                    <Stat label="Cannabis lots" value={String(inventoryPreview.cannabisLots)} />
                    <Stat label="Other Inventory items" value={String(inventoryPreview.otherInventoryItems)} />
                    <Stat label="Can't be valued" value={String(inventoryPreview.plan.dropped.length)} tone={inventoryPreview.plan.dropped.length === 0 ? "good" : "warn"} />
                  </div>
                  <table className="w-full text-left text-sm text-white/75">
                    <thead className="text-[11px] uppercase text-white/40">
                      <tr><th>Account</th><th>What</th><th className="text-right">Lots</th><th className="text-right">Debit</th><th className="text-right">Credit</th></tr>
                    </thead>
                    <tbody>
                      {inventoryPreview.plan.lines.map((l) => (
                        <tr key={l.accountCode} className="border-t border-white/5">
                          <td className="py-1.5 font-mono">{l.accountCode}</td>
                          <td>{l.description}</td>
                          <td className="text-right font-mono">{l.lotCount || ""}</td>
                          <td className="text-right font-mono">{l.amountCents > 0 ? formatCents(l.amountCents) : ""}</td>
                          <td className="text-right font-mono">{l.amountCents < 0 ? formatCents(-l.amountCents) : ""}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {inventoryPreview.plan.dropped.length > 0 && (
                    <div className="rounded-xl border border-[var(--admin-orange)]/45 bg-[var(--admin-orange)]/[0.08] p-3 text-sm text-white/85">
                      <p className="font-semibold">Fix these in Inventory first. Approve refuses while any are left, so nothing is silently left off.</p>
                      <ul className="mt-2 list-disc pl-5 text-xs text-white/70">
                        {inventoryPreview.plan.dropped.slice(0, 25).map((d) => (
                          <li key={d.id}>{d.message}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}
              <p className="text-xs text-white/45">
                Left out on purpose: {inventoryPreview.samplesLeftOut} sample lot(s) (they carry no cost) and{" "}
                {inventoryPreview.archivedOtherLeftOut.items} archived Other Inventory item(s) worth{" "}
                {formatCents(inventoryPreview.archivedOtherLeftOut.cents)} (not for sale; un-archive one in Other
                Inventory if it is really on the shelf).
                {inventoryPreview.existing.rows > 0 && (
                  <>
                    {" "}Already on the worksheet: {inventoryPreview.existing.evidenceRef} ({formatCents(inventoryPreview.existing.debitCents)}).
                    Approving again replaces it.
                  </>
                )}
              </p>
              {inventoryPreview.worksheetPosted ? (
                <p className="text-sm text-white/60">The opening balances are posted, so the opening inventory is final. Any correction is a journal entry.</p>
              ) : (
                inventoryPreview.plan.ok && inventoryPreview.plan.dropped.length === 0 && (
                  <form action={approveOpeningInventoryAction} className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="entity" value={entity} />
                    <input name="confirm" required placeholder="Type APPROVE" className="rounded border border-white/10 bg-black/30 px-2 py-1 text-sm" />
                    <button className="rounded-lg bg-[var(--admin-accent)]/25 px-3 py-1.5 text-sm text-white">
                      Approve opening inventory ({formatCents(inventoryPreview.plan.totalInventoryCents)})
                    </button>
                    <Link href="/admin/inventory" className="text-xs text-white/50 underline hover:text-white">Check it in Inventory first</Link>
                  </form>
                )
              )}
            </>
          )}
        </section>
      )}

      {rowsResult.ok && (
        <SageOpeningSection
          view={sageOpening}
          paid={sagePaid}
          entity={entity}
          staged={liveRows.reduce<Record<string, number>>((m, r) => ({ ...m, [r.account_code]: (m[r.account_code] ?? 0) + r.amount_cents }), {})}
          locked={liveRows.some((r) => r.status === "posted")}
        />
      )}

      {/* BK8: THE WORKSHEET DOORS ------------------------------------------ */}
      {rowsResult.ok && (
        <section id="worksheet" className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.02] p-5">
          <h2 className="text-base font-semibold text-white">Enter the worksheet</h2>
          <p className="text-sm text-white/55">
            One row per balance-sheet account at {openingDate}, for anything not listed above. Any
            difference is plugged to 40400 Opening Balance Equity when you post.
          </p>
          <form action={stageOpeningRowAction} className="grid gap-2 sm:grid-cols-6">
            <input type="hidden" name="entity" value={entity} />
            <input name="account_code" required placeholder="Account (e.g. 10200)" className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white" />
            <input name="amount" required placeholder="Amount" className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white" />
            <select name="side" className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white">
              <option value="debit">Debit</option>
              <option value="credit">Credit</option>
            </select>
            <select name="evidence_kind" defaultValue="sage_trial_balance" className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white">
              {EVIDENCE_KINDS.map((k) => (
                <option key={k} value={k}>{k}</option>
              ))}
            </select>
            <input name="evidence_ref" required minLength={3} placeholder="Document ref" className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white" />
            <button className="rounded-lg bg-[var(--admin-accent)]/20 px-3 py-2 text-sm text-white">Stage row</button>
            <input name="evidence_note" placeholder="Note (optional)" className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white sm:col-span-6" />
          </form>

          {rowsResult.data.length > 0 && (
            <table className="w-full text-left text-sm text-white/75">
              <thead className="text-[11px] uppercase text-white/40">
                <tr><th>Account</th><th className="text-right">Amount</th><th>Evidence</th><th>Status</th><th></th></tr>
              </thead>
              <tbody>
                {rowsResult.data.map((r) => (
                  <tr key={r.id ?? r.account_code + r.evidence_ref} className="border-t border-white/5">
                    <td className="py-1.5 font-mono">{r.account_code}</td>
                    <td className="text-right font-mono">{formatCents(r.amount_cents)}</td>
                    <td>{r.evidence_kind}: {r.evidence_ref}</td>
                    <td>{r.status}{r.exclusion_reason ? ` (${r.exclusion_reason})` : ""}</td>
                    <td className="space-x-2 text-right">
                      {r.id && r.status === "staged" && (
                        <form action={excludeOpeningRowAction} className="inline-flex gap-1">
                          <input type="hidden" name="entity" value={entity} />
                          <input type="hidden" name="row_id" value={r.id} />
                          <input name="reason" required minLength={3} placeholder="Reason" className="w-24 rounded border border-white/10 bg-black/30 px-2 py-1 text-xs" />
                          <button className="text-xs text-white/60 hover:text-white">Exclude</button>
                        </form>
                      )}
                      {r.id && r.status !== "posted" && (
                        <form action={deleteOpeningRowAction} className="inline">
                          <input type="hidden" name="entity" value={entity} />
                          <input type="hidden" name="row_id" value={r.id} />
                          <button className="text-xs text-white/60 hover:text-white">Remove</button>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <form id="bless" action={blessOpeningBalancesAction} className="space-y-2 rounded-xl border border-[var(--admin-orange)]/30 p-4">
              <input type="hidden" name="entity" value={entity} />
              <p className="text-sm font-semibold text-white">Post the opening balances</p>
              <p className="text-xs text-white/50">Freezes the worksheet and writes the opening journal dated {openingDate}. Pressing it twice changes nothing.</p>
              {openingBlockers.length > 0 && (
                <div className="rounded-lg border border-[var(--admin-orange)]/45 bg-[var(--admin-orange)]/[0.08] p-2 text-xs text-white/85">
                  <strong>Not yet. Posting is refused until this is cleared:</strong>
                  <ul className="mt-1 list-disc space-y-1 pl-4">
                    {openingBlockers.map((b) => <li key={b}>{b}</li>)}
                  </ul>
                </div>
              )}
              <input name="memo" placeholder="Memo (optional)" className="w-full rounded border border-white/10 bg-black/30 px-2 py-1 text-sm" />
              <input name="confirm" required placeholder="Type POST" className="w-full rounded border border-white/10 bg-black/30 px-2 py-1 text-sm" />
              <button className="rounded-lg bg-[var(--admin-orange)]/25 px-3 py-1.5 text-sm text-white">Post opening balances</button>
            </form>
            <form action={closeOpeningEquityAction} className="space-y-2 rounded-xl border border-white/10 p-4">
              <input type="hidden" name="entity" value={entity} />
              <p className="text-sm font-semibold text-white">Close Opening Balance Equity</p>
              <p className="text-xs text-white/50">Moves whatever is left in 40400 into retained earnings once the opening entry is posted and reviewed.</p>
              <input name="memo" placeholder="Memo (optional)" className="w-full rounded border border-white/10 bg-black/30 px-2 py-1 text-sm" />
              <button className="rounded-lg bg-white/10 px-3 py-1.5 text-sm text-white">Close 40400</button>
            </form>
          </div>
        </section>
      )}

      {/* GW-134: practice months end here ---------------------------------- */}
      <section id="year-end" className="space-y-3 rounded-2xl border border-[var(--admin-orange)]/30 bg-white/[0.02] p-5">
        <h2 className="text-base font-semibold text-white">Start the 2027 books</h2>
        <p className="max-w-3xl text-sm text-white/60">
          November and December 2026 are practice. On or after January 1 this copies every practice entry in all your books to an archive,
          clears them, and sets the opening date to 12/31/2026. Do it once, before you post the opening balances. It cannot be undone from here.
        </p>
        <p className={`text-sm ${yearEnd.state === "done" ? "text-emerald-200" : "text-white/85"}`}>{yearEnd.headline}</p>
        {yearEnd.blockers.length > 0 && (
          <ul className="list-disc space-y-1 pl-5 text-sm text-white/85">{yearEnd.blockers.map((b) => <li key={b}>{b}</li>)}</ul>
        )}
        {(yearEnd.state === "ready" || yearEnd.state === "waiting") && (
          <>
            <div className="grid gap-3 text-xs text-white/70 sm:grid-cols-2">
              <div><p className="font-semibold text-white">Cleared from the books</p><ul className="mt-1 list-disc space-y-1 pl-4">{yearEnd.clears.map((c) => <li key={c}>{c}</li>)}</ul></div>
              <div><p className="font-semibold text-white">Kept</p><ul className="mt-1 list-disc space-y-1 pl-4">{yearEnd.keeps.map((c) => <li key={c}>{c}</li>)}</ul></div>
            </div>
            <details className="text-xs text-white/70">
              <summary className="cursor-pointer text-white/85">What the practice books say today, by account</summary>
              <table className="mt-2 text-left">
                <thead className="text-white/45"><tr><th className="pr-4">Books</th><th className="pr-4">Account</th><th className="text-right">Balance</th></tr></thead>
                <tbody>{yearEnd.balances.map((b) => <tr key={`${b.books}-${b.account}`}><td className="pr-4">{b.books}</td><td className="pr-4">{b.account}</td><td className="text-right tabular-nums">{formatCents(b.cents)}</td></tr>)}</tbody>
              </table>
            </details>
          </>
        )}
        {yearEnd.state === "ready" && (
          <form action={yearEndStepAction} className="flex flex-wrap gap-2">
            <input type="hidden" name="entity" value={entity} />
            <input name="confirm" required autoComplete="off" placeholder={`Type ${YEAR_END_PHRASE}`} className="w-72 rounded border border-white/10 bg-black/30 px-2 py-1 text-sm" />
            <button className="rounded-lg bg-[var(--admin-orange)]/25 px-3 py-1.5 text-sm text-white">Start the 2027 books</button>
          </form>
        )}
      </section>

      {/* ---------------------------------------------------------------- */}
      <footer className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <h2 className="text-base font-semibold text-white">
          The one thing worth over-thinking
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-white/55">
          Inventory. Because of §280E, cost of goods sold is the deduction that
          actually survives for a cannabis retailer — most ordinary expenses do
          not. Your opening inventory feeds directly into that number, so
          understating it on {openingDate} overstates your taxable income for
          the rest of the year and there is no later entry that puts it right.
          Count it. Twice. Against a document, not against Sage.
        </p>
      </footer>
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "good" | "warn";
}) {
  const cls =
    tone === "warn"
      ? "border-[var(--admin-gold)]/35 bg-[var(--admin-gold)]/[0.06]"
      : "border-white/10 bg-white/[0.02]";
  return (
    <div className={`rounded-2xl border p-4 ${cls}`}>
      <p className="text-[11px] uppercase tracking-wide text-white/40">{label}</p>
      <p className="mt-1 font-mono text-lg text-white/90">{value}</p>
    </div>
  );
}
