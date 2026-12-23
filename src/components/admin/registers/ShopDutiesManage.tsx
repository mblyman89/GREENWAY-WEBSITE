/**
 * src/components/admin/registers/ShopDutiesManage.tsx  (D-LIST-2 S5)
 *
 * The owner-only "Manage" tab of My day: edit / add / retire duties and set
 * the reminder texts. Owner (verbatim): "give me the option to have the system
 * text the on shift employees every set frequency until they have been done
 * and checked off the list."
 *
 * Duties are never deleted (history keeps pointing at them); "retire" turns
 * one off. Texts are OFF until the owner turns them on, only go out inside the
 * owner's hours, only to people clocked in with a mobile number on file, and
 * only list open duties marked 📱. Zero JS; writes go through server actions
 * handed in as props.
 */
import { Badge, Button } from "@/components/admin/ui";
import {
  ASSIGNEES,
  ASSIGNEE_LABELS,
  CADENCES,
  DUTY_CATEGORIES,
  DUTY_CATEGORY_ICONS,
  DUTY_CATEGORY_LABELS,
  NAG_FREQUENCIES,
  WEEKDAY_LABELS,
  cadenceLabel,
  type Duty,
  type NagSettings,
} from "@/lib/registers/shop-duties-core";

type Action = (formData: FormData) => Promise<void>;

const FIELD = "mt-1 block w-full rounded-[var(--admin-radius-sm)] border border-[var(--admin-border)] bg-transparent px-2 py-1 text-sm";
const CADENCE_LABELS = { daily: "Every day", weekly: "Once a week", monthly: "Once a month" } as const;

function hourLabel(h: number): string {
  if (h === 0 || h === 24) return "12 AM";
  if (h === 12) return "12 PM";
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

function DutyFields({ d }: { d: Duty | null }) {
  return (
    <div className="grid gap-3 sm:grid-cols-6">
      <label className="text-xs sm:col-span-4">
        Duty
        <input name="title" required minLength={3} maxLength={160} defaultValue={d?.title ?? ""} className={FIELD} />
      </label>
      <label className="text-xs sm:col-span-2">
        Tab
        <select name="category" defaultValue={d?.category ?? "facilities"} className={FIELD}>
          {DUTY_CATEGORIES.map((c) => (
            <option key={c} value={c}>{DUTY_CATEGORY_ICONS[c]} {DUTY_CATEGORY_LABELS[c]}</option>
          ))}
        </select>
      </label>
      <label className="text-xs sm:col-span-6">
        How to do it (optional)
        <textarea name="detail" maxLength={600} rows={2} defaultValue={d?.detail ?? ""} className={FIELD} />
      </label>
      <label className="text-xs sm:col-span-2">
        How often
        <select name="cadence" defaultValue={d?.cadence ?? "daily"} className={FIELD}>
          {CADENCES.map((c) => (
            <option key={c} value={c}>{CADENCE_LABELS[c]}</option>
          ))}
        </select>
      </label>
      <label className="text-xs">
        Weekly: due on
        <select name="weekday" defaultValue={String(d?.weekday ?? 1)} className={FIELD}>
          {WEEKDAY_LABELS.map((w, i) => (
            <option key={w} value={i}>{w}</option>
          ))}
        </select>
      </label>
      <label className="text-xs">
        Monthly: day
        <input name="monthDay" type="number" min={1} max={28} defaultValue={d?.monthDay ?? 1} className={FIELD} />
      </label>
      <label className="text-xs sm:col-span-2">
        Who checks it off
        <select name="assignee" defaultValue={d?.assignee ?? "staff"} className={FIELD}>
          {ASSIGNEES.map((a) => (
            <option key={a} value={a}>{ASSIGNEE_LABELS[a]}</option>
          ))}
        </select>
      </label>
      <label className="text-xs sm:col-span-4">
        Link to a back-office screen (optional, starts with /admin)
        <input name="href" maxLength={200} defaultValue={d?.href ?? ""} placeholder="/admin/products" className={FIELD} />
      </label>
      <label className="text-xs">
        Order
        <input name="sortOrder" type="number" min={0} defaultValue={d?.sortOrder ?? 100} className={FIELD} />
      </label>
      <div className="flex flex-col justify-end gap-1 text-xs">
        <label className="flex items-center gap-2">
          <input type="checkbox" name="nag" defaultChecked={d ? d.nag : true} /> 📱 Include in texts
        </label>
        {d ? (
          <label className="flex items-center gap-2">
            <input type="checkbox" name="active" defaultChecked={d.active} /> Active
          </label>
        ) : null}
      </div>
    </div>
  );
}

export function ShopDutiesManage({ duties, nag, smsReady, onShift, onSaveDuty, onSaveNag, onTest }: {
  duties: Duty[]; nag: NagSettings; smsReady: boolean; onShift: { name: string; phone: string | null }[];
  onSaveDuty: Action; onSaveNag: Action; onTest: () => Promise<void>;
}) {
  const withPhone = onShift.filter((p) => p.phone).length;
  return (
    <div className="space-y-6" data-testid="shop-duties-manage">
      <section aria-labelledby="nag-head" className="rounded-[var(--admin-radius)] border border-[var(--admin-border)] p-4">
        <h3 id="nag-head" className="flex flex-wrap items-center gap-2 text-sm font-bold uppercase tracking-wide">
          📱 Reminder texts
          {nag.enabled ? <Badge tone="green">On</Badge> : <Badge tone="neutral">Off</Badge>}
          {smsReady ? null : <Badge tone="danger">Texting not set up</Badge>}
        </h3>
        <p className="mt-1 text-xs text-[var(--admin-muted)]">
          While any 📱 duty is due or overdue and not checked off, everyone clocked in gets a text listing what is still open, on the schedule below.
          The texts stop by themselves once the list is done. Owner duties are never texted.
        </p>
        {!smsReady ? (
          <p className="mt-2 text-xs text-[var(--admin-danger)]">
            Texting needs the Twilio settings (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and a TWILIO_FROM number) in Vercel. Until then nothing is sent.
          </p>
        ) : null}
        <p className="mt-2 text-xs">
          Clocked in now: {onShift.length === 0 ? "nobody" : onShift.map((p) => `${p.name}${p.phone ? "" : " (no mobile on file)"}`).join(", ")}
          {onShift.length ? ` · ${withPhone} can get texts` : ""}. Mobile numbers are on each employee profile.
        </p>
        <form action={onSaveNag} className="mt-3 grid gap-3 sm:grid-cols-5">
          <label className="flex items-center gap-2 text-sm font-semibold sm:col-span-5">
            <input type="checkbox" name="enabled" defaultChecked={nag.enabled} /> Text on-shift staff until the duties are done
          </label>
          <label className="text-xs">
            Every
            <select name="everyMinutes" defaultValue={String(nag.everyMinutes)} className={FIELD}>
              {NAG_FREQUENCIES.map((m) => (
                <option key={m} value={m}>{m < 60 ? `${m} minutes` : m === 60 ? "hour" : `${m / 60} hours`}</option>
              ))}
            </select>
          </label>
          <label className="text-xs">
            From
            <select name="startHour" defaultValue={String(nag.startHour)} className={FIELD}>
              {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
            </select>
          </label>
          <label className="text-xs">
            Until
            <select name="endHour" defaultValue={String(nag.endHour)} className={FIELD}>
              {Array.from({ length: 24 }, (_, i) => i + 1).map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
            </select>
          </label>
          <label className="flex items-end gap-2 pb-1 text-xs sm:col-span-2">
            <input type="checkbox" name="includeManager" defaultChecked={nag.includeManager} /> Include manager duties
          </label>
          <div className="sm:col-span-5">
            <Button type="submit" variant="save" size="sm">Save text settings</Button>
          </div>
        </form>
        <form action={onTest} className="mt-3">
          <Button type="submit" variant="neutral" size="sm">Send the reminder now</Button>
          <span className="ml-2 text-xs text-[var(--admin-muted)]">Sends right away to whoever is clocked in (if anything is open), ignoring the schedule.</span>
        </form>
      </section>

      <section aria-labelledby="duty-add" className="rounded-[var(--admin-radius)] border border-[var(--admin-border)] p-4">
        <h3 id="duty-add" className="text-sm font-bold uppercase tracking-wide">➕ Add a duty</h3>
        <form action={onSaveDuty} className="mt-3 space-y-3">
          <DutyFields d={null} />
          <Button type="submit" variant="primary" size="sm">Add duty</Button>
        </form>
      </section>

      <section aria-labelledby="duty-list">
        <h3 id="duty-list" className="mb-2 text-sm font-bold uppercase tracking-wide">All duties ({duties.length})</h3>
        {DUTY_CATEGORIES.map((c) => {
          const list = duties.filter((d) => d.category === c);
          if (list.length === 0) return null;
          return (
            <div key={c} className="mb-4">
              <h4 className="mb-1 text-xs font-bold uppercase text-[var(--admin-muted)]">{DUTY_CATEGORY_ICONS[c]} {DUTY_CATEGORY_LABELS[c]}</h4>
              <ul className="space-y-1">
                {list.map((d) => (
                  <li key={d.id}>
                    <details className="rounded-[var(--admin-radius)] border border-[var(--admin-border)] p-2">
                      <summary className="cursor-pointer text-sm">
                        <span className={d.active ? "font-semibold" : "text-[var(--admin-muted)] line-through"}>{d.title}</span>
                        <span className="text-xs text-[var(--admin-muted)]"> · {cadenceLabel(d)} · {ASSIGNEE_LABELS[d.assignee]}{d.nag ? " · 📱" : ""}{d.active ? "" : " · retired"}</span>
                      </summary>
                      <form action={onSaveDuty} className="mt-3 space-y-3">
                        <input type="hidden" name="duty_id" value={d.id} />
                        <DutyFields d={d} />
                        <Button type="submit" variant="save" size="sm">Save</Button>
                      </form>
                    </details>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </section>
    </div>
  );
}
