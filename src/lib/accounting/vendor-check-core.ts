/**
 * src/lib/accounting/vendor-check-core.ts  (GW-099), pure.
 *
 * The store pays most vendors with paper checks. The bank feed shows the check
 * number and the amount and nothing else, so nothing tied a check to its bills.
 *
 *   Dr 30000 Accounts Payable   one line per bill, naming the bill
 *   Cr 10200 Bank, Operating    the check
 *
 * The entry is dated the day the bank paid the check, which is the one date
 * that is certain. Its reference carries the bank line, so the same check can
 * never be filed twice and the bank match finds it by itself.
 */

export const CHECK_REF_PREFIX = "check-paid:";
export const checkRef = (transactionId: string): string => `${CHECK_REF_PREFIX}${transactionId}`;
export const checkRefTransaction = (ref: string): string | null => (ref.startsWith(CHECK_REF_PREFIX) ? ref.slice(CHECK_REF_PREFIX.length) || null : null);

/** "CHECK 7174" is a paper check. "CHECKING DEPOSIT" is not. */
export function checkNumber(bankText: string | null): string | null {
  return /^\s*check\s*#?\s*0*(\d{2,})\b/i.exec(bankText ?? "")?.[1] ?? null;
}

/** `sage` bills are owed from before these books; they sit inside the opening balance. */
export type OpenBill = { key: string; from: "books" | "sage"; vendor: string; ref: string; date: string | null; openCents: number };
export type BankCheck = { transactionId: string; number: string; date: string; amountCents: number };

const PAYS = /\(bill ([^()]+)\)\s*$/;
export const billLineText = (b: Pick<OpenBill, "key" | "ref">): string => `Pays invoice ${b.ref} (bill ${b.key})`;
/** Which bill a line of a check pays, or null when the text is not ours. */
export const billKeyFromLine = (description: string | null): string | null => PAYS.exec(description ?? "")?.[1] ?? null;
const MEMO = /^Vendor check (\S+) \u2014 (.+?) \u2014 invoices? /;
export function checkFromMemo(memo: string): { number: string; vendor: string } | null {
  const m = MEMO.exec(memo.trim());
  return m ? { number: m[1], vendor: m[2] } : null;
}

const usd = (c: number) => (c / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });

export type VendorCheckPlan = {
  entityCode: "greenway";
  journalDate: string;
  sourceKind: "bank";
  sourceRef: string;
  memo: string;
  lines: { accountCode: string; amountCents: number; description: string; costClass: "none" }[];
};

export function planVendorCheck(c: BankCheck, bills: readonly OpenBill[], booksStart: string): { ok: true; plan: VendorCheckPlan } | { ok: false; message: string } {
  const no = (message: string) => ({ ok: false as const, message });
  if (!Number.isSafeInteger(c.amountCents) || c.amountCents <= 0) return no("That bank line is not money going out.");
  if (c.date < booksStart) return no(`The bank paid this check before ${booksStart}, when these books start. It is part of the opening balance.`);
  if (bills.length === 0) return no("Tick the bills this check paid.");
  if (new Set(bills.map((b) => b.key)).size !== bills.length) return no("The same bill is ticked twice.");
  if (new Set(bills.map((b) => b.vendor.toUpperCase())).size > 1) return no("One check pays one vendor. These bills belong to different vendors.");
  if (bills.some((b) => /[()]/.test(b.key))) return no("That bill number has a bracket in it, so it cannot be tracked.");
  const total = bills.reduce((s, b) => s + b.openCents, 0);
  if (total < c.amountCents) return no(`The bills add up to ${usd(total)} and the check is ${usd(c.amountCents)}. Find the bill for the other ${usd(c.amountCents - total)}.`);
  if (total > c.amountCents && bills.length > 1) return no(`The bills add up to ${usd(total)}, ${usd(total - c.amountCents)} more than the check. Untick one, or fix the bill if the vendor gave a credit.`);
  const vendor = bills[0].vendor.replace(/\s+/g, " ").trim();
  return {
    ok: true,
    plan: {
      entityCode: "greenway",
      journalDate: c.date,
      sourceKind: "bank",
      sourceRef: checkRef(c.transactionId),
      memo: `Vendor check ${c.number} \u2014 ${vendor} \u2014 ${bills.length === 1 ? "invoice" : "invoices"} ${bills.map((b) => b.ref).join(", ")}`,
      lines: [
        ...bills.map((b) => ({ accountCode: "30000", amountCents: bills.length === 1 ? c.amountCents : b.openCents, description: billLineText(b), costClass: "none" as const })),
        { accountCode: "10200", amountCents: -c.amountCents, description: `Check ${c.number} paid by the bank.`, costClass: "none" as const },
      ],
    },
  };
}

/** Days a check may clear before its bill's date (typed late) and after it. */
const EARLY = 7;
const LATE = 90;
const dayNo = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;
const inTime = (c: BankCheck, b: OpenBill) => b.date === null || (dayNo(c.date) - dayNo(b.date) >= -EARLY && dayNo(c.date) - dayNo(b.date) <= LATE);

/**
 * The bills each check paid, only where the amount says so to the cent and
 * exactly one way. One bill, or two or three bills of one vendor. A bill in
 * these books is preferred to the same bill in Sage's older list.
 */
export function suggestBills(checks: readonly BankCheck[], bills: readonly OpenBill[]): Map<string, OpenBill[]> {
  const found = new Map<string, OpenBill[]>();
  const pass = (pool: readonly OpenBill[]) => {
    const taken = new Set([...found.values()].flat().map((b) => b.key));
    const free = pool.filter((b) => b.openCents > 0 && !taken.has(b.key));
    const byVendor = new Map<string, OpenBill[]>();
    for (const b of free) byVendor.set(b.vendor.toUpperCase(), [...(byVendor.get(b.vendor.toUpperCase()) ?? []), b]);
    const offers = new Map<string, OpenBill[][]>();
    for (const c of checks) {
      if (found.has(c.transactionId)) continue;
      const ways: OpenBill[][] = free.filter((b) => b.openCents === c.amountCents && inTime(c, b)).map((b) => [b]);
      if (ways.length === 0) {
        for (const v of byVendor.values()) {
          const xs = v.filter((b) => b.openCents < c.amountCents && inTime(c, b));
          for (let i = 0; i < xs.length; i += 1) for (let j = i + 1; j < xs.length; j += 1) {
            const two = xs[i].openCents + xs[j].openCents;
            if (two === c.amountCents) ways.push([xs[i], xs[j]]);
            else if (two < c.amountCents) for (let k = j + 1; k < xs.length; k += 1) if (two + xs[k].openCents === c.amountCents) ways.push([xs[i], xs[j], xs[k]]);
          }
        }
      }
      if (ways.length > 0) offers.set(c.transactionId, ways);
    }
    // A bill two checks could have paid is a question, not a suggestion.
    const wanted = new Map<string, number>();
    for (const ways of offers.values()) for (const key of new Set(ways.flat().map((b) => b.key))) wanted.set(key, (wanted.get(key) ?? 0) + 1);
    for (const [id, ways] of offers) if (ways.length === 1 && ways[0].every((b) => wanted.get(b.key) === 1)) found.set(id, ways[0]);
    return offers;
  };
  const own = pass(bills.filter((b) => b.from === "books"));
  // Where our own bills already gave more than one answer, Sage's copy of them settles nothing.
  const older = bills.filter((b) => b.from === "sage");
  const unclear = new Set([...own.keys()].filter((id) => !found.has(id)));
  const before = new Set(found.keys());
  pass(older);
  for (const id of found.keys()) if (!before.has(id) && unclear.has(id)) found.delete(id);
  return found;
}

/**
 * Sage's unpaid list beside the checks the bank has paid. A bill is "paid" when
 * a check for exactly that amount cleared and no other bill used it up. Checks
 * Sage already recorded are left out: they paid other bills.
 */
export function splitUnpaidByChecks(bills: readonly OpenBill[], checks: readonly BankCheck[], recorded: ReadonlySet<string>): { paid: { bill: OpenBill; check: BankCheck }[]; open: OpenBill[] } {
  const pool = new Map<number, BankCheck[]>();
  for (const c of [...checks].sort((a, b) => b.date.localeCompare(a.date))) if (!recorded.has(c.number)) pool.set(c.amountCents, [...(pool.get(c.amountCents) ?? []), c]);
  const paid: { bill: OpenBill; check: BankCheck }[] = [];
  const open: OpenBill[] = [];
  for (const bill of bills) {
    const check = bill.openCents > 0 ? pool.get(bill.openCents)?.shift() : undefined;
    if (check) paid.push({ bill, check });
    else open.push(bill);
  }
  return { paid, open };
}

export function __runVendorCheckCoreTests(): number {
  let n = 0;
  const ok = (c: boolean, m: string) => { if (!c) throw new Error(`vendor-check-core: ${m}`); n += 1; };
  const bill = (key: string, openCents: number, o: Partial<OpenBill> = {}): OpenBill => ({ key: `manifest:${key}`, from: "books", vendor: "Grow Co", ref: key, date: "2026-11-05", openCents, ...o });
  const chk = (transactionId: string, amountCents: number, date = "2026-11-12"): BankCheck => ({ transactionId, number: "7174", date, amountCents });
  const START = "2026-11-01";
  ok(checkNumber("CHECK 7174") === "7174" && checkNumber("CHECKING DEPOSIT") === null && checkNumber(null) === null, "only numbered checks");
  const two = planVendorCheck(chk("t1", 300), [bill("A", 100), bill("B", 200)], START);
  ok(two.ok && two.plan.lines.reduce((s, l) => s + l.amountCents, 0) === 0 && two.plan.lines.length === 3, "one check pays two bills and balances");
  ok(two.ok && two.plan.lines.slice(0, 2).map((l) => billKeyFromLine(l.description)).join() === "manifest:A,manifest:B", "each line names its bill");
  ok(two.ok && checkFromMemo(two.plan.memo)?.vendor === "Grow Co" && checkRefTransaction(two.plan.sourceRef) === "t1", "the memo and reference read back");
  const part = planVendorCheck(chk("t1", 60), [bill("A", 100)], START);
  ok(part.ok && part.plan.lines[0].amountCents === 60, "part of one bill");
  ok(!planVendorCheck(chk("t1", 250), [bill("A", 100), bill("B", 200)], START).ok, "too much ticked");
  ok(!planVendorCheck(chk("t1", 500), [bill("A", 100)], START).ok, "too little ticked");
  ok(!planVendorCheck(chk("t1", 300), [bill("A", 100), bill("B", 200, { vendor: "Other" })], START).ok, "two vendors");
  ok(!planVendorCheck(chk("t1", 100, "2026-10-30"), [bill("A", 100)], START).ok, "before the books");
  ok(!planVendorCheck(chk("t1", 200), [bill("A", 100), bill("A", 100)], START).ok, "one bill twice");
  ok(suggestBills([chk("t1", 100)], [bill("A", 100), bill("B", 200)]).get("t1")?.[0].ref === "A", "one exact bill");
  ok(suggestBills([chk("t1", 100)], [bill("A", 100), bill("B", 100, { vendor: "Z" })]).size === 0, "two bills of that size is a question");
  ok(suggestBills([chk("t1", 100), chk("t2", 100)], [bill("A", 100)]).size === 0, "two checks of that size is a question");
  ok(suggestBills([chk("t1", 300)], [bill("A", 100), bill("B", 200)]).get("t1")?.length === 2, "two bills of one vendor");
  ok(suggestBills([chk("t1", 300)], [bill("A", 100), bill("B", 200, { vendor: "Z" })]).size === 0, "never across vendors");
  ok(suggestBills([chk("t1", 100, "2027-06-01")], [bill("A", 100)]).size === 0, "a check months later is not that bill");
  const sage = bill("S", 100, { key: "sage:S", from: "sage", date: null });
  ok(suggestBills([chk("t1", 100)], [bill("A", 100), sage]).get("t1")?.[0].from === "books", "our own bill first");
  ok(suggestBills([chk("t1", 100)], [sage]).get("t1")?.[0].from === "sage", "then Sage's");
  ok(suggestBills([chk("t1", 100)], [bill("A", 100), bill("B", 100, { vendor: "Z" }), sage]).size === 0, "Sage does not settle our own doubt");
  const s = splitUnpaidByChecks([sage, { ...sage, key: "sage:T" }, { ...sage, key: "sage:U", openCents: -5 }], [chk("t1", 100), { ...chk("t2", 100), number: "9" }], new Set(["9"]));
  ok(s.paid.length === 1 && s.open.length === 2, "a check is used once, and never one Sage already recorded");
  return n;
}
