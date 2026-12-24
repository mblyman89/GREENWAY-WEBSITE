import Link from "next/link";

import type { FederalDeposits } from "@/lib/payroll/payroll-payment-store";
import { formatCents } from "@/lib/payroll/payroll-deposit-schedule-core";

/** BA-14: why the 941 may show a balance due that is not real, and where to fix it. */
export function MissingDepositsNote({ deposits }: { deposits: FederalDeposits }) {
  if (deposits.error === null && deposits.unpaid.length === 0) return null;
  return (
    <div role="status" className="mt-3 rounded-[var(--admin-radius-sm)] border border-[var(--admin-orange)]/40 bg-[var(--admin-orange-soft)] p-4 text-sm print:hidden">
      <p className="font-semibold text-[var(--admin-orange)]">
        {deposits.error !== null ? "The recorded IRS deposits could not be read" : "Some IRS deposits for this quarter are not recorded, so any balance due may not be real"}
      </p>
      {deposits.error !== null ? <p className="mt-1">{deposits.error} Reload the page in a minute.</p> : null}
      {deposits.unpaid.length > 0 ? (
        <>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {deposits.unpaid.map((o) => (
              <li key={o.id}>
                Payday {o.target}: {formatCents(o.remainingCents)} not recorded (due {o.dueDate})
              </li>
            ))}
          </ul>
          <p className="mt-2">
            If you already paid these, record the bank lines in{" "}
            <Link href="/admin/books/payroll-payments" className="underline">Payroll payments</Link>. If you have not, pay them at eftps.gov first.
          </p>
        </>
      ) : null}
    </div>
  );
}
