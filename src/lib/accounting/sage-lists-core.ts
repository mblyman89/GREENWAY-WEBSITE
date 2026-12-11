/**
 * src/lib/accounting/sage-lists-core.ts  (UX2) — pure.
 *
 * Reads a Sage 50 Employee List or Vendor List export (File → Select Import/Export →
 * Payroll → Employee List / Accounts Payable → Vendor List → Export) and matches each row
 * to the back office by name, so Michael can fill every Sage ID in one click instead of
 * typing them. Headers are found by name (Sage lets you tick fields in any order).
 * Nothing here writes; the server shows a preview and only checked rows are saved.
 */
import { splitCsvLine } from "@/lib/accounting/sage-helper-core";

export type SageListRow = { id: string; name: string; inactive: boolean };
export type ListParse = { ok: boolean; rows: SageListRow[]; warnings: string[] };

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Parse a Sage list export. kind decides which ID/name headers to look for. */
export function parseSageList(kind: "employee" | "vendor", text: string): ListParse {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim() !== "");
  const warnings: string[] = [];
  if (lines.length < 2) return { ok: false, rows: [], warnings: ["The file has no data rows. Tick “Include headings” on the Options tab when exporting."] };
  const head = splitCsvLine(lines[0]).map(norm);
  const find = (...names: string[]) => head.findIndex((h) => names.includes(h));
  const idI = find(`${kind} id`, "id");
  const nameI = find(`${kind} name`, "name");
  const firstI = find("first name", `${kind} first name`);
  const lastI = find("last name", `${kind} last name`);
  const inI = find("inactive");
  if (idI < 0) return { ok: false, rows: [], warnings: [`No “${kind === "employee" ? "Employee" : "Vendor"} ID” column. Tick it on the Fields tab when exporting.`] };
  if (nameI < 0 && (firstI < 0 || lastI < 0)) return { ok: false, rows: [], warnings: [`No name column. Tick “${kind === "employee" ? "Employee" : "Vendor"} Name” on the Fields tab when exporting.`] };
  const seen = new Set<string>();
  const rows: SageListRow[] = [];
  for (const line of lines.slice(1)) {
    const c = splitCsvLine(line);
    const id = (c[idI] ?? "").trim();
    if (!id) continue;
    if (seen.has(id)) { warnings.push(`ID ${id} appears more than once (kept the first).`); continue; }
    seen.add(id);
    const name = nameI >= 0 && (c[nameI] ?? "").trim() ? (c[nameI] ?? "").trim() : `${(c[firstI] ?? "").trim()} ${(c[lastI] ?? "").trim()}`.trim();
    const inactive = inI >= 0 && /^(true|yes|1|y)$/i.test((c[inI] ?? "").trim());
    rows.push({ id, name: name || id, inactive });
  }
  if (rows.length === 0) warnings.push("No rows with an ID were found.");
  return { ok: rows.length > 0, rows, warnings };
}

const VENDOR_NOISE = new Set(["inc", "llc", "co", "company", "corp", "corporation", "the", "ltd", "pllc", "lp"]);

/** Turn a name into a sorted token key. Handles "Last, First" and drops middle initials. */
export function nameKey(name: string, kind: "employee" | "vendor"): string {
  let n = name.trim();
  if (kind === "employee" && n.includes(",")) { const [last, rest] = n.split(",", 2); n = `${rest} ${last}`; }
  const toks = n.toLowerCase().replace(/['\u2019]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(Boolean)
    .filter((t) => (kind === "employee" ? t.length > 1 : !VENDOR_NOISE.has(t)));
  return [...new Set(toks)].sort().join(" ");
}

export type Existing = { id: string; name: string; sageId: string | null };
export type Proposal = {
  sage: SageListRow;
  matchId: string | null;
  matchName: string | null;
  /** already = that record already has this Sage ID · match = name matched · conflict = matched but holds a different ID · new = no match */
  status: "already" | "match" | "conflict" | "new";
  current: string | null;
};

/** Match Sage rows to back-office records. Each back-office record is used at most once. */
export function matchSageList(kind: "employee" | "vendor", rows: SageListRow[], existing: Existing[]): Proposal[] {
  const byId = new Map(existing.filter((e) => e.sageId).map((e) => [e.sageId!.toUpperCase(), e]));
  const byKey = new Map<string, Existing[]>();
  for (const e of existing) { const k = nameKey(e.name, kind); if (k) byKey.set(k, [...(byKey.get(k) ?? []), e]); }
  const used = new Set<string>();
  const out: Proposal[] = [];
  for (const r of rows) {
    const hit = byId.get(r.id.toUpperCase());
    if (hit) { used.add(hit.id); out.push({ sage: r, matchId: hit.id, matchName: hit.name, status: "already", current: hit.sageId }); continue; }
    out.push({ sage: r, matchId: null, matchName: null, status: "new", current: null });
  }
  for (const p of out) {
    if (p.status !== "new") continue;
    const cands = (byKey.get(nameKey(p.sage.name, kind)) ?? []).filter((e) => !used.has(e.id));
    if (cands.length !== 1) continue; // none, or ambiguous: leave for a human
    const e = cands[0];
    used.add(e.id);
    p.matchId = e.id; p.matchName = e.name; p.current = e.sageId;
    p.status = e.sageId ? "conflict" : "match";
  }
  return out;
}

/** One-line findings for the upload list and the assistant. */
export function analyzeSageList(kind: "employee" | "vendor", text: string): string[] {
  const p = parseSageList(kind, text);
  const label = kind === "employee" ? "Employee list" : "Vendor list";
  if (!p.ok) return p.warnings.map((w) => `CHECK ${label}: ${w}`);
  const inactive = p.rows.filter((r) => r.inactive).length;
  const long = p.rows.filter((r) => r.id.length > 20).length;
  return [
    `OK ${label}: ${p.rows.length} rows (${inactive} inactive). Open tab 3 · Setup to match them and fill in the Sage IDs.`,
    ...(long ? [`CHECK ${long} ID(s) are longer than Sage's 20-character limit.`] : []),
    ...p.warnings.slice(0, 5).map((w) => `CHECK ${w}`),
  ];
}

export function __runSageListsCoreTests(): number {
  let n = 0;
  const eq = (a: unknown, b: unknown, m: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`); n++; };
  const emp = parseSageList("employee", "Employee ID,Employee Name,Inactive\nJDOE,\"Doe, Jane Q\",FALSE\nBSMITH,Bob Smith,TRUE\nJDOE,dup,FALSE\n");
  eq(emp.rows.length, 2, "emp rows");
  eq(emp.rows[1].inactive, true, "inactive");
  eq(emp.warnings.length, 1, "dup warned");
  eq(parseSageList("employee", "Employee Name\nX\n").ok, false, "no id col");
  eq(parseSageList("employee", "Employee ID,First Name,Last Name\nA1,Ann,Lee\n").rows[0].name, "Ann Lee", "first/last");
  eq(nameKey("Doe, Jane Q", "employee"), nameKey("Jane Doe", "employee"), "last-first + initial");
  eq(nameKey("The Two Heads, LLC", "vendor"), nameKey("two heads", "vendor"), "vendor noise");
  const ex: Existing[] = [{ id: "e1", name: "Jane Doe", sageId: null }, { id: "e2", name: "Bob Smith", sageId: "BOBBY" }, { id: "e3", name: "Cy Twin", sageId: null }, { id: "e4", name: "Cy Twin", sageId: null }];
  const m = matchSageList("employee", [...emp.rows, { id: "CY", name: "Cy Twin", inactive: false }, { id: "BOBBY", name: "Robert", inactive: false }], ex);
  eq(m.map((x) => x.status), ["match", "new", "new", "already"], "statuses (id wins, twins ambiguous)");
  eq(matchSageList("employee", [{ id: "BS2", name: "Bob Smith", inactive: false }], ex)[0].status, "conflict", "conflict");
  eq(m[0].matchId, "e1", "matched id");
  const v = parseSageList("vendor", "Vendor ID,Vendor Name\n03-LOWES,Lowe's\n");
  eq(matchSageList("vendor", v.rows, [{ id: "v1", name: "Lowes", sageId: null }])[0].status, "match", "vendor apostrophe");
  eq(analyzeSageList("vendor", "x\n")[0].startsWith("CHECK"), true, "bad file checks");
  eq(analyzeSageList("employee", "Employee ID,Employee Name\nA,B C\n")[0].startsWith("OK"), true, "good file ok");
  return n;
}
