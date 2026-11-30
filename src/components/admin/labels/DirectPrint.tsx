"use client";

/**
 * D289 — "Print on the Brother" without the browser print dialog.
 *
 * The label size, length, cut mode and quality go inside the job itself (Brother
 * raster commands), the shop Pi forwards it to the printer on port 9100, and
 * reports what roll is loaded. The browser dialog stays as the fallback.
 */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge, Button, type BadgeTone } from "@/components/admin/ui";
import { useToast } from "@/components/admin/ux";
import type { LabelStock } from "@/lib/printing/label-stock-core";
import type { JobPlan } from "@/lib/printing/label-studio-core";
import {
  CUT_MODE_LABEL,
  DEFAULT_DIRECT_OPTIONS,
  MAX_CUT_EVERY,
  describeJob,
  loadedMatches,
  mediaForStock,
  rasterGeometry,
  sanitizeDirectOptions,
  statusText,
  type CutMode,
  type DirectPrintOptions,
} from "@/lib/printing/brother-raster-core";
import { rasterizeLabelSvg } from "@/lib/printing/brother-rasterize-client";
import {
  directTestPrintAction,
  getDirectJobAction,
  getDirectPrinterStatusAction,
  queueDirectLabelPrintAction,
  type DirectStatus,
} from "@/app/admin/labels/direct-print-actions";

const OPTS_KEY = "gw.labels.direct.v1";
const CUT_MODES: CutMode[] = ["each", "every", "end", "none"];

function readOpts(): DirectPrintOptions {
  try {
    return sanitizeDirectOptions(JSON.parse(window.localStorage.getItem(OPTS_KEY) ?? "null"));
  } catch {
    return DEFAULT_DIRECT_OPTIONS;
  }
}

function ago(iso: string | null): string {
  if (!iso) return "never";
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`;
}

export function DirectPrint({
  stock,
  plan,
  title,
  disabled,
  onPrinted,
  halftone = false,
}: {
  stock: LabelStock;
  plan: JobPlan;
  title: string;
  disabled: boolean;
  onPrinted: () => void;
  /** D290: greys print as a fine dot screen instead of a hard cut-off. */
  halftone?: boolean;
}) {
  const { toast } = useToast();
  const [opts, setOpts] = useState<DirectPrintOptions>(DEFAULT_DIRECT_OPTIONS);
  const [status, setStatus] = useState<DirectStatus | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [job, setJob] = useState<{ id: string; summary: string; state: string; note: string | null } | null>(null);
  const restored = useRef(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot read of localStorage after hydration
    setOpts(readOpts());
    restored.current = true;
  }, []);
  useEffect(() => {
    if (restored.current) window.localStorage.setItem(OPTS_KEY, JSON.stringify(opts));
  }, [opts]);

  const refresh = useCallback(() => {
    void getDirectPrinterStatusAction().then(setStatus).catch(() => undefined);
  }, []);
  useEffect(() => {
    refresh();
    const t = window.setInterval(refresh, 15000);
    return () => window.clearInterval(t);
  }, [refresh]);

  // Follow the last job until it finishes.
  const jobId = job?.id ?? null;
  const jobDone = job ? job.state === "printed" || job.state === "failed" || job.state === "cancelled" : true;
  useEffect(() => {
    if (!jobId || jobDone) return;
    const t = window.setInterval(() => {
      void getDirectJobAction(jobId).then((r) => {
        if (!r) return;
        setJob((j) => (j && j.id === jobId ? { ...j, state: r.status, note: r.note } : j));
        if (r.status === "printed" || r.status === "failed") refresh();
      });
    }, 2500);
    return () => window.clearInterval(t);
  }, [jobId, jobDone, refresh]);

  const match = useMemo(() => mediaForStock(stock), [stock]);
  const media = match.ok ? match.media : null;
  const loaded = media && status?.printer ? loadedMatches(status.printer, media) : null;
  const set = (p: Partial<DirectPrintOptions>) => setOpts((o) => sanitizeDirectOptions({ ...o, ...p }));

  const send = async () => {
    if (!media || plan.totalLabels === 0) return;
    setBusy("Drawing labels…");
    try {
      const g = rasterGeometry(media, stock.feedIn, opts.hiRes);
      const pages = [];
      for (const p of plan.items) {
        pages.push({ raster: await rasterizeLabelSvg(p.svg, media, g, halftone), lines: g.lines, copies: p.copies });
      }
      setBusy("Sending to the Pi…");
      const r = await queueDirectLabelPrintAction({ title, mediaKey: media.key, feedIn: stock.feedIn, options: opts, pages });
      if (!r.ok) {
        toast({ tone: "error", message: r.error });
        return;
      }
      setJob({ id: r.jobId, summary: r.summary, state: "queued", note: null });
      toast({ tone: "success", message: status?.online ? "Sent. The Pi will print it in a few seconds." : "Queued. It prints as soon as the Pi is online." });
      onPrinted();
    } catch (e) {
      toast({ tone: "error", message: e instanceof Error ? e.message : "Couldn't send the labels." });
    } finally {
      setBusy(null);
    }
  };

  const test = async () => {
    if (!media) return;
    setBusy("Sending test label…");
    const r = await directTestPrintAction(media.key, stock.feedIn, opts).catch(() => null);
    setBusy(null);
    if (!r || !r.ok) {
      toast({ tone: "error", message: r && !r.ok ? r.error : "Couldn't send the test label." });
      return;
    }
    setJob({ id: r.jobId, summary: r.summary, state: "queued", note: null });
  };

  if (status?.migrationMissing) {
    return <p className="text-[0.7rem] text-[var(--admin-text-faint)]">Direct printing turns on after migration 0373 is run (docs/MIGRATIONS_TO_RUN.md).</p>;
  }

  const agentTone: BadgeTone = !status ? "neutral" : status.online ? (status.printer?.reachable === false || status.printer?.errors?.length ? "orange" : "green") : "danger";
  const agentText = !status
    ? "Checking…"
    : !status.configured
      ? "Not set up"
      : status.online
        ? status.printer?.reachable === false
          ? "Pi online, printer not answering"
          : "Pi online"
        : `Pi offline (last seen ${ago(status.lastPollAt)})`;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-[0.72rem]">
        <Badge tone={agentTone}>{agentText}</Badge>
        {status?.printer && status.printer.reachable !== false && status.printer.model ? (
          <span className="text-[var(--admin-text-muted)]">{statusText(status.printer)}</span>
        ) : null}
        {!status?.configured ? (
          <Link className="font-semibold text-[var(--admin-accent)] underline" href="/admin/equipment?tab=label-printer">
            Set up the Pi
          </Link>
        ) : null}
      </div>

      {!media ? (
        <p className="text-[0.72rem] text-[var(--admin-orange)]">{match.ok ? "" : match.error}</p>
      ) : (
        <>
          {loaded === false ? (
            <p className="rounded-[var(--admin-radius-sm)] border border-[var(--admin-orange)]/40 bg-[var(--admin-orange-soft)] px-2 py-1.5 text-[0.72rem] text-[var(--admin-orange)]">
              The printer has a different roll loaded than this size. Load the right roll, or pick the loaded size, or the printer will refuse the job.
            </p>
          ) : null}
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-[0.72rem] text-[var(--admin-text-muted)]">
              Cutting
              <select
                value={opts.cut}
                onChange={(e) => set({ cut: e.target.value as CutMode })}
                className="admin-focus mt-1 block w-full rounded-[var(--admin-radius-sm)] border border-[var(--admin-border)] bg-[var(--admin-surface)] px-2 py-1.5 text-sm text-[var(--admin-text)]"
              >
                {CUT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {CUT_MODE_LABEL[m]}
                  </option>
                ))}
              </select>
            </label>
            {opts.cut === "every" ? (
              <label className="text-[0.72rem] text-[var(--admin-text-muted)]">
                Cut after every
                <input
                  type="number"
                  min={1}
                  max={MAX_CUT_EVERY}
                  value={opts.cutEvery}
                  onChange={(e) => set({ cutEvery: Number(e.target.value) })}
                  className="admin-focus mt-1 block w-full rounded-[var(--admin-radius-sm)] border border-[var(--admin-border)] bg-[var(--admin-surface)] px-2 py-1.5 text-sm text-[var(--admin-text)]"
                />
              </label>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-[0.72rem] text-[var(--admin-text-muted)]">
            <label className="flex items-center gap-1.5" title="Brother 'priority to print quality': slower, sharper edges.">
              <input type="checkbox" checked={opts.quality} onChange={(e) => set({ quality: e.target.checked })} /> Best quality (slower)
            </label>
            <label className="flex items-center gap-1.5" title="Prints 600 dots per inch along the label (Brother high resolution). Crisper small QR codes; slower.">
              <input type="checkbox" checked={opts.hiRes} onChange={(e) => set({ hiRes: e.target.checked })} /> 600 dpi lengthwise
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" size="md" disabled={disabled || !!busy || plan.totalLabels === 0} onClick={() => void send()}>
              ⚡ Print on Brother
            </Button>
            <Button variant="neutral" size="sm" disabled={!!busy} onClick={() => void test()}>
              Test label
            </Button>
            {busy ? <span className="text-[0.72rem] text-[var(--admin-text-muted)]">{busy}</span> : null}
          </div>
          <p className="text-[0.7rem] text-[var(--admin-text-faint)]">
            Sends: {describeJob(media, stock.feedIn, opts, Math.max(1, plan.totalLabels))}. No print dialog, no paper size to pick.
          </p>
        </>
      )}

      {job ? (
        <p className="text-[0.72rem] text-[var(--admin-text-muted)]">
          <Badge tone={job.state === "printed" ? "green" : job.state === "failed" ? "danger" : "gold"}>
            {job.state === "queued" ? "Waiting for the Pi" : job.state === "printing" ? "Printing" : job.state === "printed" ? "Printed" : job.state === "failed" ? "Failed" : job.state}
          </Badge>{" "}
          {job.note ?? job.summary}
        </p>
      ) : null}
    </div>
  );
}
