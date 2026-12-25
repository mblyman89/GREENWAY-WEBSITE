/**
 * scripts/audit-bible/scan.cjs  (audit bible, slice S0)
 *
 * OWNER, verbatim: "Break it down into many slices, piece by piece, comb through everything.
 * Document and record and report everything. Anchor and PIN code and logic and such for easy finding later."
 *
 * Reads src/ with the TypeScript parser (no type checker, no build). For every top-level function it records
 * the functions it calls, the tables and RPCs it touches, and the guards it calls, then follows calls from each
 * screen, server action and API route. The result is an over-estimate of reach (a call in any branch counts),
 * so a MISSING guard is a real lead, while a present guard still needs reading.
 *
 *   NODE_PATH=<node_modules> node scripts/audit-bible/scan.cjs <out.json>
 */
const ts = require("typescript"), fs = require("fs"), path = require("path"), cp = require("child_process");
const R = process.cwd();
const files = cp.execSync("git ls-files src", { maxBuffer: 1 << 26 }).toString().split("\n")
  .filter((f) => /\.tsx?$/.test(f) && !/\.test\.|__tests__|\.d\.ts$/.test(f) && fs.existsSync(f));
const have = new Set(files);
const res = (from, spec) => {
  let b = spec.startsWith("@/") ? "src/" + spec.slice(2) : spec.startsWith(".") ? path.posix.join(path.posix.dirname(from), spec) : null;
  if (!b) return null;
  for (const e of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) if (have.has(b + e)) return b + e;
  return null;
};
const F = {}; // key file#fn -> {line, refs:Set, tables:Set 'op:table', rpc:Set, guards:Set, flags:Set}
const FILE = {}; // file -> {imports:{local:[file,name]}, exports:{name:local}, stars:[file], useServer, useClient}
const GUARD = new Set(["getStaffSession", "requireStaff", "requirePermission", "requireBooksAccess", "canReadBooks", "can", "isOwnerRole", "isAdminRole",
  "authenticateDevice", "canViewFinances", "isCronAuthorized", "verifyCronRequest", "cronAuthorized", "timingSafeEqual", "constantTimeEqual"]);
const lit = (n) => (n && (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) ? n.text : null);
for (const f of files) {
  const src = fs.readFileSync(f, "utf8");
  const sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true, f.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const M = (FILE[f] = { imports: {}, exports: {}, stars: [], useServer: false, useClient: false, lines: src.split("\n").length });
  const strConst = {};
  for (const s of sf.statements) {
    if (ts.isExpressionStatement(s) && lit(s.expression) === "use server") M.useServer = true;
    if (ts.isExpressionStatement(s) && lit(s.expression) === "use client") M.useClient = true;
    if (ts.isImportDeclaration(s) && s.importClause && !s.importClause.isTypeOnly) {
      const t = res(f, s.moduleSpecifier.text); if (!t) continue;
      if (s.importClause.name) M.imports[s.importClause.name.text] = [t, "default"];
      const nb = s.importClause.namedBindings;
      if (nb && ts.isNamedImports(nb)) for (const e of nb.elements) if (!e.isTypeOnly) M.imports[e.name.text] = [t, (e.propertyName || e.name).text];
      if (nb && ts.isNamespaceImport(nb)) M.imports[nb.name.text] = [t, "*"];
    }
    if (ts.isExportDeclaration(s)) {
      const t = s.moduleSpecifier ? res(f, s.moduleSpecifier.text) : null;
      if (s.exportClause && ts.isNamedExports(s.exportClause)) for (const e of s.exportClause.elements) {
        if (t) { M.imports["$re_" + e.name.text] = [t, (e.propertyName || e.name).text]; M.exports[e.name.text] = "$re_" + e.name.text; }
        else M.exports[e.name.text] = (e.propertyName || e.name).text;
      } else if (t) M.stars.push(t);
    }
    if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) if (ts.isIdentifier(d.name) && d.initializer) {
      let i = d.initializer; while (ts.isAsExpression(i) || ts.isSatisfiesExpression(i)) i = i.expression;
      if (lit(i) != null) strConst[d.name.text] = lit(i);
    }
  }
  const visitFn = (name, node, exp) => {
    const o = (F[f + "#" + name] = { line: sf.getLineAndCharacterOfPosition(node.getStart()).line + 1, end: sf.getLineAndCharacterOfPosition(node.end).line + 1, refs: new Set(), tables: new Set(), rpc: new Set(), guards: new Set(), exp: !!exp, inlineServer: false, flags: new Set() });
    if (exp) M.exports[exp] = name;
    const walk = (n) => {
      if (ts.isIdentifier(n) && !(n.parent && ts.isPropertyAccessExpression(n.parent) && n.parent.name === n) && !(n.parent && ts.isPropertyAssignment(n.parent) && n.parent.name === n)) o.refs.add(n.text);
      if (ts.isExpressionStatement(n) && lit(n.expression) === "use server") o.inlineServer = true;
      if (ts.isPropertyAccessExpression(n)) {
        const t = n.getText(sf);
        if (/process\.env\.\w*SECRET/.test(t)) o.guards.add("env:" + n.name.text);
        if (ts.isIdentifier(n.expression) && M.imports[n.expression.text]?.[1] === "*") o.refs.add("*" + n.expression.text + "." + n.name.text);
        if (t.endsWith("auth.getUser") || t.endsWith("auth.getClaims")) o.guards.add("auth.getUser");
      }
      if (ts.isImportTypeNode?.(n)) {}
      if (ts.isCallExpression(n)) {
        const c = n.expression, a0 = n.arguments[0];
        if (c.kind === ts.SyntaxKind.ImportKeyword) { const t = lit(a0) && res(f, lit(a0)); if (t) o.refs.add("@" + t); }
        const nm = ts.isIdentifier(c) ? c.text : ts.isPropertyAccessExpression(c) ? c.name.text : "";
        if (GUARD.has(nm)) o.guards.add(nm + (["requirePermission", "can"].includes(nm) ? ":" + (lit(n.arguments[nm === "can" ? 1 : 0]) || "(dynamic)") : ""));
        if (/^(verify|check|assert|is|authorize|require|resolve|ensure|guard)\w*(Signature|Secret|Cron|Webhook|Token|Hmac|Auth|Owner|Access|Staff|Permission|Device|Session)\w*$/i.test(nm)) o.guards.add("fn:" + nm);
        if (nm === "rpc" && a0) o.rpc.add(lit(a0) || (ts.isIdentifier(a0) && strConst[a0.text]) || "(dynamic)");
        if (nm === "from" && ts.isPropertyAccessExpression(c) && a0 && !/^(Array|Buffer|Uint8Array|Int32Array|Object|Uint8ClampedArray|Uint32Array)$/.test(c.expression.getText(sf))) {
          const isStorage = /storage$/.test(c.expression.getText(sf));
          const t = lit(a0) || (ts.isIdentifier(a0) && strConst[a0.text]) || "(dynamic)";
          let ops = new Set(), p = n.parent;
          while (p && (ts.isPropertyAccessExpression(p) || ts.isCallExpression(p) || ts.isAsExpression(p) || ts.isParenthesizedExpression(p) || ts.isNonNullExpression(p))) {
            if (ts.isPropertyAccessExpression(p) && /^(select|insert|update|delete|upsert|upload|download|remove|createSignedUrl|createSignedUploadUrl|getPublicUrl|list|move|copy)$/.test(p.name.text)) ops.add(p.name.text);
            p = p.parent;
          }
          const w = [...ops].filter((x) => x !== "select"); 
          for (const op of w.length ? w : ops.size ? ["select"] : ["?"]) o.tables.add((isStorage ? "storage:" : "") + op + ":" + t);
        }
        if (nm === "createSupabaseAdminClient") o.flags.add("service-role");
        if (nm === "createBooksClient" || nm === "createSupabaseServerClient") o.flags.add("user-session");
        if (nm === "recordAudit") o.flags.add("audit");
      }
      ts.forEachChild(n, walk);
    };
    walk(node);
  };
  let anon = 0; const top = [];
  for (const s of sf.statements) {
    const mods = (ts.canHaveModifiers(s) && ts.getModifiers(s)) || [];
    const ex = mods.some((m) => m.kind === ts.SyntaxKind.ExportKeyword), df = mods.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword);
    if (ts.isFunctionDeclaration(s)) { const n = s.name ? s.name.text : "default"; visitFn(n, s, df ? "default" : ex ? n : null); }
    else if (ts.isClassDeclaration(s)) { const n = s.name ? s.name.text : "default"; visitFn(n, s, df ? "default" : ex ? n : null); }
    else if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) { if (ts.isIdentifier(d.name)) visitFn(d.name.text, d, ex ? d.name.text : null); }
    else if (ts.isExportAssignment(s)) { if (ts.isIdentifier(s.expression)) M.exports.default = s.expression.text; else visitFn("default", s, "default"); }
  }
}
const seenR = {};
function resolve(file, name, d = 0) { // exported name -> fn key
  if (d > 12 || !FILE[file]) return null; const k = file + "|" + name; if (k in seenR) return seenR[k]; seenR[k] = null;
  const M = FILE[file]; let r = null; const loc = M.exports[name];
  if (loc) { if (F[file + "#" + loc]) r = file + "#" + loc; else if (M.imports[loc]) r = resolve(M.imports[loc][0], M.imports[loc][1], d + 1); }
  if (!r) for (const s of M.stars) { r = resolve(s, name, d + 1); if (r) break; }
  return (seenR[k] = r);
}
for (const k in F) {
  const f = k.split("#")[0], M = FILE[f], o = F[k]; o.calls = new Set();
  for (const r of o.refs) {
    if (r[0] === "*") { const [a, b] = r.slice(1).split("."); const t = resolve(M.imports[a][0], b); if (t) o.calls.add(t); }
    else if (r[0] === "@") { const fl = r.slice(1); for (const n in FILE[fl].exports) if (o.refs.has(n)) { const t = resolve(fl, n); if (t) o.calls.add(t); } }
    else if (F[f + "#" + r] && f + "#" + r !== k) o.calls.add(f + "#" + r);
    else if (M.imports[r] && M.imports[r][1] !== "*") { const t = resolve(M.imports[r][0], M.imports[r][1]); if (t) o.calls.add(t); }
  }
}
const isAction = (k) => { const f = k.split("#")[0]; return (FILE[f].useServer && F[k].exp) || F[k].inlineServer; };
function reach(k, crossActions) {
  const seen = new Set([k]), q = [k], out = { tables: new Set(), rpc: new Set(), guards: new Set(), flags: new Set(), n: 0 };
  while (q.length) { const x = q.pop(), o = F[x]; out.n++;
    for (const y of ["tables", "rpc", "guards", "flags"]) for (const v of o[y]) out[y].add(v);
    for (const c of o.calls) if (!seen.has(c) && (crossActions || !isAction(c))) { seen.add(c); q.push(c); } }
  return out;
}
const E = [];
for (const k in F) {
  const [f, n] = k.split("#"); let kind = null, url = "";
  if (isAction(k)) kind = "action";
  else if (/^src\/app\/.*route\.tsx?$/.test(f) && F[k].exp && /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(n)) kind = "route";
  else if (/^src\/app\/.*(page|layout)\.tsx$/.test(f) && FILE[f].exports.default === n) kind = f.endsWith("layout.tsx") ? "layout" : "screen";
  if (!kind) continue;
  if (kind !== "action") url = path.posix.dirname(f).replace(/^src\/app/, "").replace(/\/\([^/]+\)/g, "") || "/";
  const r = reach(k, false), s = (x) => [...x].sort();
  E.push({ kind, url, file: f, name: n, line: F[k].line, client: FILE[f].useClient, own: s(F[k].guards), guards: s(r.guards), tables: s(r.tables), rpc: s(r.rpc), flags: s(r.flags), depth: r.n });
}
const callers = {}; for (const k in F) for (const c of F[k].calls) (callers[c] ||= new Set()).add(k);
const S = (x) => [...x].sort();
fs.writeFileSync(process.argv[2], JSON.stringify({ entries: E, fns: Object.fromEntries(Object.entries(F).map(([k, o]) => [k, { l: o.line, e: o.end, x: o.exp, t: S(o.tables), r: S(o.rpc), g: S(o.guards), f: S(o.flags), c: S(o.calls), by: S(callers[k] || []) }])), files: Object.fromEntries(Object.entries(FILE).map(([k, m]) => [k, { n: m.lines, s: m.useServer, c: m.useClient }])) }));
console.log(files.length, "files", Object.keys(F).length, "functions", E.length, "entries");
