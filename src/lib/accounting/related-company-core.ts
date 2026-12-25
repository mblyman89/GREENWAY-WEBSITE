/**
 * One company paying for another. PURE: no reads, no writes.
 *
 * The owner, 12/25/2026: PSE, Astound and Waste Management belong to the
 * landholding company, and the store pays them from its own account. That
 * company has no bank account of its own (the owner has two: the store's and the
 * ATM's). So everything it pays or receives moves through the store's bank and
 * is a debt between the two companies on 36000 (GW-096, GW-128).
 *
 * This takes the entry the company WOULD have written if it had its own bank,
 * and splits it at the bank line:
 *   the payer: Dr 36000 / Cr the bank (or the other way round for money in)
 *   the owner of the cost: its own lines / Cr 36000
 * Each half balances, and 36000 is equal and opposite, so it is zero when the
 * companies are added together.
 */

import { ACCOUNT_DUE_TO_FROM, sweepRefUuid } from "@/lib/atm/atm-sweep-core";

/** Where each company's money is. null: it has no bank account of its own. */
export const BANK_BY_COMPANY = { greenway: "10200", atm: "10300", landholding: null } as const;
export type Company = keyof typeof BANK_BY_COMPANY;

/** The company that pays for one with no bank account. */
export const PAYS_FOR_OTHERS: Company = "greenway";

export const COMPANY_NAME: Readonly<Record<Company, string>> = {
  greenway: "the store",
  atm: "the ATM business",
  landholding: "the landholding company",
};

/** The bank account a company's money moves through. */
export function bankAccountFor(company: string): string {
  return (isCompany(company) ? BANK_BY_COMPANY[company] : null) ?? (BANK_BY_COMPANY[PAYS_FOR_OTHERS] as string);
}

export function isCompany(v: string): v is Company {
  return Object.prototype.hasOwnProperty.call(BANK_BY_COMPANY, v);
}

/** True when the store's bank has to stand in for this company's. */
export function needsPayer(company: string): company is Company {
  return isCompany(company) && BANK_BY_COMPANY[company] === null;
}

export type RelatedLine = { readonly accountCode: string; readonly amountCents: number; readonly costClass?: string; readonly description?: string };

export type RelatedPair = {
  readonly ref: string;
  readonly journalDate: string;
  readonly memo: string;
  readonly payer: { readonly entity: Company; readonly sourceRef: string; readonly lines: RelatedLine[] };
  readonly owner: { readonly entity: Company; readonly sourceRef: string; readonly lines: RelatedLine[] };
  readonly assumptionNote: string;
};

export type RelatedPairResult = { readonly ok: true; readonly pair: RelatedPair } | { readonly ok: false; readonly message: string };

export function splitForPayer(input: {
  /** Names the event, so running it twice cannot write it twice. */
  readonly key: string;
  readonly journalDate: string;
  readonly memo: string;
  readonly owner: Company;
  readonly payer?: Company;
  readonly lines: readonly RelatedLine[];
  /** The one line that is the money: a bank account, or the store's card. */
  readonly moneyAccount: string;
}): RelatedPairResult {
  const payer = input.payer ?? PAYS_FOR_OTHERS;
  const no = (message: string): RelatedPairResult => ({ ok: false, message: `${message} Nothing was written.` });
  if (input.key.trim() === "") return no("The payment has no reference.");
  if (payer === input.owner) return no("Both sides are the same company.");
  const money = input.lines.filter((l) => l.accountCode === input.moneyAccount);
  if (money.length !== 1) return no(`Expected one line on ${input.moneyAccount} and found ${money.length}.`);
  const total = input.lines.reduce((s, l) => s + l.amountCents, 0);
  if (total !== 0) return no("The entry does not balance.");
  const amount = money[0].amountCents;
  if (!Number.isSafeInteger(amount) || amount === 0) return no("The amount is not usable.");
  const paid = amount < 0;
  const due = (cents: number, description: string): RelatedLine => ({ accountCode: ACCOUNT_DUE_TO_FROM, amountCents: cents, costClass: "none", description });
  return {
    ok: true,
    pair: {
      ref: sweepRefUuid(input.key),
      journalDate: input.journalDate,
      memo: input.memo,
      payer: {
        entity: payer,
        sourceRef: `${input.key}:${payer}`,
        lines: [
          due(-amount, paid ? `Owed to ${COMPANY_NAME[payer]} by ${COMPANY_NAME[input.owner]}.` : `Owed by ${COMPANY_NAME[payer]} to ${COMPANY_NAME[input.owner]}.`),
          money[0],
        ],
      },
      owner: {
        entity: input.owner,
        sourceRef: `${input.key}:${input.owner}`,
        lines: [
          ...input.lines.filter((l) => l !== money[0]),
          due(amount, paid ? `Owed to ${COMPANY_NAME[payer]}, which paid this.` : `Held by ${COMPANY_NAME[payer]}, which received this.`),
        ],
      },
      assumptionNote:
        `${COMPANY_NAME[input.owner].replace(/^t/, "T")} has no bank account of its own, so this moved through ${COMPANY_NAME[payer]}'s. ` +
        "It is a debt between the two companies on 36000 until it is settled.",
    },
  };
}

/* The reference of a bank line paid for another company. */
const BANK_PAIR = "bank-ic:";
export const bankPairKey = (transactionId: string): string => `${BANK_PAIR}${transactionId}`;
/** The payer's half: the only one that names the bank account, so the one a bank line matches. */
export const bankPairPayerRef = (transactionId: string): string => `${bankPairKey(transactionId)}:${PAYS_FOR_OTHERS}`;
/** The bank line behind the payer's half, or null for any other reference. */
export function bankPairTransaction(sourceRef: string): string | null {
  const tail = `:${PAYS_FOR_OTHERS}`;
  if (!sourceRef.startsWith(BANK_PAIR) || !sourceRef.endsWith(tail)) return null;
  return sourceRef.slice(BANK_PAIR.length, -tail.length) || null;
}
export const BANK_PAIR_PAYER_LIKE = `${BANK_PAIR}%:${PAYS_FOR_OTHERS}`;

export function __runRelatedCompanyTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (what: string, cond: boolean) => {
    if (cond) passed += 1;
    else {
      failed += 1;
      console.error(`related-company-core FAILED: ${what}`);
    }
  };
  const sum = (ls: readonly RelatedLine[]) => ls.reduce((s, l) => s + l.amountCents, 0);
  const due = (ls: readonly RelatedLine[]) => sum(ls.filter((l) => l.accountCode === "36000"));
  const bill = { key: "bank-ic:t1", journalDate: "2026-12-18", memo: "PSE", owner: "landholding" as const, moneyAccount: "10200" };
  const r = splitForPayer({ ...bill, lines: [{ accountCode: "70020", amountCents: 22461, costClass: "separate_business" }, { accountCode: "10200", amountCents: -22461 }] });
  ok("a bill splits", r.ok);
  if (r.ok) {
    const { payer, owner } = r.pair;
    ok("both halves balance", sum(payer.lines) === 0 && sum(owner.lines) === 0);
    ok("36000 is zero across both", due(payer.lines) === 22461 && due(owner.lines) === -22461);
    ok("the store holds no expense", payer.lines.every((l) => ["36000", "10200"].includes(l.accountCode)));
    ok("the landholding company never touches a bank", owner.lines.every((l) => l.accountCode !== "10200"));
    ok("the tax class stays with the cost", owner.lines[0].costClass === "separate_business");
    ok("the store half names the bank line", bankPairTransaction(payer.sourceRef) === "t1" && bankPairTransaction(owner.sourceRef) === null);
    ok("the same event gives the same reference", r.pair.ref === sweepRefUuid("bank-ic:t1"));
  }
  const inn = splitForPayer({ ...bill, lines: [{ accountCode: "10200", amountCents: 500 }, { accountCode: "34000", amountCents: -500 }] });
  ok("money in is the mirror image", inn.ok && due(inn.pair.payer.lines) === -500 && due(inn.pair.owner.lines) === 500);
  ok("an entry that does not balance is refused", !splitForPayer({ ...bill, lines: [{ accountCode: "70020", amountCents: 5 }, { accountCode: "10200", amountCents: -4 }] }).ok);
  ok("two money lines are refused", !splitForPayer({ ...bill, lines: [{ accountCode: "10200", amountCents: 5 }, { accountCode: "10200", amountCents: -5 }] }).ok);
  ok("no money line is refused", !splitForPayer({ ...bill, lines: [{ accountCode: "70020", amountCents: 5 }, { accountCode: "30000", amountCents: -5 }] }).ok);
  ok("a company cannot owe itself", !splitForPayer({ ...bill, owner: "greenway", lines: [{ accountCode: "10200", amountCents: -5 }, { accountCode: "70020", amountCents: 5 }] }).ok);
  ok("banks by company", bankAccountFor("greenway") === "10200" && bankAccountFor("atm") === "10300" && bankAccountFor("landholding") === "10200");
  ok("only landholding needs a payer", needsPayer("landholding") && !needsPayer("atm") && !needsPayer("greenway"));
  return { passed, failed };
}
