/**
 * src/app/admin/books/sage/employee-sync-section.tsx  (SP1)
 * "Employee details from Sage": fills blank back-office profile fields from the newest Sage Employee
 * List and lists every difference (W-4, pay rate, status, hire date, SSN) with how to fix it.
 * W-4s and pay rates are never written from here; they are legal/pay records a human settles.
 */
import Link from "next/link";
import { loadEmployeeSync } from "@/lib/accounting/sage-profile";
import { fieldLabel } from "@/lib/accounting/sage-profile-core";
import { applyEmployeeFillsAction } from "./actions";

const box = "rounded-xl border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4";
const btn = "rounded bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-500";

export async function EmployeeSyncSection() {
  const sync = await loadEmployeeSync();
  if (!sync) {
    return (
      <section className={`${box} text-sm`}>
        <h2 className="font-bold">Employee details from Sage</h2>
        <p className="rounded bg-amber-900/30 p-2">
          No Sage Employee List uploaded yet. In Sage: File → Select Import/Export → Payroll → Employee List → Export, tick
          <b> all fields</b>, Include headings. Upload it on <Link className="underline" href="?tab=chart">tab 2</Link> as “Sage Employee List”.
        </p>
      </section>
    );
  }
  const fills = sync.rows.reduce((n, r) => n + r.fills.length, 0);
  const diffs = sync.rows.reduce((n, r) => n + r.diffs.length, 0);
  const missing = sync.rows.reduce((n, r) => n + r.sageMissing.length, 0);
  const inSync = fills + diffs + missing + sync.notInSage.length === 0;
  return (
    <form action={applyEmployeeFillsAction} className={`${box} space-y-3 text-sm`}>
      <div>
        <h2 className="font-bold">Employee details from Sage (addresses, phones, birthdays, W-4, pay)</h2>
        <p className="text-[var(--admin-text-muted)]">
          From {sync.fileName} (uploaded {sync.at.slice(0, 10)}). <b>Fill</b> rows copy Sage values into fields that are empty here;
          nothing that already has a value is overwritten. <b>Check</b> rows are differences: W-4 and pay rates are never changed
          automatically. Look at the signed W-4 or pay agreement, then fix the wrong side (Payroll setup here, or Maintain →
          Employees in Sage). <b>Sage is missing</b> rows are fields to type into Sage so both sides match.
        </p>
        <p className={inSync ? "text-emerald-300" : "text-amber-300"}>
          {inSync ? "Everyone is fully in sync." : `${fills} field(s) to fill · ${diffs} difference(s) to check · ${missing} field(s) missing in Sage · ${sync.notInSage.length} active here but not in Sage`}
        </p>
      </div>
      <div className="space-y-2">
        {sync.rows.filter((r) => r.fills.length || r.diffs.length || r.sageMissing.length).map((r) => (
          <div key={r.sageId} className="rounded border border-[var(--admin-border)] p-2">
            <div className="font-semibold">
              {r.fills.length && r.boId ? <input type="checkbox" name="pick" value={r.sageId} defaultChecked className="mr-2" /> : null}
              <span className="font-mono">{r.sageId}</span> {r.sageName}{r.boName && r.boName !== r.sageName ? ` → ${r.boName}` : ""}{r.sageInactive ? " (inactive in Sage)" : ""}
            </div>
            {r.fills.length ? <p className="text-xs"><b className="text-sky-300">Fill:</b> {r.fills.map((f) => `${fieldLabel(f.field)} = ${f.value}`).join(" · ")}</p> : null}
            {r.diffs.map((d, i) => <p key={i} className="text-xs"><b className="text-amber-300">Check:</b> {d}</p>)}
            {r.sageMissing.length ? <p className="text-xs"><b className="text-rose-300">Sage is missing:</b> {r.sageMissing.join(", ")}</p> : null}
          </div>
        ))}
        {sync.notInSage.length ? (
          <p className="rounded bg-amber-900/30 p-2 text-xs">
            <b>Active here but not in Sage:</b> {sync.notInSage.join(", ")}. Add them in Sage (Maintain → Employees → New, with W-4,
            pay rate and the payroll accounts), export the Employee List again and re-upload it. If they no longer work here, mark them
            inactive in Payroll setup.
          </p>
        ) : null}
      </div>
      {fills ? <button className={btn}>Fill ticked employees&apos; blank fields</button> : null}
    </form>
  );
}
