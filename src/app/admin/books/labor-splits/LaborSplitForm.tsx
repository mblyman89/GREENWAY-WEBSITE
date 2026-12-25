"use client";

import { startTransition, useActionState } from "react";

import { Button, Field, Input, Select, Textarea } from "@/components/admin/ui";
import { saveLaborSplitAction, type SaveSplitState } from "./actions";

const START: SaveSplitState = { problems: [] };

export function LaborSplitForm({
  people,
  roles,
  employeeId,
  defaultDate,
}: {
  readonly people: readonly { readonly id: string; readonly fullName: string }[];
  readonly roles: readonly { readonly code: string; readonly label: string }[];
  readonly employeeId: string;
  readonly defaultDate: string;
}) {
  const [state, action, pending] = useActionState(saveLaborSplitAction, START);
  return (
    // React clears a form after its action runs. onSubmit keeps what was typed.
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="space-y-5"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Person" htmlFor="employee_id">
          <Select id="employee_id" name="employee_id" defaultValue={employeeId}>
            <option value="">Pick a person</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.fullName}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Starts on" htmlFor="effective_from" help="Applies to every payday on or after this date.">
          <Input id="effective_from" type="date" name="effective_from" defaultValue={defaultDate} />
        </Field>
      </div>

      <div className="space-y-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="grid gap-3 sm:grid-cols-[1fr_9rem]">
            <Select name="role" aria-label={`Kind of work ${i + 1}`} defaultValue="">
              <option value="">{i === 0 ? "Kind of work" : "Another kind of work (optional)"}</option>
              {roles.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.label}
                </option>
              ))}
            </Select>
            <Input name="percent" inputMode="decimal" placeholder="Percent" aria-label={`Percent ${i + 1}`} />
          </div>
        ))}
        <p className="text-xs text-[var(--admin-text-faint)]">The percents have to add up to 100.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Paper or file that shows it" htmlFor="document_ref" help="Example: Time study, December 2026">
          <Input id="document_ref" name="document_ref" />
        </Field>
        <Field label="Days of time records behind it" htmlFor="days_of_records" help="Needed only for receiving time. At least 30.">
          <Input id="days_of_records" name="days_of_records" inputMode="numeric" />
        </Field>
      </div>
      <Field label="How the percents were worked out" htmlFor="basis_note">
        <Textarea id="basis_note" name="basis_note" />
      </Field>

      <fieldset className="space-y-2 text-sm text-[var(--admin-text)]">
        <legend className="mb-1 text-xs text-[var(--admin-text-faint)]">
          Only for receiving time. Tick what is true. You may have to prove it to the IRS.
        </legend>
        {[
          ["contemporaneous", "The time was written down as the work happened"],
          ["task_level_detail", "Receiving was recorded as its own task, with its own start and stop"],
          ["tied_to_manifests", "Each block of receiving time is tied to the delivery it was for"],
        ].map(([name, label]) => (
          <label key={name} className="flex items-center gap-2">
            <input type="checkbox" name={name} /> {label}
          </label>
        ))}
      </fieldset>

      {state.problems.length > 0 ? (
        <ul role="alert" className="list-disc space-y-1 pl-5 text-sm text-[var(--admin-danger)]">
          {state.problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      ) : null}
      <Button type="submit" variant="save" disabled={pending}>
        {pending ? "Saving" : "Save split"}
      </Button>
    </form>
  );
}
