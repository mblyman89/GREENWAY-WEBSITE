/**
 * src/lib/accounting/cash-moves-core.ts   (BK12, bible D-39 / D-40)
 *
 * Pure planners for physical cash moving inside the building.
 *
 *   tillOpenSourceRef  -> `till-open:<drawer session id>`, the idempotency key
 *                         for buildTillOpenJournal (Dr 10110 / Cr 10100).
 *   planAtmVaultLoad   -> cash carried from the store vault into the ATM.
 *                         10100 belongs to Greenway only (0173 seed) and 10300
 *                         is the ATM entity's cash, so this is TWO books:
 *                           greenway: Dr 36000 / Cr 10100
 *                           atm:      Dr 10300 / Cr 36000
 *                         36000 because Michael stated "I want to classify the
 *                         cash in the atm as a loan" (books-76, D-59).
 *                         Ref is a v5 uuid of `atm-load:<date>:<cents>#<n>`,
 *                         so the same load entered twice is one pair.
 */

import { sweepRefUuid } from "@/lib/atm/atm-sweep-core";

export const ACCOUNT_VAULT = "10100";
export const ACCOUNT_ATM_CASH = "10300";
export const ACCOUNT_DUE_TO_FROM = "36000";

export function tillOpenSourceRef(sessionId: string): string {
  return `till-open:${sessionId}`;
}

type Line = { accountCode: string; amountCents: number; description: string };

export type AtmLoadPlan = {
  ref: string;
  naturalKey: string;
  journalDate: string;
  memo: string;
  greenway: { lines: Line[]; sourceRef: string };
  atm: { lines: Line[]; sourceRef: string };
  assumptionNote: string;
};

export type AtmLoadResult = { ok: true; plan: AtmLoadPlan } | { ok: false; code: string; message: string };

const fmt = (c: number) => `$${(c / 100).toFixed(2)}`;

function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function planAtmVaultLoad(input: { loadDate: string; amountCents: number; occurrence?: number }): AtmLoadResult {
  if (!isIsoDate(input.loadDate)) return { ok: false, code: "NO_DATE", message: "Enter the date the ATM was loaded." };
  if (!Number.isSafeInteger(input.amountCents) || input.amountCents <= 0) {
    return { ok: false, code: "BAD_AMOUNT", message: "The amount loaded must be more than zero, in dollars and cents." };
  }
  const n = input.occurrence ?? 1;
  if (!Number.isSafeInteger(n) || n < 1) return { ok: false, code: "BAD_OCCURRENCE", message: "Load number must be 1 or more." };
  const c = input.amountCents;
  const naturalKey = `atm-load:${input.loadDate}:${c}#${n}`;
  return {
    ok: true,
    plan: {
      ref: sweepRefUuid(naturalKey),
      naturalKey,
      journalDate: input.loadDate,
      memo: `ATM loaded with ${fmt(c)} from the store vault on ${input.loadDate}`,
      greenway: {
        sourceRef: `${naturalKey}:greenway`,
        lines: [
          { accountCode: ACCOUNT_DUE_TO_FROM, amountCents: c, description: "Owed to the store by the ATM business for cash loaded into the machine." },
          { accountCode: ACCOUNT_VAULT, amountCents: -c, description: "Cash out of the store vault into the ATM." },
        ],
      },
      atm: {
        sourceRef: `${naturalKey}:atm`,
        lines: [
          { accountCode: ACCOUNT_ATM_CASH, amountCents: c, description: "Cash loaded into the ATM." },
          { accountCode: ACCOUNT_DUE_TO_FROM, amountCents: -c, description: "Owed by the ATM business to the store for the loaded cash." },
        ],
      },
      assumptionNote:
        "Recorded as a loan between your businesses (36000), as you stated for cash in the ATM. Both halves " +
        "must be posted together so 36000 nets to zero on consolidation.",
    },
  };
}
