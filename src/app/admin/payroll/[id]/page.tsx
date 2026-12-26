import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Breadcrumbs, HelpPanel } from "@/components/admin/ux";
import { StatCard } from "@/components/admin/StatCard";
import { Badge } from "@/components/admin/ui";
import {
  getPayrollRun,
  getOriginatorReadiness,
  evaluateRunGuardrails,
} from "@/lib/payroll/payroll-store";
import { listEmployees, listEmployeeBanking } from "@/lib/staffing/store";
import { centsToDollars } from "@/lib/payroll/payroll-core";
import { maskAccountTail } from "@/lib/security/at-rest-crypto";
import {
  PayrollEntryTable,
  type EmployeeRow,
} from "@/components/admin/payroll/PayrollEntryTable";
import { PayrollSourceDocPanel } from "@/components/admin/payroll/PayrollSourceDocPanel";
import { PayrollGuardrailPanel } from "@/components/admin/payroll/PayrollGuardrailPanel";
import { OriginatorNotReady } from "@/components/admin/payroll/OriginatorNotReady";
import { payDateLine } from "@/lib/payments/pay-date-line-core";
import { canReadBooks } from "@/lib/accounting/books-view-core";
import { VoidPayrollCard } from "@/components/admin/payroll/VoidPayrollCard";
import { saveRunLinesAction, generateRunAction, uploadSourceDocAction, voidRunAction } from "../actions";

export const dynamic = "force-dynamic";

function statusTone(status: string): "green" | "gold" | "neutral" | "danger" {
  if (status === "file_generated") return "green";
  if (status === "submitted") return "green";
  if (status === "void") return "danger";
  return "gold";
}

function statusLabel(status: string): string {
  switch (status) {
    case "file_generated":
      return "File generated";
    case "submitted":
      return "Submitted";
    case "void":
      return "Void";
    default:
      return "Draft";
  }
}

export default async function PayrollRunPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ msg?: string; error?: string }>;
}) {
  const session = await requirePermission("settings.manage");
  const { id } = await params;
  const { msg, error } = await searchParams;

  const detail = await getPayrollRun(id);
  if (!detail) notFound();
  const { run, lines } = detail;

  const [employees, banking, { readiness }, guard] = await Promise.all([
    listEmployees(),
    // S-10: banking comes ONLY from the dedicated payroll read path — the
    // default employee selection excludes the bank_* columns entirely.
    listEmployeeBanking(),
    getOriginatorReadiness(),
    evaluateRunGuardrails(id),
  ]);
  const bankingByEmployee = new Map(banking.map((b) => [b.employee_id, b]));
  const report = guard?.report ?? null;

  const readOnly = run.status !== "draft";
  // R41 S2: the one Timberland readiness answer (the builder uses the same check).
  const originatorReady = readiness.ready;

  // Merge each active employee with any existing saved line for this run.
  // Prefill amounts from the saved line (via centsToDollars); prefill banking
  // from the saved line snapshot first, then fall back to the employee's
  // stored direct-deposit banking so repeated runs are fast to fill.
  const linesByEmployee = new Map(
    lines.filter((l) => l.employee_id).map((l) => [l.employee_id as string, l]),
  );

  const rows: EmployeeRow[] = employees.map((emp) => {
    const line = linesByEmployee.get(emp.id);
    // SLICE 80: banking is READ-ONLY from the employee's saved direct deposit
    // (the payee vault). The payroll editor never accepts bank numbers — both
    // routing and account render MASKED and are resolved server-side at save.
    const saved = bankingByEmployee.get(emp.id);
    const routing = saved?.bank_routing ?? "";
    const account = saved?.bank_account_number ?? "";
    const accountType = saved?.bank_account_type ?? "checking";
    return {
      id: emp.id,
      name: emp.full_name,
      net: line ? centsToDollars(line.net_pay_cents) : "",
      gross: line?.gross_pay_cents != null ? centsToDollars(line.gross_pay_cents) : "",
      taxes: line?.taxes_cents != null ? centsToDollars(line.taxes_cents) : "",
      deductions:
        line?.deductions_cents != null ? centsToDollars(line.deductions_cents) : "",
      routing: routing ? maskAccountTail(routing) : "",
      account: account ? maskAccountTail(account) : "",
      accountType: accountType as "checking" | "savings",
      hasBanking: !!(routing && account),
    };
  });

  // Any lines for employees no longer active/listed still count toward the run,
  // but we surface only the merged active-employee rows in the editor. Note if
  // there are orphaned lines so the totals aren't confusing.
  const listedIds = new Set(employees.map((e) => e.id));
  const orphanLines = lines.filter(
    (l) => !l.employee_id || !listedIds.has(l.employee_id),
  );

  const runTitle = run.label?.trim() || `Payroll run ${run.pay_date}`;

  return (
    <div className="space-y-6">
      <Breadcrumbs
        items={[
          { label: "Payroll", href: "/admin/payroll" },
          { label: runTitle },
        ]}
      />

      <AdminPageHeader
        title={runTitle}
        subtitle={`Pay date ${run.pay_date} · check the net pay, then generate the bank ACH file.`}
      />

      {msg ? (
        <div className="rounded-[var(--admin-radius)] border border-[var(--admin-accent)] bg-[var(--admin-accent-soft)] px-4 py-3 text-sm text-[var(--admin-text)]">
          {msg}
        </div>
      ) : null}
      {error ? (
        <div className="rounded-[var(--admin-radius)] border border-[var(--admin-danger)] bg-[var(--admin-danger-soft,rgba(220,38,38,0.08))] px-4 py-3 text-sm text-[var(--admin-danger)]">
          {error}
        </div>
      ) : null}

      <div className="flex items-center gap-3">
        <Badge tone={statusTone(run.status)}>{statusLabel(run.status)}</Badge>
        {run.nacha_filename ? (
          <span className="text-xs text-[var(--admin-text-faint)]">
            File: {run.nacha_filename}
            {run.generated_at
              ? ` · generated ${new Date(run.generated_at).toLocaleString()}`
              : ""}
          </span>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard label="Employees paid" value={String(run.entry_count)} accent="green" />
        <StatCard label="Total net pay" value={`$${centsToDollars(run.total_net_cents)}`} accent="green" />
        <StatCard label="Total taxes" value={`$${centsToDollars(run.total_taxes_cents)}`} accent="muted" />
        <StatCard label="Total gross" value={`$${centsToDollars(run.total_gross_cents)}`} accent="gold" />
      </div>

      {/* R41 S5: the Timberland deadline for this payday (checked again, with
          the server clock, when the file is released; no override). */}
      {run.status === "draft" ? (() => {
        const line = payDateLine(run.pay_date, new Date());
        return line ? (
          <div
            data-testid="run-deadline"
            className={`rounded-[var(--admin-radius)] border px-4 py-3 text-sm ${line.tone === "bad" ? "border-[var(--admin-danger)] bg-[var(--admin-danger-soft)] text-[var(--admin-danger)]" : "border-[var(--admin-border)] bg-[var(--admin-surface-2)] text-[var(--admin-text)]"}`}
          >
            {line.text}
          </div>
        ) : null;
      })() : null}

      {!originatorReady ? <OriginatorNotReady problems={readiness.problems} tail="before generating a file. You can still enter amounts now." /> : null}

      {orphanLines.length > 0 ? (
        <div className="rounded-[var(--admin-radius)] border border-[var(--admin-border)] bg-[var(--admin-surface-2)] px-4 py-3 text-xs text-[var(--admin-text-muted)]">
          {orphanLines.length} saved line(s) belong to employees who are no longer
          active and are not shown in the editor below, but they are still counted
          in the run totals and the generated file.
        </div>
      ) : null}

      <PayrollEntryTable
        runId={id}
        employees={rows}
        saveAction={saveRunLinesAction}
        readOnly={readOnly}
      />

      {/* Source document: needed for a payroll typed by hand. A posted Pay Run is its own (GW-142). */}
      {run.status === "draft" && guard?.isPayRun ? (
        <p className="rounded-[var(--admin-radius)] border border-[var(--admin-border)] bg-[var(--admin-surface-2)] px-4 py-3 text-sm text-[var(--admin-text)]">
          This payroll came from the Pay Run and is posted in the books, so there is nothing to upload.
        </p>
      ) : run.status === "draft" ? (
        <PayrollSourceDocPanel
          runId={id}
          hasDocument={!!run.source_document_id}
          uploadAction={uploadSourceDocAction}
        />
      ) : null}

      {/* Guardrail review — the compliance gate. */}
      {run.status === "draft" && report ? (
        <PayrollGuardrailPanel
          runId={id}
          findings={report.findings}
          hasHardBlock={report.hasHardBlock}
          hasWarnings={report.hasWarnings}
          canBeExtraCheck={report.canBeExtraCheck}
          settingsComplete={originatorReady}
          generateAction={generateRunAction}
        />
      ) : null}

      <div className="flex flex-wrap items-center gap-3 border-t border-[var(--admin-border)] pt-5">
        {run.nacha_filename ? (
          <Link
            href={`/admin/payroll/${id}/download`}
            className="inline-flex items-center gap-2 rounded-[var(--admin-radius)] border border-[var(--admin-border)] bg-[var(--admin-surface)] px-3 py-1.5 text-sm font-medium text-[var(--admin-text)] hover:bg-[var(--admin-surface-2)]"
            prefetch={false}
          >
            ⬇ Download {run.nacha_filename}
          </Link>
        ) : null}

        {run.status !== "void" ? (
          <Link
            href={`/admin/payroll/${id}/checks`}
            className="inline-flex items-center gap-2 rounded-[var(--admin-radius)] border border-[var(--admin-border)] bg-[var(--admin-surface)] px-3 py-1.5 text-sm font-medium text-[var(--admin-text)] hover:bg-[var(--admin-surface-2)]"
          >
            Print checks and pay statements
          </Link>
        ) : null}

        <span className="text-xs text-[var(--admin-text-faint)]">
          {run.status === "draft"
            ? "Clear the guardrails, then generate the file. Generating locks the run."
            : run.status === "void"
              ? "This payroll is void. It is kept here as a record and counts nowhere."
              : "This run is locked. Download the file above, or the file has already been submitted."}
        </span>
      </div>

      {run.status !== "void" && canReadBooks(session.profile.role) ? <VoidPayrollCard action={voidRunAction.bind(null, id)} /> : null}

      <HelpPanel
        id="payroll-run-help"
        title="How this works"
        steps={[
          "Post the pay run first (Accounting → Pay run). That fills in every amount here for you.",
          "No pay run posted for this date? Type each employee's net pay from the Sage paystub instead. Gross, taxes and deductions are optional but let the row self-check.",
          "Bank details come from Admin → Banking (the vault, owner/admin only) — they show read-only here and can't be changed at pay time. Anyone with no bank details is left out of the file and named, so you know who gets a check.",
          "Click Save entries, confirm the totals match Sage, then Generate ACH file.",
          "Download the .ach file and upload it to Timberland Bank's Jack Henry portal for direct deposit.",
        ]}
      >
        <p className="text-sm text-[var(--admin-text-muted)]">
          Amounts filled in from a posted pay run cannot be changed here, except
          net pay, because the 941 and W-2 are built from them. The generated file is a standard
          NACHA PPD credit file (routing check digits and totals are validated
          before it is written).
        </p>
      </HelpPanel>
    </div>
  );
}
