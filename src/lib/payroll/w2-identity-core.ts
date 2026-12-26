/**
 * src/lib/payroll/w2-identity-core.ts   (GW-149, GW-150)   PURE
 *
 * The name a W-2 is filed under, and the one figure that goes on an owner's W-2
 * but nobody else's: the health premium the company paid for him.
 *
 * NAMES. The Social Security Administration matches the name and the number
 * together. So the name is typed from the card, never worked out from the
 * display name, and the person typing says they looked.
 *
 * PREMIUMS. Read 12/25/2026: IRS "S corporation compensation and medical
 * insurance issues" (reviewed 3/3/2026) and Notice 2008-1. For somebody who
 * owns MORE than 2%, a premium the company paid (or paid back) is wages in box 1
 * and not in boxes 3 and 5. He gets the deduction on his own return only if the
 * company really paid it AND it is on the W-2.
 */
import { dollarsToCents } from "@/lib/accounting/ledger-core";

const SUFFIX = /^(jr|sr|ii|iii|iv|v)\.?$/i;
const NAME_MAX = 60;

export type W2Name = { readonly first: string; readonly last: string; readonly suffix: string | null };

const tidy = (s: string) => s.replace(/\s+/g, " ").trim();

function suffixText(raw: string): string {
  const t = raw.replace(/\./g, "").toLowerCase();
  return t === "jr" ? "Jr" : t === "sr" ? "Sr" : t.toUpperCase();
}

/** Box e has its own space for Jr, Sr, II. "Reed Jr." in the surname box is moved there. */
export function readW2Name(input: { first: string; last: string; suffix?: string | null }):
  | { ok: true; name: W2Name }
  | { ok: false; error: string } {
  const first = tidy(input.first);
  let last = tidy(input.last);
  let suffix = tidy(input.suffix ?? "");
  if (suffix === "") {
    const words = last.split(" ");
    const tail = words[words.length - 1] ?? "";
    if (words.length > 1 && SUFFIX.test(tail)) {
      suffix = tail;
      last = words.slice(0, -1).join(" ").replace(/,$/, "");
    }
  }
  if (first === "") return { ok: false, error: "Type the first name, and the middle initial if the card has one." };
  if (last === "") return { ok: false, error: "Type the last name from the card." };
  if (suffix !== "" && !SUFFIX.test(suffix)) return { ok: false, error: `"${suffix}" is not a suffix. Use Jr, Sr, II, III, IV or V, or leave it blank.` };
  if (first.length > NAME_MAX || last.length > NAME_MAX) return { ok: false, error: `A name can be ${NAME_MAX} letters at most.` };
  if (/\d/.test(first + last)) return { ok: false, error: "A name cannot have a number in it." };
  return { ok: true, name: { first, last, suffix: suffix === "" ? null : suffixText(suffix) } };
}

/** 2% is written 2,000 in thousandths of a percent. The rule is MORE than 2%. */
export const TWO_PERCENT_MILLI = 2_000;

export type PremiumEntry = {
  readonly taxYear: number;
  readonly amount: string;
  readonly source: string;
  /** He says the company paid it, or paid him back, during that year. */
  readonly companyPaid: boolean;
};

export function checkPremium(
  entry: PremiumEntry,
  owner: { readonly linked: boolean; readonly ownershipMilliPct: number | null },
  thisYear: number,
): { ok: true; cents: number; source: string } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  if (!owner.linked) errors.push("First say which owner this person is.");
  else if ((owner.ownershipMilliPct ?? 0) <= TWO_PERCENT_MILLI) errors.push("This rule is only for somebody who owns more than 2% of the company.");
  if (!Number.isInteger(entry.taxYear) || entry.taxYear < thisYear - 1 || entry.taxYear > thisYear + 1) errors.push("Pick last year, this year or next year.");
  const cents = entry.amount.trim() === "" ? null : dollarsToCents(entry.amount);
  if (cents === null) errors.push("Type the total premium for the year, like 7200.00.");
  else if (cents < 0) errors.push("The premium cannot be less than zero.");
  const source = tidy(entry.source);
  if (source.length < 5) errors.push("Say where the figure comes from, like \"12 monthly bills from the insurer\".");
  if (cents !== null && cents > 0 && !entry.companyPaid) {
    errors.push("Tick that the company paid it or paid you back. If you paid it yourself and were not paid back, it does not go on the W-2.");
  }
  return errors.length > 0 || cents === null ? { ok: false, errors } : { ok: true, cents, source };
}

export function __runW2IdentityTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (name: string, cond: boolean) => {
    if (cond) passed += 1;
    else {
      failed += 1;
      console.error(`w2-identity-core FAILED: ${name}`);
    }
  };
  const n = (first: string, last: string, suffix?: string) => readW2Name({ first, last, suffix });
  const a = n("  Dana  M ", " Reed ");
  ok("spaces are tidied", a.ok && a.name.first === "Dana M" && a.name.last === "Reed" && a.name.suffix === null);
  const b = n("Dana", "Reed, Jr.");
  ok("a suffix in the surname box moves to its own box", b.ok && b.name.last === "Reed" && b.name.suffix === "Jr");
  const c = n("Dana", "De La Cruz");
  ok("a surname of several words stays whole", c.ok && c.name.last === "De La Cruz");
  const d = n("Dana", "O'Neil-Reed", "iii");
  ok("suffix is spelled one way", d.ok && d.name.suffix === "III" && d.name.last === "O'Neil-Reed");
  const v = n("Dana", "V");
  ok("a one-letter surname is a surname, not a suffix", v.ok && v.name.last === "V" && v.name.suffix === null);
  ok("no first name is refused", !n(" ", "Reed").ok);
  ok("no last name is refused", !n("Dana", "").ok);
  ok("a wrong suffix is refused", !n("Dana", "Reed", "Esq").ok);
  ok("a number in a name is refused", !n("Dana", "Reed2").ok);

  const owner = { linked: true, ownershipMilliPct: 85_000 };
  const e: PremiumEntry = { taxYear: 2027, amount: "7,200.10", source: "insurer bills", companyPaid: true };
  const good = checkPremium(e, owner, 2027);
  ok("the premium is whole cents", good.ok && good.cents === 720_010);
  ok("not an owner is refused", !checkPremium(e, { linked: false, ownershipMilliPct: null }, 2027).ok);
  ok("exactly 2% is not more than 2%", !checkPremium(e, { linked: true, ownershipMilliPct: 2_000 }, 2027).ok);
  ok("paid by himself is refused", !checkPremium({ ...e, companyPaid: false }, owner, 2027).ok);
  ok("zero clears it and needs no tick", checkPremium({ ...e, amount: "0", companyPaid: false }, owner, 2027).ok);
  ok("no figure is refused, never zero", !checkPremium({ ...e, amount: "" }, owner, 2027).ok);
  ok("less than zero is refused", !checkPremium({ ...e, amount: "-5" }, owner, 2027).ok);
  ok("no source is refused", !checkPremium({ ...e, source: " " }, owner, 2027).ok);
  ok("a year far off is refused", !checkPremium({ ...e, taxYear: 2030 }, owner, 2027).ok);
  return { passed, failed };
}
