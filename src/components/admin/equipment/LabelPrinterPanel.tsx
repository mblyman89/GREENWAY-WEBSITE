/**
 * D289 — Equipment → Label printer tab: pair the shop Pi with the Brother
 * QL-1110NWBC for direct printing (no browser print dialog).
 */
import { Badge, Card } from "@/components/admin/ui";
import { HelpPanel } from "@/components/admin/ux";
import { statusText } from "@/lib/printing/brother-raster-core";
import { getLabelPrinterSettings, isLabelAgentOnline, listLabelJobs, type LabelJobStatus } from "@/lib/printing/label-printer-store";
import { LabelPrinterSetupForm, LabelJobButtons } from "./LabelPrinterSetupForm";

const SITE = "https://greenwaywebsite1.vercel.app";

function tone(s: LabelJobStatus): "green" | "gold" | "neutral" | "danger" {
  return s === "printed" ? "green" : s === "printing" ? "gold" : s === "failed" ? "danger" : "neutral";
}

export async function LabelPrinterPanel() {
  const [settings, jobs] = await Promise.all([getLabelPrinterSettings(), listLabelJobs(15)]);
  if (!settings) {
    return (
      <Card className="p-5 text-sm text-[var(--admin-text-muted)]">
        Direct label printing needs migration <code>0373_label_direct_print.sql</code>. Run it in Supabase (see docs/MIGRATIONS_TO_RUN.md), then reload.
      </Card>
    );
  }
  const online = isLabelAgentOnline(settings.last_poll_at);
  const st = settings.last_status;
  const install = `curl -fsSL ${SITE}/label-printer/install-label-printer.sh | sudo bash -s -- --site ${SITE} --token ${settings.poll_token ?? "YOUR-TOKEN"}`;

  return (
    <div className="space-y-6">
      <HelpPanel
        id="label-printer-help"
        title="How direct label printing works"
        steps={[
          "Label Studio draws each label at the Brother's own 300 dpi grid and puts the size, length, cut and quality inside the job. No print dialog, no paper size to pick.",
          "The job waits here until the shop Raspberry Pi picks it up (every few seconds) and sends it to the Brother over the shop Wi-Fi (port 9100).",
          "Any device that can open the back office (desktop, laptop, iPad, from anywhere) can print, as long as the Pi and the Brother are on at the shop.",
        ]}
      />

      <Card className="space-y-3 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-bold text-[var(--admin-text)]">Status</h2>
          <Badge tone={online ? "green" : "danger"}>{online ? "Pi online" : "Pi offline"}</Badge>
          {st ? (
            st.reachable === false ? (
              <Badge tone="orange">Printer not answering{st.error ? `: ${st.error}` : ""}</Badge>
            ) : st.model ? (
              <Badge tone={st.ok ? "green" : "orange"}>{statusText(st)}</Badge>
            ) : null
          ) : null}
        </div>
        <p className="text-xs text-[var(--admin-text-muted)]">
          Last heard from the Pi: {settings.last_poll_at ? new Date(settings.last_poll_at).toLocaleString("en-US") : "never"}
          {settings.agent_version ? ` · agent ${settings.agent_version}` : ""}
          {st?.model ? ` · ${st.model}` : ""}
        </p>
      </Card>

      <Card className="space-y-4 p-5">
        <h2 className="text-sm font-bold text-[var(--admin-text)]">Setup</h2>
        <LabelPrinterSetupForm host={settings.printer_host} port={settings.printer_port} hasToken={!!settings.poll_token} />
        <div>
          <p className="mb-1 text-xs font-semibold text-[var(--admin-text-muted)]">Install or update the Pi agent (paste into the Pi&apos;s terminal):</p>
          <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded-[var(--admin-radius-sm)] bg-[var(--admin-surface-2)] p-3 text-[0.72rem] text-[var(--admin-text)]">{install}</pre>
          <p className="mt-1 text-[0.7rem] text-[var(--admin-text-faint)]">
            Downloads two small files from this website (no git clone). Re-run the same line any time to update; it keeps the pairing. Full steps: docs/brother-label-printing.md.
          </p>
        </div>
      </Card>

      <Card className="p-5">
        <h2 className="mb-3 text-sm font-bold text-[var(--admin-text)]">Recent label jobs</h2>
        {jobs.length === 0 ? (
          <p className="text-xs text-[var(--admin-text-muted)]">No direct label jobs yet. Use “⚡ Print on Brother” in Label Studio, or its Test label button.</p>
        ) : (
          <ul className="divide-y divide-[var(--admin-border)]">
            {jobs.map((j) => (
              <li key={j.id} className="flex flex-wrap items-center gap-2 py-2 text-xs">
                <Badge tone={tone(j.status)}>{j.status}</Badge>
                <span className="font-semibold text-[var(--admin-text)]">{j.title}</span>
                <span className="text-[var(--admin-text-muted)]">{j.error_note ?? j.summary}</span>
                <span className="ml-auto text-[var(--admin-text-faint)]">{new Date(j.queued_at).toLocaleString("en-US")}</span>
                <LabelJobButtons id={j.id} status={j.status} />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
