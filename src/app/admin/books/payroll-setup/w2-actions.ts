"use server";

/** GW-149, GW-150: W-2 names, which owner a person is, and an owner's health premium. */
import { revalidatePath } from "next/cache";

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { recordAudit } from "@/lib/auth/audit";
import { checkPremium, readW2Name } from "@/lib/payroll/w2-identity-core";
import { loadW2Board, saveOwnerLink, savePremium, saveW2Name } from "@/lib/payroll/w2-identity-store";
import { pacificToday } from "@/lib/reports/timezone";

export type W2SaveResult = { ok: boolean; lines: string[] };
const no = (...lines: string[]): W2SaveResult => ({ ok: false, lines });

function refresh() {
  for (const p of ["/admin/books/payroll-setup", "/admin/books/form-w2", "/admin/books/wa-quarterly", "/admin/books/new-hire-report"]) revalidatePath(p);
}

/** Saves only the rows he ticked as checked against the card. Every name is checked before any is saved. */
export async function saveW2NamesAction(rows: readonly { id: string; first: string; last: string; suffix: string }[]): Promise<W2SaveResult> {
  const session = await requireBooksAccess();
  const list = Array.isArray(rows) ? rows.slice(0, 200) : [];
  if (list.length === 0) return no("Tick the names you checked against the Social Security card.");
  const board = await loadW2Board();
  if (!board.ok) return no(board.message);

  const ready = [];
  const errors: string[] = [];
  for (const r of list) {
    const person = board.value.people.find((p) => p.id === r.id);
    if (!person) {
      errors.push("One of these people is no longer on payroll. Reload the page.");
      continue;
    }
    const read = readW2Name({ first: String(r.first ?? ""), last: String(r.last ?? ""), suffix: String(r.suffix ?? "") });
    if (read.ok) ready.push({ person, name: read.name });
    else errors.push(`${person.displayName}: ${read.error}`);
  }
  if (errors.length > 0) return no("Nothing was saved.", ...errors);

  let saved = 0;
  for (const r of ready) {
    const res = await saveW2Name(r.person.id, r.name);
    if (!res.ok) {
      refresh();
      return no(`${saved} of ${ready.length} saved.`, `${r.person.displayName}: ${res.message}`);
    }
    saved += 1;
    await recordAudit({
      actorId: session.profile.id,
      action: "payroll.w2_name.save",
      entityType: "employee",
      entityId: r.person.id,
      before: { first: r.person.first, last: r.person.last, suffix: r.person.suffix },
      after: r.name,
    }).catch(() => {});
  }
  refresh();
  return { ok: true, lines: [saved === 1 ? "1 name saved." : `${saved} names saved.`] };
}

export async function saveOwnerLinkAction(input: { employeeId: string; shareholderId: string }): Promise<W2SaveResult> {
  const session = await requireBooksAccess();
  const board = await loadW2Board();
  if (!board.ok) return no(board.message);
  const person = board.value.people.find((p) => p.id === input?.employeeId);
  if (!person) return no("Pick a person.");
  const next = input.shareholderId ? String(input.shareholderId) : null;
  const owner = next ? board.value.owners.find((o) => o.id === next) : null;
  if (next && !owner) return no("Pick an owner from the list.");
  if (next !== person.shareholderId && board.value.premiums.some((p) => p.employeeId === person.id && p.cents > 0)) {
    return no(`${person.displayName} has a health premium on file. Set it to 0 first, then change the owner.`);
  }
  const res = await saveOwnerLink(person.id, next);
  if (!res.ok) return no(res.message);
  await recordAudit({
    actorId: session.profile.id,
    action: "payroll.owner_link.save",
    entityType: "employee",
    entityId: person.id,
    before: { shareholderId: person.shareholderId },
    after: { shareholderId: next },
  }).catch(() => {});
  refresh();
  return { ok: true, lines: [owner ? `${person.displayName} is on record as the owner ${owner.name}.` : `${person.displayName} is not on record as an owner.`] };
}

export async function savePremiumAction(input: { employeeId: string; taxYear: number; amount: string; source: string; companyPaid: boolean }): Promise<W2SaveResult> {
  const session = await requireBooksAccess();
  const board = await loadW2Board();
  if (!board.ok) return no(board.message);
  const person = board.value.people.find((p) => p.id === input?.employeeId);
  if (!person) return no("Pick a person.");
  const owner = board.value.owners.find((o) => o.id === person.shareholderId) ?? null;
  const taxYear = Number(input.taxYear);
  const check = checkPremium(
    { taxYear, amount: String(input.amount ?? ""), source: String(input.source ?? "").slice(0, 300), companyPaid: input.companyPaid === true },
    { linked: person.shareholderId !== null, ownershipMilliPct: owner?.ownershipMilliPct ?? null },
    Number(pacificToday().slice(0, 4)),
  );
  if (!check.ok) return no("Nothing was saved.", ...check.errors);
  const before = board.value.premiums.find((p) => p.employeeId === person.id && p.taxYear === taxYear) ?? null;
  const res = await savePremium({ employeeId: person.id, taxYear, cents: check.cents, source: check.source });
  if (!res.ok) return no(res.message);
  await recordAudit({
    actorId: session.profile.id,
    action: "payroll.owner_premium.save",
    entityType: "employee",
    entityId: person.id,
    before,
    after: { taxYear, cents: check.cents, source: check.source },
  }).catch(() => {});
  refresh();
  return { ok: true, lines: [`Saved. It goes in box 1 of the ${taxYear} W-2 and not in boxes 3 and 5.`] };
}
