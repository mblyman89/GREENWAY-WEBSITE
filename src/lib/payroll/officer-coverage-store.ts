/**
 * src/lib/payroll/officer-coverage-store.ts   (GW-101)   SERVER-ONLY
 *
 * Reads and saves ESD's answer about the officers (payroll_officer_coverage,
 * 0409). The rules are in officer-coverage-core.ts. A failed read is an error,
 * never "nobody has answered".
 */
import "server-only";

import { readAll } from "@/lib/accounting/vendor-rule-store";
import { pacificToday } from "@/lib/reports/timezone";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { checkOfficerChoice, officerCoverageOn, officerCoverageStarts, type OfficerChoice, type OfficerCoverage, type OfficerCoverageRow } from "./officer-coverage-core";
import { loadOpenPaydays } from "./tip-switch-store";

type Read<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string };
type Row = { saved_seq: number; covered: boolean; officer_ids: string[]; from_payday: string; answer_date: string; answer: string; set_by_name: string };

async function loadRows(): Promise<Read<readonly OfficerCoverageRow[]>> {
  const db = createSupabaseAdminClient();
  const read = await readAll<Row>("the officer answers", (from, to) =>
    db.from("payroll_officer_coverage").select("saved_seq, covered, officer_ids, from_payday, answer_date, answer, set_by_name").order("saved_seq", { ascending: true }).range(from, to),
  );
  if (!read.ok) return read;
  return {
    ok: true,
    value: read.value.map((r) => ({
      savedSeq: Number(r.saved_seq),
      covered: r.covered === true,
      officerIds: r.officer_ids ?? [],
      fromPayday: String(r.from_payday).slice(0, 10),
      answerDate: String(r.answer_date).slice(0, 10),
      answer: r.answer,
      setByName: r.set_by_name,
    })),
  };
}

/** For one payday. The pay run stops when `readFailed` is set. */
export async function loadOfficerCoverage(payday: string): Promise<{ readonly readFailed: string | null; readonly value: OfficerCoverage }> {
  const rows = await loadRows();
  return rows.ok ? { readFailed: null, value: officerCoverageOn(rows.value, payday) } : { readFailed: rows.error, value: { kind: "unknown" } };
}

export type OfficerCard = { readonly rows: readonly OfficerCoverageRow[]; readonly people: readonly { readonly id: string; readonly name: string }[]; readonly starts: readonly string[] };

export async function loadOfficerCard(): Promise<Read<OfficerCard>> {
  const db = createSupabaseAdminClient();
  const [rows, people, days] = await Promise.all([
    loadRows(),
    readAll<{ id: string; full_name: string }>("the employee list", (from, to) => db.from("employees").select("id, full_name").eq("active", true).order("id").range(from, to)),
    loadOpenPaydays(),
  ]);
  if (!rows.ok) return rows;
  if (!people.ok) return people;
  if (!days.ok) return days;
  return {
    ok: true,
    value: {
      rows: rows.value,
      people: people.value.map((p) => ({ id: p.id, name: p.full_name })).sort((a, b) => a.name.localeCompare(b.name)),
      starts: officerCoverageStarts(days.paydays, days.lastPostedPayday),
    },
  };
}

export async function saveOfficerChoice(input: {
  readonly covered: string;
  readonly officerIds: readonly string[];
  readonly fromPayday: string;
  readonly answerDate: string;
  readonly answer: string;
  readonly actorId: string;
  readonly actorName: string;
}): Promise<OfficerChoice> {
  const card = await loadOfficerCard();
  if (!card.ok) return { ok: false, message: `Something could not be read, so nothing was changed: ${card.error}` };
  const choice = checkOfficerChoice({ ...input, starts: card.value.starts, employeeIds: card.value.people.map((p) => p.id), today: pacificToday() });
  if (!choice.ok) return choice;
  const { error } = await createSupabaseAdminClient().from("payroll_officer_coverage").insert({
    covered: choice.covered,
    officer_ids: [...choice.officerIds],
    from_payday: choice.fromPayday,
    answer_date: choice.answerDate,
    answer: choice.answer,
    set_by: input.actorId,
    set_by_name: input.actorName,
  });
  if (error) return { ok: false, message: `The answer was not saved: ${error.message.slice(0, 240)}` };
  return choice;
}
