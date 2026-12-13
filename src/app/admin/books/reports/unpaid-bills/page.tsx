/**
 * /admin/books/reports/unpaid-bills   (PR-6 — bible 16 §16.6)
 *
 * UNPAID BILLS — QuickBooks' "Unpaid Bills": every open bill, grouped by
 * vendor, with the bill date, days old, billed, paid and still owed. Optional
 * ?vendor= narrows to one vendor (linked from the aging summary).
 * Tie-out to Accounts Payable on the books. Read-only.
 */
import Link from "next/link";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { pacificToday } from "@/lib/reports/timezone";
import { resolveAsOf } from "@/lib/accounting/reports/report-period-core";
import { buildOpenBills, type ApDoc } from "@/lib/accounting/reports/ap-core";
import { loadApLines } from "@/lib/accounting/reports/ap-store";
import { ReportFrame, ReportProblems } from "@/components/admin/books/ReportFrame";
import { RefusalNotice } from "@/components/admin/books/RefusalNotice";
import { ApTieOut, BUCKET_TONE, Money, OweTabs } from "@/components/admin/books/ApBits";

export const dynamic = "force-dynamic";

const BASE = "/admin/books/reports/unpaid-bills";

const KIND_LABEL: Record<ApDoc["kind"], string> = { bill: "Bill", freight: "Freight", payment: "Payment", other: "Other" };

function fmtDate(d: string): string {
  const m = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${m[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}, ${d.slice(0, 4)}`;
}

export default async function UnpaidBillsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  const period = resolveAsOf(pacificToday(), { to: sp.to });
  const vendorFilter = (sp.vendor ?? "").trim();

  const source = await loadApLines("greenway", period.to);
  const r = source.ok ? buildOpenBills(source.lines, period.to) : null;
  const docs = r ? r.docs.filter((d) => !vendorFilter || d.vendor === vendorFilter) : [];

  // Group by vendor, biggest balance first; bills oldest first inside each vendor.
  const groups = new Map<string, ApDoc[]>();
  for (const d of docs) groups.set(d.vendor, [...(groups.get(d.vendor) ?? []), d]);
  const ordered = [...groups.entries()]
    .map(([vendor, list]) => ({ vendor, list, total: list.reduce((s, d) => s + d.openCents, 0) }))
    .sort((a, b) => b.total - a.total || a.vendor.localeCompare(b.vendor));
  const shownTotal = docs.reduce((s, d) => s + d.openCents, 0);

  const csv = `/admin/books/reports/csv?${new URLSearchParams({ report: "unpaid_bills", to: period.to }).toString()}`;
  const ledgerFor = (d: ApDoc) =>
    `/admin/books/ledger?${new URLSearchParams({ entity: "greenway", account: "30000", from: d.date, to: period.to }).toString()}`;

  return (
    <ReportFrame
      title="Unpaid Bills"
      subtitle="Every bill you still owe, vendor by vendor, oldest first."
      period={period}
      basePath={BASE}
      asOfOnly
      extraParams={vendorFilter ? { vendor: vendorFilter } : undefined}
      csvHref={r ? csv : undefined}
      controls={<OweTabs active="unpaid" asOf={period.to} />}
    >
      {!source.ok ? (
        <RefusalNotice refusal={source.refusal} />
      ) : r ? (
        <>
          <ReportProblems problems={r.problems} />

          {vendorFilter ? (
            <div className="mb-4 flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2 text-sm print:hidden">
              <span>
                Showing <strong>{vendorFilter}</strong> only
              </span>
              <Link href={`${BASE}?${new URLSearchParams({ period: "custom", to: period.to }).toString()}`} className="text-xs text-white/60 underline hover:text-white">
                Show every vendor
              </Link>
            </div>
          ) : null}

          <div className="mb-5 grid gap-3 sm:grid-cols-3">
            <Stat label="Still owed" value={<Money cents={shownTotal} strong />} gold />
            <Stat label="Open bills" value={<span>{docs.length}</span>} />
            {vendorFilter ? (
              <Stat label="Oldest bill" value={<span>{docs.length ? `${Math.max(...docs.map((d) => d.ageDays))} days` : "—"}</span>} />
            ) : (
              <Stat label="Vendors" value={<span>{ordered.length}</span>} />
            )}
          </div>

          {ordered.length === 0 ? (
            <p className="rounded-xl border border-white/10 p-6 text-center text-sm text-white/60">No unpaid bills on this date.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm text-white print:text-black">
                <thead>
                  <tr className="border-b border-white/20 text-xs uppercase tracking-wide text-white/55 print:text-black/60">
                    <th className="px-3 py-2 text-left font-medium">Invoice / manifest</th>
                    <th className="px-3 py-2 text-left font-medium">Bill date</th>
                    <th className="px-3 py-2 text-right font-medium">Days old</th>
                    <th className="px-3 py-2 text-right font-medium">Billed</th>
                    <th className="px-3 py-2 text-right font-medium">Paid</th>
                    <th className="border-l border-white/10 px-3 py-2 text-right font-semibold">Still owed</th>
                  </tr>
                </thead>
                <tbody>
                  {ordered.map((g) => (
                    <VendorGroup key={g.vendor} vendor={g.vendor} list={g.list} total={g.total} ledgerFor={ledgerFor} showSubtotal={ordered.length > 1} />
                  ))}
                  <tr className="border-y-2 border-[var(--admin-gold)]/60 bg-[var(--admin-gold)]/[0.08] text-base font-bold">
                    <td className="px-3 py-2.5" colSpan={5}>
                      Total{vendorFilter ? ` for ${vendorFilter}` : ""}
                    </td>
                    <td className="border-l border-white/10 px-3 py-2.5 text-right">
                      <Money cents={shownTotal} strong />
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {vendorFilter ? null : <ApTieOut ties={r.ties} openCents={r.openTotalCents} ledgerCents={r.ledgerBalanceCents} asOf={period.to} />}
          <p className="mt-3 text-xs text-white/45 print:hidden">
            A bill is the accepted delivery manifest (the manifest is the invoice). “Days old” counts from the bill date. Click an amount to see the entries
            behind it.
          </p>
        </>
      ) : null}
    </ReportFrame>
  );
}

function Stat({ label, value, gold }: { label: string; value: React.ReactNode; gold?: boolean }) {
  return (
    <div className={`rounded-xl border p-4 ${gold ? "border-[var(--admin-gold)]/50 bg-[var(--admin-gold)]/[0.08]" : "border-white/10 bg-white/[0.03]"} print:border-black/20`}>
      <p className={`text-xs uppercase tracking-wide ${gold ? "text-[var(--admin-gold)]" : "text-white/50"} print:text-black`}>{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
    </div>
  );
}

function VendorGroup({
  vendor,
  list,
  total,
  ledgerFor,
  showSubtotal,
}: {
  vendor: string;
  list: ApDoc[];
  total: number;
  ledgerFor: (d: ApDoc) => string;
  showSubtotal: boolean;
}) {
  return (
    <>
      <tr>
        <td colSpan={6} className="px-3 pb-1 pt-4 text-sm font-semibold text-[var(--admin-gold)] print:text-black">
          {vendor}
        </td>
      </tr>
      {list.map((d) => (
        <tr key={d.key} className="hover:bg-white/[0.03]">
          <td className="px-3 py-1.5 pl-6">
            <span className="text-white/85 print:text-black">{d.ref || "—"}</span>
            {d.kind !== "bill" ? <span className="ml-2 rounded border border-white/15 px-1.5 text-[10px] uppercase text-white/50">{KIND_LABEL[d.kind]}</span> : null}
          </td>
          <td className="whitespace-nowrap px-3 py-1.5 text-white/70">{fmtDate(d.date)}</td>
          <td className={`px-3 py-1.5 text-right tabular-nums ${d.bucket === "current" ? "text-white/70" : BUCKET_TONE[d.bucket].text}`}>{d.ageDays}</td>
          <td className="whitespace-nowrap px-3 py-1.5 text-right">
            <Money cents={d.billedCents} muted />
          </td>
          <td className="whitespace-nowrap px-3 py-1.5 text-right">
            <Money cents={d.paidCents} muted />
          </td>
          <td className="whitespace-nowrap border-l border-white/10 px-3 py-1.5 text-right">
            <Link href={ledgerFor(d)} className="hover:underline" title="See the entries">
              <Money cents={d.openCents} />
            </Link>
          </td>
        </tr>
      ))}
      {showSubtotal ? (
        <tr className="border-t border-white/15 font-semibold">
          <td className="px-3 py-1.5 pl-6 text-white/80" colSpan={5}>
            Total {vendor}
          </td>
          <td className="whitespace-nowrap border-l border-white/10 px-3 py-1.5 text-right">
            <Money cents={total} strong />
          </td>
        </tr>
      ) : null}
    </>
  );
}
