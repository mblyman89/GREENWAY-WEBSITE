# ACCOUNTING BIBLE — 16 · PRESENTATION & REPORTING PLAN (the "Sage/QuickBooks feel")

> Audience: **the agent**, every future session that touches a books *screen*.
> Written after BK15–BK17 (all business connections except payroll and crypto are reached).
> Status: **plan only — no code in this PR.** Each slice below (PR-1 … PR-9) is one PR, done in order.
> PINNED: non-cannabis brand_id work (S6b) is **on hold**. Payroll reports wait for payroll go-live (2027-01-01). Crypto is out of scope.

---

## 16.0 The request, verbatim (standing rule 1)

> "…then I want to work on presentation of all things books. We will create new reports in the reports
> page that shows me a standardized income statement, a standardized balance sheet, a standardized cash
> flows, standardized payroll reports, standardized trial balance, standardized everything like sage and
> quickbooks. I want an easy way to view purchase history like sage does, payment history like sage does,
> receivables like sage does… a dashboard style report page like sage has for its home page… customize…
> So I can interact with my books like someone would when using sage or quickbooks… Then I want you to
> tell me what the best way to organize and present all the data from the books. I will want your help
> making approving drafts simple and quick too… I want deep research done on this and for it to be very
> well documented, so you don't drift from the enterprise grade solution."

## 16.1 The answer in one paragraph (what "best" means here)

Present the books the way every mature small-business ledger does — **three layers**:

1. **A Home dashboard** (Sage 50 *Business Status Center* / QBO *Business overview*). It answers "how are we doing and
   what needs me today?" Its sections are customizable cards, and every number on it is a link to the report behind it.
2. **A Reports Center** with **one fixed catalogue of standard reports**, grouped exactly the way QuickBooks Online
   groups them (Business overview · Who owes you · What you owe · Sales · Expenses & vendors · Sales tax · Payroll ·
   For my accountant). Every report has the same toolbar: period picker, compare, entity, drill-down, CSV/print.
3. **Work queues and ledgers** (Sage's *Vendors & Purchases*, *Customers & Sales*, *Banking* "centers"). This is where
   you *do* things: approve drafts, record bills and payments, reconcile.

The navigation follows that split. **The Accounting dropdown stops being a list of 34 build-order items and becomes
nine modules.** Every report reads **only posted GL lines** plus the source tables it drills into. No report invents a
number the ledger cannot tie to — the same honesty rule the Financial Statements page already follows
(financial-statements/page.tsx:24-36).

---

## 16.2 Research — what the enterprise tools actually do (cited, read in this session)

### R-1 Sage 50 — Business Status Center (the home page Michael uses today)
- Source: Sage 50 help, *Business Status* and *Customize Business Status* —
  https://help-sage50.na.sage.com/en-us/2019/Content/Basics/Navigation/Business_Status.htm ·
  https://help-sage50.na.sage.com/en-us/2023/Content/Basics/Navigation/Customize_Business_Status.htm
- Default sections: **Account Balances**, **Revenue** (this period vs year to date), **Customers Who Owe Money**,
  **Vendors to Pay**, **Aged Receivables**, **Aged Payables**, **Top Customers**, **Find a Report**.
- The user can **show/hide** each section and **drag to reorder**, and the layout is **saved per user**. Each figure
  links to the list or report behind it. Sage 50 Quantum adds *My Dashboard* with the same model.
- **Adopt:** the section-card model, show/hide/reorder saved per user, and every figure clickable.

### R-2 Sage 50 — Vendor/Customer ledgers & journals (purchase and payment history)
- Source: https://help-sage50.na.sage.com/en-us/2026/Content/Reports_Forms/AccountsPayable/VendorLedgers.htm ·
  …/CashDisbursementsJournal.htm · …/VendorList.htm
- **Vendor Ledgers:** one block per vendor listing every bill and payment with a running balance, filtered by date.
  **Cash Disbursements Journal:** every payment, with the GL account each one hit. **Purchase Journal:** every bill.
  The receivables side mirrors this with Customer Ledgers, Sales Journal and Cash Receipts Journal.
- **Adopt:** "purchase history" = Purchase Journal + Vendor Ledger. "Payment history" = Cash Disbursements Journal.
  "Receivables" = Aged Receivables + Customer Ledger.

### R-3 QuickBooks Online — standard report catalogue
- Source: *Reports included in your QuickBooks Online subscription* —
  https://quickbooks.intuit.com/learn-support/en-us/help-article/purchase-orders/reports-included-quickbooks-online-subscription/L0s4KrGgr_US_en_US ;
  management reports: …/report-management/view-edit-management-reports-quickbooks-online/L90RAh2XZ_US_en_US
- Groups: **Business overview** (P&L, P&L by Month, P&L Comparison, P&L YTD vs prior, P&L % of income, Balance Sheet,
  BS Comparison, BS Detail, Statement of Cash Flows) · **Who owes you** (A/R Aging Summary/Detail, Customer Balance,
  Open Invoices, Collections) · **Sales & customers** (Sales by Customer, by Product/Service) · **What you owe**
  (A/P Aging Summary/Detail, Unpaid Bills, Bill Payment List, Vendor Balance) · **Expenses & vendors** (Purchases by
  Vendor, by Product, Transaction List by Vendor, Check Detail) · **Sales tax** (Liability, Taxable Sales) ·
  **Payroll** (Payroll Summary, Tax Liability, Total Pay, Employer Cost) · **For my accountant** (Trial Balance,
  General Ledger, Journal, Transaction Detail by Account, Reconciliation reports, Account List).
- **Adopt:** this grouping as the Reports Center's left rail, word for word where the name fits. That way an outside
  CPA finds things where they expect them.

### R-4 Sage Intacct — journal entry approvals (fast draft approval)
- Source: https://www.intacct.com/ia/docs/en_US/help_action/General_Ledger/Approvals/approve-journal-entries.htm ·
  …/journal-entry-approval-overview.htm · …/Journal_Entries/bulk-process-entries.htm ·
  …/Setup/Approvals/setup-for-journal-entry-approvals.htm
- An **approvals list** with **View / Approve / Decline**, **checkbox select-all bulk approve**, an optional comment on
  a single approve or decline, and approval rules by amount threshold. Large or unusual entries need a second approver.
- **Adopt:** a checkbox bulk approve, filters by source kind / date / amount, an outlier flag, and the
  threshold/self-approval rule that already lives in `gl_approval_policies` (0174/0177/0211). The bulk path calls the
  **same** `approveAndPostJournal` once per id, so none of the database guards are bypassed.

### R-5 GAAP shape of the statements (what "standardized" means)
- Income statement: multi-step — Revenue (net of discounts, ASC 606) → COGS → **Gross profit** → Operating expenses →
  Operating income → Other income/expense → **Net income**.
- Balance sheet: classified — Current assets / Fixed assets net of accumulated depreciation / Current liabilities /
  Long-term liabilities / Equity. It must tie: A = L + E.
- Cash flow: ASC 230, **indirect method** (net income ± non-cash items ± working-capital changes → operating;
  fixed assets → investing; loans/distributions → financing), with a proof against the change in cash accounts.
- Cannabis-specific: the **280E view** (deductible COGS vs non-deductible expense, using `gl_journal_lines.cost_class`)
  sits beside the GAAP P&L. It never replaces it. Bible parts 02 and 03c already define the classes.

---

## 16.3 What already exists (inventory, so nothing gets rebuilt)

| Need | Existing piece | State |
|---|---|---|
| Income statement, balance sheet | `financial-statements-core.ts` + `-ui-core.ts` (105 tests), `/admin/books/financial-statements` | **Ready** — produced from the ledger, ties |
| Cash flow | card shown as *blocked*: "no operating/investing/financing split" (page.tsx:26-28) | **Gap → PR-5** |
| Statement of equity | blocked on Form 2553/CP261, prior M-2 line 8, Form 7203 | **Owner documents** (keep blocked) |
| Trial balance | `/admin/books/trial-balance` | Ready |
| GL / journal | `/admin/books/ledger`, `/admin/books/journal` | Ready |
| Drafts | `/admin/books/drafts`, `DraftList.tsx` (one button per draft, list capped at 200 — approval-service.ts:188,209) | **Gap → PR-2** |
| Bills / AP | `/admin/books/bills`, `vendor-payments`, `purchases` (BK15/16) | Posting works; **no aging or ledger view → PR-6** |
| Receivables | Retail is cash-and-carry; AR = 12100 employee advances, 12300 excise receivable, intercompany | **Small → PR-7** |
| Sales tax / excise | `/admin/books/wa-taxes`, `wa-quarterly`; accounts 32000/32100 | Ready; **add liability report → PR-7** |
| Gross sales vs discounts | `order_lines` (price, regular price, loyalty discount) — BK17 measured ≈$81.8k off list + $11.4k loyalty | **Report → PR-7** |
| Old Reports → Accounting | `/admin/reports/accounting` redirects to Sage Bridge | Leave it; add a link to the new center |

---

## 16.4 The target navigation (Accounting dropdown → nine modules)

Order follows Sage 50's left-hand *Navigation Centers*. **Every existing href is kept** (no broken bookmarks); only
labels, grouping and order change. Implementation: add an optional `section` field to the nav items in
`admin-nav-data.ts` and render sub-headers. Icons stay unique (pay-run-screen.test.ts / form-941.test.ts).

| # | Module | Items (existing href unless marked NEW) |
|---|---|---|
| 1 | **Home** | Books Home (NEW `/admin/books`) · Waiting to Post (`drafts`) |
| 2 | **Banking & Cash** | Bank & Reconcile · Vault & ATM Cash (`cash-moves`) |
| 3 | **Vendors & Purchases** | Bills & 280E · Purchases → Books · Vendor Payments → Books · Vendor Center (NEW `/admin/books/vendors`) |
| 4 | **Sales & Receivables** | Unbooked Sales · Customer/Receivables Center (NEW `/admin/books/receivables`) · Intercompany |
| 5 | **Inventory & Assets** | Inventory Auditing · Fixed Assets · Loans → Books |
| 6 | **Taxes** | WA Taxes (DOR) · WA Quarterly Returns · Form 941 · Form 940 · Form W-2 & W-3 |
| 7 | **Payroll** (collapsed until 2027) | Pay Run · Payroll & COGS · Payroll Setup · Timesheets · Sick Leave Approvals · Sick Leave Balances · Garnishments · Net Pay Walkthrough · YTD Totals |
| 8 | **General Ledger** | General Journal · General Ledger · Chart of Accounts · Periods & Reversals |
| 9 | **Reports & Setup** | Reports Center (NEW `/admin/books/reports`) · Trial Balance · Financial Statements · Company Information · Sage Bridge · Conversion · Learning the Books |

Rule: nav-gate-core.test.ts gets an entry for every NEW page, in the same PR that adds the page.

---

## 16.5 Books Home (Sage Business Status Center equivalent) — PR-3/PR-4

**Route:** `/admin/books` (today there is no index). Gate: `requireBooksAccess()`.

**Cards (default order)** — each has a *title, one headline number, a 2–5 row detail, and a "View report →" link*:

| Card id | Shows | Source (posted lines unless noted) | Links to |
|---|---|---|---|
| `cash` | Balance of 10100, 10110, 10200, 10300, 10400, 10900 + total | gl_journal_lines × gl_accounts | Account detail |
| `income` | Revenue, gross profit, net income — this month / YTD / same month last year | P&L core | Income statement |
| `waiting` | Draft count by source kind, oldest draft age | gl_journals status=draft | Waiting to Post |
| `bills_due` | Open AP (30000) total + aging buckets | AP aging core (PR-6) | A/P aging |
| `receivables` | 12100/12300/intercompany balances | AR core (PR-7) | Receivables |
| `taxes` | Excise 32000 and sales tax 32100 owed this period | GL | Sales-tax liability |
| `bank_match` | Unmatched bank lines | bank reconcile tables | Bank & Reconcile |
| `unbilled` | Accepted manifests with no bill (`listUnbilledManifests`) | BK16 service | Purchases → Books |
| `period` | Current period open/closed; last close date | gl_periods | Periods |
| `find_report` | Search box over the report catalogue | static catalogue | Reports Center |

**Customize:** "Customize" button → checkbox list (show/hide) + up/down arrows (reorder) → Save. Arrows rather than
drag: they are accessible and work without a client drag library. Store the layout per user. Preference: a new table
`books_home_layout(user_id uuid pk, cards jsonb, updated_at)` with RLS owner-only. That needs **one migration**
(add it to MIGRATIONS_TO_RUN.md). Until it is applied, the page falls back to the default order, so it never errors.
Pure `home-layout-core.ts` validates the card ids (unknown ids dropped, missing ids appended hidden), with tests.

**Speed rule:** each card is its own async server component inside `<Suspense>`, so one slow query never blanks the page.

---

## 16.6 Reports Center — PR-4 … PR-8

**Route:** `/admin/books/reports` (catalogue) and `/admin/books/reports/[id]` (one report).
**One shared toolbar** (pure `report-params-core.ts`): `from`, `to`, preset (This month / Last month / QTD / YTD /
Last year / Custom), `compare` (none / prior period / prior year / by month), `entity`, `basis` (GAAP / 280E where it
applies), and **CSV** + **Print** (print CSS, letter, page numbers). URL-driven, so every report is bookmarkable.
**Drill-down rule:** every amount links to *Transaction Detail by Account* filtered to that account and period, and every
transaction links to its journal → source document (`source_kind` + `source_ref`).

**Catalogue (left rail = QBO groups, R-3):**

| Group | Report | Status | PR |
|---|---|---|---|
| Business overview | Income Statement (P&L) — standard / by month / comparison / % of revenue / YTD vs prior | core exists → wrap | PR-4 |
| | Balance Sheet — standard / comparison / detail | core exists → wrap | PR-4 |
| | Statement of Cash Flows (indirect, ASC 230) | NEW core | PR-5 |
| | 280E Summary (deductible vs non-deductible by cost_class) | NEW view on P&L core | PR-4 |
| What you owe | A/P Aging Summary & Detail (0–30/31–60/61–90/90+) | NEW | PR-6 |
| | Unpaid Bills · Vendor Balance | NEW | PR-6 |
| Expenses & vendors | **Purchase Journal / Purchase History** (manifest + freight + bills by vendor) | NEW | PR-6 |
| | **Vendor Ledger** (bills, payments, running balance) — Sage R-2 | NEW | PR-6 |
| | **Payment History / Cash Disbursements Journal** | NEW | PR-6 |
| Sales & customers | Sales Summary by day/month (gross, discounts, net, tax) | NEW | PR-7 |
| | **Gross Sales vs Discounts & Loyalty** (order_lines regular vs paid) | NEW | PR-7 |
| | Sales by Category (inventory account) | NEW | PR-7 |
| Who owes you | Receivables Aging & Customer/Counterparty Ledger | NEW | PR-7 |
| Sales tax | Excise (32000) & Sales Tax (32100) Liability — collected, paid, owed | NEW | PR-7 |
| For my accountant | Trial Balance · General Ledger · Journal · Transaction Detail by Account · Account List · Bank Reconciliation | exist → link + toolbar | PR-4/PR-8 |
| Payroll | Payroll Summary · Tax Liability · Employer Cost · by Employee | **wait for 2027-01-01** | later |

**Each report = pure core (`src/lib/accounting/reports/<id>-core.ts`, unit tested with fixtures that tie to the cent)
+ thin store (one SQL read) + page.** Reports never write anything.

### Cash-flow method (PR-5, the only new accounting logic)
Indirect method from posted lines, by account range per 03c:
Operating = net income + depreciation (21900 change) ± Δ(12xxx, 20xxx, 30000–3xxxx current liabilities);
Investing = −Δ(21000–21800); Financing = Δ(loan accounts) − distributions/contributions (equity).
**Proof:** operating + investing + financing = Δ(10000–10900). If it does not tie, the report shows the difference and
refuses to look finished (same rule as the FS page). Then flip the FS page's cash-flow card from blocked to ready.

---

## 16.7 Fast draft approval — PR-2 (do this FIRST; it pays back daily)

Today: one button per draft; ~400 sale drafts/day possible (bible 00 N-03).

1. **Filter bar** on Waiting to Post: source kind (pos_sale, manifest, freight, vendor-pay, cash moves…), date range,
   amount range, "only balanced & routine".
2. **Checkbox per row + Select all (filtered)** → **Approve selected**. The server action loops over ids and calls the
   **existing** `approveAndPostJournal` for each one. Every database guard (period open, balanced, policy threshold,
   self-approval) still fires. It returns "N posted, M refused (reasons)". Cap: 200 per click. One audit row per journal
   plus one summary audit row (`books.drafts.bulk_approve`).
3. **Outlier flag** (pure `draft-outlier-core.ts`): a draft is flagged, and excluded from "Select all", when it is over
   the policy threshold, touches 20890 (unclassified) or a suspense account, is older than its period close, or is
   more than 3× the median amount for its source kind. Flagged rows need a single, deliberate approve (Intacct's
   second-look pattern).
4. **Group view:** "Today's register sales: 212 drafts, $X total, all balanced → Approve all 212".
5. **Not doing:** autoPost for anything (rule 3 stays: drafts only). Templates in `gl_posting_templates` stay an owner
   decision.

---

## 16.8 Slice order (one PR each; push after every one)

| PR | Slice | Migration? |
|---|---|---|
| PR-1 | This doc | no |
| PR-2 | Fast draft approval (16.7) | no |
| PR-3 | Nav regroup into nine modules (16.4) + `/admin/books` index stub | no |
| PR-4 | Reports Center shell + shared toolbar + P&L/BS/280E/TB/GL wrappers + CSV/print | no |
| PR-5 | Cash-flow core + report + unblock FS card | no |
| PR-6 | Vendors: AP aging, unpaid bills, purchase journal, vendor ledger, payment history + Vendor Center | no |
| PR-7 | Sales/receivables/tax: sales summary, gross vs discounts, receivables aging, tax liability | no |
| PR-8 | Books Home cards + customize (16.5) | **yes** — `books_home_layout` |
| PR-9 | Payroll reports | after 2027-01-01 |
| H-1…H-3 | Help consolidation (16.10) | no |

## 16.9 Anti-drift checklist (read before every presentation PR)

- [ ] Numbers come from **posted** gl lines (drafts appear only on Waiting to Post and its Home card).
- [ ] Every report has a tie-out (TB balances; BS: A = L + E; CF proof = Δcash). If it doesn't tie, it says so.
- [ ] Pure core + tests to the cent; the page is thin; no writes from reports.
- [ ] Every number drills to its transactions, and every transaction drills to its source.
- [ ] Same toolbar, same period presets, CSV + print on every report.
- [ ] Old hrefs keep working; nav icons unique; nav-gate entry for every new page.
- [ ] Payroll and crypto untouched; S6b on hold; rule 3 (drafts only) intact.
- [ ] Migrations listed in docs/MIGRATIONS_TO_RUN.md; Michael applies them.

---

## 16.10 Help lives on its own tab (owner request, 2026-12 — do AFTER presentation slices)

> Michael, verbatim: "add to the plan to move all educational and helper features to their own tabbed pages so the
> main info need is not lost in a sea of helper features. All help should be consolidated and easy to navigate and read.
> We can work on the organization of all that after we finish presentation and such."

**Rule from now on (every new books screen):** the work comes first: numbers, queue, form. Explanations, worked examples
("specimens"), mentors and lessons go **below the work, collapsed**, or on a **Help** tab. P2 already moved
`JournalSpecimen` below the queue on Waiting to Post.

**The later consolidation slice (H-1…H-3), after PR-8:**
1. **Inventory:** list every helper component on books pages (`*Specimen*`, `*mentor*`, `*-reading-*`, long intro
   paragraphs, "why" panels) with file:line, and decide for each: keep inline as a one-line hint, or move.
2. **One help hub:** `/admin/books/learn` becomes the single Help center, tabbed by module (same nine modules as the
   menu). Each tab collects that module's lessons, specimens and mentors, with a table of contents and search.
3. **Each screen gets a "Help ⓘ" tab/link** to its section of the hub (`/admin/books/learn?topic=<page>`), plus at most
   one plain sentence under the title. Nothing educational renders above the data.

This mirrors Sage 50 (task windows stay clean; help is F1 / the Help menu) and QuickBooks (in-product Help panel).
