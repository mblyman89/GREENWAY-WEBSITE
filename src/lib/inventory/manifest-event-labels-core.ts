/**
 * src/lib/inventory/manifest-event-labels-core.ts  (S29, pure)
 *
 * One human label and one group for every `manifest_events.event_type` the
 * app writes. Before S29 the timeline printed the raw type with `_` → " "
 * ("vendor bill refused") and truncated the note, so a refusal from the
 * books looked like any other line. The Accounting tab (S29) reads the
 * "accounting" group; ManifestTimeline groups by it.
 *
 * Writers (verified by grep, pinned by tests/compliance/s29-accounting-tab):
 *   intake/actions.ts             vendor_bill_posted/refused/skipped,
 *                                 vendor_bill_migration_stock, receipt_migration_stock (R50 S2a),
 *                                 sample_cap_vendor_notified,
 *                                 receipt_posted/receipt_refused (S29)
 *   intake-store.ts               rejected, vendor_link, sample_cap_block,
 *                                 accepted/rejected/partially_accepted (finalize),
 *                                 draft_seed_error, kb_writeback_error,
 *                                 po_auto_receive, menu_auto_carry, note,
 *                                 in_transit/received (lifecycle), transport,
 *                                 invoice_number_override,
 *                                 invoice_number_detected (R26)
 *   inbound-store.ts              coa_attach / coa_attach_incomplete (Fix
 *                                 Phase 3.1a; named constants in coa-bundle-core)
 *   intake/actions.ts             coa_reread, coa_linked_by_hand (Fix Phase 3.1a)
 *   intake-store.ts               count_short / count_short_cleared (Fix Phase
 *                                 3.1; named constants in intake-count-core)
 *   intake-store.ts               lot_insert_failed (Fix Phase 3.2b, F-04-11;
 *                                 named constant in intake-staging-core)
 *   import-service.ts             accepted (Cultivera migration)
 *   po-link-store.ts              po_link
 *   kb-link-store.ts              kb_link
 *   manifest-kb-bridge.ts         kb_writeback
 *   vendor-goldminer-store.ts     vendor_goldminer
 *   intake-menu-staging.ts        menu_carry_forward_incomplete,
 *                                 menu_publish_held_for_fact_review,
 *                                 menu_publish_held_for_cutover,
 *                                 menu_auto_publish, menu_auto_publish_failed,
 *                                 menu_published_some_withheld (R27)
 *
 * An UNKNOWN type (a future writer) never breaks the page: it falls back to
 * the old humanised text in the "delivery" group — and the compliance test
 * fails CI so a label gets written.
 */

export type ManifestEventGroup = "delivery" | "menu" | "accounting" | "kb";

export type ManifestEventLabel = {
  label: string;
  group: ManifestEventGroup;
  /** A refusal / failure — rendered in the attention tone, never hidden. */
  problem: boolean;
};

/** Every known type → label. Keys are exactly the strings the writers use. */
export const MANIFEST_EVENT_LABELS: Readonly<Record<string, ManifestEventLabel>> = {
  // Delivery lifecycle + finalize
  in_transit: { label: "Marked in transit", group: "delivery", problem: false },
  received: { label: "Marked received", group: "delivery", problem: false },
  accepted: { label: "Accepted", group: "delivery", problem: false },
  partially_accepted: { label: "Partially accepted", group: "delivery", problem: false },
  rejected: { label: "Rejected at the dock", group: "delivery", problem: false },
  sample_cap_block: { label: "Finalize refused \u00b7 sample cap", group: "delivery", problem: true },
  sample_cap_vendor_notified: { label: "Vendor told about the sample cap", group: "delivery", problem: false },
  vendor_link: { label: "Vendor linked", group: "delivery", problem: false },
  vendor_goldminer: { label: "Vendor profile filled from paperwork", group: "delivery", problem: false },
  po_link: { label: "Purchase order link", group: "delivery", problem: false },
  po_auto_receive: { label: "Purchase order received", group: "delivery", problem: false },
  transport: { label: "Transport details", group: "delivery", problem: false },
  // GW-095: written by invoice-adjustments-store at Finalize.
  invoice_total_typed: { label: "Invoice total checked by a person", group: "accounting", problem: false },
  invoice_number_override: { label: "Invoice # corrected", group: "delivery", problem: false },
  invoice_number_detected: { label: "Invoice # found in the documents", group: "delivery", problem: false },
  // R36 (migration 0255 dismiss_duplicate_manifest writes both).
  dismissed_duplicate: { label: "Dismissed as a duplicate row", group: "delivery", problem: false },
  duplicate_merged: { label: "Duplicate row dismissed \u00b7 its facts kept here", group: "delivery", problem: false },
  note: { label: "Note", group: "delivery", problem: false },
  // D215: a shipping-form label ("Vehicle ID", "Driver", ...) read into the vendor name, cut back to the real name.
  vendor_label_corrected: { label: "Vendor name corrected (matched to the original delivery)", group: "delivery", problem: false },
  vendor_label_healed: { label: "Vendor name cleaned (shipping-form label removed)", group: "delivery", problem: false },
  // Fix Phase 3.1a: emailed lab certificates attached to the delivery's lines.
  coa_attach: { label: "Lab results attached from the emailed COAs", group: "delivery", problem: false },
  coa_attach_incomplete: { label: "Lab results \u00b7 some lines still need a COA (or a name match to verify)", group: "delivery", problem: true },
  coa_reread: { label: "COAs re-read from this delivery\u2019s documents", group: "delivery", problem: false },
  coa_linked_by_hand: { label: "Lab result attached by hand", group: "delivery", problem: false },
  // Fix Phase 3.1 (G-16): a line counted short at the dock ("18 of 20"); named constants in intake-count-core.
  count_short: { label: "Counted short at the dock (the rest refused)", group: "delivery", problem: false },
  count_short_cleared: { label: "Short count removed", group: "delivery", problem: false },
  // Fix Phase 3.2b (F-04-11): a line of the vendor's manifest did not save at staging (intake-staging-core).
  lot_insert_failed: { label: "Staging \u00b7 line(s) did not save (not on this screen; decide before Finalize)", group: "delivery", problem: true },
  // Menu
  draft_seed_error: { label: "Onboarding drafts failed", group: "menu", problem: true },
  menu_auto_carry: { label: "Menu update", group: "menu", problem: false },
  menu_auto_publish: { label: "Published to the live menu", group: "menu", problem: false },
  menu_auto_publish_failed: { label: "Automatic publish didn\u2019t finish", group: "menu", problem: true },
  menu_publish_held_for_fact_review: { label: "Menu update held \u00b7 fact check", group: "menu", problem: true },
  // R27: the delivery published, but products whose facts are not set stayed off.
  menu_published_some_withheld: { label: "Published \u00b7 some products kept off until facts are set", group: "menu", problem: true },
  menu_publish_held_for_cutover: { label: "Menu update held \u00b7 cutover", group: "menu", problem: true },
  menu_carry_forward_incomplete: { label: "Menu update not built \u00b7 live menu unreadable", group: "menu", problem: true },
  // S32: the match review (intake/[id]/match) - who chose where a look-alike product belongs.
  merge_decision_saved: { label: "Look-alike product \u00b7 choice saved", group: "menu", problem: false },
  merge_decision_forgotten: { label: "Look-alike product \u00b7 choice forgotten", group: "menu", problem: false },
  // Knowledge base
  kb_link: { label: "Knowledge base link", group: "kb", problem: false },
  kb_writeback: { label: "Promoted to the knowledge base", group: "kb", problem: false },
  kb_writeback_error: { label: "Knowledge base update failed", group: "kb", problem: true },
  // Accounting (books-81 receipt, books-83 vendor bill)
  receipt_posted: { label: "Books \u00b7 goods receipt recorded", group: "accounting", problem: false },
  receipt_refused: { label: "Books \u00b7 goods receipt not posted", group: "accounting", problem: true },
  vendor_bill_posted: { label: "Books \u00b7 vendor bill recorded", group: "accounting", problem: false },
  vendor_bill_refused: { label: "Books \u00b7 vendor bill not posted", group: "accounting", problem: true },
  vendor_bill_skipped: { label: "Books \u00b7 no vendor bill (nothing activated)", group: "accounting", problem: false },
  // R50 S2a (§1.4): Cultivera migration stock is in the opening balance, never a purchase.
  receipt_migration_stock: { label: "Books \u00b7 no goods receipt (stock moved from Cultivera)", group: "accounting", problem: false },
  vendor_bill_migration_stock: { label: "Books \u00b7 no vendor bill (stock moved from Cultivera, already paid)", group: "accounting", problem: false },
};

/** Service codes that mean "this is migration stock" (receipt-service / vendor-bill-service). */
export const MIGRATION_STOCK_CODES: readonly string[] = Object.freeze(["RECEIPT_MIGRATION_STOCK", "BILL_MIGRATION_STOCK"]);

/** The old rendering, kept as the fallback for an unknown type. */
function humanise(eventType: string): string {
  const t = eventType.replace(/_/g, " ").trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : "Event";
}

export function labelForEvent(eventType: string): ManifestEventLabel {
  const known = Object.prototype.hasOwnProperty.call(MANIFEST_EVENT_LABELS, eventType)
    ? MANIFEST_EVENT_LABELS[eventType]
    : undefined;
  return known ?? { label: humanise(eventType), group: "delivery", problem: false };
}

export function isKnownEventType(eventType: string): boolean {
  return Object.prototype.hasOwnProperty.call(MANIFEST_EVENT_LABELS, eventType);
}

/** Timeline section order and titles. Accounting renders collapsed. */
export const MANIFEST_EVENT_GROUPS: readonly { key: ManifestEventGroup; title: string; collapsed: boolean }[] = [
  { key: "delivery", title: "Delivery", collapsed: false },
  { key: "menu", title: "Menu", collapsed: false },
  { key: "kb", title: "Knowledge base", collapsed: false },
  { key: "accounting", title: "Books", collapsed: true },
];

export type LabelledEvent<E> = E & { label: ManifestEventLabel };

/** Split events into the groups above, keeping each group's input order; empty groups dropped. */
export function groupManifestEvents<E extends { event_type: string }>(
  events: readonly E[],
): { key: ManifestEventGroup; title: string; collapsed: boolean; events: LabelledEvent<E>[] }[] {
  return MANIFEST_EVENT_GROUPS.map((g) => ({
    ...g,
    events: events
      .map((e) => ({ ...e, label: labelForEvent(e.event_type) }))
      .filter((e) => e.label.group === g.key),
  })).filter((g) => g.events.length > 0);
}

/** Only the books events, for the Accounting tab (input order kept). */
export function accountingEvents<E extends { event_type: string }>(events: readonly E[]): LabelledEvent<E>[] {
  return events
    .map((e) => ({ ...e, label: labelForEvent(e.event_type) }))
    .filter((e) => e.label.group === "accounting");
}

/**
 * The receipt timeline row the lifecycle action writes (S29.2): ok →
 * receipt_posted, refusal → receipt_refused, with "CODE: message". A thrown
 * error is a refusal with the error text. Pure so the exact strings are pinned.
 */
export function receiptEventFor(
  booked: { ok: boolean; code: string; message: string } | { thrown: string },
): { eventType: "receipt_posted" | "receipt_refused" | "receipt_migration_stock"; note: string } {
  if ("thrown" in booked) {
    return {
      eventType: "receipt_refused",
      note: `The delivery was marked received, but the books could not be updated: ${booked.thrown}`.slice(0, 2000),
    };
  }
  if (!booked.ok && booked.code === "RECEIPT_MIGRATION_STOCK") {
    return { eventType: "receipt_migration_stock", note: `${booked.code}: ${booked.message}`.slice(0, 2000) };
  }
  return {
    eventType: booked.ok ? "receipt_posted" : "receipt_refused",
    note: `${booked.code}: ${booked.message}`.slice(0, 2000),
  };
}

export type BooksStepState = "none" | "posted" | "refused" | "skipped" | "migration";

/** True when a books result is the migration-stock refusal (not a problem, nothing to retry). */
export function isMigrationStockResult(r: { ok: boolean; code: string }): boolean {
  return !r.ok && MIGRATION_STOCK_CODES.includes(r.code);
}

/**
 * Where each books step stands for this delivery, from the durable timeline
 * (not the URL): the LATEST event of each family wins, because both wires are
 * idempotent per manifest and a later success supersedes an earlier refusal.
 * `open` counts families whose latest word is a refusal: the Accounting tab
 * badge. A stale refusal that was later fixed is history, not a to-do.
 */
export function accountingStatus(
  events: readonly { event_type: string }[],
): { receipt: BooksStepState; bill: BooksStepState; open: number } {
  let receipt: BooksStepState = "none";
  let bill: BooksStepState = "none";
  for (const e of events) {
    if (e.event_type === "receipt_posted") receipt = "posted";
    else if (e.event_type === "receipt_refused") receipt = "refused";
    else if (e.event_type === "vendor_bill_posted") bill = "posted";
    else if (e.event_type === "vendor_bill_refused") bill = "refused";
    else if (e.event_type === "vendor_bill_skipped") bill = "skipped";
    else if (e.event_type === "receipt_migration_stock") receipt = "migration";
    else if (e.event_type === "vendor_bill_migration_stock") bill = "migration";
  }
  const open = (receipt === "refused" ? 1 : 0) + (bill === "refused" ? 1 : 0);
  return { receipt, bill, open };
}

/**
 * R19 (bible S19.18): should the Accounting tab wear its quiet "needs
 * attention" cue? Yes when the durable timeline still has a refused step
 * (`open` from accountingStatus) OR this very redirect carried a refusal
 * (`booksError`, before the event row is read back). Never auto-opens the tab.
 */
export function booksNeedsAttention(open: number, booksError: string | null | undefined): boolean {
  if (Number.isFinite(open) && open > 0) return true;
  return typeof booksError === "string" && booksError.trim().length > 0;
}

/**
 * One line per books step for the Accounting tab. "Recorded", never
 * "posted": submitJournal creates a draft and posts only when the database
 * agrees (posting-service.ts submitJournal), so a success can be a draft
 * waiting for the owner. Honest about what this page knows.
 */
export function booksStepText(step: "receipt" | "bill", state: BooksStepState): string {
  const name = step === "receipt" ? "Goods receipt" : "Vendor bill";
  if (state === "posted") return `${name}: recorded in the books (it may be waiting as a draft for the owner).`;
  if (state === "refused") return `${name}: not recorded yet \u2014 see the reason below.`;
  if (state === "skipped") return `${name}: none needed \u2014 nothing was activated, so nothing is owed.`;
  if (state === "migration") {
    return step === "receipt"
      ? `${name}: none needed \u2014 this stock moved over from Cultivera and is counted once, in the opening inventory balance.`
      : `${name}: none needed \u2014 this stock moved over from Cultivera and was paid for before the switch.`;
  }
  return step === "receipt"
    ? `${name}: not attempted yet \u2014 it is recorded when the delivery is finalized (R31: finalize also marks it received).`
    : `${name}: not attempted yet \u2014 it is recorded when the delivery is finalized.`;
}

/**
 * The `?books=<code>` success line (the wire passes the service code). Unknown
 * codes get the generic line rather than a guess.
 */
export function booksResultText(code: string): string {
  if (code === "RECEIPT_OK") {
    return "Books: goods receipt recorded for this delivery. It is keyed to this manifest, so it can never be recorded twice.";
  }
  if (code === "BILL_OK") {
    return "Books: vendor bill recorded for this delivery. It is keyed to this manifest, so it can never be recorded twice.";
  }
  if (code === "RECEIPT_MIGRATION_STOCK" || code === "BILL_MIGRATION_STOCK") {
    return "Books: nothing recorded, on purpose. This stock moved over from Cultivera; it was paid for before the switch and is counted once, in the opening inventory balance.";
  }
  return "Books: recorded for this delivery.";
}

/**
 * What the operator can do about a refusal, from facts on the page only.
 * R31: "Mark received" is no longer a separate button; Finalize marks the
 * delivery received and records the goods receipt (idempotent per manifest).
 * So while the delivery is still in progress the retry IS the finalize. After
 * finalize there is no retry button on this page, so the copy does not
 * promise one.
 */
export function booksRefusalNextStep(inProgress: boolean): string {
  return inProgress
    ? "Fix the reason, then finalize \u2014 Finalize records the goods receipt, and the entry is keyed to this manifest, so it can never be recorded twice."
    : "Nothing was recorded, so no number is wrong. The reason above says what has to change; the owner follows it up in the books.";
}

// ---------------------------------------------------------------------------
// Self-tests (house pattern)
// ---------------------------------------------------------------------------

export function __runManifestEventLabelsCoreTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (cond: unknown, what: string) => {
    if (cond) passed += 1;
    else {
      failed += 1;
      console.error(`manifest-event-labels-core self-test FAILED: ${what}`);
    }
  };

  ok(labelForEvent("vendor_bill_refused").label === "Books \u00b7 vendor bill not posted", "bible S29.4 copy");
  ok(labelForEvent("vendor_bill_refused").group === "accounting" && labelForEvent("vendor_bill_refused").problem, "refusal is accounting + problem");
  ok(labelForEvent("vendor_bill_posted").group === "accounting" && !labelForEvent("vendor_bill_posted").problem, "posted not a problem");
  ok(labelForEvent("vendor_bill_skipped").group === "accounting", "skipped is accounting");
  ok(labelForEvent("receipt_posted").group === "accounting" && labelForEvent("receipt_refused").problem, "receipt pair");
  ok(labelForEvent("menu_publish_held_for_fact_review").group === "menu", "fact-review hold is menu");
  ok(labelForEvent("menu_publish_held_for_cutover").group === "menu", "cutover hold is menu");
  ok(labelForEvent("kb_writeback_error").group === "kb" && labelForEvent("kb_writeback_error").problem, "kb error");
  ok(labelForEvent("received").group === "delivery" && labelForEvent("received").label === "Marked received", "lifecycle label");
  ok(labelForEvent("partially_accepted").label === "Partially accepted", "finalize label");
  // Unknown → humanised, delivery, never a problem claim.
  const u = labelForEvent("some_new_thing");
  ok(u.label === "Some new thing" && u.group === "delivery" && !u.problem, "unknown falls back");
  ok(labelForEvent("").label === "Event", "empty type");
  ok(labelForEvent("toString").label === "ToString" && !isKnownEventType("toString"), "prototype keys are not labels");
  ok(isKnownEventType("po_link") && !isKnownEventType("po_links"), "isKnownEventType exact");
  // Every label has text and a valid group.
  const groups = new Set(MANIFEST_EVENT_GROUPS.map((g) => g.key));
  ok(Object.values(MANIFEST_EVENT_LABELS).every((l) => l.label.length > 0 && groups.has(l.group)), "every label valid");
  // R26 pin update (on purpose): +invoice_number_detected (migration 0245 writer).
  // R27 pin update (on purpose): +menu_published_some_withheld (intake-menu-staging writer).
  // R36 pin update (on purpose): +dismissed_duplicate, +duplicate_merged (0255 SQL writer).
  // Fix Phase 3.1a pin update (on purpose): +coa_attach, +coa_attach_incomplete, +coa_reread, +coa_linked_by_hand.
  // Fix Phase 3.1 pin update (on purpose): +count_short, +count_short_cleared.
  // Fix Phase 3.2b pin update (on purpose): +lot_insert_failed.
  ok(Object.keys(MANIFEST_EVENT_LABELS).length === 47, "47 known types (GW-095 adds invoice_total_typed; D215 adds vendor_label_corrected + vendor_label_healed; R36 adds dismissed_duplicate + duplicate_merged; R50 S2a adds the two migration-stock rows; Fix 3.1a adds the four COA rows; Fix 3.1 adds the two dock-count rows; Fix 3.2b adds lot_insert_failed)");
  ok(labelForEvent("lot_insert_failed").problem && labelForEvent("lot_insert_failed").group === "delivery", "Fix 3.2b: a line that did not save is a delivery problem");
  ok(isKnownEventType("count_short") && isKnownEventType("count_short_cleared") && !labelForEvent("count_short").problem && labelForEvent("count_short").group === "delivery", "Fix 3.1 dock count: known delivery labels, not problems");
  ok(labelForEvent("coa_attach_incomplete").problem && !labelForEvent("coa_attach").problem && labelForEvent("coa_attach").group === "delivery", "Fix 3.1a COA attach: incomplete is a delivery problem, complete is not");
  ok(isKnownEventType("dismissed_duplicate") && isKnownEventType("duplicate_merged") && !labelForEvent("dismissed_duplicate").problem, "R36 dismiss events are known, non-problem delivery labels");
  ok(labelForEvent("menu_published_some_withheld").group === "menu" && labelForEvent("menu_published_some_withheld").problem, "R27 withheld publish is a menu problem (products still need facts)");
  ok(isKnownEventType("invoice_number_detected") && labelForEvent("invoice_number_detected").label === "Invoice # found in the documents" && labelForEvent("invoice_number_detected").group === "delivery" && !labelForEvent("invoice_number_detected").problem, "R26 invoice # found is a known delivery, non-problem label");

  // Grouping keeps order, drops empties, accounting collapsed + last.
  const ev = [
    { id: "1", event_type: "received" },
    { id: "2", event_type: "vendor_bill_refused" },
    { id: "3", event_type: "menu_auto_publish" },
    { id: "4", event_type: "accepted" },
    { id: "5", event_type: "receipt_posted" },
  ];
  const g = groupManifestEvents(ev);
  ok(g.map((x) => x.key).join(",") === "delivery,menu,accounting", "groups in order, kb dropped");
  ok(g[0].events.map((e) => e.id).join(",") === "1,4", "delivery keeps input order");
  ok(g[2].collapsed === true && g[0].collapsed === false, "books collapsed only");
  ok(g[2].events.map((e) => e.id).join(",") === "2,5", "books events");
  ok(groupManifestEvents([]).length === 0, "no events no groups");
  ok(accountingEvents(ev).map((e) => e.id).join(",") === "2,5", "accountingEvents filter");
  ok(accountingEvents(ev)[0].label.problem === true, "labels attached");

  // Receipt event strings.
  const a = receiptEventFor({ ok: true, code: "RECEIPT_OK", message: "Posted." });
  ok(a.eventType === "receipt_posted" && a.note === "RECEIPT_OK: Posted.", "ok receipt");
  const b = receiptEventFor({ ok: false, code: "RECEIPT_NO_LOTS", message: "No lots." });
  ok(b.eventType === "receipt_refused" && b.note === "RECEIPT_NO_LOTS: No lots.", "refused receipt");
  const c = receiptEventFor({ thrown: "boom" });
  ok(c.eventType === "receipt_refused" && c.note.endsWith("could not be updated: boom"), "thrown receipt");
  ok(receiptEventFor({ ok: false, code: "X", message: "m".repeat(3000) }).note.length === 2000, "note capped");

  // accountingStatus: latest per family wins; open counts live refusals.
  const s0 = accountingStatus([]);
  ok(s0.receipt === "none" && s0.bill === "none" && s0.open === 0, "status empty");
  const s1 = accountingStatus([{ event_type: "receipt_refused" }, { event_type: "vendor_bill_refused" }]);
  ok(s1.receipt === "refused" && s1.bill === "refused" && s1.open === 2, "two open refusals");
  const s2 = accountingStatus([{ event_type: "receipt_refused" }, { event_type: "receipt_posted" }]);
  ok(s2.receipt === "posted" && s2.open === 0, "later success clears refusal");
  const s3 = accountingStatus([{ event_type: "receipt_posted" }, { event_type: "receipt_refused" }]);
  ok(s3.receipt === "refused" && s3.open === 1, "later refusal reopens");
  const s4 = accountingStatus([{ event_type: "vendor_bill_skipped" }, { event_type: "received" }]);
  ok(s4.bill === "skipped" && s4.receipt === "none" && s4.open === 0, "skipped is not open");
  const s5 = accountingStatus([{ event_type: "vendor_bill_refused" }, { event_type: "vendor_bill_posted" }]);
  ok(s5.bill === "posted" && s5.open === 0, "bill success clears");

  // Copy helpers: honest, never "posted", never a promise the page can't keep.
  ok(booksStepText("receipt", "posted").startsWith("Goods receipt: recorded"), "step posted");
  ok(!/posted/i.test(booksStepText("bill", "posted")), "never says posted");
  ok(booksStepText("bill", "skipped").includes("nothing is owed"), "step skipped");
  ok(booksStepText("receipt", "refused").includes("not recorded yet"), "step refused");
  ok(booksStepText("receipt", "none").includes("finalized") && booksStepText("bill", "none").includes("finalized"), "step none (R31: receipt rides finalize)");
  ok(booksResultText("RECEIPT_OK").includes("goods receipt") && booksResultText("BILL_OK").includes("vendor bill"), "result by code");
  ok(booksResultText("WHATEVER") === "Books: recorded for this delivery.", "unknown code generic");
  ok(booksRefusalNextStep(true).includes("then finalize") && !booksRefusalNextStep(true).includes("Mark received"), "in progress retry is the finalize (R31)");
  ok(!/finali[sz]e again|re-?finali/i.test(booksRefusalNextStep(false)), "no false re-finalize promise");

  // R50 S2a: migration stock is its own quiet state, never an open refusal.
  const m1 = receiptEventFor({ ok: false, code: "RECEIPT_MIGRATION_STOCK", message: "Opening balance." });
  ok(m1.eventType === "receipt_migration_stock" && m1.note === "RECEIPT_MIGRATION_STOCK: Opening balance.", "migration receipt event");
  ok(receiptEventFor({ ok: true, code: "RECEIPT_MIGRATION_STOCK", message: "x" }).eventType === "receipt_posted", "ok wins over code");
  ok(receiptEventFor({ ok: false, code: "BILL_MIGRATION_STOCK", message: "x" }).eventType === "receipt_refused", "bill code is not a receipt migration");
  ok(isMigrationStockResult({ ok: false, code: "BILL_MIGRATION_STOCK" }) && isMigrationStockResult({ ok: false, code: "RECEIPT_MIGRATION_STOCK" }), "migration result both");
  ok(!isMigrationStockResult({ ok: true, code: "BILL_MIGRATION_STOCK" }) && !isMigrationStockResult({ ok: false, code: "BILL_POST_FAILED" }), "not migration result");
  const sm = accountingStatus([{ event_type: "receipt_migration_stock" }, { event_type: "vendor_bill_migration_stock" }]);
  ok(sm.receipt === "migration" && sm.bill === "migration" && sm.open === 0, "migration states not open");
  ok(labelForEvent("receipt_migration_stock").group === "accounting" && !labelForEvent("receipt_migration_stock").problem, "migration receipt label quiet");
  ok(labelForEvent("vendor_bill_migration_stock").group === "accounting" && !labelForEvent("vendor_bill_migration_stock").problem, "migration bill label quiet");
  ok(booksStepText("receipt", "migration").includes("opening inventory balance"), "migration receipt step text");
  ok(booksStepText("bill", "migration").includes("paid for before the switch"), "migration bill step text");
  ok(booksResultText("RECEIPT_MIGRATION_STOCK").startsWith("Books: nothing recorded, on purpose.") && booksResultText("BILL_MIGRATION_STOCK") === booksResultText("RECEIPT_MIGRATION_STOCK"), "migration banner never says recorded");

  // R19: booksNeedsAttention
  ok(booksNeedsAttention(0, undefined) === false, "attention: nothing open, no error");
  ok(booksNeedsAttention(1, undefined) === true, "attention: a refused step");
  ok(booksNeedsAttention(0, "no category") === true, "attention: a fresh refusal on the URL");
  ok(booksNeedsAttention(0, "   ") === false, "attention: blank error is not a refusal");
  ok(booksNeedsAttention(0, null) === false, "attention: null error");
  ok(booksNeedsAttention(Number.NaN, "") === false, "attention: NaN open is not open");
  ok(booksNeedsAttention(2, "x") === true, "attention: both");
  return { passed, failed };
}
