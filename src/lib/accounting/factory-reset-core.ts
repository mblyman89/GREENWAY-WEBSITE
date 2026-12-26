/**
 * src/lib/accounting/factory-reset-core.ts
 *
 * THE FACTORY RESET — the decision of what dies and what lives when the owner
 * wipes his rehearsal and opens for real business.
 *
 * ── WHY THIS FILE EXISTS ────────────────────────────────────────────────────
 * The owner asked, in his own words:
 *
 *   "Can I test everything and every feature and then completely wipe away all
 *    testing to give me a clean slate to start business on November 1st? I
 *    don't want to have a bunch of stuff stuck on the books from all of my
 *    testing. Is there a factory reset option we can use before we go live so
 *    I can have a clean completely empty database to work with?"
 *
 * A reset already existed when he asked: `reset_operational_data()`, migration
 * 0069, guarded in 0097, extended in 0140. So the tempting answer was "yes,
 * it's already built." That answer was WRONG, and the way it was proved wrong
 * matters more than the fix:
 *
 *   • Migrations on disk run 0001..0208. The reset was last extended at 0140.
 *     It was SIXTY-EIGHT migrations stale.
 *   • The migrations create 250 real tables. The reset deleted from 66.
 *   • Among the 184 it never touched was the ENTIRE GENERAL LEDGER —
 *     gl_journals, gl_journal_lines, gl_periods, gl_audit_events,
 *     gl_opening_balances, gl_bank_matches, gl_bank_reconciliations — because
 *     the ledger was born at migration 0172, THIRTY-TWO migrations after the
 *     reset was last taught anything.
 *
 * So on the morning he asked, pressing "Reset operational data" would have
 * deleted his test sales and left every test JOURNAL ENTRY on the books. The
 * trial balance would still have shown rehearsal numbers on November 1st.
 * That is precisely the "stuff stuck on the books" he said he did not want.
 * Recorded as D-62.
 *
 * ── THE REAL LESSON: A HAND-TYPED LIST ROTS ─────────────────────────────────
 * 0140's own header says it exists because "0069 was written before many newer
 * operational tables existed." It fixed the symptom by typing more table names.
 * Then 68 more migrations landed and it rotted again — the same way, for the
 * same reason. Typing a longer list is not a fix; it is the bug on a delay.
 *
 * This module is therefore NOT another list of tables to delete. It is a
 * TOTAL FUNCTION over the schema: every table that exists must be explicitly
 * classified, and a table nobody has classified makes the reset REFUSE.
 * Standing rule 48 — a check that cannot classify must FAIL, not skip. The
 * companion test reads the real migrations off disk and asserts the
 * classification is total. The day someone adds migration 0209 with a new
 * table and does not decide its fate, that test goes red. The staleness that
 * caused D-62 becomes a build failure instead of a silent wrong number.
 *
 * ── WHAT "COMPLETELY EMPTY" HONESTLY MEANS ──────────────────────────────────
 * He asked for "a clean completely empty database." Taken literally that would
 * include the chart of accounts, the tax rates, the four entities, the
 * shareholder register and the cannabis knowledge base — and then the app would
 * not function and he would have to rebuild all of it by hand before he could
 * ring a single sale. That is not what he wants; it is what he would get from
 * a literal reading. So this module draws the line where a bookkeeper would:
 *
 *   WIPE  — everything that RECORDS AN EVENT: sales, journals, inventory,
 *           punches, payroll runs, bank rows, ATM rows, manifests, audits.
 *           After the wipe the trial balance is empty and every report reads
 *           zero. THIS is the "clean slate."
 *   KEEP  — everything that DESCRIBES THE BUSINESS rather than recording an
 *           event: the chart of accounts, entities, shareholders, tax rates,
 *           settings, licences, the knowledge base, his curated catalogue,
 *           vendors, brands, employees, registers, and his own login. Wiping
 *           these would not give him a clean slate; it would give him a broken
 *           app and days of retyping.
 *
 * Both lists are stated to him in plain English so he can overrule either one.
 * He has executive authority (rule 28); what he does not have, until someone
 * writes it down, is a way to SEE what the button will do.
 *
 * ── THE ENV VAR CONSTRAINT ──────────────────────────────────────────────────
 *   "vercel hides keys by default, and I have like 56 keys, and I don't want to
 *    go track them all down right now."
 *
 * That rules out the obvious alternative — a brand new Supabase project — since
 * a new project means new URL, new anon key, new service-role key, and hunting
 * through 56 hidden Vercel variables to find which ones to change. Everything
 * here runs INSIDE THE EXISTING PROJECT against the existing keys. No new env
 * var is introduced by this slice. That is a design constraint set by the
 * owner's circumstances, not a technical preference.
 *
 * ── WHY THE LEDGER NEEDS A DELIBERATE DOOR ──────────────────────────────────
 * Posted journals cannot simply be deleted. Measured, not assumed:
 *   0172_gl_foundation.sql:529  GL_IMMUTABLE — a posted journal cannot be deleted
 *   0172_gl_foundation.sql:569  GL_IMMUTABLE — its lines cannot be removed
 *   0172_gl_foundation.sql:585  GL_IMMUTABLE — gl_audit_events is append-only
 * Those guards are correct and stay. A factory reset is not an exception to
 * immutability during trading; it is the act of declaring that the trading
 * never happened because it was a rehearsal. So it gets its own owner-only,
 * audited, explicitly-acknowledged door (migration 0209) rather than a
 * weakening of the guards. Immutability protects real books; the reset exists
 * only to discard fake ones.
 *
 * Pure module: no imports, no I/O, no clock, no randomness.
 */

// ───────────────────────────────────────────────────────────────────────────────
// §1  WHAT A CLASSIFICATION IS
// ───────────────────────────────────────────────────────────────────────────────

/**
 * WIPE — the table records events that happened during the rehearsal. Emptying
 *        it is the point of the reset.
 * KEEP — the table describes the business or its configuration. Emptying it
 *        would break the app or destroy owner-authored work, and would not make
 *        the books any cleaner.
 */
export type ResetDisposition = "WIPE" | "KEEP";

export type TableRule = {
  /** Table name in the `public` schema, exactly as the migration created it. */
  readonly table: string;
  readonly disposition: ResetDisposition;
  /**
   * WHY, in one sentence, in language the owner can check. Not decoration:
   * the reset screen shows these, and a rule whose reason does not mention
   * what the table holds is a rule nobody can audit.
   */
  readonly because: string;
};

export const RESET_REFUSAL_CODES = [
  /** A table exists in the schema that no rule classifies (rule 48). */
  "UNCLASSIFIED_TABLE",
  /** A rule names a table that does not exist — the rule set has rotted. */
  "RULE_FOR_MISSING_TABLE",
  /** Two rules claim the same table. */
  "DUPLICATE_RULE",
  /** The owner did not acknowledge the record-retention rule. */
  "RETENTION_NOT_ACKNOWLEDGED",
  /** Real trade exists; this is not a rehearsal any more. */
  "REAL_TRADE_PRESENT",
  /** Nothing would be deleted. */
  "NOTHING_TO_WIPE",
] as const;

export type ResetRefusalCode = (typeof RESET_REFUSAL_CODES)[number];

// ───────────────────────────────────────────────────────────────────────────────
// §2  PREFIX FAMILIES
//
// Some subsystems arrive as a block of a dozen tables (crypto, plaid, discovery,
// gl). Naming each one individually is how 0140 rotted: the next table in the
// family gets forgotten. A family rule covers the whole prefix, so a new
// gl_* table is classified the moment it is created. Specific rules still win
// over family rules, because within a family the answers differ — gl_journals
// is a record of events, gl_accounts is the chart itself.
// ───────────────────────────────────────────────────────────────────────────────

export type FamilyRule = {
  readonly prefix: string;
  readonly disposition: ResetDisposition;
  readonly because: string;
};

export const FAMILY_RULES: readonly FamilyRule[] = [
  {
    prefix: "gl_",
    disposition: "WIPE",
    because:
      "General ledger activity: journals, lines, periods, reconciliations and the audit trail of postings. This is the 'stuff stuck on the books' the reset exists to remove.",
  },
  {
    prefix: "atm_",
    disposition: "WIPE",
    because:
      "ATM settlements, cash loads, terminal status and surcharge transactions pulled while testing the ATM feed.",
  },
  {
    prefix: "plaid_",
    disposition: "WIPE",
    because:
      "Bank and card rows, holdings, mortgages and webhook events pulled from Plaid during testing.",
  },
  {
    prefix: "crypto_",
    disposition: "WIPE",
    because:
      "Wallet balances, transactions, price snapshots and classification results fetched while testing the crypto side.",
  },
  {
    prefix: "discovery_",
    disposition: "WIPE",
    because:
      "Market-research scrapes and competitor rollups; they are re-fetched from public sources on demand and are not your records.",
  },
  {
    prefix: "kb_",
    disposition: "KEEP",
    because:
      "The cannabis knowledge base — strains, terpenes, effects, formats, store voice. Hand-validated reference material that took real work and describes product, not events.",
  },
  {
    prefix: "regulatory_",
    disposition: "KEEP",
    because:
      "The regulatory watch list and its analyses — rule citations and roadmap items, which are reference material, not test activity.",
  },
];

// ───────────────────────────────────────────────────────────────────────────────
// §3  THE RULES, TABLE BY TABLE
//
// Ordered the way a bookkeeper would read them, not alphabetically, so the
// reasoning is reviewable. Every table returned by the schema must land here or
// in a family above, or the reset refuses.
// ───────────────────────────────────────────────────────────────────────────────

export const TABLE_RULES: readonly TableRule[] = [
  // ── THE LEDGER'S STRUCTURE, carved out of the gl_ family ──────────────────
  //
  // The gl_ family rule says WIPE, and for journals and periods that is right.
  // But a dozen gl_ tables are the ledger's SKELETON, not its activity, and the
  // family default swept them all up on the first real run of this module. Each
  // one below was opened and read before being carved out. Wiping any of them
  // would leave the owner with an app that cannot post an entry at all — the
  // opposite of a usable clean slate.
  {
    table: "gl_accounts",
    disposition: "KEEP",
    because:
      "The chart of accounts itself — all 300-odd account codes seeded by migration 0173. This is the skeleton every journal entry hangs on; empty it and nothing can be posted.",
  },
  {
    table: "gl_entities",
    disposition: "KEEP",
    because:
      "The four entities the books are kept for. Wiping them would orphan the entire chart of accounts and the shareholder register.",
  },
  {
    table: "gl_shareholders",
    disposition: "KEEP",
    because:
      "The shareholder register and each holder's percentage. This is the record corrected in books-50 after a three-holder version was found wrong; it is ownership, not activity.",
  },
  {
    table: "gl_journal_sequences",
    disposition: "KEEP",
    because:
      "The next journal number per entity. Resetting it to 1 is harmless only if every journal is also gone — which the reset does ensure — but keeping the counter means a real entry can never reuse a number a test entry already printed on a report you saved.",
  },
  {
    table: "gl_account_rules",
    disposition: "KEEP",
    because:
      "The rules that map a description or vendor onto an account code — owner-authored automation that must keep working after the wipe.",
  },
  {
    table: "gl_account_migration_map",
    disposition: "KEEP",
    because:
      "How each old Sage account code maps to the new chart. Needed for the parallel run with Sage that continues to year end.",
  },
  {
    table: "gl_posting_templates",
    disposition: "KEEP",
    because:
      "The reusable posting recipes the app uses to build journal entries — configuration, not entries.",
  },
  {
    table: "gl_approval_policy",
    disposition: "KEEP",
    because:
      "The dollar threshold above which an entry is flagged as large, and the sole-owner-operator decision that lets Michael approve his own (migration 0211) — internal control settings, not entries. A reset must not quietly re-impose a second approver who does not exist.",
  },
  {
    table: "gl_allocation_configs",
    disposition: "KEEP",
    because:
      "How shared costs are split between the entities — a standing policy decision.",
  },
  {
    table: "gl_payroll_labor_roles",
    disposition: "KEEP",
    because:
      "Which job roles count as direct labour for 280E cost of goods — a classification policy that took real research.",
  },
  {
    table: "gl_conversion_config",
    disposition: "KEEP",
    because:
      "Your cut-over date, opening balance date and the Sage parallel-run window. This single row defines when the real books begin and must survive the wipe that precedes them.",
  },
  {
    table: "gl_vendor_purchase_kinds",
    disposition: "KEEP",
    because:
      "The catalogue of what a vendor line can be — product, freight, packaging, rent — and which account each hits. Reference data seeded by migration 0187.",
  },
  {
    table: "gl_vendor_profiles",
    disposition: "KEEP",
    because:
      "Per-vendor defaults, such as whether a vendor is a licensed producer whose goods are product for resale. Owner-curated.",
  },
  // ...and these gl_ tables genuinely ARE activity, named explicitly so the
  // reasoning is on the record rather than resting on a prefix.
  {
    table: "gl_journals",
    disposition: "WIPE",
    because:
      "Every journal entry on the books. This is the table that made you ask the question — after this, the trial balance is blank.",
  },
  {
    table: "gl_journal_lines",
    disposition: "WIPE",
    because: "The debit and credit lines of those entries.",
  },
  {
    table: "gl_periods",
    disposition: "WIPE",
    because:
      "The accounting periods opened and closed during testing, including any you closed to practise a month end.",
  },
  {
    table: "gl_audit_events",
    disposition: "WIPE",
    because:
      "The ledger's own append-only trail of postings, approvals and reversals from testing. It is normally impossible to delete; the factory reset is the only door.",
  },
  {
    table: "gl_opening_balances",
    disposition: "WIPE",
    because:
      "Practice opening balances. The real one is built from the October 31st count, so a rehearsal version left behind would double your starting inventory.",
  },
  {
    table: "gl_override_log",
    disposition: "WIPE",
    because: "The log of times you overrode a refusal while testing.",
  },
  {
    table: "gl_template_changes",
    disposition: "WIPE",
    because: "The history of edits to posting templates during testing.",
  },
  {
    table: "gl_bank_reconciliations",
    disposition: "WIPE",
    because: "Practice bank reconciliations.",
  },
  {
    table: "gl_bank_matches",
    disposition: "WIPE",
    because: "Which test bank row was matched to which test journal entry.",
  },
  {
    table: "gl_classification_suggestions",
    disposition: "WIPE",
    because: "Suggested account codes generated for test bank transactions.",
  },
  {
    table: "gl_account_proposals",
    disposition: "WIPE",
    because:
      "Requests to add a new account code, raised while testing. Any you approved are already in the chart of accounts, which is kept.",
  },
  {
    table: "gl_payroll_allocations",
    disposition: "WIPE",
    because:
      "How each test payroll run was split across entities and cost classes.",
  },

  // ── Other family carve-outs ───────────────────────────────────────────────
  {
    table: "discovery_settings",
    disposition: "KEEP",
    because:
      "The on/off switch and default market for market research — a single settings row, not a scrape.",
  },
  {
    table: "discovery_sources",
    disposition: "KEEP",
    because:
      "Which data sources you have approved, including whether each is cleared for commercial use. That clearance is a legal judgement you made and must not be lost.",
  },
  {
    table: "crypto_wallets",
    disposition: "KEEP",
    because:
      "The wallet addresses you are tracking. Real addresses you own; re-entering them by hand invites a typo that would point at a stranger's wallet.",
  },
  {
    table: "crypto_assets",
    disposition: "KEEP",
    because:
      "The catalogue of coins and tokens with their chains and decimals — reference data.",
  },
  {
    table: "crypto_classification_rules",
    disposition: "KEEP",
    because:
      "Your rules for how a crypto transaction is taxed, such as treating an FTSO reward as income. Tax positions you decided.",
  },
  {
    table: "crypto_asset_migrations",
    disposition: "KEEP",
    because:
      "Token migration ratios, such as one coin redenominating into another. Historical facts about the assets, not your activity.",
  },
  {
    table: "crypto_owner_wallet_confirmations",
    disposition: "KEEP",
    because:
      "Your confirmations that a discovered address is or is not yours. Each one is a judgement you made about an address, and losing them would re-ask every question.",
  },

  // ── Sales and the register ────────────────────────────────────────────────
  { table: "orders", disposition: "WIPE", because: "Every test sale you rang." },
  { table: "order_lines", disposition: "WIPE", because: "The line items on those test sales." },
  { table: "order_events", disposition: "WIPE", because: "The lifecycle history of test sales." },
  { table: "order_name_pool", disposition: "KEEP", because: "The pool of friendly order names — configuration the app draws from, not a record of a sale." },
  { table: "pos_sale_events", disposition: "WIPE", because: "Register-level events recorded by the point of sale during testing." },
  { table: "customer_returns", disposition: "WIPE", because: "Test customer returns rung during the rehearsal." },
  { table: "medical_exempt_sales", disposition: "WIPE", because: "Test medical tax-exempt sales." },
  { table: "sales_limit_events", disposition: "WIPE", because: "Daily purchase-limit checks recorded against test customers." },
  { table: "special_discount_uses", disposition: "WIPE", because: "Test uses of employee and special discounts." },
  { table: "receipt_print_jobs", disposition: "WIPE", because: "Test receipts queued to the printer." },
  { table: "label_templates", disposition: "KEEP", because: "The store's saved Label Studio designs (D177, 0342): printer, label size, barcode and the lines on the label. Owner configuration, like your categories; the reset function's WIPE list (0240) is pinned and is not reopened." },
  { table: "label_print_log", disposition: "KEEP", because: "The Label Studio print history (D177, 0342): who printed which barcode labels for which items. An append-only operations log the server cannot change or delete; the reset function's WIPE list (0240) is pinned and is not reopened." },
  { table: "till_verifications", disposition: "WIPE", because: "Till verification counts recorded while testing the register." },
  { table: "drawer_sessions", disposition: "WIPE", because: "Test drawer open/close sessions." },
  { table: "drawer_counts", disposition: "WIPE", because: "Drawer counts recorded while testing the register." },
  { table: "drawer_drops", disposition: "WIPE", because: "Test cash drops to the safe and to the ATM (D198, 0346)." },
  { table: "atm_drop_reviews", disposition: "KEEP", because: "The owner's sign-offs on the ATM drop match (D198, 0346): who accepted or explained which till-to-ATM drop and why. An append-only review log the server cannot change or delete, with no foreign key into a wiped table; the reset function's WIPE list (0240) is pinned and is not reopened." },
  { table: "deposit_bags", disposition: "WIPE", because: "Test deposit bags. The physical bags are reusable; the records of what was sealed in them during testing are not." },
  { table: "deposit_bag_sessions", disposition: "WIPE", because: "Test links from a bag to the drawer sessions it carried." },
  { table: "safe_counts", disposition: "WIPE", because: "Safe counts recorded while testing cash handling." },
  { table: "safe_swaps", disposition: "WIPE", because: "Test till/safe swaps." },
  { table: "employee_product_loans", disposition: "KEEP", because: "Employee pay-later product loans (who owes what, and the signed payroll-deduction acknowledgement) — a wage-deduction record kept like payroll." },
  // Fix Phase 1.6c (G-25): the recall log (0311). KEEP like the audit log:
  // WAC 314-55-225(3)(f) tracking and the LCB contact are compliance
  // records. recall_event_lots.lot_id carries no FK to inventory_lots
  // (WIPE), so no kept row points at a wiped one.
  { table: "recall_events", disposition: "KEEP", because: "The recall and market-withdrawal log (notice, LCB notification, close-out) \u2014 a compliance record kept like the audit log." },
  { table: "recall_event_lots", disposition: "KEEP", because: "Which lots each recall event covered. Kept with the recall log; the lot id is a plain id (no link), so after a wipe it simply shows as an id." },
  { table: "recall_event_weekly", disposition: "KEEP", because: "The weekly recall tracking rows reported to the LCB \u2014 kept with the recall log." },
  { table: "gl_year_end_runs", disposition: "KEEP", because: "The one time the practice books were cleared, by whom, and what was in them (GW-134)." },
  { table: "gl_practice_archive", disposition: "KEEP", because: "The full copy of the November and December 2026 practice entries (GW-134). It exists so nothing is ever lost." },
  { table: "job_last_runs", disposition: "KEEP", because: "When each scheduled job last ran (GW-116). It is about the server, not about the store's data." },
  { table: "lunch_choices", disposition: "KEEP", because: "Who asked to work through lunch, and when (GW-155). A signed labor-law record, not test activity." },
  { table: "payroll_tip_switch", disposition: "KEEP", because: "When you turned tip taxes on or off, and why (GW-154). A payroll decision record, like the rate notices." },
  { table: "payroll_officer_coverage", disposition: "KEEP", because: "What ESD said about covering the officers, and from which payday (GW-101). A payroll decision record." },
  { table: "tax_record_files", disposition: "KEEP", because: "Your past tax returns (TAX-1), kept with the files in the private bucket. They are the real filed record, not test activity." },
  { table: "tax_record_figures", disposition: "KEEP", because: "The figures you typed from your past tax returns, used to judge the new books." },
  { table: "gl_entry_attachments", disposition: "KEEP", because: "Receipts and bills attached to ledger entries (GAPS-1 C) \u2014 tax records, kept with the files in the private bucket. The entry id is a plain id (no link), so after a wipe it simply shows as an id." },
  { table: "destruction_evidence", disposition: "KEEP", because: "Photos and videos of destructions (Fix Phase 1.7a, G-43) \u2014 part of the five-year destruction record (WAC 314-55-097); append-only, and the files stay in the private bucket." },
  // Fix Phase 2.7b (G-02, owner D3): the little safe exchange log (0317).
  // KEEP like pos_cart_adjustments: an append-only cash-custody record
  // (who moved which bills between the master till and the little safe).
  // Its only link is recorded_by -> employees (KEEP), so no kept row points
  // at a wiped one. safe_swaps stays WIPE; its new bill columns change nothing.
  // Fix Phase 2.7c (G-11, owner D17): supply runs (0318). KEEP like
  // little_safe_exchanges: a cash-custody record (who took how much from the
  // master till, who approved, what came back). Links only to employees
  // (KEEP); the journal ids are plain uuids with no FK to gl_journals (WIPE).
  // Fix Phase 4.4b (G-38, owner D57): the daily checklists (0327). KEEP: a
  // five-year store record (WAC 314-55-087), no delete. Links only to
  // staff_profiles (KEEP) and to each other.
  { table: "checklist_tasks", disposition: "KEEP", because: "The daily / weekly / monthly checklist tasks (Fix Phase 4.4b, G-38) \u2014 the owner's task catalog. Configuration you wrote; retired, never deleted." },
  { table: "checklist_runs", disposition: "KEEP", because: "Each checklist sheet and its manager sign-off (Fix Phase 4.4b, G-38) \u2014 kept five years (WAC 314-55-087); it cannot be deleted." },
  { table: "checklist_ticks", disposition: "KEEP", because: "Each initialled checklist task \u2014 who, initials, time (Fix Phase 4.4b, G-38). Kept with its sheet five years; append-only." },
  { table: "platform_health_runs", disposition: "KEEP", because: "The daily database health check log (G-71a): when the server could or could not reach the database and why. An operations record, not test data; append-only, the server cannot change or delete it." },
  { table: "platform_error_events", disposition: "KEEP", because: "The error log (G-71d): when pages crashed or the database refused the server, and where. An operations record, not test data; append-only, the server cannot change or delete it." },
  { table: "supply_runs", disposition: "KEEP", because: "The supply-run log (Fix Phase 2.7c, G-11) \u2014 cash taken from the master till for supplies, who took it, who approved it, and the receipt and change that came back. A cash-custody record kept like the little safe log; it cannot be deleted." },
  { table: "little_safe_exchanges", disposition: "KEEP", because: "The little safe exchange log (Fix Phase 2.7b, G-02) \u2014 which bills moved between the master till and the little safe, who did it and when. An append-only cash-custody record kept like the audit log." },
  { table: "pos_cart_adjustments", disposition: "KEEP", because: "The register minus / remove / cancel trail (who reduced which cart, when) — an anti-abuse audit record kept like the audit log." },
  { table: "registers", disposition: "KEEP", because: "Your physical registers. Hardware you own; deleting them would stop the POS from opening." },
  { table: "pos_devices", disposition: "KEEP", because: "The tablets and terminals you have paired." },
  { table: "receipt_printer_settings", disposition: "KEEP", because: "Printer configuration." },

  // ── Order announcer (SLICE 27) ────────────────────────────────────────────
  // Same reasoning as pos_devices and receipt_printer_settings directly above:
  // a Raspberry Pi bolted to the wall in the storage room is HARDWARE YOU OWN,
  // not an event that happened during the rehearsal. Wiping the device rows
  // would silently unpair every speaker in the building, and the failure would
  // present on go-live morning as "the announcer just stopped working" with no
  // obvious cause — you would have to physically re-run the installer on each
  // Pi. That is the D-62 mistake in the other direction.
  { table: "announcer_devices", disposition: "KEEP", because: "The speakers you have paired — office, sales floor, storage. Physical hardware you own. Wiping this unpairs every Pi in the building and you would have to re-run the installer on each one." },
  { table: "announcer_settings", disposition: "KEEP", because: "Announcer configuration: quiet hours, default sound, default volume, and the master on/off switch. Settings you chose, not activity." },
  { table: "announcer_sounds", disposition: "KEEP", because: "The catalogue of audio files you uploaded. The bytes stay in the storage bucket either way, so wiping this would orphan them and lose your labels for nothing." },
  // The other two DO record events, and both are worthless the moment the
  // rehearsal ends.
  { table: "announcer_queue", disposition: "WIPE", because: "Every announcement queued during testing. Nothing here outlives fifteen minutes anyway — keeping it would only leave a test log on your first real day." },
  { table: "announcer_pairings", disposition: "WIPE", because: "Setup codes issued while pairing test speakers. They expire in an hour and are single-use; there is nothing to preserve." },

  // ── Inventory ─────────────────────────────────────────────────────────────
  { table: "inventory_lots", disposition: "WIPE", because: "Every test lot, with its cost and quantity. After the wipe your inventory is empty and ready for the real October 31st count." },
  { table: "inventory_adjustments", disposition: "WIPE", because: "Test shrink, waste and correction entries." },
  { table: "lab_results", disposition: "WIPE", because: "Lab COAs attached to test lots." },
  { table: "inbound_manifests", disposition: "WIPE", because: "Test deliveries from vendors." },
  { table: "manifest_events", disposition: "WIPE", because: "The lifecycle of those test deliveries." },
  { table: "manifest_documents", disposition: "WIPE", because: "Scanned manifests and invoices archived against test deliveries." },
  { table: "vendor_manifest_payments", disposition: "WIPE", because: "Test payments recorded against test deliveries." },
  { table: "cycle_counts", disposition: "WIPE", because: "Practice cycle counts of inventory on the shelf." },
  { table: "cycle_count_lines", disposition: "WIPE", because: "The lines of those test counts." },
  { table: "destruction_events", disposition: "WIPE", because: "Test destruction records." },
  { table: "vendor_returns", disposition: "WIPE", because: "Test returns to vendors." },
  { table: "trade_sample_events", disposition: "WIPE", because: "Test trade-sample movements." },
  { table: "sample_json_imports", disposition: "WIPE", because: "Sample files uploaded while testing the importer." },
  { table: "inventory_audit_sessions", disposition: "WIPE", because: "Practice inventory audits. The real one is October 31st and must start from nothing." },
  { table: "inventory_audit_lines", disposition: "WIPE", because: "The counted lines of practice audits." },
  { table: "inventory_audit_postings", disposition: "WIPE", because: "Journal entries produced by practice audits." },
  { table: "inventory_audit_history", disposition: "WIPE", because: "The history of practice audits." },
  { table: "noncannabis_adjustments", disposition: "WIPE", because: "Test adjustments to non-cannabis stock." },
  { table: "inventory_types", disposition: "KEEP", because: "Your category definitions — configuration that the chart of accounts is built on." },
  { table: "inventory_expiry_rules", disposition: "KEEP", because: "Your expiration rules per category / type — configuration, not history. Lots they dated are wiped with the lots." },
  { table: "testing_labs", disposition: "KEEP", because: "The Washington testing-lab list (from the WSLCB lab lists) plus any lab you added, and the hosts their certificates may be read from — reference data." },
  { table: "website_category_types", disposition: "KEEP", because: "How categories appear on the website." },

  // ── Purchasing and vendor bills ───────────────────────────────────────────
  { table: "purchase_orders", disposition: "WIPE", because: "Test purchase orders." },
  { table: "purchase_order_lines", disposition: "WIPE", because: "The lines on those test orders." },
  { table: "noncannabis_invoices", disposition: "WIPE", because: "Test vendor bills for non-cannabis goods." },
  { table: "noncannabis_invoice_lines", disposition: "WIPE", because: "The lines on those test bills." },
  { table: "reorder_settings", disposition: "KEEP", because: "Your reorder thresholds — settings, not events." },
  { table: "vendors", disposition: "KEEP", because: "Your vendor list. Real suppliers you will buy from on November 1st." },
  { table: "vendor_aliases", disposition: "KEEP", because: "The alternate spellings that let imports match your vendors." },
  { table: "vendor_bank_details", disposition: "KEEP", because: "Vendor banking for ACH — real payment instructions." },
  // R39 (0258). Signed ACH authorizations are evidence Nacha and WAC 314-55-087
  // require you to keep; the database refuses to delete them inside the
  // retention window, so a reset that tried would fail part-way.
  { table: "ach_authorizations", disposition: "KEEP", because: "Signed ACH authorizations. Nacha and WAC 314-55-087 require keeping them for years after they end." },
  { table: "ach_authorization_accounts", disposition: "KEEP", because: "The bank accounts each signed authorization pays into (encrypted)." },
  { table: "ach_authorization_documents", disposition: "KEEP", because: "Signed ACH forms, voided checks and e-sign certificates, pinned by hash." },
  { table: "ach_authorization_events", disposition: "KEEP", because: "The append-only audit trail of every ACH authorization change." },
  { table: "ach_verifications", disposition: "KEEP", because: "Prenote and test-credit results that prove each account was verified." },
  { table: "ach_return_notices", disposition: "KEEP", because: "Returns and change notices from Timberland, part of the payment record." },
  // R41 S0 (0271). Owner-approval records: who asked for which ACH change,
  // what the owner decided, and the stop actions he checked off. The database
  // refuses to delete them (ACH_REQUEST_KEEP, ACH_REVIEW_KEEP and the
  // append-only event trigger), so a reset that tried would fail part-way.
  { table: "ach_change_requests", disposition: "KEEP", because: "Stephen's ACH change requests and Michael's decisions: the dual-control record." },
  { table: "ach_change_request_events", disposition: "KEEP", because: "The append-only trail of every ACH request step (asked, approved, rejected, withdrawn, done)." },
  { table: "ach_owner_reviews", disposition: "KEEP", because: "Stephen's urgent stop actions and when Michael checked each one off." },
  { table: "ach_files", disposition: "KEEP", because: "Every ACH file released to the bank, its exact encrypted bytes and fingerprint (payment records, kept forever; the database refuses DELETE)." },
  { table: "ofac_screening_runs", disposition: "KEEP", because: "Every OFAC sanctions screen of the payees (OFAC FAQ 5 asks for complete records); append-only, the database refuses DELETE." },
  { table: "ofac_screening_results", disposition: "KEEP", because: "Each payee's result in each OFAC screen (clear or a possible match); append-only, the database refuses DELETE." },
  { table: "ofac_match_reviews", disposition: "KEEP", because: "The owner's recorded decision on each possible OFAC match (the review record OFAC FAQ 5 asks for); append-only, the database refuses DELETE." },
  { table: "ach_timberland_comms", disposition: "KEEP", because: "What Timberland told Greenway and when (fee and amendment notices, reserve demands, compromise reports): a record kept forever; the database refuses DELETE." },
  { table: "ach_annual_reviews", disposition: "KEEP", because: "The yearly Nacha fraud-procedure review record (who reviewed and when, what was found); append-only, the database refuses DELETE." },
  { table: "ach_bank_watch_rules", disposition: "KEEP", because: "The owner's known-payee list for the bank watch (who may debit the Main account and up to how much); retire-only, the database refuses DELETE." },
  { table: "ach_bank_watch_reviews", disposition: "KEEP", because: "Each recorded explanation of a bank line the bank watch could not match (who looked, what they decided); append-only, the database refuses DELETE." },
  { table: "ach_notice_mail", disposition: "KEEP", because: "The Fed ACH notice emails the notice-email watch saved (encrypted) and who marked each one and when; append-only, the database refuses DELETE." },
  { table: "ach_control_records", disposition: "KEEP", because: "The owner's dated records of adopting the ACH policies, the quarterly access reviews and the key checks; append-only, the database refuses DELETE." },
  { table: "cultivera_mail_docs", disposition: "KEEP", because: "Copies of the vendor manifest documents harvested from the stephen@ mailbox (R74 S7, 0293); real vendor paperwork, not test activity, and the database refuses DELETE." },
  // R39 (0261). The database refuses to delete a signed e-sign session
  // (ACH_ESIGN_KEEP) and the session points at the kept documents with
  // on delete restrict, so a reset that tried to wipe it would fail part-way.
  { table: "ach_esign_sessions", disposition: "KEEP", because: "The in-person e-sign record for each signed ACH form: ID check, consent, code proof. Kept with the authorization it created." },
  { table: "vendor_esign_invites", disposition: "KEEP", because: "The remote vendor e-sign record for each signed vendor ACH form: link, code, consent, signer, bank-proof evidence. Signed invites cannot be deleted and reference the kept documents." },
  { table: "payee_contacts", disposition: "KEEP", because: "Payee phone numbers and emails with the date each was first on file, used for fraud callbacks." },
  { table: "vendor_website_candidates", disposition: "KEEP", because: "Websites the crawler proposed for your vendors (D220, 0351) and your approve / reject decisions. Reference data about vendors, not test activity; no foreign key into a wiped table." },
  { table: "vendor_platform_map", disposition: "KEEP", because: "Which vendor corresponds to which menu platform." },
  { table: "brands", disposition: "KEEP", because: "Your brand list, used to match products on every vendor menu." },
  { table: "brand_aliases", disposition: "KEEP", because: "Alternate brand spellings for matching." },

  // ── Vendor menus (fetched, not authored) ──────────────────────────────────
  { table: "cultivera_menu_snapshots", disposition: "WIPE", because: "Vendor menus fetched from Cultivera while testing; they are re-fetched on demand." },
  { table: "cultivera_menu_items", disposition: "WIPE", because: "The items on those fetched menus." },
  { table: "growflow_menu_snapshots", disposition: "WIPE", because: "Vendor menus fetched from GrowFlow while testing." },
  { table: "growflow_menu_items", disposition: "WIPE", because: "The items on those fetched menus." },
  { table: "leaflink_menu_snapshots", disposition: "WIPE", because: "Vendor menus fetched from LeafLink while testing." },
  { table: "leaflink_menu_items", disposition: "WIPE", because: "The items on those fetched menus." },
  { table: "emailed_menu_snapshots", disposition: "WIPE", because: "Vendor menus parsed out of email while testing." },
  { table: "emailed_menu_items", disposition: "WIPE", because: "The items on those parsed menus." },

  // ── Product imports and the catalogue ─────────────────────────────────────
  { table: "pos_imports", disposition: "WIPE", because: "Test spreadsheet imports." },
  { table: "pos_import_diagnostics", disposition: "WIPE", because: "Warnings from those test imports." },
  { table: "pos_fact_reviews", disposition: "WIPE", because: "Decisions you made reviewing test import facts." },
  { table: "menu_versions", disposition: "WIPE", because: "Menu versions created by test imports." },
  { table: "menu_items", disposition: "WIPE", because: "Products loaded by test imports." },
  { table: "menu_variants", disposition: "WIPE", because: "The size and price variants of those products." },
  // PERF round (0344): a derived lookup, one row per product key. Not in the pinned 0240 WIPE list;
  // its own AFTER TRUNCATE trigger on menu_items empties it in the same reset statement.
  { table: "product_latest_facts", disposition: "KEEP", because: "The newest category / vendor / brand per product key (PERF round, 0344) \u2014 a speed-up copy derived from the menu items. It is emptied automatically together with the menu items by its own trigger, so the reset function's pinned WIPE list (0240) is not reopened." },
  { table: "catalog_product_drafts", disposition: "WIPE", because: "Draft products awaiting approval from test imports." },
  { table: "ai_suggestions", disposition: "WIPE", because: "AI copy suggestions generated during testing." },
  { table: "product_master_suggestions", disposition: "WIPE", because: "Proposed product groupings from test imports." },
  { table: "product_masters", disposition: "KEEP", because: "Your curated product groupings — hand-authored work that survives a wipe." },
  { table: "product_master_members", disposition: "KEEP", because: "Which products belong to which curated grouping." },
  { table: "product_enrichments", disposition: "KEEP", because: "Descriptions and images you approved." },
  // product_fact_provenance (0235, bible S08) is the append-only trail of who
  // or what set each product fact, keyed by product identity. It is knowledge
  // about PRODUCTS, like kb_* and product_enrichments, and it is what S09
  // recalls instead of paying for another Gemini call. It has no foreign keys
  // (draft_id / lot_id are stamps), so keeping it never leaves a dangling link.
  { table: "product_fact_provenance", disposition: "KEEP", because: "The history of who (or what) set each product fact — description, effects, terpenes — and how sure they were. It is product knowledge, not test activity, and it is how the store remembers a product the next time it arrives." },
  // intake_merge_decisions (0239, bible S32): the owner's "join card X" /
  // "keep separate" answers for a product that matched 2+ live cards. Human
  // decisions about PRODUCTS (like the classification overrides below) that
  // must keep applying to future deliveries. Its only FK is decided_by ->
  // staff_profiles (KEEP), so keeping it never leaves a dangling link. After
  // a wipe the card keys it names are gone, so each answer simply reads as
  // stale and the planner asks again - it is never applied to other cards.
  { table: "intake_merge_decisions", disposition: "KEEP", because: "Your answers for products that looked like more than one menu card (join card X, or keep separate). They are decisions about products and keep applying to future deliveries; if the cards they name are gone, the store simply asks you again." },
  // intake_card_aliases (0270, R50 A1): the owner's "this product IS that
  // live card" answers for a product the exact restock rule matched to NO
  // card (S4's "Looks like Cultivera product X", accepted). Human decisions
  // about PRODUCTS, like intake_merge_decisions above, so KEEP. Its only FK
  // is decided_by -> staff_profiles (KEEP); card_key is a stamp, never a
  // foreign key into the wiped menu tables. After a wipe the cards it names
  // are gone, so each alias reads as stale and is never applied.
  { table: "intake_card_aliases", disposition: "KEEP", because: "Your \"yes, this is that product\" answers for deliveries spelled a little differently from an existing menu card. They are decisions about products and keep applying to future deliveries; if the card they name is gone, the product is simply added as its own card again." },
  // lookup_jobs / lookup_job_items (0242, bible S13): the record of each
  // "Look up all N products on this manifest" press. KEEP, not WIPE: the
  // 0240 wipe list is fixed SQL, and these tables hold no money, stock or
  // customer data. They have no foreign key into any emptied table
  // (manifest_id / draft_id are stamps), and lookup_job_items -> lookup_jobs
  // is KEEP -> KEEP, so keeping them never leaves a dangling link. After a
  // wipe, a job naming a gone manifest is simply never shown again.
  // product_master_pair_decisions (0243, bible S36): the owner's "these two
  // cards are NOT the same product" answers from the Suggestions tab. Human
  // decisions about PRODUCTS, like intake_merge_decisions above, so KEEP.
  // Its only FK is decided_by -> staff_profiles (KEEP), so keeping it never
  // leaves a dangling link. After a wipe the card keys it names are gone and
  // each row simply never matches a pair again.
  { table: "product_master_pair_decisions", disposition: "KEEP", because: "Your \"not the same product\" answers from the Product Masters suggestions. They are decisions about products; if either card later changes (vendor, brand, strain, market or size) the pair is simply suggested again." },
  { table: "lookup_jobs", disposition: "KEEP", because: "The record of each batch product lookup you started (which manifest, when, by whom). It holds no money, stock or customer data, and after a wipe a job for a manifest that is gone is simply never shown again." },
  { table: "lookup_job_items", disposition: "KEEP", because: "One line per product inside a batch lookup, with its short result and how many paid AI lookups it used. It goes with its batch record and holds no money, stock or customer data." },
  { table: "ai_batches", disposition: "KEEP", because: "The record of each Gemini batch of product lookups (R74 S34, 0295) with its tokens, searches and estimated cost: your AI spending history. It holds no money owed, stock or customer data." },
  // R74 S41 (0299): every message to / from the Gemini Batch API, explained.
  { table: "ai_batch_events", disposition: "KEEP", because: "The message log of every request to and reply from Google's Gemini Batch API (what was sent, what Google said, what was paid for) — kept with the batch cost ledger." },
  { table: "product_classification_overrides", disposition: "KEEP", because: "Your manual corrections to how a product is classified — decisions, and they must keep applying after the wipe." },
  { table: "noncannabis_products", disposition: "KEEP", because: "Your curated non-cannabis catalogue." },
  { table: "noncannabis_sku_sequences", disposition: "KEEP", because: "SKU counters. Resetting them would re-issue SKUs you have already printed on labels." },
  { table: "medical_product_registry", disposition: "KEEP", because: "DOH-compliant product registry — reference data." },

  // ── Customers and loyalty ─────────────────────────────────────────────────
  { table: "customers", disposition: "WIPE", because: "Test customers. Real ones sign up from November 1st." },
  { table: "patient_authorizations", disposition: "WIPE", because: "Test medical authorizations." },
  { table: "loyalty_signups", disposition: "WIPE", because: "Test loyalty signups." },
  { table: "loyalty_accounts", disposition: "WIPE", because: "Test loyalty balances." },
  { table: "loyalty_ledger", disposition: "WIPE", because: "Test points earned and spent." },
  { table: "loyalty_redemptions", disposition: "WIPE", because: "Loyalty rewards redeemed by test customers." },
  { table: "loyalty_config", disposition: "KEEP", because: "How your loyalty programme works — settings." },
  { table: "loyalty_tiers", disposition: "KEEP", because: "Your loyalty tier definitions." },
  { table: "loyalty_promotions", disposition: "KEEP", because: "Loyalty promotions you authored." },
  { table: "customer_cultivera_loyalty", disposition: "KEEP", because: "Each customer's loyalty as Cultivera recorded it (CVL, 0336): the old system's balance, points spent and dollars spent, keyed by the Cultivera Customer ID. A copy of the old system's record, not test data; after a reset, applying it again re-credits the re-imported customers once." },
  { table: "cultivera_archive_runs", disposition: "KEEP", because: "Each Cultivera archive run kept in the private cultivera-archive bucket (CVB-3, 0337): run id, manifest sha256 and totals. The retained history of the old system the owner asked to keep safely; append-only, and the files stay in the bucket either way." },
  { table: "cultivera_archive_files", disposition: "KEEP", because: "Every file of an archived Cultivera run (CVB-3, 0337): bytes, sha256, rows and bucket path. The provenance of the retained Cultivera history; append-only, and wiping it would orphan the files in the bucket." },
  { table: "cultivera_benchmark_days", disposition: "KEEP", because: "Cultivera's own daily-sales figures in cents (CVB-3, 0337), the line the owner-only benchmark compares our days against. The old system's record, not test data." },
  { table: "cultivera_history_days", disposition: "KEEP", because: "Cultivera's completed-order sales per Pacific day in cents (CVB-8, 0338), the report history shown as \"Cultivera (imported)\" before the cut-over. The old system's record, not test data." },
  { table: "cultivera_payback_entries", disposition: "KEEP", because: "The owner's append-only payback ledger against the $40,000 build cost (CVB-3, 0337): the build cost, savings such as the $5,500 saved on 2026-11-01, and outperformance credits. Real money decisions, not test data." },

  // ── Payroll, time and people ──────────────────────────────────────────────
  { table: "time_punches", disposition: "WIPE", because: "Test clock-ins and clock-outs." },
  { table: "shifts", disposition: "WIPE", because: "Test scheduled shifts." },
  { table: "pay_periods", disposition: "WIPE", because: "Test pay periods. Real payroll starts January 1st 2027." },
  { table: "payroll_runs", disposition: "WIPE", because: "Payroll runs processed during the rehearsal." },
  { table: "payroll_run_lines", disposition: "WIPE", because: "The per-employee lines of test payroll runs." },
  { table: "payroll_source_documents", disposition: "WIPE", because: "Payroll files uploaded while testing." },
  { table: "payroll_ytd_accumulators", disposition: "WIPE", because: "Year-to-date wage and tax totals. These MUST go: leaving test year-to-date figures behind would corrupt the first real W-2 and the first real 941." },
  { table: "filed_form_941_totals", disposition: "WIPE", because: "Totals recorded from test 941 filings; a stale one would misstate a real quarter." },
  { table: "sick_leave_ledger", disposition: "WIPE", because: "Paid-sick-leave hours accrued and used in testing. Washington law tracks these per employee; test balances must not carry into real employment." },
  { table: "sick_leave_requests", disposition: "WIPE", because: "Test sick-leave requests." },
  { table: "wage_orders", disposition: "WIPE", because: "Test garnishment and wage orders." },
  { table: "employee_ssn_reveals", disposition: "WIPE", because: "The log of who viewed a Social Security number while testing." },
  { table: "employees", disposition: "KEEP", because: "Your people. Deleting them would mean re-entering every hire, W-4 and I-9." },
  { table: "staff_profiles", disposition: "KEEP", because: "Login accounts — including yours. Wiping this would lock you out of the app." },
  { table: "payroll_sage_comparisons", disposition: "KEEP", because: "The owner's Sage figures typed in to check the calculated pay (D248, 0367). Comparison notes only, never a pay record. The period id is a plain uuid with no FK into a wiped table, and after a reset no period carries an old id, so old rows are never shown." },
  { table: "employee_pay", disposition: "KEEP", because: "Each employee's pay rate — a standing term of employment, not a test event." },
  { table: "employee_w4", disposition: "KEEP", because: "Signed W-4 elections." },
  { table: "employee_i9", disposition: "KEEP", because: "I-9 verification records, which federal law requires you to retain." },
  { table: "employee_documents", disposition: "KEEP", because: "Employee documents you uploaded." },
  { table: "employee_onboarding_tasks", disposition: "KEEP", because: "Onboarding checklists per employee." },
  { table: "employee_training_log", disposition: "KEEP", because: "Training records — required for LCB compliance." },
  { table: "employee_scorp_health_premiums", disposition: "KEEP", because: "S-corp health premium elections that belong on a W-2." },
  // books-87. One row, and it is a DECISION rather than data: it records that a
  // back-office login must never create an employee. Wiping it would restore
  // the default the owner deliberately turned off, so a reset would quietly
  // undo a policy choice. KEEP is the only safe answer.
  { table: "employee_provisioning_policy", disposition: "KEEP", because: "Your standing decision that a back-office login and a job are separate things. Wiping it would let the old behaviour creep back." },
  { table: "sick_leave_policy", disposition: "KEEP", because: "Your sick-leave policy — configuration." },
  { table: "handbook_acknowledgments", disposition: "KEEP", because: "Signed handbook acknowledgments — real signatures." },
  { table: "ach_company_settings", disposition: "KEEP", because: "Your ACH originator details for paying people." },
  { table: "webauthn_credentials", disposition: "KEEP", because: "Registered passkeys. Wiping them could lock you out." },
  { table: "webauthn_challenges", disposition: "KEEP", because: "Short-lived passkey challenges; harmless either way, kept with their parent table so login is never disturbed by a reset." },
  { table: "pin_throttle", disposition: "KEEP", because: "Failed-PIN lockout state. Wiping it would hand an attacker a fresh set of attempts, so a reset must not clear it." },
  { table: "push_subscriptions", disposition: "KEEP", because: "Devices registered for compliance alerts." },

  // ── Money in and out ──────────────────────────────────────────────────────
  // ── Connections: the logins, not the activity ────────────────────────────
  // D-65. The `atm_` and `plaid_` FAMILIES are WIPE, and that was right for the
  // rows those feeds PRODUCE. It was wrong for the rows that ARE the feed. A
  // reset that empties atm_connection and plaid_items does not just clear test
  // data, it logs you out of PAI and unlinks the bank — meaning a fresh Plaid
  // Link flow with bank credentials and MFA per institution, and re-entering
  // the PAI portal password, before any of it can be used again.
  //
  // The line drawn here is CONNECTION vs ACTIVITY:
  //   KEEP  — credentials, institution links, account identity, owner-typed
  //           terms. Things only you can supply.
  //   WIPE  — settlements, transactions, balances, snapshots, webhooks. Things
  //           the connection re-fetches on its own.
  //
  // Every one of these is a specific TABLE rule, which classifyTable() checks
  // BEFORE the family prefix. That is deliberate: it makes each carve-out a
  // decision on the record, not an accident of naming.
  {
    table: "atm_connection",
    disposition: "KEEP",
    because:
      "Your PAI Reports login (encrypted), the terminal id HG26499 and the discovered report endpoints. Wiping it logs you out of the ATM portal and throws away the endpoint discovery, so the ATM feed would have to be set up from scratch.",
  },
  {
    table: "plaid_items",
    disposition: "KEEP",
    because:
      "The linked bank and card logins themselves — the encrypted Plaid access token and institution. Wiping it unlinks Timberland and Citi, and re-linking means running Plaid Link again with bank credentials and multi-factor codes for every institution.",
  },
  {
    table: "plaid_accounts",
    disposition: "KEEP",
    because:
      "Which accounts exist under each link and, critically, the role YOU assigned to each one (main, atm, credit). That mapping is a judgement of yours, not data Plaid returns; losing it would silently mis-file the next sync until you re-picked every account.",
  },
  {
    table: "manual_loans",
    disposition: "KEEP",
    because:
      "Loan terms you typed in by hand — principal, rate to the thousandth of a percent, term, first payment and maturity. Nothing re-derives these; they came off your paperwork and would have to be entered again from it.",
  },
  { table: "manual_loan_payments", disposition: "WIPE", because: "Test payments recorded against those loans. The loan itself survives; only the payment activity clears." },
  // NOTE: there is deliberately NO rule for `secret_ledger`. An early draft of
  // this file had one, because my first table extraction used a grep that did
  // not strip SQL comments, and 0175_gl_trial_balance.sql:425 mentions
  // `create table secret_ledger(...)` inside a COMMENT describing a manual
  // penetration test. The table has never existed. RULE_FOR_MISSING_TABLE
  // caught it on the first run of buildResetPlan against the real schema. The
  // rule was deleted rather than the refusal weakened — that refusal is the
  // only reason a phantom table did not end up in a production DELETE
  // statement, where it would have aborted the whole reset transaction.

  // ── Tax and compliance filings ────────────────────────────────────────────
  { table: "excise_return_batches", disposition: "WIPE", because: "Test excise returns." },
  { table: "excise_return_drafts", disposition: "WIPE", because: "Draft excise returns from testing." },
  { table: "ccrs_export_batches", disposition: "WIPE", because: "Test CCRS export files." },
  { table: "ccrs_adjustment_batches", disposition: "WIPE", because: "Test CCRS adjustment files." },
  { table: "ccrs_week_submissions", disposition: "WIPE", because: "Test weekly CCRS submission records." },
  // CCRS ledger (migration 0247, slice S-12a). All four are KEEP, decided
  // one by one: they mirror what the State's CCRS system already holds for
  // this license (every filed Strain, Area, Product and Inventory id, and
  // every file ever uploaded). The State never forgets a filed id, so if a
  // reset emptied this mirror the next export would re-Insert ids CCRS
  // already has, or re-use ones it retired. The rows carry an env column
  // (preprod/prod), so PREprod test files never mix with production truth.
  { table: "ccrs_files", disposition: "KEEP", because: "Every CCRS file sent to the State — the State keeps them, so we do too." },
  { table: "ccrs_filed_entities", disposition: "KEEP", because: "Ids already on file with the State; wiping them would cause duplicate filings." },
  { table: "ccrs_file_rows", disposition: "KEEP", because: "Row-by-row content of files the State already received." },
  { table: "ccrs_file_issues", disposition: "KEEP", because: "The State's error/warning findings on files already sent." },
  { table: "ccrs_file_contents", disposition: "KEEP", because: "The exact bytes of every CCRS file we emitted — the operator downloads these, never a regeneration." },
  // S-18a (0282): CCRS's own emails about files the State already received
  // (confirmations and error CSVs), read from the submitting mailbox. The
  // database refuses DELETE, so a WIPE rule would make the reset fail part-way.
  { table: "ccrs_mail_messages", disposition: "KEEP", because: "CCRS's own answers (confirmation and error emails) about files the State already received; the database refuses DELETE." },
  // R74 S39 (0297): records a CCRS batch held back and still owes the State.
  // A later emission resolves them; a reset must not forget a debt to CCRS.
  { table: "ccrs_held_sync", disposition: "KEEP", because: "Records still owed to CCRS (held back from an upload until fixed) — a reset must not forget what the State is still owed." },
  // R74 S40 (0298): CCRS data copies the owner uploaded (what the State said
  // it holds, and when) are evidence; the merge stage is emptied by the merge.
  { table: "ccrs_record_copies", disposition: "KEEP", because: "The CCRS data copies you uploaded from the LCB Service Desk — the State's own record of what it holds, and when." },
  { table: "ccrs_record_copy_stage", disposition: "KEEP", because: "A merge plan staged for a moment before it is applied to State records; the merge itself empties it, so nothing is left to reset." },
  // D250 S3 (0368): the examiner-delivery loads and their momentary stage.
  { table: "ccrs_delivery_loads", disposition: "KEEP", because: "The examiner deliveries you loaded (the files Brian sent, their fingerprints and the plan) — the State's own record of what it holds, and when." },
  { table: "ccrs_delivery_stage", disposition: "KEEP", because: "A delivery load staged for a moment before it is applied to State records; the load itself empties it, so nothing is left to reset." },
  { table: "ccrs_uploader_devices", disposition: "KEEP", because: "The browsers paired to upload CCRS files for you (only a fingerprint of each key). Kept so a reset never silently re-opens or forgets who was allowed to send files to the State." },
  { table: "ccrs_upload_runs", disposition: "KEEP", because: "Every automatic CCRS upload run you started: what was sent to the State, when, and on whose authority. The State keeps the files, so we keep the record." },
  { table: "ccrs_upload_run_files", disposition: "KEEP", because: "Each file of an upload run and what CCRS's own page answered for it (the receipt time). Part of the record of what the State received." },
  { table: "ccrs_product_ids", disposition: "KEEP", because: "The GWP- Product ids assigned for CCRS — once filed, an id is the State's key and is never reassigned." },
  // S-12d (0250): the owner's written reasons for checking off a real State
  // deadline. Evidence for an examiner, not test activity.
  { table: "obligation_waivers", disposition: "KEEP", because: "Your written reasons for checking off real State deadlines (for example \"filed by Cultivera\") — evidence, not test data." },
  { table: "compliance_reminder_log", disposition: "WIPE", because: "Reminders fired during testing." },
  { table: "syndication_logs", disposition: "WIPE", because: "Test pushes of your menu to third-party sites." },
  { table: "syndication_sync_state", disposition: "WIPE", because: "Where each syndication feed left off during testing." },
  { table: "syndication_sync_settings", disposition: "KEEP", because: "Which sites you syndicate to — settings." },
  // Leafly ORDER API (migrations 0225 and 0226, slices L-5 and L-6). All
  // three are WIPE, and the reasoning is recorded on each one rather than
  // left to a name prefix, because they are not the same kind of data: one
  // is an append-only receipt log that doubles as the duplicate guard, one
  // holds a real customer's order, and one is the record of what we sent
  // back to Leafly. A prefix rule would have classified all three off the
  // shared "leafly_" stem without anyone deciding, which is the same
  // unexamined sweep that produced D-62.
  //
  // leafly_webhook_events is append-only and doubles as the idempotency guard
  // (its unique index on body_sha256 is what makes a repeated delivery a
  // no-op). WIPE is right and is also necessary: rehearsal deliveries left in
  // that table would keep answering "already seen" for their hashes, so the
  // first real webhook that happened to repeat a test body would be silently
  // discarded. That is the one case where KEEPing a log would change future
  // behaviour rather than merely clutter a screen.
  { table: "leafly_webhook_events", disposition: "WIPE", because: "Every order webhook Leafly sent during testing, and the duplicate-guard fingerprints that go with them. Practice traffic: it must not be able to make a real order look like one you have already seen." },
  // (No foreign key ties these two together: order_id on the log is plain
  // text, because the activation webhooks carry no order at all.)
  //
  // leafly_orders holds practice orders placed against the sandbox. Leafly
  // itself only serves an order while live or within 24 hours of a terminal
  // state, so these rows are our only copy — which is exactly why they are
  // named explicitly here instead of being swept up by a prefix rule.
  // WIPE is still correct: a sandbox order is a rehearsal, not a sale, and
  // WAC 314-55-087's retention duty attaches to actual transactions. Real
  // orders taken after go-live are never touched by this, because the reset
  // is a pre-go-live tool.
  { table: "leafly_orders", disposition: "WIPE", because: "Practice orders received from Leafly's sandbox, including the saved copy of each one. Rehearsal orders, not sales — leaving them behind would show phantom Leafly orders on your dashboard on day one." },
  //
  // leafly_outbound_attempts (0226) is the other direction: one row for
  // every acknowledge/status call we sent Leafly, AND one for every call
  // the pure core refused to send (those rows have response_status NULL,
  // which is why the column is nullable). WIPE, for a reason that is
  // specific to this table rather than inherited from the other two:
  // Leafly grades an integration by reviewing logged activity, so a
  // rehearsal row reading "acknowledged" against a Leafly order id does
  // not merely clutter a screen — it misrepresents what this store has
  // actually done. Two further checks were made before writing WIPE here
  // rather than assuming it from the neighbouring rules. First, WAC
  // 314-55-087's retention duty attaches to actual transactions, and a
  // sandbox attempt is not one; the reset is in any case a pre-go-live
  // tool and cannot reach real post-launch activity. Second, unlike
  // leafly_webhook_events, nothing in this table feeds an idempotency
  // guard — its unique index is on (leafly_order_id, attempted_at desc),
  // which is an ordering index, not a uniqueness one — so emptying it
  // changes no future behaviour, it only stops the log lying about us.
  // created_by is ON DELETE SET NULL, so these rows do not pin staff
  // records in place and impose no delete ordering of their own.
  { table: "leafly_outbound_attempts", disposition: "WIPE", because: "Every message we sent Leafly about a practice order — each acknowledgement and status update, plus the ones the system declined to send and why. Rehearsal paperwork: left behind, it would read as if this store had really been working orders on Leafly." },
  //
  // leafly_sync_runs (0227) is the scheduler's own log — every automatic tick
  // and every manual push, including the ticks that correctly did nothing.
  // WIPE, and this one has a behavioural reason rather than a tidiness one,
  // which is why it is not left to the shared "leafly_" stem: the
  // consecutive-failure count that drives the sync backoff is derived from
  // this table. Rehearsal failures left in place would have the scheduler
  // begin go-live day already backed off — syncing every few hours instead of
  // on schedule — because of failures that happened during practice. So
  // KEEPing it would silently degrade real behaviour, the same trap as
  // leafly_webhook_events' idempotency fingerprints.
  //
  // Checked against WAC 314-55-087 before writing WIPE: the retention duty
  // attaches to actual transactions, and a menu sync is not a transaction at
  // all — no sale, no product movement, no customer. It is telemetry about a
  // third-party API call.
  { table: "leafly_sync_runs", disposition: "WIPE", because: "The record of every automatic menu sync and every manual push during testing. Practice telemetry — and leaving the practice failures behind would have automatic syncing start out already slowed down, as if Leafly were still refusing us." },
  //
  // leafly_register_interrupts (0229, slice L-14) is the blocking cancellation
  // modal and the record of how each one was answered. WIPE, and like the
  // three above it this one has a BEHAVIOURAL reason rather than a tidiness
  // one, which is why it is not left to the shared "leafly_" stem:
  //
  // An interrupt with resolved_at null BLOCKS the till holding that order —
  // that is the entire purpose of the table. A rehearsal interrupt left behind
  // would therefore put an unclearable modal on a register on go-live morning,
  // naming a practice order that this same reset has just deleted. Worse, the
  // partial unique index on (local_order_id) where resolved_at is null would
  // then REFUSE to raise a real interrupt for that order, so a genuine Leafly
  // cancellation would never reach the floor at all. KEEP would brick a
  // register AND suppress a real cancellation — the same trap as
  // leafly_webhook_events' fingerprints and leafly_sync_runs' backoff counter.
  //
  // Checked against WAC 314-55-087 before writing WIPE: the retention duty
  // attaches to actual transactions. A sandbox cancellation of a sandbox order
  // is not one, and the resolved rows here are the disposition audit trail for
  // practice orders that this reset deletes from public.orders anyway — an
  // audit trail about nothing.
  { table: "leafly_register_interrupts", disposition: "WIPE", because: "Cancellation alerts shown at the register during testing, and the record of how each was answered. Practice interrupts — and leaving one behind would put a message a cashier cannot clear on a register on your first real day, about an order that no longer exists." },
  { table: "license_settings", disposition: "KEEP", because: "Your I-502 licence number and CCRS identifiers." },
  { table: "tax_settings", disposition: "KEEP", because: "Your excise and sales tax rates." },
  { table: "tax_category_rules", disposition: "KEEP", because: "Which categories are taxed which way." },
  { table: "medical_endorsement_config", disposition: "KEEP", because: "Your medical endorsement configuration." },
  { table: "sales_limit_settings", disposition: "KEEP", because: "Daily purchase limits — settings." },
  { table: "disposition_settings", disposition: "KEEP", because: "How returns and destruction are handled — settings." },
  { table: "sample_settings", disposition: "KEEP", because: "Trade sample rules — settings." },
  { table: "trade_sample_settings", disposition: "KEEP", because: "Trade sample limits — settings." },
  { table: "special_discount_settings", disposition: "KEEP", because: "Your discount policy." },
  { table: "accounting_settings", disposition: "KEEP", because: "Accounting configuration." },
  { table: "pricing_settings", disposition: "KEEP", because: "Your pricing rules and shelf-price rounding settings." },
  { table: "company_profile", disposition: "KEEP", because: "Your legal name, EIN, UBI and address — the identity printed on every tax form." },
  { table: "site_settings", disposition: "KEEP", because: "Site-wide settings such as store hours and contact details." },
  { table: "integration_credentials", disposition: "KEEP", because: "Saved integration credentials. Wiping these would mean re-entering keys — exactly the hunt through hidden Vercel variables you asked to avoid." },
  { table: "sage_category_map", disposition: "KEEP", because: "How Sage categories map to yours — needed for the parallel run to year end." },
  { table: "sage_category_accounts", disposition: "KEEP", because: "How Sage accounts map to yours — needed for the parallel run." },

  // ── Sage helper and AI usage ──────────────────────────────────────────────
  { table: "sage_chat_messages", disposition: "WIPE", because: "Your conversations with the in-app helper during testing." },
  { table: "sage_import_uploads", disposition: "WIPE", because: "Files uploaded to the helper while testing." },
  { table: "ai_usage", disposition: "WIPE", because: "The AI spend meter for test runs." },

  // ── Website, marketing and email ──────────────────────────────────────────
  { table: "newsletter_sends", disposition: "WIPE", because: "Test newsletter sends." },
  { table: "newsletter_email_events", disposition: "WIPE", because: "Opens and clicks on test newsletters." },
  { table: "inbound_email_log", disposition: "WIPE", because: "Email received during testing." },
  { table: "content_blocks", disposition: "KEEP", because: "Website copy you wrote." },
  { table: "content_revisions", disposition: "KEEP", because: "The revision history of that copy." },
  { table: "page_sections", disposition: "KEEP", because: "How your pages are laid out." },
  { table: "blog_posts", disposition: "KEEP", because: "Blog posts you wrote for the public website." },
  { table: "faq_items", disposition: "KEEP", because: "Frequently asked questions you wrote for customers." },
  { table: "about_core_values", disposition: "KEEP", because: "Your About page values." },
  { table: "home_carousel_slides", disposition: "KEEP", because: "Home page carousel you built." },
  { table: "shop_carousel_slides", disposition: "KEEP", because: "Shop page carousel you built." },
  { table: "media_assets", disposition: "KEEP", because: "Your uploaded photographs and artwork." },
  { table: "media_usages", disposition: "KEEP", because: "Where each image is used." },
  // media_ai_runs (0352, D221): the AI describe / SEO passes run over the
  // media library - model, cost, progress. KEEP with the media it describes;
  // it holds no money, stock or customer data.
  { table: "media_ai_runs", disposition: "KEEP", because: "The AI passes that described and tagged your photo library, with their cost." },
  // media_embeddings (0365, D244 R-4): the meaning fingerprint (768 numbers)
  // of each library photo for semantic search. KEEP with the media it indexes;
  // derived, rebuildable, no money, stock or customer data.
  { table: "media_embeddings", disposition: "KEEP", because: "The search index that lets the photo library find pictures by meaning." },
  // media_collections / media_collection_items (0354, D221 M7): named groups of
  // library photos a person built (e.g. "Holiday 2025"). KEEP with the media.
  { table: "media_collections", disposition: "KEEP", because: "Named groups of library photos you built." },
  { table: "media_collection_items", disposition: "KEEP", because: "Which photos are in each of your photo collections." },
  // media_search_log (0354, D221 M7): what staff typed into the library search
  // boxes and how many pictures came back - tunes search. No customer data.
  { table: "media_search_log", disposition: "KEEP", because: "What staff searched for in the photo library, used to improve search." },
  // menu_card_fallback_images (0355, D224): the one picture per website
  // category a person chose for cards with no photo. KEEP with the media.
  { table: "menu_card_fallback_images", disposition: "KEEP", because: "The fallback picture you chose for each website category's menu cards." },
  // orders_origin_backfill_0359 (0359, D226): the one-time undo list for the
  // register-sale relabel (order id + the old label, no money, no customer
  // data, no foreign key). KEEP: after a reset its ids match nothing, so the
  // rollback changes nothing - and keeping it means the record of what 0359
  // did is never lost by a reset.
  { table: "orders_origin_backfill_0359", disposition: "KEEP", because: "A record of which sales were relabelled from website to register by migration 0359, so that change can be undone." },
  // merch_designs (0360, D232 M-4): the Merch Studio designs a person made and
  // the garment-sample approval for each. No money, no stock, no customer data,
  // no foreign key. KEEP with the media - a reset must not erase artwork.
  { table: "merch_designs", disposition: "KEEP", because: "The merch designs you made in Merch Studio and their sample approvals." },
  // print_designs (0370, D263 S8): Print Studio pieces and templates (banners,
  // flyers, signs, business cards). Artwork only: no money, stock or customer
  // data, no foreign key. KEEP with the media, like merch_designs.
  // noncannabis_types (0371, OI-ACC S3): the Other Inventory type list and its
  // shop card words/pictures. Setup, not activity: no money, stock or customer data.
  { table: "noncannabis_types", disposition: "KEEP", because: "Your Other Inventory product types and the accessory card words and pictures on the shop." },
  { table: "print_designs", disposition: "KEEP", because: "The banners, flyers, signs and business cards you made in Print Studio, and your print templates." },
  // label_printer_settings + label_print_jobs (0373, D289): the Brother label
  // printer setup (Pi token, printer address) and its print queue. Setup and
  // raster pictures only: no money, stock or customer data, no FK. KEEP like
  // receipt_printer_settings, so a reset never unpairs the shop Pi.
  { table: "label_printer_settings", disposition: "KEEP", because: "Label printer setup (the shop Pi pairing and the Brother's address)." },
  { table: "label_print_jobs", disposition: "KEEP", because: "Recent label print jobs sent to the Brother (pictures of labels only)." },
  // sales_competitions (0374, COMP C1): vendor/brand sales contest rules and
  // their frozen results. Setup + a record of prizes promised; no money, stock
  // or customer data, no FK.
  { table: "sales_competitions", disposition: "KEEP", because: "Your vendor and brand sales competitions and their final standings." },
  // Sage Bridge (0377, SB1): the owner's Sage chart (CHART.CSV), remembered bank
  // coding rules and per-transaction Sage coding with export batch stamps. Books
  // setup for the parallel run; FKs only to vendors KEEP (plaid id is a plain uuid).
  { table: "sage_accounts", disposition: "KEEP", because: "Your Sage 50 chart of accounts, loaded from CHART.CSV." },
  { table: "sage_records", disposition: "KEEP", because: "Every line of your real Sage reports (0404). A line goes only when the upload it was read from goes." },
  { table: "sage_bank_rules", disposition: "KEEP", because: "How you taught the system to code bank lines for Sage." },
  { table: "sage_bank_assignments", disposition: "KEEP", because: "Which bank lines you already coded and exported to Sage, so nothing is sent twice." },
  // Sage agent (0378, A2): the paired Windows agent and the batches it posted to Sage
  // (a record of what is already in the Sage books). FK only within the pair.
  { table: "sage_agent_devices", disposition: "KEEP", because: "The Sage agent paired on your Sage 50 server." },
  { table: "sage_agent_jobs", disposition: "KEEP", because: "What the Sage agent already posted to Sage, so nothing is posted twice." },
  // WA quarterly comparisons (0379, WA1): figures typed from Sage / the filed WA returns. No FK.
  { table: "wa_quarter_comparisons", disposition: "KEEP", because: "Washington quarterly figures you typed from Sage or the filed returns to check the computed ESD, Paid Leave, WA Cares and L&I returns. Comparison notes only." },
  { table: "pos_scan_events", disposition: "KEEP", because: "The register scan log (every scan, failed or not, 0387). Standing rule 19: every new table is KEEP; it prunes itself after 180 days." },
  // My day shop duties (0389, D-LIST-2 S5): the owner's duty list, who checked
  // each one off and when, and the supply requests. Operations records; FK only
  // within the three (completions -> duties). Never deleted (guard triggers).
  { table: "shop_duties", disposition: "KEEP", because: "Your My day shop duty list (cleaning, merchandising, marketing, safety, supplies). Standing rule 19: every new table is KEEP." },
  { table: "shop_duty_completions", disposition: "KEEP", because: "Who checked off each shop duty and when (the duty sign-off record)." },
  { table: "pay_extra_lines", disposition: "KEEP", because: "Bonuses and holiday pay added to real paychecks. They are part of the wage record." },
  { table: "form_940_facts", disposition: "KEEP", because: "The two facts looked up for each year's Form 940. They are part of the tax record." },
  { table: "payroll_rate_notices", disposition: "KEEP", because: "The ESD unemployment and L&I rates typed in from the agencies' own notices. They are legal settings, not test activity, and payroll stops without them." },
  { table: "shop_supply_requests", disposition: "KEEP", because: "The supplies staff reported the shop needs and whether they were ordered or received." },
  // Payroll/Sage parity (0380, PS1-PS3): typed 940/W-3 totals (no FK) and per-employee Sage
  // payroll account IDs (FK to employees, which is KEEP).
  { table: "annual_form_comparisons", disposition: "KEEP", because: "Form 940 and W-3 totals you typed from Sage or the filed returns. Comparison notes only." },
  { table: "employee_sage_accounts", disposition: "KEEP", because: "Each employee's Sage payroll account IDs (employee and employer fields), so you do not re-enter them." },
  // merch_alerts (0361, D232 M-7): greenwaymerch.com owner alerts and who
  // acknowledged them. An operations record of the separate merch LLC's shop,
  // not test data; no FK.
  { table: "merch_alerts", disposition: "KEEP", because: "The greenwaymerch.com owner alerts and who acknowledged them (the merch LLC's operations record)." },
  // newsletter_send_recipients (0362, D237 N-2): one row per address of a
  // queued newsletter broadcast (batches of 100). It belongs with
  // newsletter_sends, which is WIPE; no FK, and its own AFTER TRUNCATE
  // trigger on newsletter_sends empties it in the same reset, so the pinned
  // WIPE list in 0240 is not reopened (the 0344 product_latest_facts pattern).
  // newsletter_approvals (0363, D237 N-3): the Sunday approval state per
  // newsletter post. Its only FK is post_id -> blog_posts (KEEP); send_id is a
  // plain uuid with no FK into newsletter_sends (WIPE).
  { table: "newsletter_approvals", disposition: "KEEP", because: "The Sunday newsletter approval per newsletter post (ready, approved with a send time, sent). It belongs with the kept blog posts." },
  { table: "newsletter_send_recipients", disposition: "KEEP", because: "The per-address list of a queued newsletter send. It is emptied automatically together with the newsletter send history by its own trigger, so the reset function's pinned WIPE list (0240) is not reopened." },
  // budalerts_* (0364, D242): Budalerts brand menus gathered with the owner's
  // permission (internal use only). FKs only to vendors and media_assets (both
  // KEEP) and to each other, so the pinned WIPE list in 0240 is not reopened.
  // A fresh pull replaces the data at any time.
  { table: "budalerts_brand_links", disposition: "KEEP", because: "Which Budalerts brand page belongs to which vendor (linked by a person)." },
  { table: "budalerts_brand_snapshots", disposition: "KEEP", because: "Budalerts brand pulls kept for internal vendor records (owner permission, internal use only)." },
  { table: "budalerts_menu_items", disposition: "KEEP", because: "The products, photos and prices from those Budalerts pulls (internal use only)." },
  { table: "budalerts_fetch_state", disposition: "KEEP", because: "One row: the polite fetch gap, the run lease and the background switch for the Budalerts fetcher." },
  // product_image_memory (0279, R51): which library photo a person attached
  // to which product on onboarding, by identity key. KEEP with the media it
  // points at (FK to media_assets, KEEP); it is a decision about products,
  // like intake_card_aliases, and holds no money or stock.
  { table: "product_image_memory", disposition: "KEEP", because: "The photos you attached to each product on onboarding, so the next delivery of the same product recommends them first." },
  { table: "newsletter_assets", disposition: "KEEP", because: "Artwork you uploaded for customer newsletters." },
  { table: "seo_entries", disposition: "KEEP", because: "Your titles and meta descriptions." },
  { table: "content_releases", disposition: "KEEP", because: "Named groups of website changes you planned to go live together." },
  { table: "content_schedule", disposition: "KEEP", because: "Website changes you scheduled to go live or come down." },
  { table: "website_click_events", disposition: "KEEP", because: "Anonymous counts of which website banner buttons visitors pressed (no cookies, no IPs). Website analytics about the website content you keep, not test trade; the reset function's WIPE list (0240) is pinned and is not reopened for an analytics log. Old rows simply age out of the 7/30/90-day report." },
  { table: "website_web_vitals", disposition: "KEEP", because: "Anonymous page-speed measurements from real visits (no cookies, no IPs). Website analytics, like the click counts; the reset function's WIPE list (0240) is pinned and is not reopened for an analytics log. Old rows simply age out of the 7/30/90-day report." },
  { table: "tag_definitions", disposition: "KEEP", because: "Your product tags (names, colours, order, the New-tag window). Owner configuration, like your categories; the reset function's WIPE list (0240) is pinned and is not reopened." },
  { table: "product_tag_assignments", disposition: "KEEP", because: "Tags you applied to products by hand. Keyed by product key with no link to the (wiped) test menu, so they simply wait for the real products." },
  { table: "product_first_seen", disposition: "KEEP", because: "The first date each product was on a published menu (drives the automatic New tag). Product history, not test trade; the 0240 WIPE list is not reopened." },
  { table: "marketing_ideas", disposition: "KEEP", because: "Marketing ideas you saved." },
  { table: "promotions", disposition: "KEEP", because: "Promotions you authored." },
  { table: "promotion_targets", disposition: "KEEP", because: "What each promotion applies to." },
  { table: "promotion_exclusions", disposition: "KEEP", because: "What each promotion excludes." },
  { table: "promotion_never_discount", disposition: "KEEP", because: "Products that may never be discounted — a standing rule." },
  { table: "promotion_saved_audiences", disposition: "KEEP", because: "Saved audiences for promotions." },
  { table: "promotion_audit_snapshots", disposition: "WIPE", because: "Snapshots of promotion state captured when a test promotion ran." },

  // ── Equipment ─────────────────────────────────────────────────────────────
  { table: "equipment_assets", disposition: "KEEP", because: "Equipment you own — fixed assets that appear on the balance sheet." },
  { table: "equipment_service_events", disposition: "WIPE", because: "Test service and maintenance records." },

  // ── The audit trail ───────────────────────────────────────────────────────
  {
    table: "audit_logs",
    disposition: "KEEP",
    because:
      "The record of who did what in this app — including the reset itself. Wiping it would erase the evidence that the reset happened, which is the one thing an auditor would want to see. It is deliberately kept.",
  },
];

// ───────────────────────────────────────────────────────────────────────────────
// §4  CLASSIFY
// ───────────────────────────────────────────────────────────────────────────────

export type Classification = {
  readonly table: string;
  readonly disposition: ResetDisposition;
  readonly because: string;
  /** "table" when a specific rule matched; "family" when a prefix rule did. */
  readonly source: "table" | "family";
};

/**
 * Classify one table name. Returns null when nothing claims it — the caller
 * must treat null as a REFUSAL, never as a default. There is deliberately no
 * fallback disposition: guessing WIPE could destroy real records, and guessing
 * KEEP is exactly the D-62 bug that left the whole ledger behind. The only
 * safe answer to "I do not know what this table is" is to stop and ask.
 */
export function classifyTable(table: string): Classification | null {
  const name = table.trim().toLowerCase();
  if (name === "") return null;

  for (const r of TABLE_RULES) {
    if (r.table === name) {
      return { table: name, disposition: r.disposition, because: r.because, source: "table" };
    }
  }
  for (const f of FAMILY_RULES) {
    if (name.startsWith(f.prefix)) {
      return { table: name, disposition: f.disposition, because: f.because, source: "family" };
    }
  }
  return null;
}

export type ResetPlan =
  | {
      readonly ok: true;
      readonly wipe: readonly Classification[];
      readonly keep: readonly Classification[];
    }
  | {
      readonly ok: false;
      readonly refusals: readonly {
        readonly code: ResetRefusalCode;
        readonly detail: string;
      }[];
    };

/**
 * Build the plan for a schema. `tablesInSchema` is the ACTUAL list of tables,
 * read from the database or from the migrations — never a copy of the rule set,
 * because comparing the rules to themselves would prove nothing (rule 73).
 */
export function buildResetPlan(tablesInSchema: readonly string[]): ResetPlan {
  const refusals: { code: ResetRefusalCode; detail: string }[] = [];

  const names = tablesInSchema.map((t) => t.trim().toLowerCase()).filter((t) => t !== "");
  const present = new Set(names);

  // A rule set with a duplicate has two answers for one question.
  const seen = new Set<string>();
  for (const r of TABLE_RULES) {
    if (seen.has(r.table)) {
      refusals.push({ code: "DUPLICATE_RULE", detail: `two rules claim '${r.table}'` });
    }
    seen.add(r.table);
  }

  // A rule for a table that no longer exists means the rule set has drifted
  // from the schema. That is the same class of rot as D-62, caught from the
  // other side, so it refuses rather than being quietly ignored.
  for (const r of TABLE_RULES) {
    if (!present.has(r.table)) {
      refusals.push({
        code: "RULE_FOR_MISSING_TABLE",
        detail: `rule names '${r.table}', which is not in the schema`,
      });
    }
  }

  const wipe: Classification[] = [];
  const keep: Classification[] = [];
  for (const name of names) {
    const c = classifyTable(name);
    if (c === null) {
      refusals.push({
        code: "UNCLASSIFIED_TABLE",
        detail: `'${name}' has no rule — decide whether a factory reset should empty it before shipping`,
      });
      continue;
    }
    if (c.disposition === "WIPE") wipe.push(c);
    else keep.push(c);
  }

  if (wipe.length === 0 && refusals.length === 0) {
    refusals.push({ code: "NOTHING_TO_WIPE", detail: "no table classified WIPE" });
  }

  if (refusals.length > 0) return { ok: false, refusals };

  const byName = (a: Classification, b: Classification) => a.table.localeCompare(b.table);
  return { ok: true, wipe: [...wipe].sort(byName), keep: [...keep].sort(byName) };
}

// ───────────────────────────────────────────────────────────────────────────────
// §5  MAY THE RESET RUN AT ALL?
//
// Separate from WHAT it deletes: WHETHER it is allowed to. Washington requires
// records to be retained, so once real trade exists the reset must not be a
// convenience. The retention period here is FIVE years — WAC 314-55-087(1) as
// amended by WSR 24-19-040, filed 9/11/2024, effective 10/12/2024. It was three
// years before that amendment, and migrations 0097 and 0140 still say three.
// That stale citation is D-63; this module states the current period, and
// docs/COMPLIANCE_BIBLE.md §3.6 is the evidence.
// ───────────────────────────────────────────────────────────────────────────────

/** WAC 314-55-087(1) as amended by WSR 24-19-040 (eff. 10/12/2024). */
export const RETENTION_YEARS = 5;

export const RETENTION_CITE = "WAC 314-55-087(1)";

export type TradeEvidence = {
  /** Completed sales. One real sale means the rehearsal is over. */
  readonly completedOrders: number;
  /** CCRS files produced. Reported to the LCB; the state has seen them. */
  readonly ccrsBatches: number;
  /** Excise returns filed with the Department of Revenue. */
  readonly exciseReturnsFiled: number;
  /** Posted journal entries dated on or after the cut-over. */
  readonly postedJournals: number;
};

export type ResetPermission =
  | { readonly allowed: true; readonly note: string }
  | {
      readonly allowed: false;
      readonly code: ResetRefusalCode;
      readonly message: string;
    };

/**
 * Decide whether the reset may proceed.
 *
 * The retention rule is not a formality here. If Michael trades on November 1st
 * and presses this button on November 3rd, it would delete records Washington
 * requires him to keep for five years, and a Category IV violation is the
 * consequence. So the presence of ANY real trade turns the reset from a
 * convenience into an act that needs a named, recorded acknowledgement.
 *
 * `acknowledgedRetention` must come from the owner in person — a typed
 * confirmation naming the rule. It is not a default, and no code path may
 * supply it on his behalf.
 */
export function mayReset(
  evidence: TradeEvidence,
  acknowledgedRetention: boolean,
): ResetPermission {
  const bits: string[] = [];
  if (evidence.completedOrders > 0) bits.push(`${evidence.completedOrders} completed sale(s)`);
  if (evidence.ccrsBatches > 0) bits.push(`${evidence.ccrsBatches} CCRS file(s)`);
  if (evidence.exciseReturnsFiled > 0) bits.push(`${evidence.exciseReturnsFiled} filed excise return(s)`);
  if (evidence.postedJournals > 0) bits.push(`${evidence.postedJournals} posted journal entr(ies)`);

  if (bits.length === 0) {
    return {
      allowed: true,
      note: "No completed sales, no CCRS files, no filed returns and no posted journal entries. Nothing here looks like real trade, so this is still a rehearsal and the reset is safe to run.",
    };
  }

  if (!acknowledgedRetention) {
    return {
      allowed: false,
      code: "RETENTION_NOT_ACKNOWLEDGED",
      message:
        `Refusing to wipe: this database contains ${bits.join(", ")}. ` +
        `${RETENTION_CITE} requires records to be kept for a ${RETENTION_YEARS}-year period and produced ` +
        `for the LCB on request. Export everything first, then confirm you have done so and that you ` +
        `accept these records are being destroyed.`,
    };
  }

  return {
    allowed: true,
    note:
      `Proceeding with ${bits.join(", ")} present, on the owner's explicit ${RETENTION_CITE} ` +
      `acknowledgement. This is recorded in the audit log.`,
  };
}

// ───────────────────────────────────────────────────────────────────────────────
// §6  WHAT THE OWNER READS BEFORE HE PRESSES IT
// ───────────────────────────────────────────────────────────────────────────────

export type ResetBriefing = {
  readonly headline: string;
  readonly wipeCount: number;
  readonly keepCount: number;
  readonly paragraphs: readonly string[];
};

/**
 * The plain-English briefing. He said "I am a visual learner" and asked to see
 * what a thing does rather than be told it works, so the counts are real counts
 * taken from the plan, not prose.
 */
export function describeResetPlan(plan: ResetPlan): ResetBriefing {
  if (!plan.ok) {
    return {
      headline: "The factory reset is NOT ready to run.",
      wipeCount: 0,
      keepCount: 0,
      paragraphs: [
        "Something in the schema is not accounted for, so the reset refuses to run rather than guess. Guessing would either destroy real records or leave test numbers on your books.",
        ...plan.refusals.map((r) => `${r.code}: ${r.detail}`),
      ],
    };
  }

  return {
    headline: `This will empty ${plan.wipe.length} tables and leave ${plan.keep.length} alone.`,
    wipeCount: plan.wipe.length,
    keepCount: plan.keep.length,
    paragraphs: [
      "Emptied: everything that records something that happened — your test sales, test inventory, test deliveries, test payroll, test bank and ATM activity, and every journal entry on the books. When it finishes, your trial balance is blank and every report reads zero.",
      "Left alone: everything that describes your business rather than recording an event — your chart of accounts, the four entities, the shareholder register, tax rates, licence details, settings, saved integration keys, the cannabis knowledge base, your curated catalogue, vendors, brands, website content, your staff and your own login.",
      "Two things are kept on purpose that you might expect to be wiped. The audit log stays, because it is the record that the reset happened at all, and erasing it would erase the evidence. Your saved integration credentials stay, because wiping them would send you hunting through hidden Vercel keys — the exact job you said you did not want to do.",
      "Your connections are also kept, so a rehearsal never costs you a re-link: the bank and card links from Plaid including which account you marked main, ATM and credit; the ATM portal login, terminal and discovered reports; your crypto wallets and the rules and confirmations you set; and the loan terms you typed in by hand. What those connections FETCHED is still erased — every bank transaction, ATM settlement, cash load, wallet balance and loan payment goes. Because the history is erased, the reset also rewinds each connection's sync position back to the beginning, so the next sync downloads the full history again instead of resuming past it and leaving a permanent hole.",
      `One limit: once you have made a real sale, filed a real return, or posted a real journal entry, ${RETENTION_CITE} requires those records for a ${RETENTION_YEARS}-year period. The reset will then refuse until you export everything and confirm in writing that you accept the destruction.`,
      `Three things this cannot reach, because it works table by table. ${RESET_BLIND_SPOTS.map((b) => b.limit).join(" ")} None of the three can put a wrong number on a report or a tax form.`,
    ],
  };
}

// ───────────────────────────────────────────────────────────────────────────────
// §7  SELF-TESTS
// ───────────────────────────────────────────────────────────────────────────────

/** The RPC the reset button MUST call. Anything else is D-64. */
export const CURRENT_RESET_RPC = "gl_factory_reset";

/** The read-only evidence probe shown before anything is destroyed. */
export const RESET_PREVIEW_RPC = "gl_factory_reset_preview";

/** The post-reset verification that returns ONLY problems. */
export const RESET_AUDIT_RPC = "gl_audit_factory_reset";

/**
 * The superseded function. Retained as a NAME so tests can assert it is gone
 * from the call path. Migrations 0069/0097/0140 still define it, and dropping
 * a function the owner may already have applied is not this slice's business —
 * but nothing in the application may route to it.
 *
 * D-64, measured from disk on 2026-09-10 BEFORE any change was made:
 *
 *   src/app/admin/settings/reset/page.tsx
 *     -> resetOperationalDataAction()            settings/actions.ts:194
 *     -> resetOperationalData()                  lib/admin/reset-service.ts:49
 *     -> supabase.rpc("reset_operational_data")  <- the 0069/0097/0140 one
 *
 *   and `gl_factory_reset` appeared in ZERO lines of application code.
 *
 * So the D-62 fix was written, tested, merged — and never connected. The
 * button ran the stale function, which deletes 66 tables; the core says 138.
 * SEVENTY-TWO tables would have survived a "factory reset", including the
 * whole general ledger (gl_journals, gl_journal_lines, gl_periods,
 * gl_audit_events, gl_opening_balances, gl_bank_matches,
 * gl_bank_reconciliations, gl_override_log, gl_payroll_allocations,
 * gl_template_changes, gl_account_proposals, gl_classification_suggestions)
 * and the year-to-date payroll figures a W-2 is computed from (pay_periods,
 * payroll_ytd_accumulators, sick_leave_ledger, sick_leave_requests).
 *
 * The owner asked "will you confirm that we don't need to update the reset?"
 * The rules were current. The wiring was not.
 */
export const SUPERSEDED_RESET_RPC = "reset_operational_data";

/** The exact phrase migration 0209 compares against. Case and spacing matter. */
export const RESET_CONFIRM_PHRASE = "ERASE ALL TEST DATA";

/**
 * Does a typed phrase satisfy the door?
 *
 * The SQL compares `btrim(confirm_phrase) <> 'ERASE ALL TEST DATA'`: it trims
 * surrounding whitespace and is otherwise EXACT — it does not upper-case. The
 * superseded action upper-cased before comparing, so mirroring that here would
 * accept "erase all test data" in the browser and then be refused by the
 * database. The UI must reject exactly what the database rejects, or the owner
 * gets an opaque server error instead of a hint.
 */
export function confirmPhraseAccepted(typed: string): boolean {
  return (typed ?? "").trim() === RESET_CONFIRM_PHRASE;
}

export type ResetRequestDecision =
  | { readonly proceed: false; readonly error: string }
  | { readonly proceed: true; readonly confirmPhrase: string; readonly acknowledgeRetention: boolean };

/**
 * Everything the reset server action decides, as one pure function.
 *
 * WHY THIS EXISTS. The mutation campaign for D-64 found two survivors: with
 * the phrase gate rewritten to `if (false)`, and with the post-reset audit
 * call deleted, the suite stayed green. Both tests could only inspect the
 * action's SOURCE TEXT, because a server action redirects and talks to the
 * database and cannot be executed in a unit test — and a test that greps for
 * an identifier cannot tell a live guard from a dead one. That is the same
 * lesson migration 0209's tests already record.
 *
 * Weakening the mutants was not an option. So the decision moved here, where
 * it can be RUN. The action keeps only the parts that genuinely need a server:
 * calling the RPC, writing the audit row, redirecting.
 *
 * `confirmPhrase` is returned rather than a boolean so the caller forwards the
 * ORIGINAL text to the database. Normalising it here would mean the app and
 * the database disagree about what was typed.
 */
export function evaluateResetRequest(input: {
  readonly typed: string;
  readonly attested: boolean;
}): ResetRequestDecision {
  if (!confirmPhraseAccepted(input.typed)) {
    return {
      proceed: false,
      error: `Nothing was deleted. To confirm, type exactly: ${RESET_CONFIRM_PHRASE}`,
    };
  }
  return {
    proceed: true,
    confirmPhrase: input.typed,
    acknowledgeRetention: input.attested === true,
  };
}

/**
 * The line the owner reads after a reset — including any problem the post-reset
 * audit found.
 *
 * Pure so the "did it actually verify the result?" question is answered by
 * executing a function rather than by grepping for a function name.
 */
export function summariseResetOutcome(input: {
  readonly totalRowsDeleted: number;
  readonly tablesEmptied: number;
  readonly problems: readonly { readonly problem: string; readonly detail: string }[];
}): string {
  let msg =
    `${input.totalRowsDeleted} row(s) removed across ${input.tablesEmptied} table(s), ` +
    `including the general ledger. Settings, chart of accounts, knowledge base, ` +
    `people and the audit log are untouched.`;
  if (input.problems.length > 0) {
    msg +=
      ` WARNING — the post-reset check found: ` +
      input.problems.map((p) => `${p.problem}: ${p.detail}`).join("; ");
  }
  return msg;
}

// ─── §6c  WHAT A TABLE-BY-TABLE RESET STRUCTURALLY CANNOT REACH ──────────────
//
// Every rule in this file names a table. That shape has three blind spots, and
// none of them is a defect in the rules — they are things a DELETE statement
// can never touch. They are declared here, and shown in the briefing, because
// an undisclosed limit is how someone concludes "the reset handles it" and is
// wrong on go-live morning.
//
// Each verified against migration 0209 on 2026-09-10:
//     grep -ci 'storage\.|bucket'            -> 0
//     grep -ci 'auth\.users'                 -> 0
//     grep -ci 'setval|restart identity'     -> 0

export type ResetBlindSpot = {
  readonly id: "STORAGE_OBJECTS" | "AUTH_USERS" | "SEQUENCES";
  /** What the reset does not do. */
  readonly limit: string;
  /** Whether it can put a wrong number on a report or a tax form. */
  readonly affectsBooks: boolean;
  /** What the owner should do about it, or why nothing is needed. */
  readonly action: string;
};

/**
 * WIPE tables holding a pointer INTO a storage bucket. When these rows are
 * deleted the bytes stay in the bucket with nothing referencing them. Found by
 * grepping the migrations for `storage_path` columns and classifying the owner
 * of each. `announcer_sounds` and `media_assets` also hold paths but are KEEP,
 * so they are not orphaned and are not listed.
 */
export const WIPE_TABLES_WITH_STORAGE_POINTERS = [
  "manifest_documents",
  "payroll_source_documents",
  "sage_import_uploads",
] as const;

/**
 * D-65, the second half. Keeping a connection while wiping the rows it fetched
 * creates a trap that is INVISIBLE until you go looking for missing history.
 *
 * Plaid's /transactions/sync is a cursor protocol: you send the cursor you
 * saved last time and Plaid replies with everything that changed SINCE it. It
 * never re-sends what it already gave you. `initSyncState` in
 * src/lib/plaid/sync-core.ts makes that explicit — a null or empty cursor means
 * "full history backfill", a saved cursor means "resume".
 *
 * So if plaid_items survives a reset with its `transactions_cursor` intact
 * while plaid_transactions is emptied, the next sync resumes from the end and
 * returns almost nothing. The transactions are gone from our database and Plaid
 * will not send them again. The screen shows a healthy, connected bank with no
 * transactions in it, and nothing anywhere reports an error.
 *
 * The reset therefore REWINDS the cursors on the connections it keeps. The
 * login survives; the reading position goes back to the beginning. crypto_wallets
 * has the same shape (crypto_sync_state.backfill_cursor), but that table is
 * WIPE, so deleting the row already rewinds it — no extra work, and this
 * constant records the difference rather than leaving it to be rediscovered.
 */
export const KEPT_CONNECTION_CURSOR_RESETS = [
  {
    table: "plaid_items",
    columns: ["transactions_cursor", "last_successful_sync"],
    why: "A kept cursor makes Plaid resume after the deleted transactions, so the wiped history would never come back and no error would say so.",
  },
  {
    table: "atm_connection",
    columns: ["last_sync_at", "last_error"],
    why: "The PAI sync re-pulls by date rather than by cursor, so this is bookkeeping rather than a correctness fix: it stops the screen claiming a successful sync that fetched data no longer present.",
  },
] as const;

export const RESET_BLIND_SPOTS: readonly ResetBlindSpot[] = [
  {
    id: "STORAGE_OBJECTS",
    limit:
      "Files already uploaded into the storage buckets are not deleted. Emptying manifest_documents, payroll_source_documents and sage_import_uploads removes the rows that point at them, so those files become unreferenced but still occupy the bucket.",
    affectsBooks: false,
    action:
      "Nothing is required for correctness: no report or tax form reads a bucket directly, and the rows that gave those files meaning are gone. Tidy the intake-docs, sage-imports and pos-raw buckets by hand in the Supabase dashboard if you want the space back.",
  },
  {
    id: "AUTH_USERS",
    limit:
      "Login accounts in Supabase's auth.users are not deleted. That is deliberate and consistent: employees and staff_profiles are both KEEP, so wiping the logins underneath them would leave staff rows pointing at people who can no longer sign in, and would lock you out of your own system.",
    affectsBooks: false,
    action:
      "Delete any throwaway test logins yourself under Authentication then Users. Keep your own, and keep anyone who will really work here.",
  },
  {
    id: "SEQUENCES",
    limit:
      "Auto-numbering counters are not restarted, so the next audit_logs id carries on from where the rehearsal left it rather than starting at 1.",
    affectsBooks: false,
    action:
      "Nothing to do. Every table with such a counter is either KEEP (audit_logs, media_usages, equipment_assets, where continuing is correct) or transient (discovery_*, announcer_queue, pos_sale_events, where the number is never shown to anyone). Order numbers are text and use no sequence, and gl_journal_sequences is KEPT ON PURPOSE so a real entry can never reuse a rehearsal entry's number.",
  },
];

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(`factory-reset-core self-test: ${msg}`);
}

export function __runFactoryResetCoreTests(): void {
  // An unknown table must REFUSE, not default.
  assert(classifyTable("some_table_nobody_wrote_a_rule_for") === null, "unknown table must not classify");

  const bad = buildResetPlan(["orders", "totally_new_table"]);
  assert(bad.ok === false, "unclassified table must refuse the plan");
  if (bad.ok === false) {
    assert(
      bad.refusals.some((r) => r.code === "UNCLASSIFIED_TABLE"),
      "must refuse with UNCLASSIFIED_TABLE",
    );
    // ...and it must ALSO refuse for every rule whose table is absent, which is
    // most of them in this two-table schema.
    assert(
      bad.refusals.some((r) => r.code === "RULE_FOR_MISSING_TABLE"),
      "must refuse for rules whose tables are absent",
    );
  }

  // The ledger must be WIPE, by family, with no per-table rule needed.
  for (const t of ["gl_journals", "gl_journal_lines", "gl_periods", "gl_audit_events"]) {
    const c = classifyTable(t);
    assert(c !== null && c.disposition === "WIPE", `${t} must be WIPE`);
  }

  // The things that would break the app or lose his work must be KEEP.
  for (const t of ["gl_accounts", "gl_entities", "gl_shareholders"]) {
    const c = classifyTable(t);
    assert(c !== null, `${t} must classify`);
  }
  for (const t of ["staff_profiles", "employees", "company_profile", "audit_logs", "kb_strains"]) {
    const c = classifyTable(t);
    assert(c !== null && c.disposition === "KEEP", `${t} must be KEEP`);
  }

  // Specific rules beat family rules.
  const auditLogs = classifyTable("audit_logs");
  assert(auditLogs !== null && auditLogs.source === "table", "audit_logs must match a table rule");

  // Retention: no trade → allowed without acknowledgement.
  const quiet = mayReset(
    { completedOrders: 0, ccrsBatches: 0, exciseReturnsFiled: 0, postedJournals: 0 },
    false,
  );
  assert(quiet.allowed === true, "an untraded database may reset freely");

  // Each kind of trade evidence must independently block.
  const kinds: (keyof TradeEvidence)[] = [
    "completedOrders",
    "ccrsBatches",
    "exciseReturnsFiled",
    "postedJournals",
  ];
  for (const k of kinds) {
    const ev: TradeEvidence = {
      completedOrders: 0,
      ccrsBatches: 0,
      exciseReturnsFiled: 0,
      postedJournals: 0,
      ...{ [k]: 1 },
    };
    const blocked = mayReset(ev, false);
    assert(blocked.allowed === false, `${k} alone must block the reset`);
    if (blocked.allowed === false) {
      assert(blocked.code === "RETENTION_NOT_ACKNOWLEDGED", `${k} must refuse for retention`);
      assert(blocked.message.includes("5-year"), `${k} refusal must state the five-year period`);
    }
    const acked = mayReset(ev, true);
    assert(acked.allowed === true, `${k} must be overridable by the owner`);
  }

  // Every rule must carry a real reason.
  for (const r of TABLE_RULES) {
    assert(r.because.trim().length >= 20, `rule for ${r.table} needs a real reason`);
  }
  for (const f of FAMILY_RULES) {
    assert(f.because.trim().length >= 20, `family rule ${f.prefix} needs a real reason`);
  }

  // The briefing must never claim readiness for a refusing plan.
  const briefing = describeResetPlan(bad);
  assert(briefing.wipeCount === 0, "a refusing plan must not report a wipe count");
  assert(/NOT ready/.test(briefing.headline), "a refusing plan must say so");

  // ── D-65: the connections must outlive a rehearsal ────────────────────────
  // Each of these lives in a WIPE family, so KEEP can only come from a specific
  // rule. Checking `source` proves the decision was made, not inherited.
  for (const t of ["atm_connection", "plaid_items", "plaid_accounts"]) {
    const c = classifyTable(t);
    assert(c?.disposition === "KEEP", `${t} must survive the reset`);
    assert(c?.source === "table", `${t} must be KEEP by an explicit rule, not a family default`);
  }
  assert(classifyTable("manual_loans")?.disposition === "KEEP", "hand-entered loan terms must survive");

  // ...but the activity those connections produced must still be destroyed,
  // or "keep the connection" would quietly become "keep the test data".
  for (const t of ["plaid_transactions", "atm_settlements", "crypto_balances", "manual_loan_payments"]) {
    assert(classifyTable(t)?.disposition === "WIPE", `${t} is activity and must be wiped`);
  }

  // Every cursor entry must name a KEPT table and carry a real reason.
  for (const entry of KEPT_CONNECTION_CURSOR_RESETS) {
    assert(
      classifyTable(entry.table)?.disposition === "KEEP",
      `${entry.table} has a cursor rewind but is not kept — the rewind would be pointless`,
    );
    assert(entry.columns.length > 0, `${entry.table} must name the columns to rewind`);
    assert(entry.why.trim().length >= 40, `${entry.table} cursor rewind needs a real reason`);
  }
}

/**
 * BK5 (owner, 2026-12-12): "now that we have a proven system, I no longer want that
 * feature available to be accidentally used and wipe me out." The factory reset is
 * LOCKED. It runs only when the deployment sets FACTORY_RESET_UNLOCK=on, and
 * migration 0385 also revokes the database functions from every API role, so both
 * locks must be undone on purpose. Pure: the env value is passed in.
 */
export function factoryResetUnlocked(envValue: string | undefined): boolean {
  return (envValue ?? "").trim().toLowerCase() === "on";
}
export const FACTORY_RESET_LOCKED_MESSAGE =
  "The factory reset is locked. Greenway is live, so wiping data is switched off. Nothing was deleted.";
