/**
 * src/app/admin/reports/compliance/page.tsx  (Run 4 / Slice 17)
 *
 * The "Compliance (CCRS)" tab. Generate the WSLCB CCRS Sale.csv for a date
 * range, with the license identity editor and a pre-flight preview (record
 * count + validation warnings) before download.
 */
import Link from "next/link";
import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/auth/roles";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { StatCard } from "@/components/admin/StatCard";
import { DateRangePicker } from "@/components/admin/reports/DateRangePicker";
import { LicenseSettingsForm } from "@/components/admin/reports/LicenseSettingsForm";
import { resolveRange } from "@/lib/reports/range";
import { buildCcrsSaleCsv, getCcrsLicenseSettings } from "@/lib/compliance/ccrs-sales";
import { buildCcrsInventoryAdjustmentCsv } from "@/lib/compliance/ccrs-inventory-adjustment";
import { buildCcrsBatch } from "@/lib/compliance/ccrs-batch";
import { verifyCcrsBatch, classifyWarning } from "@/lib/compliance/ccrs-batch-core";
import { assertCcrsBatchSubmittable, toGateInput } from "@/lib/compliance/ccrs-submit-gate-core";
import { CcrsIssueList } from "@/components/admin/compliance/CcrsIssueList";
import { getCcrsFilingOverview } from "@/lib/compliance/ccrs-filing-status";
import { isAiConfigured } from "@/lib/ai/provider";
import { CcrsAdvisorPanel } from "@/components/admin/reports/CcrsAdvisorPanel";
import { PushRemindersPanel } from "@/components/admin/compliance/PushRemindersPanel";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

function Section({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
      <div className="mb-4">
        <h2 className="text-sm font-black uppercase tracking-[0.14em] text-white/80">{title}</h2>
        {subtitle ? <p className="mt-1 text-xs text-white/40">{subtitle}</p> : null}
      </div>
      {children}
    </section>
  );
}

export default async function CompliancePage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; range?: string; year?: string }>;
}) {
  const session = await requirePermission("reports.view");
  const canEdit = can(session.profile.role, "settings.manage");
  const sp = await searchParams;
  const range = resolveRange(sp);
  const qs = `from=${range.fromISO.slice(0, 10)}&to=${range.toISO.slice(0, 10)}`;

  // PERF2 round 4: these five reads used to run one after another (the sale
  // and adjustment previews, the full batch, the recent exports and the
  // monthly strip), so the tab took the SUM of them. They are independent, so
  // they now run together; each answer is exactly what it was before.
  const todayIso = new Date().toISOString().slice(0, 10);
  const [license, preview, adjPreview, batch, recentBatches, filing] = await Promise.all([
    getCcrsLicenseSettings(),
    isSupabaseServiceConfigured ? buildCcrsSaleCsv(range.fromISO, range.toISO) : Promise.resolve(null),
    isSupabaseServiceConfigured
      ? buildCcrsInventoryAdjustmentCsv(range.fromISO, range.toISO)
      : Promise.resolve(null),
    isSupabaseServiceConfigured ? buildCcrsBatch(range.fromISO, range.toISO) : Promise.resolve(null),
    // Recent export batches.
    (async () => {
      let rows: { file_name: string; record_count: number; created_at: string }[] = [];
      if (isSupabaseServiceConfigured) {
        try {
          const admin = createSupabaseAdminClient();
          const { data } = await admin
            .from("ccrs_export_batches")
            .select("file_name, record_count, created_at")
            .order("created_at", { ascending: false })
            .limit(8);
          rows = (data as typeof rows | null) ?? [];
        } catch {
          /* ignore */
        }
      }
      return rows;
    })(),
    // Slice 106: monthly LIQ-1295 reporting-deadline overview (due the 20th of the
    // following month). "Filed" is the sign-off on the compliance calendar.
    getCcrsFilingOverview(todayIso, { lookbackMonths: 3 }),
  ]);
  // Slice 95: fold the structural dry-run (verifyCcrsBatch) into the on-screen
  // report so the UI is as trustworthy as the downloaded README — a structural
  // problem (bad header, NumberRecords mismatch, invalid enum) shows as a
  // blocking error here, not just in the zip.
  const verification = batch
    ? verifyCcrsBatch(batch.files.map((f) => ({ type: f.type, csv: f.csv })))
    : null;
  // Slice 105 — use the SAME authoritative gate the export route enforces, so
  // the on-screen verdict and the download button agree exactly. This also folds
  // in per-file ERROR-prefixed warnings (classified with classifyWarning), which
  // the previous on-screen roll-up missed.
  const verdict = batch
    ? assertCcrsBatchSubmittable({
        syncIssues: batch.syncIssues.map(toGateInput),
        verifierProblems: (verification?.problems ?? []).map((p) => ({
          severity: p.severity,
          file: String(p.file),
          message: p.message,
        })),
        files: batch.files.map((f) => ({ type: f.type, warnings: f.warnings, empty: f.empty })),
        classifyWarning,
      })
    : null;
  const batchErrors = verdict?.errors ?? [];
  const batchWarnings = verdict?.warnings ?? [];
  const batchSubmittable = verdict?.submittable ?? false;
  // R74 S39: held-back records are left out of the files and never block the upload.
  const batchHeld = verdict?.held ?? [];

  const deadlineTone =
    filing.mostUrgent?.status === "overdue"
      ? "red"
      : filing.mostUrgent?.status === "due_today" || filing.mostUrgent?.status === "due_soon"
        ? "orange"
        : "green";

  return (
    <div className="space-y-5">
      <DateRangePicker />

      {/* What is this */}
      <div className="rounded-2xl border border-white/10 bg-white/[0.02] px-5 py-3 text-xs leading-relaxed text-white/50">
        CCRS is the WSLCB Cannabis Central Reporting System. It accepts CSV uploads (no API). This tool builds the{" "}
        <span className="font-bold text-white/80">Sale.csv</span> and the full batch from your completed orders with the
        required fields — 37% cannabis excise, combined retail sales tax, per-line sale identifiers, and the{" "}
        <code className="text-white/70">Insert</code> operation. Per the LCB CCRS Upload User Guide, inventory-related
        files are <span className="font-bold text-white/80">required weekly</span> when there are changes; separately,
        the monthly <span className="font-bold text-white/80">LIQ-1295</span> Retailer Sales &amp; Tax report and excise
        payment are due the <span className="font-bold text-white/80">20th of the following month</span> (even with no
        sales; a 2% late penalty accrues after the due date). Always review the draft figures before uploading.
      </div>

      {/* Monthly LIQ-1295 reporting-deadline guard (Slice 106) */}
      {filing.available ? (
        <div
          className={`rounded-2xl border p-4 ${
            deadlineTone === "red"
              ? "border-red-500/40 bg-red-500/[0.07]"
              : deadlineTone === "orange"
                ? "border-orange-500/35 bg-orange-500/[0.06]"
                : "border-emerald-500/30 bg-emerald-500/[0.05]"
          }`}
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <p
              className={`text-xs font-black uppercase tracking-[0.12em] ${
                deadlineTone === "red"
                  ? "text-red-300"
                  : deadlineTone === "orange"
                    ? "text-orange-300"
                    : "text-emerald-300"
              }`}
            >
              Monthly report deadline (LIQ-1295 — due the 20th)
            </p>
            {filing.mostUrgent ? (
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                  deadlineTone === "red"
                    ? "bg-red-500/20 text-red-200"
                    : deadlineTone === "orange"
                      ? "bg-orange-500/20 text-orange-200"
                      : "bg-emerald-500/20 text-emerald-200"
                }`}
              >
                {filing.mostUrgent.status.replace("_", " ")}
              </span>
            ) : (
              <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-200">
                all clear
              </span>
            )}
          </div>
          <ul className="space-y-1 text-xs">
            {filing.periods.map((p) => {
              const label = `${p.period.year}-${String(p.period.month).padStart(2, "0")}`;
              const tone =
                p.status === "overdue"
                  ? "text-red-200"
                  : p.status === "due_today" || p.status === "due_soon"
                    ? "text-orange-200"
                    : p.status === "filed"
                      ? "text-emerald-200/80"
                      : "text-white/60";
              const note =
                p.status === "filed"
                  ? "marked filed"
                  : p.status === "overdue"
                    ? `OVERDUE by ${Math.abs(p.daysUntilDue)} day(s) — not marked filed`
                    : p.status === "due_today"
                      ? "DUE TODAY — not marked filed"
                      : p.status === "due_soon"
                        ? `due in ${p.daysUntilDue} day(s) — not marked filed`
                        : p.status === "dismissed"
                          ? `dismissed with a reason${p.waiver ? `: "${p.waiver.reason}"` : ""} (CCRS page)`
                          : p.status === "before_start"
                            ? "before your first day of sales (not tracked)"
                            : `due in ${p.daysUntilDue} day(s)`;
              return (
                <li key={label} className={tone}>
                  • Sales month <span className="font-bold">{label}</span> — report due{" "}
                  <span className="font-bold">{p.dueDate}</span> — {note}
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-[10px] leading-relaxed text-white/40">
            A month is marked filed on the{" "}
            <Link href="/admin/compliance/calendar" className="font-bold text-[var(--admin-accent)] underline">compliance calendar</Link>.
            Exporting CCRS files does not file this report or pay the tax. File the LIQ-1295 and pay the excise in the LCB portal on or before the
            due date (rolled to the next business day if it lands on a weekend/holiday).
          </p>
        </div>
      ) : null}

      {/* Task W: point at the hand-held weekly workflow */}
      <div className="rounded-2xl border border-[var(--admin-accent)]/30 bg-[var(--admin-accent)]/5 p-4 text-xs">
        <span className="font-bold text-white/85">New: the CCRS Command Center</span>{" "}
        <span className="text-white/55">
          walks the weekly upload step-by-step — deadline tracking, guided upload order with the
          10-minute waits, submission ledger, error triage, and DOH/medical checks.
        </span>{" "}
        <Link href="/admin/compliance/ccrs" className="font-bold text-[var(--admin-accent)] underline">
          Open the Command Center →
        </Link>
      </div>

      {/* Deadline push notifications (Task W) */}
      <PushRemindersPanel />

      {/* Preview KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatCard label="Sale lines in range" value={(preview?.recordCount ?? 0).toLocaleString()} accent="green" />
        <StatCard
          label="License number"
          value={license.licenseNumber || "Not set"}
          accent={license.licenseNumber ? "muted" : "orange"}
        />
        <StatCard label="Skipped lines" value={(preview?.skipped ?? 0).toLocaleString()} accent="muted" />
      </div>

      {/* Warnings */}
      {preview && preview.warnings.length > 0 ? (
        <div className="rounded-2xl border border-orange-500/30 bg-orange-500/[0.06] p-4">
          <p className="mb-2 text-xs font-black uppercase tracking-[0.12em] text-orange-300">Review before uploading</p>
          <ul className="space-y-1 text-xs text-orange-100/80">
            {preview.warnings.map((w, i) => (
              <li key={i}>• {w}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* Full batch generator + sync report (Slice 54) */}
      <Section
        title="Full CCRS batch"
        subtitle="Generates every file a retailer must report — Strain, Area, Product, Inventory, InventoryAdjustment, InventoryTransfer, Sale — in the exact upload order, as one .zip."
      >
        {batch ? (
          <>
            {/* Sync / data-integrity report */}
            {batchErrors.length > 0 ? (
              <div className="mb-3 rounded-xl border border-red-500/40 bg-red-500/[0.07] p-4">
                <p className="mb-2 text-xs font-black uppercase tracking-[0.12em] text-red-300">
                  Out of sync — fix before uploading
                </p>
                {/* S-17a: every row, next step per reason (same component as the CCRS hub). */}
                <CcrsIssueList
                  issues={batchErrors}
                  env="prod"
                  tone="error"
                  copyTitle={`CCRS blocking errors — prod — ${range.fromDate} to ${range.toDate}`}
                />
              </div>
            ) : (
              <div className="mb-3 rounded-xl border border-[var(--admin-accent)]/25 bg-[var(--admin-accent)]/[0.05] p-3 text-xs text-[#9be870]">
                ✓ No blocking sync issues detected — every file’s dependencies resolve.
              </div>
            )}

            {batchHeld.length > 0 ? (
              <div className="mb-3 rounded-xl border border-amber-400/30 bg-amber-400/[0.07] p-4">
                <p className="mb-2 text-xs font-black uppercase tracking-[0.12em] text-amber-200">
                  Held back — not in the files, still owed to CCRS ({verdict?.heldCount ?? 0})
                </p>
                <CcrsIssueList
                  issues={batchHeld}
                  env="prod"
                  tone="held"
                  copyTitle={`CCRS held back — prod — ${range.fromDate} to ${range.toDate}`}
                />
              </div>
            ) : null}

            {batchWarnings.length > 0 ? (
              <div className="mb-3 max-h-96 overflow-y-auto rounded-xl border border-orange-500/25 bg-orange-500/[0.05] p-3">
                {/* S-17a: no cap (Part 05 §H) — the old .slice(0, 30) hid every warning past the 30th. */}
                <CcrsIssueList
                  issues={batchWarnings}
                  env="prod"
                  tone="warning"
                  copyTitle={`CCRS warnings — prod — ${range.fromDate} to ${range.toDate}`}
                />
              </div>
            ) : null}

            {/* Per-file record counts, grouped by upload order */}
            <div className="mb-4 overflow-x-auto rounded-xl border border-white/10">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-white/10 bg-white/[0.03] text-left text-[0.68rem] font-black uppercase tracking-[0.08em] text-white/50">
                    <th className="px-4 py-2.5">Group</th>
                    <th className="px-4 py-2.5">File</th>
                    <th className="px-4 py-2.5 text-right">Records</th>
                    <th className="px-4 py-2.5 text-right">Skipped</th>
                  </tr>
                </thead>
                <tbody>
                  {batch.files.map((f) => (
                    <tr key={f.type} className="border-b border-white/5">
                      <td className="px-4 py-2 text-white/40">{f.group}</td>
                      <td className="px-4 py-2 font-mono text-xs text-white/80">{f.type}.csv</td>
                      <td className="px-4 py-2 text-right tabular-nums text-white/80">
                        {f.recordCount.toLocaleString()}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums text-white/40">
                        {f.skipped ? f.skipped.toLocaleString() : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-white/10 bg-white/[0.02] font-bold">
                    <td className="px-4 py-2 text-white/50" colSpan={2}>
                      Total records
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-white/90">
                      {batch.totalRecords.toLocaleString()}
                    </td>
                    <td className="px-4 py-2" />
                  </tr>
                </tfoot>
              </table>
            </div>

            {canEdit ? (
              <div className="flex flex-wrap items-center gap-3">
                {batchSubmittable ? (
                  <>
                    <Link
                      href={`/admin/reports/compliance/batch-export?${qs}`}
                      prefetch={false}
                      className="rounded-lg bg-[var(--admin-accent)] px-4 py-2 text-sm font-bold text-black transition hover:opacity-90"
                    >
                      ⬇ Download full CCRS batch (.zip)
                    </Link>
                    <span className="text-xs text-white/40">
                      Files are numbered by upload group and include a README with the exact upload order.
                    </span>
                  </>
                ) : (
                  <>
                    {/* Slice 105 — the export is HARD-BLOCKED until every blocking
                        error is resolved. The button is disabled so a malformed
                        batch can't be generated by accident. */}
                    <span
                      aria-disabled="true"
                      className="cursor-not-allowed rounded-lg bg-white/10 px-4 py-2 text-sm font-bold text-white/40"
                    >
                      ⛔ Download blocked — {batchErrors.length} error(s) to fix
                    </span>
                    <span className="text-xs text-[var(--admin-danger)]">
                      Fix the blocking errors listed below, then the download will unlock. The batch is not generated
                      while errors remain, so you can never upload a bad file.
                    </span>
                  </>
                )}
              </div>
            ) : (
              <p className="text-xs text-white/40">
                Generating the batch requires the “Change settings” permission. Ask an admin to download it.
              </p>
            )}

            <p className="mt-3 text-xs leading-relaxed text-white/40">
              Automated integrator uploads (SFTP) run under the LCB-issued integrator credentials — the same generated
              files. Until integrator credentials are configured, an authorized employee uploads the batch at{" "}
              <span className="text-white/60">cannabisreporting.lcb.wa.gov</span>. These are drafts: review the figures
              and the sync report above before uploading.
            </p>
          </>
        ) : (
          <p className="text-xs text-white/40">Connect Supabase to generate the CCRS batch.</p>
        )}
      </Section>

      {/* AI advisor (drafts-only, grounded in the batch summary + sync report) */}
      {batch ? <CcrsAdvisorPanel aiEnabled={isAiConfigured} sp={sp} /> : null}

      {/* Generate */}
      <Section title="Generate CCRS Sale.csv" subtitle="Downloads the exact file CCRS expects for the selected range.">
        {canEdit ? (
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={`/admin/reports/compliance/export?${qs}`}
              prefetch={false}
              className="rounded-lg bg-[var(--admin-accent)] px-4 py-2 text-sm font-bold text-black transition hover:opacity-90"
            >
              ⬇ Download CCRS Sale.csv
            </Link>
            <span className="text-xs text-white/40">
              File name will be <code className="text-white/60">{preview?.fileName ?? "sale_LICENSE_…csv"}</code>
            </span>
          </div>
        ) : (
          <p className="text-xs text-white/40">
            Generating the regulatory file requires the “Change settings” permission. Ask an admin to download it.
          </p>
        )}
      </Section>

      {/* InventoryAdjustment.csv */}
      <Section
        title="Generate CCRS InventoryAdjustment.csv"
        subtitle="Reports shrink, damage, destruction, recalls, samples & cycle-count reconciliations for the range."
      >
        <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-3">
          <StatCard
            label="Adjustment lines in range"
            value={(adjPreview?.recordCount ?? 0).toLocaleString()}
            accent="green"
          />
          <StatCard label="Skipped (e.g. receives)" value={(adjPreview?.skipped ?? 0).toLocaleString()} accent="muted" />
        </div>
        {adjPreview && adjPreview.warnings.length > 0 ? (
          <ul className="mb-3 space-y-1 rounded-xl border border-orange-500/30 bg-orange-500/[0.06] p-3 text-xs text-orange-100/80">
            {adjPreview.warnings.map((w, i) => (
              <li key={i}>• {w}</li>
            ))}
          </ul>
        ) : null}
        {canEdit ? (
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={`/admin/reports/compliance/adjustment-export?${qs}`}
              prefetch={false}
              className="rounded-lg bg-[var(--admin-accent)] px-4 py-2 text-sm font-bold text-black transition hover:opacity-90"
            >
              ⬇ Download CCRS InventoryAdjustment.csv
            </Link>
            <span className="text-xs text-white/40">
              Reasons map to CCRS values: count→<code className="text-white/60">Reconciliation</code>, shrink/damage→
              <code className="text-white/60">Lost</code>, destruction/recall→<code className="text-white/60">Destruction</code>,
              sample→<code className="text-white/60">ReturnedLabSample</code>.
            </span>
          </div>
        ) : (
          <p className="text-xs text-white/40">
            Generating the regulatory file requires the “Change settings” permission.
          </p>
        )}
      </Section>

      {/* License identity */}
      <Section
        title="License identity"
        subtitle="Used in the file header (SubmittedBy) and on every row (LicenseNumber / CreatedBy)."
      >
        <LicenseSettingsForm
          licenseNumber={license.licenseNumber}
          submittedBy={license.submittedBy}
          tradeName=""
          canEdit={canEdit}
        />
      </Section>

      {/* Recent exports */}
      {recentBatches.length > 0 ? (
        <Section title="Recent CCRS exports">
          <ul className="divide-y divide-white/5 text-sm">
            {recentBatches.map((b) => (
              <li key={b.file_name + b.created_at} className="flex items-center justify-between py-2">
                <span className="font-mono text-xs text-white/70">{b.file_name}</span>
                <span className="text-xs text-white/40">
                  {b.record_count} lines · {new Date(b.created_at).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}
