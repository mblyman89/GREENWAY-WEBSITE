/**
 * src/lib/accounting/sage-sample-core.ts  (A4 — Sage sample-export check)
 *
 * PURE. The owner exports his EXISTING Sage 50 transactions (File > Select
 * Import/Export > Export) and uploads them as "sample_*" report kinds. This
 * compares each sample against the exact header our builders emit, so we know
 * before importing that column names/order, date format, reference lengths,
 * signs and IDs line up with what his Sage company already contains.
 *
 * Sage imports map columns BY POSITION per the import template, so the
 * order check matters: our columns must appear in the same relative order as
 * his template (extra columns in his export are fine if unchecked on import).
 */
import { splitCsvLine, parseNumericCell } from "@/lib/accounting/sage-helper-core";
import {
  RECEIPTS_HEADER,
  PURCHASES_HEADER,
  PAYMENTS_HEADER,
  GJ_IMPORT_HEADER,
  VENDOR_LIST_HEADER,
} from "@/lib/accounting/sage-exports-core";
import { TIME_HEADER } from "@/lib/accounting/sage-bridge-core";

export type SampleKind =
  | "sample_receipts"
  | "sample_purchases"
  | "sample_payments"
  | "sample_gj"
  | "sample_vendors"
  | "sample_time";

export const SAMPLE_SPECS: Record<
  SampleKind,
  { label: string; header: string; ref: string | null; amount: string | null; ids: string[]; date: string | null }
> = {
  sample_receipts: {
    label: "Receive Money (Cash Receipts)",
    header: RECEIPTS_HEADER,
    ref: "Reference",
    amount: "Amount",
    ids: ["Customer ID", "Payment Method", "Cash Account", "G/L Account", "Sales Tax ID"],
    date: "Date",
  },
  sample_purchases: {
    label: "Purchases / Bills",
    header: PURCHASES_HEADER,
    ref: "Invoice/CM #",
    amount: "Amount",
    ids: ["Vendor ID", "Accounts Payable Account", "G/L Account"],
    date: "Date",
  },
  sample_payments: {
    label: "Payments (Write Checks)",
    header: PAYMENTS_HEADER,
    ref: "Check Number",
    amount: "Amount",
    ids: ["Vendor ID", "Cash Account", "G/L Account", "Payment Method"],
    date: "Date",
  },
  sample_gj: {
    label: "General Journal",
    header: GJ_IMPORT_HEADER,
    ref: "Reference",
    amount: "Amount",
    ids: ["G/L Account"],
    date: "Date",
  },
  sample_vendors: { label: "Vendor List", header: VENDOR_LIST_HEADER, ref: null, amount: null, ids: ["Vendor ID"], date: null },
  sample_time: {
    label: "Time Tickets",
    header: TIME_HEADER,
    ref: null,
    amount: null,
    ids: ["Employee/Vendor", "Activity Item ID", "Billing Type", "Billing Status"],
    date: "Ticket Date",
  },
};

export function isSampleKind(k: string): k is SampleKind {
  return Object.prototype.hasOwnProperty.call(SAMPLE_SPECS, k);
}

const norm = (s: string) => s.trim().replace(/^"|"$/g, "").toLowerCase().replace(/\s+/g, " ");

/** Detect a date cell format: "M/D/YY", "MM/DD/YYYY", etc. */
export function dateShape(v: string): string {
  const m = v.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if (!m) return "other";
  const mm = m[1].length === 2 && m[1].startsWith("0") ? "MM" : "M";
  const dd = m[2].length === 2 && m[2].startsWith("0") ? "DD" : "D";
  return `${mm}/${dd}/${m[3].length === 4 ? "YYYY" : "YY"}`;
}

/**
 * Compare a Sage sample export with our builder's header. Returns finding lines
 * ("OK …" / "CHECK …" / "INFO …") shown in the hub and fed to the advisor.
 */
export function analyzeSageSample(kind: SampleKind, text: string): string[] {
  const spec = SAMPLE_SPECS[kind];
  const out: string[] = [];
  const lines = text.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [`CHECK ${spec.label}: the file is empty.`];
  const theirs = splitCsvLine(lines[0]).map(norm);
  // SH1: Sage's Expense Tickets export (Charge Item ID) is often picked by mistake for Purchases.
  if (kind === "sample_purchases" && theirs.includes("charge item id") && !theirs.includes("accounts payable account"))
    return [`CHECK This is Sage's Expense Tickets export, not Purchases. Delete it and upload the Purchases Journal export (PURCHASE.CSV) as \u201cSage sample export \u2014 Purchases\u201d.`];
  const ours = spec.header.split(",");
  const rows = lines.slice(1).map((l) => splitCsvLine(l));
  const col = (name: string) => theirs.indexOf(norm(name));

  // 1) every column we emit exists in their export
  const missing = ours.filter((h) => col(h) < 0);
  if (missing.length === 0) out.push(`OK ${spec.label}: all ${ours.length} columns we send exist in your Sage export.`);
  else
    out.push(
      `CHECK ${spec.label}: your export is missing ${missing.length} column(s) we send: ${missing.join(", ")}. In Sage's import template, check (Show) these fields.`,
    );

  // 2) relative order (Sage maps by position)
  const positions = ours.map(col).filter((i) => i >= 0);
  const inOrder = positions.every((p, i) => i === 0 || p > positions[i - 1]);
  out.push(
    inOrder
      ? `OK column order matches your template's order.`
      : `CHECK column order differs from your template. In Sage's import template, arrange the fields in this order: ${ours.join(" → ")}.`,
  );
  if (theirs.length > ours.length)
    out.push(`INFO your export has ${theirs.length - ours.length} extra column(s); uncheck them in the IMPORT template so positions line up with our file.`);

  if (lines.length < 2) {
    // SH1: no entries (e.g. no journal entries or time tickets yet) still proves the template.
    out.push(`INFO ${spec.label}: no entries in this export${kind === "sample_gj" || kind === "sample_time" ? " (fine if you have not used it yet)" : " \u2014 export a date range that has entries"}; the header row alone confirms your Sage fields.`);
    return out;
  }
  // 3) date format
  if (spec.date && col(spec.date) >= 0) {
    const shapes = new Map<string, number>();
    for (const r of rows) {
      const v = (r[col(spec.date)] ?? "").trim();
      if (v) shapes.set(dateShape(v), (shapes.get(dateShape(v)) ?? 0) + 1);
    }
    const top = [...shapes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (top)
      out.push(
        top === "M/D/YY" || top === "MM/DD/YY"
          ? `OK dates look like ${top}; we send M/D/YY (Sage's ##/##/## format).`
          : `INFO Sage exported dates as ${top}; we send M/D/YY, which Sage's import accepts.`,
      );
  }

  // 4) reference length
  if (spec.ref && col(spec.ref) >= 0) {
    let max = 0;
    for (const r of rows) max = Math.max(max, (r[col(spec.ref)] ?? "").trim().length);
    out.push(`INFO longest ${spec.ref} in your data: ${max} characters (we keep ours ≤ 20, Sage's limit).`);
  }

  // 5) signs + balance
  if (spec.amount && col(spec.amount) >= 0) {
    let neg = 0;
    let pos = 0;
    const byRef = new Map<string, number>();
    for (const r of rows) {
      const n = parseNumericCell(r[col(spec.amount)] ?? "");
      if (n == null || n === 0) continue;
      if (n < 0) neg += 1;
      else pos += 1;
      if (kind === "sample_gj" && spec.ref) {
        const k = `${r[col("Date")] ?? ""}|${r[col(spec.ref)] ?? ""}`;
        byRef.set(k, Math.round(((byRef.get(k) ?? 0) + n) * 100) / 100);
      }
    }
    out.push(`INFO amounts: ${pos} positive, ${neg} negative line(s).`);
    if (kind === "sample_receipts" && pos > neg)
      out.push(`CHECK most receipt lines are positive in your export; we send credit distributions as NEGATIVE amounts (Sage's import convention). Tell the advisor if your real imports used positive.`);
    if (kind === "sample_gj") {
      const unbalanced = [...byRef.values()].filter((v) => Math.abs(v) > 0.009).length;
      out.push(
        unbalanced === 0
          ? `OK every journal entry nets to 0.00 (debits positive, credits negative) — same convention we send.`
          : `INFO ${unbalanced} entr(ies) don't net to zero by Date+Reference (normal if references repeat on a day).`,
      );
    }
  }

  // 6) IDs in use (compare with Mappings)
  for (const id of spec.ids) {
    const c = col(id);
    if (c < 0) continue;
    const seen = new Map<string, number>();
    for (const r of rows) {
      const v = (r[c] ?? "").trim();
      if (v) seen.set(v, (seen.get(v) ?? 0) + 1);
    }
    if (seen.size === 0) continue;
    const top = [...seen.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([v]) => v);
    out.push(`INFO ${id} values you use (${seen.size} distinct): ${top.join(", ")}${seen.size > 8 ? ", …" : ""}.`);
  }
  out.push(`INFO ${rows.length} data row(s) checked.`);
  return out;
}

export function __runSageSampleCoreTests(): number {
  let n = 0;
  const ok = (c: boolean, m: string) => {
    if (!c) throw new Error(`sage-sample-core: ${m}`);
    n += 1;
  };
  ok(dateShape("3/5/25") === "M/D/YY", "date M/D/YY");
  ok(dateShape("03/05/2025") === "MM/DD/YYYY", "date MM/DD/YYYY");
  ok(isSampleKind("sample_gj") && !isSampleKind("gl_export"), "kind guard");
  const gj = `${GJ_IMPORT_HEADER}\n3/5/25,GJ1,2,10200,Cash,100.00,,\n3/5/25,GJ1,2,40000,Sales,-100.00,,\n`;
  const a = analyzeSageSample("sample_gj", gj);
  ok(a[0].startsWith("OK") && a[1].startsWith("OK"), "gj header + order ok");
  ok(a.some((l) => l.includes("nets to 0.00")), "gj balanced");
  ok(a.some((l) => l.includes("10200") && l.includes("40000")), "gj ids listed");
  const swapped = `Reference,Date,Number of Distributions,G/L Account,Description,Amount\nX,3/5/25,1,10200,a,1\n`;
  const b = analyzeSageSample("sample_gj", swapped);
  ok(b[0].startsWith("CHECK") && b[0].includes("Recur Number"), "missing columns reported");
  ok(b[1].startsWith("CHECK"), "order mismatch reported");
  const rc = `${RECEIPTS_HEADER}\nC1,R1,03/05/2025,Cash,10200,,1,0,x,40000,0,1,50.00\n`;
  const c = analyzeSageSample("sample_receipts", rc);
  ok(c.some((l) => l.includes("MM/DD/YYYY")), "receipt date shape info");
  ok(c.some((l) => l.startsWith("CHECK most receipt lines are positive")), "receipt sign check");
  ok(analyzeSageSample("sample_vendors", VENDOR_LIST_HEADER).some((l) => l.includes("no entries")), "no rows");
  // SH1: the owner's real Sage exports (header only) now match our headers.
  const realPay = "Vendor ID,Vendor Name,Check Name,Check Number,Date,Memo,Cash Account,Total Paid on Invoice(s),Discount Account,Prepayment,Detailed Payments,Number of Distributions,Invoice Paid,Discount Amount,Description,G/L Account,Amount,Payment Method";
  ok(analyzeSageSample("sample_payments", realPay)[0].startsWith("OK"), "real payments header matches");
  const realPur = "Vendor ID,Vendor Name,Invoice/CM #,Date,Date Due,Accounts Payable Account,Number of Distributions,Quantity,Description,G/L Account,Unit Price,Amount";
  ok(analyzeSageSample("sample_purchases", realPur)[0].startsWith("OK"), "real purchases header matches");
  const realTime = "Employee/Vendor,Recorded by ID,Ticket Number,Ticket Date,Has been used in Sales/Invoicing,Invoice Number Used,Activity Item ID,Customer/Job/Adm,Completed for ID,Pay Level,Has been used in Payroll,Manual/Timed Option,Start Time,End Time,Break,Duration,Internal Memo,Billing Type,Billing Rate,Billing Status";
  const t = analyzeSageSample("sample_time", realTime);
  ok(t[0].startsWith("OK") && t[1].startsWith("OK") && t.some((l) => l.includes("fine if you have not used it")), "empty time export still checks header");
  ok(analyzeSageSample("sample_purchases", "Employee/Vendor,Ticket Number,Charge Item ID,Billing Amount")[0].includes("Expense Tickets"), "expense tickets misfile");
  return n;
}
