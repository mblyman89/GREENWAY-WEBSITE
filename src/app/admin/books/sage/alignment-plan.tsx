/**
 * AL1: "Get Sage in line with the back office" — the step-by-step plan on tab 8 (advisor).
 * Built from the uploads on tab 2 and the back office setup; read-only.
 */
import { loadAlignmentPlan } from "@/lib/accounting/sage-alignment";

const box = "rounded-xl border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4";
const BADGE = { do: "bg-red-900/50 text-red-200", verify: "bg-amber-900/40 text-amber-200", ok: "bg-emerald-900/40 text-emerald-200" } as const;
const WORD = { do: "DO", verify: "CHECK", ok: "OK" } as const;

export async function AlignmentPlanPanel() {
  let plan: Awaited<ReturnType<typeof loadAlignmentPlan>> | null = null;
  try {
    plan = await loadAlignmentPlan();
  } catch {
    plan = null;
  }
  if (!plan) return <p className="text-sm text-amber-300">The Sage alignment plan could not be built just now. Refresh to try again.</p>;
  return (
    <div className={`${box} space-y-3`}>
      <div>
        <h2 className="font-bold">Get Sage in line with the back office, step by step</h2>
        <p className="text-xs text-[var(--admin-text-muted)]">
          Built from the files you uploaded on tab 2 and everything set up here. <b>DO</b> = missing in Sage (proven by an upload), <b>CHECK</b> = no upload
          can prove it, look in Sage, <b>OK</b> = done. {plan.counts.do} to do · {plan.counts.verify} to check. Upload a newer file and this list updates.
        </p>
      </div>
      <ol className="space-y-3">
        {plan.steps.map((s, n) => {
          const open = s.items.filter((i) => i.status !== "ok").length;
          return (
            <li key={s.key}>
              <details open={open > 0 && n < 4}>
                <summary className="cursor-pointer">
                  <b>{n + 1}. {s.title}</b> <span className="text-xs text-[var(--admin-text-muted)]">· {s.where}</span>
                  <span className={`ml-2 rounded px-1.5 text-[10px] ${open ? BADGE.do : BADGE.ok}`}>{open ? `${open} open` : "done"}</span>
                </summary>
                <p className="mt-1 text-xs text-[var(--admin-text-muted)]">{s.why}</p>
                <ul className="mt-1 space-y-1 text-sm">
                  {s.items.map((i, j) => (
                    <li key={j} className="flex gap-2">
                      <span className={`h-fit shrink-0 rounded px-1.5 text-[10px] font-bold ${BADGE[i.status]}`}>{WORD[i.status]}</span>
                      <span>{i.text}</span>
                    </li>
                  ))}
                </ul>
              </details>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
