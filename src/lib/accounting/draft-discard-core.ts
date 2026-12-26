/**
 * src/lib/accounting/draft-discard-core.ts   (BA-15)
 *
 * DISCARD A DRAFT, the pure half: may this draft be thrown away, and if so,
 * WHERE does the owner go to make it again?
 *
 * Owner (2026-12-24): "please move on to the discard
 * button and the guided walk through." Standing: "I like to have my hand held."
 *
 * The database (migration 0391, gl_discard_draft) is the guard; this file only
 * stops the screen offering a button that would be refused, and gives the next
 * step in words. The two refusal lists are the same on purpose and a test
 * compares them.
 */

import { explainGlRefusal } from "@/lib/accounting/gl-refusal-core";

export type RemakePlace = { readonly label: string; readonly href: string; readonly how: string };

export type DiscardPlan =
  | { readonly ok: true; readonly remake: RemakePlace }
  | { readonly ok: false; readonly why: string };

/** The shortest reason the database accepts. */
export const DISCARD_REASON_MIN = 3;
export const DISCARD_REASON_MAX = 500;

type DraftRef = { readonly sourceKind: string; readonly sourceRef: string | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Source-reference prefix, then the screen that writes it. First match wins. */
const BY_PREFIX: readonly (readonly [string, RemakePlace])[] = [
  ["till-open:", { label: "Cash moves", href: "/admin/books/cash-moves", how: "Find the drawer opening and draft it again." }],
  ["atm-load:", { label: "Cash moves", href: "/admin/books/cash-moves", how: "Find the ATM load and draft it again." }],
  ["manifest:", { label: "Purchases", href: "/admin/books/purchases", how: "Fix the cost or category, find the delivery and press Retry bill." }],
  ["nc-invoice:", { label: "Other Inventory", href: "/admin/inventory/noncannabis", how: "Nothing to do: the morning job writes this bill again from the saved invoice." }],
  ["inventory-corrections:", { label: "Inventory counts", href: "/admin/inventory/cycle-counts", how: "Fix the lot's cost or category. The morning job writes that day again." }],
  ["bill:", { label: "Purchases", href: "/admin/books/purchases", how: "Fix the bill, then send it to the books again." }],
  ["freight:", { label: "Purchases", href: "/admin/books/purchases", how: "Fix the freight bill, then send it to the books again." }],
  ["vendor-pay:", { label: "Vendor payments", href: "/admin/books/vendor-payments", how: "Record the payment again with the right figures." }],
  ["check-paid:", { label: "Vendor payments", href: "/admin/books/vendor-payments", how: "The check is back on the list. Tick the right bills." }],
  ["loan-pay:", { label: "Loans", href: "/admin/books/loans", how: "Record the loan payment again." }],
  ["loan-draw:", { label: "Loans", href: "/admin/books/loans", how: "Record the loan draw again." }],
  ["fa-acq:", { label: "Fixed assets", href: "/admin/books/fixed-assets", how: "Fix the asset, then post its purchase again." }],
  ["depr:", { label: "Fixed assets", href: "/admin/books/fixed-assets", how: "Run that month's depreciation again." }],
  ["payroll-payment:", { label: "Payroll payments", href: "/admin/books/payroll-payments", how: "Record the payment again with the right figures." }],
  ["payroll:", { label: "Pay run", href: "/admin/books/pay-run", how: "Fix the hours or the setup, compute the pay run again and post it." }],
  ["bo-accrual:", { label: "WA taxes", href: "/admin/books/wa-taxes", how: "Draft that period's B&O tax again." }],
  ["dor-remit:", { label: "WA taxes", href: "/admin/books/wa-taxes", how: "Record the tax payment again." }],
  ["refunds:", { label: "Draft refunds", href: "/admin/books/drafts?tab=refunds", how: "Pick the same day and press the draft button again." }],
  ["atm-sweep:", { label: "Intercompany transfers", href: "/admin/books/intercompany", how: "Find the transfer and press Draft again." }],
  ["atm-settle:", { label: "ATM transactions", href: "/admin/atm?tab=transactions", how: "Nothing to do: the daily ATM job writes this one again by itself." }],
  ["bank-ic:", { label: "Bank charges", href: "/admin/books/bank?tab=charges", how: "Both halves go. The bank line is back on the list. File it to the right account and business." }],
  ["card-payment:", { label: "Bank charges", href: "/admin/books/bank?tab=charges", how: "The bank line is back on the list. File it to the right account." }],
  ["cash-withdrawal:", { label: "Bank charges", href: "/admin/books/bank?tab=charges", how: "The bank line is back on the list. File it to the right account." }],
  ["deposit-clear:", { label: "Cash deposits", href: "/admin/books/bank?tab=deposits", how: "Clear the deposit again against the right bags." }],
  ["seal-bag:", { label: "Deposit bags", href: "/admin/registers/deposit-bags", how: "Open the bag and post its seal entry again." }],
  ["supply-advance:", { label: "Supply runs", href: "/admin/registers/supply-runs", how: "Open the run and post it again." }],
  ["supply-settle:", { label: "Supply runs", href: "/admin/registers/supply-runs", how: "Open the run and post it again." }],
  ["order:", { label: "Sales not in the books", href: "/admin/books/unbooked-sales", how: "Fix the cause on the lot, then press Re-post on the sale." }],
];

/** Same list as the not-remakeable rule in migration 0391. */
export function isWrittenOnce(d: DraftRef): boolean {
  if (d.sourceKind === "opening_balance") return true;
  if (d.sourceKind === "reversal") return false;
  const ref = d.sourceRef ?? "";
  return ref.endsWith("#receipt") || ref.startsWith("audit:") || ref.startsWith("excise-remit:");
}

export function planDiscard(d: DraftRef): DiscardPlan {
  if (isWrittenOnce(d)) {
    return {
      ok: false,
      why: "This one can't be discarded: it is written once and no screen can make it again. If it is wrong, approve it, then reverse it on Periods and corrections and write the right entry.",
    };
  }
  if (d.sourceKind === "reversal") {
    return {
      ok: true,
      remake: { label: "Reverse an entry", href: "/admin/books/periods?tab=reverse", how: "The original entry stays posted. Reverse it again if you still need to." },
    };
  }
  const ref = d.sourceRef ?? "";
  if (ref.startsWith("till-close:")) {
    const id = ref.slice("till-close:".length);
    return {
      ok: true,
      remake: {
        label: "Till summary",
        href: UUID.test(id) ? `/admin/registers/history/${id}` : "/admin/registers/history",
        how: "Correct the drawer's count if it was wrong, then press Send to the books.",
      },
    };
  }
  for (const [prefix, place] of BY_PREFIX) if (ref.startsWith(prefix)) return { ok: true, remake: place };
  // A bare bank-line id: the bank expense screen uses the feed's own id.
  if (ref !== "" && d.sourceKind === "bank") {
    return {
      ok: true,
      remake: { label: "Bank charges", href: "/admin/books/bank?tab=charges", how: "The bank line is back on the list. File it to the right account." },
    };
  }
  return { ok: true, remake: { label: "Write an entry", href: "/admin/books/journal", how: "Write the entry again with the right figures." } };
}

export function checkDiscardReason(raw: unknown): { ok: true; reason: string } | { ok: false; message: string } {
  const reason = typeof raw === "string" ? raw.trim() : "";
  if (reason.length < DISCARD_REASON_MIN) {
    return { ok: false, message: "Write a short reason first (for example: wrong amount). Nothing was discarded." };
  }
  return { ok: true, reason: reason.slice(0, DISCARD_REASON_MAX) };
}

/** The database's refusals, in words that say what to do. Null = not one of ours. */
export function explainDiscardRefusal(raw: string): { code: string; message: string } | null {
  const said: readonly (readonly [string, string])[] = [
    ["GL_ALREADY_POSTED", "That entry is already posted, so it can't be discarded. Posted entries are only ever reversed: Periods and corrections, then Reverse an entry."],
    ["GL_REASON_REQUIRED", "Write a short reason first. Nothing was discarded."],
    ["GL_NOT_FOUND", "That draft is gone. It may have been discarded in another tab. Reload the list."],
    ["GL_FORBIDDEN", "Only the owner can discard a draft."],
  ];
  for (const [code, message] of said) if (raw.includes(code)) return { code, message };
  // The three discard-only refusals live in the shared catalogue, once.
  const token = /GL_DISCARD_[A-Z_]+/.exec(raw)?.[0];
  if (token) {
    const r = explainGlRefusal(`${token}: ${raw}`);
    if (r.recognised) return { code: token, message: `${r.title} ${r.whatToDo}` };
  }
  if (raw.includes("PGRST202") || /could not find the function/i.test(raw) || /function .*gl_discard_draft.* does not exist/i.test(raw)) {
    return {
      code: "MIGRATION_0391",
      message: "Discard isn't switched on yet. Run migration 0391 (supabase/migrations/0391_discard_draft.sql) in the Supabase SQL editor, then try again. Nothing was discarded.",
    };
  }
  return null;
}

/** What to tell the owner once it is done. `count` is 2 for a transfer (both halves go). */
export function discardedMessage(count: number, remake: RemakePlace): string {
  const what = count > 1 ? "Both halves of the transfer were discarded." : "Draft discarded.";
  return `${what} A full copy is kept in the audit trail. ${remake.how}`;
}

export function __runDraftDiscardCoreTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (name: string, cond: boolean) => {
    if (cond) passed += 1;
    else {
      failed += 1;
      console.error(`draft-discard-core FAILED: ${name}`);
    }
  };
  const href = (sourceKind: string, sourceRef: string | null) => {
    const p = planDiscard({ sourceKind, sourceRef });
    return p.ok ? p.remake.href : "refused";
  };
  const id = "631967ef-0000-4000-8000-000000000001";
  ok("till close goes to its own summary", href("bank", `till-close:${id}`) === `/admin/registers/history/${id}`);
  ok("a broken till ref goes to the list, never a bad link", href("bank", "till-close:../x") === "/admin/registers/history");
  ok("payroll payment is not read as a pay run", href("payroll", "payroll-payment:abc") === "/admin/books/payroll-payments");
  ok("pay run", href("payroll", "payroll:greenway:2027-01-08") === "/admin/books/pay-run");
  ok("manifest bill can go", href("purchase", "manifest:1") === "/admin/books/purchases");
  ok("manifest receipt is refused", href("purchase", "manifest:1#receipt") === "refused");
  ok("inventory audit is refused", href("manual", "audit:1") === "refused");
  ok("excise remittance is refused", href("excise", "excise-remit:2026-11") === "refused");
  ok("opening balance is refused", href("opening_balance", null) === "refused");
  ok("a reversal of a receipt can go", href("reversal", "manifest:1#receipt") === "/admin/books/periods?tab=reverse");
  ok("sale", href("pos_sale", "order:1#revenue") === "/admin/books/unbooked-sales");
  ok("a bare bank line", href("bank", "xYz123") === "/admin/books/bank?tab=charges");
  ok("hand-written", href("manual", null) === "/admin/books/journal");
  ok("blank reason refused", !checkDiscardReason("  ").ok);
  ok("two letters refused", !checkDiscardReason("no").ok);
  ok("reason trimmed", (checkDiscardReason("  wrong amount ") as { reason?: string }).reason === "wrong amount");
  ok("posted refusal says reverse", explainDiscardRefusal("GL_ALREADY_POSTED: x")?.message.includes("reversed") === true);
  ok("missing migration named", explainDiscardRefusal("Could not find the function public.gl_discard_draft")?.code === "MIGRATION_0391");
  ok("unknown stays unknown", explainDiscardRefusal("boom") === null);
  ok("two halves named", discardedMessage(2, { label: "", href: "", how: "Go." }).startsWith("Both halves"));
  return { passed, failed };
}
