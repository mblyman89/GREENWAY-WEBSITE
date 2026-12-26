/**
 * src/lib/platform/job-watch-core.ts   (GW-116, GW-048)
 *
 * Which scheduled jobs are late, and which bank feeds are old. Pure: no
 * database, no clock. The job list and the timing come from vercel.json, so a
 * new job is watched the day it is added.
 */
import vercel from "../../../vercel.json";
import type { HealthProblem, HealthReport, HealthStatus } from "./db-contract-core";

export type JobRunRow = {
  readonly job: string;
  readonly firstSeenAt: string;
  readonly lastFinishedAt: string;
  readonly lastOk: boolean;
  readonly lastGoodAt: string | null;
  readonly lastError: string | null;
};

export type FeedRow = { readonly name: string; readonly status: string; readonly lastGoodAt: string | null };

const HOUR = 60;
const DAY = 24 * HOUR;
/** A business bank or card feed older than this is reported. */
export const FEED_STALE_DAYS = 3;

/** Minutes between runs for the cron shapes this project uses. Anything else counts as daily. */
export function gapMinutes(schedule: string): number {
  const [minute = "", hour = "", , , weekday = "*"] = schedule.split(" ");
  if (weekday !== "*") return 7 * DAY;
  if (hour === "*") {
    if (minute === "*") return 1;
    const step = /^(?:\*|\d+-\d+)\/(\d+)$/.exec(minute);
    return step ? Number(step[1]) : HOUR;
  }
  const hours = /^\*\/(\d+)$/.exec(hour);
  return hours ? Number(hours[1]) * HOUR : DAY;
}

/** Every job, with how long it may go without a good run. */
export function watchedJobs(crons: readonly { path: string; schedule: string }[] = vercel.crons): ReadonlyMap<string, number> {
  const gaps = new Map<string, number>();
  for (const c of crons) {
    const job = c.path.split("/").at(-1) ?? "";
    gaps.set(job, Math.min(gaps.get(job) ?? Infinity, gapMinutes(c.schedule)));
  }
  // Twice its interval, but never sooner than an hour: a deploy or a slow run is not a stopped job.
  return new Map([...gaps].map(([job, gap]) => [job, gap >= DAY ? gap + 2 * HOUR : Math.max(HOUR, gap * 2)]));
}

/** Did this answer mean the job did its work? A job that is switched off or not set up did nothing wrong. */
export function jobAnswer(status: number, body: unknown): { readonly record: boolean; readonly ok: boolean; readonly error: string | null } {
  // Refused at the door: the job never ran, so its last good run stands and it goes late by itself.
  if (status === 401 || status === 503) return { record: false, ok: false, error: null };
  const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  const ok = status < 400 && (b.ok !== false || b.configured === false);
  if (ok) return { record: true, ok, error: null };
  const said = [b.error, b.message, b.note, b.problem].find((v) => typeof v === "string" && v.trim() !== "");
  return { record: true, ok, error: typeof said === "string" ? said : `The job answered ${status}.` };
}

const ago = (min: number) => (min < 2 * HOUR ? `${Math.round(min)} minutes` : min < 2 * DAY ? `${Math.round(min / HOUR)} hours` : `${Math.round(min / DAY)} days`);
const minutesSince = (iso: string, nowIso: string) => (Date.parse(nowIso) - Date.parse(iso)) / 60_000;

export function lateJobs(rows: readonly JobRunRow[], nowIso: string, only?: readonly string[]): HealthProblem[] {
  if (rows.length === 0) return [];
  const byJob = new Map(rows.map((r) => [r.job, r]));
  const watchingFor = Math.max(...rows.map((r) => minutesSince(r.firstSeenAt, nowIso)));
  const out: HealthProblem[] = [];
  for (const [job, limit] of watchedJobs()) {
    if (only && !only.includes(job)) continue;
    const r = byJob.get(job);
    const quiet = r?.lastGoodAt ? minutesSince(r.lastGoodAt, nowIso) : r ? minutesSince(r.firstSeenAt, nowIso) : watchingFor;
    if (quiet <= limit) continue;
    const failing = r !== undefined && !r.lastOk;
    out.push({
      severity: "warn",
      title: failing ? `The job "${job}" keeps failing` : `The job "${job}" has stopped`,
      detail: `${r?.lastGoodAt ? `Its last good run was ${ago(quiet)} ago.` : `It has had no good run in the ${ago(quiet)} we have been watching.`}${failing && r.lastError ? ` It said: ${r.lastError}` : ""}`,
      fix: failing ? "Read the message. If it names a login or a key, fix that on the Integrations screen." : "Open Vercel, then the project, then Settings, then Cron Jobs. Check that it is listed and turned on, then press Run.",
    });
  }
  return out;
}

export function oldFeeds(feeds: readonly FeedRow[], nowIso: string): HealthProblem[] {
  return feeds
    .filter((f) => f.lastGoodAt === null || minutesSince(f.lastGoodAt, nowIso) > FEED_STALE_DAYS * DAY)
    .map((f) => ({
      severity: "warn" as const,
      title: `The ${f.name} feed is old`,
      detail: f.lastGoodAt === null ? "It has never updated." : `It last updated ${ago(minutesSince(f.lastGoodAt, nowIso))} ago. New charges are missing from the books.`,
      fix: f.status === "healthy" ? "Open Bank Feeds, then Health, and press Sync now." : "Open Bank Feeds, then Health, and sign in to that bank again.",
    }));
}

export function addProblems(base: HealthReport, extra: readonly HealthProblem[]): HealthReport {
  if (extra.length === 0) return base;
  const status: HealthStatus = base.status === "ok" ? "warn" : base.status;
  return { status, problems: [...base.problems, ...extra], summary: `${base.summary} Jobs and bank feeds: ${extra.length} to look at.`.trim() };
}

export function __runJobWatchCoreTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (c: boolean, m: string) => {
    if (c) passed++;
    else {
      failed++;
      console.error(`  FAIL - job-watch-core: ${m}`);
    }
  };
  ok(gapMinutes("* * * * *") === 1 && gapMinutes("*/15 * * * *") === 15 && gapMinutes("2-59/5 * * * *") === 5, "minute steps");
  ok(gapMinutes("50 * * * *") === 60 && gapMinutes("40 */6 * * *") === 360, "hourly and every 6 hours");
  ok(gapMinutes("0 14 * * *") === 1440 && gapMinutes("0 20-21/1 * * *") === 1440 && gapMinutes("0 3-4/1 * * 0") === 10080, "daily and weekly");
  const jobs = watchedJobs();
  ok(jobs.get("compliance-reminders") === 1560 && jobs.get("lookup-jobs") === 60 && jobs.get("merch-stock") === 720, "limits: a day and two hours, an hour at least, or twice the gap");
  ok(jobAnswer(200, { ok: true }).ok && !jobAnswer(200, { ok: false, error: "no login" }).ok && !jobAnswer(500, null).ok, "ok false is a failure even with a 200");
  ok(jobAnswer(200, { ok: false, configured: false }).ok && jobAnswer(200, { sent: 0 }).ok, "switched off or silent is not a failure");
  ok(!jobAnswer(401, null).record && !jobAnswer(503, null).record, "a refused call is not a run");
  ok(jobAnswer(200, { ok: false, error: "no login" }).error === "no login" && jobAnswer(502, {}).error === "The job answered 502.", "says why");
  const now = "2027-01-10T14:25:00Z";
  const all = (o: Partial<JobRunRow> & { job?: string } = {}): JobRunRow[] =>
    [...jobs.keys()].map((job) => ({ job, firstSeenAt: "2027-01-01T00:00:00Z", lastFinishedAt: "2027-01-10T14:24:00Z", lastOk: true, lastGoodAt: "2027-01-10T14:24:00Z", lastError: null, ...(o.job === job ? o : {}) }));
  ok(lateJobs(all(), now).length === 0, "all on time says nothing");
  ok(lateJobs([], now).length === 0, "nothing recorded yet says nothing");
  const stopped = lateJobs(all({ job: "atm-sync", lastGoodAt: "2027-01-08T14:00:00Z" }), now);
  ok(stopped.length === 1 && stopped[0]!.title.includes("has stopped") && stopped[0]!.detail.includes("2 days"), "a silent daily job is named");
  const failing = lateJobs(all({ job: "atm-sync", lastGoodAt: "2027-01-08T14:00:00Z", lastOk: false, lastError: "wrong password" }), now);
  ok(failing.length === 1 && failing[0]!.title.includes("keeps failing") && failing[0]!.detail.includes("wrong password"), "a failing job says what it said");
  ok(lateJobs(all({ job: "atm-sync", lastGoodAt: "2027-01-09T14:01:00Z", lastOk: false }), now).length === 0, "one bad run is not an alarm yet");
  const missing = all().filter((r) => r.job !== "regulatory-watch");
  ok(lateJobs(missing, now).length === 1 && lateJobs(missing.map((r) => ({ ...r, firstSeenAt: "2027-01-10T02:00:00Z" })), now).length === 0, "a job never seen counts from when watching began");
  ok(lateJobs(missing, now, ["platform-health"]).length === 0, "can look at one job only");
  const feeds: FeedRow[] = [{ name: "card", status: "healthy", lastGoodAt: "2027-01-09T00:00:00Z" }, { name: "bank", status: "login_required", lastGoodAt: "2027-01-05T00:00:00Z" }, { name: "new", status: "healthy", lastGoodAt: null }];
  const old = oldFeeds(feeds, now);
  ok(old.length === 2 && old[0]!.fix.includes("sign in") && old[1]!.detail.includes("never"), "feeds over 3 days or never updated");
  const fine: HealthReport = { status: "ok", problems: [], summary: "All clear." };
  ok(addProblems(fine, []) === fine && addProblems(fine, old).status === "warn" && addProblems({ ...fine, status: "fail" }, old).status === "fail", "the worse status wins");
  return { passed, failed };
}
