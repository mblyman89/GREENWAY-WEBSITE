# Migrations to run manually (Supabase SQL editor)

> Per the standing rule, migrations are applied **manually by the owner** in the
> Supabase SQL editor. Every migration below is **idempotent** — safe to paste
> and re-run. Run them in numeric order. Check each off after running.

## Command Center Enhancements (Batch 2+)

- [ ] **`supabase/migrations/0054_trade_samples.sql`** — Slice 71 (item 6).
  Adds `public.trade_sample_settings` (singleton: enforce/hard_block + WAC
  314-55-096 quarterly caps and per-unit size caps) and
  `public.trade_sample_events` (the incoming/outgoing sample ledger). RLS:
  staff read; admin write settings; staff all on events. No data backfill
  needed — the settings row is seeded with statutory defaults on insert.
  **Until this is run, `/admin/compliance/samples` will show default caps and
  cannot persist events.**

- [ ] **`supabase/migrations/0055_flux_credentials.sql`** — Slice A (item 19).
- [ ] **`supabase/migrations/0056_kb_notes.sql`** — Slice 75 (item 14): owner-uploaded KB reference notes.
- [ ] **`supabase/migrations/0057_payroll_ach.sql`** — Slice B (item 20): manual-entry
  payroll → NACHA ACH. Adds `bank_routing` / `bank_account_number` /
  `bank_account_type` to `public.employees`; a singleton
  `public.ach_company_settings` (destination routing/name, immediate origin,
  company name/id, originating DFI, entry description default `PAYROLL`);
  `public.payroll_runs` (label, pay_date, status, total_*_cents, entry_count,
  nacha_filename, file_id_modifier, generated_at, notes); and
  `public.payroll_run_lines` (per-employee net/gross/taxes/deductions cents +
  banking snapshot). RLS: `ach_company_settings` staff-read/admin-write;
  `payroll_runs` + `payroll_run_lines` admin-only. No data backfill.
  **Until this is run, `/admin/payroll` cannot save the ACH company block, any
  employee banking, or generate a NACHA file.**
- [ ] **`supabase/migrations/0058_webauthn_passkeys.sql`** — Slice D (item 22):
  biometric (Face ID / Touch ID) sign-in. Adds `public.webauthn_credentials`
  (passkey bound to an `auth.users` id: Base64URL id, COSE public key bytea,
  counter, device_type, backed_up, transports CSV, label, last_used_at) and a
  short-lived `public.webauthn_challenges` table (service-role only). RLS:
  credentials owner-read/rename/delete (inserts via verified service-role only);
  challenges have NO policies (service-role only). No data backfill.
  **Until this is run, the "Add passkey" button on Settings → Security and the
  "Sign in with Face ID / Touch ID" button on the login screen will error.**
  Adds three columns to the existing `public.integration_credentials` singleton
  (`flux_api_key`, `flux_endpoint` default `flux-2-max`, `flux_base_url`) for the
  Black Forest Labs FLUX 2 image pipeline. RLS is inherited from migration 0053
  (admin read/write). No data backfill — the empty row already exists.
  **Until this is run, the FLUX API-key field on Settings → Integrations has
  nowhere to save, so "Generate with FLUX 2" stays disabled.**

- [ ] **`supabase/migrations/0059_intake_lot_disposition.sql`** — Slice 81
  (Batch 2d #1 + #4): CCRS-compliant partial acceptance / reject-at-dock. Adds to
  `public.inventory_lots`: `disposition` (`pending|accepted|rejected_at_dock`,
  CHECK-guarded), `reject_reason`, `reject_reason_code`, `dispositioned_by`,
  `dispositioned_at`; backfills existing active/sold/recalled lots to
  `disposition = 'accepted'`. Adds to `public.inbound_manifests`:
  `accepted_lot_count`, `rejected_lot_count` (both default 0). No CHECK on
  `inbound_manifests.status`, so the new `partially_accepted` value needs no
  schema change. **Until this is run, the per-line Accept/Reject controls,
  Finalize intake, and the "Partially Accepted" badge on the intake page will
  error (missing columns).** Note: this deliberately CHANGES old behavior — a
  reject no longer marks lots `destroyed`; refused product is `rejected` (never
  received), per docs/ccrs-rejection-and-returns.md.

- [ ] **`supabase/migrations/0060_medical_form_scans.sql`** — Slice 85
  (efficient medical authorization intake): stores the SCANNED authorization form
  (from the Canon PIXMA TS3522 flatbed) with each authorization so the DOH 608-048
  record is complete and auditable (5-year retention, WAC 314-55-090(2)). Creates
  a PRIVATE `medical-forms` storage bucket with staff-only read/write policies on
  `storage.objects`. Adds to `public.patient_authorizations`: `form_scan_path`,
  `form_scan_filename`, `form_scan_bytes` (int), `form_scan_uploaded_at`
  (timestamptz), `form_scan_uploaded_by` (FK `staff_profiles`), and `card_printed_at`
  (timestamptz); plus index `patient_auth_scan_uploaded_idx`. No data backfill.
  **Until this is run, guided-intake scan uploads on `/admin/medical` and the
  "mark printed" action will error (missing bucket/columns).**

- [ ] **`supabase/migrations/0061_seed_owner_hardware.sql`** — Slice 86: seeds the
  owner's integrated hardware into the EXISTING equipment registry
  (`public.equipment_assets`, 0046) so it shows on `/admin/equipment`: Star
  Micronics TSP143IV (receipt printer, `PRN-RECEIPT-01`), Rollo Wireless X1040 (replaced by the Brother QL-1110NWBC in 0372, D288)
  (label printer, `PRN-LABEL-01`), Canon PIXMA TS3522 (scanner, `SCAN-MEDICAL-01`),
  and Scotch Thermal Laminator (`LAMINATOR-01`). Data-only INSERT with
  `on conflict (asset_tag) do nothing` (uses the 0046 partial unique index), so
  re-running does nothing and never overwrites owner edits. **Optional** — the
  "Your integrated hardware" card on `/admin/equipment` links to each device even
  before this runs; this just adds them as editable registry rows.

- [ ] **`supabase/migrations/0062_inbound_email_log.sql`** — Slice 99: audit trail
  for the inbound `vendor_intake@` mailbox. Adds `public.inbound_email_log`
  (provider, from/to, subject, received_at, signature_ok, to_intake,
  attachment_count, disposition `received|ignored|no_manifest|staged|parse_failed`,
  `manifest_id` FK → `inbound_manifests` on delete set null, note, raw_headers) with
  two indexes. RLS: authenticated staff **read-only** (the service-role webhook does
  all writes). No data backfill. **Optional but recommended** — inbound email still
  stages draft manifests without it, but you lose the arrival audit log rows.

---

## Phase A — Sale-path integrity (compliance blockers)

- [ ] **`supabase/migrations/0096_sale_path_gates.sql`** — Phase A (GAP H-1/H-2):
  adds `order_lines.category` (placement-time category snapshot used by the
  completion limit gate + tax math), `orders.limit_flag` + `orders.limit_reasons`
  (placement-time WAC 314-55-095 soft-check annotation), and **DROPS the
  anonymous INSERT RLS policies** on `orders` / `order_lines` / `order_events`
  (placement now runs exclusively through the service-role `POST /api/orders`
  route, which reprices every line server-side). No data backfill; legacy order
  lines without a category are resolved from the live menu (or conservatively
  counted as useable cannabis) by the completion gate. **Until this is run, the
  code falls back to the legacy insert shape (orders still work), but the
  limit-flag banner and the anon-insert lockdown are not active.**

---

### How to run
1. Open the Supabase project → **SQL editor**.
2. Paste the full contents of the migration file.
3. Run. Because every statement uses `if not exists` / `on conflict do nothing`
   / `drop ... if exists` before `create`, re-running is harmless.
4. Check the box above.

---

## Phase C — compliance roadmap S-6 (retention guard)

- [ ] **`supabase/migrations/0097_reset_retention_guard.sql`** — S-6 (GAP M-3):
  replaces `reset_operational_data()` with a guarded version taking
  `acknowledge_wac_314_55_087 boolean default false`. When completed orders or
  recorded CCRS export/adjustment batches exist, the wipe REFUSES unless called
  with the acknowledgement — WAC 314-55-087 requires FIVE-year record
  retention (three years until WSR 24-19-040, effective 10/12/2024), so
  post-go-live data can't be destroyed by accident. The delete
  body is byte-for-byte the 0069 set (same tables, same child→parent order).
  Drops the old zero-arg signature first so the PostgREST rpc name stays
  unambiguous; idempotent to re-run. **The Danger Zone page now requires an
  export-first attestation checkbox + the escalated phrase
  `RESET OPERATIONAL DATA (WAC 314-55-087)`; until this migration is applied
  the app falls back to the legacy zero-arg call, so nothing breaks.**

---

## Task P — medical guided intake polish

- [ ] **`supabase/migrations/0114_medical_intake_polish.sql`** — Task P (run
  AFTER `0113_medical_pipeline.sql`): adds to `public.patient_authorizations`:
  `authorization_issued_on` (date — the day the health care professional
  issued the authorization, the anchor for the RCW 69.51A.230(4) statutory
  expiration maximum), `card_fee_collected` (boolean, default false — the
  minimum $1 registration fee, RCW 69.51A.230(10)), `photo_uploaded_to_mcr`
  (boolean, default false), and `compassionate_renewal` (boolean, default
  false — photo-exempt renewals per RCW 69.51A.230(4)(b)). Idempotent; no
  data backfill. **Until this is run, the guided intake wizard still works —
  `createAuthorization` detects the missing columns (error 42703) and
  gracefully retries the insert without them, so only the four new audit
  fields go unrecorded.**

---

## Task Q — returns & destruction command center

- [ ] **`supabase/migrations/0115_disposition_command_center.sql`** — Task Q:
  1. **`public.customer_returns`** (new table) — one row per accepted
     customer return: the original order/line, the CCRS Sale-row snapshot
     (Sale/SaleDetail external identifiers, inventory external identifier,
     sale type/date, unit price / discount / sales tax / excise in MINOR
     UNITS), the WAC 314-55-079(12) attestations (original packaging +
     legible lot ID), disposition (restock|destroy), the refund, and the
     queued CCRS Sale correction (`correction_operation` Delete|Update,
     `correction_status` pending|exported). RLS: staff all.
  2. **`public.destruction_events`** — adds the WAC 314-55-097 waste-record
     columns: `rendering_method`, `mix_material`, `final_destination`,
     `disposal_facility`, plus the WAC 314-55-225 recall-coordination fields
     `lcb_coordinated`, `lcb_officer`, `lcb_contact_date`.
  3. **`public.vendor_returns`** — adds the WAC 314-55-085 manifest workflow
     columns: `manifest_number`, `manifest_status`
     (none|requested|submitted|confirmed|picked_up), `pickup_at`,
     `processor_license`.
  4. **`public.disposition_settings`** (new singleton) — `hold_hours`
     (default 72, 0–336): the pre-destruction hold is now a configurable
     STORE POLICY (the old 72-hour LCB notice was removed from
     WAC 314-55-097 by WSR 22-14-111). RLS: staff read, admin write.

  Idempotent; no data backfill. **Until this is run, the page still works —
  the store detects the missing schema and degrades gracefully: destruction
  scheduling/completion and vendor returns use the legacy columns, the hold
  defaults to 72h, and customer returns tell you to apply 0115 first (any
  posted adjustment is called out for manual reversal).**

## Fix slice — GW-018 (login page could create staff accounts)

- [ ] **`supabase/migrations/0127_staff_profiles_inactive_by_default.sql`** —
  GW-018 (database half): the `handle_new_auth_user` trigger now provisions
  new auth users as **inactive** staff profiles, and the `staff_profiles.active`
  column default flips to `false`. Invites are unaffected (the invite action
  sets role + active=true explicitly), and so is the bootstrap-owner path.
  Idempotent; no data backfill — existing rows are untouched. The file ends
  with an optional read-only review query: run it once and confirm every
  ACTIVE profile is someone you actually invited; deactivate strangers from
  `/admin/users`. **Until this is run, the code half (`shouldCreateUser: false`
  on the login form) already blocks the public door on its own — this
  migration is the belt-and-braces layer underneath it.**

## Fix slice — GW-023 (a crashed sync could silently lose a sale)

- [ ] **`supabase/migrations/0128_pos_pending_recovery.sql`** — GW-023
  (database half): two columns that make the stranded-sale recovery loop safe.
  (1) `pos_sale_events.recovery_attempts` — counts automatic recovery re-runs
  so a poison event escalates to the manager exception queue after 3 tries
  instead of retrying forever. (2) `orders.pos_client_uuid` + a UNIQUE index —
  the database itself now refuses to create TWO orders for the same register
  event, no matter how the code crashes; existing POS orders are backfilled
  from the breadcrumb in their staff note. Idempotent; safe to re-run. The
  file ends with two read-only review queries — run each once: (a) lists any
  register events currently stranded mid-processing (healthy = zero rows),
  (b) checks whether any PAST crash already double-created an order
  (healthy = zero rows). **Until this is run, the code half already recovers
  stranded sales on the register's next flush and via the daily sweeper —
  this migration adds the attempts cap and the absolute double-order
  guarantee underneath it.**

## Fix slice — GW-011 + GW-012 (completion races and lost inventory updates)

- [ ] **`supabase/migrations/0129_concurrency_guards.sql`** — GW-011 + GW-012
  (database half): the concurrency guards under the code fix. (1) Partial
  UNIQUE indexes so the "have I already run?" markers for the inventory
  decrement, the void restock, and the loyalty EARN are enforced by the
  database itself — two requests completing the same order at the same
  instant can no longer decrement stock twice or pay points twice (any
  pre-existing double markers/earns are deduped first, keeping the oldest,
  and cached loyalty balances are recomputed from the ledger). (2) Two tiny
  atomic-delta functions (`apply_lot_delta`, `apply_variant_delta`) so every
  quantity change is computed BY the database under its own row lock —
  two overlapping sales of the same product can no longer silently lose a
  unit — plus a `check (on_hand_qty >= 0)` constraint so a lot can never go
  negative. Idempotent; safe to re-run. The file ends with three read-only
  review queries — run each once: (A) confirms both unique guards exist,
  (B) confirms no order ever earned points twice (healthy = zero rows),
  (C) confirms no lot is negative (healthy = zero rows). **Until this is
  run, the code half already prevents the same-order race on its own (the
  status flip is now compare-and-swap) and falls back to the old quantity
  writes — this migration adds the database-enforced guarantees underneath
  it.**

## Fix slice — GW-019 + GW-020 (security / insider-threat hardening)

- [ ] **`supabase/migrations/0130_security_rls_hardening.sql`** — GW-019 +
  GW-020: makes the database itself the last line of defense against anyone
  holding the public browser key or a staff login token. (1) The four tables
  that had NO row-level security (glassware products with wholesale costs,
  their adjustment ledger, the SKU counters, the KB category taxonomy) are
  locked down — anonymous read/write dies, managers keep read where they
  need it, all writes go through the app. (2) The employee roster tightens
  to manager+ read with NO direct write path, and the PIN hash + bank
  account columns become unreadable to every login token — only the app's
  own payroll path can reach them. (3) Every change to the roster is now
  recorded by the database itself (values redacted) so no code path can
  skip the audit trail, and the audit log becomes append-only — history
  cannot be rewritten even with the server's own key. Idempotent; safe to
  re-run. The file ends with five read-only review queries — run each once:
  (A) zero tables without RLS, (B) the roster's only policy is manager
  read, (C) zero sensitive-column grants, (D) the audit trigger is armed,
  (E) the audit log is append-only. **Until this is run, the app works
  normally but the database-level protections are not active — the old
  broad policies remain in force.**

## Fix slice — GW-009 (Pacific-day medical dates)

- [ ] **`supabase/migrations/0131_pacific_sale_date_default.sql`** — GW-009:
  the medical exempt-sale ledger's `sale_date` column defaulted to the
  DATABASE server's calendar day, which on Supabase is UTC — so an evening
  exempt sale (after 4/5 PM Pacific) on the last day of the month was
  stamped with NEXT month's date in the WAC 314-55-090(2) ledger, the
  LIQ-1295 excise return, and the CCRS RecreationalMedical period. The app
  code now writes the store's Pacific day explicitly on every insert; this
  migration also re-points the column default at the Pacific calendar day
  (`now() at time zone 'America/Los_Angeles'`) so any future insert path
  that forgets the column still gets the correct store-local date.
  DST-aware; idempotent; safe to re-run. No backfill needed. The file ends
  with one read-only review query — run it and expect the default to show
  `America/Los_Angeles`. **Until this is run, the app still stamps the
  correct Pacific date itself — the database default is just the backstop.**

## Fix slice — GW-027 (rejected rows visible to the back office)

- [ ] **`supabase/migrations/0132_pos_device_rejected_report.sql`** — GW-027:
  when the server REJECTS a register event (refused before it ever enters
  the ledger — malformed envelope, foreign device), that row lives only on
  the register iPad itself. The old register copy claimed a manager would
  see those rows in the back office, which was not true. The registers now
  report their rejected-row count and a short summary with every sync, and
  this migration adds the three columns that store the report on each
  device row (`rejected_count`, `rejected_note`, `rejected_reported_at`).
  Idempotent (`add column if not exists`); safe to re-run; no backfill
  needed. **Until this is run, the app works normally — the register keeps
  and shows its rejected rows locally, and the server simply skips storing
  the report (best-effort write). Once run, Admin → Register Activity and
  the POS devices page start showing "N rejected events held on this
  device" automatically.**

## Feature slice — special discounts (employee / industry / veteran)

- [ ] **`supabase/migrations/0133_special_discounts.sql`** — the three special
  discount programs, kept deliberately OUT of the promotions engine. Creates
  `special_discount_settings` (one row per program, percent in basis points)
  seeded with your rates — employee 35% on, veteran 15% on, industry off at
  0% until you pick a rate — and `special_discount_uses`, the tracking ledger
  that records every single use: which cashier gave it, on which register,
  which employee bought (plus the OTHER employee who approved by PIN), the
  visitor's company name for industry, the military-ID-checked confirmation
  for veterans, and the exact cents saved. Row-level security matches 0130:
  managers can read, and only the app's server code can write. Idempotent
  (`create table if not exists`, seed via `on conflict do nothing` so it
  never overwrites rates you've changed); safe to re-run. **Until this is
  run, the new Admin → Settings → Special Discounts page shows the built-in
  defaults and saving is politely refused with a note to run this migration
  — nothing else in the app is affected.**

## Feature slice — tips in the end-of-shift count-out

- [ ] **`supabase/migrations/0134_drawer_tips.sql`** — one new column,
  `drawer_sessions.tips_minor`, recording the tips counted out at the end
  of a shift (in cents). Tips are the employee's money, not store cash, so
  this figure deliberately stays OUT of the drawer math: expected close is
  still opening float + cash sales − safe drops, and over/short still
  compares the blind drawer count against that. A blank value means tips
  simply weren't recorded (every close from before this feature), and 0
  means the cashier explicitly counted a zero tip jar. Idempotent
  (`add column if not exists`); safe to re-run; no backfill needed.
  **Until this is run, the app works normally — the close screen shows the
  new Tips box and the close always succeeds, but the tip amount is quietly
  skipped when saving (best-effort write, same pattern as 0120's device
  stamp). Once run, tips start appearing on the reconcile cards and in
  Admin → Register Activity → Cash drawer reports automatically.**

## Feature slice — master till / safe

- [ ] **`supabase/migrations/0135_safe_counts_swaps.sql`** — the store safe
  (your $1,000 master change fund) becomes a tracked, audited thing. Two
  new tables: `safe_counts` records each manager count of the safe —
  twice a day, morning and evening — with the full bill-and-coin
  breakdown, the counted total, the expected $1,000, and the variance
  (safe counts are open, not blind: the target is known policy, so the
  manager sees the variance live while counting). `safe_swaps` records
  every change swap between a register and the safe — the cashier puts
  big bills in and takes the exact same value out in change, so no money
  moves on net, but every trip into the safe now leaves a record with
  the cashier's PIN and a manager's approval PIN. Read access is
  manager-and-up; all writes go through the app's server code only
  (same hardened security posture as the special-discounts tables).
  Idempotent; safe to re-run. **Until this is run, the new Safe page in
  the back office politely says to run this migration, and the swap
  button on the register returns a clear "run migration 0135" message —
  a swap can't be best-effort, because an untracked trip into the safe
  is exactly what this feature exists to prevent. Nothing else in the
  app is affected.**

## Feature slice — employee handbook acknowledgment gate

- [ ] **`supabase/migrations/0136_handbook_acknowledgments.sql`** — one new
  table, `handbook_acknowledgments`: every staff member must READ the
  employee handbook and check the acknowledgment box (typing their full
  name) before the back office or a register will let them in. One row
  per person per handbook version — when you update the handbook and
  bump its version, everyone re-reads and re-acknowledges. Rows are
  evidence: staff can record only their OWN acknowledgment, and nobody
  can edit or delete one afterwards. Owners are exempt (you wrote the
  policies — you can never be locked out of your own store). Idempotent;
  safe to re-run. **Until this is run, the app works normally and the
  gate stays OPEN for everyone — a missing table must never lock your
  whole staff out. The Employees roster shows a gold notice reminding
  you to run it; once run, unacknowledged staff see the handbook (with
  the checkbox at the bottom) instead of the back office, and a PIN
  unlock at the register is politely refused until they acknowledge —
  either digitally, or by you marking their signed paper copy in their
  employee file.**

## Feature slice — regulatory compliance command center (rule-change radar)

- [ ] **`supabase/migrations/0137_regulatory_watch.sql`** — four new
  tables behind the Regulatory Watch page (CCRS — command center —
  Regulatory Watch): `regulatory_sources` (the watched LCB feeds and
  pages, pre-seeded — including the LCB's GovDelivery bulletin feed
  that the daily cron polls), `regulatory_items` (every bulletin,
  forwarded LCB email, or pasted notice — deduplicated so the same
  bulletin never appears twice), `regulatory_analyses` (the AI's
  plain-English briefing for an item: rulemaking stage, impact,
  affected areas, deadlines, strategy), and `regulatory_roadmap_items`
  (the task list the AI proposes and you accept/start/finish/dismiss).
  Staff can read; only the server writes. Idempotent; safe to re-run.
  **Until this is run, the app works normally — the Regulatory Watch
  page shows a friendly setup notice instead of data, and the daily
  cron quietly does nothing. Once run, the radar goes live: bulletins
  flow in daily, deadlines land on the timeline, and the AI (when
  configured) writes briefings and proposes roadmap tasks.**

## PROGRAM 3 / SLICE 54 — golden-record groundwork (structured product facts)

- [ ] **`supabase/migrations/0138_structured_product_facts.sql`** — adds the
  dedicated "boxes" for facts that were previously trapped inside product
  names (docs/data-governance.md, Rules 1.3/1.4): `strain_type` on
  `inventory_lots`, plus structured dose/measure columns on BOTH
  `inventory_lots` and `menu_items` (`servings_per_pack`, `mg_per_serving`,
  `package_thc_mg`, `package_cbd_mg`, `minor_cannabinoids_json`,
  `ratio_label`, `net_weight_grams`, `net_volume_ml`, `fact_provenance`),
  with indexes on strain type and ratio. It ALSO runs the owner-approved
  strain-name cleanup: bare "Indica"/"Sativa"/"Hybrid" strain values move
  into the strain-type box (name goes empty), and embedded type words
  ("Chocolate Turtle Sativa", "Cinnamon (Sativa)") are stripped from the
  name with the type captured — "CBD" is deliberately NOT treated as a type
  word so real strain names like "Xtra Dragon CBD" stay intact. Idempotent:
  safe to re-run.
  **IMPORTANT — run this BEFORE receiving your next manifest or running the
  Cultivera import: intake and import now write the `strain_type` column, and
  Supabase REJECTS inserts that name a column that does not exist yet, so
  receiving will fail with a database error until this migration is applied.
  The inventory-table Strain Type column simply shows an em-dash until then.**

## PROGRAM 3 / SLICE 57 — golden-record fact-review queue

- [ ] **`supabase/migrations/0139_fact_review_queue.sql`** — creates
  `pos_fact_reviews`, the decision log for the new import Fact Review
  screen (Menu Imports → open an import → “Open fact review”). Each row
  records ONE human decision per flagged product: approve as staged, fix
  (with the corrected values, applied to the staged menu item with
  provenance “reviewer”), or reject (hides the item with a documented
  reason). Staff can read; only the server writes. RLS enabled.
  Idempotent; safe to re-run.
  **Until this is run, the Fact Review screen still works for LOOKING —
  buckets, notes, and the CSV export all render from existing data — but
  saving an approve/fix/reject decision fails with a friendly database
  error message. Run it before you start working the exception queue.**

## SLICE 60 — reset coverage sweep

- [ ] **`supabase/migrations/0140_reset_coverage_sweep.sql`** — replaces
  `reset_operational_data()` with the same guarded wipe (identical S-6 /
  WAC 314-55-087 retention guard from 0097) extended to the newer
  operational tables the old version missed: register sale events,
  receipt print jobs, safe counts & swaps, special-discount uses,
  customer returns, non-cannabis invoices/lines/adjustments, CCRS week
  submissions & compliance reminder log, sample JSON imports, payroll
  source documents, and the fact-review decision log. Deletion order is
  verified child→parent. Still keeps everything you curate: settings,
  knowledge base, media, site content, product masters/enrichments,
  brands & vendors, non-cannabis products, promotions, people/hardware,
  and the audit log. Idempotent; safe to re-run.
  **SUPERSEDED for go-live purposes — see D-62.** This file was measured in
  books-80 and it is sixty-eight migrations stale. It deletes from 66 of the
  250 tables that now exist, and the 184 it never touches include the ENTIRE
  general ledger (`gl_journals`, `gl_journal_lines`, `gl_periods`,
  `gl_audit_events`), because the ledger was born at migration 0172 — thirty-two
  migrations AFTER this sweep was written. It also leaves
  `payroll_ytd_accumulators` and `sick_leave_ledger` behind, either of which
  would corrupt the first real W-2. Running it before go-live would delete your
  test SALES and keep every test JOURNAL ENTRY. Still apply it in numeric order
  (it is harmless and keeps the numbering intact), but **do not rely on it for a
  clean November 1st start.** Use `0209_factory_reset.sql` for that.

## SLICE 64 — manual classification at draft approval

- [ ] **`supabase/migrations/0141_draft_classification_choice.sql`** — adds
  two columns to `catalog_product_drafts`: `chosen_website_category` and
  `chosen_house_type`. These record the category/type YOU pick on the
  Product Onboarding approval card whenever the system can't classify a
  product at 90% confidence or better — your pick then outranks the
  machine when the product is placed on the menu, and the raw LCB/CCRS
  values stay untouched under the hood. Idempotent; safe to re-run.
  **Until this is run, approving a product that needs no picks keeps
  working exactly as before — but approving one where the form asked you
  to pick a category or type fails with a friendly message pointing at
  this migration. Run it before your next intake session.**

## SLICE 69 — exhaustive email harvest + document archive

- [ ] **`supabase/migrations/0142_intake_docs_archive.sql`** — creates the
  private `intake-docs` storage bucket (staff-only read/write) and the
  `public.manifest_documents` table that records every document harvested
  from a vendor intake email — the transfer JSON, the transportation
  manifest PDF, the invoice, the COA, and any extra PDFs — tied to the
  staged manifest, so the email intake table can offer OUR OWN archived
  downloads for every row instead of the vendor's expiring links.
  Idempotent; safe to re-run.
  **Until this is run, emails still stage manifests and the harvest
  checklist still runs, but nothing is archived — the Docs column keeps
  falling back to the vendor's short-lived links. Run it before your next
  intake email arrives.**

## SLICE 80 — payee banking vault

- [ ] **`supabase/migrations/0143_payee_banking_vault.sql`** — creates the
  `public.vendor_bank_details` table: one bank record per vendor (routing
  and account numbers encrypted at rest when `DATA_ENCRYPTION_KEY` is set),
  with an active/on-hold status and an out-of-band verification stamp.
  Owner/admin-only at the database level (RLS uses `is_admin()` for both
  read and write, plus explicit revokes) — managers and budtenders can
  never read a bank number even with a direct database connection. This is
  the tamper-proof source of truth: vendor ACH payments pull banking from
  this vault instead of hand-typed form fields, per WA State Auditor
  vendor-master-file fraud guidance. Idempotent; safe to re-run.
  **Until this is run, the Payee Banking page shows a friendly banner and
  the vendor payments page keeps the old manual bank-entry fields. Run it
  before paying your next vendor so the vault protections switch on.**

## SLICE 83 — emailed vendor menus

- [ ] **`supabase/migrations/0144_emailed_vendor_menus.sql`** — creates the
  `public.emailed_menu_snapshots` and `public.emailed_menu_items` tables:
  every menu a vendor emails to the `vendor_menu@` inbox is parsed (from the
  message body, HTML, or PDF/text attachments — with an AI assist when the
  deterministic parser can't read it) and saved here as a browsable snapshot
  with items priced in integer cents, potency, quantities, and any product
  images matched from the email. The Vendor menus page lists these snapshots
  next to the Cultivera and GrowFlow ones, and each snapshot's detail page
  hands selected items straight into the purchase-order builder. Staff-only
  RLS (`is_staff()`); idempotent; safe to re-run. Run it AFTER 0143.
  **Until this is run, emails to `vendor_menu@` are still logged in the
  inbound email log, but menu parsing fails with a friendly note and no
  snapshots appear on the Vendor menus page.**

## SLICE 84 — LeafLink vendor menus

- [ ] **`supabase/migrations/0145_leaflink_menus.sql`** — creates the
  `public.leaflink_menu_snapshots` and `public.leaflink_menu_items` tables:
  LeafLink becomes the THIRD marketplace in the unified vendor-menu search
  (next to Cultivera and GrowFlow). A brand's live LeafLink menu is fetched
  through the crawler worker with your own buyer login and saved here as a
  browsable snapshot — items priced in integer cents, potency, quantities,
  images, product lines, descriptions. The Vendor menus page lists these
  snapshots with an orange LeafLink badge, each snapshot's detail page can
  save product photos/COAs into the media library, and ticked items hand off
  straight into the purchase-order builder. Staff-only RLS (`is_staff()`);
  idempotent; safe to re-run. Run it AFTER 0144. No `vendor_platform_map`
  change is needed (the platform column is free text).
  **Until this is run, LeafLink search results still appear in the unified
  search, but fetching a brand's menu fails with a friendly note and no
  LeafLink snapshots appear on the Vendor menus page.**

## SLICE 93 — strain type at draft approval

- [ ] **`supabase/migrations/0146_draft_strain_type_choice.sql`** — adds one
  nullable `chosen_strain_type` column to `catalog_product_drafts`: the HUMAN
  strain-type decision made on the Product Onboarding approval card (our
  canonical strain-taxonomy value, e.g. `indica`, `sativa-hybrid`). The name
  parser + strain library + manifest fact auto-suggest at ≥90% confidence;
  this column only records an actual pick by the approver, which then outranks
  every machine signal at menu injection. Validated server-side against the
  closed taxonomy before any write, so no CHECK constraint is needed.
  Idempotent; safe to re-run.
  **Until this is run, everything else on the onboarding page keeps working —
  auto-detected strain types still flow to the menu and the strain library —
  but making a manual strain-type PICK shows a friendly banner naming this
  migration instead of saving.**

---

## BOOKKEEPING BRANCH — the general ledger (slices books-01 → books-04)

> **Plain-English walkthrough of how to actually run these:**
> see **`docs/HOW_TO_RUN_A_MIGRATION.md`**. It is written for the owner, step by
> step, with what success looks like and what to do when it goes red.
>
> **⚠️ READ THIS FIRST IF YOU ALREADY TRIED TO RUN 0185 (fixed 2026-08-17):**
> `0185_books_owner_only.sql` had a real bug that would have stopped it dead on
> the very first paste, and it was found the only way it could be found — by
> building a throwaway PostgreSQL database and actually running all 188
> migrations against it. The migration rewrites the accounting security policies,
> and to do that it first reads the list of roles each policy applies to. A
> policy written "to public" stores that as role number 0, and PostgreSQL renders
> role 0 as the literal text `unknown (OID=0)` rather than as `public`. That text
> was then pasted back into the rebuilt policy, producing
> `ERROR: syntax error at or near "("`.
>
> **Why it mattered so much:** the migration DROPS the old policies before it
> rebuilds them. Failing in the middle would have left the accounting tables with
> their old doors removed and the new ones not yet hung. (A migration runs inside
> a transaction, so the failure would have rolled back cleanly — but you would
> have been staring at a red error on step one of the books with no idea why.)
>
> **What to do:** nothing special. Just run the current file. The fix is one
> line — role 0 is now filtered out — and 0185 is idempotent, so running it now
> is correct whether or not you tried before.
>
> **⚠️ SECOND 0185 BUG, ALSO FIXED (2026-08-17):** rebuilding the database from
> scratch a second time exposed a separate defect, this time in the verification
> step rather than the migration body. `gl_audit_owner_only_gate()` finds
> problems by scanning every function in the database for the text `is_admin()`
> together with `GL_FORBIDDEN`. Because the audit function must quote those two
> strings in order to search for them, it matched **itself** and returned one row
> on a completely healthy database — directly contradicting the instruction
> "expect zero rows" printed below. Fixed by excluding `gl_audit_%` functions as
> a class (they are STABLE reporters that never gate anything, so excluding them
> cannot mask a real hole). **Verified both directions against live PostgreSQL
> 15:** zero rows on a clean database, and a deliberately planted function still
> gated on `is_admin()` is still detected. Pinned by
> `tests/compliance/journal-advisor-core.test.ts`.
>
> **✅ FULL-STACK VERIFICATION (2026-08-17):** all **188** migrations were applied
> in order to a fresh PostgreSQL 15 database — **0 failures** — and then the
> payroll stack was exercised end to end against that live database:
> `gl_audit_payroll_wiring()` returned **zero rows**; all **13** labor roles
> matched the TypeScript taxonomy exactly; the journal produced by
> `buildPayrollJournal()` was posted through the real `gl_post_payroll_run()` and
> the ledger came back **balanced to the cent (sum = 0)** with cost classes
> intact (`cogs_allocable` 120000, `nondeductible_280e` 779954); re-posting the
> same run was correctly ignored as a duplicate; re-posting *changed* numbers was
> **refused** (`GL_PAYROLL_RUN_CHANGED`); posting lines with the cost classes
> stripped was **refused** (`GL_PAYROLL_NO_COST_CLASS`); and under row-level
> security a manager saw **0** payroll rows while the owner saw all **13**.
>
> **NOTE ON NUMBERING (2026-08-17):** two files were renumbered because the same
> number had been used twice, and these are run by hand in numeric order by
> reading file names — a duplicate number means one file silently gets skipped.
> `0179_books_owner_only.sql` → **`0185`**; `0184_cutover_config.sql` →
> **`0186`**; and a second, older duplicate (`0158`, from PR #898) moved to
> **`0184_plaid_account_custom_name.sql`**. Same SQL inside, and all of them are
> idempotent, so if you already ran one under its old name there is nothing to
> undo. `tests/compliance/migration-numbering.test.ts` now fails the build if a
> duplicate or a gap is ever introduced again.

- [ ] **`supabase/migrations/0185_books_owner_only.sql`** — books-01: locks the
  general ledger, the trial balance and the accounting reports to the OWNER
  alone (not admins). Creates `public.is_owner()`, which every later books
  migration depends on, and re-points the accounting RLS policies at it.
  Idempotent. Ends with a review function — run
  `select * from gl_audit_owner_only_gate();` and expect **zero rows** (it lists
  only problems, so empty means every door is locked).
  **Until this is run, `/admin/reports/accounting` and its two CSV download
  links are still readable by managers.**

- [ ] **`supabase/migrations/0186_cutover_config.sql`** — books-02: sets the real
  cut-over from Cultivera/Sage to this system as **2026-11-01**, with opening
  balances dated **2026-10-31** (the day before, so the opening figures land in
  the prior period and never overlap live activity). Replaces the wrong seeded
  date of 2025-12-31. Requires `is_owner()` from 0185, so run 0185 first.
  Idempotent. Then run `select * from gl_audit_cutover_date();` and expect
  **zero rows**.
  **Until this is run, the Conversion screen reports its settings row missing.**

- [ ] **`supabase/migrations/0187_vendor_bills_to_gl.sql`** — books-03: connects
  vendor bills to the ledger, which is the gap that mattered most — `vendors`,
  `inbound_manifests`, `noncannabis_invoices` and `vendor_manifest_payments` all
  existed, and **none of them reached the general ledger**. This migration adds:
  1. **`gl_vendor_purchase_kinds`** — the closed list of **24** purchase kinds,
     each seeded with its treatment (inventory / expense / asset / trust /
     quarantine), its debit account, and its §280E cost class. This table is a
     MIRROR of `src/lib/accounting/vendor-bill-core.ts`, which is the single
     brain; a test parses this SQL and compares all 24 rows against the
     TypeScript in both directions, so the two can never drift apart. Two CHECK
     constraints make the dangerous states unrepresentable: an inventoriable
     kind can never carry a disallowed cost class, and trust money must post to
     a balance-sheet account.
  2. **`gl_vendor_profiles`** — per-vendor defaults, so a vendor you buy the
     same thing from every week stops asking the same question every week.
  3. **Bridge columns** `gl_journal_id` + `gl_posted_at` on
     `noncannabis_invoices` and `inbound_manifests` — the thread from the paper
     to the journal and back.
  4. **`gl_post_vendor_bill(...)`** — the only route from a bill to the ledger.
     It refuses anyone who is not the owner (`GL_NOT_OWNER`) and refuses a bill
     with no idempotency reference (`GL_NO_SOURCE_REF`), then delegates to
     `gl_submit_journal` so every existing guarantee — balance, period status,
     control accounts, cost-class rules — applies unchanged. Both refusals have
     plain-English translations in `gl-refusal-core.ts`.
  5. Owner-only RLS on the new tables.

  Requires `is_owner()` (0185) and `gl_journals` (0172). Its **§0 precondition
  guard** checks for both and stops with `MIGRATION_OUT_OF_ORDER` rather than
  half-building itself. Idempotent — the 24 seed rows use
  `on conflict (code) do update`, so re-running refreshes them in place. Then
  run `select * from gl_audit_vendor_bill_wiring();` and expect **zero rows**.
  **Until this is run, the new `/admin/books/bills` page still explains §280E,
  still walks the decision tree and still does all the math on screen (the
  engine is pure TypeScript and needs no database), but no bill can post.**

- [ ] **`supabase/migrations/0188_payroll_to_gl.sql`** — books-04: payroll, and
  the answer to the question you asked directly — *"I would like the ability to
  assign employees as cogs so I can write them off."*

  **The short answer, before the details: mostly no, and the reason is not a
  limitation of this software.** Greenway is an I-502 RETAILER, which in tax
  language makes it a **reseller**. The rule that governs a reseller's inventory
  cost is Reg. §1.471-3(b), and it lets you add to the invoice price only
  *"transportation or other necessary charges incurred in acquiring possession
  of the goods."* It contains **no direct-labor clause at all**. The paragraph
  that does allow *"expenditures for direct labor"* is §1.471-3(c), and it
  applies only to merchandise *"produced by the taxpayer"* — and even that
  paragraph excludes *"any cost of selling."* Three Tax Court cases (Patients
  Mutual/Harborside 151 T.C. 176; Alternative Health Care Advocates 151 T.C.
  225; Richmond Patients Group T.C. Memo 2020-52) held dispensaries doing far
  more hands-on work than Greenway to be resellers. Richmond even trimmed and
  dried product and was still a reseller.

  **So a budtender's hour can never become cost of goods sold. There is one
  narrow door, and this migration builds it properly:** time spent *acquiring
  possession* — meeting the transporter, checking the manifest against the
  cases, moving product into the vault — rides the same clause inbound freight
  rides. That time, and only that time, can go to account **61000 Payroll —
  Inventory Handling**, and only when you can prove the minutes.

  What the migration adds:
  1. **`gl_payroll_labor_roles`** — the closed list of **13** labor roles, each
     seeded with its treatment, its account and its §280E cost class. It mirrors
     `src/lib/accounting/payroll-cogs-core.ts`, and a test parses this SQL and
     compares every row against the TypeScript in both directions so the two can
     never drift. **Three CHECK constraints make the dangerous states literally
     unrepresentable in the database:** a never-inventoriable role can never
     point at a COGS account; a COGS-account role must carry a COGS class; and
     `cogs_direct` — the producer-only class — is refused outright.
  2. **Task attribution on the time clock** — `time_punches` gains
     `labor_role_code`, `inbound_manifest_id` and `task_note`. This is the piece
     that was genuinely missing: the clock recorded *that* somebody worked, never
     *what they worked on*, and without that there is no evidence to support any
     allocation. Purely additive — existing punches and the existing CHECK
     constraint are untouched.
  3. **`gl_payroll_allocations`** — allocations in integer milli-percent, with
     `document_ref` and `basis_note` **NOT NULL**, plus a trigger that refuses an
     allocation that is not supported. An allocation you cannot document is an
     allocation you do not have; that is the Harborside fact pattern in one line.
  4. **`gl_post_payroll_run(...)`** — the only route from payroll to the ledger.
     Owner-only. It **never auto-posts** — payroll always lands as a DRAFT for
     you to review — and it validates the §280E cost class on every single line
     before delegating to `gl_submit_journal`. A fingerprint guard
     (`GL_PAYROLL_RUN_CHANGED`) catches the nastiest case of all: a run that is
     corrected and re-submitted for the same period, where the reference matches
     and the money does not, so the correction would otherwise be silently
     discarded and the original wrong numbers kept.
  5. Owner-only RLS on everything new.

  Requires `is_owner()` (0185), `gl_journals`/`gl_submit_journal` (0172/0174) and
  `payroll_runs` (0057). Its **§0 precondition guard** checks for all of them and
  stops with `MIGRATION_OUT_OF_ORDER` rather than half-building itself.
  Idempotent — verified by applying it three times in a row against a real
  PostgreSQL 15 database. Then run:

  ```sql
  select * from gl_audit_payroll_wiring();
  ```

  and expect **zero rows**. That function checks eleven separate things and
  lists only problems, so an empty result is the all-clear. It was tested by
  deliberately stripping every CHECK constraint off the table and confirming it
  still catches selling labor sitting in a COGS account — it is a real smoke
  alarm, not a decorative one.

  **Until this is run, payroll keeps working exactly as it does today (admins
  can still pay employees) and the new payroll screen still teaches and still
  does all the arithmetic on screen, but no payroll run can reach the ledger.**

- [ ] **`supabase/migrations/0189_bank_matching.sql`** — books-05: connecting the
  bank feed to the books, and stopping the two mistakes that do not look like
  mistakes.

  **Why this one matters more than it sounds like it should.** Everywhere else
  in the books, an error announces itself: an unbalanced entry will not post, a
  bill with no vendor will not post. Bank matching is the exception, in the two
  worst possible ways.

  **The first is the sign wall.** Your bank feed and your ledger use exactly
  opposite conventions. In the Plaid feed a POSITIVE number means money **left**
  your account. In the ledger a POSITIVE number means a **debit**. Money leaving
  the bank has to *credit* the bank account — a negative — so for the cash line
  the two systems are precise mirror images. Get that crossing backwards and
  **both lines of the entry flip together**: debits still equal credits, the
  journal still balances, nothing turns red, no report complains. The only
  symptom is a wrong tax return. This is not hypothetical for you — *backwards
  card signs* is already in the old books.

  This migration puts a `check` constraint in the database itself requiring
  `ledger_cash_cents = -plaid_amount_cents` on every stored match, so a
  backwards match cannot be written even if something bypassed the screen
  entirely. A screen can be bypassed; a constraint cannot.

  **The second is worse, because it looks like success.** Suppose the bank took
  a $77 service charge and your books never heard of it. That fee is *already
  inside* the closing balance the bank sent you. When the reconciliation brings
  it across to compare like with like, **it cancels itself out** — the
  difference comes to exactly `$0.00` while the expense is missing from your
  profit and loss entirely. A reconciliation that congratulates you at that
  moment is worse than one that fails, because you would stop looking.

  So this migration stores **two separate answers**, not one: `ties` (did the
  arithmetic close?) and `complete` (is anything still unrecorded?). And it
  carries a `check (signed_off_at is null or complete)`, meaning **the database
  physically refuses to let a month be signed off while a settled bank line
  still has no entry.** The Washington State Auditor's BARS Manual §3.1.9.15(4)
  is the authority, in its own words: *"Identifying transactions from the bank
  accounts need to be recorded in the accounting records. For example, some of
  these items could include interest earned, bank fees or charges, NSF checks,
  and unrecorded deposits ... Accounting records should be updated for all such
  transactions identified in the bank statements."*

  What else it builds:
  1. The match tables, storing the evidence in **both directions** — bank row to
     journal and journal back to bank row. WAC 314-55-087(2)(b) requires the
     ability to *"trace any transaction back to the original source or forward
     to a final total"*, and a one-way link satisfies neither half of that. A
     match is never deleted when you change your mind; it is **superseded**, and
     the supersession is itself a record, because the retention period is five
     years.
  2. **Double-match protection** in both directions, so one bank line cannot be
     matched twice and one journal cannot absorb two bank lines.
  3. The **cut-over guard** — nothing can be matched into a period before
     `2026-01-01`, refused by the database rather than by a screen.
  4. **`gl_sign_off_bank_reconciliation(...)`** — owner-only, and it revokes a
     stale signature automatically: re-run a reconciliation after signing it and
     the signature clears, because a signature given to one set of numbers must
     not survive onto a different set.
  5. Owner-only RLS on everything new.

  Requires `is_owner()` (0185), `gl_journals`/`gl_submit_journal` (0172/0174) and
  the Plaid tables (0157). Its **§0 precondition guard** checks for all of them
  and stops with `MIGRATION_OUT_OF_ORDER` rather than half-building itself.
  Idempotent — verified by applying it repeatedly against a real PostgreSQL
  database, exit code 0 and zero errors every time.

  **Then run this one line and expect ZERO ROWS back:**

  ```sql
  select * from gl_audit_bank_wiring();
  ```

  If you are not sure what that means in practice, it is spelled out step by
  step in `docs/HOW_TO_RUN_A_MIGRATION.md`. The short version: that function
  checks the controls above and **lists only problems**, so an empty result —
  the words `(0 rows)` — is the all-clear. Anything printed is a problem
  described in plain English.

  **Until this is run, the new `/admin/books/bank` page still teaches
  everything, and every number on it is still computed live by the real engine
  (it is pure TypeScript and needs no database), but no bank match can be
  stored.**

- [ ] **`supabase/migrations/0190_owner_only_financial_tables.sql`** — books-06:
  closing the last hole in the owner lock.

  **What was wrong.** Back in `0185` we locked **the books** — every `gl_*`
  table — so that only you can open them. That was the right move and it worked.
  But it locked the *ledger*, and it did not lock **the accounts the ledger is
  built from**.

  Twenty-five tables were still set to `is_staff()`. That check means "is this
  person an active staff member?" — and nothing else. It does not ask what role
  they have. It says yes to a manager, yes to a content editor, yes to a
  read-only analyst. Any one of them could read:

  - **`plaid_transactions`** — every dollar in and out of every connected
    account, with merchant names and dates;
  - **`plaid_accounts`** — every account, its last four digits, and its balance;
  - **`manual_loans`** — every loan, the balance, the rate, the payment;
  - **`atm_cash_loads`** — how much cash went into the machine and when, which
    is not really an accounting fact at all. It tells someone when the most
    money is sitting in your building.

  Put those four together and a person who cannot open your books can rebuild
  your financial statements anyway. The lock on the front door was real; the
  window beside it was open.

  **And one of them was worse than a report.** `plaid_items` holds the Plaid
  **access token**. That is not a page of numbers, it is a **key**. Anyone
  holding it can pull your entire banking history from *outside* this
  application — where none of our gates apply and none of our logging sees it.
  A read-only analyst could read that row.

  **What this migration does.** It rewrites all twenty-five of those tables from
  `is_staff()` to `is_owner()`. Same lock that is already on your books, now on
  your bank feed, your ATM, your crypto, and your loans. Your own decision,
  applied where it was missing:

  > *"there is no reason anyone else needs to see my books or my financials
  > ever, so I want strict controls over all of those things. The only thing an
  > admin can do is pay vendors and pay employees."*

  **What it does NOT break, and why you can run it without worrying.**

  1. **Your syncs keep running.** Before writing this, every single place in the
     app that writes to these tables was checked one by one — all 78 of them.
     Every one uses the *service role*, which is not subject to these rules at
     all. Plaid, the crypto wallets, the ATM poller and the loan store are
     untouched.
  2. **Your admin can still do their job.** Paying vendors and paying employees
     live on different permissions (`payables.manage`, `staffing.manage`), and
     both still include admin. The **Banking** page — the payee vault where
     vendor and employee bank details live — deliberately stays where it was,
     because that *is* the pay-vendors tool.
  3. **The register keeps ringing.** `tax_settings` and `tax_category_rules`
     look like they belong in this list, and they were deliberately left out.
     They are the **sales tax and excise rates the point of sale reads to price
     a basket** — published state rates, nothing about your money. Lock those
     and every budtender is denied the rate needed to price a cart, and the
     store stops. That decision is written into the migration itself so nobody
     "tidies it up" later.

  It refuses to run out of order, like the last few have. If a prerequisite is
  missing it stops with `MIGRATION_OUT_OF_ORDER` and **names the exact file to
  run first** — and nothing is changed when it stops. Idempotent: verified by
  applying it twice against a real PostgreSQL database, exit code 0 both times,
  with the second run reporting `re-gated 0` because there was nothing left to
  do.

  **Then run this one line and expect ZERO ROWS back:**

  ```sql
  select * from gl_audit_financial_tables_gate();
  ```

  Same rule as always: this function **lists only problems**, so an empty
  result — the words `(0 rows)` — is the all-clear. It checks two different
  things, because they are two different failures: a table still readable by
  any staff member, and a table with no owner lock on it at all.

  That check was itself tested by deliberately breaking the lock on a table in a
  scratch database and confirming the function noticed, then restoring it and
  confirming it went quiet. A checker that says "all clear" on a broken lock
  would be the most dangerous thing in this repository, because it is the thing
  you would trust.

  **Until this is run**, the four money pages (`/admin/plaid`, `/admin/atm`,
  `/admin/crypto`, `/admin/loans`) already hide themselves from everyone but
  you — that half ships with the code. But the tables underneath stay readable
  by any active staff member until this file is applied.

## BOOKKEEPING BRANCH — books-80 — the factory reset (D-62, D-63)

- [ ] **`supabase/migrations/0209_factory_reset.sql`** — the clean-slate button
  for November 1st. This is the answer to "can I test everything and then
  completely wipe away all testing?" The answer is yes, but **only after this
  file is applied**, because the reset that existed before it (0069 → 0097 →
  0140) was sixty-eight migrations stale and would have left every test journal
  entry sitting on the books. See D-62.

  It runs **entirely inside your existing Supabase project.** No new project, no
  new environment variables, nothing to re-enter in Vercel — `integration_credentials`
  is deliberately on the KEEP list for exactly that reason.

  What it adds:

  1. `gl_factory_reset_preview()` — **read-only.** Owner-only. Tells you what is
     in the database before you touch anything: completed orders, CCRS batches,
     excise returns filed, posted journals. Run this first, every time.
  2. `gl_factory_reset(confirm_phrase, acknowledge_wac_314_55_087)` — the wipe.
     Owner-only. Refuses unless you type the phrase **`ERASE ALL TEST DATA`**
     exactly, and refuses again unless you pass `true` to acknowledge the
     five-year retention rule. Deletes from **134** tables in verified
     child→parent order and KEEPS **116** — your chart of accounts, your four
     entities, the shareholder register, staff, passkeys, the knowledge base,
     product masters, brands, vendors, site content, and the audit log.
  3. `gl_audit_factory_reset()` — the proof. **Returns only problems, so zero
     rows is the all-clear.**

  It temporarily lifts the ledger immutability triggers, and it does so through
  a **transaction-local** setting rather than `alter table ... disable trigger` —
  so if anything fails halfway, the exemption rolls back with the transaction and
  the ledger locks itself again automatically. There is no window in which the
  books are unprotected and nobody is looking.

  The reset **logs itself** into `audit_logs` as `ops.factory_reset`, and
  `audit_logs` is on the KEEP list. Your clean slate is clean, but it is not
  amnesiac: there is a permanent record that a reset happened, who did it, and
  when.

  **Run in this order, on or before October 31st:**

  ```sql
  select * from gl_factory_reset_preview();                       -- 1. look
  select * from gl_factory_reset('ERASE ALL TEST DATA', true);    -- 2. wipe
  select * from gl_audit_factory_reset();                         -- 3. expect ZERO ROWS
  ```

  **Until this is run**, there is no safe way to clear test data — the old
  "Reset operational data" button leaves the entire general ledger behind.

  Also fixes **D-63**: the retention guard inherited from 0097 told you the
  retention period was **three years**. WAC 314-55-087(1) has said **five years**
  since 10/12/2024 (WSR 24-19-040). The stale number was in the exact sentence
  shown to you at the moment of destruction. 0209 says five.

## SLICE 3 (customers) — 0232 — live customer visits and spend

- **`0232_customer_rollups.sql`** — fixes customers showing **0 visits / $0 spend**
  even though they have purchases. Nothing ever kept `visit_count`,
  `lifetime_spend_minor_units` or `last_visit_at` up to date, and the Cultivera
  import had written the OLD POS's lifetime spend into `lifetime_spend_minor_units`.

  What it does:

  1. Adds `customers.imported_spend_minor_units` and — **only in the run that
     creates the column** — copies the Cultivera figure into it for imported
     customers. A re-run never copies again, so the old-POS number is preserved
     exactly once and never overwritten by live figures.
  2. Adds `customers.first_visit_at`.
  3. Installs `customer_rollup_compute(uuid)` / `customer_rollup_recompute(uuid)`
     and triggers on `orders` (insert, delete, and updates of status /
     customer_id / total / completed_at / placed_at) and on `customer_returns`.
     A visit is a **completed** order linked to the customer (the same revenue
     basis as every report); spend is what they paid **less refunds**, never
     below zero. Voids, cancellations and online orders collected at the
     register (the register sale is the sale of record) are never double counted.
  4. Back-fills every customer once.
  5. Adds `customer_rollup_audit()` — returns only customers whose stored
     figures disagree with a fresh recompute. **Zero rows is the all-clear.**
  6. Locks the functions to `service_role`, adds three indexes, reloads the API schema.

  Safe to re-run (verified: all 232 migrations apply on a clean database and
  0232 re-applies cleanly; 20 trigger scenarios checked in
  `scripts/recon/customer-rollups-pg-check.sql`).

  **Run it, then check:**

  ```sql
  select * from customer_rollup_audit();   -- expect ZERO ROWS
  ```

  **Until it is run**, the customer pages still show correct numbers — they
  calculate them straight from orders and display a note saying 0232 is pending —
  but sorting the customer list by visits / spend / recent visit uses the old
  (empty) columns.

## USAGE-3 — 0233 — one round-trip for the Orders board poll

- [ ] `0233_orders_board_snapshot.sql` — adds the read-only function
  `orders_board_snapshot(p_arrivals_limit, p_exclude_origins)` returning one
  small jsonb document: per-status counts (every status present, zero when
  empty), the newest arrivals, and the latest `orders` / `leafly_orders`
  change stamps.

  **Why:** the Orders dashboard polls `/api/admin/orders/count` every 15 s
  while the tab is open (that cadence is pinned — the chime must land within
  15 s). Each poll used to cost **ten** PostgREST requests (seven
  `count(*)`, one arrivals list, two `max(updated_at)`), i.e. ~2,400
  requests an hour per open tab, all counted against Supabase egress and
  Vercel function time. After this migration it is **one**. The board page's
  stat cards and the owner cockpit also drop from seven count queries to one.

  **Until it is run** everything works exactly as before — the code calls the
  function, sees PostgREST's "function not found", and runs the old ten
  queries. Only the saving waits.

  Safe to re-run (drop + create; verified: all 233 migrations apply on a
  clean Postgres 15 and 0233 re-applies cleanly; scenario script
  `scripts/recon/orders-board-snapshot-pg-check.sql` passed).

  **Run it, then check:**

  ```sql
  select public.orders_board_snapshot();   -- one jsonb row with counts / arrivals / stamps
  ```

## S04 — 0234 — product identity columns (one key per product)

- [ ] `0234_product_identity.sql` — adds nullable `identity_key` (the S03
  product identity: vendor + brand + product + canonical size + website
  category) and `kb_product_id` (link to the knowledge-base product) to
  `catalog_product_drafts`, `inventory_lots`, `menu_items`,
  `product_enrichments`, and `identity_key` to `kb_products`. Drafts also gain
  `brand_id`, `vendor_id`, `lot_code`, `sku`, `strain_type` and
  `restock_of_card_key` (a restock hint for the approval card). Enrichments gain
  `first_manifest_id`, `last_manifest_id`, `last_received_at`. Every new column
  is empty until later slices fill it; each lookup column gets a small partial
  index that only covers filled rows.

  **Why:** today the same product is recognized by four different keys in four
  places (POS key on drafts, lowercase name string in the KB bridge, spaced
  slugs in classification memory, dashed slugs in the KB). S03 built ONE key in
  code; this migration gives it a home in the database so S05 can stamp it the
  moment a manifest is received and the approval card can say "this looks like
  a restock of X" and "linked to a known product". The identity key is extra
  evidence only — the POS product key is still what matches a draft to a menu
  card, so nothing can be merged or hidden by this.

  **Until it is run** everything works exactly as before. The menu does not ask
  for the new columns, and every writer that uses them (S05 onward) notices the
  column is missing and writes the row without them.

  Safe to re-run (`add column if not exists` / `create index if not exists`;
  the foreign keys are declared inline with their column, so a re-run adds
  nothing; verified: all 234 migrations apply on a
  clean Postgres 15 and 0234 re-applies cleanly; scenario script
  `scripts/recon/product-identity-pg-check.sql` passed). Deleting a knowledge
  base product clears the link (`on delete set null`), it never deletes a lot
  or draft.

  **Run it, then check:**

  ```sql
  select table_name, column_name, data_type
    from information_schema.columns
   where table_schema = 'public'
     and column_name in ('identity_key', 'kb_product_id', 'restock_of_card_key')
   order by table_name, column_name;
  -- expect 10 rows: identity_key on 5 tables, kb_product_id on 4, restock_of_card_key on drafts
  ```

## S05 — no new migration — identity stamped at receiving (uses 0234)

S05 adds **no SQL**. It starts FILLING the 0234 columns: each received lot
gets `identity_key`, each onboarding draft copies `identity_key`, `brand_id`,
`vendor_id`, `lot_code`, `strain_type` (plus `restock_of_card_key` when the
product matches exactly one live menu card), and after finalize the lots and
drafts get `kb_product_id` when a knowledge-base product exists.

**Before 0234 is run** nothing breaks: every writer notices the missing column,
writes the row without it once, and stops sending it for the rest of that
manifest. The manifest timeline says the knowledge-base link was skipped
because 0234 is not applied yet.

**Rollback without a deploy:** set `INTAKE_IDENTITY_STAMP=off` in Vercel.

**After 0234 is run and the next manifest is finalized, check:**

```sql
select count(*) filter (where identity_key is not null)   as lots_with_identity,
       count(*) filter (where kb_product_id is not null)  as lots_linked_to_kb
  from public.inventory_lots
 where created_at > now() - interval '1 day';

select event_type, note, created_at
  from public.manifest_events
 where event_type in ('kb_link', 'kb_writeback_error')
 order by created_at desc
 limit 5;
```

## S06 — no new migration — field-by-field AI lookup

S06 adds **no SQL**. The AI Lookup panels (Product Onboarding and Enrichment)
now show a "Field-by-field evidence" table and, when Gemini answered, Google
Search Suggestions. Rollback without a migration: set `LOOKUP_SCHEMA_V2=off`
in Vercel.

## S08 — 0235 — attached facts + append-only fact history

- [ ] `0235_attached_facts.sql` — **Run 0234 first** (the file refuses with
  `MIGRATION_OUT_OF_ORDER` if 0234 is missing). Adds two empty jsonb columns
  to `catalog_product_drafts`, `attached_facts` and `attached_facts_provenance`,
  to hold the facts married to a draft (description, effects, terpenes…) and
  who or what supplied each one. It also adds one new table,
  `product_fact_provenance`: a permanent, **append-only** history of every
  product fact written, with its source, its confidence (0 to 1) and the
  links it came from.

  **Why:** today a draft has nowhere to keep what Gemini, the knowledge base
  or you said about a product, and nothing records who set a fact or when.
  This is the storage the next slices build on: S07 (one write door with a
  receipt), S09 (remember a product before paying for a Gemini call) and S11
  (source chips per field on the onboarding row).

  **Until it is run** nothing changes. No code reads or writes these yet (a
  test enforces that), so running it early is safe, and so is running it
  late.

  **Rules the database now enforces for you:**

  - A fact's source must be one of: manifest, coa, kb_published, kb_draft,
    gemini, human, remembered, cultivera. Anything else is refused.
  - A history row can never be edited, deleted or truncated. A correction is
    a new row, and the newest one wins.
  - A confidence of 95 is refused, because the scale is 0 to 1, so it must be
    0.95.
  - Only the server can read the table (row-level security on, no policy).
  - The factory reset **keeps** this history, like the knowledge base.

  Safe to re-run (`add column if not exists`, `create table/index if not
  exists`, `create or replace function`, `drop trigger if exists` before each
  `create trigger`). Verified: all 235 migrations apply on a clean Postgres 15,
  0235 re-applies cleanly, and the scenario script
  `scripts/recon/attached-facts-pg-check.sql` passed.

  **Run it, then check:**

  ```sql
  select column_name, data_type
    from information_schema.columns
   where table_schema = 'public' and table_name = 'catalog_product_drafts'
     and column_name in ('attached_facts', 'attached_facts_provenance');
  -- expect 2 rows, both jsonb

  select count(*) as columns
    from information_schema.columns
   where table_schema = 'public' and table_name = 'product_fact_provenance';
  -- expect 13

  select tgname from pg_trigger
   where tgrelid = 'public.product_fact_provenance'::regclass and not tgisinternal
   order by tgname;
  -- expect 2 rows: trg_pfp_append_only, trg_pfp_no_truncate
  ```

## S15 — 0236 — one archival rule for every publish

- [ ] `0236_publish_archive_rule.sql` — replaces two database functions,
  `publish_menu_version` and `clean_slate_test_data`. No tables or columns
  change. It does not depend on 0234 or 0235, but running them in number
  order (0234, 0235, 0236) is the simplest habit.

  **Why:** until now there were three different rules for which waiting menu
  updates get archived when a menu goes live (bible S15, findings F-057,
  F-058, F-042). The database only archived after a POS spreadsheet publish,
  and never touched updates built from receiving (a `NULL <> x` test is never
  true in SQL). The two app paths each covered a different half. So a
  Cultivera upload that was not published, followed by an approval that
  published itself, stayed on the Publish page forever with a red "Outdated"
  chip, and publishing it by mistake would have taken every received product
  off the menu.

  **What it does:** one rule for every publish. Every *staged* update of any
  origin created **before** the one just published is archived, and the row
  records why in `summary_json` (`archived_reason` =
  `superseded_by_publish:<id>`, `archived_at`). Newer staged updates are left
  alone. Publishing an id that does not exist now fails loudly
  (`PUBLISH_VERSION_NOT_FOUND`) instead of silently taking the live menu
  down. The factory reset (`clean_slate_test_data`) now restores the most
  recently **live** menu, never an update that was only ever staged.
  Execute rights are narrowed to the server (`service_role`) only.

  **Until it is run** nothing breaks. The app already applies exactly the
  same rule right after every publish (S15 `archiveSupersededStaged`), so
  you get the fix today. Once 0236 is in, the app pass simply finds nothing
  left to archive.

  Safe to re-run (`create or replace function`, grants are idempotent).
  Verified: all 236 migrations apply on a clean Postgres 15, 0236 re-applies
  cleanly, and the scenario script
  `scripts/recon/publish-archive-rule-pg-check.sql` passed (including a proof
  that the old functions had the bug, via the rollback file). 12 deliberate
  sabotages of the SQL were each caught by that script.

  **Run it, then check:**

  ```sql
  select obj_description('public.publish_menu_version(uuid,uuid)'::regprocedure, 'pg_proc')
         like '0236 / S15%' as publish_ok,
         obj_description('public.clean_slate_test_data()'::regprocedure, 'pg_proc')
         like '0236 / S15%' as clean_slate_ok;
  -- expect true, true

  select has_function_privilege('anon', 'public.publish_menu_version(uuid,uuid)', 'execute') as anon_can_publish,
         has_function_privilege('authenticated', 'public.publish_menu_version(uuid,uuid)', 'execute') as users_can_publish;
  -- expect false, false
  ```

  **Rollback (only if needed):** paste
  `supabase/rollbacks/0236_publish_archive_rule.rollback.sql` into the SQL
  editor. It restores the previous function bodies (0002 and 0152) word for
  word, with their previous grants. The app keeps applying the one rule
  either way.

## S30 — 0237 — fact review for products that arrive by receiving

- [ ] `0237_fact_review_for_versions.sql` — changes one table,
  `pos_fact_reviews` (the fact-review decision log from 0139). Additive
  only: existing rows are untouched. Depends on 0139, 0023 and 0026 (all long
  applied); the file refuses to run, by name, if any is missing.

  **Why:** when the extraction engine could not verify a fact on an
  mg-dosed product that came in on a delivery (for example a name that says
  "100mg THC" with empty potency columns), the menu update was held. The only
  place to answer a flagged fact was the Menu Imports review page, and that
  page needs a POS spreadsheet import (`import_id` was NOT NULL). A received
  product never has one, so the hold had no exit except publishing by hand
  (bible S30, findings F-094, F-095, F-118).

  **What it does:** `import_id` becomes nullable. Three columns are added:
  `manifest_id` (the delivery; the decision is deleted with it),
  `draft_id` (the Product Onboarding row it was made on; set null if that
  draft is ever deleted) and `flag_signature` (which flagged facts you looked
  at). If the facts change later, the old answer no longer counts and you are
  asked again. Every row must have exactly one scope, an import or a delivery
  (`pos_fact_reviews_one_scope`). There is one decision per delivery + lot
  (`pos_fact_reviews_manifest_item_key`), so pressing a button twice updates
  the same row.

  **What you will see after it is run:** on Product Onboarding → Approved,
  a product whose delivery is held shows "A fact on this product needs your
  eyes" with three buttons: **The facts are right**, **Fix the facts…** (the
  same fields and compliance questions as the Menu Imports review) and
  **Keep it off the menu**. One click saves your answer (with your name, in
  the audit log) and rebuilds the delivery's menu update. When nothing else is
  flagged, the update publishes itself.

  **Until it is run** nothing breaks. A held update stays held, exactly as
  today, and can still be published by hand under Admin → Publish Menu.
  Product Onboarding says this migration is what turns the buttons on, and a
  click reports "needs database migration 0237" instead of failing.

  Safe to re-run (`if not exists`, constraints dropped and re-added by name).
  Verified: all 237 migrations apply on a clean Postgres 15, 0237 re-applies
  cleanly, and the scenario script
  `scripts/recon/fact-review-for-versions-pg-check.sql` passed. It covers
  receiving rows accepted, latest-wins upsert, both/neither scope refused by
  name, import rows unchanged, cascade + set null, idempotence, and rollback
  then re-apply. 3 deliberate sabotages of the SQL were each caught by that
  script.

  **Run it, then check:**

  ```sql
  select count(*) filter (where column_name in ('manifest_id', 'draft_id', 'flag_signature')) as new_columns,
         bool_or(column_name = 'import_id' and is_nullable = 'YES') as import_id_nullable
    from information_schema.columns
   where table_schema = 'public' and table_name = 'pos_fact_reviews';
  -- expect 3, true

  select conname
    from pg_constraint
   where conrelid = 'public.pos_fact_reviews'::regclass
     and conname in ('pos_fact_reviews_one_scope', 'pos_fact_reviews_manifest_item_key')
   order by conname;
  -- expect both names
  ```

  **Rollback (only if needed):** paste
  `supabase/rollbacks/0237_fact_review_for_versions.rollback.sql` into the SQL
  editor. It deletes the receiving-scoped decisions (they cannot exist without
  a delivery), drops the two constraints and three columns, and restores
  `import_id NOT NULL`. Held receiving updates then go back to
  publish-by-hand.

## D-81 — 0238 — the factory reset can finish

- [ ] `0238_factory_reset_reaches_every_guard.sql` — replaces four database
  functions (the guards on `gl_template_changes`, `gl_opening_balances`,
  `gl_override_log` and `gl_audit_events`). It does not change any table and
  does not touch any row. It depends on 0172, 0174, 0176, 0177 and 0209 (all
  long applied). If any is missing, the file refuses to run and names it.

  **Why:** Admin → Settings → Reset ("Reset all test data") said
  "Reset failed" even with the retention box ticked and `ERASE ALL TEST DATA`
  typed. The reset (0209) empties everything in one transaction. When
  it reached a table whose guard refuses deletes, the whole reset was undone.
  0209 opened a door in three guards for the reset only. It missed four
  places (D-81):
  `gl_template_changes` (a posting template was ever edited),
  `gl_override_log` (a journal was ever self-approved under the owner override),
  posted `gl_opening_balances`, and `gl_audit_events`. The last one blocks as
  soon as ONE journal was posted or approved through the app. Deleting that
  journal makes Postgres blank the journal link on its audit rows, and the
  audit guard refused that change.

  **What it does:** each of the four guards gets the same door 0209 uses,
  checked first. It is open only inside the transaction the reset itself runs
  in, and it closes by itself when that transaction ends. Outside a reset
  every guard refuses exactly as before. Editing is still refused always. The
  audit guard lets through only the one change the database makes itself
  (a link going blank, every other column identical), and only during a reset.

  **Until it is run** the reset keeps failing, and nothing else changes.

  Safe to re-run (`create or replace` only). Verified: all 238 migrations
  apply on a clean Postgres 15, 0238 re-applies cleanly, and the scenario
  script `scripts/recon/factory-reset-guards-pg-check.sql` passed. It makes
  real test data through the app functions (template edit, a 6,000 dollar
  journal approved and posted, a posted opening balance). It then shows every
  guard still refusing outside a reset, runs the real `gl_factory_reset`
  (succeeds, every wiped table empty, templates kept) and proves the door is
  shut afterwards. It restores the rollback (the reset fails again), then
  re-applies 0238 twice (it works again). All of it in a rolled-back
  transaction.

  **Run it, then check:**

  ```sql
  select p.proname,
         pg_get_functiondef(p.oid) like '%gl_factory_reset_active%' as reset_can_pass
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('gl_guard_template_changes_append_only', 'gl_ob_guard_frozen',
                       'gl_override_log_is_append_only', 'gl_guard_audit_append_only')
   order by p.proname;
  -- expect 4 rows, every one true

  select pg_get_functiondef('public.gl_guard_audit_append_only()'::regprocedure)
         like '%to_jsonb(new)%' as audit_fk_rewrite_allowed;
  -- expect true (false means 0238 did not run: the audit guard still has only the 0209 door)
  ```

  Then run the reset again: Admin → Settings → Reset, tick the retention
  box, type `ERASE ALL TEST DATA`. The "looks like real trade" warning is
  expected after testing with real data. The box is how you confirm it.

  **Rollback (only if needed):** paste
  `supabase/rollbacks/0238_factory_reset_reaches_every_guard.rollback.sql`
  into the SQL editor. It puts back the 0174, 0176, 0177 and 0209 guard
  bodies. The reset then fails again as described above.

## S32 — 0239 — remember where a look-alike product belongs

- [ ] `0239_intake_merge_decisions.sql` — creates one new table,
  `intake_merge_decisions`. It changes no existing table and touches no row.
  Its only link is `decided_by` → `staff_profiles` (set null if that staff
  row is ever deleted).

  **Why:** when a delivered product looks like two or more cards already on
  your menu (same vendor, category and product family), the store never
  guesses. It adds the product as its own card and warns "Matched more than
  one live card". Until now there was nowhere to save your answer, so the
  same warning came back on every delivery of that product (bible S32,
  findings F-123, F-096, F-066).

  **What it does:** one row per product identity holds your answer:
  **Join this card** (the lots go on the card you picked) or **Keep
  separate** (it is a different product). The answer is used only while the
  cards it matches are the same cards you compared. If a card is hidden,
  added or removed, the answer is ignored and you are asked again. Every row
  must be a valid answer: a join always names a card, keep-separate never
  does, and at least two cards were compared. Row-level security is on with
  no policy, so only the server can read or write it.

  **What you will see after it is run:** on a menu update (Menu Imports →
  the receiving version) the warning's button **Compare & choose** opens
  "This product looks like more than one card on your menu" with the cards
  side by side. One click saves your answer (with your name, on the
  delivery's timeline and in the audit log) and rebuilds that delivery's menu
  update. **Forget my choice** deletes the answer.

  **Until it is run** nothing breaks. The warning and the comparison page
  work, and the buttons say this migration is what saves the answer. The
  menu is built exactly as before.

  Safe to re-run (`create table if not exists`). Verified: all 239
  migrations apply on a clean Postgres 15, 0239 re-applies cleanly, each
  check refused a bad row (a join with no card, keep-separate naming a card,
  an unknown answer, fewer than two cards), an answer saved twice kept one
  row, and the rollback dropped the table.

  **Run it, then check:**

  ```sql
  select c.relrowsecurity as rls_on,
         (select count(*) from pg_policies p where p.tablename = 'intake_merge_decisions') as policies
    from pg_class c
   where c.oid = 'public.intake_merge_decisions'::regclass;
  -- expect true, 0

  select conname
    from pg_constraint
   where conrelid = 'public.intake_merge_decisions'::regclass
     and contype = 'c'
   order by conname;
  -- expect intake_merge_decisions_decision_check,
  --        intake_merge_decisions_target_matches_decision,
  --        intake_merge_decisions_two_or_more_candidates
  ```

  **Rollback (only if needed):** "Revert code; the table can stay (unused).
  Or drop the table — the planner treats a missing table as 'no decisions'."
  To drop it, paste `supabase/rollbacks/0239_intake_merge_decisions.rollback.sql`
  into the SQL editor. Every saved answer is forgotten, and the warning returns
  on the next delivery of each of those products.

## D-82 — 0240 — the factory reset no longer times out

- [ ] `0240_factory_reset_scales.sql` — replaces the factory reset function
  (and gives the preview and the post-reset check the same time limits). It
  changes no table and touches no row. It depends on 0209. If 0209 is missing,
  the file refuses to run and names it.

  **Easiest way to run it:** open **Admin → Settings → Factory reset**. A
  yellow box has a **Copy the upgrade** button and a link to the Supabase SQL
  editor. Paste, click **Run**. When Supabase warns *Potential issue
  detected / This query includes destructive operations*, click **Run query**.
  The warning is expected because the new reset uses the word `truncate`.
  Installing it deletes nothing. You should see `Success. No rows returned`.
  Refresh the reset page and the yellow box is gone. Every click is written
  out in `docs/MICHAEL-0240-fix-the-reset-button.md`.

  **Why:** pressing the reset showed
  `Reset failed: canceling statement due to statement timeout`. Supabase stops
  website requests after 8 seconds. The 0209 reset deleted 139 tables row by
  row and fired every row trigger (the worst is the 0232 customer-totals
  trigger on orders), so with the CCRS and Cultivera uploads it could not
  finish in time. Nothing was deleted. The whole reset was undone each time.

  **What it does:** the same owner check, typed phrase, retention guard,
  audit line and result as before. It checks first that every table exists and
  that no kept table points at a wiped one. Then it locks the 139 tables,
  counts each one (so the per-table numbers are still exact), and empties all
  of them with one `TRUNCATE`. The time this takes does not grow with the
  number of rows. It declares its own limits (55 s statement, 20 s lock wait),
  but it needs well under 1 s.

  Safe to re-run (`create or replace` and `alter function` only). Verified on
  Postgres 15 with all 240 migrations and 40,000 orders plus 2.4 million CCRS
  rows, under the same 8 s limit Supabase uses: the 0209 reset was canceled
  at 8.0 s, and the 0240 reset finished in 0.39 s with all 139 tables empty,
  exact counts and a clean post-reset check.
  `scripts/recon/factory-reset-scales-pg-check.sql` passed, and it failed on
  each of 3 deliberate sabotages. The D-81 guards script still passes.

  **Run it, then check (optional; the yellow box disappearing is the check):**

  ```sql
  select p.proname, p.proconfig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('gl_factory_reset', 'gl_factory_reset_preview', 'gl_audit_factory_reset')
   order by p.proname;
  -- expect 3 rows, each {search_path=public,statement_timeout=55s,lock_timeout=20s}
  ```

  **Rollback (only if needed):** paste
  `supabase/rollbacks/0240_factory_reset_scales.rollback.sql` into the SQL
  editor. It puts back the 0209 row-by-row reset, and the button times out
  again on realistic data.

## R15a — 0241 — Cultivera THC/CBD reach the inventory table

- [ ] `0241_inventory_lot_pos_potency.sql` — adds six empty (nullable) columns
  to `inventory_lots`: `pos_thc`, `pos_thca`, `pos_cbd`, `pos_cbda`,
  `pos_potency_unit`, `pos_potency_set_at`, plus two guarded checks (the unit
  is `%` or `mg`, and no value is below 0). It changes no existing row.

  **How to run it:** open the Supabase SQL editor, paste the whole file, and
  click **Run**. You should see `Success. No rows returned`. Safe to re-run
  (`add column if not exists`, and each check is added only if missing).

  **Why:** the Cultivera INVENTORIES spreadsheet carries THC and CBD for every
  lot, but the inventory table only read lab certificates (`lab_results`).
  Writing the spreadsheet numbers as a lab result would make the COA column
  claim a certificate that does not exist, so they get their own columns. The
  app shows COA numbers first and the spreadsheet numbers second, labelled as
  not-a-COA (`src/lib/pos/lot-potency-core.ts`). CBN and CBC are not columns
  in the Cultivera export. When a product name states them, they go into the
  existing `minor_cannabinoids_json` (0138).

  **After running it (for lots that were already uploaded, with no re-upload
  needed):** open **Admin → Menu imports → the Cultivera upload** and press
  **Fill received dates & cannabinoids from the spreadsheet**. It only fills
  blanks, never overwrites, and is safe to press again. Before 0241 is applied,
  that button fills only the received dates and the name-stated minor
  cannabinoids, and the importer retries without the six columns.

  Verified on Postgres 15: applied twice cleanly in a rolled-back transaction,
  with all six columns and both checks present after the second run.

  **Run it, then check (optional):**

  ```sql
  select column_name from information_schema.columns
   where table_schema = 'public' and table_name = 'inventory_lots'
     and column_name in ('pos_thc','pos_thca','pos_cbd','pos_cbda','pos_potency_unit','pos_potency_set_at')
   order by column_name;
  -- expect 6 rows: pos_cbd, pos_cbda, pos_potency_set_at, pos_potency_unit, pos_thc, pos_thca
  ```

  **Rollback (only if needed):** "Revert code; the columns can stay (unused)."
  The app reads them only when present.

## S13 — 0242 — look up a whole manifest with one button

- [ ] `0242_lookup_jobs.sql` — creates two new tables, `lookup_jobs` and
  `lookup_job_items`. It changes no existing table and touches no row. The
  only link is `lookup_job_items.job_id` → `lookup_jobs` (the items go with
  their job). `manifest_id` and `draft_id` are plain stamps with no link, so
  the factory reset can still empty manifests and drafts.

  **Why:** Product Onboarding looks a product up one row at a time. For a
  40-line manifest that is 40 clicks, and a browser tab held open for up to
  five minutes per product (bible S13, finding F-017).

  **What it does:** each press of **Look up all N products on this manifest**
  makes one job row plus one item row per product in Needs review. A
  once-a-minute server job (`/api/cron/lookup-jobs`) does the work, so you
  can close the tab. At most one job per manifest can be active at a time (a
  partial unique index), so pressing the button twice gives you the same
  job. Each product is claimed with a compare-and-swap, so a doubled cron
  tick never looks a product up twice. A product that fails is marked failed
  with a plain reason and the job carries on. Every item records how many
  paid AI web lookups it used, so the job shows its cost. Row-level security
  is on with no policy, so only the server can read or write these tables.

  **What you will see after it is run:** on **Product Onboarding**, with one
  delivery picked, the **Look up all N products on this manifest** button,
  then a progress line such as "9 of 14 looked up · 31 facts attached ·
  6 need your eye" with the cost underneath, and each row shows its own
  result.

  **Until it is run** nothing breaks. The button explains that this
  migration is what turns it on, the cron finds no table and does nothing,
  and the per-row AI Lookup works exactly as before.

  Safe to re-run (`create table if not exists`, `create index if not
  exists`). Verified on Postgres 15 with `scripts/recon/lookup-jobs-pg-check.sql`:
  0242 applied twice in one rolled-back transaction; a second active job for
  the same manifest was refused and a new job after the first finished was
  accepted; bad statuses, a duplicate product in one job and a negative
  `ai_calls` were refused; items cascaded with their job; RLS was on with no
  policy; and the rollback dropped both tables. With the unique index made
  non-unique on purpose, the check failed ("second active job was accepted").

  **Run it, then check:**

  ```sql
  select c.relname, c.relrowsecurity as rls_on,
         (select count(*) from pg_policies p where p.tablename = c.relname) as policies
    from pg_class c
   where c.relname in ('lookup_jobs', 'lookup_job_items')
     and c.relkind = 'r'
   order by c.relname;
  -- expect 2 rows: lookup_job_items true 0, lookup_jobs true 0

  select indexname from pg_indexes
   where tablename = 'lookup_jobs' and indexname = 'lookup_jobs_one_active_per_manifest';
  -- expect 1 row
  ```

  **Rollback (only if needed):** set `MANIFEST_BATCH_LOOKUP=off` in Vercel.
  The button and progress panel disappear, the cron does nothing, and the
  per-row lookup stays. To remove the tables as well, paste
  `supabase/rollbacks/0242_lookup_jobs.rollback.sql` into the SQL editor.
  Every batch record is forgotten. Facts a batch attached stay where they
  landed, because they were written by the normal save path.

## S36 — 0243 — suggestions explain themselves, and a "Reject" sticks

- [ ] `0243_master_suggestions_v2.sql` — adds one empty column,
  `product_master_suggestions.evidence_json`, and creates one new table,
  `product_master_pair_decisions`. It changes no existing row. The only link
  is `decided_by` → `staff_profiles` (cleared, not deleted, if a staff member
  is removed).

  **Why:** the Suggestions tab on **Product Mastering** gave every match the
  same score and the same reason, never counted evidence *against* a match,
  and a rejected suggestion came straight back the next time you pressed
  **Generate suggestions** (bible S36, findings F-129 and F-130).

  **What it does:** every suggestion now saves its field-by-field reasons
  (same vendor, same strain, same size twice, and so on) in `evidence_json`.
  When you press **Reject**, one row per pair of cards in that suggestion is
  saved with a fingerprint of both cards' vendor, brand, strain, market and
  sizes. That pair is then left out of every future suggestion until one of
  the two cards changes one of those things. Row-level security is on with
  no policy, so only the server can read or write the table.

  **Before it is run** the new code still works: suggestions are scored and
  shown with a Strong / Likely / Review badge, but their reasons are not
  saved (the card shows a one-line reason instead), and **Reject** rejects
  without remembering. An orange banner on the page says the migration is
  missing.

  **What you will see after it is run:** each suggestion shows a badge such
  as "Strong · 99%" and a row of green plus lines and orange minus lines.
  After **Reject**, the banner says "Suggestion rejected. 3 pair(s) will stay
  hidden until one of the products changes." Pressing **Generate
  suggestions** again does not bring them back, and the banner says how many
  rejected pairs stayed hidden.

  Safe to re-run (`add column if not exists`, `create table if not exists`).
  Verified on Postgres 15 with `scripts/recon/master-suggestions-v2-pg-check.sql`:
  0243 applied twice in one rolled-back transaction; an ordered pair was
  accepted; a reversed pair, a self pair, a duplicate pair, a decision other
  than `not_a_match` and a missing fingerprint were refused; an upsert
  replaced the fingerprint; removing the staff member kept the row; RLS was on
  with no policy; and the rollback removed the table and the column without
  losing any suggestion. With the ordering check removed on purpose, the
  check failed ("reversed pair was accepted").

  **Run it, then check:**

  ```sql
  select column_name, data_type from information_schema.columns
   where table_name = 'product_master_suggestions' and column_name = 'evidence_json';
  -- expect 1 row: evidence_json jsonb

  select c.relname, c.relrowsecurity as rls_on,
         (select count(*) from pg_policies p where p.tablename = c.relname) as policies
    from pg_class c
   where c.relname = 'product_master_pair_decisions' and c.relkind = 'r';
  -- expect 1 row: product_master_pair_decisions true 0
  ```

  **Rollback (only if needed):** revert the code; the column and table can
  stay unused. To remove them as well, paste
  `supabase/rollbacks/0243_master_suggestions_v2.rollback.sql` into the SQL
  editor (this forgets every remembered rejection).

## R25 A — 0244 — intake lots get their received date and strain type

- [ ] `0244_intake_lot_received_date_strain_type_backfill.sql` — DATA ONLY
  (no new columns; needs 0214's `received_on` columns, which you already
  have). It fills two facts on lots that came in through intake:

  1. **Received date** = the Pacific day the manifest was accepted in
     Receiving (the earlier of the manifest's accepted time and the lot's
     first "Accepted from vendor manifest intake" stock entry, so a
     re-finalize cannot move it later). Only for lots that were accepted
     (sellable or held), only where the date is still blank — a date you
     typed or the POS import gave is never touched. The Cultivera import's
     synthetic manifest (`POS-IMPORT-…`) is skipped.
  2. **Strain type** = the type you picked on the approved Product
     Onboarding draft for that lot (latest approval wins), marked as coming
     from a reviewer. A lot you hand-edited after approving is left alone.

  Every change writes one `audit_logs` row (`actor_email = 'migration:0244'`).
  New intakes do this by themselves from now on (the finalize stamps the date;
  approval copies the strain type), so this only catches up existing lots.

  Safe to re-run (it only fills what is still missing). Verified on Postgres
  15 with `scripts/recon/intake-lot-facts-pg-check.sql`: applied twice in one
  rolled-back transaction with every edge case asserted, an exact rollback,
  and 19 deliberate SQL mutations all caught (`scripts/r25/mutate_a_sql.py`).

  **Run it, then check:**

  ```sql
  select action, count(*) from public.audit_logs
   where actor_email = 'migration:0244' group by action;
  -- received_on_backfill = lots that got a date; strain_type_backfill = lots
  -- that got your pick

  select count(*) as intake_lots_still_without_date
    from public.inventory_lots l join public.inbound_manifests m on m.id = l.manifest_id
   where l.received_on is null and l.disposition = 'accepted' and m.accepted_at is not null
     and coalesce(m.manifest_number, '') not like 'POS-IMPORT-%';
  -- expect 0
  ```

  **Rollback (only if needed):** paste
  `supabase/rollbacks/0244_intake_lot_received_date_strain_type_backfill.rollback.sql`
  into the SQL editor. It restores exactly what 0244 changed, except where a
  person has since changed the value again (those are kept).

## R26 — 0245 — the Invoice # found in the documents is saved

- [ ] `0245_manifest_invoice_number_detected.sql` — two new empty columns on
  `inbound_manifests`: `invoice_number_detected` (the invoice / order # the
  intake found by reading ALL of a delivery's documents — the transfer JSON,
  the vendor's invoice PDF, the manifest PDF, the email) and
  `invoice_number_source` (which document it came from, e.g.
  `invoice:vision+layer:QGT_FreddysFuego_INVOICE.pdf`). Nothing is filled in
  by the migration; new deliveries and the **Run AI extract** button fill it.
  The Invoice # column shows: your own correction first, then this found
  number, then the old one-document scan, then the manifest number.

  Until you run it, the app keeps working exactly as before (the save quietly
  skips). Safe to re-run. Verified on Postgres 15: all 245 migrations applied
  in order on a fresh database, 0245 re-applied cleanly, and
  `scripts/recon/invoice-number-detected-pg-check.sql` passed (6 deliberate
  SQL mutations all caught).

  **Run it, then check:**

  ```sql
  select column_name, data_type, is_nullable from information_schema.columns
   where table_schema = 'public' and table_name = 'inbound_manifests'
     and column_name in ('invoice_number_detected', 'invoice_number_source');
  -- expect 2 rows: text, YES
  ```

  **Rollback (only if needed):** revert the code; the columns can stay unused.
  To remove them as well, paste
  `supabase/rollbacks/0245_manifest_invoice_number_detected.rollback.sql`
  into the SQL editor (this forgets the numbers that were found).

## R27 — 0251 — total THC/CBD follow the Washington rule

- [ ] `0251_wa_total_thc_cbd_repair.sql` — no new tables or columns. It
  repairs THC numbers already saved. Until now the transfer reader saved the
  lab's **total cannabinoids** (THC + CBD + everything else) as "total THC".
  Your Apple Cardamom showed 0.7045% THC, but the lab's own total THC is
  0.2456%. Washington's rule (WAC 314-55-102) is total THC = THC + 0.877 ×
  THCA, and total CBD works the same way. That is the number the lab itself
  reports as `total-thc` / `total-cbd`.

  The migration copies the lab's own reported totals into `lab_results`. It
  only does this where the lab reported them as a number of 0 or more, and
  only where the saved value is different. A lab result with no reported
  total is left alone: no formula is applied and nothing is guessed. Product
  Onboarding drafts and Knowledge Base products that were copied from that
  lab result are corrected too, but only while they still hold the old
  copied number. Anything a person has changed since then is kept. Menu cards
  are not touched; they pick up the right number the next time they are
  built. Every change gets an audit row (`migration:0251`) that keeps the old
  value.

  The code fix in the same release stops new deliveries from getting it
  wrong, whether or not you run this. Safe to re-run: the second run changes
  nothing. Verified on Postgres 15: all 251 migrations applied in order on a
  fresh database, 0251 re-applied cleanly, and
  `scripts/recon/wa-total-thc-repair-pg-check.sql` passed (19 deliberate SQL
  mutations, all caught by `scripts/r27/mutate_0251_sql.py`).

  **Run it, then check:**

  ```sql
  select action, count(*) from public.audit_logs
   where actor_email = 'migration:0251' group by action;
  -- one row per kind of repair (lab_total_repair / draft_total_repair /
  -- kb_total_repair) with how many were corrected; no rows = nothing needed it
  ```

  **Rollback (only if needed):** paste
  `supabase/rollbacks/0251_wa_total_thc_cbd_repair.rollback.sql` into the SQL
  editor. It puts back exactly the old values, except where a person has
  changed the value again since (those are kept), and removes the 0251 audit
  rows.

## R28 — 0252 — the lab certificates are read and saved

- [ ] `0252_lab_coa_extract.sql` adds four columns to `lab_results`. Nothing
  is deleted and no number you set is changed.
  - `wcia_json_url` is the lab certificate as JSON (the transfer's
    `lab_result_link`).
  - `coa_extract_json` is what the system read from that JSON and from the
    COA PDF, after checking the two against each other.
  - `coa_extract_status` is `ok` (both read and they agree), `partial` (only
    one read, or a check did not agree) or `failed` (nothing read).
  - `coa_extracted_at` is when it was read.

  Four check constraints protect the columns: the status is one of the
  three, the read is always a JSON object, a read and its status always
  come together, and the link must be `https://`.

  The migration also fills `wcia_json_url` for lab results that are already
  saved, using the transfers already stored. It only fills a link that is
  empty, and only when that delivery's item has the same lab result id. The
  link must be https, must not be a PDF, and there must be exactly one
  candidate; when two links compete, nothing is written. After you run it,
  each newly finalized delivery reads its certificates by itself. Every lot
  page also has a **Re-read lab certificate** button.

  Before this migration is run, the code skips the certificate step and says
  so on the lot page ("missing migration 0252"). Everything else works as
  before. Safe to re-run.

  Verified on Postgres 15: all 252 migrations were applied in order. 0252 was
  applied twice, every refusal was checked, then it was rolled back and
  applied again. `scripts/recon/lab-coa-extract-pg-check.sql` passed. All 21
  deliberate SQL mutations were caught by `scripts/r28/mutate_0252_sql.py`.

  **Run it, then check:**

  ```sql
  select count(*) filter (where wcia_json_url is not null) as with_json_link,
         count(*) filter (where coa_extract_status is not null) as read
    from public.lab_results;
  -- with_json_link = lab results whose JSON link is known; read starts at 0
  -- and grows as deliveries are finalized or Re-read is pressed
  ```

  **Rollback (only if needed):** paste
  `supabase/rollbacks/0252_lab_coa_extract.rollback.sql` into the SQL
  editor. It drops the four columns and their constraints. The code then
  goes back to skipping the certificate step.

## R34 — 0253 — expiration rules for lots that arrived without a date

- [ ] `0253_inventory_expiry_rules.sql` adds the `inventory_expiry_rules`
  table, which holds one rule per website category or inventory type. It
  also adds `inventory_lots.expires_on_rule_id` and
  `inventory_lots.expires_on_rule_note`, which record which rule produced a
  date and how. Finally, it widens the `expires_on_source` check so it also
  accepts `manifest` and `rule`.

  It never writes a date itself. The app applies rules only after you
  confirm a preview. It never replaces a date that came from a POS import,
  a COA or a manifest. Safe to re-run.

  **Run it, then check:**

  ```sql
  select count(*) from public.inventory_expiry_rules;   -- 0 until you add rules
  select column_name from information_schema.columns
   where table_name = 'inventory_lots' and column_name like 'expires_on_rule%';
  -- expect 2 rows
  ```

  **Rollback (only if needed):** paste
  `supabase/rollbacks/0253_inventory_expiry_rules.rollback.sql` into the SQL
  editor.

## R35 — 0254 — effects and aroma on the menu card

- [ ] `0254_menu_item_effects_aroma.sql` adds two optional list columns to
  `menu_items`:
  - `effects`: experience words such as "relaxed" or "uplifted"
  - `aroma_notes`: smell words such as "citrus" or "pine"

  Each column has one check: a list is either empty (NULL) or holds 1 to 8
  words, and never a blank entry. Nothing else changes. The migration
  writes no data.

  After you run it, an approved product's own effects and aroma travel onto
  its menu card. Its product page then shows them instead of the
  strain-library guess. The values that travel are the ones you entered,
  the lab's, or an AI answer at 90% or higher. Every word passes the same
  compliance check the knowledge base uses: experience words only, no
  medical claims, and your banned phrases removed. The page re-checks them
  each time it shows them.

  Before this migration is run, the code saves menus without the two
  columns and the product page keeps the knowledge-base wording, exactly as
  before. Safe to re-run.

  Verified on Postgres 15: all 254 migrations were applied in order, and
  0254 was applied twice. Every accepted and refused shape was checked,
  then the migration was rolled back and applied again.
  `scripts/recon/menu-effects-aroma-pg-check.sql` passed. All 10 deliberate
  SQL mutations were caught by `scripts/r35/pg-mutants.sh`.

  **Run it, then press:** Products → **Fill effects and aroma on live
  cards**. This fills the cards that were already live. It only fills empty
  lists and is safe to press again.

  **Check:**

  ```sql
  select count(*) filter (where effects is not null) as with_effects,
         count(*) filter (where aroma_notes is not null) as with_aroma
    from public.menu_items mi
    join public.menu_versions mv on mv.id = mi.menu_version_id and mv.status = 'published';
  ```

  **Rollback (only if needed):** paste
  `supabase/rollbacks/0254_menu_item_effects_aroma.rollback.sql` into the SQL
  editor. The product pages then go back to the knowledge-base wording.

## R36 — 0255 — one email, one manifest row (and a Dismiss button for duplicates)

- [ ] `0255_inbound_dedupe.sql` stops the "two identical rows" problem and
  adds the **Dismiss duplicate** button's database step. It adds columns and
  functions only. No new table, nothing dropped, and it writes no data.
  - `inbound_email_log.delivery_key` / `claimed_at`: each incoming email is
    claimed (unique key) before any work starts. If the email provider sends
    the same email again because our first answer was slow, the second copy is
    answered "already received" and stages nothing.
  - `inbound_manifests.dedupe_key`: the manifest # + vendor, unique while
    the row is live. Two copies of the same manifest can no longer both be
    staged at the same moment. The key is released when a row is rejected or
    dismissed, so a corrected re-send can still come in.
  - `dismissed_at` / `dismissed_reason` / `duplicate_of` and the function
    `dismiss_duplicate_manifest(...)`: in one transaction it moves the
    duplicate's invoice #, documents and transport details to the row you keep
    (fill-only), deletes the duplicate's never-received lots (so nothing
    reaches Inventory), and marks it **Dismissed**, which is not Rejected.

  Until you run it, receiving works exactly as before and the Dismiss button
  explains that 0255 is needed. Safe to re-run.

  **Run it, then:** on **Receiving**, a row that has a live twin shows a
  **Duplicate** badge and a **Dismiss duplicate** button. Press it on the
  broken row. The healthy row then keeps the invoice # the broken one had.

  **Check:**

  ```sql
  select status, count(*) from public.inbound_manifests group by 1 order by 1;
  select count(*) from public.inbound_email_log where delivery_key is not null;
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0255_inbound_dedupe.rollback.sql`.

## R36 — 0256 — the Washington testing labs list (Inventory → Testing labs)

- [ ] `0256_testing_labs.sql` creates ONE table, `testing_labs`, seeded with
  the 11 labs on the WSLCB lab lists (4 certified now, 7 historical) plus a
  "Cultivera (vendor platform, not a lab)" row. Each row has a `coa_hosts`
  list: the web hosts the certificate reader is allowed to open. The database
  refuses anything that is not a plain host name, and a row can hold at most
  20 hosts. A factory reset keeps this table, because it is reference data.

  **You do not need this to read Cultivera certificates.** files.cultivera.com
  is built into the code, so the "not a known lab host" error is fixed without
  it. The migration is what makes the **Testing labs** page work, and lets you
  add a lab or a host there. Until you run it, that page shows a "One-time
  setup needed" card. Safe to re-run (`on conflict do nothing`).

  **Run it, then:** open **Inventory** and press **Testing labs** (top right,
  next to Expiration rules).

  **Check:**

  ```sql
  select status, count(*) from public.testing_labs group by 1 order by 1;
  -- active 4, historical 7, platform 1
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0256_testing_labs.rollback.sql`
  (the certificate reader goes back to the built-in hosts only).

## R37 — 0257 — one brand per delivery, remembered per vendor (Product onboarding)

- [ ] `0257_delivery_brand.sql` adds two empty columns and nothing else:
  `vendors.default_brand_id` (the brand remembered for that vendor) and
  `inbound_manifests.brand_id` (the brand you chose for one delivery). Both
  point at the brands list. Deleting a brand only clears them; it never
  deletes a vendor or a delivery. Nothing is filled in for existing vendors.
  Safe to re-run.

  **Without it** the **Brand for this delivery** field on Product onboarding
  still sets the brand on the products, lots and menu cards. It just cannot
  remember it for the vendor yet, and the banner says so.

  **Run it, then:** open a delivery on **Inventory → Product onboarding**,
  type the brand once in the AI section and press **Set brand**. The next
  delivery from that vendor fills itself, and the vendor's page on
  **Admin → Vendors** shows it as the default brand.

  **Check:**

  ```sql
  select count(*) filter (where default_brand_id is not null) as vendors_with_brand from public.vendors;
  select count(*) filter (where brand_id is not null) as deliveries_with_brand from public.inbound_manifests;
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0257_delivery_brand.rollback.sql`
  (brands already written onto products stay; only the memory is forgotten).

## R39 — 0258 — ACH authorizations (signed forms, up to 3 accounts, verification, returns)

- [ ] `0258_ach_authorizations.sql` creates seven tables, all empty:
  `ach_authorizations` (one signed authorization per employee or vendor),
  `ach_authorization_accounts` (up to 3 bank accounts each, stored only
  encrypted), `ach_authorization_documents` (the signed form or voided check,
  pinned by its SHA-256 fingerprint), `ach_authorization_events` (an audit
  trail that can only be added to), `ach_verifications` (prenote or test-credit
  results), `ach_return_notices` (returns and change notices from Timberland)
  and `payee_contacts` (phone and email, each with the date it was first on
  file, for the fraud call-back). It also adds **Needs bank info** and **Opted
  out of ACH** to `vendors`, lets `vendor_bank_details` hold **revoked** and
  **archived**, and creates a private storage bucket, `ach-docs`. Managers can
  drop files into the bucket. Only owners and admins can read them.

  The database itself enforces these rules:
  - A bank number that is not encrypted (`encv1:`) is refused.
  - A fourth account is refused.
  - The bank details on an account cannot be edited. You add a new account and
    archive the old one.
  - The audit trail cannot be edited or deleted.
  - A signed authorization or document cannot be deleted until 6 years after
    it ends, or ever while it is on legal hold.

  The table grants are written out explicitly. Supabase stops exposing new
  tables automatically from 2026-10-30 (changelog 45329), so this migration
  works both before and after that date. A factory reset KEEPS all seven
  tables. Safe to re-run.

  **Without it:** nothing changes today. The current Banking vault keeps
  working exactly as it does now. The ACH screens built in the next R39 slices
  will show a "One-time setup needed" card until it is run.

  **Run it, then:** nothing to click yet. Run the check below.

  **Check:**

  ```sql
  select count(*) as ach_tables from pg_tables where schemaname = 'public'
   and tablename in ('ach_authorizations','ach_authorization_accounts','ach_authorization_documents',
                     'ach_authorization_events','ach_verifications','ach_return_notices','payee_contacts');
  -- 7
  select id, public from storage.buckets where id = 'ach-docs';
  -- ach-docs | false
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0258_ach_authorizations.rollback.sql`.
  It **refuses** once any authorization has been signed or any document has
  been uploaded, because those are records you are required to keep.

## R39 — 0259 — Vendor banking vault change control (hold, release, archive)

- [ ] `0259_vendor_vault_change_control.sql` adds columns to
  `vendor_bank_details`. It records who entered a bank change, who released
  the hold, how the payee confirmed the details (phone or in person) with a
  note, and why banking was put on hold or archived. A trigger then makes the
  database enforce the rules even if a screen or the SQL editor forgets them:
  - New banking, or any change to the routing number, account number or
    account type, goes **on hold** automatically. It also records who made
    the change.
  - Releasing a hold needs a fresh release record: who released it, phone or
    in person, and a note of at least 10 characters.
  - If the person releasing is the person who entered the change, it is a
    **solo** release and needs a written reason of at least 20 characters. The
    other owner is notified by email and phone. If someone else releases it,
    it is a **dual** release.
  - Banking is **never deleted**, only archived. This also stops a vendor
    delete from silently erasing its banking history.
  - Archived or revoked banking can only come back by going on hold first.

  Existing on-hold or archived rows get the wording "(no reason was
  recorded)". Nothing is invented. Apply it **AFTER 0258**. Safe to re-run.

  **Without it:** the vault still works as it does today, and the app applies
  the same rules on its own side. However, someone using the SQL editor could
  skip the hold or the release record, and the new Archive / Release screens
  will say "One-time setup needed".

  **Run it, then:** nothing to click. Every existing active row stays active.
  Run the check below.

  **Check:**

  ```sql
  select count(*) as new_columns from information_schema.columns
   where table_schema = 'public' and table_name = 'vendor_bank_details'
     and column_name in ('hold_reason','change_entered_by','change_entered_at','released_by',
                         'released_at','release_mode','release_callback_method','release_callback_note',
                         'release_reason','archived_at','archived_by','archive_reason');
  -- 12
  select tgname from pg_trigger where tgname = 'trg_vendor_bank_guard';
  -- trg_vendor_bank_guard
  ```

  For the full proof, paste `scripts/recon/vendor-vault-0259-pg-check.sql`.
  It rolls itself back and ends with `VAULT 0259 CHECK PASSED`.

  **Rollback (only if needed):** `supabase/rollbacks/0259_vendor_vault_change_control.rollback.sql`.
  It **refuses** once any change, release or archive has been recorded,
  because that is the audit trail for a payment-instruction change.

## R39 — 0260 — ACH document intake (accept / reject in one step)

- [ ] `0260_ach_document_intake.sql` adds two database functions and **no
  tables or columns**. They are what the **Accept** and **Reject** buttons on
  a dropped ACH document call:
  - **Accept (employee):** creates the new *signed* authorization (wet-ink
    upload), its 1-3 accounts (encrypted, *unverified*), links the document
    and writes the event log, all in **one step**. If anything fails, nothing
    is saved. Payroll still will **not** pay those accounts until they are
    verified (prenote or $1 test credit) and the authorization is active.
  - If the employee already has an open authorization, Accept refuses unless
    you tick **Replace**. Then the old one is archived (kept, never deleted)
    with the reason "Superseded by a new signed form".
  - **Accept (vendor):** the bank numbers go into the vendor vault, which puts
    them **on hold** until the callback (0259). The function marks the document
    accepted and logs it.
  - **Reject:** needs a reason of at least 10 characters. The document is kept.
  - Only the server can call them, using the service role. Staff browsers
    cannot.

  Apply it **AFTER 0258 and 0259**. Safe to re-run.

  **Without it:** documents can still be dropped and re-keyed, but Accept /
  Reject say "One-time setup needed".

  **Check:**

  ```sql
  select proname from pg_proc where proname in ('ach_intake_accept_employee', 'ach_intake_finish') order by 1;
  -- ach_intake_accept_employee
  -- ach_intake_finish
  ```

  For the full proof, paste `scripts/recon/ach-intake-0260-pg-check.sql`.
  It rolls itself back and ends with `ACH 0260 CHECK PASSED`.

  **Rollback (only if needed):** `supabase/rollbacks/0260_ach_document_intake.rollback.sql`
  (drops the two functions only; no data is touched).

## R39 — 0261 — ACH e-sign in person (session, consent, certificate)

- [ ] `0261_ach_esign.sql` adds **one table** (`ach_esign_sessions`) and
  **one function** (`ach_esign_complete`). Together they let an employee sign
  the GW-ACH-E direct-deposit form **electronically, in person**, with Michael
  or Stephen at the counter:
  - Michael or Stephen opens a session and records that they checked the
    employee's **photo ID**: the type and, at most, the last 4 characters or
    the expiry date. The database refuses five or more digits in a row, so a
    full ID number cannot be stored.
  - The employee gets a **6-digit code** by email. It shows they can open
    electronic records, as federal E-SIGN 15 U.S.C. 7001(c)(1)(C)(ii)
    requires. The database stores only a keyed hash of the code. The code
    expires in 10 minutes, allows 5 tries and 3 sends, and the counters can
    never go down.
  - The employee reads the E-SIGN disclosure (paper option, right to
    withdraw, scope, how to get a paper copy) and ticks **I agree**. The
    disclosure version and its SHA-256 are kept.
  - The employee types the accounts twice, then types their legal name as
    the signature. **One step** files the signed record PDF and the signing
    certificate PDF, creates the *signed* authorization (method `esign`) and
    its 1-3 accounts (encrypted, *unverified*), and closes the session. If
    anything fails, nothing is saved. Payroll still will **not** pay until
    the accounts are verified (prenote or $1 test credit).
  - A signed session can never be edited or deleted. A cancelled session can
    never be reopened. A session older than 30 minutes cannot be signed.
    Each employee can have only one open session at a time.
  - Only the server can call the function, using the service role. Staff
    browsers cannot.

  Apply it **AFTER 0258, 0259 and 0260**. Safe to re-run.

  **Without it:** the **Sign electronically** button says "One-time setup
  needed". Paper forms (upload and Accept) still work.

  **Run it, then:** run the **Check** below.

  **Check:**

  ```sql
  select to_regclass('public.ach_esign_sessions') is not null as table_ok,
         exists (select 1 from pg_proc where proname = 'ach_esign_complete') as fn_ok;
  -- table_ok | fn_ok
  -- t        | t
  ```

  For the full proof, paste `scripts/recon/ach-esign-0261-pg-check.sql`.
  It rolls itself back and ends with `ACH 0261 CHECK PASSED`.

  **Rollback (only if needed):** `supabase/rollbacks/0261_ach_esign.rollback.sql`.
  It **refuses** once any session has been signed, because signed records
  are kept (RCW 1.80.110). Otherwise it drops the table and the function.

## R39 — 0262 — Vendor ACH e-sign by link (invite, consent, countersign)

- [ ] `0262_vendor_ach_esign.sql` adds **one table** (`vendor_esign_invites`)
  and **three functions** (`vendor_esign_complete`, `vendor_esign_countersign`,
  `vendor_esign_reject`). Together they let a vendor sign the GW-ACH-V
  vendor ACH form **electronically, from their own office**, with no paper,
  no printer and no blank checks:
  - Michael or Stephen clicks **Send e-sign link** on the vendor page. The
    vendor's AR contact gets an email with a one-time link. The link expires
    in at most 30 days. The database stores only a keyed hash of the link,
    so a database copy cannot be used to sign.
  - The vendor opens the link and gets a **6-digit code**, sent only to the
    email address the invite was sent to. That proves they control the inbox,
    and it is the E-SIGN check that they can open electronic records. The
    code is stored as a keyed hash; sends and tries are capped and can never
    go down.
  - The vendor reads the e-sign disclosure and ticks **I agree**. That binds
    the link to their browser, so a forwarded link cannot be used to sign.
  - The vendor fills in the form, attaches a voided check or bank letter, and
    types their name and title as the signature. **One step** files the signed
    record PDF, the signing certificate PDF and the bank proof, and creates the
    *signed* authorization (method `esign`). It puts the banking in the vault
    **ON HOLD**, authored by whoever sent the link. If anything fails, nothing
    is saved.
  - **Nothing pays yet.** You call the vendor back on a number you already
    had (not one they typed), then release the vault hold. The 0259 two-person
    rule applies: if the person who sent the link releases it, the release is
    recorded as SOLO. Then you click **Countersign**, which makes the
    authorization active and sets the annual review date. Countersign is
    refused if the vault is not released, was released before the vendor
    signed, or holds different banking from what the vendor signed.
  - **Reject** revokes the authorization and puts the vault back on hold.
  - A signed invite can never be edited or deleted. A countersigned,
    rejected or cancelled invite is final. Each vendor can have only one open
    invite at a time.
  - Only the server can call the functions, using the service role. Staff
    browsers and the public cannot.

  Apply it **AFTER 0258, 0259, 0260 and 0261**. Safe to re-run.

  **Without it:** the **Send e-sign link** button says "One-time setup
  needed". Paper vendor forms (upload and Accept) still work.

  **Run it, then:** run the **Check** below.

  **Check:**

  ```sql
  select to_regclass('public.vendor_esign_invites') is not null as table_ok,
         (select count(*) from pg_proc where proname in
           ('vendor_esign_complete', 'vendor_esign_countersign', 'vendor_esign_reject')) as fns;
  -- table_ok | fns
  -- t        | 3
  ```

  For the full proof, paste `scripts/recon/vendor-esign-0262-pg-check.sql`.
  It rolls itself back and ends with `VENDOR 0262 CHECK PASSED`.

  **Rollback (only if needed):** `supabase/rollbacks/0262_vendor_ach_esign.rollback.sql`.
  It **refuses** once any invite has been signed, because signed records are
  kept (RCW 1.80.110). Otherwise it drops the table and the three functions.

## R39 — 0263 — ACH operations (returns / change notices, account checks, holds, reviews)

- [ ] `0263_ach_operations.sql` adds **no tables**. It adds columns, guards and
  **eight functions** so the bank's answers and the account checks are
  recorded safely:
  - **Returns and change notices.** When Timberland reports a return (code
    R..) or a change notice (code C..), you log it once against the employee
    or vendor. **Payments to that payee stop immediately.** An employee's
    direct deposit authorization goes **ON HOLD**. A vendor's vault banking
    goes **ON HOLD** (it is released on the vault page, the same as before).
    For a change notice, the corrected number is stored **encrypted**, and
    only its last 4 digits are shown. A notice can never be edited or
    deleted. Once you write what was done (10+ characters), it is final.
  - **Releasing an employee hold** works like the vault (0259). You record
    how the employee confirmed (phone or in person) with a note. If the
    person who caused the hold releases it, the release is **SOLO** and
    needs a written reason of 20+ characters.
  - **Account checks** (owner answer Q3):
    - **Prenote:** a $0 test entry. It passes only on or after its first
      live day, 3 banking days after settlement.
    - **Test credit:** 1 to 99 cents. It passes only when the employee reads
      back the exact cents.
    - **Voided-check callback:** passes with a written note of who confirmed
      and how.
    - Only one open check per account at a time.
    - If the bank answers a check with a return or change notice, the check
      fails.
    - When every account is checked, the authorization becomes **ACTIVE** and
      gets its annual review date. This is the step that lets employee
      direct deposit pay.
  - **Legal hold** on or off, with a reason (owner answer Q8).
  - **Annual review done:** the next one is due in a year. Nacha's 2026 fraud
    rule asks business originators to review their fraud controls each year.
  - Every step writes the append-only event log **in the same transaction**,
    so the log can never show something that did not happen.
  - Only the server can call the functions, using the service role. They are
    not security definer.

  Apply it **AFTER 0258, 0259, 0260, 0261 and 0262**. Safe to re-run.

  **Without it:** the **Settings -> Banking -> ACH operations** page
  (/admin/settings/banking/operations) says "One-time setup needed: apply
  migrations 0258 to 0263". Nothing else changes.
  Employee authorizations cannot become active yet.

  **Run it, then:** run the **Check** below.

  **Check:**

  ```sql
  select (select count(*) from pg_proc where proname in
           ('ach_notice_log', 'ach_notice_resolve', 'ach_auth_release_hold', 'ach_verification_start',
            'ach_verification_mark_sent', 'ach_verification_finish', 'ach_auth_set_legal_hold',
            'ach_auth_review_done')) as fns,
         (select count(*) from information_schema.columns where table_name = 'ach_return_notices'
           and column_name in ('payee_type', 'employee_id', 'vendor_id', 'verification_id', 'corrected_last4', 'hold_applied')) as cols;
  -- fns | cols
  -- 8   | 6
  ```

  For the full proof, paste `scripts/recon/ach-ops-0263-pg-check.sql`.
  It rolls itself back and ends with `ACH 0263 CHECK PASSED`.

  **Rollback (only if needed):** `supabase/rollbacks/0263_ach_operations.rollback.sql`.
  It **refuses** once a notice has been logged, a check has been sent or
  finished, or a hold was recorded, because those are payment records.
  Otherwise it drops the functions, guards and columns.

  **After it is applied**, Settings -> Banking -> **ACH operations** has
  these sections:
  - **Notices:** log a return or change notice from Timberland. The payee
    goes on hold, and Stephen, Michael and the store are emailed.
  - **Employee holds:** release once the employee has confirmed by phone or
    in person.
  - **Account checks:** start a prenote, a test credit or a voided-check
    callback.
    - Download the check file.
    - Upload it to Timberland.
    - Tick **I uploaded this file** and confirm.
    - When the bank answers, record the result.
  - **Annual reviews.**
  - **Test-credit monitoring.**
  - **Records**, with a legal hold switch.

## R41 — 0264 — Loyalty consent wording record

- [ ] `0264_loyalty_consent_text.sql` adds **two optional columns** to
  `loyalty_signups`. It adds no tables and no functions:
  - `consent_text`: the exact consent paragraph the customer saw.
  - `consent_text_sha256`: a fingerprint of that paragraph. It must be 64
    lower-case hex characters or empty.

  **Why:** you can now edit the consent wording yourself (Website → Loyalty
  page). Each signup should record which wording the customer agreed to. The
  server reads the **published** wording when the form is sent. It never trusts
  the browser's copy.

  Apply it **after 0263**. It is safe to re-run.

  **Without it:** signups still work exactly as before. The wording just isn't
  saved with them. The Loyalty page editor shows "Apply migration 0264 so each
  signup records the exact wording".

  **Check:**

  ```sql
  select count(*) as cols from information_schema.columns
   where table_schema = 'public' and table_name = 'loyalty_signups'
     and column_name in ('consent_text', 'consent_text_sha256');
  -- cols
  -- 2
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0264_loyalty_consent_text.rollback.sql`.
  This forgets the saved wording, so export Loyalty signups first.

## R41 — 0271 — ACH owner authority (owner approves; admin stop actions; review list)

- [ ] `0271_ach_owner_authority.sql` puts your decision D-6 (option B) into
  the database. In your words: "I trust Stephen, he can make and and approve
  all actions, it should send me alerts and let me know in the back office to
  review them and check them off the list", and then "I think I like option b
  better now that I think of it. Please build it that way."
  - **Only the owner can make ACH banking live.** The database refuses
    anyone else for each of these: releasing vendor banking from hold,
    marking it verified, archiving it, changing an employee's direct deposit
    numbers, changing the company ACH settings, making an ACH authorization
    active, marking an account verified, and releasing an employee hold.
    The dual/solo release split is retired. An owner release still needs
    how the payee was called back plus a 10+ character note, but no solo
    reason.
  - **Admin stop actions still work at once.** Putting vendor banking on
    hold and logging a bank return or change notice are not limited. The
    app adds each one to your **review list** and emails you.
  - **Requests.** A new table, `ach_change_requests`, holds every admin
    change that waits for you. A request can never be deleted, and what it
    asks for can never be edited. Only you approve, reject or supersede it.
    Only the person who asked can withdraw it. A request whose record
    changed after it was made is refused as **stale** (D-7). The result of
    an approval is written once. Every step goes into an append-only log,
    `ach_change_request_events`.
  - **Review list.** A new table, `ach_owner_reviews`. You tick each item
    off once, with an optional note. Items cannot be edited or deleted.
  - **D-5:** managers can no longer drop ACH documents. Only owner and
    admin can.
  - Two new columns, `employees.bank_changed_by` and `bank_changed_at`,
    record who changed an employee's bank numbers.

  Apply it **after 0263**. It is safe to re-run.

  **Before you apply it:** if the vault holds any vendor banking that is
  ON HOLD, it will need **your** release afterwards. Releases already done
  stay as they are.

  **Check:**

  ```sql
  select (select count(*) from pg_proc where proname in
           ('ach_actor_is_owner', 'ach_write_by_owner', 'ach_request_decide', 'ach_request_record_result',
            'employees_bank_owner_guard', 'ach_company_settings_owner_guard', 'ach_auth_owner_guard',
            'ach_acct_owner_guard')) as fns,
         (select count(*) from pg_tables where schemaname = 'public' and tablename in
           ('ach_change_requests', 'ach_change_request_events', 'ach_owner_reviews')) as tables;
  -- fns | tables
  -- 8   | 3
  ```

  For the full proof, paste `scripts/recon/ach-owner-authority-0271-pg-check.sql`.
  It rolls itself back and ends with `ACH 0271 CHECK PASSED`.

  **Rollback (only if needed):** `supabase/rollbacks/0271_ach_owner_authority.rollback.sql`.
  It **refuses** once any request or review item exists, once any vendor
  banking or employee hold has been released by the owner, or once any
  employee bank change has been stamped. Those are records. Otherwise it
  puts back the 0259 vault guard, the 0263 hold release and the 0258
  manager-drop rules exactly as they were.

## R41 — 0272 — "Timberland confirmed on ___" stamp on My banking

- [ ] `0272_ach_company_timberland_confirmed.sql` adds the stamp that records
  that you checked the company ACH settings **with Timberland**. Brenda wrote:
  "There are 3 parameters I need to have match my side." She listed "Company
  Name", "Company ID" and "Make sure that it’s an unbalanced batch".
  - Four new columns on `ach_company_settings`: `timberland_confirmed_at`,
    `timberland_confirmed_by`, `timberland_confirm_note` (who at Timberland
    confirmed and how, 10 to 500 characters) and
    `timberland_confirm_cleared_at`.
  - **The stamp clears itself.** Changing the bank routing number, Immediate
    Origin, company name, Company ID or Originating DFI wipes the stamp and
    records when. The card then says "Re-confirm with Timberland".
  - **Only you can stamp.** The 0271 owner guard already covers this row. A
    stamp must also name the person saving it, and it cannot be dated in the
    future. Stephen's "confirm" becomes a request for you to approve, like
    every other banking change.
  - No new table. Nothing is deleted.

  Apply it **after 0271**. It is safe to re-run.

  **Check:**

  ```sql
  select (select count(*) from information_schema.columns where table_name = 'ach_company_settings'
            and column_name like 'timberland_%') as cols,
         (select count(*) from pg_trigger where tgname = 'trg_ach_company_settings_timberland_stamp') as trg;
  -- cols | trg
  -- 4    | 1
  ```

  For the full proof, paste `scripts/recon/ach-timberland-confirm-0272-pg-check.sql`.
  It rolls itself back and ends with `ACH 0272 CHECK PASSED`.

  **Rollback (only if needed):** `supabase/rollbacks/0272_ach_company_timberland_confirmed.rollback.sql`.
  It drops the stamp and its history, so copy the four columns first.

## R41 — 0273 — ACH file ledger: release once, download the same bytes

- [ ] `0273_ach_files.sql` adds the ledger of every ACH file the site
  releases. Up to now every download of a payroll file **rebuilt** it and
  re-stamped who approved it. From now on:
  - **Released once.** The file is built once, by you. Its exact bytes are
    stored encrypted with a fingerprint (SHA-256). Every download serves
    those same bytes, checks the fingerprint first, and changes nothing.
  - **File ID Modifier.** Position 34 of the File Header is a letter or digit
    (A–Z, 0–9). The first file of the day gets A, the next B, and so on.
    A voided file keeps its letter, because it may already be at the bank.
  - **Duplicate block.** Brenda's answer 9 was "No they should not", so the
    Timberland portal will not stop the same file twice. The database
    refuses a second live file with the same payments and effective date,
    the same bytes, or the same payroll run.
  - **Void.** Only you, with a reason of at least 10 characters. Voiding a
    payroll file puts the run back to draft. The row and its bytes stay.
  - **Kept forever.** Nothing can delete a row. The Timberland agreement
    (section 12) asks for one calendar year.
  - One new table, `ach_files`. It is KEEP in factory reset. Two
    server-only functions. Staff can read rows through RLS; only the server
    can write them.

  Apply it **after 0272**. It is safe to re-run.

  **Check:**

  ```sql
  select (select count(*) from pg_indexes where tablename = 'ach_files'
            and indexname in ('ach_files_sha_live', 'ach_files_no_duplicate_entries', 'ach_files_one_live_per_source')) as idx,
         (select count(*) from pg_trigger where tgname = 'trg_ach_files_guard') as trg,
         (select count(*) from pg_proc where proname in ('ach_file_release_payroll', 'ach_file_void')) as fns;
  -- idx | trg | fns
  -- 3   | 1   | 2
  ```

  For the full proof, paste `scripts/recon/ach-files-0273-pg-check.sql`.
  It rolls itself back and ends with `ACH 0273 CHECK PASSED`.

  **Rollback (only if needed):** `supabase/rollbacks/0273_ach_files.rollback.sql`.
  It **refuses** once any file has been released, or once an approval
  request targets a file. Those are payment records. Otherwise it drops the
  table and the two functions and puts the 0271 request target list back.

## R41 — 0274 — ACH file bank steps: mark uploaded, mark approved at Timberland

- [ ] `0274_ach_file_bank_steps.sql` lets the site record the two steps you
  take at Timberland after you release a file:
  - **Mark uploaded.** After you upload the file in Timberland's cash
    management portal, you press "Mark uploaded". The file moves from
    released to uploaded, with your name and the time.
  - **Mark approved at bank.** After you approve the file in the portal,
    you press "Mark approved". The file moves from uploaded to
    bank_approved, with your name and the time.
  - **Owner only.** The database refuses either step from anyone who is
    not the owner. An admin's press becomes a request for your approval.
  - **In order, once.** Approved needs an upload first. A stamp is never
    changed once set, and a new file can never arrive pre-stamped.
  - **No second-person rule.** Timberland's dual approval is off (signed
    Schedule C) and you are the only Timberland user, so the same owner may
    record both steps.
  - No new table. It replaces the `ach_files` guard (every 0273 rule is
    kept) and adds two server-only functions.

  Apply it **after 0273**. It is safe to re-run.

  **Check:**

  ```sql
  select (select count(*) from pg_proc where proname in ('ach_file_mark_uploaded', 'ach_file_mark_bank_approved')) as fns,
         (select count(*) from pg_proc where proname = 'ach_files_guard'
            and prosrc like '%ACH_BANK_STEP_FINAL%') as guard;
  -- fns | guard
  -- 2   | 1
  ```

  For the full proof, paste `scripts/recon/ach-file-bank-steps-0274-pg-check.sql`.
  It rolls itself back and ends with `ACH 0274 CHECK PASSED`.

  **Rollback (only if needed):** `supabase/rollbacks/0274_ach_file_bank_steps.rollback.sql`.
  It drops the two functions and puts the 0273 guard back. Files already
  marked uploaded or approved keep their stamps. Nothing is deleted.

## R41 — 0275 — Timberland's prenote wait, floored in the database

- [ ] `0275_ach_prenote_timberland_wait.sql` makes the database hold the
  site to Timberland's prenote wait. Your signed ACH agreement, section 6,
  says you will not send live payments "until at least 6 banking days
  following the settlement date of the prenotification Entry".
  - **What the site does.** When a prenote file is marked sent, the site
    works out the first day a live file may be uploaded: 6 banking days
    after the prenote settles, counting only days Timberland can use.
  - **What the database adds.** The database has no bank holiday calendar,
    so it checks a floor instead: the first live day must be at least 8
    calendar days after settlement. Six banking days always cross a
    weekend, so a correct day is never refused. Nacha's shorter 3-day wait
    is refused.
  - **Micro entries are not affected.** Section 6 is about prenotes only.
  - Add-only: one new trigger. Nothing from 0263 is replaced. Prenotes
    already sent keep their dates.

  Apply it **after 0263** (any order with 0271 to 0274). It is safe to re-run.

  **Check:**

  ```sql
  select (select count(*) from pg_trigger where tgname = 'trg_ach_verification_timberland_wait') as trg,
         (select count(*) from pg_proc where proname = 'ach_verification_timberland_wait') as fn;
  -- trg | fn
  -- 1   | 1
  ```

  For the full proof, paste `scripts/recon/ach-prenote-wait-0275-pg-check.sql`.
  It rolls itself back and ends with `ACH 0275 CHECK PASSED`.

  **Rollback (only if needed):** `supabase/rollbacks/0275_ach_prenote_timberland_wait.rollback.sql`.
  It drops the trigger and its function. Nothing is deleted.

## R41 — 0276 — Owner confirms a file's funding

- [ ] `0276_ach_file_funding_confirm.sql` lets you record that you checked
  the money was there before you uploaded a file. Your signed ACH agreement,
  section 14, says you pay Timberland "in immediately available funds not
  later than 9:00 a.m. PST on each Settlement Date". The site cannot read
  your bank balance (there is no bank feed, and none is assumed). You look,
  then you record what you saw.
  - **What it records.** Who confirmed, when, and the amount you saw
    collected. It is set once and never changes.
  - **The rules.** Only the owner may confirm. Only a released or uploaded
    file may be confirmed. The amount must cover the file total; one cent
    short is refused.
  - **It never blocks anything.** An upload, or paying by check, is never
    stopped by a missing confirmation. The site warns you instead.
  - It replaces the ACH file guard. Every 0273 and 0274 rule is kept: the
    0274 body is copied in by a script, not retyped.

  Apply it **after 0275**. It is safe to re-run.

  **Check:**

  ```sql
  select (select count(*) from pg_proc where proname = 'ach_file_confirm_funding') as fn,
         has_function_privilege('authenticated', 'public.ach_file_confirm_funding(uuid, uuid, bigint)', 'EXECUTE') as browser_can_run;
  -- fn | browser_can_run
  -- 1  | f
  ```

  For the full proof, paste `scripts/recon/ach-file-funding-0276-pg-check.sql`.
  It rolls itself back and ends with `ACH 0276 CHECK PASSED`.

  **Rollback (only if needed):** `supabase/rollbacks/0276_ach_file_funding_confirm.rollback.sql`.
  It drops the function and puts the 0274 guard back. Funding stamps
  already recorded stay. Nothing is deleted.

## R41 — 0277 — The Timberland communications log

- [ ] `0277_ach_timberland_comms.sql` adds one table, `ach_timberland_comms`.
  It records what Timberland told you, or what you reported to Timberland,
  and when. Some of these start a clock in your signed agreement:
  - a fee or amendment notice (sections 24 and 28);
  - a reserve demand: 10 banking days (section 22);
  - a request for an authorization copy: 5 banking days (section 5);
  - a termination notice: 3 calendar days (section 30);
  - a compromise you reported by phone: written confirmation within 1
    calendar day (Schedule F).

  The site works out each due date from the agreement. The table keeps the
  record.
  - **Never changed, never deleted.** A mistake is fixed by a new entry that
    says so. Pressing "Done" on a clock adds a "done" entry. It closes that
    item once.
  - **Only the owner adds entries.** When Stephen presses the button, it
    becomes a request for your approval.
  - **Summaries refuse any run of 7 or more digits**, so no account or
    routing numbers go in. 1-800-562-8761 is fine.

  Apply it **after 0276**. It is safe to re-run.

  **Check:**

  ```sql
  select (select count(*) from pg_class where relname = 'ach_timberland_comms' and relrowsecurity) as table_rls,
         has_table_privilege('service_role', 'public.ach_timberland_comms', 'DELETE') as server_can_delete;
  -- table_rls | server_can_delete
  -- 1         | f
  ```

  For the full proof, paste `scripts/recon/ach-timberland-comms-0277-pg-check.sql`.
  It rolls itself back and ends with `ACH 0277 CHECK PASSED`.

  **Rollback (only if needed):** `supabase/rollbacks/0277_ach_timberland_comms.rollback.sql`.
  It refuses once the log holds any entry (they are records). Export them
  first.

## R41 — 0278 — OFAC sanctions screening of payees

- [ ] `0278_ofac_screening.sql` adds three tables. Together they are the
  record of the daily check of every employee and vendor against OFAC's
  sanctions lists (the SDN list and the Consolidated list):
  - `ofac_screening_runs`: one row per screen, with the fingerprints of
    the lists and the names used;
  - `ofac_screening_results`: one row per payee per screen, either clear
    or a possible match;
  - `ofac_match_reviews`: your decision on a possible match ("not a match"
    or "true match") and what you compared.

  **It never blocks a payment.** Payroll, vendor files and the file checker
  do not read these tables. A possible match shows up on the Sanctions
  screening page and in an email for you to review. OFAC FAQ 5 says most
  possible matches are false positives.
  - **Never changed, never deleted.**
  - **Only the owner records a review.** When Stephen records one, it
    becomes a request for your approval.
  - **Each possible match is reviewed once.**
  - **Notes must be 20 to 2,000 characters** with no run of 7 or more
    digits (no SSNs or account numbers).

  Apply it **after 0277**. It is safe to re-run.

  **Check:**

  ```sql
  select (select count(*) from pg_class where relname like 'ofac_%' and relkind = 'r' and relrowsecurity) as tables_rls,
         has_table_privilege('service_role', 'public.ofac_match_reviews', 'DELETE') as server_can_delete;
  -- tables_rls | server_can_delete
  -- 3          | f
  ```

  For the full proof, paste `scripts/recon/ofac-screening-0278-pg-check.sql`.
  It rolls itself back and ends with `ACH 0278 CHECK PASSED`.

  **Rollback (only if needed):** `supabase/rollbacks/0278_ofac_screening.rollback.sql`.
  It refuses once any screening record exists (they are records).

## R41 — 0287 — Three new Timberland log types (notices and corrections)

- [ ] `0287_ach_timberland_comms_notices.sql` adds three entry types to the
  Timberland log (`ach_timberland_comms`, 0277). Each one has a clock, so
  "Done" can close it:
  - **A bank correction (NOC) looks wrong.** Section 7 gives 15 calendar days
    from the day the correction arrived. Brenda (Email 3): a wrong one "would
    have to be rejected by the 15th day". The site cannot build a Refused NOC,
    so the clock says to contact Cash Management (1-800-562-8761) before then.
  - **Timberland told me about a possible OFAC match.** Brenda: "Cash
    Management would let you know." No deadline in the agreement. It stays
    open until Cash Management says it is resolved.
  - **A return or correction report arrived.** The Federal Reserve deletes
    reports from achedi.com after 60 calendar days, so the clock says to
    download it before then.

  Nothing else changes: the same table, the same owner-only, never-changed
  rules. Apply it **after 0277** (and after 0286). It is safe to re-run.
  Until it is applied, picking one of the three new types shows "run
  migration 0287" and saves nothing.

  **Check:**

  ```sql
  select pg_get_constraintdef(oid) like '%bank_report_received%' as has_new_types
    from pg_constraint where conname = 'ach_timberland_comms_entry_type_check';
  -- has_new_types
  -- t
  ```

  For the full proof, paste `scripts/recon/ach-timberland-comms-0287-pg-check.sql`.
  It rolls itself back and ends with `ACH 0287 CHECK PASSED`.

  **Rollback (only if needed):** `supabase/rollbacks/0287_ach_timberland_comms_notices.rollback.sql`.
  It refuses once any entry of the three new types exists (they are records).

## R41 — 0288 — Yearly ACH fraud-procedure review (Nacha Phase 2)

- [ ] `0288_ach_annual_reviews.sql` adds one table, `ach_annual_reviews`: the
  yearly review of Greenway's written ACH fraud procedure that Nacha's Phase 2
  fraud-monitoring rule requires "at least annually". One row per year (who
  reviewed, the date, the outcome, what was found, and a fingerprint of the
  procedure text that was reviewed). A mistake is fixed by a correction row
  that points at the original; nothing is ever changed or deleted.
  - Only the owner can record it (the trigger checks `ach_write_by_owner`).
  - The date must be today or yesterday (Pacific): no backdating.
  - The year must be the review date's year or the year before.
  - The summary is 20 to 2,000 characters and may not contain a run of 7 or
    more digits (no account numbers).

  Apply it **after 0287**. It is safe to re-run. Until it is applied, the
  Yearly review page says the reviews cannot be read and Record saves nothing.

  **Check:**

  ```sql
  select count(*) as rows, to_regclass('public.ach_annual_reviews') is not null as has_table
    from ach_annual_reviews;
  -- rows | has_table
  -- 0    | t
  ```

  For the full proof, paste `scripts/recon/ach-annual-reviews-0288-pg-check.sql`.
  It rolls itself back and ends with `ACH 0288 CHECK PASSED`.

  **Rollback (only if needed):** `supabase/rollbacks/0288_ach_annual_reviews.rollback.sql`.
  It refuses once any review exists (they are records).

## R41 — 0289 — Bank watch (known payees and line reviews)

- [ ] `0289_ach_bank_watch.sql` adds two tables for the Bank watch page
  (Settings → Banking → Bank watch), which checks every money-out line Plaid
  pulls from the Timberland Main account against what the site knows.
  - `ach_bank_watch_rules`: the owner's known-payee list (text to match in the
    bank description, an optional most-it-should-be, and a note). Only the
    owner adds one. A rule is never deleted or edited; it is retired once.
  - `ach_bank_watch_reviews`: a note recorded against one bank line the watch
    could not explain (what it is and how you know). The owner or an active
    admin records it. Append-only: nothing is changed or deleted.
  - Neither table accepts a run of 7 or more digits in its text (no account
    numbers).

  Apply it **after 0288**. It is safe to re-run. Until it is applied, the Bank
  watch page still checks the lines but says rules and reviews cannot be read,
  and adding one saves nothing.

  **Check:**

  ```sql
  select (select count(*) from ach_bank_watch_rules) as rules,
         (select count(*) from ach_bank_watch_reviews) as reviews;
  -- rules | reviews
  -- 0     | 0
  ```

  For the full proof, paste `scripts/recon/ach-bank-watch-0289-pg-check.sql`.
  It rolls itself back and ends with `ACH 0289 CHECK PASSED`.

  **Rollback (only if needed):** `supabase/rollbacks/0289_ach_bank_watch.rollback.sql`.
  It refuses once any rule or review exists (they are records).
  - Manual test T-375.

## R41 — 0290 — Notice email (the Fed's encrypted ACH notice emails)

- [ ] `0290_ach_notice_mail.sql` adds one table for the Notice email page
  (Settings → Banking → Notice email): `ach_notice_mail`, one row per
  email the optional hourly watch found from the Fed's notice sender.
  - The subject and text are stored **encrypted** (the database refuses a row
    that is not), with only facts in clear: the sender's domain, whether it
    matches the senders set, Google's DMARC result, whether it was in Spam,
    and which sites its links go to.
  - A row is never deleted or edited. The owner or an active admin marks it
    once: “Logged on ACH operations” or “Not a notice”, with a note.
  - The watch itself is **off** until the owner turns it on. Applying 0290
    does not turn anything on.

  Apply it **after 0289**. It is safe to re-run. Until it is applied, the page
  says to apply 0290 and the watch stores nothing.

  **Check:**

  ```sql
  select count(*) as notice_emails from ach_notice_mail;
  -- notice_emails
  -- 0
  ```

  For the full proof, paste `scripts/recon/ach-notice-mail-0290-pg-check.sql`.
  It rolls itself back and ends with `ACH 0290 CHECK PASSED`.

  **Rollback (only if needed):** `supabase/rollbacks/0290_ach_notice_mail.rollback.sql`.
  It refuses once any email is stored (they are records).
  - Manual test T-376.

## R41 — 0291 — ACH policies, access reviews and key checks

- [ ] `0291_ach_control_records.sql` adds one table for the Policies page
  (Settings → Banking → Policies): `ach_control_records`, one row per
  owner sign-off: adopting the written ACH policies for a year, the quarterly
  ACH access review, or one of the six yearly key checks.
  - Each row is dated the day it is recorded (the database refuses a future
    date or one older than yesterday, Pacific time), recorded by
    the owner only (the database checks the role), and never changed or
    deleted (append-only; truncate is refused too).
  - Access reviews are for this quarter or last quarter; adoptions and key
    checks for this year only.
  - Applying 0291 records nothing by itself.

  Apply it **after 0290**. It is safe to re-run. Until it is applied, the page
  shows the policies and says to apply 0291 before anything can be recorded.

  **Check:**

  ```sql
  select count(*) as control_records from ach_control_records;
  -- control_records
  -- 0
  ```

  For the full proof, paste `scripts/recon/ach-control-records-0291-pg-check.sql`.
  It rolls itself back and ends with `ACH 0291 CHECK PASSED`.

  **Rollback (only if needed):** `supabase/rollbacks/0291_ach_control_records.rollback.sql`.
  It refuses once any record exists (they are records).
  - Manual test T-377.

## USAGE-6 — 0292 — Disk IO: index the Orders board's newest-change reads

- [ ] `0292_orders_updated_at_indexes.sql` adds two indexes and no tables:
  `orders_updated_at_idx` on `orders (updated_at desc)` and
  `leafly_orders_updated_at_idx` on `leafly_orders (updated_at desc)`.
  - Every open Orders tab calls `orders_board_snapshot()` every 15 seconds
    (every 2 minutes when hidden). It ends with `max(updated_at)` on both
    tables, and without these indexes each call read both tables from start
    to end. This is the Disk IO fix from Supabase's 2026-10-21 email.
  - No data changes. The function is unchanged. The board looks the same.

  Apply it **after 0291**. It is safe to re-run. Building an index blocks
  writes to that table until it finishes (Postgres `create index` takes a
  SHARE lock), so apply it outside shop hours.

  **Check:**

  ```sql
  select indexname from pg_indexes
   where indexname in ('orders_updated_at_idx', 'leafly_orders_updated_at_idx')
   order by indexname;
  -- indexname
  -- leafly_orders_updated_at_idx
  -- orders_updated_at_idx
  ```

  For the full proof, paste `scripts/recon/orders-updated-at-0292-pg-check.sql`.
  It rolls itself back and ends with `USAGE 0292 CHECK PASSED`.

  **Rollback (only if needed):** `supabase/rollbacks/0292_orders_updated_at_indexes.rollback.sql`.
  It drops the two indexes; nothing else.
  - Manual test T-379.

## R74 — 0293 — Cultivera email harvest: kept vendor documents

- [ ] `0293_cultivera_mail_docs.sql` adds one table, `cultivera_mail_docs`.
  - The new **Harvest the next batch** button (Admin → Menu imports →
    Vendor mailbox) reads the stephen@ mailbox a batch at a time, oldest
    page first, and keeps every vendor document it finds: attached JSON,
    CSV, PDF and spreadsheet files, and the WCIA "Transfer Data Link" JSON
    the Cultivera emails link to. Each file is stored privately in the
    `pos-raw` bucket under `mail-harvest/…`; this table holds one row per
    document with what the site read from it (manifest number, vendor,
    transfer date, and per line: barcode, quantity, product name, type,
    unit cost in cents).
  - The insert is the claim: one row per (mailbox, email, document), so a
    double click never stores anything twice, and an email that has a row is
    never opened again. An email with no vendor document gets one
    `no_documents` row for that reason.
  - Rows are never deleted (the database refuses), what was received never
    changes, and the factory reset KEEPS this table.

  Apply it **after 0292**. It is safe to re-run. Until it is applied the
  button says "Apply database update 0293 first." and stores nothing.

  **Check:**

  ```sql
  select count(*) as policies from pg_policies where tablename = 'cultivera_mail_docs';
  -- policies
  -- 2
  ```

  For the full proof, paste `scripts/recon/cultivera-mail-docs-0293-pg-check.sql`.
  It rolls itself back and ends with `R74 0293 CHECK PASSED`.

  **Rollback (only if needed):** `supabase/rollbacks/0293_cultivera_mail_docs.rollback.sql`.
  It drops the table (the stored files stay in `pos-raw`). So that a later
  harvest starts over from the oldest email, also run:
  `delete from public.site_settings where key = 'cultivera_mail_harvest_cursor';`

## Fix 3.2a — 0320 — Every manifest email reaches the table (mailbox check, Try again, Resolved)

- [ ] `0320_inbound_email_reconcile.sql` adds ten columns to `inbound_email_log`
  (`message_id`, `source_ref`, `ingest_source`, `retry_count`, `last_retry_at`,
  `last_retry_by`, `resolved_at`, `resolved_by`, `resolved_reason`,
  `resolved_note`), lets `provider` be `gmail` (emails read straight from the
  vendor_intake@ mailbox), adds three checks and two indexes.
  - Owner, verbatim: *"I need a way to ask the system to grab the ones it
    missed or failed to get. Make it enterprise grade … I want this table to
    receive every manifest, no exceptions."*
  - It turns on **Try again**, **Resolved**, the automatic retries, the
    failure alerts and the health line on Receiving → Incoming (email) →
    Needs attention (SOP-04 v1.6 §4.4a–c).
  - Until it is applied, the 15-minute mailbox check still pulls missed
    emails in (written without the new columns), and the panel says
    "Apply database update 0320 …".

  Safe to re-run (add column if not exists, guarded constraints). No data is
  changed.

  **Check:**

  ```sql
  select count(*) as cols from information_schema.columns
  where table_schema = 'public' and table_name = 'inbound_email_log'
    and column_name in ('message_id','source_ref','ingest_source','retry_count','last_retry_at',
                        'last_retry_by','resolved_at','resolved_by','resolved_reason','resolved_note');
  -- cols
  -- 10
  ```

  **Then:** open Product Intake → Receiving → Incoming (email) and press
  **Check the mailbox now**. The health line should turn green ("Mailbox
  checked just now …"). If it says Gmail sign-in is not set up, the
  `GMAIL_WIF_*` sign-in must be allowed to read vendor_intake@ (domain-wide
  delegation, scope `gmail.readonly`).

  **Rollback (only if needed):** `supabase/rollbacks/0320_inbound_email_reconcile.rollback.sql`.
  Read its header first: rows with `provider = 'gmail'` must be deleted or
  relabelled before the old provider check can return.

## Fix 3.3 — 0321 — One delivery, one row: Dismiss duplicate accepts a second copy under another number

- [ ] `0321_inbound_sibling_dismiss.sql` adds one read-only function,
  `public.inbound_manifest_sibling(a, b)`, and replaces
  `public.dismiss_duplicate_manifest` (0255) with the same function whose
  "same transfer" guard also accepts a sibling: the same vendor and the same
  invoice # with a shared lot, or the same vendor and the identical set of 2+
  lots with identical quantities. Every other guard (accepted row, stock in
  hand, inventory history, vendor payment) is unchanged. (#1561)
  - Owner, verbatim: *"i think it would be worth adding a button to dismiss
    duplicate manifests that somehow make it to the table. we should have
    logic in place to prevent this, so it may need hardening."*
  - It turns on **Dismiss duplicate** for the second Canna Processing row
    (`603353555`, the GrowFlow transfer log) next to
    `GF41918900002835-1634964-1` (SOP-04 v1.8 §4.7a).
  - Preconditions: 0255 (the function it replaces) and 0319
    (`inventory_lots.shipped_qty`); the file checks both first.
  - Until it is applied, new copies are still stopped at staging (that is
    code, not database), but pressing Dismiss on a different-number pair is
    refused with the 0255 message ("not the same transfer") and nothing
    changes.

  Safe to re-run (create or replace only). No data is changed by applying it.

  **Check:**

  ```sql
  select count(*) as fns from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'inbound_manifest_sibling';
  -- fns
  -- 1
  ```

  **Then:** open the `603353555` row on Receiving, press **Dismiss
  duplicate**, keep `GF41918900002835-1634964-1`.

  **Rollback (only if needed):** `supabase/rollbacks/0321_inbound_sibling_dismiss.rollback.sql`.
  It restores the 0255 function and drops the sibling function.

## Fix 3.4 — 0322 — Invoice credits and discounts are stored and taken off what is owed

- [ ] `0322_invoice_adjustments.sql` adds five columns to
  `public.inbound_manifests`: `invoice_total_minor` (the total the invoice
  prints, cents), `invoice_adjustments` (credits read off the invoice, jsonb),
  `invoice_adjustments_minor` (their sum, cents, never above zero — a check
  constraint), `invoice_adjustments_note`, and `invoice_manual_adjustments`
  (credits a manager adds on Vendor payments, jsonb; voided, never deleted).
  (#1562)
  - Owner, verbatim: *"this new manifest has a credit amount on it, and the
    system did not see it or did and disregarded it … if the system isnt able
    to work out if there is a credit or discount, i need a way to add a credit
    or discount to the invoice before paying for it in the vendor payments
    page."*
  - It turns on storing the Bellevue Cannabis Co invoice #412692 credit
    (*"- Discount: Credit 1 -299.70"*) and **Add a credit or discount to an
    invoice** (SOP-04 v1.9 §4.7b).
  - Precondition: `public.inbound_manifests` exists; the file checks it first.
  - Until it is applied, everything else in Fix 3.4 works (Invoice amount
    column without credits, re-read of every document, vendor name repair,
    closable banners); credits are not stored and Add credit says *"Credits
    can't be saved yet: migration 0322_invoice_adjustments.sql needs to be
    applied in Supabase."*

  Safe to re-run (add column if not exists; the constraint is guarded). No
  existing data is changed by applying it.

  **Check:**

  ```sql
  select column_name from information_schema.columns
  where table_schema = 'public' and table_name = 'inbound_manifests'
    and column_name like 'invoice\_%' escape '\'
  order by column_name;
  -- invoice_adjustments
  -- invoice_adjustments_minor
  -- invoice_adjustments_note
  -- invoice_manual_adjustments
  -- invoice_total_minor
  -- (plus invoice_number_* columns from earlier migrations)
  ```

  **Then:** on Receiving open the Bellevue delivery (invoice #412692), the
  GrowFlow delivery, and the row whose vendor reads *Manifest ID*, and press
  **Re-read every document in this delivery's email** on each.

  **Rollback (only if needed):** `supabase/rollbacks/0322_invoice_adjustments.rollback.sql`.
  It drops the constraint and the five columns (stored credits are lost).

## Fix 4 — 0323 — Other Inventory on the register (sale, void, return, invoice in one step)

- [ ] `0323_noncannabis_register.sql` adds `order_id`, `order_line_id` and
  `unit_cost_minor_units` to `public.noncannabis_adjustments` (with a unique
  order line + reason index for sale / void rows), adds
  `noncannabis_product_id` to `public.customer_returns`, and creates three
  functions: `apply_noncannabis_delta`, `record_noncannabis_invoice` and
  `record_noncannabis_return`. No new tables. (#1563)
  - Owner, verbatim (D45): *"Q-05b-1- yes, and any other upgrade, enhancement
    and such needed to fully utilize non cannabis goods in the system and on
    the register and on the menu."*
  - Preconditions: `noncannabis_products` / `noncannabis_adjustments` (0111),
    `noncannabis_invoices` (0112, 0115), `orders`, `order_lines`,
    `customer_returns`. The file checks them first.
  - Until it is applied, items still scan and sell at the register and On hand
    still drops (the old two-step write); returns of Other Inventory and the
    one-step invoice say *"Database update 0323 is not applied yet…"*.

  Safe to re-run (add column if not exists, create index if not exists, create
  or replace function). No existing data is changed.

  **Check:**

  ```sql
  select proname from pg_proc
  where proname in ('apply_noncannabis_delta','record_noncannabis_invoice','record_noncannabis_return')
  order by proname;  -- 3 rows
  select table_name, column_name from information_schema.columns
  where table_schema = 'public'
    and ((table_name = 'noncannabis_adjustments' and column_name in ('order_id','order_line_id','unit_cost_minor_units'))
      or (table_name = 'customer_returns' and column_name = 'noncannabis_product_id'))
  order by 1, 2;  -- 4 rows
  ```

  **Then:** at the register scan an Other Inventory SKU label, complete the
  sale, and confirm **On hand** dropped by one on Inventory → Other
  Inventory (Recent adjustments shows a *Register sale* row).

  **Rollback (only if needed):** `supabase/rollbacks/0323_noncannabis_register.rollback.sql`.
  It drops the three functions, the index and the four columns (sale links and
  cost snapshots on adjustments are lost; On hand is not changed).

## Fix 5 — 0324 — One sign-in, one employee (sign-in link)

- [ ] `0324_employee_sign_in_link_unique.sql` adds one partial unique index,
  `employees_staff_id_unique` on `public.employees (staff_id) where staff_id is not null`.
  No columns, no tables, no data changes. (#1566)
  - Owner, verbatim (D70): *"yes, built right, professionally and of enterprise grade standards."*
  - Preconditions: `public.employees` (0037). If two employee files already
    point at the same sign-in, the file stops with
    *DUPLICATE_SIGN_IN_LINKS: …* and lists them: unlink the extra on the
    employee file (Admin → Users flags it in red) and run it again.
  - Until it is applied, the app still refuses a second link; only two
    clicks at the same instant could both win.

  Safe to re-run (create unique index if not exists).

  **Check:**

  ```sql
  select indexname from pg_indexes
  where schemaname = 'public' and indexname = 'employees_staff_id_unique';  -- 1 row
  ```

  **Then:** open an employee file → **Back-office sign-in** → link a sign-in,
  and confirm Admin → Users shows *Employee: {name}* under it.

  **Rollback (only if needed):** `supabase/rollbacks/0324_employee_sign_in_link_unique.rollback.sql`.
  It drops the index; links stay.

## CCRS C1 — 0325 — Correct a filed transfer with an Update

- [ ] `0325_ccrs_transfer_last_told.sql` adds one read-only function,
  `public.ccrs_transfer_last_told(p_env text, p_ids text[])`. It reads, for each
  InventoryTransfer id CCRS holds, the row CCRS last ACCEPTED. No tables, no
  columns, no data changes. Service role only. (CCRS C1, D-3)
  - Why: the examiner (2026-10-29): *"Yes, the update path is the correct way
    to make corrections."* [EXAM2 L0058]
  - Preconditions: the CCRS outbox (0248) and `ccrs_inventory_last_told`
    (0286). Apply it **after 0286**.
  - Until it is applied, nothing changes for new transfers. A transfer CCRS
    already holds is held back as before and is never re-sent. The CCRS hub
    shows *"Transfer corrections are off: migration 0325 … is not applied
    yet."* when it matters.

  Safe to re-run (create or replace function).

  **Check:**

  ```sql
  select to_regprocedure('public.ccrs_transfer_last_told(text,text[])');  -- not null
  ```

  **Then:** nothing to do. When a transfer CCRS already accepted later differs
  (received quantity, date or vendor id), the CCRS hub lists it under
  **Held back** with **Approve correction**. Approving sends it as an Update
  with the same id in the next rebuild.

  **Rollback (only if needed):** `supabase/rollbacks/0325_ccrs_transfer_last_told.rollback.sql`.
  It drops the function; corrections switch off again.

## Fix 4.1–4.3 — 0326 — Counts you can trust: release, one counter, +1 per scan, I'm done, per-lot cutoff

- [ ] `0326_audit_count_integrity.sql` (Fix Phase 4.1–4.3; G-33, G-34, G-35,
  G-36, G-37; owner decisions D54–D61). Apply it **after 0325**.
  - **Sessions** gain who claimed the count, who finished it and when, and the
    cancel reason, who and when (a cancelled audit must have a reason).
  - **Lines** gain `books_qty_at_count` / `books_captured_at` (the books are
    captured when each lot is first counted) and `books_moved_qty` (stock that
    moved while that lot was being counted).
  - Signed-in users can no longer UPDATE or DELETE count lines directly. Every
    count, claim, finish, cancel, reassign and reason goes through a checked
    function (`inventory_audit_claim`, `inventory_audit_record_count`,
    `inventory_audit_submit`, `inventory_audit_cancel`,
    `inventory_audit_reassign`, `inventory_audit_save_reason`).
  - `inventory_audit_post_session` is re-created: the difference is measured
    against the per-lot capture, and posting is refused when two counts
    disagree or stock moved mid-count.
  - **One-time cleanup (D59, *"be canceled, we are not live yet. It's all test
    data."*):** every audit that is not posted (including approved but not yet
    posted) and every open legacy cycle count is **cancelled** with a recorded
    reason and an audit_logs row. Posted audits are not touched.
  - Until it is applied, every counting button answers *"Apply migration
    0326"* and nothing is written.

  Safe to re-run (add column if not exists, create or replace, drop … if exists).

  **Check:**

  ```sql
  select to_regprocedure('public.inventory_audit_record_count(uuid,uuid,text,text,numeric,text)');  -- not null
  select column_name from information_schema.columns
   where table_name = 'inventory_audit_lines' and column_name = 'books_qty_at_count';           -- 1 row
  select count(*) from public.inventory_audit_sessions
   where status not in ('cancelled') and posted_at is null;                                     -- 0
  ```

  **Then:** Accounting → Inventory Auditing → plan a small count → open it →
  **Release to Cycle Counts**. Sign in as a budtender → Inventory → Cycle
  Counts → open it → **Start counting** → scan → **I'm done**. The /admin
  cockpit shows *"Count finished and waiting for your review: …"*.

  **Rollback (only if needed):** `supabase/rollbacks/0326_audit_count_integrity.rollback.sql`.
  It drops the new functions, checks and columns, gives back direct line
  writes (the 0191 policy) and restores the 0192 posting function. The D59
  cancellations are not undone.

## Fix 4.4b — 0327 — Daily checklists in the app (G-38)

- [ ] `0327_daily_checklists.sql` (Fix Phase 4.4b; G-38; owner decisions D51,
  D57). Apply it **after 0326**.
  - New tables `checklist_tasks` (the catalog), `checklist_runs` (one sheet
    per list per Pacific day / week / month / year, with the sign-off) and
    `checklist_ticks` (one initial per task per sheet).
  - Seeds 61 tasks from SOP-06 forms 8.5–8.8 (opening 19, during the shift
    15, closing 11, weekly 10, monthly 5, year end 1). Re-running never
    overwrites the owner's edits (`on conflict (seed_key) do nothing`).
  - Guards: nothing can be deleted; an initial cannot be changed; a sheet is
    signed off once; nothing can be initialled after sign-off; a sign-off with
    tasks left needs a note. Staff can read; all writes go through the server.
  - Until it is applied, **Inventory → Daily Checklists** answers
    *"CHECKLIST_MIGRATION_PENDING: apply migration 0327…"* and the paper forms
    stay the record.

  Safe to re-run (create … if not exists, create or replace, drop trigger if exists).

  **Check:**

  ```sql
  select kind, count(*) from public.checklist_tasks group by kind order by kind;
  -- closing 11, during 15, monthly 5, opening 19, weekly 10, yearly 1
  select count(*) from public.checklist_tasks where live_line = 'cycle_counts';  -- 3
  ```

  **Then:** sign in as a budtender → Inventory → Daily Checklists →
  **Opening** → **Initial** a task. Sign in as a manager → **Sign off this
  sheet** (a note is required while tasks are open). As the owner → **Edit the
  tasks** → reword one and **Save**.

  **Rollback (only if needed):** `supabase/rollbacks/0327_daily_checklists.rollback.sql`.
  It drops the three tables, so **every sheet and initial is deleted**. Export
  or print the Recent sheets first.

## Fix 4.4d — 0328 — Year-end full count (G-41)

- [ ] `0328_full_count.sql` (Fix Phase 4.4d; G-41; owner decision D58). Apply it
  **after 0327**.
  - Adds four columns to `inventory_audit_sessions`: `full_count_id`,
    `full_count_year`, `section_no`, `section_count` (all null for an ordinary
    audit, all set for a section of a full count). No new table; RLS unchanged.
  - Guards: one section number per full count (unique index); a section cannot
    be moved to another count, year or number (FULL_COUNT_FIXED); one full
    count per year unless the earlier one is cancelled (FULL_COUNT_ONE_PER_YEAR).
    Factory reset passes through (audit tables are WIPE).
  - Until it is applied, **Year-end full count** answers that migration 0328
    is needed, and the interim is several audits from **Show every active lot**.

  Safe to re-run (add column if not exists, create or replace, drop … if exists).

  **Check:**

  ```sql
  select column_name from information_schema.columns
   where table_name = 'inventory_audit_sessions'
     and column_name in ('full_count_id','full_count_year','section_no','section_count');  -- 4 rows
  select tgname from pg_trigger where tgname = 'inventory_audit_sessions_full_count_guard';  -- 1 row
  ```

  **Then:** as the owner → Inventory audits → **Year-end full count** → check
  the sections → **Create the {year} full count** → **Release all sections**.

  **Rollback (only if needed):** `supabase/rollbacks/0328_full_count.rollback.sql`.
  It drops the four columns, so sections become ordinary audits (their counts are kept).

## A-06 — 0329 — Medical endorsement switch + register test-mode switch (OD-40)

- [ ] `0329_medical_endorsement_switch.sql` (slice A-06; owner decisions OD-27, OD-40). Apply it
  **after 0328**.
  - `medical_endorsement_config` gains `endorsed_effective_on` (date) and
    `register_test_mode_allowed` (boolean, default **false** = test mode hidden
    on every register). `is_medically_endorsed` now defaults to **false**.
  - The 0040 seed row said TRUE with no endorsement number. Greenway is not
    endorsed yet (OD-27), so any TRUE row without a number and an effective date
    is switched **OFF** and noted. `tax_settings.medical_endorsement` (the mirror
    the tax reports read) is switched OFF with it. A real, dated endorsement is
    never touched.
  - Check constraint `medical_endorsement_config_on_needs_facts`: ON needs a
    number and an effective date.
  - RLS: staff still read; only the **owner** can write (was: any staff).
  - Until it is applied, the **Medical** page shows "migration 0329 needed" and
    both switches refuse to save. Everything stays fail-closed (not endorsed).

  Safe to re-run (add column if not exists, guarded constraint, drop/create policy).

  **Check:**

  ```sql
  select is_medically_endorsed, endorsement_number, endorsed_effective_on,
         register_test_mode_allowed, notes
    from public.medical_endorsement_config;            -- 1 row: false, …, false
  select medical_endorsement from public.tax_settings; -- false
  select conname from pg_constraint
   where conname = 'medical_endorsement_config_on_needs_facts';  -- 1 row
  select polname from pg_policy
   where polrelid = 'public.medical_endorsement_config'::regclass;  -- staff_read + owner_write
  ```

  **Then:** Back office → **Medical** → "Store medical endorsement" card shows
  **Not endorsed**, "Register medical test mode" shows **HIDDEN**.

  **Rollback (only if needed):** `supabase/rollbacks/0329_medical_endorsement_switch.rollback.sql`.
  It drops the two columns and the constraint and restores the staff write
  policy. It leaves the endorsement OFF on purpose (it never turns tax off).

## R-RET — 0330 — Service-role grants (Supabase 2026-10-30 change)

- [ ] `0330_service_role_grants.sql` (customer-returns repair, owner message 10, D97–D99). Apply it
  **after 0329**. It changes grants only (no tables, no data), so it can be run straight away,
  before the code that goes with it is deployed.
  - **Why:** on 2026-10-30 Supabase stopped giving new objects in `public` automatic
    grants to `anon`, `authenticated` and `service_role` (Supabase discussion #45329).
    The server uses `service_role`. It skips RLS but **not** grants, so a missing grant
    fails with `42501 permission denied`. Migration 0308 revokes EXECUTE on
    `record_customer_return` (and the hold functions) from everyone and never granted it
    back to `service_role`. Before the change the default privilege covered that gap;
    after it, every return fails with *"permission denied for function record_customer_return"*.
  - **Step 1:** grants EXECUTE to `service_role` (only) on each function that a
    migration revoked: 0308 (customer return, hold consume/release), 0309 (vendor return
    reserve/depart/release), 0323 (non-cannabis delta/invoice/return), 0326 (audit
    counter check), 0129 (lot/variant delta), the books `gl_*` functions and the
    announcer queue functions. A function that is not there is skipped with a NOTICE.
  - **Step 2:** a catch-up sweep. Anything in `public` that `service_role` cannot reach
    gets the server grant: functions (EXECUTE), tables (select, insert, update, delete),
    views (select), sequences (usage, select). The append-only ledgers (`audit_logs`,
    the ACH and OFAC records) only ever get `select, insert`, so their
    no-update/no-delete protection is kept. **Nothing is granted to `anon` or
    `authenticated`.**
  - **Step 3:** default privileges for objects that later migrations create, so the
    server can reach them (service_role only).
  - **Step 4:** `notify pgrst, 'reload schema'`.

  Safe to re-run (every grant is idempotent; the sweep only touches what is missing).

  **Check:**

  ```sql
  select has_function_privilege('service_role',
    'public.record_customer_return(uuid,numeric,text,uuid,boolean,jsonb,jsonb)',
    'EXECUTE');                                           -- true
  select has_function_privilege('anon',
    'public.record_customer_return(uuid,numeric,text,uuid,boolean,jsonb,jsonb)',
    'EXECUTE');                                           -- false (unchanged)
  select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prorettype <> 'trigger'::regtype
     and not has_function_privilege('service_role', p.oid, 'EXECUTE')
     and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e');
                                                          -- 0
  ```

  The NOTICE lines in the SQL editor's output list how many objects the sweep fixed.

  **Then:** retry the customer return on the register (Return an item). In the back
  office, Inventory → Returns & Destruction → Customer return, search by the
  **8-character receipt number** on the receipt (or the fun name, the GWY- order number,
  or the member's name or phone).

  **Rollback (only if needed):** `supabase/rollbacks/0330_service_role_grants.rollback.sql`.
  It removes only the default privileges. It deliberately keeps the object grants,
  because removing them would break returns again.

## G-71a — 0331 — Platform health check (owner message 12)

- [ ] `0331_platform_health.sql` (daily database health check, owner message 12, D102). Apply it
  **after 0330**. It adds one small log table and one read-only function. No data changes.
  - **Why:** in R-RET a Supabase platform change silently removed the server's access to
    `record_customer_return`, and nobody knew until a return failed at the counter. This
    migration lets the server ask the database every morning: *"can I still reach every
    table and function the app uses?"*
  - **`public.platform_health_runs`:** one row per check (status ok / warn / fail, a
    one-line summary, the full report). Append-only: the server may read and add rows,
    never change or delete them. Browsers (anon / authenticated) get nothing. RLS on.
  - **`public.platform_db_contract_check(tables, functions)`:** read-only. Given the list
    the code uses (`src/lib/platform/db-contract.generated.json`), it answers which are
    missing, which exist but the server cannot reach, anything else in `public` the server
    cannot reach, and whether 0330's default privileges are still in place. Only
    `service_role` may call it.
  - **Grants are written out on purpose (standing rule 15):** 0330's default privileges
    would have given the server UPDATE and DELETE on the new log table. 0331 takes those
    back explicitly so the log stays append-only.

  Safe to re-run.

  **Check:**

  ```sql
  select public.platform_db_contract_check(array['orders'], array['record_customer_return']);
  -- (run as postgres in the SQL editor) -> {"missing_tables": [], "unreachable_tables": [], ...}
  select has_table_privilege('service_role', 'public.platform_health_runs', 'INSERT');  -- true
  select has_table_privilege('service_role', 'public.platform_health_runs', 'UPDATE');  -- false
  select has_table_privilege('anon', 'public.platform_health_runs', 'SELECT');          -- false
  ```

  **Then:** Back office → **Admin → Platform health** → **Run check now**. It should say
  *All clear*. From then on staff get one email each morning (about 6:25am Pacific): an
  all clear, or what is wrong and the exact fix.

  **Rollback (only if needed):** `supabase/rollbacks/0331_platform_health.rollback.sql`.
  It drops the function and the log table. Nothing else depends on them.

## G-71c — 0332 — Daily money-path test (owner message 12)

- [ ] `0332_money_path_smoke_test.sql` (daily test of a sale, a return and the till, owner
  message 12, D102). Apply it **after 0331**. It adds one function. No tables, no data changes.
  - **Why:** 0331 checks that the server is *allowed* to use every table and function. This
    checks that it can actually *do* the work: every morning the server opens a test till,
    rings up a test sale, takes it out of stock, writes it to the books as a draft, takes a
    customer return, drops cash and closes the till, then **undoes all of it inside the
    database**. Nothing is left: no order, no stock change, no journal, no journal number.
  - **`public.platform_money_smoke_test()`:** runs as the caller (`security invoker`), so it
    tests the server's real permissions; time limits 20s / 5s locks; only `service_role` may
    run it. It answers which of the 13 steps passed and, if one failed, which step, the
    database error code and the message. The morning email turns that into plain words, for
    example *"Money-path test failed: take a customer return … run 0330"*.
  - **Grants are written out on purpose (standing rule 15).**

  Safe to re-run.

  **Check** (run in the SQL editor; it leaves nothing behind):

  ```sql
  set role service_role;
  select public.platform_money_smoke_test();
  -- -> {"ok": true, "passed": ["register", ..., "verify"], "failed": null, "rolled_back": true, ...}
  reset role;
  select count(*) from public.orders where staff_note like '__smoke__%';  -- 0
  ```

  **Then:** Back office → **Admin → Platform health** → **Run check now**. The summary should
  end *"A test sale, return and till ran end to end and were undone (13 steps)."* Until 0332
  is applied the check shows a warning *"The daily money-path test is not installed"*.

  **Rollback (only if needed):** `supabase/rollbacks/0332_money_path_smoke_test.rollback.sql`.
  It drops the function. Nothing else depends on it.

## G-71d — 0333 — Error alerting (owner message 12)

- [ ] `0333_platform_error_events.sql` (error alerting, owner message 12, D102). Apply it
  **after 0332**. It adds one table. No data changes.
  - **Why:** in October 2026 the database refused the server on every customer return and the
    app handled it quietly, so nobody knew until a cashier said so. From now on, every time a
    page or action crashes, or the database refuses the server, a row is written to
    `platform_error_events`, and staff are emailed (and pushed) **straight away**: on the
    first "permission denied", the third "missing table or function", or the fifth crash
    within 10 minutes. At most one email per kind per hour (missing: per day). The morning
    platform-health email adds the last 24 hours.
  - **`public.platform_error_events`:** when, kind (`server_error`, `db_permission`,
    `db_missing`), where (the page, or the table / function), the error code and a short
    message. The app removes tokens, emails and long numbers before saving, and never saves a
    query string.
  - **Grants are written out on purpose (standing rule 15):** only the server role, read and
    add only; it can never change or delete a row. No browser role can see it. Kept by a
    factory reset (an operations record).

  Safe to re-run.

  **Check** (run in the SQL editor):

  ```sql
  select has_table_privilege('service_role', 'public.platform_error_events', 'INSERT') as can_add,     -- true
         has_table_privilege('service_role', 'public.platform_error_events', 'DELETE') as can_delete,  -- false
         has_table_privilege('anon', 'public.platform_error_events', 'SELECT') as public_can_read;     -- false
  ```

  **Then:** Back office → **Admin → Platform health**. A **Recent errors** panel appears
  (*"No errors recorded."* on a quiet day). Until 0333 is applied it says *"Error alerting is
  not installed yet"* and the morning email carries the same warning.

  **Rollback (only if needed):** `supabase/rollbacks/0333_platform_error_events.rollback.sql`.
  It drops the table; the app keeps working and simply stops recording errors.

## Fix Phase 7.1 — 0334 — Destruction hold at the legal minimum (D67)

- [ ] `0334_destruction_hold_legal_minimum.sql` (Fix Phase 7.1, G-50 / G-49, owner D67). Apply it
  **after 0333**. No new tables, no grant changes.
  - **Why:** the owner said *"Q5- reduce it to the minimum required by law. Look it up in CCRS
    please."* Current rule has no waiting period before destruction (WAC 314-55-097; the old
    72-hour WSLCB notice was removed by WSR 22-14-111). Migration 0115 saved a hold of 72 hours,
    so changing the app's default alone would not change the store.
  - **What it does:** the hold default becomes 0; the saved hold moves from 72 to 0 **only if it
    is still 72** (a value someone chose on screen is left alone); and two old column comments
    that said WSLCB requires a 72-hour hold are corrected.
  - Scheduling a destruction still quarantines the lot and records the event, and CCRS still
    receives the Destruction adjustment in that week's file. You can still set any hold from 0
    to 336 hours on **Inventory → Returns & Destruction**.

  Safe to re-run.

  **Check** (run in the SQL editor):

  ```sql
  select hold_hours from public.disposition_settings where id = true;   -- 0 (unless you chose another value)
  select column_default from information_schema.columns
   where table_schema = 'public' and table_name = 'disposition_settings'
     and column_name = 'hold_hours';                                     -- 0
  ```

  **Then:** Back office → **Inventory → Returns & Destruction**. The schedule button reads
  **Schedule** (no hold), and the hold panel says the law sets no waiting period.

  **Rollback (only if needed):** `supabase/rollbacks/0334_destruction_hold_legal_minimum.rollback.sql`.
  It puts the default back to 72; to restore a 72-hour hold, set **Hold (hours)** to 72 on screen.

## G-75 — 0335 — Customer search + every spreadsheet column (D118–D120)

- [ ] `0335_customer_search.sql` (G-75, owner message 17, D118–D120). Apply it **after 0334**.
  - **Why:** the owner said *"i am having a hard time searching for customers on the front
    register ... find all matches even if we spell the name partially, or use their last name or
    phone number, etc."* and *"please fix this so we get all data from the spreadsheet"*. Total
    Spent and Last Purchase Date were already saved by the import; the screens now show them.
    Two columns in the file were not saved at all: **Date Created** and **Tax Designations**.
  - **What it does:** adds `customers.imported_created_at` (Date Created) and
    `customers.tax_designations` (e.g. Veteran); turns on the `pg_trgm` extension and adds four
    search indexes (first name, last name, email, phone digits); and adds
    `customer_search_fuzzy`, the typo search ("bil mclendon" finds Bill McClendon). The function
    is server-only: revoked from public / anon / authenticated, granted to service_role. The
    customers table grants do not change.
  - Without 0335 the new search still works (partial names, last name, either order, phone
    digits, email, Customer ID). Only "closest spellings" and the two new columns wait for it.

  Safe to re-run.

  **Check** (run in the SQL editor):

  ```sql
  select count(*) from information_schema.columns
   where table_schema = 'public' and table_name = 'customers'
     and column_name in ('imported_created_at', 'tax_designations');          -- 2
  select * from public.customer_search_fuzzy('bil mclendon', 5);              -- Bill McClendon's id, score ~0.5+
  ```

  **Then:** Back office → **Customers → Import customers**, and drop the same Cultivera file
  again (`82BB4F__November-01-2026_Customers.xlsx`). It updates the same customers by Customer
  ID (no duplicates) and fills in **Customer since** and **Tax designation**. On the register,
  open **Customer** and type part of a name, a last name, phone digits or a Customer ID.

  **Rollback (only if needed):** `supabase/rollbacks/0335_customer_search.rollback.sql`.
  It removes the typo search and the indexes and keeps the two columns (they hold imported
  data); the statements to drop them are in the file, commented out.

## CVL — 0336 — Cultivera loyalty earned / spent / current, crawled per customer

- [ ] `0336_cultivera_loyalty_import.sql` (CVL, owner interrupt 2026-11-01). Apply it **after 0335**.
  - **Why:** the owner said *"cultivera, naturally, does not provide the total loyalty earned,
    spent, or current amount in the downloadable spreadsheet. which means I need you to add to
    this fetcher the ability to slowly crawl through each customer record and pull out this info
    and automatically apply the data to the customers in our back office."*
  - **What it does:** adds `customer_cultivera_loyalty` (one row per Cultivera Customer ID:
    current balance, points spent, dollars spent, and the accrual history sums; RLS on;
    service_role select / insert / update only; never deleted; KEPT by the factory reset), adds
    `loyalty_ledger.import_key` with a partial unique index, and adds `apply_cultivera_loyalty`
    (service_role only). Applying credits each customer's **current Cultivera balance once** as
    one `adjust` ledger row (rounded to the nearest whole point; key
    `cultivera-opening:<customer id>`), with no signup bonus, then recomputes balance, lifetime
    and tier from the ledger. Re-applying refreshes the history and never credits again.

  Safe to re-run.

  **Check** (run in the SQL editor):

  ```sql
  select count(*) from information_schema.tables
   where table_schema = 'public' and table_name = 'customer_cultivera_loyalty';      -- 1
  select count(*) from pg_proc where proname = 'apply_cultivera_loyalty';            -- 1
  ```

  **Then:** Back office → **Customers → ⭐ Cultivera loyalty** → **Start reading Cultivera**.
  The crawl reads one customer at a time with a 1-second pause between (each record takes
  about 1.6-2 s to answer, so about 16,600 customers is roughly 12-13 hours). It pauses after
  8 hours; press **Continue** and it picks up where it stopped. When it says Finished, review the
  preview, tick the box, and press **Apply**.

  **Rollback (only if needed):** `supabase/rollbacks/0336_cultivera_loyalty_import.rollback.sql`.
  It removes the apply function. Credited points stay (they are real balances).

## CVB-3 — 0337 — Cultivera benchmark: archive storage and the payback ledger

- [ ] `0337_cultivera_benchmark_archive.sql` (CVB-3, owner request 2026-11-01). Apply it **after 0336**.
  - **Why:** the owner said *"This will also allow me to retain Cultivera historical data safely in our
    system"* and *"Maybe add a total build cost amount that goes down as our system outperforms theirs as
    well as account for the 5500 less for not using Cultivera anymore. ... Total build was 40k."*
  - **What it does:**
    - adds the **private** storage bucket `cultivera-archive`, which holds the harvested files byte for byte;
    - adds `cultivera_archive_runs` and `cultivera_archive_files`: provenance (sha256, bytes, rows) for every file. Append-only;
    - adds `cultivera_benchmark_days`: Cultivera's own daily-sales figures in cents. These can be refreshed by a newer capture and are never deleted;
    - adds `cultivera_payback_entries`: an append-only ledger. It is seeded once with the build cost **$40,000.00** and **$5,500.00 saved on 2026-11-01**, so **$34,500.00** remains;
    - adds two server-only functions, `cvb_register_archive_run` and `cvb_upsert_benchmark_days`.

    Every table has RLS on, is service_role only, and is KEPT by the factory reset.

  Safe to re-run (the two owner figures are inserted once, ever).

  **Check** (run in the SQL editor):

  ```sql
  select count(*) from information_schema.tables
   where table_schema = 'public' and table_name like 'cultivera\_%' escape '\'
     and table_name in ('cultivera_archive_runs', 'cultivera_archive_files',
                        'cultivera_benchmark_days', 'cultivera_payback_entries');   -- 4
  select public from storage.buckets where id = 'cultivera-archive';               -- false
  select sum(case kind when 'build_cost' then amount_minor else -amount_minor end)
    from public.cultivera_payback_entries;                                          -- 3450000
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0337_cultivera_benchmark_archive.rollback.sql`.
  It removes the two functions; the retained history and the payback ledger stay (the statements to drop
  them are in the file, commented out).

## CVB-8 — 0338 — Report history from Cultivera

- [ ] `0338_cultivera_history_days.sql` (CVB-8, owner request 2026-11-02, decision CVB-D15). Apply it **after 0337**.
  - **Why:** the owner asked to *"backfill our reports with Cultivera history"* and to *"clearly mark Cultivera
    data wherever it is used."*
  - **What it does:**
    - adds `cultivera_history_days`: Cultivera's completed-order sales per Pacific day (cents, orders, units),
      built from the archived `orders` files by **Cultivera Archive → Build report history**. Each day is
      cross-checked against Cultivera's own daily report (match / returns / mismatch / no_daily);
    - adds the server-only function `cvb_upsert_history_days`.

    RLS on, service_role only, never deleted, KEPT by the factory reset. **Never written into the books.**

  Safe to re-run.

  **Check** (run in the SQL editor):

  ```sql
  select count(*) from information_schema.tables
   where table_schema = 'public' and table_name = 'cultivera_history_days';          -- 1
  select has_function_privilege('anon', 'public.cvb_upsert_history_days(text, jsonb)', 'EXECUTE'); -- false
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0338_cultivera_history_days.rollback.sql`.
  It removes the function; the history table stays (the drop is in the file, commented out).

- [ ] `0339_pos_offline_auth.sql` (D161, owner request 2026-11-04: offline PIN unlock). Apply it **after 0338**.
  - **Why:** the owner asked: *"please now build for me something that allows my employees to unlock the ipad
    registers in offline mode. we cant ring a sale if we cant get past the pin unlock page."*
  - **What it does:** widens the `pos_sale_events` event_type CHECK to also allow `offline_auth`, the audit record
    every offline PIN use (unlock, clock PIN, manager approval) sends when the internet returns. The server re-checks
    each one and puts doubtful ones on Exceptions. No PIN, hash or verifier is stored by this feature.

    Until it is applied, offline unlock still works on the iPads, but the offline_auth audit events are rejected
    (kept on the iPad, with a hint naming this file).

  Safe to re-run.

  **Check** (run in the SQL editor):

  ```sql
  select pg_get_constraintdef(oid) from pg_constraint
   where conname = 'pos_sale_events_event_type_check';   -- the list ends with 'offline_auth'
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0339_pos_offline_auth.rollback.sql`. It refuses to run while
  offline_auth rows exist.

- [ ] `0340_pos_offline_till.sql` (D170 O1, owner request 2026-11-04: "finish all remaining offline mode tasks").
  Apply it **after 0339**.
  - **Why:** the drawer work (count-in, safe drop, change swap, open for the count, blind close) now also works
    while the internet is down. The iPad checks the PINs against its offline vault and queues each action.
  - **What it does:** widens the `pos_sale_events` event_type CHECK to also allow `till_action`. At sync the server
    re-checks every till rule, re-judges each PIN (still active? still a manager, for a swap?), and writes the drawer
    rows with the time the cash really moved. Doubtful ones go to Exceptions. No new tables.

    Until it is applied, offline drawer actions are rejected at sync (kept on the iPad, with a hint naming this file)
    and sales rung on an offline-opened drawer wait as exceptions until it is applied and they are re-sent.

  Safe to re-run.

  **Check** (run in the SQL editor):

  ```sql
  select pg_get_constraintdef(oid) from pg_constraint
   where conname = 'pos_sale_events_event_type_check';   -- the list ends with 'till_action'
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0340_pos_offline_till.rollback.sql`. It refuses to run while
  till_action rows exist.

- [ ] `0341_pos_offline_reversal.sql` (D170 O2/O3, owner request 2026-11-04: "finish all remaining offline mode
  tasks"). Apply it **after 0340**.
  - **Why:** a same-day void and a return of a sale rung on that iPad now also work while the internet is down. The
    iPad checks the manager or lead PIN against its offline vault, hands the cash back, and queues the reversal.
  - **What it does:** widens the `pos_sale_events` event_type CHECK to also allow `reversal`. At sync the server runs
    the real void / return (restock or destroy, loyalty clawback, CCRS correction, drawer tie) as of the time the cash
    moved, and re-checks that the approver is still an active manager or lead. Doubtful ones go to Exceptions. No new
    tables.

    Until it is applied, offline voids and returns are rejected at sync (kept on the iPad, with a hint naming this
    file).

  Safe to re-run.

  **Check** (run in the SQL editor):

  ```sql
  select pg_get_constraintdef(oid) from pg_constraint
   where conname = 'pos_sale_events_event_type_check';   -- the list ends with 'reversal'
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0341_pos_offline_reversal.rollback.sql`. It refuses to run while
  reversal rows exist.

- [ ] `0342_label_studio.sql` (D177 S6, owner request: "a much fancier, far more professional label builder
  experience … exceptional, professional, enterprise grade, easy to use"). Independent of 0340/0341.
  - **Why:** the Label Studio can save the store's label designs once ("Glass price tag 2.25×1.25", "Re-barcode
    2×1 QR") so every iPad and PC picks them by name, with one default per kind that opens automatically on a
    device that has never printed. Every print is also recorded: who printed which labels, for which lot or item,
    with which code, on which label size. A lot or item label page shows its recent prints.
  - **What it does:** creates two tables. `label_templates` holds saved designs. They are archived, never deleted,
    names are unique per kind, and there is at most one live default per kind. `label_print_log` is append-only
    print history: the server can only add and read rows, never change or delete them. It also creates one
    function, `label_template_set_default(id, kind)`, which moves the default in a single step. RLS is on for both
    tables. Only the server (service_role) can reach them. Design changes go to the Security Log.

    Until it is applied, printing works exactly as before (each device remembers its own settings). The studio
    shows a one-line hint naming this file where store designs would be, and print history is simply not kept.

  Safe to re-run.

  **Check** (run in the SQL editor):

  ```sql
  select to_regclass('public.label_templates') as templates,
         to_regclass('public.label_print_log') as print_log,
         to_regprocedure('public.label_template_set_default(uuid,text)') as set_default;   -- all three non-null
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0342_label_studio.rollback.sql`. It refuses to run once any
  print has been recorded (the print history is an audit trail).

- [ ] **`supabase/migrations/0343_drawer_count_integrity.sql`** — D180 S3 (blind-count integrity, "beating the
  fraud triangle"). Adds to `public.drawer_sessions`: `reconciled_count_minor` (the count the drawer was
  reconciled on; books / deposit / EOD use it), `second_count_opened_at`, `second_count_flags`
  (`fast`, `identical_and_fast`, `closer_login`, `no_timer`) and `second_count_entered_by_login`.
  Backfills every reconciled drawer: `reconciled_count_minor` := the figure the books were posted on, and
  `closing_count_minor` is restored to the closer's own blind count (from the `drawer_counts` 'close' row)
  where an old reconcile or correction had replaced it. Over/short and the books do not change.
  Adds trigger `drawer_sessions_counts_immutable`: after close the closer's count can never change, and a
  saved second count can never change.

  Until it is applied, the app works as before (it falls back when the columns are missing), the closer's
  count is still hidden until the second count, and the second-count warnings are kept in the audit log only.

  Safe to re-run.

  **Check** (run in the SQL editor):

  ```sql
  select count(*) filter (where reconciled_count_minor is not null) as reconciled_rows,
         count(*) filter (where status in ('reconciled','verified') and reconciled_count_minor is null) as missing,  -- 0
         (select count(*) from pg_trigger where tgname = 'drawer_sessions_counts_immutable') as trigger_on         -- 1
    from public.drawer_sessions;
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0343_drawer_count_integrity.rollback.sql` (puts the
  reconciled figure back in `closing_count_minor` first, so the pre-0343 app still posts the right money).

- [ ] **`supabase/migrations/0344_menu_copy_retention.sql`** — PERF round P1/P2 (owner: "I need my back office to be
  lightning fast"). Adds `public.product_latest_facts` (newest category / POS type / POS category / vendor / brand per
  product key, kept current by four statement-level triggers on `menu_items`, backfilled from every row),
  rewrites `latest_menu_facts` to read it (same answer, milliseconds instead of seconds, now SECURITY INVOKER), and adds
  `prune_menu_version_items(keep, max)` (service_role only) which clears the items of old archived intake copies.
  The backfill sorts every existing row once: expect it to take up to about a minute on the Micro plan.

  Until it is applied, the app works as before; after each publish the server log says "migration 0344 is not
  applied yet".

  Safe to re-run.

  **Then, once:** run `scripts/ops/menu-copy-reclaim.sql` step by step (step 1 repeated until `remaining` is 0,
  then the two VACUUM FULL lines one at a time, outside opening hours).

  **Check** (run in the SQL editor):

  ```sql
  select (select count(*) from public.product_latest_facts) as keys_with_facts,                        -- about 2,288
         (select count(distinct source_item_id) from public.menu_items where source_item_id <> '') as keys_in_menu,  -- same or fewer
         (select count(*) from pg_trigger where tgname like 'menu_items_latest_facts_%') as triggers;   -- 4
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0344_menu_copy_retention.rollback.sql` (restores the 0305
  function; refuses while a product key exists only in the facts table, i.e. after pruning).

- [ ] **`supabase/migrations/0345_db_vitals.sql`** — D193 DB health slice B (owner 2026-11-06: "Please look for ways
  you can add to the ai partnership so that it can help me self heal these issues now. I want a healthy db always.").
  Adds two functions, **no table**, and changes no rows:
  - **`public.platform_db_vitals()`** (read-only): when the database last started (a change means it restarted),
    connections by state against the limit, the oldest connection paused mid-transaction, the longest query,
    requests waiting on a lock, cache hit ratio, size, and the list of stuck APP connections.
  - **`public.platform_db_heal_stuck(pids, idle_minutes, active_minutes)`**: ends APP connections (authenticator /
    anon / authenticated / service_role) paused mid-transaction for 5+ minutes (their unfinished step is rolled back)
    and cancels APP queries running 10+ minutes. Never touches your own SQL editor (role postgres), Supabase's roles
    or background workers. Floors are 2 and 5 minutes even if asked for less.
  Both are SECURITY DEFINER (only the owner role may see and signal other sessions) with a pinned search_path, and
  only the server role may run them.

  Until it is applied, the new 10-minute `db-vitals` check reports "Vital signs are not installed yet (run migration
  0345)" and the Partner offers no "Clear stuck database connections" fix; nothing else changes.

  Safe to re-run.

  **Check** (run in the SQL editor):

  ```sql
  select public.platform_db_vitals() ->> 'connections' as connections,                       -- a number, e.g. 12
         public.platform_db_vitals() ->> 'started_at'  as up_since,                           -- the last restart
         has_function_privilege('anon', 'public.platform_db_heal_stuck(int[], int, int)', 'EXECUTE') as anon_can_heal;  -- false
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0345_db_vitals.rollback.sql` (drops the two functions).

- [ ] **`supabase/migrations/0346_atm_cash_drops.sql`** — D198 S1 ATM cash drops (owner 2026-11-07: "the ipad should only
  accept whole 20 dollar amounts. i want the number of 20s taken from the till to be entered on the register").
  Adds to `drawer_drops`: `destination` ('safe' default | 'atm'), `twenties_count` (ATM only; amount must equal
  count x $20), `atm_terminal_id`, `device_id`, `recorded_via`; trigger `drawer_drops_money_immutable` (a drop's
  drawer, amount, destination, $20 count, terminal and time can never change); new table `atm_drop_reviews` (your
  append-only sign-offs on the ATM match page; server-only, kept by the factory reset). Existing drops become
  'safe' drops, unchanged.

  Until it is applied the registers still work: an ATM drop is saved as a plain drop with "[ATM drop: N x $20 into
  HG26499]" in its notes, and the audit log has the full record; the ATM match page reads the note.

  Safe to re-run.

  **Check** (run in the SQL editor):

  ```sql
  select count(*) filter (where destination = 'safe') as safe_drops,                                   -- all old drops
         count(*) filter (where destination = 'atm')  as atm_drops,                                    -- 0 at first
         (select count(*) from pg_trigger where tgname = 'drawer_drops_money_immutable') as trigger,   -- 1
         has_table_privilege('anon', 'public.atm_drop_reviews', 'SELECT') as anon_can_read_reviews     -- false
    from public.drawer_drops;
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0346_atm_cash_drops.rollback.sql` (writes the ATM details into
  each ATM drop's notes first, keeps `atm_drop_reviews` if it holds any sign-off).

- [ ] **`supabase/migrations/0347_deposit_bag_atm_pull.sql`** — D198e $20s out of the deposit bag for the ATM (owner:
  "I need a way for the morning employees to exclude 20s from the daily deposit for use in the atm ... so it can
  reconcile what was taken out, by who, and then the daily sync will match the money to the cash loaded into the
  machine"). Adds to `deposit_bags`: `atm_pull_twenties` (1–2500), `atm_pull_minor` (always count x $20),
  `atm_pulled_by`, `atm_pull_witnessed_by` (a different person), `atm_pulled_at`, `atm_pull_terminal_id`,
  `atm_pull_flags`, `atm_pull_balance_seen_cents` / `_at` (what PAI said the ATM held at the time) and
  `atm_pull_reason`; trigger `deposit_bags_atm_pull_immutable` (a pull is written with the bag and can never be
  changed or added later). No new table; existing bags are unchanged (no pull).

  Until it is applied the deposit bag page works exactly as before; a bag WITH an ATM pull is refused with "run
  migration 0347" (nothing is saved half-way), and the ATM cash card still works.

  Safe to re-run.

  **Check** (run in the SQL editor):

  ```sql
  select count(*) filter (where atm_pull_twenties is not null) as bags_with_pull,                       -- 0 at first
         (select count(*) from pg_trigger where tgname = 'deposit_bags_atm_pull_immutable') as trigger,  -- 1
         (select count(*) from pg_constraint where conname like 'deposit_bags_atm_pull%') as checks       -- 5
    from public.deposit_bags;
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0347_deposit_bag_atm_pull.rollback.sql` (writes "[ATM pull: N x
  $20 = $X into HG26499 at ...]" into each bag's night note first, also on sealed bags, then drops the columns).

- [ ] **`supabase/migrations/0348_time_punch_breaks.sql`** — D211 clock out for lunch or an "other" break (owner:
  "My employees told me they cannot clock out for a lunch break. The logic currently requires them to close their
  drawer first. There needs to be an option to clock out for lunch, or, for an “other” reason."). Adds to
  `time_punches`: `break_reason` (`lunch` / `other`) and `break_note` (3–200 characters, required for Other), with
  CHECKs `time_punches_break_reason_values`, `time_punches_break_shape` (a work punch has no reason; a break has
  one), `time_punches_break_note_len` and `time_punches_break_other_needs_note`, plus the index
  `time_punches_open_break_idx`. Any break punch written before 0348 is backfilled as Other with the note "Recorded
  before migration 0348 (no reason was captured)." No new table.

  Until it is applied, clocking in and out works exactly as before; the break buttons answer "Breaks need database
  migration 0348 (time punch breaks). Ask the owner to run it in Supabase; until then use a full clock-out." and
  nothing is saved half-way. Reports still show hours; Reports → Employees says break reasons need 0348.

  Safe to re-run.

  **Check** (run in the SQL editor):

  ```sql
  select count(*) filter (where punch_kind = 'break')                                       as break_punches,
         (select count(*) from pg_constraint where conname like 'time_punches_break%')      as checks,  -- 4
         (select count(*) from information_schema.columns
           where table_schema = 'public' and table_name = 'time_punches'
             and column_name in ('break_reason', 'break_note'))                                as columns  -- 2
    from public.time_punches;
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0348_time_punch_breaks.rollback.sql` (writes "[Break: lunch -
  <note>]" into each break punch's notes first, then drops the checks, the index and the columns; the break punches
  themselves stay and remain unpaid).

- [ ] **`supabase/migrations/0349_drawer_drop_bills.sql`** — D217 a safe drop is a count of bills (owner: "Should we
  require they enter the quantities of the bills taken? ... if it's enterprise grade, professional method, add the bill
  quantity to the fix."). Adds `drawer_drops.bills` (jsonb, e.g. `{"hundreds":3,"twenties":103}`), the helper
  `drawer_drop_bills_total(jsonb)`, CHECK `drawer_drops_bills_shape` (bills only on a safe drop and they must add up
  exactly to `amount_minor`), and adds `bills` to the write-once trigger `drawer_drops_money_immutable`. No new table;
  existing drops keep `bills` NULL.

  Until it is applied, drops work exactly as before: the iPad still counts the bills, and the count is saved in the
  drop's note as "[bills: 3 × $100, ...]" and in the audit log (`drawer.drop`). Nothing is lost.

  Safe to re-run.

  **Check** (run in the SQL editor):

  ```sql
  select count(*) filter (where bills is not null)                                         as counted_drops,
         (select count(*) from pg_constraint where conname = 'drawer_drops_bills_shape')    as checks,   -- 1
         (select count(*) from information_schema.columns
           where table_schema = 'public' and table_name = 'drawer_drops'
             and column_name = 'bills')                                                     as columns   -- 1
    from public.drawer_drops;
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0349_drawer_drop_bills.rollback.sql` (writes "[bills: {...}]"
  into each counted drop's note first, restores the 0346 trigger, then drops the check, the column and the helper).

- [ ] **`supabase/migrations/0350_vendor_merge_v2.sql`** — D220 finish merging vendors (owner: "I thought I had merged
  the remaining duplicate vendors. can you help me finish merging all the vendors."). Adds `vendors.merged_into_id` /
  `merged_at` (backfilled from the "Merged into ... (<uuid>)" note on every merged card), `vendor_survivor_id()`,
  `vendor_repoint_references()` (moves EVERY vendor foreign key, read from the catalog; never moves banking, ACH, payee
  contacts or e-sign rows - it reports them), `merge_vendors_v2()` (the Merge screen uses it automatically once this is
  applied), the trigger `trg_vendor_follow_merge` (a lot, manifest or draft written against a merged card lands on the
  surviving card) and `sweep_merged_vendor_rows()`. Before a manifest moves, the old card's license is written onto the
  manifest so the CCRS transfer report never changes. Then it finishes three merges: Alpha Crux 412306 (half-merged,
  still published), FIREBROS 416025 into Fire Bros. 425450, BOTANICA SEATTLE 412724 into Botanica Seattle 412723, and
  sweeps the 240 lots / 41 manifests / 244 knowledge-base products / 627 catalog drafts still on merged cards.
  No new table. Nothing is deleted.

  Safe to re-run. Paste the file (or `supabase/migrations/editor-safe/0350_vendor_merge_v2.EDITOR_SAFE.sql`, the same
  SQL with no comments). **If the editor shows "Potential issue detected", click "Run without RLS".** The other button,
  "Run and enable RLS", makes the editor scan the SQL for table names, and it misreads the regex text
  `'Merged into "[^"]*"'` as a table called `"[^"`, then adds `alter table "[^" enable row level security`. That added
  line is what fails with `42P01: relation "[^" does not exist`. The migration itself is fine: it passes a real
  Postgres 15 run of every migration and was confirmed fully applied on 2026-11-09. (An earlier version of this note
  blamed apostrophes in comments. That was wrong.) The same applies to every migration: choose "Run without RLS",
  because each migration already enables RLS on its own tables.

  **Check** (run in the SQL editor):

  ```sql
  select count(*) filter (where merged_into_id is not null)                                  as merged_cards,  -- about 299
         (select count(*) from public.inventory_lots l join public.vendors v on v.id = l.vendor_id
           where v.merged_into_id is not null)                                               as lots_on_merged, -- 0
         (select count(*) from public.catalog_product_drafts d join public.vendors v on v.id = d.vendor_id
           where v.merged_into_id is not null)                                               as drafts_on_merged, -- 0
         (select count(*) from pg_trigger where tgname = 'trg_vendor_follow_merge')            as triggers   -- 17
    from public.vendors;
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0350_vendor_merge_v2.rollback.sql` (drops the triggers, the four
  functions and the two columns; merged cards stay merged and moved rows stay on the survivor - every merge is still
  written in both cards' Internal notes, which is what 0350 rebuilds `merged_into_id` from).

- [ ] **`supabase/migrations/0351_kb_crawl_campaigns.sql`** — D220 crawler v2 (owner: "tag and label and catalog
  everything so it is easy to match images to product cards"). New tables (service role only, RLS on):
  `kb_crawl_campaigns` (one "harvest these vendors to the end" run), `kb_crawl_sites` (per site: the crawl frontier,
  so a slice can stop and the next slice continues even after a redeploy; pages / images / products counts; status),
  `kb_crawl_pages` (every page read: type, title, excerpt, product names), `kb_crawl_images` (every image: role,
  product, strain, category, size, packaging text, tags, best product-card match + score) and
  `vendor_website_candidates` (websites proposed for vendors that have none, waiting for approval). Also raises the
  harvest tier page caps from 1..50 to 1..120. Nothing existing is changed or deleted.

  Safe to re-run. Paste the file (or `supabase/migrations/editor-safe/0351_kb_crawl_campaigns.EDITOR_SAFE.sql`, the same
  SQL with no comments). If the editor shows "Potential issue detected", click **"Run without RLS"** (this migration
  already enables RLS on its five tables).

  **Check** (run in the SQL editor):

  ```sql
  select (select count(*) from pg_class where relname in ('kb_crawl_campaigns','kb_crawl_sites','kb_crawl_pages',
            'kb_crawl_images','vendor_website_candidates') and relrowsecurity)                 as tables_with_rls, -- 5
         (select pg_get_constraintdef(oid) from pg_constraint where conname = 'kb_hs_t1_range')  as tier1_cap;      -- <= 120
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0351_kb_crawl_campaigns.rollback.sql` (drops the five tables -
  crawler reference data, re-crawlable - and restores the 1..50 caps, clamping any value above 50 first).

- [ ] **`supabase/migrations/0352_media_library_v2.sql`** — D221 media library v2 (owner: "please archive the
  duplicates ... if there is a smarter, better way to utilize the one image for multiple products, then lets clean up
  all the duplicates"). What it does:
  - **One row per file.** The library had about 9,900 live rows but only about 4,000 distinct files (one vendor-menu
    picture saved once per product). Every copy is folded into one kept row: every place that used a copy (menu items,
    product cards, KB cards, galleries, vendor/brand logos, carousels, image memory, usages) now points at the kept row,
    and the copies are **archived, not deleted** (`canonical_id` says which row they were folded into). One picture
    serves every product it belongs to through `media_usages` rows. A unique index then stops a second live row for
    the same file from ever being created again.
  - **Provenance.** New columns on `media_assets`: vendor, brand, KB card, platform, source URL, product name, menu
    item, category, pack size, role (product / logo / COA ...), plus empty slots the AI pass (next slice) fills:
    description, caption, package text, tags, SEO title / alt / description, credit. They are filled now from the menu
    items, KB cards, logo slots, tags and source host (gap-fill only, nothing a person typed is overwritten).
  - **Auto-publish** (AGENTS.md rule 3, amended at your request): a picture from a vendor's own menu or website whose
    vendor is known is published to the library (`publish_reason = vendor-source-auto`). Attaching it to a product is
    still your click.
  - **Search**: ranked full-text + typo-tolerant `media_search`, `media_library_health()`, and the new table
    `media_ai_runs` (service role only, RLS on) for the AI passes.

  Safe to re-run. It takes a few seconds; a menu save made in another tab while it runs simply waits for it.
  Paste the file (or `supabase/migrations/editor-safe/0352_media_library_v2.EDITOR_SAFE.sql`, the same SQL with no
  comments). If the editor shows "Potential issue detected", click **"Run without RLS"**.

  **Check** (run in the SQL editor):

  ```sql
  select public.media_library_health();                -- archived_copies about 5,900; published, with_vendor up
  select public.media_canonicalize(true);              -- {"copies": 0, ...}  (nothing left to fold)
  select count(*) from public.media_assets
   where status <> 'archived' group by content_hash having count(*) > 1;   -- no rows
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0352_media_library_v2.rollback.sql` (drops the new columns,
  functions, index and `media_ai_runs`). It does not un-archive the copies: every slot still shows the same picture
  (same file), so nothing on the site changes. To bring a copy back, set its status to draft on Content → Media.

- [ ] **`supabase/migrations/0353_media_library_m3_m4.sql`** — D221 M3 + M4 (owner: "please work on the next two
  slices"). Run it AFTER 0352. No new table. What it does:
  - **Finishes the vendor links** (gap-fill, never overwrites): about 988 live pictures still had no vendor. New
    `media_backfill_vendor_links()` fills them from (j) the Cultivera seller folder code in the picture URL, (k) the
    seller tag the menu save wrote, (l) the "<Name> (harvested)" title of a website logo. Each rule only acts when
    every source agrees on ONE vendor; merged vendor cards are followed to the survivor; the placeholder
    "INDEPENDENT / UNLISTED VENDOR" never counts. Measured read-only on 2026-11-10: the rules resolve most of them.
  - **Review queue columns**: `media_assets.reviewed_by / reviewed_at` (who decided, when).
  - **AI run lease**: `media_ai_runs.lease_token / lease_until / follow_new / input_tokens / output_tokens /
    last_tick_at` for the every-10-minutes describe worker (`/api/cron/media-describe`).
  - `media_library_health()` also reports ai_failed, ai_skipped, rejected and ai_spend_usd.
  - Re-runs the 0352 provenance backfill, then the new links, then auto-publish (0352 rules, unchanged).

  Safe to re-run. Paste the file (or `supabase/migrations/editor-safe/0353_media_library_m3_m4.EDITOR_SAFE.sql`).
  If the editor shows "Potential issue detected", click **"Run without RLS"**.

  **Check** (run in the SQL editor):

  ```sql
  select public.media_library_health();         -- with_vendor up by several hundred; keys ai_failed, rejected, ai_spend_usd present
  select public.media_backfill_vendor_links();  -- second run: {"seller_code": 0, "seller_tag": 0, "title": 0, ...}
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0353_media_library_m3_m4.rollback.sql` (drops the new
  functions, indexes and columns, restores the 0352 resolver and health). Vendor links already filled stay (they are
  correct data); clear them by hand only if you want to.

- [ ] **`supabase/migrations/0354_media_library_m5_m8.sql`** — D221 M5 to M8 (owner: "Please finish the last slices
  of work to be done now"). Run it AFTER 0353 (0352 and 0353 are already live). New tables: `media_collections`,
  `media_collection_items`, `media_search_log` (service role only, RLS on). What it does:
  - **Undo auto-publish** (M5): `media_set_auto_publish('undo' | 'redo', ids)` sets auto-published pictures back to
    draft (`publish_reason = 'auto-reverted'`) or back to published. `ids = null` means all of them. Nothing is
    deleted. The admin "Undo auto-publish" button on /admin/media (and per picture on its detail page) calls it.
  - `media_auto_publish()` now only publishes a draft that was NEVER published and has no publish reason, so an
    undone picture, or one a person set back to draft, stays a draft.
  - **Find similar** (M6): `media_similar(id, limit)` returns pictures like this one, each with its reasons (same
    file, same vendor / brand, similar name, same strain, similar label text, same category).
  - **Collections** (M7): named groups of library photos. Archive, never delete.
  - **Search log** (M7): what staff search for and which searches found nothing; `media_search_summary(days)`.
  - `media_library_health()` also reports auto_reverted, collections, searches_30d and zero_result_30d.

  Safe to re-run. Paste the file (or `supabase/migrations/editor-safe/0354_media_library_m5_m8.EDITOR_SAFE.sql`).
  If the editor shows "Potential issue detected", click **"Run without RLS"**.

  **Check** (run in the SQL editor):

  ```sql
  select public.media_library_health();   -- keys auto_reverted, collections, searches_30d, zero_result_30d present
  select * from public.media_search_summary(30);   -- empty at first, fills as staff search
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0354_media_library_m5_m8.rollback.sql` (drops the new functions
  and tables, restores the 0353 auto-publish and health). Pictures already undone stay drafts; press "Redo" first if
  you want them published again before rolling back.

- [ ] **`supabase/migrations/0355_menu_card_fallback_images.sql`** — D224 menu card fallback images (owner: "There
  should be one image per website category, when set, automatically shows on all cards in that category without a
  product image set"). Run it AFTER 0354. New table: `menu_card_fallback_images` (one row per website category,
  service role only, RLS on). Until it is applied, the new **Admin → Menu Card Fallbacks** page says the migration is
  missing and the website behaves exactly as before.

  Safe to re-run. Paste the file as is (its comments have no apostrophes or semicolons, so no editor-safe copy is
  needed). If the editor shows "Potential issue detected", click **"Run without RLS"**.

  **Check** (run in the SQL editor):

  ```sql
  select website_category, media_id, updated_at from public.menu_card_fallback_images order by website_category;
  -- empty at first; one row per category you set on /admin/menu-card-fallbacks
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0355_menu_card_fallback_images.rollback.sql` (drops the table;
  the pictures stay in the media library, only the per-category choice is lost).

- [ ] **`supabase/migrations/0356_menu_card_fallback_many.sql`** — D225 many fallback pictures per website category
  (owner: "I want to be able to add many fallback images to the categories, so that the menu has a variety of images
  used"). Run it AFTER 0355. No new table: `menu_card_fallback_images` gets an `id` primary key and a `sort_order`, so
  a category can hold a list of pictures (the same picture only once per category). Every picture you already set
  stays, as the first in its list. Until it is applied, the page says so and keeps working one picture per category.

  Safe to re-run. Paste the file as is (its comments have no apostrophes or semicolons, so no editor-safe copy is
  needed). If the editor shows "Potential issue detected", click **"Run without RLS"**.

  **Check** (run in the SQL editor):

  ```sql
  select website_category, sort_order, media_id from public.menu_card_fallback_images order by website_category, sort_order;
  -- one row per picture; several rows per category once you add more on /admin/menu-card-fallbacks
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0356_menu_card_fallback_many.rollback.sql` (keeps the FIRST
  picture of each category, removes the extra ones from the list; the pictures stay in the media library).

- [ ] **`supabase/migrations/0357_ccrs_adopt_and_reopen.sql`** — D228 CCRS: adopt a hand-made file CCRS accepted, and
  reopen a set-aside CCRS email (owner: "can you help me apply the success message so the system recognizes it").
  Run it AFTER 0356. No new table. Adds three history columns to `ccrs_mail_messages` (`reopened_at`, `reopened_by`,
  `reopen_note`, append only), lets a SET-ASIDE email go back to waiting through `ccrs_reopen_mail` (reason of 10+
  characters, the old note is kept; an APPLIED email stays final), and adds `ccrs_adopt_handmade_file`, which stores
  the exact bytes of a file you made by hand under the exact name CCRS saw and marks it uploaded at CCRS's "Date
  Submitted" time. Both functions are service role only. Until it is applied, the new "Reopen" and "Adopt a hand-made
  file" buttons say the migration is missing; nothing else changes.

  Safe to re-run. Paste the file as is (its comments have no apostrophes or semicolons, so no editor-safe copy is
  needed). If the editor shows "Potential issue detected", click **"Run without RLS"**.

  **Check** (run in the SQL editor):

  ```sql
  select proname from pg_proc where proname in ('ccrs_reopen_mail', 'ccrs_adopt_handmade_file') order by 1;
  -- two rows
  select column_name from information_schema.columns
   where table_name = 'ccrs_mail_messages' and column_name like 'reopen%' order by 1;
  -- reopen_note, reopened_at, reopened_by
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0357_ccrs_adopt_and_reopen.rollback.sql` (drops the two
  functions and puts the 0282 guard back, so a set-aside email is final again; the history columns and any adopted
  file stay, as records).

- [ ] **`supabase/migrations/0358_orders_board_snapshot_source.sql`** — D226 online orders vs register sales (owner:
  "In the back office online orders page, it shows thousands of orders in history ... I'm sure we have not had that
  many online orders"). Run it AFTER 0357. Read only, no data changes: `orders_board_snapshot()` gets one optional
  argument, `p_source` (`online` / `register` / null for every row), so the Greenway orders cards, the nav badge and
  the new-order chime count online orders only. Until it is applied the app falls back to its own readers with the
  same filter, so the board is already right; this only makes it one database call again.

  Safe to re-run. Paste the file as is (its comments have no apostrophes or semicolons). If the editor shows
  "Potential issue detected", click **"Run without RLS"**.

  **Check** (run in the SQL editor):

  ```sql
  select public.orders_board_snapshot(0, null, 'online')->'counts'   as online_counts,
         public.orders_board_snapshot(0, null, 'register')->'counts' as register_counts;
  -- online_counts: a handful (website orders + the Leafly copy), register_counts: the register sales
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0358_orders_board_snapshot_source.rollback.sql` (puts back the
  0233 two-argument function; the app keeps working through its fallback readers).

- [ ] **`supabase/migrations/0359_orders_register_origin_backfill.sql`** — D226 label existing register sales as
  register sales. Run it AFTER 0358. Changes ONE column on the rows the POS sync wrote (they have `pos_client_uuid`
  or the "POS sale —" note): `origin` goes from `greenway` to `register`. Nothing is deleted; no money, status, date,
  customer, CCRS or books field changes. The rows changed are listed first in a new service-role-only table,
  `orders_origin_backfill_0359`, so the rollback is exact. On 2026-11-10 that was 1,383 rows. The board already hides
  register sales without this (it also recognises them by `pos_client_uuid`); this makes the label in the data
  match, so reports and future screens agree. New register sales are written as `register` by the app from D226 on.

  Safe to re-run (a second run finds nothing to change). Paste the file as is. If the editor shows "Potential issue
  detected", click **"Run without RLS"**.

  **Check** (run in the SQL editor):

  ```sql
  select origin, (pos_client_uuid is not null) as from_register, count(*)
    from public.orders group by 1, 2 order by 1, 2;
  -- greenway / false = website orders only, leafly / false = Leafly copies, register / true = register sales
  -- no greenway / true row
  select count(*) from public.orders_origin_backfill_0359;  -- the rows relabelled
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0359_orders_register_origin_backfill.rollback.sql` (puts
  `greenway` back on exactly the listed rows, then drops the list table).

- [ ] **`supabase/migrations/0364_budalerts_menus.sql`** — D242 Budalerts brand menus (owner: "please build the
  fetcher so it is respectful with its scraping ... I want all the product data for the remaining vendors we cant get
  data from on cultivera or growflow or leaflink"). Run it AFTER 0363. Four new tables, service role only, RLS on:
  `budalerts_brand_links` (Budalerts brand page to vendor, linked by a person), `budalerts_brand_snapshots` (one polite
  pull of one brand), `budalerts_menu_items` (the listings, prices in cents, photo link once saved) and
  `budalerts_fetch_state` (one row: the 3 second gap between requests, the run lease, the background switch, OFF by
  default). Internal use only (Budalerts gave permission for our own records). Until it is applied the Budalerts
  controls on the Vendor Menus page say the migration is missing; nothing else changes.

  Safe to re-run. Paste the file as is (its comments have no apostrophes or semicolons). If the editor shows
  "Potential issue detected", click **"Run without RLS"**.

  **Check** (run in the SQL editor):

  ```sql
  select table_name from information_schema.tables where table_name like 'budalerts%' order by 1;
  -- budalerts_brand_links, budalerts_brand_snapshots, budalerts_fetch_state, budalerts_menu_items
  select id, auto_enabled from public.budalerts_fetch_state;  -- 1, false
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0364_budalerts_menus.rollback.sql` (drops the four tables;
  photos already saved to the media library stay there as drafts).

- [ ] **`supabase/migrations/0365_media_embeddings.sql`** — D244 R-4 semantic photo search (owner: "for the embeddings
  question, I am not sure. is this the professional enterprise grade solution? please use your expert judgement to
  implement this properly, the right way, not the easy way."). Run it AFTER 0364. One new table, service role only,
  RLS on: `media_embeddings` (the meaning fingerprint of each library photo, text and image), plus four functions.
  It turns on the `vector` extension itself (Supabase has it; you can also switch it on under Database →
  Extensions → vector). If the extension is not available the file still applies and search keeps using names
  only; re-run the file after enabling it. Until it is applied the Semantic photo search panel on `/admin/media`
  says the migration is missing; nothing else changes. Needs `AI_GEMINI_API_KEY`.

  Safe to re-run. Paste the comment-free copy `supabase/migrations/editor-safe/0365_media_embeddings.EDITOR_SAFE.sql`
  (the original has comments with apostrophes). If the editor shows "Potential issue detected", click
  **"Run without RLS"**.

  **Check** (run in the SQL editor):

  ```sql
  select public.media_embedding_capability();  -- vector_installed true, column_ready true
  select public.media_embedding_health();      -- live_images, text_done, image_done ... (counts grow over a few hours)
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0365_media_embeddings.rollback.sql` (drops the table and the four
  functions; the vector extension stays installed; photos are untouched).

- [ ] **`supabase/migrations/0366_media_search_fast.sql`** — D247 faster back-office saves (owner: "we have to speed it
  up so a button click does not hold us back"). Order-independent of 0365 (it needs only 0352, already applied).
  `media_search` was the most expensive call in the database (about 1.8 s each), because it scored every live photo
  against the search words on every call, so none of the indexes were used. This file adds one GIN trigram index
  on photo text (`visible_text` + `ai_caption`) and rewrites `media_search` to collect candidates via indexes first
  (word match, product name, title, photo text), then score only those. The results are the same: on a copy of 0352
  and on 7 live searches the ids, scores and totals matched exactly (md5). Same arguments, same columns, same
  service-role-only grant. No table changes.

  **Fixed 2026-11-17 (D249):** the first version failed in the SQL editor with
  `42501: permission denied to set parameter "pg_trgm.similarity_threshold"`, because a function `SET` clause naming
  a pg_trgm setting is refused for a non-superuser. The thresholds are now set inside the function body with
  `set_config(..., true)` and put back before it returns. Verified as a non-superuser on a fresh Postgres: it applies,
  re-runs cleanly, and on 3,000 photos and 14 searches (with paging and a status filter) the ids, scores and totals are
  identical to 0352. The live database already has the index from the failed attempt (the index step ran before
  the error). Re-running is safe: the index is skipped and the function is created.

  Safe to re-run. Paste the file itself (no editor-safe copy is needed: its comments carry no apostrophes, semicolons or
  non-ASCII characters, checked by the repo's transit-hazard scanner).
  The index build takes a few seconds; if the editor shows "Potential issue detected", click **"Run without RLS"**.

  **Check** (run in the SQL editor):

  ```sql
  select indexname from pg_indexes where indexname = 'idx_media_assets_text_trgm';   -- 1 row
  select position('cand' in prosrc) > 0 as fast_body, position('set_config' in prosrc) > 0 as fixed_body
    from pg_proc where proname = 'media_search';                                     -- true, true
  select count(*) as hits from public.media_search(p_query => 'blue dream', p_limit => 30); -- same count as before
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0366_media_search_fast.rollback.sql` (restores the exact 0352
  function body and drops the new index).

- [ ] **`supabase/migrations/0367_payroll_sage_compare.sql`** — D248 slice 4, Sage comparison (owner: "I just want to take
  the hours worked and calculate all things employee payroll for me to compare with sage"). Adds one table,
  `payroll_sage_comparisons`: one row per pay period holding the Sage amounts typed or pasted on
  /admin/payroll-center/compare (per employee, per paystub line, in cents). It is service role only (RLS on, no
  policies, revoked from anon and authenticated) because per-employee pay must not be readable by every staff login, as
  `site_settings` is. It is not a pay record, journal or filing. It has no foreign key (the factory reset empties pay
  periods and keeps this table, so the period id is a plain uuid). Until it is applied, the compare page shows the
  calculated side and says the table is missing. Nothing else is affected.

  Safe to re-run. Paste the file itself (no editor-safe copy is needed because the transit-hazard scanner finds no apostrophes,
  semicolons or non-ASCII characters in its comments).

  **Check** (run in the SQL editor):

  ```sql
  select relrowsecurity as rls_on from pg_class where oid = 'public.payroll_sage_comparisons'::regclass;  -- true
  select count(*) as rows_now from public.payroll_sage_comparisons;                                          -- 0
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0367_payroll_sage_compare.rollback.sql` (drops the table and the
  typed Sage amounts. Nothing else reads it).

- [ ] **`supabase/migrations/0368_ccrs_delivery_loads.sql`** - D250 slice 3, loading the examiner's delivery (owner:
  "please get these records in the system along with the last set I uploaded earlier"). Adds two tables and one function:
  `ccrs_delivery_loads` (one row per upload of the delivery files: status, the files with their sha256, the checked
  summary and the full plan report), `ccrs_delivery_stage` (the planned writes of one load while it is applied, emptied
  after), and `ccrs_apply_delivery(...)`, which lays the delivery on top of the 9/18 seed in one transaction. The apply is
  guarded: it takes the seed lock, needs the 9/18 seed, refuses a delivery dated on or before 9/18, needs 1 to 10 files
  each with a sha256, refuses a stage that differs from the plan or carries any source other than the delivery date, never
  changes a record one of our own files wrote, and refuses (CCRS_RESEED_STALE, nothing written) if the ledger moved since
  the check. Every load is recorded as seed/closed provenance rows in `ccrs_files`. Both tables are service role only (RLS
  on, no policies). The private `ccrs-records` bucket also accepts the xlsx sheet file. Until it is applied, the delivery
  panel on /admin/compliance/ccrs/records says the table is missing. Nothing else is affected.

  Safe to re-run. Paste the file itself (no editor-safe copy is needed because the transit-hazard scanner finds no
  apostrophes, semicolons or non-ASCII characters in its comments or literals).

  **Check** (run in the SQL editor):

  ```sql
  select relrowsecurity as rls_on from pg_class where oid = 'public.ccrs_delivery_loads'::regclass;           -- true
  select relrowsecurity as rls_on from pg_class where oid = 'public.ccrs_delivery_stage'::regclass;           -- true
  select count(*) as fn from pg_proc where proname = 'ccrs_apply_delivery';                                  -- 1
  select count(*) as loads_now from public.ccrs_delivery_loads;                                              -- 0
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0368_ccrs_delivery_loads.rollback.sql` (drops the two tables and the
  function and puts the bucket back to CSV/text. Ledger rows a load already wrote stay, marked by their source
  `seed:<date>-delivery` or `proof:<date>-delivery-sale`).

- [ ] **`supabase/migrations/0369_ccrs_auto_upload.sql`** - D253, the assisted CCRS uploader (owner: "I will log in, and
  then you can upload the three batches, waiting for each email response before uploading the next set"). Adds three
  tables: `ccrs_uploader_devices` (the Chrome browsers paired to the back office; only the sha256 of each pairing key is
  stored, and a revoked browser is refused at once), `ccrs_upload_runs` (one row per run the owner started: env, CCRS
  account, gap, who started it, how it ended) and `ccrs_upload_run_files` (the files of a run in upload order, with what
  the CCRS answer page said for each). Database guards: one active run at a time, one file in the hands of a browser at a
  time, and a file waits in at most one run. All three are service role only (RLS on, no policies). Until it is applied,
  the "Automatic upload" section of /admin/compliance/ccrs says "Migration 0369 has not been run yet" and the
  /api/ccrs-uploader routes refuse. Nothing else is affected.

  Safe to re-run. Paste the file itself (the transit-hazard scanner finds no apostrophes, semicolons or non-ASCII
  characters in its comments).

  **Check** (run in the SQL editor):

  ```sql
  select relrowsecurity as rls_on from pg_class where oid = 'public.ccrs_uploader_devices'::regclass;          -- true
  select relrowsecurity as rls_on from pg_class where oid = 'public.ccrs_upload_runs'::regclass;               -- true
  select relrowsecurity as rls_on from pg_class where oid = 'public.ccrs_upload_run_files'::regclass;          -- true
  select count(*) as guards from pg_indexes where indexname in ('ccrs_upload_runs_one_active',
    'ccrs_upload_run_files_one_claimed', 'ccrs_upload_run_files_one_waiting');                              -- 3
  select count(*) as runs_now from public.ccrs_upload_runs;                                                  -- 0
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0369_ccrs_auto_upload.rollback.sql` (drops the three tables; the
  extension then gets 503s and does nothing. Files it already uploaded stay recorded in `ccrs_files` as uploaded, with
  their audit rows).

- [ ] **`supabase/migrations/0372_brother_label_printer.sql`** - D288, the label printer is now a Brother QL-1110NWBC
  (owner: "I need your help changing the label maker from the rollo to this new one ... Remove all rollo logic and
  methods, it has been decommissioned."). Data-only: re-points equipment row `PRN-LABEL-01` (seeded as the Rollo by
  0061) to Brother / QL-1110NWBC. **Until this is run**, /admin/equipment still shows the Rollo row from 0061.
  Label printing itself does not need it. Safe to re-run.

  **Check:** `select manufacturer, model from public.equipment_assets where asset_tag = 'PRN-LABEL-01';` -- Brother, QL-1110NWBC

- [ ] **`supabase/migrations/0373_label_direct_print.sql`** - D289, print labels straight to the Brother through the
  shop Raspberry Pi (owner: "is it possible to have the back office set the settings for the size? ... I want to use
  the pi for this."). Adds `label_printer_settings` (one row: the Pi token, the Brother IP, last status) and
  `label_print_jobs` (the queue the Pi polls). RLS on, staff read. **Until it is run**, Label Studio's
  "Print on Brother" button says direct printing isn't set up and Equipment -> Label Printer asks for this migration.
  The browser-dialog print path keeps working either way. Safe to re-run.

  **Check:**

  ```sql
  select count(*) as settings_row from public.label_printer_settings;                                  -- 1
  select relrowsecurity as rls_on from pg_class where oid = 'public.label_print_jobs'::regclass;          -- true
  ```

  **Rollback (only if needed):** `supabase/rollbacks/0373_label_direct_print.rollback.sql`.

## BK1 — 0382 — Sales and COGS reach the ledger (open periods + POS-SALE template)

**Why:** 12,540 sales/COGS journals (every completed order since 2026-11-01) were drafts. There were no accounting periods (GL_NO_PERIOD) and no approved pos_sale template.

1. Run `supabase/migrations/0382_gl_open_periods_and_pos_sale_template.sql`.
2. Run `docs/sql/bk1_post_existing_pos_sale_drafts.sql` repeatedly until the notice says `drafts left 0`. It posts 4,000 per run.

**Verify:**
```sql
select count(*) from public.gl_periods;                                       -- 96
select code, is_active from public.gl_posting_templates;                      -- POS-SALE true
select status, count(*) from public.gl_journals where source_kind='pos_sale' group by 1;  -- posted 12540
```
**Rollback:** `update public.gl_posting_templates set is_active=false, change_reason='BK1 rollback: switched off by owner' where code='POS-SALE';` New sales then go back to drafts. Posted journals are reversed, never deleted.

## BK2 — 0383 — Product purchases reach the ledger (PURCHASE template)

**Why:** 120 purchase journals (60 goods receipts + 60 bills) were drafts because no purchase template existed. All 60 bills equal their receipts to the cent.

1. Run `supabase/migrations/0383_gl_purchase_template.sql`.
2. Run `docs/sql/bk2_post_existing_purchase_drafts.sql` once. It should say `purchase drafts left 0`.

**Verify:** `select status, count(*) from public.gl_journals where source_kind='purchase' group by 1;` should return posted 120, and account 20800 (in transit) should net to 0.
**Rollback:** `update public.gl_posting_templates set is_active=false, change_reason='BK2 rollback: switched off by owner' where code='PURCHASE';`

## BK3 — 0384 — Cash events reach the ledger (TILL-CLOSE, SEAL-BAG, DEPOSIT-CLEAR, SUPPLY-RUN)

**Why:** 140 reconciled drawers had 0 journals. The four cash services asked to auto-post with no template and were refused (bible A-03/C-01). From now on a refusal is saved as a draft instead of being dropped. Drawers more than $5.00 over or short wait as drafts (C-02, U-19).

1. Run `supabase/migrations/0384_gl_cash_templates.sql`.
2. Run `docs/sql/bk3_post_existing_drawer_closes.sql` once. A dry run on 2026-12-12 printed: posted 94, drafts 45, skipped 1 (a drawer counted below its float).

**Verify:**
```sql
select code, is_active, tol_abs_cents, max_autopost_cents from public.gl_posting_templates where source_kind='bank';  -- 4 rows, true
select status, count(*) from public.gl_journals where source_ref like 'till-close:%' group by 1;                  -- posted ~94, draft ~45
```
**Rollback:** `update public.gl_posting_templates set is_active=false, change_reason='BK3 rollback: switched off by owner' where code in ('TILL-CLOSE','SEAL-BAG','DEPOSIT-CLEAR','SUPPLY-RUN');` New cash events then save as drafts.

## BK5 — 0385 — Lock the factory reset (Greenway is live)

**Why:** owner, 2026-12-12: the reset must not be available to wipe live data by accident. The reset functions could be run by anon, authenticated and service_role. The app's reset page and action are also locked unless `FACTORY_RESET_UNLOCK=on` is set (it is not set anywhere), and the Settings link is hidden. New standing rule 19 in AGENTS.md.

1. Run `supabase/migrations/0385_lock_factory_reset.sql`. Nothing is deleted.

**Verify:**
```sql
select p.proname, has_function_privilege('authenticated', p.oid, 'execute') auth,
       has_function_privilege('service_role', p.oid, 'execute') svc, has_function_privilege('anon', p.oid, 'execute') anon
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('gl_factory_reset','reset_operational_data');   -- auth false, anon false (svc stays true: server-only key, required by the 0331 health sweep)
```
**Rollback (owner's written instruction only):** `grant execute on function public.gl_factory_reset(text, boolean) to authenticated;`

## ATM-AP — 0386 — ATM settled days post themselves (ATM-SETTLE template)

**Why:** owner, 2026-12-13: "I want to build a template like the ones we use for sales and cogs, so atm activity can be auto posted." Production had 87 PAI settled days and 0 ATM journals. Each settled day now posts on the ATM books as a `bank` entry against one owner-approved template: Dr 10300 / Cr 51000 for the surcharge, Dr 10300 / Cr 10300 for the cash dispensed. Zero tolerance against what PAI reported; ceiling $25,000 per day (largest day so far $8,090). Cash loads, sweeps and owner distributions are not covered and stay drafts for a person. Until this migration is applied, the ATM booking button and the daily job book nothing and say why.

1. Run `supabase/migrations/0386_gl_atm_settle_template.sql`. No table, function or grant changes.
2. Book the days already synced: open `/admin/atm?tab=transactions` and press **Book settled days now** (or wait for the 7 AM PT sync). Days since 2026-11-01 post; earlier days belong to Sage and are skipped.

**Verify:**
```sql
select t.code, e.code entity, t.source_kind, t.is_active, t.tol_abs_cents, t.max_autopost_cents
from public.gl_posting_templates t join public.gl_entities e on e.id = t.entity_id where t.code = 'ATM-SETTLE';  -- 1 row: atm, bank, true, 0, 2500000
select status, count(*) from public.gl_journals where source_ref like 'atm-settle:%' group by 1;                  -- posted = days since 2026-11-01
```
**Rollback:** `update public.gl_posting_templates set is_active=false, change_reason='ATM-AP rollback: switched off by owner' where code='ATM-SETTLE';` The button and the daily job then book nothing and say the template is off; already-posted days are reversed from the journal, never deleted.

## BA13 — 0390 — ESD and L&I rate notices

**Why:** the 2027 pay run refuses to run until the ESD and L&I rates from your own letters are on file. This table keeps them.

1. Run `supabase/migrations/0390_payroll_rate_notices.sql`.
2. Open Accounting → Payroll Rates and type in both letters.

**Verify:** `select count(*) from public.payroll_rate_notices;` answers a number (0 at first), not an error.

**Rollback:** none needed. The table only holds what you typed in; leave it in place. Without rows the pay run says which rates are missing.

## BA15 — 0391 — Discard a wrong draft

**Why:** a wrong draft could only be posted and then reversed. This adds one owner-only function that removes a draft and keeps a full copy, with your reason, in the audit trail. Posted entries are untouched.

1. Run `supabase/migrations/0391_discard_draft.sql`.

**Verify:** `select to_regprocedure('public.gl_discard_draft(uuid,text)') is not null as ready;` answers true.

**Rollback:** `supabase/rollbacks/0391_discard_draft.rollback.sql`

## BA15 — 0392 — Security lockdown

**Why:** old staff-wide permissions had come back on the live database, so a signed-in staff login could read employee bank, SSN and birth date columns directly. This closes them. It changes who may read and call things, not any business data.

1. Run `supabase/migrations/0392_security_lockdown.sql` (already run by the owner on 2026-12-24; running it again changes nothing).

**Verify:** the last thing it prints is a list of 14 rows; every one says `ok = true`.

**Rollback:** none. Undoing it would open employee data again.

## GAPS1 — 0393 — Receipts attached to entries

**Why:** keeps the receipt or bill with the entry it proves, in a private store only the server can open.

1. Run `supabase/migrations/0393_entry_attachments.sql`.
2. Open Accounting → Journal, press **Attach a receipt** on any entry, and add a photo.

**Verify:** `select to_regclass('public.gl_entry_attachments') is not null as table_ready, (select not public from storage.buckets where id = 'books-attachments') as private;` answers true, true.

**Rollback:** `supabase/rollbacks/0393_entry_attachments.rollback.sql` (turns it off; keeps every file).

## GWLOCKS — 0394 — Write locks

**Why:** 122 tables and eight file folders could be changed directly by any signed-in staff login, past every check and past the history; an admin login could make itself owner; a line could be moved out of a posted entry; and the ledger could be emptied. This closes them (GW-072, 073, 087, 088, 089, 123, 126). It changes who may write and read, not any data.

1. Run 0393 first, then `supabase/migrations/0394_write_locks.sql`.
2. Open the store site, a register, Inventory, Media (upload one picture) and Accounting → Opening Balances. Each should work as before.

**Verify:** the last thing it prints is a list of 11 rows; every one says `ok = true`.

**Rollback:** `supabase/rollbacks/0394_write_locks.rollback.sql` gives staff logins their direct writes back. Use it only if a screen stops saving, and report which one.

## GWREVERSE — 0395 — Correct an entry after reversing it

**Why:** a reversed entry kept its place for ever, so the corrected version was refused or answered "already recorded" (GW-109). It also makes a second press of Reverse return the first reversal, frees the bank line of a reversed entry, and lets the owner lock a month for good after its return is filed (GW-119).

1. Run 0394 first, then `supabase/migrations/0395_correct_after_reversal.sql`.

**Verify:** the last thing it prints is a list of 5 rows; every one says `ok = true`.

**Rollback:** `supabase/rollbacks/0395_correct_after_reversal.rollback.sql` puts the old functions back. Corrected entries already made stay as they are.

## GWPAIRS — 0396 — Transfers move as one, and the credit card can be reconciled

**Why:** one half of a transfer between companies could be approved, reversed or thrown away without the other (GW-114). Bank matching also had an old start date typed into it and refused the credit card (GW-113). A card payment can now be matched once on the bank statement and once on the card statement, and an entry that was reversed no longer upsets the reconciliation.

1. Run 0395 first, then `supabase/migrations/0396_pairs_and_card_matching.sql`.

**Verify:** the last thing it prints is a list of 5 rows; every one says `ok = true`.

**Rollback:** `supabase/rollbacks/0396_pairs_and_card_matching.rollback.sql` puts the changed lines back.

## GW-102 — 0397 — Bonuses and holiday pay

**Why:** a bonus or holiday pay had nowhere to go, so it would have been missing from taxes and the W-2. This table keeps each one.

1. Run `supabase/migrations/0397_pay_extra_lines.sql`.
2. Open Accounting → Pay Run, pick the pay period and use **Bonus or holiday pay**.

**Verify:** `select count(*) as lines, 'ready' as state from public.pay_extra_lines;` answers a number (0 at first), not an error.

**Rollback:** `supabase/rollbacks/0397_pay_extra_lines.rollback.sql` (only if no line was ever paid).

## GW-140 — 0398 — Raises with a start day

**Why:** a raise paid the whole pay period at the new rate and the old rate was lost. Now each day is paid at the rate it was worked at. This adds two functions. It changes no data.

1. Run `supabase/migrations/0398_dated_pay_rates.sql`.
2. Open Accounting → Payroll setup and use **Raises**.

**Verify:** the last result shows two rows, both `ok = true`.

**Run on 12/25/2026 with the owner's approval:** both rows said `ok = true`. All 10 pay records and every W-4 were the same before and after.

**Rollback:** `supabase/rollbacks/0398_dated_pay_rates.rollback.sql`. Rates already saved stay on file.

## TAX-1 — 0399 — Past tax records

**Why:** your old returns had no private place, and nothing to compare the new books with. This makes the private vault and two tables. It changes no data.

1. Run `supabase/migrations/0399_tax_records.sql`.
2. Open Accounting → Past Tax Records.

**Verify:** the last result shows three rows, all `ok = true`.

**Run on 12/25/2026 with the owner's approval:** all three rows said `ok = true`. The bucket is private and both tables are closed to everybody but the server.

**Rollback:** `supabase/rollbacks/0399_tax_records.rollback.sql` turns the screen off. The files and figures stay.

## GW-154 — 0400 — Tip switch

**Why:** you asked for a switch that puts cash tips through payroll taxes, off for now. This makes the place it is saved and three columns on each pay line. It turns nothing on and changes no paycheck.

1. Run `supabase/migrations/0400_tip_switch.sql`.

**Verify:** the last result shows three rows, all `ok = true`.

**Run on 12/25/2026 with the owner's approval:** all three rows said `ok = true`. The switch is off.

**Rollback:** `supabase/rollbacks/0400_tip_switch.rollback.sql` turns the switch off and locks it. The history stays.

## GW-155 — 0401 — Lunch choices

**Run on 12/25/2026: 3 of 3 checks ok.**

**Why:** you asked for a switch for staff who want to work through lunch. This makes the place it is saved. It turns nothing on.

1. Run `supabase/migrations/0401_lunch_choices.sql`.

**Verify:** the last result shows three rows, all `ok = true`.

**Rollback:** `supabase/rollbacks/0401_lunch_choices.rollback.sql` turns the switch off and locks it. The history stays.

## GW-116 — 0402 — When each job last ran

**Run on 12/25/2026: 2 of 2 checks ok.**

**Why:** 24 jobs run by themselves and nobody was told when one stopped. This makes the place each one writes its last run. The morning health email names any that are late.

1. Run `supabase/migrations/0402_job_last_runs.sql`.

**Verify:** the last result shows two rows, both `ok = true`.

**Rollback:** `supabase/rollbacks/0402_job_last_runs.rollback.sql` removes the table. It holds only run times.

## GW-134 — 0403 — The year-end step

**Run on 12/25/2026: 4 of 4 checks ok. 17,639 entries before and after.**

**Why:** November and December are practice. On or after January 1 you press one button on Books, Conversion. It copies every practice entry to an archive, clears them, and sets the opening date to 12/31/2026. This file only makes the button. Running it clears nothing, and the database refuses the button before 1/1/2027.

1. Run `supabase/migrations/0403_year_end_step.sql`.

**Verify:** the last result shows four rows, all `ok = true`.

**Rollback:** `supabase/rollbacks/0403_year_end_step.rollback.sql` removes the button. The archive stays.

## I-02 — 0404 — Your Sage reports as rows

**Why:** the reports you uploaded from Sage are files. This gives every line of them a row, so opening balances and vendor bills can be checked against Sage. Running it loads nothing. Only the owner can read the rows. Social Security numbers are refused.

1. Run `supabase/migrations/0404_sage_records.sql`.
   **Run live 12/25/2026 (Pacific).** 4 of 4 checks ok, 20 uploads before and after.
2. Go to Books, Sage Bridge, tab 2, and press "Load every line into the database".

**Verify:** the last result shows four rows, all `ok = true`. After step 2 each report says "In the database".

**Rollback:** `supabase/rollbacks/0404_sage_records.rollback.sql` removes the rows. The files stay.

## GW-039 — 0405 — Reconcile statements month after month

**Why:** the bank reconciliation counted only one month at a time, so an uncashed check from November broke December. Now it counts everything up to the statement date. ATM days and cash deposits can be matched line by line. Signing off checks the numbers again first.

1. Run `supabase/migrations/0405_reconcile_by_month_end.sql`.
   **Run live 12/25/2026 (Pacific).** 4 of 4 checks ok; 17,659 entries, 0 matches and 0 reconciliations before and after.

**Verify:** the last result shows four rows, all `ok = true`.

**Rollback:** `supabase/rollbacks/0405_reconcile_by_month_end.rollback.sql` puts the old functions back. No match or reconciliation is removed.

## GW-053 — 0406 — Pay a vendor with the shop card

**Why:** accessories are often bought on the shop card. A payment had no way to say so, and "other" came out of the bank account. Now "Shop card" goes to credit cards payable.

1. Run `supabase/migrations/0406_shop_card_payments.sql`.

**Verify:** the last result shows two rows, both `ok = true`.

**Run live 12/26/2026 (Pacific).** 2 of 2 checks ok; 0 vendor payments before and after.

**Rollback:** `supabase/rollbacks/0406_shop_card_payments.rollback.sql` takes it off the list. It refuses if a card payment is already recorded.

## GW-105 — 0407 — Did you get your 30-minute meal?

**Why:** almost nobody clocks a lunch, and there was no record of whether they got one. Now a clock-out after more than 5 hours with no lunch asks, and keeps the answer on the punch.

1. Run `supabase/migrations/0407_meal_answers.sql`.

**Verify:** the last result shows two rows, both `ok = true`.

**Run live 12/26/2026 (Pacific).** 2 of 2 checks ok; 269 punches before and after, none changed.

**Rollback:** `supabase/rollbacks/0407_meal_answers.rollback.sql` removes the answers. Export them first.

## GW-152 — 0408 — The two Form 940 facts you look up

**Why:** the yearly unemployment return could never be finished, because no screen saved its missing facts. The books now fill in all but two, and this table keeps those two.

1. Run `supabase/migrations/0408_form_940_facts.sql`.

**Verify:** the last result shows two rows, both `ok = true`.

**Run live 12/26/2026 (Pacific).** 2 of 2 checks ok; 399 tables before, 400 after.

**Rollback:** `supabase/rollbacks/0408_form_940_facts.rollback.sql` removes the table. Export it first.

## GW-101 — 0409 — Are the officers covered by state unemployment

**Why:** Washington leaves corporate officers out of state unemployment unless the company asked ESD to cover them all (RCW 50.04.165, 50.24.160). The books always charged the tax. This keeps ESD's answer and marks each paycheck that was left out. Until an answer is saved, nothing changes.

1. Run `supabase/migrations/0409_officer_coverage.sql`.

**Verify:** the last result shows three rows, all `ok = true`.

**Rollback:** `supabase/rollbacks/0409_officer_coverage.rollback.sql`.
