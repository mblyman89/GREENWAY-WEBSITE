/**
 * /admin/vendor-payments/checks   (GAPS-1)
 *
 * Print a check for a vendor payment that is already recorded. Recording comes
 * first, so the bill, the books and the paper always carry the same amount.
 */
import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { parseNudge, printDate, stubLines } from "@/lib/payments/check-print-core";
import { loadVendorChecks } from "@/lib/payments/check-print-store";
import { addPacificDays, pacificToday } from "@/lib/reports/timezone";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { FormPrintBar } from "@/components/admin/books/FormPrintBar";
import { CheckSheet, NudgeFields, StockHelp, VendorStub } from "@/components/admin/checks/CheckSheets";
import { Button, Card, CardHeader } from "@/components/admin/ui";
import { Breadcrumbs } from "@/components/admin/ux";

export const dynamic = "force-dynamic";

const BASE = "/admin/vendor-payments/checks";
const usd = (c: number) => (c / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });

export default async function VendorChecksPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePermission("payables.manage");
  const sp = await searchParams;
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k][0] : sp[k]) as string | undefined;
  const days = one("days") === "365" ? 365 : 45;
  const loaded = await loadVendorChecks(addPacificDays(pacificToday(), -days));
  const pick = new Set([sp.pick ?? []].flat());
  const [dx, dy] = [parseNudge(one("dx")), parseNudge(one("dy"))];
  const v = loaded.ok ? loaded.value : null;
  const picked = (v?.checks ?? []).filter((c) => pick.has(c.key) && c.problem === null);

  return (
    <div className="space-y-6 print:space-y-0">
      <div className="space-y-6 print:hidden">
        <Breadcrumbs items={[{ label: "Accounts Payable", href: "/admin/vendor-payments" }, { label: "Print a check" }]} />
        <AdminPageHeader title="Print a check" subtitle="Prints checks you have already recorded, so the check always matches the bill." />
        {!loaded.ok ? <p role="alert" className="rounded-[var(--admin-radius)] border border-[var(--admin-danger)] bg-[var(--admin-danger-soft)] px-4 py-3 text-sm text-[var(--admin-danger)]">{loaded.error} Nothing can be printed until this loads. Refresh the page to try again.</p> : null}
        {v ? (
          <Card>
            <CardHeader title={`Checks recorded in the last ${days} days`} subtitle="Invoices paid with the same check number are printed on one check." />
            {v.checks.length === 0 ? (
              <p className="mt-4 text-sm text-[var(--admin-text-muted)]">No checks recorded yet. On <Link href="/admin/vendor-payments" className="underline">Accounts Payable</Link>, under Record a non-ACH payment, pick the invoice, choose Check and type the number on the blank check. Then come back here.</p>
            ) : (
              <form method="get" action={BASE} className="mt-4 space-y-4">
                {days === 365 ? <input type="hidden" name="days" value="365" /> : null}
                <ul className="space-y-2">
                  {v.checks.map((c) => (
                    <li key={c.key} className="flex flex-wrap items-center gap-3 text-sm">
                      <label className="flex items-center gap-2">
                        <input type="checkbox" name="pick" value={c.key} defaultChecked={pick.has(c.key)} disabled={c.problem !== null} />
                        <span className="font-medium">{c.payee}</span>
                      </label>
                      <span>Check {c.checkNo || "(no number)"}</span>
                      <span className="tabular-nums">{usd(c.totalCents)}</span>
                      <span className="text-xs text-[var(--admin-text-muted)]">{printDate(c.day)}, {c.items.length === 1 ? `invoice ${c.items[0].invoiceNo}` : `${c.items.length} invoices`}</span>
                      {c.problem ? <span className="text-xs text-[var(--admin-danger)]">{c.problem}</span> : null}
                      {!c.problem && !(c.vendorId && v.addresses[c.vendorId]?.lines.length) ? <span className="text-xs text-[var(--admin-text-muted)]">No address saved, so none is printed.</span> : null}
                    </li>
                  ))}
                </ul>
                <div className="flex flex-wrap items-end gap-4">
                  <NudgeFields dx={dx} dy={dy} />
                  <Button type="submit">Show the checks</Button>
                </div>
              </form>
            )}
            {days === 45 ? <p className="mt-3 text-xs"><Link className="underline" href={`${BASE}?days=365`}>Show the last year</Link></p> : null}
            <StockHelp />
          </Card>
        ) : null}
      </div>
      {v && picked.length > 0 ? (
        <>
          <FormPrintBar what={`Vendor checks ${picked.map((c) => c.checkNo).join(", ")}`} caution="Put the blank check with the matching number in the printer. The number on the paper must match the number recorded here." />
          {picked.map((c) => {
            const address = c.vendorId ? v.addresses[c.vendorId] : undefined;
            const payee = address?.name ?? c.payee;
            return <CheckSheet key={c.key} payer={v.payer} payee={payee} payeeAddress={address?.lines} date={c.day} cents={c.totalCents} memo={c.items.length === 1 ? `Invoice ${c.items[0].invoiceNo}` : `${c.items.length} invoices, see stub`} dx={dx} dy={dy} stub={<VendorStub payer={v.payer} payee={payee} date={c.day} checkNo={c.checkNo} lines={stubLines(c.items)} cents={c.totalCents} />} />;
          })}
        </>
      ) : null}
    </div>
  );
}
