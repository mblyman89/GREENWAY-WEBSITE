# 03 — Code Anchor Atlas (generated from the tree)

Generated 2026-12-25 06:44Z at commit `0df73474f47de946db6d0e608aff3ea087b9cc98` by `build_atlas_part.py`.

**Rules for using this part**

1. Every `L####` here was read from the file at the commit above. Before editing, run `git diff 0df7347 -- <file>`; if the file changed, re-run the generator and re-pin.
2. Snippets are verbatim. If a snippet here disagrees with the file, the FILE wins and this part must be regenerated — never 'fix' the atlas by hand.
3. Anchors are grouped by the flow they belong to: (A) batch builders, (B) core/pure helpers, (C) identifiers, (D) week/ledger, (E) triage/gate, (F) adjustments & corrections, (G) returns/disposition, (H) intake & Cultivera identity, (I) routes/pages/components, (J) schema.

## 0. Module inventory (line counts + every `export` with its line)

### `src/lib/compliance/ccrs-batch.ts` (2379 L)

- L163: `export type CcrsFile = {`
- L175: `export type CcrsSyncIssue = {`
- L192: `export type CcrsBatch = {`
- L1263: `export async function buildCcrsBatch(`

### `src/lib/compliance/ccrs-batch-core.ts` (1574 L)

- L27: `export type CcrsRetailerFileType =`
- L37: `export const CCRS_COLUMNS: Record<CcrsRetailerFileType, readonly string[]> = {`
- L139: `export const CCRS_SALE_TYPES = [`
- L144: `export type CcrsSaleType = (typeof CCRS_SALE_TYPES)[number];`
- L152: `export function saleTypeForOrder(isMedical: boolean): CcrsSaleType {`
- L160: `export const CCRS_STRAIN_TYPES = ["Indica", "Sativa", "Hybrid"] as const;`
- L161: `export type CcrsStrainType = (typeof CCRS_STRAIN_TYPES)[number];`
- L173: `export function normalizeStrainType(`
- L212: `export const CCRS_INVENTORY_CATEGORIES = [`
- L218: `export type CcrsInventoryCategory = (typeof CCRS_INVENTORY_CATEGORIES)[number];`
- L225: `export const CCRS_INVENTORY_TYPES: Record<CcrsInventoryCategory, readonly string[]> = {`
- L284: `export const CCRS_LEGACY_TYPE_ALIASES: Record<string, { category: CcrsInventoryCategory; type: string }> = {`
- L307: `export type ProductClassificationResult =`
- L331: `export function validateProductClassification(`
- L430: `export function deriveCcrsClassificationFromType(`
- L497: `export function clampText(`
- L507: `export const CCRS_PRODUCT_NAME_MAX = 75;`
- L508: `export const CCRS_PRODUCT_DESCRIPTION_MAX = 250;`
- L521: `export type CcrsIssueSeverity = "error" | "warning";`
- L544: `export function classifyWarning(message: string | null | undefined): CcrsIssueSeverity {`
- L560: `export const CCRS_UPLOAD_GROUPS: readonly CcrsRetailerFileType[][] = [`
- L567: `export const CCRS_UPLOAD_ORDER: readonly CcrsRetailerFileType[] = CCRS_UPLOAD_GROUPS.flat();`
- L570: `export function uploadGroupOf(type: CcrsRetailerFileType): number {`
- L582: `export class CcrsEncodeError extends Error {`
- L590: `export function ccrsHasLineBreak(v: unknown): boolean {`
- L615: `export type CcrsUnencodableReason = "line break" | "comma";`
- L618: `export function ccrsUnencodableReason(v: unknown): CcrsUnencodableReason | null {`
- L635: `export const CCRS_FREE_TEXT_COLUMNS: Partial<Record<CcrsRetailerFileType, readonly string[]>> = {`
- L641: `export function ccrsFreeText(v: string): string {`
- L645: `export type CcrsWithheldRow = { label: string; column: string; value: string; reason: CcrsUnencodableReason };`
- L646: `export type CcrsRewrittenCell = { label: string; column: string; before: string; after: string };`
- L659: `export function withholdUnencodableRows(`
- L699: `export const CCRS_UNENCODABLE_CODE = {`
- L713: `export function unencodableMessage(fileType: string, withheld: { label: string; column: string; reason?: CcrsUnencodableReason }[]): string {`
- L728: `export function freeTextRewriteMessage(fileType: string, rewritten: CcrsRewrittenCell[]): string {`
- L747: `export function ccrsCell(v: unknown): string {`
- L763: `export function ccrsReaderSplit(line: string): string[] {`
- L774: `export function ccrsDate(iso: string | Date): string {`
- L796: `export function ccrsFileStamp(now: Date = new Date()): string {`
- L809: `export function ccrsFileName(`
- L826: `export function assembleCcrsFile(opts: {`
- L869: `export function padHeaderRowsForTemplates(`
- L907: `export function verifySaleNumericColumns(rows: ReadonlyArray<readonly string[]>): CcrsBatchProblem[] {`
- L945: `export const SALE_TYPES_ZERO_EXCISE_ALLOWED: readonly string[] = ["RecreationalMedical", "Wholesale"];`
- L947: `export function verifySaleExciseRule(rows: ReadonlyArray<readonly string[]>): CcrsBatchProblem[] {`
- L977: `export type CcrsBatchProblem = {`
- L983: `export type CcrsBatchVerification = {`
- L994: `export function splitCsvLine(line: string): string[] {`
- L1040: `export function verifyCcrsFile(`
- L1205: `export function verifyCcrsBatch(`
- L1222: `export function __runCcrsBatchCoreTests(): void {`

### `src/lib/compliance/ccrs-sales.ts` (606 L)

- L53: `export type CcrsLicenseSettings = {`
- L58: `export type CcrsBuildResult = {`
- L99: `export async function getCcrsLicenseSettings(): Promise<CcrsLicenseSettings> {`
- L194: `export async function buildCcrsSaleCsv(`

### `src/lib/compliance/ccrs-identifiers.ts` (456 L)

- L39: `export const CCRS_EXTERNAL_ID_MAX = 100;`
- L51: `export function mintExternalId(raw: string): string {`
- L63: `export const sanitizeExternalId = mintExternalId;`
- L69: `export function passThroughExternalId(raw: string | null | undefined): string {`
- L82: `export function validatePassThroughExternalId(value: string | null | undefined): string[] {`
- L99: `export function validateExternalId(value: string | null | undefined): string[] {`
- L121: `export function validateLicenseNumber(`
- L146: `export type ExternalIdCollision = {`
- L161: `export function findExternalIdCollisions(`
- L178: `export type SaleIdProblem = {`
- L192: `export function checkSaleIdentifierIntegrity(`
- L244: `export type LotIdentitySource = {`
- L264: `export function assignedInventoryExternalId(`
- L283: `export function deriveInventoryExternalId(src: LotIdentitySource): string | null {`
- L294: `export function mintInventoryExternalId(src: LotIdentitySource): string | null {`
- L315: `export function resolveSaleInventoryExternalId(opts: {`
- L336: `export function __runCcrsIdentifierTests(): { passed: number; failed: number } {`

### `src/lib/compliance/ccrs-week-core.ts` (589 L)

- L48: `export function addDaysIso(iso: string, days: number): string {`
- L55: `export function isoWeekday(iso: string): number {`
- L61: `export function isoDayDiff(aIso: string, bIso: string): number {`
- L71: `export type CcrsWeek = {`
- L83: `export function weekStartFor(dateIso: string): string {`
- L88: `export function weekFromStart(startIso: string): CcrsWeek {`
- L95: `export function weekContaining(dateIso: string): CcrsWeek {`
- L104: `export function lastCompletedWeek(todayIso: string): CcrsWeek {`
- L109: `export function weekFromKey(key: string): CcrsWeek | null {`
- L123: `export type WeekResolution = "submitted" | "nothing_to_report";`
- L125: `export type WeekStatus =`
- L135: `export type WeekDeadline = {`
- L149: `export function weekDeadline(`
- L170: `export type WeeklyOverview = {`
- L190: `export function weeklyDeadlineOverview(`
- L249: `export type ReminderStage = "thursday_heads_up" | "saturday_wrap" | "saturday_night" | "sunday_due" | "sunday_noon" | "overdue_daily";`
- L251: `export type PlannedReminder = {`
- L268: `export function planWeeklyReminders(`
- L376: `export function __runCcrsWeekTests(): { passed: number; failed: number } {`

### `src/lib/compliance/ccrs-week-store.ts` (200 L)

- L26: `export type WeekSubmissionRow = {`
- L48: `export async function listWeekSubmissions(limit = 12): Promise<WeekSubmissionRow[]> {`
- L64: `export async function getWeekResolutions(lookbackWeeks = 8): Promise<Map<string, WeekResolution>> {`
- L72: `export async function getWeeklyOverview(opts?: { lookbackWeeks?: number }): Promise<WeeklyOverview> {`
- L85: `export async function readWeekUpload(env: "preprod" | "prod", weekStart: string): Promise<WeekUpload> {`
- L121: `export async function resolveWeek(opts: {`
- L167: `export async function unresolveWeek(weekKey: string): Promise<{ ok: boolean; error?: string }> {`
- L181: `export async function setWeekErrorStatus(opts: {`

### `src/lib/compliance/ccrs-error-triage-core.ts` (383 L)

- L15: `export type TriageSeverity = "benign" | "fixable" | "escalate";`
- L17: `export type TriageFinding = {`
- L29: `export type TriageResult = {`
- L175: `export function triageCcrsErrorEmail(pasted: string): TriageResult {`
- L237: `export const LCB_CONTACTS = {`
- L245: `export type ExaminerDraft = {`
- L256: `export function buildExaminerDraft(opts: {`
- L291: `export function __runCcrsErrorTriageTests(): { passed: number; failed: number } {`

### `src/lib/compliance/ccrs-submit-gate-core.ts` (380 L)

- L27: `export type GateSeverity = "error" | "warning";`
- L30: `export type GateIssueInput = {`
- L44: `export type GateFileInput = {`
- L51: `export type GateIssue = {`
- L64: `export type CcrsSubmitVerdict = {`
- L91: `export const HELD_BACK_CODES: ReadonlySet<string> = new Set([`
- L127: `export function isHeldBack(i: { severity: GateSeverity; code?: string }): boolean {`
- L138: `export function toGateInput(s: {`
- L164: `export function defaultClassifyWarning(message: string | null | undefined): GateSeverity {`
- L173: `export function assertCcrsBatchSubmittable(input: {`
- L249: `export function verdictSummary(v: CcrsSubmitVerdict): string {`
- L263: `export function __runCcrsSubmitGateTests(): { passed: number; failed: number } {`

### `src/lib/compliance/ccrs-inventory-adjustment-core.ts` (423 L)

- L26: `export type CcrsLicenseLike = {`
- L36: `export const CCRS_ADJUSTMENT_REASONS = [`
- L45: `export type CcrsAdjustmentReason = (typeof CCRS_ADJUSTMENT_REASONS)[number];`
- L62: `export function mapAdjustmentReason(internal: string): CcrsAdjustmentReason {`
- L101: `export function isReportableAdjustment(internal: string, qtyDelta: number): boolean {`
- L113: `export function mmddyyyy(iso: string | Date): string {`
- L121: `export function cell(v: unknown): string {`
- L126: `export function adjustmentQuantity(qtyDelta: number): string {`
- L132: `export function adjustmentDetail(note: string | null | undefined): string {`
- L140: `export const ADJUSTMENT_COLUMNS = [`
- L159: `export type AdjustmentSourceRow = {`
- L174: `export type AdjustmentMapResult = {`
- L180: `export function mapAdjustmentRow(`
- L242: `export function buildAdjustmentFile(rows: string[][], license: CcrsLicenseLike): string {`
- L251: `export function makeAdjustmentFileName(licenseNumber: string): string {`
- L259: `export function __runCcrsAdjustmentTests(): void {`

### `src/lib/compliance/ccrs-inventory-adjustment.ts` (169 L)

- L31: `export {`
- L40: `export type {`
- L46: `export type CcrsAdjustmentBuildResult = {`
- L59: `export async function buildCcrsInventoryAdjustmentCsv(`

### `src/lib/compliance/ccrs-sale-correction-core.ts` (305 L)

- L30: `export type SaleCorrectionSource = {`
- L52: `export type SaleCorrectionRowResult = { row: string[] | null; skipReason?: string };`
- L65: `export function ccrsDateLoose(v: string): string {`
- L78: `export const CCRS_EXCISE_RATE_BPS = 3700;`
- L81: `export function prorateLineMinor(lineMinor: number, remainingQty: number, originalQty: number): number {`
- L88: `export function mapSaleCorrectionRow(`
- L155: `export function buildSaleCorrectionFile(`
- L162: `export function makeSaleCorrectionFileName(licenseNumber: string): string {`
- L170: `export function __runSaleCorrectionTests(): { passed: number; failed: number } {`

### `src/lib/compliance/ccrs-resend-refused-core.ts` (201 L)

- L26: `export type RefusedRow = { rowNo: number; externalId: string; state: string; saleDate: string | null };`
- L31: `export function saleDateIso(mdy: string | null | undefined): string | null {`
- L37: `export function moneyMinor(s: string | undefined): number | null {`
- L45: `export function resendScope(rows: readonly RefusedRow[]): {`
- L59: `export function saleRowIdentityProblem(cells: readonly string[]): string | null {`
- L71: `export type ResendPlan = {`
- L87: `export function planResendRefused(freshSaleCsv: string, refusedIds: readonly string[]): ResendPlan {`
- L124: `export function resendSummaryText(plan: ResendPlan, fileName: string | null): string {`
- L138: `export function __runCcrsResendRefusedCoreTests(): { passed: number; failed: number } {`

### `src/lib/reports/tax-base-core.ts` (285 L)

- L42: `export function stillDueRateBps(opts: {`
- L60: `export function backOutInclusiveMinor(inclusiveMinor: number, rateBps: number): number {`
- L71: `export function preTaxLineBaseMinor(opts: {`
- L93: `export function preTaxUnitMinor(opts: {`
- L133: `export type CcrsSaleLineMoney = {`
- L146: `export function ccrsSaleLineMoney(opts: {`
- L188: `export function ccrsPrintedExciseMinor(quantity: number, unitPriceMinor: number, discountMinor: number, exciseRateBps = 3700): number {`
- L200: `export function __runTaxBaseCoreTests(): void {`

### `src/lib/compliance/ccrs-filing-status.ts` (93 L)

- L36: `export type CcrsFilingOverview = {`
- L63: `export async function getCcrsFilingOverview(`

### `src/lib/compliance/ccrs-product-name-core.ts` (319 L)

- L46: `export type CcrsNameSource = {`
- L63: `export type ComposedCcrsName = {`
- L80: `export function containsTokens(haystack: string, needle: string): boolean {`
- L109: `export function composeCcrsProductName(src: CcrsNameSource): ComposedCcrsName {`
- L167: `export function disambiguateCcrsName(`
- L191: `export function __runCcrsProductNameCoreTests(): void {`

### `src/lib/compliance/ccrs-deadline-core.ts` (473 L)

- L40: `export type ReportingPeriod = {`
- L47: `export type DeadlineStatus =`
- L56: `export type PeriodDeadline = {`
- L108: `export function dueDateForPeriod(period: ReportingPeriod, holidays: ReadonlySet<string> = new Set()): string {`
- L133: `export function periodDeadline(`
- L166: `export function isSettled(status: DeadlineStatus): boolean {`
- L171: `export function periodKey(p: ReportingPeriod): string {`
- L176: `export function keyToPeriod(key: string): ReportingPeriod {`
- L181: `export function priorPeriod(todayIso: string, monthsBack: number): ReportingPeriod {`
- L195: `export function reportingDeadlineOverview(`
- L225: `export type MonthlyReminderStage = "liq_due_soon" | "liq_due_today" | "liq_overdue_daily";`
- L227: `export type PlannedMonthlyReminder = {`
- L247: `export function planMonthlyReminders(`
- L295: `export function __runCcrsDeadlineTests(): { passed: number; failed: number } {`

### `src/lib/inventory/disposition.ts` (1862 L)

- L91: `export const DESTRUCTION_QUARANTINE_HOURS = HOLD_HOURS_DEFAULT;`
- L98: `export {`
- L103: `export type VendorReturn = {`
- L149: `export type CustomerReturn = {`
- L181: `export type DestructionEvent = {`
- L227: `export type VendorReturnWithLot = VendorReturn & WithLot;`
- L228: `export type DestructionEventWithLot = DestructionEvent & WithLot & { hold_elapsed: boolean };`
- L234: `export type DispositionSettings = { holdHours: number };`
- L235: `export const DEFAULT_DISPOSITION_SETTINGS: DispositionSettings = { holdHours: HOLD_HOURS_DEFAULT };`
- L237: `export async function getDispositionSettings(): Promise<DispositionSettings> {`
- L253: `export async function updateDispositionSettings(`
- L428: `export async function listCustomerReturns(limit = 50): Promise<CustomerReturn[]> {`
- L460: `export async function createCustomerReturn(`
- L857: `export async function markCorrectionsExported(ids: string[]): Promise<void> {`
- L877: `export async function readCorrectionRoute(): Promise<CorrectionRoute> {`
- L903: `export async function listVendorReturns(limit = 100): Promise<VendorReturnWithLot[]> {`
- L915: `export const RESERVE_VENDOR_RETURN_RPC = "reserve_vendor_return";`
- L916: `export const DEPART_VENDOR_RETURN_RPC = "depart_vendor_return";`
- L917: `export const RELEASE_VENDOR_RETURN_RPC = "release_vendor_return";`
- L920: `export const VENDOR_RETURN_PENDING_MIGRATION =`
- L929: `export async function getVendorReturnPacket(id: string): Promise<{`
- L981: `export async function getVendorReturn(id: string): Promise<VendorReturn | null> {`
- L997: `export async function createVendorReturn(`
- L1087: `export async function updateVendorReturnTransport(`
- L1149: `export async function updateVendorReturnManifest(`
- L1251: `export async function cancelVendorReturn(`
- L1274: `export async function listDestructionEvents(limit = 100): Promise<DestructionEventWithLot[]> {`
- L1294: `export async function listCompletedDestructionsForMonth(`
- L1330: `export async function getDestructionRecordForPrint(id: string): Promise<`
- L1361: `export async function getDestructionEvent(id: string): Promise<DestructionEvent | null> {`
- L1437: `export async function scheduleDestruction(`
- L1552: `export async function completeDestruction(`
- L1710: `export async function cancelDestruction(`
- L1784: `export type DispositionSummary = {`
- L1792: `export async function dispositionSummary(): Promise<DispositionSummary> {`

### `src/lib/inventory/disposition-core.ts` (635 L)

- L35: `export const HOLD_HOURS_DEFAULT = 0; // D67: legal minimum (no waiting period in WAC 314-55-097)`
- L36: `export const HOLD_HOURS_MIN = 0;`
- L37: `export const HOLD_HOURS_MAX = 336; // 14 days`
- L40: `export function clampHoldHours(v: unknown): number {`
- L47: `export function computeEarliestDestroyAt(startISO: string, holdHours: number): string {`
- L53: `export function holdElapsed(earliestDestroyAtISO: string | null, nowMs: number): boolean {`
- L62: `export const CUSTOMER_RETURN_REASONS = [`
- L70: `export type CustomerReturnReason = (typeof CUSTOMER_RETURN_REASONS)[number];`
- L72: `export type CustomerReturnDisposition = "restock" | "destroy";`
- L74: `export type CustomerReturnDraft = {`
- L97: `export type CustomerReturnValidation =`
- L105: `export function validateCustomerReturn(d: CustomerReturnDraft): CustomerReturnValidation {`
- L159: `export function dollars(minor: number): string {`
- L164: `export function refundTooHighMessage(refundMinor: number, maxRefundMinor: number): string {`
- L192: `export function refundCeilingMinor(input: {`
- L212: `export function buildCustomerReturnAdjustmentNote(opts: {`
- L235: `export const RENDERING_METHODS = [`
- L240: `export type RenderingMethod = (typeof RENDERING_METHODS)[number];`
- L242: `export const RENDERING_METHOD_LABELS: Record<RenderingMethod, string> = {`
- L249: `export const MIX_MATERIAL_EXAMPLES: Record<Exclude<RenderingMethod, "lcb_approved_other">, string[]> = {`
- L254: `export type DestructionCompletionDraft = {`
- L274: `export type DestructionValidation = { ok: true } | { ok: false; error: string };`
- L281: `export function validateDestructionCompletion(d: DestructionCompletionDraft): DestructionValidation {`
- L329: `export function buildDestructionAdjustmentNote(opts: {`
- L359: `export const MANIFEST_STATUSES = [`
- L366: `export type ManifestStatus = (typeof MANIFEST_STATUSES)[number];`
- L368: `export const MANIFEST_STATUS_LABELS: Record<ManifestStatus, string> = {`
- L381: `export function nextManifestStatuses(current: string): ManifestStatus[] {`
- L405: `export function __runDispositionCoreTests(): { passed: number; failed: number } {`

### `src/lib/inventory/intake-store.ts` (3429 L)

- L208: `export async function listManifests(opts?: {`
- L282: `export async function countManifestsByStatus(): Promise<StageCounts> {`
- L337: `export async function resolveOrCreateVendor(`
- L355: `export async function followVendorMerge(`
- L630: `export async function resolveBrandId(`
- L642: `export async function resolveBrandIdDetailed(`
- L854: `export async function stageManifest(`
- L1312: `export async function rejectManifest(`
- L1396: `export async function setLotDisposition(`
- L1474: `export async function setLotDockCount(`
- L1628: `export async function listLotShortCounts(`
- L1680: `export async function preflightManifestSampleCap(`
- L1818: `export async function gatherSampleCapNotice(manifestId: string): Promise<`
- L1881: `export async function finalizeManifestDispositions(`
- L2480: `export async function seedIncomingSampleEvents(`
- L2581: `export async function rememberVendorUsualTransport(`
- L2629: `export async function listManifestLots(manifestId: string) {`
- L2688: `export async function listLabFactsByIds(`
- L2756: `export type ManifestLotExportRow = {`
- L2784: `export async function listAllManifestLotsForExport(`
- L2842: `export type ManifestLifecycleStatus =`
- L2857: `export async function logManifestEvent(`
- L2882: `export async function setManifestLifecycle(`
- L2908: `export async function updateManifestTransport(`
- L2969: `export async function setManifestInvoiceOverride(`
- L3005: `export async function recordInvoiceNumberDetected(`
- L3061: `export async function seedTransportFromParsed(`
- L3106: `export async function backfillManifestTransport(`
- L3156: `export async function listManifestEvents(manifestId: string) {`
- L3181: `export async function dismissDuplicateManifest(`
- L3291: `export async function suspectedDuplicateOf(`
- L3327: `export async function findDuplicateTwinsFor(`
- L3372: `export async function listLotVendorIds(`
- L3397: `export async function setLotVendorInventoryId(`

### `src/lib/inventory/intake-parser.ts` (840 L)

- L23: `export type ParsedLab = {`
- L52: `export type ParsedLine = {`
- L102: `export type ParsedTransport = {`
- L118: `export function emptyTransport(): ParsedTransport {`
- L135: `export function transportHasData(t: ParsedTransport | null | undefined): t is ParsedTransport {`
- L146: `export function combineDateAndTime(dateIso: string | null, timeRaw: string | null): string | null {`
- L159: `export type ParsedManifest = {`
- L176: `export type ParseResult =`
- L249: `export function cleanUrl(v: unknown): string | null {`
- L281: `export function looksLikeWciaTransferStrict(root: unknown): boolean {`
- L299: `export function wciaJsonUrl(item: Obj): string | null {`
- L390: `export const NO_SKU_LINE_WARNING =`
- L734: `export function parseVendorJson(jsonText: string): ParseResult {`
- L768: `export type CoaLink = {`
- L783: `export function extractCoaLinks(m: ParsedManifest): CoaLink[] {`
- L803: `export function summarizeManifest(m: ParsedManifest): {`

### `src/lib/inventory/ccrs-manifest-csv-core.ts` (743 L)

- L35: `export function splitCsvRows(text: string): string[][] {`
- L75: `export const CCRS_ITEM_COLUMNS = [`
- L109: `export type CcrsHeader = {`
- L133: `export type CcrsItem = {`
- L147: `export type CcrsManifestParse =`
- L219: `export function parseCcrsManifestCsv(text: string): CcrsManifestParse {`
- L335: `export function ccrsDateToIso(value: string | null | undefined): string | null {`
- L363: `export type CcrsParsedLine = {`
- L423: `export function ccrsTransportToParsed(t: CcrsParsedManifest["transport"]): {`
- L451: `export type CcrsParsedManifest = {`
- L478: `export function ccrsToParsedManifest(parse: {`
- L578: `export function __runCcrsManifestCsvTests(): { passed: number; failed: number } {`

### `src/lib/inventory/sale-decrement.ts` (293 L)

- L58: `export async function decrementInventoryForOrder(orderId: string): Promise<void> {`

### `src/lib/pos/import-lot-core.ts` (1225 L)

- L47: `export type ImportLotSource = {`
- L104: `export type PlannedImportLot = {`
- L163: `export type ImportLotDiagnostic = {`
- L170: `export type ImportLotPlan = {`
- L189: `export function costToMinorUnits(raw: string | null | undefined): number | null {`
- L199: `export function parseUsDate(raw: string | null | undefined): string | null {`
- L231: `export function coaFlagToBool(raw: string | null | undefined): boolean {`
- L281: `export function resolveLotCreatedAt(plannedIso: string | null, fallbackIso: string): string {`
- L294: `export function insertKeySignature(row: Record<string, unknown>): string {`
- L305: `export function findNonUniformInsertRow(`
- L325: `export function assertUniformInsertKeys(rows: readonly Record<string, unknown>[], label: string): void {`
- L363: `export const POS_POTENCY_COLUMNS = ["pos_thc", "pos_thca", "pos_cbd", "pos_cbda", "pos_potency_unit", "pos_potency_set_at"] as const;`
- L370: `export const SIZE_LINK_COLUMNS = ["menu_source_variant_id", "menu_source_variant_source"] as const;`
- L373: `export function sizeLinkColumns(menuSourceVariantId: string | null | undefined): Record<string, unknown> {`
- L380: `export type ExistingLotSizeLink = {`
- L388: `export type SizeLinkFillPlan = {`
- L418: `export function planSizeLinkFill(`
- L464: `export function sizeLinkFillNote(plan: SizeLinkFillPlan, opts: { dryRun: boolean; written: number }): string {`
- L490: `export function receivedOnForDb(receivedOn: string | null, pacificToday: string): string | null {`
- L497: `export function potencyColumns(p: LotPotency | null, nowIso: string): Record<string, unknown> {`
- L508: `export type ExistingLotFacts = {`
- L519: `export type LotFactFillPlan = {`
- L533: `export function planLotFactFill(`
- L583: `export function planImportLots(sources: readonly ImportLotSource[]): ImportLotPlan {`
- L829: `export function __runImportLotCoreTests(): void {`
- L1108: `export function __runImportLotFactFillTests(): { passed: number } {`
- L1130: `export function __runImportLotSizeLinkTests(): { passed: number; failed: number } {`

### `src/lib/pos/import-service.ts` (1154 L)

- L73: `export function sha256(buffer: Buffer | Uint8Array): string {`
- L77: `export type CreateImportInput = {`
- L87: `export type CreateImportResult = {`
- L94: `export async function findDuplicateImport(`
- L114: `export async function runImport(input: CreateImportInput): Promise<CreateImportResult> {`
- L370: `export type PublishMenuVersionOptions = {`
- L382: `export type PublishMenuVersionResult = {`
- L387: `export async function publishMenuVersion(`
- L802: `export async function fillImportLotFacts(`
- L905: `export async function fillImportLotSizeLinks(`
- L1022: `export async function countTestData(): Promise<{ imports: number; versions: number }> {`
- L1036: `export async function cleanSlateTestData(): Promise<{`
- L1084: `export async function backfillImportLots(`

### `src/lib/pos/returns-core.ts` (428 L)

- L63: `export const RETURN_WINDOW_DAYS = DEFAULT_RETURN_WINDOW_DAYS;`
- L79: `export function defaultReturnPolicyText(policy?: PosReturnPolicyConfig | null): string {`
- L96: `export function normalizeReceiptNumber(raw: unknown): string | null {`
- L107: `export function clientUuidMatchesReceipt(clientUuid: string, receiptNumber8: string): boolean {`
- L118: `export function receiptLookupSuffix(raw: unknown): string | null {`
- L132: `export function pacificDaysBetween(earlierIso: string, laterIso: string): number {`
- L140: `export type ReturnWindowVerdict =`
- L151: `export function returnWindowVerdict(`
- L178: `export type ReturnEligibilityInput = {`
- L194: `export type ReturnEligibilityVerdict =`
- L204: `export function evaluateReturnEligibility(input: ReturnEligibilityInput): ReturnEligibilityVerdict {`
- L234: `export type RefundLineInput = {`
- L243: `export type RefundLineVerdict = { ok: true; refundMinor: number } | { ok: false; error: string };`
- L251: `export function refundForLine(input: RefundLineInput): RefundLineVerdict {`
- L271: `export function refundForLines(lines: RefundLineInput[]): RefundLineVerdict {`
- L286: `export type PointsClawbackInput = {`
- L302: `export function pointsClawback(input: PointsClawbackInput): number {`
- L319: `export function __runPosReturnsCoreTests(): void {`

### `src/lib/pos/returns-store.ts` (656 L)

- L82: `export type CounterReturnLine = {`
- L104: `export type CounterReturnSale = {`
- L123: `export type CounterReturnLookup =`
- L138: `export async function lookupSaleByReceipt(rawReceipt: string, asOfIso?: string, exactSaleClientUuid?: string): Promise<CounterReturnLookup> {`
- L331: `export type MemberSalesResult = { ok: true; sales: MemberSaleRow[]; windowDays: number } | { ok: false; error: string };`
- L339: `export async function listMemberSalesForReturn(customerId: string, asOfIso?: string): Promise<MemberSalesResult> {`
- L404: `export async function lookupSaleForMember(customerId: string, orderId: string, asOfIso?: string): Promise<CounterReturnLookup> {`
- L433: `export async function verifyReturnScan(`
- L462: `export type ProcessCounterReturnInput = {`
- L479: `export type ProcessCounterReturnResult =`
- L506: `export async function processCounterReturn(`
- L655: `export { receiptNumber };`

### `src/lib/pos/variant-lot-core.ts` (145 L)

- L33: `export const ONBOARDED_VARIANT_SUFFIX = "-onboarded";`
- L41: `export function lotKeyFromVariantId(variantId: string | null | undefined): string | null {`
- L54: `export function lotKeyForSaleLine(line: {`
- L68: `export function lotKeysForLines(`
- L86: `export function __runVariantLotCoreTests(): void {`

### `src/app/admin/compliance/ccrs/page.tsx` (1437 L)

- L114: `export const dynamic = "force-dynamic";`
- L119: `export const maxDuration = 300;`
- L297: `export default async function CcrsCommandCenterPage({`

### `src/app/admin/compliance/ccrs/actions.ts` (840 L)

- L77: `export async function resolveWeekAction(formData: FormData): Promise<void> {`
- L141: `export async function unresolveWeekAction(formData: FormData): Promise<void> {`
- L164: `export async function setWeekErrorStatusAction(formData: FormData): Promise<void> {`
- L206: `export async function assignProductIdsAction(formData: FormData): Promise<void> {`
- L287: `export async function markUploadedAction(formData: FormData): Promise<void> {`
- L317: `export async function recordSuccessAction(formData: FormData): Promise<void> {`
- L383: `export async function recordErrorAction(formData: FormData): Promise<void> {`
- L441: `export async function recordNoEmailAction(formData: FormData): Promise<void> {`
- L467: `export async function abandonFileAction(formData: FormData): Promise<void> {`
- L492: `export async function startPreprodLedgerAction(formData: FormData): Promise<void> {`
- L536: `export async function settlePreprodDuplicatesAction(formData: FormData): Promise<void> {`
- L563: `export async function assignPreprodProductIdsAction(formData: FormData): Promise<void> {`
- L611: `export async function setObligationStartAction(formData: FormData): Promise<void> {`
- L635: `export async function setHandoverFactsAction(formData: FormData): Promise<void> {`
- L658: `export async function dismissPeriodAction(formData: FormData): Promise<void> {`
- L681: `export async function undoDismissalAction(formData: FormData): Promise<void> {`
- L706: `export async function ccrsCleanupAction(formData: FormData): Promise<void> {`
- L740: `export async function transferCorrectionAction(formData: FormData): Promise<void> {`
- L777: `export async function resendRefusedRowsAction(formData: FormData): Promise<void> {`

### `src/app/admin/reports/compliance/page.tsx` (501 L)

- L28: `export const dynamic = "force-dynamic";`
- L42: `export default async function CompliancePage({`

### `src/app/admin/reports/compliance/batch-export/route.ts` (295 L)

- L59: `export const dynamic = "force-dynamic";`
- L60: `export const runtime = "nodejs";`
- L62: `export const maxDuration = 300;`
- L66: `export async function GET(request: Request) {`

### `src/app/admin/reports/compliance/adjustment-export/route.ts` (61 L)

- L15: `export const dynamic = "force-dynamic";`
- L16: `export const runtime = "nodejs";`
- L18: `export async function GET(request: Request) {`

### `src/app/admin/reports/compliance/advisor-action.ts` (41 L)

- L14: `export type CcrsAdvisorResult = { ok: true; advice: CcrsAdvice } | { ok: false; error: string };`
- L16: `export async function generateCcrsAdviceAction(sp: {`

### `src/app/admin/inventory/disposition/sale-correction-export/route.ts` (135 L)

- L44: `export const dynamic = "force-dynamic";`
- L45: `export const runtime = "nodejs";`
- L50: `export async function GET() {`

### `src/components/admin/compliance/UploadWalkthrough.tsx` (353 L)

- L102: `export function UploadWalkthrough({ weekKey, files, batchZipHref, submittable, portalUrl, gate }: Props) {`

### `src/components/admin/compliance/ErrorTriagePanel.tsx` (167 L)

- L39: `export function ErrorTriagePanel({ licenseNumber, licenseeName, weekStart, weekEnd, fileTypes }: Props) {`

### `src/components/admin/compliance/PushRemindersPanel.tsx` (176 L)

- L37: `export function PushRemindersPanel() {`

### `src/components/admin/reports/CcrsAdvisorPanel.tsx` (114 L)

- L50: `export function CcrsAdvisorPanel({ aiEnabled, sp }: Props) {`

### `src/components/admin/reports/LicenseSettingsForm.tsx` (89 L)

- L7: `export function LicenseSettingsForm({`

### `src/components/admin/reports/ReportTabs.tsx` (106 L)

- L13: `export type ReportTab = { href: string; label: string; icon: string };`
- L15: `export const REPORT_TABS: ReportTab[] = [`
- L49: `export const ACH_REPORT_TAB: ReportTab = { href: "/admin/reports/ach-payments", label: "ACH Payments", icon: "🏦" };`
- L57: `export const CULTIVERA_BENCHMARK_TAB: ReportTab = { href: "/admin/reports/cultivera-benchmark", label: "Cultivera Benchmark", icon: "\ud83c\udfc1" };`
- L60: `export const BOOKS_REPORTS_TAB: ReportTab = { href: "/admin/books/reports", label: "Financial Reports (Books)", icon: "\ud83d\udcd1" };`
- L62: `export function reportTabsFor(showAchTab: boolean, showCultiveraTab = false, showBooksTab = false): ReportTab[] {`
- L71: `export function ReportTabs({`

### `src/components/admin/admin-nav-data.ts` (307 L)

- L4: `export type AdminNavItem = {`
- L59: `export const adminNav: AdminNavItem[] = [`
- L270: `export const navGroups: AdminNavItem["group"][] = [`

## A. Batch builders — `src/lib/compliance/ccrs-batch.ts`

`src/lib/compliance/ccrs-batch.ts` L160-L193 — buildStrainFile — NOTE: no guard for Unknown/THC/Other (guide p.12 L358: 'Strain name is invalid, cannot be Unknown, THC, or Other'). Defaults StrainType to Hybrid.

```ts
 160|   type ReturnRecord,
 161| } from "@/lib/compliance/ccrs-return-corrections-core";
 162| 
 163| export type CcrsFile = {
 164|   type: CcrsRetailerFileType;
 165|   group: number;
 166|   fileName: string;
 167|   csv: string;
 168|   recordCount: number;
 169|   skipped: number;
 170|   warnings: string[];
 171|   /** True when this file has zero data rows (nothing to report for the range). */
 172|   empty: boolean;
 173| };
 174| 
 175| export type CcrsSyncIssue = {
 176|   severity: "error" | "warning";
 177|   file: CcrsRetailerFileType | "General";
 178|   message: string;
 179|   count?: number;
 180|   /**
 181|    * S-02: stable machine id for the check that fired, e.g. "E7_TOTALCOST_ZERO".
 182|    * Optional so the many legacy warnings keep compiling; every issue raised by
 183|    * a bible-grounded check MUST set it (Part 08 §C).
 184|    */
 185|   code?: CcrsIssueCode | LedgerProblemCode;
 186|   /** The verbatim LCB pin behind the check, e.g. "[G L0614]". */
 187|   specPin?: string;
 188|   /** Every offending row — NEVER capped; a capped list hides the blocker. */
 189|   rows?: CcrsIssueRow[];
 190| };
 191| 
 192| export type CcrsBatch = {
 193|   licenseNumber: string;
```

`src/lib/compliance/ccrs-batch.ts` L201-L213 — buildAreaFile — emits Area 'Quarantine' IsQuarantine=TRUE whenever hasQuarantine. FAQ (Data Reporting, IsQuarantine Q): 'There are no quarantine requirements for cannabis products. You will have an entry as FALSE.' → compliance question, Part 04 flag N-01.

```ts
 201|   /**
 202|    * S-12b: what the rows were routed against. `view` null = legacy routing
 203|    * (every row Insert, our ids) because the 0248 migration is not applied or
 204|    * the production seed is not finalized yet (ccrs-ledger-store-core).
 205|    */
 206|   ledger: {
 207|     env: LedgerEnv;
 208|     view: LedgerView | null;
 209|     /** why there is no view (null when loaded). */
 210|     absentReason: "migration-not-applied" | "seed-not-finalized" | "not-configured" | null;
 211|     /** greatest file stamp already stored in this env (ISO), null = none. */
 212|     lastStamp: string | null;
 213|     /**
```

`src/lib/compliance/ccrs-batch.ts` L215-L260 — buildProductFile (part 1) — weightByKey from lots; grams may be '' when no lot weight.

```ts
 215|      * The owner assigns them with one audited action (ccrs_assign_product_ids);
 216|      * the export never assigns on its own (D-01a: ids are minted deliberately).
 217|      */
 218|     unassignedProductKeys: string[];
 219|   };
 220|   /**
 221|    * R74 S25: what every lot and product is filed under (Cultivera lots on the
 222|    * ids Cultivera filed vs our intake lots on our ids / GWP- products). Null
 223|    * when no lots were read (not configured).
 224|    */
 225|   identity: IdentityProof | null;
 226|   /**
 227|    * R5-1: customer-return Sale corrections carried in this batch's Sale file.
 228|    * `exportReturnIds` is filled ONLY for a production emission (preprod never
 229|    * marks the shared correction_status); the route marks them after emit.
 230|    */
 231|   /** GW-068: owed Sale lines of earlier weeks this batch sends (or CCRS already holds); the route closes them after emit. */
 232|   lateSettled: string[];
 233|   corrections: {
 234|     exportReturnIds: string[];
 235|     emitted: number;
 236|     withheld: number;
 237|     invalid: number;
 238|     reflected: number;
 239|   };
 240| };
 241| 
 242| // ---------------------------------------------------------------------------
 243| // Helpers to read the published menu snapshot + inventory lots
 244| // ---------------------------------------------------------------------------
 245| 
 246| type Admin = ReturnType<typeof createSupabaseAdminClient>;
 247| 
 248| async function getPublishedVersionId(admin: Admin): Promise<string | null> {
 249|   const { data } = await admin
 250|     .from("menu_versions")
 251|     .select("id")
 252|     .eq("status", "published")
 253|     .order("published_at", { ascending: false })
 254|     .limit(1)
 255|     .maybeSingle();
 256|   return (data as { id: string } | null)?.id ?? null;
 257| }
 258| 
 259| const LOT_COLUMNS =
 260|   "id, lot_code, pos_product_key, product_name, ccrs_inventory_external_id, received_qty, on_hand_qty, unit_cost_minor_units, unit_weight, unit_weight_uom, status, create
```

`src/lib/compliance/ccrs-batch.ts` L280-L349 — buildProductFile (part 2) — classification via deriveCcrsClassificationFromType; E4 error message; clamps; warnings.slice(0,30).

```ts
 280|   received_on: string | null;
 281|   disposition: string | null;
 282|   vendor_inventory_external_id: string | null;
 283|   vendor_inventory_external_id_source: string | null;
 284| };
 285| type TransferManifestRow = LineageManifestRow & {
 286|   vendor_id: string | null;
 287|   from_license_number?: string | null;
 288|   vendor_license?: string | null;
 289| };
 290| async function readTransferLots(admin: Admin, toDay: string): Promise<{ kind: "absent" } | { kind: "loaded"; lots: TransferLot[] }> {
 291|   let missing = false;
 292|   let failed: string | null = null;
 293|   const rows = await pagedAll<TransferLotRow>(async (from, to) => {
 294|     if (missing || failed) return [];
 295|     const { data, error } = await admin
 296|       .from("inventory_lots")
 297|       .select(TRANSFER_LOT_COLUMNS)
 298|       .not("manifest_id", "is", null)
 299|       .eq("disposition", "accepted")
 300|       .lte("received_on", toDay)
 301|       .order("id", { ascending: true })
 302|       .range(from, to);
 303|     if (error) {
 304|       if (isMissingColumnError(error)) missing = true;
 305|       else failed = error.message;
 306|       return [];
 307|     }
 308|     return (data as TransferLotRow[] | null) ?? [];
 309|   });
 310|   if (missing) return { kind: "absent" };
 311|   if (failed) throw new Error(`R6-2: reading received lots for InventoryTransfer failed: ${failed}`);
 312|   const manifestIds = [...new Set(rows.map((r) => (r.manifest_id ?? "").trim()).filter(Boolean))];
 313|   let mFailed: string | null = null;
 314|   const manifests = await chunkedIn<string, TransferManifestRow>(manifestIds, async (chunk, from, to) => {
 315|     const { data, error } = await admin
 316|       .from("inbound_manifests")
 317|       .select(`${LINEAGE_MANIFEST_SELECT}, vendor_id, from_license_number:raw_payload->>from_license_number, vendor_license:raw_payload->>vendor_license`)
 318|       .in("id", chunk)
 319|       .order("id", { ascending: true })
 320|       .range(from, to);
 321|     if (error) mFailed = error.message;
 322|     return (data as TransferManifestRow[] | null) ?? [];
 323|   });
 324|   if (mFailed) throw new Error(`R6-2: reading delivery manifests for InventoryTransfer failed: ${mFailed}`);
 325|   const byManifest = new Map(manifests.map((m) => [m.id, m]));
 326|   const vendorIds = [
 327|     ...new Set([...rows.map((r) => r.vendor_id), ...manifests.map((m) => m.vendor_id)].filter((x): x is string => !!x)),
 328|   ];
 329|   let vFailed: string | null = null;
 330|   const vendors = await chunkedIn<string, { id: string; license_number: string | null }>(vendorIds, async (chunk, from, to) => {
 331|     const { data, error } = await admin.from("vendors").select("id, license_number").in("id", chunk).order("id", { ascending: true }).range(from, to);
 332|     if (error) vFailed = error.message;
 333|     return (data as { id: string; license_number: string | null }[] | null) ?? [];
 334|   });
 335|   if (vFailed) throw new Error(`R6-2: reading vendor licenses for InventoryTransfer failed: ${vFailed}`);
 336|   const licenseByVendor = new Map(vendors.map((v) => [v.id, (v.license_number ?? "").trim()]));
 337|   const migration = cultiveraManifestIdSet(manifests);
 338|   const lots: TransferLot[] = rows.map((r) => {
 339|     const m = r.manifest_id ? byManifest.get(r.manifest_id) : undefined;
 340|     // The delivery's own sending license first (exact for THIS manifest),
 341|     // then the vendor record's license.
 342|     const fromDoc = (m?.from_license_number ?? m?.vendor_license ?? "").trim();
 343|     const vendorRecord = licenseByVendor.get(m?.vendor_id ?? r.vendor_id ?? "") ?? "";
 344|     const qty = r.received_qty === null ? null : Number(r.received_qty);
 345|     return {
 346|       lotId: r.id,
 347|       manifestId: r.manifest_id,
 348|       label: r.lot_code ?? r.id,
 349|       ourId: assignedInventoryExternalId(r),
```

`src/lib/compliance/ccrs-batch.ts` L351-L417 — buildInventoryFile — ext id derive; Area choice; TotalCost = unit_cost_minor_units*received_qty (0 when cost missing → guide p.17 L614 'TotalCost cannot equal 0'); IsMedical hard 'FALSE'; Operation Insert.

```ts
 351|       vendorIdSource: r.vendor_inventory_external_id_source,
 352|       vendorLicense: fromDoc || vendorRecord || null,
 353|       receivedQty: qty,
 354|       receivedOn: r.received_on,
 355|       disposition: r.disposition,
 356|       isCultivera: lotFlaggedCultivera(r, migration),
 357|     };
 358|   });
 359|   return { kind: "loaded", lots };
 360| }
 361| 
 362| /**
 363|  * R74 S25: ids of the migration manifests the batch's lots sit on (the shared
 364|  * lineage predicate, cultiveraManifestIdSet). A read error THROWS: without it a
 365|  * re-homed Cultivera lot whose notes lost the marker could pass as ours.
 366|  */
 367| /** R74 S42: true when the batch has a non-empty Sale file to check. */
 368| function f_saleRowsChecked(files: readonly CcrsFile[]): boolean {
 369|   const sf = files.find((f) => f.type === "Sale");
 370|   return !!sf && sf.recordCount > 0;
 371| }
 372| 
 373| /** R74 S42: the owner's CCRS clean-up list (relic products never reported). */
 374| async function readCleanupList(admin: Admin): Promise<{ items: CleanupProduct[]; error: string | null }> {
 375|   try {
 376|     const { data, error } = await admin.from("site_settings").select("value_json").eq("key", CCRS_CLEANUP_SETTING_KEY).maybeSingle();
 377|     if (error) return { items: [], error: error.message };
 378|     return { items: normalizeCleanup((data as { value_json?: unknown } | null)?.value_json ?? null), error: null };
 379|   } catch (e) {
 380|     return { items: [], error: e instanceof Error ? e.message : String(e) };
 381|   }
 382| }
 383| 
 384| async function readMigrationManifestIds(admin: Admin, lots: readonly { manifest_id: string | null }[]): Promise<Set<string>> {
 385|   const ids = [...new Set(lots.map((l) => (l.manifest_id ?? "").trim()).filter(Boolean))];
 386|   let failed: string | null = null;
 387|   const rows = await chunkedIn<string, LineageManifestRow>(ids, async (chunk, from, to) => {
 388|     const { data, error } = await admin
 389|       .from("inbound_manifests")
 390|       .select(LINEAGE_MANIFEST_SELECT)
 391|       .in("id", chunk)
 392|       .order("id", { ascending: true })
 393|       .range(from, to);
 394|     if (error) failed = error.message;
 395|     return (data as LineageManifestRow[] | null) ?? [];
 396|   });
 397|   if (failed) throw new Error(`R74 S25: reading lot manifests for the CCRS identity guard failed: ${failed}`);
 398|   return cultiveraManifestIdSet(rows);
 399| }
 400| 
 401| const TRANSFER_ISSUE_TEXT: Record<TransferIssueCode, (n: number) => string> = {
 402|   E14_TRANSFER_FIELD_MISSING: (n) => `${n} received lot(s) are missing a field InventoryTransfer.csv requires (vendor license, our lot id, or received date). Fix each del
 403|   E14_TRANSFER_VENDOR_ID_UNKNOWN: (n) =>
 404|     `${n} received lot(s) have no confirmed vendor inventory id. CCRS needs "the original ... InventoryExternalIdentifier from the producer" [FAQ L0058-L0059]. Open the d
 405|   E14_TRANSFER_SAME_LICENSE: (n) => `${n} received lot(s) name our own license as the vendor. A transfer to the same license is an error [G L1205]; fix the vendor on the 
 406|   E14_TRANSFER_QUANTITY: (n) => `${n} received lot(s) have a received quantity that is not positive ("No negative entries allowed" [G L1238]).`,
 407|   E14_TRANSFER_LEDGER_WITHHELD: (n) => `${n} transfer(s) were left out because an earlier file naming them is not answered yet. Record that file's CCRS result, then rebui
 408|   E14_TRANSFER_LOT_NOT_REPORTED: (n) =>
 409|     `${n} transfer(s) were left out because their lot is not in Inventory.csv and CCRS does not hold it yet ("ensure the inventory has been reported through the inventory
 410|   E63_TRANSFER_CORRECTION_PENDING: (n) =>
 411|     `${n} transfer(s) CCRS already holds now differ from what CCRS accepted (received quantity, date or vendor id changed). The examiner: "the update path is the correct 
 412| };
 413| 
 414| /** C1: the owner's approved transfer corrections (site_settings). Unreadable = none approved (nothing is sent on a guess). */
 415| async function readTransferApprovals(admin: Admin, env: LedgerEnv): Promise<TransferCorrectionApproval[]> {
 416|   try {
 417|     const { data, error } = await admin.from("site_settings").select("value_json").eq("key", transferCorrectionSettingKey(env)).maybeSingle();
```

`src/lib/compliance/ccrs-batch.ts` L424-L500 — buildCcrsBatch (part 1) — license/Supabase guards E1/E2; published menu; lots pagedAll excluding status=destroyed.

```ts
 424| 
 425| /**
 426|  * R5-1: the DESTROYED lots that this batch's event rows name (by CCRS id).
 427|  * Live lots are read with `.neq("status", "destroyed")`; a lot destroyed to 0
 428|  * still needs its Inventory row (QoH 0) in the emission that carries its
 429|  * Destruction adjustment [G L1302-L1304, EXAM L0430]. A read error THROWS:
 430|  * silently dropping the lot would send an adjustment CCRS rejects.
 431|  */
 432| async function readDestroyedLots(admin: Admin, refs: readonly string[]): Promise<LotRow[]> {
 433|   if (refs.length === 0) return [];
 434|   let failed: string | null = null;
 435|   const rows = await chunkedIn<string, LotRow>(refs, async (chunk, from, to) => {
 436|     const { data, error } = await admin
 437|       .from("inventory_lots")
 438|       .select(LOT_COLUMNS)
 439|       .eq("status", "destroyed")
 440|       .in("ccrs_inventory_external_id", chunk)
 441|       .order("id", { ascending: true })
 442|       .range(from, to);
 443|     if (error) failed = error.message;
 444|     return (data as LotRow[] | null) ?? [];
 445|   });
 446|   if (failed) throw new Error(`R5-1: could not read destroyed lots named by this batch: ${failed}`);
 447|   // The stored id may carry surrounding spaces; assignedInventoryExternalId
 448|   // trims, so match on what the event row printed.
 449|   const wanted = new Set(refs);
 450|   const seen = new Set<string>();
 451|   return rows.filter((l) => {
 452|     const assigned = assignedInventoryExternalId(l);
 453|     if (!assigned || !wanted.has(assigned) || seen.has(l.id)) return false;
 454|     seen.add(l.id);
 455|     return true;
 456|   });
 457| }
 458| 
 459| const RETURN_COLUMNS =
 460|   "id, sale_external_id, sale_detail_external_id, inventory_external_id, sale_type, sale_date, unit_price_minor, discount_minor, sales_tax_minor, excise_minor, quantity, 
 461| 
 462| /** customer_returns missing (pre-0115) reads as "no returns"; any other error throws. */
 463| function isMissingTable(error: { code?: string; message?: string } | null): boolean {
 464|   if (!error) return false;
 465|   const msg = (error.message ?? "").toLowerCase();
 466|   return error.code === "42P01" || error.code === "PGRST205" || /relation .* does not exist|could not find the table/.test(msg);
 467| }
 468| 
 469| /**
 470|  * R5-1: the returns a batch must consider for Sale corrections: every PENDING
 471|  * return, every return made (created_at) inside the batch range, and every
 472|  * other return of those sale lines (the correction states the line after ALL
 473|  * its returns: rule 1). Same rule in both envs.
 474|  *   - `correction_status` is ONE flag that only a PROD emission sets
 475|  *     (correctionExportIds), so it cannot say what PREprod has seen, nor
 476|  *     whether CCRS accepted a prod correction. The env's own ledger decides
 477|  *     that (reflected = already applied, in flight = wait).
 478|  *   - The range part lets a correction whose file was rejected or abandoned
 479|  *     be planned again by rebuilding that week; the ledger stops re-sends.
 480|  */
 481| async function readReturnsForCorrections(
 482|   admin: Admin,
 483|   fromISO: string,
 484|   toISO: string,
 485| ): Promise<{ records: ReturnRecord[]; tableMissing: boolean }> {
 486|   const seeds = await pagedAll<CustomerReturnRowLike>(async (from, to) => {
 487|     const { data, error } = await admin
 488|       .from("customer_returns")
 489|       .select(RETURN_COLUMNS)
 490|       .or(`correction_status.eq.pending,and(created_at.gte.${fromISO},created_at.lte.${toISO})`)
 491|       .order("id", { ascending: true })
 492|       .range(from, to);
 493|     if (error) {
 494|       if (isMissingTable(error)) throw new MissingReturnsTable();
 495|       throw new Error(`R5-1: could not read customer_returns: ${error.message}`);
 496|     }
 497|     return (data as CustomerReturnRowLike[] | null) ?? [];
 498|   }).catch((e) => {
 499|     if (e instanceof MissingReturnsTable) return null;
 500|     throw e;
```

`src/lib/compliance/ccrs-batch.ts` L540-L652 — buildCcrsBatch (part 2) — InventoryTransfer emitted EMPTY with an explanatory note (guide p.33 L1162 says it 'is required weekly by any licensed facility that receives inventory'); sort; E3; orphan products; verifySaleNumericColumns; WARNING_CAP_PER_FILE.

```ts
 540|   });
 541|   if (failed) {
 542|     issues.push({ severity: "warning", file: "Product", message: `Could not read restock variants (${failed}); restock lots stay held back.` });
 543|     // GW-068: without this answer no lot can be called "has no card".
 544|     for (const l of lots) undecided.add((l.pos_product_key ?? "").trim());
 545|     return [];
 546|   }
 547|   const r = restockItems(items, links);
 548|   for (const k of r.ambiguous) undecided.add(k);
 549|   if (r.ambiguous.length > 0) {
 550|     issues.push({ severity: "warning", file: "Product", message: `${r.ambiguous.length} restock lot(s) sit on more than one menu card, so their product is not guessed and
 551|   }
 552|   return r.items;
 553| }
 554| 
 555| /**
 556|  * S-17b: for product keys that lots name but the published menu does not show,
 557|  * read whether each is HIDDEN in the published version (with its reason) or
 558|  * present only in a STAGED version. Any read error → `readable: false` (the
 559|  * lot is still withheld; only the explanation is lost, and that is said).
 560|  */
 561| async function readMenuPresence(
 562|   admin: Admin,
 563|   publishedVersionId: string | null,
 564|   visiblePublishedKeys: Iterable<string>,
 565|   keys: readonly string[],
 566| ): Promise<MenuPresence> {
 567|   if (keys.length === 0 || !publishedVersionId) {
 568|     return menuPresenceFromRows(!!publishedVersionId, visiblePublishedKeys, [], []);
 569|   }
 570|   try {
 571|     let failed: string | null = null;
 572|     const hidden = await chunkedIn<string, { source_item_id: string | null; hidden_reason: string | null }>(keys, async (chunk, from, to) => {
 573|       const { data, error } = await admin
 574|         .from("menu_items")
 575|         .select("source_item_id, hidden_reason")
 576|         .eq("menu_version_id", publishedVersionId)
 577|         .eq("hidden", true)
 578|         .in("source_item_id", chunk)
 579|         .order("id", { ascending: true })
 580|         .range(from, to);
 581|       if (error) failed = error.message;
 582|       return (data as { source_item_id: string | null; hidden_reason: string | null }[] | null) ?? [];
 583|     });
 584|     const { data: stagedVersions, error: sErr } = await admin.from("menu_versions").select("id").eq("status", "staged");
 585|     if (sErr) failed = sErr.message;
 586|     const stagedIds = ((stagedVersions as { id: string }[] | null) ?? []).map((v) => v.id);
 587|     const staged =
 588|       stagedIds.length === 0
 589|         ? []
 590|         : await chunkedIn<string, { source_item_id: string | null }>(keys, async (chunk, from, to) => {
 591|             const { data, error } = await admin
 592|               .from("menu_items")
 593|               .select("source_item_id")
 594|               .in("menu_version_id", stagedIds)
 595|               .in("source_item_id", chunk)
 596|               .order("id", { ascending: true })
 597|               .range(from, to);
 598|             if (error) failed = error.message;
 599|             return (data as { source_item_id: string | null }[] | null) ?? [];
 600|           });
 601|     if (failed) return { readable: false, error: failed };
 602|     return menuPresenceFromRows(true, visiblePublishedKeys, hidden, staged);
 603|   } catch (e) {
 604|     return { readable: false, error: e instanceof Error ? e.message : String(e) };
 605|   }
 606| }
 607| 
 608| type MenuItemRow = {
 609|   /** D251 S1: menu_items.id, to find the card a restock variant sits on. */
 610|   id?: string | null;
 611|   source_item_id: string;
 612|   name: string;
 613|   strain_name: string | null;
 614|   strain_type: string | null;
 615|   pos_inventory_type: string | null;
 616|   pos_inventory_category: string | null;
 617|   description: string | null;
 618|   // SLICE 53 (two-layer naming): fields the CCRS Product.Name composer uses.
 619|   brand_name: string | null;
 620|   vendor_name: string | null;
 621|   category: string | null;
 622|   total_thc_json: unknown;
 623|   total_cbd_json: unknown;
 624|   compounds_json: unknown;
 625| };
 626| 
 627| /** Parse a stored cannabinoid JSON blob (same shape live-menu.ts reads). */
 628| function jsonToCannabinoid(json: unknown): Cannabinoid | null {
 629|   if (!json || typeof json !== "object") return null;
 630|   const o = json as Record<string, unknown>;
 631|   if (typeof o.type !== "string" || typeof o.unit !== "string") return null;
 632|   return {
 633|     type: o.type as Cannabinoid["type"],
 634|     value: typeof o.value === "string" || typeof o.value === "number" ? o.value : null,
 635|     unit: o.unit as Cannabinoid["unit"],
 636|   };
 637| }
 638| 
 639| function jsonToCompounds(json: unknown): Cannabinoid[] {
 640|   if (!Array.isArray(json)) return [];
 641|   return json.map(jsonToCannabinoid).filter((c): c is Cannabinoid => c != null);
 642| }
 643| 
 644| type LotRow = {
 645|   id: string;
 646|   /** GW-068: received facts used when the lot has no shop card (ccrs-lot-facts-product-core). */
 647|   strain_type?: string | null;
 648|   inventory_type?: string | null;
 649|   category?: string | null;
 650|   disposition?: string | null;
 651|   /** P-F: the lot's own strain (migration 0024, from the transfer); a fallback when the product has none. */
 652|   strain_name?: string | null;
```

## B. Core/pure helpers — `src/lib/compliance/ccrs-batch-core.ts`

`src/lib/compliance/ccrs-batch-core.ts` L37-L140 — CCRS_COLUMNS — must equal row 4 of each official template (Part 02 §8).

```ts
  37| export const CCRS_COLUMNS: Record<CcrsRetailerFileType, readonly string[]> = {
  38|   Strain: ["LicenseNumber", "Strain", "StrainType", "CreatedBy", "CreatedDate"],
  39|   Area: [
  40|     "LicenseNumber",
  41|     "Area",
  42|     "IsQuarantine",
  43|     "ExternalIdentifier",
  44|     "CreatedBy",
  45|     "CreatedDate",
  46|     "UpdatedBy",
  47|     "UpdatedDate",
  48|     "Operation",
  49|   ],
  50|   Product: [
  51|     "LicenseNumber",
  52|     "InventoryCategory",
  53|     "InventoryType",
  54|     "Name",
  55|     "Description",
  56|     "UnitWeightGrams",
  57|     "ExternalIdentifier",
  58|     "CreatedBy",
  59|     "CreatedDate",
  60|     "UpdatedBy",
  61|     "UpdatedDate",
  62|     "Operation",
  63|   ],
  64|   Inventory: [
  65|     "LicenseNumber",
  66|     "Strain",
  67|     "Area",
  68|     "Product",
  69|     "InitialQuantity",
  70|     "QuantityOnHand",
  71|     "TotalCost",
  72|     "IsMedical",
  73|     "ExternalIdentifier",
  74|     "CreatedBy",
  75|     "CreatedDate",
  76|     "UpdatedBy",
  77|     "UpdatedDate",
  78|     "Operation",
  79|   ],
  80|   InventoryAdjustment: [
  81|     "LicenseNumber",
  82|     "InventoryExternalIdentifier",
  83|     "AdjustmentReason",
  84|     "AdjustmentDetail",
  85|     "Quantity",
  86|     "AdjustmentDate",
  87|     "ExternalIdentifier",
  88|     "CreatedBy",
  89|     "CreatedDate",
  90|     "UpdatedBy",
  91|     "UpdatedDate",
  92|     "Operation",
  93|   ],
  94|   InventoryTransfer: [
  95|     "FromLicenseNumber",
  96|     "ToLicenseNumber",
  97|     "FromInventoryExternalIdentifier",
  98|     "ToInventoryExternalIdentifier",
  99|     "Quantity",
 100|     "TransferDate",
 101|     "ExternalIdentifier",
 102|     "CreatedBy",
 103|     "CreatedDate",
 104|     "UpdatedBy",
 105|     "UpdatedDate",
 106|     "Operation",
 107|   ],
 108|   Sale: [
 109|     "LicenseNumber",
 110|     "SoldToLicenseNumber",
 111|     "InventoryExternalIdentifier",
 112|     "PlantExternalIdentifier",
 113|     "SaleType",
 114|     "SaleDate",
 115|     "Quantity",
 116|     "UnitPrice",
 117|     "Discount",
 118|     // A1: the LIVE LCB Sales.csv template uses RetailSalesTax / CannabisExciseTax.
 119|     // (The older Data Model Manual field list calls them SalesTax / OtherTax, but
 120|     // the CSV is validated against the template header, so the template wins.)
 121|     "RetailSalesTax",
 122|     "CannabisExciseTax",
 123|     "SaleExternalIdentifier",
 124|     "SaleDetailExternalIdentifier",
 125|     "CreatedBy",
 126|     "CreatedDate",
 127|     "UpdatedBy",
 128|     "UpdatedDate",
 129|     "Operation",
 130|   ],
 131| };
 132| 
 133| /**
 134|  * Valid CCRS `SaleType` values (Data Model File Specifications Manual, verified).
 135|  * A retailer emits RecreationalRetail for standard sales and RecreationalMedical
 136|  * for qualifying medical (DOH-authorized, tax-exempt) sales. Wholesale is for
 137|  * producer/processor transactions, not retail.
 138|  */
 139| export const CCRS_SALE_TYPES = [
 140|   "RecreationalRetail",
```

`src/lib/compliance/ccrs-batch-core.ts` L139-L180 — CCRS_SALE_TYPES / saleTypeForOrder / CCRS_STRAIN_TYPES / normalizeStrainType

```ts
 139| export const CCRS_SALE_TYPES = [
 140|   "RecreationalRetail",
 141|   "RecreationalMedical",
 142|   "Wholesale",
 143| ] as const;
 144| export type CcrsSaleType = (typeof CCRS_SALE_TYPES)[number];
 145| 
 146| /**
 147|  * Resolve the CCRS SaleType for a RETAIL order (B1). PURE. A medical order
 148|  * (Greenway is DOH medical-endorsed; the sale is recorded against a qualifying
 149|  * patient) is `RecreationalMedical`; everything else is `RecreationalRetail`.
 150|  * Never returns an invalid enum value.
 151|  */
 152| export function saleTypeForOrder(isMedical: boolean): CcrsSaleType {
 153|   return isMedical ? "RecreationalMedical" : "RecreationalRetail";
 154| }
 155| 
 156| /**
 157|  * Valid CCRS `StrainType` values (Data Model Manual, verified): exactly these
 158|  * three. CCRS rejects any other token (including "NotApplicable").
 159|  */
 160| export const CCRS_STRAIN_TYPES = ["Indica", "Sativa", "Hybrid"] as const;
 161| export type CcrsStrainType = (typeof CCRS_STRAIN_TYPES)[number];
 162| 
 163| /**
 164|  * Normalize an arbitrary POS strain-type label to a valid CCRS StrainType (B2).
 165|  * PURE. Returns the normalized value plus whether it had to be defaulted (so the
 166|  * caller can warn — DRAFTS-ONLY, we never silently invent). Rules:
 167|  *   - exact/lowercase Indica|Sativa|Hybrid → itself
 168|  *   - anything containing both indica & sativa, a ratio (e.g. "60/40"), or
 169|  *     "indica-dominant"/"sativa-dominant"/"blend"/"cbd" → Hybrid
 170|  *   - pure "indica"/"sativa" substrings → that type
 171|  *   - unknown/empty → Hybrid (the safe superset) + defaulted=true
 172|  */
 173| export function normalizeStrainType(
 174|   raw: string | null | undefined,
 175| ): { value: CcrsStrainType; defaulted: boolean } {
 176|   const s = (raw ?? "").trim().toLowerCase();
 177|   if (!s) return { value: "Hybrid", defaulted: true };
 178|   if (s === "indica") return { value: "Indica", defaulted: false };
 179|   if (s === "sativa") return { value: "Sativa", defaulted: false };
 180|   if (s === "hybrid") return { value: "Hybrid", defaulted: false };
```

`src/lib/compliance/ccrs-batch-core.ts` L560-L660 — CCRS_UPLOAD_GROUPS, uploadGroupOf, ccrsCell, ccrsDate, ccrsFileStamp (UTC — FAQ says filename 'referenced in PST'), ccrsFileName, assembleCcrsFile (header rows NOT comma-padded; templates ARE).

```ts
 560| export const CCRS_UPLOAD_GROUPS: readonly CcrsRetailerFileType[][] = [
 561|   ["Strain", "Area", "Product"],
 562|   ["Inventory"],
 563|   ["InventoryAdjustment", "InventoryTransfer", "Sale"],
 564| ];
 565| 
 566| /** Flattened upload order (Group 1 → 2 → 3). */
 567| export const CCRS_UPLOAD_ORDER: readonly CcrsRetailerFileType[] = CCRS_UPLOAD_GROUPS.flat();
 568| 
 569| /** The upload group number (1-based) for a file type. */
 570| export function uploadGroupOf(type: CcrsRetailerFileType): number {
 571|   for (let i = 0; i < CCRS_UPLOAD_GROUPS.length; i += 1) {
 572|     if (CCRS_UPLOAD_GROUPS[i].includes(type)) return i + 1;
 573|   }
 574|   return 0;
 575| }
 576| 
 577| // ---------------------------------------------------------------------------
 578| // Formatting helpers (kept consistent with ccrs-sales.ts)
 579| // ---------------------------------------------------------------------------
 580| 
 581| /** Thrown when a value cannot be written into a CCRS cell losslessly. */
 582| export class CcrsEncodeError extends Error {
 583|   constructor(message: string) {
 584|     super(message);
 585|     this.name = "CcrsEncodeError";
 586|   }
 587| }
 588| 
 589| /** True when a value holds a CR or LF (pre-flight E38 withholds such rows). */
 590| export function ccrsHasLineBreak(v: unknown): boolean {
 591|   return v != null && /[\r\n]/.test(String(v));
 592| }
 593| 
 594| /**
 595|  * S-09b — WHAT CCRS'S UPLOAD READER ACTUALLY DOES (observed, PREprod run
 596|  * P20261005A, evidence docs/ccrs-bible/evidence/P20261005A/):
 597|  *
 598|  * We sent `"P20261005A Smith, Jane Fidelity - 1g"` (RFC 4180: comma inside a
 599|  * quoted cell). CCRS echoed the row back cut at that comma — `"P20261005A
 600|  * Smith` | ` Jane Fidelity - 1g"` — every later value one column to the right,
 601|  * and rejected it "Operation is invalid must be Insert, Update or Delete"
 602|  * (the Operation column received the shifted, blank UpdatedDate).
 603|  * Exactly the 3 rows with a comma failed (C1/C4 had one in Description, C7 in
 604|  * Name); the 5 rows without one raised no error. So the reader splits every
 605|  * line on EVERY comma and does not honour CSV quoting. Consequences:
 606|  *   - a comma can never be carried in any CCRS cell (E42);
 607|  *   - wrapping a cell in quotes does not protect anything and the quote marks
 608|  *     themselves would reach CCRS as data, so we never add quotes;
 609|  *   - a `"` that is part of the value is carried as-is: PREprod P20261006A
 610|  *     (P-04b, 28/28 files Success, evidence docs/ccrs-bible/evidence/
 611|  *     P20261006A/) accepted Product/Inventory rows whose names hold a `"`
 612|  *     and accepted Inventory rows that referenced those names, so the
 613|  *     former E43 hold is lifted (S-09c, U-44 CLOSED; stored bytes U-44b).
 614|  */
 615| export type CcrsUnencodableReason = "line break" | "comma";
 616| 
 617| /** Why a value cannot be written into a CCRS cell, or null when it can. */
 618| export function ccrsUnencodableReason(v: unknown): CcrsUnencodableReason | null {
 619|   if (v == null) return null;
 620|   const s = String(v);
 621|   if (/[\r\n]/.test(s)) return "line break";
 622|   if (s.includes(",")) return "comma";
 623|   return null;
 624| }
 625| 
 626| /**
 627|  * Free-text columns: never a join key (Inventory joins Product by Name, Strain
 628|  * by Strain, Area by Area [G L0550-L0583]; nothing joins on these), so a comma
 629|  * in them is REWRITTEN (`,` → `;`, same length, so
 630|  * the 250-character clamp is unaffected) and reported as a warning (E44),
 631|  * instead of holding back the whole product. Join keys, ids, names and dates
 632|  * are never rewritten — a row with a comma there is withheld. A `"` is sent
 633|  * unchanged everywhere (S-09c, PREprod P20261006A).
 634|  */
 635| export const CCRS_FREE_TEXT_COLUMNS: Partial<Record<CcrsRetailerFileType, readonly string[]>> = {
 636|   Product: ["Description"],
 637|   InventoryAdjustment: ["AdjustmentDetail"],
 638| };
 639| 
 640| /** The disclosed free-text rewrite: `,` → `;`. Nothing else changes (a `"` is kept, S-09c). */
 641| export function ccrsFreeText(v: string): string {
 642|   return v.replace(/,/g, ";");
 643| }
 644| 
 645| export type CcrsWithheldRow = { label: string; column: string; value: string; reason: CcrsUnencodableReason };
 646| export type CcrsRewrittenCell = { label: string; column: string; before: string; after: string };
 647| 
 648| /**
 649|  * S-09 E38 + S-09b E42/E44 (+ S-09c: E43 retired): make rows safe for CCRS's comma-split reader.
 650|  * PURE. Every builder calls this immediately before assembleCcrsFile, so the
 651|  * encoder's throw is a tripwire that production never reaches.
 652|  *   1. free-text columns (CCRS_FREE_TEXT_COLUMNS) get `,` rewritten and
 653|  *      each rewrite is reported (E44, warning);
 654|  *   2. a row still holding a line break or comma in ANY cell is
 655|  *      withheld and reported with the first offending column (E38/E42).
 656|  * Withheld rows are reported, never silently dropped (Part 05 D-12). `label`
 657|  * is the operator-facing handle for the fix-link.
 658|  */
 659| export function withholdUnencodableRows(
 660|   rows: string[][],
```

`src/lib/compliance/ccrs-batch-core.ts` L776-L830 — verifyCcrsFile header checks

```ts
 776|   const [yyyy, mm, dd] = key.split("-");
 777|   return `${mm}/${dd}/${yyyy}`;
 778| }
 779| 
 780| /**
 781|  * YYYYMMDDHHMMSS timestamp for the file name, in the **Pacific** wall clock.
 782|  *
 783|  * CCRS bible slice S-01 / gap N-05. The LCB FAQ is explicit:
 784|  *   "the file name should be referenced in PST"   [FAQ L0075]
 785|  * and the naming convention itself is
 786|  *   UploadType_LicenseNumber_YYYYMMDDHHMMSS       [G L0046]
 787|  *
 788|  * This used `getUTC*`. A batch generated after ~5 PM Pacific was therefore named
 789|  * with TOMORROW's date while the file's own `SubmittedDate` row (ccrsDate, which
 790|  * has always been Pacific) said today — two different days inside one upload,
 791|  * and a file name that disagrees with the week it belongs to.
 792|  *
 793|  * DST is handled by the shared Intl-based helper (`pacificParts`), so PST/PDT
 794|  * resolve correctly for any instant; no fixed offset is used anywhere.
 795|  */
 796| export function ccrsFileStamp(now: Date = new Date()): string {
 797|   const t = pacificParts(now); // America/Los_Angeles wall clock
 798|   const p = (n: number, w = 2) => String(n).padStart(w, "0");
 799|   return (
 800|     `${t.year}${p(t.month)}${p(t.day)}` + `${p(t.hour)}${p(t.minute)}${p(t.second)}`
 801|   );
 802| }
 803| 
 804| /**
 805|  * Build the CCRS file name.
 806|  *   Licensees:   UploadType_LicenseNumber_YYYYMMDDHHMMSS.csv
 807|  * When the license number is blank we substitute LICENSE so the shape is clear.
 808|  */
 809| export function ccrsFileName(
 810|   type: CcrsRetailerFileType,
 811|   licenseNumber: string,
 812|   now: Date = new Date(),
 813| ): string {
 814|   const lic = (licenseNumber ?? "").trim() || "LICENSE";
 815|   return `${type}_${lic}_${ccrsFileStamp(now)}.csv`;
 816| }
 817| 
 818| /**
 819|  * Assemble a full CCRS file from data rows.
 820|  * Row 1: SubmittedBy,<value>
 821|  * Row 2: SubmittedDate,<MM/DD/YYYY>
 822|  * Row 3: NumberRecords,<count>   (MUST equal data-row count exactly)
 823|  * Row 4: the column header row
 824|  * Rows 5+: data rows
 825|  */
 826| export function assembleCcrsFile(opts: {
 827|   type: CcrsRetailerFileType;
 828|   submittedBy: string;
 829|   submittedDate?: Date;
 830|   rows: string[][];
```

## C. Identifiers — `src/lib/compliance/ccrs-identifiers.ts`

`src/lib/compliance/ccrs-identifiers.ts` L30-L60 — sanitizeExternalId — replaces every non-alphanumeric run with '-' (would alter a vendor-issued id containing '_' or '.'); validateExternalId

```ts
  30|  *    examiner: periods are "your choice" and ids are text up to 100 [G L0224].
  31|  *    Rewriting "." to "-" produces an id CCRS has never seen, and every Sale
  32|  *    row against it fails "Invalid InventoryExternalIdentifier".
  33|  *  • MINTING. Only a brand-new lot that has never been filed gets a minted id
  34|  *    (`mintExternalId`, Greenway's [A-Za-z0-9-] convention).
  35|  *
  36|  * Everything here is PURE (no I/O), so it's unit-testable and importable anywhere.
  37|  */
  38| 
  39| export const CCRS_EXTERNAL_ID_MAX = 100;
  40| 
  41| /**
  42|  * Sanitize an arbitrary string into a CCRS-safe external identifier:
  43|  *  • keep alphanumerics; map any other run to a single hyphen
  44|  *  • trim leading/trailing hyphens
  45|  *  • clamp to 100 chars
  46|  *
  47|  * CCRS says "alpha-numeric"; in practice hyphens are widely accepted and used by
  48|  * integrators for readable ids, so we allow a single hyphen as a separator but
  49|  * never anything else.
  50|  */
  51| export function mintExternalId(raw: string): string {
  52|   const cleaned = (raw ?? "")
  53|     .trim()
  54|     .replace(/[^A-Za-z0-9]+/g, "-")
  55|     .replace(/^-+|-+$/g, "");
  56|   return cleaned.slice(0, CCRS_EXTERNAL_ID_MAX);
  57| }
  58| 
  59| /**
  60|  * @deprecated S-10: use `mintExternalId` for NEW ids only. Never call this on an
```

`src/lib/compliance/ccrs-identifiers.ts` L215-L262 — deriveInventoryExternalId (explicit → lot_code → pos_product_key → LOT-<id>) and resolveSaleInventoryExternalId

```ts
 215|         problems.push({
 216|           code: "duplicate_sale_detail",
 217|           saleExternalId,
 218|           detail: `SaleDetailExternalIdentifier "${d}" appears more than once in this sale`,
 219|         });
 220|       }
 221|       seen.add(d);
 222|     }
 223|     // SaleType / SaleDate consistency across the sale.
 224|     const types = new Set(group.map((l) => (l.saleType ?? "").trim()).filter(Boolean));
 225|     if (types.size > 1) {
 226|       problems.push({
 227|         code: "sale_type_mismatch",
 228|         saleExternalId,
 229|         detail: `mixed SaleType values in one sale: ${Array.from(types).join(", ")}`,
 230|       });
 231|     }
 232|     const dates = new Set(group.map((l) => (l.saleDate ?? "").trim()).filter(Boolean));
 233|     if (dates.size > 1) {
 234|       problems.push({
 235|         code: "sale_date_mismatch",
 236|         saleExternalId,
 237|         detail: `mixed SaleDate values in one sale: ${Array.from(dates).join(", ")}`,
 238|       });
 239|     }
 240|   }
 241|   return problems;
 242| }
 243| 
 244| export type LotIdentitySource = {
 245|   /** Persisted canonical id, if we've already assigned one. Always preferred. */
 246|   ccrs_inventory_external_id?: string | null;
 247|   /** The POS product key (= menu_items.source_item_id = order_lines.product_id). */
 248|   pos_product_key?: string | null;
 249|   /** Vendor/manifest lot code. */
 250|   lot_code?: string | null;
 251|   /** Stable DB primary key as a last resort. */
 252|   id?: string | null;
 253| };
 254| 
 255| /**
 256|  * S-10: the id ASSIGNED to a lot, or null. Never mints.
 257|  *
 258|  * Every CCRS file that names an existing lot (Inventory.csv, Sale.csv,
 259|  * InventoryAdjustment.csv) must carry the id that lot was filed under, so an
 260|  * export may only READ the stored id. Returns null when none is stored; the
 261|  * caller withholds the row (E3_EXTERNAL_ID_UNASSIGNED) rather than inventing
 262|  * an id CCRS has never seen.
```

## D. Week / ledger

`src/lib/compliance/ccrs-week-core.ts` L78-L140 — weekFromStart (due = end+1), lastCompletedWeek, WeekStatus, weekDeadline

```ts
  78|   /** Stable key, `W-YYYY-MM-DD` of the week-start Sunday (calendar-compatible). */
  79|   key: string;
  80| };
  81| 
  82| /** The Sunday on/before the given date. PURE. */
  83| export function weekStartFor(dateIso: string): string {
  84|   return addDaysIso(dateIso, -isoWeekday(dateIso));
  85| }
  86| 
  87| /** Build the CcrsWeek whose start-Sunday is `startIso` (must be a Sunday). PURE. */
  88| export function weekFromStart(startIso: string): CcrsWeek {
  89|   const start = weekStartFor(startIso); // normalize defensively
  90|   const end = addDaysIso(start, 6);
  91|   return { start, end, due: addDaysIso(end, 1), key: `W-${start}` };
  92| }
  93| 
  94| /** The week CONTAINING `dateIso` (may still be in progress). PURE. */
  95| export function weekContaining(dateIso: string): CcrsWeek {
  96|   return weekFromStart(weekStartFor(dateIso));
  97| }
  98| 
  99| /**
 100|  * The most recently COMPLETED Sun–Sat week as of `todayIso` — the week whose
 101|  * report is currently owed. On a Sunday this is the week that ended yesterday
 102|  * (its report is due TODAY). PURE.
 103|  */
 104| export function lastCompletedWeek(todayIso: string): CcrsWeek {
 105|   return weekFromStart(addDaysIso(weekStartFor(todayIso), -7));
 106| }
 107| 
 108| /** `W-YYYY-MM-DD` key → CcrsWeek (null when malformed). PURE. */
 109| export function weekFromKey(key: string): CcrsWeek | null {
 110|   if (!/^W-\d{4}-\d{2}-\d{2}$/.test(key)) return null;
 111|   const start = key.slice(2);
 112|   if (parseIsoDate(start) === null || isoWeekday(start) !== 0) return null;
 113|   return weekFromStart(start);
 114| }
 115| 
 116| // ── Week status ─────────────────────────────────────────────────────────────
 117| 
 118| /**
 119|  * How a completed week was resolved. Per the LCB FAQ, a week with no new
 120|  * activity requires NO upload — but recording that someone VERIFIED there was
 121|  * nothing to report is what makes the ledger audit-defensible.
 122|  */
 123| export type WeekResolution = "submitted" | "nothing_to_report";
 124| 
 125| export type WeekStatus =
 126|   | "in_progress" // the week is still running (its report isn't owed yet)
 127|   | "open" // completed, before the due day (early submission window)
 128|   | "due_today" // today IS the due Sunday and the week is unresolved
 129|   | "overdue" // past the due Sunday and unresolved
 130|   | "submitted" // resolved: files uploaded to CCRS
 131|   | "nothing_to_report" // resolved: verified no new activity that week
 132|   | "before_start" // S-12d: ends before the owner's start date (not this system's to file)
 133|   | "dismissed"; // S-12d: checked off with a written reason (obligation_waivers)
 134| 
 135| export type WeekDeadline = {
 136|   week: CcrsWeek;
 137|   status: WeekStatus;
 138|   /** Signed days from today to the due date (negative once overdue). */
 139|   daysUntilDue: number;
 140|   resolution: WeekResolution | null;
```

`src/lib/compliance/ccrs-week-core.ts` L213-L260 — ReminderStage + planWeeklyReminders

```ts
 213|     (w) => w.status === "open" || w.status === "due_today" || w.status === "overdue",
 214|   );
 215|   // Oldest (most-negative daysUntilDue) first.
 216|   const mostUrgent =
 217|     unresolved.length > 0
 218|       ? unresolved.reduce((a, b) => (b.daysUntilDue < a.daysUntilDue ? b : a))
 219|       : null;
 220|   const overdueCount = weeks.filter((w) => w.status === "overdue").length;
 221| 
 222|   const beforeStartCount = weeks.filter((w) => w.status === "before_start").length;
 223|   const dismissedCount = weeks.filter((w) => w.status === "dismissed").length;
 224| 
 225|   return {
 226|     current,
 227|     weeks,
 228|     mostUrgent,
 229|     overdueCount,
 230|     allClear: unresolved.length === 0,
 231|     beforeStartCount,
 232|     dismissedCount,
 233|   };
 234| }
 235| 
 236| // ── Reminder planner ────────────────────────────────────────────────────────
 237| 
 238| /**
 239|  * The reminder cadence the owner asked for ("no way we could ever miss the
 240|  * upload deadlines"). Evaluated once per day (cron) against Pacific `todayIso`:
 241|  *   • thursday_heads_up — Thursday of the in-progress week: deadline preview.
 242|  *   • saturday_wrap     — Saturday: the reporting week closes tonight.
 243|  *   • saturday_night    — GW-110: Saturday evening, a second nudge.
 244|  *   • sunday_noon       — GW-110: noon of the due Sunday while still unresolved.
 245|  *   • sunday_due        — the due Sunday while the owed week is unresolved.
 246|  *   • overdue_daily     — EVERY day after the due date while unresolved.
 247|  * Each reminder carries a dedupe key so a re-run cron can never double-send.
 248|  */
 249| export type ReminderStage = "thursday_heads_up" | "saturday_wrap" | "saturday_night" | "sunday_due" | "sunday_noon" | "overdue_daily";
 250| 
 251| export type PlannedReminder = {
 252|   stage: ReminderStage;
 253|   /** Week the reminder is about. */
 254|   weekKey: string;
 255|   /** Unique send-once key. overdue_daily includes the date so it repeats daily. */
 256|   dedupeKey: string;
 257|   /** Plain-language subject line seed. */
 258|   subject: string;
 259|   /** Plain-language body seed (the sender may add links/formatting). */
 260|   body: string;
```

`src/lib/compliance/ccrs-week-store.ts` L40-L157 — listWeekSubmissions, getWeekResolutions, getWeeklyOverview, resolveWeek, unresolveWeek, setWeekErrorStatus

```ts
  40|   notes: string | null;
  41| };
  42| 
  43| const ROW_COLUMNS =
  44|   "id, week_key, week_start, week_end, due_date, resolution, resolved_at, " +
  45|   "resolved_by_email, on_time, files_json, total_records, error_status, error_notes, notes";
  46| 
  47| /** Recent ledger rows, newest week first. */
  48| export async function listWeekSubmissions(limit = 12): Promise<WeekSubmissionRow[]> {
  49|   if (!isSupabaseServiceConfigured) return [];
  50|   try {
  51|     const admin = createSupabaseAdminClient();
  52|     const { data } = await admin
  53|       .from("ccrs_week_submissions")
  54|       .select(ROW_COLUMNS)
  55|       .order("week_start", { ascending: false })
  56|       .limit(Math.min(Math.max(limit, 1), 60));
  57|     return (data as WeekSubmissionRow[] | null) ?? [];
  58|   } catch {
  59|     return [];
  60|   }
  61| }
  62| 
  63| /** week_key → resolution map for the deadline engine. */
  64| export async function getWeekResolutions(lookbackWeeks = 8): Promise<Map<string, WeekResolution>> {
  65|   const out = new Map<string, WeekResolution>();
  66|   const rows = await listWeekSubmissions(Math.max(lookbackWeeks, 8));
  67|   for (const r of rows) out.set(r.week_key, r.resolution);
  68|   return out;
  69| }
  70| 
  71| /** The full weekly deadline picture as of today (Pacific). */
  72| export async function getWeeklyOverview(opts?: { lookbackWeeks?: number }): Promise<WeeklyOverview> {
  73|   const lookbackWeeks = opts?.lookbackWeeks ?? 4;
  74|   // S-12d: the first day of sales + written dismissals (fails safe: an
  75|   // unreadable context nags as before).
  76|   const [resolutions, ctx] = await Promise.all([getWeekResolutions(lookbackWeeks), getObligationContext()]);
  77|   return weeklyDeadlineOverview(pacificToday(), resolutions, { lookbackWeeks, ctx });
  78| }
  79| 
  80| /**
  81|  * GW-110: what was really uploaded for a week, from the CCRS outbox (the
  82|  * `ccrs.batch.emit` audit row names the week and its files). THROWS on a read
  83|  * error: a guess here would become the evidence shown to an inspector.
  84|  */
  85| export async function readWeekUpload(env: "preprod" | "prod", weekStart: string): Promise<WeekUpload> {
  86|   const admin = createSupabaseAdminClient();
  87|   const { data: emits, error } = await admin
  88|     .from("audit_logs")
  89|     .select("created_at, after_json")
  90|     .eq("action", "ccrs.batch.emit")
  91|     .eq("after_json->>env", env)
  92|     .eq("after_json->range->>0", weekStart)
  93|     .order("created_at", { ascending: true })
  94|     .limit(100);
  95|   if (error) throw new Error(`audit_logs: ${error.message}`);
  96|   const rows = (emits ?? []) as { created_at: string; after_json: { files?: { id?: string }[] } | null }[];
  97|   const idsOf = (r: (typeof rows)[number]) => (r.after_json?.files ?? []).map((f) => f.id ?? "").filter(Boolean);
  98|   const ids = [...new Set(rows.flatMap(idsOf))];
  99|   const byId = new Map<string, WeekEmission["files"][number]>();
 100|   for (let i = 0; i < ids.length; i += 100) {
 101|     const { data, error: fErr } = await admin
 102|       .from("ccrs_files")
 103|       .select("id, file_type, file_name, number_records, state, uploaded_at")
 104|       .in("id", ids.slice(i, i + 100));
 105|     if (fErr) throw new Error(`ccrs_files: ${fErr.message}`);
 106|     for (const f of (data ?? []) as { id: string; file_type: string; file_name: string; number_records: number | null; state: string; uploaded_at: string | null }[]) {
 107|       byId.set(f.id, { type: f.file_type, fileName: f.file_name, recordCount: f.number_records ?? 0, state: f.state, uploadedAt: f.uploaded_at });
 108|     }
 109|   }
 110|   return weekUpload(
 111|     rows.map((r) => ({ emittedAt: r.created_at, files: idsOf(r).flatMap((id) => byId.get(id) ?? []) })),
 112|     pacificDayKey,
 113|   );
 114| }
 115| 
 116| /**
 117|  * Resolve a week: record 'submitted' (with the generated files summary) or
 118|  * 'nothing_to_report'. Upserts on week_key so a correction overwrites the
 119|  * previous resolution rather than duplicating it.
 120|  */
 121| export async function resolveWeek(opts: {
 122|   weekKey: string;
 123|   resolution: WeekResolution;
 124|   byId: string | null;
 125|   byEmail: string | null;
 126|   files?: { type: string; fileName: string; recordCount: number }[];
 127|   totalRecords?: number;
 128|   notes?: string | null;
 129| }): Promise<{ ok: boolean; error?: string }> {
 130|   if (!isSupabaseServiceConfigured) return { ok: false, error: "Database is not configured." };
 131|   const week = weekFromKey(opts.weekKey);
 132|   if (!week) return { ok: false, error: "Invalid week key." };
 133|   // A week can only be resolved once it has COMPLETED (today past its end).
 134|   const today = pacificToday();
 135|   if (today <= week.end) {
 136|     return { ok: false, error: "This reporting week is still in progress — it can be resolved after Saturday." };
 137|   }
 138|   try {
 139|     const admin = createSupabaseAdminClient();
 140|     // GW-110: the day the files went up decides, not the day this is pressed.
 141|     const uploaded = opts.resolution === "submitted" ? (await readWeekUpload("prod", week.start)).uploadedDay : null;
 142|     const { error } = await admin.from("ccrs_week_submissions").upsert(
 143|       {
 144|         week_key: week.key,
 145|         week_start: week.start,
 146|         week_end: week.end,
 147|         due_date: week.due,
 148|         resolution: opts.resolution,
 149|         resolved_at: new Date().toISOString(),
 150|         resolved_by: opts.byId,
 151|         resolved_by_email: opts.byEmail,
 152|         on_time: weekOnTime(week.due, uploaded, today),
 153|         files_json: opts.resolution === "submitted" ? (opts.files ?? []) : null,
 154|         total_records: opts.resolution === "submitted" ? (opts.totalRecords ?? 0) : 0,
 155|         notes: opts.notes ?? null,
 156|       },
 157|       { onConflict: "week_key" },
```

## E. Triage / gate

`src/lib/compliance/ccrs-error-triage-core.ts` L40-L165 — Rule type + RULES table (needle substrings, first match wins) + ERROR_HINT + triageCcrsErrorEmail head

```ts
  40| 
  41| type Rule = {
  42|   id: string;
  43|   /** Lower-cased substrings; a line matches when it contains ANY of them. */
  44|   needles: string[];
  45|   severity: TriageSeverity;
  46|   meaning: string;
  47|   fixSteps: string[];
  48| };
  49| 
  50| /**
  51|  * Known CCRS error signatures (Upload User Guide + FAQ, verified in the Task W
  52|  * research doc). Order matters: first match wins per line.
  53|  */
  54| const RULES: Rule[] = [
  55|   {
  56|     id: "duplicate_strain",
  57|     needles: ["duplicate strain"],
  58|     severity: "benign",
  59|     meaning:
  60|       "The strain already exists in CCRS for this license. The LCB FAQ says this needs NO corrective action — the rest of the file still processes.",
  61|     fixSteps: [],
  62|   },
  63|   {
  64|     id: "duplicate_transfer",
  65|     needles: ["duplicate inventorytransfer"],
  66|     severity: "benign",
  67|     meaning:
  68|       "This transfer receipt was already recorded in CCRS (transfers are unique on insert). If the quantities matched what you meant to report, nothing further is needed.
  69|     fixSteps: [],
  70|   },
  71|   {
  72|     id: "strain_not_linked",
  73|     needles: ["strain name reported is not linked to the license"],
  74|     severity: "fixable",
  75|     meaning:
  76|       "An Inventory row references a strain CCRS doesn't have on file for license. Either the Strain.csv wasn't uploaded first (Group 1 before Group 2, ≥10 minutes apart)
  77|     fixSteps: [
  78|       "Check the strain spelling in Inventory.csv against Strain.csv — it must match character-for-character.",
  79|       "If the strain was never submitted, upload Strain.csv, wait 10+ minutes, then re-upload the corrected Inventory.csv.",
  80|       "Regenerate the batch here so NumberRecords matches the corrected row count.",
  81|     ],
  82|   },
  83|   {
  84|     id: "name_required",
  85|     needles: ["name is required"],
  86|     severity: "fixable",
  87|     meaning: "A required Name field (e.g. Area.Name) was blank in one or more rows.",
  88|     fixSteps: [
  89|       "Open the flagged file and fill in the missing Name value(s).",
  90|       "Re-upload the corrected file with the SAME external identifiers and a matching NumberRecords header.",
  91|     ],
  92|   },
  93|   {
  94|     id: "bad_category_type",
  95|     needles: ["invalid inventorycategory", "invalid inventory category", "inventorytype combination"],
  96|     severity: "fixable",
  97|     meaning:
  98|       "A Product row pairs an InventoryCategory with an InventoryType that isn't allowed (Table 2 of the Upload User Guide — e.g. EndProduct must use types like Usable Ca
  99|     fixSteps: [
 100|       "Fix the InventoryCategory/InventoryType pair on the flagged Product row(s) per Table 2.",
 101|       "Re-upload Product.csv, wait 10+ minutes, then re-upload any dependent Inventory.csv rows.",
 102|     ],
 103|   },
 104|   {
 105|     id: "from_inventory_invalid",
 106|     needles: ["invalid frominventoryexternalidentifier", "frominventoryexternalidentifier"],
 107|     severity: "fixable",
 108|     meaning:
 109|       "A transfer receipt references the SELLER's inventory identifier, but CCRS can't find it — usually the supplier hasn't filed their own Inventory/Sale report yet.",
 110|     fixSteps: [
 111|       "Verify the FromInventoryExternalIdentifier against the seller's manifest/paperwork.",
 112|       "Contact the supplier and ask when they filed their CCRS report; re-upload the transfer AFTER they have.",
 113|       "If the supplier confirms they filed and it still fails, escalate to examiner@lcb.wa.gov with the CSV + the error email.",
 114|     ],
 115|   },
 116|   {
 117|     id: "duplicate_sale",
 118|     needles: ["duplicate sale for licensee", "duplicate sale"],
 119|     severity: "fixable",
 120|     meaning:
 121|       "Rows share a SaleExternalIdentifier without unique SaleDetailExternalIdentifiers (or the ticket was already reported). One ticket = one SaleExternalIdentifier; eve
 122|     fixSteps: [
 123|       "Check whether this sale was already reported in a previous week — if so, no re-upload is needed.",
 124|       "Otherwise make every line's SaleDetailExternalIdentifier unique (keep the shared SaleExternalIdentifier) and re-upload.",
 125|     ],
 126|   },
 127|   {
 128|     id: "excise_not_37pct",
 129|     needles: ["excise tax does not equal 37%", "excisetax does not equal 37%"],
 130|     severity: "fixable",
 131|     meaning:
 132|       "CCRS recomputed 37% of the printed row (Quantity x UnitPrice - Discount, rounded to the cent) and it did not equal CannabisExciseTax. Seen 2026-11-10 in PREprod: 1
 133|     fixSteps: [
 134|       "Apply the error file so the refused rows are marked refused.",
 135|       "Re-send only the refused rows (CCRS files panel: Re-send refused rows). The exporter now prints UnitPrice and Discount so the row total is exactly the taxed amount
 136|     ],
 137|   },
 138|   {
 139|     id: "excise_zero_nonmedical",
 140|     needles: ["only medical sales can be 0", "only medical sales can be $0"],
 141|     severity: "fixable",
 142|     meaning:
 143|       "A non-medical sale row reported $0 cannabis excise tax. Excise must equal 37% of unit price for every retail sale; ONLY SaleType=RecreationalMedical rows (DOH-veri
 144|     fixSteps: [
 145|       "If the sale was NOT a verified medical exemption: correct the excise to 37% of the unit price and re-upload.",
 146|       "If it WAS a valid medical sale: set SaleType=RecreationalMedical (both tax columns $0.00) and confirm the inventory row was reported IsMedical=TRUE.",
 147|     ],
 148|   },
 149|   {
 150|     id: "number_records_mismatch",
 151|     needles: ["numberrecords", "number of records"],
 152|     severity: "fixable",
 153|     meaning:
 154|       "The NumberRecords value in the file's header doesn't equal the actual data-row count, so CCRS rejected the whole file.",
 155|     fixSteps: [
 156|       "Regenerate the file from the Command Center — the generator always writes a matching NumberRecords — rather than hand-editing.",
 157|       "If you hand-edited the CSV, recount the data rows (exclude the 3 header rows) and fix the header, then re-upload.",
 158|     ],
 159|   },
 160|   {
 161|     id: "quarantine",
 162|     needles: ["quarantine"],
 163|     severity: "fixable",
 164|     meaning:
 165|       "A sale references inventory sitting in a quarantine area. Cannabis products should never be in quarantine areas (IsQuarantine=TRUE is only for imported CBD awaitin
```

`src/lib/compliance/ccrs-error-triage-core.ts` L226-L280 — LCB_CONTACTS + buildExaminerDraft

```ts
 226|         `${unrecognized.length} line(s) look like errors but match no known pattern — if you can't resolve them, send the escalation draft to examiner@lcb.wa.gov with the
 227|       );
 228|     }
 229|     summary = parts.join(" ");
 230|   }
 231| 
 232|   return { findings, unrecognized, needsAction, suggestEscalation, summary };
 233| }
 234| 
 235| // ── Examiner escalation draft (DRAFTS-ONLY) ──────────────────────────────────
 236| 
 237| export const LCB_CONTACTS = {
 238|   examiner: "examiner@lcb.wa.gov",
 239|   serviceDesk: "servicedesk@lcb.wa.gov",
 240|   taxes: "cannabistaxes@lcb.wa.gov",
 241|   enforcement: "cannabisenf@lcb.wa.gov",
 242|   endorsement: "cannabisendorsement@lcb.wa.gov",
 243| } as const;
 244| 
 245| export type ExaminerDraft = {
 246|   to: string;
 247|   subject: string;
 248|   body: string;
 249| };
 250| 
 251| /**
 252|  * Build the examiner escalation email as a DRAFT (never sent automatically —
 253|  * standing drafts-only rule). The owner attaches the CSV and forwards the
 254|  * original CCRS error email per the LCB workflow.
 255|  */
 256| export function buildExaminerDraft(opts: {
 257|   licenseNumber: string;
 258|   licenseeName: string;
 259|   weekStart: string; // ISO
 260|   weekEnd: string; // ISO
 261|   fileTypes: string[];
 262|   errorExcerpt: string;
 263|   contactEmail?: string;
 264| }): ExaminerDraft {
 265|   const files = opts.fileTypes.length > 0 ? opts.fileTypes.join(", ") : "(files not specified)";
 266|   const excerpt = opts.errorExcerpt.trim().slice(0, 1500);
 267|   const subject = `CCRS upload error assistance — license ${opts.licenseNumber} — week ${opts.weekStart} to ${opts.weekEnd}`;
 268|   const body = [
 269|     "Hello,",
 270|     "",
 271|     `We are ${opts.licenseeName} (license ${opts.licenseNumber}). We received an error notification after our weekly CCRS upload covering ${opts.weekStart} through ${opts
 272|     "",
 273|     "Error message received:",
 274|     "----------------------------------------",
 275|     excerpt || "(paste the CCRS error text here)",
 276|     "----------------------------------------",
 277|     "",
 278|     "The original CSV file(s) are attached, and the CCRS error email is forwarded with this message. Could you please advise how to correct and resubmit?",
 279|     "",
 280|     "Thank you,",
```

`src/lib/compliance/ccrs-submit-gate-core.ts` L60-L148 — defaultClassifyWarning + assertCcrsBatchSubmittable + verdictSummary

```ts
  60|   /** where this issue came from, for the report. */
  61|   source: "sync" | "verifier" | "file-warning";
  62| };
  63| 
  64| export type CcrsSubmitVerdict = {
  65|   submittable: boolean;
  66|   errorCount: number;
  67|   warningCount: number;
  68|   errors: GateIssue[];
  69|   warnings: GateIssue[];
  70|   /**
  71|    * R74 S39: records HELD BACK. Their rows were left out of the files (so the
  72|    * files are correct without them); they wait until fixed and are reported
  73|    * by a later batch. They never block the good records.
  74|    */
  75|   held: GateIssue[];
  76|   heldCount: number;
  77|   /** All issues (errors, then held, then warnings) for a single ordered report. */
  78|   issues: GateIssue[];
  79| };
  80| 
  81| /**
  82|  * R74 S39 (owner, Round 19): "we can not be blocked from reporting to the
  83|  * state ... we cant block good records from being uploaded". Each code below
  84|  * is raised ONLY for rows the builder already LEFT OUT of every file, so the
  85|  * files are complete and correct without them; CCRS accepts row by row
  86|  * (U-17 CLOSED FALSE). Every other error still blocks: it means a row IN a
  87|  * file would be rejected, or the whole batch is unsafe (license, E53).
  88|  * R74 S42: E9, E11, an unknown type (E57), ledger duplicates (E59) and rows
  89|  * the verifier / ledger self-check refuse (E60) are held back too.
  90|  */
  91| export const HELD_BACK_CODES: ReadonlySet<string> = new Set([
  92|   "E3_EXTERNAL_ID_UNASSIGNED",
  93|   "E7_TOTALCOST_ZERO",
  94|   "E8_ONHAND_GT_INITIAL",
  95|   "E38_FIELD_HAS_LINE_BREAK",
  96|   "E42_FIELD_HAS_COMMA",
  97|   "E41_LEDGER_WITHHELD",
  98|   "E49_SALE_LINE_ALREADY_HELD",
  99|   "E52_CULTIVERA_LOT_NOT_ON_RECORD",
 100|   "E56_EVENT_ROW_LOT_HELD",
 101|   "E14_TRANSFER_FIELD_MISSING",
 102|   "E14_TRANSFER_VENDOR_ID_UNKNOWN",
 103|   "E14_TRANSFER_SAME_LICENSE",
 104|   "E14_TRANSFER_QUANTITY",
 105|   // R74 S42 (owner, Round 22): "remove all blockers ... the records we have
 106|   // that are factual are able to be uploaded no matter what". Each of these
 107|   // now LEAVES its rows (and every row that would name them) out of the files.
 108|   "E9_UNITWEIGHT_ZERO_USABLE",
 109|   "E11_STRAIN_NAME_RESERVED",
 110|   "E57_PRODUCT_TYPE_UNKNOWN",
 111|   "E46_AREA_LEDGER",
 112|   "E59_LEDGER_DUPLICATE_HELD",
 113|   "E60_ROW_REFUSED_HELD",
 114|   // W-3: an adjustment whose CCRS state is unproven (or the ledger could not
 115|   // be read) is left out of InventoryAdjustment.csv and owed. (E61 in-flight
 116|   // holds are advisory warnings: those rows were sent, they are not owed.)
 117|   "E62_ADJUSTMENT_LEDGER",
 118|   // C1: a transfer correction waiting for the owner's approval is left out of
 119|   // InventoryTransfer.csv (CCRS keeps the accepted values) and owed.
 120|   "E63_TRANSFER_CORRECTION_PENDING",
 121|   // P-F: a lot with no strain anywhere is left out of Inventory.csv and owed.
 122|   "E64_INVENTORY_NO_STRAIN",
 123|   "E66_SALE_LINE_LEFT_OUT",
 124| ]);
 125| 
 126| /** True when an error-severity issue only describes rows left out of the files. */
 127| export function isHeldBack(i: { severity: GateSeverity; code?: string }): boolean {
 128|   return i.severity === "error" && !!i.code && HELD_BACK_CODES.has(i.code);
 129| }
 130| 
 131| /**
 132|  * S-17a: the ONE mapping from a builder sync issue to gate input. Every caller
 133|  * (hub page, compliance report, batch-export route) uses this instead of a
 134|  * hand-written `{severity, file, message, count}` literal — that literal is
 135|  * exactly how the 2026-10-19 hub lost the rows of "17 lot(s) were left out"
 136|  * (Part 17 §C.4 defect 1). A source test pins that no caller maps by hand.
 137|  */
 138| export function toGateInput(s: {
 139|   severity: GateSeverity;
 140|   file: string;
 141|   message: string;
 142|   count?: number;
 143|   code?: string;
 144|   specPin?: string;
 145|   rows?: readonly DisplayRow[];
 146| }): GateIssueInput {
 147|   return {
 148|     severity: s.severity,
```

## F. Adjustments & sale corrections

`src/lib/compliance/ccrs-inventory-adjustment-core.ts` L28-L135 — CCRS_ADJUSTMENT_REASONS, mapAdjustmentReason (return→Other; comment says detail REQUIRED), isReportableAdjustment, adjustmentDetail (returns '' for null — E13)

```ts
  28|   submittedBy: string;
  29| };
  30| 
  31| // ---------------------------------------------------------------------------
  32| // Reason mapping — internal reason → CCRS AdjustmentReason (valid values only)
  33| // ---------------------------------------------------------------------------
  34| 
  35| /** The exact set of AdjustmentReason values CCRS accepts. */
  36| export const CCRS_ADJUSTMENT_REASONS = [
  37|   "Destruction",
  38|   "Reconciliation",
  39|   "Lost",
  40|   "Seizure",
  41|   "Theft",
  42|   "ReturnedLabSample",
  43|   "Other",
  44| ] as const;
  45| export type CcrsAdjustmentReason = (typeof CCRS_ADJUSTMENT_REASONS)[number];
  46| 
  47| /**
  48|  * Map an internal adjustment reason to a valid CCRS AdjustmentReason.
  49|  *
  50|  *   receive       → (not exported — additions are reported via Inventory.csv)
  51|  *   destruction   → Destruction
  52|  *   count         → Reconciliation   (cycle-count variance correction)
  53|  *   shrink        → Lost
  54|  *   damage        → Lost
  55|  *   sample        → ReturnedLabSample (lab/QA sample pulled from sellable stock)
  56|  *   recall        → Destruction       (recalled product is destroyed)
  57|  *   return        → Other             (customer return add-back; detail REQUIRED)
  58|  *   theft         → Theft
  59|  *   seizure       → Seizure
  60|  *   other / *     → Other
  61|  */
  62| export function mapAdjustmentReason(internal: string): CcrsAdjustmentReason {
  63|   switch ((internal ?? "").trim().toLowerCase()) {
  64|     case "destruction":
  65|       return "Destruction";
  66|     case "count":
  67|       return "Reconciliation";
  68|     case "shrink":
  69|     case "damage":
  70|       return "Lost";
  71|     case "sample":
  72|       return "ReturnedLabSample";
  73|     // Task K: an EMPLOYEE trade sample (WAC 314-55-096) is reported to CCRS as
  74|     // an InventoryAdjustment with reason "Other" and a detail naming the
  75|     // employee (LCB-confirmed shape). It is NOT a returned lab sample.
  76|     case "employee_sample":
  77|       return "Other";
  78|     case "recall":
  79|       return "Destruction";
  80|     // Task Q: a CUSTOMER return (WAC 314-55-079(12)) adds quantity BACK to the
  81|     // inventory identifier. Per the LCB CCRS FAQ the sale identifier is deleted
  82|     // and the inventory identifier is "reported on an Inventory Adjustment as a
  83|     // return, with details" — 'Return' is not a valid AdjustmentReason, so the
  84|     // correct encoding is Other + a mandatory detail stating the ADD direction.
  85|     case "return":
  86|       return "Other";
  87|     case "theft":
  88|       return "Theft";
  89|     case "seizure":
  90|       return "Seizure";
  91|     default:
  92|       return "Other";
  93|   }
  94| }
  95| 
  96| /**
  97|  * Should this internal reason be exported to CCRS InventoryAdjustment at all?
  98|  * Positive deltas that represent RECEIVING are reported via Inventory.csv, not
  99|  * here, so we exclude `receive`. A zero-delta row is a no-op.
 100|  */
 101| export function isReportableAdjustment(internal: string, qtyDelta: number): boolean {
 102|   const r = (internal ?? "").trim().toLowerCase();
 103|   if (r === "receive") return false;
 104|   return qtyDelta !== 0;
 105| }
 106| 
 107| // ---------------------------------------------------------------------------
 108| // Formatting helpers
 109| // ---------------------------------------------------------------------------
 110| 
 111| /** MM/DD/YYYY for the Pacific calendar day (B3) — delegates to the shared,
 112|  * timezone-correct formatter so AdjustmentDate uses the WA business day. */
 113| export function mmddyyyy(iso: string | Date): string {
 114|   return ccrsDate(iso);
 115| }
 116| 
 117| /** S-09b: delegates to the shared CCRS encoder. CCRS splits on every comma
 118|  * and ignores quoting, so the encoder never adds quotes and throws on a comma
 119|  * or line break (the builder withholds/rewrites those first). A `"` is sent
 120|  * unchanged (S-09c, PREprod P20261006A). */
 121| export function cell(v: unknown): string {
 122|   return ccrsCell(v);
 123| }
 124| 
 125| /** Reported quantity is always the absolute magnitude of the change. */
 126| export function adjustmentQuantity(qtyDelta: number): string {
 127|   const n = Math.abs(Number(qtyDelta) || 0);
 128|   return Number.isInteger(n) ? String(n) : String(parseFloat(n.toFixed(4)));
 129| }
 130| 
 131| /** Clamp free-form detail to the CCRS 250-char limit. */
 132| export function adjustmentDetail(note: string | null | undefined): string {
 133|   return (note ?? "").replace(/\s+/g, " ").trim().slice(0, 250);
 134| }
 135| 
```

`src/lib/compliance/ccrs-inventory-adjustment-core.ts` L135-L235 — ADJUSTMENT_COLUMNS, mapAdjustmentRow, buildAdjustmentFile, makeAdjustmentFileName

```ts
 135| 
 136| // A5: the LIVE LCB InventoryAdjustment.csv template is 12 columns — the
 137| // per-adjustment unique `ExternalIdentifier` sits between AdjustmentDate and
 138| // CreatedBy and was previously missing (11 cols → CCRS rejection). This set now
 139| // matches ccrs-batch-core.CCRS_COLUMNS.InventoryAdjustment exactly.
 140| export const ADJUSTMENT_COLUMNS = [
 141|   "LicenseNumber",
 142|   "InventoryExternalIdentifier",
 143|   "AdjustmentReason",
 144|   "AdjustmentDetail",
 145|   "Quantity",
 146|   "AdjustmentDate",
 147|   "ExternalIdentifier",
 148|   "CreatedBy",
 149|   "CreatedDate",
 150|   "UpdatedBy",
 151|   "UpdatedDate",
 152|   "Operation",
 153| ] as const;
 154| 
 155| // ---------------------------------------------------------------------------
 156| // Row mapping (PURE)
 157| // ---------------------------------------------------------------------------
 158| 
 159| export type AdjustmentSourceRow = {
 160|   id: string;
 161|   qty_delta: number;
 162|   reason: string;
 163|   note: string | null;
 164|   created_at: string;
 165|   lot: {
 166|     id: string | null;
 167|     lot_code: string | null;
 168|     pos_product_key: string | null;
 169|     /** S-10: the id the lot was FILED under. Must be selected by the reader. */
 170|     ccrs_inventory_external_id?: string | null;
 171|   } | null;
 172| };
 173| 
 174| export type AdjustmentMapResult = {
 175|   row: string[] | null;
 176|   skipReason?: string;
 177| };
 178| 
 179| /** Map one internal adjustment row to a CCRS CSV row. PURE. */
 180| export function mapAdjustmentRow(
 181|   src: AdjustmentSourceRow,
 182|   license: CcrsLicenseLike,
 183| ): AdjustmentMapResult {
 184|   if (!isReportableAdjustment(src.reason, Number(src.qty_delta))) {
 185|     return { row: null, skipReason: `${src.reason} (not reportable)` };
 186|   }
 187| 
 188|   // S-10: the adjustment must reference the SAME id the Inventory row carries
 189|   // [G L1077-L1083] (Valid Values: Inventory.ExternalIdentifier) — the
 190|     // lot's assigned id first, byte-for-byte.
 191|   const externalId = deriveInventoryExternalId({
 192|     ccrs_inventory_external_id: src.lot?.ccrs_inventory_external_id ?? null,
 193|     lot_code: src.lot?.lot_code ?? null,
 194|     pos_product_key: src.lot?.pos_product_key ?? null,
 195|     id: src.lot?.id ?? null,
 196|   });
 197|   if (!externalId) {
 198|     return { row: null, skipReason: `adjustment ${src.id} has no resolvable inventory identifier` };
 199|   }
 200| 
 201|   // E13 [G L1111] "Inventory AdjustmentDetail missing". CCRS requires a
 202|   // free-text detail for reasons that carry no self-evident explanation
 203|   // (Other, Theft). Emitting the row without one gets the InventoryAdjustment
 204|   // file rejected, so withhold it behind the stable E13: prefix and let the
 205|   // I/O wrapper raise it as a CODED error instead of a generic skip (W16).
 206|   const ccrsReason = mapAdjustmentReason(src.reason);
 207|   const detail = adjustmentDetail(src.note);
 208|   if (adjustmentDetailRequired(ccrsReason) && !detail) {
 209|     return {
 210|       row: null,
 211|       skipReason: `${E13_SKIP_PREFIX} adjustment ${src.id} is reported as "${ccrsReason}" but has no detail note — CCRS requires one [G L1111]`,
 212|     };
 213|   }
 214| 
 215|   const date = mmddyyyy(src.created_at);
 216|   // A5: the per-adjustment ExternalIdentifier — unique + deterministic so
 217|   // re-generating the same range yields the same id (idempotent upload).
 218|   const adjustmentExternalId = sanitizeExternalId(`ADJ-${src.id}`);
 219|   const row = [
 220|     license.licenseNumber,
 221|     externalId,
 222|     ccrsReason,
 223|     detail,
 224|     adjustmentQuantity(Number(src.qty_delta)),
 225|     date,
 226|     adjustmentExternalId, // ExternalIdentifier (per-adjustment, unique)
 227|     license.submittedBy, // CreatedBy
 228|     date, // CreatedDate
 229|     license.submittedBy, // UpdatedBy
 230|     date, // UpdatedDate
 231|     "Insert", // Operation
 232|   ];
 233|   return { row };
 234| }
 235| 
```

`src/lib/compliance/ccrs-inventory-adjustment.ts` L45-L111 — buildCcrsInventoryAdjustmentCsv (DB read + skipReason warnings W16)

```ts
  45| 
  46| export type CcrsAdjustmentBuildResult = {
  47|   csv: string;
  48|   fileName: string;
  49|   recordCount: number;
  50|   skipped: number;
  51|   warnings: string[];
  52|   licenseNumber: string;
  53| };
  54| 
  55| /**
  56|  * Build the InventoryAdjustment.csv for adjustments created in [fromISO, toISO].
  57|  * Joins each adjustment to its lot for the external identifier.
  58|  */
  59| export async function buildCcrsInventoryAdjustmentCsv(
  60|   fromISO: string,
  61|   toISO: string,
  62|   /** GW-068: `ADJ-<id>` records earlier weeks held back, to try again. */
  63|   lateIds: readonly string[] = [],
  64| ): Promise<CcrsAdjustmentBuildResult> {
  65|   const license = await getCcrsLicenseSettings();
  66|   const result: CcrsAdjustmentBuildResult = {
  67|     csv: "",
  68|     fileName: makeAdjustmentFileName(license.licenseNumber),
  69|     recordCount: 0,
  70|     skipped: 0,
  71|     warnings: [],
  72|     licenseNumber: license.licenseNumber,
  73|   };
  74| 
  75|   if (!license.licenseNumber) {
  76|     result.warnings.push("License number is not set — set it on the Compliance tab before uploading.");
  77|   }
  78| 
  79|   if (!isSupabaseServiceConfigured) {
  80|     result.csv = buildAdjustmentFile([], license);
  81|     return result;
  82|   }
  83| 
  84|   const admin = createSupabaseAdminClient();
  85|   // R74 S39: paged. One read stopped at PostgREST's 1,000-row cap, so a week
  86|   // with more adjustments silently dropped the rest from the file.
  87|   let error: { message: string } | null = null;
  88|   const data = await pagedAll<unknown>(async (from, to) => {
  89|     if (error) return [];
  90|     const r = await admin
  91|       .from("inventory_adjustments")
  92|       .select(
  93|         "id, qty_delta, reason, note, created_at, lot:inventory_lots(id, lot_code, pos_product_key, ccrs_inventory_external_id)",
  94|       )
  95|       .gte("created_at", fromISO)
  96|       .lte("created_at", toISO)
  97|       .order("created_at", { ascending: true })
  98|       .order("id", { ascending: true })
  99|       .range(from, to);
 100|     if (r.error) error = r.error;
 101|     return (r.data as unknown[] | null) ?? [];
 102|   }, { concurrency: ADMIN_PAGED_CONCURRENCY });
 103| 
 104|   const loadErr = error as { message: string } | null; // assigned inside the pager
 105|   if (loadErr) {
 106|     result.warnings.push(`Could not load adjustments: ${loadErr.message}`);
 107|     result.csv = buildAdjustmentFile([], license);
 108|     return result;
 109|   }
 110| 
 111|   const late = [...new Set(lateIds.map((x) => /^ADJ-([0-9a-f-]{36})$/i.exec(x)?.[1]).filter((x): x is string => !!x))];
```

`src/lib/compliance/ccrs-sale-correction-core.ts` L80-L160 — mapSaleCorrectionRow (Delete full / Update partial), buildSaleCorrectionFile, makeSaleCorrectionFileName

```ts
  80| /** Pro-rate a whole-line money amount to a remaining quantity. */
  81| export function prorateLineMinor(lineMinor: number, remainingQty: number, originalQty: number): number {
  82|   if (!(originalQty > 0)) return 0;
  83|   const r = Math.max(0, Math.min(remainingQty, originalQty));
  84|   return Math.round((lineMinor * r) / originalQty);
  85| }
  86| 
  87| /** Map one customer-return correction to a CCRS Sale.csv row. PURE. */
  88| export function mapSaleCorrectionRow(
  89|   src: SaleCorrectionSource,
  90|   license: { licenseNumber: string; submittedBy: string },
  91| ): SaleCorrectionRowResult {
  92|   if (!src.saleExternalId || !src.saleDetailExternalId) {
  93|     return { row: null, skipReason: "missing original sale identifiers (required on Update/Delete)" };
  94|   }
  95|   if (!src.inventoryExternalId) {
  96|     return { row: null, skipReason: "missing InventoryExternalIdentifier (required on Update/Delete)" };
  97|   }
  98|   if (!(src.originalQuantity > 0) || !(src.returnQuantity > 0)) {
  99|     return { row: null, skipReason: "quantities must be positive" };
 100|   }
 101|   if (src.returnQuantity > src.originalQuantity) {
 102|     return { row: null, skipReason: "return quantity exceeds original quantity" };
 103|   }
 104| 
 105|   const remaining = src.originalQuantity - src.returnQuantity;
 106|   const isDelete = src.correctionOperation === "Delete" || remaining <= 0;
 107|   const qty = isDelete ? src.originalQuantity : remaining;
 108|   // D227: a partial Update must still satisfy CCRS's printed check,
 109|   // CannabisExciseTax == 37% of (Quantity x UnitPrice - Discount)
 110|   // [G L1374, L1377]. Pro-rating discount and excise SEPARATELY can break it
 111|   // by a cent (e.g. 3 x 12.30, excise 13.66, one returned: 2 x 12.30 - 0.00
 112|   // gives 9.10, pro-rated excise 9.11). So the remaining BASE is pro-rated
 113|   // once, Discount is what makes the row print that base, and excise is 37%
 114|   // of it. A line with no excise (medical, [G L1378]) keeps 0.
 115|   const originalBase = Math.max(0, src.unitPriceMinor * src.originalQuantity - src.discountMinor);
 116|   const remainingBase = prorateLineMinor(originalBase, remaining, src.originalQuantity);
 117|   const discount = isDelete ? src.discountMinor : Math.max(0, src.unitPriceMinor * qty - remainingBase);
 118|   const salesTax = isDelete ? src.salesTaxMinor : prorateLineMinor(src.salesTaxMinor, remaining, src.originalQuantity);
 119|   const excise = isDelete
 120|     ? src.exciseMinor
 121|     : src.exciseMinor > 0
 122|       ? Math.round((remainingBase * CCRS_EXCISE_RATE_BPS) / 10000)
 123|       : 0;
 124| 
 125|   const saleDate = ccrsDateLoose(src.saleDateISO);
 126|   // "Updated Date cannot be prior to Created Date" — clamp forward if needed
 127|   // (compared as Pacific calendar days, the granularity CCRS validates).
 128|   const returnedDate = ccrsDateLoose(src.returnedAtISO);
 129|   const updatedDate = dayNumber(returnedDate) < dayNumber(saleDate) ? saleDate : returnedDate;
 130| 
 131|   const row = [
 132|     license.licenseNumber, // LicenseNumber
 133|     "", // SoldToLicenseNumber (retail = blank)
 134|     src.inventoryExternalId, // InventoryExternalIdentifier
 135|     "", // PlantExternalIdentifier
 136|     src.saleType, // SaleType (must match the original Insert)
 137|     saleDate, // SaleDate (must match the original Insert)
 138|     String(qty), // Quantity (Delete: original; Update: REMAINING)
 139|     dollars(src.unitPriceMinor), // UnitPrice (unchanged per-unit)
 140|     dollars(discount), // Discount
 141|     dollars(salesTax), // RetailSalesTax
 142|     dollars(excise), // CannabisExciseTax
 143|     src.saleExternalId, // SaleExternalIdentifier (ORIGINAL)
 144|     src.saleDetailExternalId, // SaleDetailExternalIdentifier (ORIGINAL)
 145|     license.submittedBy, // CreatedBy
 146|     saleDate, // CreatedDate (original)
 147|     license.submittedBy, // UpdatedBy (required on corrections)
 148|     updatedDate, // UpdatedDate (>= CreatedDate)
 149|     isDelete ? "Delete" : "Update", // Operation
 150|   ];
 151|   return { row };
 152| }
 153| 
 154| /** Assemble the correction file (3-row header + Sale columns + rows). */
 155| export function buildSaleCorrectionFile(
 156|   rows: string[][],
 157|   license: { licenseNumber: string; submittedBy: string },
 158| ): string {
 159|   return assembleCcrsFile({ type: "Sale", submittedBy: license.submittedBy, rows });
 160| }
```

## G. Returns / disposition — `src/lib/inventory/disposition.ts`

`src/lib/inventory/disposition.ts` L455-L480 — createCustomerReturn contract (FAQ: 'sale identifier should be deleted … inventory identifier reported on an Inventory Adjustment as a return')

```ts
 455|  * database transaction (record_customer_return, migration 0308). A Destroy
 456|  * return's units are HELD on the lot (inventory_lots.held_qty): still on hand
 457|  * and in CCRS, never sellable (sale-lot-read, POS menu, sellability report).
 458|  * Before 0308 the old writes run and any failure undoes the add-back.
 459|  */
 460| export async function createCustomerReturn(
 461|   input: {
 462|     orderId: string;
 463|     orderLineId: string;
 464|     lotId?: string | null;
 465|     quantity: number;
 466|     disposition: CustomerReturnDisposition;
 467|     reason: string;
 468|     detail?: string | null;
 469|     refundMinor: number;
 470|     originalPackaging: boolean;
 471|     lotIdLegible: boolean;
 472|   },
 473|   actorId: string | null,
 474| ): Promise<{ ok: true; id: string; held: boolean; notice?: string } | { ok: false; error: string }> {
 475|   if (!isSupabaseServiceConfigured) {
 476|     return { ok: false, error: "Supabase service role not configured." };
 477|   }
 478|   const admin = createSupabaseAdminClient();
 479| 
 480|   // ── Load the original order + line ─────────────────────────────────────────
```

`src/lib/inventory/disposition.ts` L595-L630 — CCRS Sale-row snapshot + medical mirror

```ts
 595|             ccrs_inventory_external_id: string | null;
 596|             status: string;
 597|           }[]
 598|         | null) ?? [];
 599|     lotRow = candidates.find((c) => c.status !== "quarantine") ?? candidates[0] ?? null;
 600|     lotId = lotRow?.id ?? null;
 601|   }
 602|   if (!lotRow || !lotId) {
 603|     return {
 604|       ok: false,
 605|       error:
 606|         "The system couldn't tell which inventory lot this product came from. Pick the lot by hand (the lot number is printed on the package) so the returned item goes ba
 607|     };
 608|   }
 609| 
 610|   // ── Snapshot the CCRS Sale-row data for the correction file ───────────────
 611|   const inventoryExternalId = resolveSaleInventoryExternalId({
 612|     lineExplicit: l.ccrs_inventory_external_id,
 613|     // S-10: the correction must reference the id the lot was FILED under.
 614|     lotCanonical: deriveInventoryExternalId({
 615|       ccrs_inventory_external_id: lotRow.ccrs_inventory_external_id ?? null,
 616|       lot_code: lotRow.lot_code,
 617|       pos_product_key: lotRow.pos_product_key,
 618|       id: lotRow.id,
 619|     }),
 620|     posProductKey: lineLotKey,
 621|   }).value;
 622| 
 623|   const qty = Number(l.quantity) || 0;
 624|   const soldUnit = l.price_minor_units ?? 0; // tax-INCLUSIVE out-the-door unit
 625|   const regularUnit = l.regular_price_minor_units ?? soldUnit; // tax-INCLUSIVE
 626| 
 627|   // Medical + tax status mirror the Sale.csv builder (see ccrs-sales.ts).
 628|   let isMedical = false;
 629|   let salesExempt = false;
 630|   let exciseExempt = false;
```

`src/lib/inventory/disposition.ts` L675-L705 — postAddition 'return' + destroy branch

```ts
 675|   // D227: the SAME helper as the Sale.csv builder, so the snapshot restates
 676|   // exactly the money the Sale row printed, and Quantity x UnitPrice -
 677|   // Discount == base keeps CannabisExciseTax at 37% of the printed base
 678|   // [G L1374, L1377] on the Update / Delete correction too.
 679|   const money = ccrsSaleLineMoney({
 680|     soldUnitMinorUnits: soldUnit,
 681|     regularUnitMinorUnits: regularUnit,
 682|     quantity: qty,
 683|     isCannabis,
 684|     salesExempt,
 685|     exciseExempt,
 686|     combinedSalesRateBps: saleRates.combinedBps,
 687|     exciseRateBps: saleRates.exciseBps,
 688|   });
 689|   const preTaxRegularUnit = money.unitPriceMinor;
 690|   const discountCents = money.discountMinor;
 691|   const salesTaxCents = money.salesTaxMinor;
 692|   const exciseCents = money.exciseMinor;
 693| 
 694|   const saleExternalId = o.order_number || o.id;
 695|   const saleDetailExternalId = `${saleExternalId}-${l.id.slice(0, 8)}`;
 696| 
 697|   // ── Post the POSITIVE add-back adjustment (internal 'return' → CCRS Other) ─
 698|   const note = buildCustomerReturnAdjustmentNote({
 699|     quantity: input.quantity,
 700|     unit: null,
 701|     reason: input.reason,
 702|     disposition: input.disposition,
 703|     saleExternalId,
 704|     detail: input.detail,
 705|   });
```

`src/lib/inventory/disposition.ts` L780-L800 — createVendorReturn (reducing 'other' adjustment)

```ts
 780|         quantity: input.quantity,
 781|         reason: "other",
 782|         detail: destructionDetail,
 783|         // Only the returned unit is segregated; the rest of the lot stays sellable.
 784|         quarantineLot: false,
 785|       },
 786|       actorId,
 787|     );
 788|     if (!scheduled.ok) {
 789|       await undoAddition(admin, lotId, input.quantity, posted.adjustmentId, actorId, false);
 790|       return { ok: false, error: `The destruction event could not be opened, so the return was not saved and the add-back was undone: ${scheduled.error}` };
 791|     }
 792|     destructionEventId = scheduled.id;
 793|   }
 794| 
 795|   const { data: created, error: insErr } = await admin
 796|     .from("customer_returns")
 797|     .insert({
 798|       ...returnRow,
 799|       lot_id: lotId,
 800|       quantity: input.quantity,
```

`src/lib/inventory/disposition.ts` L968-L985 — completeDestruction head ('destruction')

```ts
 968|     vendor: (vendor as { display_name: string | null; legal_name: string | null; phone: string | null; email: string | null } | null) ?? null,
 969|     origin: (origin as { license_number: string | null; trade_name: string | null; location_address: string | null; city: string | null; contact_phone: string | null; con
 970|     names: {
 971|       created_by: nameOf(who.created_by),
 972|       requested_by: nameOf(who.requested_by),
 973|       submitted_by: nameOf(who.submitted_by),
 974|       confirmed_by: nameOf(who.confirmed_by),
 975|       departed_by: nameOf(who.departed_by),
 976|       cancelled_by: nameOf(who.cancelled_by),
 977|     },
 978|   };
 979| }
 980| 
 981| export async function getVendorReturn(id: string): Promise<VendorReturn | null> {
 982|   if (!isSupabaseServiceConfigured) return null;
 983|   const admin = createSupabaseAdminClient();
 984|   const { data } = await admin.from("vendor_returns").select("*").eq("id", id).maybeSingle();
 985|   return (data as VendorReturn | null) ?? null;
```

## H. Intake & Cultivera identity lineage

`src/lib/pos/import-lot-core.ts` L14-L30 — Cultivera CSV import — header comment: Barcode is the CCRS-filed inventory identifier; one lot per barcode

```ts
  14|  *
  15|  * Verified facts about the real Cultivera INVENTORIES export this planner is
  16|  * built against (3,917 rows inspected):
  17|  *   • Barcode is ALWAYS populated (e.g. "GF42802505795142") and is the
  18|  *     identifier Cultivera (a CCRS integrator) filed with CCRS — 3,870 unique
  19|  *     values; 47 barcodes appear twice (same product, two received dates).
  20|  *   • Cost is always populated ("$5.00" format) → unit_cost_minor_units.
  21|  *   • Received date is MM/DD/YYYY, blank on 247 rows.
  22|  *   • Expiration date is blank on ALL rows (kept supported; surfaced as an
  23|  *     enrichment worklist item, never invented).
  24|  *   • [COA Y/N] is "Y" on 3,520 rows / "N" on 397 — flagged for enrichment.
  25|  *   • Is Sample is always "False"; Is Cannabis was always "True" in that old
  26|  *     UI export (it hid non-cannabis rows). The API harvest now includes
  27|  *     non-cannabis lots; R74 Slice 1 (cultivera-noncannabis-gate-core) removes
  28|  *     them inside transformWorkbooks, so no lot source here is ever non-cannabis.
  29|  *
  30|  * Identity & idempotency: one planned lot per BARCODE. Duplicate-barcode rows
```

`src/lib/pos/import-lot-core.ts` L45-L50 — PlannedLot.barcode doc

```ts
  45| import { parseCultiveraTimestamp } from "@/lib/inventory/cultivera-manifest-group-core";
  46| 
  47| export type ImportLotSource = {
  48|   /** menu_items.source_item_id of the card this row rolled into (`pos-…`). */
  49|   posProductKey: string;
  50|   /**
```

`src/lib/pos/import-lot-core.ts` L78-L83 — lot_code = barcode; ccrsExternalId = sanitized barcode

```ts
  78|   expirationDateRaw: string;
  79|   /** Raw [COA Y/N] cell ("Y" / "N" / ""). */
  80|   coaRaw: string;
  81|   isMedical: boolean;
  82|   isSample: boolean;
  83|   /** Parsed package quantity for the variant this row collapsed into. */
```

`src/lib/pos/import-lot-core.ts` L416-L426 — L420: ccrsExternalId = deriveInventoryExternalId({ lot_code: barcode }) ?? barcode

```ts
 416|  *     price, so it changes when that price changes).
 417|  */
 418| export function planSizeLinkFill(
 419|   planned: readonly Pick<PlannedImportLot, "ccrsExternalId" | "posProductKey" | "menuSourceVariantId" | "productName">[],
 420|   existing: readonly ExistingLotSizeLink[],
 421|   liveVariantIds: ReadonlySet<string> | null,
 422| ): SizeLinkFillPlan {
 423|   const byExt = new Map(planned.map((l) => [l.ccrsExternalId, l]));
 424|   const out: SizeLinkFillPlan = { writes: [], matched: 0, unchanged: 0, ownerKept: 0, noSize: 0, keyMismatch: 0, notOnMenu: 0, examples: [] };
 425|   const example = (reason: SizeLinkFillPlan["examples"][number]["reason"], l: { ccrsExternalId: string; productName: string }) => {
 426|     if (out.examples.filter((e) => e.reason === reason).length < 5) out.examples.push({ reason, ccrsExternalId: l.ccrsExternalId, productName: l.productName });
```

`src/lib/pos/import-service.ts` L440-L460 — Dedupe by ccrs_inventory_external_id; why imported lots are 'active' (already reported by Cultivera as integrator)

```ts
 440|     );
 441|     // SLICE 4A: the reconciliation arithmetic is computed FROM these buckets,
 442|     // so it cannot detect that its own inputs came back short. Corroborate the
 443|     // read against independent witnesses BEFORE trusting the equation.
 444|     // `getVersionItems` returns [] on a read error, which previously
 445|     // reconciled as a "trivially balanced" empty import and OPENED the gate --
 446|     // the evidence check turns that fail-open into a refusal.
 447|     const gate = evaluateCommitGate(buckets, {
 448|       observedItems: items.length,
 449|       recordedItemCount: (version as MenuVersion).item_count,
 450|       serverItemCount,
 451|       observedReviews: reviewsResult.reviews.length,
 452|       reviewsReadFailed: !reviewsResult.ok,
 453|     }, { acknowledgedPendingCount: options.acknowledgedPendingCount ?? null });
 454|     if (!gate.ready) throw new Error(gate.message);
 455|     openReviewsAcknowledged = gate.openReviewsAcknowledged;
 456|     // Persist the balanced equation so the audit trail shows exactly what
 457|     // this publish committed (idempotent by code+import via the review UI).
 458|     await persistDiagnostics(importId, [
 459|       {
 460|         severity: "info",
```

`src/lib/inventory/intake-store.ts` L650-L668 — Intake writes ccrs_inventory_external_id via deriveInventoryExternalId({pos_product_key, lot_code})

```ts
 650|   // 1) FAST PATH — the original indexed query, byte-for-byte the old
 651|   //    behaviour. Most manifests spell the brand exactly, so this is the
 652|   //    common case and costs exactly what it always cost.
 653|   {
 654|     let q = admin.from("brands").select("id, display_name, vendor_id").ilike("display_name", clean).limit(1);
 655|     if (vendorId) q = q.eq("vendor_id", vendorId);
 656|     const { data } = await q;
 657|     const row = (data as BrandCandidate[] | null)?.[0];
 658|     if (row?.id) {
 659|       return {
 660|         brandId: row.id,
 661|         outcome: { kind: "exact", brandId: row.id, matched: row.display_name ?? clean },
 662|       };
 663|     }
 664|   }
 665| 
 666|   // 2) SQUEEZED PATH — only reached on a miss. Scan COMPLETELY (PostgREST caps
 667|   //    a response at 1,000 rows and `.limit(n)` cannot raise that cap; the
 668|   //    vendor resolver above was already burned by exactly that), then let the
```

`src/lib/inventory/intake-parser.ts` L368-L416 — WCIA JSON: lot_code ← item.inventory_id (the VENDOR's CCRS InventoryExternalIdentifier); pos_product_key ← sku ?? lot_code

```ts
 368|     cbd_pct: potency["cbd"] ?? null,
 369|     thca_pct: thca,
 370|     cbda_pct: potency["cbda"] ?? null,
 371|     // R27: WAC 314-55-102(3)(a)(ii) - the lab's reported total-thc/total-cbd,
 372|     // else THC + 0.877 x THCA (CBD + 0.877 x CBDA). Never total-cannabinoids
 373|     // (that put THC + CBD in the THC column: Apple Cardamom showed 0.7045%).
 374|     total_thc_pct: waTotals.totalThcPct,
 375|     total_cbd_pct: waTotals.totalCbdPct,
 376|     total_cannabinoids_pct: total,
 377|     potency_json: Object.keys(potency).length > 0 ? potency : null,
 378|     terpenes_json: pick(data, ["terpenes", "terpene_profile"]) ?? null,
 379|     analytes_json: potArr ?? null,
 380|     passed: asBool(pick(data, ["lab_result_status"])) ?? passedTop,
 381|     coa_url: cleanUrl(pick(data, ["coa"])) ?? coaFromList,
 382|     coa_release_date: coaRelease,
 383|     coa_expire_date: coaExpire,
 384|     wcia_json_url: wciaJsonUrl(item),
 385|     raw: data,
 386|   };
 387| }
 388| 
 389| /** D195: the receiving warning for a WCIA line keyed by its barcode (no product SKU). */
 390| export const NO_SKU_LINE_WARNING =
 391|   "No product SKU on this line, so the lot is keyed by its barcode. Finish it in Product Onboarding so it joins its menu card; otherwise link it on Inventory > Stock on n
 392| 
 393| function parseWciaLine(item: unknown): ParsedLine {
 394|   const warnings: string[] = [];
 395|   if (!isObj(item)) {
 396|     return blankLine(item, ["Line was not an object."]);
 397|   }
 398| 
 399|   const product_name = asString(pick(item, ["product_name"]));
 400|   const lot_code = asString(pick(item, ["inventory_id"]));
 401|   const sku = asString(pick(item, ["product_sku"]));
 402|   const qty = asNumber(pick(item, ["qty"])) ?? 0;
 403|   const linePrice = asNumber(pick(item, ["line_price"]));
 404|   const unit = asString(pick(item, ["uom"])) ?? "ea";
 405|   // Rule 1.4 (docs/data-governance.md): split strain TYPE out of the strain
 406|   // NAME at the door — vendor lines like "Chocolate Turtle Sativa" pollute
 407|   // the name box otherwise (real Grow Op Farms / Cultivera behavior).
 408|   const strainSplit = splitStrainField(
 409|     asString(pick(item, ["strain_name"])),
 410|     asString(pick(item, ["strain_type", "strain_class", "phenotype"])),
 411|   );
 412|   const strain = strainSplit.strainName;
 413|   const category = asString(pick(item, ["inventory_category"]));
 414|   const inventory_type = asString(pick(item, ["inventory_type"]));
 415|   const is_sample = asBool(pick(item, ["is_sample"])) === true;
 416|   const is_medical = asBool(pick(item, ["is_medical"])) === true;
```

`src/lib/inventory/intake-parser.ts` L438-L446 — WCIA JSON: manifest_number ← transfer_id/external_id; vendor_label ← from_license_name

```ts
 438|   }
 439|   // D195 step 2 (root cause): with no product SKU the lot is keyed by its
 440|   // barcode below. Product Onboarding joins it to its menu card; if the
 441|   // manifest is rejected or the draft is skipped, the lot stays on no card
 442|   // (cost, FIFO and Promotions cannot see it) until linked on
 443|   // /admin/inventory/unlinked.
 444|   if (!sku && lot_code) warnings.push(NO_SKU_LINE_WARNING);
 445| 
 446|   return {
```

`src/lib/inventory/intake-parser.ts` L278-L284 — WCIA detection requires from_license_number (→ vendors.license_number, migration 0064)

```ts
 278|  * Anything else (tracking exports, receipts, arbitrary JSON) is junk for the
 279|  * mailbox: logged, never staged. PURE.
 280|  */
 281| export function looksLikeWciaTransferStrict(root: unknown): boolean {
 282|   if (!isObj(root)) return false;
 283|   const name = asString(pick(root, ["document_name"]))?.toLowerCase() ?? "";
 284|   if (name.includes("wcia") && name.includes("transfer")) return true;
```

`src/lib/inventory/ccrs-manifest-csv-core.ts` L488-L505 — CCRS manifest.csv import: lot_code and pos_product_key ← InventoryExternalIdentifier (the VENDOR's id)

```ts
 488| 
 489|   const lines: CcrsParsedLine[] = items.map((it) => {
 490|     const identifier = it.inventoryExternalIdentifier ?? it.plantExternalIdentifier;
 491|     const isGram = (it.uom ?? "").toLowerCase() === "gram";
 492|     const w = [
 493|       ...it.warnings,
 494|       "CCRS manifest carries no product name, strain, brand, category, price, or COA — enrich this line before accepting.",
 495|     ];
 496|     return {
 497|       product_name: null,
 498|       lot_code: identifier,
 499|       pos_product_key: it.inventoryExternalIdentifier,
 500|       brand_name: null,
 501|       category: null,
 502|       strain_name: null,
 503|       strain_type: null,
 504|       received_qty: it.quantity ?? 0,
 505|       unit: isGram ? "g" : "each",
```

`src/lib/inventory/sale-decrement.ts` L175-L205 — Sale decrement resolves ccrsExternalId for the sold lot (must match Sale.csv builder)

```ts
 175|         fallbackAbsoluteLevel: u.newLevel,
 176|       });
 177|     }
 178|     for (const u of variantPlan.itemStatusUpdates) {
 179|       await admin.from("menu_items").update({ inventory_status: u.newStatus }).eq("id", u.rowId);
 180|     }
 181| 
 182|     // ── Layer 2: inventory lots (FIFO oldest-first, active only) ──────────
 183|     // Mastering Slice 1: load lots for BOTH the card keys and each variant's
 184|     // own encoded lot key (single-lot cards: identical set, so nothing new
 185|     // is fetched; mastered cards: every size's lot is present for the plan).
 186|     const lotKeys = lotKeysForLines(lines);
 187|     let lots: LotForDecrement[] = [];
 188|     // R74 S31: the shared reader (the cost replan uses the same one) also
 189|     // carries each lot's size link (0294) so a sold size draws from its own lots.
 190|     let sizeLinkPending = false;
 191|     const heldByLot = new Map<string, number>();
 192|     if (lotKeys.length > 0) {
 193|       const read = await readSaleLots(admin, lotKeys);
 194|       if (!read.ok) throw new Error(`Could not read the lots to draw from: ${read.error}`);
 195|       sizeLinkPending = read.sizeLinkPending;
 196|       for (const r of read.rows) if (r.held_qty > 0) heldByLot.set(r.id, r.held_qty);
 197|       lots = read.rows
 198|         .filter((r) => !!r.pos_product_key)
 199|         .map((r) => ({
 200|           id: r.id,
 201|           posProductKey: r.pos_product_key as string,
 202|           // Fix Phase 1.4 (G-44): plan on SELLABLE units; held units are never drawn.
 203|           onHandQty: sellableQty(r.on_hand_qty, r.held_qty),
 204|           // The lot's canonical CCRS id — identical derivation to the weekly
 205|           // Sale.csv builder's lot index (explicit → lot_code → key → LOT-id).
```

`src/lib/pos/variant-lot-core.ts` L50-L60 — lotKeyForSaleLine

```ts
  50|  * The lot key a sold line's inventory consumption should aggregate under:
  51|  * the variant's own encoded lot key when present, else the line's
  52|  * product_id snapshot (the pre-mastering behaviour, byte for byte).
  53|  */
  54| export function lotKeyForSaleLine(line: {
  55|   productId: string | null;
  56|   variantId: string | null;
  57| }): string | null {
  58|   return lotKeyFromVariantId(line.variantId) ?? line.productId ?? null;
  59| }
  60| 
```

## I. Routes / pages / components

`src/app/admin/reports/compliance/batch-export/route.ts` L26-L70 — GET: range → buildCcrsBatch → verifyCcrsBatch → assertCcrsBatchSubmittable (refuses zip on any error)

```ts
  26|  * Generating regulatory files requires the "Change settings" permission.
  27|  */
  28| import { duplicateEmitLine } from "@/lib/compliance/ccrs-reupload-core";
  29| import { requirePermission } from "@/lib/auth/session";
  30| import { can } from "@/lib/auth/roles";
  31| import { recordAudit } from "@/lib/auth/audit";
  32| import { resolveRange } from "@/lib/reports/range";
  33| import { heldRecordsOf } from "@/lib/compliance/ccrs-held-back-core";
  34| import { recordHeldBack, resolveLate } from "@/lib/compliance/ccrs-held-store";
  35| import { buildCcrsBatch } from "@/lib/compliance/ccrs-batch";
  36| import { verifyCcrsBatch, classifyWarning } from "@/lib/compliance/ccrs-batch-core";
  37| import {
  38|   assertCcrsBatchSubmittable,
  39|   toGateInput,
  40|   verdictSummary,
  41|   type GateIssue,
  42| } from "@/lib/compliance/ccrs-submit-gate-core";
  43| import { issuePlainText } from "@/lib/compliance/ccrs-issue-display-core";
  44| import { parseLedgerEnv } from "@/lib/compliance/ccrs-ledger-store-core";
  45| import { emitOutboxFiles, listCcrsFiles, readStoredFile } from "@/lib/compliance/ccrs-ledger-store";
  46| import { unansweredWarningLines } from "@/lib/compliance/ccrs-answer-core";
  47| import { markCorrectionsExported } from "@/lib/inventory/disposition";
  48| import {
  49|   emitPayload,
  50|   planOutboxFiles,
  51|   verifyOutboxAgainstLedger,
  52|   outboxReadmeLines,
  53|   type EmitIssue,
  54| } from "@/lib/compliance/ccrs-outbox-core";
  55| import { ccrsPortalUrl } from "@/lib/compliance/ccrs-lifecycle-core";
  56| import { createSupabaseAdminClient } from "@/lib/supabase/admin";
  57| import { buildZip } from "@/lib/reports/zip";
  58| 
  59| export const dynamic = "force-dynamic";
  60| export const runtime = "nodejs";
  61| /** A full batch reads ~4,200 lots and writes up to tens of thousands of rows in one transaction. */
  62| export const maxDuration = 300;
  63| 
  64| const TEXT = { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" };
  65| 
  66| export async function GET(request: Request) {
  67|   const session = await requirePermission("reports.view");
  68|   if (!can(session.profile.role, "settings.manage")) {
  69|     return new Response("Generating the CCRS batch requires the Change settings permission.", { status: 403 });
  70|   }
```

`src/app/admin/reports/compliance/batch-export/route.ts` L130-L145 — zip name CCRS_batch_<license>_<from>_<to>.zip

```ts
 130|     ]);
 131|   }
 132| 
 133|   // S-12b step 3: chunk + stamp the exact bytes.
 134|   const planned = planOutboxFiles(
 135|     batch.files.map((f) => ({ type: f.type, csv: f.csv })),
 136|     {
 137|       licenseNumber: batch.licenseNumber,
 138|       now: new Date(batch.generatedAt),
 139|       lastStamp: batch.ledger.lastStamp ? new Date(batch.ledger.lastStamp) : null,
 140|     },
 141|   );
 142|   if (planned.length === 0) {
 143|     return new Response(
 144|       `Nothing to report for ${range.fromDate} to ${range.toDate}: every file is empty, and CCRS has no "no change" report [FAQ L0049].\r\n`,
 145|       { status: 200, headers: TEXT },
```

`src/app/admin/reports/compliance/adjustment-export/route.ts` L18-L30 — GET adjustment CSV for a range

```ts
  18| export async function GET(request: Request) {
  19|   const session = await requirePermission("settings.manage");
  20|   const url = new URL(request.url);
  21|   const range = resolveRange({
  22|     from: url.searchParams.get("from") ?? undefined,
  23|     to: url.searchParams.get("to") ?? undefined,
  24|     range: url.searchParams.get("range") ?? undefined,
  25|     year: url.searchParams.get("year") ?? undefined,
  26|   });
  27| 
  28|   const built = await buildCcrsInventoryAdjustmentCsv(range.fromISO, range.toISO);
  29| 
  30|   if (isSupabaseServiceConfigured) {
```

`src/app/admin/inventory/disposition/sale-correction-export/route.ts` L28-L40 — GET sale corrections

```ts
  28| import { requirePermission } from "@/lib/auth/session";
  29| import { recordAudit } from "@/lib/auth/audit";
  30| import { createSupabaseAdminClient } from "@/lib/supabase/admin";
  31| import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
  32| import { getCcrsLicenseSettings } from "@/lib/compliance/ccrs-sales";
  33| import { buildSaleCorrectionFile, makeSaleCorrectionFileName } from "@/lib/compliance/ccrs-sale-correction-core";
  34| import { markCorrectionsExported, readCorrectionRoute } from "@/lib/inventory/disposition";
  35| import { correctionDownloadRefusal } from "@/lib/inventory/disposition-messages-core";
  36| import { CCRS_COLUMNS, withholdUnencodableRows } from "@/lib/compliance/ccrs-batch-core";
  37| import {
  38|   planReturnCorrections,
  39|   returnRecordFromRow,
  40|   type CustomerReturnRowLike,
```

`src/app/admin/inventory/disposition/sale-correction-export/route.ts` L74-L82 — markCorrectionsExported after download

```ts
  74|         .limit(500);
  75|       const pendingRows = (pending as CustomerReturnRowLike[] | null) ?? [];
  76|       // Every other return of the same sale lines: the correction states the
  77|       // line after ALL its returns, not just the pending ones.
  78|       const lineIds = [...new Set(pendingRows.map((r) => (r.sale_detail_external_id ?? "").trim()).filter(Boolean))];
  79|       const { data: siblings } = lineIds.length
  80|         ? await admin.from("customer_returns").select(RETURN_COLUMNS).in("sale_detail_external_id", lineIds)
  81|         : { data: [] };
  82|       const byId = new Map<string, ReturnRecord>();
```

`src/app/admin/compliance/ccrs/page.tsx` L81-L110 — CcrsCommandCenterPage head

```ts
  81| import { CcrsAutoUploadPanel } from "@/components/admin/compliance/CcrsAutoUploadPanel";
  82| import { getAutoUploadView } from "@/lib/compliance/ccrs-auto-upload-store";
  83| import { buildCcrsStrategy } from "@/lib/compliance/ccrs-strategy-core";
  84| import { errorsFromStored, mailConfigFromEnv } from "@/lib/compliance/ccrs-mail-core";
  85| import { parseNotProcessed } from "@/lib/compliance/ccrs-whole-file-core";
  86| import {
  87|   applyAllCcrsMailAction,
  88|   setAsideStaleCcrsMailAction,
  89|   applyCcrsErrorMailAction,
  90|   applyCcrsNotProcessedMailAction,
  91|   applyCcrsSuccessMailAction,
  92|   dismissCcrsMailAction,
  93|   reopenCcrsMailAction,
  94|   adoptHandmadeFileAction,
  95|   pollCcrsMailNowAction,
  96| } from "./mail-actions";
  97| import { CcrsIdentityProofPanel } from "@/components/admin/compliance/CcrsIdentityProofPanel";
  98| import { listCcrsFiles, listCcrsFilesLite } from "@/lib/compliance/ccrs-ledger-store";
  99| import { medicalSaleRowCount, pickSelectedWeek, recordGate, settle, waitingFilesOfEnv, WAITING_STATES } from "@/lib/compliance/ccrs-hub-view-core";
 100| import { CCRS_UPLOAD_ORDER } from "@/lib/compliance/ccrs-batch-core";
 101| import type { CcrsBatch } from "@/lib/compliance/ccrs-batch";
 102| import { checkWeek } from "@/lib/compliance/ccrs-completeness-store";
 103| import { heldByWeek, weekLabel } from "@/lib/compliance/ccrs-week-status-core";
 104| import { readOwed } from "@/lib/compliance/ccrs-held-store";
 105| import { owedByWeek, owedSentence } from "@/lib/compliance/ccrs-held-back-core";
 106| import { parseLedgerEnv } from "@/lib/compliance/ccrs-ledger-store-core";
 107| import { ccrsPortalUrl } from "@/lib/compliance/ccrs-lifecycle-core";
 108| import { isUnansweredState, unansweredWarningLines } from "@/lib/compliance/ccrs-answer-core";
 109| // D250 S4: the late weeks, one verdict + the exact steps for the selected one.
 110| import { lateWeekReadiness, lateWeeksOf, type LateWeekDelivery } from "@/lib/compliance/ccrs-late-weeks-core";
```

`src/app/admin/compliance/ccrs/page.tsx` — hub page section anchors

- L693: `title="Step 1 — Pick the reporting week"`
- L724: `title={`Step 2 — Review week ${week.start} – ${week.end}`}`
- L893: `{({ batch }) => (batch ? <CcrsAdvisorPanel aiEnabled={isAiConfigured} sp={{ from: week.start, to: week.end }} /> : null)}`
- L920: `<UploadWalkthrough`
- L1029: `title="Step 3 — Record this week"`
- L1216: `<ErrorTriagePanel`
- L1229: `title="DOH / Medical sales"`
- L1295: `title="Monthly LIQ-1295 (tax report)"`
- L1368: `<PushRemindersPanel />`
- L1378: `<Section title="Submission ledger" subtitle="Newest first. This is the evidence trail.">`

`src/app/admin/compliance/ccrs/actions.ts` — server actions

- L12: `import { revalidatePath } from "next/cache";`
- L14: `import { requirePermission } from "@/lib/auth/session";`
- L77: `export async function resolveWeekAction(formData: FormData): Promise<void> {`
- L78: `const session = await requirePermission("settings.manage");`
- L136: `revalidatePath(BASE);`
- L141: `export async function unresolveWeekAction(formData: FormData): Promise<void> {`
- L142: `const session = await requirePermission("settings.manage");`
- L159: `revalidatePath(BASE);`
- L164: `export async function setWeekErrorStatusAction(formData: FormData): Promise<void> {`
- L165: `const session = await requirePermission("settings.manage");`
- L194: `revalidatePath(BASE);`
- L206: `export async function assignProductIdsAction(formData: FormData): Promise<void> {`
- L207: `const session = await requirePermission("settings.manage");`
- L243: `revalidatePath(BASE);`
- L287: `export async function markUploadedAction(formData: FormData): Promise<void> {`
- L288: `const session = await requirePermission("settings.manage");`
- L308: `revalidatePath(BASE);`
- L317: `export async function recordSuccessAction(formData: FormData): Promise<void> {`
- L318: `const session = await requirePermission("settings.manage");`
- L367: `revalidatePath(BASE);`
- L383: `export async function recordErrorAction(formData: FormData): Promise<void> {`
- L384: `const session = await requirePermission("settings.manage");`
- L409: `revalidatePath(BASE);`
- L436: `revalidatePath(BASE);`
- L441: `export async function recordNoEmailAction(formData: FormData): Promise<void> {`
- L442: `const session = await requirePermission("settings.manage");`
- L462: `revalidatePath(BASE);`
- L467: `export async function abandonFileAction(formData: FormData): Promise<void> {`
- L468: `const session = await requirePermission("settings.manage");`
- L487: `revalidatePath(BASE);`
- L492: `export async function startPreprodLedgerAction(formData: FormData): Promise<void> {`
- L493: `const session = await requirePermission("settings.manage");`
- L509: `revalidatePath(BASE);`
- L515: `session: Awaited<ReturnType<typeof requirePermission>>,`
- L536: `export async function settlePreprodDuplicatesAction(formData: FormData): Promise<void> {`
- L537: `const session = await requirePermission("settings.manage");`
- L554: `revalidatePath(BASE);`
- L563: `export async function assignPreprodProductIdsAction(formData: FormData): Promise<void> {`
- L564: `const session = await requirePermission("settings.manage");`
- L589: `revalidatePath(BASE);`

`src/components/admin/compliance/UploadWalkthrough.tsx` L26-L35 — PORTAL_URL + WAIT_MINUTES constants

```ts
  26| import { gateNote, type UploadGate } from "@/lib/compliance/ccrs-upload-gate-core";
  27| 
  28| type FileSummary = { type: string; fileName: string; recordCount: number; empty: boolean };
  29| 
  30| type Props = {
  31|   weekKey: string;
  32|   files: FileSummary[];
  33|   batchZipHref: string;
  34|   submittable: boolean;
  35|   /** S-12c: the portal of the env the zip targets (PREprod is a different host). */
```

`src/components/admin/compliance/UploadWalkthrough.tsx` L144-L256 — steps array (8 steps) — the current human upload procedure encoded in UI

```ts
 144|   const reset = useCallback(() => save({ done: {} }), [save]);
 145| 
 146|   const group1 = useMemo(() => files.filter((f) => ["Strain", "Area", "Product"].includes(f.type)), [files]);
 147|   const group2 = useMemo(() => files.filter((f) => f.type === "Inventory"), [files]);
 148|   const group3 = useMemo(
 149|     () => files.filter((f) => ["InventoryAdjustment", "InventoryTransfer", "Sale"].includes(f.type)),
 150|     [files],
 151|   );
 152| 
 153|   const fileList = (group: FileSummary[]) => (
 154|     <ul className="mt-1 space-y-0.5 text-[11px] text-white/45">
 155|       {group.map((f) => (
 156|         <li key={f.type}>
 157|           • {f.fileName} — {f.recordCount} record(s){f.empty ? " (empty — skip uploading this file)" : ""}
 158|         </li>
 159|       ))}
 160|     </ul>
 161|   );
 162| 
 163|   const steps: { id: StepId; title: string; body: React.ReactNode; locked?: boolean; lockNote?: string }[] = [
 164|     {
 165|       id: "download",
 166|       title: "Download the validated batch (.zip)",
 167|       body: (
 168|         <div>
 169|           <p className="text-xs text-white/55">
 170|             The zip contains every file numbered in upload order with correct CCRS filenames and
 171|             headers. It only downloads when validation passes.
 172|           </p>
 173|           <a
 174|             href={batchZipHref}
 175|             className={`mt-2 inline-block rounded-lg px-3 py-1.5 text-xs font-bold transition ${
 176|               submittable
 177|                 ? "bg-[var(--admin-accent)] text-black hover:opacity-90"
 178|                 : "cursor-not-allowed border border-white/10 text-white/30"
 179|             }`}
 180|             aria-disabled={!submittable}
 181|             onClick={(e) => {
 182|               if (!submittable) e.preventDefault();
 183|             }}
 184|           >
 185|             {submittable ? "Download batch zip" : "Blocked — fix validation errors first"}
 186|           </a>
 187|         </div>
 188|       ),
 189|     },
 190|     {
 191|       id: "signin",
 192|       title: "Sign in to the CCRS portal",
 193|       body: (
 194|         <p className="text-xs text-white/55">
 195|           Open{" "}
 196|           <a href={PORTAL_URL} target="_blank" rel="noreferrer" className="text-[var(--admin-accent)] underline">
 197|             {portalHost}
 198|           </a>{" "}
 199|           and choose to sign in. You are taken to {CCRS_LOGIN_LABEL}: sign in with{" "}
 200|           {signinEnv === "preprod" ? "your Pre-Production WA.gov account" : "your WA.gov account"}. Pre-Production and
 201|           live need separate WA.gov accounts (
 202|           <a
 203|             href={WAGOV_CREATE_ACCOUNT_URLS[signinEnv]}
 204|             target="_blank"
 205|             rel="noreferrer"
 206|             className="text-[var(--admin-accent)] underline"
 207|           >
 208|             create one
 209|           </a>
 210|           ). First time only: enter the email you use for CCRS reporting (already on file with LCB Licensing) and click
 211|           Register. WA.gov account problems: WaTech; CCRS problems: {CCRS_SIGNIN_SERVICE_DESK}.
 212|         </p>
 213|       ),
 214|     },
 215|     {
 216|       id: "group1",
 217|       title: "Upload Group 1 — Strain, Area, Product",
 218|       body: (
 219|         <div>
 220|           <p className="text-xs text-white/55">
 221|             Upload these first; Inventory depends on them. Empty files can be skipped.
 222|           </p>
 223|           {fileList(group1)}
 224|         </div>
 225|       ),
 226|     },
 227|     {
 228|       id: "wait1",
 229|       title: `Wait for CCRS's emails on Group 1 (at least ${WAIT_MINUTES} minutes)`,
 230|       locked: !state.done.group1,
 231|       lockNote: "Check off Group 1 first — the timer starts automatically.",
 232|       body: state.done.group1 ? (
 233|         g1Remaining > 0 ? (
 234|           <p className="text-xs font-semibold text-amber-300">
 235|             ⏱ {fmtRemaining(g1Remaining)} remaining — CCRS needs time to process Group 1 before
 236|             Inventory can reference it.
 237|           </p>
 238|         ) : (
 239|           <p className="text-xs font-semibold text-emerald-300">
 240|             ✓ 10 minutes have passed — safe to upload Inventory.
 241|           </p>
 242|         )
 243|       ) : null,
 244|     },
 245|     {
 246|       id: "group2",
 247|       title: "Upload Group 2 — Inventory",
 248|       locked: Boolean(state.done.group1 && g1Remaining > 0) || Boolean(gate?.group2.locked),
 249|       lockNote: gate?.group2.locked ? gateNote(gate.group2, "Inventory") : "Wait for the 10-minute timer above before uploading Inventory.",
 250|       body: fileList(group2),
 251|     },
 252|     {
 253|       id: "wait2",
 254|       title: `Wait for CCRS's email on Inventory (at least ${WAIT_MINUTES} minutes)`,
 255|       locked: !state.done.group2,
 256|       lockNote: "Check off Group 2 first — the timer starts automatically.",
```

`src/app/admin/reports/compliance/page.tsx` — Reports-tab compliance page (to be retired to a pointer, owner decision Q6)

- L14: `import { LicenseSettingsForm } from "@/components/admin/reports/LicenseSettingsForm";`
- L32: `<section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">`
- L34: `<h2 className="text-sm font-black uppercase tracking-[0.14em] text-white/80">{title}</h2>`
- L229: `<Link href="/admin/compliance/ccrs" className="font-bold text-[var(--admin-accent)] underline">`
- L262: `title="Full CCRS batch"`
- L263: `subtitle="Generates every file a retailer must report — Strain, Area, Product, Inventory, InventoryAdjustment, InventoryTransfer, Sale — in the exact `
- L357: `href={`/admin/reports/compliance/batch-export?${qs}`}`
- L407: `<Section title="Generate CCRS Sale.csv" subtitle="Downloads the exact file CCRS expects for the selected range.">`
- L430: `title="Generate CCRS InventoryAdjustment.csv"`
- L431: `subtitle="Reports shrink, damage, destruction, recalls, samples & cycle-count reconciliations for the range."`
- L451: `href={`/admin/reports/compliance/adjustment-export?${qs}`}`
- L472: `title="License identity"`
- L473: `subtitle="Used in the file header (SubmittedBy) and on every row (LicenseNumber / CreatedBy)."`
- L475: `<LicenseSettingsForm`
- L485: `<Section title="Recent CCRS exports">`

`src/components/admin/reports/LicenseSettingsForm.tsx` L1-L40 — License settings editor (license_number, submitted_by, trade_name) — lives on Reports tab, NOT in the hub

```ts
   1| "use client";
   2| 
   3| import { useState, useTransition } from "react";
   4| import { Button } from "@/components/admin/ui";
   5| import { saveLicenseSettingsAction } from "@/app/admin/reports/compliance/actions";
   6| 
   7| export function LicenseSettingsForm({
   8|   licenseNumber,
   9|   submittedBy,
  10|   tradeName,
  11|   canEdit,
  12| }: {
  13|   licenseNumber: string;
  14|   submittedBy: string;
  15|   tradeName: string;
  16|   canEdit: boolean;
  17| }) {
  18|   const [pending, startTransition] = useTransition();
  19|   const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  20| 
  21|   function onSubmit(formData: FormData) {
  22|     setMsg(null);
  23|     startTransition(async () => {
  24|       const res = await saveLicenseSettingsAction(formData);
  25|       if (res.ok) setMsg({ ok: true, text: "Saved." });
  26|       else setMsg({ ok: false, text: res.error });
  27|     });
  28|   }
  29| 
  30|   return (
  31|     <form action={onSubmit} className="space-y-4">
  32|       <div className="grid gap-4 sm:grid-cols-3">
  33|         <label className="block">
  34|           <span className="mb-1 block text-xs font-bold uppercase tracking-[0.12em] text-white/50">
  35|             CCRS license number
  36|           </span>
  37|           <input
  38|             name="license_number"
  39|             defaultValue={licenseNumber}
  40|             disabled={!canEdit}
```

`src/components/admin/admin-nav-data.ts` — nav entries mentioning CCRS/compliance

- L24: `| "CCRS"`
- L57: `// cannabis-specific glyphs (🌿 flower, 🧾 receipts, 🛡 compliance) are used where`
- L93: `{ label: "CCRS Benchmarks", href: "/admin/discovery/benchmarks", permission: "inventory.manage", icon: "\ud83d\udcca", group: "Product Intake" }, // 📊`
- L128: `{ label: "Employee Samples", href: "/admin/compliance/samples", permission: "settings.manage", icon: "\ud83e\uddea", group: "Employee" }, // 🧪 trade s`
- L129: `{ label: "Sample History", href: "/admin/compliance/samples/history", permission: "settings.manage", icon: "\ud83d\udccb", group: "Employee" }, // 📋 s`
- L141: `// CCRS: standalone top-header button → the Compliance Command Center (Task W;`
- L144: `{ label: "CCRS Command Center", href: "/admin/compliance/ccrs", permission: "reports.view", icon: "\ud83d\udee1\ufe0f", group: "CCRS" }, // 🛡️ complia`
- L145: `{ label: "CCRS Sales Check", href: "/admin/compliance/sales-check", permission: "reports.view", icon: "\u2705", group: "CCRS" }, // D183: every sale f`
- L146: `{ label: "Taxes Owed", href: "/admin/compliance/taxes-owed", permission: "reports.view", icon: "\ud83e\uddfe", group: "CCRS" }, // D183: excise + sale`
- L147: `{ label: "Compliance Health", href: "/admin/compliance/health", permission: "reports.view", icon: "\ud83e\ude7a", group: "CCRS" }, // 🩺 health check`
- L148: `{ label: "Regulatory Watch", href: "/admin/compliance/regulatory", permission: "reports.view", icon: "\ud83d\udce1", group: "CCRS" }, // 📡 rule-change`
- L149: `{ label: "Compliance Calendar", href: "/admin/compliance/calendar", permission: "compliance.calendar", icon: "\ud83d\udcc5", group: "Lyman" }, // 📅 S-`
- L257: `{ label: "Sales Limits", href: "/admin/compliance/sales-limits", permission: "settings.manage", icon: "\u2696\ufe0f", group: "Admin" }, // ⚖️ legal li`
- L262: `{ label: "Sales-Limit Classification", href: "/admin/compliance/classification", permission: "inventory.manage", icon: "\ud83c\udff7\ufe0f", group: "A`
- L280: `"CCRS",`

## J. Schema anchors (Supabase migrations)

`supabase/migrations/0023_pos_inventory_lots.sql` L20-L40 — inbound_manifests — NO column for the vendor's inventory external id; raw_payload jsonb keeps the full vendor JSON

```ts
  20| -- ── inbound_manifests ───────────────────────────────────────────────────────
  21| -- A transfer/manifest of product arriving from a vendor (mirrors CCRS Manifest).
  22| create table if not exists public.inbound_manifests (
  23|   id                  uuid primary key default gen_random_uuid(),
  24|   -- Manifest / transfer identifier as issued by the originating system.
  25|   manifest_number     text,
  26|   vendor_id           uuid references public.vendors(id) on delete set null,
  27|   -- Free-text vendor label as received (when not yet matched to a vendor row).
  28|   vendor_label        text,
  29|   transfer_date       date,
  30|   -- Raw payload captured at intake (the vendor JSON) for full provenance.
  31|   raw_payload         jsonb,
  32|   -- intake state: pending review → accepted; or rejected.
  33|   status              text not null default 'pending',  -- pending | accepted | rejected
  34|   notes               text,
  35|   created_by          uuid references public.staff_profiles(id) on delete set null,
  36|   updated_by          uuid references public.staff_profiles(id) on delete set null,
  37|   created_at          timestamptz not null default now(),
  38|   updated_at          timestamptz not null default now()
  39| );
  40| 
```

`supabase/migrations/0023_pos_inventory_lots.sql` L83-L115 — inventory_lots base columns (lot_code, manifest_id, received_qty, on_hand_qty, unit_cost_minor_units, status enum comment)

```ts
  83| -- ── inventory_lots ──────────────────────────────────────────────────────────
  84| -- A received lot/batch of a product. Ties product ↔ vendor ↔ brand ↔ COA ↔
  85| -- manifest, with expiry + status for FEFO + recall handling.
  86| create table if not exists public.inventory_lots (
  87|   id                  uuid primary key default gen_random_uuid(),
  88|   -- Human/regulatory lot code (from vendor/COA). Unique-ish but not enforced
  89|   -- unique since vendors can collide; we dedupe in app logic on (vendor, code).
  90|   lot_code            text,
  91|   vendor_id           uuid references public.vendors(id) on delete set null,
  92|   brand_id            uuid references public.brands(id) on delete set null,
  93|   manifest_id         uuid references public.inbound_manifests(id) on delete set null,
  94|   lab_result_id       uuid references public.lab_results(id) on delete set null,
  95|   -- Link to the catalog product by the POS source key (matches menu_items.source_item_id).
  96|   -- Text (not FK) so deleted/re-imported menu rows don't orphan lot history.
  97|   pos_product_key     text,
  98|   product_name        text,
  99|   -- Quantities. received_qty is what came in; on_hand_qty is current (maintained
 100|   -- by adjustments + the sell flow in a later slice).
 101|   received_qty        numeric not null default 0,
 102|   on_hand_qty         numeric not null default 0,
 103|   unit                text not null default 'each',     -- each | g | mg | oz
 104|   -- Cost per unit in MINOR UNITS (cents) — the seed of margin/KPI math.
 105|   unit_cost_minor_units integer,
 106|   expires_on          date,
 107|   -- lifecycle: active | quarantine | recalled | sold_out | destroyed
 108|   status              text not null default 'active',
 109|   notes               text,
 110|   created_by          uuid references public.staff_profiles(id) on delete set null,
 111|   updated_by          uuid references public.staff_profiles(id) on delete set null,
 112|   created_at          timestamptz not null default now(),
 113|   updated_at          timestamptz not null default now()
 114| );
 115| 
```

`supabase/migrations/0024_pos_coa_potency.sql` L25-L34 — inventory_lots: strain_name, category, inventory_type, unit_weight, unit_weight_uom, is_sample, is_medical

```ts
  25| 
  26| -- ── inventory_lots: product attributes from the transfer ─────────────────────
  27| alter table public.inventory_lots add column if not exists strain_name      text;
  28| alter table public.inventory_lots add column if not exists category         text;   -- EndProduct | IntermediateProduct
  29| alter table public.inventory_lots add column if not exists inventory_type   text;   -- Usable Marijuana | Concentrate for Inhalation | ...
  30| alter table public.inventory_lots add column if not exists unit_weight      numeric;
  31| alter table public.inventory_lots add column if not exists unit_weight_uom  text;   -- g | mg | oz
  32| alter table public.inventory_lots add column if not exists is_sample        boolean not null default false;
  33| alter table public.inventory_lots add column if not exists is_medical       boolean not null default false;
  34| 
```

`supabase/migrations/0031_ccrs_license_export.sql` L10-L48 — license_settings singleton + order_lines.ccrs_inventory_external_id override

```ts
  10| --   * SaleExternalIdentifier (one per sale/transaction)
  11| --   * SaleDetailExternalIdentifier (unique per line within a sale)
  12| --   * 37% CannabisExciseTax (cannabis retail), combined 9.3% SalesTax, etc.
  13| --
  14| -- This migration adds:
  15| --   1. license_settings  — singleton holding the license number + SubmittedBy
  16| --      name + default CreatedBy actor used in the export header/rows.
  17| --   2. order_lines.ccrs_inventory_external_id — optional override of the
  18| --      InventoryExternalIdentifier for a line (defaults to product_id at export
  19| --      time when null). Stable external ids for sale/detail are derived from the
  20| --      order_number + line id at export time (deterministic, idempotent).
  21| --   3. ccrs_export_batches — audit log of generated CCRS files (filename, range,
  22| --      record count, generated_by, operation) so we can track what was reported.
  23| --
  24| -- All idempotent: safe to re-run in the Supabase SQL editor.
  25| -- =============================================================================
  26| 
  27| -- 1) License / reporting identity ---------------------------------------------
  28| create table if not exists public.license_settings (
  29|   id               boolean primary key default true,
  30|   -- WA retail cannabis license number (6 digits in CCRS, stored as text to keep
  31|   -- any leading zeros intact).
  32|   license_number   text not null default '',
  33|   -- Name shown as SubmittedBy / CreatedBy in the CCRS file (text, max 35).
  34|   submitted_by     text not null default '',
  35|   -- Optional: default UBI / trade name for reference (not exported).
  36|   trade_name       text,
  37|   notes            text,
  38|   created_at       timestamptz not null default now(),
  39|   updated_at       timestamptz not null default now(),
  40|   constraint license_settings_singleton check (id = true)
  41| );
  42| 
  43| -- 2) Per-line CCRS inventory id override --------------------------------------
  44| alter table public.order_lines
  45|   add column if not exists ccrs_inventory_external_id text;
  46| 
  47| -- 3) Export audit log ----------------------------------------------------------
  48| create table if not exists public.ccrs_export_batches (
```

`supabase/migrations/0034_ccrs_lot_external_id.sql` L1-L40 — inventory_lots.ccrs_inventory_external_id + SQL backfill mirroring deriveInventoryExternalId

```ts
   1| -- 0034_ccrs_lot_external_id.sql  (Run 5 / Slice 22)
   2| --
   3| -- CCRS InventoryExternalIdentifier hardening.
   4| --
   5| -- The CCRS Upload Guide requires that an item's Inventory.ExternalIdentifier is
   6| -- the SAME identifier reused on LabTest.csv, Sale.csv, Transfer.csv, and
   7| -- InventoryAdjustment.csv, and is assigned by the licensee. To keep this stable
   8| -- forever we persist ONE canonical external id per inventory lot and reuse it
   9| -- everywhere. (order_lines already has an optional per-sale override from 0031.)
  10| --
  11| -- Idempotent: safe to run multiple times.
  12| 
  13| ALTER TABLE public.inventory_lots
  14|   ADD COLUMN IF NOT EXISTS ccrs_inventory_external_id text;
  15| 
  16| -- Helpful for resolving a sold line -> its lot's canonical id at export time.
  17| CREATE INDEX IF NOT EXISTS inventory_lots_pos_product_key_idx
  18|   ON public.inventory_lots (pos_product_key);
  19| 
  20| CREATE INDEX IF NOT EXISTS inventory_lots_ccrs_ext_id_idx
  21|   ON public.inventory_lots (ccrs_inventory_external_id);
  22| 
  23| -- Backfill a canonical id for existing lots that don't have one yet, derived
  24| -- deterministically: prefer lot_code, then pos_product_key, then a LOT-<id>
  25| -- fallback. Sanitized to alphanumerics + single hyphens, clamped to 100 chars.
  26| -- This mirrors deriveInventoryExternalId() in the app layer.
  27| UPDATE public.inventory_lots
  28| SET ccrs_inventory_external_id = LEFT(
  29|   TRIM(BOTH '-' FROM regexp_replace(
  30|     COALESCE(
  31|       NULLIF(TRIM(lot_code), ''),
  32|       NULLIF(TRIM(pos_product_key), ''),
  33|       'LOT-' || id::text
  34|     ),
  35|     '[^A-Za-z0-9]+', '-', 'g'
  36|   )),
  37|   100
  38| )
  39| WHERE ccrs_inventory_external_id IS NULL;
  40| 
```

`supabase/migrations/0040_medical_doh.sql` L80-L106 — medical_exempt_sales (WAC 314-55-090(2))

```ts
  80| -- Excise-exempt sale records — WAC 314-55-090(2). Retain 5 years.
  81| -- One row per excise-exempt line item (SKU + price), tied to the card data.
  82| -- ---------------------------------------------------------------------------
  83| create table if not exists public.medical_exempt_sales (
  84|   id                          uuid primary key default gen_random_uuid(),
  85|   order_id                    uuid references public.orders(id) on delete set null,
  86|   customer_id                 uuid references public.customers(id) on delete set null,
  87|   authorization_id            uuid references public.patient_authorizations(id) on delete set null,
  88|   -- WAC 314-55-090(2)(a)
  89|   sale_date                   date not null default current_date,
  90|   -- WAC 314-55-090(2)(b) — copied from the recognition card at time of sale
  91|   unique_patient_identifier   text not null,
  92|   card_effective_on           date,
  93|   card_expires_on             date,
  94|   -- WAC 314-55-090(2)(c)
  95|   product_sku                 text not null,
  96|   product_name                text,
  97|   -- WAC 314-55-090(2)(d) — minor units (cents)
  98|   sales_price_minor           integer not null,
  99|   -- which exemption(s) applied
 100|   sales_tax_exempt            boolean not null default true,
 101|   excise_tax_exempt           boolean not null default true,
 102|   excise_amount_exempt_minor  integer not null default 0,
 103|   recorded_by                 uuid references public.staff_profiles(id) on delete set null,
 104|   created_at                  timestamptz not null default now()
 105| );
 106| create index if not exists med_exempt_order_idx on public.medical_exempt_sales (order_id);
```

`supabase/migrations/0059_intake_lot_disposition.sql` L20-L60 — lot disposition / reject_reason columns

```ts
  20| -- Per-lot disposition on inventory_lots
  21| -- ---------------------------------------------------------------------------
  22| -- disposition: NULL/'pending' (awaiting decision) | 'accepted' | 'rejected_at_dock'
  23| -- When 'rejected_at_dock', the lot's lifecycle status is set to 'rejected' by
  24| -- app logic and it is never activated into sellable inventory.
  25| alter table public.inventory_lots
  26|   add column if not exists disposition text;
  27| 
  28| alter table public.inventory_lots
  29|   add column if not exists reject_reason text;
  30| 
  31| alter table public.inventory_lots
  32|   add column if not exists reject_reason_code text;
  33| 
  34| alter table public.inventory_lots
  35|   add column if not exists dispositioned_by uuid references public.staff_profiles(id) on delete set null;
  36| 
  37| alter table public.inventory_lots
  38|   add column if not exists dispositioned_at timestamptz;
  39| 
  40| -- Backfill: any lot already active/sold_out is implicitly an accepted lot; any
  41| -- lot previously destroyed by the old reject path we leave as-is (do not rewrite
  42| -- history), but mark its disposition so the UI is consistent.
  43| update public.inventory_lots
  44|   set disposition = 'accepted'
  45|   where disposition is null
  46|     and status in ('active', 'sold_out', 'recalled');
  47| 
  48| -- A soft guard: only allow the known disposition values (NULL allowed = pending).
  49| do $$
  50| begin
  51|   if not exists (
  52|     select 1 from pg_constraint where conname = 'inventory_lots_disposition_chk'
  53|   ) then
  54|     alter table public.inventory_lots
  55|       add constraint inventory_lots_disposition_chk
  56|       check (disposition is null or disposition in ('pending', 'accepted', 'rejected_at_dock'));
  57|   end if;
  58| end$$;
  59| 
  60| create index if not exists inventory_lots_disposition_idx
```

`supabase/migrations/0064_vendor_license_number.sql` L1-L20 — vendors.license_number (FromLicenseNumber source)

```ts
   1| -- 0064_vendor_license_number.sql
   2| -- E7 (inventory intake manifest autofill).
   3| --
   4| -- Adds a stable WA cannabis LICENSE NUMBER to each vendor so the vendor-intake
   5| -- manifest transport form can auto-fill the ORIGIN license number and origin
   6| -- license name (legal_name/display_name) from the vendor record instead of
   7| -- re-typing it on every delivery. Per WAC 314-55-085 the transportation
   8| -- manifest must record the originating licensee; the license number and legal
   9| -- name are stable per vendor (unlike the per-shipment driver/vehicle, which
  10| -- stay on inbound_manifests where they already live via migration 0044).
  11| --
  12| -- Idempotent: safe to run more than once.
  13| 
  14| ALTER TABLE public.vendors
  15|   ADD COLUMN IF NOT EXISTS license_number text;
  16| 
  17| COMMENT ON COLUMN public.vendors.license_number IS
  18|   'WA cannabis license number of the vendor (originating licensee). Used to auto-fill the CCRS/WAC 314-55-085 manifest origin license fields at intake.';
  19| 
```

`supabase/migrations/0118_ccrs_command_center.sql` L25-L110 — ccrs_week_submissions, compliance_reminder_log, push_subscriptions

```ts
  25| -- APPLY MANUALLY in the Supabase SQL editor (standing rule).
  26| -- =============================================================================
  27| 
  28| -- ---------------------------------------------------------------------------
  29| -- 1) ccrs_week_submissions — ONE row per resolved Sun–Sat reporting week.
  30| -- ---------------------------------------------------------------------------
  31| create table if not exists public.ccrs_week_submissions (
  32|   id               uuid primary key default gen_random_uuid(),
  33|   -- Week key 'W-YYYY-MM-DD' (the week-start SUNDAY) — same convention as the
  34|   -- S-18 compliance calendar and ccrs-week-core.ts.
  35|   week_key         text not null unique,
  36|   week_start       date not null,
  37|   week_end         date not null,
  38|   due_date         date not null,
  39|   -- How the week was resolved.
  40|   resolution       text not null check (resolution in ('submitted', 'nothing_to_report')),
  41|   -- When the human says they completed the CCRS upload (or verified no-activity).
  42|   resolved_at      timestamptz not null default now(),
  43|   resolved_by      uuid references public.staff_profiles(id) on delete set null,
  44|   resolved_by_email text,
  45|   -- Whether the resolution happened on/before due_date (computed at write time
  46|   -- so the audit story survives later date math changes).
  47|   on_time          boolean not null default true,
  48|   -- For 'submitted': which files went up (JSON summary from the generated
  49|   -- batch: [{type, fileName, recordCount}, ...]) — drafts-only evidence trail.
  50|   files_json       jsonb,
  51|   total_records    integer not null default 0,
  52|   -- Error tracking: CCRS notifies failures BY EMAIL after upload. 'clean' when
  53|   -- no error email arrived; 'errors_reported' when one did; 'resolved' after
  54|   -- the fix was re-uploaded.
  55|   error_status     text not null default 'clean'
  56|                    check (error_status in ('clean', 'errors_reported', 'resolved')),
  57|   error_notes      text,
  58|   notes            text,
  59|   created_at       timestamptz not null default now(),
  60|   updated_at       timestamptz not null default now()
  61| );
  62| 
  63| create index if not exists idx_ccrs_week_submissions_week_start
  64|   on public.ccrs_week_submissions(week_start desc);
  65| 
  66| drop trigger if exists trg_ccrs_week_submissions_updated on public.ccrs_week_submissions;
  67| create trigger trg_ccrs_week_submissions_updated
  68|   before update on public.ccrs_week_submissions
  69|   for each row execute function public.set_updated_at();
  70| 
  71| -- ---------------------------------------------------------------------------
  72| -- 2) compliance_reminder_log — send-once dedupe for reminder emails/pushes.
  73| --    A cron may run repeatedly; a dedupe_key can only ever be sent once.
  74| -- ---------------------------------------------------------------------------
  75| create table if not exists public.compliance_reminder_log (
  76|   id           uuid primary key default gen_random_uuid(),
  77|   -- e.g. 'sunday_due:W-2026-01-11' or 'overdue_daily:W-2026-01-11:2026-01-19'
  78|   dedupe_key   text not null unique,
  79|   stage        text not null,
  80|   week_key     text,
  81|   channel      text not null default 'email' check (channel in ('email', 'push', 'email+push')),
  82|   subject      text,
  83|   sent_at      timestamptz not null default now(),
  84|   recipients   text
  85| );
  86| 
  87| create index if not exists idx_compliance_reminder_log_sent
  88|   on public.compliance_reminder_log(sent_at desc);
  89| 
  90| -- ---------------------------------------------------------------------------
  91| -- 3) push_subscriptions — Web Push (VAPID) endpoints per staff browser.
  92| -- ---------------------------------------------------------------------------
  93| create table if not exists public.push_subscriptions (
  94|   id           uuid primary key default gen_random_uuid(),
  95|   staff_id     uuid references public.staff_profiles(id) on delete cascade,
  96|   -- The PushSubscription endpoint URL is unique per browser registration.
  97|   endpoint     text not null unique,
  98|   p256dh       text not null,
  99|   auth         text not null,
 100|   user_agent   text,
 101|   created_at   timestamptz not null default now(),
 102|   last_used_at timestamptz
 103| );
 104| 
 105| create index if not exists idx_push_subscriptions_staff
 106|   on public.push_subscriptions(staff_id);
 107| 
 108| -- ---------------------------------------------------------------------------
 109| -- RLS
 110| -- ---------------------------------------------------------------------------
```

`supabase/migrations/0131_pacific_sale_date_default.sql` L1-L32 — medical_exempt_sales.sale_date default → Pacific date

```ts
   1| -- ---------------------------------------------------------------------------
   2| -- 0131_pacific_sale_date_default.sql  (GW-009 fix — run manually in the SQL editor)
   3| --
   4| -- THE PROBLEM: medical_exempt_sales.sale_date (the WAC 314-55-090(2)(a)
   5| -- excise-exempt ledger date) defaulted to `current_date` — the DATABASE
   6| -- SERVER's calendar day, which on Supabase is UTC. The store operates on
   7| -- America/Los_Angeles time: between 4/5 PM Pacific and midnight Pacific,
   8| -- UTC is already "tomorrow", so an evening exempt sale on the last day of
   9| -- the month would land in NEXT month's medical ledger, LIQ-1295 excise
  10| -- return, and CCRS RecreationalMedical period.
  11| --
  12| -- THE FIX (two layers, same PR):
  13| --   1. Application code now writes the Pacific day EXPLICITLY on every
  14| --      insert (src/lib/medical/store.ts uses pacificToday()), so the
  15| --      default is no longer relied upon at all.
  16| --   2. This migration re-points the column DEFAULT at the Pacific calendar
  17| --      day anyway, so any future insert path that forgets the column still
  18| --      gets the correct store-local date. `America/Los_Angeles` is
  19| --      DST-aware inside Postgres — no manual offset math.
  20| --
  21| -- No backfill: the owner has not cut over, and historical rows are off by
  22| -- at most one day only for evening sales at period boundaries (audit
  23| -- documented this as acceptable; see FINDINGS GW-009).
  24| --
  25| -- Idempotent: ALTER ... SET DEFAULT simply overwrites the previous default.
  26| -- Safe to re-run.
  27| -- ---------------------------------------------------------------------------
  28| 
  29| alter table public.medical_exempt_sales
  30|   alter column sale_date
  31|   set default ((now() at time zone 'America/Los_Angeles')::date);
  32| 
```

`supabase/migrations/0214_inventory_lot_received_date.sql` L25-L55 — inventory_lots.received_on (+source/set_by/set_at) — the honest CCRS CreatedDate/TransferDate source

```ts
  25| -- THE PRECEDENT WE ARE FOLLOWING (0191_inventory_audit.sql:105-118)
  26| -- -----------------------------------------------------------------
  27| -- last_counted_at is NULLABLE ON PURPOSE, because "a lot that has never been
  28| -- counted must READ as never counted until somebody counts it." Same doctrine
  29| -- here: a lot whose receipt date is unknown must READ as unknown until a human
  30| -- supplies it. We do NOT default received_on to created_at, to now(), or to
  31| -- anything else. NULL is the flag, and the flag is the point.
  32| --
  33| -- IDEMPOTENT (Rule 6): every statement is add-column-if-not-exists / guarded
  34| -- DO block / create-index-if-not-exists. Safe to re-run. The owner applies
  35| -- this MANUALLY in the Supabase SQL editor.
  36| -- ===========================================================================
  37| 
  38| -- ---------------------------------------------------------------------------
  39| -- 1. The columns
  40| -- ---------------------------------------------------------------------------
  41| alter table public.inventory_lots
  42|   add column if not exists received_on         date,
  43|   add column if not exists received_on_source  text,
  44|   add column if not exists received_on_set_by  uuid references public.staff_profiles(id) on delete set null,
  45|   add column if not exists received_on_set_at  timestamptz;
  46| 
  47| comment on column public.inventory_lots.received_on is
  48|   'The calendar day this lot was physically received (Pacific). NULL means UNKNOWN and must never be backfilled to a date on which no receipt is evidenced — it is the fla
  49| 
  50| comment on column public.inventory_lots.received_on_source is
  51|   'Where received_on came from: pos_import (read from the Cultivera export) | manifest (inbound transfer) | owner_entered (typed from the paper record). Provenance is its
  52| 
  53| comment on column public.inventory_lots.received_on_set_by is
  54|   'Staff member who last set received_on. NULL for machine-derived values.';
  55| 
```

## K. Tests and fixtures

### `tests/compliance/ccrs-batch.test.ts` (284 L) — `describe`/`it` titles

- L46: `describe("CCRS golden files — all 7 retailer file types", () => {`
- L48: `it(`${type}.csv is byte-identical to the hand-verified golden`, () => {`
- L58: `it(`${type} golden passes the offline batch verifier`, () => {`
- L64: `it("the full 7-file batch passes verifyCcrsBatch", () => {`
- L71: `describe("CCRS column headers match the official LCB templates (docs/ccrs-templates)", () => {`
- L83: `it(`${type} columns equal row 4 of ${templateFile[type]}`, () => {`
- L92: `describe("CCRS header rows / NumberRecords", () => {`
- L93: `it("NumberRecords equals the data-row count exactly", () => {`
- L106: `it("a tampered NumberRecords is rejected by the verifier", () => {`
- L115: `it("bare-LF line endings are rejected", () => {`
- L122: `describe("ccrsDate uses the PACIFIC calendar day", () => {`
- L123: `it("a UTC instant on the next day still reports the Pacific day", () => {`
- L127: `it("a plain Pacific-afternoon instant formats as expected", () => {`
- L132: `describe("ccrsCell — written the way CCRS reads (S-09b)", () => {`
- L133: `it("never adds quotes; refuses a comma (CCRS splits on every comma, P20261005A); a double quote passes through (P20261006A)", () => {`
- L141: `describe("file naming convention", () => {`
- L142: `it("UploadType_LicenseNumber_YYYYMMDDHHMMSS.csv", () => {`
- L155: `describe("upload order of operations (Group 1 → 2 → 3)", () => {`
- L156: `it("upload order covers all 7 types with Sale last", () => {`
- L161: `it("Strain/Area/Product precede Inventory, which precedes Sale", () => {`
- L167: `describe("SaleType / StrainType enums", () => {`
- L168: `it("medical orders → RecreationalMedical, others → RecreationalRetail", () => {`
- L172: `it("strain-type normalization collapses to the 3 CCRS values", () => {`
- L180: `describe("product classification (Table 2)", () => {`
- L181: `it("valid category/type pairs pass, invalid ones fail", () => {`
- L193: `it("canonicalizes legacy 2021 LCB vocabulary to the modern enum", () => {`
- L211: `describe("Sale numeric-column safety (defense in depth)", () => {`
- L213: `it("a clean Sale row passes", () => {`
- L216: `it("zero/negative/non-numeric quantity is flagged", () => {`
- L223: `it("negative or 3-decimal money is flagged", () => {`
- L233: `describe("CCRS Product.Name two-layer composition (SLICE 53)", () => {`
- L234: `it("composes the owner-approved example and guards duplication/collisions", async () => {`
- L270: `it("__runCcrsProductNameCoreTests", async () => {`
- L278: `describe("embedded self-tests still pass under vitest", () => {`
- L279: `it("__runCcrsBatchCoreTests", async () => {`

### `tests/compliance/pure-selftests.test.ts` (714 L) — `describe`/`it` titles

- L106: `describe("embedded pure self-test suites", () => {`
- L107: `it("order-pricing-core (S-2/S-3 money math + floor)", () => {`
- L110: `it("discount-engine-core (promotions engine)", () => {`
- L113: `it("brand-match-core (SLICE T1: ONE brand matcher, real catalogue fixtures)", () => {`
- L118: `it("markdown-lock-core (SLICE C1: clearance is excluded from other deals)", () => {`
- L123: `it("brand-resolve-core (rule 11: RECEIVING intake shares the ONE brand matcher)", () => {`
- L128: `it("po-receive-core (defects A+B: auto-receive refuses ambiguous names)", () => {`
- L132: `it("bundle-apportionment-core (SLICE D1: exact-cent N-for-M splitting)", () => {`
- L136: `it("saturday-headline-core (SLICE D3: headline target + exact-cent blend)", () => {`
- L140: `it("weight-label-core (SLICE W1: one grams parser for discounts AND the WAC limit)", () => {`
- L143: `it("promo-guard-core (Task R: CCRS below-cost publish guard)", () => {`
- L146: `it("sales-limits-core (WAC 314-55-095 buckets)", () => {`
- L149: `it("sales-limit-gate-core (S-1 completion gate)", () => {`
- L152: `it("chunked-in (S-7 pagination)", async () => {`
- L155: `it("exempt-sale-record-core (S-8 / WAC 314-55-090(2))", () => {`
- L160: `it("medical/tax (RCW 82.08.9998 + WAC 314-55-090 exemptions, card validity)", () => {`
- L163: `it("medical-authorization-core (DOH 608-048 issuance + validity-at-date)", () => {`
- L168: `it("medical-sale-core (Task O: DOH categories, exemption plan, high-THC gate)", () => {`
- L171: `it("medical-intake-core (Task P: RCW 69.51A.230(4) date rules, age classes, card number)", () => {`
- L176: `it("sales-hours-core (WAC 314-55-147 window)", () => {`
- L179: `it("receipt-core (Pacific timestamps, receipt shape)", () => {`
- L182: `it("pin-hash (S-10 scrypt + throttle)", () => {`
- L185: `it("at-rest-crypto (S-10 AES-256-GCM envelope)", () => {`
- L188: `it("loyalty engine (points math, tiers, code gen)", () => {`
- L191: `it("loyalty-config-core (customizer drafts, RCW discount cap)", () => {`
- L194: `it("loyalty-sale-core (Task S-a: best-deal-wins, code spread, floors)", () => {`
- L197: `it("signup-customer-core (Task V: signup → customer create-or-link)", () => {`
- L200: `it("schedule-core (week math, Pacific)", () => {`
- L203: `it("employee-lifecycle-core (Task S-b: RCW 49.94 order, activation gate, deadlines, sick leave)", () => {`
- L207: `it("user-guards-core (Task S-c: self-rule, rank rule, privilege ceiling, last-owner rule)", () => {`
- L211: `it("campaign-rules-core (Task S-d: WAC 314-55-155 per-channel rules, warnings map)", () => {`
- L215: `it("competitive-playbook-core (Task S-d: legal plays, in-app tool links, guardrails)", () => {`
- L219: `it("midjourney-core (Creative Studio brief -> prompt assembly)", () => {`
- L222: `it("flux-core (Task U: verified per-endpoint FLUX request contracts)", () => {`
- L225: `it("flux-presets-core (R62: general-purpose prompt templates, snippets, prompt lint)", () => {`
- L228: `it("flux-video-core (R62: schema-exact FLUX 3 video t2v/i2v/v2v/edit/upscale/draft_enhance bodies)", () => {`
- L231: `it("creative-placements-core (Task U: verified destination sizes, 4MP ceiling)", () => {`
- L234: `it("ccrs-week-core (Task W: Sun–Sat week, due next Sunday, reminder planner)", () => {`
- L239: `it("ccrs-deadline-core (Slice 106 + Task W: LIQ-1295 due dates + monthly reminder planner)", () => {`
- L244: `it("ccrs-error-triage-core (Task W: error-email triage + examiner draft)", () => {`
- L252: `it("ccrs-submit-gate-core (S-01/N-06: the upload gate — errors block, warnings do not)", () => {`
- L260: `it("ccrs-preflight-core (S-02: E7-E13 blocking pre-flight checks)", () => {`
- L264: `it("ccrs-lot-product-core (Part 17 S-17b: why a lot's product is not in Product.csv)", () => {`
- L269: `it("ccrs-signin-core (Part 11 §G S-17c: CCRS signs in with WA.gov, separate PREprod account)", () => {`
- L274: `it("ccrs-handover-core (Part 09 S-17d: first upload date and hand-over warnings)", () => {`
- L279: `it("ccrs-mail-core (Part 09 S-18a: CCRS mailbox monitor, classify and prove)", () => {`
- L284: `it("ccrs-strategy-core (Part 09 S-18b: strategy report for CCRS error email)", () => {`
- L289: `it("ccrs-watchdog-core (Part 09 S-18c: no CCRS answer after 60 minutes; mailbox monitor down)", () => {`
- L294: `it("ccrs-reseed-core (Part 17 G-1, S-15: re-seed / diff of the ledger from a later delivery)", () => {`
- L299: `it("ccrs-name-repair-core (D252 S1: garbled accents from the examiner export repaired)", () => {`
- L304: `it("ccrs-upload-gate-core (D252 S1: each group waits for CCRS's email on the one before)", () => {`
- L309: `it("ccrs-auto-upload-core (D253: assisted uploader - Group 1 -> 2 -> 3, each group waits for CCRS's emails, nothing retried blindly; D254: keep-alive `
- L314: `it("ccrs-stale-mail-core (D255: an old email whose every file is closed or abandoned may be set aside; the hub lists every open email)", () => {`
- L319: `it("ccrs-autobot-test-core (D254: seven PREprod practice files, one per type, fresh ids, pass both last checks)", () => {`
- L324: `it("ccrs-held-back-fix-core (D251 S1: restock Products, CCRS initial qty, one row per re-used id, filed strain; D252: silence reverted)", () => {`
- L329: `it("ccrs-equalize-core (Part 17 §E, S-14: equalize waves)", () => {`
- L334: `it("ccrs-copy-verify-core (Part 17 §G G-3, S-16: copy diff verifier)", () => {`
- L339: `it("ccrs-issue-display-core (Part 17 S-17a: every withheld row shown with its next step)", () => {`
- L344: `it("ccrs-ledger-core (Bible v2 S-11: ledger routing, strain casing, filed product name)", () => {`
- L347: `it("menu-feed-core (syndication feed mapping: strain normalize, stock, quantity, image)", () => {`
- L350: `it("leafly-payload-core (Leafly v2 wire format: cents, quantity, null-not-NA)", () => {`
- L353: `it("leafly-payload-validate-core (SLICE L-2: fail-closed last gate before the wire)", () => {`
- L358: `it("leafly-orderability-core (SLICE L-3: fail-closed pickup + DOH/endorsement gates)", () => {`
- L363: `it("leafly-readback-core (SLICE L-4: GET /menu parse + reconcile, fails soft)", () => {`
- L368: `it("leafly-certification-core (SLICE L-4: Leafly's five criteria, fails closed)", () => {`
- L373: `it("leafly-readback-proof-core (SLICE L-52: stored read-back verdict proves criterion 5)", () => {`
- L378: `it("strain-placeholder-core (SLICE L-52: placeholder strains become null)", () => {`
- L383: `it("leafly-readback-baseline-core (SLICE L-52: sync-state rebuild baseline)", () => {`
- L388: `it("leafly-hmac-core (SLICE L-5: raw-body HMAC, timing-safe, fails closed)", () => {`
- L400: `it("leafly-order-map-core (SLICE L-5: status vocabulary in both directions)", () => {`
- L409: `it("leafly-webhook-parse-core (SLICE L-5: fails soft, because the spec demands 200)", () => {`
- L416: `it("leafly-preview-core (SLICE L-5: the money a shopper reads before buying)", () => {`
- L434: `it("leafly-auto-ack-core (SLICE L-33: the machine presses the button)", () => {`
- L460: `it("leafly-auto-ack-sweep-core (SLICE L-33: the net under the net)", () => {`
- L496: `it("leafly-order-ack-core (SLICE L-6: talking back to Leafly, one-way doors)", () => {`
- L531: `it("leafly-schedule-core (SLICE L-7: both automation and the manual button)", () => {`
- L570: `it("leafly-evidence-core (SLICE L-8: the webhook evidence reader)", () => {`
- L591: `it("order-origin-core (SLICE L-2: website vs Leafly vs register)", () => {`
- L603: `it("leafly-bridge-core (SLICE L-10: arrival announces/prints, acceptance creates)", () => {`
- L625: `it("weedmaps-payload-core (Task X: verified Request_MenuItem variants/price/weight)", () => {`
- L632: `it("integration-credentials-core (DB-over-env overrides + masking; L-5 Leafly keys)", () => {`
- L636: `it("sync-plan-core (Task X: payload-hash idempotency + delta sync plan)", () => {`
- L639: `it("preflight-core (Task X: pre-push validation — dup ids, prices, weights)", () => {`
- L642: `it("richness-core (Task X: menu richness scoring + connection health)", () => {`
- L645: `it("sync-settings-core (Task X + L-7: transmission parameters AND the schedule)", () => {`
- L656: `it("apply-settings-core (Task X: owner toggles applied to channel payloads)", () => {`
- L659: `it("syndication-playbook (Task X: verified connect/stay/reconnect playbook + AI grounding)", () => {`
- L662: `it("leafly-order-cart-core (SLICE L-48: changing a Leafly order's items)", () => {`
- L671: `it("leafly-badge-core (Inventory LEAFLY badge)", () => {`
- L676: `it("leafly-register-lines-core (Leafly order -> register cart ids)", () => {`
- L683: `it("outbound-history-core (L-49: Order-API call history, PII-safe display/export)", () => {`
- L688: `it("ccrs-hub-flow-core (W-1: the CCRS hub never drops PREprod; email Apply scoped to the email's env)", () => {`
- L693: `it("ccrs-hub-view-core (W-2: the CCRS hub shell renders at once; heavy panels stream and never blank the page)", () => {`
- L698: `it("ccrs-inflight-hold-core (W-3: a record already in a file waiting for its CCRS answer is not sent twice)", () => {`
- L703: `it("cart-picker-core (L-50: picker offers only sizes the Leafly payload sends)", () => {`
- L708: `it("cultivera-missing-lines-core (CV-ML: lines Cultivera left out of a rebuilt manifest are added under their filed CCRS ids)", () => {`

### Golden fixtures (`tests/compliance/golden/ccrs/`)

- `Area.golden.csv`: rows=6, CRLF=yes; R1=`SubmittedBy,Greenway Marijuana`; R4=`LicenseNumber,Area,IsQuarantine,ExternalIdentifier,CreatedBy,CreatedDate,UpdatedBy,UpdatedDate,Operation`
- `Inventory.golden.csv`: rows=5, CRLF=yes; R1=`SubmittedBy,Greenway Marijuana`; R4=`LicenseNumber,Strain,Area,Product,InitialQuantity,QuantityOnHand,TotalCost,IsMedical,ExternalIdentifier,CreatedBy,Create`
- `InventoryAdjustment.golden.csv`: rows=5, CRLF=yes; R1=`SubmittedBy,Greenway Marijuana`; R4=`LicenseNumber,InventoryExternalIdentifier,AdjustmentReason,AdjustmentDetail,Quantity,AdjustmentDate,ExternalIdentifier,C`
- `InventoryTransfer.golden.csv`: rows=5, CRLF=yes; R1=`SubmittedBy,Greenway Marijuana`; R4=`FromLicenseNumber,ToLicenseNumber,FromInventoryExternalIdentifier,ToInventoryExternalIdentifier,Quantity,TransferDate,Ex`
- `Product.golden.csv`: rows=6, CRLF=yes; R1=`SubmittedBy,Greenway Marijuana`; R4=`LicenseNumber,InventoryCategory,InventoryType,Name,Description,UnitWeightGrams,ExternalIdentifier,CreatedBy,CreatedDate,`
- `Sale.golden.csv`: rows=7, CRLF=yes; R1=`SubmittedBy,Greenway Marijuana`; R4=`LicenseNumber,SoldToLicenseNumber,InventoryExternalIdentifier,PlantExternalIdentifier,SaleType,SaleDate,Quantity,UnitPri`
- `Strain.golden.csv`: rows=6, CRLF=yes; R1=`SubmittedBy,Greenway Marijuana`; R4=`LicenseNumber,Strain,StrainType,CreatedBy,CreatedDate`

