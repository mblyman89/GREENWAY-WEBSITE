/**
 * src/lib/compliance/ccrs-week-status-core.ts  (GW-069, GW-110)
 *
 * The honest status of a CCRS week.
 *
 * GW-110: "on time" is decided by when the files were UPLOADED, not by when the
 * week was recorded here. A week can be uploaded more than once: the FIRST
 * emission whose files were all uploaded is the report; later ones are
 * corrections and do not make an on-time week late.
 * GW-069: a week that still owes CCRS rows is never shown as clean.
 *
 * PURE: no I/O. The Pacific day of an instant is worked out by the caller's
 * `dayOf` (reports/timezone pacificDayKey).
 */
export type WeekFileFact = { type: string; fileName: string; recordCount: number; state: string; uploadedAt: string | null };
export type WeekEmission = { emittedAt: string; files: WeekFileFact[] };
export type WeekUpload = {
  /** Pacific day the report was complete, or null when no emission is fully uploaded. */
  uploadedDay: string | null;
  /** Every file sent for the week (abandoned files are not evidence). */
  files: { type: string; fileName: string; recordCount: number }[];
  totalRecords: number;
};

export function weekUpload(emissions: readonly WeekEmission[], dayOf: (iso: string) => string): WeekUpload {
  let first: string | null = null;
  const files = new Map<string, { type: string; fileName: string; recordCount: number }>();
  for (const e of [...emissions].sort((a, b) => a.emittedAt.localeCompare(b.emittedAt))) {
    const sent = e.files.filter((f) => f.state !== "abandoned");
    if (sent.length === 0) continue;
    for (const f of sent) if (f.uploadedAt) files.set(f.fileName, { type: f.type, fileName: f.fileName, recordCount: f.recordCount });
    // A report needs its Sale file; a stray re-sent master file is not the report.
    if (first === null && sent.every((f) => f.uploadedAt) && sent.some((f) => f.type === "Sale")) {
      first = sent.map((f) => f.uploadedAt as string).sort((a, b) => Date.parse(a) - Date.parse(b))[sent.length - 1];
    }
  }
  const list = [...files.values()];
  return { uploadedDay: first === null ? null : dayOf(first), files: list, totalRecords: list.reduce((n, f) => n + f.recordCount, 0) };
}

/** On time = uploaded by the due Sunday. With no upload on record, the day it is recorded stands in. */
export function weekOnTime(due: string, uploadedDay: string | null, recordedDay: string): boolean {
  return (uploadedDay ?? recordedDay) <= due;
}

export type WeekHeld = { sales: number; other: number };
export type WeekLabel = { text: string; clean: boolean };

/** Open owed records per week start. */
export function heldByWeek(rows: readonly { week_start: string; record_type: string }[]): Map<string, WeekHeld> {
  const out = new Map<string, WeekHeld>();
  for (const r of rows) {
    const h = out.get(r.week_start) ?? { sales: 0, other: 0 };
    if (r.record_type === "Sale") h.sales++;
    else h.other++;
    out.set(r.week_start, h);
  }
  return out;
}

const n = (x: number, one: string) => `${x.toLocaleString("en-US")} ${one}${x === 1 ? "" : "s"}`;

/** What the week table says. `held` null = the owed list could not be read, which is never "clean". */
export function weekLabel(resolution: string, errorStatus: string, held: WeekHeld | null): WeekLabel {
  const base = resolution === "submitted" ? "Submitted" : "Nothing to report";
  if (held === null) return { text: `${base}, held rows not checked`, clean: false };
  if (held.sales + held.other > 0) {
    const parts = [held.sales ? n(held.sales, "sale line") : "", held.other ? n(held.other, "other row") : ""].filter(Boolean);
    return { text: `${base}, ${parts.join(" and ")} held`, clean: false };
  }
  return { text: base, clean: errorStatus !== "errors_reported" };
}

/** Sales the register took that CCRS does not have yet. */
export type SoldNotReported = { lines: number; cents: number; weeks: string[] };

export function soldNotReportedLine(s: SoldNotReported): string {
  if (s.lines === 0) return "Every completed sale has been reported to CCRS, or is in this week's report.";
  const dollars = (s.cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `Sold but not reported to CCRS yet: ${n(s.lines, "sale line")}, $${dollars}, from ${n(s.weeks.length, "week")}.`;
}

export function __runCcrsWeekStatusTests(): { passed: number; failed: number } {
  let passed = 0, failed = 0;
  const ok = (c: boolean, m: string) => { if (c) passed++; else { failed++; console.error(`FAIL: ${m}`); } };
  // Pacific standard time stand-in (UTC-8) for the self-tests.
  const day = (iso: string) => new Date(Date.parse(iso) - 8 * 3_600_000).toISOString().slice(0, 10);
  const f = (type: string, uploadedAt: string | null, state = "succeeded", recordCount = 10): WeekFileFact => ({ type, fileName: `${type}_${uploadedAt}`, recordCount, state, uploadedAt });

  const sunday = weekUpload([{ emittedAt: "2026-12-07T07:22:40Z", files: [f("Product", "2026-12-07T07:30:00Z"), f("Sale", "2026-12-07T07:37:32Z")] }], day);
  ok(sunday.uploadedDay === "2026-12-06" && weekOnTime("2026-12-06", sunday.uploadedDay, "2026-12-07"), "Uploaded Sunday 23:37 and recorded Monday 00:06 counts as on time.");
  ok(sunday.totalRecords === 20 && sunday.files.length === 2, "the evidence is the files that were sent");
  const lastFile = weekUpload([{ emittedAt: "a", files: [f("Sale", "2026-12-07T07:00:00Z"), f("Inventory", "2026-12-07T09:00:00Z")] }], day);
  ok(!weekOnTime("2026-12-06", lastFile.uploadedDay, "2026-12-06"), "the last required file decides");
  const again = weekUpload([
    { emittedAt: "2026-12-01", files: [f("Sale", "2026-12-01T10:00:00Z", "abandoned")] },
    { emittedAt: "2026-12-05", files: [f("Sale", "2026-12-05T20:00:00Z")] },
    { emittedAt: "2026-12-09", files: [f("Sale", "2026-12-09T20:00:00Z")] },
  ], day);
  ok(again.uploadedDay === "2026-12-05" && again.files.length === 2, "a later correction does not make it late; abandoned files do not count");
  ok(weekUpload([{ emittedAt: "a", files: [f("Sale", null, "emitted")] }], day).uploadedDay === null, "not uploaded = no upload day");
  ok(weekUpload([{ emittedAt: "a", files: [f("Product", "2026-12-05T20:00:00Z")] }], day).uploadedDay === null, "a report needs its Sale file");
  ok(weekOnTime("2026-12-06", null, "2026-12-06") && !weekOnTime("2026-12-06", null, "2026-12-07"), "no upload on record: the recorded day stands in");

  const held = heldByWeek([{ week_start: "w", record_type: "Sale" }, { week_start: "w", record_type: "Inventory" }]);
  ok(held.get("w")?.sales === 1 && held.get("w")?.other === 1, "held rows counted per week");
  const one = weekLabel("submitted", "clean", { sales: 1, other: 0 });
  ok(!one.clean && one.text === "Submitted, 1 sale line held", "A week with one held sale is never shown as clean.");
  ok(!weekLabel("submitted", "clean", null).clean, "an unread owed list is never clean");
  ok(weekLabel("submitted", "clean", { sales: 0, other: 0 }).clean && !weekLabel("submitted", "errors_reported", { sales: 0, other: 0 }).clean, "clean only with nothing held and no reported errors");
  ok(soldNotReportedLine({ lines: 243, cents: 512345, weeks: ["a", "b"] }).includes("243 sale lines, $5,123.45, from 2 weeks") && soldNotReportedLine({ lines: 0, cents: 0, weeks: [] }).startsWith("Every"), "dollars sentence");
  return { passed, failed };
}
