/**
 * scripts/audit-bible/findings.cjs  (audit bible, slice S12)
 *
 * OWNER, verbatim: "Anchor and PIN code and logic and such for easy finding later. Write up this audit bible in a
 * way that is best suited for you to read and understand and use when fixing and hardening after the audit is finished."
 *
 * docs/audit/bible/findings.json is the ONE place a finding is edited. This script
 *   1. checks every anchor: `path#symbol` means the file exists and still contains that text;
 *      `db:name` means the name appears in supabase/migrations;
 *   2. writes the fix cards into each chapter between <!-- FINDINGS:START --> and <!-- FINDINGS:END -->;
 *   3. writes the short entries into docs/audit/FINDINGS.md, per severity, between generated markers.
 *
 *   node scripts/audit-bible/findings.cjs          write
 *   node scripts/audit-bible/findings.cjs --check  check only (exit 1 if an anchor is gone or a file is out of date)
 *
 * To close a finding: set "status" to "FIXED (PR #n, <sha>)" in findings.json and run this again.
 */
const fs = require("fs"), path = require("path"), cp = require("child_process");
const root = path.resolve(__dirname, "../..");
const B = path.join(root, "docs/audit/bible");
const check = process.argv.includes("--check");
const all = JSON.parse(fs.readFileSync(path.join(B, "findings.json"), "utf8"));
const SEV = {
  CRITICAL: ["🔴", "## 🔴"], MODERATE: ["🟠", "## 🟠"], LOW: ["🟡", "## 🟡"],
  HARDENING: ["🔵", "## 🔵"], ENHANCEMENT: ["🟢", "## 🟢"],
};
const bad = [];
const seen = new Set();
const migrations = cp.execSync("cat supabase/migrations/*.sql", { cwd: root, maxBuffer: 1 << 28 }).toString();
for (const f of all) {
  if (seen.has(f.id)) bad.push(`${f.id}: used twice`);
  seen.add(f.id);
  if (!SEV[f.severity]) bad.push(`${f.id}: unknown severity ${f.severity}`);
  for (const a of f.anchors) {
    if (a.startsWith("db:")) {
      if (!migrations.includes(a.slice(3))) bad.push(`${f.id}: ${a} is not in any migration`);
      continue;
    }
    const [p, sym] = a.split("#");
    const full = path.join(root, p);
    if (!fs.existsSync(full)) bad.push(`${f.id}: ${p} does not exist`);
    else if (sym && !fs.readFileSync(full, "utf8").includes(sym)) bad.push(`${f.id}: ${p} no longer contains "${sym}"`);
  }
}

const lineOf = (a) => {
  if (a.startsWith("db:")) return "`" + a.slice(3) + "` (database)";
  const [p, sym] = a.split("#");
  if (!sym || !fs.existsSync(path.join(root, p))) return "`" + p + "`";
  const L = fs.readFileSync(path.join(root, p), "utf8").split("\n");
  const def = new RegExp(`(function|const|type|class|interface)\\s+${sym.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`);
  let i = L.findIndex((l) => def.test(l));
  if (i < 0) i = L.findIndex((l) => l.includes(sym));
  return "`" + p + ":" + (i + 1) + "` · `" + sym + "`";
};
const list = (xs) => xs.map((x) => `- ${x}`).join("\n");
const card = (f) => [
  `### ${SEV[f.severity][0]} ${f.id}: ${f.title}`, "",
  `**Status:** ${f.status}`, "",
  "**Anchors**", "", list(f.anchors.map(lineOf)), "",
  `**What happens.** ${f.what}`, "",
  `**Why it matters.** ${f.why}`, "",
  `**Proof.** ${f.proof}`, "",
  ...(f.touches ? [`**What a fix touches.** ${f.touches}`, ""] : []),
  "**Fix**", "", f.fix.map((x, i) => `${i + 1}. ${x}`).join("\n"), "",
  ...(f.tests && f.tests.length ? ["**Tests that must fail before the fix**", "", list(f.tests), ""] : []),
  ...(f.owner ? [`**Owner does.** ${f.owner}`, ""] : []),
].join("\n");
const entry = (f) => [
  `### ${f.id} — ${f.title}`,
  `- **Where:** ${f.anchors.map(lineOf).join("; ") || "live data"}. Fix card: \`bible/${f.chapter}\`.`,
  `- **What:** ${f.what}`,
  `- **Why it matters:** ${f.why}`,
  `- **Recommendation:** ${f.fix.join(" ")}`,
  `- **Status:** ${f.status}`, "",
].join("\n");

const write = (file, text) => {
  const old = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  if (old === text) return;
  if (check) bad.push(`${path.relative(root, file)} is out of date; run node scripts/audit-bible/findings.cjs`);
  else fs.writeFileSync(file, text);
};
const S = "<!-- FINDINGS:START (generated from findings.json by scripts/audit-bible/findings.cjs) -->", E = "<!-- FINDINGS:END -->";
const order = Object.keys(SEV);
const sorted = [...all].sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity) || a.id.localeCompare(b.id));
for (const ch of new Set(all.map((f) => f.chapter))) {
  const file = path.join(B, ch);
  const t = fs.readFileSync(file, "utf8");
  const i = t.indexOf(S), j = t.indexOf(E);
  if (i < 0 || j < 0) { bad.push(`${ch}: markers missing`); continue; }
  write(file, t.slice(0, i) + S + "\n\n" + sorted.filter((f) => f.chapter === ch).map(card).join("\n---\n\n") + "\n" + t.slice(j));
}

// FINDINGS.md: one generated block at the bottom of each severity section.
{
  const file = path.join(root, "docs/audit/FINDINGS.md");
  let t = fs.readFileSync(file, "utf8");
  t = t.replace(/\n<!-- AUDIT-2026-12:START [\s\S]*?<!-- AUDIT-2026-12:END -->\n/g, "");
  for (const sev of order) {
    const fs2 = sorted.filter((f) => f.severity === sev);
    if (!fs2.length) continue;
    const at = t.indexOf(SEV[sev][1]);
    if (at < 0) { bad.push(`FINDINGS.md: no section ${sev}`); continue; }
    const next = t.indexOf("\n---\n\n## ", at);
    const pos = next < 0 ? t.length : next;
    t = t.slice(0, pos) + `\n<!-- AUDIT-2026-12:START ${sev}, generated: edit bible/findings.json -->\n\n` + fs2.map(entry).join("\n") + "<!-- AUDIT-2026-12:END -->\n" + t.slice(pos);
  }
  write(file, t);
}

// 00 index table
{
  const file = path.join(B, "00-START-HERE.md");
  const t = fs.readFileSync(file, "utf8");
  const i = t.indexOf(S), j = t.indexOf(E);
  const rows = sorted.map((f) => `| ${SEV[f.severity][0]} | ${f.id} | ${f.title} | [${f.chapter.slice(0, 2)}](${f.chapter}) | ${f.status} |`);
  if (i < 0 || j < 0) bad.push("00-START-HERE.md: markers missing");
  else write(file, t.slice(0, i) + S + "\n\n| | No. | Finding | Chapter | Status |\n|---|---|---|---|---|\n" + rows.join("\n") + "\n\n" + t.slice(j));
}
const n = Object.fromEntries(order.map((s) => [s, all.filter((f) => f.severity === s).length]));
console.log(`${all.length} findings`, n);
if (bad.length) { console.error(bad.join("\n")); process.exit(1); }
