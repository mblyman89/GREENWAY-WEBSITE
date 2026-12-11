/**
 * src/lib/accounting/sage-profile-core.ts  (SP1) — pure.
 *
 * Reads the FULL Sage Employee List / Vendor List exports (every field Michael ticked) and plans:
 *   - employee profile fills: back-office blanks filled from Sage (address, phones, e-mail, birth date,
 *     gender, emergency contact). Never overwrites a value; never touches SSN, W-4 or pay.
 *   - discrepancies a human must settle (W-4 steps, hourly rate, hire date, SSN last four, active status).
 *   - what Sage itself is missing (so both sides end up complete and in sync).
 *   - vendor details (address, phone, e-mail, web) for the quick add of 03- and above vendors.
 *   - PDF form text -> label,amount rows, and cross-checks between payroll forms.
 */
import { splitCsvLine, parseCentsCell } from "@/lib/accounting/sage-helper-core";
import { normalizePhone, type ProfileField } from "@/lib/staffing/employee-profile-core";
import { nameKey } from "@/lib/accounting/sage-lists-core";

const normH = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function table(text: string): { head: string[]; rows: string[][] } {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim() !== "");
  return { head: splitCsvLine(lines[0] ?? "").map(normH), rows: lines.slice(1).map(splitCsvLine) };
}

/** m/d/yy or m/d/yyyy -> ISO. Two-digit years: birth dates roll back a century when they would be in the future. */
export function sageDate(v: string, today: string, past = false): string {
  const m = (v ?? "").trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if (!m) return "";
  let y = Number(m[3].length === 2 ? `20${m[3]}` : m[3]);
  const iso = (yy: number) => `${yy}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  if (m[3].length === 2 && past && iso(y) > today) y -= 100;
  const out = iso(y);
  const d = new Date(`${out}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== out ? "" : out;
}

const dollarsToCents = (v: string): number => {
  const c = parseCentsCell((v ?? "").trim());
  return c === null ? 0 : Number(c);
};

/** Sage 50 filing-status codes proven against this company's W-4s (16 and 4). Others need a human. */
export const SAGE_FILING: Record<string, string> = { "16": "single_or_married_filing_separately", "4": "married_filing_jointly" };
const GENDER: Record<string, string> = { "1": "male", "2": "female" };

export type SageW4 = { code: string; filing: string | null; legacy: boolean; allowances: number; multipleJobs: boolean; step3: number; step4a: number; step4b: number; step4c: number };
export type SageEmpProfile = {
  id: string; name: string; inactive: boolean;
  fields: Partial<Record<ProfileField, string>>;
  hireDate: string; terminated: string; ssnLast4: string; rate1Cents: number; w4: SageW4;
};

/** Sage's real export has "Employee" as a TRUE/FALSE flag (the name lives in First/Middle/Last). */
const empName = (full: string, emp: string, parts: string[]) => {
  if (full) return full;
  if (emp && !/^(true|false|yes|no|0|1)$/i.test(emp)) return emp;
  return parts.filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
};
export function parseEmployeeProfiles(text: string, today: string): SageEmpProfile[] {
  const { head, rows } = table(text);
  const c = (n: string) => head.indexOf(normH(n));
  const get = (r: string[], n: string) => { const i = c(n); return i < 0 ? "" : (r[i] ?? "").trim(); };
  if (c("Employee ID") < 0) return [];
  const out: SageEmpProfile[] = [];
  for (const r of rows) {
    const id = get(r, "Employee ID");
    if (!id) continue;
    const f: Partial<Record<ProfileField, string>> = {};
    const put = (k: ProfileField, v: string) => { if (v) f[k] = v; };
    put("home_street", get(r, "Address-Line One"));
    put("home_street2", get(r, "Address-Line Two"));
    put("home_city", get(r, "City"));
    const st = get(r, "State").toUpperCase();
    if (/^[A-Z]{2}$/.test(st)) f.home_state = st;
    const zip = get(r, "Zip");
    if (/^\d{5}(-\d{4})?$/.test(zip)) f.home_zip = zip;
    const ph = (v: string) => { const n = normalizePhone(v); return n.replace(/\D/g, "").length >= 7 ? n : ""; };
    put("phone_home", ph(get(r, "Home Phone")));
    put("phone_mobile", ph(get(r, "Mobile Phone")));
    const em = get(r, "Employee E-mail").toLowerCase();
    if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) f.personal_email = em;
    const dob = sageDate(get(r, "Employee Birth Date"), today, true);
    if (dob && dob <= today) f.date_of_birth = dob;
    if (GENDER[get(r, "Gender")]) f.gender = GENDER[get(r, "Gender")];
    put("emergency_contact_name", get(r, "Emergency Contact Name"));
    put("emergency_contact_relationship", get(r, "Emergency Contact Relationship"));
    if (f.emergency_contact_name) put("emergency_contact_phone", ph(get(r, "Emergency Contact Phone 1")));
    const code = get(r, "Federal Filing Status");
    const ssn = get(r, "Employee Social Security #").replace(/\D/g, "");
    out.push({
      id, name: empName(get(r, "Employee Name"), get(r, "Employee"), [get(r, "Employee First Name"), get(r, "Employee Middle Initial"), get(r, "Employee Last Name")]) || id,
      inactive: /^(true|yes|1)$/i.test(get(r, "Inactive")),
      fields: f,
      hireDate: sageDate(get(r, "Date Hired"), today),
      terminated: sageDate(get(r, "Date Terminated"), today),
      ssnLast4: ssn.length === 9 ? ssn.slice(5) : "",
      rate1Cents: dollarsToCents(get(r, "Pay Info-Rate/Amount 1")),
      w4: {
        code, filing: SAGE_FILING[code] ?? null, legacy: /^true$/i.test(get(r, "Uses W4 Prior to 2020")),
        allowances: Number(get(r, "Federal Allowances")) || 0, multipleJobs: /^true$/i.test(get(r, "Multiple Jobs")),
        step3: dollarsToCents(get(r, "Fed Dependent Amount")), step4a: dollarsToCents(get(r, "Fed Other Income Amount")),
        step4b: dollarsToCents(get(r, "Fed Deduction Amount")), step4c: dollarsToCents(get(r, "Additional Fed Withholdings")),
      },
    });
  }
  return out;
}

export type BoW4 = { filing: string; multipleJobs: boolean; step3: number; step4a: number; step4b: number; step4c: number; legacy: number | null };
export type BoEmployee = {
  id: string; name: string; active: boolean; sageId: string | null;
  profile: Partial<Record<ProfileField, string | null>>;
  hireDate: string | null; ssnLast4: string | null; w4: BoW4 | null; rateCents: number | null;
};
export type EmpSyncRow = {
  sageId: string; sageName: string; sageInactive: boolean;
  boId: string | null; boName: string | null; boActive: boolean;
  fills: { field: ProfileField; value: string }[];
  diffs: string[];
  sageMissing: string[];
};

const LABEL: Partial<Record<ProfileField, string>> = {
  home_street: "street", home_street2: "street line 2", home_city: "city", home_state: "state", home_zip: "ZIP", phone_home: "home phone",
  phone_mobile: "mobile phone", personal_email: "e-mail", date_of_birth: "birth date", gender: "gender", emergency_contact_name: "emergency contact",
  emergency_contact_relationship: "emergency relationship", emergency_contact_phone: "emergency phone",
};
export const fieldLabel = (f: ProfileField) => LABEL[f] ?? f.replace(/_/g, " ");
const $ = (c: number) => `$${(c / 100).toFixed(2)}`;
const SAGE_NEEDS: ProfileField[] = ["home_street", "home_city", "home_zip", "phone_mobile", "personal_email", "date_of_birth", "emergency_contact_name", "emergency_contact_phone"];

/** Match Sage employees to the back office (Sage ID first, then name) and plan fills, diffs and Sage gaps. */
export function planEmployeeSync(sage: SageEmpProfile[], bo: BoEmployee[]): { rows: EmpSyncRow[]; notInSage: string[] } {
  const used = new Set<string>();
  const byId = new Map(bo.filter((b) => b.sageId).map((b) => [b.sageId!.toUpperCase(), b]));
  const pick = (s: SageEmpProfile): BoEmployee | null => {
    const hit = byId.get(s.id.toUpperCase());
    if (hit && !used.has(hit.id)) return hit;
    const k = nameKey(s.name, "employee");
    const c = bo.filter((b) => !used.has(b.id) && !b.sageId && nameKey(b.name, "employee") === k);
    return c.length === 1 ? c[0] : null;
  };
  const rows: EmpSyncRow[] = [];
  for (const s of sage) {
    const b = pick(s);
    if (b) used.add(b.id);
    if (!b) {
      if (!s.inactive) rows.push({ sageId: s.id, sageName: s.name, sageInactive: false, boId: null, boName: null, boActive: false, fills: [], diffs: ["Active in Sage but not found in the back office. If they left, mark them Inactive in Sage (Maintain → Employees → Inactive) with the termination date; if they work here, add them in Payroll setup."], sageMissing: [] });
      continue;
    }
    const row: EmpSyncRow = { sageId: s.id, sageName: s.name, sageInactive: s.inactive, boId: b.id, boName: b.name, boActive: b.active, fills: [], diffs: [], sageMissing: [] };
    if (s.inactive && !b.active) { rows.push(row); continue; } // both closed: nothing to do
    for (const [k, v] of Object.entries(s.fields) as [ProfileField, string][]) {
      const cur = (b.profile[k] ?? "").toString().trim();
      if (!cur) row.fills.push({ field: k, value: v });
      else if (cur.toLowerCase().replace(/\W/g, "") !== v.toLowerCase().replace(/\W/g, "")) row.diffs.push(`${fieldLabel(k)}: back office “${cur}”, Sage “${v}”. Correct whichever is wrong.`);
    }
    for (const k of SAGE_NEEDS) {
      if (s.fields[k]) continue;
      row.sageMissing.push((b.profile[k] ?? "").toString().trim() ? `${fieldLabel(k)} (back office has it)` : fieldLabel(k));
    }
    if (s.inactive && b.active) row.diffs.push("Inactive in Sage but active here. Re-activate them in Sage before their hours are sent.");
    if (!s.inactive && !b.active) row.diffs.push(`Active in Sage but inactive here. In Sage, tick Inactive${s.terminated ? "" : " and enter the Date Terminated"}.`);
    if (s.hireDate && b.hireDate && s.hireDate !== b.hireDate) row.diffs.push(`Hire date: back office ${b.hireDate}, Sage ${s.hireDate}.`);
    if (s.ssnLast4 && b.ssnLast4 && s.ssnLast4 !== b.ssnLast4) row.diffs.push(`SSN last four differ (back office …${b.ssnLast4}, Sage …${s.ssnLast4}). Check against the signed W-4 / I-9 — the W-2 must match Social Security's records.`);
    if (s.rate1Cents && b.rateCents !== null && s.rate1Cents !== b.rateCents) row.diffs.push(`Hourly rate: back office ${$(b.rateCents)}, Sage ${$(s.rate1Cents)} (Pay Info rate 1). Update whichever is out of date before the next pay run.`);
    if (!b.w4) row.diffs.push("No W-4 on file in the back office. Enter it in Payroll setup from the signed form.");
    else {
      const w = s.w4;
      if (w.legacy) row.diffs.push(`Sage still uses a pre-2020 W-4 (${w.allowances} allowance${w.allowances === 1 ? "" : "s"}). If the back office W-4 is the newer form, untick “Uses W4 Prior to 2020” in Sage and enter its steps.`);
      else if (!w.filing) row.diffs.push(`Filing status: Sage code ${w.code || "blank"} can’t be read safely; open Sage → Maintain → Employees → Withholding Info and confirm it says ${b.w4.filing.replace(/_/g, " ")}.`);
      else if (w.filing !== b.w4.filing) row.diffs.push(`Filing status: back office ${b.w4.filing.replace(/_/g, " ")}, Sage ${w.filing.replace(/_/g, " ")}.`);
      if (!w.legacy) {
        if (w.multipleJobs !== b.w4.multipleJobs) row.diffs.push(`W-4 step 2 (multiple jobs): back office ${b.w4.multipleJobs ? "yes" : "no"}, Sage ${w.multipleJobs ? "yes" : "no"}.`);
        const steps: [string, number, number][] = [["step 3 dependents", b.w4.step3, w.step3], ["step 4a other income", b.w4.step4a, w.step4a], ["step 4b deductions", b.w4.step4b, w.step4b], ["step 4c extra withholding", b.w4.step4c, w.step4c]];
        for (const [n, x, y] of steps) if (x !== y) row.diffs.push(`W-4 ${n}: back office ${$(x)}, Sage ${$(y)}.`);
      }
    }
    rows.push(row);
  }
  const notInSage = bo.filter((b) => b.active && !used.has(b.id)).map((b) => b.name);
  return { rows, notInSage };
}

// ---------------------------------------------------------------------------
// Vendors
// ---------------------------------------------------------------------------
export type VendorDetail = { name: string; contact: string; address1: string; address2: string; city: string; state: string; zip: string; phone: string; email: string; website: string; expense: string; type: string };

export function vendorDetailsFromList(text: string): Map<string, VendorDetail> {
  const { head, rows } = table(text);
  const c = (n: string) => head.indexOf(normH(n));
  const out = new Map<string, VendorDetail>();
  if (c("Vendor ID") < 0) return out;
  const g = (r: string[], n: string) => { const i = c(n); return i < 0 ? "" : (r[i] ?? "").trim(); };
  for (const r of rows) {
    const id = g(r, "Vendor ID");
    if (!id || out.has(id)) continue;
    const email = g(r, "Vendor E-mail").toLowerCase();
    const st = g(r, "State").toUpperCase();
    const phone = normalizePhone(g(r, "Telephone 1"));
    out.set(id, {
      name: g(r, "Vendor Name"), contact: g(r, "Contact"), address1: g(r, "Address-Line One"), address2: g(r, "Address-Line Two"), city: g(r, "City"),
      state: /^[A-Z]{2}$/.test(st) ? st : "", zip: g(r, "Zip"), phone: phone.replace(/\D/g, "").length >= 7 ? phone : "",
      email: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? email : "", website: g(r, "Vendor Web Site"), expense: g(r, "Expense Account"), type: g(r, "Vend Type"),
    });
  }
  return out;
}

/** Sage vendor groups at 03- or above (03 business, 04 COGS, 06 tax, 07 property, 08 personal/bank…). */
export const isGroup3Plus = (id: string): boolean => { const m = id.match(/^(\d{2})-/); return !!m && Number(m[1]) >= 3; };

/** Vendor columns to fill on create / blank-fill on link. Only non-empty Sage values. */
export function vendorPatch(d: VendorDetail | undefined, current: Record<string, string | null> = {}): Record<string, string> {
  if (!d) return {};
  const want: Record<string, string> = { phone: d.phone, email: d.email, website: d.website, billing_address1: d.address1, billing_address2: d.address2, billing_city: d.city, billing_state: d.state, billing_zip: d.zip };
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(want)) if (v && v.length <= 200 && !(current[k] ?? "").toString().trim()) out[k] = v;
  return out;
}

// ---------------------------------------------------------------------------
// Forms (PDF) and cross-checks
// ---------------------------------------------------------------------------
/** Turn PDF text lines into "label","amount" CSV rows so the statement/form readers can use them. */
export function pdfTextToCsv(text: string): string {
  const out: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+/g, " ").trim();
    const nums = [...line.matchAll(/\(?-?\$?\d{1,3}(?:,\d{3})*\.\d{2}\)?/g)];
    if (!nums.length) continue;
    const last = nums[nums.length - 1];
    const label = line.slice(0, last.index).replace(/[.\s$]+$/, "").replace(/"/g, "'").trim();
    if (/[a-z]/i.test(label)) out.push(`"${label}","${last[0].replace(/[$]/g, "")}"`);
  }
  return out.join("\n");
}

export type FormSummary = { kind: string; file: string; analysis: string[] };
const amt = (analysis: string[], re: RegExp): number | null => {
  for (const a of analysis) { const m = a.match(re); if (m) return Number(m[1].replace(/[$,]/g, "")); }
  return null;
};

/** Compare gross wages and federal withholding across the payroll register, 941 and W-2/W-3 uploads. */
export function formCrossCheck(forms: FormSummary[]): string[] {
  const out: string[] = [];
  const got = forms.map((f) => ({ ...f, gross: amt(f.analysis, /Gross wages (-?\$?[\d,]+\.\d{2})/), fed: amt(f.analysis, /Federal income tax withheld (-?\$?[\d,]+\.\d{2})/) })).filter((f) => f.gross !== null || f.fed !== null);
  if (got.length < 2) return got.length ? [`${got[0].file}: totals read. Upload the matching 941s / W-3 so they can be compared.`] : [];
  const cmp = (key: "gross" | "fed", label: string) => {
    const xs = got.filter((g) => g[key] !== null);
    if (xs.length < 2) return;
    const base = xs[0];
    for (const x of xs.slice(1)) {
      const d = Math.abs(Math.abs(x[key]!) - Math.abs(base[key]!));
      if (d > 1) out.push(`${label} differ: ${base.file} $${Math.abs(base[key]!).toFixed(2)} vs ${x.file} $${Math.abs(x[key]!).toFixed(2)} (gap $${d.toFixed(2)}). Make sure both cover the same period; if they do, a paycheck was edited or voided after filing — find it in the Payroll Register and file a correction (941-X / W-2c).`);
      else out.push(`OK ${label} agree: ${base.file} and ${x.file}.`);
    }
  };
  cmp("gross", "Gross wages");
  cmp("fed", "Federal withholding");
  return out;
}

// ---------------------------------------------------------------------------
export function __runSageProfileCoreTests(): number {
  let n = 0;
  const ok = (c: boolean, m: string) => { if (!c) throw new Error(`sage-profile-core: ${m}`); n++; };
  const today = "2026-12-11";
  ok(sageDate("10/13/93", today, true) === "1993-10-13", "two-digit birth year rolls back");
  ok(sageDate("1/13/26", today) === "2026-01-13", "two-digit hire year");
  ok(sageDate("2/30/26", today) === "", "bad date refused");
  const head = "Employee ID,Employee,Inactive,Address-Line One,City,State,Zip,Home Phone,Mobile Phone,Employee E-mail,Employee Birth Date,Gender,Federal Filing Status,Federal Allowances,Uses W4 Prior to 2020,Multiple Jobs,Fed Dependent Amount,Fed Other Income Amount,Fed Deduction Amount,Additional Fed Withholdings,Date Hired,Employee Social Security #,Pay Info-Rate/Amount 1,Emergency Contact Name,Emergency Contact Phone 1";
  const csv = [head,
    "BAILEY BENOIT,BAILEY BENOIT,FALSE,1 Main St,Shelton,wa,98584,3605551212,,B@X.COM,10/13/93,2,4,0,FALSE,FALSE,\"4,000.00\",0.00,0.00,0.00,11/8/19,123-45-6789,22.00,,",
    "GONE GUY,GONE GUY,FALSE,,,,,,,,,1,2,0,FALSE,FALSE,0,0,0,0,1/1/20,,17.00,,",
    "OLD ONE,OLD ONE,TRUE,,,,,,,,,1,16,0,FALSE,FALSE,0,0,0,0,1/1/20,,17.00,,",
  ].join("\n");
  const sp = parseEmployeeProfiles(csv, today);
  ok(sp.length === 3 && sp[0].fields.home_state === "WA" && sp[0].fields.phone_home === "360-555-1212", "parse + normalize");
  ok(sp[0].fields.personal_email === "b@x.com" && sp[0].fields.gender === "female" && sp[0].fields.date_of_birth === "1993-10-13", "email/gender/dob");
  ok(sp[0].w4.filing === "married_filing_jointly" && sp[0].w4.step3 === 400000 && sp[0].ssnLast4 === "6789" && sp[0].rate1Cents === 2200, "w4 + ssn + rate");
  ok(sp[1].w4.filing === null, "unproven filing code stays unknown");
  const bo: BoEmployee[] = [
    { id: "b1", name: "Bailey Benoit", active: true, sageId: null, profile: { home_city: "Olympia" }, hireDate: "2019-11-08", ssnLast4: "6789", rateCents: 1875, w4: { filing: "married_filing_jointly", multipleJobs: false, step3: 0, step4a: 0, step4b: 0, step4c: 0, legacy: null } },
    { id: "b2", name: "New Hire", active: true, sageId: null, profile: {}, hireDate: null, ssnLast4: null, rateCents: null, w4: null },
    { id: "b3", name: "Old One", active: false, sageId: null, profile: {}, hireDate: null, ssnLast4: null, rateCents: null, w4: null },
  ];
  const plan = planEmployeeSync(sp, bo);
  const b = plan.rows.find((r) => r.boId === "b1")!;
  ok(b.fills.some((f) => f.field === "home_street") && !b.fills.some((f) => f.field === "home_city"), "fills blanks only");
  ok(b.diffs.some((d) => /city/.test(d)) && b.diffs.some((d) => /Hourly rate/.test(d)) && b.diffs.some((d) => /step 3/.test(d)), "diffs city/rate/step3");
  ok(!b.diffs.some((d) => /Filing status/.test(d)) && !b.diffs.some((d) => /SSN/.test(d)), "matching values not flagged");
  ok(b.sageMissing.includes("emergency contact") && !b.sageMissing.includes("e-mail"), "sage gaps");
  ok(plan.rows.some((r) => r.sageId === "GONE GUY" && !r.boId && /Inactive in Sage/.test(r.diffs[0])), "sage-only active flagged");
  ok(plan.notInSage.includes("New Hire") && !plan.notInSage.includes("Old One"), "back-office-only active listed");
  ok(plan.rows.find((r) => r.sageId === "OLD ONE")!.fills.length === 0, "both inactive → nothing");
  const vd = vendorDetailsFromList("Vendor ID,Vendor Name,Address-Line One,City,State,Zip,Telephone 1,Vendor E-mail\n03-ACE,ACE HARDWARE,1 Elm,Shelton,WA,98584,(360) 555-0100,a@ace.com\n01-X,X,,,,,,");
  ok(vd.get("03-ACE")!.phone === "360-555-0100" && vd.size === 2, "vendor details");
  ok(isGroup3Plus("03-ACE") && isGroup3Plus("08-SOUND") && !isGroup3Plus("02-GLASS") && !isGroup3Plus("01-X") && !isGroup3Plus("ACE"), "03+ groups");
  const p = vendorPatch(vd.get("03-ACE"), { phone: "111" });
  ok(!("phone" in p) && p.billing_city === "Shelton" && p.email === "a@ace.com", "vendor patch fills blanks");
  const pdf = pdfTextToCsv("2 Wages, tips, and other compensation . . . 12,345.67\n3 Federal income tax withheld 1,000.00\nPage 1");
  ok(pdf.split("\n").length === 2 && /"12,345.67"$/.test(pdf.split("\n")[0]), "pdf text to csv");
  const x = formCrossCheck([
    { kind: "form_payroll_register", file: "REG", analysis: ["INFO Gross wages $12,345.67.", "INFO Federal income tax withheld $1,000.00."] },
    { kind: "form_941", file: "941", analysis: ["INFO Gross wages $12,000.00.", "INFO Federal income tax withheld $1,000.00."] },
  ]);
  ok(x.some((l) => /Gross wages differ/.test(l)) && x.some((l) => /OK Federal withholding agree/.test(l)), "form cross-check");
  const real = parseEmployeeProfiles("Employee ID,Employee First Name,Employee Middle Initial,Employee Last Name,Employee,Inactive\nLUKE A MEIER,LUKE,A,MEIER,TRUE,FALSE\n", today);
  ok(real[0]?.name === "LUKE A MEIER" && real[0]?.inactive === false, "real export: Employee is a flag, name from first/middle/last");
  return n;
}
