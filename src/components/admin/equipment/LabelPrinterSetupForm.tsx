"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/admin/ui";
import { useToast } from "@/components/admin/ux";
import {
  cancelLabelJobAction,
  requeueLabelJobAction,
  rotateLabelTokenAction,
  saveLabelPrinterAction,
} from "@/app/admin/labels/direct-print-actions";
import type { LabelJobStatus } from "@/lib/printing/label-printer-store";

const input =
  "admin-focus mt-1 block w-full rounded-[var(--admin-radius-sm)] border border-[var(--admin-border)] bg-[var(--admin-surface)] px-2 py-1.5 text-sm text-[var(--admin-text)]";

export function LabelPrinterSetupForm({ host, port, hasToken }: { host: string | null; port: number; hasToken: boolean }) {
  const { toast } = useToast();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [token, setToken] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      <form
        className="grid gap-3 sm:grid-cols-[1fr_120px_auto] sm:items-end"
        action={(fd) =>
          start(async () => {
            const r = await saveLabelPrinterAction(fd);
            toast(r.ok ? { tone: "success", message: "Saved. The Pi picks up the new address on its next check." } : { tone: "error", message: r.error ?? "Couldn't save." });
            if (r.ok) router.refresh();
          })
        }
      >
        <label className="text-xs text-[var(--admin-text-muted)]">
          Brother&apos;s IP address on the shop network
          <input name="printer_host" defaultValue={host ?? ""} placeholder="192.168.1.50" className={input} />
        </label>
        <label className="text-xs text-[var(--admin-text-muted)]">
          Port
          <input name="printer_port" type="number" defaultValue={port} className={input} />
        </label>
        <Button type="submit" variant="save" size="sm" disabled={pending}>
          Save
        </Button>
      </form>
      <p className="text-[0.7rem] text-[var(--admin-text-faint)]">
        Find the IP: hold the Brother&apos;s cut button about 1 second to print its settings report (look for IP Address), or check your router&apos;s device list. Reserve that IP in the router (DHCP reservation) so it never changes.
        Leave it blank and the Pi will try to find the Brother on the network by itself.
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="neutral"
          size="sm"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await rotateLabelTokenAction();
              if (r.ok && r.token) setToken(r.token);
              else toast({ tone: "error", message: r.error ?? "Couldn't make a token." });
              router.refresh();
            })
          }
        >
          {hasToken ? "Make a new Pi token" : "Generate Pi token"}
        </Button>
        <span className="text-[0.7rem] text-[var(--admin-text-faint)]">
          {hasToken ? "A token is set. Making a new one disconnects the Pi until you re-run the install line with it." : "Needed once, for the install line below."}
        </span>
      </div>
      {token ? (
        <p className="break-all rounded-[var(--admin-radius-sm)] border border-[var(--admin-gold)]/40 bg-[var(--admin-gold-soft)] p-2 text-xs text-[var(--admin-gold)]">
          New token: <code className="font-bold">{token}</code> (it&apos;s also filled into the install line below)
        </p>
      ) : null}
    </div>
  );
}

export function LabelJobButtons({ id, status }: { id: string; status: LabelJobStatus }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <span className="flex gap-1">
      {status === "queued" || status === "failed" ? (
        <Button variant="neutral" size="sm" disabled={pending} onClick={() => start(async () => { await cancelLabelJobAction(id); router.refresh(); })}>
          Cancel
        </Button>
      ) : null}
      {status === "failed" || status === "printed" || status === "cancelled" ? (
        <Button variant="neutral" size="sm" disabled={pending} onClick={() => start(async () => { await requeueLabelJobAction(id); router.refresh(); })}>
          {status === "printed" ? "Print again" : "Retry"}
        </Button>
      ) : null}
    </span>
  );
}
