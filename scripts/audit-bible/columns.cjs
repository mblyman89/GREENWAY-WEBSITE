/**
 * scripts/audit-bible/columns.cjs
 *
 * Audit bible, slice S6/S11. Checks every table and column NAME the code sends
 * to the database against the real schema, because supabase-js reports a wrong
 * column only at run time (that is how GW-067 stayed hidden).
 *
 * Usage: node scripts/audit-bible/columns.cjs schema.tsv > columns-report.tsv
 *   schema.tsv = "table<TAB>column" lines from information_schema.columns.
 *
 * Follows one builder chain at a time: .from("t").select("a,b").eq("c",x).
 * A select or column built at run time is listed as DYNAMIC, never as fine.
 */
const fs = require("fs");
const path = require("path");
const ts = require("typescript");
const schema = new Map();
for (const l of fs.readFileSync(process.argv[2], "utf8").split("\n")) {
  const [t, c] = l.split("\t");
  if (t && c) (schema.get(t) ?? schema.set(t, new Set()).get(t)).add(c);
}
const FILTERS = new Set(["eq", "neq", "gt", "gte", "lt", "lte", "like", "ilike", "is", "in", "contains", "containedBy", "overlaps", "not", "order", "filter", "textSearch"]);
const files = [];
(function walk(d) {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name);
    if (f.isDirectory()) walk(p);
    else if (/\.tsx?$/.test(f.name) && !/\.test\./.test(f.name)) files.push(p);
  }
})("src");
const out = [];
let chains = 0, checked = 0;
// Module-level string constants that are imported elsewhere (name -> values).
const shared = new Map();
for (const f of files) for (const m of fs.readFileSync(f, "utf8").matchAll(/^export const (\w+)(?:\s*:[^=]+)?\s*=\s*("[^"\n]*"|'[^'\n]*'|`[^`$]*`)/gm))
  (shared.get(m[1]) ?? shared.set(m[1], new Set()).get(m[1])).add(m[2].slice(1, -1));

/** Split "a,b:c,rel!inner(x,y)" at top-level commas. */
function split(s) {
  const r = []; let d = 0, cur = "";
  for (const ch of s) {
    if (ch === "(") d++;
    if (ch === ")") d--;
    if (ch === "," && d === 0) { r.push(cur); cur = ""; } else cur += ch;
  }
  if (cur.trim()) r.push(cur);
  return r.map((x) => x.trim()).filter(Boolean);
}
function checkSelect(table, sel, where) {
  for (let item of split(sel.replace(/\s+/g, " "))) {
    const rel = /^([^()]+)\((.*)\)$/s.exec(item);
    if (rel) {
      let name = rel[1].trim();
      const alias = /^([\w]+)\s*:\s*(.+)$/.exec(name);
      if (alias) name = alias[2];
      const hint = name.split("!").map((x) => x.trim());
      let t = hint[0];
      if (t.startsWith("...")) t = t.slice(3);
      if (t === "count") continue;
      if (schema.has(t)) checkSelect(t, rel[2], where);
      else if (schema.get(table)?.has(t)) out.push(["RELATION-BY-COLUMN", where, table, t]);
      else out.push(["NO-TABLE", where, t, `embedded in ${table}`]);
      continue;
    }
    if (item === "*" || item === "count") continue;
    item = item.replace(/^[\w]+\s*:(?!:)\s*/, "").replace(/::\w+$/, "").split("->")[0].replace(/\.(count|sum|avg|min|max)\(\)$/, "").trim();
    checkCol(table, item, where, "select");
  }
}
function checkCol(table, col, where, how) {
  checked++;
  col = col.replace(/^"|"$/g, "").split("->")[0].trim();
  if (col.includes(".")) {
    const [t, c] = col.split(".");
    if (schema.has(t) && !schema.get(t).has(c)) out.push(["NO-COLUMN", where, t, c, how]);
    return;
  }
  if (!schema.get(table).has(col)) out.push(["NO-COLUMN", where, table, col, how]);
}
for (const f of files) {
  const src = fs.readFileSync(f, "utf8");
  if (!src.includes(".from(")) continue;
  const sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true, f.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const consts = new Map();
  const lit = (n) => {
    if (!n) return null;
    if (ts.isStringLiteralLike(n)) return n.text;
    if (ts.isAsExpression(n) || ts.isParenthesizedExpression(n)) return lit(n.expression);
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const a = lit(n.left), b = lit(n.right); return a === null || b === null ? null : a + b;
    }
    if (ts.isTemplateExpression(n)) {
      let s = n.head.text;
      for (const sp of n.templateSpans) { const v = lit(sp.expression); if (v === null) return null; s += v + sp.literal.text; }
      return s;
    }
    if (ts.isIdentifier(n) && consts.has(n.text)) return consts.get(n.text);
    if (ts.isIdentifier(n) && shared.get(n.text)?.size === 1) return [...shared.get(n.text)][0];
    return null;
  };
  (function c(n) {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer) { const v = lit(n.initializer); if (v !== null) consts.set(n.name.text, v); }
    ts.forEachChild(n, c);
  })(sf);
  (function v(n) {
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === "from" && n.arguments.length === 1) {
      const owner = n.expression.expression.getText(sf);
      const line = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
      const where = `${f}:${line}`;
      if (/^(Array|Buffer|Uint8Array|Object)$/.test(owner) || /storage$/.test(owner)) { ts.forEachChild(n, v); return; }
      const table = lit(n.arguments[0]);
      if (table === null) { out.push(["DYNAMIC-TABLE", where, n.arguments[0].getText(sf).slice(0, 60), ""]); ts.forEachChild(n, v); return; }
      chains++;
      if (!schema.has(table)) { out.push(["NO-TABLE", where, table, ""]); ts.forEachChild(n, v); return; }
      let p = n;
      while (p.parent && ts.isPropertyAccessExpression(p.parent) && p.parent.expression === p && p.parent.parent && ts.isCallExpression(p.parent.parent)) {
        const m = p.parent.name.text, call = p.parent.parent, a = call.arguments;
        if (m === "select" && a[0]) { const s = lit(a[0]); if (s === null) out.push(["DYNAMIC-SELECT", where, table, a[0].getText(sf).slice(0, 60)]); else checkSelect(table, s, where); }
        else if (FILTERS.has(m) && a[0]) { const s = lit(a[0]); if (s === null) out.push(["DYNAMIC-FILTER", where, table, `${m}(${a[0].getText(sf).slice(0, 40)})`]); else if (!/refTable|foreignTable|referencedTable/.test(call.getText(sf).slice(-200)) || m !== "order") checkCol(table, s, where, m); }
        else if (m === "match" && a[0] && ts.isObjectLiteralExpression(a[0])) { for (const q of a[0].properties) if (q.name) checkCol(table, q.name.getText(sf).replace(/["']/g, ""), where, m); }
        else if (["insert", "update", "upsert"].includes(m) && a[0]) {
          const objs = ts.isObjectLiteralExpression(a[0]) ? [a[0]] : ts.isArrayLiteralExpression(a[0]) ? a[0].elements.filter(ts.isObjectLiteralExpression) : [];
          if (!objs.length) out.push(["DYNAMIC-WRITE", where, table, `${m}(${a[0].getText(sf).replace(/\s+/g, " ").slice(0, 50)})`]);
          for (const o of objs) for (const q of o.properties) {
            if (ts.isSpreadAssignment(q)) out.push(["DYNAMIC-WRITE", where, table, q.getText(sf).replace(/\s+/g, " ").slice(0, 60)]);
            else if (q.name && !ts.isComputedPropertyName(q.name)) checkCol(table, q.name.getText(sf).replace(/["']/g, ""), where, m);
          }
        }
        p = call;
      }
    }
    ts.forEachChild(n, v);
  })(sf);
}
for (const r of out) console.log(r.join("\t"));
const n = {}; for (const r of out) n[r[0]] = (n[r[0]] ?? 0) + 1;
console.error(JSON.stringify({ files: files.length, chains, checked, ...n }));
