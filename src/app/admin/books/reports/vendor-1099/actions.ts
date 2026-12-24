"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { recordAudit } from "@/lib/auth/audit";
import { requireBooksAccess } from "@/lib/accounting/books-access";
import { changeBooksSetting } from "@/lib/accounting/books-settings-store";
import { ANSWER_LABELS, looksLikeTaxId, parsePayeeSettings, payeeKey, type PayeeAnswer } from "@/lib/accounting/reports/vendor-1099-core";

const BASE = "/admin/books/reports/vendor-1099";

/** Save the owner's answer for one payee. Never a tax ID: a number shaped like one is refused. */
export async function savePayeeAnswerAction(formData: FormData): Promise<void> {
  const session = await requireBooksAccess();
  const text = (k: string) => String(formData.get(k) ?? "").trim();
  const back = (m: Record<string, string>) => {
    const q = new URLSearchParams({ period: "custom", from: text("from"), to: text("to"), ...m });
    redirect(`${BASE}?${q.toString()}`);
  };
  const keys = formData.getAll("key").map((k) => payeeKey(String(k))).filter(Boolean);
  const raw = text("answer");
  const answer = raw in ANSWER_LABELS ? (raw as PayeeAnswer) : null;
  const realName = text("realName").slice(0, 120);
  if (keys.length === 0) return back({ err: "That payee was not found. Reload the page and try again." });
  if (looksLikeTaxId(realName)) return back({ err: "That looks like a tax ID number. Keep it on the paper W-9 only; type just the name here." });

  const saved = await changeBooksSetting(
    { key: "books_1099_payees", label: "1099 answers per payee", what: "your 1099 answers", byId: session.userId, parse: parsePayeeSettings },
    (current) => {
      const next = { ...current };
      const value = { answer, w9: formData.get("w9") === "on", realName: realName || null };
      for (const k of keys) next[k] = value;
      return next;
    },
  );
  if (!saved.ok) return back({ err: saved.error });
  await recordAudit({ actorId: session.userId, actorEmail: session.email, action: "books.1099.payee_answer", entityType: "site_settings", entityId: "books_1099_payees", after: { keys, answer, w9: formData.get("w9") === "on", realName: realName || null } });
  revalidatePath(BASE);
  back({ ok: "Saved." });
}
