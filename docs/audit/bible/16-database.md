# Audit chapter 16: Database locks and guards

> **Read live:** 12/24 and 12/25/2026 (UTC), code at `d618d52` (same product code as main `89e3eb5`).
> **Evidence names** such as `s3_tie1` are queries in [`evidence/queries.md`](evidence/queries.md).
> **Fix cards are generated.** Edit `findings.json`, then run `node scripts/audit-bible/findings.cjs`.

## 1. What this chapter covers

Row security, grants, functions that run with full rights, and the triggers that protect the ledger. This is the last line of defence: it still holds when the app has a bug.

## 2. How it works, with anchors

```
request with public key (anon)      ─┐
request with a staff login (authenticated) ─┤──► GRANT on table ──► row policy (RLS) ──► trigger ──► row
request from our server (service_role) ─┘        (skips RLS)                     (still fires)
```

| Lock | Where | Note |
|---|---|---|
| `is_staff()` | migration 0001 | True for ANY active profile, whatever the role |
| `is_admin()`, `is_manager()`, `is_owner()` | 0001 and later | Role checks |
| Posted entries cannot change | `gl_guard_posted_journal`, `gl_guard_posted_lines` (0172, latest in 0238) | Gaps: GW-088, GW-089 |
| Owner gate inside ledger functions | 0392 | A signed-in caller must be the owner; the server has no user id and passes |
| Append-only trails | `gl_guard_audit_append_only`, `gl_override_log_is_append_only`, `gl_guard_template_changes_append_only` | |
| No manual entry to controlled accounts | `gl_guard_inventory_manual`, rule 6 in `gl_post_journal` | |
| Shareholders always total 100% | `gl_assert_ownership_sums`, `gl_assert_roster_not_empty` | |

**Sizes on 12/24:** 382 tables, all with row security on. 73 have no policy, which means nobody but the server can read them (correct). 122 have a policy that gives every staff login full write (GW-072). 52 give it to admins. About 259 tables still grant insert, update and delete to the public role; row security stops it today, but the grant should not be there.

## 3. What was checked

| Check | Result | Evidence | Verdict |
|---|---|---|---|
| Migrations applied | 0001 to 0392 all applied; 0393 not run (its pull request is on hold) | live schema compared with every migration file | Pass |
| Row security is on everywhere | 382 of 382 | `s2_policies` | Pass |
| Public key cannot read private tables | No anon read policy on private tables; loyalty_signups accepts inserts by design | `s2_policies` | Pass |
| Staff logins cannot write directly | They can, on 122 tables. Proven on the local copy | `s2_policies`, `s2_userwrites` | **Finding** GW-072 |
| Admin cannot become owner | He can. Proven on the local copy | `s2_adminpol`, `s2_staffprof` | **Finding** GW-073 |
| Posted lines cannot move | They can, to a draft. Proven on the local copy; re-read in the newest definition 12/25 | `s2_trg` | **Finding** GW-088 |
| Reference fields on posted entries cannot change | Five can | local copy | **Finding** GW-089 |
| Functions with full rights check the caller | Six read-only audit or date helpers do not check; they return no private data. The rest check or are triggers | `s2_funcs` | Pass |
| `inventory_audit_claim` checks the role | Yes. An earlier note suspecting it was wrong | `s2_counter` | Pass |
| Files are protected like tables | Staff logins can delete certificates and read Sage uploads; the bank authorization folder held | `cov_buckets`, `cov_storpol` | **Finding** GW-123 |
| Staff can read only what they need | 193 tables are open to every staff login, some with birthdays and patient numbers | `cov_tables`, `cov_cols` | **Finding** GW-126 |
| New migrations run only by the owner | Automatic deploy is on | Supabase dashboard | **Finding** GW-066 |

## 4. What is right (do not break it)

- Row security is on for every table, and tables without a policy fail closed.
- The ledger's rules live in the database, not only in the app: balance, open period, company match, active accounts, control accounts.
- `audit_logs` can be read by the owner only.
- Factory reset demands a typed phrase and acknowledges WAC 314-55-087.

## 5. Findings and fix cards

<!-- FINDINGS:START (generated from findings.json by scripts/audit-bible/findings.cjs) -->

### 🔴 GW-066: Supabase runs new database files by itself when code is merged

**Status:** FIXED (owner turned the switch off 12/25; the check on #2054 reads "skipped")

**Anchors**

- `supabase/migrations`

**What happens.** The Supabase project has 'Deploy to production' turned on for the main branch. A migration file that reaches main can run on the live database without the owner pressing anything.

**Why it matters.** The owner's rule is that only he runs migrations. A file merged for later review could change live tables at once.

**Proof.** Seen in the Supabase dashboard 12/24. On 12/25 the live migration check showed 0001 to 0392 applied and only 0393 (still in a draft pull request) missing.

**Fix**

1. Owner turns the switch off.
2. Until then, do not merge any pull request with a migration unless the owner has already run it. #2042 waits for this.

**Owner does.** Supabase, Project Settings, Integrations, GitHub: turn 'Deploy to production' off.

---

### 🔴 GW-072: Any staff login can change or delete sales, inventory and other records directly in the database

**Status:** FIXED (PR #2050, merged in #2054); works once migrations 0393 to 0396 are run

**Anchors**

- `supabase/migrations/0001_slice1_foundation.sql:133` · `is_staff`
- `orders_staff_all` (database)
- `supabase/migrations/0007_slice7_orders.sql:173` · `orders_staff_all`

**What happens.** 122 tables have a policy that lets any active staff profile read, add, change and delete rows (`for all using (is_staff())`). `is_staff()` is true for every active profile, including readonly. The app's own screens check permissions, but the public database key is in the browser, so a signed-in person can skip the screens.

**Why it matters.** A cashier's login could delete an order, change its total, or edit an inventory count, with no permission check and usually no audit row. An auditor would call this a missing control over the sales records themselves.

**Proof.** PROVEN on the local copy of the schema: a readonly profile updated and then deleted an order. Live policy list (s2_policies) shows 122 ALL policies on is_staff and 52 on is_admin. Scan of the code (s2_userwrites): signed-in clients only need to write gl_opening_balances, inventory_audit_sessions and inventory_audit_lines. Everything else writes through the server key.

**What a fix touches.** Opening balances screen, inventory audit screen, and any browser code using the anon client. Realtime subscriptions need SELECT only.

**Fix**

1. One migration, written as a loop over pg_policies: for each `for all ... is_staff()` policy, drop it and create `for select using (is_staff())` with the same name plus `_read`.
2. Revoke insert, update, delete, truncate on all public tables from anon and authenticated. Grant back only the three tables above, plus loyalty_signups insert for anon if it is still used.
3. Leave service_role as is, except for the truncate change in GW-089.
4. Before writing it, re-run the user-write scan: `node scripts/audit-bible/scan.cjs` and look for a session client followed by insert, update, upsert or delete.
5. Add a selftest that fails when a new migration creates a `for all using (is_staff())` policy.

**Tests that must fail before the fix**

- Local Postgres: readonly and manager sessions cannot update or delete an order, a lot, or a drawer session.
- The three needed writes still work.
- Every page still loads (reads unchanged).

**Owner does.** Run the migration when it is ready. Nothing before that. Do not give logins to anyone you do not trust.

---

### 🔴 GW-073: An admin can make himself owner

**Status:** FIXED (PR #2050, merged in #2054); works once migrations 0393 to 0396 are run

**Anchors**

- `staff_admin_write` (database)
- `supabase/migrations/0001_slice1_foundation.sql:175` · `staff_admin_write`

**What happens.** The policy on staff_profiles lets an admin change any row, including the `role` on his own.

**Why it matters.** It defeats the rule that financials are owner-only. Every ledger guard trusts that role.

**Proof.** PROVEN on the local copy: an admin session set its own role to 'owner'. Live: 1 active admin.

**What a fix touches.** src/app/admin/users/actions.ts, session bootstrap (GW-086).

**Fix**

1. Replace the policy: SELECT only for sessions; role changes go through the server action, which already checks who is asking.
2. Add a trigger: a role may only be changed to or from 'owner' by an owner or by the service role.
3. Same treatment for any table that grants authority (ACH approvers, cash custodians).

**Tests that must fail before the fix**

- Admin sets own role to owner: refused.
- Owner promotes someone in Users: works.
- First-time bootstrap still works.

---

### 🔴 GW-088: A posted ledger line can be moved to another entry

**Status:** FIXED (PR #2050, merged in #2054); works once migrations 0393 to 0396 are run

**Anchors**

- `supabase/migrations/0209_factory_reset.sql:138` · `gl_guard_posted_lines`

**What happens.** The guard on ledger lines looks only at the NEW journal number when a line is changed. If a posted line is moved to a draft entry, the new number is a draft, so the guard lets it go. The posted entry is then short a line.

**Why it matters.** The one promise of the ledger is that posted entries never change. This breaks it. It needs the server key or a bug to happen, not a staff login.

**Proof.** PROVEN on the local copy 12/24: a line left a posted journal. Live integrity check the same day: 0 unbalanced journals, so it has not happened.

**Fix**

1. In gl_guard_posted_lines, on UPDATE and DELETE check OLD.journal_id as well as NEW.journal_id. Refuse if either is posted, reversed or in a closed period.

**Tests that must fail before the fix**

- Move a line from posted to draft: refused.
- Move a line between two drafts: allowed, and both re-balanced.
- Delete a posted line: refused.

---

### 🔴 GW-123: Any staff login can delete lab certificates and state records, and can read the Sage payroll uploads

**Status:** FIXED (PR #2050, merged in #2054); works once migrations 0393 to 0396 are run

**Anchors**

- `coa_bucket_staff_write` (database)
- `intake_docs_staff_write` (database)
- `pos_raw_staff_write` (database)
- `sage_imports_staff_write` (database)
- `medforms_bucket_staff_write` (database)

**What happens.** File storage has its own rules, separate from the tables. Seven private or public folders let every active staff login, including read-only, add, change and delete files: lab certificates (coa), delivery paperwork (intake-docs), old register data (pos-raw), Sage uploads (sage-imports), medical forms, media and announcer sounds. The Sage folder should be owner only.

**Why it matters.** Lab certificates and delivery paperwork are records the state can ask for, for five years. One bad or stolen login could erase them. The Sage folder holds the owner's own accounting files, which staff must not see.

**Proof.** Live storage rules read 12/25 (`cov_storpol`): `is_staff()` on SELECT and ALL. Files at risk: 7,486 certificates, 586 intake documents, 20,098 register files, 20 Sage files. PROVEN on the local copy: a read-only profile listed a Sage file, renamed a certificate, and deleted both. The bank authorization folder (ach-docs) held: the same login could not see or delete it.

**What a fix touches.** A migration on storage.objects. Browser uploads that use a signed link do not need these rules; check each `.storage` call first (`atlas/`, search `storage:`).

**Fix**

1. In one migration, drop the staff write rule on every folder. The server key does the writing.
2. Change `sage-imports` reads to `is_owner()`.
3. Keep staff read on coa and intake-docs only if a screen reads them with the person's own login. Otherwise drop it too.
4. Ship it with GW-072; it is the same mistake in a second place.

**Tests that must fail before the fix**

- As readonly, on the local copy: delete from coa affects 0 rows.
- As manager: select from sage-imports returns 0 rows.
- As admin: uploading a certificate from the screen still works.

**Owner does.** Run the migration when it is ready. Until then, only give logins to people you trust.

---

### 🟠 GW-087: Sick leave requests and the inbound email log can be read by any signed-in account

**Status:** FIXED (PR #2050, merged in #2054); works once migrations 0393 to 0396 are run

**Anchors**

- `supabase/migrations/0198_sick_leave_and_garnishments.sql:97` · `sick_leave_requests`
- `supabase/migrations/0062_inbound_email_log.sql:1` · `inbound_email_log`

**What happens.** Both have a read policy for `authenticated`, which means any account in the login system, not only active staff.

**Why it matters.** Sick leave reasons are private employee information. The email log holds vendor and state mail.

**Proof.** Live policy list 12/24. If public sign-up is on in Supabase, a stranger could create such an account. UNVERIFIED: the sign-up switch.

**Fix**

1. Change both to is_manager() (or the employee's own row for sick leave).
2. Search every policy for `auth.role() = 'authenticated'` or `to authenticated using (true)` and list each with a reason.

**Tests that must fail before the fix**

- A login without a staff profile reads zero rows from both.

**Owner does.** Supabase, Authentication, Sign In / Providers: confirm 'Allow new users to sign up' is off.

---

### 🟠 GW-126: Every staff login can read customer birthdays, patient numbers and the Sage upload summaries

**Status:** FIXED (PR #2050, merged in #2054); works once migrations 0393 to 0396 are run

**Anchors**

- `medical_exempt_sales` (database)
- `patient_auth_staff_all` (database)
- `sage_import_uploads_staff_read` (database)
- `sage_chat_messages_staff_read` (database)

**What happens.** The read rule on 193 tables is 'any active staff', which includes the content editor and read-only roles. Most are shop data. These are not: `customers` and `orders` (birthdays), `loyalty_signups` (birthdays and unsubscribe tokens), `patient_authorizations` and `medical_exempt_sales` (patient numbers), `sage_import_uploads` and `sage_chat_messages` (the owner's accounting files and questions).

**Why it matters.** Private customer and medical data should be seen only by people who need it. Accounting is owner only by your decision.

**Proof.** Live rules and columns read 12/25 (`cov_tables`, `cov_cols`). The GW-072 fix as first written would keep this read access, so it needs its own step.

**Fix**

1. In the GW-072 migration, give these tables narrower read rules: owner for the two Sage tables, manager for customers and medical.
2. Check that no browser code reads them with the person's own login before narrowing.
3. Review the full list of 193 in the same slice, using `coverage.csv` pass 1.

**Tests that must fail before the fix**

- As content editor on the local copy: 0 rows from patient_authorizations, customers and sage_import_uploads.
- The register can still find a member by phone.

---

### 🟠 GW-127: The security migration 0392 is live, but its file is not on the main branch

**Status:** FIXED (PR #2050, merged in #2054); its file reaches main with that PR

**Anchors**

- `supabase/migrations/0391_discard_draft.sql`
- `docs/MIGRATIONS_TO_RUN.md`

**What happens.** Migration 0392 was run by the owner and is working. Its file exists only on the `attachments-1` branch, inside pull request #2042, which is on hold. The main branch stops at 0391.

**Why it matters.** A database rebuilt from main, or a test copy made from it, would be missing the lockdown of employee data. The next person would also reuse the number 0392.

**Proof.** Read 12/25: `git ls-tree` on main ends at 0391; the file was found in commit a68c8e0 on `attachments-1`. Live functions and rules match the 0392 text.

**Fix**

1. Bring the 0392 file, its check script and its row in MIGRATIONS_TO_RUN.md to main in their own pull request, without 0393.
2. It is written to be safe to run twice, so the automatic deploy (GW-066) would do no harm. Still, turn that switch off first.

**Tests that must fail before the fix**

- `ls supabase/migrations` on main shows 0392.
- A local copy built from main matches the live rules.

**Owner does.** Turn off 'Deploy to production' first (GW-066).

---

### 🟡 GW-089: Some reference fields of a posted entry can still be edited, and three books tables can be emptied by the server key

**Status:** FIXED (PR #2050, merged in #2054); works once migrations 0393 to 0396 are run

**Anchors**

- `gl_guard_posted_journal` (database)
- `line_fingerprint` (database)

**What happens.** The guard on posted entries protects amounts, date and status, but not source_ref, idempotency_key, assumption_note, intercompany_ref or line_fingerprint. The service role also has TRUNCATE on audit_logs, gl_journals and gl_journal_lines. Row triggers do not fire on TRUNCATE.

**Why it matters.** Changing source_ref or the idempotency key would let the same sale post twice, or hide where an entry came from.

**Proof.** PROVEN on the local copy for the five fields. Grants read live (s2_auditpriv).

**What a fix touches.** Factory reset uses DELETE or TRUNCATE on test data. Check factory-reset-core.ts and reset-upgrade-sql.ts first.

**Fix**

1. Add the five columns to the immutable list.
2. Revoke truncate on audit_logs, gl_journals, gl_journal_lines, gl_accounts and gl_periods from service_role; add a statement trigger that refuses TRUNCATE.

**Tests that must fail before the fix**

- Each of the five columns: update on a posted row is refused.
- TRUNCATE is refused.

<!-- FINDINGS:END -->

## 6. Not checked, or only partly

- **Views:** definitions listed (`s2_views`); not each one tested with a manager login.
- **Storage folders:** the 21 rules were read and the staff rules tested on the local copy (GW-123). Signed upload links were not tested on the live site.
- **Every trigger tried with bad data:** only the ledger guards were tried. The other 240 or so were matched to their functions, not exercised.

## 7. What SHOULD never happen

- A staff login changes or deletes a sale without going through the app.
- A posted entry loses, gains or changes a line.
- Anything empties `audit_logs`.
- A migration runs that the owner did not press.
