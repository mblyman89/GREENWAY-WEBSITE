"use server";

/** BK10 (F-02 / F-05): B&O accrual and DOR payment doors. Owner-only, audited, drafts only. */

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireBooksAccess } from "@/lib/accounting/books-access";
import { recordAudit } from "@/lib/auth/audit";
import { dollarsToCents } from "@/lib/atm/atm-core";
import { accrueBo, fileDorPayment } from "@/lib/accounting/wa-dor-service";

const BASE = "/admin/books/wa-taxes";

function back(month: string, ok: boolean, message: string): never {
  redirect(`${BASE}?month=${encodeURIComponent(month)}&${ok ? "ok" : "error"}=${encodeURIComponent(message)}`);
}

function parseMonth(v: FormDataEntryValue | null): { y: number; m: number; raw: string } {
  const raw = String(v ?? "");
  const [y, m] = raw.split("-").map(Number);
  return { y, m, raw };
}

export async function accrueBoAction(fd: FormData) {
  const session = await requireBooksAccess();
  const { y, m, raw } = parseMonth(fd.get("month"));
  const r = await accrueBo(y, m);
  await recordAudit({ actorId: session.userId, actorEmail: null, action: "books.bo.accrue", entityType: "gl_journals", entityId: `bo-accrual:${raw}`, after: { ok: r.ok, message: r.message } });
  revalidatePath(BASE);
  back(raw, r.ok, r.message);
}

export async function fileDorPaymentAction(fd: FormData) {
  const session = await requireBooksAccess();
  const { y, m, raw } = parseMonth(fd.get("month"));
  const c = (k: string) => dollarsToCents(String(fd.get(k) ?? "0") || "0") ?? -1;
  const input = {
    year: y,
    month: m,
    salesTaxCents: c("sales_tax"),
    boGreenwayCents: c("bo_greenway"),
    boAtmCents: c("bo_atm"),
    paidAt: String(fd.get("paid_at") ?? "").trim() || null,
    confirmation: String(fd.get("confirmation") ?? "").trim() || null,
  };
  const r = await fileDorPayment(input);
  await recordAudit({ actorId: session.userId, actorEmail: null, action: "books.dor.payment", entityType: "gl_journals", entityId: `dor-remit:${raw}`, after: { ok: r.ok, message: r.message, ...input } });
  revalidatePath(BASE);
  revalidatePath("/admin/books/drafts");
  back(raw, r.ok, r.message);
}
