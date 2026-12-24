/**
 * /admin/payroll/[id]/checks   (GAPS-1)
 *
 * Print paper checks for anyone on this pay run with no direct deposit, and the
 * itemized pay statement for everyone. Every figure is the posted pay run's.
 */
import Link from "next/link";
import { notFound } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { parseCheckNo, parseNudge, printDate } from "@/lib/payments/check-print-core";
import { loadPayrollChecks, loadUsedNumbers } from "@/lib/payments/check-print-store";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { FormPrintBar } from "@/components/admin/books/FormPrintBar";
import { CheckSheet, NudgeFields, StatementBody, StatementSheet, StockHelp } from "@/components/admin/checks/CheckSheets";
import { Button, Card, CardHeader } from "@/components/admin/ui";
import { Breadcrumbs } from "@/components/admin/ux";
import { saveCheckNumbersAction } from "./actions";

export const dynamic = "force-dynamic";

const usd = (c: number) => (c / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
const bad = "rounded-[var(--admin-radius)] border border-[var(--admin-danger)] bg-[var(--admin-danger-soft)] px-4 py-3 text-sm text-[var(--admin-danger)]";
const warn = "rounded-[var(--admin-radius)] border border-[var(--admin-gold)]/40 bg-[var(--admin-gold-soft)] px-4 py-3 text-sm text-[var(--admin-gold)]";

export default async function PayrollChecksPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePermission("settings.manage");
  const { id } = await params;
  const sp = await searchParams;
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k][0] : sp[k]) as string | undefined;
  const loaded = await loadPayrollChecks(id);
  if (loaded.ok && !loaded.value) notFound();

  const base = `/admin/payroll/${id}/checks`;
  const r = loaded.ok ? loaded.value : null;
  const everyone = r ? [...r.checks, ...r.deposit].sort((a, b) => a.statement.name.localeCompare(b.statement.name)) : [];
  const who = new Set([sp.who ?? []].flat());
  const picked = (r?.checks ?? []).filter((c) => who.has(c.lineId));
  const first = parseCheckNo(one("first"));
  const [dx, dy] = [parseNudge(one("dx")), parseNudge(one("dy"))];
  const showStatements = one("view") === "statements";

  let stop: string | null = null;
  if (r && !showStatements && one("first") !== undefined) {
    if (picked.length === 0) stop = "Tick at least one person.";
    else if (first === null) stop = "Type the number printed on the first blank check.";
    else if (r.isVoid) stop = "This pay run is void, so nothing can be printed from it.";
    else if (!r.inBooks) stop = "Post this pay run first. Until it is posted the amounts can still change.";
    else if (picked.some((p) => p.blocked)) stop = `${picked.filter((p) => p.blocked).map((p) => p.statement.name).join(", ")}: the pay does not add up. Open the pay run before writing a check.`;
    else {
      try {
        const used = await loadUsedNumbers(new Set(picked.map((p) => p.lineId)));
        const clash = picked.map((_, i) => first + i).find((n) => used.has(n));
        if (clash) stop = `Check ${clash} is already recorded for another payment. Look at the number on the first blank check again.`;
      } catch (e) {
        stop = e instanceof Error ? e.message : String(e);
      }
    }
  }
  const ready = r && !showStatements && first !== null && picked.length > 0 && !stop;
  const problems = [...new Set([...(r?.notes ?? []), ...everyone.flatMap((p) => p.statement.problems)])];
  const canPrintStatements = r !== null && !r.isVoid && r.inBooks;

  return (
    <div className="space-y-6 print:space-y-0">
      <div className="space-y-6 print:hidden">
        <Breadcrumbs items={[{ label: "Payroll", href: "/admin/payroll" }, { label: r?.runTitle ?? "Pay run", href: `/admin/payroll/${id}` }, { label: "Checks and pay statements" }]} />
        <AdminPageHeader title="Checks and pay statements" subtitle="A paper check for anyone without direct deposit, and the pay statement the state requires for everyone." />
        {one("err") ? <p role="alert" className={bad}>{one("err")}</p> : null}
        {one("ok") ? <p role="status" className="rounded-[var(--admin-radius)] border border-[var(--admin-accent)] bg-[var(--admin-accent-soft)] px-4 py-3 text-sm">{one("ok")}</p> : null}
        {!loaded.ok ? <p role="alert" className={bad}>{loaded.error} Nothing can be printed until this loads. Refresh the page to try again.</p> : null}
        {r?.isVoid ? <p role="alert" className={bad}>This pay run is void. Nothing can be printed from it.</p> : null}
        {r && !r.isVoid && !r.inBooks ? <p role="alert" className={warn}>This pay run is not posted yet, so the amounts can still change. <Link className="underline" href="/admin/books/pay-run">Post it</Link>, then print.</p> : null}
        {problems.length > 0 ? <ul className={`${warn} list-disc space-y-1 pl-8`}>{problems.map((p) => <li key={p}>{p}</li>)}</ul> : null}

        {r && !r.isVoid ? (
          <>
            <Card>
              <CardHeader title="1. Paper checks" subtitle={r.checks.length === 0 ? "Everyone on this pay run has direct deposit. No checks to print." : "Everyone here has no direct deposit on this pay run."} />
              {r.isDraft && r.checks.length + r.deposit.length > 0 ? <p className="mt-2 text-xs text-[var(--admin-text-muted)]">The bank file is not made yet, so anyone with direct deposit saved is left off this list.</p> : null}
              {r.nothing.length > 0 ? <p className="mt-2 text-xs text-[var(--admin-text-muted)]">Nothing to pay: {r.nothing.join(", ")}.</p> : null}
              {r.checks.length > 0 ? (
                <form method="get" action={base} className="mt-4 space-y-4">
                  <ul className="space-y-2">
                    {r.checks.map((c) => (
                      <li key={c.lineId} className="flex flex-wrap items-center gap-3 text-sm">
                        <label className="flex items-center gap-2">
                          <input type="checkbox" name="who" value={c.lineId} defaultChecked={who.size > 0 ? who.has(c.lineId) : c.printed === null} />
                          <span className="font-medium">{c.statement.name}</span>
                        </label>
                        <span className="tabular-nums">{usd(c.statement.net.cents)}</span>
                        {c.printed ? <span className="text-xs text-[var(--admin-text-muted)]">Check {c.printed.checkNo} already printed. Tick only to replace it, and void the old one.</span> : null}
                      </li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap items-end gap-4">
                    <label className="text-sm">First check number<input name="first" inputMode="numeric" required defaultValue={one("first") ?? ""} className="mt-1 block w-36 rounded-[var(--admin-radius)] border border-[var(--admin-border)] bg-[var(--admin-surface)] px-2 py-1.5 text-sm" /></label>
                    <NudgeFields dx={dx} dy={dy} />
                    <Button type="submit">Show the checks</Button>
                  </div>
                </form>
              ) : null}
              {stop ? <p role="alert" className={`mt-4 ${bad}`}>{stop}</p> : null}
              <StockHelp />
            </Card>

            <Card>
              <CardHeader title="2. Pay statements" subtitle="One page each, for everyone on this pay run. Washington requires one every payday, direct deposit or not. Anyone paid by check also has it on their check stub." />
              <div className="mt-4">
                {canPrintStatements && everyone.length > 0 ? <Button href={showStatements ? base : `${base}?view=statements`} variant="neutral">{showStatements ? "Hide the pay statements" : `Show ${everyone.length} pay ${everyone.length === 1 ? "statement" : "statements"}`}</Button> : <p className="text-sm text-[var(--admin-text-muted)]">Ready once the pay run is posted.</p>}
              </div>
            </Card>
          </>
        ) : null}
      </div>

      {ready && r && first !== null ? (
        <>
          <Card className="print:hidden">
            <CardHeader title={`Checks ${first}${picked.length > 1 ? ` to ${first + picked.length - 1}` : ""}`} subtitle="Print them, look them over, sign them. Then save the numbers so nobody is paid twice." />
            <FormPrintBar what={`Payroll checks ${r.payDate}`} />
            <form action={saveCheckNumbersAction} className="mt-4">
              <input type="hidden" name="runId" value={id} />
              {picked.map((p, i) => <input key={p.lineId} type="hidden" name="check" value={`${p.lineId}|${first + i}`} />)}
              <Button type="submit" variant="confirm">They printed fine, save the numbers</Button>
            </form>
          </Card>
          {picked.map((p, i) => (
            <CheckSheet key={p.lineId} payer={r.payer} payee={p.statement.name} date={r.payDate} cents={p.statement.net.cents} memo={p.statement.periodText ? `Pay ${p.statement.periodText}` : `Pay date ${printDate(r.payDate)}`} dx={dx} dy={dy} stub={<StatementBody payer={r.payer} s={p.statement} paidBy={`Paid by check ${first + i}`} />} />
          ))}
        </>
      ) : null}

      {showStatements && r && canPrintStatements ? (
        <>
          <FormPrintBar what={`Pay statements ${r.payDate}`} />
          {everyone.map((p) => (
            <StatementSheet key={p.lineId} payer={r.payer} s={p.statement} paidBy={r.checks.includes(p) ? (p.printed ? `Paid by check ${p.printed.checkNo}` : "Paid by check") : "Paid by direct deposit"} />
          ))}
        </>
      ) : null}
    </div>
  );
}
