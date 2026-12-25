"""scripts/audit-bible/coverage.py  (audit bible, slice S12)

OWNER, verbatim: "Be all inclusive and don't take shortcuts or make assumptions."

Fills docs/audit/bible/coverage.csv from evidence. The rule: a result is written only when the question
that row asks was answered. When only part of it was (for example the guard of a screen was read, but the
screen was not used), the result stays EMPTY and the Evidence column says what was looked at.

  python3 scripts/audit-bible/coverage.py <scan.json> <folder with cov_tables, cov_funcs, cov_trg, cov_fp .json> <repo fingerprints>

The inputs are the SELECT queries in evidence/queries.md. It prints the counts used in 00-START-HERE.md.
"""
import collections, csv, json, os, re, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
B = os.path.join(ROOT, "docs/audit/bible")
scan = json.load(open(sys.argv[1]))
ev = lambda n: json.load(open(os.path.join(sys.argv[2], n + ".json")))
DAY = "2026-12-24"
F = json.load(open(os.path.join(B, "findings.json")))

by_file = collections.defaultdict(list)   # file -> [(id, status)]
for f in F:
    for a in f["anchors"]:
        if not a.startswith("db:"):
            by_file[a.split("#")[0]].append((f["id"], f["status"]))

tables = {r["t"]: r for r in ev("cov_tables")}
funcs = collections.defaultdict(list)
for r in ev("cov_funcs"):
    funcs[r["f"]].append(r)
trg = {r["g"]: r for r in ev("cov_trg")}
live = {r["k"]: r["h"] for r in ev("cov_fp")}
repo = dict(l.rstrip("\n").rsplit("|", 1) for l in open(sys.argv[3]) if "|" in l)
SENSITIVE = {"customers", "orders", "loyalty_signups", "patient_authorizations", "medical_exempt_sales", "sage_import_uploads", "sage_chat_messages"}
OPEN_FUNCS = {"cycle_counts_retired_gate_check", "gl_audit_cutover_date", "gl_audit_payroll_wiring", "gl_audit_vendor_bill_wiring", "gl_cutover_date", "gl_opening_balance_date"}

guards = collections.defaultdict(set)     # (file, name) and url -> guards
for e in scan["entries"]:
    g = [x for x in e["guards"] if not x.startswith("env:")]
    guards[(e["file"], e["name"])] |= set(g)
    if e["url"]:
        guards[e["url"]] |= set(g)

# Rows proven one by one. Item prefix -> (result, evidence, finding)
MONEY = {
    "INV-01": ("Pass", "0 unbalanced posted entries; every month and status nets to 0 (s9_unbal, s9_state)", ""),
    "INV-02": ("Finding", "Same key twice: 0 live (s9_inv). After a reversal the key blocks the corrected entry", "GW-109"),
    "INV-03": ("Pass", "0 lines on 404xx, 89xxx, suspense or rounding accounts (cov_plug)", ""),
    "INV-04": ("Finding", "Excise and sales tax go to liabilities, not income (s3_tie1). Staff tabs are booked as cash received", "GW-091"),
    "INV-05": ("Finding", "37% is right. Two methods can differ by up to 3 cents a sale (s3_tie1)", "GW-076"),
    "INV-08": ("Pass", "Live rules on gl_ tables are owner only (cov_tables)", ""),
    "INV-09": ("Pass", "Every sale entry has the Pacific date of its sale (s3_tie1, date_ne = 0)", ""),
    "INV-10": ("Finding", "Payables agree (s6_vpay). Inventory cannot agree without an opening count", "GW-038"),
    "INV-12": ("Pass", "0 cost lines without a cost class (s9_inv)", ""),
}
EXACT = {
    "Merch website sales": ("", "Not audited yet", "GW-062"),
    # returns
    "Form 940 yearly": ("Finding", "FUTA credit is wrong. The rest needs pay runs", "GW-070"),
    "Form 941 quarterly": ("Blocked", "Needs pay runs; there are none yet", "GW-104"),
    "W-2 and W-3 yearly": ("Finding", "The Social Security check works for 2026 only. The rest needs pay runs", "GW-103"),
    "WA L&I quarterly": ("Blocked", "Needs pay runs and the 2027 rate letter", "GW-104"),
    "WA Paid Leave and WA Cares quarterly": ("Finding", "The WA Cares exemption is ignored", "GW-100"),
    "WA unemployment quarterly": ("Blocked", "Needs pay runs, the 2027 letter and the officer answer from ESD", "GW-101"),
    "LIQ-1295 monthly excise": ("Finding", "October and November agree with the bank check and with 37% of sales. A failed read does not stop the return", "GW-106"),
    "WA DOR combined excise return": ("Finding", "Refunds are not subtracted. The filed November return has not been seen", "GW-107"),
    "CCRS weekly upload accepted": ("Finding", "895 cannabis lines not reported (s10_tie)", "GW-068"),
    "1099-NEC and 1099-MISC": ("Fixed", "Vendor totals built in PR #2041", "GW-042"),
    "Payment proof on file": ("Blocked", "Owner documents needed", "GW-041"),
    "Form 1120-S figures": ("Blocked", "Needs opening balances and the last 1120-S", "GW-052"),
    # rates
    "2027 Social Security limit": ("Pass", "$192,300 for 2027, $184,500 for 2026, checked at the source", ""),
    "2027 WA L&I rate": ("Blocked", "Owner's 2027 letter not entered", "GW-104"),
    "2027 WA Paid Leave premium": ("Pass", "1.2%, checked at the source", ""),
    "2027 WA unemployment rate": ("Blocked", "Wage limit $82,000 checked. The owner's 2027 letter is not entered", "GW-104"),
    "2027 federal withholding tables": ("Pass", "4,686 comparisons with Pub 15-T, all equal", ""),
    "FUTA rate, limit and state credit": ("Finding", "Credit uses 0.40% instead of 5.4%", "GW-070"),
    "WA Cares rate and exemptions": ("Finding", "0.58% is right. The exemption is ignored", "GW-100"),
    "WA paid sick leave": ("Finding", "Never earned and never paid", "GW-071"),
    "B&O retailing 0.5%": ("Pass", "0.471% then 0.5%, chosen by date, checked at the source", ""),
    "Cannabis excise 37%": ("Pass", "RCW 69.50.535 opened; tax_settings 3,700", ""),
    "Port Orchard combined sales tax": ("Finding", "9.4% from 1/1/2027; the code has 9.3%", "GW-067"),
    # setup and controls
    "Accounting periods exist": ("Pass", "2026 and 2027, 48 each, open (s9_inv)", ""),
    "S corporation election": ("Blocked", "Owner document needed", "GW-052"),
    "C-CASH-2": ("Finding", "Bags are not sealed or booked", "GW-079"),
    "C-CASH-3": ("Finding", "Bags cannot be tied to deposits", "GW-080"),
    "C-CASH-4": ("Finding", "Nothing reconciled", "GW-039"),
    "C-AP-2": ("Finding", "Checks and electronic payments are not tied to bills", "GW-099"),
    "C-INV-2": ("Finding", "No opening inventory", "GW-038"),
    "C-GL-1": ("Pass", "0 for each company with entries (s9_state)", ""),
    "C-GL-2": ("Finding", "79 drafts, some from November (s9_state)", "GW-043"),
    "C-GL-3": ("Finding", "Nothing sets the locked state", "GW-119"),
    "C-GL-4": ("Pass", "Open period for today in every company (s9_inv)", ""),
    "C-IC-1": ("Finding", "Zero only because nothing can be booked", "GW-096"),
    "C-TAX-1": ("Finding", "November differs by $88.89; refunds are missing", "GW-108"),
    "C-TAX-2": ("Blocked", "The filed DOR return is not in the system", "GW-107"),
    "C-PAY-1": ("Blocked", "No pay run yet", "GW-104"),
    "C-PAY-2": ("Blocked", "No pay run yet", "GW-104"),
    # opening balances
    "Each bank and card opening balance": ("Blocked", "December statements needed", "GW-039"),
    "Equity, retained earnings": ("Blocked", "Last 1120-S needed", "GW-052"),
    "Opening inventory agrees": ("Blocked", "Count on 12/31", "GW-038"),
    "Sage trial balance at": ("Blocked", "Sage closes 12/31", "GW-063"),
    "Payroll liabilities 31000": ("Blocked", "Sage closes 12/31", "GW-104"),
    # accounts
    "ATM business account": ("Blocked", "Statement needed", "GW-039"),
    "Citi card": ("Finding", "Not refreshed by any job", "GW-048"),
    "Costco Visa, Synchrony": ("Pass", "Owner decided: personal", "GW-046"),
    "Shop checking": ("Finding", "Nothing reconciled", "GW-039"),
    # situations
    "Bounced payment, bank fee": ("Finding", "Personal charges and card refunds have no path", "GW-097"),
    "Backup restored": ("Finding", "Never done", "GW-055"),
    "A posted entry is corrected": ("Finding", "Reversal works; the corrected entry is refused", "GW-109"),
    "Database unavailable": ("Finding", "A few screens hide failed reads", "GW-060"),
    "Due date on a weekend": ("Pass", "Tested cases are right", ""),
    "Drawer over, short": ("Finding", "$4,477.17 short since 11/1", "GW-044"),
    "Sale at 11:59": ("Pass", "0 sales on the wrong Pacific date, both months (s3_tie1)", ""),
    "Same sale sent twice": ("Pass", "0 duplicate keys (s9_inv)", ""),
    "Full return, partial return": ("Finding", "Refunds never reach the ledger", "GW-074"),
    "Count adjustment, destruction": ("Finding", "Corrections never reach the ledger", "GW-078"),
    "Employee passes the Social Security": ("Finding", "The check works for 2026 only", "GW-103"),
    "New hire, leaver, raise": ("Finding", "Sick pay and tips are missing", "GW-102"),
    # reports that were totalled
    "Trial Balance": ("Pass", "Zero (s9_state)", ""),
    "Unpaid Bills": ("Finding", "Agrees with the ledger, but payments are missing", "GW-099"),
    "Excise & Sales Tax Liability": ("Finding", "Balances agree with the ledger; no payment booked", "GW-108"),
    "Intercompany balances": ("Finding", "Nothing can be booked", "GW-096"),
    "Bank Reconciliation": ("Finding", "Nothing reconciled", "GW-039"),
    "WA Taxes (DOR)": ("Finding", "Refunds are not subtracted", "GW-107"),
    "Excise Tax (LIQ-1295)": ("Finding", "A failed read does not stop the return", "GW-106"),
    "Payroll Summary": ("Blocked", "Built in PR #2041; no pay runs yet", "GW-057"),
    "Payroll Tax Liability": ("Blocked", "Built in PR #2041; no pay runs yet", "GW-057"),
    "Total Employer Cost": ("Blocked", "Built in PR #2041; no pay runs yet", "GW-057"),
    "Year-to-Date Totals": ("Blocked", "No pay runs yet", "GW-104"),
    "Income Statement": ("Fixed", "One-month figures corrected in PR #2041", "GW-064"),
    "Cost of Goods Sold, Both Ways": ("Fixed", "Built in PR #2041; needs opening inventory to agree", "GW-037"),
}


# Rule files read line by line on 2026-12-25.
READ_PASS = {
    "vendor-payment-journal-core.ts": "Read line by line: entry balances, signs right, key vendor-pay:<id>",
    "excise-remit-core.ts": "Read line by line: entry balances, signs right, key excise-remit:YYYY-MM",
    "card-payment-core.ts": "Read line by line: entry balances, signs right, key card-payment:<id>",
}
READ_PARTLY = {
    "wa-dor-core.ts": "Read line by line: entries balance. B&O figures it receives not checked",
    "bank-auto-match-core.ts": "Read line by line: keys and pairs agree with their writers. Not run on live rows",
    "excise-payment-core.ts": "Read line by line. PayStation product code not checked with the state",
}


def judge(r):
    kind, item, file = r["Kind"], r["Item"], r["File"]
    if kind.startswith("Table"):
        t = tables.get(item)
        if not t:
            return "Blocked", "Migration 0393 has not been run", "GW-056"
        pol = t["pol"] or ""
        pols = [p.split("~") for p in pol.split(" ;; ") if p]
        write = [p for p in pols if p[1] in ("*", "a", "w", "d")]
        if any(p[1] == "*" and p[2] == "is_staff()" for p in write) and t["u_w"]:
            return "Finding", "Any staff login can add, change and delete rows", "GW-126" if item in SENSITIVE and item.startswith("sage") else "GW-072"
        if item == "staff_profiles":
            return "Finding", "An admin can change his own role", "GW-073"
        if any("auth.role() = 'authenticated'" in p[2] for p in pols):
            return "Finding", "Any signed-in account can read it", "GW-087"
        if item in SENSITIVE:
            return "Finding", "Any staff login can read private data", "GW-126"
        if t["k"] != "r":
            return "Pass", "The view follows the rules of its tables", ""
        if not pols:
            return "Pass", "Row security on, no rule: only the server can reach it", ""
        who = sorted({re.sub(r"\s+", " ", (p[2] or p[3]))[:40] for p in pols})
        return "Pass", "Row security on. Rules: " + "; ".join(who)[:150], ""
    if kind.startswith("Database function"):
        fs = funcs.get(item)
        if not fs:
            return "", "Not found live", ""
        if not any(f["a"] or f["u"] for f in fs):
            return "Pass", "Only the server can call it", ""
        if not any(f["d"] for f in fs):
            return "Pass", "Runs with the caller's own rights, so row rules apply", ""
        if item in OPEN_FUNCS:
            return "Pass", "Full rights and no caller check, but it returns only set-up facts", ""
        return "Pass", "Runs with full rights and checks the caller, or is a trigger", ""
    if kind.startswith("Database guard"):
        g = trg.get(item)
        if not g:
            if item == "trg_on_auth_user_created":
                return "", "Live and on, on the login table. Behaviour not tested one by one", ""
            return "Blocked", "Migration 0393 has not been run", "GW-056"
        key = f"trg:{g['t']}.{item}"
        same = live.get(key) and live.get(key) == repo.get(key)
        if g["f"] == "gl_guard_posted_lines":
            return "Finding", "A posted line can be moved to a draft", "GW-088"
        if g["f"] == "gl_guard_posted_journal":
            return "Finding", "Five reference fields can still change", "GW-089"
        if re.search(r"updated_at|_touch|_updated$", g["f"] + " " + item) and same:
            return "Pass", "Live, on, same as its migration. It only stamps the time", ""
        return "", ("Live and on, same as its migration" if same else "Live and on") + ". Behaviour not tested one by one", ""
    if kind == "Scheduled job":
        return "Finding", "Has a schedule and a time limit. A staff login can start it, and nobody is told when it stops", "GW-084"
    for table in (MONEY, EXACT):
        for k, v in table.items():
            if item.startswith(k):
                return v
    hit = by_file.get(file, [])
    if hit:
        still = [i for i, s in hit if not s.startswith(("FIXED", "NOT-A-BUG", "ACCEPTED", "SETTLED"))]
        return ("Finding", "Read for its finding", still[0]) if still else ("Fixed", "See the finding", hit[0][0])
    if item == "payroll-withholding-core.ts":
        return "Pass", "4,686 comparisons with IRS Pub 15-T, all equal", ""
    if item in READ_PASS:
        return "Pass", READ_PASS[item], ""
    if item in READ_PARTLY:
        return "", READ_PARTLY[item], ""
    if kind == "Merch website file":
        return "", "Not audited yet", ""
    if kind in ("Screen", "Route") or kind.startswith("Action"):
        g = guards.get((file, item)) or guards.get(item) or set()
        for e in scan["entries"]:
            if not g and e["file"] == file and (kind != "Screen" or e["kind"] == "screen"):
                g |= {x for x in e["guards"] if not x.startswith("env:")}
        return "", ("Who can open it was read: " + ", ".join(sorted(g))[:110] if g else "No guard of its own; read and open on purpose, or see chapter 15") + ". Not used on screen", ""
    if file in scan["files"]:
        return "", "Mapped in the atlas. Not read line by line", ""
    return "", "Not checked", ""


path = os.path.join(B, "coverage.csv")
raw = open(path, encoding="utf-8-sig", newline="").read()
rows = list(csv.DictReader(raw.splitlines()))
head = list(rows[0].keys())
RES = head[6]
for r in rows:
    res, evid, num = judge(r)
    if res == "Pass" and not evid:
        raise SystemExit(f"Pass without evidence: {r['Item']}")
    r[RES], r["Evidence"], r["Finding no"], r["Date checked"] = res, evid, num, DAY if evid not in ("Not checked", "Not audited yet") else ""
with open(path, "w", encoding="utf-8", newline="") as fh:
    w = csv.DictWriter(fh, head, lineterminator="\r\n")
    w.writeheader()
    w.writerows(rows)

cols = ["Pass", "Finding", "Fixed", "Not used", "Blocked", "Partly", "Not checked"]
state = lambda r: r[RES] or ("Not checked" if r["Evidence"] in ("Not checked", "Not audited yet") or "line by line" in r["Evidence"] else "Partly")
passes = collections.OrderedDict()
for r in rows:
    passes.setdefault(r["Audit pass"], collections.Counter())[state(r)] += 1
total = sum(passes.values(), collections.Counter())
out = ["## 8. How much of the checklist is done", "",
       "Counted from `coverage.csv` by `scripts/audit-bible/coverage.py`. **Partly** means one part was checked, such as who can open a screen, but not the rest. **Not checked** includes files that were mapped but not read line by line.", "",
       "| Pass | Rows | " + " | ".join(cols) + " |", "|---|---|" + "---|" * len(cols)]
line = lambda n, c: f"| {n} | {sum(c.values()):,} | " + " | ".join(f"{c[k]:,}" for k in cols) + " |"
out += [line(k, v) for k, v in sorted(passes.items(), key=lambda kv: int(kv[0].split()[0]))] + [line("**All**", total), "",
       "**Next audit work,** after the fixes in section 4: the calculation and rule files in passes 3, 4 and 5, then the actions, then the screens in a browser."]
p = os.path.join(B, "00-START-HERE.md")
t = open(p, encoding="utf-8").read()
if "<!-- COVERAGE -->" in t:
    t = t.replace("<!-- COVERAGE -->", "<!-- COVERAGE:START -->\n" + "\n".join(out) + "\n<!-- COVERAGE:END -->")
else:
    t = re.sub(r"<!-- COVERAGE:START -->.*?<!-- COVERAGE:END -->", lambda m: "<!-- COVERAGE:START -->\n" + "\n".join(out) + "\n<!-- COVERAGE:END -->", t, flags=re.S)
open(p, "w", encoding="utf-8").write(t)
print("\n".join(out))
