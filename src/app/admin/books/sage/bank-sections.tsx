/**
 * src/app/admin/books/sage/bank-sections.tsx  (U2 + U3)
 *
 *  BankStatusCard  which bank accounts are connected (Plaid), their health, balance and Sage cash account.
 *  BankPreview     the exact entries each bank download will contain, shown as debit / credit lines
 *                  before anything is downloaded (cash moves → Cash Receipts, vendor → Payments, rest → GJ).
 */
import { listBankStatus, loadConfirmedSplit } from "@/lib/accounting/sage-bridge";
import { cashMoveKind, type CodedBankLine } from "@/lib/accounting/sage-bridge-core";

const box = "rounded-xl border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4";
const usd = (c: number) => `$${(Math.abs(c) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-US", { timeZone: "America/Los_Angeles", dateStyle: "medium", timeStyle: "short" }) : "never");

export async function BankStatusCard() {
  const rows = await listBankStatus();
  const healthy = rows.filter((r) => r.active && r.itemStatus === "healthy").length;
  return (
    <section className={`${box} space-y-2 text-sm`}>
      <h2 className="font-bold">Bank connections</h2>
      {rows.length === 0 ? (
        <p>No bank is connected yet. Connect your checking accounts on <a className="underline" href="/admin/books/bank">Bank &amp; Reconcile</a> (Plaid), then come back to map each one to its Sage cash account.</p>
      ) : (
        <>
          <p className="text-[var(--admin-text-muted)]">
            {healthy} of {rows.length} accounts connected and syncing. Each one needs its Sage cash account (Setup tab) before its lines can go to Sage.
          </p>
          <div className="overflow-auto">
            <table className="w-full text-xs">
              <thead><tr className="text-left"><th>Account</th><th>Bank</th><th>Connection</th><th>Balance</th><th>Last sync</th><th>Sage cash account</th></tr></thead>
              <tbody>
                {rows.map((r) => {
                  const ok = r.active && r.itemStatus === "healthy";
                  return (
                    <tr key={r.account_id} className="border-t border-[var(--admin-border)]">
                      <td>{r.label}{r.role ? <span className="ml-1 text-[var(--admin-text-muted)]">({r.role})</span> : null}</td>
                      <td>{r.institution}</td>
                      <td className={ok ? "text-emerald-400" : "text-amber-400"}>
                        {ok ? "● Connected" : !r.active ? "○ Turned off" : r.itemStatus === "login_required" ? "▲ Sign in again (Bank & Reconcile)" : `▲ ${r.itemStatus}`}
                      </td>
                      <td>{r.balanceCents == null ? "—" : usd(r.balanceCents)}<span className="ml-1 text-[var(--admin-text-muted)]">{r.balanceAt ? `as of ${when(r.balanceAt)}` : ""}</span></td>
                      <td>{when(r.lastSync)}</td>
                      <td className={r.sage_cash_account ? "" : "text-amber-400"}>{r.sage_cash_account || "not mapped → Setup"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

function EntryTable({ title, how, lines, kindOf }: { title: string; how: string; lines: CodedBankLine[]; kindOf?: (l: CodedBankLine) => string }) {
  const total = lines.reduce((t, l) => t + Math.abs(l.amountCents), 0);
  return (
    <div className="space-y-1">
      <h3 className="font-semibold">{title} <span className="text-[var(--admin-text-muted)]">· {lines.length} entr{lines.length === 1 ? "y" : "ies"} · {usd(total)}</span></h3>
      <p className="text-xs text-[var(--admin-text-muted)]">{how}</p>
      {lines.length > 0 ? (
        <div className="max-h-72 overflow-auto">
          <table className="w-full text-xs">
            <thead><tr className="text-left"><th>Date</th>{kindOf ? <th>Type</th> : null}<th>Description</th><th>Debit (DR)</th><th>Credit (CR)</th><th className="text-right">Amount</th></tr></thead>
            <tbody>
              {[...lines].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 200).map((l) => (
                <tr key={l.id} className="border-t border-[var(--admin-border)]">
                  <td className="whitespace-nowrap">{l.date}</td>
                  {kindOf ? <td>{kindOf(l)}</td> : null}
                  <td>{l.memo || l.name}{l.vendorSageId ? <span className="ml-1 text-[var(--admin-text-muted)]">({l.vendorSageId})</span> : null}</td>
                  <td className="font-mono">{l.debit}</td>
                  <td className="font-mono">{l.credit}</td>
                  <td className="text-right">{usd(l.amountCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

export async function BankPreview() {
  const { split, bankCash, cashOnHand, noSageId } = await loadConfirmedSplit();
  const label = { deposit: "Cash deposit", transfer: "Transfer", change: "Change fund" } as const;
  const kindOf = (l: CodedBankLine) => {
    const k = cashMoveKind(l, cashOnHand, bankCash);
    return k ? label[k] : "";
  };
  const nothing = split.receipts.length + split.payments.length + split.journal.length === 0;
  return (
    <section className={`${box} space-y-3 text-sm`}>
      <h2 className="font-bold">Preview: what each bank download will post in Sage</h2>
      {!cashOnHand ? <p className="text-amber-400">Cash on hand account is not set (Mappings → Sage export settings). Cash deposits and change-fund withdrawals can&apos;t be recognised until it is.</p> : null}
      {nothing ? <p>No coded lines are waiting. Code bank lines on the Bank lines tab first.</p> : null}
      <EntryTable
        title="Cash Receipts (cash moves)"
        how="Deposits of register cash (DR bank, CR cash on hand), transfers between your checking accounts (DR receiving bank, CR sending bank) and change-fund withdrawals of small bills and coins (DR cash on hand, CR bank). In Sage these land in the Receipts journal, the way you already book them."
        lines={split.receipts}
        kindOf={kindOf}
      />
      {split.paired.length ? (
        <p className="text-xs text-[var(--admin-text-muted)]">
          {split.paired.length} transfer line(s) are the &quot;money out&quot; half of a transfer whose &quot;money in&quot; half is above. They are not exported again, and they are marked sent together with the receipts.
        </p>
      ) : null}
      <EntryTable title="Payments (vendors with a Sage Vendor ID)" how="Each one is a direct payment: Cash Account = the bank (CR), one distribution to the expense account (DR)." lines={split.payments} />
      <EntryTable title="General Journal (everything else)" how="Two balanced lines per entry. Owner draws, loan payments, and expenses where the vendor has no Sage ID yet." lines={split.journal} />
      {noSageId ? <p className="text-xs text-amber-400">{noSageId} line(s) have a vendor without a Sage Vendor ID, so they are in the General Journal. Add the ID on the Setup tab to move them to Payments.</p> : null}
    </section>
  );
}
