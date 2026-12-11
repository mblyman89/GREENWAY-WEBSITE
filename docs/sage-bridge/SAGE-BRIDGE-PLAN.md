# Sage Bridge — strategy + slice roadmap (SB S0, recon only)

Owner (verbatim, abridged): "I will use Sage for another few months ... I need to start moving data from our
system to my Sage app ... vendor ids for non cannabis vendors and business vendors for paying expenses ...
types and categories ids ... sales ids ... tax ids ... import timecard hours ... see [Plaid] transactions in a
table, so I can assign chart of account numbers ... remember what I use so it can automate it ... assign a
vendor and a coa for the debit and credit side." Budget: ~80k tokens for the whole build.

## Principle
The Sage Bridge is a SEPARATE, export-only track. It never posts to the in-house ledger (gl_journals), so
nothing done for Sage disturbs the books we will switch to later. Every number exported is a Sage ID the
owner typed or imported — never guessed. Each export marks what it sent so nothing is sent twice.

## Recon — what already exists (verified in Supabase 2026-12-10)
| Need | Already built | Gap |
|---|---|---|
| Cannabis vendor IDs | `vendors.sage_vendor_id` + field on vendor page (0 filled) | owner fills |
| Purchases by line item | Purchases export (manifest lines → AP 30000, 20009) | none |
| Sales by day by type | Cash Receipts export: per day per bucket, 01-* customers, COGS via 07-* | review only |
| Type/category IDs | `sage_category_accounts` (7 buckets: customer IDs + sales/COGS/inventory GL) + `sage_category_map` (10 POS categories → bucket) on Reports → Accounting | clearer labels |
| Tax IDs | `accounting_settings.sales_tax_id_cannabis/other` + excise/sales tax GL | 3 agencies (WA_LCB01, WA_DOR01 state, WA_DOR02 local) need their own fields |
| Inventory adjustments | General Journal export | none |
| Plaid | `plaid_transactions` 8,145 rows (2024-10 → today), 11 accounts | no Sage table/assignments |
| Rules | `gl_account_rules` (in-house GL, 0 rows), `expense-classification-core` (merchant normalizer) | reuse normalizer only |
| Timecards | `time_punches` 203 rows (minutes, employee) | no Sage employee ID, no TIME.CSV |
| Non-cannabis / business vendors | `vendors` table (1,467) only cannabis licensees in practice | vendor kind + quick add |
| Sage COA list | upload of Sage reports exists (`sage_import_uploads`) | no stored Sage account list for dropdowns |

## Research — Sage 50 import facts used (docs/sage50-knowledge.md + Sage help)
- Import order: Chart → Employees → Vendors → Customers → Items; then GJ → Purchases → Sales → Payments → Cash Receipts → Payroll. Time tickets after employees.
- **Payments Journal** (PAYMENTS.CSV): vendor ID, date, check/ref #, cash account (credit), distribution GL (debit), amount. Best for vendor-tied bank withdrawals — keeps vendor history in Sage.
- **General Journal** (GENERAL.CSV): date, reference ≤20, # distributions, GL ≤15, amount (+debit/−credit). For bank items with no vendor (transfers, deposits, fees, owner draws).
- **Time tickets** (TIME.CSV, Premium+): Employee/Vendor=0, Recorded-by = Sage employee ID, unique Ticket # ≤20, date MM/DD/YY, Activity Item ID (an item of class 6 must exist in Sage), Customer/Job/Adm=3 (administrative), Pay Level 1–20, Has-been-used-in-Payroll FALSE, Manual/Timed Option=1, Duration HH:MM ≤23:59, Billing Type 1, Billing Status 2 (non-billable).
- Sales tax codes/agencies cannot be imported; they must already exist in Sage and are referenced by ID.
- No double quotes in text; duplicate invoice numbers are rejected; dates within the open fiscal years.

## Design
1. **`sage_accounts`** — the owner's Sage chart (account ID, description, type), loaded by uploading Sage's own CHART.CSV export. All COA pickers use it, so only real Sage accounts can be chosen.
2. **Vendors for expenses** — `vendors.vendor_kind` (`cannabis` default, `non_cannabis`, `business`) + a quick "Add expense vendor" (name + Sage vendor ID) on the Sage page; all kinds appear in accounting vendor dropdowns.
3. **Tax IDs** — `accounting_settings` gains state/local/excise agency IDs (WA_DOR01 / WA_DOR02 / WA_LCB01 seeded from the owner's real exports, editable).
4. **Bank → Sage cash account** — `plaid_accounts.sage_cash_account` (e.g. 10005-GRNWY checking).
5. **Bank transaction table** — `sage_bank_assignments` (one per plaid transaction: vendor, debit account, credit account, memo, status, exported batch). Credit defaults to the bank's Sage cash account for withdrawals (debit for deposits). Filters: unassigned / assigned / exported, account, date, search; bulk apply.
6. **Learning** — `sage_bank_rules` keyed on the normalized merchant (shared normalizer) + direction: on save the rule is created/updated; new rows are pre-filled from rules and shown as "suggested" until confirmed (bulk "accept suggestions"). Never auto-exported without the owner's confirmation.
7. **Exports** — bank: Payments Journal for rows with a vendor, General Journal for the rest; each export stamps `exported_batch` so a re-download can't double-import. Time: TIME.CSV from closed punches (one ticket per employee per day, Duration HH:MM), needs `employees.sage_employee_id` + Activity Item ID + Pay Level in settings.

## Slice roadmap (each: migration-free unless noted, lint + scoped tsc, self-tests, ledger entry)
| Slice | Scope | Migration |
|---|---|---|
| SB1 | Schema: sage_accounts, sage_bank_assignments, sage_bank_rules, vendors.vendor_kind, plaid_accounts.sage_cash_account, employees.sage_employee_id, tax agency + time-ticket settings | 0377 |
| SB2 | Sage setup page: CHART.CSV upload → sage_accounts; tax IDs; bank → cash account; employee Sage IDs; add expense vendor + kind | — |
| SB3 | Bank transactions table: filters, assign vendor/debit/credit/memo, bulk, rules learn + suggest | — |
| SB4 | Bank exports (Payments + General Journal) with batch stamping; pure core + self-tests | — |
| SB5 | Time tickets TIME.CSV export; pure core + self-tests | — |
| SB6 | Sales/tax polish (3 tax agency IDs into Cash Receipts) + owner how-to-import guide | — |

## Owner inputs needed (before SB2 testing)
1. Export **CHART.CSV** from Sage (File → Select Import/Export → General Ledger → Chart of Accounts → Export) and upload it in SB2.
2. Sage time tickets: confirm the Sage edition is Premium or higher, the **Activity Item ID** to use (e.g. `LABOR`; create an Activity-class item in Sage if none), and the **Pay Level** (usually 1 = Regular).
3. Each employee's **Sage employee ID**.
4. Which bank accounts map to which Sage cash account (e.g. checking 10005-GRNWY).

## Ledger
- SB0 (this file): recon + research + plan. No code.

---
## Build ledger
- **SB1 (0377)**: schema shipped.
  - New tables: sage_accounts (chart from CHART.CSV), sage_bank_rules (unique merchant_key + direction), sage_bank_assignments (one per Plaid txn, status confirmed/ignored/exported, exported_batch).
  - New columns: vendors.vendor_kind (cannabis/non_cannabis/business), plaid_accounts.sage_cash_account, employees.sage_employee_id.
  - accounting_settings gains sage_excise_agency_id (WA_LCB01), sage_state_tax_agency_id (WA_DOR01), sage_local_tax_agency_id (WA_DOR02), and sage_time_activity_item_id / sage_time_pay_level / sage_time_recorded_by.
  - PG check: scripts/recon/sage-bridge-0377-pg-check.sql.
- **SB2–SB6**: shipped as one PR (no migration).
  - New hub: `/admin/books/sage` (nav: Accounting → Sage Bridge). Tabs:
    1. Start here: a **live checklist** read from real data (chart loaded, banks mapped, activity item, employee IDs, bank lines to code, coded-not-sent), a "Next up" line, and the rhythm reminders.
    2. Setup: tax agency IDs, time-ticket Activity Item + Pay Level, bank → Sage cash account, employee → Sage Employee ID, "Add expense vendor", set any vendor's kind + Sage ID.
    3. Chart: upload CHART.CSV. Upsert into `sage_accounts`; accounts missing from a new file are marked inactive, never deleted. Feeds every account picker.
    4. Bank lines: Plaid lines (filter: needs coding / coded / sent / all, bank, dates). Rules suggest vendor + account + memo (pre-ticked); "Code" saves and learns one rule per normalized merchant + direction. Exported rows are locked.
    5. Downloads: bank Payments Journal (vendor with a Sage ID, money out) and bank General Journal (everything else). Preview, or "Download + mark sent" (batch stamp SB-YYYYMMDD-HHMM). TIME.CSV for a date range. Links to Reports → Accounting for sales/COGS/purchases.
    6. Import doctor + ask: paste a Sage import error and get a pattern-matched cause + fix (9 families); unknown errors go to the existing Sage advisor chat on the same tab.
    7. Guide: the setup guide summary.
  - Pure core: `src/lib/accounting/sage-bridge-core.ts` (22 self-tests, registered). Server store: `sage-bridge.ts`. Actions + export route under `src/app/admin/books/sage/`.
  - **SB6 tax finding (verified against Sage's Cash Receipts field list):** the receipt has one `Sales Tax ID` field (a Sales Tax **code**, ≤8 chars). There is no per-line agency field. The agencies (WA_LCB01 / WA_DOR01 / WA_DOR02) are attached to that code inside Sage. So the agency IDs are stored for guidance/doctor use, and the Cash Receipts export now warns when a tax code is longer than 8 characters.
  - Owner guide: `docs/sage-bridge/SAGE-SETUP-GUIDE.md` (summary model, no inventory items, fixed assets, investors, payroll, rhythm).

- **U5**: auto-import research → SAGE-AUTO-IMPORT-RESEARCH.md. No web API exists; the closest AccuPOS-style path is a Windows SDK agent that pulls approved batches. The agent is not built (owner approval plus a Sage app ID needed).

- **U1**: one Sage command center. The Reports → Accounting (Sage 50) UI moved into /admin/books/sage tabs: From Sage (chart + report uploads), Mappings, Sales & purchases (GJ + per-type downloads + daily preview), with the assistant inside the Import doctor. The old URL redirects (keeps its financials.view gate). Actions and routes stay in reports/accounting/* (journal-advisor test pins them) but now revalidate/redirect to the hub. ReportTabs, help, settings, integrations and the concierge now point to the hub.

- **U2+U3**: bank connection card (Plaid account, health, balance, last sync, mapped Sage cash account) on Start/Setup. Cash moves (register-cash deposit DR bank/CR cash on hand; transfer between checking accounts DR receiving/CR sending; change-fund withdrawal DR cash on hand/CR bank) export as **Cash Receipts** (`kind=bank-receipts`, Customer ID default TRANSFER). A transfer's out-half with a matching in-half (same amount and accounts, ≤3 days) is *paired*: not exported, but stamped with the receipts. The Downloads tab shows a DR/CR preview of all three bank files before download. Core: cashMoveKind, splitBankLines, buildBankReceiptsCsv (31 self-tests).

- **U4**: SAGE-IMPORT-WALKTHROUGHS.md (from-Sage downloads, one-time Sage setup, per-import field lists/needs/notes, failure recovery). In-app Walkthroughs on the Guide tab read the real *_HEADER constants, so field lists can't drift. Advisor knowledge gained "CASH MOVES AS CASH RECEIPTS".

### A4 — Sage sample-export setup check (done)
- New report kinds `sample_receipts|purchases|payments|gj|vendors|time` (no migration; report_kind is free text).
- Pure `src/lib/accounting/sage-sample-core.ts` `analyzeSageSample()` compares an export from the owner's own Sage company with our builder headers: missing columns, relative order (Sage maps by position), date shape, reference length, signs, GJ balance per Date+Reference, IDs in use. 11 self-tests (floor 11).
- Hub "From Sage" tab: instructions card; CHECK lines amber, OK green.

### A2 — Sage agent back office (done)
- Migration 0378: `sage_agent_devices` (sha256 token), `sage_agent_jobs` (kind journal|receipts, CSV, per-entry results). KEEP on factory reset. pg-check `scripts/recon/sage-agent-0378-pg-check.sql`.
- Pure `sage-agent-core.ts`: parse OUR Sage CSVs into SDK entries (journal amounts pass through, +debit/−credit; receipt sales-line amounts are flipped to positive and `total` = sum, so the agent can compare against Sage's computed receipt.Amount before Save), `mergeResults` (a posted entry never flips back), `agentFixHint` (in-app fixes). 15 self-tests.
- `POST /api/sage-agent/next` (heartbeat + compare-and-set claim; stale claims re-handed after 20 min) and `POST /api/sage-agent/report`. Bearer key, no CORS, no-store.
- Hub tab "7b · Sage agent": pair (code shown once), approve batch (sales GJ / cash receipts / adjustments / bank GJ / cash moves), batch list with Retry (skips posted entries), Cancel, CSV download and per-error "How to fix".
- Bank batches are stamped exported only after they are queued.

### A3 — Greenway Sage Agent (Windows) (done, awaiting owner test)
- `tools/sage-agent/GreenwaySageAgent.cs` (single file, C# 5, x86, .NET Framework 4.x WinForms tray app) + `build.bat` (Windows' own csc.exe, references Sage.Peachtree.API(.Resolver).dll from the Sage install) + `README.md` (Sage setup, approval, first test, failure table).
- SDK usage verified against a reflection dump of Sage.Peachtree.API 2026.0: Resolver.AssemblyInitializer.Initialize first; Begin → CompanyList → VerifyAccess/RequestAccess → Open; GeneralJournalEntryFactory.Create/AddLine/Save; ReceiptFactory.Create/AddSalesLine/Save; AccountFactory/CustomerFactory List()+Load(); Close+End after each batch. Compiled clean against matching stubs (mono, C# 5, x86); real-DLL build happens on the server.
- Safety: posts only approved jobs; receipt total checked vs Sage's computed Amount before Save; per-entry local ledger (posted.txt) + server `done` flags prevent double posting; key DPAPI-protected; backoff on outages; runs as the signed-in user (HKCU Run).

### UX1 — per-tab help + "where do I upload" map (DONE)
- `src/app/admin/books/sage/tab-help.tsx`: `TAB_HELP` (what this is / what it does / what you do / tip) rendered by `<TabHelp>` on every tab; `<UploadMap>` on tab 2 lists every file that comes FROM Sage, its Sage menu path and the Report type to pick.
- New upload kinds: employee_list, vendor_list (analyzed in UX2), fs_* statements and form_* Sage forms (UX5).

### UX2 — fill Sage IDs from Sage Employee / Vendor List exports (DONE)
- Pure `sage-lists-core.ts` (13 tests): header-by-name parse, name keys ("Last, First", initials, LLC/Inc noise), one-to-one matching (existing Sage ID wins; ambiguous names are left for a human), upload findings.
- `sage-lists.ts`: preview from the newest `employee_list` / `vendor_list` upload; `applySageList` recomputes the match server-side and saves ticked rows only. Employees: update `sage_employee_id` on a matched row (never insert; logins-are-not-employees writer count is now 11). Vendors: link matches; add missing non-01- vendors as draft business (03-) or non_cannabis. Cannabis 01- vendors are never auto-created.
- Setup tab: `<SageListsSection>` with instructions, a status per row, and checkboxes.

### UX3 — payroll hours the simple way (DONE)
- Pure `totalHoursByEmployee` in sage-bridge-core (floor now 32). `loadHoursSummary(from,to)` uses the same closed work punches as TIME.CSV.
- `hours-section.tsx` on tab 7 shows total decimal hours per employee to type into Sage Payroll Entry (Option A), and explains time tickets (Option B: Pay Method "Hourly – Time Ticket Hours"), what Sage withholds, and the WA 40-hour overtime check.

### UX4 — advisor knowledge: liabilities, garnishments, equity, chart (DONE)
- SAGE50_KNOWLEDGE gained: credit cards and loans (account types, principal/interest split, beginning balances, 280E note); garnishments and child support (after-tax deduction field, negative amount, liability account, remittance, CCPA limits); owner equity by entity type (contributions, draws gets-closed, owner loans as liabilities, S-corp reasonable salary); chart-of-accounts improvement checklist; a statement/form review checklist.

### UX5 — financial statement + Sage form uploads (DONE; comparison with ours = later)
- Upload kinds fs_balance_sheet / fs_income_statement / fs_cash_flow and form_payroll_register / form_941 / form_w2 / form_other (added in UX1).
- Pure `sage-statements-core.ts` (11 tests) reads rows by label and takes the rightmost money cell (ignores % columns). Balance sheet: balances, leftover Beginning Balance Equity, negative cash/inventory/payables, suspense/undeposited. Income statement: COGS %, GP tie, misc over 2%, draws in expenses. Forms: gross, FIT, Social Security ≈6.2/12.4%, Medicare ≈1.45/2.9%.
- The findings feed the assistant context, and a violet "Get advice" card on tab 2 explains the flow. NEXT (not built): a side-by-side of Sage's 941/W-2/register against the back office payroll reports.

### WA1 — Washington quarterly comparisons: ESD, Paid Leave, WA Cares, L&I (DONE)
- Recon first: the four WA returns, the ESD/Paid Leave upload CSVs and the EAMS confirmation view were already built (`wa-quarterly-core`, `/admin/books/wa-quarterly`, `/sheet`, `/confirmation`). The per-paystub Sage compare was already built (`sage-compare-core`, `/admin/payroll-center/compare`), and the 941 already records filed totals (0204). The missing piece was a quarter-level WA comparison, so only that was added.
- Home: `/admin/books/wa-quarterly` (the page that computes the returns), in a new "Compare with Sage, or with what you filed" panel, #wa-compare.
- Pure `wa-compare-core.ts` (16 tests): 13 lines (gross, taxable, headcount, hours, UI, EAF, ESD total, PFML employee/employer, WA Cares, L&I employee/employer/premium). "Ours" is read off `buildWaQuarter` only. Tolerances: counts exact, ESD/L&I 2¢, PFML/WA Cares 5¢. A hint for each "off" line.
- Migration 0379 `wa_quarter_comparisons` (year, quarter, source sage|filed, figures jsonb; service role only; factory-reset KEEP, keep count 236). pg-check `wa-compare-0379-pg-check.sql`.
- Store + `saveWaComparisonAction` (requireBooksAccess, audited, refuses the whole save on any bad cell).

### PS1 — Form 940 and W-3 comparisons (migration 0380)
- `annual-compare-core.ts` (pure, 15 tests) + `annual-compare-store.ts` + shared `components/admin/books/AnnualComparePanel.tsx` (+ `annual-compare-actions.ts`, books access, audited `payroll.annual_compare.save`).
- Rendered at the bottom of `/admin/books/form-940` and `/admin/books/form-w2` (the pages that compute those returns). Ours = buildForm940 lines / buildW3 totals; cell parsing reused from wa-compare-core.
- Migration 0380 also adds the employee fields (PS2) and `employee_sage_accounts` (PS3).

### PS2 — Employee contact & personal details (0380)
- `staffing/employee-profile-core.ts` (pure, 15 tests). Card `EmployeeProfileCard.tsx` on `/admin/staffing/employees/[id]` (the employee file), action `updateEmployeeProfileAction` (staffing.manage, audit stores field names only).
- Fields follow Sage Maintain Employees: address (+ line 2), phones, e-mail, birth date, type, last raise; plus preferred name, emergency contact, voluntary EEO gender/ethnicity. logins test write count 12.

### PS3 — Per-employee Sage payroll accounts (0380)
- `accounting/sage-payroll-accounts-core.ts` (pure, 18 tests): Sage Employee Fields / Company Fields for a WA employer, chart-based suggestions, §280E risk note from the labor role (0188).
- Sage hub tab `4b · Payroll accounts` (`payroll-accounts-section.tsx`), store fns in `sage-bridge.ts`, `saveEmployeeSageAccountsAction` (financials.view, audited). Sage-side setup only; the ledger keeps using labor roles.
- Advisor knowledge: per-employee payroll accounts, employee record, 940/W-3 comparison.

## MP1 — Mappings tab upgrade (no migration)

- New home `src/app/admin/books/sage/mappings-section.tsx` (moved out of hub-sections.tsx); brain `src/lib/accounting/sage-mappings-core.ts` (pure, 31 self-tests, floor 30).
- Readiness scoreboard (chart, store accounts, buckets, categories, banks, employee IDs, 4b payroll accounts, expense vendors, tax agency IDs) with links to the fixing tab.
- Every category auto-listed: Types registry + live menu facts (`listLiveCategoryCounts`) + saved map rows, empty box when unmapped, keyword/detailed-bucket suggestion; bulk save `saveCategoryMapBulkAction` (only changed rows, optional "fill with suggestions", remove saved row). Suggestions never saved silently.
- Account check: every store/bucket/GL id checked against `sage_accounts` (exists, active, Sage account type), suggestion from the chart; chart datalist on every G/L box of the existing forms (`chartListId` prop).
- Fix: `getSageCategoryAccounts` dropped owner-added 0092 buckets (`isSageBucket` knows only the seven); now `isValidBucketKey`.

## AL1 — Sage alignment plan in the advisor (no migration)

- Tab 8 (Import doctor + ask) now opens with "Get Sage in line with the back office, step by step": `src/app/admin/books/sage/alignment-plan.tsx`, loader `src/lib/accounting/sage-alignment.ts`, pure planner `src/lib/accounting/sage-alignment-core.ts` (20 self-tests).
- Evidence = newest uploads (CHART via sage_accounts, Vendor/Employee lists, Receive Money sample customers, Payroll Register headers) vs back office (buckets, store accounts, bank cash accounts, 4b payroll account IDs, vendors, employees, tax IDs, categories). DO only when an upload proves it is missing; CHECK when no upload can prove it.
- Steps grouped by Sage screen (Chart of Accounts, Customers, Sales Taxes, Vendors, Employees/Default Payroll Fields), then back-office gaps, then optional "more detail": live categories sharing a standard bucket get proposed account trios in the owner's numbering (next free IDs, skipping the chart) + 01-/07- customers.
- The plan text is added to the advisor chat context so it can walk through any step.

### SH1 — Sage history learning + real export headers (shipped)
- Fixed "missing columns": Sage's real field names are `Invoice/CM #` (Purchases), `Detailed Payments` (Payments) and `Manual/Timed Option` (Time Tickets); our headers/checks now use them.
- Sample checker: empty files, header-only GJ/Time exports (INFO, not error) and Expense Tickets misfiled as Purchases are recognised.
- Excel (.xlsx) uploads are now parsed (trial balance / GL summary give CPA balance findings); "Re-read all uploads" button on tab 2 (`reanalyzeSageUploads`).
- NEW `sage-history-core.ts` (pure, 18 tests) + `sage-history.ts`: matches Sage Payments/Receipts history to Plaid lines → proposes bank→Sage cash account, bank rules, employee payroll accounts (from Employee List). Shown on tab 4 (`history-section.tsx`), applied only on approval (`applyHistoryAction`, audited).
- Advisor (`sage-alignment-core.ts`, 24 tests): new steps for General Journal, Time Tickets (Premium, HOURS item, Pay Method), receipt payment methods, CPA balance clean-up; suggests reusing existing 05- customers for cash moves.

### SP1 — Employee/vendor details from Sage, credit cards, mapping suggestions, go-live audit (done)
- `sage-profile-core.ts` (pure, 19 tests) + `sage-profile.ts`: reads the full Sage Employee List and fills only BLANK back-office profile fields (address, phones, e-mail, DOB, gender…) plus a null sage_employee_id, for ticked rows. W-4 filing status/steps, hourly rate, hire date, SSN last 4 and active status are compared and shown as "Check" guidance and never written. Sage-missing fields and "active here but not in Sage" are listed. Tab 3 → "Employee details from Sage" (`employee-sync-section.tsx`, `applyEmployeeFillsAction`, audit `sage.employee_details_filled`). Employees write-site count 13 → 14.
- Vendors: 01- cannabis, 02- non-cannabis, 03-and-above business. New and linked vendors get blank phone/e-mail/website/billing address from the Vendor List; inserts are batched. Tab 3 has an "Add all 03-and-above vendors" button (`addGroup3PlusVendorsAction`, audit `sage.vendor_group3_added`).
- Credit cards: `splitBankLines` pairs card payments (DR card / CR bank) and never turns card lines into receipts. Tab 3 labels credit cards "liability account". Alignment step "cards" proposes a 37xxx Other Current Liabilities account per Plaid card, flags AP-typed card accounts and compares balances.
- Mappings: empty category boxes and empty store-account (gl_*) boxes are pre-filled with Sage-chart suggestions (sky border; not saved until submitted).
- PDF form uploads are read as text (label/amount rows); the "forms" step compares gross wages/federal withholding across uploaded 941/W-2/W-3 forms.
- Alignment: new steps for people, 03+ vendors, forms and an 11-item go-live audit (chart, store accounts, cash, cards, cannabis vendor IDs, employee IDs, payroll accounts, activity item, categories, bucket customers, TB nets to zero).

## Standing requirements (do not drift)
- Massive hand-holding: every Sage step has its menu path on screen.
- The Start-here checklist must stay **data-driven** (no typed status).
- Error recovery: the doctor plus the advisor. New error families go in `diagnoseImportError` and in docs/sage50-knowledge.md §Import errors.
- No Sage inventory items, ever (summary model). COGS comes from back-office lot costs.
- Nothing auto-posts. Exports are stamped. Exported rows are locked.
- Pinned (owner hold): non-cannabis brand_id work (S6b).
