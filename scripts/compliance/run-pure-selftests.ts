/**
 * scripts/compliance/run-pure-selftests.ts
 *
 * Runs the embedded self-tests of the PURE compliance/money modules. Exits
 * non-zero on any failure. Run with:  npx tsx scripts/compliance/run-pure-selftests.ts
 */
import { __runReturnDeductionTests } from "@/lib/tax/return-deductions-core";
import { __runAccessoryBillTests } from "@/lib/accounting/accessory-bill-core";
import { __runInventoryCorrectionsTests } from "@/lib/accounting/inventory-corrections-core";
import { __runRefundCatchUpTests } from "@/lib/accounting/refund-catch-up-core";
import { __runOrderPricingTests } from "../../src/lib/orders/order-pricing-core";
import { __pinSaleDayForTests, __runSalesTaxScheduleCoreTests } from "../../src/lib/tax/sales-tax-schedule-core";
import { __runTaxBaseCoreTests } from "../../src/lib/reports/tax-base-core";
import { __runExciseReturnTests } from "../../src/lib/compliance/excise-return-core";
import { __runRefundJournalCoreTests } from "../../src/lib/accounting/refund-journal-core";
// SLICE T1 -- the ONE brand matcher. Registered here because "is this
// product on the brand sale?" used to be answered by five separate
// hand-rolled copies, two of which decide MONEY (the engine and the
// register). Pure: no I/O.
import { __runBrandMatchTests } from "../../src/lib/promotions/brand-match-core";
import { __runBrandResolveCoreTests } from "../../src/lib/inventory/brand-resolve-core";
import { __runPoReceiveCoreTests } from "../../src/lib/inventory/po-receive-core";
// SLICE C1 -- clearance / vendor-day markdowns. Registered here because the
// owner's rule ("those items are excluded from any and all other sales")
// had no representation in the engine at all: a markdown shallower than the
// day's deal was silently overridden. Pure: no I/O.
import { __runMarkdownLockTests } from "../../src/lib/promotions/markdown-lock-core";
import { __runClearanceTests } from "../../src/lib/promotions/clearance-core";
import { __runCountTimeTests } from "../../src/lib/inventory/count-time-core";
import { __runDiscountEngineTests } from "../../src/lib/promotions/discount-engine-core";
import { __runPromoGuardTests } from "../../src/lib/promotions/promo-guard-core";
import { __runPromotionSelectorTests } from "../../src/lib/promotions/promotion-selector-core";
import { __runPromotionSelectorAiTests } from "../../src/lib/promotions/promotion-selector-ai-core";
import { __runGuidedPromotionTests } from "../../src/lib/promotions/guided-promotion-core";
import { __runThursdayPlannerTests } from "../../src/lib/promotions/thursday-planner-core";
import { __runSalesLimitTests } from "../../src/lib/compliance/sales-limits-core";
// SLICE L1 -- the liquid VOLUME basis for WAC 314-55-095(1)(d)(i)(E). Pure: no
// DOM, no I/O. Registered here so CI proves the 2129.3 ml cap and the ml/L/fl oz
// parser on every push, even if the vitest mirror is ever renamed or skipped.
// Getting this wrong is a 72x over-sale (a 1.5 L bottle read as a 28 g unit).
// SLICE W1 -- the ONE weight-label parser, shared by the discount engines and
// the WAC 314-55-095 limit engine. Registered here because the two used to
// carry separate regexes and disagreed on 14 of 37 label shapes ("1/8 oz"
// read as 224 g on the discount side, granting a full-ounce tier to an
// eighth). Pure: no I/O.
import { __runWeightLabelTests } from "../../src/lib/compliance/weight-label-core";
// R33: lot strain/details push to the website, product's own lab terpenes, PDP size.
import { __runLotStrainPropagationCoreTests } from "../../src/lib/inventory/lot-strain-propagation-core";
import { __runLotDetailsPropagationCoreTests } from "../../src/lib/inventory/lot-details-propagation-core";
import { __runProductFactsOverlayCoreTests } from "../../src/lib/menu/product-facts-overlay-core";
import { __runPdpSizeCoreTests } from "../../src/lib/menu/pdp-size-core";
// R32: truthful price fine print, onboarding recall (type + strain), inventory onboarding join.
import { __runPriceExplainCoreTests } from "../../src/lib/inventory/price-explain-core";
import { __runOnboardingRecallCoreTests } from "../../src/lib/inventory/onboarding-recall-core";
import { __runLotOnboardingCoreTests } from "../../src/lib/inventory/lot-onboarding-core";
import { __runLotWebsiteCategoryTests } from "../../src/lib/inventory/lot-website-category-core";
import { __runInventoryMetricsTests } from "../../src/lib/inventory/inventory-metrics-core";
import { __runInventoryTableCoreTests } from "../../src/lib/inventory/inventory-table-core";
// R31: the one finalize button + the "should I press Run AI extract?" advice.
import { __runFinalizeLabelCoreTests } from "../../src/lib/inventory/finalize-label-core";
import { __runIntakeStagingCoreTests } from "../../src/lib/inventory/intake-staging-core";
import { __runAiExtractAdviceCoreTests } from "../../src/lib/inventory/ai-extract-advice-core";
import { __runLineIdentityChipCoreTests } from "../../src/lib/inventory/line-identity-chip-core";
import { __runLiquidVolumeTests } from "../../src/lib/compliance/liquid-volume-core";
import { __runLiquidVolumeDerivationTests } from "../../src/lib/compliance/liquid-volume-derivation-core";
import { __runSalesLimitGateTests } from "../../src/lib/compliance/sales-limit-gate-core";
import { __runCartLimitMeterCoreTests } from "../../src/lib/menu/cart-limit-meter-core";
import { __runChunkedInTests } from "../../src/lib/supabase/chunked-in";
import { __runReadCompletenessCoreTests } from "../../src/lib/supabase/read-completeness-core";
import { __runVendorSearchSafetyCoreTests } from "../../src/lib/inventory/vendor-search-safety-core";
import { __runExemptSaleRecordTests } from "../../src/lib/medical/exempt-sale-record-core";
import { __runSalesHoursCoreTests } from "../../src/lib/compliance/sales-hours-core";
import { __runReceiptCoreTests } from "../../src/lib/printing/receipt-core";
import { __runReceiptEscposTests } from "../../src/lib/printing/receipt-escpos-core";
import { __runVrettiSetupTests } from "../../src/lib/printing/vretti-setup-core";
import { __runPinHashTests } from "../../src/lib/security/pin-hash";
import { __runAtRestCryptoTests } from "../../src/lib/security/at-rest-crypto";
import { __runRlsCoverageTests } from "../../src/lib/security/rls-coverage-core";
import { __runEngineTests } from "../../src/lib/loyalty/engine";
import { __runLoyaltyConfigTests } from "../../src/lib/loyalty/loyalty-config-core";
import { __runLoyaltySaleTests } from "../../src/lib/loyalty/loyalty-sale-core";
import { __runSignupCustomerTests } from "../../src/lib/loyalty/signup-customer-core";
import { __runScheduleCoreTests } from "../../src/lib/staffing/schedule-core";
import { __runEmployeeLifecycleTests } from "../../src/lib/staffing/employee-lifecycle-core";
import { __runHandbookAckTests } from "../../src/lib/staffing/handbook-ack-core";
import { __runRegulatoryCoreTests } from "../../src/lib/regulatory/regulatory-core";
import { __runComplianceSurfaceTests } from "../../src/lib/regulatory/compliance-surface";
import { __runUserGuardTests } from "../../src/lib/auth/user-guards-core";
import { __runSetPasswordCoreTests } from "../../src/lib/auth/set-password-core";
import { __runLoginMessagesCoreTests } from "../../src/lib/auth/login-messages-core";
import { __runCampaignRulesTests } from "../../src/lib/marketing/campaign-rules-core";
import { __runCanvaCoreTests } from "../../src/lib/marketing/canva-core";
import { __runBlogContentCoreTests } from "../../src/lib/blog/blog-content-core";
import { __runCoreValuesTests } from "../../src/lib/about/core-values-core";
import { __runGlowCardCoreTests } from "../../src/lib/ui/glow-card-core";
import { __runSiteBackgroundTests } from "../../src/lib/ui/site-background-core";
// SLICE H — which shop facets are safe to promote to real, prerendered routes.
// Pure: no database, no network, no request. Registered here so CI proves the
// routable set stays in sync with the category taxonomy even if the vitest
// mirror is ever renamed or skipped. Getting this wrong ships either dead nav
// links (a slug with no prerendered page) or an uncrawlable menu.
import { __runMenuFacetTests } from "../../src/lib/menu/menu-facet-core";
// SLICE I — the age gate is a REGULATED gate, and it is also the storefront's
// LCP element. Pure: no DOM, no browser, no storage. Registered here so CI
// proves the fail-closed posture and the storage-key contract on every push,
// even if the vitest mirror is ever renamed or skipped. Getting this wrong
// either shows a modal to every returning customer forever (key drift) or lets
// an unverified visitor reach the menu (fail-open bootstrap).
import { __runAgeGateTests } from "../../src/lib/age-gate/age-gate-core";
import { __runNoTrackPathTests } from "../../src/lib/analytics/no-track-paths";
import { __runVendorProofShrinkTests } from "../../src/lib/payments/vendor-proof-shrink-core";
// product-lookup-core imports the server-only compliance module, so its
// self-test is exercised via vitest (server-only aliased) + the parse core's
// pure test below, not this server-only-free runner. See
// tests/compliance/product-lookup-core.test.ts.
import { __runProductLookupParseTests } from "../../src/lib/inventory/product-lookup-parse";
import { __runCommitAuthorshipTests } from "../../src/lib/git/commit-authorship-core";
// SLICE 27 — the online order announcer. Pure by construction: no clock of its
// own, no database, no network, no Raspberry Pi. Registered here so CI proves
// the shop's audio rules even if the vitest mirror is ever renamed or skipped.
import { __runAnnouncerCoreTests } from "../../src/lib/announcer/announcer-core";
// SLICE 28 — the wire protocol between a Raspberry Pi and this site. Pure
// parsing and shaping; the Pi is the one client nobody can open a browser to
// debug, so every refusal it can receive is proven here.
import { __runAnnouncerProtocolTests } from "../../src/lib/announcer/announcer-protocol-core";
// USAGE-4 — per-request poll shape: no server-side hold for an agent that
// rests on its own, the classic hold for anything older or unknown.
import { __runAnnouncerPollShapeTests } from "../../src/lib/announcer/announcer-poll-shape-core";
// SLICE 29 — deciding which speakers get told about a new order. Pure: takes the
// device list and the clock as arguments so it can be tested at 3am in July.
import { __runAnnouncerFanoutTests } from "../../src/lib/announcer/announcer-fanout-core";
import { __runAnnouncerSetupTests } from "../../src/lib/announcer/announcer-setup-core";
// SLICE 30 — what the back office shows about the speakers.
import { __runAnnouncerAdminTests } from "../../src/lib/announcer/announcer-admin-core";
import { __runAnnouncerSoundsTests } from "../../src/lib/announcer/announcer-sounds-core";
import { __runAnnouncerLibraryTests } from "../../src/lib/announcer/announcer-library-core";
// books-47, SLICE D: the Form / Why / Check teaching surface. All three are
// pure and browser-safe by construction -- none may touch node:fs, because the
// explorer that consumes them is a client component. Registering them here
// means CI runs their embedded self-tests even if the vitest file is ever
// renamed or skipped: a self-test nothing invokes is dead code wearing a green
// check (rule 50).
import { __runFormBoxCoreTests } from "../../src/lib/payroll/form-box-core";
import { __runFormBoxAdapterTests } from "../../src/lib/payroll/form-box-adapters";
import { __runFormBoxUiCoreTests } from "../../src/lib/payroll/form-box-ui-core";
import { __runFormBoxTeachingCoreTests } from "../../src/lib/payroll/form-box-teaching-core";
// books-63: the one period/employee reader every form page and tab now uses.
import { __runFormScopeCoreTests } from "../../src/lib/payroll/form-scope-core";
import { __runEsdEamsCsvTests } from "../../src/lib/payroll/esd-eams-csv-core";
import { __runExpenseClassificationCoreTests } from "../../src/lib/accounting/expense-classification-core";
// books-84: the bank-feed expense wire (D-56 / D-37).
import { __runBankExpenseCoreTests } from "../../src/lib/accounting/bank-expense-core";
import { __runPayrollPaymentCoreTests } from "../../src/lib/payroll/payroll-payment-core";
import { __runOfficerCoverageCoreTests } from "../../src/lib/payroll/officer-coverage-core";
import { __runForm940FactsCoreTests } from "../../src/lib/payroll/form-940-facts-core";
import { __runRateNoticeCoreTests } from "../../src/lib/payroll/rate-notice-core";
import { __runVendorRuleCoreTests } from "../../src/lib/accounting/vendor-rule-core";
// books-85: the approval path (D-67) — decides approve-then-post vs post-only.
import { __runApprovalCoreTests } from "../../src/lib/accounting/approval-core";
import { __runLargeDraftNoticeCoreTests } from "../../src/lib/accounting/large-draft-notice-core";
// books-91: journal-specimen-core's self-test is NOT registered here, and the
// omission is deliberate rather than an oversight. The specimen is built by the
// REAL engine, so it imports vendor-bill-service, which imports supabase/admin,
// which imports "server-only" -- and this runner has no alias for that marker,
// so importing it here would crash module resolution for every other test in
// the file. It is therefore invoked from tests/compliance/journal-specimen.test.ts,
// where vitest aliases the marker to a stub. Same arrangement, and same reason,
// as product-lookup-core above. The alternative -- reimplementing the bill
// engine in pure form so it could run here -- would make the specimen a
// SECOND implementation that could disagree with the one Michael actually
// uses, which is the exact failure this specimen exists to prevent.
import { __runPayrollPostingCoreTests } from "../../src/lib/accounting/payroll-posting-core";
import { __runRelatedPartyLoanCoreTests } from "../../src/lib/accounting/related-party-loan-core";
import { __runSaleJournalCoreTests } from "../../src/lib/accounting/sale-journal-core";
import { __runReceiptJournalCoreTests } from "../../src/lib/accounting/receipt-journal-core";
import { __runFactoryResetCoreTests } from "../../src/lib/accounting/factory-reset-core";
import { __runReceiptCategoryCoreTests } from "../../src/lib/accounting/receipt-category-core";
import { __runSaleCogsCoreTests } from "../../src/lib/accounting/sale-cogs-core";
// SLICE 8 — bulk fill of the fields the one-time Cultivera import never carried.
import { __runBulkFillCoreTests } from "../../src/lib/inventory/bulk-fill-core";
// SLICE 13 — the inventory page's filtering, sorting and smart-search engine.
import { __runInventorySearchCoreTests } from "../../src/lib/inventory/inventory-search-core";
import { __runInventoryFilterCoreTests } from "../../src/lib/inventory/inventory-filter-core";
import { __runInventorySortCoreTests } from "../../src/lib/inventory/inventory-sort-core";
import { __runInventoryListCoreTests } from "../../src/lib/inventory/inventory-list-core";
import { __runInventoryUrlCoreTests } from "../../src/lib/inventory/inventory-url-core";
import { __runFacetTypeaheadCoreTests } from "../../src/lib/inventory/facet-typeahead-core";
import { __runInventoryPageCoreTests } from "../../src/lib/inventory/inventory-page-core";
import { __runStrainMatcherTests } from "../../src/lib/ai/kb/strain-matcher";
import { __runEsd5208WorksheetTests } from "../../src/lib/payroll/esd-5208-worksheet-core";
import { __runCompetitivePlaybookTests } from "../../src/lib/marketing/competitive-playbook-core";
import { __runMidjourneyCoreTests } from "../../src/lib/marketing/midjourney-core";
import { __runFluxCoreTests } from "../../src/lib/marketing/flux-core";
import { __runFluxPresetsTests } from "../../src/lib/marketing/flux-presets-core";
import { __runFluxVideoTests } from "../../src/lib/marketing/flux-video-core";
import { __runCreativePlacementsTests } from "../../src/lib/marketing/creative-placements-core";
import { __runCcrsWeekTests } from "../../src/lib/compliance/ccrs-week-core";
import { __runCcrsDeadlineTests } from "../../src/lib/compliance/ccrs-deadline-core";
import { __runObligationWaiverTests } from "../../src/lib/compliance/obligation-waiver-core";
import { __runCcrsErrorTriageTests } from "../../src/lib/compliance/ccrs-error-triage-core";
import { __runMenuFeedTests } from "../../src/lib/syndication/menu-feed-core";
import { __runLeaflyPayloadTests } from "../../src/lib/leafly/payload-core";
// SLICE L-2 -- the ONE order-origin vocabulary. Registered here because three
// separate subsystems (the register pickup queue, the Raspberry Pi announcer,
// and the Pi receipt printer) all have to agree on what "where did this order
// come from" means, and the owner asked for them to behave DIFFERENTLY per
// origin (a distinct chime per source). Without one shared vocabulary that is
// three hand-rolled copies of the same enum -- the exact shape of the bug the
// brand matcher already taught this codebase. Pure: no I/O.
import { __runOrderOriginTests } from "../../src/lib/orders/order-origin-core";
import { __runOrderBoardSplitTests } from "../../src/lib/orders/order-board-split-core";
import { __runBackofficeCompleteTests } from "../../src/lib/orders/backoffice-complete-core";
import { __runCloseCountCheckTests } from "../../src/lib/registers/close-count-check-core";
import { __runCountGapTests } from "../../src/lib/registers/count-gap-core";
import { __runExceptionResolveTests } from "../../src/lib/pos/exception-resolve-core";
// SLICE L-40 -- the ONE set of rules both order panels (Greenway and Leafly)
// use for tabs, search, dates, totals, sort and paging. Pure: no I/O.
import { __runOrdersPanelTests } from "../../src/lib/orders/order-panels-core";
import { __runOrderSourceCoreTests } from "../../src/lib/orders/order-source-core";
import { __runRegisterPickedUpFilterTests } from "../../src/lib/orders/register-picked-up-filter-core";
import { __runRegisterSwitchesTests } from "../../src/lib/pos/register-switches-core";
import { __runRegisterKeypadTests } from "../../src/lib/pos/register-keypad-core";
import { __runLeaflyBridgeTests } from "../../src/lib/leafly/bridge-core";
// SLICE L-2 -- the LAST GATE before a menu payload goes on the wire. Registered
// here because every defect this slice repaired would have been caught by
// reading the payload and comparing it to the published contract, and nothing
// in the codebase was responsible for doing that. Pure: no I/O.
import { __runLeaflyPayloadValidateTests } from "../../src/lib/leafly/payload-validate-core";
// SLICE L-3 — orderability (L-09) + the medical endorsement gate (L-11).
import { __runLeaflyOrderabilityTests } from "../../src/lib/leafly/orderability-core";
// SLICE L-4 — the GET /menu readback contract (L-14) and its reconciler.
import { __runLeaflyReadbackTests } from "../../src/lib/leafly/readback-core";
// SLICE L-19 — WHICH payload the read-back compares Leafly's menu against.
// Registered here because getting it wrong is not a subtle miscount: after the
// shop's first targeted push of 8 products, the read-back compared the whole
// 2,562-item feed against the 8 Leafly was asked to hold and reported "19
// PROBLEMS!" on a transmission that had in fact succeeded completely. A tool
// that cries wolf on a perfect result is worse than no tool, because the next
// warning -- the real one -- gets dismissed too.
import { __runLeaflyReadbackBaselineTests } from "../../src/lib/leafly/readback-baseline-core";
// SLICE L-19 — the picker's view logic: which quick start is in effect, which
// rows the table shows, and what exactly is about to be transmitted. Pure: no
// React, no DOM. Registered here because the highlight is DERIVED from the
// filters rather than remembered, and that derivation is the only thing
// stopping a lit-up pill from asserting something false about the list beneath
// it. It also computes how many selected products are hidden off-screen --
// items that would be sent without ever being reviewed.
import { __runLeaflyPickerViewTests } from "../../src/lib/leafly/picker-view-core";
import { __runLeaflyVariantIdentityTests } from "../../src/lib/leafly/variant-identity-core";
import { __runLeaflyMenuVisibilityTests } from "../../src/lib/leafly/menu-visibility-core";
// TASK I — the full-menu push failure.
import { __runLeaflyPotencyTests } from "../../src/lib/leafly/potency-core";
import { __runLeaflyQuarantineTests } from "../../src/lib/leafly/quarantine-core";
import { __runLeaflyDeleteRequestTests } from "../../src/lib/leafly/delete-request-core";
import { __runLeaflyProductIdentityTests } from "../../src/lib/leafly/product-identity-core";
import { __runLeaflyCollisionRemedyTests } from "../../src/lib/leafly/collision-remedy-core";
import { __runLeaflySampleRotationTests } from "../../src/lib/leafly/sample-rotation-core";
import { __runLeaflySendabilityTests } from "../../src/lib/leafly/sendability-core";
import { __runLeaflyMenuBrowserTests } from "../../src/lib/leafly/menu-browser-core";
import { __runLeaflyCollisionApplyTests } from "../../src/lib/leafly/collision-apply-core";
import { __runLeaflyCollisionSplitTests } from "../../src/lib/leafly/collision-split-core";
import { __runLeaflyFixLinkTests } from "../../src/lib/leafly/fix-link-core";
import { __runLeaflyFullMenuTests } from "../../src/lib/leafly/full-menu-core";
import { __runLeaflyAutoSyncTests } from "../../src/lib/leafly/auto-sync-core";
import { __runLeaflyReplaceMenuTests } from "../../src/lib/leafly/replace-menu-core";
import { __runLeaflyRetailerKeyTests } from "../../src/lib/leafly/retailer-key-core";
import { __runLeaflyInboundBudgetTests } from "../../src/lib/leafly/inbound-budget-core";
import { __runLeaflyCertificationProofTests } from "../../src/lib/leafly/certification-proof-core";
import { __runLeaflyOrderCartTests } from "../../src/lib/leafly/order-cart-core";
import { __runLeaflyBadgeTests } from "../../src/lib/inventory/leafly-badge-core";
import { __runLeaflyRegisterLinesTests } from "../../src/lib/pos/leafly-register-lines-core";
// The owner asked what "stage 2 changes how your menu looks to shoppers"
// actually means. This core is the answer: it names the listings a shopper
// would see instead of reporting a count. Registered here because the WORDING
// is the deliverable -- a regression that turned the prose back into "3
// products became 9" would satisfy every type check and still fail him.
import { __runLeaflySplitPreviewTests } from "../../src/lib/leafly/split-preview-core";
// SLICE L-4 — Leafly's five published menu-certification criteria.
import { __runLeaflyCertificationTests } from "../../src/lib/leafly/certification-core";
import { __runLeaflyReadbackProofTests } from "../../src/lib/leafly/readback-proof-core";
import { __runStrainPlaceholderTests } from "../../src/lib/syndication/strain-placeholder-core";
// SLICE L-5 — receiving orders FROM Leafly. Four pure cores, all registered
// here because each one decides something that is invisible when it goes wrong:
//   hmac-core          — whether an inbound webhook is genuine at all. A broken
//                        comparison either rejects every real order or accepts
//                        forged ones, and neither announces itself.
//   order-map-core     — the status vocabulary in both directions, including
//                        Leafly's "canceled" (one l) vs Greenway's "cancelled".
//   webhook-parse-core — fails SOFT by contract, because the spec forbids a
//                        non-200 answer; that makes a parsing bug silent unless
//                        it is tested directly.
//   preview-core       — money a shopper reads before deciding to buy.
import { __runLeaflyHmacTests } from "../../src/lib/leafly/hmac-core";
import { __runLeaflyOrderMapTests } from "../../src/lib/leafly/order-map-core";
import { __runLeaflyWebhookParseTests } from "../../src/lib/leafly/webhook-parse-core";
import { __runLeaflyPreviewTests } from "../../src/lib/leafly/preview-core";
// SLICE L-6 — talking BACK to Leafly. This core is the mirror image of the L-5
// receivers and its failure mode is the opposite one, which is why it needs its
// own registration rather than riding along with order-map-core:
//   order-ack-core     — decides whether we may acknowledge an order at all,
//                        which host to send it to, and which status changes
//                        Leafly will accept. Three things make a bug here
//                        expensive rather than merely wrong. (1) Acknowledging
//                        is a ONE-WAY DOOR: the spec says it permanently
//                        revokes our access to the customer's ID images, so an
//                        acknowledgement sent too early destroys evidence we
//                        are required to check. (2) The Order API lives on a
//                        DIFFERENT host from the Menu API while sharing the
//                        same token URL, so reusing the menu base URL produces
//                        a plausible-looking 404 instead of an obvious crash.
//                        (3) Unlike the inbound webhooks, these endpoints have
//                        DOCUMENTED error responses, so silence is not an
//                        acceptable answer — every rejection must be classified
//                        as retry, fix-config, fix-request or gone.
import { __runLeaflyOrderAckTests } from "../../src/lib/leafly/order-ack-core";
// SLICE L-17 -- deadlines. Before this slice every outbound Leafly fetch was
//               untimed; `grep -rn "AbortController\|AbortSignal.timeout"
//               src/lib/leafly/` returned nothing, while seventeen other
//               client files in this repo already bounded their requests.
//               The owner felt it directly: "i can click the acknowledge
//               button, confirm the action, then it sits waiting forever
//               stuck."
//
//               This core owns three things that are rules rather than
//               plumbing, which is why it is floored rather than trusted to
//               a code review. (1) EVERY operation has a finite budget --
//               the invariant whose violation IS the bug. (2) A TIMEOUT IS
//               NOT A DELIVERY FAILURE: when we stop listening we do not
//               learn that nothing arrived, so an acknowledge that timed out
//               may never be reported as safe to repeat -- acknowledging
//               twice cannot be undone and revokes the customer's ID images.
//               (3) The budgets must fit inside Leafly's fifteen-minute
//               auto-cancel window with room left to actually recover.
//               All three are asserted over the full 8 x 5 operation/fault
//               matrix rather than sampled.
import { __runLeaflyDeadlineTests } from "../../src/lib/leafly/deadline-core";
import { __runLeaflySetupCacheTests } from "../../src/lib/leafly/setup-cache-core";
import {
  MENU_CACHE_TAG,
  MENU_CACHE_TTL_SECONDS,
} from "../../src/lib/menu/menu-cache-policy-core";
// SLICE M-1 -- fetching the order body. The order_submit webhook carries ONLY
//              metadata (eventTime, eventType, orderId, orderIntegrationKey,
//              acknowledgeBy). The cart, the customer and the totals live
//              behind a separate GET that Leafly marks *Required*. Without
//              that GET nothing can print, because the printer is handed a
//              payload with no order id in it. Registered with a floor because
//              every failure mode in this file is SILENT: a bad URL, a dropped
//              token refresh or a mis-read 404 all end with the order simply
//              never appearing, which is exactly the bug this core exists to
//              make impossible to reintroduce.
import { __runLeaflyOrderDetailTests } from "../../src/lib/leafly/order-detail-core";
// SLICE L-25 -- the DATABASE half of "nothing may hang forever".
//
// The acknowledge button hung through two slices that both, correctly,
// bounded the NETWORK. Nobody had bounded the database: measured against a
// real black-hole HTTP server, an unbounded PostgREST query was still
// hanging at 8006ms, while the same query with `.abortSignal()` returned a
// clean error value at 1505ms (scripts/recon/supabase-hang-probe.mjs).
//
// This core owns the budgets and the arithmetic that proves one acknowledge
// click -- 80s of network worst case plus every database call it can make --
// still fits under the action's own 240s budget, which in turn loses the
// race to Vercel's 300s ceiling deliberately, so we render an explanation
// instead of being killed mid-render.
import { __selfTestDbDeadlineCore } from "../../src/lib/leafly/db-deadline-core";
import { __runOnlineOrdersReportTests } from "../../src/lib/leafly/online-orders-report-core";
// ONLINE ORDERS ALL-CHANNELS -- website vs Leafly comparison core.
import { __runOnlineChannelsReportTests } from "../../src/lib/reports/online-orders-channels-core";
import { __runLeaflyStaffAlertTests } from "../../src/lib/leafly/staff-alert-core";
import { __runLeaflyOrderFetchTests } from "../../src/lib/leafly/order-fetch-core";
// SLICE M-2 -- readiness. An order can be silent for reasons that are not
//              code defects at all: Leafly may never have been told our
//              webhook URLs, or the order integration key may not be set.
//              This core turns "nothing happened" into a named, ordered next
//              step, and decides whether the dashboard panel may hide itself.
//              Floored because a panel that wrongly hides is invisible by
//              definition -- no one can report a bug they cannot see.
import { __runLeaflyOrderReadinessTests } from "../../src/lib/leafly/order-readiness-core";
import { __runDisclosureTests } from "../../src/lib/admin/disclosure-core";
// SLICE L-21 -- the setup tab, and the rule that keeps it safe: which live
//              alarms may NOT be hidden behind a tab.
import { __runOrdersTabsTests } from "../../src/lib/admin/orders-tabs-core";
// SLICE L-22 -- what goes first on the orders board, and who gets an origin
//              label. Two judgements the owner asked to change, both of which
//              had a previous slice's reasoning behind them: L-6 put Leafly on
//              top because of the 15-minute auto-cancel clock, and L-12 hid the
//              "Website" badge because 40 identical badges train the eye to
//              skip the column. Neither was wrong; both were absolute. This
//              core makes each conditional on a fact, so the owner gets the
//              layout he asked for WITHOUT losing the protection that the
//              earlier reasoning was buying.
import { __runBoardOrderTests } from "../../src/lib/admin/orders-board-order-core";
// SLICE L-16 -- refusal diagnosis. The setup panel told the owner "Leafly is
//              reaching us but the signature didn't match ... the webhook HMAC
//              key here doesn't match the one Leafly issued" on the strength of
//              a bare COUNT of refused deliveries. Six of those refusals were
//              unsigned probes (`missing_header`), several of them run by hand
//              during diagnosis -- requests that never carried a key and so can
//              say nothing whatever about one. A fully healthy integration was
//              reporting a credential fault, and acting on that advice means
//              rotating a working key. This core splits refusals by their
//              recorded reason and permits exactly ONE of the seven
//              (`mismatch`) to point at Leafly. Floored because the failure it
//              prevents is confident, plausible, wrong advice -- the most
//              expensive kind, since it is acted on.
import {
  __runLeaflyRefusalDiagnosisTests,
} from "../../src/lib/leafly/refusal-diagnosis-core";
// SLICE L-7 -- the automatic sync schedule. Registered with a floor because the
// two things this core decides are both silent when wrong: it decides WHETHER
// to talk to Leafly (getting that wrong too often is a certification failure,
// getting it wrong too rarely freezes the published menu with no error
// anywhere), and it produces every WORD the owner reads about automation on the
// integrations page. A frozen menu under a green panel is the specific outcome
// its `summarizeAutomation` assertions exist to make impossible.
import { __runLeaflyScheduleTests } from "../../src/lib/leafly/schedule-core";
// SLICE L-8 -- the READ side of the Leafly webhook evidence log.
import { __runLeaflyEvidenceTests } from "../../src/lib/leafly/evidence-core";
// SLICE B -- the Leafly handbook. Registered here because the handbook
// QUOTES real button names and real deadlines. Its self-tests prove the
// content is internally coherent (every step explains itself, every unsafe
// control carries a caution, the checklist never returns to safety after
// going live). Whether it matches the actual screens is a separate,
// stronger check in tests/compliance/leafly-helper.test.ts, which reads the
// real source off disk. Pure: no I/O.
import { __runLeaflyHelperTests } from "../../src/lib/leafly/helper-core";
// SLICE L-11 -- the Leafly ITEM PICKER's decision core. Registered here for a
// blunter reason than most: Leafly treats POST as a FULL MENU REPLACEMENT, so
// a partial POST does not "send 20 items", it deletes the other 1,856. The
// coercion rule in this core (a selection that is not the whole feed may only
// ever go as PUT) is the single guard standing between the owner picking a
// handful of products and the store's Leafly menu going dark. It is pure -- no
// network, no database -- precisely so CI can prove that rule on every push
// without a sandbox key, even if the vitest mirror is ever renamed or skipped.
import { __runLeaflySelectionTests } from "../../src/lib/leafly/selection-core";
import { __runWmPayloadTests } from "../../src/lib/weedmaps/payload-core";
import { __runIntegrationCredentialsTests } from "../../src/lib/integrations/integration-credentials-core";
import { __runSyncPlanTests } from "../../src/lib/syndication/sync-plan-core";
import { __runCryptoCoreTests } from "../../src/lib/crypto/crypto-core";
import { __runCryptoStoreCoreTests } from "../../src/lib/crypto/crypto-store-core";
import { __runCryptoUiCoreTests } from "../../src/lib/crypto/crypto-ui-core";
import { __runCryptoProgressCoreTests } from "../../src/lib/crypto/crypto-progress-core";
import { __runXrplMapCoreTests } from "../../src/lib/crypto/xrpl/xrpl-map-core";
import { __runXrplClientCoreTests } from "../../src/lib/crypto/xrpl/xrpl-client-core";
import { __runXrplSyncCoreTests } from "../../src/lib/crypto/xrpl/xrpl-sync-core";
import { __runEvmMapCoreTests } from "../../src/lib/crypto/evm/evm-map-core";
import { __runEvmDefiCoreTests } from "../../src/lib/crypto/evm/evm-defi-core";
import { __runEvmClientCoreTests } from "../../src/lib/crypto/evm/evm-client-core";
import { __runEvmSyncCoreTests } from "../../src/lib/crypto/evm/evm-sync-core";
import { __runEvmSyncBudgetCoreTests } from "../../src/lib/crypto/evm/evm-sync-budget-core";
import { __runEvmHistoryPaginationCoreTests } from "../../src/lib/crypto/evm/evm-history-pagination-core";
import { __runEvmReceiptCoreTests } from "../../src/lib/crypto/evm/evm-receipt-core";
import { __runEvmTokenDiscoveryCoreTests } from "../../src/lib/crypto/evm/evm-token-discovery-core";
import { __runCryptoHoldingsTableCoreTests } from "../../src/lib/crypto/crypto-holdings-table-core";
import { __runCryptoPricingCoreTests } from "../../src/lib/crypto/crypto-pricing-core";
import { __runCryptoClassificationCoreTests } from "../../src/lib/crypto/crypto-classification-core";
import { __runCryptoClassificationStoreCoreTests } from "../../src/lib/crypto/crypto-classification-store-core";
import { __runCryptoCostBasisCoreTests } from "../../src/lib/crypto/crypto-cost-basis-core";
import { __runCryptoReconciliationCoreTests } from "../../src/lib/crypto/crypto-reconciliation-core";
import { __runCryptoClassifyViewCoreTests } from "../../src/lib/crypto/crypto-classify-view-core";
import { __runCryptoTransferLedgerCoreTests } from "../../src/lib/crypto/crypto-transfer-ledger-core";
import { __runCryptoTransferStoreCoreTests } from "../../src/lib/crypto/crypto-transfer-store-core";
import { __runCryptoForm8949CoreTests } from "../../src/lib/crypto/crypto-form8949-core";
import { __runCryptoIncomeReportCoreTests } from "../../src/lib/crypto/crypto-income-report-core";
import { __runCryptoMethodSandboxCoreTests } from "../../src/lib/crypto/crypto-method-sandbox-core";
import { __runCryptoFileReadinessCoreTests } from "../../src/lib/crypto/crypto-file-readiness-core";
import { __runCryptoTaxCenterCoreTests } from "../../src/lib/crypto/crypto-tax-center-core";
import { __runCryptoTaxLedgerBuilderCoreTests } from "../../src/lib/crypto/crypto-tax-ledger-builder-core";
import { __runCryptoOriginTraceCoreTests } from "../../src/lib/crypto/crypto-origin-trace-core";
import { __runCryptoExchangeRegistryCoreTests } from "../../src/lib/crypto/crypto-exchange-registry-core";
import { __runCryptoHistoricalPricingCoreTests } from "../../src/lib/crypto/crypto-historical-pricing-core";
import { __runCryptoOwnerWalletCoreTests } from "../../src/lib/crypto/crypto-owner-wallet-core";
import { __runCryptoTraceViewCoreTests } from "../../src/lib/crypto/crypto-trace-view-core";
import { __runCryptoReconstructionReportCoreTests } from "../../src/lib/crypto/crypto-reconstruction-report-core";
import { __runCoreumClientCoreTests } from "../../src/lib/crypto/coreum/coreum-client-core";
import { __runCoreumMapCoreTests } from "../../src/lib/crypto/coreum/coreum-map-core";
import { __runCoreumSyncCoreTests } from "../../src/lib/crypto/coreum/coreum-sync-core";
import { __runStellarClientCoreTests } from "../../src/lib/crypto/stellar/stellar-client-core";
import { __runStellarMapCoreTests } from "../../src/lib/crypto/stellar/stellar-map-core";
import { __runStellarSyncCoreTests } from "../../src/lib/crypto/stellar/stellar-sync-core";
// Slice books-50: the single source of truth for who owns Greenway. The filed
// Form 1120-S carries four Schedule K-1s at 85/5/5/5; many files used to
// hand-type a three-person roster instead, putting the mother at ten per cent,
// and one of them attached a dollar figure to it. Registered FIRST among the
// accounting cores because ledger-core now imports it.
import { __runShareholderRosterCoreTests } from "../../src/lib/accounting/shareholder-roster-core";
import { __runLedgerCoreTests } from "../../src/lib/accounting/ledger-core";
import { __runCoaCoreTests } from "../../src/lib/accounting/coa-core";
// Slice books-23: the category -> inventory-account map the posting engine has
// needed since books-11 and never had. Registered here because it is the last
// link between "a person counted a shelf" and "the general ledger knows".
import { __runAuditPostingAccountsTests } from "../../src/lib/inventory/audit-posting-accounts";
import { __runPostingCoreTests } from "../../src/lib/accounting/posting-core";
import { __runTrialBalanceCoreTests } from "../../src/lib/accounting/trial-balance-core";
import { __runFixedAssetsCoreTests } from "../../src/lib/accounting/fixed-assets-core";
// The two modules that stand between Michael and the books: what he is allowed
// to SEE (books-view-core) and how the books say NO (gl-refusal-core). Both
// shipped with full self-test suites that this runner never called -- 222
// assertions that only ran if a human typed the command by hand. Registered
// here so a break in either turns BOTH gates red. See the audit note in
// tests/compliance/books-view-core.test.ts.
import { __runBooksViewCoreTests } from "../../src/lib/accounting/books-view-core";
// Slice books-06: the OWNER GATE over the money pages -- the bank feed, the
// ATM vault, the crypto treasury and the loans. books-view-core guards the
// ledger; this one guards the accounts the ledger is built from, and holds
// the 25-table inventory that migration 0190 re-gates from is_staff() to
// is_owner(). If the page gate and the database gate ever disagree, these
// self-tests are what say so out loud.
import { __runOwnerGateCoreTests } from "../../src/lib/auth/owner-gate-core";
import { __runGlRefusalCoreTests } from "../../src/lib/accounting/gl-refusal-core";
import { __runJournalAdvisorCoreTests } from "../../src/lib/accounting/journal-advisor-core";
import { __runCutoverCoreTests } from "../../src/lib/accounting/cutover-core";
import { __runCutoverInventoryCoreTests } from "../../src/lib/accounting/cutover-inventory-core";
import { __runLedgerCategoryMapCoreTests } from "../../src/lib/accounting/ledger-category-map-core";
// Slice books-03: the vendor bill / accounts-payable brain. Decides what
// §280E lets Greenway keep (inventory → COGS) versus what it disallows, with
// verbatim authority behind every call.
import { __runVendorBillCoreTests } from "../../src/lib/accounting/vendor-bill-core";
import { __runLotCostClassificationTests } from "../../src/lib/accounting/lot-cost-classification-core";
import { __runRegisterCashJournalTests } from "../../src/lib/accounting/register-cash-journal-core";
import { __runRegisterCashSpecimenTests } from "../../src/lib/accounting/register-cash-specimen-core";
import { __runDepositClearingTests } from "../../src/lib/accounting/deposit-clearing-core";
import { __runDepositFifoTests } from "../../src/lib/accounting/deposit-fifo-core";
import { __runSafeBagTests } from "../../src/lib/accounting/safe-bag-core";
import { __runBankDepositDoorTests } from "../../src/lib/accounting/bank-deposit-door-core";
import { __runCardPaymentTests } from "../../src/lib/accounting/card-payment-core";
// Slice books-04: payroll and the employee-as-COGS question. Reseller vs
// producer character, the narrow evidence-gated acquisition-labor door, the
// hard block on selling labor, and the balanced payroll journal.
import { __runPayrollCogsCoreTests } from "../../src/lib/accounting/payroll-cogs-core";
// Slice books-05: bank matching and reconciliation. The sign bridge between
// Plaid's convention (positive = money out) and the ledger's (positive =
// debit), the refusals that make a silently-wrong match noisy, the
// reconciliation that adjusts BOTH sides and refuses to plug the difference,
// the three-way loan split, and the structuring pattern an examiner would see.
import { __runBankMatchCoreTests } from "../../src/lib/accounting/bank-match-core";
import { __runBankReconcileTests } from "../../src/lib/accounting/bank-reconcile-core";
// Slice books-07: the guidance layer. The merged authority registry that every
// books screen quotes from, the cross-registry DRIFT SCANNER that proves all
// of those registries still agree with one another, the AS 2401.61 fingerprint
// screen on manual journal entries, and the mentor sequences. This suite is
// what stands between a verbatim quotation and a silently altered one -- a
// citation error in front of the IRS is not a cosmetic bug.
import { __runBooksGuidanceCoreTests } from "../../src/lib/accounting/books-guidance-core";
import { __runBooksLedgerGuidanceCoreTests } from "../../src/lib/accounting/books-ledger-guidance-core";
import { __runInventoryAuditAuthoritiesTests } from "../../src/lib/inventory/inventory-audit-authorities";
import { __runInventoryAuditCoreTests } from "../../src/lib/inventory/inventory-audit-core";
// Slice books-12: THE AUDITING HUB. The mentoring content and the ISA 501
// method authorities. Pure by construction: if these ever needed a database to
// run, the hub would be teaching from something that could change under it.
import { __runAuditHubAuthoritiesTests } from "../../src/lib/inventory/audit-hub-authorities";
import { __runAuditHubGuidanceCoreTests } from "../../src/lib/inventory/audit-hub-guidance-core";
import { __runAuditCountFlowTests } from "../../src/lib/inventory/audit-count-flow-core";
// Fix Phase 4.4b (G-38): daily checklists -- periods, who initials / signs off / edits, initials, sign-off note, SOP links, live Cycle Counts line.
import { __runDailyChecklistCoreTests } from "../../src/lib/inventory/daily-checklist-core";
import { __runCountGeneratorsCoreTests } from "../../src/lib/inventory/count-generators-core";
// Fix Phase 4.4d (G-41): year-end full count -- sections by vendor, roll-up, December reminder.
import { __runFullCountCoreTests } from "../../src/lib/inventory/full-count-core";
// Slice books-11: THE STORE LAYER. The pure half of "post an approved count
// to the shelf and to the books" -- the gate that decides whether a session may
// be posted at all, the plan of shelf moves and journal lines it would produce,
// and the SIGN WALL check that keeps a shrink a DEBIT to COGS. The SQL half
// lives in migration 0192 and is exercised by scripts/accounting.
import { __runInventoryAuditPostCoreTests } from "../../src/lib/inventory/inventory-audit-post-core";
import { __runPreflightTests } from "../../src/lib/syndication/preflight-core";
import { __runCcrsLedgerCoreTests } from "../../src/lib/compliance/ccrs-ledger-core";
import { __runCcrsStrainFillTests } from "../../src/lib/compliance/ccrs-strain-fill-core";
import { __runCcrsAreaCoreTests } from "../../src/lib/compliance/ccrs-area-core";
import { __runCcrsFileStateCoreTests } from "../../src/lib/compliance/ccrs-file-state-core";
import { __runCcrsLedgerSeedCoreTests } from "../../src/lib/compliance/ccrs-ledger-seed-core";
import { __runCcrsChunkCoreTests } from "../../src/lib/compliance/ccrs-chunk-core";
import { __runCcrsControlTotalsCoreTests } from "../../src/lib/compliance/ccrs-control-totals-core";
import { __runCcrsOutboxCoreTests } from "../../src/lib/compliance/ccrs-outbox-core";
import { __runCcrsLedgerStoreCoreTests } from "../../src/lib/compliance/ccrs-ledger-store-core";
import { __runCcrsOutcomeCoreTests } from "../../src/lib/compliance/ccrs-outcome-core";
import { __runCcrsLifecycleCoreTests } from "../../src/lib/compliance/ccrs-lifecycle-core";
import { __runRichnessTests } from "../../src/lib/syndication/richness-core";
import { __runSyncSettingsTests } from "../../src/lib/syndication/sync-settings-core";
import { __runApplySettingsTests } from "../../src/lib/syndication/apply-settings-core";
import { __runSyndicationPlaybookTests } from "../../src/lib/integrations/syndication-playbook";
import { __runPosSaleEventTests } from "../../src/lib/pos/sale-event-core";
import { __runIdScanCoreTests } from "../../src/lib/pos/id-scan-core";
import { __runPosSyncCoreTests } from "../../src/lib/pos/sync-core";
import { __runPendingRecoveryCoreTests } from "../../src/lib/pos/pending-recovery-core";
import { __runNotifyOutcomeCoreTests } from "../../src/lib/orders/notify-outcome-core";
import { __runEmailReadinessTests } from "../../src/lib/orders/email-readiness-core";
import { __runStatusCasCoreTests } from "../../src/lib/orders/status-cas-core";
import { __runRpcFallbackCoreTests } from "../../src/lib/db/rpc-fallback-core";
import { __runDispositionMessagesTests } from "../../src/lib/inventory/disposition-messages-core";
import { __runRegisterClientCoreTests } from "../../src/lib/pos/register-client-core";
import { __runRegisterPolishCoreTests } from "../../src/lib/pos/register-polish-core";
import { __runHeldStockCoreTests } from "../../src/lib/pos/held-stock-core";
import { __runSaleFlowCoreTests } from "../../src/lib/pos/sale-flow-core";
import { __runMedicalPosCoreTests } from "../../src/lib/pos/medical-pos-core";
import { __runPosReceiptCoreTests } from "../../src/lib/pos/receipt-core";
import { __runReceiptConfigCoreTests } from "../../src/lib/pos/receipt-config-core";
// Discount transparency: the shared per-line / order-level discount breakdown
// every receipt + checkout surface renders. Pure: no I/O.
import { __runReceiptDiscountCoreTests } from "../../src/lib/pos/receipt-discount-core";
import { __runReceiptTaxCoreTests } from "../../src/lib/pos/receipt-tax-core";
import { __runReceiptLogoCoreTests } from "../../src/lib/pos/receipt-logo-core";
import { __runPosReturnsCoreTests } from "../../src/lib/pos/returns-core";
import { __runDispositionCoreTests } from "../../src/lib/inventory/disposition-core";
import { __runReturnPolicyCoreTests } from "../../src/lib/pos/return-policy-core";
import { __runNoReceiptReturnCoreTests } from "../../src/lib/pos/no-receipt-return-core";
import { __runSaleDecrementCoreTests, __runSaleSizeDrawTests } from "../../src/lib/inventory/sale-decrement-core";
import { __runTillCoreTests } from "../../src/lib/pos/till-core";
import { __runDayReportCoreTests } from "../../src/lib/pos/day-report-core";
import { __runPriceDriftCoreTests } from "../../src/lib/pos/price-drift-core";
import { __runExceptionReminderCoreTests } from "../../src/lib/pos/exception-reminder-core";
import { __runRecallHoldCoreTests } from "../../src/lib/pos/recall-hold-core";
import { __runPinThrottleCoreTests } from "../../src/lib/security/pin-throttle-core";
import { __runScanToCartCoreTests } from "../../src/lib/pos/scan-to-cart-core";
import { __runScanLogCoreTests } from "../../src/lib/pos/scan-log-core";
import { __runVariantLotCoreTests } from "../../src/lib/pos/variant-lot-core";
import { __runPriceVariantMatchCoreTests } from "../../src/lib/inventory/price-variant-match-core";
import { __runPriceCorrectionCoreTests } from "../../src/lib/inventory/price-correction-core";
import { __runImportLotCoreTests, __runImportLotFactFillTests, __runImportLotSizeLinkTests } from "../../src/lib/pos/import-lot-core";
import { __runLotSizeLinkCoreTests } from "../../src/lib/inventory/lot-size-link-core";
import { __runSizeCostCoreTests } from "../../src/lib/promotions/size-cost-core";
import { __runSizeGuardCoreTests } from "../../src/lib/promotions/size-guard-core";
import { __runUnlinkedStockCoreTests } from "../../src/lib/inventory/unlinked-stock-core";
import { __runLotMenuStockCoreTests } from "../../src/lib/inventory/lot-menu-stock-core";
import { __runCultiveraManifestGroupCoreTests } from "../../src/lib/inventory/cultivera-manifest-group-core";
import { __runCultiveraTransferMatchCoreTests } from "../../src/lib/inventory/cultivera-transfer-match-core";
import { __runMigrationStockCoreTests } from "../../src/lib/accounting/migration-stock-core";
import { __runImportLineageCoreTests } from "../../src/lib/inventory/import-lineage-core";
import { __runCultiveraRehomeCoreTests } from "../../src/lib/inventory/cultivera-rehome-core";
import { __runCultiveraRehomeUiCoreTests } from "../../src/lib/inventory/cultivera-rehome-ui-core";
import { __runCultiveraMissingLinesCoreTests } from "../../src/lib/inventory/cultivera-missing-lines-core";
import { __runCompetitionsCoreTests } from "../../src/lib/reports/competitions-core";
import { __runCultiveraFetchCoreTests } from "../../src/lib/pos/cultivera-fetch-core";
import { __runCultiveraFetchButtonCoreTests } from "../../src/lib/pos/cultivera-fetch-button-core";
import { __runCultiveraCountCoreTests } from "../../src/lib/pos/cultivera-count-core";
import { __runLotPotencyCoreTests } from "../../src/lib/pos/lot-potency-core";
import { __runCultiveraStrainFixCoreTests } from "../../src/lib/pos/cultivera-strain-fix-core";
import { __runLegacyLotRemovalCoreTests } from "../../src/lib/pos/legacy-lot-removal-core";
import { __runCardBrandCoreTests } from "../../src/lib/menu/card-brand-core";
import { __runMenuCategoryOverrideCoreTests } from "../../src/lib/menu/menu-category-override-core";
import { __runRegisterLimitExplainTests } from "../../src/lib/inventory/register-limit-explain-core";
import { __runVendorLedgerTests } from "../../src/lib/vendors/vendor-ledger-core";
import { __runPublicProfileCollapseTests } from "../../src/lib/vendors/public-profile-collapse-core";
import { __runMenuRestageQueueCoreTests } from "../../src/lib/pos/menu-restage-queue-core";
import { __runMergeBrandAbsorbCoreTests } from "../../src/lib/vendors/merge-brand-absorb-core";
import { __runPdfGeminiReadCoreTests } from "../../src/lib/pos/pdf-gemini-read-core";
import { __runPayScheduleCoreTests } from "../../src/lib/payroll/pay-schedule-core";
import { __runLaborSplitCoreTests } from "../../src/lib/accounting/labor-split-core"; // GW-082
import { __runPayRunSalaryCoreTests } from "../../src/lib/payroll/pay-run-salary-core"; // GW-081
import { __runWaCaresExemptionCoreTests } from "../../src/lib/payroll/wa-cares-exemption-core"; // GW-100
import { __runPayRunChecksTests } from "../../src/lib/payroll/pay-run-checks-core"; // GW-136
import { __runSameSitePathTests } from "../../src/lib/security/same-site-path-core";
import { __runJobWatchCoreTests } from "../../src/lib/platform/job-watch-core";
import { __runLunchChoiceCoreTests } from "../../src/lib/staffing/lunch-choice-core";
import { __runTipSwitchCoreTests } from "../../src/lib/payroll/tip-switch-core";
import { __runPaydayReadyCoreTests } from "../../src/lib/payroll/payday-ready-core";
import { __runPayRunExtraTests } from "../../src/lib/payroll/pay-run-extra-core";
import { __runPayRateTests } from "../../src/lib/payroll/pay-rate-core"; // GW-140
import { __runW2IdentityTests } from "../../src/lib/payroll/w2-identity-core";
import { __runRunsInBooksTests } from "../../src/lib/payroll/runs-in-books-core";
import { __runPayrollVoidTests } from "../../src/lib/payroll/payroll-void-core";
import { __runPayRunTabsTests } from "../../src/lib/payroll/pay-run-tabs-core";
import { __runStaffTabJournalTests } from "../../src/lib/accounting/staff-tab-journal-core";
import { __runPayRunSickCoreTests } from "../../src/lib/payroll/pay-run-sick-core"; // GW-071
import { __runPayRunPersistCoreTests } from "../../src/lib/payroll/pay-run-persist-core"; // BA-11
import { __runDraftDiscardCoreTests } from "../../src/lib/accounting/draft-discard-core"; // BA-15
import { __runFilingCenterTests } from "../../src/lib/accounting/filing-center-core";
import { __runRepeatingEntriesTests } from "../../src/lib/accounting/repeating-entries-core";
import { __runBudgetTests } from "../../src/lib/accounting/reports/budget-core";
import { __runTaxRecordsTests } from "../../src/lib/accounting/tax-records-core";
import { __runEntryAttachmentsTests } from "../../src/lib/accounting/entry-attachments-core";
import { __runCheckPrintTests } from "../../src/lib/payments/check-print-core";
import { __runVendor1099Tests } from "../../src/lib/accounting/reports/vendor-1099-core";
import { __runCogsBothWaysTests } from "../../src/lib/accounting/reports/cogs-both-ways-core";
import { __runPayrollReportsTests } from "../../src/lib/payroll/payroll-reports-core";
import { __runRelatedCompanyTests } from "../../src/lib/accounting/related-company-core"; // GW-096
import { __runVendorCheckCoreTests } from "../../src/lib/accounting/vendor-check-core";
import { __runSageOpeningMapCoreTests } from "../../src/lib/accounting/sage-opening-map-core";
import { __runSageRecordsCoreTests } from "../../src/lib/accounting/sage-records-core";
import { __runYearEndStepTests } from "../../src/lib/accounting/year-end-step-core";
import { __runBooksHomeCoreTests } from "../../src/lib/accounting/books-home-core"; // CLEAN-POLISH-1
import { __runTimeCardCoreTests } from "../../src/lib/payroll/time-card-core";
import { __runPayPreviewCoreTests } from "../../src/lib/payroll/pay-preview-core";
import { __runSageCompareCoreTests } from "../../src/lib/payroll/sage-compare-core";
import { __runWaCompareCoreTests } from "../../src/lib/payroll/wa-compare-core"; // WA1
import { __runAnnualCompareCoreTests } from "../../src/lib/payroll/annual-compare-core"; // PS1
import { __runEmployeeProfileCoreTests } from "../../src/lib/staffing/employee-profile-core"; // PS2
import { __runSagePayrollAccountsCoreTests } from "../../src/lib/accounting/sage-payroll-accounts-core"; // PS3
import { __runSageMappingsCoreTests } from "../../src/lib/accounting/sage-mappings-core"; // MP1
import { __runSageAlignmentCoreTests } from "../../src/lib/accounting/sage-alignment-core"; // AL1
import { __runSageHistoryCoreTests } from "../../src/lib/accounting/sage-history-core"; // SH1
import { __runSageProfileCoreTests } from "../../src/lib/accounting/sage-profile-core"; // SP1
import { __runPayrollStatsCoreTests } from "../../src/lib/payroll/payroll-stats-core";
import { __runIntentPrefetchTests } from "../../src/lib/site/intent-prefetch-core"; // USAGE-7a
import { __runLayoutCacheTests } from "../../src/lib/site/layout-cache-core"; // USAGE-7b
import { __runNotFoundTests } from "../../src/lib/site/not-found-core"; // USAGE-7c
import { __runDealPoolTests } from "../../src/lib/specials/deal-pool-core"; // USAGE-7d
import { __runMenuGridProjectionTests } from "../../src/lib/menu/menu-grid-projection-core"; // Slice E + USAGE-7e
import { __runRenderClockTests } from "../../src/lib/site/render-clock-core"; // USAGE-7f
import { __runClientLoadingTests } from "../../src/lib/site/client-loading-core"; // USAGE-8a
import { __runChromeImageTests } from "../../src/lib/site/chrome-image-core"; // USAGE-8b
import { __runDisplayRulesCacheTests } from "../../src/lib/promotions/display-rules-cache-core"; // USAGE-8d
import { __runContentPageTtlTests } from "../../src/lib/site/content-page-ttl-core"; // USAGE-8e
import { __runHeaderLogoTests } from "../../src/lib/site/header-logo-core"; // USAGE-8f
import { __runPackedRulesTests } from "../../src/lib/promotions/packed-rules-core"; // USAGE-9a
import { __runNavChildTests } from "../../src/lib/site/nav-child-core"; // USAGE-9b
import { __runRelatedProjectionTests } from "../../src/lib/menu/related-projection-core"; // USAGE-9c
import { __runRotationListsPackTests } from "../../src/lib/menu/rotation-lists-pack-core"; // USAGE-9d
import { __runFooterGlyphTests } from "../../src/lib/site/footer-glyph-core"; // USAGE-9e
import { __runPurchasePanelProjectionTests } from "../../src/lib/menu/purchase-panel-projection-core"; // USAGE-9f
import { __runGridDefaultsPackTests } from "../../src/lib/menu/grid-defaults-pack-core"; // USAGE-10a
import { __runVendorDirectoryCoreTests } from "../../src/lib/menu/vendor-directory-core";
import { __runCardTypeCoreTests } from "../../src/lib/menu/card-type-core";
import { __runLotTableCoreTests } from "../../src/lib/inventory/lot-table-core";
import { __runLotEditCoreTests } from "../../src/lib/inventory/lot-edit-core";
import { __runReceivedDateCoreTests } from "../../src/lib/inventory/received-date-core";
import { __runLotWebsiteClassificationCoreTests } from "../../src/lib/inventory/lot-website-classification-core";
import { __runCategoryRegistryCoreTests } from "../../src/lib/pos/category-registry-core";
import { __runTypeRegistryCoreTests } from "../../src/lib/pos/type-registry-core";
import { __runHouseTypeCoreTests } from "../../src/lib/inventory/house-type-core";
import { __runDraftApprovalGateTests } from "../../src/lib/inventory/draft-approval-gate-core";
import { __runReceivingClassificationTests } from "../../src/lib/inventory/receiving-classification-core";
// SLICE 18F - the MEMORY for the same question. The 18-0 gate is REQUIRED,
// and a required question with no memory is a question answered under time
// pressure at a dock every week. This core decides what may be remembered
// and, more importantly, what may NOT: a machine default is not an answer.
import { __runClassificationMemoryTests } from "../../src/lib/inventory/classification-memory-core";
// SLICE 18A — the other end of the same question. receiving-classification-core
// asks it at the dock; these two find the products nobody was ever asked about
// and shape them into a worklist.
import { __runClassificationStatusTests } from "../../src/lib/inventory/classification-status-core";
import { __runClassificationWorklistTests } from "../../src/lib/inventory/classification-worklist-core";
// SLICE 18E - the provenance mirror. Decides what an approver's compliance
// answers write back onto the LOT row. Never enforcement (migration 0219).
import { __runClassificationMirrorTests } from "../../src/lib/inventory/classification-mirror-core";
// SLICE 18E - reports lot-vs-menu classification conflicts AS conflicts.
// Display only; a disagreement is never an input to a limit.
import { __runClassificationDisagreementTests } from "../../src/lib/inventory/classification-disagreement-core";
import { __runStrainFieldsCoreTests } from "../../src/lib/inventory/strain-fields-core";
import { __runStrainTypeIntelTests } from "../../src/lib/inventory/strain-type-intel-core";
import { __runBankingVaultUiTests } from "../../src/lib/payments/banking-vault-ui-core";
import { __runRelatedProductsCoreTests } from "../../src/lib/menu/related-products-core";
import { __runDealBadgeCoreTests } from "../../src/lib/promotions/deal-badge-core";
import { __runWeightDisplayCoreTests } from "../../src/lib/menu/weight-display-core";
import { __runVendorRelationsCoreTests } from "../../src/lib/vendors/vendor-relations-core";
import { __runFactExtractionCoreTests } from "../../src/lib/inventory/fact-extraction-core";
import { __runFactReviewCoreTests } from "../../src/lib/pos/fact-review-core";
import { __runFactReviewBulkCoreTests } from "../../src/lib/pos/fact-review-bulk-core";
import { __runMissingProductMasterCoreTests } from "../../src/lib/pos/missing-product-master-core";
import { __runCompleteReadPlanCoreTests } from "../../src/lib/supabase/complete-read-plan-core";
import { __runLotGapCoreTests } from "../../src/lib/inventory/lot-gap-core";
import { __runImportCommitCoreTests } from "../../src/lib/pos/import-commit-core";
import { __runPublishNowCoreTests } from "../../src/lib/pos/publish-now-core";
import { __runCommitIntegrityCoreTests } from "../../src/lib/pos/commit-integrity-core";
import { __runIntakePotencyCoreTests } from "../../src/lib/pos/intake-potency-core";
import { __runIntakeMasteringCoreTests } from "../../src/lib/pos/intake-mastering-core";
import { __runCardAliasCoreTests } from "../../src/lib/pos/card-alias-core";
import { __runBarcodeMatchCoreTests } from "../../src/lib/pos/barcode-match-core";
import { __runCutoverWeekendCoreTests } from "../../src/lib/pos/cutover-weekend-core";
import { __runCutoverDriftCoreTests } from "../../src/lib/pos/cutover-drift-core";
import { __runCultiveraReconcileCoreTests } from "../../src/lib/pos/cultivera-reconcile-core";
import { __runBulkPreviewCoreTests } from "../../src/lib/inventory/bulk-preview-core";
import { __runCutoverWatchCoreTests } from "../../src/lib/pos/cutover-watch-core";
import { __runIntakeMenuStagingCoreTests } from "../../src/lib/pos/intake-menu-staging-core";
import { __runPriceOverrideCoreTests } from "../../src/lib/pos/price-override-core";
import { __runDeviceSetupCoreTests } from "../../src/lib/pos/device-setup-core";
// Register rotation slice -- when a revoked/re-keyed register re-pairs, and
// the guard that stops unsynced sales being stranded under a dead device id.
import { __runDevicePairingCoreTests } from "../../src/lib/pos/device-pairing-core";
import { __runVoidSaleCoreTests } from "../../src/lib/pos/void-sale-core";
import { __runPickupCoreTests } from "../../src/lib/pos/pickup-core";
import { __runPickupDetailCoreTests } from "../../src/lib/pos/pickup-detail-core";
import { __runPickupProgressCoreTests } from "../../src/lib/pos/pickup-progress-core";
import { __runMemberHistoryCoreTests } from "../../src/lib/pos/member-history-core";
import { __runEmailReceiptCoreTests } from "../../src/lib/pos/email-receipt-core";
import { __runChangeCalcCoreTests } from "../../src/lib/pos/change-calc-core";
import { __runLowStockCoreTests } from "../../src/lib/pos/low-stock-core";
import { __runCashRoundingCoreTests } from "../../src/lib/pos/cash-rounding-core";
import { __runLeaderboardCoreTests } from "../../src/lib/pos/leaderboard-core";
import { __runSaleGridCoreTests } from "../../src/lib/pos/sale-grid-core";
import { __runCustomSaleCoreTests } from "../../src/lib/pos/custom-sale-core";
import { __runFavoritesCoreTests } from "../../src/lib/pos/favorites-core";
import { __runScanRequiredCoreTests } from "../../src/lib/pos/scan-required-core";
import { __runDrawerOnSaleCoreTests } from "../../src/lib/pos/drawer-on-sale-core";
import { __runProductInfoCoreTests } from "../../src/lib/pos/product-info-core";
import { __runProductDetailCoreTests } from "../../src/lib/pos/product-detail-core";
import { __runProductDetailViewCoreTests } from "../../src/lib/pos/product-detail-view-core";
import { __runPriceLookupCoreTests } from "../../src/lib/pos/price-lookup-core";
import { __runStockFlagCoreTests } from "../../src/lib/pos/stock-flag-core";
import { __runThemeCoreTests } from "../../src/lib/pos/theme-core";
import { __runSwCoreTests } from "../../src/lib/pos/sw-core";
import { __runVariantGramsCoreTests } from "../../src/lib/pos/variant-grams-core";
import { __runMenuLiveStepCoreTests } from "../../src/lib/inventory/menu-live-step-core";
import { __runMenuWaitingLinkCoreTests } from "../../src/lib/pos/menu-waiting-link-core";
import { __runPosImportFixCoreTests } from "../../src/lib/pos/pos-import-fix-core";
import { __runFlaggedCountScopeCoreTests } from "../../src/lib/inventory/flagged-count-scope-core";
import { __runCultiveraTypeFromCategoryCoreTests } from "../../src/lib/pos/cultivera-type-from-category-core";
import { __runFactReviewFocusCoreTests } from "../../src/lib/pos/fact-review-focus-core";
import { __runCostFillCoreTests } from "../../src/lib/noncannabis/cost-fill-core";
import { __runMergeReviewCoreTests } from "../../src/lib/pos/merge-review-core";
import { __runGoldenRecordCoreTests } from "../../src/lib/catalog/golden-record-core";
// R20 S20: enrichment follows the product identity (read ladder, survivorship, suggestion target, backfill).
import { __runEnrichmentIdentityCoreTests } from "../../src/lib/enrichment/enrichment-identity-core";
import { __runGapVectorCoreTests } from "../../src/lib/enrichment/gap-vector-core";
import { __runLookupJobCoreTests } from "../../src/lib/catalog/lookup-job-core";
import { __runLookupSnapshotCoreTests } from "../../src/lib/catalog/lookup-snapshot-core";
import { __runLookupProgressCoreTests } from "../../src/lib/catalog/lookup-progress-core";
import { __runPublishStoryCoreTests } from "../../src/lib/catalog/publish-story-core";
import { __runIntakeVersionCopyCoreTests } from "../../src/lib/pos/intake-version-copy-core";
import { __runDraftDeepLinkCoreTests } from "../../src/lib/catalog/draft-deep-link-core";
import { __runProductIdentityCoreTests } from "../../src/lib/catalog/product-identity-core";
import { __runIdentityColumnsCoreTests } from "../../src/lib/catalog/identity-columns-core";
import { __runAttachFactsCoreTests } from "../../src/lib/catalog/attach-facts-core";
import { __runApproveAttachCoreTests } from "../../src/lib/catalog/approve-attach-core";
import { __runSlugCoreTests } from "../../src/lib/catalog/slug-core";
import { __runFactAttachPolicyCoreTests } from "../../src/lib/catalog/fact-attach-policy-core";
import { __runAttachPlanCoreTests } from "../../src/lib/catalog/attach-plan-core";
import { __runOnboardingListCoreTests } from "../../src/lib/catalog/onboarding-list-core";
import { __runGeminiBatchCoreTests } from "../../src/lib/ai/gemini-batch-core";
import { __runBatchConsoleCoreTests } from "../../src/lib/ai/batch-console-core";
import { __runOnboardingBatchSendCoreTests } from "../../src/lib/ai/onboarding-batch-send-core";
import { __runCultiveraConfidenceCoreTests } from "../../src/lib/catalog/cultivera-confidence-core";
import { __runCcrsHeldBackTests } from "../../src/lib/compliance/ccrs-held-back-core";
import { __runCcrsResendRefusedCoreTests } from "../../src/lib/compliance/ccrs-resend-refused-core";
import { __runCcrsRecordsCompareTests } from "../../src/lib/compliance/ccrs-records-compare-core";
import { __runGeminiBatchExplainTests } from "../../src/lib/ai/gemini-batch-explain-core";
import { __runCcrsNeverBlockTests } from "../../src/lib/compliance/ccrs-never-block-core";
import { __runPosMenuTransportTests } from "../../src/lib/pos/pos-menu-transport-core";
import { __runVendorLookupProgressTests } from "../../src/lib/catalog/vendor-lookup-progress-core";
import { __runBatchRequeueTests } from "../../src/lib/ai/batch-requeue-core";
// R21 (C): the enrichment media-library picker (pickable, search, order, copy).
import { __runLibraryPickerCoreTests } from "../../src/lib/media/library-picker-core";
import { __runImageRecommendCoreTests } from "../../src/lib/catalog/image-recommend-core";
import { __runGeminiRequestCoreTests } from "../../src/lib/ai/gemini-request-core";
import { __runGeminiModelsCoreTests } from "../../src/lib/ai/gemini-models-core";
import { __runMasteringPreviewCoreTests } from "../../src/lib/inventory/mastering-preview-core";
// R22 (S37): the lot page's fill-only-when-empty product-link + attach-COA doors.
import { __runLotLinkCoreTests } from "../../src/lib/inventory/lot-link-core";
import { __runLotOnboardCoreTests } from "../../src/lib/inventory/lot-onboard-core";
import { __runMasteredMenuCoreTests } from "../../src/lib/products/mastered-menu-core";
import { __runApprovedRowCoreTests } from "../../src/lib/catalog/approved-row-core";
import { __runWaitingFactsCoreTests } from "../../src/lib/catalog/waiting-facts-core";
import { __runSeoDraftCoreTests } from "../../src/lib/enrichment/seo-draft-core";
// R24 (S36): explainable Fellegi-Sunter match weights for master suggestions.
import { __runMatchWeightsCoreTests } from "../../src/lib/products/match-weights-core";
import { __runSensoryFillCoreTests } from "../../src/lib/enrichment/sensory-fill-core";
import { __runMastersFilterCoreTests } from "../../src/lib/products/masters-filter-core";
import { __runFinalizeBannerCoreTests } from "../../src/lib/inventory/finalize-banner-core";
import { __runIdentityStampCoreTests } from "../../src/lib/inventory/identity-stamp-core";
import { __runGroundingCoreTests } from "../../src/lib/ai/grounding-core";
import { __runLookupFactsCoreTests } from "../../src/lib/inventory/lookup-facts-core";
import { __runVendorResolveCoreTests } from "../../src/lib/inventory/vendor-resolve-core";
import { __runCultiveraInvoiceTests } from "../../src/lib/inventory/pdf-cultivera-invoice-core";
import { __runGenericPdfTransportTests } from "../../src/lib/inventory/pdf-generic-transport-core";
import { __runEmailHarvestTests } from "../../src/lib/inbound-email/email-harvest-core";
import { __runOddFormatTests } from "../../src/lib/inbound-email/odd-format-core";
import { __runLlamaparseCoreTests } from "../../src/lib/inbound-email/llamaparse-core";
import { __runLlamaParseStatusCoreTests } from "../../src/lib/inbound-email/llamaparse-status-core";
import { __runTransportFieldsCoreTests } from "../../src/lib/inventory/transport-fields-core";
import { __runIntakeChecklistCoreTests } from "../../src/lib/inventory/intake-checklist-core";
import { __runIdCaptureCoreTests } from "../../src/lib/pos/id-capture-core";
import { __runCultiveraMenuCoreTests } from "../../src/lib/purchasing/cultivera-menu-core";
import { __runGrowflowMenuCoreTests } from "../../src/lib/purchasing/growflow-menu-core";
import { __runLeaflinkMenuCoreTests } from "../../src/lib/purchasing/leaflink-menu-core";
import { __runUnifiedSearchCoreTests } from "../../src/lib/purchasing/unified-search-core";
import { __runUnifiedMenusUiCoreTests } from "../../src/lib/purchasing/unified-menus-ui-core";
import { __runVendorMenuCoverageCoreTests } from "../../src/lib/purchasing/vendor-menu-coverage-core";
import { __runBudalertsCoreTests } from "../../src/lib/purchasing/budalerts-core";
import { __runVendorLogoCoreTests } from "../../src/lib/purchasing/vendor-logo-core";
import { __runEmailMenuCoreTests } from "../../src/lib/purchasing/email-menu-core";
import { __runCultiveraMenusUiCoreTests } from "../../src/lib/purchasing/cultivera-menus-ui-core";
import { __runCultiveraMediaCoreTests } from "../../src/lib/purchasing/cultivera-media-core";
import { __runCultiveraPoCoreTests } from "../../src/lib/purchasing/cultivera-po-core";
import { __runGrowflowMediaCoreTests } from "../../src/lib/purchasing/growflow-media-core";
import { __runGrowflowKbLinkCoreTests } from "../../src/lib/purchasing/growflow-kb-link-core";
import { __runLeaflinkMediaCoreTests } from "../../src/lib/purchasing/leaflink-media-core";
import { __runLeaflinkKbLinkCoreTests } from "../../src/lib/purchasing/leaflink-kb-link-core";
import { __runMenuDescriptionCoreTests } from "../../src/lib/purchasing/menu-description-core";
import { __runDescriptionQualityCoreTests } from "../../src/lib/purchasing/description-quality-core";
import { __runStrainDescriptionChoiceCoreTests } from "../../src/lib/purchasing/strain-description-choice-core";
import { __runMenuReadinessCoreTests } from "../../src/lib/purchasing/menu-readiness-core";
import { __runSaveAssetsCoreTests } from "../../src/lib/purchasing/save-assets-core";
import { __runWritebackTextCoreTests } from "../../src/lib/ai/kb/writeback-text-core";
import { __runCultiveraKbLinkCoreTests } from "../../src/lib/purchasing/cultivera-kb-link-core";
import { __runGrowflowMenuUiCoreTests } from "../../src/lib/purchasing/growflow-menu-ui-core";
import { __runMediaAutosaveCoreTests } from "../../src/lib/purchasing/media-autosave-core";
import { __runDraftSeedCoreTests } from "../../src/lib/inventory/draft-seed-core";
import { __runCultiveraOnboardingCoreTests } from "../../src/lib/inventory/cultivera-onboarding-core";
import { __runCultiveraVendorCoreTests } from "../../src/lib/inventory/cultivera-vendor-core";
import { __runCultiveraAutoStartCoreTests } from "../../src/lib/inventory/cultivera-auto-start-core";
import { __runCultiveraSurvivorshipCoreTests } from "../../src/lib/inventory/cultivera-survivorship-core";
import { __runCultiveraCategoryGateCoreTests } from "../../src/lib/inventory/cultivera-category-gate-core";
import { __runXlsxStructureCoreTests } from "../../src/lib/pos/xlsx-structure-core";
import { __runCultiveraCategoryReleaseCoreTests } from "../../src/lib/inventory/cultivera-category-release-core";
import { __runCultiveraWciaCoreTests } from "../../src/lib/inventory/cultivera-wcia-core";
import { __runCoaFromCultiveraCoreTests } from "../../src/lib/inventory/coa-from-cultivera-core";
import { __runCoaBatchCultiveraCoreTests } from "../../src/lib/inventory/coa-batch-cultivera-core";
import { __runCoaGmailSearchCoreTests } from "../../src/lib/inventory/coa-gmail-search-core";
import { __runCoaGmailDeepCoreTests } from "../../src/lib/inventory/coa-gmail-deep-core";
import { __runLotCoaManualCoreTests } from "../../src/lib/inventory/lot-coa-manual-core";
import { __runFixLaterViewCoreTests } from "../../src/lib/pos/fix-later-view-core";
import { __runCoaTrustAllCoreTests } from "../../src/lib/inventory/coa-trust-all-core";
import { __runCultiveraWciaBackfillCoreTests } from "../../src/lib/inventory/cultivera-wcia-backfill-core";
import { __runCoaArchiveBackfillCoreTests } from "../../src/lib/inventory/coa-archive-backfill-core";
import { __runCultiveraIntakeSuggestionCoreTests } from "../../src/lib/inventory/cultivera-intake-suggestion-core";
import { __runCultiveraCardRefreshCoreTests } from "../../src/lib/inventory/cultivera-card-refresh-core";
import { __runCultiveraReceivedFlagCoreTests } from "../../src/lib/inventory/cultivera-received-flag-core";
import { __runReceivingTableCoreTests } from "../../src/lib/inventory/receiving-table-core";
import { __runCcrsMigrationGarbageCoreTests } from "../../src/lib/compliance/ccrs-migration-garbage-core";
import { __runMenuImportsGuideCoreTests } from "../../src/lib/pos/menu-imports-guide-core";
import { __runWedgeScanCoreTests } from "../../src/lib/pos/wedge-scan-core";
import { __runSocketScanCoreTests } from "../../src/lib/pos/socket-scan-core";
import { __runSocketResilienceCoreTests } from "../../src/lib/pos/socket-resilience-core";
// SLICE 16 — full back-office inventory sellable at the register.
import { __runRegisterAvailabilityCoreTests } from "../../src/lib/pos/register-availability-core";
import { __runRegisterCoverageCoreTests } from "../../src/lib/pos/register-coverage-core";
import { __runRegisterFixLaterCoreTests } from "../../src/lib/pos/register-fix-later-core";
import { __runRegisterLoyaltySignupCoreTests } from "../../src/lib/pos/register-loyalty-signup-core";
import { __runCustomerTableCoreTests } from "../../src/lib/customers/customer-table-core";
import { __runScanExactSizeCoreTests } from "../../src/lib/pos/scan-exact-size-core";
import { __runPickupHandoverCoreTests } from "../../src/lib/pos/pickup-handover-core";
import { __runRestoreToSaleCoreTests } from "../../src/lib/inventory/restore-to-sale-core";
import { __runTransactionHistoryCoreTests } from "../../src/lib/pos/transaction-history-core";
import { __runBlockedStockFixCoreTests } from "../../src/lib/inventory/blocked-stock-fix-core";
import { __runReceiptReprintCoreTests } from "../../src/lib/pos/receipt-reprint-core";
import { __runComparisonBasisCoreTests } from "../../src/lib/admin/comparison-basis-core";
import { __runRefundMetricsCoreTests } from "../../src/lib/admin/refund-metrics-core";
import { __runRegisterLoyaltyCoreTests } from "../../src/lib/pos/register-loyalty-core";
import { __runOrderToCartCoreTests } from "../../src/lib/pos/order-to-cart-core";
import { __runMemberMatchCoreTests } from "../../src/lib/pos/member-match-core";
import { __runActiveSaleResumeCoreTests } from "../../src/lib/pos/active-sale-resume-core";
import { __runMenuNameDisplayCoreTests } from "../../src/lib/pos/menu-name-display-core";
import { __runMedicalTestModeCoreTests } from "../../src/lib/pos/medical-testmode-core";
import { __runEndorsementSwitchCoreTests } from "../../src/lib/medical/endorsement-switch-core";
import { __runSawPrefillCoreTests } from "../../src/lib/pos/saw-prefill-core";
import { __runBackLinkTests } from "../../src/lib/admin/back-link-core";
import { __runPostgrestEscapeTests } from "../../src/lib/supabase/postgrest-escape";
import { __runPgBigintTests } from "../../src/lib/supabase/pg-bigint";
import { __runPrintRetryCoreTests } from "../../src/lib/printing/print-retry-core";
import { __runPrinterHeartbeatCoreTests } from "../../src/lib/printing/printer-heartbeat-core";
import { __runDeviceHeartbeatCoreTests } from "../../src/lib/pos/device-heartbeat-core";
import { __runOrdersBoardSnapshotCoreTests } from "../../src/lib/orders/orders-board-snapshot-core";
import { __runPollGateCoreTests } from "../../src/lib/ui/poll-gate-core";
// USAGE-2 -- explicit menu column lists (no select("*") on the 6 MB menu read path).
import { __runMenuColumnsCoreTests } from "../../src/lib/pos/menu-columns-core";
// D-68 -- the ONE place that decides which secret a CloudPRNT request carries.
// Registered here because /api/cloudprnt passes BOTH the shared poll token and
// the per-receipt job token on the same `?token=` parameter: reading the query
// first for both meant Star's own GET/DELETE steps 401'd themselves and no
// receipt could ever be fetched. Pure: no I/O.
import { __runCloudPrntAuthCoreTests } from "../../src/lib/printing/cloudprnt-auth-core";
import { __runRevenueBasisTests } from "../../src/lib/reports/revenue-basis";
import { __runRejectedReportTests } from "../../src/lib/pos/rejected-report-core";
import { __runReservationExpiryTests } from "../../src/lib/orders/reservation-expiry-core";
import { __runListWindowTests } from "../../src/lib/admin/list-window-core";
import { __runListFilterTests } from "../../src/lib/admin/list-filter-core";
import { __runSpecialDiscountTests } from "../../src/lib/discounts/special-discount-core";
import { __runEmployeeLoanTests } from "../../src/lib/pos/employee-loan-core";
import { __runSpecialDiscountSaleTests } from "../../src/lib/pos/special-discount-sale-core";
import { __runSpecialDiscountReportTests } from "../../src/lib/discounts/special-discount-report-core";
import { __runSafeCoreTests } from "../../src/lib/registers/safe-core";
import { __runEodCoreTests } from "../../src/lib/registers/eod-core";
import { __runConstantTimeTests } from "../../src/lib/security/constant-time";
import { __runGramsPerOunceTests } from "../../src/lib/compliance/grams-per-ounce";
import { __runEnrichmentMatchCoreTests } from "../../src/lib/enrichment/match-core";
import { __runPublishGuardTests } from "../../src/lib/pos/publish-guard-core";
import { __runPublishArchiveRuleTests } from "../../src/lib/pos/publish-archive-rule-core";
import { __runPublishQueueTests } from "../../src/lib/pos/publish-queue-core";
import { __runBatchStagingTests } from "../../src/lib/inventory/batch-staging-core";
import { __runCutoverGuardTests } from "../../src/lib/inventory/cutover-guard-core";
import { __runVendorIdentityCoreTests } from "../../src/lib/inventory/vendor-identity-core";
import { __runRestockPreviewViewTests } from "../../src/lib/inventory/restock-preview-view-core";
import { __runMenuImportsCutoverTests } from "../../src/lib/inventory/menu-imports-cutover-core";
// S22 - Enrichment list: filter by manifest/invoice, sort by newest from receiving.
import { __runEnrichmentManifestCoreTests } from "../../src/lib/enrichment/enrichment-manifest-core";
import { __runIssueFixLinkCoreTests } from "../../src/lib/pos/issue-fix-link-core";
import { __runPageTabsCoreTests } from "../../src/lib/admin/page-tabs-core";
import { __runIssuesCoreTests } from "../../src/lib/admin/issues-core";
// Round 12 -- Cultivera fix reachability: the product Visibility control now
// writes the live menu (planner is pure), and the lot page points Cultivera-
// import lots at Bulk fill for their blank fields.
import { __runProductVisibilityCoreTests } from "../../src/lib/enrichment/product-visibility-core";
import { __runMigrationLotFixCoreTests } from "../../src/lib/inventory/migration-lot-fix-core";
import { __runManifestEventLabelsCoreTests } from "../../src/lib/inventory/manifest-event-labels-core";
import { __runIntakeCountCoreTests } from "../../src/lib/inventory/intake-count-core";
import { __runInboundReconcileCoreTests } from "../../src/lib/inbound-email/inbound-reconcile-core";
import { __runOffboardingCoreTests } from "../../src/lib/staffing/offboarding-core";
import { __runGrowFlowInvoiceTests } from "../../src/lib/inventory/pdf-growflow-invoice-core";
import { __runManifestSiblingTests } from "../../src/lib/inventory/manifest-sibling-core";
import { __runSameEmailGuardTests } from "../../src/lib/inbound-email/same-email-guard-core";
import { __runMediaDescribeTests } from "../../src/lib/media/media-describe-core";
import { __runAiCostCoreTests } from "../../src/lib/ai/ai-cost-core";
import { __runBriaCoreTests } from "../../src/lib/media/bria-core";
import { __runRmbgFreeCoreTests } from "../../src/lib/media/rmbg-free-core";
import { __runMediaReviewTests } from "../../src/lib/media/media-review-core";
import { __runLibraryV2CoreTests } from "../../src/lib/media/library-v2-core";
import { __runImageSeoCoreTests } from "../../src/lib/seo/image-seo-core";
import { __runMenuCardFallbackTests } from "../../src/lib/menu/menu-card-fallback-core";
import { __runDuplicateDeliveryGuardTests } from "../../src/lib/inventory/duplicate-delivery-guard-core";
import { __runNcPosCatalogTests } from "../../src/lib/noncannabis/pos-catalog-core";
import { __runNcReportFactsTests } from "../../src/lib/noncannabis/report-facts-core";
import { __runNcTypesCoreTests } from "../../src/lib/noncannabis/types-core";
import { __runNcShopCardsTests } from "../../src/lib/noncannabis/shop-cards-core";
import { __runNcOnlineTests } from "../../src/lib/noncannabis/online-core";
import { __runMenuCollectionsTests } from "../../src/lib/menu/menu-collections-core";
import { __runInvoiceTotalCheckTests } from "../../src/lib/inventory/invoice-total-check-core";
import { __runInvoiceAdjustmentsTests } from "../../src/lib/inventory/invoice-adjustments-core";
// SLICE 39 connectivity audit: the 41 suites below existed but ran nowhere.
import { __runAdminNavTests } from "../../src/components/admin/admin-nav-core";
import { __runSageExportsCoreTests } from "../../src/lib/accounting/sage-exports-core";
import { __runSageHelperCoreTests } from "../../src/lib/accounting/sage-helper-core";
import { __runSage50CoreTests } from "../../src/lib/accounting/sage50-core";
import { __runSageAgentCoreTests } from "../../src/lib/accounting/sage-agent-core"; // A2
import { __runSageListsCoreTests } from "../../src/lib/accounting/sage-lists-core"; // UX2
import { __runSageStatementsCoreTests } from "../../src/lib/accounting/sage-statements-core"; // UX5
import { __runSageSampleCoreTests } from "../../src/lib/accounting/sage-sample-core"; // A4
import { __runSageBridgeCoreTests } from "../../src/lib/accounting/sage-bridge-core"; // SB3-SB6
import { __runAuditAnomalyTests } from "../../src/lib/admin/audit-anomaly-core";
import { __runCockpitTests } from "../../src/lib/admin/cockpit-core";
import { __runMobileCoreTests } from "../../src/lib/admin/mobile-core";
import { __runStoreProfileTests } from "../../src/lib/admin/store-profile-core";
import { __runKbNotesTests } from "../../src/lib/ai/kb/kb-notes-core";
import { __runProductImageEditTests } from "../../src/lib/ai/kb/product-images-core";
import { __runProductResearchCoreTests } from "../../src/lib/enrichment/research-core";
import { __runEnrichmentLookupQueryCoreTests } from "../../src/lib/enrichment/lookup-query-core";
// strain-lookup-core imports the server-only compliance module (like
// product-lookup-core), so it is NOT run here; its self-tests run via
// tests/compliance/strain-lookup-core.test.ts. strain-type-suggest-core is
// pure (only the strains-data seed + taxonomy) and runs here.
import { __runStrainTypeSuggestCoreTests } from "../../src/lib/ai/kb/strain-type-suggest-core";
import { __runStrainVocabCoreTests } from "../../src/lib/ai/kb/strain-vocab-core";
// ccrs-category-match-core is pure (no server-only imports; the DB loader lives
// in writeback.ts and just feeds it category rows), so it runs here.
import { __runCcrsCategoryMatchCoreTests } from "../../src/lib/ai/kb/ccrs-category-match-core";
// ccrs-vocabulary-core is pure (derives from compliance/ccrs-batch-core, which
// is itself pure and tsx-safe), so it runs here.
import { __runCcrsVocabularyCoreTests } from "../../src/lib/ai/kb/ccrs-vocabulary-core";
// unmapped-ccrs-core is pure (imports only ccrs-vocabulary-core + ccrs-batch-core
// constants; the DB loader lives in unmapped-ccrs-server.ts), so it runs here.
import { __runUnmappedCcrsCoreTests } from "../../src/lib/ai/kb/unmapped-ccrs-core";
import { __runWebauthnCoreTests } from "../../src/lib/auth/webauthn-core";
import { __runNormalizeTests } from "../../src/lib/cms/email-events/normalize-core";
import { __runVerifyTests } from "../../src/lib/cms/email-events/verify-core";
import { __runImageSpecTests } from "../../src/lib/cms/image-spec-core";
import { __runContentSelectCoreTests } from "../../src/lib/cms/content-select-core";
import { __runContentReachabilityCoreTests } from "../../src/lib/cms/content-reachability-core";
import { __runPageWordingCoreTests } from "../../src/lib/cms/page-wording-core";
import { __runPolicyDocCoreTests } from "../../src/lib/cms/policy-doc-core";
import { __runSpecialsPresentationCoreTests } from "../../src/lib/specials/specials-presentation-core";
import { __runHomeSectionSettingsTests } from "../../src/lib/cms/home-section-settings-core";
import { __runOrderNamePoolCoreTests } from "../../src/lib/orders/order-name-pool-core";
import { __runOrderNameRotationCoreTests } from "../../src/lib/orders/order-name-rotation-core";
import { __runQrCoreTests } from "../../src/lib/printing/qr-core";
import { __runOrderNamePrefetchCoreTests } from "../../src/lib/pos/order-name-prefetch-core";
import { __runLogoPrintCoreTests } from "../../src/lib/printing/logo-print-core";
import { __runOrderNameComplianceTests } from "../../src/lib/orders/order-name-compliance-core";
import { __runNewOrderWatchCoreTests } from "../../src/lib/orders/new-order-watch-core";
import { __runMedicalContentCoreTests } from "../../src/lib/medical/medical-content-core";
import { __runLoyaltyContentCoreTests } from "../../src/lib/loyalty/loyalty-content-core";
import { __runLoyaltyLogoCoreTests } from "../../src/lib/loyalty/loyalty-logo-core";
import { __runAboutSideCoreTests } from "../../src/lib/about/about-side-core";
import { __runVendorCenterCoreTests } from "../../src/lib/vendors/vendor-center-core";
import { __runBrandKitCoreTests } from "../../src/lib/brand/brand-kit-core";
import { __runMediaFoldersCoreTests } from "../../src/lib/media/folders-core";
import { __runLoyaltyHeroCoreTests } from "../../src/lib/loyalty/loyalty-hero-core";
import { __runShopCarouselCoreTests } from "../../src/lib/cms/shop-carousel-core";
import { __runMenuSpecialFiltersTests } from "../../src/lib/menu/menu-special-filters-core";
import { __runMenuDohCoreTests } from "../../src/lib/menu/menu-doh-core";
import { __runMenuDohFilterCoreTests } from "../../src/lib/menu/menu-doh-filter-core";
// SLICE 18B — the sales-limit classification shop facet + the register's
// classification search keywords.
import { __runMenuClassificationFilterTests } from "../../src/lib/menu/menu-classification-filter-core";
import { __runPosClassificationSearchTests } from "../../src/lib/pos/classification-search-core";
// SLICE 18C — the on-card classification pills + the PDP allowance disclosure.
import { __runMenuClassificationBadgeTests } from "../../src/lib/menu/menu-classification-badge-core";
import { __runMenuDohBadgeCoreTests } from "../../src/lib/menu/menu-doh-badge-core";
import { __runCcrsIdentifierTests } from "../../src/lib/compliance/ccrs-identifiers";
import { __runCcrsAdjustmentTests } from "../../src/lib/compliance/ccrs-inventory-adjustment-core";
import { __runCcrsSubmitGateTests } from "../../src/lib/compliance/ccrs-submit-gate-core";
// CCRS Bible Part 17 S-17a: withhold-reason classes, next steps, uncapped row text.
import { __runCcrsIssueDisplayTests } from "../../src/lib/compliance/ccrs-issue-display-core";
import { __runCcrsIdentityGuardCoreTests } from "../../src/lib/compliance/ccrs-identity-guard-core";
import { __runCountAutocompleteCoreTests } from "../../src/lib/pos/count-autocomplete-core";
import { __runBadProductQueueCoreTests } from "../../src/lib/promotions/bad-product-queue-core";
import { __runPromoPreviewCoreTests } from "../../src/lib/promotions/promo-preview-core";
import { __runPreflightTriageCoreTests } from "../../src/lib/syndication/preflight-triage-core";
import { __runCcrsLotProductTests } from "../../src/lib/compliance/ccrs-lot-product-core";
import { __runCcrsSigninTests } from "../../src/lib/compliance/ccrs-signin-core";
// CCRS Bible Part 09 S-17d: hand-over plan from the integrator (first upload date).
import { __runCcrsHandoverTests } from "../../src/lib/compliance/ccrs-handover-core";
import { __runCcrsMailCoreTests } from "../../src/lib/compliance/ccrs-mail-core";
import { __runCcrsStrategyCoreTests } from "../../src/lib/compliance/ccrs-strategy-core";
import { __runCcrsWatchdogCoreTests } from "../../src/lib/compliance/ccrs-watchdog-core";
import { __runCcrsReseedCoreTests } from "../../src/lib/compliance/ccrs-reseed-core";
import { __runCcrsDeliveryCoreTests } from "../../src/lib/compliance/ccrs-delivery-core";
import { __runCcrsLateWeeksTests } from "../../src/lib/compliance/ccrs-late-weeks-core";
import { __runCcrsEqualizeCoreTests } from "../../src/lib/compliance/ccrs-equalize-core";
import { __runCcrsWeekStatusTests } from "../../src/lib/compliance/ccrs-week-status-core";
import { __runCcrsLotFactsProductTests } from "../../src/lib/compliance/ccrs-lot-facts-product-core";
import { __runCcrsHeldBackFixCoreTests } from "../../src/lib/compliance/ccrs-held-back-fix-core";
import { __runCcrsNameRepairCoreTests } from "../../src/lib/compliance/ccrs-name-repair-core";
import { __runCcrsUploadGateCoreTests } from "../../src/lib/compliance/ccrs-upload-gate-core";
import { __runCcrsAutoUploadCoreTests } from "../../src/lib/compliance/ccrs-auto-upload-core";
import { __runCcrsAutobotTestCoreTests } from "../../src/lib/compliance/ccrs-autobot-test-core";
import { __runCcrsStaleMailCoreTests } from "../../src/lib/compliance/ccrs-stale-mail-core";
import { __runCcrsCopyVerifyCoreTests } from "../../src/lib/compliance/ccrs-copy-verify-core";
import { __runReturnCorrectionsTests } from "../../src/lib/compliance/ccrs-return-corrections-core";
import { __runCcrsTransferTests } from "../../src/lib/compliance/ccrs-transfer-core";
import { __runCcrsIntakeIdTests } from "../../src/lib/compliance/ccrs-intake-id-core";
import { __runInventoryDeltaTests } from "../../src/lib/compliance/ccrs-inventory-delta-core";
import { __runIntegratorApiTests } from "../../src/lib/compliance/ccrs-integrator-api-core";
import { __runResetProofTests } from "../../src/lib/accounting/reset-proof-core";
import { __runComplianceHealthTests } from "../../src/lib/compliance/compliance-health-core";
import { __runExcisePaymentCoreTests } from "../../src/lib/compliance/excise-payment-core";
import { __runExciseSendCoreTests } from "../../src/lib/compliance/excise-send-core";
import { __runCcrsManifestCsvTests } from "../../src/lib/inventory/ccrs-manifest-csv-core";
import { __runScanCoreTests } from "../../src/lib/inventory/cycle-count-scan-core";
import { __runDispositionTests } from "../../src/lib/inventory/intake-disposition-core";
import { __runIntakeReviewTests } from "../../src/lib/inventory/intake-review-core";
import { __runIntakeReviewAdapterTests } from "../../src/lib/inventory/intake-review-adapter";
import { __runLotActivationGateTests } from "../../src/lib/inventory/lot-activation-gate-core";
import { __runManifestPipelineTests } from "../../src/lib/inventory/manifest-pipeline-core";
import { __runSampleLotCoreTests } from "../../src/lib/inventory/sample-lot-core";
import { __runCandidateStartCoreTests } from "../../src/lib/staffing/candidate-start-core";
import { __runCannabisLineCoreTests } from "../../src/lib/compliance/cannabis-line-core";
import { __runLotLifecycleCoreTests } from "../../src/lib/inventory/lot-lifecycle-core";
import { __runManualAdjustmentCoreTests } from "../../src/lib/inventory/manual-adjustment-core";
import { __runDestructionQueueTests } from "../../src/lib/inventory/destruction-queue-core";
import { __runDestructionLotStatusCoreTests } from "../../src/lib/inventory/destruction-lot-status-core";
import { __runHeldStockCoreTests as __runInventoryHeldStockCoreTests } from "../../src/lib/inventory/held-stock-core";
import { __runVendorReturnCoreTests } from "../../src/lib/inventory/vendor-return-core";
import { __runDestructionRecordCoreTests } from "../../src/lib/inventory/destruction-record-core";
import { __runRecallEventCoreTests } from "../../src/lib/inventory/recall-event-core";
import { __runDestructionEvidenceCoreTests } from "../../src/lib/inventory/destruction-evidence-core";
import { __runVendorReturnPacketCoreTests } from "../../src/lib/inventory/vendor-return-packet-core";
import { __runDrawerFigureCoreTests } from "../../src/lib/registers/drawer-figure-core";
import { __runSecondCountCoreTests } from "../../src/lib/registers/second-count-core";
import { __runDrawerCorrectionCoreTests } from "../../src/lib/registers/drawer-correction-core";
import { __runDrawerPopCoreTests } from "../../src/lib/registers/drawer-pop-core";
import { __runOverShortWarningCoreTests } from "../../src/lib/registers/over-short-warning-core";
import { __runDepositBagFlowTests } from "../../src/lib/registers/deposit-bag-flow-core";
import { __runEodSheetTests } from "../../src/lib/registers/eod-sheet-core";
import { __runMasterTillTests } from "../../src/lib/registers/master-till-core";
import { __runShiftEndCoreTests } from "../../src/lib/registers/shift-end-core";
import { __runClockCoreTests } from "../../src/lib/pos/clock-core";
import { __runBreakClockCoreTests } from "../../src/lib/staffing/break-clock-core";
import { __runMealAnswerCoreTests } from "../../src/lib/staffing/meal-answer-core";
import { __runLittleSafeTests } from "../../src/lib/registers/little-safe-core";
import { __runSupplyRunTests } from "../../src/lib/registers/supply-run-core";
import { __runExpiredStockCoreTests } from "../../src/lib/inventory/expired-stock-core";
import { __runLotCountCheckCoreTests } from "../../src/lib/inventory/lot-count-check-core";
import { __runMenuNameMismatchCoreTests } from "../../src/lib/menu/menu-name-mismatch-core";
import { __runCardCannabinoidTests } from "../../src/lib/menu/card-cannabinoids";
import { __runCycleCountSheetTests } from "../../src/lib/inventory/cycle-count-sheet-core";
import { __runCardIdentityCoreTests } from "../../src/lib/menu/card-identity-core";
import { __runReprocessCoreTests } from "../../src/lib/inventory/reprocess-core";
import { __runTransformCoreTests } from "../../src/lib/pos/transform";
import { __runCultiveraNoncannabisGateCoreTests } from "../../src/lib/pos/cultivera-noncannabis-gate-core";
import { __runCultiveraWciaCoverageCoreTests } from "../../src/lib/pos/cultivera-wcia-coverage-core";
import { __runCultiveraRunReportCoreTests } from "../../src/lib/pos/cultivera-run-report-core";
import { __runCultiveraMailHarvestCoreTests } from "../../src/lib/pos/cultivera-mail-harvest-core";
import { __runCultiveraMailMatchCoreTests } from "../../src/lib/pos/cultivera-mail-match-core";
import { __runCultiveraMailHarvestRunCoreTests } from "../../src/lib/pos/cultivera-mail-harvest-run-core";
import { __runCultiveraCoverageCoreTests } from "../../src/lib/pos/cultivera-coverage-core";
import { __runCultiveraMailReadCoreTests } from "../../src/lib/pos/cultivera-mail-read-core";
import { __runCultiveraMailReadBgCoreTests } from "../../src/lib/pos/cultivera-mail-read-bg-core";
import { __runSprintStatusCoreTests } from "../../src/lib/ai/sprint-status-core";
import { __runPromoFixCoreTests } from "../../src/lib/promotions/promo-fix-core";
import { __runPromoBlockerFixCoreTests } from "../../src/lib/promotions/promo-blocker-fix-core";
import { __runLotLivePriceCoreTests } from "../../src/lib/inventory/lot-live-price-core";
import { __runCultiveraMailApplyCoreTests } from "../../src/lib/pos/cultivera-mail-apply-core";
import { __runStrainTerpeneTests } from "../../src/lib/menu/strain-terpenes";
import { __runKbStrainOverlayCoreTests } from "../../src/lib/menu/kb-strain-overlay-core";
import { __runReceivedDateBulkCoreTests } from "../../src/lib/inventory/received-date-bulk-core";
import { __runStrainTaxonomyTests } from "../../src/lib/menu/strain-taxonomy";
import { __runPosCorsCoreTests } from "../../src/lib/pos/cors-core";
import { __runPosApiBaseCoreTests } from "../../src/lib/pos/api-base-core";
import { __runCapacitorConfigCoreTests } from "../../src/lib/pos/capacitor-config-core";
import { __runIosBuildConfigCoreTests } from "../../src/lib/pos/ios-build-config-core";
import { __runStarPrinterCoreTests } from "../../src/lib/pos/star-printer-core";
import { __runPrinterPairingCoreTests } from "../../src/lib/pos/printer-pairing-core";
import { __runPosStorageCoreTests } from "../../src/lib/pos/pos-storage-core";
import { __runPosSecureStoreCoreTests } from "../../src/lib/pos/pos-secure-store-core";
import { __runRegisterHostCoreTests } from "../../src/lib/pos/register-host-core";
import { __runThemeContrastCoreTests } from "../../src/lib/pos/theme-contrast-core";
import { __runVariantSortTests } from "../../src/lib/menu/variant-sort";
import { __runVariantCollapseTests } from "../../src/lib/menu/variant-collapse-core";
import { __runNonCannabisTests } from "../../src/lib/naming/noncannabis-core";
import { __runNamingConventionTests } from "../../src/lib/naming/convention-core";
import { __runCcrsProductNameCoreTests } from "../../src/lib/compliance/ccrs-product-name-core";
import { __runNachaCoreTests } from "../../src/lib/payments/nacha-core";
import { __runAchAuthorizationCoreTests } from "../../src/lib/payments/ach-authorization-core";
import { __runVaultReleaseNoticeCoreTests } from "../../src/lib/payments/vault-release-notice-core";
import { __runVaultReleaseCoreTests } from "../../src/lib/payments/vault-release-core";
import { __runVendorAchEnrollmentTests } from "../../src/lib/payments/vendor-ach-enrollment-core";
import { __runEmployeeAchCardTests } from "../../src/lib/payroll/employee-ach-card-core";
import { __runAchDocumentIntakeTests } from "../../src/lib/payments/ach-document-intake-core";
import { __runKeyedHashTests } from "../../src/lib/security/keyed-hash";
import { __runPdfTextCoreTests } from "../../src/lib/payments/pdf-text-core";
import { __runAchEsignCoreTests } from "../../src/lib/payments/ach-esign-core";
import { __runVendorEsignCoreTests } from "../../src/lib/payments/vendor-esign-core";
import { __runAchReturnLogCoreTests } from "../../src/lib/payments/ach-return-log-core";
import { __runAchOpsCoreTests } from "../../src/lib/payments/ach-ops-core";
import { __runAchOpsUiCoreTests } from "../../src/lib/payments/ach-ops-ui-core";
import { __runAchAuthorityCoreTests } from "../../src/lib/auth/ach-authority-core";
import { __runAchGateCoreTests } from "../../src/lib/payments/ach-gate-core";
import { __runTimberlandProfileCoreTests } from "../../src/lib/payments/timberland-profile-core";
import { __runAchBankWatchCoreTests } from "../../src/lib/payments/ach-bank-watch-core";
import { __runAchNoticeMailCoreTests } from "../../src/lib/payments/ach-notice-mail-core";
import { __runAchPoliciesCoreTests } from "../../src/lib/payments/ach-policies-core";
import { __runAchBankSetupCoreTests } from "../../src/lib/payments/ach-bank-setup-core";
import { __runAchTestDayCoreTests } from "../../src/lib/payments/ach-test-day-core";
import { __runTimberlandOriginatorCoreTests } from "../../src/lib/payments/timberland-originator-core";
import { __runTimberlandPreviewCoreTests } from "../../src/lib/payments/timberland-preview-core";
import { __runAchFileLedgerCoreTests } from "../../src/lib/payments/ach-file-ledger-core";
import { __runTimberlandBankStepsCoreTests } from "../../src/lib/payments/timberland-bank-steps-core";
import { __runTimberlandLimitsCoreTests } from "../../src/lib/payments/timberland-limits-core";
import { __runTimberlandDeadlineCoreTests } from "../../src/lib/payments/timberland-deadline-core";
import { __runTimberlandPrenoteCoreTests } from "../../src/lib/payments/timberland-prenote-core";
import { __runTimberlandFileCheckerCoreTests, testFileForChecker } from "../../src/lib/payments/timberland-file-checker-core";
import { __runAchReversalSheetCoreTests } from "../../src/lib/payments/ach-reversal-sheet-core";
import { __runAchYearlyReviewCoreTests } from "../../src/lib/payments/ach-yearly-review-core";
import { __runTimberlandFundingCoreTests } from "../../src/lib/payments/timberland-funding-core";
import { __runTimberlandGoLiveCoreTests } from "../../src/lib/payments/timberland-golive-core";
import { __runTimberlandObligationsCoreTests } from "../../src/lib/payments/timberland-obligations-core";
import { __runOfacScreeningCoreTests } from "../../src/lib/payments/ofac-screening-core";
import { __runAchPaymentsReportCoreTests } from "../../src/lib/reports/ach-payments-report-core";
import { __runSiteDomainCoreTests } from "../../src/lib/site/site-domain-core";
import { __runAchCalendarCoreTests } from "../../src/lib/payments/ach-calendar-core";
import { __runAchGuideCoreTests } from "../../src/lib/payments/ach-guide-core";
import { __runBannerDesignCoreTests } from "../../src/lib/cms/banner-design-core";
import { __runBannerElementsTests } from "../../src/lib/cms/banner-elements-core";
import { __runHomeSlideAdvancedCoreTests } from "../../src/lib/cms/home-slide-advanced-core";
import { __runBannerScheduleCoreTests } from "../../src/lib/cms/banner-schedule-core";
import { __runImageOptimizeCoreTests } from "../../src/lib/media/image-optimize-core";
import { __runClickEventsTests } from "../../src/lib/analytics/click-events-core";
import { __runBannerCompareTests } from "../../src/lib/analytics/banner-compare-core";
import { __runColorInputTests } from "../../src/lib/cms/color-input-core";
import { __runCustomFontTests } from "../../src/lib/cms/custom-font-core";
import { __runBannerArrangeTests } from "../../src/lib/cms/banner-arrange-core";
import { __runButtonFxTests } from "../../src/lib/cms/button-fx-core";
import { __runBannerGuidesTests } from "../../src/lib/cms/banner-guides-core";
import { __runStudioZoomTests } from "../../src/lib/cms/studio-zoom-core";
import { __runBannerMotionTests } from "../../src/lib/cms/banner-motion-core";
import { __runBannerAtmosTests } from "../../src/lib/cms/banner-atmos-core";
import { __runBannerCurveTests } from "../../src/lib/cms/banner-curve-core";
import { __runGarmentCatalogTests } from "../../src/lib/merch-studio/garment-catalog-core";
import { __runGarmentPreviewTests } from "../../src/lib/merch-studio/garment-preview-core";
import { __runArtPrepTests } from "../../src/lib/merch-studio/art-prep-core";
import { __runPrintLayersTests } from "../../src/lib/printing/print-layers-core";
import { __runOptimizerTests } from "../../src/lib/merch-studio/optimizer-core";
import { __runPrintRulesTests } from "../../src/lib/merch-studio/print-rules-core";
import { __runFulfillmentTests } from "../../src/lib/merch-studio/fulfillment-core";
import { __runGarmentViewsTests } from "../../src/lib/merch-studio/garment-views-core";
import { __runMerchDesignTests } from "../../src/lib/merch-studio/merch-design-core";
import { __runPrintExportTests } from "../../src/lib/merch-studio/print-export-core";
import { __runSavedGarmentsTests } from "../../src/lib/merch-studio/saved-garments-core";
import { __runListingPackageTests } from "../../src/lib/merch-studio/listing-package-core";
import { __runPrintfileCheckTests } from "../../src/lib/merch-studio/printfile-check-core";
import { __runMerchAdTests } from "../../src/lib/merch/merch-ad-core";
import { __runMerchCatalogTests } from "../../merch-site/lib/catalog-core";
import { __runCheckoutCoreTests as __runMerchCheckoutTests } from "../../merch-site/lib/checkout-core";
import { __runOrdersCoreTests as __runMerchOrdersTests } from "../../merch-site/lib/orders-core";
import { __runRegionCoreTests as __runMerchRegionTests } from "../../merch-site/lib/region-core";
import { __runSiteContentCoreTests as __runMerchSiteContentTests } from "../../merch-site/lib/site-content-core";
import { __runSeoCoreTests as __runMerchSeoTests } from "../../merch-site/lib/seo-core";
import { __runPageHelpersTests } from "../../src/lib/admin/page-helpers-core";
import { __runBrandSizesTests } from "../../src/lib/brand/brand-sizes-core";
import { __runMerchOrdersPanelTests } from "../../src/lib/orders/merch-orders-core";
import { __runCashierReportCoreTests } from "../../src/lib/registers/cashier-report-core";
import { __runTipsCoreTests } from "../../src/lib/staffing/tips-core";
import { __runRefundCogsCoreTests } from "../../src/lib/accounting/refund-cogs-core";
import { __runMerchInventoryTests } from "../../src/lib/merch/merch-inventory-core";
import { __runMerchReportsTests } from "../../src/lib/merch/merch-reports-core";
import { BLANKS as MERCH_BLANKS } from "../../src/lib/merch-studio/garment-catalog-core";
import { __runBannerLiveTests } from "../../src/lib/cms/banner-live-core";
import { __runBannerImageTests } from "../../src/lib/cms/banner-image-core";
import { __runBannerEnterTests } from "../../src/lib/cms/banner-enter-core";
import { __runWebVitalsTests } from "../../src/lib/analytics/web-vitals-core";
import { __runStoreHoursCoreTests } from "../../src/lib/seo/store-hours-core";
import { __runDesignMoveCoreTests } from "../../src/lib/cms/design-move-core";
import { __runBannerSplitTests } from "../../src/lib/cms/banner-split-core";
import { __runDesignDragCoreTests } from "../../src/lib/cms/design-drag-core";
import { __runBannerAiCoreTests } from "../../src/lib/cms/banner-ai-core";
import { __runLinkTargetCoreTests } from "../../src/lib/cms/link-target-core";
import { __runEditTargetCoreTests } from "../../src/lib/cms/edit-target-core";
import { __runGifCoreTests } from "../../src/lib/media/gif-core";
import { __runUploadPolicyCoreTests } from "../../src/lib/media/upload-policy-core";
import { __runCarouselAutoplayCoreTests } from "../../src/lib/site/carousel-autoplay-core";
import { __runFileSignatureCoreTests } from "../../src/lib/media/file-signature-core";
import { __runBannerAnimTests } from "../../src/lib/cms/banner-anim-core";
import { __runEditConflictCoreTests } from "../../src/lib/cms/edit-conflict-core";
import { __runContentScheduleCoreTests } from "../../src/lib/cms/content-schedule-core";
import { __runContentReleaseCoreTests } from "../../src/lib/cms/content-release-core";
import { __runSeoOverrideCoreTests } from "../../src/lib/seo/seo-override-core";
import { __runMenuFacetsCoreTests } from "../../src/lib/menu/menu-facets-core";
import { __runMenuSizeFacetCoreTests } from "../../src/lib/menu/menu-size-facet-core";
import { __runMenuMgFacetCoreTests } from "../../src/lib/menu/menu-mg-facet-core";
import { __runPriorityNavCoreTests } from "../../src/lib/site/priority-nav-core";
import { __runProductTagsCoreTests } from "../../src/lib/menu/product-tags-core";
import { __runVendorGeminiResearchTests } from "../../src/lib/vendors/vendor-gemini-research-core";
import { __runBlurPlaceholderCoreTests } from "../../src/lib/media/blur-placeholder-core";
import { __runTypeCardsTests } from "../../src/lib/cms/type-cards-core";
import { __runLoyaltyConsentTests } from "../../src/lib/loyalty/loyalty-consent-core";
import { __runVendorEsignAppCoreTests } from "../../src/lib/payments/vendor-esign-app-core";
import { __runVendorAchTests } from "../../src/lib/payments/vendor-ach-core";
import { __runPayeeBankingCoreTests } from "../../src/lib/payments/payee-banking-core";
import { __runPayrollCoreTests } from "../../src/lib/payroll/payroll-core";
import { __runPayrollGuardrailsCoreTests } from "../../src/lib/payroll/payroll-guardrails-core";
import { __runInventoryCatalogTests } from "../../src/lib/pos/inventory-type-catalog";
import { __runCode128Tests } from "../../src/lib/printing/code128-core";
import { __runLabelStockTests } from "../../src/lib/printing/label-stock-core";
import { __runEanUpcTests } from "../../src/lib/printing/ean-upc-core";
import { __runLabelBarcodeTests } from "../../src/lib/printing/label-barcode-core";
import { __runLabelLayoutTests } from "../../src/lib/printing/label-layout-core";
import { __runBrotherRasterTests } from "../../src/lib/printing/brother-raster-core";
import { __runQrArtTests } from "../../src/lib/printing/qr-art-core";
import { __runQrLabelTests } from "../../src/lib/printing/qr-label-core";
import { __runLabelStudioTests } from "../../src/lib/printing/label-studio-core";
import { __runLabelSavedTests } from "../../src/lib/printing/label-saved-core";
import { __runExceptionRetryTests } from "../../src/lib/pos/exception-retry-core";
import { __runSaveOutcomeTests } from "../../src/lib/admin/save-outcome-core";
import { __runCountIntegrityTests } from "../../src/lib/registers/count-integrity-core";
import { __runGuidedCashTests } from "../../src/lib/registers/guided-cash-core";
import { __runAtmDropCoreTests } from "../../src/lib/registers/atm-drop-core";
import { __runDropBillsTests } from "../../src/lib/registers/drop-bills-core";
import { __runAtmDropMatchCoreTests } from "../../src/lib/atm/atm-drop-match-core";
import { __runReturnScanCoreTests } from "../../src/lib/pos/return-scan-core";
import { __runDepositBagAtmPullTests } from "../../src/lib/registers/deposit-bag-atm-pull-core";
import { __runAtmDailyFillTests } from "../../src/lib/registers/atm-daily-fill-core";
import { __runNightWatchTests } from "../../src/lib/registers/night-watch-core";
import { __runCcrsCompletenessTests } from "../../src/lib/compliance/ccrs-completeness-core";
import { __runTaxesOwedTests } from "../../src/lib/compliance/taxes-owed-core";
import { __runCatchUpTests } from "../../src/lib/compliance/catch-up-core"; // D-BACKLOG-1
import { __runHoursNavTests } from "../../src/lib/staffing/hours-nav-core"; // D-LIST-2 S2
import { __runPeriodPickerTests } from "../../src/lib/payroll/period-picker-core"; // D-LIST-2 S3
import { __runOnlineOrderSignupTests } from "../../src/lib/loyalty/online-order-signup-core"; // D-LIST-2 S4
import { __runShopDutiesTests } from "../../src/lib/registers/shop-duties-core"; // D-LIST-2 S5
import { __runPartnerTests } from "../../src/lib/ai/partner-core";
import { __runRoleChecklistTests } from "../../src/lib/registers/role-checklist-core";
import { __runMenuRetentionTests } from "../../src/lib/menu/menu-retention-core";
import { __runCockpitCacheTests } from "../../src/lib/admin/cockpit-cache-core";
import { __runSlowReadTests } from "../../src/lib/platform/slow-read-core";
import { __runPublicSnapshotTests } from "../../src/lib/site/public-snapshot-core";
import { __runDbVitalsTests } from "../../src/lib/platform/db-vitals-core";
import { __runLabelPrintTests } from "../../src/lib/printing/label-print-core";
import { __runPrinterDiagnosticsTests } from "../../src/lib/printing/printer-diagnostics-core";
import { __runPoCoreTests } from "../../src/lib/purchasing/po-core";
import { __runPoDocumentCoreTests } from "../../src/lib/purchasing/po-document-core";
import { __runPoListInsightsCoreTests } from "../../src/lib/purchasing/po-list-insights-core";
import { __runForecastTests } from "../../src/lib/reports/forecast-core";
import { __runNewsletterStatsTests } from "../../src/lib/reports/newsletter-stats-core";
import { __runRangeTests } from "../../src/lib/reports/range";
import { __runNetIncomeCoreTests } from "../../src/lib/reports/net-income-core";
import { __runZipTests } from "../../src/lib/reports/zip";
import { __runTimeclockCoreTests } from "../../src/lib/staffing/timeclock-core";
import { __runVendorGoldminerTests } from "../../src/lib/inventory/vendor-goldminer-core";
import { __runAtmCoreTests } from "../../src/lib/atm/atm-core";
import { __runAtmUiCoreTests } from "../../src/lib/atm/atm-ui-core";
import { __runAtmReconcileCoreTests } from "../../src/lib/atm/atm-reconcile-core";
import { __runAtmPostingCoreTests } from "../../src/lib/atm/atm-posting-core";
import { __runAtmSweepCoreTests } from "../../src/lib/atm/atm-sweep-core";
import { __runAtmCorroborateCoreTests } from "../../src/lib/atm/atm-corroborate-core";
import { __runAtmClassificationCoreTests } from "../../src/lib/atm/atm-classification-core";
import { __runLedgerCensusCoreTests } from "../../src/lib/accounting/ledger-census-core";
import { __runPayrollReconcileCoreTests } from "../../src/lib/payroll/payroll-reconcile-core";
import { __runPayrollUiCoreTests } from "../../src/lib/payroll/payroll-ui-core";
import { __runVendorReconcileCoreTests } from "../../src/lib/payments/vendor-reconcile-core";
import { __runVendorReconcileUiCoreTests } from "../../src/lib/payments/vendor-reconcile-ui-core";
import { __runAtmSyncCoreTests } from "../../src/lib/atm/atm-sync-core";
import { __runPaiEndpointsTests } from "../../src/lib/atm/pai-endpoints";
import { __runAtmReportDiagnosticsTests } from "../../src/lib/atm/atm-report-diagnostics";
import { __runPaiDiscoveryTests } from "../../src/lib/atm/pai-discovery";
import { __runTerminalStatusCoreTests } from "../../src/lib/atm/terminal-status-core";
import { __runPlaidUiCoreTests } from "../../src/lib/plaid/plaid-ui-core";
import { __runPlaidSyncCoreTests } from "../../src/lib/plaid/sync-core";
import { __runPlaidCoreTests } from "../../src/lib/plaid/plaid-core";
import { __runPlaidWebhookCoreTests } from "../../src/lib/plaid/plaid-webhook-core";
import { __runPlaidMoneyCoreTests } from "../../src/lib/plaid/plaid-money-core";
import { __runPlaidCredentialsCoreTests } from "../../src/lib/plaid/plaid-credentials-core";
import { __runAccountClassificationTests } from "../../src/lib/plaid/account-classification-core";
import { __runPlaidLiabilitiesCoreTests } from "../../src/lib/plaid/liabilities-core";
import { __runPlaidInvestmentsCoreTests } from "../../src/lib/plaid/investments-core";
import { __runLoanCoreTests } from "../../src/lib/loans/loan-core";
import { __runCustomerInsightsCoreTests } from "../../src/lib/customers/customer-insights-core";
import { __runCustomerSegmentsCoreTests } from "../../src/lib/customers/customer-segments-core";
import { __runIntakeFactReviewCoreTests } from "../../src/lib/pos/intake-fact-review-core";
import { __runFixLinkContractCoreTests } from "../../src/lib/admin/fix-link-contract-core";
import { __runFactMemoryCoreTests } from "../../src/lib/catalog/fact-memory-core";
import { __runFactChipsCoreTests } from "../../src/lib/catalog/fact-chips-core";
import { __runIntakeLotFactsCoreTests } from "../../src/lib/inventory/intake-lot-facts-core";
import { __runKbSlugInputCoreTests } from "../../src/lib/catalog/kb-slug-input-core";
import { __runMenuKbLinkCoreTests } from "../../src/lib/catalog/menu-kb-link-core";
// R26 — LlamaParse markdown normalizer, grounding, contingency-manifest
// positions, per-document transport, multi-document invoice/order #.
import { __runMarkdownFieldsTests } from "../../src/lib/inventory/markdown-fields-core";
import { __runExtractionGroundingTests } from "../../src/lib/inventory/extraction-grounding-core";
import { __runContingencyManifestTests } from "../../src/lib/inventory/pdf-contingency-manifest-core";
import { __runDocTransportTests } from "../../src/lib/inventory/doc-transport-core";
import { __runInvoiceNumberCoreTests } from "../../src/lib/inventory/invoice-number-core";
import { __runFactWithholdCoreTests } from "../../src/lib/pos/fact-withhold-core";
import { __runWaTotalCannabinoidsTests } from "../../src/lib/inventory/wa-total-cannabinoids-core";
// R28 -- COA / lab-document extraction. These cores are pure; the RUNNER (not
// the core) reads the real lab documents from tests/fixtures/coa and hands the
// text in, so the cores stay free of node:fs.
import { readFileSync as r28ReadFileSync, readdirSync as r28ReaddirSync } from "node:fs";
import { join as r28Join } from "node:path";
import { __runCoaPdfTextCoreTests } from "../../src/lib/inventory/coa-pdf-text-core";
import { __runCoaFactsCoreTests } from "../../src/lib/inventory/coa-facts-core";
import { __runServingDerivationTests } from "../../src/lib/compliance/serving-derivation-core";
import { __runServingFactsViewTests } from "../../src/lib/catalog/serving-facts-view-core";
import { __runVolumeInputTests } from "../../src/lib/compliance/volume-input-core";
import { __runCoaRereadDeliveryTests } from "../../src/lib/inventory/coa-reread-delivery-core";
import { __runDeliveryBrandCoreTests } from "../../src/lib/inventory/delivery-brand-core";
import { __runBrandSuggestCoreTests } from "../../src/lib/inventory/brand-suggest-core";
import { __runBrandAssignCoreTests } from "../../src/lib/inventory/brand-assign-core";
import { __runBrandFixerCoreTests } from "../../src/lib/inventory/brand-fixer-core";
import { __runVendorProductsCoreTests } from "../../src/lib/vendors/vendor-products-core";
import { __runBrandDirectoryCoreTests } from "../../src/lib/menu/brand-directory-core";
import { __runLookupHistoryCoreTests } from "../../src/lib/catalog/lookup-history-core";
import { __runCoaExtractCoreTests } from "../../src/lib/inventory/coa-extract-core";
import { __runCoaPanelCoreTests } from "../../src/lib/inventory/coa-panel-core";
import { r28MakeExtract } from "../r28/coa-fixture-extract";
import { __runLabFactsAttachCoreTests } from "../../src/lib/catalog/lab-facts-attach-core";
import { __runCannabinoidProfileCoreTests } from "../../src/lib/menu/cannabinoid-profile-core";
import { __runServingLimitWarningCoreTests } from "../../src/lib/compliance/serving-limit-warning-core";
import { __runMenuSensoryCoreTests } from "../../src/lib/pos/menu-sensory-core";
import { __runWciaLabJsonCoreTests } from "../../src/lib/inventory/wcia-lab-json-core";
import { __runExpiryResearchCoreTests } from "../../src/lib/inventory/expiry-research-core";
import { __runExpiryRulesCoreTests } from "../../src/lib/inventory/expiry-rules-core";
import { __runTestingLabsCoreTests } from "../../src/lib/inventory/testing-labs-core";
import { __runExpiryReportExportTests } from "../../src/lib/inventory/expiry-report-export";
import { __runScannerSetupCoreTests } from "../../src/lib/pos/scanner-setup-core";
import { websiteCategoryDefinitions as __r34Categories } from "../../src/lib/pos/category-taxonomy";
import { __runCcrsReuploadTests } from "../../src/lib/compliance/ccrs-reupload-core";
import { __runCcrsWholeFileTests } from "../../src/lib/compliance/ccrs-whole-file-core";
import { __runCcrsAnswerTests } from "../../src/lib/compliance/ccrs-answer-core";
import { __runCcrsHubFlowTests } from "../../src/lib/compliance/ccrs-hub-flow-core";
import { __runCcrsHubViewTests } from "../../src/lib/compliance/ccrs-hub-view-core";
import { __runInflightHoldTests } from "../../src/lib/compliance/ccrs-inflight-hold-core";
import { __runCcrsScoreboardTests } from "../../src/lib/compliance/ccrs-scoreboard-core";
import { __runBatchUnstickTests } from "../../src/lib/ai/batch-unstick-core";
import { __runCountRosterTests } from "../../src/lib/pos/count-roster-core";
import { __runCountAuditStatsTests } from "../../src/lib/pos/count-audit-stats-core";
import { __runIntakeHardenTests } from "../../src/lib/inbound-email/intake-harden-core";
import { __runDbContractCoreTests } from "../../src/lib/platform/db-contract-core";
import { __runPlatformChangesTests } from "../../src/lib/platform/platform-changes";
import { __runVersionPinsTests } from "../../src/lib/platform/version-pins-core";
import { __runUpgradePlanTests } from "../../src/lib/platform/upgrade-plan-core";
import { __runCustomerImportCoreTests } from "../../src/lib/customers/customer-import-core";
import { __runCultiveraLoyaltyCoreTests } from "../../src/lib/customers/cultivera-loyalty-core";
import { __runCultiveraBenchmarkCoreTests } from "../../src/lib/reports/cultivera-benchmark-core";
import { __runCultiveraArchiveCoreTests } from "../../src/lib/reports/cultivera-archive-core";
import { __runCultiveraBenchmarkReportCoreTests } from "../../src/lib/reports/cultivera-benchmark-report-core";
import { __runCockpitExtrasTests } from "../../src/lib/admin/cockpit-extras-core";
import { __runCultiveraHistoryTests } from "../../src/lib/reports/cultivera-history-core";
import { __runCultiveraWeekdayTests } from "../../src/lib/reports/cultivera-weekday-core";
import { __runForecastSourceTests } from "../../src/lib/reports/forecast-source-core";
import { __runLastYearTests } from "../../src/lib/reports/last-year-core";
import { __runCustomerSearchCoreTests } from "../../src/lib/customers/customer-search-core";
import { __runMoneySmokeCoreTests } from "../../src/lib/platform/money-smoke-core";
import { __runPlatformErrorsCoreTests } from "../../src/lib/platform/platform-errors-core";
import { __runRegisterPromoDayTests } from "../../src/lib/pos/register-promo-day-core";
import { __runDailyDealSetupTests } from "../../src/lib/promotions/daily-deal-setup-core";
import { __runPromotionCopyTests } from "../../src/lib/promotions/promotion-copy-core";
import { __runPromotionCopyFormTests } from "../../src/lib/promotions/promotion-copy-form-core";
import { __runPromotionGuideTests } from "../../src/lib/promotions/promotion-guide-core";
import { __runLoyaltyRewardTests } from "../../src/lib/loyalty/loyalty-reward-core";
import { __runRegisterFingerprintTests } from "../../src/lib/pos/register-fingerprint-core";
import { __runIpadSetupTests } from "../../src/lib/pos/ipad-setup-core";
import { __runOfflineUnlockCoreTests } from "../../src/lib/pos/offline-unlock-core";
import { __runOfflineTillCoreTests } from "../../src/lib/pos/offline-till-core";
import { __runLotDetailsCacheCoreTests } from "../../src/lib/pos/lot-details-cache-core";
import { __runDeferredOutboxCoreTests } from "../../src/lib/pos/deferred-outbox-core";
import { __runFixIndexCoreTests } from "../../src/lib/pos/fix-index-core";
import { __runPickupOfflineCoreTests } from "../../src/lib/pos/pickup-offline-core";
import { __runDayTallyCoreTests } from "../../src/lib/pos/day-tally-core";
import { __runOfflineReversalCoreTests } from "../../src/lib/pos/offline-reversal-core";
import { __runOutageResilienceCoreTests } from "../../src/lib/pos/outage-resilience-core";
import { __runMemberBookCoreTests } from "../../src/lib/pos/member-book-core";
import { __runDrawerCloseSlipTests } from "../../src/lib/registers/drawer-close-slip-core";
import { __runCockpitAnalyticsTests } from "../../src/lib/admin/cockpit-analytics-core";
import { __runAtmForecastTests } from "../../src/lib/atm/atm-forecast-core";
import { __runStudioFontsCoreTests } from "../../src/lib/cms/studio-fonts-core";
import { __runStudioWidthsCoreTests } from "../../src/lib/cms/studio-widths-core";
import { __runStudioDriftCoreTests } from "../../src/lib/cms/studio-drift-core";
import { __runPictureShapeCoreTests } from "../../src/lib/cms/picture-shape-core";
import { __runStudioHelpCoreTests } from "../../src/lib/cms/studio-help-core";
import { __runScheduleEverywhereCoreTests } from "../../src/lib/cms/schedule-everywhere-core";
import { __runAdCheckCoreTests } from "../../src/lib/marketing/ad-check-core";
import { __runNewsletterEmailCoreTests } from "../../src/lib/cms/newsletter-email-core";
import { __runNewsletterBatchCoreTests } from "../../src/lib/cms/newsletter-batch-core";
import { __runNewsletterCadenceCoreTests } from "../../src/lib/cms/newsletter-cadence-core";
import { __runThisWeekFeedCoreTests } from "../../src/lib/cms/this-week-feed-core";
import { __runPostTemplatesCoreTests } from "../../src/lib/cms/post-templates-core";
import { __runCultureDeskCoreTests } from "../../src/lib/cms/culture-desk-core";
import { __runNewsletterCanvasCoreTests } from "../../src/lib/cms/newsletter-canvas-core";
import { __runNewsletterAiCoreTests } from "../../src/lib/cms/newsletter-ai-core";
import { __runNewsletterMotionCoreTests } from "../../src/lib/cms/newsletter-motion-core";
import { __runBlogBlocksCoreTests } from "../../src/lib/blog/blog-blocks-core";
import { __runCuratedReviewsCoreTests } from "../../src/lib/cms/curated-reviews-core";
import { __runSundayChecklistCoreTests } from "../../src/lib/cms/sunday-checklist-core";
import { __runNewsletterFrameCoreTests } from "../../src/lib/cms/newsletter-frame-core";
import { __runNewsletterDesignCoreTests } from "../../src/lib/cms/newsletter-design-core";
import { __runNewsletterStyleCoreTests } from "../../src/lib/cms/newsletter-style-core";
import { __runNewsletterLayoutCoreTests } from "../../src/lib/cms/newsletter-layout-core";
import { __runNewsletterTemplatesCoreTests } from "../../src/lib/cms/newsletter-templates-core";
import { __runNewsletterPictureCoreTests } from "../../src/lib/cms/newsletter-picture-core";
import { __runNewsletterAskCoreTests } from "../../src/lib/cms/newsletter-ask-core";
import { __runNewsletterPolishCoreTests } from "../../src/lib/cms/newsletter-polish-core";
import { __runChatPayloadCoreTests } from "../../src/lib/ai/chat-payload-core";
import { __runBulkPublishCoreTests } from "../../src/lib/enrichment/bulk-publish-core";
import { __runWorklistCoreTests } from "../../src/lib/enrichment/worklist-core";
import { __runDetailNavCoreTests } from "../../src/lib/enrichment/detail-nav-core";
import { __runImageRecommendV3Tests } from "../../src/lib/enrichment/image-recommend-v3-core";
import { __runAiDraftV2Tests } from "../../src/lib/enrichment/ai-draft-v2-core";
import { __runBulkAiV2Tests } from "../../src/lib/enrichment/bulk-ai-v2-core";
import { __runEnrichBatchTests } from "../../src/lib/enrichment/enrich-batch-core";
import { __runBatchAnswerTests } from "../../src/lib/enrichment/batch-answer-core";
import { __runVendorPickTests } from "../../src/lib/enrichment/vendor-pick-core";
import { __runLotEvidenceTests } from "../../src/lib/enrichment/lot-evidence-core";
import { __runDraftEditTests } from "../../src/lib/enrichment/draft-edit-core";
import { __runEnrichModelCoreTests } from "../../src/lib/ai/enrich-model-core";
import { __runCopilotCoreTests } from "../../src/lib/enrichment/copilot-core";
import { __runCopilotSearchTests } from "../../src/lib/enrichment/copilot-search-core";
import { __runProductIdentityTests } from "../../src/lib/enrichment/product-identity-core";
import { __runVendorKitCoreTests } from "../../src/lib/enrichment/vendor-kit-core";
import { __runTextEraseCoreTests } from "../../src/lib/enrichment/text-erase-core";
import { __runBulkApproveCoreTests } from "../../src/lib/enrichment/bulk-approve-core";
import { __runComplianceContextTests } from "../../src/lib/ai/compliance-context-core";
import { __runGuardrailsStateTests } from "../../src/lib/ai/guardrails-state-core";
import { __runGuardrailsCatalogTests } from "../../src/lib/ai/guardrails-catalog-core";
import { __runMediaEmbedTests } from "../../src/lib/media/media-embed-core";
import { __runKbBulkReviewTests } from "../../src/lib/ai/kb/kb-bulk-review-core";
import { __runSameTimeCoreTests } from "../../src/lib/admin/same-time-core";

/** R28: tests/fixtures/coa files whose name matches `suffix`, keyed "itemNN". */
function r28CoaFixtures(suffix: string): Record<string, string> {
  const dir = r28Join(__dirname, "..", "..", "tests", "fixtures", "coa");
  const out: Record<string, string> = {};
  for (const f of r28ReaddirSync(dir)) {
    if (!f.endsWith(suffix)) continue;
    const m = f.match(/^(item\d\d)\./);
    if (m) out[m[1]] = r28ReadFileSync(r28Join(dir, f), "utf8");
  }
  if (Object.keys(out).length === 0) throw new Error(`R28: no COA fixtures matching ${suffix}`);
  return out;
}
/** Every COA fixture keyed by its stem: item12.unpdf, item12.layout, item12.wcia, transfer. */
function r28CoaStems(): Record<string, string> {
  const dir = r28Join(__dirname, "..", "..", "tests", "fixtures", "coa");
  const out: Record<string, string> = {};
  for (const f of r28ReaddirSync(dir)) {
    const m = f.match(/^(item\d\d\.(?:unpdf|layout|wcia)|transfer)\.(?:txt|json)$/);
    if (m) out[m[1]] = r28ReadFileSync(r28Join(dir, f), "utf8");
  }
  if (Object.keys(out).length < 52) throw new Error(`R28: expected 52 COA fixtures, found ${Object.keys(out).length}`);
  return out;
}

// Helper for suites that return { passed, failed } without throwing on
// failure: the runner must assert failed === 0 itself.
function assertNoFailures(name: string, result: { passed: number; failed: number }): void {
  if (result.failed > 0) {
    throw new Error(`${name} self-tests failed: ${result.failed} (passed: ${result.passed})`);
  }
}

/**
 * assertNoFailures, plus a FLOOR on how many assertions actually ran.
 *
 * `assertNoFailures` alone cannot tell "everything passed" apart from
 * "nothing ran". An early `return` at the top of a suite, a body lost to a
 * bad merge, or a suite commented out during debugging all report
 * `failed: 0` and sail straight through CI. The floor turns that silent
 * hole into a hard failure.
 *
 * The floor is set deliberately BELOW the current assertion count: deleting
 * a test or two is legitimate maintenance, gutting a suite is not.
 */
function assertRan(
  name: string,
  result: { passed: number; failed: number },
  minAssertions: number,
): void {
  assertNoFailures(name, result);
  if (result.passed < minAssertions) {
    throw new Error(
      `${name} self-tests ran only ${result.passed} assertion(s); expected at least ` +
        `${minAssertions}. A suite that runs no assertions is not a passing suite.`,
    );
  }
  // Report the count, not just the pass. Floored suites used to succeed in
  // total silence, which meant the log could not answer "how close is this
  // suite to its floor?" -- the one question you need when deciding whether a
  // floor is still protecting anything.
  console.log(
    `${name}: ${result.passed} assertions passed, 0 failed (floor ${minAssertions})`,
  );
}

async function main() {
  __runOrderPricingTests();
  // GW-067: "today" is held on 12/31/2026 (9.3%) so these results never depend on
  // the date they run. SALE_DAY=2027-01-01 runs them on another day.
  __pinSaleDayForTests(process.env.SALE_DAY || "2026-12-31");
  __runSalesTaxScheduleCoreTests();
  __runTaxBaseCoreTests();
  // T1 + C1 run BEFORE the engine's own suite: the engine now depends on
  // both, so if either is broken there is no point reading the engine's
  // verdict.
  { const r = __runBrandMatchTests(); if (r.passed < 1) throw new Error("brand-match-core: no assertions ran"); console.log(`brand-match-core: ${r.passed} assertions passed`); }
  { const r = __runMarkdownLockTests(); if (r.passed < 1) throw new Error("markdown-lock-core: no assertions ran"); console.log(`markdown-lock-core: ${r.passed} assertions passed`); }
  // Fix Phase 4.5b (F-06-17): the Clearance screen's rules.
  { const r = __runClearanceTests(); if (r.failed > 0) throw new Error(`clearance-core: ${r.failed} failed`); if (r.passed < 20) throw new Error("clearance-core: fewer than 20 assertions ran"); console.log(`clearance-core: ${r.passed} assertions passed`); }
  // Fix Phase 4.5c (G-40/G-41): counts sized in minutes of counting time.
  { const r = __runCountTimeTests(); if (r.failed > 0) throw new Error(`count-time-core: ${r.failed} failed`); if (r.passed < 18) throw new Error("count-time-core: fewer than 18 assertions ran"); console.log(`count-time-core: ${r.passed} assertions passed`); }
  // Rule 11: receiving intake is the REAL pipeline. Its brand resolver shares
  // brandKey() with promotions, so it runs right beside brand-match-core.
  { const r = __runBrandResolveCoreTests(); if (r.passed < 1) throw new Error("brand-resolve-core: no assertions ran"); console.log(`brand-resolve-core: ${r.passed} assertions passed`); }
  // Rule 11 / defects A+B: auto-receive WRITES, so its planner runs here too.
  { const r = __runPoReceiveCoreTests(); if (r.passed < 1) throw new Error("po-receive-core: no assertions ran"); console.log(`po-receive-core: ${r.passed} assertions passed`); }
  __runDiscountEngineTests();
  __runPromoGuardTests();
  assertNoFailures("promotion-selector-core", __runPromotionSelectorTests());
  assertNoFailures("promotion-selector-ai", __runPromotionSelectorAiTests());
  assertNoFailures("guided-promotion-core", __runGuidedPromotionTests());
  assertNoFailures("thursday-planner-core", __runThursdayPlannerTests());
  __runWeightLabelTests();
__runLiquidVolumeTests();
  __runLiquidVolumeDerivationTests();
  __runSalesLimitTests();
  __runSalesLimitGateTests();
  __runCartLimitMeterCoreTests();
  await __runChunkedInTests();
  await __runReadCompletenessCoreTests();
  __runVendorSearchSafetyCoreTests();
  const exempt = __runExemptSaleRecordTests();
  if (exempt.failed > 0) throw new Error(`exempt-sale-record-core: ${exempt.failed} failure(s)`);
  __runSalesHoursCoreTests();
  __runReceiptCoreTests();
  __runReceiptEscposTests();
  __runVrettiSetupTests();
  __runPinHashTests();
  __runAtRestCryptoTests();
  __runRlsCoverageTests();
  __runEngineTests();
  __runLoyaltyConfigTests();
  __runLoyaltySaleTests();
  __runSignupCustomerTests();
  __runScheduleCoreTests();
  __runEmployeeLifecycleTests();
  __runHandbookAckTests();
  __runRegulatoryCoreTests();
  __runComplianceSurfaceTests();
  __runUserGuardTests();
  __runSetPasswordCoreTests();
  __runLoginMessagesCoreTests();
  __runCampaignRulesTests();
  __runCompetitivePlaybookTests();
  __runMidjourneyCoreTests();
  __runFluxCoreTests();
  console.log(__runFluxPresetsTests());
  console.log(__runFluxVideoTests());
  __runCreativePlacementsTests();
  const ccrsWeek = __runCcrsWeekTests();
  if (ccrsWeek.failed > 0) throw new Error(`ccrs-week-core: ${ccrsWeek.failed} failure(s)`);
  const ccrsDeadline = __runCcrsDeadlineTests();
  if (ccrsDeadline.failed > 0) throw new Error(`ccrs-deadline-core: ${ccrsDeadline.failed} failure(s)`);
  const obligationWaiver = __runObligationWaiverTests();
  if (obligationWaiver.failed > 0) throw new Error(`obligation-waiver-core: ${obligationWaiver.failed} failure(s)`);
  const ccrsTriage = __runCcrsErrorTriageTests();
  if (ccrsTriage.failed > 0) throw new Error(`ccrs-error-triage-core: ${ccrsTriage.failed} failure(s)`);
  __runMenuFeedTests();
  // SLICE L-2 -- the Leafly menu payload. Registered with a checked result AND
  // an assertion floor because the previous registration called the suite and
  // THREW THE RESULT AWAY: a suite reporting failures would have been read as
  // a pass. Getting this wrong ships an invalid menu to Leafly, Leafly rejects
  // the batch, and the store's Leafly menu goes dark with nobody told.

assertRan("return-deductions", __runReturnDeductionTests(), 12);
assertRan("refund-catch-up", __runRefundCatchUpTests(), 5);  assertRan("accessory-bill", __runAccessoryBillTests(), 12);  assertRan("inventory-corrections", __runInventoryCorrectionsTests(), 17);  assertRan("leafly-payload-core", __runLeaflyPayloadTests(), 215);
  assertRan("leafly-payload-validate-core", __runLeaflyPayloadValidateTests(), 124);
  assertRan("leafly-orderability-core", __runLeaflyOrderabilityTests(), 50);
  // Raised from 82 to 95 in SLICE L-19: the scope-aware reconciliation added
  // ~16 assertions, including the negative control proving a targeted read-back
  // still fails when an item it DID send is genuinely absent. Leaving the floor
  // at 82 would let all of that be deleted with CI still green.
  assertRan("leafly-readback-core", __runLeaflyReadbackTests(), 130);
  assertRan("leafly-certification-core", __runLeaflyCertificationTests(), 82);
  // SLICE L-52 -- the stored read-back verdict and the shared placeholder-strain rule.
  assertRan("leafly-readback-proof-core", __runLeaflyReadbackProofTests(), 38);
  assertRan("strain-placeholder-core", __runStrainPlaceholderTests(), 40);
  // SLICE L-5 -- receiving orders FROM Leafly. Four cores, each registered with
  // a floor for a reason specific to it:
  //   hmac-core          -- decides whether an inbound webhook is genuine. A bug
  //                         here is either "we reject real orders" (silent lost
  //                         revenue) or "we accept forged ones" (worse). Neither
  //                         shows up in a UI.
  //   order-map-core     -- the status vocabulary in BOTH directions, including
  //                         Leafly's "canceled" (one l) vs Greenway's
  //                         "cancelled" (two). A one-character mismatch here
  //                         strands an order in a status nothing can read.
  //   webhook-parse-core -- fails SOFT by contract, because the spec forbids
  //                         answering a notification with a non-200. That design
  //                         is correct and it is also exactly why a parsing bug
  //                         is INVISIBLE in production: the caller is told 200
  //                         either way. Direct assertions are the only place a
  //                         regression can surface.
  //   preview-core       -- money a shopper reads on Leafly before deciding to
  //                         buy. Wrong by construction is wrong in public.
  // Floors RAISED after the L-5 mutation sweep closed 7 survivors. The sweep
  // mutated each core 68 ways; 7 mutations changed behaviour without failing a
  // single test, and the assertions written to catch them are counted here so
  // they cannot be deleted quietly. Measured after the fix: hmac 82, map 149,
  // parse 93, preview 70. The floors sit just below each, which is the point of
  // a floor -- it catches a whole battery vanishing, not a single added case.
  // SLICE L-43: 82 -> 133 after hex-only + Ben's empty-unsigned delivery +
  // the pure admission plan. Floor just below the measured count.
  assertRan("leafly-hmac-core", __runLeaflyHmacTests(), 130);
  assertRan("leafly-order-map-core", __runLeaflyOrderMapTests(), 145);
  assertRan("leafly-webhook-parse-core", __runLeaflyWebhookParseTests(), 95);
  // SLICE L-44: 73 -> 98 with the tax-inclusive invariant (Ben, item 8).
  assertRan("leafly-preview-core", __runLeaflyPreviewTests(), 95);
  // SLICE L-6 -- talking BACK to Leafly. Floored for a reason the L-5 cores do
  // not share: the acknowledge call is IRREVERSIBLE by Leafly's own
  // documentation ("you will no longer have access to the customer's ID
  // images"), so there is no environment in which a mistake here can be undone
  // by retrying. The suite also pins the ORDER API host, which differs from the
  // Menu API host while the OAuth token URL is shared -- the single most
  // plausible copy-paste error in this slice, and one that fails as a 404 that
  // reads like a missing order rather than as a misconfiguration. Measured
  // at registration: 169, then 200 once the acknowledgement clock was added.
  // Floor raised to 195 at that point rather than left at 165, because the
  // clock section is where the suite EARNED its keep: written with `<` on both
  // urgency thresholds, it reported "soon" for an order with exactly five
  // minutes left before Leafly auto-cancels it. Both versions read correctly;
  // only the boundary assertions could tell them apart.
  //
  // Raised again to 370 (measured 382) when the ACTION PLANNER and the human
  // wording landed. The planner is what guarantees the orders dashboard cannot
  // offer a button Leafly would refuse, and that guarantee is only worth
  // stating because it is asserted as an invariant in BOTH directions over
  // every combination of acknowledgement state, current status and fulfillment
  // mechanism: nothing offered may be refused, and nothing accepted may be
  // withheld. The second direction is the one that catches an over-eager
  // filter quietly removing a legal action -- verified by sabotage, which the
  // matrix caught in six places at once.
  // Floor raised 370 -> 470 by slice L-17, which added `busyLabel` to every
  // planned action and asserts its four properties across the whole
  // acknowledgement/status/mechanism matrix (measured 478). The count moved
  // because the matrix multiplies: the wording is checked on every action the
  // planner can emit, not on a sample.
  assertRan("leafly-order-ack-core", __runLeaflyOrderAckTests(), 470);
  // SLICE L-17. Measured 515. The floor is deliberately close to the count
  // because most of these assertions ARE the 8 x 5 matrix, and the cheapest
  // way to weaken this core is to shrink the matrix rather than to change an
  // answer inside it -- which a floor catches and a green suite would not.
  // Floor raised 500 -> 640 by slice L-23, which added the body-phase
  // deadline assertions (667 measured). The floor is what stops the new
  // assertions being quietly deleted later; a deadline that covers the
  // connection but not the response is exactly the kind of regression that
  // looks fine in review.
  // SLICE L-24 raised this from 640 to 700. Adding the `media_fetch`
  // operation pushed the measured count 667 -> 737, because every invariant
  // loop in that core iterates LEAFLY_OPERATIONS. Leaving the floor at 640
  // would have let the entire ninth operation be deleted without CI noticing.
  // SLICE L-48 raised 700 -> 760: `cart_update` is the tenth operation, and
  // every invariant loop above iterates LEAFLY_OPERATIONS.
  assertRan("leafly-deadline-core", __runLeaflyDeadlineTests(), 760);
  // SLICE L-18. The cache policy behind the settings-save hang. The live menu's
  // real tag and TTL are INJECTED rather than copied, so the claim "we share
  // the live menu's invalidation" is checked against the actual constants and
  // a drift fails here instead of silently leaving a stale count on screen.
  // Floor set just under the measured count for the same reason as above: the
  // cheapest way to weaken this core is to delete a trap case.
  assertRan(
    "leafly-setup-cache-core",
    __runLeaflySetupCacheTests({
      liveMenuTag: MENU_CACHE_TAG,
      liveMenuTtlSeconds: MENU_CACHE_TTL_SECONDS,
    }),
    145,
  );
  // SLICE M. Floors set just under the current counts (92 / 46). The fetch
  // core is what makes a receipt possible at all; the readiness core is what
  // stops the dashboard from hiding while setup is half finished.
  assertRan("leafly-order-fetch-core", __runLeaflyOrderFetchTests(), 98);
  // SLICE L-24. The order detail view and the ID-image access window. The
  // decision this core owns is the one the acknowledge warning has always
  // pointed at and the product never implemented: whether the customer's
  // government and medical ID images can still be fetched. Both spec
  // conditions (not acknowledged AND status pending) are ANDed, because
  // Leafly's 15-minute auto-cancel routinely produces orders that are
  // unacknowledged and NOT pending. Measured at 153.
  // SLICE L-25 raised this floor from 140 to 200. The suite gained the
  // `classifyDetailPayload` assertions that distinguish Leafly's five-field
  // submission webhook from a real Order -- the difference between "we never
  // downloaded this order" and "this order is empty", which is what the
  // owner was shown as a blank screen. Measured at 211.
  //
  // SLICE L-25 raised it again, 200 -> 250, after the money defect. A CONTROL
  // assertion written from the vendored OpenAPI spec disagreed with the
  // reader: the spec says every Order money field is already in minor units,
  // and the reader was running a dollars-to-cents conversion over them, so a
  // $48.03 order displayed as $4,803.00 while `Order.taxes` -- an ARRAY of
  // TaxComponent -- read as null on every order ever shown.
  //
  // The suite had been GREEN through all of it, because the fixture invented
  // dollar amounts and cart keys (`totalPrice`, `total`) that appear nowhere
  // in `CartItemOutgoing`. The fixture was rebuilt from the spec's own
  // example arithmetic, `readMinorUnits` / `readTaxesMinorUnits` gained
  // direct coverage, and a negative control now pins the ghost keys so the
  // old behaviour cannot quietly return. Measured at 254.
  assertRan("leafly-order-detail-core", __runLeaflyOrderDetailTests(), 250);

  // SLICE L-25. Returns a bare assertion count rather than { passed, failed }
  // because it throws on the first failure, so a returned count is by
  // definition an all-passed count. Floored at 50; measured at 56.
  {
    const n = __selfTestDbDeadlineCore();
    if (n < 50) {
      throw new Error(
        `db-deadline-core self-tests ran only ${n} assertion(s); expected at least 50. ` +
          `A suite that runs no assertions is not a passing suite.`,
      );
    }
    console.log(`db-deadline-core: ${n} assertions passed, 0 failed (floor 50)`);
  }
  // SLICE 8 (round L-24). The Online Orders report. This core measures a
  // CONTRACT, not money: orders lost to Leafly's 15-minute auto-cancel, and
  // LIFECYCLE REACH -- how many acknowledged orders ever got a `ready` or
  // `picked_up` signal. That second number is the customer-notification
  // story, because Leafly is the "sole originator of automated consumer
  // facing communications" and only speaks when we report a transition.
  // Every rate is null-on-empty-denominator, never 0: "0% on time" and "no
  // orders yet" demand opposite reactions. Measured at 154.
  // ONLINE ORDERS ALL-CHANNELS raised 145 -> 169: Leafly money is now read as
  // INTEGER minor units (the $33,700-for-$337 defect), 13 new assertions.
  assertRan("leafly-online-orders-report-core", __runOnlineOrdersReportTests(), 169);
  // ONLINE ORDERS ALL-CHANNELS. Website vs Leafly: classification (register
  // sales and Leafly copies are NOT website orders), one outcome vocabulary,
  // integer-only Leafly money from collected payloads only. Measured at 96.
  assertRan("online-orders-channels-core", __runOnlineChannelsReportTests(), 96);
  // STANDING OFFER 2 (round L-24). The staff alert, deliberately built to fire
  // ONLY when the speaker/printer/register channels the owner relies on have
  // failed -- he said plainly "I don't need an email sent to us". An alert on
  // every order would train the mailbox to be ignored, which is how the one
  // alert that mattered gets missed. Measured at 84.
  // SLICE L-46 raised 80 -> 90: nine F5 "already handled" cases (measured 93).
  assertRan("leafly-staff-alert-core", __runLeaflyStaffAlertTests(), 90);
  // Floor raised 42 -> 54 by slice L-16, which added the `pickup_availability`
  // step (measured 58). Raising the floor with the count is deliberate: this
  // core is what decides whether the dashboard may call a shop READY, and the
  // bug being fixed was it saying READY about a shop that could not sell.
  assertRan("leafly-order-readiness-core", __runLeaflyOrderReadinessTests(), 60);
  assertRan("disclosure-core", __runDisclosureTests(), 30);
  assertRan("orders-tabs-core", __runOrdersTabsTests(), 52);
  // SLICE L-22. Floor 48, from a measured 57. Deliberately close: most of the
  // count is exhaustive sweeps over the three-valued pending-ack count and the
  // label matrix, so a drop below this means a sweep stopped sweeping rather
  // than a few duplicate cases being tidied away.
  // SLICE L-40. Lowered 48 -> 32, from a measured 35: the owner removed the
  // "Leafly above ours while unacknowledged" promotion, so decideBoardLayout
  // and its 22 self-tests were retired (replaced by 4 fixed-order checks).
  // Every label / tally / mix test is untouched.
  assertRan("orders-board-order-core", __runBoardOrderTests(), 32);
  // SLICE L-16. Floor 600, set from a measured 631. The gap is deliberately
  // small: most of the count comes from exhaustive sweeps over the seven
  // refusal reasons and the empty-cart cause matrix, so a drop below this
  // means a sweep stopped sweeping rather than a few cases being tidied up.
  assertRan("leafly-refusal-diagnosis-core", __runLeaflyRefusalDiagnosisTests(), 600);
  // Floor 230, set from a measured 242 at registration. Deliberately close to
  // the measured figure: this core is where a platform limit is encoded (Vercel
  // Hobby permitted one cron tick per day, so the daily full sync is driven by an
  // OR of "the configured hour has arrived" and "20 hours have passed"; on Pro
  // since L-34 the tick is every 15 minutes and the OR is the safety net), and
  // the 24-hour sweep that proves the second trigger fires at every hour of the
  // clock is exactly the kind of loop that can be made vacuous by a one-line
  // edit. It carries its own non-vacuity guards; this floor is the outer net.
  assertRan("leafly-schedule-core", __runLeaflyScheduleTests(), 330);
  // SLICE L-8 -- the Leafly webhook evidence reader.
  //
  // Floored at 300 against 316 measured. Two things in this core are worth a
  // floor rather than a bare call:
  //
  //  1. THE PRIVACY AUDIT. `EVIDENCE_FORBIDDEN_KEYS` is what stops a customer's
  //     phone number, date of birth or medical card number reaching a file the
  //     owner emails to Leafly. The suite sweeps every declared forbidden key,
  //     every exported column of a fully populated bundle, AND asserts the
  //     audit still catches a PII column when one is deliberately added -- so
  //     the guard cannot rot into a function that returns false for everything.
  //  2. THE VERDICT ORDERING. A log where every delivery failed on
  //     `missing_key` satisfies both `misconfigured` and `all_rejected`.
  //     `misconfigured` must win, because it is the one the owner can fix
  //     himself. That precedence is asserted explicitly; without it the two
  //     branches could be swapped and every other assertion would still pass.
  assertRan("leafly-evidence-core", __runLeaflyEvidenceTests(), 300);
  assertRan("leafly-helper-core", __runLeaflyHelperTests(), 300);
  __runWmPayloadTests();
  // Floored, not just called. This core gained the Leafly HMAC + order
  // integration key this slice, so it is now the thing that decides whether the
  // webhook receivers above can authenticate AT ALL -- and it was previously
  // registered as a bare call whose result was discarded. It returns
  // `{ passed }` only (it throws on the first failed assertion rather than
  // counting), so it takes the inline floor guard used for the other
  // throw-on-failure cores above, not assertRan.
  {
    const r = __runIntegrationCredentialsTests();
    if (r.passed < 55) {
      throw new Error(
        `integration-credentials-core self-tests ran only ${r.passed} assertion(s); ` +
          `expected at least 55. A suite that runs no assertions is not a passing suite.`,
      );
    }
    console.log(`integration-credentials-core: ${r.passed} assertions passed`);
  }
  __runSyncPlanTests();
  __runPreflightTests();
  __runCcrsLedgerCoreTests();
  __runCcrsStrainFillTests();
  __runCcrsAreaCoreTests(); // S-13
  // S-12a: CCRS file state machine (mirrors the 0247 guard) + ledger seed.
  __runCcrsFileStateCoreTests();
  __runCcrsLedgerSeedCoreTests();
  // S-12b: chunking + distinct stamps, and exact control totals (Part 05 sections B, C, G).
  __runCcrsChunkCoreTests();
  __runCcrsControlTotalsCoreTests();
  // S-12b: outbox planner/verifier/emit payload, and the ledger-slice decoder.
  __runCcrsOutboxCoreTests();
  __runCcrsLedgerStoreCoreTests();
  __runCcrsOutcomeCoreTests(); // S-12c
  __runCcrsLifecycleCoreTests(); // S-12c
  __runRichnessTests();
  // Floored as of L-7 -- see the note on `__runSyncSettingsTests`. This core now
  // also resolves the automatic sync schedule, and the round trip it asserts
  // (resolve -> store -> resolve) is what stops an owner's automation setting
  // from being silently reset by an unrelated save on the same jsonb row.
  // TASK I raised this from 64: the invalidItemPolicy resolver added a
  // fail-closed loop over ten junk values plus a round-trip, taking the count
  // from 66 to 81. Raising the floor with the count is the point of the floor.
  assertRan("sync-settings-core", __runSyncSettingsTests(), 87);
  __runApplySettingsTests();
  __runSyndicationPlaybookTests();
  __runPosSaleEventTests();
  __runIdScanCoreTests();
  __runPosSyncCoreTests();
  __runPendingRecoveryCoreTests();
  __runNotifyOutcomeCoreTests();
  // SLICE L-19. The judgement that tells a FAULT (the email provider is not
  // configured, so nobody is being emailed) apart from CORRECT BEHAVIOUR (a
  // Leafly order, where emailing the shopper would breach the integration).
  // Floor set just under the measured count: the cheapest way to weaken this
  // core is to delete a severity case, and a floor is what notices.
  assertRan("email-readiness-core", __runEmailReadinessTests(), 75);
  __runStatusCasCoreTests();
  __runRpcFallbackCoreTests();
  __runExciseReturnTests();
  __runRegisterClientCoreTests();
  __runRegisterPolishCoreTests();
  __runHeldStockCoreTests();
  __runSaleFlowCoreTests();
  __runMedicalPosCoreTests();
  __runPosReceiptCoreTests();
  __runReceiptConfigCoreTests();
  __runReceiptDiscountCoreTests();
  __runReceiptTaxCoreTests();
  __runReceiptLogoCoreTests();
  __runPosReturnsCoreTests();
  __runSaleDecrementCoreTests();
  __runTillCoreTests();
  __runDayReportCoreTests();
  __runPriceDriftCoreTests();
  __runExceptionReminderCoreTests();
  __runRecallHoldCoreTests();
  __runPinThrottleCoreTests();
  __runScanToCartCoreTests();
  __runScanLogCoreTests();
  __runVariantLotCoreTests();
  __runPriceVariantMatchCoreTests();
  __runPriceCorrectionCoreTests();
  __runImportLotCoreTests();
  __runImportLotFactFillTests();
  __runLotPotencyCoreTests();
  __runCultiveraStrainFixCoreTests();
  __runLegacyLotRemovalCoreTests();
  __runCardBrandCoreTests();
  { const r = __runMenuCategoryOverrideCoreTests(); if (r.passed < 1) throw new Error("menu-category-override-core: no assertions ran"); console.log(`menu-category-override-core: ${r.passed} assertions passed`); }
  __runVendorDirectoryCoreTests();
  __runCardTypeCoreTests();
  __runLotTableCoreTests();
  __runLotEditCoreTests();
  { const r = __runReceivedDateCoreTests(); if (r.passed < 1) throw new Error("received-date-core: no assertions ran"); console.log(`received-date-core: ${r.passed} assertions passed`); }
  { const r = __runLotWebsiteClassificationCoreTests(); if (r.passed < 1) throw new Error("lot-website-classification-core: no assertions ran"); console.log(`lot-website-classification-core: ${r.passed} assertions passed`); }
  __runCategoryRegistryCoreTests();
  __runTypeRegistryCoreTests();
  __runHouseTypeCoreTests();
  __runDraftApprovalGateTests();
  { const r = __runReceivingClassificationTests(); if (r.passed < 1) throw new Error("receiving-classification-core: no assertions ran"); console.log(`receiving-classification-core: ${r.passed} assertions passed`); }
  { const r = __runClassificationMemoryTests(); if (r.passed < 1) throw new Error("classification-memory-core: no assertions ran"); console.log(`classification-memory-core: ${r.passed} assertions passed`); }
  // SLICE 18A. The `passed < 1` guard is not ceremony: a self-test function
  // that silently returns 0 assertions would otherwise register as a pass, and
  // the sweep would report green while testing nothing.
  { const r = __runClassificationStatusTests(); if (r.passed < 1) throw new Error("classification-status-core: no assertions ran"); console.log(`classification-status-core: ${r.passed} assertions passed`); }
  { const r = __runClassificationWorklistTests(); if (r.passed < 1) throw new Error("classification-worklist-core: no assertions ran"); console.log(`classification-worklist-core: ${r.passed} assertions passed`); }
  { const r = __runClassificationMirrorTests(); if (r.passed < 1) throw new Error("classification-mirror-core: no assertions ran"); console.log(`classification-mirror-core: ${r.passed} assertions passed`); }
  { const r = __runClassificationDisagreementTests(); if (r.passed < 1) throw new Error("classification-disagreement-core: no assertions ran"); console.log(`classification-disagreement-core: ${r.passed} assertions passed`); }
  __runStrainFieldsCoreTests();
  __runStrainTypeIntelTests();
  __runBankingVaultUiTests();
  __runRelatedProductsCoreTests();
  __runDealBadgeCoreTests();
  __runWeightDisplayCoreTests();
  __runVendorRelationsCoreTests();
  __runFactExtractionCoreTests();
  __runFactReviewCoreTests();
  __runFactReviewBulkCoreTests();
  console.log(__runMissingProductMasterCoreTests());
  console.log(__runCompleteReadPlanCoreTests());
  console.log(__runLotGapCoreTests());
  __runImportCommitCoreTests();
  __runPublishNowCoreTests();
  __runCommitIntegrityCoreTests();
  console.log("commit-integrity-core self-tests: all passed");
  __runIntakePotencyCoreTests();
  __runIntakeMasteringCoreTests();
  __runIntakeMenuStagingCoreTests();
  __runPriceOverrideCoreTests();
  __runDeviceSetupCoreTests();
  {
    const pairing = __runDevicePairingCoreTests();
    if (pairing.failed > 0 || pairing.passed < 1) throw new Error(`device-pairing-core: ${pairing.failed} failure(s)`);
    console.log(`device-pairing-core self-tests: ${pairing.passed} passed`);
  }
  __runVoidSaleCoreTests();
  __runPickupCoreTests();
  {
    const pickupDetail = __runPickupDetailCoreTests();
    if (pickupDetail.failed > 0) throw new Error(`pickup-detail-core: ${pickupDetail.failed} failure(s)`);
    console.log(`pickup-detail-core self-tests: ${pickupDetail.passed} passed`);
  }
  __runPickupProgressCoreTests();
  __runMemberHistoryCoreTests();
  __runEmailReceiptCoreTests();
  __runChangeCalcCoreTests();
  __runLowStockCoreTests();
  __runCashRoundingCoreTests();
  __runLeaderboardCoreTests();
  __runSaleGridCoreTests();
  __runCustomSaleCoreTests();
  __runFavoritesCoreTests();
  __runScanRequiredCoreTests();
  assertRan("drawer-on-sale-core", __runDrawerOnSaleCoreTests(), 33); // R-DRAWER-1: drawer with or without a printed receipt
  __runProductInfoCoreTests();
  __runProductDetailCoreTests();
  __runProductDetailViewCoreTests();
  __runPriceLookupCoreTests();
  __runStockFlagCoreTests();
  __runThemeCoreTests();
  assertRan("draft-seed-core", __runDraftSeedCoreTests(), 37);
  assertRan("cultivera-onboarding-core", __runCultiveraOnboardingCoreTests(), 61); // R74 S14: +1 (manifest values in the note); R74 S15: +5 (never Done while a product is held for a category)
  assertRan("cultivera-vendor-core", __runCultiveraVendorCoreTests(), 63); // R74 S11: vendor roll-up, vendor Start-all, vendor Gemini lookup, mastering summary
  assertRan("cultivera-auto-start-core", __runCultiveraAutoStartCoreTests(), 57); // R74 S13: automatic onboarding Start of rebuilt manifests
  assertRan("cultivera-survivorship-core", __runCultiveraSurvivorshipCoreTests(), 36); // R74 S14: manifest wins on name, type, cost; Cultivera on category, quantity
  assertRan("cultivera-category-gate-core", __runCultiveraCategoryGateCoreTests(), 22); // R74 S15: pick a category before finishing
  assertRan("xlsx-structure-core", __runXlsxStructureCoreTests(), 29); // R74 S16: Excel-strict workbook structure
  assertRan("cultivera-category-release-core", __runCultiveraCategoryReleaseCoreTests(), 33); // R74 S17: a picked category-hold card goes live
  assertRan("cultivera-wcia-core", __runCultiveraWciaCoreTests(), 35);
  assertRan("coa-from-cultivera-core", __runCoaFromCultiveraCoreTests(), 30);
  assertRan("coa-batch-cultivera-core", __runCoaBatchCultiveraCoreTests(), 25);
  assertRan("coa-gmail-search-core", __runCoaGmailSearchCoreTests(), 40);
  assertRan("cultivera-wcia-backfill-core", __runCultiveraWciaBackfillCoreTests(), 27);
  assertRan("coa-archive-backfill-core", __runCoaArchiveBackfillCoreTests(), 52);
  assertRan("cultivera-intake-suggestion-core", __runCultiveraIntakeSuggestionCoreTests(), 58);
  assertRan("cultivera-card-refresh-core", __runCultiveraCardRefreshCoreTests(), 84); // R50 S3c: rebuilt card refresh by survivorship
  assertRan("cultivera-received-flag-core", __runCultiveraReceivedFlagCoreTests(), 20); // R50 S3d: the "via Cultivera" flag (list + lot page)
  assertRan("receiving-table-core", __runReceivingTableCoreTests(), 98); // R50 S10a: Receiving views (Cultivera manifests), filters, sorting
  assertRan("ccrs-migration-garbage-core", __runCcrsMigrationGarbageCoreTests(), 67); // R50 S10c (D-15): migrated garbage → CCRS clean-up; R74 S4 +14 (no received date = does not exist)
  assertRan("menu-imports-guide-core", __runMenuImportsGuideCoreTests(), 74); // R50 S10b: Menu Imports step-by-step migration guide (+A2 go/no-go links)
  __runWedgeScanCoreTests();
  __runSocketScanCoreTests();
  __runSocketResilienceCoreTests();
  __runRegisterAvailabilityCoreTests();
  __runPickupHandoverCoreTests();
  __runRestoreToSaleCoreTests();
  __runTransactionHistoryCoreTests();
  __runBlockedStockFixCoreTests();
  __runReceiptReprintCoreTests();
  { const r = __runComparisonBasisCoreTests(); if (r.passed < 1) throw new Error("comparison-basis-core: no assertions ran"); console.log(`comparison-basis-core: ${r.passed} assertions passed`); }
  { const r = __runRefundMetricsCoreTests(); if (r.passed < 1) throw new Error("refund-metrics-core: no assertions ran"); console.log(`refund-metrics-core: ${r.passed} assertions passed`); }
  __runRegisterLoyaltyCoreTests();
  __runOrderToCartCoreTests();
  __runMemberMatchCoreTests();
  __runActiveSaleResumeCoreTests();
  __runMenuNameDisplayCoreTests();
  __runMedicalTestModeCoreTests();
  console.log(`endorsement-switch-core (A-06): ${__runEndorsementSwitchCoreTests()} passed`);
  __runSawPrefillCoreTests();
  __runBackLinkTests();
  __runSwCoreTests();
  __runVariantGramsCoreTests();
  __runMenuLiveStepCoreTests();
  __runVendorResolveCoreTests();
  __runCultiveraInvoiceTests();
  assertNoFailures("generic-pdf-transport", __runGenericPdfTransportTests());
  assertNoFailures("email-harvest", __runEmailHarvestTests());
  assertNoFailures("odd-format", __runOddFormatTests()); // D229
  __runIntakeChecklistCoreTests();
  __runIdCaptureCoreTests();
  __runCultiveraMenuCoreTests();
  __runGrowflowMenuCoreTests();
  __runLeaflinkMenuCoreTests();
  __runUnifiedSearchCoreTests();
  __runUnifiedMenusUiCoreTests();
  assertRan("vendor-menu-coverage-core", __runVendorMenuCoverageCoreTests(), 140);
  assertRan("vendor-logo-core", __runVendorLogoCoreTests(), 110);
  __runEmailMenuCoreTests();
  __runCultiveraMenusUiCoreTests();
  __runCultiveraMediaCoreTests();
  __runCultiveraPoCoreTests();
  __runGrowflowMediaCoreTests();
  __runGrowflowKbLinkCoreTests();
  __runLeaflinkMediaCoreTests();
  __runLeaflinkKbLinkCoreTests();
  __runMenuDescriptionCoreTests();
  __runDescriptionQualityCoreTests();
  __runStrainDescriptionChoiceCoreTests();
  __runMenuReadinessCoreTests();
  __runSaveAssetsCoreTests();
  assertRan("writeback-text-core", __runWritebackTextCoreTests(), 17);
  __runCultiveraKbLinkCoreTests();
  __runGrowflowMenuUiCoreTests();
  __runMediaAutosaveCoreTests();
  __runPostgrestEscapeTests();
  __runPgBigintTests();
  __runConstantTimeTests();
  __runGramsPerOunceTests();
  __runPrintRetryCoreTests();
  __runPrinterHeartbeatCoreTests();
  __runDeviceHeartbeatCoreTests();
  __runOrdersBoardSnapshotCoreTests();
  __runPollGateCoreTests();
  __runMenuColumnsCoreTests();
  __runCloudPrntAuthCoreTests();
  __runRevenueBasisTests();
  __runRejectedReportTests();
  __runReservationExpiryTests();
  __runListWindowTests();
  __runListFilterTests();
  __runSpecialDiscountTests();
  __runEmployeeLoanTests();
  __runSpecialDiscountSaleTests();
  __runSpecialDiscountReportTests();
  __runSafeCoreTests();
  __runEodCoreTests();
  __runEnrichmentMatchCoreTests();
  __runPublishGuardTests();
  // S15: the one archival rule (throws on failure, returns { passed }).
  __runPublishArchiveRuleTests();
  // S16: the Publish page exception queue (throws on failure).
  __runPublishQueueTests();
  __runBatchStagingTests();
  __runCutoverGuardTests();
  __runVendorIdentityCoreTests();
  __runRestockPreviewViewTests();
  // S21: Menu Imports after cutover (throws on failure).
  __runMenuImportsCutoverTests();
  { const r = __runEnrichmentManifestCoreTests(); if (r.failed > 0 || r.passed < 1) throw new Error(`enrichment-manifest-core: ${r.failed} failed, ${r.passed} passed`); console.log(`enrichment-manifest-core: ${r.passed} assertions passed`); }
  { const r = __runIssueFixLinkCoreTests(); if (r.failed > 0 || r.passed < 1) throw new Error(`issue-fix-link-core: ${r.failed} failed, ${r.passed} passed`); console.log(`issue-fix-link-core: ${r.passed} assertions passed`); }
  { const r = __runPageTabsCoreTests(); if (r.failed > 0 || r.passed < 1) throw new Error(`page-tabs-core: ${r.failed} failed, ${r.passed} passed`); console.log(`page-tabs-core: ${r.passed} assertions passed`); }
  { const r = __runIssuesCoreTests(); if (r.failed > 0 || r.passed < 1) throw new Error(`issues-core: ${r.failed} failed, ${r.passed} passed`); console.log(`issues-core: ${r.passed} assertions passed`); }
  { const r = __runProductVisibilityCoreTests(); if (r.failed > 0 || r.passed < 1) throw new Error(`product-visibility-core: ${r.failed} failed, ${r.passed} passed`); console.log(`product-visibility-core: ${r.passed} assertions passed`); }
  { const r = __runMigrationLotFixCoreTests(); if (r.failed > 0 || r.passed < 1) throw new Error(`migration-lot-fix-core: ${r.failed} failed, ${r.passed} passed`); console.log(`migration-lot-fix-core: ${r.passed} assertions passed`); }
  { const r = __runManifestEventLabelsCoreTests(); if (r.failed > 0 || r.passed < 1) throw new Error(`manifest-event-labels-core: ${r.failed} failed, ${r.passed} passed`); console.log(`manifest-event-labels-core: ${r.passed} assertions passed`); }
  // SLICE 39 connectivity audit: previously-dark suites. Suites that throw
  // internally on assertion failure are bare calls; suites that only return
  // { passed, failed } are wrapped so a failure still fails this runner.
  __runAdminNavTests();
  __runSageExportsCoreTests();
  __runSageHelperCoreTests();
  __runSage50CoreTests();
  {
    const n = __runSageBridgeCoreTests();
    if (n < 33) throw new Error(`sage-bridge-core ran only ${n} assertions; expected at least 33.`);
    console.log(`sage-bridge-core: all ${n} tests passed`);
  }
  {
    const n = __runSageAgentCoreTests();
    if (n < 15) throw new Error(`sage-agent-core ran only ${n} assertions; expected at least 15.`);
    console.log(`sage-agent-core: all ${n} tests passed`);
  }
  {
    const n = __runSageListsCoreTests();
    if (n < 13) throw new Error(`sage-lists-core ran only ${n} assertions; expected at least 13.`);
    console.log(`sage-lists-core: all ${n} tests passed`);
  }
  {
    const n = __runSageStatementsCoreTests();
    if (n < 11) throw new Error(`sage-statements-core ran only ${n} assertions; expected at least 11.`);
    console.log(`sage-statements-core: all ${n} tests passed`);
  }
  {
    const n = __runSageSampleCoreTests();
    if (n < 15) throw new Error(`sage-sample-core ran only ${n} assertions; expected at least 15.`);
    console.log(`sage-sample-core: all ${n} tests passed`);
  }
  __runAuditAnomalyTests();
  __runCockpitTests();
  __runMobileCoreTests();
  __runStoreProfileTests();
  assertNoFailures("kb-notes-core", __runKbNotesTests());
  assertNoFailures("product-image-edit", __runProductImageEditTests());
  __runProductResearchCoreTests();
  __runEnrichmentLookupQueryCoreTests();
  __runStrainTypeSuggestCoreTests();
  __runStrainVocabCoreTests();
  __runCcrsCategoryMatchCoreTests();
  __runCcrsVocabularyCoreTests();
  __runUnmappedCcrsCoreTests();
  assertNoFailures("webauthn-core", __runWebauthnCoreTests());
  __runNormalizeTests();
  __runVerifyTests();
  assertNoFailures("image-spec-core", __runImageSpecTests());
  { const r = __runContentSelectCoreTests(); if (r.passed < 1) throw new Error("content-select-core: no assertions ran"); console.log(`content-select-core: ${r.passed} assertions passed`); }
  { const r = __runContentReachabilityCoreTests(); if (r.passed < 1) throw new Error("content-reachability-core: no assertions ran"); console.log(`content-reachability-core: ${r.passed} assertions passed`); }
  { const r = __runPageWordingCoreTests(); if (r.passed < 1) throw new Error("page-wording-core: no assertions ran"); console.log(`page-wording-core: ${r.passed} assertions passed`); }
  { const r = __runPolicyDocCoreTests(); if (r.passed < 1) throw new Error("policy-doc-core: no assertions ran"); console.log(`policy-doc-core: ${r.passed} assertions passed`); }
  { const r = __runSpecialsPresentationCoreTests(); if (r.passed < 1) throw new Error("specials-presentation-core: no assertions ran"); console.log(`specials-presentation-core: ${r.passed} assertions passed`); }
  assertNoFailures("home-section-settings-core", __runHomeSectionSettingsTests());
  assertNoFailures("order-name-pool-core", __runOrderNamePoolCoreTests());
  assertNoFailures("order-name-rotation-core", __runOrderNameRotationCoreTests());
  assertNoFailures("qr-core", __runQrCoreTests());
  assertNoFailures("pos/order-name-prefetch-core", __runOrderNamePrefetchCoreTests());
  assertNoFailures("logo-print-core", __runLogoPrintCoreTests());
  assertNoFailures("order-name-compliance-core", __runOrderNameComplianceTests());
  __runNewOrderWatchCoreTests();
  { const r = __runMedicalContentCoreTests(); if (r.passed < 1) throw new Error("medical-content-core: no assertions ran"); console.log(`medical-content-core: ${r.passed} assertions passed`); }
  { const r = __runLoyaltyLogoCoreTests(); if (r.passed < 5) throw new Error("loyalty-logo-core: too few"); console.log(`loyalty-logo-core: ${r.passed} assertions passed`); }
  { const r = __runAboutSideCoreTests(); if (r.passed < 5) throw new Error("about-side-core: too few"); console.log(`about-side-core: ${r.passed} assertions passed`); }
  { const r = __runVendorCenterCoreTests(); if (r.passed < 6) throw new Error("vendor-center-core: too few"); console.log(`vendor-center-core: ${r.passed} assertions passed`); }
  { const r = __runMediaFoldersCoreTests(); if (r.failed > 0 || r.passed < 17) throw new Error("media-folders-core: failures"); console.log(`media-folders-core: ${r.passed} assertions passed`); }
  { const r = __runBrandKitCoreTests(); if (r.passed < 9) throw new Error("brand-kit-core: too few"); console.log(`brand-kit-core: ${r.passed} assertions passed`); }
  { const r = __runLoyaltyContentCoreTests(); if (r.passed < 1) throw new Error("loyalty-content-core: no assertions ran"); console.log(`loyalty-content-core: ${r.passed} assertions passed`); }
  { const r = __runLoyaltyHeroCoreTests(); if (r.passed < 1) throw new Error("loyalty-hero-core: no assertions ran"); console.log(`loyalty-hero-core: ${r.passed} assertions passed`); }
  { const r = __runShopCarouselCoreTests(); if (r.passed < 1) throw new Error("shop-carousel-core: no assertions ran"); console.log(`shop-carousel-core: ${r.passed} assertions passed`); }
  { const r = __runMenuSpecialFiltersTests(); if (r.passed < 1) throw new Error("menu-special-filters-core: no assertions ran"); console.log(`menu-special-filters-core: ${r.passed} assertions passed`); }
  { const r = __runMenuDohCoreTests(); if (r.passed < 1) throw new Error("menu-doh-core: no assertions ran"); console.log(`menu-doh-core: ${r.passed} assertions passed`); }
  { const r = __runMenuDohFilterCoreTests(); if (r.passed < 1) throw new Error("menu-doh-filter-core: no assertions ran"); console.log(`menu-doh-filter-core: ${r.passed} assertions passed`); }
  { const r = __runMenuClassificationFilterTests(); if (r.passed < 1) throw new Error("menu-classification-filter-core: no assertions ran"); console.log(`menu-classification-filter-core: ${r.passed} assertions passed`); }
  { const r = __runPosClassificationSearchTests(); if (r.passed < 1) throw new Error("classification-search-core: no assertions ran"); console.log(`classification-search-core: ${r.passed} assertions passed`); }
  { const r = __runMenuDohBadgeCoreTests(); if (r.passed < 1) throw new Error("menu-doh-badge-core: no assertions ran"); console.log(`menu-doh-badge-core: ${r.passed} assertions passed`); }
  { const r = __runMenuClassificationBadgeTests(); if (r.passed < 1) throw new Error("menu-classification-badge-core: no assertions ran"); console.log(`menu-classification-badge-core: ${r.passed} assertions passed`); }
  assertNoFailures("ccrs-identifiers", __runCcrsIdentifierTests());
  __runCcrsAdjustmentTests();
  assertNoFailures("ccrs-submit-gate-core", __runCcrsSubmitGateTests());
  assertNoFailures("ccrs-issue-display-core", __runCcrsIssueDisplayTests());
  assertNoFailures("ccrs-lot-product-core", __runCcrsLotProductTests());
  assertNoFailures("ccrs-signin-core", __runCcrsSigninTests());
  assertNoFailures("ccrs-handover-core", __runCcrsHandoverTests());
  assertRan("ccrs-mail-core", __runCcrsMailCoreTests(), 42); // R6-5: +6 keyless (workload-identity) checks
  assertRan("ccrs-strategy-core", __runCcrsStrategyCoreTests(), 18);
  assertRan("ccrs-watchdog-core", __runCcrsWatchdogCoreTests(), 21);
  assertRan("ccrs-reseed-core", __runCcrsReseedCoreTests(), 12);
  assertRan("ccrs-delivery-core", __runCcrsDeliveryCoreTests(), 24); // D250 S2: examiner delta delivery merge
  assertRan("ccrs-late-weeks-core", __runCcrsLateWeeksTests(), 19); // D250 S4: late weeks readiness (load first, answer waiting files, named holds, spacing, hand-over day)
  assertRan("ccrs-equalize-core", __runCcrsEqualizeCoreTests(), 34); // S-14b: +5 (final-upload guard, audit-counted hold); D250 S5: +6 (Brian policy, composite copy)
  assertRan("ccrs-week-status-core", __runCcrsWeekStatusTests(), 12); // GW-069/110: on time by upload day; held rows are never clean
  assertRan("ccrs-lot-facts-product-core", __runCcrsLotFactsProductTests(), 12); // GW-068: received lots with no shop card are reported from their own facts
  assertRan("ccrs-held-back-fix-core", __runCcrsHeldBackFixCoreTests(), 22); // D251 S1: restock lots own a Product, CCRS initial qty for E8, CCRS filed strain for E64, one row per re-used CCRS id (D252: "production silence = success" reverted)
  assertRan("ccrs-name-repair-core", __runCcrsNameRepairCoreTests(), 17); // D252 S1: undo the examiner export's garbled accents (CCRS holds the clean name)
  assertRan("ccrs-upload-gate-core", __runCcrsUploadGateCoreTests(), 11); // D252 S1: a group waits for CCRS's email on the group before it
  assertRan("ccrs-auto-upload-core", __runCcrsAutoUploadCoreTests(), 93); // D255: the blocker names the oldest date and the set-aside button. D254: keep-alive only while waiting for CCRS email or the gap and only with CCRS_KEEPALIVE=on; log-in alert once per held file after 2 min; a logged-in tab beats an old logged-out one. D253: assisted CCRS uploader (owner option A) - plan Group 1->2->3, one file in flight, wait for every CCRS email of the earlier group, refused rows pause, unseen answer page stops, same-group override only
  assertRan("ccrs-stale-mail-core", __runCcrsStaleMailCoreTests(), 22); // D255: old CCRS email whose every file is closed or abandoned may be set aside (it blocked the uploader, out of sight); the hub lists every open email
  assertRan("ccrs-autobot-test-core", __runCcrsAutobotTestCoreTests(), 25); // D254: seven one-row PREprod practice files, one per type, fresh ids each time, pass the batch verifier and the ledger self-check
  assertRan("ccrs-copy-verify-core", __runCcrsCopyVerifyCoreTests(), 15);
  assertRan("ccrs-return-corrections-core", __runReturnCorrectionsTests(), 18); // R5-1: customer-return Sale corrections ride the batch Sale file
  assertRan("ccrs-transfer-core", __runCcrsTransferTests(), 51); // R6-2: InventoryTransfer rows for received deliveries; C1: no TR- prefix, legacy alias, correction path
  assertRan("ccrs-intake-id-core", __runCcrsIntakeIdTests(), 23); // C1 (D-2): new lots keep the vendor's own id (trusted source, no collision) [EXAM2 L0056]
  assertRan("ccrs-inventory-delta-core", __runInventoryDeltaTests(), 22); // R6-3: Inventory.csv sends only what changed
  assertRan("ccrs-integrator-api-core", __runIntegratorApiTests(), 20); // R6-4: integrator API client foundation (switched off)
  assertRan("reset-proof-core", __runResetProofTests(), 11); // R5-2: the factory reset is checked against its own per-table report
  assertNoFailures("compliance-health-core", __runComplianceHealthTests());
  __runExcisePaymentCoreTests();
  __runExciseSendCoreTests();
  assertNoFailures("ccrs-manifest-csv-core", __runCcrsManifestCsvTests());
  __runScanCoreTests();
  assertNoFailures("intake-disposition-core", __runDispositionTests());
  assertNoFailures("intake-review-core", __runIntakeReviewTests());
  assertNoFailures("intake-review-adapter", __runIntakeReviewAdapterTests());
  assertNoFailures("lot-activation-gate-core", __runLotActivationGateTests());
  assertNoFailures("manifest-pipeline-core", __runManifestPipelineTests());
  __runSampleLotCoreTests();
  __runCandidateStartCoreTests();
  __runCannabisLineCoreTests();
  assertRan("lot-lifecycle-core", __runLotLifecycleCoreTests(), 20); // Fix Phase 1.1: G-19 + G-22 gated, audited lot lifecycle
  assertRan("manual-adjustment-core", __runManualAdjustmentCoreTests(), 25); // Fix Phase 1.2: G-23 hardened manual adjustment
  assertRan("destruction-queue-core", __runDestructionQueueTests(), 14); // GW-093
  assertRan("destruction-lot-status-core", __runDestructionLotStatusCoreTests(), 31); // Fix Phase 1.3: G-28 destruction keeps held lots held
  assertRan("inventory held-stock-core", __runInventoryHeldStockCoreTests(), 24); // Fix Phase 1.4: G-44 customer-return Destroy units are held, never sellable
  assertRan("vendor-return-core", __runVendorReturnCoreTests(), 59); // Fix Phase 1.5: G-42 vendor return reserves at logging, Manifest.CSV, on-hand off at departure
  assertRan("expired-stock-core", __runExpiredStockCoreTests(), 40); // Fix Phase 1.6b: G-24 expired stock (D36, D44)
  assertRan("lot-count-check-core", __runLotCountCheckCoreTests(), 18); // register-scan-fixes D: lot count check
  assertRan("menu-name-mismatch-core", __runMenuNameMismatchCoreTests(), 22); // register-scan-fixes E: menu card names
  assertRan("destruction-record-core", __runDestructionRecordCoreTests(), 28); // Fix Phase 1.6a: G-43 witness from roster, camera, Other approval, schedule qty, Pacific
  assertRan("recall-event-core", __runRecallEventCoreTests(), 68); // Fix Phase 1.6c: G-25 recall log, LCB deadlines, plan, website/online propagation
  assertRan("destruction-evidence-core", __runDestructionEvidenceCoreTests(), 36); // Fix Phase 1.7a: G-43 req 7 photo + video evidence (private bucket, bytes checked)
  assertRan("vendor-return-packet-core", __runVendorReturnPacketCoreTests(), 37); // Fix Phase 1.7b: G-42 req 7 printable vendor-return packet (form 8.2)
  assertRan("drawer-figure-core", __runDrawerFigureCoreTests(), 34); // Fix Phase 2.1: G-05 / F-01-4 per-drawer cash figure (no typed cash sales)
  assertRan("second-count-core", __runSecondCountCoreTests(), 25); // Fix Phase 2.2: G-01 / owner D2 second-person count at till close
  assertRan("drawer-correction-core", __runDrawerCorrectionCoreTests(), 42); // Owner D125-D127: confirm a $0 close, hold when counts differ > $5, correct a reconciled drawer
  assertRan("drawer-pop-core", __runDrawerPopCoreTests(), 30); // Owner D129-D132: open the drawer for the blind count (assigned cashier only, once free, repeats need a reason and warn), clock-out after the blind count
  assertRan("over-short-warning-core", __runOverShortWarningCoreTests(), 35); // Fix Phase 2.3: G-03 / owner D7, D16, D21 $5 over/short warnings
  assertRan("deposit-bag-flow-core", __runDepositBagFlowTests(), 69); // Fix Phase 2.6: G-04 / owner D21, D23-D27 night count, morning recount, seal, bank
  assertRan("eod-sheet-core", __runEodSheetTests(), 28); // Fix Phase 2.6b: G-15 end-of-day deposit sheet (deposit, refunds, bag, export)
  assertRan("master-till-core", __runMasterTillTests(), 42); // Fix Phase 2.7a: G-08 / G-09 / G-13 master till mix standard (D11), printable sheet, any-employee count (D15); 2.7b: swap bills + Exchanges sheet
  assertRan("supply-run-core", __runSupplyRunTests(), 45);
  assertRan("little-safe-core", __runLittleSafeTests(), 30); // Fix Phase 2.7b: G-02 master till <-> little safe exchange (D3), register swap bills both ways (F-01-8)
  __runCardCannabinoidTests();
  __runCycleCountSheetTests();
  assertRan("card-identity-core", __runCardIdentityCoreTests(), 34);
  __runReprocessCoreTests();
  __runTransformCoreTests();
  { const r = __runCultiveraNoncannabisGateCoreTests(); if (r.failed > 0 || r.passed < 23) throw new Error(`cultivera-noncannabis-gate-core: ${r.failed} failed, ${r.passed} passed (expected >= 23)`); }
  { const r = __runCultiveraWciaCoverageCoreTests(); if (r.failed > 0 || r.passed < 17) throw new Error(`cultivera-wcia-coverage-core: ${r.failed} failed, ${r.passed} passed (expected >= 17)`); }
  { const r = __runCultiveraRunReportCoreTests(); if (r.failed > 0 || r.passed < 33) throw new Error(`cultivera-run-report-core: ${r.failed} failed, ${r.passed} passed (expected >= 33)`); }
  { const r = __runCultiveraMailHarvestCoreTests(); if (r.failed > 0 || r.passed < 75) throw new Error(`cultivera-mail-harvest-core: ${r.failed} failed, ${r.passed} passed (expected >= 75)`); } // R74 S5: stephen@ mail harvest — query, resumable cursor, attachment bytes; S18 new-mail pass
  { const r = __runCultiveraMailMatchCoreTests(); if (r.failed > 0 || r.passed < 29) throw new Error(`cultivera-mail-match-core: ${r.failed} failed, ${r.passed} passed (expected >= 29)`); } // R74 S6: email match by barcode + ONE "Unmatched Cultivera stock" manifest
  { const r = __runCultiveraMailHarvestRunCoreTests(); if (r.failed > 0 || r.passed < 53) throw new Error(`cultivera-mail-harvest-run-core: ${r.failed} failed, ${r.passed} passed (expected >= 53)`); } // R74 S7: harvest run — page plan, documents per email, parse, rows for 0293; S18 new-mail line
  { const r = __runCultiveraCoverageCoreTests(); if (r.failed > 0 || r.passed < 41) throw new Error(`cultivera-coverage-core: ${r.failed} failed, ${r.passed} passed (expected >= 41)`); } // R74 S8: per-lot coverage report — transfer / email / unmatched, by vendor, CSV
  { const r = __runCultiveraMailReadCoreTests(); if (r.failed > 0 || r.passed < 60) throw new Error(`cultivera-mail-read-core: ${r.failed} failed, ${r.passed} passed (expected >= 60)`); } // R74 S9: read the kept PDFs (LlamaParse, grounded) and spreadsheets (exceljs cells)
  { const r = __runCultiveraMailReadBgCoreTests(); if (r.failed > 0 || r.passed < 43) throw new Error(`cultivera-mail-read-bg-core: ${r.failed} failed, ${r.passed} passed (expected >= 43)`); } // R74 S20: read every kept document in the background (worker, lease, self-pause)
  { const r = __runSprintStatusCoreTests(); if (r.failed > 0 || r.passed < 42) throw new Error(`sprint-status-core: ${r.failed} failed, ${r.passed} passed (expected >= 42)`); } // R74 S21: Gemini sprint status indicator on Product Onboarding
  { const r = __runPromoFixCoreTests(); if (r.failed > 0 || r.passed < 31) throw new Error(`promo-fix-core: ${r.failed} failed, ${r.passed} passed (expected >= 31)`); } // R74 S22: publish guard skips hidden + never-discount; hide blockers from the promotion page
  { const r = __runPromoBlockerFixCoreTests(); if (r.failed > 0 || r.passed < 30) throw new Error(`promo-blocker-fix-core: ${r.failed} failed, ${r.passed} passed (expected >= 30)`); } // R74 S23: fix-it controls per publish blocker (leave out, never discount, price needed)
  { const r = __runLotLivePriceCoreTests(); if (r.failed > 0 || r.passed < 44) throw new Error(`lot-live-price-core: ${r.failed} failed, ${r.passed} passed (expected >= 44)`); } // R74 S24: inventory table price/flags/THCA = the lot page (S30: per-size link, 44)
  { const r = __runCcrsIdentityGuardCoreTests(); if (r.failed > 0 || r.passed < 43) throw new Error(`ccrs-identity-guard-core: ${r.failed} failed, ${r.passed} passed (expected >= 43)`); } // R74 S25: Cultivera lots keep their filed CCRS ids; ours get GWP-
  { const r = __runCountAutocompleteCoreTests(); if (r.failed > 0 || r.passed < 26) throw new Error(`count-autocomplete-core: ${r.failed} failed, ${r.passed} passed (expected >= 26)`); } // R74 S26: Excel AutoComplete defence for the count workbook (Mac)
  { const r = __runBadProductQueueCoreTests(); if (r.failed > 0 || r.passed < 49) throw new Error(`bad-product-queue-core: ${r.failed} failed, ${r.passed} passed (expected >= 49)`); } // R74 S27: bad product queue
  { const r = __runPromoPreviewCoreTests(); if (r.failed > 0 || r.passed < 46) throw new Error(`promo-preview-core: ${r.failed} failed, ${r.passed} passed (expected >= 46)`); } // R74 S28: promotion preview before publishing
  { const r = __runPreflightTriageCoreTests(); if (r.failed > 0 || r.passed < 42) throw new Error(`preflight-triage-core: ${r.failed} failed, ${r.passed} passed (expected >= 42)`); } // R74 S29: per-product preflight errors hold that product back (named); duplicates still stop the menu
  { const r = __runLotSizeLinkCoreTests(); if (r.failed > 0 || r.passed < 23) throw new Error(`lot-size-link-core: ${r.failed} failed, ${r.passed} passed (expected >= 23)`); } // R74 S30: lot size link - shared floor, owner size pick, price scope
  { const r = __runImportLotSizeLinkTests(); if (r.failed > 0 || r.passed < 21) throw new Error(`import-lot-core size-link: ${r.failed} failed, ${r.passed} passed (expected >= 21)`); } // R74 S30: import writes / backfills each lot's menu size link (owner picks never overwritten)
  { const r = __runSaleSizeDrawTests(); if (r.failed > 0 || r.passed < 22) throw new Error(`sale-decrement-core size-draw: ${r.failed} failed, ${r.passed} passed (expected >= 22)`); } // R74 S31: a sale draws (and a void restocks) the lots of the size it sold
  { const r = __runSizeCostCoreTests(); if (r.failed > 0 || r.passed < 12) throw new Error(`size-cost-core: ${r.failed} failed, ${r.passed} passed (expected >= 12)`); } // R74 S31: each size is floored at its own lots' acquisition cost
  assertRan("size-guard-core", __runSizeGuardCoreTests(), 32); // D195: promotions check every size at its own price and cost; links open the exact lot
  assertRan("unlinked-stock-core", __runUnlinkedStockCoreTests(), 43); // D195 step 2: barcode-keyed lots on no card get a confirmed, guarded relink
  { const r = __runLotMenuStockCoreTests(); if (r.failed > 0 || r.passed < 20) throw new Error(`lot-menu-stock-core: ${r.failed} failed, ${r.passed} passed (expected >= 20)`); } // R74 S32: a lot quantity change moves the menu stock Leafly and the website read
  { const r = __runCultiveraMailApplyCoreTests(); if (r.failed > 0 || r.passed < 52) throw new Error(`cultivera-mail-apply-core: ${r.failed} failed, ${r.passed} passed (expected >= 52)`); } // R74 S10: email-step executor (emailed manifests + ONE CV-UNMATCHED, guarded moves, lineage-first upgrade)
  assertNoFailures("strain-terpenes", __runStrainTerpeneTests());
  assertNoFailures("kb-strain-overlay-core", __runKbStrainOverlayCoreTests());
  assertNoFailures("received-date-bulk-core", __runReceivedDateBulkCoreTests());
  assertNoFailures("strain-taxonomy", __runStrainTaxonomyTests());
  assertNoFailures("pos/cors-core", __runPosCorsCoreTests());
  assertNoFailures("pos/api-base-core", __runPosApiBaseCoreTests());
  assertNoFailures("pos/capacitor-config-core", __runCapacitorConfigCoreTests());
  assertNoFailures("pos/ios-build-config-core", __runIosBuildConfigCoreTests());
  assertNoFailures("pos/star-printer-core", __runStarPrinterCoreTests());
  assertNoFailures("pos/printer-pairing-core", __runPrinterPairingCoreTests());
  assertNoFailures("pos/pos-storage-core", __runPosStorageCoreTests());
  assertNoFailures("pos/pos-secure-store-core", __runPosSecureStoreCoreTests());
  assertNoFailures("pos/register-host-core", __runRegisterHostCoreTests());
  assertNoFailures("pos/theme-contrast-core", __runThemeContrastCoreTests());
  assertNoFailures("variant-sort", __runVariantSortTests());
  assertNoFailures("variant-collapse", __runVariantCollapseTests());
  __runNonCannabisTests();
  __runNamingConventionTests();
  __runCcrsProductNameCoreTests();
  assertRan("nacha-core", __runNachaCoreTests(), 88); // R41 S8: +1 (Q14 PAYROLL discretionary default); R41 S2: +21 (Timberland originator, SEC, shape-check refusals); R41 S3: +11 (Pacific header date/time, File ID Modifier refusals)
  assertNoFailures("vendor-ach-core", __runVendorAchTests());
  __runPayeeBankingCoreTests();
  assertRan("payroll-core", __runPayrollCoreTests(), 34);
  assertNoFailures("payroll-guardrails-core", __runPayrollGuardrailsCoreTests());
  __runPayrollReconcileCoreTests();
  __runPayrollUiCoreTests();
  __runVendorReconcileCoreTests();
  __runVendorReconcileUiCoreTests();
  __runInventoryCatalogTests();
  assertNoFailures("code128-core", __runCode128Tests());
  __runPrinterDiagnosticsTests();
  __runPoCoreTests();
  __runPoDocumentCoreTests();
  __runPoListInsightsCoreTests();
  assertNoFailures("forecast-core", __runForecastTests());
  __runNewsletterStatsTests();
  assertNoFailures("range", __runRangeTests());
  __runNetIncomeCoreTests();
  __runZipTests();
  __runTimeclockCoreTests();
  assertNoFailures("vendor-goldminer", __runVendorGoldminerTests());
  __runAtmCoreTests();
  __runAtmUiCoreTests();
  __runAtmReconcileCoreTests();
  __runAtmPostingCoreTests();
  __runAtmSweepCoreTests();
  __runAtmCorroborateCoreTests();
  __runAtmClassificationCoreTests();
  __runLedgerCensusCoreTests();
  __runAtmSyncCoreTests();
  __runPaiEndpointsTests();
  __runAtmReportDiagnosticsTests();
  __runPaiDiscoveryTests();
  __runTerminalStatusCoreTests();
  __runPlaidUiCoreTests();
  __runPlaidSyncCoreTests();
  __runPlaidCoreTests();
  __runPlaidWebhookCoreTests();
  __runPlaidMoneyCoreTests();
  __runPlaidCredentialsCoreTests();
  __runAccountClassificationTests();
  __runPlaidLiabilitiesCoreTests();
  __runPlaidInvestmentsCoreTests();
  __runLoanCoreTests();
  assertNoFailures("canva-core", __runCanvaCoreTests());
  assertNoFailures("blog-content-core", __runBlogContentCoreTests());
  assertNoFailures("glow-card-core", __runGlowCardCoreTests());
  assertNoFailures("site-background-core", __runSiteBackgroundTests());
  assertNoFailures("menu-facet-core", __runMenuFacetTests());
  assertNoFailures("age-gate-core", __runAgeGateTests());
  assertNoFailures("product-lookup-parse", __runProductLookupParseTests());
  __runCommitAuthorshipTests();
  assertNoFailures("core-values-core", __runCoreValuesTests());
  assertNoFailures("llamaparse-core", __runLlamaparseCoreTests());
  console.log(__runLlamaParseStatusCoreTests());
  console.log(__runTransportFieldsCoreTests());
  __runCryptoCoreTests();
  __runCryptoStoreCoreTests();
  __runCryptoUiCoreTests();
  __runCryptoProgressCoreTests();
  __runXrplMapCoreTests();
  __runXrplClientCoreTests();
  __runXrplSyncCoreTests();
  __runEvmMapCoreTests();
  __runEvmDefiCoreTests();
  __runEvmClientCoreTests();
  __runEvmSyncCoreTests();
  __runEvmSyncBudgetCoreTests();
  __runEvmHistoryPaginationCoreTests();
  __runEvmReceiptCoreTests();
  __runEvmTokenDiscoveryCoreTests();
  __runCryptoHoldingsTableCoreTests();
  __runCryptoPricingCoreTests();
  __runCryptoClassificationCoreTests();
  __runCryptoClassificationStoreCoreTests();
  __runCryptoCostBasisCoreTests();
  __runCryptoReconciliationCoreTests();
  __runCryptoClassifyViewCoreTests();
  __runCryptoTransferLedgerCoreTests();
  __runCryptoTransferStoreCoreTests();
  __runCryptoForm8949CoreTests();
  __runCryptoIncomeReportCoreTests();
  __runCryptoMethodSandboxCoreTests();
  __runCryptoFileReadinessCoreTests();
  __runCryptoTaxCenterCoreTests();
  __runCryptoTaxLedgerBuilderCoreTests();
  __runCryptoOriginTraceCoreTests();
  __runCryptoExchangeRegistryCoreTests();
  __runCryptoHistoricalPricingCoreTests();
  __runCryptoOwnerWalletCoreTests();
  __runCryptoTraceViewCoreTests();
  __runCryptoReconstructionReportCoreTests();
  __runCoreumClientCoreTests();
  __runCoreumMapCoreTests();
  __runCoreumSyncCoreTests();
  __runStellarClientCoreTests();
  __runStellarMapCoreTests();
  __runStellarSyncCoreTests();
  __runShareholderRosterCoreTests();
  console.log("shareholder-roster-core self-tests: all passed");
  __runLedgerCoreTests();
  __runCoaCoreTests();
  __runAuditPostingAccountsTests();
  console.log("audit-posting-accounts self-tests: all passed");
  __runPostingCoreTests();
  __runTrialBalanceCoreTests();
  __runFixedAssetsCoreTests();
  __runBooksViewCoreTests();
  __runOwnerGateCoreTests();
  console.log("owner-gate-core self-tests: all passed");
  __runGlRefusalCoreTests();
  __runJournalAdvisorCoreTests();
  console.log("journal-advisor-core self-tests: all passed");
  __runCutoverCoreTests();
  console.log("cutover-core self-tests: all passed");
  // books-72. The cut-over INVENTORY builder, kept separate from cutover-core
  // because that module owns the dates and this one owns the money on the shelf.
  __runCutoverInventoryCoreTests();
  console.log("cutover-inventory-core self-tests: all passed");
  // books-73. The LEDGER's own category map. Michael, verbatim: "the ledger
  // should use its own accounts and not the website map."
  __runLedgerCategoryMapCoreTests();
  console.log("ledger-category-map-core self-tests: all passed");
  __runVendorBillCoreTests();
  __runLotCostClassificationTests();
  console.log("lot-cost-classification-core self-tests: all passed");
  __runRegisterCashJournalTests();
  console.log("register-cash-journal-core self-tests: all passed");
  __runRegisterCashSpecimenTests();
  console.log("register-cash-specimen-core self-tests: all passed");
  __runDepositClearingTests();
  __runDepositFifoTests();
  __runSafeBagTests();
  __runBankDepositDoorTests(); // Fix Phase 2.5 (G-14): the bank-deposit clearing door
  console.log("bank-deposit-door-core self-tests: all passed");
  __runCardPaymentTests();
  __runPayrollCogsCoreTests();
  __runBankMatchCoreTests();
  __runBankReconcileTests();
  console.log("bank-reconcile-core self-tests: all passed");
  console.log("bank-match-core self-tests: all passed");
  __runBooksGuidanceCoreTests();
  console.log("books-guidance-core self-tests: all passed");

  __runBooksLedgerGuidanceCoreTests();
  console.log("books-ledger-guidance-core self-tests: all passed");

  // books-10, THE INVENTORY AUDITOR. The authorities run first: if a citation is
  // broken there is no point testing the machinery that quotes it.
  __runInventoryAuditAuthoritiesTests();
  console.log("inventory-audit-authorities self-tests: all passed");

  __runInventoryAuditCoreTests();
  console.log("inventory-audit-core self-tests: all passed");

  // books-11, THE STORE LAYER. Runs after inventory-audit-core because it
  // consumes that module's assessments: if the assessment is wrong there is no
  // point asking whether we posted it correctly.
  __runInventoryAuditPostCoreTests();
  console.log("inventory-audit-post-core self-tests: all passed");

  // books-12, THE AUDITING HUB. Authorities first, then the guidance that
  // quotes them -- same ordering rule as books-10, for the same reason.
  __runAuditHubAuthoritiesTests();
  console.log("audit-hub-authorities self-tests: all passed");

  __runAuditHubGuidanceCoreTests();
  console.log("audit-hub-guidance-core self-tests: all passed");

  // books-47 slice D, THE TEACHING SURFACE. Ordered the way the data flows:
  // the box model first, then the adapters that translate each engine into it,
  // then the screen logic that draws the result. A failure in the model makes
  // the other two meaningless, so it must report first.
  __runFormBoxCoreTests();
  console.log("form-box-core self-tests: all passed");

  __runFormBoxAdapterTests();
  console.log("form-box-adapters self-tests: all passed");

  __runFormBoxUiCoreTests();
  console.log("form-box-ui-core self-tests: all passed");

  __runFormBoxTeachingCoreTests();
  __runFormScopeCoreTests();
  console.log("form-box-teaching-core self-tests: all passed");

  __runEsdEamsCsvTests();
  console.log("esd-eams-csv-core self-tests: all passed");

  __runEsd5208WorksheetTests();
  console.log("esd-5208-worksheet-core self-tests: all passed");

  __runExpenseClassificationCoreTests();
  console.log("expense-classification-core self-tests: all passed");

  __runBankExpenseCoreTests();
  console.log("bank-expense-core self-tests: all passed");

  assertRan("payroll-payment-core", __runPayrollPaymentCoreTests(), 39);
  assertRan("form-940-facts-core", __runForm940FactsCoreTests(), 15);
  assertRan("officer-coverage-core", __runOfficerCoverageCoreTests(), 15);
  assertRan("rate-notice-core", __runRateNoticeCoreTests(), 19);
  __runVendorRuleCoreTests();
  console.log("vendor-rule-core self-tests: all passed");

  __runApprovalCoreTests();
  // approval-core prints its own line; this is the registry's confirmation.
  console.log("approval-core registered in the pure self-test sweep");

  __runLargeDraftNoticeCoreTests();
  console.log("large-draft-notice-core self-tests: all passed");

  __runPayrollPostingCoreTests();
  console.log("payroll-posting-core registered in the pure self-test sweep");

  __runRelatedPartyLoanCoreTests();
  console.log("related-party-loan-core self-tests: all passed");

  __runSaleJournalCoreTests();
  console.log("sale-journal-core self-tests: all passed");

  __runReceiptJournalCoreTests();
  console.log("receipt-journal-core self-tests: all passed");

  __runFactoryResetCoreTests();
  console.log("factory-reset-core self-tests: all passed");

  __runReceiptCategoryCoreTests();
  console.log("receipt-category-core self-tests: all passed");

  __runSaleCogsCoreTests();
  console.log("sale-cogs-core self-tests: all passed");

  __runBulkFillCoreTests();
  console.log("bulk-fill-core self-tests: all passed");

  // SLICE 13 — inventory filtering / sorting / smart search.
  __runStrainMatcherTests();
  __runInventorySearchCoreTests();
  __runInventoryFilterCoreTests();
  __runInventorySortCoreTests();
  __runInventoryListCoreTests();
  __runInventoryUrlCoreTests();
  __runInventoryPageCoreTests();
  __runFacetTypeaheadCoreTests();

  // SLICE 27 — online order announcer decision layer.
  // SLICE L-10 raised these from assertNoFailures to assertRan. An empty
  // suite has zero failures, so "no failures" alone would let the origin
  // assertions be deleted without CI noticing.
  assertRan("announcer-core", __runAnnouncerCoreTests(), 181);
  assertNoFailures("announcer-protocol-core", __runAnnouncerProtocolTests());
  assertRan("announcer-poll-shape-core", __runAnnouncerPollShapeTests(), 40);
  assertRan("announcer-fanout-core", __runAnnouncerFanoutTests(), 85);
  assertNoFailures("announcer-admin-core", __runAnnouncerAdminTests());
  assertNoFailures("announcer-sounds-core", __runAnnouncerSoundsTests());
  assertNoFailures("announcer-library-core", __runAnnouncerLibraryTests());
  assertNoFailures("announcer-setup-core", __runAnnouncerSetupTests());

  // SLICE L-2 -- order origin (website vs Leafly marketplace vs in-store
  // register). Decides the announcer chime, the receipt banner and whether a
  // customer-facing email may be sent at all.
  assertRan("order-origin-core", __runOrderOriginTests(), 40);
  assertRan("order-board-split-core", __runOrderBoardSplitTests(), 43);
  assertRan("backoffice-complete-core", __runBackofficeCompleteTests(), 15); // D204: online orders are completed at the register; back-office completion is owner/admin/manager + written reason, audited
  assertRan("close-count-check-core", __runCloseCountCheckTests(), 20); // D204a/b: iPad close look-again (empty coin/$1 groups, far below expected, blind) + reconcile row-by-row diffs, second count suggested
  assertRan("count-gap-core", __runCountGapTests(), 24); // D216: name the empty box (the nickels case) at count-in and close; standard number + "short by exactly that box" at count-in; blind at close
  assertRan("exception-resolve-core", __runExceptionResolveTests(), 10); // D204c: a refused sale is resolved only by a checked re-ring or a written no-sale reason
  // SLICE L-40. Floor 88, from a measured 94. The owner asked for the Leafly
  // panel to "look and behave identically" to ours; this core is where that
  // behaviour is written down, so a drop means a behaviour stopped being proven.
  assertRan("order-panels-core", __runOrdersPanelTests(), 116); // D240: +4 collected-at-register copies file under Completed. D226: +12 "Show" filter (online / register / both) URL tests. R73 S1: +6 three-panel URL tests
  __runOrderSourceCoreTests(); // D226 ("thousands of orders in history ... not that many online orders"): one rule for "register sale", the board source filter
  console.log("order-source-core: self-tests passed");
  assertRan("register-picked-up-filter-core", __runRegisterPickedUpFilterTests(), 16); // D240 ("I am not able to see completed online orders"): collected-at-register online orders file under Completed
  assertRan("register-switches-core", __runRegisterSwitchesTests(), 22); // D241 ("turn off or disable use of the web browser registers" / "a toggle for dual approval on cash swaps"): switch defaults, iPad-app vs browser by Origin, unlock gate
  assertRan("register-keypad-core", __runRegisterKeypadTests(), 42); // D241 ("Anytime something needs to be typed by hand, I want a keypad button"): which boxes get the keypad, number vs letter pad, caret-aware typing, maxLength

  // SLICE L-10 -- the Leafly bridge. Decides, for each stage of a Leafly
  // order's life, whether the PA sounds, whether paper comes out of the
  // printer, and whether a row appears in `orders` (which is what makes the
  // register able to see it at all).
  assertRan("leafly-bridge-core", __runLeaflyBridgeTests(), 374);

  // SLICE L-11 -- the item picker's decision core. Floored, not merely called:
  // the assertions that matter most here are the small ones (a 20-item pick is
  // coerced from POST to PUT; the plan never writes sync state unless the whole
  // feed was chosen; the plan never emits deletes at all), and those are
  // exactly the assertions a careless edit would quietly drop.
  assertRan("leafly-selection-core", __runLeaflySelectionTests(), 100);
  // SLICE L-19. The floors are set just under the current counts so that
  // deleting a meaningful block of assertions fails CI, while adding more
  // never does.
  assertRan("leafly-readback-baseline-core", __runLeaflyReadbackBaselineTests(), 54);
  assertRan("leafly-picker-view-core", __runLeaflyPickerViewTests(), 138);
  assertRan("leafly-variant-identity-core", __runLeaflyVariantIdentityTests(), 75);
  assertRan("leafly-menu-visibility-core", __runLeaflyMenuVisibilityTests(), 108);

  // TASK I. The three cores behind the full-menu push failure. Floors set
  // just under the current counts, per the note above: 128 / 79 / 86.
  assertRan("leafly-potency-core", __runLeaflyPotencyTests(), 120);
  assertRan("leafly-quarantine-core", __runLeaflyQuarantineTests(), 75);
  assertRan("leafly-delete-request-core", __runLeaflyDeleteRequestTests(), 80);

  // TASK J. The three cores behind the Cultivera remediation work. Floors set
  // just under the current counts (94 / 76 / 49), same convention as above: a
  // floor proves the suite RAN, so a core that silently stops asserting fails
  // CI instead of passing vacuously.
  assertRan("leafly-product-identity-core", __runLeaflyProductIdentityTests(), 90);
  assertRan("leafly-collision-remedy-core", __runLeaflyCollisionRemedyTests(), 72);
  assertRan("leafly-sample-rotation-core", __runLeaflySampleRotationTests(), 46);
  assertRan("leafly-sendability-core", __runLeaflySendabilityTests(), 80);
  assertRan("leafly-menu-browser-core", __runLeaflyMenuBrowserTests(), 66);
  assertRan("leafly-collision-apply-core", __runLeaflyCollisionApplyTests(), 66);
  assertRan("leafly-collision-split-core", __runLeaflyCollisionSplitTests(), 60);
  // TASK J ask 2: every "fix this product" button must land on a page that
  // exists. Floor set below the current 58 so an added assertion never fails
  // the build, but high enough that deleting the split/synthesized branches
  // would.
  assertRan("leafly-fix-link-core", __runLeaflyFixLinkTests(), 52);
  // TASK J ask 3: send the whole menu, withhold the bad ones, name them.
  assertRan("leafly-full-menu-core", __runLeaflyFullMenuTests(), 62);
  assertRan("leafly-split-preview-core", __runLeaflySplitPreviewTests(), 80);
  // SLICE L-41: what an automatic run transmits. Never POST while anything is
  // held back; never delete a held-back product or its split family. Floor
  // just under the measured 69.
  assertRan("leafly-auto-sync-core", __runLeaflyAutoSyncTests(), 66);
  assertRan("leafly-replace-menu-core", __runLeaflyReplaceMenuTests(), 37);
  // SLICE L-45: orderIntegrationKey == Menu Key (Ben, item 2). Blank order box
  // falls back to the menu key; a body key that differs is REPORTED, never
  // dropped. Floor just under the measured 81.
  assertRan("leafly-retailer-key-core", __runLeaflyRetailerKeyTests(), 78);
  // SLICE L-46: Ben's nine-second rule. Answer inside a 6s budget (3s of
  // headroom for cold starts), keep the rest of the work alive after the 200,
  // never assume a retry policy Leafly did not state. Floor just under the
  // measured count.
  assertRan("leafly-inbound-budget-core", __runLeaflyInboundBudgetTests(), 86);
  // SLICE L-47: certification proof. A row turns green only from a recorded
  // row; unreadable is "unknown", never "none"; >14 days is "may be gone".
  // Floor just under the measured 178.
  assertRan("leafly-certification-proof-core", __runLeaflyCertificationProofTests(), 205);
  // SLICE L-48 — "Update Order's Cart". Removal is by OMISSION at Leafly, so
  // the reader/decision assertions here are what stop a half-read cart from
  // silently deleting a customer's items. Floor just under the measured count.
  assertRan("leafly-order-cart-core", __runLeaflyOrderCartTests(), 125);

  // Inventory LEAFLY badge: which lots show it (split products count for
  // their parent; unlinked lots never do). Floor just under the measured count.
  assertRan("leafly-badge-core", __runLeaflyBadgeTests(), 28);
  assertRan("leafly-register-lines-core", __runLeaflyRegisterLinesTests(), 33);

  // Slice 3 customer intelligence: one customer's profile (favourites,
  // cadence, staples, recommendations, next best action) and the whole-base
  // cores (RFM segments, stock watch, preference lift, due/overdue).
  // Floors just under the measured counts (130 / 109).
  assertRan("customer-insights-core", __runCustomerInsightsCoreTests(), 125);
  assertRan("customer-segments-core", __runCustomerSegmentsCoreTests(), 105);

  // S00 one truthful story: shared "Approve = auto-publish" copy + the
  // stale-phrase detector. Floor just under the measured count (30).
  assertRan("publish-story-core", __runPublishStoryCoreTests(), 28);

  // S01 self-describing intake versions: manifest header, persisted publish
  // outcome, humanised notes, legacy-row degradation. Floor just under the
  // measured count (51).
  assertRan("intake-version-copy-core", __runIntakeVersionCopyCoreTests(), 87); // R27-1: withheld products

  // S02 deep links: UUID-validated ?draft= / ?manifest= onboarding URLs, the
  // pinned-row tab rule (F-060), Enrich-now by key only when live (F-008).
  // Floor just under the measured count (36).
  assertRan("draft-deep-link-core", __runDraftDeepLinkCoreTests(), 34);

  // S03 product identity: ONE key for writer and reader (parity with
  // classificationMemoryKey), the dashed KB slug vs the spaced strain slug,
  // canonical variant labels, and the shadow summary. Floor just under the
  // measured count (44).
  assertRan("product-identity-core", __runProductIdentityCoreTests(), 42);
  // S04 identity columns: the column list mirrors 0234, the missing-column
  // detector is narrow (code or wording AND a column of THAT table), the
  // strip helper never mutates. Floor just under the measured count (33).
  assertRan("identity-columns-core", __runIdentityColumnsCoreTests(), 32);
  assertRan("identity-stamp-core", __runIdentityStampCoreTests(), 47);
  // S06 grounding: url_citation extraction (Gemini Interactions + OpenAI
  // Responses), offsets sliced from their OWN text block, http(s) only,
  // Google Search Suggestions kept verbatim (ToS). Measured 18.
  assertRan("grounding-core", __runGroundingCoreTests(), 17);
  // S06 structured lookup: per-field value/confidence/sources, 89->review,
  // 90->auto, missing->unknown, invalid values never auto, citations mapped
  // to a field only when unambiguous, v1 bridge, display + F-018 kept-confidence.
  // Measured 115.
  assertRan("lookup-facts-core", __runLookupFactsCoreTests(), 117);
  // S08 attached facts: FACT_SOURCES mirrors the 0235 CHECK, 0-100 -> 0..1
  // with no clamping, the provenance row builder mirrors every 0235 CHECK,
  // latest-per-field recall, and the "0235 not applied" detector is narrow.
  // Measured 76.
  assertRan("attach-facts-core", __runAttachFactsCoreTests(), 98);
  assertRan("approve-attach-core", __runApproveAttachCoreTests(), 40);
  assertRan("slug-core", __runSlugCoreTests(), 30);
  // S10 fact-attach policy: FIELD_POLICY covers every lookup field, the
  // bible S10.5 cases, §5.5 bands, ring parse (default shadow), the bible
  // receipt copy byte for byte, and the audit fold. Measured 102.
  assertRan("fact-attach-policy-core", __runFactAttachPolicyCoreTests(), 100);
  // SLICE S07: the single write door planner (attachProductFacts).
  // R23: +19 for the human-confirmed attach (case 26). Floor = the exact count.
  assertRan("attach-plan-core", __runAttachPlanCoreTests(), 178);
  assertRan("onboarding-list-core", __runOnboardingListCoreTests(), 80);
  // S30 receiving fact review: flag signature, decision partition (stale
  // signature re-asks), fix/reject applied to the snapshot, the shared form
  // parsers, open-flag lookup, the narrow 0237 detector, held-copy retire.
  // Measured 136.
  assertRan("intake-fact-review-core", __runIntakeFactReviewCoreTests(), 197);
  // S31 fix-link contract: href parsing, Next.js route precedence, the
  // searchParams key reader (inline literal, alias, Record), anchors, and the
  // coloured-block gate finder. Measured 59.
  assertRan("fix-link-contract-core", __runFixLinkContractCoreTests(), 59);
  // S09 KB-first recall: only owner-published KB / >=90 history counts as
  // covered, drafts shown but never counted, Gemini skipped only when the
  // flag is on, no refresh, and memory is complete; a memory answer goes
  // through the same compliance gate and never decides strain type. Measured 109.
  assertRan("fact-memory-core", __runFactMemoryCoreTests(), 109);
  assertRan("fact-chips-core", __runFactChipsCoreTests(), 143);
  // R13a: the waiting-update link goes where the reason is fixed (fact hold
  // -> the delivery's flagged products, cutover -> cutover, else the
  // update's page), superseded rows are never "waiting", and the flagged
  // worklist reaches every flag on a paged view.
  { const r = __runMenuWaitingLinkCoreTests(); if (r.failed > 0 || r.passed < 60) throw new Error(`menu-waiting-link-core: ${r.failed} failed, ${r.passed} passed`); }
  { const r = __runPosImportFixCoreTests(); if (r.failed > 0 || r.passed < 158) throw new Error(`pos-import-fix-core: ${r.failed} failed, ${r.passed} passed`); }
  { const r = __runFlaggedCountScopeCoreTests(); if (r.failed > 0 || r.passed < 18) throw new Error(`flagged-count-scope-core: ${r.failed} failed, ${r.passed} passed`); }
  { const r = __runCultiveraTypeFromCategoryCoreTests(); if (r.failed > 0 || r.passed < 132) throw new Error(`cultivera-type-from-category-core: ${r.failed} failed, ${r.passed} passed`); }
  { const r = __runFactReviewFocusCoreTests(); if (r.failed > 0 || r.passed < 33) throw new Error(`fact-review-focus-core: ${r.failed} failed, ${r.passed} passed`); }

  { const r = __runCostFillCoreTests(); if (r.failed > 0 || r.passed < 24) throw new Error(`cost-fill-core: ${r.failed} failed, ${r.passed} passed`); }
  // S32: the match review (merge-review-core). Floor = the exact count.
  { const r = __runMergeReviewCoreTests(); if (r.failed > 0 || r.passed < 60) throw new Error(`merge-review-core: ${r.failed} failed, ${r.passed} passed`); console.log(`merge-review-core: ${r.passed} assertions passed`); }
  { const r = __runGoldenRecordCoreTests(); if (r.failed > 0 || r.passed < 67) throw new Error(`golden-record-core: ${r.failed} failed, ${r.passed} passed`); console.log(`golden-record-core: ${r.passed} assertions passed`); }
  // R19 S13: batch manifest lookup (budget, lease, orphan, enqueue plan, copy, banner). Floor = the exact count.
  { const r = __runLookupJobCoreTests(); if (r.failed > 0 || r.passed < 164) throw new Error(`lookup-job-core: ${r.failed} failed, ${r.passed} passed`); console.log(`lookup-job-core: ${r.passed} assertions passed`); }
  { const r = __runGeminiBatchCoreTests(); if (r.failed > 0 || r.passed < 23) throw new Error(`gemini-batch-core: ${r.failed} failed, ${r.passed} passed`); console.log(`gemini-batch-core: ${r.passed} assertions passed`); }
  { const r = __runBatchConsoleCoreTests(); if (r.failed > 0 || r.passed < 27) throw new Error(`batch-console-core: ${r.failed} failed, ${r.passed} passed`); console.log(`batch-console-core: ${r.passed} assertions passed`); }
  { const r = __runOnboardingBatchSendCoreTests(); if (r.failed > 0 || r.passed < 38) throw new Error(`onboarding-batch-send-core: ${r.failed} failed, ${r.passed} passed`); console.log(`onboarding-batch-send-core: ${r.passed} assertions passed`); } // R74 S53 (owner Round 34): onboarding lookups auto-send to Google, live stage + ETA, attach with strain type
  { const r = __runCultiveraConfidenceCoreTests(); if (r.failed > 0 || r.passed < 27) throw new Error(`cultivera-confidence-core: ${r.failed} failed, ${r.passed} passed`); console.log(`cultivera-confidence-core: ${r.passed} assertions passed`); }
  { const r = __runCcrsHeldBackTests(); if (r.failed > 0 || r.passed < 10) throw new Error(`ccrs-held-back-core: ${r.failed} failed, ${r.passed} passed`); console.log(`ccrs-held-back-core: ${r.passed} assertions passed`); }
  { const r = __runCcrsRecordsCompareTests(); if (r.failed > 0 || r.passed < 13) throw new Error(`ccrs-records-compare-core: ${r.failed} failed, ${r.passed} passed`); console.log(`ccrs-records-compare-core: ${r.passed} assertions passed`); }
  { const r = __runGeminiBatchExplainTests(); if (r.failed > 0 || r.passed < 14) throw new Error(`gemini-batch-explain-core: ${r.failed} failed, ${r.passed} passed`); console.log(`gemini-batch-explain-core: ${r.passed} assertions passed`); }
  { const r = __runCcrsNeverBlockTests(); if (r.failed > 0 || r.passed < 19) throw new Error(`ccrs-never-block-core: ${r.failed} failed, ${r.passed} passed`); console.log(`ccrs-never-block-core: ${r.passed} assertions passed`); }
  { const r = __runPosMenuTransportTests(); if (r.failed > 0 || r.passed < 11) throw new Error(`pos-menu-transport-core: ${r.failed} failed, ${r.passed} passed`); console.log(`pos-menu-transport-core: ${r.passed} assertions passed`); }
  { const r = __runVendorLookupProgressTests(); if (r.failed > 0 || r.passed < 16) throw new Error(`vendor-lookup-progress-core: ${r.failed} failed, ${r.passed} passed`); console.log(`vendor-lookup-progress-core: ${r.passed} assertions passed`); }
  { const r = __runBatchRequeueTests(); if (r.failed > 0 || r.passed < 12) throw new Error(`batch-requeue-core: ${r.failed} failed, ${r.passed} passed`); console.log(`batch-requeue-core: ${r.passed} assertions passed`); }
  { const r = __runCcrsReuploadTests(); if (r.failed > 0 || r.passed < 13) throw new Error(`ccrs-reupload-core: ${r.failed} failed, ${r.passed} passed`); console.log(`ccrs-reupload-core: ${r.passed} assertions passed`); } // R74 S46: re-upload echoes of files CCRS already answered are set aside, not applied
  { const r = __runCcrsWholeFileTests(); if (r.failed > 0 || r.passed < 17) throw new Error(`ccrs-whole-file-core: ${r.failed} failed, ${r.passed} passed`); console.log(`ccrs-whole-file-core: ${r.passed} assertions passed`); } // R74 S47: Product weight never blank / 2 decimals; "has not been processed" email = whole file refused
  assertRan("ccrs-answer-core", __runCcrsAnswerTests(), 16); // R74 S48: answer files never marked uploaded; unanswered warning; in-flight strain/area
  assertRan("ccrs-hub-flow-core", __runCcrsHubFlowTests(), 17); // W-1 (2026-10-30): the hub never drops PREprod; an email Apply is scoped to the email's env
  assertRan("ccrs-inflight-hold-core", __runInflightHoldTests(), 24); // W-3 (2026-10-30): a record already in a file waiting for its CCRS answer is not sent twice
  assertRan("ccrs-hub-view-core", __runCcrsHubViewTests(), 17); // W-2 (2026-10-30): the hub shell renders at once; heavy panels stream and never blank the page
  assertRan("ccrs-scoreboard-core", __runCcrsScoreboardTests(), 14); // R74 S48: CCRS PREprod test scoreboard
  assertRan("batch-unstick-core", __runBatchUnstickTests(), 9); // R74 S49: Unstick & re-ask (stuck / failed lookups)
  assertRan("count-roster-core", __runCountRosterTests(), 25); // R74 S50: count workbook roster
  assertRan("count-audit-stats-core", __runCountAuditStatsTests(), 12); // R74 S50: audit stats
  assertRan("intake-harden-core", __runIntakeHardenTests(), 24); // R74 S51: intake auto-fetch hardening
  // R66: the batch lookup's stored findings (snapshot build / defensive parse / row-panel view). Floor = the exact count.
  { const r = __runLookupSnapshotCoreTests(); if (r.failed > 0 || r.passed < 74) throw new Error(`lookup-snapshot-core: ${r.failed} failed, ${r.passed} passed`); console.log(`lookup-snapshot-core: ${r.passed} assertions passed`); }
  { const r = __runLookupProgressCoreTests(); if (r.failed > 0 || r.passed < 33) throw new Error(`lookup-progress-core: ${r.failed} failed, ${r.passed} passed`); console.log(`lookup-progress-core: ${r.passed} assertions passed`); }

  // R20 S20: enrichment identity (flag, survivorship, ladder, suggestion target, backfill). Floor = the exact count.
  assertRan("enrichment-identity-core", __runEnrichmentIdentityCoreTests(), 95);
  assertRan("gap-vector-core", __runGapVectorCoreTests(), 92);

  // R21 (C): enrichment media-library picker. Floor = the exact count.
  assertRan("library-picker-core", __runLibraryPickerCoreTests(), 37);
  assertRan("mastering-preview-core", __runMasteringPreviewCoreTests(), 17);

  // R22 (S37): lot-link-core. Floor = the exact count.
  assertRan("lot-link-core", __runLotLinkCoreTests(), 59);
  // D207: lot page "Send to Product Onboarding" verdict.
  assertRan("lot-onboard-core", __runLotOnboardCoreTests(), 19);
  // R22 (S35): mastered-menu-core. Floor = the exact count.
  assertRan("mastered-menu-core", __runMasteredMenuCoreTests(), 55);

  // R23: finalize-banner-core. Floor = the exact count.
  assertRan("finalize-banner-core", __runFinalizeBannerCoreTests(), 38);
  // R23: masters-filter-core. Floor = the exact count.
  assertRan("masters-filter-core", __runMastersFilterCoreTests(), 39);
  // R23: sensory-fill-core. Floor = the exact count.
  assertRan("sensory-fill-core", __runSensoryFillCoreTests(), 54);
  // R23: seo-draft-core. Floor = the exact count.
  assertRan("seo-draft-core", __runSeoDraftCoreTests(), 51);
  // R23: waiting-facts-core. Floor = the exact count.
  assertRan("waiting-facts-core", __runWaitingFactsCoreTests(), 72);
  // R23: approved-row-core. Floor = the exact count.
  // R27: +4 (withheld / held / no-hold leads, hold leads never claim live).
  assertRan("approved-row-core", __runApprovedRowCoreTests(), 15);
  // R24 (S36): match-weights-core. Floor = the exact count.
  assertRan("match-weights-core", __runMatchWeightsCoreTests(), 130);
  // R25 A: intake lot facts (manifest received date + strain-type mirror).
  assertRan("intake-lot-facts-core", __runIntakeLotFactsCoreTests(), 44);
  // R25 B: one dashed slug rule for every KB form (brand, product type, FAQ).
  assertRan("kb-slug-input-core", __runKbSlugInputCoreTests(), 38);
  assertRan("menu-kb-link-core", __runMenuKbLinkCoreTests(), 39);
  assertRan("markdown-fields-core", __runMarkdownFieldsTests(), 37);
  assertRan("extraction-grounding-core", __runExtractionGroundingTests(), 23);
  assertRan("pdf-contingency-manifest-core", __runContingencyManifestTests(), 21);
  assertRan("doc-transport-core", __runDocTransportTests(), 39); // R26: 39 (ground-before-merge + manifest-# grounding + drop de-dup)
  assertRan("invoice-number-core", __runInvoiceNumberCoreTests(), 18);
  assertRan("fact-withhold-core", __runFactWithholdCoreTests(), 34); // R27-1: one flagged product no longer holds the delivery
  assertRan("wa-total-cannabinoids-core", __runWaTotalCannabinoidsTests(), 19); // R27-1: WAC 314-55-102 total THC/CBD
  assertRan("wcia-lab-json-core", __runWciaLabJsonCoreTests(r28CoaFixtures(".wcia.json")), 107); // R28: the lab JSON behind lab_result_link
  assertRan("coa-pdf-text-core", __runCoaPdfTextCoreTests(r28CoaStems()), 302); // R28: COA PDF text (unpdf + layout + LlamaParse markdown)
  assertRan("coa-facts-core", __runCoaFactsCoreTests(r28CoaStems()), 213); // R28: identity, agreement, edible facts, profile; R37 +8 COA outranks the 10 mg rule
  assertRan("coa-extract-core", __runCoaExtractCoreTests(r28CoaStems()), 141); // R28: allow-list, best reading, LlamaParse gate, KB fill; R36: Cultivera, owner hosts, redirect hops, DNS answers
  assertRan("coa-panel-core", __runCoaPanelCoreTests(r28CoaStems(), r28MakeExtract(r28CoaStems())), 101); // R28: lot/KB lab-certificate + product-facts panels; R29 +4 lot minors; R35 +2 WAC 314-55-095 banner
  assertRan("lab-facts-attach-core", __runLabFactsAttachCoreTests(r28CoaStems(), r28MakeExtract(r28CoaStems())), 102); // R30: first-pass lab attach + strain terpene learning
  assertRan("cannabinoid-profile-core", __runCannabinoidProfileCoreTests(), 61); // R29: ratio slot, package totals, serving summary, minor merge, ratio-vs-mg
  assertRan("finalize-label-core", __runFinalizeLabelCoreTests(), 37); // R31: Accept All & Finalize / Accept x · Reject y. Fix 3.2b pin update (on purpose): +6 (undecided sentence, missing lines).
  assertRan("intake-staging-core", __runIntakeStagingCoreTests(), 29); // Fix 3.2b (F-04-11, F-04-3): lines that did not save at staging
  assertRan("ai-extract-advice-core", __runAiExtractAdviceCoreTests(), 26); // R31: press / don't press, from what PDFs
  assertRan("line-identity-chip-core", __runLineIdentityChipCoreTests(), 22); // R31: identity-keyed line chip replaces the strain-name KB guesser
  assertRan("price-explain-core", __runPriceExplainCoreTests(), 66); // R32: 2x cost + tax, rounded up — explained, dynamic
  assertRan("onboarding-recall-core", __runOnboardingRecallCoreTests(), 59); // R32: remembered type/strain/shelf by identity
  assertRan("lot-onboarding-core", __runLotOnboardingCoreTests(), 35); // R32: inventory table onboarding join
  assertRan("lot-website-category-core", __runLotWebsiteCategoryTests(), 21); // R38 S1: effective website category
  assertRan("lot-strain-propagation-core", __runLotStrainPropagationCoreTests(), 39); // R33: lot strain type reaches the website (reviewer lock)
  assertRan("lot-details-propagation-core", __runLotDetailsPropagationCoreTests(), 38); // R33: vendor/brand/strain name reach the website
  assertRan("product-facts-overlay-core", __runProductFactsOverlayCoreTests(), 33); // R33: own lab terpenes + reviewer strain on the menu
  assertRan("pdp-size-core", __runPdpSizeCoreTests(), 39); // R33: size line + JSON-LD weight + single-size panel
  assertRan("expiry-research-core", __runExpiryResearchCoreTests(__r34Categories.map((c) => c.value as string)), 227); // R34: cited expiration suggestions
  assertRan("expiry-rules-core", __runExpiryRulesCoreTests(), 191); // R34: expiration rule engine
  assertRan("expiry-report-export", __runExpiryReportExportTests(), 14); // R34: expiration report export
  assertRan("serving-limit-warning-core", __runServingLimitWarningCoreTests(), 53); // R35 #4: WAC 314-55-095 warning on the manual facts forms
  assertRan("menu-sensory-core", __runMenuSensoryCoreTests(), 67); // R35 #6: effects and aroma on the menu row (0254)
  assertRan("testing-labs-core", __runTestingLabsCoreTests(), 109); // R36 #4: WA labs + certificate hosts (SSRF allow-list)
  assertRan("serving-derivation-core", __runServingDerivationTests(), 60); // R37 S2: WAC 314-55-095 10 mg serving solver
  assertRan("serving-facts-view-core", __runServingFactsViewTests(), 21); // R37 S2: product-facts panel prefill view
  assertRan("volume-input-core", __runVolumeInputTests(), 24); // R37 S3: net volume in ml or fl oz, stored in ml
  assertRan("coa-reread-delivery-core", __runCoaRereadDeliveryTests(), 21); // R37 S4: delivery-level LlamaParse re-read banner
  assertRan("delivery-brand-core", __runDeliveryBrandCoreTests(), 51); // R37 S5: delivery-wide brand, vendor memory
  assertRan("brand-suggest-core", __runBrandSuggestCoreTests(), 29); // VB S2: name-based brand suggestions (existing brand/alias, new prefix, vendor fallback); never writes
  assertRan("brand-assign-core", __runBrandAssignCoreTests(), 13); // VB S2: one bulk brand write plan (lots, drafts, enrichment overlay, cards; the selection agrees with itself)
  assertRan("brand-fixer-core", __runBrandFixerCoreTests(), 28); // VB S3: fixer page filters, links and brand choice parsing
  assertRan("vendor-products-core", __runVendorProductsCoreTests(), 18); // VB S4: vendor page Products section (brand groups, filter, paging)
  assertRan("brand-directory-core", __runBrandDirectoryCoreTests(), 16); // VB S5: public directory is brand-first (Rove under Clarity), brand logo then vendor logo
  assertRan("lookup-history-core", __runLookupHistoryCoreTests(), 67); // R37 S6: search history + harvest verdict
  assertRan("inventory-metrics-core", __runInventoryMetricsTests(), 28); // R38 S2: ext cost/retail, sell-through, velocity, days of supply
  assertRan("inventory-table-core", __runInventoryTableCoreTests(), 61); // R38 S2-S4: column registry, presets, page size, pager, export
  assertRan("ach-authorization-core", __runAchAuthorizationCoreTests(), 77); // R41 S15: +2 (R90 catalogued from the Nacha mirror; sourced codes catalogued); R39 S1: FedACH days, prenote/NOC/return/reversal clocks, splits, release, retention, codes; R41 S0: owner-only release (11 dual/solo release checks -> 12 owner checks)
  assertRan("vault-release-notice-core", __runVaultReleaseNoticeCoreTests(), 17); // R39 S3: solo-release notice recipients, masking, escaping, phone reminder
  assertRan("vault-release-core", __runVaultReleaseCoreTests(), 22); // R39 S3: release form -> verdict, picked contact on file 90+ days, in person
  assertRan("vendor-ach-enrollment", __runVendorAchEnrollmentTests(), 59); // R39 S4: needs bank info / opted out card + 0258 CHECK planner; R41 Round 12: follow-up search (10)
  assertRan("employee-ach-card", __runEmployeeAchCardTests(), 29); // R39 S4: employee file card agrees with planPayrollEntries
  assertRan("ach-document-intake", __runAchDocumentIntakeTests(), 122); // R39 S5: OWASP drop-only upload, AcroForm draft, blind re-key
  assertRan("keyed-hash", __runKeyedHashTests(), 9); // R39 S5: HKDF-separated HMAC keys (RFC 5869 / RFC 4231 vectors)
  assertRan("pdf-text-core", __runPdfTextCoreTests(), 28); // R39 S6: deterministic PDF 1.4 writer (xref offsets, WinAnsi)
  assertRan("ach-esign-core", __runAchEsignCoreTests(), 77); // R39 S6: E-SIGN 7001(c) disclosure, OTP rules, record + certificate
  assertRan("vendor-esign-core", __runVendorEsignCoreTests(), 79); // R39 S7: vendor e-sign by link (0262 states, form, record, emails)
  assertRan("vendor-esign-app-core", __runVendorEsignAppCoreTests(), 26); // R39 S7: prefill, bulk plan, cookie, link
  assertRan("no-track-paths", __runNoTrackPathTests(), 8); // R39 S7: no analytics where the URL holds a token
  assertRan("vendor-proof-shrink", __runVendorProofShrinkTests(), 14); // R39 S7: phone photo -> under Vercel's 4.5 MB body cap
  assertRan("ach-return-log-core", __runAchReturnLogCoreTests(), 38); // R41 S15: +1 (R90 notice); R39 S7: returns / NOC log (parse, hold reason, owner email, urgency)
  assertRan("ach-ops-core", __runAchOpsCoreTests(), 97); // R39 S7: account-check files, release/review/legal-hold forms, test-credit monitoring, 0263 errors. R41 S3: +5 (the ledger File ID Modifier, no fixed P/M) R41 S5: +4 (the default and the release check use the Timberland deadline; the "a day ahead" wording is gone) R41 S7: +1 (0275 TIMBERLAND_WAIT mapped)
  assertRan("ach-ops-ui-core", __runAchOpsUiCoreTests(), 17); // R39 S7: Operations page words (site URL, who was told, urgency, monitor, owner/request hint (R41 S0))
  assertRan("ach-authority-core", __runAchAuthorityCoreTests(), 130); // R41 S0 (D-4..D-9): owner acts, admin requests, stop actions, masking, emails; S6: two bank-step kinds
  assertRan("ach-gate-core", __runAchGateCoreTests(), 145); // R41 S0: versions, redirect outcomes, replay match, supersede, payload parse, vendor build outcome; S6: two bank-step specs
  assertRan("timberland-profile-core", __runTimberlandProfileCoreTests(), 44); // R41 S1: every Timberland term readable in its own quote; 14 drift mutants; S12: Q1-Q26 answered record (Email 3)
  assertRan("ach-bank-watch-core", __runAchBankWatchCoreTests(), 54); // R41 S16: daily Plaid bank watch (unexplained money out, possible returns, fee/notice gaps, feed health)
  assertRan("ach-notice-mail-core", __runAchNoticeMailCoreTests(), 63); // R41 S17: Fed ACH notice-email watch (OFF by default; sender, DMARC, link hosts; never reads the notice). S20: Brenda's sample sender built in
  assertRan("ach-policies-core", __runAchPoliciesCoreTests(), 69); // R41 S18: written ACH policies (8, each Why quoted word for word), quarterly access review, yearly key checks, owner-only dated records
  assertRan("ach-bank-setup-core", __runAchBankSetupCoreTests(), 47); // R41 S19: bank-side checklist for the meeting with Timberland (nothing assumed: unanswered items are questions) and the sourced ACH glossary. S20: dual declined by the owner, Brenda's return-email facts
  assertRan("ach-test-day-core", __runAchTestDayCoreTests(), 45); // R41 S21: Test day runbook (steps from live state, never done without the record; Nov 3 -> eff Nov 5 -> live Nov 16; what Brenda sees; no digit runs)
  assertRan("timberland-originator-core", __runTimberlandOriginatorCoreTests(), 68); // R41 S2: every file is checked against Timberland's originator + its own built shape
  assertRan("timberland-preview-core", __runTimberlandPreviewCoreTests(), 19); // R41 S2: the card previews the builder's own 1 and 5 records + the three names
  assertRan("ach-file-ledger-core", __runAchFileLedgerCoreTests(), 56); // R41 S9: funding errors + 0276 missing named; S3: File ID Modifier A-Z/0-9 (37th refused), header facts, duplicate key, sha re-check, void reason; S6: bank-step errors, 0274 missing named
  assertRan("timberland-bank-steps-core", __runTimberlandBankStepsCoreTests(), 30); // R41 S9: checklist names checker + funding; S6: honest Timberland wording, bank-step buttons in order, yearly dismiss of the grey line
  assertRan("timberland-limits-core", __runTimberlandLimitsCoreTests(), 69); // R41 S4: per-entry/per-file/daily/monthly (both months); S12 D-3: daily by upload day hard blocks, 80% warning, earliest fit, prenotes/voided excluded
  assertRan("timberland-deadline-core", __runTimberlandDeadlineCoreTests(), 74); // R41 S5: 2 usable banking days, 4:00 pm Pacific (DST), 3:30 pm margin, Schedule D prior-day shift, Q9 Fridays usable (S12, D-7), section 3.7 table, reminders
  assertRan("timberland-prenote-core", __runTimberlandPrenoteCoreTests(), 38); // R41 S7: section 6 six usable days from settlement (Q7 upload day D-6; Q9 Fridays usable D-7), section 3.7 backwards plan, first-file gate
  assertRan("timberland-file-checker-core", __runTimberlandFileCheckerCoreTests(), 98); // R41 S9: check a file before upload (Nacha structure, controls, Timberland pins, deadline, ledger fingerprint, limits)
  assertRan("ach-reversal-sheet-core", __runAchReversalSheetCoreTests(testFileForChecker({ entries: [{ amountCents: 123_45 }, { amountCents: 67_00 }, { amountCents: 1_000_00 }], description: "PAYROLL", sec: "PPD", effective: "2026-10-23", created: new Date("2026-10-20T17:00:00Z") })), 15); // R41 S13: reversal call sheet from the stored file, no account numbers
  assertRan("ach-yearly-review-core", __runAchYearlyReviewCoreTests(), 47); // R41 S14: Nacha Phase 2 yearly review: quotes, risk assessment, form checks, year status, SoD report, packet
  assertRan("timberland-funding-core", __runTimberlandFundingCoreTests(), 65); // R41 S9: funding helper (file + $50 fee + own buffer, 9:00 am settlement, 8 am reminder)
  assertRan("timberland-golive-core", __runTimberlandGoLiveCoreTests(), 43); // R41 S9: go-live readiness board (14 gates; never blocks checks)
  assertRan("timberland-obligations-core", __runTimberlandObligationsCoreTests(), 78); // R41 S10: obligation clocks (comms log + NOC), fees, STOP card letter; S13: wrong NOC, OFAC notice, bank report (0287)
  assertRan("ofac-screening-core", __runOfacScreeningCoreTests(), 96); // R41 S11: OFAC list parsing, Jaro-Winkler + Soundex screening, review status (never blocks payment)
  assertRan("ach-payments-report-core", __runAchPaymentsReportCoreTests(), 70); // R41 round 9: ACH Payments report (file-total, per-payment, per-run bank matching; stages; deadlines; aging; funding)
  assertRan("site-domain-core", __runSiteDomainCoreTests(), 20); // R40: www canonical, apex->www, legacy WordPress redirects
  assertRan("ach-calendar-core", __runAchCalendarCoreTests(), 36); // R41 S15: R90 coded (no reminder), reminders checked on the 2027 character rule; R41 S8: +3 (yearly Timberland tasks); R40: ACH calendar, rule watch, reminders
  assertRan("ach-guide-core", __runAchGuideCoreTests(), 31); // R40: ACH guide journeys, blockers, explainer; R41 S6: Timberland setup journey
  assertRan("banner-design-core", __runBannerDesignCoreTests(), 180); // R41 S1 + R42 Q4 phone picture: banner design model, contrast, moves; R47 ensureBoundBoxes (eyebrow fix)
  assertRan("home-slide-advanced-core", __runHomeSlideAdvancedCoreTests(), 30); // R47: home carousel advanced options; R54 repeat/fallback
  assertRan("banner-schedule-core", __runBannerScheduleCoreTests(), 23); // R54: schedule v2 (weekly repeat, window, fallback, calendar)
  assertRan("image-optimize-core", __runImageOptimizeCoreTests(), 19); // R54: upload-time WebP master plan
  assertRan("click-events-core", __runClickEventsTests(), 57); // R47-S2: banner/button click analytics
  assertRan("banner-elements-core", __runBannerElementsTests(), 56); // R55-S2/S3: shapes, layers, icons
  assertRan("color-input-core", __runColorInputTests(), 16); // R56-S1 any-colour input + recent colours
  assertRan("custom-font-core", __runCustomFontTests(), 19); // R56-S2 owner-uploaded fonts (licence box, byte sniff, same-origin @font-face)
  assertRan("banner-arrange-core", __runBannerArrangeTests(), 38); // R56-S3 multi-select, align/distribute, duplicate, copy/paste, rotate, snap
  assertRan("button-fx-core", __runButtonFxTests(), 32); // R56-S4 button icon/gradient/shadow/hover/attention/corner + badge stickers
  assertRan("studio-zoom-core", __runStudioZoomTests(), 29); // D263 S12 rulers; S10 print workspace zoom: fit, actual size, cursor anchor, zoom to selection
  assertRan("banner-guides-core", __runBannerGuidesTests(), 18); // R57-S1 smart guides: snap to other items, equal spacing, px gap readouts
  assertRan("banner-motion-core", __runBannerMotionTests(), 32); // R57-S2 micro-interactions: motion, morph, orbit spark, border beam, hover
  assertRan("banner-atmos-core", __runBannerAtmosTests(), 32); // R58-S1 + R60-S1 pro clouds; smoke / fog / haze / bong hit layers + reveal
  assertRan("banner-curve-core", __runBannerCurveTests(), 8); // R58-S2 curved text geometry
  assertRan("banner-live-core", __runBannerLiveTests(), 16); // R58-S3 countdown + auto deal badges
  assertRan("banner-image-core", __runBannerImageTests(), 16); // R59-S1 pro picture tools
  assertRan("banner-enter-core", __runBannerEnterTests(), 24); // R59-S2/S3 entrances + intro curtain
  assertRan("web-vitals-core", __runWebVitalsTests(), 19); // R59-S4 real page-speed numbers
  assertRan("banner-compare-core", __runBannerCompareTests(), 22); // R55-S1: banner comparison
  assertRan("store-hours-core", __runStoreHoursCoreTests(), 40); // R47: Google store listing hours
  assertRan("banner-split-core", __runBannerSplitTests(), 30); // D-HERO-1: phone/computer split, button sizes, groups
  assertRan("design-move-core", __runDesignMoveCoreTests(), 58); // R41 S7: hub preview Move-mode owners + per-owner movers
  assertRan("design-drag-core", __runDesignDragCoreTests(), 16); // R41 S7: preview drag geometry (top-left %, container-query device, nudge)
  assertRan("banner-ai-core", __runBannerAiCoreTests(), 38); // R41 S8: AI placement reply parser + apply (drafts only)
  assertRan("link-target-core", __runLinkTargetCoreTests(), 58); // R41 S1: button link picker targets
  assertRan("edit-target-core", __runEditTargetCoreTests(), 300); // R43: ✎ Edit button router
  assertRan("gif-core", __runGifCoreTests(), 21); // R43: GIF banners + honest upload cap
  assertRan("upload-policy-core", __runUploadPolicyCoreTests(), 119); // R44: big uploads + video banners
  assertRan("carousel-autoplay-core", __runCarouselAutoplayCoreTests(), 60); // R45-S1: APG carousel + Baymard rotation policy
  assertRan("file-signature-core", __runFileSignatureCoreTests(), 61); // R45-S2: magic-byte + SVG active-content check (WHATWG + OWASP); R60 .riv/.lottie/Lottie JSON
  assertRan("banner-anim-core", __runBannerAnimTests(), 37); // R60-S2 Lottie + Rive animation layers
  assertRan("edit-conflict-core", __runEditConflictCoreTests(), 28); // R45-S2: optimistic locking on content_blocks.updated_at
  assertRan("content-schedule-core", __runContentScheduleCoreTests(), 64); // R46-S1: scheduled publish/unpublish (Pacific -> UTC, 5-min grid, due selection)
  assertRan("content-release-core", __runContentReleaseCoreTests(), 30); // R46-S2: releases (bundle of changes that go live together)
  assertRan("seo-override-core", __runSeoOverrideCoreTests(), 32); // R46-S2: SEO Editor values reach public pages + sitemap
  assertRan("menu-facets-core", __runMenuFacetsCoreTests(), 18); // R49 S1: strain-name facet
  assertRan("menu-size-facet-core", __runMenuSizeFacetCoreTests(), 39); // R49 S2: Weights fix + Size facet
  assertRan("menu-mg-facet-core", __runMenuMgFacetCoreTests(), 33); // R49 S3: THC/CBD/CBG/CBN/CBC mg range sliders
  assertRan("priority-nav-core", __runPriorityNavCoreTests(), 14); // R49 S4: Priority+ header nav (Cart can never be pushed off-screen)
  assertRan("product-tags-core", __runProductTagsCoreTests(), 41); // R49 S5/S6: owner tags, automatic New window, Tags facet
  assertRan("vendor-gemini-research-core", __runVendorGeminiResearchTests(), 58); // R49 S7: grounded vendor research (Gemini step 1)
  assertRan("blur-placeholder-core", __runBlurPlaceholderCoreTests(), 25); // R45-S2: tiny blur previews for banner images
  assertRan("type-cards-core", __runTypeCardsTests(), 54); // R41 S3: home Type Cards; R47 advanced card options
  assertRan("loyalty-consent-core", __runLoyaltyConsentTests(), 46); // R41 S5: editable consent wording
  assertRan("cultivera-manifest-group-core", __runCultiveraManifestGroupCoreTests(), 110); // R50 S1: Cultivera deliveries rebuilt (vendor + Pacific day + gap)
  assertRan("cultivera-transfer-match-core", __runCultiveraTransferMatchCoreTests(), 116); // R50 S1b + S10 rule v2 (link alias, alsoOn, link agreement)
  assertRan("migration-stock-core", __runMigrationStockCoreTests(), 31); // R50 S2a: Cultivera migration stock is never a purchase (payables, Sage, bill, receipt)
  assertRan("import-lineage-core", __runImportLineageCoreTests(), 30); // R50 S2b: an import's lots are found by import id (POS-IMPORT + rebuilt manifests)
  assertRan("cultivera-rehome-core", __runCultiveraRehomeCoreTests(), 76); // R50 S2c: rebuild manifests + re-home lots (idempotent, guarded, control totals)
  assertRan("cultivera-rehome-ui-core", __runCultiveraRehomeUiCoreTests(), 13); // R50 S2c: rebuild-manifests screen (stage, totals, text)
  assertRan("cultivera-fetch-core", __runCultiveraFetchCoreTests(), 93); // R50 S9: Fetch It All — list-of-record supplement, date cells, go/no-go
  assertRan("cultivera-fetch-button-core", __runCultiveraFetchButtonCoreTests(), 41); // R50 S9: the button — run view, sha verify, import gate
  assertRan("cultivera-count-core", __runCultiveraCountCoreTests(), 71); // R50 S11: Oct 30 count — workbooks, Cultivera sales roll-forward, plan per barcode (+S11b scanner text)
  assertRan("scanner-setup-core", __runScannerSetupCoreTests(), 62); // R50 S11b: Tera D5100 + DuraScan D760 setup barcodes, guides, test box; R74 S12: + Alacrity MJ-2020R (QR)
  assertRan("card-alias-core", __runCardAliasCoreTests(), 44); // R50 A1: one-click accept of a Cultivera suggestion (permanent decision, re-verified)
  assertRan("barcode-match-core", __runBarcodeMatchCoreTests(), 34); // R50 A7: barcode-first inputs (shape, reads, own-lot exclusion)
  assertRan("cultivera-reconcile-core", __runCultiveraReconcileCoreTests(), 120); // R50 A2: go/no-go — Cultivera units = our lots, by vendor/category
  assertRan("bulk-preview-core", __runBulkPreviewCoreTests(), 28); // R50 A3: dry-run preview copy + COA URL triage
  assertRan("cutover-watch-core", __runCutoverWatchCoreTests(), 41); // R50 A4: cutover failure-alert planner
  assertRan("cutover-weekend-core", __runCutoverWeekendCoreTests(), 42); // R50 A5: the dated, timed cutover weekend on one page
  assertRan("cutover-drift-core", __runCutoverDriftCoreTests(), 48); // R50 A6: daily drift check 11/02-11/08 (on hand vs Cultivera + every recorded change)
  assertRan("image-recommend-core", __runImageRecommendCoreTests(), 47); // R51: onboarding image recommendations (memory > on record > name match, confidence %); D244 R-4: +5 semantic (meaning) evidence; D244 R-7: +7 type evidence
  assertRan("gemini-request-core", __runGeminiRequestCoreTests(), 19); // R51 D1: Gemini Interactions body (system_instruction, url_context, service_tier, seed, response_format); R66: model-aware
  assertRan("gemini-models-core", __runGeminiModelsCoreTests(), 46); // R66: per-model thinking levels, output ceiling, incomplete/503 retry, usage names, 3.7->3.8 routing
  assertRan("garment-preview-core", __runGarmentPreviewTests(), 50); // D266: Garments tab photos, two-tone swatches, multi-colour pick, Printful catalog browser
  assertRan("art-prep-core", __runArtPrepTests(), 35); // D267: Merch artwork from library (logos first) + Prep for Printful (DPI verdict, 300 DPI upscale plan)
  assertRan("print-layers-core", __runPrintLayersTests(), 33); // D271: Print Studio placed images (DPI, enlarge plan, FLUX sizes, prompts)
  assertRan("optimizer-core", __runOptimizerTests(), 30); // D270: Printful Optimizer - recolour preview (threads / custom / remove), flatten, FLUX flat-redraw prompt, one-click Check fixes
  assertRan("garment-catalog-core", __runGarmentCatalogTests(), 373); // R70 S1: Merch Studio blanks, placements, Printful upcharges, colour maths
  assertRan("print-rules-core", __runPrintRulesTests(), 38); // R70 S1: Merch Studio print rules (DPI, text, threads, stitches, obstacles, WAC review)
  assertRan("fulfillment-core", __runFulfillmentTests(), 19); // R70 S1: Merch Studio JIT pipeline + Stripe fee / margin maths (cents)
  assertRan("garment-views-core", __runGarmentViewsTests(MERCH_BLANKS), 421); // R70 S2: garment views + exact print-frame inches for every blank/placement
  assertRan("merch-design-core", __runMerchDesignTests(), 48); // R70 S2: inch design model, text sizing, rotated resize, rule bridging, sanitising
  assertRan("print-export-core", __runPrintExportTests(), 126); // R71 S3: print-file planning, Printful position/options, PNG sRGB+pHYs tagging, STORE zip
  assertRan("saved-garments-core", __runSavedGarmentsTests(), 11); // D278: Garments tab "My garments" save/load (site_settings merch_saved_garments)
  assertRan("listing-package-core", __runListingPackageTests(), 42); // R71 S4: listing package for the separate Greenway Goods site (variants, prices, no position on sync files)
  assertRan("printfile-check-core", __runPrintfileCheckTests(), 17); // D232 M-8 (G-92): studio-default placements vs Printful's print-file sizes
  assertRan("merch-ad-core", __runMerchAdTests(), 51); // R71 S4 + R72 S5: pure redirect ad + per-category cards to greenwaymerch.com (https separate domain only, no price/cart words, hidden by default)
  assertRan("merch-inventory-core", __runMerchInventoryTests(), 46); // R73 S7: Merch Studio publish -> catalog (site_settings), live feed, Printful stock, sales by variant, CSV
  assertRan("merch-reports-core", __runMerchReportsTests(), 20); // R73 S8: Reports > Merch sales, WA tax by month/place, Vercel traffic parse
  assertRan("merch-site catalog-core", __runMerchCatalogTests(), 30); // R72 S5: greenwaymerch.com listing packages -> products, server cart pricing, Stripe metadata cart
  assertRan("merch-site checkout-core", __runMerchCheckoutTests(), 22); // R72 S5: Stripe Checkout form (tax codes, US shipping, owner-set shipping price only)
  assertRan("merch-site orders-core", __runMerchOrdersTests(), 31); // R72 S6: Stripe signature, paid session -> Printful draft, Printful webhooks, admin rows
  assertRan("merch-site region-core", __runMerchRegionTests(), 12); // R73 S2: Washington-only (WA ZIPs, authorize -> capture WA / cancel others for free)
  assertRan("merch-site site-content-core", __runMerchSiteContentTests(), 15); // R73 S3: greenwaymerch.com editable header/footer, banners, cards, email wording (published content_blocks)
  assertRan("merch-site seo-core", __runMerchSeoTests(), 19); // R73 S4: greenwaymerch.com JSON-LD (ProductGroup/Offer, OnlineStore, breadcrumbs) + Google Merchant feed, WA-only shipping
  assertRan("page-helpers-core", __runPageHelpersTests(), 18); // R73 S5: Helpers page registry (guides moved off the top of the editors/studios)
  assertRan("brand-sizes-core", __runBrandSizesTests(), 25); // R73 S6: Brand hub custom sizes + PNG export maths
  assertRan("merch-orders-core", __runMerchOrdersPanelTests(), 49); // D277: rejected orders stay listed. R73 S1: Printful orders as the 3rd (last) panel on /admin/orders - status map, money, view parity
  assertRan("refund-journal-core", __runRefundJournalCoreTests(), 20); // Fix Phase 2.8 (G-48): the daily refund draft - DR 50910 + 32000 + 32100, CR 10110 / 10100
  assertRan("cashier-report-core", __runCashierReportCoreTests(), 31); // Fix Phase 2.1b (G-05): per-cashier shift report - sales, discounts split, no-sales, adjustments, refunds to the cashier who rang the sale
  assertRan("refund-cogs-core", __runRefundCogsCoreTests(), 30); // Fix Phase 2.8b: cost of returned units back to inventory
  assertRan("tips-core", __runTipsCoreTests(), 30); // Fix Phase 2.1c: tip tracker - per-employee stats, not recorded vs $0, corrections
  assertRan("intake-count-core", __runIntakeCountCoreTests(), 36); // Fix Phase 3.1 (G-16): dock count "18 of 20" - overage refused, 0 = refuse, reason, partial
  assertRan("inbound-reconcile-core", __runInboundReconcileCoreTests(), 131); // D230 +5 reopen; // Fix Phase 3.2a (G-17 / F-04-4): mailbox check - match by key / Message-ID / fingerprint, temporary vs permanent, backoff, alerts once, heartbeat
  assertRan("pdf-growflow-invoice-core", __runGrowFlowInvoiceTests(), 11); // Fix Phase 3.3 (F-04-22): GrowFlow invoice -> unit prices by lot (split ids rejoined, qty x unit = total checked)
  assertRan("nc-pos-catalog-core", { passed: __runNcPosCatalogTests(), failed: 0 }, 40); // Phase 4 (G-29/G-30/G-32): Other Inventory on the register - nc- keys, menu cards, barcode merge (cannabis wins), COGS by line, moving-average cost, direction by reason, price/cost edit rules, sales summary, website in-store cards
  assertRan("nc-report-facts-core", { passed: __runNcReportFactsTests(), failed: 0 }, 10); // Other Inventory + keypad lines classified non-cannabis in every report (shared menu-facts loader)
  assertRan("invoice-total-check-core", __runInvoiceTotalCheckTests(), 14); // GW-095: the invoice total typed at Finalize
  assertRan("invoice-adjustments-core", __runInvoiceAdjustmentsTests(), 25); // Fix Phase 3.4 (F-04-24): credits / discounts / negative lines read off the invoice; manual credits validated; invoice amount = lines + credits
  assertRan("manifest-sibling-core", __runManifestSiblingTests(), 36); // Fix Phase 3.3 (F-04-23): same delivery under another number (same vendor + invoice/lots) -> duplicate, dismissable; label-like vendor names refused
  assertRan("audit-count-flow-core", { passed: __runAuditCountFlowTests(), failed: 0 }, 29); // Fix Phase 4.1-4.3 (G-33/G-34/G-36): one counter, +1 per scan, ask on re-scan, third count, I'm done, owner stage buttons, movement note; 4.4a (G-39): Pacific default name + hub date
  assertRan("daily-checklist-core", { passed: __runDailyChecklistCoreTests(), failed: 0 }, 32); // Fix Phase 4.4b (G-38, D51, D57): sheet per day / week / month / year, staff initial daily lists, manager weekly + sign-off, owner edits, SOP links, live counts line
  assertRan("count-generators-core", { passed: __runCountGeneratorsCoreTests(), failed: 0 }, 30); // Fix Phase 4.4c (G-40, D58): vendor of the day rotation in whole-product chunks, high value, exceptions, expiring, why each lot, one open count per lot
  assertRan("full-count-core", { passed: __runFullCountCoreTests(), failed: 0 }, 30); // Fix Phase 4.4d (G-41, D58): year-end full count split into vendor sections (products never split), one per year, roll-up stage, combined money, December reminder
  assertRan("offboarding-core", __runOffboardingCoreTests(), 49); // Fix Phase 5 (G-53/G-54): sign-in link rules (one per employee, rank, owner-only owner links, confirm), shifts after the last day, checklist boxes the app did, offboarding message
  assertRan("shift-end-core", __runShiftEndCoreTests(), 47); // Fix Phase 6 (G-61..G-66, D81-D90): clock-out blocked while you own an open drawer, float warns, tip pool split evenly (floor, leftover stays), assembled night deposit, seal warns on unreconciled drawers, EOD awaiting reconcile
  assertRan("clock-core", __runClockCoreTests(), 16); // Owner D124: register clock in/out answered by the server directly (refusals shown, never hidden in the queue)
  assertRan("meal-answer-core", __runMealAnswerCoreTests(), 18); // GW-105: did you get your 30-minute meal?
  assertRan("break-clock-core", __runBreakClockCoreTests(), 45); // Owner D211: clock out for lunch / other without closing the drawer; WAC 296-126-092 meal flags
  assertRan("return-policy-core", __runReturnPolicyCoreTests(), 27); // Fix Phase 6F (G-67/G-68, owner message 9): anyone may return by default, loyalty-only toggle, 1-60 day window (default 7), non-returnable product types, policy text on screen + receipt
  assertRan("no-receipt-return-core", __runNoReceiptReturnCoreTests(), 20); // D205: loyalty members may return without a receipt (toggle), member must own the sale, window applies, product scan must match the line
  assertRan("db-contract-core", __runDbContractCoreTests(), 30); // G-71a (owner message 12): daily DB health check: contract parse, unreachable = FAIL (run 0330), missing = WARN, call errors explained, one alert per Pacific day, escaped email
  assertRan("platform-changes", __runPlatformChangesTests(), 30); // G-71b (owner message 12): platform changes register valid, deadline warnings 30/7/1/overdue once each, monthly review once per month, stale register flagged, escaped email
  assertRan("money-smoke-core", __runMoneySmokeCoreTests(), 30); // G-71c (owner message 12): daily sale/return/till test: parse (ok must match 13 steps), failure explained per step and SQLSTATE (42501 -> 0330), not installed = warn, worse status wins, one daily report
  assertRan("platform-errors-core", __runPlatformErrorsCoreTests(), 40); // G-71d (owner message 12): error alerting: 42501 alerts on the first, missing at 3, crashes at 5 in 10 min; redirect/notFound ignored; messages scrubbed (tokens, emails, numbers); routes without query strings; per-instance throttle; one alert per kind per hour; 24h digest merged into the daily report
  assertRan("disposition-core", __runDispositionCoreTests(), 50); // R-RET-2 (owner message 13): every unit of a sale line refundable one return at a time (owner's OG Kush $18.70 x2 case), never more than was paid, plain-English return messages with dollar amounts
  assertRan("version-pins-core", __runVersionPinsTests(), 50); // G-71e (owner message 14, item 5): exact versions only, package.json = lockfile, engines.node 24.x on a Vercel major, CI reads Node from package.json, actions pinned to SHAs, no Dependabot config (G-74)
  assertRan("upgrade-plan-core", __runUpgradePlanTests(), 50); // G-74 (owner message 16, D115/D116): upgrades found by scripts/platform/upgrade-plan.ts (patch/minor together after 7 days, majors alone, @types/node held to the Node major, lockstep groups) and opened as Greenway Dev PRs
  assertRan("disposition-messages-core", __runDispositionMessagesTests(), 46); // Fix Phase 7.1 (G-46, G-49, G-50, G-45; D66/D67): readable Returns & Destruction errors, the hold at the legal minimum (0, "Schedule"), both CCRS files named, the Sale correction download only while the weekly batch cannot send it
  assertRan("customer-import-core", __runCustomerImportCoreTests(), 75); // G-73 (owner message 15): drag-and-drop Cultivera customer import: .xlsx/.csv read in the browser, repeats merged, fragment phones/bad emails/placeholder birthdays blanked and counted, Customer ID first and phone/email only for unclaimed customers, updates never blank stored values, spend to imported_spend only
  assertRan("cultivera-loyalty-core", __runCultiveraLoyaltyCoreTests(), 26); // CVL (owner interrupt 2026-11-01): crawled Cultivera loyalty -> apply rows matched by Customer ID; balance always from the record (never derived), opening credit = nearest whole point, earned = orders + initial, history mismatches shown, batches of 500, cents at the boundary
  assertRan("cultivera-benchmark-core", __runCultiveraBenchmarkCoreTests(), 40); // CVB-4 (owner request 2026-11-01): Cultivera daily dollars -> cents per Pacific day (conflicting days kept out), manifest -> archive register list (refused whole, never partial), metric compare (missing side is never zero; a partial period cannot win), payback ledger from $40,000 - $5,500 = $34,500, outperformance credited only as the positive measured diff of a closed complete period
  assertRan("cultivera-archive-core", __runCultiveraArchiveCoreTests(), 28); // CVB-5 (owner request 2026-11-01, "retain Cultivera historical data safely ... owner only access"): harvest state -> plain line + stage progress, upload plan (a bucket object of a different size stops the archive, never overwritten), the three 0337 mime types, dataset roll-up, daily_sales parts, JSONL bad lines counted
  assertRan("cultivera-benchmark-report-core", __runCultiveraBenchmarkReportCoreTests(), 43); // CVB-6 (owner request 2026-11-01, "a new tab added to reports called Cultivera Benchmark"): Cultivera's own formulas measured on the compared days, our pre-tax days from completed orders (cost only from each sale's own cost entry, else unknown), derived metrics only where Cultivera's rows prove the same formula, saving key, no day credited twice
  assertRan("cockpit-extras-core", __runCockpitExtrasTests(), 25); // CVB-11 (owner 2026-11-03: "excise tax, sales tax, and after tax sales figures ... the sales by hour section is broke ... a Leafly dedicated tile"): today's taxes from the Reports -> Tax engine (unreadable = null, never $0), hours 8 AM to midnight widened to any sale with visible scaling, Leafly tile from the Leafly page's own verdict
  assertRan("cultivera-history-core", __runCultiveraHistoryTests(), 24); // CVB-8 (owner 2026-11-02: "backfill our reports with Cultivera history ... clearly mark Cultivera data"): archived orders -> Pacific days, completed only, each Id once, cents exact, every day cross-checked against Cultivera's daily report (match / returns / mismatch / no_daily), never the books
  assertRan("cultivera-weekday-core", __runCultiveraWeekdayTests(), 12); // D260 (owner 2026-11-20: "what an average Thursday looked like on Cultivera, compared with ... ours"): Cultivera sales lines and our orders folded the same way per Pacific day and category group, averaged per weekday
  assertRan("forecast-source-core", __runForecastSourceTests(), 18); // CVB-9 (owner 2026-11-02: "I want the Cultivera data to be clearly marked somehow so I know which systems data we are using as a forecast"): Greenway / blend / Cultivera, Cultivera only before the cut-over and never on a Greenway day, owner-only choices, every day tagged, missing cut-over / history / read error said and never silent
  assertRan("last-year-core", __runLastYearTests(), 17); // CVB-10 (owner 2026-11-02: "clearly marked somehow so I know which systems data we are using as a forecast or comparison"): same calendar days a year earlier, split at the cut-over and never blended silently, Cultivera part owner only, no change claimed when a part is hidden or unreadable
  assertRan("customer-search-core", __runCustomerSearchCoreTests(), 65); // G-75 (owner message 17): one shared customer search for the register and back office: partial first/last name in either order, phone digits, email, Customer ID; ranked best match first; typo search only when nothing matches; register hit shows phone last 4, last purchase, total spent (Greenway + old POS)
  assertRan("register-coverage-core", __runRegisterCoverageCoreTests(), 45); // register-sell-all-back-office-stock + register-sell-hidden-and-held-stock (owner: "its in the inventory list, it needs to scan on the registers, no exceptions"): EVERY hidden card (importer, person, needs-category) with live active lots, a cannabis category and a real price is rung up at the register (still off the website); only non-cannabis and unpriced cards stay off; per-size units left come from live lots
  assertRan("scan-exact-size-core", __runScanExactSizeCoreTests(), 32); // register-scan-exact-size (owner: "if I scan something, and it knows what it is I just scanned, that product alone needs to be added to the cart with out needing to select a variant size"): a package barcode adds ITS OWN size from the lot's 0294 size link, receiving variant or package weight; a proven size off the register is refused; no evidence keeps the pick (never guessed)
  assertRan("register-fix-later-core", __runRegisterFixLaterCoreTests(), 60); // register-sell-everything-fix-later (owner: "Everything must sell. No exceptions. We will fix it all later."): Quarantine lots sell (except a scheduled destruction), a stocked lot with no menu product sells from the lot itself (name, size, category with Concentrate fallback, 2x cost price), Fix & sell builds the line from a scanned package code, only recall / failed lab / destruction / destroyed / sample / expired edible stop a sale
  assertRan("register-loyalty-signup-core", __runRegisterLoyaltySignupCoreTests(), 120); // register-loyalty-signup (owner: "I need a way to sign up new loyalty customers from the iPad register."): 21+ from the sale's verified ID, phone or email required, optional TCPA consent needs a typed signature + the published wording hash, duplicate check (phone / email / name + birthday) before any write, shared signup -> customer mapping, idempotent request id, audit carries no PII, register <-> route reply parsing
  assertRan("customer-table-core", __runCustomerTableCoreTests(), 150); // customers-table-enterprise (owner: "I want the contact column to be phone and email separated. I want this table to be very useful and powerful."): column registry (phone + email separate, every header sort exists in CUSTOMER_SORTS), URL grammar round-trip + garbage fallback, filter ops, phone / age / birthday / recognition-card status, source labels, export row (cents, Pacific days) + PII-free audit, manager-only download, shared figures rule
  assertRan("register-promo-day-core", __runRegisterPromoDayTests(), 30); // D133 (owner 2026-11-02: "enhance and harden the ipad registers and the promotions logic to protect against this in the future"): the register picks deals for the SALE's Pacific day from the full schedule, an old bundle from a past day applies NO deals (+ banner), auto menu refresh every 10 min and at the day change, sync audits wrong-day / not-running promo lines (never blocks)
  assertRan("daily-deal-setup-core", __runDailyDealSetupTests(), 40); // D134 ("a button that I can push that will set it up automatically for me. except for thursday"): plans create/fix for Mon-Tue-Wed-Fri-Sat-Sun from DAILY_DEAL_SEEDS, keeps owner wording + carve-outs, drops self-cancelling exclusions, never touches Thursday, second run is a no-op
  assertRan("promotion-copy-core", __runPromotionCopyTests(), 44); // D135 ("warned if the text we use is misleading or unlawful or inappropriate, etc. not block, just warn and suggest"): free/giveaway (RCW 69.50.357), minors / health / over-consumption / alcohol / guarantees (WAC 314-55-155), vendor-funded (WAC 314-55-018), "unlimited", plus copy-vs-mechanics (percent, bundle, $ tier, day, product type, storewide, brand not targeted)
  assertRan("promotion-copy-form-core", __runPromotionCopyFormTests(), 11); // D135: live check reads the form exactly like buildConfig saves it
  assertRan("promotion-guide-core", __runPromotionGuideTests(), 18); // D136 ("make building promotions a bit easier ... clear explanations for what each section does"): which-sections table per deal type + field hover help, checked against what the engine reads
  assertRan("loyalty-reward-core", __runLoyaltyRewardTests(), 55); // D137/D138 ("one redemption per sale, and works exactly as you described in the proposed fix. no dollar cap on the 25% off ... the $0.10-per-point should be retired"): 150 pts = 10% off, 300 pts = 25% off, pre-tax, exactly 150/300 deducted, best-of deal-or-reward per item, legal floors, old codes refused, no dollars in any wording
  assertRan("register-fingerprint-core", __runRegisterFingerprintTests(), 20); // D143 ("add to the lock screen of the app something bold that says I am running the newest version and all is good"): source fingerprint shared by the iPad build and the server, green/red/grey verdict
  assertRan("ipad-setup-core", __runIpadSetupTests(), 30); // D145–D148 ("make the iPad behavior set in stone and something only I can undo"): checklist, owner lockdown policy, Guided Access gate, device health verdict
  assertRan("offline-unlock-core", __runOfflineUnlockCoreTests(), 93); // D161 ("allows my employees to unlock the ipad registers in offline mode"): per-device key, PBKDF2+HMAC verifiers, roster purge, throttle/wipe, clock-rollback + staleness gates, 4xx never falls back, offline_auth re-judged at sync
  assertRan("offline-till-core", __runOfflineTillCoreTests(), 34); // D241: +5 swap with approval off (approvalOff). D170 O1 ("finish all remaining offline mode tasks"): drawer count-in / drop / swap / pop / close offline — same till-core rules on the iPad and at sync, PINs re-judged by id, swap approver must still be a manager
  assertRan("lot-details-cache-core", __runLotDetailsCacheCoreTests(), 18); // D170 O11 ("fully operational while internet is down"): lot details saved on the iPad, bounded, never erased by a hiccup, labelled with their age offline
  assertRan("deferred-outbox-core", __runDeferredOutboxCoreTests(), 26); // D170 O7/O8: stock flags and emailed receipts made offline wait in a bounded outbox and are sent when the internet returns; refusals stay visible
  assertRan("fix-index-core", __runFixIndexCoreTests(), 22); // D170 O9: the Fix & sell lot index lets the register fix and sell an unknown package offline with the same decideFixAndSell the route runs
  assertRan("pickup-offline-core", __runPickupOfflineCoreTests(), 22); // D170 O14: the pickup book keeps the waiting online orders on the iPad so they can be handed over offline; the sync closes each only if still active
  assertRan("day-tally-core", __runDayTallyCoreTests(), 17); // D170 O6: a provisional offline X from this iPad's own day tally, through the server's own summarizeDayEvents
  assertRan("offline-reversal-core", __runOfflineReversalCoreTests(), 29); // D170 O2/O3: voids and returns of this iPad's own sales while offline, re-judged at sync as of when the cash moved
  assertRan("outage-resilience-core", __runOutageResilienceCoreTests(), 16); // D170 O12: menu age and offline-window warnings on a long outage
  assertRan("member-book-core", __runMemberBookCoreTests(), 31); // D170 O15 + O15b offline rewards ("add customer loyalty to the iPad ... all features unlocked"): the encrypted member book answers lookup, scan attach and history offline with the server's own search and match rules, always saying how old it is
  assertRan("drawer-close-slip-core", __runDrawerCloseSlipTests(), 30); // D151–D155 ("print a short receipt with the employee name and register number ... see the table with the numbers in it again. Read only."): close slip with no amounts, read-only second-count table
  assertRan("label-stock-core", __runLabelStockTests(), 150); // D177 ("select from the various size labels, not just rollo but any vendors sizes"): D288 Brother QL-1110NWBC DK catalogue (continuous any-length + die-cut, unprintable edges), verified vendor stock catalogue, 4.09in fit check, dot-snapped geometry
  assertRan("ean-upc-core", __runEanUpcTests(), 50); // D177 S2: UPC-A / EAN-13 / EAN-8 re-prints of a torn manufacturer barcode, GS1 check digit reused from merch-intel-core
  assertRan("label-barcode-core", __runLabelBarcodeTests(), 38); // D177 S2 ("switch between 1D and 2D barcodes (qr codes)"): Code 128 / QR / UPC sized in whole printer dots with cited minimums and quiet zones
  assertRan("label-layout-core", __runLabelLayoutTests(), 105); // D289: QR size control (qrSize, qr_min). // D196: whole product name beside a QR on a 2x1, no "…", no split words. // D177 S3 ("the info I want on the label"): field picker + register-aware code sources + auto-fit layout that never drops the barcode and never prints potency
  assertRan("brother-raster-core", __runBrotherRasterTests(), 110); // D289: Brother QL raster jobs (size, cut, quality inside the job).
  assertRan("qr-art-core", __runQrArtTests(), 190); // D290: QR art engine (styles, logo, scan-safe eyes).
  assertRan("qr-label-core", __runQrLabelTests(), 45); // D290: QR label designer (elements, rotation, batch).
  assertRan("label-studio-core", __runLabelStudioTests(), 52); // D177 S4+S5 ("far more professional label builder experience … easy to use"): remembered settings never reopen on a stock the printer can't feed, batch print plan with copy ceilings + refusals, one-label-per-page print CSS at the exact stock size
  assertRan("label-saved-core", __runLabelSavedTests(), 36); // D177 S6 ("enterprise grade"): shared saved label designs validated server-side (known printer, feedable stock, sanitized template) + append-only print log rows re-clamped and cross-checked
  assertRan("exception-retry-core", __runExceptionRetryTests(), 35); // D178 S1 ("if product left the shop and money was given to me in exchange, there can be no manual exceptions"): uniform line keys, plain-English exception classes, receipt-is-truth rate drift, retry permissions, replay dated when the money moved
  assertRan("save-outcome-core", __runSaveOutcomeTests(), 28); // D179 S2 ("ends with a big green check: 'Saved. You're done.'"): the landing card only claims what the redirect URL proves; errors are red with the server's words; silence otherwise
  assertRan("count-integrity-core", __runCountIntegrityTests(), 35); // D180 S3 ("beating the fraud triangle"): the closer's blind count is never overwritten and stays hidden until the second count; fast / copied / closer-login second counts are flagged loud
  assertRan("guided-cash-core", __runGuidedCashTests(), 42); // D181 S4: floats 167.50/300.00, drop when undropped cash passes $2,000, morning duties in order, a bag every day, only Michael seals
  assertRan("night-watch-core", __runNightWatchTests(), 36); // D182 S5: morning report from the night watch, red crew items first, a read error is never all clear; email and text built but OFF by default
  assertRan("ccrs-completeness-core", __runCcrsCompletenessTests(), 50); // D183 S6: every sale line filed or held with the same money, lot shortfalls diagnosed with one safe record-only fix
  assertRan("taxes-owed-core", __runTaxesOwedTests(), 20); // D183 S6: excise (LIQ-1295 by the 20th) and sales tax (DOR by the 25th rolled) per month, money check
  assertRan("catch-up-core", __runCatchUpTests(), 30); // D-BACKLOG-1: every missed past compliance period, drawer history any age, old deposits, past checklist sheets
  assertRan("hours-nav-core", __runHoursNavTests(), 25); // D-LIST-2 S2: Adjust Hours calendar grid + problem-punch finder (same flags as time cards)
  assertRan("period-picker-core", __runPeriodPickerTests(), 20); // D-LIST-2 S3: readable pay-period picker + window around today
  assertRan("online-order-signup-core", __runOnlineOrderSignupTests(), 25); // D-LIST-2 S4: online-order customers -> pending loyalty sign-ups, deduped
  assertRan("shop-duties-core", __runShopDutiesTests(), 55); // D-LIST-2 S5: My day shop duties, cadences, supplies, reminder texts
  assertRan("partner-core", __runPartnerTests(), 47); // D184 S7: Greenway Partner Level 2 by default; the AI never writes; fixes are deterministic proposals bound to approved audited tools; money, counts and CCRS wait for the owner
  assertRan("role-checklist-core", __runRoleChecklistTests(), 60); // D185 S8: My Day role checklists: opening / during / closing / Michael; the step you are on; loud when urgent; validated only when every staff step is done and none unknown
  assertRan("menu-retention-core", __runMenuRetentionTests(), 22); // PERF round P1/P2 (0344): old menu copies cleared after each publish; prune answer read, never guessed; latest_menu_facts walks only when the function is missing, else reports
  assertRan("cockpit-cache-core", __runCockpitCacheTests(), 24); // PERF P3: cockpit display cache: plain-JSON gate, failed reads never stored, short stated TTLs, keys never hold a clock reading
  assertRan("slow-read-core", __runSlowReadTests(), 13); // PERF P5: one greppable [slow-read] log line per read past its budget (cockpit cache misses)
  assertRan("public-snapshot-core", __runPublicSnapshotTests(), 24); // DB HEALTH A: public renders read one shared snapshot per minute (content, photos, overrides, DOH); never drafts, never money
  assertRan("db-vitals-core", __runDbVitalsTests(), 38); // DB HEALTH B (D193): database vital signs every 10 minutes, restart detection, plain-English findings, self-heal of stuck app sessions only
  assertRan("label-print-core", __runLabelPrintTests(), 69); // D196 ("the label maker is still not working right"): Auto sends every label straight at the exact label size (the turned page ran across two labels), D288 Brother driver setup + cut steps for Mac/Windows (Rollo removed), two-labels symptom first. D191 ("it prints two labels, the first blank, the second nearly prints off the bottom … better use of the available space"): wide labels sent as a portrait page with the artwork turned (Chromium 372435414), margin 0 !important over the admin 8mm print rule, no trailing page break, per-device per-size orientation/nudge/scale calibration with every corner proven on-page, test label, OS-specific dialog steps, symptom table
  assertRan("atm-drop-core", __runAtmDropCoreTests(), 57); // D198 S1 ("the ipad should only accept whole 20 dollar amounts. i want the number of 20s taken from the till to be entered"): $20 count only, amount derived, safe vs ATM split (deposit/EOD safe only; drawer + 2k banner all), pre-0346 note tag, witness policy
  assertRan("drop-bills-core", __runDropBillsTests(), 25); // D217 ("Should we require they enter the quantities of the bills taken?"): a safe drop is a count of bills, the amount is added up, the SR2 $2,080-vs-$1,540 case refused, note tag before 0349
  assertRan("atm-drop-match-core", __runAtmDropMatchCoreTests(), 56); // D198 S4 ("i definitely want the plaid atm bank account connection to be reconciled against the atm drops from the tills"): exact $20 drop↔load matching, Plaid deposit cross-check, fraud-triangle signals
  assertRan("return-scan-core", __runReturnScanCoreTests(), 34); // D198d ("i can not scan a receipt qr code to find the transaction, nor can i enter the receipt overlay to look for the receipt by hand"): receipt QR / number / fun-name parsing, exact-name match, home + return-screen scan classifier
  assertRan("deposit-bag-atm-pull-core", __runDepositBagAtmPullTests(), 60); // D198e ("exclude 20s from the daily deposit for use in the atm"): pull parse (count / cap / witness / reason / never empties the bag), ATM need from the live reading, flags, pattern, ATM match feed
  assertRan("atm-daily-fill-core", __runAtmDailyFillTests(), 43); // D198i ("set a daily fill amount so it always starts the day off with the same amount" / "loud on the deposit bag page that the atm needs x amount"): whole-$20 parse (never rounds), top-off math, pending loads since the reading, stale reading
  assertRan("coa-gmail-deep-core", __runCoaGmailDeepCoreTests(), 57); // D203 ("really deep dive and dig deep to find these last four ... tune the email fetcher to find them"): deep questions (manifest/LCB id/barcode forms, license, brands, rep senders, Spam+Trash), re-read plan (zip/txt/octet, every public link, pasted JSON), memory, notes
  assertRan("lot-coa-manual-core", __runLotCoaManualCoreTests(), 18); // D207d ("help me unlock ... the one off lots that need coas"): paste a COA link (Drive/Dropbox/lab) or upload the PDF on the lot page; pick the certificate for the lot, never guess between several
  assertRan("fix-later-view-core", __runFixLaterViewCoreTests(), 8); // D207e ("a table with like 40 or 70 lots that say they don't have a coa, but their manifests ... are not one of the three"): the table says it lists every reason, shows the delivery, filters by reason
  assertRan("coa-trust-all-core", __runCoaTrustAllCoreTests(), 38);
  assertRan("cockpit-analytics-core", __runCockpitAnalyticsTests(), 79); // D210 ("have it show more based on the selection of the top comparisons" / "overlaying labor hours or transactions over the hourly sales" / "who on shift currently is selling more"): basis-following hourly baseline + pace projection, labor by hour + SPLH, category/type mix vs basis, 28-day trend, on-shift board (no same-day dollars), weekday x hour heatmap
  assertRan("atm-forecast-core", __runAtmForecastTests(), 34); // D210f ("how much the atm goes through on average, a forecaster for when it will be empty"): settled-day throughput, weekday profile p25/p75, depletion walk with a planning range, share of the day still to trade
  assertRan("same-email-guard-core", __runSameEmailGuardTests(), 9); // D215 ("It's a duplicate, please remove it. Then build 1-3"): the same email (same Message-ID) already staged by another path is never staged twice
  assertRan("duplicate-delivery-guard-core", __runDuplicateDeliveryGuardTests(), 8); // D215: a suspected duplicate delivery's lots are never made Active / finalized without the owner's "NOT a duplicate" tick
  assertRan("ai-cost-core", __runAiCostCoreTests(), 27); // AI-$ ("include dollars spent for all the credits I've used"): per-row pricing, Pacific months, never guess an unknown model
  assertRan("media-describe-core", __runMediaDescribeTests(), 42); // D221 M4 ("the closer look"): gpt-6-luna detail high describe + SEO; AI never overwrites a human value, doubtful -> needs_review, budget stop before the crossing call, lease verdict
  assertRan("media-review-core", __runMediaReviewTests(), 22); // D221 M3: the review queue decisions (accept / product photo / logo / reject); reject un-publishes only AUTO-published pictures, never deletes; reviewer stamped
  assertRan("library-v2-core", __runLibraryV2CoreTests(), 60); // D221 M7: library facets, AI/human badges, bulk steps (never overwrite human values, attach stays human), health tiles, collections, search log
  assertRan("image-seo-core", __runImageSeoCoreTests(), 15); // D221 M8: seo_alt alt text, ImageObject JSON-LD, image sitemap
  assertRan("menu-card-fallback-core", __runMenuCardFallbackTests(), 70); // D225: many pictures per category, variety per card, rotation rules (WCAG 2.2.2 pause, reduced motion). D224: one owner-chosen fallback picture per website category; own photo wins, owner fallback beats generic substitutes, always badged as representative
  assertRan("studio-widths-core", __runStudioWidthsCoreTests(), 22); // D234 C-2 (SOP-11b G-97/G-98): real banner widths, interpPx at any width, Check on the real page
  assertRan("studio-drift-core", __runStudioDriftCoreTests(), 19); // D234 C-4 (SOP-11b G-99): studio vs site drift guard, overlap/out-of-frame at every width
  assertRan("picture-shape-core", __runPictureShapeCoreTests(), 28); // D234 C-5 (SOP-11b G-101): picture shape per placement, safe area, crop-edge hint
  assertRan("studio-help-core", __runStudioHelpCoreTests(), 22); // D234 C-6 (SOP-11b G-106/G-107): studio help (tips, ? sheet, tour, step strip) + Save-to-brand name rules
  assertRan("schedule-everywhere-core", __runScheduleEverywhereCoreTests(), 23); // D234 C-7 (SOP-11b G-102/G-103): one schedule everywhere (repeats/fallback for Shop slides + type cards) + Preview as of
assertRan("ad-check-core", __runAdCheckCoreTests(), 30); // D234 C-8 (G-104, G-105): advertising check + Use in a banner
  assertRan("studio-fonts-core", __runStudioFontsCoreTests(), 16); // D234 C-1 (SOP-11b G-94): studio = website Heading/Body fonts; System default warning
  assertRan("ccrs-resend-refused-core", __runCcrsResendRefusedCoreTests(), 15); // D227 S4 ("one-click resend of refused rows"): only `rejected` rows, rebuilt by today's exporter, each checked against the excise identity [G L1374, L1377] [FAQ L0153-L0160]
  assertRan("newsletter-email-core", __runNewsletterEmailCoreTests(), 35); // D237 N-1 (SOP-22 G-108..G-111): four warnings at size, one-click unsubscribe, PDF kept, bounce/complaint suppression, owner/admin broadcast
  assertRan("culture-desk-core", __runCultureDeskCoreTests(), 44); // D237 N-6 (SOP-22 G-116, F-22-14 S1, Q-22-1, Q-22-6): health-topic guard (therapeutic blocked, health needs source + provider line, no product/deal links), cited-only Find news
  assertRan("newsletter-canvas-core", __runNewsletterCanvasCoreTests(), 128); // D238 N-8a (SOP-22 G-118, F-22-8, Q-22-5 (a)): newsletter canvas sections, fixed warnings + unsubscribe footer, Gmail 102 KB clip check, image weight/format checks, compression plan, QR, UTM per block
  assertRan("newsletter-ai-core", __runNewsletterAiCoreTests(), 60); // D238 N-8b (SOP-22 G-118): canvas AI studio copy check (no invented money/links, superlatives, health), layout/improve/subject prompts + appliers (review locked), picture ask screen + safety note, GPT Image / Gemini bodies and parsers
  assertRan("newsletter-motion-core", __runNewsletterMotionCoreTests(), 49); // D238 N-8c (SOP-22 G-118): live countdown SVG frames (no fonts) + query guard, GIF maker plan + retry, poll answer tags, clicks by section report
  assertRan("blog-blocks-core", __runBlogBlocksCoreTests(), 70); // D239 N-7 (SOP-22 G-117): block body backward-compatible with text[], image/product/button link guards, Article JSON-LD, same-page /blog filters (Q-22-7), library hero pick
  assertRan("curated-reviews-core", __runCuratedReviewsCoreTests(), 41); // D239 N-9 (SOP-22 G-119, Q-22-2 (a)): curated reviews: first name only, Google https link only, permission tick, health wording held back, canvas/blog/spotlight conversions, spotlight needs a curated quote
  assertRan("newsletter-frame-core", __runNewsletterFrameCoreTests(), 118); // D243 E-1 (SOP-22 G-121): locked newsletter brand frame: 3 header styles, wordmark light/dark, issue number + date, footer always has the four warnings + unsubscribe
  assertRan("newsletter-design-core", __runNewsletterDesignCoreTests(), 93); // D243 E-2 (SOP-22 G-122): Banner Studio design section in the newsletter: saved as one picture (alt + link), stale-picture check, QR on the picture, live product rows + countdown, price/date/tiny/huge text warnings
  assertRan("newsletter-style-core", __runNewsletterStyleCoreTests(), 30); // D243 E-3 (SOP-22 G-123): per-section style (background, words colour, links colour, padding, rounded box, border), auto ink for readability, accent contrast fix, WCAG 4.5:1 heads-up
  assertRan("newsletter-layout-core", __runNewsletterLayoutCoreTests(), 35); // D243 E-3 (SOP-22 G-123): 2/3 columns that stack on phones, words over a picture with shade and Outlook fallback, drag-to-reorder and duplicate
  assertRan("newsletter-templates-core", __runNewsletterTemplatesCoreTests(), 54); // D243 E-3 (SOP-22 G-123): 5 templates with "Replace:" placeholders, saved sections (max 40), Gmail/iPhone inbox lines, preview-only outline and forced-dark preview
  assertRan("newsletter-picture-core", __runNewsletterPictureCoreTests(), 59);
  assertRan("rmbg-free-core", __runRmbgFreeCoreTests(), 18); // D301 ("Please allow me to use the free version"): free RMBG 2.0 via BRIA's Hugging Face Space - Space/host allow-list, queue SSE parsing, quota -> HF_TOKEN message, fn_index, engine order free first
  assertRan("bria-core", __runBriaCoreTests(), 27); // D300 ("upgrade our background removal... BRIA RMBG-2.0... use all of its features"): 8 BRIA tools, RMBG 2/3 + guided, options clamped, request bodies, sync/async/poll/v1 parsing, status-host allow-list, hard edges // D243 E-4 (SOP-22 G-124): 12 AI picture tools (make, edit, remove background, erase/replace with a painted mask via FLUX Fill, extend via FLUX Expand, recolour, relight, style, variations, enlarge 2×, AI GIF), padding and mask limits, compliance-checked prompts, undoable swap
  assertRan("newsletter-ask-core", __runNewsletterAskCoreTests(), 60); // D243 E-5 (SOP-22 G-125): Ask the canvas: strict step parser (unknown sections/fields, review quotes, mask tools, over 12 steps dropped), plain-English proposal lines, pure apply with picture steps handed to the E-4 tools, screenshot gate
  assertRan("newsletter-polish-core", __runNewsletterPolishCoreTests(), 80); // D243 E-6 (SOP-22 G-126): polish: first-name merge tags (cleaned, escaped, fallback, unknown tags and tags on pictures blocked), button/paragraph/caps readability, custom-logo dark-mode heads-up, per-inbox size report, design-entrance GIF frame plan (finished design first for Outlook)
  assertRan("sunday-checklist-core", __runSundayChecklistCoreTests(), 33); // D239 N-10 (SOP-22 G-120): Sunday checklist strip: Form 8.1 (10 rows) and Form 8.2 (12 checks) word for word, newsletter-only rows, admin-route links
  assertRan("post-templates-core", __runPostTemplatesCoreTests(), 43); // D237 N-5 (SOP-22 G-115, Q-22-8, Q-22-9): 7 templates from the This-week facts, below-cost held back, price/date/superlative/link checks, 3 pictures
  assertRan("this-week-feed-core", __runThisWeekFeedCoreTests(), 44); // D237 N-4 (SOP-22 G-114, F-22-11): new vendors, fresh drops by vendor+type, deals now/next 14 days from the promotion, holidays + local events
  assertRan("newsletter-cadence-core", __runNewsletterCadenceCoreTests(), 43); // D237 N-3 (SOP-22 G-113, Q-22-4): Sunday cadence, approval stages, send-time checks, reminder dedupe
  assertRan("newsletter-batch-core", __runNewsletterBatchCoreTests(), 42); // D237 N-2 (SOP-22 G-112): batches of 100, idempotency keys, retry rules, progress, resume lease
  assertRan("budalerts-core", __runBudalertsCoreTests(), 86); // D242 S1 + D244 (lookup on Menus on file): Budalerts fetcher (owner permission, internal use only): robots-allowed URLs only, 3 s gap, brand/product page parsers, minor-unit prices, exact-slug suggestions, done-table rule
  assertRan("chat-payload-core", __runChatPayloadCoreTests(), 30); // D244 E-0: reasoning-model params (max_completion_tokens, no temperature, effort), 400 auto-repair, friendly error
  assertRan("bulk-publish-core", __runBulkPublishCoreTests(), 38); // D244 E-2: bulk publish/unpublish/archive plan, ready-to-publish (draft + photo), pre-flight counts, key scope + cap, outcome sentence; R-1 publish on photo
  assertRan("worklist-core", __runWorklistCoreTests(), 39); // D244 E-1a vendor-first, on-hand-first worklist
  assertRan("detail-nav-core", __runDetailNavCoreTests(), 32); // D244 E-1b keep my place: back on every detail redirect, Prev / Next / Save & next
  assertRan("image-recommend-v3-core", __runImageRecommendV3Tests(), 47); // D244 E-3; D244 R-22: text-removed photos second behind exact matches, every vendor photo on the Copilot
  assertRan("ai-draft-v2-core", __runAiDraftV2Tests(), 60); // D244 E-4 + R-1 calibration / best-guess / checked + R-2 lot/coa/potency/edited
  assertRan("bulk-ai-v2-core", __runBulkAiV2Tests(), 38); // D244 E-5
  assertRan("enrich-batch-core", __runEnrichBatchTests(), 45); // D244 R-3
  assertRan("lot-evidence-core", __runLotEvidenceTests(), 26); // D244 R-2 lot / COA evidence + potency check
  assertRan("draft-edit-core", __runDraftEditTests(), 21); // D244 R-2 edit a draft on the grid
  assertRan("media-embed-core", __runMediaEmbedTests(), 55); // D244 R-4: semantic photo search - embed text, hashes, plan, RRF, calibrated confidence, lease
  assertRan("enrich-model-core", __runEnrichModelCoreTests(), 16); // D244 R-1: enrichment model pin (AI_ENRICH_MODEL), provider + effort clamp, Gemini 32K floor
  assertRan("product-identity-core", __runProductIdentityTests(), 26); // D244 R-7: identity header rows, form of a category, type words, form match, prompt lines
  assertRan("vendor-kit-core", __runVendorKitCoreTests(), 36); // D244 R-8: vendor kits - like-kind groups, product-specific words, generic photo ranking, apply plan, AI verdicts in the URL
  assertRan("text-erase-core", __runTextEraseCoreTests(), 90); // D244 R-22: publish a text-removed draft on the press; D244 R-21: tick any vendor-kit photo for the queue; D244 R-20: crop-and-stitch at ~1 MP (enlarge small shots), letters-only mask, stitch through the mask; D244 R-17: FLUX Erase body, ~1 MP send size, Fill fallback, paste-back only inside the boxes; D244 R-9/R-11: remove text - drag boxes, FLUX Fill mask, AI find-the-text keep/remove advice, other-name hint, multi-photo queue
  assertRan("vendor-pick-core", __runVendorPickTests(), 17); // D244 R-16: many vendors / every vendor in one press, vendors named in the flash, overnight per-vendor breakdown + when it leaves, retry failed
  assertRan("batch-answer-core", __runBatchAnswerTests(), 20); // D244 R-15: overnight answers read tolerantly (wrappers, flat fields, long text) + responseSchema in the Batch API docs' form
  assertRan("compliance-context-core", __runComplianceContextTests(), 76); // D244 R-14: "cure"/"cured" (the cure process) read in context, a heads-up; medical uses still block
  assertRan("bulk-approve-core", __runBulkApproveCoreTests(), 17); // D244 R-12: Bulk AI select one/all + approve every draft at 80%+, chunked (8 products / 40 drafts per call), totals, never publishes
  assertRan("kb-bulk-review-core", __runKbBulkReviewTests(), 17); // D244 R-19: KB pipeline "Publish every draft that passes" (quality bar + compliance, 500 per page, Check first)
  assertRan("copilot-core", __runCopilotCoreTests(), 59); // D244 R-24: search text kept in the url; D244 R-22: every vendor photo after 1-9; D244 R-5 (E-6): Copilot queue (on-hand, photo-less first, skips to the back), keys, chat bounds, proposals, inspect
  assertRan("same-time-core", __runSameTimeCoreTests(), 36); // D245: cockpit compares the basis days cut at the SAME Pacific time of day as now (closed-day rule kept: traded-but-not-yet = real 0, avg order null), compact per-order clock series, revenue before discounts
  assertRan("guardrails-state-core", __runGuardrailsStateTests(), 17); // D244 R-23: owner Block / Warn / Off per rule + allowed words (one site_settings row)
  assertRan("guardrails-catalog-core", __runGuardrailsCatalogTests(), 18); // D244 R-23: every word rule that can stop or flag text, for the Compliance guardrails page
  assertRan("copilot-search-core", __runCopilotSearchTests(), 28); // D244 R-24: the Copilot photo search (any text: whole + each word + joined forms + typed vendor / brand shelves, typo-tolerant, fused and explained)
  assertRan("register-limit-explain-core", __runRegisterLimitExplainTests(), 17); // D246: inventory page "At the register" (category, source, legal bucket, flower-filed-as-infused flag)
  assertRan("vendor-ledger-core", __runVendorLedgerTests(), 30); // D246: paperwork license -> lot verdicts, move groups, UBI groups, brand fills
  assertRan("public-profile-collapse-core", __runPublicProfileCollapseTests(), 12); // D246: merged vendor rows fold into survivor on public /vendors
  assertRan("menu-restage-queue-core", __runMenuRestageQueueCoreTests(), 31); // D247: approve saves fast - the live-menu rebuild runs in a coalesced background queue (after the click + cron fallback), lease, retries, status
  assertRan("merge-brand-absorb-core", __runMergeBrandAbsorbCoreTests(), 23); // D247: hand-picked vendor merge - brand-less merged-in cards become brands on the kept card (never steals another vendor's brand), picker search + ids
  assertRan("pdf-gemini-read-core", __runPdfGeminiReadCoreTests(), 32); // D247: Gemini background reader for unreadable vendor PDFs - lease, pause, self-pause on outages, answer cleaning (never our own licence), row patch
  assertRan("pay-schedule-core", __runPayScheduleCoreTests(), 51); // D248: payroll command center - pay Friday + period, holiday moves (taxed when paid), year plan vs calendar, workweek advice
  assertRan("time-card-core", __runTimeCardCoreTests(), 54); // D248 slice 2: time cards by workweek - days, punches, breaks, regular/OT, sick, exceptions, engine cross-check, period roll-up
  assertRan("pay-preview-core", __runPayPreviewCoreTests(), 40); // D248 slice 3: pay-run preview register - Sage paystub columns, re-add checks, totals, CSV
  assertRan("sage-compare-core", __runSageCompareCoreTests(), 41); // D248 slice 4: Sage comparison - amount parsing, tolerances, verdicts, summary, stored-doc and CSV-paste parsing
  assertRan("wa-compare-core", { passed: __runWaCompareCoreTests(), failed: 0 }, 16); // WA1: WA quarterly ours-vs-Sage/filed - parsing, tolerances, verdicts
  assertRan("annual-compare-core", { passed: __runAnnualCompareCoreTests(), failed: 0 }, 15); // PS1: Form 940 / W-3 ours-vs-Sage/filed
  assertRan("employee-profile-core", { passed: __runEmployeeProfileCoreTests(), failed: 0 }, 15); // PS2: employee contact/personal fields (Sage Maintain Employees parity)
  assertRan("sage-payroll-accounts-core", { passed: __runSagePayrollAccountsCoreTests(), failed: 0 }, 18); // PS3: per-employee Sage payroll accounts + chart suggestions + 280E risk
  assertRan("sage-mappings-core", { passed: __runSageMappingsCoreTests(), failed: 0 }, 30); // MP1: Mappings tab — every category auto-listed, chart checks, readiness
  assertRan("sage-alignment-core", { passed: __runSageAlignmentCoreTests(), failed: 0 }, 30); // AL1: step-by-step Sage alignment plan from uploads vs back office
  assertRan("sage-history-core", { passed: __runSageHistoryCoreTests(), failed: 0 }, 18); // SH1: learn cash accounts, bank rules, payroll from Sage history
  assertRan("sage-profile-core", { passed: __runSageProfileCoreTests(), failed: 0 }, 20); // SP1: employee details + vendor details from Sage lists, PDF forms
  assertRan("payroll-stats-core", __runPayrollStatsCoreTests(), 43); // D248 slice 5: payroll stats - week ranges, per-week OT split, estimated labor, weekday/hour coverage, break compliance, sick, exclusions
  assertRan("intent-prefetch-core", __runIntentPrefetchTests(), 24); // USAGE-7a: public links prefetch on intent (hover / focus / touch), not on sight; repo guard keeps next/link out of public files
  assertRan("layout-cache-core", __runLayoutCacheTests(), 14); // USAGE-7b: the shared site layout never reads a `live-menu`-tagged cache; menu-card fallbacks have their own tag
  assertRan("not-found-core", __runNotFoundTests(), 15); // USAGE-7c: the (site) not-found boundary (embedded in every page's RSC) never renders the full Header/Footer
  assertRan("deal-pool-core", __runDealPoolTests(), 15); // USAGE-7d: home + specials ship the exact deal pool (per-rule first 64 + fallback sample), not the 2,712-item catalog
  assertRan("menu-grid-projection-core", __runMenuGridProjectionTests(), 55); // Slice E + USAGE-7e + USAGE-8c: the shop grid drops description/hiddenReason/identityKey, null-valued optional facts, false-valued flags and server-only stamps
  assertRan("render-clock-core", __runRenderClockTests(), 12); // USAGE-7f: sitemap lastModified + automatic "New" tag read the Pacific store-day start, so same data = same bytes within a day
  assertRan("client-loading-core", __runClientLoadingTests(), 8); // USAGE-8a: (site) loading skeletons are client components, so their tree is a reference in every page's RSC instead of ~8 KB of markup
  assertRan("chrome-image-core", __runChromeImageTests(), 9); // USAGE-8b: fixed-size footer images drop the fixed-px sizes prop, so next/image emits a 1x/2x srcSet instead of 15 widths (~2 KB of HTML per tag, 18 tags per page)
  assertRan("display-rules-cache-core", __runDisplayRulesCacheTests(), 7); // USAGE-8d: storefront layout/home/specials read the published rules from a tagged 60 s display cache; money paths keep the uncached read (rule 18)
  assertRan("content-page-ttl-core", __runContentPageTtlTests(), 6); // USAGE-8e: /loyalty and /medical revalidate on publish with a 3600 s floor instead of regenerating every 60 s
  assertRan("header-logo-core", __runHeaderLogoTests(), 5); // USAGE-8f: header wordmark declares its 400 px display box and no sizes, so every page ships a 1x/2x srcSet + preload instead of a long width list
  assertRan("packed-rules-core", __runPackedRulesTests(), 10); // USAGE-9a: the (site) layout sends published rules default-stripped (~25% smaller on every page); the client restores them value-identically
  assertRan("nav-child-core", __runNavChildTests(), 4); // USAGE-9b: the 17 desktop dropdown rows are client references ({href,label,helper}) instead of ~730-byte RSC trees on every page
  assertRan("related-projection-core", __runRelatedProjectionTests(), 5); // USAGE-9c: the product-page related rail ships the shop-grid projection (no description/identityKey/null facts) to RelatedProductCard
  assertRan("rotation-lists-pack-core", __runRotationListsPackTests(), 8); // USAGE-9d: the layout sends the fallback rotation URLs with their shared storage prefix once (~2.7 KB -> ~1 KB per page); the provider rebuilds them exactly
  assertRan("footer-glyph-core", __runFooterGlyphTests(), 9); // USAGE-9e: the 14 footer glyph buttons take their class + default message from the client component instead of ~4.9 KB of repeated props per page
  assertRan("purchase-panel-projection-core", __runPurchasePanelProjectionTests(), 6); // USAGE-9f: the PDP purchase panel (client) gets the trimmed projection; every add-to-cart / deal-price field is kept, the page text keeps the full item
  assertRan("grid-defaults-pack-core", __runGridDefaultsPackTests(), 9); // USAGE-10a: /menu grid sends each repeated value once; the client restores it before any reader (exact round-trip)
  assertRan("menu-collections-core", __runMenuCollectionsTests(), 9); // OI-ACC S1: merch adverts stay (at the bottom) when "Greenway Merch" is ticked with other categories
  assertRan("nc-types-core", __runNcTypesCoreTests(), 15); // OI-ACC S3: shared Other Inventory type registry - slug, unique SKU prefix, archive not delete, picker keeps current type, safe card fields
  assertRan("nc-shop-cards-core", { passed: __runNcShopCardsTests(), failed: 0 }, 12); // OI-ACC S5: one shop card per in-stock live non-merch type, price range in cents, zero stock hidden, public fields only
  assertRan("nc-online-core", { passed: __runNcOnlineTests(), failed: 0 }, 12); // OI-ACC S6: online accessory orders held OFF by default; shelf price, stock, merch refused; nc- key keeps lines off CCRS
  assertRan("cultivera-missing-lines-core", __runCultiveraMissingLinesCoreTests(), 72); // CV-ML: add the WCIA document lines Cultivera left out of a rebuilt manifest (filed CCRS ids, no new ids, guarded rollback)
  assertRan("competitions-core", __runCompetitionsCoreTests(), 52); // COMP C5 +3 composite doc example; COMP C3 +17 fair scoring (composite index, busy-day factors, per hour, per customer)
  // COMP C1: vendor/brand sales competitions - OR within / AND across dimensions, returns netted, ties share rank, goal + minimum
  assertRan("labor-split-core", __runLaborSplitCoreTests(), 11); // GW-082: documented time splits
  assertRan("pay-run-salary-core", __runPayRunSalaryCoreTests(), 10); // GW-081: salaried pay per payday
  assertRan("wa-cares-exemption-core", __runWaCaresExemptionCoreTests(), 7); // GW-100: exemption letters
  assertRan("pay-run-sick-core", __runPayRunSickCoreTests(), 25); // GW-071: sick leave paid and earned
  assertRan("pay-run-persist-core", __runPayRunPersistCoreTests(), 17); // BA-11: a computed pay run saved as payroll_run_lines (D-68)
  assertRan("draft-discard-core", __runDraftDiscardCoreTests(), 20); // BA-15: which drafts may be discarded and where each is made again
  assertRan("filing-center-core", __runFilingCenterTests(), 12); // GAPS-1: every return has steps, a door and proof to keep
  assertRan("repeating-entries-core", __runRepeatingEntriesTests(), 20); // GAPS-1: due dates, short months, one draft per month
  assertRan("budget-core", __runBudgetTests(), 17); // GAPS-1: the actual side is the P&L's own
  assertRan("tax-records-core", __runTaxRecordsTests(), 35); // TAX-1: past returns, line numbers by year, and the checks between forms
  assertRan("entry-attachments-core", __runEntryAttachmentsTests(), 16); // GAPS-1 C: what may be attached, and that the file is what its name says
  assertRan("check-print-core", __runCheckPrintTests(), 22); // GAPS-1: amount in words, who gets a paper check, pay statement adds up
  assertRan("vendor-1099-core", __runVendor1099Tests(), 17); // GAPS-1: who needs a 1099, and every paid dollar accounted for
  assertRan("cogs-both-ways-core", __runCogsBothWaysTests(), 12); // GAPS-1: cost of goods sold, our way and the conservative way
  assertRan("payroll-reports-core", __runPayrollReportsTests(), 17); // GAPS-1: gross to net, tax liability, employer cost
  assertRan("staff-tab-journal-core", __runStaffTabJournalTests(), 15); // GW-091: a staff tab is money owed, never till cash
  assertRan("pay-run-checks-core", { passed: __runPayRunChecksTests(), failed: 0 }, 23); // GW-136: may this be paid
  assertRan("same-site-path-core", __runSameSitePathTests(), 12); // GW-124: no link leaves our site after sign-in
  assertRan("job-watch-core", __runJobWatchCoreTests(), 17); // GW-116: late jobs and old feeds
  assertRan("lunch-choice-core", __runLunchChoiceCoreTests(), 14); // GW-155: working through lunch
  assertRan("tip-switch-core", __runTipSwitchCoreTests(), 14); // GW-154: the cash tip switch
  assertRan("payday-ready-core", __runPaydayReadyCoreTests(), 15); // GW-104: ready for payday
  assertRan("pay-run-extra-core", __runPayRunExtraTests(), 14); // GW-102: bonuses and holiday pay
  assertRan("pay-run-tabs-core", __runPayRunTabsTests(), 10); // GW-091: which tabs come out of a check
  assertRan("runs-in-books-core", __runRunsInBooksTests(), 8); // GW-143: which payrolls count
  assertRan("pay-rate-core", __runPayRateTests(), 20); // GW-140: the rate for each day
  assertRan("w2-identity-core", __runW2IdentityTests(), 18); // GW-149, GW-150: W-2 names and an owner's health premium
  assertRan("payroll-void-core", __runPayrollVoidTests(), 11); // GW-143: when a payroll may be voided
  assertRan("related-company-core", __runRelatedCompanyTests(), 15); // GW-096: the store paying for a company with no bank
  assertRan("books-home-core", __runBooksHomeCoreTests(), 9); // CLEAN-POLISH-1: Accounting home - every deadline once, late first, unread amounts never zero
  assertRan("vendor-check-core", { passed: __runVendorCheckCoreTests(), failed: 0 }, 20); // GW-099: a paper check and the bills it paid
  assertRan("sage-opening-map-core", { passed: __runSageOpeningMapCoreTests(), failed: 0 }, 14); // I-02: every Sage account gets a home, a document or a question
  assertRan("sage-records-core", { passed: __runSageRecordsCoreTests(), failed: 0 }, 10); // 0404: Sage reports as rows, tied to their own totals, no Social Security numbers
  assertRan("year-end-step-core", __runYearEndStepTests(), 12); // GW-134: what the year-end step shows, and that an unread figure is never zero
  console.log("ALL PURE SELF-TESTS PASSED");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
