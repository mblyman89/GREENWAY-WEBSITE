/**
 * src/lib/accounting/vendor-rule-core.ts   (BA-12)
 *
 * VENDOR RULES: "this payee always goes to that account".
 *
 * Michael, verbatim: "creating ways for me to match expenses to vendors and
 * their ledger accounts so future expenses can be auto booked. Like recurring
 * utilities". And: "Always reuse, never build duplicate logic."
 *
 * WHAT IS REUSED, SO NOTHING HERE IS A SECOND ENGINE
 *   - The classifier is still `classifyExpense` / `classifyIn`. An owner rule is
 *     one more `ExpenseRule`, with a priority below the built-in seeds, so it wins.
 *   - Rules live in `gl_account_rules` (migration 0173), which had no reader.
 *   - Auto-posting uses an owner-approved `gl_posting_templates` row and
 *     `submitTemplated`. The database re-checks approval, ceiling and tolerance
 *     itself; anything outside them is saved as a draft instead.
 *
 * THE "USUAL AMOUNT"
 *   An auto-posted charge is compared with the middle (median) of that payee's
 *   previous charges on the same books. It is worked out from the bank feed, not
 *   typed, so it follows a utility bill through the seasons. With fewer than
 *   two earlier charges there is no usual amount, so the charge stays a draft.
 *
 * WHAT CAN NEVER BE A VENDOR RULE
 *   Taxes, card bills, transfers, cash withdrawals and numbered checks. Calling
 *   any of those an expense balances perfectly and is wrong, so each one is
 *   refused with the screen that handles it properly.
 *
 * Pure: no I/O.
 */

import { needsPayer, PAYS_FOR_OTHERS } from "@/lib/accounting/related-company-core";
import {
  CLASSIFIABLE_ACCOUNTS,
  classifyExpense,
  expenseCostClassFor,
  normalizeMerchant,
  type ExpenseClassification,
  type ExpenseCostClass,
  type ExpenseEntity,
  type ExpenseMatchKind,
  type ExpenseRule,
} from "@/lib/accounting/expense-classification-core";
import { paymentKindFromBankText } from "@/lib/payroll/payroll-payee-core";
import { OWNER_DRAW_ACCOUNT } from "@/lib/accounting/card-payment-core";

/** Below the seeds' 10 (exact) and 50 (contains), so the owner's word wins. */
export const OWNER_EXACT_PRIORITY = 5;
export const OWNER_CONTAINS_PRIORITY = 8;
/** "contains" text shorter than this would sweep up unrelated payees. */
export const MIN_CONTAINS_LENGTH = 4;
/** Earlier charges needed before a "usual amount" exists. */
export const MIN_PRIOR_CHARGES = 2;
/** The usual amount looks at this many most recent earlier charges. */
export const USUAL_AMOUNT_WINDOW = 6;

/** The sets of books a bank account can pay business expenses from. */
export const RULE_ENTITIES = ["greenway", "atm", "landholding"] as const;
export type RuleEntity = (typeof RULE_ENTITIES)[number];

export type VendorRuleAutoPost = {
  readonly templateCode: string;
  readonly active: boolean;
  readonly tolMilliPct: number;
  readonly maxCents: number;
};

export type VendorRule = {
  readonly id: string;
  readonly matchKind: ExpenseMatchKind;
  /** Already normalized. */
  readonly matchValue: string;
  readonly account: string;
  readonly accountName: string;
  readonly entity: RuleEntity;
  readonly costClass: ExpenseCostClass;
  readonly active: boolean;
  readonly timesApplied: number;
  readonly lastAppliedAt: string | null;
  readonly autoPost: VendorRuleAutoPost | null;
};

/** One settled charge from the feed, for previews and the usual amount. */
export type PastCharge = {
  readonly transactionId: string;
  readonly payee: string;
  readonly amountCents: number;
  readonly date: string;
  readonly entity: RuleEntity;
  readonly category: string | null;
};

export function asRuleEntity(v: string | null | undefined): RuleEntity | null {
  const k = (v ?? "").trim().toLowerCase();
  return RULE_ENTITIES.find((e) => e === k) ?? null;
}

/* ------------------------------------------------------------------ *
 * 1) PAYEES THAT ARE NOT EXPENSES
 * ------------------------------------------------------------------ */

export type NotAnExpense = {
  readonly why: string;
  readonly href: string;
  readonly linkLabel: string;
  /** False for a check: it may be an expense, but only the owner knows, one at a time. */
  readonly blocksOneOff: boolean;
};

const PAYROLL_TAX: NotAnExpense = {
  why:
    "This is payroll tax or money held for someone else, not an expense. The pay run already recorded what is owed; " +
    "paying it brings that balance down.",
  href: "/admin/books/payroll-payments",
  linkLabel: "Record it in Payroll payments",
  blocksOneOff: true,
};

const HOLDS: readonly { readonly test: (n: string) => boolean; readonly hold: NotAnExpense }[] = [
  {
    test: (n) => { const k = paymentKindFromBankText(n); return k !== null && k !== "child_support"; },
    hold: PAYROLL_TAX,
  },
  {
    test: (n) => /\b(DEPARTMENT|DEPT) OF REVENUE\b|\bWA DOR\b/.test(n),
    hold: {
      why:
        "This is the state excise return being paid. It mostly hands over sales tax you were holding, so calling it an " +
        "expense would count it twice.",
      href: "/admin/books/wa-taxes",
      linkLabel: "Open Washington taxes",
      blocksOneOff: true,
    },
  },
  {
    test: (n) => paymentKindFromBankText(n) === "child_support",
    hold: {
      why: "This is child support taken out of someone's paycheck and passed on. It was never your money, so it is not an expense.",
      href: PAYROLL_TAX.href,
      linkLabel: PAYROLL_TAX.linkLabel,
      blocksOneOff: true,
    },
  },
  {
    test: (n) => /\bLIQUOR (AND )?CANNABIS BOARD\b|\bLCB\b/.test(n),
    hold: {
      why:
        "Payments to the Liquor and Cannabis Board are usually the 37% excise tax you were holding, which is not an expense. " +
        "If this one really was a licence fee, code it by hand on that line.",
      href: "/admin/books/wa-taxes",
      linkLabel: "Open Washington taxes",
      blocksOneOff: false,
    },
  },
  {
    test: (n) => /^TRANSFER (FROM|TO)\b/.test(n),
    hold: {
      why: "This is money moving between your own accounts, not spending.",
      href: "/admin/books/intercompany",
      linkLabel: "Open transfers",
      blocksOneOff: true,
    },
  },
  {
    test: (n) => /^WITHDRAWAL\b/.test(n),
    hold: {
      why: "This is cash taken out of the bank. It is still your cash until it is spent, so it is not an expense.",
      href: "/admin/books/cash-moves",
      linkLabel: "Open cash moves",
      blocksOneOff: true,
    },
  },
  {
    test: (n) => /\b(CARDMEMBER|EPAYMENT|CARD ONLINE|SYNCHRONY|CAPITAL ONE|COMENITY)\b/.test(n),
    hold: {
      why:
        "This looks like a card bill being paid. What was bought on the card is the expense; paying the bill is not, " +
        "and counting both would double it.",
      href: "/admin/books/bank?tab=help",
      linkLabel: "Why card bills are different",
      blocksOneOff: false,
    },
  },
  {
    test: (n) => /^CHECK( \d+)?$/.test(n),
    hold: {
      why:
        "The bank only sends the check number, not who it was written to, so a rule cannot work. If the check paid a " +
        "product vendor's bill, record it on Vendor payments. If it paid something else, code this one line by hand.",
      href: "/admin/books/vendor-payments",
      linkLabel: "Open vendor payments",
      blocksOneOff: false,
    },
  },
  {
    test: (n) => /^PAYPAL( WEB)?$|^VENMO\b|^ZELLE\b/.test(n),
    hold: {
      why:
        "This is a payment service, not the business you paid, so one rule would lump different sellers together. " +
        "Code each line by hand after checking who was paid.",
      href: "/admin/books/bank?tab=charges",
      linkLabel: "Bank charges",
      blocksOneOff: false,
    },
  },
];

/** Why this payee must not get an expense rule, and where it belongs. Null = fine. */
export function notAnExpense(payee: string | null | undefined): NotAnExpense | null {
  const n = normalizeMerchant(payee);
  if (n === "") return null;
  return HOLDS.find((h) => h.test(n))?.hold ?? null;
}

/* ------------------------------------------------------------------ *
 * 2) CLASSIFYING WITH THE OWNER'S RULES
 * ------------------------------------------------------------------ */

function asExpenseRule(r: VendorRule): ExpenseRule {
  return {
    matchValue: r.matchValue,
    matchKind: r.matchKind,
    account: r.account,
    entity: r.entity,
    priority: r.matchKind === "merchant_exact" ? OWNER_EXACT_PRIORITY : OWNER_CONTAINS_PRIORITY,
    costClass: r.costClass,
  };
}

/**
 * The owner rules that can apply to an account on these books. Filtering by the
 * PAYING account's books is what lets one payee have a rule per business
 * without the two of them tying.
 */
export function rulesForBooks(rules: readonly VendorRule[], booksEntity: string | null | undefined): VendorRule[] {
  const entity = asRuleEntity(booksEntity);
  // GW-096: a company with no bank is paid for by the store, so its rules apply there too.
  return entity === null ? [] : rules.filter((r) => r.active && (r.entity === entity || (entity === PAYS_FOR_OTHERS && needsPayer(r.entity))));
}

export type RuledClassification = {
  readonly classification: ExpenseClassification;
  /** The owner rule that decided it, or null when a built-in one did. */
  readonly rule: VendorRule | null;
  readonly hold: NotAnExpense | null;
};

/** Classify one payee with the owner's rules in front of the built-in ones. */
export function classifyWithVendorRules(
  merchant: string | null,
  rules: readonly VendorRule[],
  booksEntity: string | null | undefined,
): RuledClassification {
  const hold = notAnExpense(merchant);
  if (hold !== null) {
    return {
      classification: { ok: false, code: "MERCHANT_UNKNOWN", message: hold.why, normalized: normalizeMerchant(merchant) },
      rule: null,
      hold,
    };
  }
  const mine = rulesForBooks(rules, booksEntity);
  const classification = classifyExpense({ merchant }, mine.map(asExpenseRule));
  const rule = classification.ok
    ? mine.find((r) => r.matchValue === classification.matchedValue && r.matchKind === classification.matchKind) ?? null
    : null;
  return { classification, rule, hold: null };
}

/** GW-097: the owner said this payee is always personal, so it is money he took out. */
export function isPersonalRule(rule: { readonly account: string } | null): boolean {
  return rule?.account === OWNER_DRAW_ACCOUNT;
}

/** Accounts offered when the owner codes a line by hand. */
export function accountsForOneOff(): readonly string[] {
  return [...CLASSIFIABLE_ACCOUNTS, OWNER_DRAW_ACCOUNT];
}

/** The owner picked the account for ONE line. Not a guess, so no rule is consulted. */
export function classificationFromOwner(
  merchant: string | null,
  account: string,
  entity: RuleEntity,
): ExpenseClassification {
  const normalized = normalizeMerchant(merchant);
  if (accountsForOneOff().indexOf(account) < 0) {
    return { ok: false, code: "ACCOUNT_NOT_IN_CHART", message: `${account} is not an account a bank charge can go to.`, normalized };
  }
  return {
    ok: true,
    account,
    entity,
    // A draw is equity; only an expense line carries a tax class (0172 check 7).
    costClass: account === OWNER_DRAW_ACCOUNT ? "none" : expenseCostClassFor(entity),
    matchedValue: normalized,
    matchKind: "merchant_exact",
    normalized,
  };
}

/* ------------------------------------------------------------------ *
 * 3) CHECKING A NEW RULE BEFORE IT IS SAVED
 * ------------------------------------------------------------------ */

function matches(kind: ExpenseMatchKind, value: string, payee: string): boolean {
  const n = normalizeMerchant(payee);
  return kind === "merchant_exact" ? n === value : n.indexOf(value) >= 0;
}

/** Past charges on these books the rule would have caught, newest first. */
export function chargesCaught(
  kind: ExpenseMatchKind,
  value: string,
  entity: RuleEntity,
  history: readonly PastCharge[],
): PastCharge[] {
  const v = normalizeMerchant(value);
  if (v === "") return [];
  return history
    .filter((c) => c.entity === entity && c.amountCents > 0 && matches(kind, v, c.payee))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

export type RuleDraft = {
  readonly matchKind: ExpenseMatchKind;
  readonly payee: string;
  readonly account: string;
  readonly entity: RuleEntity;
};

export type RuleCheck =
  | {
      readonly ok: true;
      readonly matchValue: string;
      readonly costClass: ExpenseCostClass;
      readonly caught: readonly PastCharge[];
    }
  | { readonly ok: false; readonly message: string; readonly href: string | null; readonly linkLabel: string | null };

/** Would this rule be safe? Runs the real classifier, never a copy of its checks. */
export function checkRule(draft: RuleDraft, others: readonly VendorRule[], history: readonly PastCharge[]): RuleCheck {
  const no = (message: string, hold: NotAnExpense | null = null): RuleCheck => ({
    ok: false,
    message,
    href: hold?.href ?? null,
    linkLabel: hold?.linkLabel ?? null,
  });
  const matchValue = normalizeMerchant(draft.payee);
  if (matchValue.length < 2) return no("Type the vendor's name as the bank shows it.");
  if (draft.matchKind === "merchant_contains" && matchValue.length < MIN_CONTAINS_LENGTH) {
    return no(`"Name contains" needs at least ${MIN_CONTAINS_LENGTH} letters or numbers, or it would catch vendors you did not mean.`);
  }
  const hold = notAnExpense(matchValue);
  if (hold) return no(hold.why, hold);

  const caught = chargesCaught(draft.matchKind, matchValue, draft.entity, history);
  for (const c of caught) {
    const h = notAnExpense(c.payee);
    if (h) return no(`This would also catch "${c.payee}". ${h.why}`, h);
  }

  const personal = isPersonalRule(draft);
  if (personal && needsPayer(draft.entity)) {
    return no("Money you took out belongs to the business whose account it left. Choose the business that paid.");
  }
  const costClass: ExpenseCostClass = personal ? "none" : expenseCostClassFor(draft.entity);
  const candidate: VendorRule = {
    id: "new",
    matchKind: draft.matchKind,
    matchValue,
    account: draft.account,
    accountName: "",
    entity: draft.entity,
    costClass,
    active: true,
    timesApplied: 0,
    lastAppliedAt: null,
    autoPost: null,
  };
  const rest = others.filter((r) => !(r.matchKind === draft.matchKind && r.matchValue === matchValue && r.entity === draft.entity));
  for (const payee of [matchValue, ...caught.map((c) => c.payee)]) {
    const r = classifyWithVendorRules(payee, [candidate, ...rest], draft.entity).classification;
    if (!r.ok) {
      return no(
        r.code === "RULE_TIE"
          ? `Another of your rules also matches "${payee}" and points somewhere else. Turn that one off first, or make this one more exact.`
          : r.message,
      );
    }
  }
  return { ok: true, matchValue, costClass, caught };
}

/* ------------------------------------------------------------------ *
 * 4) AUTO-POSTING
 * ------------------------------------------------------------------ */

/** One template per rule. Never reused for another payee or account. */
export function autoPostTemplateCode(ruleId: string): string {
  return `BANK-RULE-${ruleId}`;
}

/**
 * What this payee normally costs: the middle of the most recent charges BEFORE
 * `beforeDate`. Null when there are too few. The charge being judged is never
 * part of its own yardstick.
 */
export function usualAmountCents(rule: Pick<VendorRule, "matchKind" | "matchValue" | "entity">, history: readonly PastCharge[], beforeDate: string): number | null {
  const prior = chargesCaught(rule.matchKind, rule.matchValue, rule.entity, history)
    .filter((c) => c.date < beforeDate)
    .slice(0, USUAL_AMOUNT_WINDOW)
    .map((c) => c.amountCents)
    .sort((a, b) => a - b);
  if (prior.length < MIN_PRIOR_CHARGES) return null;
  const mid = Math.floor(prior.length / 2);
  return prior.length % 2 === 1 ? prior[mid] : Math.floor((prior[mid - 1] + prior[mid]) / 2);
}

export type AutoPostDecision =
  | { readonly auto: true; readonly templateCode: string; readonly expectedCents: number }
  | { readonly auto: false; readonly why: string | null };

/** Ask to post, or file a draft? The database still has the final say. */
export function decideAutoPost(rule: VendorRule | null, history: readonly PastCharge[], date: string): AutoPostDecision {
  if (isPersonalRule(rule)) return { auto: false, why: "Personal, so it is filed as money you took out. It always waits for you." };
  if (rule === null || rule.autoPost === null || !rule.autoPost.active) return { auto: false, why: null };
  const expectedCents = usualAmountCents(rule, history, date);
  if (expectedCents === null) {
    return { auto: false, why: `Filed as a draft: there are fewer than ${MIN_PRIOR_CHARGES} earlier charges to compare it with.` };
  }
  return { auto: true, templateCode: rule.autoPost.templateCode, expectedCents };
}

export type AutoPostLimits =
  | { readonly ok: true; readonly tolMilliPct: number; readonly maxCents: number }
  | { readonly ok: false; readonly message: string };

/** The owner's limits. A ceiling is required; nothing posts itself without one. */
export function checkAutoPostLimits(percent: number, maxCents: number | null): AutoPostLimits {
  if (!Number.isInteger(percent) || percent < 0 || percent > 100) {
    return { ok: false, message: "How far off the usual amount is allowed must be a whole number from 0 to 100 percent." };
  }
  if (maxCents === null || !Number.isSafeInteger(maxCents) || maxCents <= 0) {
    return { ok: false, message: "Set the most a single charge may be before it waits for you." };
  }
  return { ok: true, tolMilliPct: percent * 1000, maxCents };
}

/* ------------------------------------------------------------------ *
 * 5) WHICH PAYEES STILL NEED A RULE
 * ------------------------------------------------------------------ */

/** Starting points only. The owner confirms the account before anything is saved. */
const SUGGESTED_BY_CATEGORY: Readonly<Record<string, string>> = {
  RENT_AND_UTILITIES_GAS_AND_ELECTRICITY: "70020",
  RENT_AND_UTILITIES_WATER: "70020",
  RENT_AND_UTILITIES_INTERNET_AND_CABLE: "73040",
  RENT_AND_UTILITIES_TELEPHONE: "73040",
  RENT_AND_UTILITIES_SEWAGE_AND_WASTE_MANAGEMENT: "70060",
  HOME_IMPROVEMENT_SECURITY: "70050",
  GENERAL_SERVICES_POSTAGE_AND_SHIPPING: "76030",
  GENERAL_SERVICES_INSURANCE: "76060",
  GENERAL_MERCHANDISE_OFFICE_SUPPLIES: "76010",
  BANK_FEES_OTHER_BANK_FEES: "76040",
  TRANSPORTATION_GAS: "77010",
};

export type PayeeToSetUp = {
  readonly payee: string;
  readonly entity: RuleEntity;
  readonly count: number;
  readonly lowCents: number;
  readonly highCents: number;
  readonly lastDate: string;
  readonly suggestedAccount: string | null;
  /** The built-in rule files this under the building company, not the paying books. */
  readonly buildingCost: boolean;
};

/** Payees charged at least twice that nothing can file yet, most frequent first. */
export function payeesToSetUp(history: readonly PastCharge[], rules: readonly VendorRule[]): PayeeToSetUp[] {
  const groups = new Map<string, PastCharge[]>();
  for (const c of history) {
    if (c.amountCents <= 0) continue;
    const key = `${c.entity}|${normalizeMerchant(c.payee)}`;
    const g = groups.get(key);
    if (g) g.push(c);
    else groups.set(key, [c]);
  }
  const out: PayeeToSetUp[] = [];
  for (const g of groups.values()) {
    const first = g[0];
    if (g.length < MIN_PRIOR_CHARGES) continue;
    if (g.some((c) => (c.category ?? "").startsWith("LOAN_PAYMENTS_"))) continue;
    const r = classifyWithVendorRules(first.payee, rules, first.entity);
    if (r.hold) continue;
    const c = r.classification;
    if (c.ok && c.entity === first.entity) continue;
    if (!c.ok && c.code !== "MERCHANT_UNKNOWN") continue;
    const amounts = g.map((x) => x.amountCents);
    out.push({
      payee: first.payee,
      entity: first.entity,
      count: g.length,
      lowCents: Math.min(...amounts),
      highCents: Math.max(...amounts),
      lastDate: g.reduce((d, x) => (x.date > d ? x.date : d), first.date),
      suggestedAccount: c.ok ? c.account : SUGGESTED_BY_CATEGORY[first.category ?? ""] ?? null,
      buildingCost: c.ok && c.entity === "landholding",
    });
  }
  return out.sort((a, b) => b.count - a.count || (a.payee < b.payee ? -1 : 1));
}

/* ------------------------------------------------------------------ *
 * SELF-TESTS
 * ------------------------------------------------------------------ */

function ok(what: string, cond: boolean): void {
  if (!cond) throw new Error(`vendor-rule-core self-test FAILED: ${what}`);
}

export function __fixtureVendorRule(over: Partial<VendorRule> = {}): VendorRule {
  return {
    id: "r1",
    matchKind: "merchant_exact",
    matchValue: "ASTOUND BROADBAND",
    account: "73040",
    accountName: "Internet & Telephone",
    entity: "greenway",
    costClass: "nondeductible_280e",
    active: true,
    timesApplied: 0,
    lastAppliedAt: null,
    autoPost: null,
    ...over,
  };
}

export function __runVendorRuleCoreTests(): void {
  // A made-up payee: Astound itself now has a built-in landholding rule (GW-096).
  const rule = __fixtureVendorRule({ matchValue: "ACME BROADBAND" });
  const charge = (payee: string, amountCents: number, date: string, entity: RuleEntity = "greenway"): PastCharge => ({
    transactionId: `${payee}-${date}`,
    payee,
    amountCents,
    date,
    entity,
    category: null,
  });
  const cls = (m: string, rs: readonly VendorRule[], e: string | null = "greenway") => classifyWithVendorRules(m, rs, e);

  const astound = cls("Astound Broadband", []).classification;
  ok("Astound is a landholding bill with no rule needed", astound.ok && astound.entity === "landholding" && astound.account === "70020");
  // The owner's rule is used, and beats a built-in one for the same payee.
  ok("unknown payee is refused without a rule", !cls("Acme Broadband", []).classification.ok);
  ok("owner rule classifies it", cls("Acme Broadband", [rule]).rule?.id === "r1");
  const pse = __fixtureVendorRule({ id: "pse", matchValue: "PUGET SOUND ENERGY", account: "70020" });
  const p = cls("Puget Sound Energy", [pse]);
  ok("owner rule beats the seed", p.classification.ok && p.classification.entity === "greenway" && p.rule?.id === "pse");
  ok("a rule that is off is ignored", !cls("Acme Broadband", [{ ...rule, active: false }]).classification.ok);
  ok("a rule on other books is ignored", !cls("Acme Broadband", [{ ...rule, entity: "atm" }]).classification.ok);
  const seeded = cls("Google Cloud", []);
  ok("seeds never report an owner rule", seeded.rule === null && cls("AMAZON", [rule]).rule === null);

  // Never an expense.
  for (const n of ["Internal Revenue Service", "Washington Department of Revenue", "WA53000000 WASHINGTON-DSHS CCD", "ESD ACH 6 STATE OF WA-ESD CCD", "L&I ELF LABOR&INDUSTRIES CCD", "PAYMENT PAID FAMILY MED CCD", "TRANSFER FROM X6228 TO X6048", "WITHDRAWAL", "CHECK 7148", "PAYMENT CITI CARD ONLINE WEB", "PAYPAL WEB"]) {
    ok(`${n} is held`, notAnExpense(n) !== null);
    ok(`${n} cannot have a rule`, !checkRule({ matchKind: "merchant_exact", payee: n, account: "76010", entity: "greenway" }, [], []).ok);
  }
  for (const n of ["Puget Sound Energy", "Check Point Software", "Google", "Waste Management", "Resend"]) ok(`${n} is not held`, notAnExpense(n) === null);

  // Checking a new rule.
  const history = [charge("Washington Department of Revenue", 5, "2026-11-01"), charge("ACME BROADBAND", 20_312, "2026-10-01"), charge("ACME BROADBAND", 20_343, "2026-11-01"), charge("ACME BROADBAND", 999, "2026-11-01", "atm")];
  const good = checkRule({ matchKind: "merchant_exact", payee: "Acme Broadband", account: "73040", entity: "greenway" }, [], history);
  ok("a good rule passes and shows only its own books' charges", good.ok && good.caught.length === 2);
  ok("contains that sweeps up a tax agency is refused", !checkRule({ matchKind: "merchant_contains", payee: "Washington", account: "76010", entity: "greenway" }, [], history).ok);
  ok("short contains is refused", !checkRule({ matchKind: "merchant_contains", payee: "AB", account: "76010", entity: "greenway" }, [], []).ok);
  ok("a control account is refused", !checkRule({ matchKind: "merchant_exact", payee: "Acme", account: "10200", entity: "greenway" }, [], []).ok);
  ok("Staples stays by hand", !checkRule({ matchKind: "merchant_exact", payee: "Staples", account: "76010", entity: "greenway" }, [], []).ok);
  const wide = __fixtureVendorRule({ id: "w", matchKind: "merchant_contains", matchValue: "ACME", account: "76010" });
  ok("two contains rules that disagree are refused", !checkRule({ matchKind: "merchant_contains", payee: "ACME SUPPLY", account: "76020", entity: "greenway" }, [wide], []).ok);
  ok("changing a rule's own account is not a clash", checkRule({ matchKind: "merchant_contains", payee: "ACME", account: "76020", entity: "greenway" }, [wide], []).ok);

  // GW-097: always personal.
  const mine = checkRule({ matchKind: "merchant_exact", payee: "Acme Broadband", account: OWNER_DRAW_ACCOUNT, entity: "greenway" }, [], history);
  ok("a personal rule passes with no tax class", mine.ok && mine.costClass === "none" && mine.caught.length === 2);
  const personal = __fixtureVendorRule({ matchKind: "merchant_exact", matchValue: "ACME BROADBAND", account: OWNER_DRAW_ACCOUNT, costClass: "none", autoPost: { templateCode: "T", active: true, tolMilliPct: 10_000, maxCents: 30_000 } });
  ok("the next charge goes to draws", (() => { const r = classifyWithVendorRules("Acme Broadband", [personal], "greenway").classification; return r.ok && r.account === OWNER_DRAW_ACCOUNT && r.costClass === "none"; })());
  ok("a draw rule carrying a tax class is refused", !classifyWithVendorRules("Acme Broadband", [{ ...personal, costClass: "nondeductible_280e" }], "greenway").classification.ok);
  ok("a personal rule never posts by itself", !decideAutoPost(personal, history, "2026-12-01").auto);
  ok("the building company has no bank, so no draws there", !checkRule({ matchKind: "merchant_exact", payee: "Acme Broadband", account: OWNER_DRAW_ACCOUNT, entity: "landholding" }, [], history).ok);

  // By hand.
  const draw = classificationFromOwner("CHECK 7148", OWNER_DRAW_ACCOUNT, "greenway");
  ok("a draw carries no tax class", draw.ok && draw.costClass === "none");
  ok("a hand-coded expense is 280E on the store's books", (() => { const r = classificationFromOwner("Staples", "76010", "greenway"); return r.ok && r.costClass === "nondeductible_280e"; })());
  ok("by hand still cannot hit cash", !classificationFromOwner("x", "10200", "greenway").ok);

  // Usual amount and auto-post.
  ok("the charge itself is not its own yardstick", usualAmountCents(rule, history, "2026-11-01") === null);
  ok("median of two", usualAmountCents(rule, history, "2026-12-01") === 20_327);
  ok("one spike does not move the usual amount", usualAmountCents(rule, [...history, charge("ACME BROADBAND", 999_999, "2026-11-15")], "2026-12-01") === 20_343);
  ok("no template, no auto-post", !decideAutoPost(rule, history, "2026-12-01").auto);
  const on = __fixtureVendorRule({ ...rule, autoPost: { templateCode: "T", active: true, tolMilliPct: 10_000, maxCents: 30_000 } });
  const d = decideAutoPost(on, history, "2026-12-01");
  ok("approved rule asks to post against the usual amount", d.auto && d.expectedCents === 20_327);
  ok("too little history stays a draft and says so", (() => { const r = decideAutoPost(on, [], "2026-12-01"); return !r.auto && r.why !== null; })());
  ok("a ceiling is required", !checkAutoPostLimits(10, null).ok && checkAutoPostLimits(10, 30_000).ok && !checkAutoPostLimits(101, 1).ok);

  // The to-do list.
  const todo = payeesToSetUp([...history, charge("Puget Sound Energy", 1, "2026-10-01"), charge("Puget Sound Energy", 2, "2026-11-01"), charge("Once Only", 1, "2026-11-01")], []);
  ok("lists repeat payees with no usable rule", todo.map((t) => t.payee).join() === "ACME BROADBAND,Puget Sound Energy");
  ok("flags a building cost", todo[1].buildingCost && todo[1].suggestedAccount === "70020");
  ok("a rule clears it", payeesToSetUp(history, [rule]).length === 0);
}
