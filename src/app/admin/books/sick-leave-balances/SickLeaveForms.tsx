"use client";

import { startTransition, useActionState, useState, type FormEvent } from "react";

import { Button, Field, Input, Select } from "@/components/admin/ui";
import type { PolicyRow } from "@/lib/payroll/pay-run-sick-core";
import { addSickEntryAction, saveSickPolicyAction, type SickFormState } from "./actions";

const START: SickFormState = { problems: [] };

/** React clears a form after its action runs. This keeps what was typed. */
const send = (action: (data: FormData) => void) => (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const data = new FormData(e.currentTarget);
  startTransition(() => action(data));
};

function Problems({ list }: { readonly list: readonly string[] }) {
  if (list.length === 0) return null;
  return (
    <ul role="alert" className="list-disc space-y-1 pl-5 text-sm text-[var(--admin-danger)]">
      {list.map((p) => (
        <li key={p}>{p}</li>
      ))}
    </ul>
  );
}

export function SickPolicyForm({ policy }: { readonly policy: PolicyRow | null }) {
  const [state, action, pending] = useActionState(saveSickPolicyAction, START);
  const rate = policy?.accrual_hundredth_minutes_per_hour ?? 150;
  return (
    <form onSubmit={send(action)} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Hours of work that earn 1 hour" htmlFor="per" help="The law: 40 or fewer.">
          <Input id="per" name="per" inputMode="numeric" defaultValue={String(Math.floor(6000 / rate))} />
        </Field>
        <Field label="Hours that carry into next year" htmlFor="carryover" help="The law: 40 or more.">
          <Input id="carryover" name="carryover" inputMode="numeric" defaultValue={String((policy?.carryover_cap_minutes ?? 2400) / 60)} />
        </Field>
        <Field label="Days before a new hire can use it" htmlFor="wait" help="The law: 90 or fewer. They still earn from day one.">
          <Input id="wait" name="wait" inputMode="numeric" defaultValue={String(policy?.usable_after_days ?? 90)} />
        </Field>
        <Field label="Smallest amount they can take" htmlFor="increment" help="The law: 1 hour or less.">
          <Select id="increment" name="increment" defaultValue={String(policy?.usage_increment_minutes ?? 15)}>
            <option value="15">15 minutes</option>
            <option value="30">30 minutes</option>
            <option value="60">1 hour</option>
          </Select>
        </Field>
        <Field label="Do you ask for a note?" htmlFor="note" help="Yes also needs a written policy handed to staff.">
          <Select id="note" name="note" defaultValue={policy?.verification_required ? String(policy.verification_after_days ?? 4) : "no"}>
            <option value="no">No</option>
            <option value="4">Yes, from the 4th day off in a row</option>
            <option value="5">Yes, from the 5th day off in a row</option>
            <option value="7">Yes, from the 7th day off in a row</option>
          </Select>
        </Field>
      </div>
      <Problems list={state.problems} />
      <Button type="submit" variant="save" disabled={pending}>
        {pending ? "Saving" : "Save rules"}
      </Button>
    </form>
  );
}

export function SickEntryForm({
  people,
  openingAsOf,
}: {
  readonly people: readonly { readonly id: string; readonly fullName: string }[];
  readonly openingAsOf: string | null;
}) {
  const [state, action, pending] = useActionState(addSickEntryAction, START);
  const [kind, setKind] = useState("carry_in");
  const HELP: Record<string, string> = {
    carry_in: openingAsOf
      ? `The hours left in Sage at the end of ${openingAsOf}. One per person.`
      : "Set up the 2027 pay calendar first.",
    award: "Extra hours on top of what they earned.",
    correction: "Use a minus sign to take hours away, like -2.",
  };
  return (
    <form onSubmit={send(action)} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Person" htmlFor="employee_id">
          <Select id="employee_id" name="employee_id" defaultValue="">
            <option value="">Pick a person</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.fullName}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="What this is" htmlFor="kind">
          <Select id="kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="carry_in">Opening balance from Sage</option>
            <option value="award">Extra hours you are giving</option>
            <option value="correction">Correction</option>
          </Select>
        </Field>
        <Field label="Hours" htmlFor="hours" help={HELP[kind]}>
          <Input id="hours" name="hours" inputMode={kind === "correction" ? "text" : "decimal"} />
        </Field>
        {kind === "carry_in" ? null : (
          <Field label="Reason" htmlFor="reason">
            <Input id="reason" name="reason" />
          </Field>
        )}
      </div>
      <Problems list={state.problems} />
      <Button type="submit" variant="save" disabled={pending}>
        {pending ? "Saving" : "Save hours"}
      </Button>
    </form>
  );
}
