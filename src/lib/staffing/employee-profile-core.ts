/**
 * src/lib/staffing/employee-profile-core.ts   (PS2) — pure.
 *
 * The employee contact / personal fields, following Sage 50's Maintain Employees
 * (General tab: address, phones, e-mail, birth date, type, hire/last raise) plus the
 * HR fields Sage leaves to custom fields (emergency contact, voluntary EEO gender /
 * ethnicity). Validation mirrors the CHECKs in 0208 and 0380 so a bad value is
 * refused with a sentence, not a database error.
 */

export const GENDER_OPTIONS = [
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
  { value: "nonbinary", label: "Non-binary" },
  { value: "undisclosed", label: "Prefers not to say" },
] as const;

/** EEO-1 race/ethnicity categories. */
export const ETHNICITY_OPTIONS = [
  { value: "hispanic_latino", label: "Hispanic or Latino" },
  { value: "white", label: "White" },
  { value: "black", label: "Black or African American" },
  { value: "asian", label: "Asian" },
  { value: "native_hawaiian_pacific", label: "Native Hawaiian or Other Pacific Islander" },
  { value: "american_indian_alaska", label: "American Indian or Alaska Native" },
  { value: "two_or_more", label: "Two or more races" },
  { value: "undisclosed", label: "Prefers not to say" },
] as const;

/** Sage Maintain Employees "Type". */
export const EMPLOYEE_TYPE_OPTIONS = [
  { value: "full_time", label: "Full time" },
  { value: "part_time", label: "Part time" },
  { value: "seasonal", label: "Seasonal" },
  { value: "temporary", label: "Temporary" },
  { value: "other", label: "Other" },
] as const;

export const PROFILE_TEXT_FIELDS = [
  "preferred_name", "home_street", "home_street2", "home_city", "home_state", "home_zip",
  "phone_mobile", "phone_home", "personal_email", "emergency_contact_name",
  "emergency_contact_relationship", "emergency_contact_phone", "emergency_contact_alt_phone",
] as const;
export const PROFILE_CHOICE_FIELDS = ["gender", "ethnicity", "employee_type"] as const;
export const PROFILE_DATE_FIELDS = ["date_of_birth", "last_raise_date"] as const;
export const PROFILE_FIELDS = [...PROFILE_TEXT_FIELDS, ...PROFILE_CHOICE_FIELDS, ...PROFILE_DATE_FIELDS] as const;
export type ProfileField = (typeof PROFILE_FIELDS)[number];
export type ProfilePatch = Record<ProfileField, string | null>;

const CHOICES: Record<(typeof PROFILE_CHOICE_FIELDS)[number], ReadonlySet<string>> = {
  gender: new Set(GENDER_OPTIONS.map((o) => o.value)),
  ethnicity: new Set(ETHNICITY_OPTIONS.map((o) => o.value)),
  employee_type: new Set(EMPLOYEE_TYPE_OPTIONS.map((o) => o.value)),
};

/** "3605550100" / "(360) 555-0100" → "360-555-0100". Other shapes kept as typed (international). */
export function normalizePhone(s: string): string {
  const d = s.replace(/\D/g, "");
  const ten = d.length === 11 && d.startsWith("1") ? d.slice(1) : d;
  return ten.length === 10 ? `${ten.slice(0, 3)}-${ten.slice(3, 6)}-${ten.slice(6)}` : s.trim();
}

function validDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Build the update from raw form text. Blank → null (clears). Any bad field refuses the whole save. */
export function buildProfilePatch(get: (k: ProfileField) => string, today: string): { ok: true; patch: ProfilePatch } | { ok: false; errors: string[] } {
  const patch = {} as ProfilePatch;
  const errors: string[] = [];
  for (const f of PROFILE_TEXT_FIELDS) {
    let v = get(f).trim().replace(/\s+/g, " ");
    if (v === "") { patch[f] = null; continue; }
    if (v.length > 200) { errors.push(`${f.replace(/_/g, " ")} is too long.`); continue; }
    if (f === "home_state") v = v.toUpperCase();
    if (f === "home_state" && !/^[A-Z]{2}$/.test(v)) errors.push("State must be the two-letter code, like WA.");
    if (f === "home_zip" && !/^\d{5}(-\d{4})?$/.test(v)) errors.push("ZIP must be 5 digits, or ZIP+4 like 98501-1234.");
    if (f === "personal_email") { v = v.toLowerCase(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) errors.push("That e-mail address does not look right."); }
    if (f.includes("phone")) { v = normalizePhone(v); if (v.replace(/\D/g, "").length < 7) errors.push(`${f.replace(/_/g, " ")} needs at least 7 digits.`); }
    patch[f] = v;
  }
  for (const f of PROFILE_CHOICE_FIELDS) {
    const v = get(f).trim();
    if (v === "") patch[f] = null;
    else if (CHOICES[f].has(v)) patch[f] = v;
    else errors.push(`Unknown ${f.replace(/_/g, " ")}.`);
  }
  for (const f of PROFILE_DATE_FIELDS) {
    const v = get(f).trim();
    if (v === "") { patch[f] = null; continue; }
    if (!validDate(v)) { errors.push(`${f === "date_of_birth" ? "Birth date" : "Last raise date"} must be a calendar date.`); continue; }
    if (v > today) { errors.push(`${f === "date_of_birth" ? "Birth date" : "Last raise date"} cannot be in the future.`); continue; }
    patch[f] = v;
  }
  if (patch.emergency_contact_phone && !patch.emergency_contact_name) errors.push("Add the emergency contact's name with their phone.");
  return errors.length ? { ok: false, errors } : { ok: true, patch };
}

/** What is still missing for payroll / HR, in plain words (for a checklist line). */
export function profileGaps(row: Partial<Record<ProfileField, string | null>>): string[] {
  const gaps: string[] = [];
  if (!row.home_street || !row.home_city || !row.home_state || !row.home_zip) gaps.push("home address (W-2 and the new-hire report)");
  if (!row.date_of_birth) gaps.push("birth date (ESD wage file)");
  if (!row.phone_mobile && !row.phone_home) gaps.push("a phone number");
  if (!row.emergency_contact_name || !row.emergency_contact_phone) gaps.push("an emergency contact");
  return gaps;
}

export function __runEmployeeProfileCoreTests(): number {
  let n = 0;
  const ok = (c: unknown, m: string) => { if (!c) throw new Error(`employee-profile-core: ${m}`); n++; };
  const base: Partial<Record<ProfileField, string>> = {
    home_street: "1 Main St", home_city: "Olympia", home_state: "wa", home_zip: "98501",
    phone_mobile: "(360) 555-0100", personal_email: "A@B.CO", gender: "female", ethnicity: "asian",
    employee_type: "part_time", date_of_birth: "1990-02-28", emergency_contact_name: "Pat", emergency_contact_phone: "13605550199",
  };
  const g = (o: Partial<Record<ProfileField, string>>) => (k: ProfileField) => o[k] ?? "";
  const r = buildProfilePatch(g(base), "2026-01-01");
  ok(r.ok, "valid profile accepted");
  if (r.ok) {
    ok(r.patch.home_state === "WA", "state upper-cased");
    ok(r.patch.phone_mobile === "360-555-0100", "phone normalised");
    ok(r.patch.emergency_contact_phone === "360-555-0199", "leading 1 dropped");
    ok(r.patch.personal_email === "a@b.co", "email lower-cased");
    ok(r.patch.home_street2 === null, "blank clears to null");
  }
  ok(!buildProfilePatch(g({ ...base, home_zip: "9850" }), "2026-01-01").ok, "bad zip refused");
  ok(!buildProfilePatch(g({ ...base, gender: "x" }), "2026-01-01").ok, "unknown gender refused");
  ok(!buildProfilePatch(g({ ...base, date_of_birth: "1990-02-30" }), "2026-01-01").ok, "impossible date refused");
  ok(!buildProfilePatch(g({ ...base, date_of_birth: "2027-01-01" }), "2026-01-01").ok, "future birth date refused");
  ok(!buildProfilePatch(g({ ...base, emergency_contact_name: "" }), "2026-01-01").ok, "emergency phone needs a name");
  ok(!buildProfilePatch(g({ ...base, personal_email: "nope" }), "2026-01-01").ok, "bad email refused");
  ok(profileGaps({}).length === 4, "all gaps listed");
  ok(profileGaps({ home_street: "a", home_city: "b", home_state: "WA", home_zip: "98501", date_of_birth: "1990-01-01", phone_home: "1", emergency_contact_name: "x", emergency_contact_phone: "y" }).length === 0, "no gaps");
  ok(normalizePhone("+44 20 7946 0958") === "+44 20 7946 0958", "international kept");
  return n;
}
