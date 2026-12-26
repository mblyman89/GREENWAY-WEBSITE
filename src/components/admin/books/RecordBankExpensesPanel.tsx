"use client";

/**
 * src/components/admin/books/RecordBankExpensesPanel.tsx
 *
 * books-88 (D-70). The control that turns a connected bank or ATM account's
 * settled charges into draft journal entries.
 *
 * WHAT THIS SCREEN IS CAREFUL ABOUT
 *
 * It reports REFUSALS as prominently as successes, and it does not round them
 * up into a count. The classifier is measured at 54 of 60 of Michael's real
 * vendors; the other six refuse by name rather than guess an account. If this
 * panel showed "12 recorded" and quietly dropped "3 refused", the six unmapped
 * vendors would be invisible and the books would be silently incomplete - which
 * is the exact failure the bank page's own warning text is about: a
 * reconciliation that ties while an expense is missing.
 *
 * It also states, on the face of it, what has and has not been posted. A charge
 * is a draft awaiting approval unless its vendor rule was approved for automatic
 * posting (BA-12), and those are badged AUTO. A screen that says "recorded" and
 * lets the owner believe the books are updated would be lying by omission.
 *
 * EVERY REFUSAL HAS A WAY FORWARD (BA-12): the screen that handles it, a vendor
 * rule for next time, or an account for this one line.
 */

import { useState, useTransition } from "react";

import { codeBankLineAction, recordBankExpensesAction } from "@/app/admin/books/bank/actions";
import type { BankExpenseOutcome, BankExpenseRunResult } from "@/lib/accounting/bank-expense-service";

export type BankAccountChoice = {
  readonly accountId: string;
  readonly label: string;
  /** Owner-assigned role. null means the account cannot be posted from yet. */
  readonly role: string | null;
  /** True when `role` maps to a chart account (main / atm / credit). */
  readonly postable: boolean;
  /** Whose books the account belongs to, carried into a new vendor rule. */
  readonly booksEntity: string | null;
};

export type LedgerAccountChoice = { readonly code: string; readonly name: string };

type Refused = Extract<BankExpenseOutcome, { kind: "refused" }>;
type Recorded = Extract<BankExpenseOutcome, { kind: "recorded" }>;

const smallButton = "rounded-lg border border-white/15 px-2.5 py-1 text-xs text-white/80 transition hover:bg-white/5 disabled:opacity-40";

/** The ways forward for one line that was not filed. */
function LineFix({ line, booksEntity, ledger }: { line: Refused; booksEntity: string | null; ledger: readonly LedgerAccountChoice[] }) {
  const [account, setAccount] = useState("");
  const [company, setCompany] = useState("");
  const [done, setDone] = useState<{ ok: boolean; message: string } | null>(null);
  const [busy, start] = useTransition();
  const send = (code: string) =>
    start(async () => {
      setDone(await codeBankLineAction({ transactionId: line.transactionId, account: code, company: company || undefined }));
    });

  if (done?.ok) return <p className="mt-2 text-xs text-emerald-300">{done.message}</p>;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      {line.fix && (
        <a href={line.fix.href} className={smallButton}>
          {line.fix.linkLabel}
        </a>
      )}
      {line.canRemember && (
        <a
          href={`/admin/books/bank?tab=rules&payee=${encodeURIComponent(line.merchant)}&entity=${encodeURIComponent(booksEntity ?? "")}#new-rule`}
          className={smallButton}
        >
          Remember this vendor
        </a>
      )}
      {line.canRemember && booksEntity === "greenway" && (
        <a
          href={`/admin/books/bank?tab=rules&payee=${encodeURIComponent(line.merchant)}&entity=greenway&account=41000#new-rule`}
          className={smallButton}
        >
          Always personal
        </a>
      )}
      {line.byHand === "any" && (
        <>
          <select
            aria-label={`Account for ${line.merchant}`}
            value={account}
            onChange={(e) => setAccount(e.target.value)}
            className="rounded-lg border border-white/15 bg-[#11161d] px-2 py-1 text-xs text-white"
          >
            <option value="">Just this once, file it to</option>
            {ledger.map((a) => (
              <option key={a.code} value={a.code}>
                {a.code} {a.name}
              </option>
            ))}
          </select>
          {booksEntity === "greenway" && (
            <select
              aria-label={`Which business ${line.merchant} belongs to`}
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              className="rounded-lg border border-white/15 bg-[#11161d] px-2 py-1 text-xs text-white"
            >
              <option value="">for the store</option>
              <option value="landholding">for the landholding company</option>
            </select>
          )}
          <button type="button" disabled={busy || account === ""} onClick={() => send(account)} className={smallButton}>
            {busy ? "Filing" : "File this line"}
          </button>
        </>
      )}
      {line.byHand === "personal" && (
        <button type="button" disabled={busy} onClick={() => send("41000")} className={smallButton}>
          {busy ? "Filing" : "This was personal"}
        </button>
      )}
      {done && !done.ok && <p className="w-full text-xs text-rose-300">{done.message}</p>}
    </div>
  );
}

function money(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}$${(abs / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function RecordBankExpensesPanel({
  accounts,
  ledger,
}: {
  accounts: readonly BankAccountChoice[];
  ledger: readonly LedgerAccountChoice[];
}) {
  const [selected, setSelected] = useState<string>(
    accounts.find((a) => a.postable)?.accountId ?? "",
  );
  const [result, setResult] = useState<BankExpenseRunResult | null>(null);
  const [pending, startTransition] = useTransition();

  const chosen = accounts.find((a) => a.accountId === selected) ?? null;

  function run() {
    setResult(null);
    startTransition(async () => {
      const r = await recordBankExpensesAction({ plaidAccountId: selected });
      setResult(r);
    });
  }

  if (accounts.length === 0) {
    return (
      <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 text-sm text-white/60">
        No bank accounts are connected yet. Connect one on the Plaid screen and give
        it a role, and its charges can be filed here.
      </div>
    );
  }

  const refusals = (result?.outcomes ?? []).filter((o): o is Refused => o.kind === "refused");
  const recorded = (result?.outcomes ?? []).filter((o): o is Recorded => o.kind === "recorded");
  const posted = recorded.filter((o) => o.outcome === "created" && o.status === "posted").length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex-1 min-w-[240px] text-sm">
          <span className="mb-1 block text-white/60">Account</span>
          <select
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
            className="w-full rounded-lg border border-white/15 bg-[#11161d] px-3 py-2 text-sm text-white"
          >
            <option value="">Choose an account…</option>
            {accounts.map((a) => (
              <option key={a.accountId} value={a.accountId}>
                {a.label}
                {a.postable ? "" : " — no role assigned"}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          onClick={run}
          disabled={pending || selected === ""}
          className="rounded-lg bg-emerald-500/90 px-4 py-2 text-sm font-semibold text-black disabled:opacity-40"
        >
          {pending ? "Reading…" : "File charges as drafts"}
        </button>
      </div>

      {/* An account with no role cannot be posted from, and the reason is worth
          stating BEFORE the button is pressed rather than as a refusal after. */}
      {chosen && !chosen.postable && (
        <p className="rounded-lg border border-amber-400/25 bg-amber-400/[0.06] p-3 text-sm text-amber-200/90">
          This account has not been told what it is yet. Open the Plaid screen and
          give it a role — Main operating, ATM, or Credit card — so the system knows
          which account on the books it stands for. Nothing will be written until
          then.
        </p>
      )}

      <p className="text-xs text-white/45">
        This reads charges that have already settled and files each one as a{" "}
        <strong className="text-white/70">draft</strong> for you to approve. The only ones that
        post by themselves are vendors you approved for that on the Vendor rules tab, and they
        are marked AUTO.
      </p>

      {result && (
        <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.02] p-4">
          {result.error && (
            <p className="text-sm text-rose-300">{result.error}</p>
          )}

          <p className="text-sm text-white/75">
            Read {result.scanned} charge{result.scanned === 1 ? "" : "s"}:{" "}
            <strong className="text-emerald-300">{result.recorded - posted} filed as drafts</strong>,{" "}
            {posted > 0 ? `${posted} posted automatically, ` : ""}
            {result.duplicates} already recorded,{" "}
            <strong className={result.refused > 0 ? "text-amber-300" : "text-white/60"}>
              {result.refused} refused
            </strong>
            .
          </p>

          {/* Refusals FIRST. They are the ones that need a human. */}
          {refusals.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-amber-300">
                Not filed — these need you
              </h4>
              <ul className="space-y-1.5">
                {refusals.map((o) => (
                  <li
                    key={o.transactionId}
                    className="rounded-lg border border-amber-400/20 bg-amber-400/[0.04] p-2.5 text-sm"
                  >
                    <div className="flex flex-wrap justify-between gap-2">
                      <span className="font-medium text-white/85">{o.merchant}</span>
                      <span className="text-white/60">{money(o.amountCents)}</span>
                    </div>
                    <p className="mt-1 text-xs text-amber-200/80">
                      {o.message}
                    </p>
                    <LineFix line={o} booksEntity={chosen?.booksEntity ?? null} ledger={ledger} />
                  </li>
                ))}
              </ul>
            </div>
          )}

          {recorded.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-emerald-300">
                Filed as drafts
              </h4>
              <ul className="space-y-1">
                {recorded.map((o) => (
                  <li
                    key={o.transactionId}
                    className="flex flex-wrap justify-between gap-2 text-sm text-white/70"
                  >
                    <span>
                      {o.merchant}
                      {o.rulePayee && <span className="ml-2 rounded bg-white/10 px-1.5 text-[10px] text-white/60">YOUR RULE</span>}
                      {o.status === "posted" && o.outcome === "created" && (
                        <span className="ml-2 rounded bg-emerald-400/20 px-1.5 text-[10px] text-emerald-200">AUTO</span>
                      )}
                    </span>
                    <span className="text-white/50">
                      {o.account ? `${o.account}  ` : ""}
                      {money(o.amountCents)}
                      {o.outcome === "duplicate" ? " · already recorded" : ""}
                    </span>
                    {o.note && <span className="w-full text-xs text-white/45">{o.note}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {result.recorded - posted > 0 && (
            <a
              href="/admin/books/drafts"
              className="inline-block text-sm font-semibold text-emerald-300 hover:underline"
            >
              Review and approve them →
            </a>
          )}
        </div>
      )}
    </div>
  );
}
