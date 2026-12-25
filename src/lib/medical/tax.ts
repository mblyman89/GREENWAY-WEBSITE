/**
 * src/lib/medical/tax.ts
 *
 * PURE medical-cannabis tax-exemption logic, grounded in WAC 314-55-090,
 * HB 1453 (DOH 608-050), and RCW 69.51A.230. See docs/medical-doh-requirements.md.
 *
 * KEY RULE (do not conflate the two exemptions):
 *   - SALES tax — RCW 82.08.9998: exempt ONLY on 246-70 COMPLIANT
 *     products sold by an endorsed store to a carded patient/DP ((1)(a)), and
 *     on High-CBD compliant products sold to ANYONE ((1)(c)). A card alone
 *     does NOT exempt sales tax on non-compliant product.
 *     (CORRECTED 2026-07-12 — the earlier "carded ⇒ sales exempt on ANY
 *     cannabis" rule under-collected sales tax; see
 *     docs/MEDICAL_CANNABIS_COMPLIANCE.md §5a.)
 *   - EXCISE tax (37%) is exempt ONLY when the product is DOH-compliant
 *     (chapter 246-70 WAC) AND the buyer is in the MCR AND the store is
 *     endorsed (WAC 314-55-090(1)).
 *
 * All money in MINOR UNITS (cents); rates in basis points (3700 = 37%).
 */
import { METRIC_GRAMS_PER_OUNCE } from "@/lib/compliance/grams-per-ounce";
import { pacificDayKey } from "@/lib/reports/timezone";
import { salesTaxRatesToday } from "@/lib/tax/sales-tax-schedule-core";

export type MedTaxSettings = {
  exciseRateBps: number; // 3700 = 37%
  stateSalesRateBps: number; // 650
  localSalesRateBps: number; // 290
  /** Store holds a valid LCB medical endorsement (RCW 69.50.375). */
  medicallyEndorsed: boolean;
};

export const DEFAULT_MED_TAX_SETTINGS: MedTaxSettings = {
  // GW-067: today's rates from the dated schedule (getters, so they follow the clock).
  get exciseRateBps() {
    return salesTaxRatesToday().exciseBps;
  },
  get stateSalesRateBps() {
    return salesTaxRatesToday().stateBps;
  },
  get localSalesRateBps() {
    return salesTaxRatesToday().localBps;
  },
  // A-06 / OD-27: fail CLOSED. Without a resolved endorsement the store is
  // NOT endorsed, so a missing setting can never take tax off. Callers that
  // need the real value read getMedTaxSettings() (endorsement-switch-core).
  medicallyEndorsed: false,
};

export function combinedSalesBps(s: MedTaxSettings): number {
  return s.stateSalesRateBps + s.localSalesRateBps;
}

export function applyBps(amountMinor: number, bps: number): number {
  return Math.round((amountMinor * bps) / 10000);
}

/** Buyer's medical standing for a transaction. */
export type MedicalContext = {
  /** Buyer presented a recognition card that is valid + in the MCR database. */
  cardValidInDatabase: boolean;
};

/** Per-line product facts that affect exemption. */
export type MedLineInput = {
  taxableBaseMinor: number; // pre-tax, post-discount base for the line
  isCannabis: boolean; // subject to excise when not exempt
  /** Product is DOH-compliant per WAC 246-70-040 (lab-tested, DOH logo). */
  dohCompliant: boolean;
  /**
   * Product is a High-CBD compliant product (WAC 246-70-040 high-CBD class).
   * RCW 82.08.9998(1)(c): sales-tax exempt for ANYONE at an endorsed store.
   */
  highCbd?: boolean;
};

export type MedLineTax = {
  salesTaxMinor: number;
  exciseTaxMinor: number;
  totalTaxMinor: number;
  salesExempt: boolean;
  exciseExempt: boolean;
  /** Excise that WOULD have applied but was exempted (for recordkeeping). */
  exciseExemptedMinor: number;
};

/**
 * Compute taxes for a single line, honoring the two independent medical
 * exemptions precisely.
 */
export function computeMedLineTax(
  line: MedLineInput,
  med: MedicalContext,
  s: MedTaxSettings,
): MedLineTax {
  const base = Math.max(0, Math.round(line.taxableBaseMinor));
  const endorsed = s.medicallyEndorsed;
  const carded = endorsed && med.cardValidInDatabase;

  // Sales tax (RCW 82.08.9998): exempt only on 246-70 COMPLIANT cannabis
  // product — for a carded patient at an endorsed store ((1)(a)), or High-CBD
  // compliant product for ANYONE ((1)(c)). A card alone exempts nothing on a
  // non-compliant product.
  const salesExempt =
    line.isCannabis &&
    line.dohCompliant &&
    (carded || (endorsed && line.highCbd === true));
  const salesTaxMinor = salesExempt ? 0 : applyBps(base, combinedSalesBps(s));

  // Excise: only cannabis is ever subject. Exempt only when carded AND the
  // product is DOH-compliant.
  const exciseApplies = line.isCannabis;
  const exciseExempt = exciseApplies && carded && line.dohCompliant;
  const exciseWouldBe = exciseApplies ? applyBps(base, s.exciseRateBps) : 0;
  const exciseTaxMinor = exciseExempt ? 0 : exciseWouldBe;
  const exciseExemptedMinor = exciseExempt ? exciseWouldBe : 0;

  return {
    salesTaxMinor,
    exciseTaxMinor,
    totalTaxMinor: salesTaxMinor + exciseTaxMinor,
    salesExempt,
    exciseExempt,
    exciseExemptedMinor,
  };
}

export type MedCartTotals = {
  taxableBaseMinor: number;
  salesTaxMinor: number;
  exciseTaxMinor: number;
  totalTaxMinor: number;
  grandTotalMinor: number;
  exciseExemptedMinor: number;
  /** Lines that are excise-exempt require WAC 314-55-090(2) records. */
  exciseExemptLineCount: number;
};

export function computeMedCart(
  lines: MedLineInput[],
  med: MedicalContext,
  s: MedTaxSettings,
): MedCartTotals {
  let taxableBaseMinor = 0;
  let salesTaxMinor = 0;
  let exciseTaxMinor = 0;
  let exciseExemptedMinor = 0;
  let exciseExemptLineCount = 0;
  for (const line of lines) {
    const t = computeMedLineTax(line, med, s);
    taxableBaseMinor += Math.max(0, Math.round(line.taxableBaseMinor));
    salesTaxMinor += t.salesTaxMinor;
    exciseTaxMinor += t.exciseTaxMinor;
    exciseExemptedMinor += t.exciseExemptedMinor;
    if (t.exciseExempt) exciseExemptLineCount += 1;
  }
  const totalTaxMinor = salesTaxMinor + exciseTaxMinor;
  return {
    taxableBaseMinor,
    salesTaxMinor,
    exciseTaxMinor,
    totalTaxMinor,
    grandTotalMinor: taxableBaseMinor + totalTaxMinor,
    exciseExemptedMinor,
    exciseExemptLineCount,
  };
}

// ---------------------------------------------------------------------------
// Recognition-card validity
// ---------------------------------------------------------------------------
export type RecognitionCard = {
  uniquePatientIdentifier: string | null;
  effectiveOn: string | null; // ISO date
  expiresOn: string | null; // ISO date
  inDohDatabase: boolean;
  status: string; // active | expired | revoked
};

export type CardValidity = {
  valid: boolean;
  reason: string | null;
};

/**
 * Is a recognition card valid for tax-exemption purposes on a given date?
 * Requires: status active, in the MCR database, a unique patient identifier,
 * and the date within [effectiveOn, expiresOn].
 */
export function cardValidity(card: RecognitionCard, onDate: Date = new Date()): CardValidity {
  if (card.status !== "active") return { valid: false, reason: `Card status is ${card.status}` };
  if (!card.inDohDatabase) return { valid: false, reason: "Not in the DOH database (MCR)" };
  if (!card.uniquePatientIdentifier) return { valid: false, reason: "Missing unique patient identifier" };
  // GW-009: compare against the store's PACIFIC calendar day, not the UTC day.
  // Between 4/5 PM Pacific and midnight, UTC is already "tomorrow", which
  // treated a card expiring TODAY as already expired for evening sales.
  const day = pacificDayKey(onDate);
  if (card.effectiveOn && day < card.effectiveOn) return { valid: false, reason: "Card not yet effective" };
  if (card.expiresOn && day > card.expiresOn) return { valid: false, reason: "Card expired" };
  return { valid: true, reason: null };
}

// ---------------------------------------------------------------------------
// Authorization-form validation checklist (DOH 608-048)
// ---------------------------------------------------------------------------
export type FormChecklist = {
  formCompleteSigned: boolean;
  tamperResistantVerified: boolean;
  identityVerified: boolean;
  embossedSealVerified: boolean;
};

/** All four checks must pass before a consultant may create a card. */
export function canIssueCard(c: FormChecklist): boolean {
  return c.formCompleteSigned && c.tamperResistantVerified && c.identityVerified && c.embossedSealVerified;
}

// ---------------------------------------------------------------------------
// Elevated purchase limits (carded patient in MCR). Units kept verbatim.
// ---------------------------------------------------------------------------
// GW-016: 28.35 is the DOH medical-allowance CONVENTION (named + documented in
// the shared grams-per-ounce module), deliberately different from the
// statutory 28 g/oz the sales-limit ENGINE enforces — the stricter statutory
// cap always wins at the register. Do not "unify" these two constants.
export const MEDICAL_PURCHASE_LIMITS = {
  usableGrams: 3 * METRIC_GRAMS_PER_OUNCE, // 3 oz usable cannabis
  solidGrams: 48 * METRIC_GRAMS_PER_OUNCE, // 48 oz product eaten/swallowed (solid)
  liquidGrams: 216 * METRIC_GRAMS_PER_OUNCE, // 216 oz infused liquid
  concentrateGrams: 21, // 21 g concentrate
} as const;

export const RECREATIONAL_PURCHASE_LIMITS = {
  usableGrams: 1 * METRIC_GRAMS_PER_OUNCE, // 1 oz usable
  solidGrams: 16 * METRIC_GRAMS_PER_OUNCE, // 16 oz solid
  liquidGrams: 72 * METRIC_GRAMS_PER_OUNCE, // 72 oz liquid
  concentrateGrams: 7, // 7 g concentrate
} as const;

// ---------------------------------------------------------------------------
// Inline tests
// ---------------------------------------------------------------------------
function ok0(c: boolean, m: string): void {
  if (!c) throw new Error(`Test failed: ${m}`);
}

export function __runMedTaxTests(): void {
  ok0(DEFAULT_MED_TAX_SETTINGS.medicallyEndorsed === false, "A-06: default is NOT endorsed (fail closed)");
  // The exemption arithmetic below is tested for an ENDORSED store.
  const s: MedTaxSettings = { ...DEFAULT_MED_TAX_SETTINGS, medicallyEndorsed: true };
  let n = 0;
  const ok = (c: boolean, m: string) => {
    n++;
    if (!c) throw new Error(`Test failed: ${m}`);
  };

  // Recreational: full tax. $100 cannabis -> 9.3% + 37%
  const rec = computeMedLineTax(
    { taxableBaseMinor: 10000, isCannabis: true, dohCompliant: false },
    { cardValidInDatabase: false },
    s,
  );
  ok(rec.salesTaxMinor === 930, "rec sales 9.3%");
  ok(rec.exciseTaxMinor === 3700, "rec excise 37%");
  ok(!rec.salesExempt && !rec.exciseExempt, "rec no exemptions");

  // Carded + DOH-compliant: BOTH exempt
  const both = computeMedLineTax(
    { taxableBaseMinor: 10000, isCannabis: true, dohCompliant: true },
    { cardValidInDatabase: true },
    s,
  );
  ok(both.salesTaxMinor === 0 && both.exciseTaxMinor === 0, "both exempt zero tax");
  ok(both.salesExempt && both.exciseExempt, "both exempt flags");
  ok(both.exciseExemptedMinor === 3700, "excise exempted recorded");

  // Carded + NON-DOH-compliant: NO exemption at all (RCW 82.08.9998 limits the
  // sales exemption to compliant product; the excise needs compliance too).
  const partial = computeMedLineTax(
    { taxableBaseMinor: 10000, isCannabis: true, dohCompliant: false },
    { cardValidInDatabase: true },
    s,
  );
  ok(!partial.salesExempt && !partial.exciseExempt, "carded non-compliant: NO exemptions");
  ok(partial.salesTaxMinor === 930 && partial.exciseTaxMinor === 3700, "full 9.3% + 37% due");

  // High-CBD compliant product for an UNCARDED buyer: sales-tax-free for
  // anyone (RCW 82.08.9998(1)(c)); excise still due without a card.
  const cbd = computeMedLineTax(
    { taxableBaseMinor: 10000, isCannabis: true, dohCompliant: true, highCbd: true },
    { cardValidInDatabase: false },
    s,
  );
  ok(cbd.salesExempt && !cbd.exciseExempt, "high-CBD uncarded: sales exempt only");
  ok(cbd.salesTaxMinor === 0 && cbd.exciseTaxMinor === 3700, "high-CBD uncarded: excise still 37%");

  // Non-cannabis accessory for carded patient: normal sales tax, no excise ever
  const acc = computeMedLineTax(
    { taxableBaseMinor: 10000, isCannabis: false, dohCompliant: false },
    { cardValidInDatabase: true },
    s,
  );
  ok(acc.salesTaxMinor === 930 && acc.exciseTaxMinor === 0, "accessory carded: sales tax due, no excise");
  ok(!acc.salesExempt && !acc.exciseExempt, "accessory never exempt");

  // Endorsement off → no exemptions even if carded
  const noEndorse = computeMedLineTax(
    { taxableBaseMinor: 10000, isCannabis: true, dohCompliant: true },
    { cardValidInDatabase: true },
    { ...s, medicallyEndorsed: false },
  );
  ok(noEndorse.salesTaxMinor === 930 && noEndorse.exciseTaxMinor === 3700, "no endorsement: full tax");

  // Cart aggregation
  const cart = computeMedCart(
    [
      { taxableBaseMinor: 10000, isCannabis: true, dohCompliant: true },
      { taxableBaseMinor: 5000, isCannabis: true, dohCompliant: false },
    ],
    { cardValidInDatabase: true },
    s,
  );
  ok(cart.exciseExemptLineCount === 1, "one excise-exempt line");
  ok(cart.exciseTaxMinor === applyBps(5000, 3700), "excise only on non-compliant line");
  ok(cart.salesTaxMinor === applyBps(5000, 930), "sales tax due on the non-compliant line only");

  // Card validity
  const validCard: RecognitionCard = {
    uniquePatientIdentifier: "UPID-123",
    effectiveOn: "2024-01-01",
    expiresOn: "2030-01-01",
    inDohDatabase: true,
    status: "active",
  };
  ok(cardValidity(validCard, new Date("2026-06-30")).valid, "valid card");
  ok(!cardValidity({ ...validCard, expiresOn: "2024-01-01" }, new Date("2026-06-30")).valid, "expired");
  // GW-009 pinned scenario: 2026-07-01T02:00Z is 7 PM PACIFIC on June 30.
  // A card expiring June 30 must still be VALID for that evening sale (the
  // old UTC-day compare said "July 1 > June 30 -> expired" a few hours early)…
  ok(
    cardValidity({ ...validCard, expiresOn: "2026-06-30" }, new Date("2026-07-01T02:00:00Z")).valid,
    "GW-009: card expiring today honored through the Pacific evening",
  );
  // …and once it IS the next Pacific day (July 1, 8 AM Pacific), it's expired.
  ok(
    !cardValidity({ ...validCard, expiresOn: "2026-06-30" }, new Date("2026-07-01T15:00:00Z")).valid,
    "GW-009: card expired on the next Pacific day",
  );
  // Effective-date side: a card effective June 30 works at 7 PM Pacific June 30.
  ok(
    cardValidity({ ...validCard, effectiveOn: "2026-06-30" }, new Date("2026-07-01T02:00:00Z")).valid,
    "GW-009: card effective today usable in the Pacific evening",
  );
  ok(!cardValidity({ ...validCard, inDohDatabase: false }).valid, "not in db");
  ok(!cardValidity({ ...validCard, status: "revoked" }).valid, "revoked");
  ok(!cardValidity({ ...validCard, uniquePatientIdentifier: null }).valid, "no upid");

  // Form checklist
  ok(
    canIssueCard({
      formCompleteSigned: true,
      tamperResistantVerified: true,
      identityVerified: true,
      embossedSealVerified: true,
    }),
    "all checks pass -> can issue",
  );
  ok(
    !canIssueCard({
      formCompleteSigned: true,
      tamperResistantVerified: false,
      identityVerified: true,
      embossedSealVerified: true,
    }),
    "missing check -> cannot issue",
  );

  console.log(`medical/tax.ts: ${n} tests passed`);
}
