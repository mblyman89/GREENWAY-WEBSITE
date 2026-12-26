/**
 * scripts/compliance/verify-migrations-execute.ts
 *
 * THE MIGRATION THAT PARSES IS NOT THE MIGRATION THAT RUNS.
 *
 * Every migration in this repo is covered by text-reading "drift alarm" tests:
 * they prove the file still SAYS what the design depends on. 0195 alone has 545
 * lines of them. What none of them could prove is that the file RUNS -- because
 * reading SQL as text is not executing SQL.
 *
 * That gap became real when Michael tried to apply 0195 and got:
 *
 *     Failed to run sql query: ERROR: 42P01: relation "a" does not exist
 *
 * Every text test was green. The file was, in fact, fine -- proven by applying
 * all 195 migrations in order to a real PostgreSQL 15 instance, where 0195
 * applied cleanly, re-applied cleanly, and returned an empty audit. The error
 * came from the SQL being MANGLED IN TRANSIT between the file and the database,
 * not from the file. But nothing in the repo could have told us that, because
 * nothing in the repo had ever executed a migration.
 *
 * This script closes that gap. It is not a linter and it does not read the SQL
 * as prose. It builds a throwaway PostgreSQL database, applies every migration
 * in order, and reports the first one that fails. Then it applies the LAST
 * migration a second time, because a migration Michael has to re-run is a
 * migration that must be idempotent (he applies these by hand, and a hand can
 * slip).
 *
 * WHY THIS IS SEPARATE FROM THE VITEST SUITE. It needs a live postgres, which
 * the test sandbox does not always have. So it degrades honestly: if it cannot
 * find a server it says so and exits 0 with a SKIPPED banner, rather than
 * failing the build for an absent dependency or -- far worse -- passing
 * silently and letting someone believe the migrations were executed when they
 * were not. Standing rule 48: a check that cannot classify its input must say
 * so, never quietly skip. The banner IS the saying-so.
 *
 * Usage:
 *   PGURL='postgres://postgres@/postgres?host=/tmp/pgsock&port=5433' \
 *     npx tsx scripts/compliance/verify-migrations-execute.ts
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const MIGRATIONS_DIR = path.resolve(__dirname, "../../supabase/migrations");

/** Exit codes, so CI can tell "broken" from "not run". */
const EXIT_OK = 0;
const EXIT_FAILED = 1;

interface Failure {
  file: string;
  message: string;
}

/**
 * Read the migration list the same way the database will see it: sorted by
 * filename, which is the numeric order because every file is zero-padded.
 */
export function migrationFilesInOrder(dir: string = MIGRATIONS_DIR): string[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
}

/**
 * The single most valuable thing this file knows.
 *
 * Postgres reports `relation "x" does not exist` when a bare word lands in a
 * table position. When that word is a common English article -- "a" above all
 * -- the overwhelmingly likely cause is not a missing table but PROSE that has
 * been fed to the parser: a comment whose `--` marker was lost somewhere
 * between the file and the server.
 *
 * So when we see that specific shape, we do not just repeat Postgres's message
 * (which sends the reader hunting for a table named "a" that never existed).
 * We name the real cause and say where to look.
 */
export function explainRelationError(message: string): string | null {
  const m = /relation "([^"]+)" does not exist/i.exec(message);
  if (!m) return null;
  const rel = m[1];
  const ENGLISH_WORDS = new Set([
    "a",
    "an",
    "the",
    "it",
    "is",
    "this",
    "that",
    "and",
    "or",
    "not",
    "no",
    "of",
    "to",
    "in",
    "on",
    "so",
  ]);
  if (!ENGLISH_WORDS.has(rel.toLowerCase())) return null;
  return (
    `The database was asked for a table named "${rel}". That is an ordinary ` +
    `English word, not a table anyone would create, which means the server was ` +
    `almost certainly sent PROSE instead of SQL -- a comment line whose "--" ` +
    `marker went missing between the file and the database. The migration file ` +
    `itself is probably fine. Suspect the transport: a partial copy/paste, an ` +
    `editor that reflowed a long comment, or a client that strips comments ` +
    `without understanding dollar-quoted bodies. Re-send the WHOLE file.`
  );
}

/**
 * R39: behavioural checks that run AFTER every migration is applied. Running a
 * migration proves only that it parses. Each script here proves the guards
 * REFUSE what they must and ACCEPT the valid row beside them, in one
 * rolled-back transaction. Each must print its all-clear line. A script that
 * exits 0 without printing it has not proven anything, so it FAILS (rule 48).
 *
 * This lives here and not as a new workflow step because CI already runs this
 * file against the bootstrapped Postgres, and the automation's token is not
 * allowed to edit .github/workflows.
 */
export const POST_APPLY_CHECKS: readonly { file: string; mustPrint: string }[] = [
  { file: "scripts/recon/shop-card-0406-pg-check.sql", mustPrint: "SHOP CARD 0406 CHECK PASSED" }, // GW-053 pay a vendor with the shop card
  { file: "scripts/recon/meal-answers-0407-pg-check.sql", mustPrint: "MEAL ANSWERS 0407 CHECK PASSED" }, // GW-105 the meal answer at clock-out
  { file: "scripts/recon/reconcile-0405-pg-check.sql", mustPrint: "RECONCILE 0405 CHECK PASSED" }, // GW-039 bank and card statements
  { file: "scripts/recon/sage-records-0404-pg-check.sql", mustPrint: "SAGE RECORDS 0404 CHECK PASSED" }, // the owner's Sage data as rows
  { file: "scripts/recon/year-end-step-0403-pg-check.sql", mustPrint: "YEAR END STEP 0403 CHECK PASSED" }, // GW-134 start the 2027 books clean
  { file: "scripts/recon/job-last-runs-0402-pg-check.sql", mustPrint: "JOB LAST RUNS 0402 CHECK PASSED" }, // GW-116 job run times (server only)
  { file: "scripts/recon/lunch-choices-0401-pg-check.sql", mustPrint: "LUNCH CHOICES 0401 CHECK PASSED" }, // GW-155 lunch choices (server only, never edited, starts off)
  { file: "scripts/recon/tip-switch-0400-pg-check.sql", mustPrint: "TIP SWITCH 0400 CHECK PASSED" }, // GW-154 tip switch (server only, never edited, starts off)
  { file: "scripts/recon/tax-records-0399-pg-check.sql", mustPrint: "TAX RECORDS 0399 CHECK PASSED" }, // TAX-1 past tax records (server only, never deleted, private bucket)
  { file: "scripts/recon/entry-attachments-0393-pg-check.sql", mustPrint: "ENTRY ATTACHMENTS 0393 CHECK PASSED" }, // GAPS-1 C receipts on entries (service role only, never deleted, private bucket)
  { file: "scripts/recon/pairs-and-card-matching-0396-pg-check.sql", mustPrint: "PAIRS AND CARD MATCHING 0396 CHECK PASSED" }, // GW-114 GW-113
  { file: "scripts/recon/correct-after-reversal-0395-pg-check.sql", mustPrint: "CORRECT AFTER REVERSAL 0395 CHECK PASSED" }, // GW-109 GW-119
  { file: "scripts/recon/write-locks-0394-pg-check.sql", mustPrint: "WRITE LOCKS 0394 CHECK PASSED" }, // GW-072 073 087 088 089 123 126
  { file: "scripts/recon/security-lockdown-0392-pg-check.sql", mustPrint: "SECURITY LOCKDOWN 0392 CHECK PASSED" }, // staff-readable employee data closed
  { file: "scripts/recon/discard-draft-0391-pg-check.sql", mustPrint: "DISCARD DRAFT 0391 CHECK PASSED" }, // BA-15 owner discards a draft (reason, full copy in the audit trail, posted refused)
  { file: "scripts/recon/dated-pay-rates-0398-pg-check.sql", mustPrint: "DATED PAY RATES 0398 CHECK PASSED" }, // GW-140 raises with a start day (server only)
  { file: "scripts/recon/pay-extra-lines-0397-pg-check.sql", mustPrint: "PAY EXTRA LINES 0397 CHECK PASSED" }, // GW-102 bonuses and holiday pay (service role only, never edited)
  { file: "scripts/recon/payroll-rate-notices-0390-pg-check.sql", mustPrint: "RATE NOTICES 0390 CHECK PASSED" }, // BA-13 ESD and L&I rate notices (service role only, never edited)
  { file: "scripts/recon/pos-scan-events-0387-pg-check.sql", mustPrint: "POS SCAN EVENTS 0387 CHECK PASSED" }, // register-scan-fixes A register scan log (append-only, service role, 180-day prune)
  { file: "scripts/recon/vendor-brand-dedupe-0375-pg-check.sql", mustPrint: "DEDUPE 0375 CHECK PASSED" }, // DEDUPE V1 merge_brands + vendorless deliveries + live duplicates combined
  { file: "scripts/recon/pastime-dedupe-0376-pg-check.sql", mustPrint: "DEDUPE 0376 CHECK PASSED" }, // DEDUPE V2 My Weed Bunny -> Pastime Brands, Pasttime -> Pastime
  { file: "scripts/recon/sage-bridge-0377-pg-check.sql", mustPrint: "SAGE BRIDGE 0377 CHECK PASSED" }, // SB1 Sage Bridge schema
  { file: "scripts/recon/sage-agent-0378-pg-check.sql", mustPrint: "SAGE AGENT 0378 CHECK PASSED" }, // A2 Sage agent devices + jobs
  { file: "scripts/recon/wa-compare-0379-pg-check.sql", mustPrint: "WA COMPARE 0379 CHECK PASSED" }, // WA1 WA quarterly comparisons
  { file: "scripts/recon/bo-tax-rates-0381-pg-check.sql", mustPrint: "BO RATES 0381 CHECK PASSED" }, // B&O retailing + service (ATM) rates on tax_settings
  { file: "scripts/recon/payroll-sage-parity-0380-pg-check.sql", mustPrint: "PAYROLL SAGE PARITY 0380 CHECK PASSED" }, // PS1 payroll/Sage parity
  { file: "scripts/recon/sales-competitions-0374-pg-check.sql", mustPrint: "COMP 0374 CHECK PASSED" }, // COMP C1 sales competitions (service role only, archive never delete, frozen results)
  { file: "scripts/recon/ccrs-auto-upload-0369-pg-check.sql", mustPrint: "CCRS 0369 CHECK PASSED" }, // D253 assisted CCRS uploader (one active run, one file in flight, key hashes only)
  { file: "scripts/recon/print-designs-0370-pg-check.sql", mustPrint: "PRINT 0370 CHECK PASSED" }, // D263 S8 Print Studio saved designs (service role only, rev compare-and-set)
  { file: "scripts/recon/noncannabis-types-0371-pg-check.sql", mustPrint: "NCTYPES 0371 CHECK PASSED" }, // OI-ACC S3 shared Other Inventory type registry (service role only, archive never delete)
  { file: "scripts/recon/ccrs-delivery-loads-0368-pg-check.sql", mustPrint: "CCRS 0368 CHECK PASSED" }, // D250 S3 examiner delivery load (guarded, per-write source)
  { file: "scripts/recon/media-embeddings-0365-pg-check.sql", mustPrint: "MEDIA EMBEDDINGS 0365 CHECK PASSED" }, // D244 R-4 hybrid semantic photo search (with and without pgvector)
  { file: "scripts/recon/budalerts-menus-0364-pg-check.sql", mustPrint: "BUDALERTS MENUS 0364 CHECK PASSED" }, // D242 Budalerts brand menus (internal use only)
  { file: "scripts/recon/orders-source-0358-0359-pg-check.sql", mustPrint: "ORDERS SOURCE 0358 0359 CHECK PASSED" },
  { file: "scripts/recon/ccrs-adopt-reopen-0357-pg-check.sql", mustPrint: "CCRS 0357 CHECK PASSED" },
  { file: "scripts/recon/menu-card-fallback-0356-pg-check.sql", mustPrint: "MENU CARD FALLBACK 0356 CHECK PASSED" },
  { file: "scripts/recon/menu-card-fallback-0355-pg-check.sql", mustPrint: "MENU CARD FALLBACK 0355 CHECK PASSED" },
  { file: "scripts/recon/media-library-m5-0354-pg-check.sql", mustPrint: "MEDIA LIBRARY M5 0354 CHECK PASSED" },
  { file: "scripts/recon/media-library-v2-0352-pg-check.sql", mustPrint: "MEDIA LIBRARY V2 0352 CHECK PASSED" },
  { file: "scripts/recon/media-library-m3-0353-pg-check.sql", mustPrint: "MEDIA LIBRARY M3 0353 CHECK PASSED" },
  { file: "scripts/recon/ach-authorizations-pg-check.sql", mustPrint: "ACH 0258 CHECK PASSED" },
  { file: "scripts/recon/vendor-vault-0259-pg-check.sql", mustPrint: "VAULT 0259 CHECK PASSED" },
  { file: "scripts/recon/ach-intake-0260-pg-check.sql", mustPrint: "ACH 0260 CHECK PASSED" },
  { file: "scripts/recon/ach-esign-0261-pg-check.sql", mustPrint: "ACH 0261 CHECK PASSED" },
  { file: "scripts/recon/vendor-esign-0262-pg-check.sql", mustPrint: "VENDOR 0262 CHECK PASSED" },
  { file: "scripts/recon/ach-ops-0263-pg-check.sql", mustPrint: "ACH 0263 CHECK PASSED" },
  { file: "scripts/recon/ach-owner-authority-0271-pg-check.sql", mustPrint: "ACH 0271 CHECK PASSED" },
  { file: "scripts/recon/ach-timberland-confirm-0272-pg-check.sql", mustPrint: "ACH 0272 CHECK PASSED" },
  { file: "scripts/recon/ach-files-0273-pg-check.sql", mustPrint: "ACH 0273 CHECK PASSED" },
  { file: "scripts/recon/ach-file-bank-steps-0274-pg-check.sql", mustPrint: "ACH 0274 CHECK PASSED" },
  { file: "scripts/recon/ach-prenote-wait-0275-pg-check.sql", mustPrint: "ACH 0275 CHECK PASSED" },
  { file: "scripts/recon/ach-file-funding-0276-pg-check.sql", mustPrint: "ACH 0276 CHECK PASSED" },
  { file: "scripts/recon/ach-timberland-comms-0277-pg-check.sql", mustPrint: "ACH 0277 CHECK PASSED" },
  { file: "scripts/recon/ofac-screening-0278-pg-check.sql", mustPrint: "ACH 0278 CHECK PASSED" },
  { file: "scripts/recon/ccrs-mail-0282-pg-check.sql", mustPrint: "CCRS 0282 CHECK PASSED" },
  { file: "scripts/recon/ccrs-sale-slice-0283-pg-check.sql", mustPrint: "CCRS 0283 CHECK PASSED" },
  { file: "scripts/recon/ccrs-settle-0284-pg-check.sql", mustPrint: "CCRS 0284 CHECK PASSED" },
  { file: "scripts/recon/ccrs-transfer-0285-pg-check.sql", mustPrint: "CCRS 0285 CHECK PASSED" },
  { file: "scripts/recon/ccrs-inventory-told-0286-pg-check.sql", mustPrint: "CCRS 0286 CHECK PASSED" },
  { file: "scripts/recon/ach-timberland-comms-0287-pg-check.sql", mustPrint: "ACH 0287 CHECK PASSED" },
  { file: "scripts/recon/ach-annual-reviews-0288-pg-check.sql", mustPrint: "ACH 0288 CHECK PASSED" },
  { file: "scripts/recon/ach-bank-watch-0289-pg-check.sql", mustPrint: "ACH 0289 CHECK PASSED" },
  { file: "scripts/recon/ach-notice-mail-0290-pg-check.sql", mustPrint: "ACH 0290 CHECK PASSED" },
  { file: "scripts/recon/ach-control-records-0291-pg-check.sql", mustPrint: "ACH 0291 CHECK PASSED" },
  { file: "scripts/recon/orders-updated-at-0292-pg-check.sql", mustPrint: "USAGE 0292 CHECK PASSED" },
  { file: "scripts/recon/cultivera-mail-docs-0293-pg-check.sql", mustPrint: "R74 0293 CHECK PASSED" },
  { file: "scripts/recon/inventory-lot-menu-variant-0294-pg-check.sql", mustPrint: "R74 0294 CHECK PASSED" },
  { file: "scripts/recon/ai-batches-0295-pg-check.sql", mustPrint: "R74 0295 CHECK PASSED" },
  { file: "scripts/recon/lookup-item-cost-0296-pg-check.sql", mustPrint: "R74 0296 CHECK PASSED" },
  { file: "scripts/recon/ccrs-held-sync-0297-pg-check.sql", mustPrint: "R74 0297 CHECK PASSED" },
  { file: "scripts/recon/ccrs-record-copies-0298-pg-check.sql", mustPrint: "R74 0298 CHECK PASSED" },
  { file: "scripts/recon/ai-batch-mission-control-0299-pg-check.sql", mustPrint: "R74 0299 CHECK PASSED" },
  { file: "scripts/recon/ccrs-reseed-pg-check.sql", mustPrint: "CCRS RESEED CHECK PASSED" },
  { file: "scripts/recon/ccrs-equalize-pg-check.sql", mustPrint: "CCRS EQUALIZE CHECK PASSED" },
  { file: "scripts/recon/ccrs-copy-verify-pg-check.sql", mustPrint: "CCRS COPY VERIFY CHECK PASSED" },
  { file: "scripts/recon/ccrs-transfer-told-0325-pg-check.sql", mustPrint: "CCRS 0325 CHECK PASSED" },
  { file: "scripts/recon/audit-count-integrity-0326-pg-check.sql", mustPrint: "AUDIT 0326 CHECK PASSED" },
  { file: "scripts/recon/daily-checklists-0327-pg-check.sql", mustPrint: "CHECKLISTS 0327 CHECK PASSED" },
  { file: "scripts/recon/full-count-0328-pg-check.sql", mustPrint: "FULL COUNT 0328 CHECK PASSED" },
  { file: "scripts/recon/medical-endorsement-0329-pg-check.sql", mustPrint: "MEDICAL 0329 CHECK PASSED" },
  { file: "scripts/recon/service-role-grants-0330-pg-check.sql", mustPrint: "GRANTS 0330 CHECK PASSED" },
  { file: "scripts/recon/platform-health-0331-pg-check.sql", mustPrint: "PLATFORM HEALTH 0331 CHECK PASSED" },
  { file: "scripts/recon/money-smoke-0332-pg-check.sql", mustPrint: "MONEY SMOKE 0332 CHECK PASSED" },
  { file: "scripts/recon/platform-errors-0333-pg-check.sql", mustPrint: "PLATFORM ERRORS 0333 CHECK PASSED" },
  { file: "scripts/recon/destruction-hold-0334-pg-check.sql", mustPrint: "DESTRUCTION HOLD 0334 CHECK PASSED" },
  { file: "scripts/recon/customer-search-0335-pg-check.sql", mustPrint: "CUSTOMER SEARCH 0335 CHECK PASSED" },
  { file: "scripts/recon/cultivera-loyalty-0336-pg-check.sql", mustPrint: "CULTIVERA LOYALTY 0336 CHECK PASSED" },
  { file: "scripts/recon/cultivera-benchmark-0337-pg-check.sql", mustPrint: "CULTIVERA BENCHMARK 0337 CHECK PASSED" },
  { file: "scripts/recon/cultivera-history-0338-pg-check.sql", mustPrint: "CULTIVERA HISTORY 0338 CHECK PASSED" },
  { file: "scripts/recon/label-studio-0342-pg-check.sql", mustPrint: "LABEL STUDIO 0342 CHECK PASSED" }, // D177 S6
  { file: "scripts/recon/drawer-count-integrity-0343-pg-check.sql", mustPrint: "DRAWER COUNT INTEGRITY 0343 CHECK PASSED" }, // D180 S3
  { file: "scripts/recon/menu-copy-retention-0344-pg-check.sql", mustPrint: "MENU COPY RETENTION 0344 CHECK PASSED" }, // PERF round P1/P2
  { file: "scripts/recon/db-vitals-0345-pg-check.sql", mustPrint: "DB VITALS 0345 CHECK PASSED" }, // D193 DB health B
  { file: "scripts/recon/atm-cash-drops-0346-pg-check.sql", mustPrint: "ATM CASH DROPS 0346 CHECK PASSED" }, // D198 S1 ATM cash drops
  { file: "scripts/recon/deposit-bag-atm-pull-0347-pg-check.sql", mustPrint: "DEPOSIT BAG ATM PULL 0347 CHECK PASSED" }, // D198e $20s out of the deposit bag for the ATM
  { file: "scripts/recon/time-punch-breaks-0348-pg-check.sql", mustPrint: "TIME PUNCH BREAKS 0348 CHECK PASSED" }, // D211 clock out for lunch / other break
  { file: "scripts/recon/drawer-drop-bills-0349-pg-check.sql", mustPrint: "DRAWER DROP BILLS 0349 CHECK PASSED" }, // D217 safe drop = a count of bills
  { file: "scripts/recon/vendor-merge-v2-0350-pg-check.sql", mustPrint: "VENDOR MERGE V2 0350 CHECK PASSED" }, // D220 merged cards never collect rows again
  { file: "scripts/recon/kb-crawl-campaigns-0351-pg-check.sql", mustPrint: "KB CRAWL CAMPAIGNS 0351 CHECK PASSED" }, // D220 crawl campaigns + page / image catalog
  { file: "scripts/recon/officer-coverage-0409-pg-check.sql", mustPrint: "OFFICER COVERAGE 0409 CHECK PASSED" }, // GW-101 are the officers covered
];

/** Decide whether one post-apply check passed, from its exit and its output. */
export function judgePostApplyCheck(
  check: { file: string; mustPrint: string },
  result: { exitedOk: boolean; output: string },
): string | null {
  if (!result.exitedOk) {
    const line = result.output.split("\n").find((l) => /ERROR:/i.test(l));
    return (line ?? result.output).trim() || "psql exited non-zero with no output";
  }
  if (!result.output.includes(check.mustPrint)) {
    return `exited 0 but never printed "${check.mustPrint}", so nothing was proven`;
  }
  return null;
}

function runPostApplyCheck(pgurl: string, check: { file: string; mustPrint: string }): string | null {
  let output = "";
  let exitedOk = true;
  try {
    // psql prints RAISE NOTICE on stderr; merge both streams.
    output = execFileSync(
      "sh",
      ["-c", 'psql -v ON_ERROR_STOP=1 -X -f "$1" "$2" 2>&1', "sh", path.resolve(__dirname, "../..", check.file), pgurl],
      { stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" },
    );
  } catch (err) {
    exitedOk = false;
    const e = err as { stdout?: string; stderr?: string; message?: string };
    output = `${e.stdout ?? ""}${e.stderr ?? ""}` || (e.message ?? String(err));
  }
  return judgePostApplyCheck(check, { exitedOk, output });
}

/** Run one SQL file. Returns null on success, or the first ERROR line. */
function applyFile(pgurl: string, file: string): string | null {
  try {
    execFileSync(
      "psql",
      ["-v", "ON_ERROR_STOP=1", "-q", "-X", "-f", path.join(MIGRATIONS_DIR, file), pgurl],
      { stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" },
    );
    return null;
  } catch (err) {
    const e = err as { stderr?: string; message?: string };
    const text = e.stderr ?? e.message ?? String(err);
    const line = text
      .split("\n")
      .find((l) => /ERROR:/i.test(l));
    return (line ?? text).trim();
  }
}

function main(): void {
  const pgurl = process.env.PGURL ?? "";
  const files = migrationFilesInOrder();

  if (!pgurl) {
    // Rule 48: say so loudly rather than pretending to have checked.
    console.log(
      [
        "",
        "  MIGRATION EXECUTION CHECK: SKIPPED (no PGURL set).",
        "",
        `  ${files.length} migrations were NOT executed. This is not a pass.`,
        "  To actually run them, start a postgres and set PGURL, e.g.",
        "",
        "    PGURL='postgres://postgres@/postgres?host=/tmp/pgsock&port=5433' \\",
        "      npx tsx scripts/compliance/verify-migrations-execute.ts",
        "",
      ].join("\n"),
    );
    process.exit(EXIT_OK);
  }

  console.log(`Applying ${files.length} migrations in order...`);
  const failures: Failure[] = [];

  for (const f of files) {
    const err = applyFile(pgurl, f);
    if (err) {
      failures.push({ file: f, message: err });
      break; // the first failure is the only honest one; the rest cascade
    }
  }

  if (failures.length === 0) {
    // A migration Michael re-runs by hand must survive being re-run.
    const last = files[files.length - 1];
    const again = applyFile(pgurl, last);
    if (again) {
      failures.push({ file: `${last} (SECOND run - idempotency)`, message: again });
    }
  }

  if (failures.length === 0) {
    for (const check of POST_APPLY_CHECKS) {
      const bad = runPostApplyCheck(pgurl, check);
      if (bad) {
        failures.push({ file: `${check.file} (post-apply scenario check)`, message: bad });
      } else {
        console.log(`  post-apply check passed: ${check.file}`);
      }
    }
  }

  if (failures.length > 0) {
    for (const f of failures) {
      console.error(`\n  FAILED: ${f.file}\n    ${f.message}`);
      const hint = explainRelationError(f.message);
      if (hint) console.error(`\n    WHAT THIS PROBABLY MEANS:\n    ${hint}`);
    }
    console.error("\nMIGRATION EXECUTION CHECK FAILED.\n");
    process.exit(EXIT_FAILED);
  }

  console.log(
    `\n  All ${files.length} migrations applied in order, and ` +
      `${files[files.length - 1]} re-applied cleanly (idempotent).`,
  );
  console.log("MIGRATION EXECUTION CHECK PASSED.\n");
  process.exit(EXIT_OK);
}

/**
 * Self-test hook. Importing this file must not run migrations, so main() is
 * only called when this is the entry point.
 */
if (require.main === module) {
  main();
}

/** Exported for the compliance tests, which must be able to prove this logic. */
export const __internals = { readFileSync, MIGRATIONS_DIR };
