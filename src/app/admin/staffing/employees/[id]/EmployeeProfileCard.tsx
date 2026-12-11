/**
 * PS2: "Contact & personal details" on the employee file. Field set follows Sage 50's
 * Maintain Employees (General tab) plus emergency contact and voluntary EEO answers.
 */
import { Button, Field, Input, Select } from "@/components/admin/ui";
import {
  EMPLOYEE_TYPE_OPTIONS,
  ETHNICITY_OPTIONS,
  GENDER_OPTIONS,
  profileGaps,
  type ProfileField,
} from "@/lib/staffing/employee-profile-core";
import { updateEmployeeProfileAction } from "./actions";

type Row = Partial<Record<ProfileField, string | null>> & { id: string };

export function EmployeeProfileCard({ employee }: { employee: Row }) {
  const v = (k: ProfileField) => employee[k] ?? "";
  const gaps = profileGaps(employee);
  const text = (k: ProfileField, label: string, extra?: { type?: string; placeholder?: string; help?: string }) => (
    <Field label={label} help={extra?.help}>
      <Input name={k} type={extra?.type ?? "text"} defaultValue={v(k)} placeholder={extra?.placeholder} />
    </Field>
  );
  return (
    <div className="rounded-[var(--admin-radius-lg)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-5">
      <h3 className="text-sm font-semibold text-white">Contact &amp; personal details</h3>
      <p className="mt-1 text-xs text-white/50">
        The same fields Sage 50 keeps on Maintain Employees → General, plus an emergency contact. The home address
        prints on the W-2 and the new-hire report; the birth date feeds the ESD wage file.
      </p>
      {gaps.length > 0 && <p className="mt-2 text-xs text-amber-300">Still missing: {gaps.join(", ")}.</p>}
      <form action={updateEmployeeProfileAction} className="mt-4 space-y-3">
        <input type="hidden" name="employee_id" value={employee.id} />
        {text("preferred_name", "Preferred name", { help: "What they like to be called. Legal name stays on the W-2." })}
        <div className="grid grid-cols-2 gap-3">
          {text("phone_mobile", "Mobile phone", { type: "tel" })}
          {text("phone_home", "Home phone", { type: "tel" })}
        </div>
        {text("personal_email", "Personal e-mail", { type: "email" })}
        {text("home_street", "Street address")}
        {text("home_street2", "Address line 2", { placeholder: "Apt, unit (optional)" })}
        <div className="grid grid-cols-3 gap-3">
          {text("home_city", "City")}
          {text("home_state", "State", { placeholder: "WA" })}
          {text("home_zip", "ZIP")}
        </div>
        <div className="grid grid-cols-2 gap-3">
          {text("date_of_birth", "Birth date", { type: "date" })}
          {text("last_raise_date", "Last raise", { type: "date" })}
        </div>
        <Field label="Employee type" help="Sage's Type field.">
          <Select name="employee_type" defaultValue={v("employee_type")}>
            <option value="">Not set</option>
            {EMPLOYEE_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
        </Field>
        <p className="pt-2 text-xs font-semibold uppercase tracking-wide text-white/60">Emergency contact</p>
        <div className="grid grid-cols-2 gap-3">
          {text("emergency_contact_name", "Name")}
          {text("emergency_contact_relationship", "Relationship")}
          {text("emergency_contact_phone", "Phone", { type: "tel" })}
          {text("emergency_contact_alt_phone", "Other phone", { type: "tel" })}
        </div>
        <p className="pt-2 text-xs font-semibold uppercase tracking-wide text-white/60">Voluntary self-identification</p>
        <p className="text-xs text-white/50">
          Optional and the employee&apos;s choice. Kept for equal-opportunity reporting only, never used for pay or
          scheduling, and left out of the audit log.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Gender">
            <Select name="gender" defaultValue={v("gender")}>
              <option value="">Not asked</option>
              {GENDER_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          </Field>
          <Field label="Race / ethnicity">
            <Select name="ethnicity" defaultValue={v("ethnicity")}>
              <option value="">Not asked</option>
              {ETHNICITY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          </Field>
        </div>
        <Button type="submit" size="sm">Save details</Button>
      </form>
    </div>
  );
}
