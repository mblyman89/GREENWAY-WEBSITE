/**
 * src/lib/accounting/fixed-asset-journal-core.ts   (BK13, bible D-43)
 *
 * Turns fixed-assets-core's answers into journals. Pure.
 *
 *   planAssetAcquisition -> Dr 21xxx (accountCodeForClass) / Cr 10200 (paid from
 *                           the bank) or Cr 30000 (on account). sourceKind
 *                           "purchase", ref fa-acq:<entity>:<TAG>.
 *   planDepreciation     -> Dr 78010 / Cr 21900 for one tax year, dated 12-31,
 *                           sourceKind "depreciation", ref depr:<entity>:<TAG>:<year>.
 *                           The amount is COMPUTED when fixed-assets-core ships
 *                           a verified table for the class (39-year real
 *                           property today). For other classes the owner enters
 *                           the figure from the CPA / Sage schedule; the module
 *                           refuses to invent a rate (its own rule).
 *
 * Land is never depreciated (Pub. 946); the core throws and we pass the
 * message through. 78010 requires a 280E cost class: the cannabis entity's is
 * nondeductible_280e, the ATM / landholding entities' separate_business.
 */

import { bankAccountFor } from "@/lib/accounting/related-company-core";
import {
  accountCodeForClass,
  depreciationForYearCents,
  FIXED_ASSET_ACCOUNTS,
  propertyClassInfo,
  PROPERTY_CLASSES,
  type PropertyClass,
} from "@/lib/accounting/fixed-assets-core";
import type { EntityCode } from "@/lib/accounting/posting-core";

export const DEPRECIATION_EXPENSE = "78010";
export const ACCOUNTS_PAYABLE = "30000";

type Line = { accountCode: string; amountCents: number; description: string; costClass: string };
export type FaPlan = { entityCode: EntityCode; journalDate: string; sourceKind: "purchase" | "depreciation"; sourceRef: string; memo: string; lines: Line[] };
export type FaResult = { ok: true; plan: FaPlan; computed?: boolean } | { ok: false; code: string; message: string };

const ENTITIES: readonly EntityCode[] = ["greenway", "atm", "landholding"];
const fmt = (c: number) => `$${(c / 100).toFixed(2)}`;

export function isPropertyClass(s: string): s is PropertyClass {
  return PROPERTY_CLASSES.some((c) => c.slug === s);
}

export function costClassForEntity(e: EntityCode): string {
  return e === "greenway" ? "nondeductible_280e" : "separate_business";
}

function cleanTag(t: string): string {
  return (t ?? "").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "-").replace(/-+/g, "-");
}

function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function planAssetAcquisition(input: {
  entityCode: EntityCode;
  assetTag: string;
  description: string;
  propertyClass: string;
  costCents: number;
  acquiredOn: string;
  paidFrom: "bank" | "payable";
}): FaResult {
  const tag = cleanTag(input.assetTag);
  if (!ENTITIES.includes(input.entityCode)) return { ok: false, code: "BAD_ENTITY", message: "Pick the business that owns the asset." };
  if (tag.length < 2) return { ok: false, code: "NO_TAG", message: "Give the asset a tag (e.g. SAFE-2026) so its depreciation can be tied back to it." };
  if (!isPropertyClass(input.propertyClass)) return { ok: false, code: "BAD_CLASS", message: "Pick a property class." };
  if (!Number.isSafeInteger(input.costCents) || input.costCents <= 0) return { ok: false, code: "BAD_AMOUNT", message: "The cost must be more than zero." };
  if (!isIsoDate(input.acquiredOn)) return { ok: false, code: "NO_DATE", message: "Enter the date the asset was bought." };
  const account = accountCodeForClass(input.propertyClass);
  const credit = input.paidFrom === "payable" ? ACCOUNTS_PAYABLE : bankAccountFor(input.entityCode);
  const desc = (input.description ?? "").trim() || tag;
  return {
    ok: true,
    plan: {
      entityCode: input.entityCode,
      journalDate: input.acquiredOn,
      sourceKind: "purchase",
      sourceRef: `fa-acq:${input.entityCode}:${tag}`,
      memo: `Capitalise ${tag} — ${desc} (${propertyClassInfo(input.propertyClass).label})`,
      lines: [
        { accountCode: account, amountCents: input.costCents, description: `${tag}: ${desc}`, costClass: "none" },
        {
          accountCode: credit,
          amountCents: -input.costCents,
          description: credit !== ACCOUNTS_PAYABLE ? `Paid ${fmt(input.costCents)} from the bank for ${tag}.` : `Owed to the seller for ${tag}.`,
          costClass: "none",
        },
      ],
    },
  };
}

export function planDepreciation(input: {
  entityCode: EntityCode;
  assetTag: string;
  description: string;
  propertyClass: string;
  basisCents: number;
  placedInServiceYear: number;
  placedInServiceMonth: number;
  taxYear: number;
  /** Required when the class has no verified table; ignored otherwise. */
  ownerAmountCents?: number | null;
}): FaResult {
  const tag = cleanTag(input.assetTag);
  if (!ENTITIES.includes(input.entityCode)) return { ok: false, code: "BAD_ENTITY", message: "Pick the business that owns the asset." };
  if (tag.length < 2) return { ok: false, code: "NO_TAG", message: "Enter the asset tag used when it was capitalised." };
  if (!isPropertyClass(input.propertyClass)) return { ok: false, code: "BAD_CLASS", message: "Pick a property class." };
  if (!Number.isInteger(input.taxYear) || input.taxYear < 2026 || input.taxYear > 2100) {
    return { ok: false, code: "BAD_YEAR", message: "Depreciation is booked in this system from tax year 2026 onward." };
  }
  const info = propertyClassInfo(input.propertyClass);
  if (!info.depreciable) return { ok: false, code: "NOT_DEPRECIABLE", message: `${info.label} is never depreciated. ${info.note}` };

  let cents: number;
  let computed = false;
  if (info.computable) {
    try {
      cents = depreciationForYearCents(
        {
          assetTag: tag,
          description: input.description,
          entityCode: input.entityCode,
          propertyClass: input.propertyClass,
          depreciableBasisCents: input.basisCents,
          placedInServiceYear: input.placedInServiceYear,
          placedInServiceMonth: input.placedInServiceMonth,
        },
        input.taxYear,
      );
      computed = true;
    } catch (e) {
      return { ok: false, code: "SCHEDULE_REFUSED", message: e instanceof Error ? e.message : String(e) };
    }
  } else {
    const a = input.ownerAmountCents;
    if (a == null || !Number.isSafeInteger(a) || a <= 0) {
      return {
        ok: false,
        code: "NEEDS_OWNER_AMOUNT",
        message: `${info.label} has no verified rate table in this system, so it will not guess. Enter this year's depreciation from your CPA's / Sage depreciation schedule.`,
      };
    }
    cents = a;
  }
  if (cents <= 0) return { ok: false, code: "NOTHING_DUE", message: `No depreciation is due on ${tag} for ${input.taxYear}.` };

  const cc = costClassForEntity(input.entityCode);
  return {
    ok: true,
    computed,
    plan: {
      entityCode: input.entityCode,
      journalDate: `${input.taxYear}-12-31`,
      sourceKind: "depreciation",
      sourceRef: `depr:${input.entityCode}:${tag}:${input.taxYear}`,
      memo: `${input.taxYear} depreciation — ${tag}${computed ? " (MACRS table)" : " (from your schedule)"}`,
      lines: [
        { accountCode: DEPRECIATION_EXPENSE, amountCents: cents, description: `${input.taxYear} depreciation on ${tag}.`, costClass: cc },
        { accountCode: FIXED_ASSET_ACCOUNTS.accumulatedDepreciation, amountCents: -cents, description: `Accumulated depreciation on ${tag}.`, costClass: "none" },
      ],
    },
  };
}
