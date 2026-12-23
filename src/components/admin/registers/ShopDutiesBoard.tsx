/**
 * src/components/admin/registers/ShopDutiesBoard.tsx  (D-LIST-2 S5)
 *
 * The "Shop duties" and "History" tabs of My day. Owner (verbatim): "Add daily
 * shop related tasks to my day page. Like cleaning the bathroom, dusting,
 * cleaning the sales floor products and cases ... And I can check them off as
 * I complete them."
 *
 * Server component, zero JS: every check-off / undo is a plain <form> posting
 * to a server action handed in as a prop (this file never writes). Rows are
 * grouped by category, sorted overdue -> due -> later -> done, and a done row
 * shows who checked it off and when (the audit trail the owner reads later).
 */
import { Badge, Button } from "@/components/admin/ui";
import {
  ASSIGNEE_LABELS,
  DUTY_CATEGORY_ICONS,
  DUTY_CATEGORY_LABELS,
  cadenceLabel,
  canCompleteDuty,
  canUndoCompletion,
  type BoardItem,
  type DutyBoard,
  type DutyCategory,
  type DutyState,
} from "@/lib/registers/shop-duties-core";
import type { HistoryRow } from "@/lib/registers/shop-duties-store";

type Action = (formData: FormData) => Promise<void>;

const STATE_BADGE: Record<DutyState, { tone: "danger" | "gold" | "neutral" | "green"; label: string }> = {
  overdue: { tone: "danger", label: "Overdue" },
  due: { tone: "gold", label: "Due today" },
  upcoming: { tone: "neutral", label: "Later this period" },
  done: { tone: "green", label: "Done" },
};

function when(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-US", { timeZone: "America/Los_Angeles", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  } catch {
    return iso;
  }
}

function DutyRow({ item, role, actorId, cat, onComplete, onUndo }: {
  item: BoardItem; role: string; actorId: string; cat: string;
  onComplete: Action; onUndo: Action;
}) {
  const { duty, state, completion } = item;
  const badge = STATE_BADGE[state];
  const allowed = canCompleteDuty(role, duty.assignee);
  return (
    <li
      className={`rounded-[var(--admin-radius)] border p-3 ${state === "overdue" ? "border-[var(--admin-danger)]" : "border-[var(--admin-border)]"} ${state === "done" ? "opacity-80" : ""}`}
      data-testid="shop-duty-row"
      data-state={state}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className={`font-semibold ${state === "done" ? "line-through decoration-1" : ""}`}>
            {state === "done" ? "✅ " : state === "overdue" ? "🚨 " : ""}
            {duty.title}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--admin-muted)]">
            <Badge tone={badge.tone}>{badge.label}</Badge>
            <span>{cadenceLabel(duty)}</span>
            <span>· {ASSIGNEE_LABELS[duty.assignee]}</span>
            {duty.nag ? <span title="Included in the reminder texts">· 📱</span> : null}
          </p>
          {duty.detail ? <p className="mt-1 text-sm text-[var(--admin-muted)]">{duty.detail}</p> : null}
          {duty.href ? (
            <a href={duty.href} className="mt-1 inline-block text-xs font-semibold text-[var(--admin-accent)] underline">
              Open the screen for this →
            </a>
          ) : null}
          {completion ? (
            <p className="mt-1 text-xs">
              Checked off by <strong>{completion.completedByName}</strong> · {when(completion.completedAt)}
              {completion.note ? <span className="text-[var(--admin-muted)]"> · “{completion.note}”</span> : null}
            </p>
          ) : null}
        </div>
        <div className="shrink-0">
          {completion ? (
            canUndoCompletion(role, actorId, completion.completedBy) ? (
              <form action={onUndo}>
                <input type="hidden" name="completion_id" value={completion.id} />
                <input type="hidden" name="cat" value={cat} />
                <Button type="submit" variant="neutral" size="sm">Undo</Button>
              </form>
            ) : null
          ) : allowed ? (
            <form action={onComplete} className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="duty_id" value={duty.id} />
              <input type="hidden" name="cat" value={cat} />
              <label className="sr-only" htmlFor={`note-${duty.id}`}>Note (optional)</label>
              <input
                id={`note-${duty.id}`}
                name="note"
                maxLength={500}
                placeholder="Note (optional)"
                className="w-40 rounded-[var(--admin-radius-sm)] border border-[var(--admin-border)] bg-transparent px-2 py-1 text-sm"
              />
              <Button type="submit" variant="confirm" size="sm">Mark done</Button>
            </form>
          ) : (
            <span className="text-xs text-[var(--admin-muted)]">{ASSIGNEE_LABELS[duty.assignee]} checks this off</span>
          )}
        </div>
      </div>
    </li>
  );
}

export function ShopDutiesBoard({ board, role, actorId, cat, onComplete, onUndo }: {
  board: DutyBoard; role: string; actorId: string; cat: DutyCategory | "all";
  onComplete: Action; onUndo: Action;
}) {
  const groups = cat === "all" ? board.groups : board.groups.filter((g) => g.category === cat);
  const pct = board.total ? Math.round((board.doneCount / board.total) * 100) : 0;
  return (
    <div className="space-y-5" data-testid="shop-duties-board">
      <div className="rounded-[var(--admin-radius)] border border-[var(--admin-border)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm">
            <strong>{board.doneCount}</strong> of <strong>{board.total}</strong> done this period ·{" "}
            <strong>{board.openNow}</strong> open now
            {board.overdue ? <span className="font-bold text-[var(--admin-danger)]"> · {board.overdue} overdue</span> : null}
          </p>
          {board.openNow === 0 && board.total > 0 ? <Badge tone="green">Everything due is done 🎉</Badge> : null}
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--admin-border)]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Duties done">
          <div className="h-full bg-[var(--admin-accent)]" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <nav aria-label="Duty categories" className="flex flex-wrap gap-2 text-xs" data-testid="shop-duty-cats">
        {(["all", ...board.groups.map((g) => g.category)] as const).map((c) => {
          const g = c === "all" ? null : board.groups.find((x) => x.category === c);
          const open = c === "all" ? board.openNow : g?.open ?? 0;
          return (
            <a
              key={c}
              href={`/admin/registers/my-day?tab=duties${c === "all" ? "" : `&cat=${c}`}`}
              aria-current={cat === c ? "page" : undefined}
              className={`rounded-full border px-3 py-1 ${cat === c ? "border-[var(--admin-accent)] font-bold" : "border-[var(--admin-border)]"}`}
            >
              {c === "all" ? "All" : `${DUTY_CATEGORY_ICONS[c]} ${DUTY_CATEGORY_LABELS[c]}`}
              {open ? <span className="ml-1 rounded-full bg-[var(--admin-border)] px-1.5">{open}</span> : null}
            </a>
          );
        })}
      </nav>

      {groups.length === 0 ? (
        <p className="text-sm text-[var(--admin-muted)]">No active duties here. The owner adds them on the Manage tab.</p>
      ) : (
        groups.map((g) => (
          <section key={g.category} aria-labelledby={`cat-${g.category}`}>
            <h3 id={`cat-${g.category}`} className="mb-2 flex items-center gap-2 text-sm font-bold uppercase tracking-wide">
              {DUTY_CATEGORY_ICONS[g.category]} {DUTY_CATEGORY_LABELS[g.category]}
              <span className="font-normal normal-case text-[var(--admin-muted)]">{g.done} done · {g.open} open</span>
            </h3>
            <ul className="space-y-2">
              {g.items.map((it) => (
                <DutyRow key={it.duty.id} item={it} role={role} actorId={actorId} cat={cat === "all" ? "" : cat} onComplete={onComplete} onUndo={onUndo} />
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}

export function ShopDutiesHistory({ rows }: { rows: HistoryRow[] }) {
  if (rows.length === 0) return <p className="text-sm text-[var(--admin-muted)]">Nothing checked off in the last 14 days yet.</p>;
  return (
    <div className="overflow-x-auto" data-testid="shop-duties-history">
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase tracking-wide text-[var(--admin-muted)]">
          <tr>
            <th className="py-2 pr-3">When</th>
            <th className="py-2 pr-3">Duty</th>
            <th className="py-2 pr-3">Period</th>
            <th className="py-2 pr-3">By</th>
            <th className="py-2">Note</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t border-[var(--admin-border)] align-top">
              <td className="py-2 pr-3 whitespace-nowrap">{when(r.completedAt)}</td>
              <td className={`py-2 pr-3 ${r.undoneAt ? "line-through text-[var(--admin-muted)]" : ""}`}>{r.dutyTitle}</td>
              <td className="py-2 pr-3 whitespace-nowrap text-xs">{r.periodKey}</td>
              <td className="py-2 pr-3">{r.completedByName}</td>
              <td className="py-2 text-xs">
                {r.note ?? ""}
                {r.undoneAt ? <span className="block text-[var(--admin-muted)]">Undone by {r.undoneByName ?? "someone"} · {when(r.undoneAt)}</span> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
