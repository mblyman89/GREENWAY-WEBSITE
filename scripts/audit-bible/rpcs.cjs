/**
 * scripts/audit-bible/rpcs.cjs
 *
 * Audit bible, slice S11. Every .rpc("name", { args }) in src checked against
 * the real function list: does it exist, are the argument names right, are all
 * required arguments sent. A wrong name only fails at run time.
 *
 * Usage: node scripts/audit-bible/rpcs.cjs functions.tsv
 *   functions.tsv = name, input arg names (comma), number of defaults.
 */
const fs = require("fs"), path = require("path"), ts = require("typescript");
const fns = new Map();
for (const l of fs.readFileSync(process.argv[2], "utf8").split("\n")) {
  const [n, a, d] = l.split("\t"); if (!n) continue;
  (fns.get(n) ?? fns.set(n, []).get(n)).push({ args: a ? a.split(",") : [], req: (a ? a.split(",").length : 0) - Number(d || 0) });
}
const files = [];
(function walk(d) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (/\.tsx?$/.test(f.name) && !/\.test\./.test(f.name)) files.push(p); } })("src");
let calls = 0;
for (const f of files) {
  const src = fs.readFileSync(f, "utf8"); if (!src.includes("rpc(")) continue;
  const sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true);
  (function v(n) {
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === "rpc") {
      calls++;
      const w = `${f}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`;
      const a0 = n.arguments[0], a1 = n.arguments[1];
      if (!a0 || !ts.isStringLiteralLike(a0)) console.log(["DYNAMIC-NAME", w, a0?.getText(sf).slice(0, 60)].join("\t"));
      else if (!fns.has(a0.text)) console.log(["NO-FUNCTION", w, a0.text].join("\t"));
      else if (a1 && !ts.isObjectLiteralExpression(a1)) console.log(["DYNAMIC-ARGS", w, a0.text].join("\t"));
      else {
        const props = a1 ? a1.properties : []; const spread = props.some(ts.isSpreadAssignment);
        const sent = props.filter((p) => p.name).map((p) => p.name.getText(sf).replace(/["']/g, ""));
        const ok = fns.get(a0.text).some((o) => sent.every((s) => o.args.includes(s)) && (spread || o.args.slice(0, o.req).every((r) => sent.includes(r))));
        if (!ok) console.log(["BAD-ARGS", w, a0.text, sent.join(","), JSON.stringify(fns.get(a0.text))].join("\t"));
      }
    }
    ts.forEachChild(n, v);
  })(sf);
}
console.error(JSON.stringify({ calls, functions: fns.size }));
