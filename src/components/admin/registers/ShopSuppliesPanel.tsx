/**
 * src/components/admin/registers/ShopSuppliesPanel.tsx  (D-LIST-2 S5)
 *
 * The "Supplies" tab of My day. Owner (verbatim): "Check supply of supplies
 * and report to me and the system what we need for the shop."
 *
 * Anyone on shift reports a need (one tap on a common item, or type one).
 * Reports DEDUPE: a second report of an item that is already open bumps a
 * "reported N times" counter instead of adding a duplicate line. A manager or
 * the owner marks each line ordered / received / dismissed. Zero JS; writes
 * only through the server actions handed in as props.
 */
import { Badge, Button } from "@/components/admin/ui";
import { COMMON_SUPPLIES, SUPPLY_URGENCIES, SUPPLY_URGENCY_LABELS, type SupplyUrgency } from "@/lib/registers/shop-duties-core";
import type { SupplyRequest } from "@/lib/registers/shop-duties-store";

type Action = (formData: FormData) => Promise<void>;

const URGENCY_TONE: Record<SupplyUrgency, "neutral" | "gold" | "danger"> = { low: "neutral", soon: "gold", out: "danger" };
const FIELD = "rounded-[var(--admin-radius-sm)] border border-[var(--admin-border)] bg-transparent px-2 py-1 text-sm";

function when(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  } catch {
    return iso;
  }
}

export function ShopSuppliesPanel({ requests, canResolve, onReport, onStatus }: {
  requests: SupplyRequest[]; canResolve: boolean; onReport: Action; onStatus: Action;
}) {
  const open = requests.filter((r) => r.status === "open" || r.status === "ordered");
  const closed = requests.filter((r) => r.status === "received" || r.status === "dismissed");
  return (
    <div className="space-y-6" data-testid="shop-supplies">
      <section aria-labelledby="supply-report" className="rounded-[var(--admin-radius)] border border-[var(--admin-border)] p-4">
        <h3 id="supply-report" className="text-sm font-bold uppercase tracking-wide">Report something we need</h3>
        <p className="mt-1 text-xs text-[var(--admin-muted)]">
          Tap a common item or type your own. If it is already on the list, your report is added to that line instead of making a duplicate.
        </p>
        <form action={onReport} className="mt-3 space-y-3">
          <fieldset>
            <legend className="sr-only">Common supplies</legend>
            <div className="flex flex-wrap gap-2">
              {COMMON_SUPPLIES.map((s) => (
                <label key={s} className="cursor-pointer rounded-full border border-[var(--admin-border)] px-3 py-1 text-xs has-[:checked]:border-[var(--admin-accent)] has-[:checked]:font-bold">
                  <input type="radio" name="common" value={s} className="sr-only" /> {s}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-4">
            <label className="text-xs sm:col-span-2">
              Or type the item
              <input name="item" maxLength={120} placeholder="e.g. Mop heads" className={`mt-1 block w-full ${FIELD}`} />
            </label>
            <label className="text-xs">
              How many (optional)
              <input name="quantity" maxLength={60} placeholder="e.g. 2 cases" className={`mt-1 block w-full ${FIELD}`} />
            </label>
            <label className="text-xs">
              How urgent
              <select name="urgency" defaultValue="low" className={`mt-1 block w-full ${FIELD}`}>
                {SUPPLY_URGENCIES.map((u) => (
                  <option key={u} value={u}>{SUPPLY_URGENCY_LABELS[u]}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="block text-xs">
            Note (optional)
            <input name="note" maxLength={500} placeholder="Where it goes, brand, anything helpful" className={`mt-1 block w-full ${FIELD}`} />
          </label>
          <Button type="submit" variant="primary" size="sm">Add to the supply list</Button>
        </form>
      </section>

      <section aria-labelledby="supply-open">
        <h3 id="supply-open" className="mb-2 text-sm font-bold uppercase tracking-wide">Needed now ({open.length})</h3>
        {open.length === 0 ? (
          <p className="text-sm text-[var(--admin-muted)]">Nothing on the list. 👍</p>
        ) : (
          <ul className="space-y-2">
            {open.map((r) => (
              <li key={r.id} className="rounded-[var(--admin-radius)] border border-[var(--admin-border)] p-3" data-testid="supply-row">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">
                      {r.item}
                      {r.quantity ? <span className="font-normal text-[var(--admin-muted)]"> · {r.quantity}</span> : null}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--admin-muted)]">
                      <Badge tone={URGENCY_TONE[r.urgency]}>{SUPPLY_URGENCY_LABELS[r.urgency]}</Badge>
                      {r.status === "ordered" ? <Badge tone="green">Ordered</Badge> : null}
                      <span>Reported by {r.reportedByName} · {when(r.reportedAt)}</span>
                      {r.timesReported > 1 ? <span>· reported {r.timesReported} times (last {when(r.lastReportedAt)})</span> : null}
                    </p>
                    {r.note ? <p className="mt-1 text-sm">{r.note}</p> : null}
                    {r.status === "ordered" && r.resolvedByName ? (
                      <p className="mt-1 text-xs text-[var(--admin-muted)]">Ordered by {r.resolvedByName}{r.resolutionNote ? ` · ${r.resolutionNote}` : ""}</p>
                    ) : null}
                  </div>
                  {canResolve ? (
                    <form action={onStatus} className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name="request_id" value={r.id} />
                      <label className="sr-only" htmlFor={`sn-${r.id}`}>Note</label>
                      <input id={`sn-${r.id}`} name="note" maxLength={300} placeholder="Note (optional)" className={`w-36 ${FIELD}`} />
                      {r.status === "open" ? (
                        <Button type="submit" name="status" value="ordered" variant="save" size="sm">Ordered</Button>
                      ) : null}
                      <Button type="submit" name="status" value="received" variant="confirm" size="sm">Received</Button>
                      <Button type="submit" name="status" value="dismissed" variant="neutral" size="sm">Dismiss</Button>
                    </form>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {closed.length ? (
        <details className="rounded-[var(--admin-radius)] border border-[var(--admin-border)] p-3">
          <summary className="cursor-pointer text-sm font-semibold">Recently closed ({closed.length})</summary>
          <ul className="mt-2 space-y-1 text-sm">
            {closed.map((r) => (
              <li key={r.id}>
                {r.status === "received" ? "✅" : "✖️"} {r.item}
                <span className="text-xs text-[var(--admin-muted)]">
                  {" "}· {r.status} by {r.resolvedByName ?? "someone"}{r.resolvedAt ? ` · ${when(r.resolvedAt)}` : ""}
                  {r.resolutionNote ? ` · ${r.resolutionNote}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
