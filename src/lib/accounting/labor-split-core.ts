/**
 * src/lib/accounting/labor-split-core.ts   (GW-082)
 *
 * CHECKING A WRITTEN TIME SPLIT BEFORE IT IS SAVED.
 *
 * What was wrong: a manager set up as "50% management" could not have payroll
 * posted, and the message said to record a documented split. There was no
 * screen to record one. And if one had been typed into the database by hand,
 * the posting code threw its evidence away, so a receiving share was refused
 * every time.
 *
 * This file decides whether a split typed on the screen may be saved, and turns
 * the saved evidence into what the 280E engine asks for. It does not decide
 * what is a cost of goods: payroll-cogs-core still does that, unchanged.
 *
 * PURE.
 */
import {
  MIN_SUBSTANTIATION_DAYS,
  findLaborRole,
  isValidIsoDate,
  type TimeSubstantiation,
} from "./payroll-cogs-core";

export type LaborSplitForm = {
  readonly employeeId: string;
  readonly effectiveFrom: string;
  readonly shares: readonly { readonly roleCode: string; readonly percent: string }[];
  readonly documentRef: string;
  readonly basisNote: string;
  readonly daysOfRecords: string;
  readonly contemporaneous: boolean;
  readonly taskLevelDetail: boolean;
  readonly tiedToManifests: boolean;
};

export type LaborSplitRow = {
  readonly employee_id: string;
  readonly labor_role_code: string;
  readonly share_milli_pct: number;
  readonly effective_from: string;
  readonly effective_to: null;
  readonly document_ref: string;
  readonly basis_note: string;
  readonly days_of_records: number;
  readonly contemporaneous: boolean;
  readonly task_level_detail: boolean;
  readonly tied_to_manifests: boolean;
  readonly active: true;
};

/** "12.5" to 12500 thousandths of a percent. Null when it is not a percent. */
export function percentToMilli(text: string): number | null {
  const m = /^(\d{1,3})(?:\.(\d{1,3}))?$/.exec(text.trim().replace(/%$/, "").trim());
  if (!m) return null;
  const milli = Number(m[1]) * 1000 + Number((m[2] ?? "").padEnd(3, "0"));
  return milli <= 100_000 ? milli : null;
}

export function planLaborSplit(
  form: LaborSplitForm,
): { readonly ok: true; readonly rows: readonly LaborSplitRow[] } | { readonly ok: false; readonly problems: readonly string[] } {
  const problems: string[] = [];
  if (form.employeeId.trim() === "") problems.push("Pick the person.");
  if (!isValidIsoDate(form.effectiveFrom)) problems.push("Enter the date the split starts.");

  const used = form.shares.filter((s) => s.roleCode !== "" || s.percent.trim() !== "");
  const seen = new Set<string>();
  const shares: { roleCode: string; milli: number }[] = [];
  let acquisition = false;
  for (const s of used) {
    const role = findLaborRole(s.roleCode);
    const milli = percentToMilli(s.percent);
    if (!role) {
      problems.push(`Pick the kind of work for the ${s.percent.trim() || "blank"}% line.`);
      continue;
    }
    if (milli === null || milli === 0) {
      problems.push(`Enter a percent between 0 and 100 for ${role.label}.`);
      continue;
    }
    if (seen.has(role.code)) problems.push(`${role.label} is listed twice. Put it on one line.`);
    seen.add(role.code);
    if (role.treatment === "production") {
      problems.push(`${role.label} is growing or processing work, which a store licence does not do.`);
    }
    if (role.treatment === "acquisition") acquisition = true;
    shares.push({ roleCode: role.code, milli });
  }
  const total = shares.reduce((a, s) => a + s.milli, 0);
  if (used.length === 0) problems.push("Enter at least one kind of work and its percent.");
  else if (total !== 100_000 && shares.length === used.length) {
    problems.push(`The percents add up to ${total / 1000}%. They have to add up to 100%.`);
  }

  if (form.documentRef.trim().length < 3) {
    problems.push("Name the paper or file that shows how the split was measured.");
  }
  if (form.basisNote.trim().length < 3) {
    problems.push("Write one sentence saying how the percents were worked out.");
  }
  const daysText = form.daysOfRecords.trim();
  const days = /^\d{1,4}$/.test(daysText) ? Number(daysText) : daysText === "" ? 0 : NaN;
  if (Number.isNaN(days)) problems.push("Days of records has to be a whole number.");

  if (acquisition) {
    // The same tests the 280E engine applies when payroll is posted. Said here
    // so the person finds out now, not on payday.
    if (days < MIN_SUBSTANTIATION_DAYS) {
      problems.push(
        `Receiving time needs at least ${MIN_SUBSTANTIATION_DAYS} days of records. Until you have them, put the time under the person's ordinary job.`,
      );
    }
    if (!form.contemporaneous) problems.push("Receiving time has to be written down as the work happens.");
    if (!form.taskLevelDetail) problems.push("Receiving time has to be recorded as its own task, not just a shift.");
    if (!form.tiedToManifests) problems.push("Receiving time has to be tied to the deliveries it was spent on.");
  }

  if (problems.length > 0) return { ok: false, problems };
  return {
    ok: true,
    rows: shares.map((s) => ({
      employee_id: form.employeeId,
      labor_role_code: s.roleCode,
      share_milli_pct: s.milli,
      effective_from: form.effectiveFrom,
      effective_to: null,
      document_ref: form.documentRef.trim(),
      basis_note: form.basisNote.trim(),
      days_of_records: days,
      contemporaneous: form.contemporaneous,
      task_level_detail: form.taskLevelDetail,
      tied_to_manifests: form.tiedToManifests,
      active: true,
    })),
  };
}

export type SplitEvidence = {
  readonly employeeId: string;
  readonly roleCode: string;
  readonly shareMilliPct: number;
  readonly documentRef: string | null;
  readonly basisNote: string | null;
  readonly daysOfRecords?: number;
  readonly contemporaneous?: boolean;
  readonly taskLevelDetail?: boolean;
  readonly tiedToManifests?: boolean;
  readonly approvedBy?: string | null;
};

/**
 * One evidence answer for the whole run, taken from the receiving rows of the
 * people being paid. The WEAKEST row speaks for all of them, so one well
 * documented person can never carry an undocumented one.
 */
export function substantiationForRun(
  rows: readonly SplitEvidence[],
  paidEmployeeIds: ReadonlySet<string>,
): TimeSubstantiation | null {
  const claims = rows.filter(
    (r) =>
      paidEmployeeIds.has(r.employeeId) &&
      r.shareMilliPct > 0 &&
      findLaborRole(r.roleCode)?.treatment === "acquisition",
  );
  if (claims.length === 0) return null;
  const weakest = (pick: (r: SplitEvidence) => string | null | undefined) => {
    const texts = claims.map((r) => (pick(r) ?? "").trim());
    return texts.some((t) => t.length < 3) ? null : [...new Set(texts)].join("; ");
  };
  return {
    daysOfRecords: Math.min(...claims.map((r) => r.daysOfRecords ?? 0)),
    contemporaneous: claims.every((r) => r.contemporaneous === true),
    taskLevelDetail: claims.every((r) => r.taskLevelDetail === true),
    tiedToManifests: claims.every((r) => r.tiedToManifests === true),
    documentRef: weakest((r) => r.documentRef),
    basisNote: weakest((r) => r.basisNote),
    approvedBy: weakest((r) => r.approvedBy),
  };
}

export function __runLaborSplitCoreTests(): { passed: number; failed: number } {
  let n = 0;
  const t = (ok: boolean, label: string) => {
    if (!ok) throw new Error(`labor-split-core: ${label}`);
    n += 1;
  };
  const form: LaborSplitForm = {
    employeeId: "e1",
    effectiveFrom: "2027-01-01",
    shares: [
      { roleCode: "management", percent: "90" },
      { roleCode: "receiving", percent: "10" },
    ],
    documentRef: "Time study Dec 2026",
    basisNote: "Receiving averaged 45 minutes a delivery.",
    daysOfRecords: "45",
    contemporaneous: true,
    taskLevelDetail: true,
    tiedToManifests: true,
  };
  t(percentToMilli("12.5") === 12_500 && percentToMilli("33.333%") === 33_333, "reads percents");
  t(percentToMilli("101") === null && percentToMilli("abc") === null, "refuses what is not a percent");
  const good = planLaborSplit(form);
  t(good.ok && good.rows.length === 2 && good.rows[1].share_milli_pct === 10_000, "a documented split saves");
  const bad = (o: Partial<LaborSplitForm>) => {
    const r = planLaborSplit({ ...form, ...o });
    return r.ok ? "" : r.problems.join(" ");
  };
  t(bad({ shares: [{ roleCode: "management", percent: "50" }] }).includes("add up to 50%"), "must reach 100%");
  t(bad({ daysOfRecords: "10" }).includes("30 days"), "receiving needs 30 days of records");
  t(bad({ taskLevelDetail: false }).includes("own task"), "receiving needs task records");
  t(bad({ documentRef: "" }).includes("paper"), "needs a document");
  t(
    planLaborSplit({
      ...form,
      shares: [{ roleCode: "management", percent: "100" }],
      daysOfRecords: "",
      contemporaneous: false,
      taskLevelDetail: false,
      tiedToManifests: false,
    }).ok,
    "100% management needs no receiving records",
  );
  const e = (id: string, o: Partial<SplitEvidence> = {}): SplitEvidence => ({
    employeeId: id,
    roleCode: "receiving",
    shareMilliPct: 10_000,
    documentRef: `study ${id}`,
    basisNote: "measured",
    daysOfRecords: 45,
    contemporaneous: true,
    taskLevelDetail: true,
    tiedToManifests: true,
    approvedBy: "Owner",
    ...o,
  });
  const paid = new Set(["a", "b"]);
  const both = substantiationForRun([e("a"), e("b", { daysOfRecords: 5 })], paid);
  t(both !== null && both.daysOfRecords === 5, "the weakest record speaks for the run");
  t(substantiationForRun([e("z")], paid) === null, "someone not being paid proves nothing");
  t(substantiationForRun([e("a", { roleCode: "management" })], paid) === null, "no receiving, no claim");
  return { passed: n, failed: 0 };
}
