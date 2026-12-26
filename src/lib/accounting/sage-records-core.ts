/**
 * src/lib/accounting/sage-records-core.ts  (0404, bible 15 I-02), pure.
 *
 * Turns any Sage report the owner uploaded into rows for `sage_records`, and
 * checks the rows against the report's own total. Every line is kept, including
 * Sage's subtotal lines (marked), so what is stored can be laid beside the file.
 */
import { parseCentsCell } from "@/lib/accounting/sage-helper-core";
import { mdyToIso } from "@/lib/accounting/sage-history-core";

export type SageRecord = {
  line_no: number;
  is_total: boolean;
  record_date: string | null;
  account_id: string | null;
  party_id: string | null;
  party_name: string | null;
  reference: string | null;
  description: string | null;
  amount_cents: number | null;
  raw: Record<string, string>;
};
/** ok null = this report prints no total to compare with. */
export type SageTie = { ok: boolean | null; note: string };

/** RFC 4180: a quoted cell may hold commas, doubled quotes and line breaks. */
export function csvRows(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  const s = text.replace(/^\uFEFF/, "");
  const endRow = () => { row.push(cell); cell = ""; if (row.some((c) => c.trim())) out.push(row); row = []; };
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (q) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') { cell += '"'; i += 1; }
      else q = false;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") endRow();
    else if (c !== "\r") cell += c;
  }
  endRow();
  return out;
}

const SECRET = /social security|\bssn\b|\bss no\b|\bss #|routing|bank account|account number for direct|direct deposit account/i;
const SSN_VALUE = /\b\d{3}-\d{2}-\d{4}\b/g;
const norm = (h: string) => h.toLowerCase().replace(/\s+/g, " ").trim();
const cellCents = (v: string | undefined): number | null => {
  const c = parseCentsCell(v ?? "");
  return c === null ? null : Number(c);
};
const $ = (c: number) => `${c < 0 ? "-" : ""}$${(Math.abs(c) / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;

export function recordsFromUpload(kind: string, text: string): { rows: SageRecord[]; tie: SageTie } {
  const table = csvRows(text);
  const head = table[0] ?? [];
  const seen = new Map<string, number>();
  const keys = head.map((h, i) => {
    const base = h.replace(/\s+/g, " ").trim() || `Column ${i + 1}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base} (${n})`;
  });
  const h = head.map(norm);
  const at = (...names: string[]) => names.map((n) => h.indexOf(n)).find((i) => i >= 0) ?? -1;
  const iAcct = at("g/l account", "account id", "account number");
  const iParty = at("vendor id", "customer id", "employee id");
  const iName = at("vendor name", "customer name", "vendor", "employee");
  const iFirst = at("employee first name");
  const iLast = at("employee last name");
  const iRef = at("invoice/cm #", "check number", "reference");
  const iDate = at("date", "ticket date");
  const iDesc = at("description", "account description");
  const iAmt = at("amount", "amount due", "current bal", "ending balance", "tax liability");
  const statement = kind.startsWith("fs_");

  const rows = table.slice(1).map((r, n): SageRecord => {
    const get = (i: number) => (i >= 0 ? (r[i] ?? "").trim().replace(SSN_VALUE, "(removed)") || null : null);
    const raw: Record<string, string> = {};
    r.forEach((v, i) => {
      const t = v.trim().replace(SSN_VALUE, "(removed)");
      const key = keys[i] ?? `Column ${i + 1}`;
      if (t && !SECRET.test(key)) raw[key] = t;
    });
    const labels = r.map((c) => c.trim()).filter((c) => c && cellCents(c) === null).slice(0, 2);
    const is_total =
      labels.some((l) => (statement ? /^total\b/i : /^(report |grand )?totals?:?$/i).test(l)) ||
      (kind === "aged_payables" && get(iRef) === null);
    const amount = statement
      ? r.slice(1).map((c) => cellCents(c)).find((c) => c !== null) ?? null
      : iAmt >= 0 ? cellCents(r[iAmt]) : null;
    return {
      line_no: n + 1,
      is_total,
      record_date: mdyToIso(get(iDate) ?? "") || null,
      account_id: get(iAcct),
      party_id: get(iParty),
      party_name: iFirst >= 0 ? [get(iFirst), get(iLast)].filter(Boolean).join(" ") || null : get(iName),
      reference: get(iRef),
      description: statement ? (r[0] ?? "").trim() || null : get(iDesc),
      amount_cents: amount,
      raw,
    };
  });
  return { rows, tie: tieOut(kind, rows) };
}

function tieOut(kind: string, rows: readonly SageRecord[]): SageTie {
  if (rows.length === 0) return { ok: false, note: "The file has headings but no lines. Export it from Sage again with a date range that has entries." };
  const lines = rows.filter((r) => !r.is_total);
  const sum = (rs: readonly SageRecord[]) => rs.reduce((s, r) => s + (r.amount_cents ?? 0), 0);
  if (kind === "trial_balance" || kind === "gl_export" || kind === "aged_payables") {
    const last = rows[rows.length - 1];
    if (!last.is_total || last.amount_cents === null) return { ok: null, note: `${lines.length} lines. The report has no total line to compare with.` };
    const got = sum(lines);
    const same = got === last.amount_cents;
    const off = kind !== "aged_payables" && last.amount_cents !== 0
      ? ` Sage's own total is ${$(last.amount_cents)}, not $0.00, so the Sage books are out of balance by that much.` : "";
    return { ok: same, note: (same ? `${lines.length} lines add up to the report's own total, ${$(got)}.` : `The lines add up to ${$(got)} and the report says ${$(last.amount_cents)}.`) + off };
  }
  if (kind === "sample_purchases") {
    const bills = new Map<string, { ap: number; amt: number }>();
    for (const r of lines) {
      const k = JSON.stringify([r.party_id, r.reference, r.record_date, r.raw["Transaction Number"] ?? ""]);
      const b = bills.get(k) ?? { ap: cellCents(r.raw["Accounts Payable Amount"]) ?? 0, amt: 0 };
      b.amt += r.amount_cents ?? 0;
      bills.set(k, b);
    }
    const off = [...bills.values()].filter((b) => b.amt + b.ap !== 0).length;
    return { ok: off === 0, note: off === 0 ? `${bills.size} bills, ${$(sum(lines))}. Every bill's lines add up to what the bill says is owed.` : `${off} of ${bills.size} bills have lines that do not add up to the bill.` };
  }
  return { ok: null, note: `${lines.length} lines. This report prints no total to compare with.` };
}

export function __runSageRecordsCoreTests(): number {
  let n = 0;
  const ok = (c: boolean, m: string) => { if (!c) throw new Error(`sage-records-core: ${m}`); n += 1; };
  ok(JSON.stringify(csvRows('a,b\r\n"x, ""y""\nz",2\r\n\r\n')) === JSON.stringify([["a", "b"], ['x, "y"\nz', "2"]]), "quoted commas, quotes and line breaks");
  const tb = recordsFromUpload("trial_balance", 'Account ID,Account Description,Last FYE Bal,Current Bal\n1-A,CASH,0.00,"1,000.00"\n2-A,AP,0.00,"-1,000.00"\n,Total:,0.00,0.00');
  ok(tb.tie.ok === true && tb.rows.length === 3 && tb.rows[2].is_total && tb.rows[0].amount_cents === 100000, "a trial balance ties");
  const off = recordsFromUpload("trial_balance", 'Account ID,Account Description,Current Bal\n1-A,CASH,(75.00)\n,Total:,(75.00)');
  ok(off.tie.ok === true && /out of balance/.test(off.tie.note), "Sage's own imbalance is said out loud");
  ok(recordsFromUpload("trial_balance", "Account ID,Account Description,Current Bal\n1-A,CASH,5.00\n,Total:,6.00").tie.ok === false, "a missing line is caught");
  const ap = recordsFromUpload("aged_payables", "Vendor ID,Vendor,Invoice/CM #,Amount Due\n01-V,V,7,10.00\n01-V,V,,10.00\nReport Total,,,10.00");
  ok(ap.tie.ok === true && ap.rows.filter((r) => r.is_total).length === 2, "vendor subtotals are not counted twice");
  const pu = "Vendor ID,Vendor Name,Invoice/CM #,Date,Accounts Payable Amount,G/L Account,Amount,Transaction Number\n01-V,V,7,1/2/26,-15.00,2-A,10.00,3\n01-V,V,7,1/2/26,-15.00,2-B,5.00,3";
  const p = recordsFromUpload("sample_purchases", pu);
  ok(p.tie.ok === true && p.rows[0].record_date === "2026-01-02" && p.rows[1].account_id === "2-B", "a bill's lines add up");
  ok(recordsFromUpload("sample_purchases", pu.replace("5.00,3", "4.00,3")).tie.ok === false, "a bill that does not add up is caught");
  const e = recordsFromUpload("employee_list", "Employee ID,Employee First Name,Employee Last Name,Employee Social Security #,Note\nE1,Ann,Lee,123-45-6789,was 123-45-6789 once");
  ok(!JSON.stringify(e.rows).includes("6789") && e.rows[0].party_name === "Ann Lee", "no Social Security number survives");
  const fs = recordsFromUpload("fs_balance_sheet", "ASSETS,,\nCash,100.00,\nTotal Assets,,100.00");
  ok(fs.rows[0].amount_cents === 10000 && fs.rows[1].is_total && fs.rows[1].amount_cents === 10000 && fs.tie.ok === null, "statements keep their first figure");
  ok(recordsFromUpload("sample_gj", "Date,Reference").tie.ok === false, "an empty export is not a success");
  return n;
}
