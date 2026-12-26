/**
 * src/lib/platform/job-watch-store.ts   (GW-116, GW-048)   SERVER-ONLY
 *
 * Records each scheduled job's last run (job_last_runs, 0402) and reads it
 * back for the morning health email. Recording never breaks or slows a job:
 * a failed write is logged and the job's own answer goes out unchanged.
 */
import "server-only";

import type { NextRequest } from "next/server";

import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { HealthProblem } from "./db-contract-core";
import { jobAnswer, lateJobs, oldFeeds, type FeedRow, type JobRunRow } from "./job-watch-core";
import { scrubMessage } from "./platform-errors-core";

async function record(job: string, ok: boolean, error: string | null): Promise<void> {
  if (!isSupabaseServiceConfigured) return;
  try {
    const now = new Date().toISOString();
    // A failed run leaves last_good_at out, so the old time stays.
    const row = { job, last_finished_at: now, last_ok: ok, last_error: error === null ? null : scrubMessage(error), ...(ok ? { last_good_at: now } : {}) };
    const { error: dbError } = await createSupabaseAdminClient().from("job_last_runs").upsert(row, { onConflict: "job" });
    if (dbError) console.error(`[job-watch] ${job} was not recorded: ${dbError.message}`);
  } catch (e) {
    console.error(`[job-watch] ${job} was not recorded: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** Runs a job and records how it ended. A run cut off by the time limit records nothing, so the job goes late. */
export async function watchJob(job: string, req: NextRequest, run: (req: NextRequest) => Promise<Response>): Promise<Response> {
  let res: Response;
  try {
    res = await run(req);
  } catch (e) {
    await record(job, false, e instanceof Error ? e.message : String(e));
    throw e;
  }
  const answer = jobAnswer(res.status, await res.clone().json().catch(() => null));
  if (answer.record) await record(job, answer.ok, answer.error);
  return res;
}

export async function loadJobRuns(): Promise<{ readonly ok: true; readonly rows: readonly JobRunRow[] } | { readonly ok: false; readonly error: string }> {
  const { data, error } = await createSupabaseAdminClient().from("job_last_runs").select("job, first_seen_at, last_finished_at, last_ok, last_good_at, last_error").order("job");
  if (error) return { ok: false, error: `The job run times could not be read: ${error.message}` };
  const rows = (data ?? []) as { job: string; first_seen_at: string; last_finished_at: string; last_ok: boolean; last_good_at: string | null; last_error: string | null }[];
  return { ok: true, rows: rows.map((r) => ({ job: r.job, firstSeenAt: r.first_seen_at, lastFinishedAt: r.last_finished_at, lastOk: r.last_ok === true, lastGoodAt: r.last_good_at, lastError: r.last_error })) };
}

/** The connections that hold an account of the business. Personal-only connections are left alone. */
export async function loadBusinessFeeds(): Promise<{ readonly ok: true; readonly feeds: readonly (FeedRow & { readonly itemId: string })[] } | { readonly ok: false; readonly error: string }> {
  const db = createSupabaseAdminClient();
  const [accounts, items] = await Promise.all([
    db.from("plaid_accounts").select("item_id, books_entity, role, active"),
    db.from("plaid_items").select("item_id, institution_name, status, last_successful_sync"),
  ]);
  const bad = accounts.error ?? items.error;
  if (bad) return { ok: false, error: `The bank feeds could not be read: ${bad.message}` };
  const business = new Set(
    ((accounts.data ?? []) as { item_id: string; books_entity: string | null; role: string | null; active: boolean | null }[])
      .filter((a) => a.active !== false && (a.role === "main" || (a.books_entity !== null && a.books_entity !== "personal")))
      .map((a) => a.item_id),
  );
  return {
    ok: true,
    feeds: ((items.data ?? []) as { item_id: string; institution_name: string | null; status: string; last_successful_sync: string | null }[])
      .filter((i) => business.has(i.item_id))
      .map((i) => ({ itemId: i.item_id, name: i.institution_name ?? "bank", status: i.status, lastGoodAt: i.last_successful_sync })),
  };
}

/** Late jobs and old feeds for the morning email. A failed read is itself a problem, never "all good". */
export async function jobAndFeedProblems(opts: { readonly only?: readonly string[]; readonly except?: string } = {}): Promise<HealthProblem[]> {
  const now = new Date().toISOString();
  const unread = (detail: string): HealthProblem => ({ severity: "warn", title: "Jobs or bank feeds could not be checked", detail, fix: "Open Platform health and press Run check now. If it repeats, make sure migration 0402 was run." });
  const out: HealthProblem[] = [];
  try {
    const runs = await loadJobRuns();
    if (!runs.ok) out.push(unread(runs.error));
    else out.push(...lateJobs(runs.rows, now, opts.only).filter((p) => !opts.except || !p.title.includes(`"${opts.except}"`)));
    if (!opts.only) {
      const feeds = await loadBusinessFeeds();
      if (!feeds.ok) out.push(unread(feeds.error));
      else out.push(...oldFeeds(feeds.feeds, now));
    }
  } catch (e) {
    out.push(unread(e instanceof Error ? e.message : String(e)));
  }
  return out;
}
