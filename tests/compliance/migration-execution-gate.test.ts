/**
 * tests/compliance/migration-execution-gate.test.ts   (books-26)
 *
 * READING SQL IS NOT RUNNING SQL.
 *
 * Every migration in this repo has text-reading "drift alarm" tests. 0195 alone
 * has 545 lines of them, and every one was green when Michael tried to apply the
 * file by hand and got:
 *
 *     Failed to run sql query: ERROR: 42P01: relation "a" does not exist
 *
 * The file was fine. Proven the only way that claim can honestly be made: all
 * 195 migrations were applied in order to a real PostgreSQL 15.18 server, where
 * 0195 applied cleanly, applied a SECOND time cleanly, and returned an empty
 * audit -- exactly the pass he was told to expect. The corruption happened
 * between the file and the database, not in the file.
 *
 * But nothing in this repo could have established that, because nothing in this
 * repo had ever EXECUTED a migration. 545 lines of tests could prove the file
 * still said the right words and could not prove Postgres would accept them.
 * That is the gap this gate closes.
 *
 * These tests cover the parts that are pure logic -- the ordering, and the
 * translator that turns Postgres's unhelpful `relation "a" does not exist` into
 * a sentence naming the actual cause. The EXECUTION half needs a live server and
 * is run by scripts/compliance/verify-migrations-execute.ts, whose results are
 * recorded in the commit message rather than asserted here, because a test that
 * silently passes when postgres is absent would be the same lie in a new place
 * (rule 48).
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  explainRelationError,
  migrationFilesInOrder,
} from "../../scripts/compliance/verify-migrations-execute";

const MIGRATIONS_DIR = path.resolve(__dirname, "../../supabase/migrations");

// ===========================================================================
describe("the migration list is ordered the way the database will see it", () => {
  it("returns every .sql file, and nothing else", () => {
    const onDisk = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql"));
    const listed = migrationFilesInOrder(MIGRATIONS_DIR);
    expect(listed.length).toBe(onDisk.length);
    // rule 39: guard a vacuous read. An empty list would make every
    // ordering assertion below trivially true.
    expect(listed.length).toBeGreaterThan(190);
  });

  it("is sorted numerically, because 0195 must not run before 0188", () => {
    const listed = migrationFilesInOrder(MIGRATIONS_DIR);
    const numbers = listed.map((f) => Number(f.slice(0, 4)));
    const sorted = [...numbers].sort((a, b) => a - b);
    expect(numbers).toEqual(sorted);
  });

  /**
   * RULE 49, EARNED HERE. The test above passes whether or not the function
   * calls .sort(). I proved that by deleting the .sort() and watching all ten
   * tests stay green: on this filesystem Node's readdirSync happens to hand
   * back names already in order, so the sorted and unsorted implementations
   * return the same value TODAY. That is not a guarantee -- readdir order is
   * filesystem- and platform-dependent, and the day it changes, migrations
   * would be applied out of order and 0195 would run before the 0188 tables it
   * points a foreign key at.
   *
   * When right and wrong return the same value today, constrain HOW the answer
   * is produced. So this reads the source and requires the sort to be there.
   */
  it("SORTS EXPLICITLY rather than trusting the filesystem's order", () => {
    const src = readFileSync(
      path.resolve(__dirname, "../../scripts/compliance/verify-migrations-execute.ts"),
      "utf8",
    );
    // rule 39: a read that came back empty would make the assertion vacuous.
    expect(src.length).toBeGreaterThan(2_000);
    expect(src).toMatch(/\.sort\(\)/);
  });

  it("the ordering claim is not vacuous: the list really is out of order on disk", () => {
    // Guards the guard. If migrationFilesInOrder ever returned [] or a
    // one-element list, "it is sorted" would be true and meaningless.
    const listed = migrationFilesInOrder(MIGRATIONS_DIR);
    expect(listed[0]).toMatch(/^0001_/);
    // books-34 made 0199 the last file. Asserted as the CURRENT highest rather
    // than a moving target, because the point of this test is that the list
    // really is sorted numerically and really does end where the directory
    // ends - a vacuous version of it would prove nothing about the ordering.
    //
    // This assertion is SUPPOSED to fail every time a migration is added. That
    // is not friction, it is the tripwire doing its job: it forces whoever adds
    // 0199 to look at this file and confirm the ordering guarantee still holds
    // rather than letting the highest-numbered migration drift unwatched.
    //
    // IT FIRED ON 0198 AND IT WAS HONOURED, not silenced. Re-verified against
    // the directory at that point: 198 files, every one zero-padded to four
    // digits, `ls | sort -c` clean, so the string sort this module relies on is
    // still identical to a numeric sort. Only then was the number advanced.
    //
    // IT FIRED AGAIN ON 0199 (books-34, the year-to-date accumulators) AND WAS
    // HONOURED THE SAME WAY. Re-verified before touching this line: 199 files,
    // `ls [0-9]*.sql | grep -cvE '^[0-9]{4}_'` returns 0 so every name is still
    // zero-padded to four digits, and `ls [0-9]*.sql | sort -c` exits clean so
    // the on-disk order and the string sort still agree. Only then was 0198
    // changed to 0199.
    //
    // IT FIRED A THIRD TIME ON 0200 (books-35, the repair to the one-usage-per-
    // request index) AND WAS HONOURED, NOT SILENCED. Re-verified against the
    // directory before this line was touched: 200 files;
    // `ls [0-9]*.sql | grep -cvE '^[0-9]{4}_'` returns 0, so every name is
    // still zero-padded to four digits; and `ls [0-9]*.sql | sort -c` exits
    // clean, so the on-disk order and the string sort this module relies on are
    // still the same order. Only then was 0199 advanced to 0200.
    //
    // IT FIRED A FOURTH TIME ON 0201 (books-38, the served_date column that the
    // twenty-day answer deadline and the sixty-day continuing lien are both
    // measured from) AND WAS HONOURED, NOT SILENCED. Re-verified against the
    // directory before this line was touched: 201 files;
    // `ls [0-9]*.sql | grep -cvE '^[0-9]{4}_'` returns 0, so every name is
    // still zero-padded to four digits; and `ls [0-9]*.sql | sort -c` exits
    // clean, so the on-disk order and the string sort this module relies on
    // are still the same order.
    //
    // 0201 was additionally EXECUTED, not merely read: all 201 migrations were
    // applied in order to a real PostgreSQL 15.18 with exit 0, and each of the
    // four branches of its conditional NOT NULL block was driven and observed.
    // Only then was 0200 advanced to 0201.
    //
    // IT FIRED A FIFTH TIME ON 0202 (books-40c, the answer log -- the fact that
    // lets the twenty-day reminder STOP) AND WAS HONOURED, NOT SILENCED.
    // Re-verified against the directory before this line was touched:
    // 202 files; `ls [0-9]*.sql | grep -cvE '^[0-9]{4}_'` returns 0, so every
    // name is still zero-padded to four digits; and `ls [0-9]*.sql | sort -c`
    // exits clean, so the on-disk order and the string sort this module relies
    // on are still the same order.
    //
    // 0202 was likewise EXECUTED, not merely read. All 202 migrations were
    // applied in order to a real PostgreSQL 15.18 (Debian 15.18-0+deb12u1)
    // with exit 0, and 0202 was then applied a SECOND time cleanly, because
    // Michael applies these by hand and a hand can slip.
    //
    // Executing it is still not enough: a CHECK constraint that exists but has
    // never refused anything is a constraint nobody has tested (rule 50 -- dead
    // code wearing a green check). So every constraint 0202 adds was DRIVEN and
    // its refusal OBSERVED, each inside its own savepoint so that one expected
    // failure could not poison the transaction and make the later probes pass
    // vacuously:
    //   - wage_orders_answer_after_served REFUSED answer_filed_at one day
    //     before served_date, and ACCEPTED it on the served date itself;
    //   - wage_orders_answer_xor_waiver REFUSED a row that was both answered
    //     and marked exempt;
    //   - wage_orders_waiver_has_reason REFUSED a waiver with a NULL reason and
    //     again with a 3-character reason, then ACCEPTED a real one;
    //   - the outstanding-answer worklist predicate returned 1 for an
    //     unanswered order and 0 for an exempt one -- checked BOTH ways, so the
    //     filter is not vacuous in either direction (rule 39);
    //   - `explain` confirmed wage_orders_answer_outstanding_idx is genuinely
    //     chosen by the planner for that predicate, rather than merely existing.
    // Only then was 0201 advanced to 0202.
    //
    // IT FIRED A SIXTH TIME ON 0203 (books-46, the four facts a W-2 needs that
    // this database could not state) AND WAS HONOURED, NOT SILENCED.
    // Re-verified against the directory before this line was touched:
    // 203 files; `ls [0-9]*.sql | grep -cvE '^[0-9]{4}_'` returns 0, so every
    // name is still zero-padded to four digits; and `ls [0-9]*.sql | sort -c`
    // exits clean, so the on-disk order and the string sort this module relies
    // on are still the same order.
    //
    // 0203 was EXECUTED, not merely read. All 203 migrations were applied in
    // order to a real PostgreSQL 15.18 (Debian 15.18-0+deb12u1) with exit 0,
    // and 0203 was then applied a SECOND and THIRD time with zero errors,
    // because Michael applies these by hand and a hand can slip.
    //
    // EXECUTING IT IMMEDIATELY FOUND A DEFECT THAT READING IT HAD NOT. The
    // ordering guard's gl_shareholders branch contained the literal text
    // "2% shareholder-employee". RAISE treats % as a parameter placeholder, so
    // PL/pgSQL refused to COMPILE the block: "too few parameters specified for
    // RAISE". The whole precheck therefore failed before checking anything,
    // which means the ordering guard could never have fired. Fixed to %% and
    // then DRIVEN: with gl_shareholders dropped, the guard raises and the
    // message renders "2%" correctly.
    //
    // Every constraint 0203 adds was driven and its refusal OBSERVED, each
    // inside its own savepoint so one expected failure could not poison the
    // transaction and make later probes pass vacuously (rule 39):
    //   - the three legal-name CHECKs each REFUSED a whitespace-only value and
    //     ACCEPTED a real name ("Michael" / "Lyman");
    //   - employees_one_per_shareholder_idx REFUSED a second employee claiming
    //     the same gl_shareholders row, which would have put one person's
    //     shareholder-employee status on two W-2s;
    //   - the FK REFUSED a link to a non-existent owner, and ON DELETE RESTRICT
    //     REFUSED deleting an owner still referenced by an employee;
    //   - w2_void was observed defaulting to false rather than null;
    //   - premium_cents REFUSED -1; source_note REFUSED whitespace; tax_year
    //     REFUSED 1999; a valid row was ACCEPTED; a SECOND row for the same
    //     (employee, year) was REFUSED because it would double box 1; and the
    //     same employee in a DIFFERENT year was ACCEPTED.
    //
    // THE COLUMN-PRIVILEGE RERUN IN §6 WAS PROVED LOAD-BEARING RATHER THAN
    // DECORATIVE, which is the part most worth recording. 0195 revokes SELECT
    // on public.employees and grants it back column by column; column
    // privileges do not extend to columns added later. So 0203 was applied
    // twice to two freshly initialised clusters:
    //   - WITHOUT §6: `set role authenticated; select w2_last_name from
    //     public.employees` returns "permission denied for table employees",
    //     while ssn_last_four still reads fine. The new columns are
    //     unreachable to every ordinary screen.
    //   - WITH §6: the same select returns rows, and ssn_full is STILL denied.
    // That is the identical trap 0195 documents about ssn_last_four, and it was
    // checked BOTH ways rather than assumed.
    // Only then was 0202 advanced to 0203.
    //
    // IT FIRED A SEVENTH TIME ON 0204 (books-46, what was actually filed on the
    // four 941s) AND WAS HONOURED, NOT SILENCED.
    // Re-verified against the directory before this line was touched:
    // 204 files; `ls [0-9]*.sql | grep -cvE '^[0-9]{4}_'` returns 0, so every
    // name is still zero-padded to four digits; and `ls [0-9]*.sql | sort -c`
    // exits clean, so the on-disk order and the string sort this module relies
    // on are still the same order.
    //
    // WHY 0204 EXISTS AT ALL IS THE PART WORTH RECORDING, because it was found
    // by wiring, not by planning. `reconcileW3To941s` in form-w2-core.ts takes a
    // `Form941YearTotals`. Grepping the whole repository for producers of that
    // type returned exactly two hits, BOTH inside form-w2-core.test.ts. Nothing
    // in src/ had ever built one. The reconciliation engine - the single most
    // important thing on the W-2 screen, because a W-2 is an information return
    // whose real question is "does it agree with the four 941s" - was fully
    // written, fully tested, mutation tested, and UNREACHABLE from the running
    // application. Standing rule 50: dead code wearing a green check. The tests
    // passed because the tests supplied the input the application could not.
    //
    // THE OBVIOUS FIX WAS REJECTED FOR A MEASURED REASON. Summing
    // payroll_run_lines for the year would have compiled and would have
    // destroyed the check: the W-2 side already descends from
    // payroll_ytd_accumulators, which is fed from payroll_run_lines, so both
    // sides would have shared one ancestor and agreed TRIVIALLY, ALWAYS -
    // including in the quarter where a 941 was filed with a transposed figure.
    // That is rule 39 on the highest-stakes screen in the payroll module. The
    // comparison is worth something only because the two sides are INDEPENDENT,
    // so 0204 stores what Michael actually filed, transcribed from the return in
    // his hand. `grep -rn "create table.*form_941\|create table.*filed_return"`
    // over supabase/migrations returned nothing: no table anywhere recorded what
    // had left the building, and loadForm941 recomputes the quarter from the pay
    // runs every time it is opened. It is a calculator, not a filing cabinet.
    //
    // 0204 was EXECUTED, not merely read, against a real PostgreSQL 15.18
    // (Debian 15.18-0+deb12u1) cluster carrying all 203 prior migrations, and
    // then applied a SECOND time with zero errors, because Michael applies these
    // by hand and a hand can slip.
    //
    // BOTH ordering guards were DRIVEN rather than trusted - the whole lesson of
    // 0203, whose guard looked correct and could never compile. With is_owner()
    // dropped inside a transaction the guard raised and its message rendered in
    // full; likewise with set_updated_at() dropped. Both probes were rolled
    // back and the objects re-verified present afterwards.
    //
    // Every constraint was driven, and a CONTROL was driven alongside each so
    // the refusals are known to DISCRIMINATE rather than merely to fire
    // (rule 55):
    //   - a legitimate Q1 2027 row was ACCEPTED;
    //   - the (tax_year, quarter) unique constraint REFUSED a second Q1, which
    //     would have let a four-quarter total silently double one quarter;
    //   - the quarter CHECK REFUSED 5, which would have made a "four-quarter"
    //     reconciliation span five quarters of wages;
    //   - the >= 0 CHECK REFUSED -1 on line 3;
    //   - source_note REFUSED a whitespace-only string, which would otherwise
    //     pass a NOT NULL test while being just as absent;
    //   - filed_on REFUSED null, so no row can claim to describe a filing
    //     without naming when the filing happened;
    //   - line_5d_addl_medicare_tax_cents was OBSERVED defaulting to 0 rather
    //     than null.
    //
    // THE TRIGGER AND THE RLS POLICY WERE PROVED LOAD-BEARING, not merely
    // present. On insert, updated_at equalled created_at; after an update it was
    // strictly GREATER, so set_updated_at is actually firing. And the owner-only
    // policy was checked BOTH ways: as superuser the table showed 1 row, and
    // after `set role authenticated` with SELECT granted it showed 0. A policy
    // that denies everyone and a policy that denies no one both look like a
    // pass if only one direction is measured.
    // Only then was 0203 advanced to 0204.
    //
    // IT FIRED AN EIGHTH TIME ON 0205 (books-50, the four-shareholder roster
    // correction) AND WAS HONOURED, NOT SILENCED.
    // Re-verified against the directory before this line was touched:
    // 205 files; `ls [0-9]*.sql | grep -cvE '^[0-9]{4}_'` returns 0, so every
    // name is still zero-padded to four digits; and `ls [0-9]*.sql | sort -c`
    // exits clean, so the on-disk order and the string sort this module relies
    // on are still the same order.
    //
    // WHY 0205 EXISTS: 0172 seeded the greenway roster as three people -
    // 85/10/5, with one row literally named 'Mother' - and the owner states the [SUPERSEDED-ROSTER]
    // filed Schedule K-1s show FOUR: himself and his wife at 85%, his
    // grandfather at 5%, and his mother and step-father at 5% each. The count is
    // not cosmetic. IRC §6699 charges $195 per shareholder per month, so a
    // wrong count of 3 understates a full-year late-filing exposure as $7,020 [SUPERSEDED-ROSTER]
    // when it is $9,360.
    //
    // 0205 WAS EXECUTED, not merely read, by
    // scripts/accounting/verify-shareholder-roster-fix.sh against a real
    // PostgreSQL 15 cluster, and that script exits 0 with ALL CHECKS PASSED.
    // What it proves, in the order it proves it:
    //   - THE PRE-STATE IS THE BUG (rule 39d). It applies 0172 first and asserts
    //     the roster really is the wrong three rows, one of them named 'Mother',
    //     BEFORE correcting anything. Without this the whole run would be
    //     vacuous, because inserting a correct roster into an empty table would
    //     pass just as well.
    //   - THE PRE-STATE TOTALS EXACTLY 100000 milli-percent. This is the finding
    //     worth keeping: gl_assert_ownership_sums() only checks that ownership
    //     SUMS to 100%, so the wrong roster balanced perfectly and the existing
    //     trigger could never have caught it. A correct total is not a correct
    //     roster.
    //   - It applies 0205 a first, SECOND and THIRD time with zero errors,
    //     because Michael applies these by hand and a hand can slip - and
    //     because twice can hide a bug that alternates.
    //   - IT WAS ATTACKED (rule 39b). The 85/10/5 roster was re-introduced and [SUPERSEDED-ROSTER]
    //     0205 re-corrected it; then EVERY shareholder was deleted and 0205
    //     rebuilt all four from empty.
    //   - A SECOND BLIND SPOT IN THE SAME TRIGGER was found while building that
    //     attack, and is recorded rather than assumed: deleting every
    //     shareholder of an entity raises NOTHING, because `group by e.code
    //     having sum(...) <> 100000` over zero rows yields zero groups for
    //     HAVING to reject. Widening the trigger is a schema change and a
    //     separate slice (rule 4).
    //   - 0205's OWN GUARD WAS SEEN TO FIRE (rule 15). Removing the greenway
    //     entity cannot be done by renaming it - gl_entities.code carries
    //     `check (code in ('greenway','atm','landholding','personal'))`, so a
    //     rename is structurally impossible, not merely awkward - so the row was
    //     really deleted, after its dependents were enumerated from
    //     pg_constraint rather than guessed (12 gl_periods, 1
    //     gl_journal_sequences, all ON DELETE RESTRICT; the RESTRICT was itself
    //     driven and observed). 0205 then refused with a non-zero exit and its
    //     GL_ROSTER_FIX message, and WROTE NOTHING while refusing.
    //
    // THE VERIFY SCRIPT ITSELF HAD A DEFECT WORTH RECORDING, because it is the
    // same class of bug this whole module exists to catch. It called initdb
    // directly; initdb refuses to run as root; so run the documented way it died
    // on its first command - and it died inside a `... | tail` pipeline, where
    // the exit status belongs to tail and a total failure can read as a pass. It
    // now drops to the postgres account for the server-side commands, exactly as
    // the other eleven verify scripts in that directory already did, and it POLLS
    // for a server that answers a real query instead of sleeping a fixed two
    // seconds and hoping. Only then was 0204 advanced to 0205.
    //
    // ─── IT FIRED A NINTH TIME, ON 0206 (books-51) ───────────────────────────
    //
    // 0206_ownership_requires_a_roster.sql closes the SECOND blind spot recorded
    // seven paragraphs above - the one this very comment said was "a schema
    // change and a separate slice". This is that slice, so the note above is now
    // discharged rather than outstanding.
    //
    // WHAT 0206 DOES: an S-corporation entity may not be left with zero active
    // shareholders. The existing sum trigger cannot catch that, because GROUP BY
    // over zero rows yields zero groups and HAVING cannot reject a group that
    // does not exist. It matters because emptiness is not read downstream as
    // "unknown", it is read as ZERO, and IRC §6699(b)(2) MULTIPLIES by the
    // shareholder count - so an empty roster prices a real twelve-month penalty
    // at $0.00. That is the identical silent-zero failure books-21 was created
    // to remove.
    //
    // 0206 WAS EXECUTED, not merely read, by
    // scripts/accounting/verify-empty-roster-guard.sh against a real PostgreSQL
    // 15 cluster: 44 checks, 0 failures, exit 0, ALL CHECKS PASSED. What it
    // proves, in the order it proves it:
    //   - THE PRE-STATE IS THE BUG (rule 39d). BEFORE 0206, `delete from
    //     gl_shareholders` returns rc=0 and leaves count(*) = 0. Without this
    //     the guard might be defending a gap that was never open.
    //   - AFTER 0206 the same delete is refused with rc=3 and GL_ROSTER_EMPTY,
    //     and the four rows are STILL THERE, so the transaction really rolled
    //     back rather than the message merely being printed.
    //   - THE SOFT DOORWAY IS SHUT TOO: `update ... set active = false` on every
    //     row is refused. A guard that only watches DELETE has a side entrance.
    //   - TRUNCATE, honestly attributed (rule 106). Plain TRUNCATE is refused by
    //     a PRE-EXISTING foreign key from gl_journal_lines, NOT by 0206 - so the
    //     script says so instead of taking the credit, and then drives
    //     TRUNCATE ... CASCADE, which IS refused by 0206's own truncate trigger.
    //   - IT DOES NOT BREAK 0205 (the whole design question). 0205 replaces the
    //     roster by DELETE-then-INSERT, so it is legitimately empty for a moment
    //     inside one transaction. A naive statement-level emptiness check BREAKS
    //     it - measured, it failed - which is why the shipped guard is a
    //     DEFERRABLE INITIALLY DEFERRED constraint trigger that fires at commit.
    //     PostgreSQL also refuses to make a constraint trigger FOR EACH
    //     STATEMENT, so FOR EACH ROW is forced, not chosen (rule 107).
    //   - APPLIED THREE TIMES, still exactly one guard trigger, roster untouched.
    //   - THE THREE NON-S-CORP ENTITIES ARE UNAFFECTED. atm, landholding and
    //     personal hold zero shareholders CORRECTLY - a Schedule C business has
    //     an owner, not a roster - so the guard keys on tax_form = '1120S'. A
    //     false alarm teaches the owner to ignore the alarm.
    //   - IT REFUSES TO INSTALL over data it would immediately contradict, and
    //     an inactive-only roster does NOT satisfy it (emptiness in disguise).
    //
    // 0206 HAD A REAL BUG, AND THE VERIFY SCRIPT FOUND IT, NOT REVIEW. The first
    // draft created the triggers and validated afterwards. Every statement in a
    // migration auto-commits, so a FAILED validation still left both triggers
    // installed: the migration said "no" and had done it anyway. These
    // migrations are applied BY HAND by the owner, so the only reader of that
    // contradiction is the person least able to spot it. 0206 now validates
    // first and wraps the file in one begin/commit, and the script asserts the
    // post-state of the failure path - zero guard triggers after a refused
    // install. That is standing rule 105, and rule 39a's point that a pre-state
    // is evidence, extended to the path you hope never runs.
    // ─── IT FIRED A TENTH TIME, ON 0207 (books-64) ────────────────────────
    //
    // 0207_employee_esd_upload_fields.sql adds the three columns an ESD upload
    // needs and this database could not state: date_of_birth, wa_cares_exempt
    // and soc_code. It exists because the store was written first and its
    // column list was then CHECKED against the migrations rather than assumed:
    // `grep -rln` over supabase/migrations for all three names returned nothing.
    //
    // WHY IT HAD TO BE EXECUTED AND NOT MERELY READ: 0207 carries a CHECK with
    // a regular expression, and PostgreSQL's `~` is POSIX, not JavaScript. `~`
    // is UNANCHORED by default, so a pattern missing its ^ and $ would MATCH
    // the first six digits of a seven-digit string and accept it - sending ESD
    // a truncated occupation code that looks plausible. That is unreadable from
    // the page; it is only knowable by running it.
    //
    // 0207 WAS EXECUTED by scripts/payroll/verify-esd-upload-fields.sh against
    // a real PostgreSQL 15 cluster: 21 checks, 0 failures, ALL CHECKS PASSED.
    //   - THE PRE-STATE IS THE GAP (rule 39d). Before 0207 the store's own
    //     nine-column select fails with 42703, naming date_of_birth.
    //   - AFTER 0207 that select succeeds - and the script reads the column list
    //     OUT OF EMPLOYEE_COLUMNS in esd-upload-store.ts rather than restating
    //     it, so the migration and the store cannot drift apart silently.
    //   - THE ANCHORS HOLD: '4120310' is REFUSED. This is the check the
    //     unanchored-regex mistake fails, and the reason the script exists.
    //     '41-2031' (as printed on Greenway's filed 5208B) and bare '412031'
    //     are both accepted, so the refusals discriminate (rule 55).
    //   - BLANK HAS EXACTLY ONE REPRESENTATION: NULL is accepted and '' is
    //     refused, so `(e.soc_code ?? "").trim()` in the store cannot be
    //     reading two different spellings of "no SOC code".
    //   - date_of_birth accepts NULL, which is what lets buildEsdUpload refuse
    //     BY NAME instead of inventing a birth date WA Cares eligibility turns
    //     on; and it refuses '13/45/1999' because it is a real date type.
    //   - wa_cares_exempt reads back FALSE on a row that never mentions it and
    //     REFUSES an explicit NULL, so "unknown" cannot masquerade as "no".
    //   - IDEMPOTENT over three applications: 3 columns, and exactly ONE CHECK.
    //
    // The script found a bug in ITSELF before it found anything about 0207: the
    // first draft built its labels by interpolating the value into a second
    // quoted string, nesting apostrophes, and eight inserts died of syntax
    // errors. Six of those were in the REFUSE set, where a syntax error is a
    // non-zero exit status and would have been banked as "the CHECK refused it"
    // by a laxer assertion. It reported FAIL instead, because the refuse branch
    // requires the words "violates check constraint" and classifies "syntax
    // error" as a harness bug - standing rule 48: a check that cannot classify
    // must FAIL, not skip, and not accept the right answer for the wrong reason.
    // ─── IT FIRED AN ELEVENTH TIME, ON 0208 (books-68) ──────────────────────
    //
    // 0208_employee_home_address.sql adds home_street, home_city, home_state
    // and home_zip. It exists for the same reason 0207 did, and was found the
    // same way: the DSHS 18-463 new-hire report prints an employee's address,
    // RCW 26.23.040(3)(a) requires "The employee's name, address, social
    // security number, and date of birth", and a grep of every migration for
    // address|street|city|zip|postal returned hits only on vendors, billing,
    // shipping and locations. `public.employees` had no address column at all,
    // so the report could not have been produced complete. Checked, not assumed.
    //
    // Nullable with no defaults, following 0207 exactly, so that "not captured"
    // stays distinguishable from a value and the builder can refuse BY NAME
    // rather than printing a blank line onto a legal report. Deliberately NOT
    // defaulted to 'WA': an employee's home state is a fact about a person, not
    // about the employer, and a default would state it on everyone's behalf.
    //
    // ─── IT FIRED A TWELFTH TIME, ON 0209 (books-80) ──────────────────────
    //
    // 0209_factory_reset.sql adds gl_factory_reset_preview(),
    // gl_factory_reset(confirm_phrase, acknowledge_wac_314_55_087) and
    // gl_audit_factory_reset() — the clean-slate button for the November 1st
    // go-live (D-62). This assertion fired exactly as designed the moment the
    // file landed, which is the whole point of it: it is the one place in the
    // suite that CANNOT be satisfied by a passing build alone, so a new
    // migration is forced to announce itself to a human rather than slipping in
    // behind a green check. An anchor that auto-followed the highest file on
    // disk would assert nothing at all (rule 13c: a test that cannot fail is
    // worse than no test).
    //
    // HONOURED THE SAME WAY AS 0198, 0199, 0207 AND 0208, re-verified by running
    // the commands before this line was touched, not by trusting the previous
    // slice's note: `ls [0-9]*.sql | wc -l` returns 209; `ls [0-9]*.sql |
    // grep -cvE '^[0-9]{4}_'` returns 0, so every name is still zero-padded to
    // four digits; `ls [0-9]*.sql | sort -c` exits clean, so the on-disk order
    // and the string sort still agree. Only then was 0208 changed to 0209.
    //
    // ─── IT FIRED A THIRTEENTH TIME, ON 0210 (books-87) ────────────────────
    //
    // 0210_separate_logins_from_employees.sql exists because migration 0037
    // contained a one-time seed that copied every active back-office login into
    // `public.employees`. That is measured, not inferred: 0037 lines 125-132
    // read `insert into public.employees (full_name, staff_id, job_role) select
    // ... from public.staff_profiles sp where sp.active = true`. Nothing else in
    // the app couples the two - `createEmployeeAction` never sets staff_id,
    // `inviteUser` writes staff_profiles only, and a grep for triggers on either
    // table returns none. The seed was the whole of it (D-69).
    //
    // 0210 records the retired policy in a one-row table so a fresh database
    // cannot repeat it, quarantines the seeded rows, and states the payroll
    // roster once as the view `employees_on_payroll`.
    //
    // HONOURED THE SAME WAY AS 0198, 0199, 0207, 0208 AND 0209, re-verified by
    // running the commands before this line was touched rather than trusting the
    // previous slice's note: `ls [0-9]*.sql | wc -l` returns 210; `ls [0-9]*.sql
    // | grep -cvE '^[0-9]{4}_'` returns 0, so every name is still zero-padded to
    // four digits; `ls [0-9]*.sql | sort -c` exits clean, so the on-disk order
    // and the string sort still agree. Only then was 0209 changed to 0210.
    //
    // ─── IT FIRED A FOURTEENTH TIME, ON 0211 (books-89) ──────────────────
    //
    // 0211_owner_operator_self_approval.sql exists because Michael asked for it
    // in these words: "I will need you to turn off the over 5k approval feature.
    // I am the one and only owner operator that will have access to the books."
    // Migration 0174 gave one switch to two different things — a WARNING at
    // threshold_cents, which he likes, and a BLOCK on self-approval at the same
    // figure, which he cannot satisfy because segregation of duties needs a
    // second person and there is exactly one. 0211 sets allow_self_approval and
    // leaves threshold_cents alone, so the flag survives the block being lifted.
    //
    // RE-VERIFIED, not inherited: `ls [0-9]*.sql | wc -l` returns 211;
    // `ls [0-9]*.sql | grep -cvE '^[0-9]{4}_'` returns 0; `ls [0-9]*.sql |
    // sort -c` exits clean. Only then was 0210 changed to 0211.
    //
    // ─── IT FIRED A FIFTEENTH TIME, ON 0212 (books-98) ──────────────────────
    //
    // 0212_deposit_bags.sql exists because Michael described his real cash
    // workflow in these words: "The end of the day, the safe money goes into
    // the deposit bag with an id." Before it, a bank credit was matched to the
    // cash it came from by FIFO on DATE alone, which is a convention rather
    // than evidence: two bags sealed on one day, or a bag held over a weekend,
    // cannot be told apart by their date. The bag number can tell them apart,
    // because it is written on the bag AND on the bank's deposit slip.
    //
    // 0213_plaid_account_owner_and_books.sql exists because nothing on a Plaid
    // account said whose it was (D-80), so the entity of a posted expense came
    // from the merchant rule alone and a personal charge landed in a 280E
    // business. Michael: "I want to make sure we are very deliberate and clear
    // about what accounts are for business and which ones are my wife and my
    // personal accounts."
    //
    // ─── IT FIRED A SIXTEENTH TIME, ON 0214 (SLICE 2) ─────────────────────
    //
    // 0214_inventory_lot_received_date.sql exists because Michael said, of the
    // lots the Cultivera export left undated: "For lots that don't have a
    // receive date, I want them flagged for me to add one... this is a
    // compliance issue and we can't be breaking the rules."
    //
    // Before it, `inventory_lots` had no received-date column at all, so CCRS
    // Inventory.CreatedDate was sourced from `created_at` — the instant of the
    // import. For the lots whose POS export had a blank received date, that
    // would have told the LCB the lot was created on migration day. 0214 adds
    // `received_on` (plus provenance, actor and timestamp) as a SEPARATE,
    // nullable column: NULL means "not known", it is never backfilled from
    // `created_at`, and it is surfaced to the owner as a worklist instead —
    // the same discipline migration 0191 set for `last_counted_at`.
    //
    // ─── IT FIRED A SEVENTEENTH TIME, ON 0215 (SLICE 8) ───────────────────
    //
    // 0215_inventory_lot_bulk_fill_provenance.sql exists because Michael said,
    // of the fields the Cultivera export never carried: "Cultivera's data is
    // garbage, and we will need a way to add those fields if they don't exist
    // in the Cultivera data... allow me to enter that data the one time and
    // then it respects the locked fields rules that protect my license from
    // compliance issues."
    //
    // It does NOT unlock anything. `lot-edit-core.ts:33-45` still locks
    // expires_on, unit_cost_minor_units and pos_product_key against
    // hand-editing, because those values come from COAs, invoices and
    // manifests. What 0215 adds is the PROVENANCE trio per field
    // (`*_source` / `*_set_by` / `*_set_at`, the exact shape 0214 established),
    // so that a value the import never delivered can be supplied once, from the
    // paperwork, and thereafter carry evidence of who supplied it and when.
    //
    // The authority for treating those blanks as fillable is the importer's own
    // note (src/lib/pos/import-lot-core.ts:291-302), which stamped every
    // migrated lot with "Expiration date not provided by POS export — set
    // during enrichment." The import recorded the gap and deferred it; this is
    // that deferred step. Same doctrine as 0214: a value the export failed to
    // carry is a fact from the paperwork, not a derived number.
    //
    // ─── IT FIRED AN EIGHTEENTH TIME, ON 0216 (SLICE 16) ─────────────────
    //
    // 0216_low_thc_liquid_limit.sql exists because Washington gives low-THC
    // beverages their own transaction limit, and the system had no way to
    // express it. WAC 314-55-095(1)(d)(i)(E) caps liquid infused product at 72
    // ounces "unless the product is packaged in individual units containing no
    // more than four milligrams of active delta-9 THC per unit", in which case
    // (F) applies instead: "Two hundred mg of active delta-9 THC".
    //
    // The migration adds the two owner-tunable maxima beside the four that
    // already existed, and the per-product classification the engine routes on.
    // It does NOT derive that classification from the 0138 serving facts,
    // because it cannot: the owner's own rule is that "one can is one unit, and
    // a 4 pack of cans is 4 units", while "a single product that has 16 mg in
    // total, even if it says the dose is 4, 4 mg servings does not qualify."
    // Identical serving arithmetic, opposite legal answers — so the trigger is
    // an explicit fact captured at intake from the label and invoice, and an
    // unclassified liquid stays in the stricter 72 oz bucket.
    //
    // RE-VERIFIED, not inherited. Re-ran from scratch rather than trusting the
    // previous line: `ls [0-9]*.sql | wc -l` returns 216; `ls [0-9]*.sql |
    // grep -cvE '^[0-9]{4}_'` returns 0; `ls [0-9]*.sql | sort -c` exits clean.
    // Added to the ritual this time: `ls [0-9]*.sql | cut -c1-4 | sort |
    // uniq -d | wc -l` returns 0, proving no two migrations claim the same
    // number — the failure a parallel branch actually produces, which none of
    // the three older checks would have caught.
    //
    // SLICE 17 re-ran the ENTIRE ritual above from scratch rather than
    // inheriting the previous line's numbers, exactly as that paragraph
    // demands. Fresh results: `ls [0-9]*.sql | wc -l` returns 217 (was 216,
    // +1 for 0217_otherwise_taken_limit.sql); the malformed-name count is 0;
    // `sort -c` exits clean; and the duplicate-number check returns 0.
    //
    // 0217 adds the ten-unit "otherwise taken into the body" limit
    // (WAC 314-55-095(1)(d)(i)(D)) and ALSO repairs a defect from 0216: that
    // migration added low_thc_liquid/unit_thc_mg to menu_items and
    // inventory_lots but never to order_lines, even though orders-store.ts
    // writes them there and order-pricing.ts reads them back at the pickup
    // gate. The missing-column ladder swallowed the error, so the snapshot was
    // silently dropped on every order.
    //
    // ─── IT FIRED A TWENTIETH TIME, ON 0218 (SLICE 18-0) ────────────────
    //
    // SLICE 18-0 re-ran the ENTIRE ritual from scratch rather than inheriting
    // the line above, exactly as that paragraph demands. Fresh results, from
    // supabase/migrations: `ls [0-9]*.sql | wc -l` returns 219 (was 218, +1 for
    // 0219_classification_provenance_doctrine.sql); `ls [0-9]*.sql | grep -cvE
    // '^[0-9]{4}_'` returns 0; `ls [0-9]*.sql | sort -c` exits clean; and
    // `ls [0-9]*.sql | cut -c1-4 | sort | uniq -d | wc -l` returns 0.
    //
    // The same NEW fact re-confirmed in 18E, worth keeping because it briefly
    // looked like a discrepancy: `ls supabase/migrations | wc -l` returns 220,
    // one more than the migration count. The extra entry is a pre-existing
    // `editor-safe` DIRECTORY, not a migration.
    // That is why every command in this ritual globs `[0-9]*.sql` rather than
    // listing the directory — a raw count would drift the moment anyone adds a
    // subfolder, and a drifting number in a compliance ritual is worse than no
    // number, because it gets explained away instead of investigated.
    //
    // 0219 exists because the lot-side copies of the four classification
    // columns were commented 'See menu_items.low_thc_liquid', which reads as
    // "these two columns mean the same thing". They do not: menu_items is what
    // the register enforces from, and inventory_lots is provenance that nothing
    // reads to decide a limit. A reader who trusted that comment could write
    // the lot column, see it succeed, and change nothing at the point of sale.
    // 0219 rewrites those four comments (and states the enforcement role on the
    // menu side) so the doctrine travels WITH the database. It changes no data
    // and no structure - it is comments only, asserted in
    // tests/compliance/classification-provenance.test.ts.
    //
    // 0218 exists because SLICES 16 and 17 were both unreachable for anything
    // received after the Cultivera cutover. Their rules were correct and their
    // unit tests were green, but the only place a human could set
    // low_thc_liquid or otherwise_taken was the menu-import facts screen — a
    // screen received goods never pass through. Every product arriving on a
    // manifest therefore entered the system unclassified forever. 0218 adds the
    // five choice/provenance columns to catalog_product_drafts so the receiving
    // door can ask the question at Product Onboarding, and so the answer
    // records WHO decided: a person, or a machine default.
    // SLICE 23 re-ran the ritual rather than bumping the number. Fresh results,
    // from supabase/migrations: `ls [0-9]*.sql | wc -l` returns 221 (was 220,
    // +1 for 0221_order_name_rotation.sql); `ls [0-9]*.sql |
    // grep -cvE '^[0-9]{4}_'` returns 0; `ls [0-9]*.sql | sort -c` exits clean;
    // and `ls [0-9]*.sql | cut -c1-4 | sort | uniq -d | wc -l` returns 0. The
    // raw directory listing is 222, one more than the migration count, and the
    // extra entry is still the pre-existing `editor-safe` DIRECTORY - which is
    // exactly why every command here globs `[0-9]*.sql`.
    //
    // 0221 exists because the fun receipt name had no way to ROTATE. 0147 gave
    // the store a pool and a nullable, non-unique orders.display_name, but the
    // picker read the least-recently-used row and then wrote it back - a
    // read-then-write that two concurrent sales can interleave, handing the
    // same name to both. It also stamped a wall-clock time, which cannot answer
    // the question the owner actually asked: "no two of the same overlays ...
    // within a certain number of uses between each other". Uses are countable;
    // clock time is not. 0221 adds a monotonic last_assigned_seq plus a global
    // order_name_assignment_seq, and moves the pick into assign_order_name(),
    // an atomic function serialised by a transaction-scoped
    // pg_advisory_xact_lock that returns the chosen name AND its gap.
    //
    // PROVEN to execute by applying all 221 migrations IN ORDER to a real
    // PostgreSQL 15 (initdb + pg_ctl in this sandbox, after stubbing only the
    // Supabase-managed prerequisites vanilla Postgres lacks: the auth and
    // storage schemas, auth.uid()/auth.role(), and the authenticated/anon/
    // service_role roles). 221 files applied, ZERO failures; 0221 re-applied a
    // second time for idempotency and produced only "already exists, skipping"
    // notices. Behaviour was then exercised against that live database rather
    // than assumed: 12 draws from a 5-name pool returned a perfect round robin
    // (Alpha Bravo Charlie Delta Echo Alpha ...), i.e. the maximum spacing the
    // arithmetic permits; the reported gap was 5 on a 5-name pool; 4 CONCURRENT
    // psql clients drawing 25 names each (100 draws) landed exactly 20/20/20/
    // 20/20 across the five names, which is what the advisory lock is for; a
    // fully disabled pool returned ZERO rows, which the store reads as "no
    // name" and the receipt prints the real number - the owner's stated offline
    // fallback; and a pool narrowed to ONE enabled name kept returning that
    // name rather than wedging.
    //
    // 0220 exists because 0218 documented a THREE-value vocabulary on
    // catalog_product_drafts.chosen_classification_provenance, and SLICE 18F
    // added a fourth: 'remembered', for an operator confirming a value
    // pre-filled from their own earlier decision about the same product. The
    // column is jsonb with no check constraint, so the new value was accepted
    // immediately and nothing broke - which is precisely the danger. The
    // comment silently became a list a reader would trust as exhaustive, and
    // 'remembered' would look like corruption to anyone auditing the table
    // against it. Nothing executable depended on the stale comment, and that is
    // why it needed fixing on purpose rather than "next time we touch this
    // file": a wrong comment fails silently and only ever misleads a human.
    // 0220 changes no data and no structure - one column comment, asserted in
    // tests/compliance/classification-memory.test.ts, and PROVEN to execute by
    // applying all 220 migrations in order to a real PostgreSQL 15 and
    // re-applying 0220 a second time for idempotency.
    //
    // 0222 (SLICE 27) adds the online order announcer: five tables, a private
    // storage bucket for uploaded audio, staff-read RLS on all five, and two
    // functions -- announcer_claim_work, which hands a Raspberry Pi its jobs
    // using FOR UPDATE SKIP LOCKED under a short lease, and
    // announcer_expire_stale. It also edits 0209 in place to empty the two
    // announcer tables that record events, the same way 0212's deposit_bags
    // is emptied by 0209 despite being created three migrations later.
    // PROVEN to execute by applying all 222 migrations in order to a real
    // PostgreSQL, then re-applying 0222 a second time for idempotency, then
    // exercising announcer_claim_work against the live database rather than
    // assuming it: two concurrent claimers over one device's queue split the
    // rows with zero overlap, a live lease was not re-handed out, a lapsed
    // lease WAS re-handed out, and a row past its TTL was never handed out at
    // all.
    //
    // 0223 (SLICE L4) adds ONE nullable column, order_lines.unit_volume_ml
    // (numeric(12,3)), plus its comment. No data, no structure, no backfill.
    //
    // It exists because an order is judged TWICE and the two evaluations were
    // about to disagree. Placement re-prices against the live menu; the pickup
    // completion gate does not re-price, it re-reads order_lines. That is why
    // the weight (0122), the category (0096) and both classifications (0217)
    // are already snapshotted there. Volume was not, and a 1.5 L bottle has no
    // parseable weight at all -- so it would meter as 1500 ml online and on a
    // 28 g category default at the counter.
    //
    // PROVEN to execute by applying all 223 migrations in order to a real
    // PostgreSQL 15, then re-applying 0223 a second time for idempotency
    // (223 applied / 0 failed; the re-apply emits the expected
    // "column already exists, skipping" notice and succeeds), then INSPECTING
    // the result rather than assuming the DDL did what it reads like:
    // information_schema reports numeric(12,3) nullable, and a live insert
    // round-trips 1500.000, 750.000 and 354.882 -- the last one confirming the
    // scale actually holds a fluid-ounce conversion without rounding it away
    // -- while a null stays null rather than being coerced to 0, which is the
    // distinction the whole fallback depends on.
    // Harness: scripts/compliance/prove-0223-executes.sh
    //
    // 0224 (SLICE L5) adds ONE nullable column,
    // catalog_product_drafts.chosen_net_volume_ml (numeric(12,3)), plus its
    // comment. No data, no structure, no backfill.
    //
    // It exists because L5 makes receiving REFUSE to onboard a liquid whose
    // package volume nothing can establish, and the receiver answers that
    // refusal on a DRAFT -- which had nowhere to put the answer. Verified by
    // grepping every migration before writing it: inventory_lots and
    // menu_items carry net_volume_ml (0138), catalog_product_drafts did not.
    // Nullable with no backfill is deliberate: a draft already in flight must
    // not be retro-blocked by a column that appeared underneath it.
    //
    // PROVEN to execute by applying all 224 migrations in order to a real
    // PostgreSQL 15, then re-applying 0224 a second time for idempotency
    // (224 applied / 0 failed; the re-apply emits the expected
    // "column already exists, skipping" notice and succeeds), then INSPECTING
    // the result rather than assuming the DDL did what it reads like:
    // information_schema reports numeric(12,3), is_nullable YES, and NO column
    // default; a live insert round-trips 1500.000, 750.000 and 354.882 -- the
    // last one being 12 fl oz converted, confirming the scale holds a
    // fluid-ounce conversion instead of rounding a statutory limit away --
    // while an unmeasured row stays NULL rather than being coerced to 0
    // (1 unmeasured, 0 zero-rows over 4 rows). A draft inserted the pre-0224
    // way, naming no volume at all, also lands NULL, which is the proof that
    // nothing was backfilled. A 0 here would read downstream as "measured,
    // holds nothing" and would silently switch the 72 fl oz cap off, so that
    // distinction is the one the whole slice rests on.
    // Harness: scripts/compliance/prove-0224-executes.sh
    //
    // 0225 (SLICE L5) adds the RECEIVING side of the Leafly Order API: two
    // credential columns on integration_credentials (leafly_hmac_key,
    // leafly_order_integration_key), public.leafly_webhook_events -- the
    // append-only delivery log -- and public.leafly_orders, our own copy of
    // each Leafly order. It also edits 0209 in place to empty both new tables,
    // the same way 0222 edited it for the announcer tables and 0212 for
    // deposit_bags: 0209 is `create or replace` and that is the established
    // pattern in this repo, not an improvisation.
    //
    // It exists because six webhooks now arrive from outside, and the Order API
    // spec permits exactly ONE response code -- 200 -- for every one of them.
    // That single fact drives the whole schema. We cannot tell Leafly "that was
    // malformed" or "I could not store that", so anything we cannot answer
    // properly has to be answered 200 and recorded for a human. Hence an
    // append-only log rather than a status field we overwrite.
    //
    // PROVEN to execute by applying all 225 migrations in order to a real
    // PostgreSQL 15.19, then re-applying 0225 a second time for idempotency
    // (225 applied / 0 failed; the re-apply emits the expected "already
    // exists, skipping" notices for both columns, both tables and all six
    // indexes, and succeeds), then INSPECTING the result rather than assuming
    // the DDL did what it reads like. Ten things were measured, each of which
    // fails SILENTLY if wrong:
    //
    //   * The UNIQUE index on body_sha256 really refuses a second insert of the
    //     same hash, and the SQLSTATE it raises is 23505 -- read back from psql
    //     under \set VERBOSITY verbose, because the route branches on the
    //     STRING '23505' to turn a Leafly retry into a no-op. If the database
    //     ever raised a different code, that branch would never run and a
    //     retried delivery would be processed twice, duplicating a customer's
    //     order. The code the app looks for is therefore proven to be the code
    //     the database emits, not assumed to be.
    //
    //   * event_type and order_id are NULLABLE (information_schema: YES). The
    //     activation and deactivation webhooks carry no orderId at all; a NOT
    //     NULL here would make a genuine, correctly signed delivery impossible
    //     to store -- and impossible to report, since only 200 is permitted. A
    //     live insert naming neither column succeeds and both read back null.
    //
    //   * signature_verified is `boolean not null default false`. Measured over
    //     the inserted rows: 2 defaulted false, 0 defaulted true. A default of
    //     true would mean a row written before verification finishes reads as
    //     authenticated, which is the worst possible direction for this field
    //     to fail in.
    //
    //   * The two new credential columns are `text not null default ''`, which
    //     MATCHES the sibling leafly_menu_integration_key (0053) rather than
    //     inventing a nullable variant for one member of a set of three. A
    //     draft of the harness asserted "nullable, no default" on the reasoning
    //     that NULL must stay distinguishable from ''; the reasoning was sound
    //     but the premise was wrong, and it was corrected after measuring
    //     rather than by changing the migration to match the guess.
    //
    //     That shape is only safe because the refusal lives in the CODE, so the
    //     two are proven together in one run: verifyLeaflySignature with
    //     hmacKey: "" returns { ok: false, reason: "missing_key" } -- it
    //     DECLINES to verify -- while the same body signed with a real key
    //     still returns ok: true. The control case matters, because a core that
    //     refused everything would also satisfy the first half.
    //
    //   * The factory-reset door (0209) can actually empty both tables: seeded
    //     4 events and 2 orders, called gl_factory_reset for real, and got both
    //     the function's own reported counts (4 and 2) and the tables' actual
    //     counts (0 and 0). Both are checked, because a DELETE aimed at the
    //     wrong table could still report a plausible number.
    //
    //   * The reset does NOT clear integration_credentials. Seeded Leafly keys
    //     survive a reset verbatim, which is the point: a rehearsal reset
    //     discards test ORDERS, and silently de-authenticating the integration
    //     would look like Leafly had revoked us.
    //
    //   * The owner guard on the reset is real, checked as five separate
    //     refusals rather than one: no session identity, an ACTIVE manager, an
    //     INACTIVE owner (is_owner() requires role = 'owner' AND active, and
    //     those are two conditions, so one test could not say which held), the
    //     right identity with the phrase in lowercase, and -- as the owner with
    //     the correct phrase -- the WAC 314-55-087(1) five-year retention guard
    //     firing on a single completed sale. All five refused. This was added
    //     because the harness's first run hit RESET_NOT_OWNER and the tempting
    //     response was to work around it; the correct response was to recognise
    //     0209's guard doing its job and assert it, establishing a real owner
    //     identity via auth.uid() rather than redefining is_owner() -- which
    //     would have "proved" the DELETEs against a function that no longer
    //     resembled production.
    //
    // THE HARNESS WAS ITSELF TESTED, by three sabotages of a throwaway copy,
    // each restored and diffed byte-identical afterwards:
    //   1. `delete from leafly_webhook_events where true` -> `where false`:
    //      section 8 reported MISMATCH (before 4 events, after 4 events).
    //   2. is_owner() body replaced with `select true`: exactly the 3 identity
    //      refusals broke and the phrase and retention gates correctly still
    //      held, which is the discriminating result -- a harness that reported
    //      all 5 broken would have been measuring one thing, not five.
    //   3. the empty-key refusal disabled in hmac-core: section 10 failed, and
    //      informatively -- an empty key then returned reason "mismatch",
    //      meaning it had actually computed an HMAC keyed on "". That is
    //      precisely the behaviour the `default ''` column relies on never
    //      happening.
    // Two harness DEFECTS were found and fixed this way, both of which had
    // produced false alarms that looked like schema faults: a `psql | grep ||`
    // idiom that cannot work under `set -o pipefail` (psql exits non-zero when
    // the query raises, which here is the SUCCESS case, so the failure banner
    // fired alongside the pass), and a SQLSTATE grep for the literal word
    // "SQLSTATE", which psql never prints -- it renders `ERROR:  23505:`.
    // Harness: scripts/compliance/prove-0225-executes.sh
    //
    // 0226 (SLICE L6) adds the SENDING side of the same API, plus the column
    // whose absence was a latent bug. Two jobs:
    //   1. public.leafly_outbound_attempts -- an append-only log of every call
    //      we make TO Leafly (acknowledge / status / cart), including the ones
    //      we REFUSED to make. A refusal is stored with response_status NULL,
    //      which is why that column is nullable: "we decided not to send this"
    //      and "we sent it and got nothing back" are different facts, and a
    //      NOT NULL would have forced them to share a representation.
    //   2. public.orders.origin -- text NOT NULL DEFAULT 'greenway', with a
    //      CHECK over exactly ORDER_ORIGINS from src/lib/orders/order-origin-core.ts.
    //
    // WHY (2) MATTERS MORE THAN IT LOOKS. public.orders was created in 0007 to
    // hold website orders and has never had an origin column -- measured
    // across all 225 preceding migrations, not assumed. So "this is a Greenway
    // order" was never RECORDED anywhere; it was implied by the row existing.
    // That implication was true for 225 migrations and stops being true the
    // moment Leafly orders share the table. Without the column, the checkout
    // confirmation email would fire for Leafly shoppers, breaching Leafly's
    // requirement to be "the sole originator of automated consumer facing
    // communications" -- invisibly, because the complaint goes to Leafly, not
    // to us. The DEFAULT is what makes the 225 migrations of existing history
    // correct rather than null: every order already in the table genuinely was
    // a Greenway order, so 'greenway' is a measurement, not a guess.
    //
    // The CHECK is added in a separate idempotent `do $$` block rather than
    // inline on the column, because `add column if not exists` silently skips
    // its inline constraints on a second run -- so an inline CHECK would exist
    // on a fresh database and be absent on an upgraded one. That asymmetry is
    // exactly the kind that passes every test and then fails in production.
    //
    // PROVEN to execute by applying all 226 migrations in order to a real
    // PostgreSQL 15.19 (applied 226 / failed 0), re-applying 0226 for
    // idempotency (5 "already exists, skipping" notices), and then measuring,
    // among other things:
    //   * a legacy-style insert naming no origin lands 'greenway';
    //   * 'Leafly', 'doordash' and '' are each rejected with SQLSTATE 23514,
    //     and the row's prior value survives the rejected UPDATE;
    //   * the operation CHECK rejects 'cancel' with 23514 while 0225's inbound
    //     event_type ACCEPTS an invented 'order_teleport' -- the asymmetry
    //     proven in BOTH directions, because 0225 must store anything Leafly
    //     sends (it owes them a 200) and 0226 must not send anything Leafly
    //     never defined;
    //   * created_by's FK is confdeltype 'n', and the attempt row survives
    //     deletion of the staff member with created_by set to NULL -- an audit
    //     log that vanishes when someone leaves is not an audit log;
    //   * the partial trouble index's predicate read back from pg_indexes;
    //   * RLS enabled with 0 policies and 0 anon/authenticated grants;
    //   * 0209's factory reset empties the log (12 -> 0, reported as
    //     "leafly_outbound_attempts": 12) while integration_credentials and
    //     the origin column survive -- and, before that, that the WAC
    //     314-55-087(1) retention guard and the confirmation-phrase guard both
    //     still fire, so the reset assertions are not vacuous.
    //
    // FIVE HARNESS DEFECTS were found and fixed while writing that proof, all
    // mine, and the first is the one worth remembering: section 3 inserted into
    // orders with GUESSED columns and silenced both attempts with 2>/dev/null,
    // so both inserts failed and the section then reported "rows with
    // null/empty origin (must be 0): 0" -- which READS AS A PASS while
    // counting zero rows. It now measures 0007's real shape and asserts the
    // seed count first. The others: passing `\set VERBOSITY verbose` as a
    // separate -c captured the word "SET" instead of the error (fixed with a
    // heredoc feeding both statements over one STDIN session); staff_profiles
    // was seeded with guessed columns when 0127's trigger already creates the
    // row readonly/inactive, so `on conflict do nothing` did nothing and
    // is_owner() returned f, presenting as "the reset is broken"; the reset
    // confirmation phrase was invented rather than read ('ERASE ALL TEST DATA'
    // with a second acknowledge_wac_314_55_087 argument); and a
    // `grep -qiE "ERROR|RESET_"` banner matched `reset_at` inside the SUCCESS
    // json and printed "*** reset raised ***" over a perfect run -- false
    // alarms train readers to skim the real ones, so it is now anchored and
    // case-sensitive.
    // Harness: scripts/compliance/prove-0226-executes.sh
    //
    // 0227 (SLICE L7) adds public.leafly_sync_runs -- the log of every menu
    // sync ATTEMPT, from both the schedule and the manual button, including
    // the attempts the pure core refused to make.
    //
    // WHY A TABLE AND NOT AN ADVISORY LOCK. The owner asked for "both
    // automation and a manual push button". Either one alone is easy; the hard
    // part is making them coexist, because a Leafly menu POST is a FULL sync
    // that DELETES anything its payload omits. Two of those racing is not a
    // slow page -- it is a menu that loses items depending on which request
    // Leafly finishes reading last. The obvious fix is pg_try_advisory_lock,
    // and it does not work here: Supabase's pooled HTTP interface gives no
    // session affinity, so a session-scoped lock would be taken and released
    // on whichever pooled connection happened to answer, i.e. it would not be
    // a lock at all. So the lock is a real row with `finished_at is null`, and
    // that NULL is load-bearing rather than missing data.
    //
    // WHY THE NULLABLE COLUMNS ARE THE POINT. `disposition` is nullable
    // because NULL means in flight. `method` and `http_status` are nullable
    // because a REFUSED run has neither -- and refusals are the overwhelming
    // majority of ticks. Without a storable refusal, "the cron fired and
    // correctly decided not to push" and "the cron never fired at all" are
    // indistinguishable, and those two need opposite fixes. A NOT NULL on any
    // of the three would have forced the log to drop exactly the rows that
    // make it worth keeping.
    //
    // PROVEN to execute by applying all 227 migrations in order to a real
    // PostgreSQL 15.19 (applied 227 / failed 0), re-applying 0227 for
    // idempotency (4 "already exists, skipping" notices), and then measuring:
    //   * a refused run stores with disposition='refused', method NULL and
    //     http_status NULL;
    //   * an in-flight run stores with disposition NULL, the lock query finds
    //     exactly 1, and the partial index's predicate is read back from
    //     pg_indexes and matched as text against `finished_at IS NULL` -- the
    //     index is not merely present, it indexes the right thing;
    //   * decision_code's CHECK accepts all ten codes PARSED OUT OF
    //     ALL_SCHEDULED_RUN_CODES in src/lib/leafly/schedule-core.ts (the
    //     harness asserts it parsed exactly 10, so a regex that silently
    //     matched nothing cannot read as a pass) plus 'manual_requested', and
    //     rejects 'teleport' with 23514. Measured against the code's own
    //     exported list rather than retyped, because a constraint that
    //     disagrees with the code rejects a legitimate write from inside the
    //     scheduler and destroys the evidence of why a sync did not happen;
    //   * disposition's CHECK accepts exactly four values and REJECTS
    //     'blocked' with 23514. That asymmetry is deliberate and is asserted
    //     rather than left as a comment: 'blocked' is returned in memory when
    //     no row could be opened at all, so there is nothing to write it to.
    //     Widening the CHECK would invite a writer to store a state that means
    //     "I could not store anything"; widening the writer's type would push
    //     a constraint violation into a catch block. See CloseRunArgs in
    //     schedule-server.ts;
    //   * 'skipped' is distinguishable from 'failed', which is what makes the
    //     backoff query correct -- a no-op sync must never count as a failure,
    //     or a healthy shop with an unchanged menu would back itself off;
    //   * leafly_sync_runs_trigger_actor_coherent rejects a 'schedule' run
    //     that names a staff member (nobody presses anything at 4am) while
    //     ACCEPTING a 'manual' run with a NULL actor -- both directions,
    //     because the button must never be blocked by its own logging;
    //   * leafly_sync_runs_pushed_has_method rejects pushed=true with no
    //     method AND pushed=false claiming a POST, rejects 'PATCH' (not a
    //     Leafly menu write), and accepts POST/PUT/DELETE;
    //   * created_by's FK is confdeltype 'n', proven by deleting the staff row
    //     and watching created_by become NULL while the run row survives;
    //   * RLS enabled with 0 policies and 0 anon/authenticated grants;
    //   * 0209's factory reset empties the log (25 -> 0, reported as
    //     "leafly_sync_runs": 25) while integration_credentials and
    //     syndication_sync_settings survive -- and is_owner() is asserted to
    //     be true FIRST, so the reset assertions cannot pass vacuously by the
    //     reset having been refused.
    //
    // No harness defects were found this time, because the three that cost the
    // most on 0225/0226 were carried across as fixtures rather than rewritten:
    // the `\set VERBOSITY verbose` heredoc that keeps VERBOSITY and the
    // statement in ONE psql session (a separate -c captures the word "SET"
    // instead of the SQLSTATE, which presents as a missing constraint), the
    // knowledge that 0127's trigger already creates the staff_profiles row
    // readonly/inactive so the fixture must UPDATE rather than insert (an
    // `on conflict do nothing` does nothing and is_owner() returns f, which
    // presents as "the reset is broken"), and the anchored case-sensitive
    // reset grep (an unanchored /ERROR|RESET_/i matches `reset_at` inside the
    // SUCCESS json and prints a failure banner over a perfect run).
    // Harness: scripts/compliance/prove-0227-executes.sh
    //
    // SLICE L-10 adds 0228_leafly_bridge_to_the_floor.sql — the migration that
    // lets a Leafly order reach the shop floor. Proven the only way the claim
    // can honestly be made: all 228 migrations applied in order to a real
    // PostgreSQL 15.19, 0228 re-applied cleanly (idempotent), and 26 live
    // property checks passed. The ones worth naming:
    //
    //   * announced_at is NULLABLE WITH NO DEFAULT. This is the whole
    //     idempotency guarantee, not a style choice: the bridge claims arrival
    //     work with `.is("announced_at", null)`, so a default of now() would
    //     mean every row is born already "announced", the claim would match
    //     zero rows forever, and NO Leafly order would EVER ring the bell or
    //     print a ticket. Every text-reading test in this repo would still be
    //     green. Only executing it can catch that;
    //   * the retry race proven with TWO REAL CONCURRENT TRANSACTIONS rather
    //     than by reasoning: the second delivery claims 0 rows while the first
    //     holds the lock, so a Leafly webhook retry cannot print a second
    //     ticket for the same customer;
    //   * the partial index exists AND its predicate really is
    //     `(announced_at IS NULL)` — a partial index with the wrong predicate
    //     still exists, still shows in \d, and still silently fails to serve
    //     the query it was built for;
    //   * first_seen_at, the column the index sorts by, actually exists;
    //   * all four announcer_settings per-origin sound columns are nullable
    //     and default NULL, because NULL is the SIGNAL meaning "use the origin
    //     default" — that is what lets an existing shop's settings survive;
    //   * NO foreign key from the custom sound paths to announcer_sounds,
    //     asserted rather than commented, because "we chose not to" and "we
    //     forgot to" look identical six months later. A deleted upload must
    //     degrade to a built-in, never block the delete;
    //   * 0226's orders.origin CHECK still rejects an unknown value with 23514
    //     AND still accepts 'leafly' — a constraint that rejected everything
    //     would pass the negative test while breaking the feature;
    //   * 0209's factory reset still runs, with is_owner() asserted TRUE first
    //     so the reset assertions cannot pass vacuously.
    //
    // THREE HARNESS DEFECTS FOUND AND FIXED, all one psql behaviour: `-tAc` on
    // an `INSERT ... RETURNING` prints the returned value AND the "INSERT 0 1"
    // command tag. Capturing both made $OWNER into "<uuid> INSERT 0 1", every
    // later query died with "invalid input syntax for type uuid", and the
    // harness reported the FACTORY RESET as broken when nothing was broken.
    // A fourth: staff_profiles' column is `active`, not `is_active` — the
    // wrong name does not error, the UPDATE simply matches nothing and
    // is_owner() returns f. Recorded because every one of these presents as a
    // migration defect and none of them is one.
    // Harness: scripts/compliance/prove-0228-executes.sh
    //
    // SLICE L-14 adds 0229_leafly_register_claim.sql — the claim columns on
    // leafly_orders plus leafly_register_interrupts, the table behind the
    // blocking cancellation modal. Proven the same way: all 229 migrations
    // applied in order to a real PostgreSQL 15.19, 0229 re-applied cleanly
    // (idempotent, which matters because the owner pastes these BY HAND per
    // AGENTS rule 6), and 39 live property checks passed. The ones worth
    // naming, each with the floor consequence that justifies it:
    //
    //   * resolved_at is NULLABLE WITH NO DEFAULT. Exactly the same class of
    //     defect as 0228's announced_at, and exactly as invisible to a
    //     text-reading test: `resolved_at is null` IS the definition of "this
    //     interrupt is still blocking a register". A default of now() would
    //     mean every interrupt is born already resolved, the modal would never
    //     block anything, and a CANCELLED order would be bagged and handed to
    //     the customer. Only executing it can catch that;
    //   * the retry guard proven by DOING IT: inserting a second open
    //     interrupt for the same order really is rejected with 23505. Leafly
    //     retries webhooks, and without this a budtender dismisses the same
    //     cancellation three times — which is how people learn to dismiss
    //     modals without reading them;
    //   * and proven PARTIAL by resolving the first row and inserting again,
    //     which must SUCCEED. A non-partial unique index passes the 23505 test
    //     above while permanently blocking every later cancellation of that
    //     order. The two assertions only mean something together;
    //   * both indexes carry their PREDICATES, read out of pg_indexes.indexdef
    //     rather than assumed from their names — an index with the wrong
    //     predicate still exists and still shows in \d;
    //   * disposition is an ALLOWLIST (23514 on an undesigned value, 'void'
    //     and 'walk_in' accepted) while cancel_reason_code is UNCONSTRAINED.
    //     That asymmetry is the point and both halves are tested: values WE
    //     invent are constrained because an unexpected one is our own bug;
    //     values LEAFLY sends are stored verbatim because a CHECK there would
    //     reject the inbound truth the first time they add a code;
    //   * interrupts CASCADE away with their order. An interrupt pointing at a
    //     deleted order is a modal no employee can ever clear;
    //   * register_device_id has NO foreign key, asserted rather than
    //     commented, for 0228's reason: "we chose not to" and "we forgot to"
    //     look identical six months later. Retiring a till must not block the
    //     delete or orphan the audit trail;
    //   * RLS enabled with ZERO policies (the register reaches this table
    //     through /api/pos/pickup with the admin client), so the table is
    //     unreachable from a browser holding the anon key;
    //   * 0209's factory reset still runs, with is_owner() asserted TRUE first
    //     so the reset assertions cannot pass vacuously.
    //
    // THREE HARNESS DEFECTS FOUND AND FIXED, recorded because every one
    // presented as a migration defect and none of them was one:
    //   1. the fixture insert was silently rejected (public.orders
    //      .customer_first_name is NOT NULL with no default), so the behaviour
    //      tests ran against a table with no rows. Now the fixture failure is
    //      fatal and loud, and a non-vacuity check asserts the row exists;
    //   2. `psql -tAc` on `INSERT ... RETURNING` prints the value AND the
    //      command tag — the SAME defect 0228's ledger above records as the
    //      costliest on 0225/0226/0227. There it corrupted a uuid; here it made
    //      "inserted\nINSERT 0 1" compare unequal to "inserted". Carried
    //      across properly this time with a helper that takes only the
    //      sentinel line;
    //   3. the SQLSTATE parser anchored on a "SQLSTATE" label that psql does
    //      NOT print (verbose format is `ERROR:  23514: ...`), so both negative
    //      tests yielded "" — failing SAFELY while proving nothing at all.
    //      Fixed, and the function no longer returns "" on any path: it returns
    //      NO_ERROR when the statement wrongly succeeded (a migration defect)
    //      and UNPARSED when it failed but the code did not parse (a harness
    //      defect), because conflating those two sends you to the wrong file.
    //
    // AND THE PROOF ITSELF WAS TESTED. scripts/compliance/sabotage-0229-proof.sh
    // damages 0229 in 13 ways that would each hurt the floor and requires the
    // proof to go RED for every one; it verifies the baseline is green first
    // (so a red cannot be credited to the wrong cause), restores the migration
    // sha256-verified afterwards, and re-runs to confirm green. Its first run
    // found THREE REAL HOLES in a proof that was reporting "33 passed, 0
    // failed": the hot poll index's predicate was never checked, the CHECK on
    // `kind` was never exercised, and `title not null` was never asserted.
    // Sections 5b and 5c exist because of that run. Now 13 caught, 0 survived.
    // Harness: scripts/compliance/prove-0229-executes.sh
    //          scripts/compliance/sabotage-0229-proof.sh
    //
    // SLICE L-33 added 0230_leafly_auto_acknowledge.sql, so the tail moves.
    // The ledger above about 0229's execution proof is unchanged and still
    // applies to 0229; only the "which file is last" pin is updated.
    //
    // NOTE ON WHAT THIS PIN IS AND IS NOT: it is a tripwire that forces any
    // slice adding a migration to come and read this block, which is where
    // the gapless/padded/duplicate rules below are explained. It is NOT a
    // claim that 0230 has been executed against a real Postgres in CI. 0230
    // WAS verified against a real Postgres during L-33 (all three statements,
    // including the CHECK constraint rejecting a bad `acknowledged_by_kind`
    // and the partial index's predicate), but that was a one-off run in the
    // build sandbox, not a committed harness like prove-0229-executes.sh.
    // Recorded plainly rather than implied, so nobody later mistakes this
    // line for the stronger guarantee 0229 has.
    //
    // SLICE L-47 added 0231_leafly_certification_proof.sql (widens the
    // outbound-attempt operation CHECK to the three READ endpoints so Fetch
    // Order and the ID images leave certification evidence, plus two
    // IF NOT EXISTS indexes). Verified in the build sandbox against Postgres
    // 15 bootstrapped exactly as CI does: all 231 migrations executed via
    // scripts/compliance/verify-migrations-execute.ts, 0231 applied twice
    // cleanly, the new operation names accepted and a bogus one rejected by
    // the CHECK. Again a one-off run, recorded plainly, not a committed
    // harness; tests/compliance/leafly-l47-certification-proof.test.ts pins
    // the CHECK's list to the code's.
    //
    // SLICE 3 (customers) added 0232_customer_rollups.sql (trigger-maintained
    // visit_count / lifetime spend / last + first visit from completed orders
    // less refunds; old-POS spend preserved once in imported_spend_minor_units;
    // customer_rollup_audit()). Verified in the build sandbox against Postgres
    // 15 bootstrapped exactly as CI does: all 232 migrations executed via
    // scripts/compliance/verify-migrations-execute.ts, 0232 applied twice
    // cleanly, and the committed scenario script
    // scripts/recon/customer-rollups-pg-check.sql (20 trigger scenarios in a
    // rolled-back transaction) passed.
    //
    // USAGE-3 added 0233_orders_board_snapshot.sql (one read-only jsonb
    // function replacing the ten PostgREST requests the Orders dashboard
    // made every 15 s). Verified in the build sandbox against Postgres 15
    // bootstrapped exactly as CI does: all 233 migrations executed via
    // scripts/compliance/verify-migrations-execute.ts, 0233 applied twice
    // cleanly, and the committed scenario script
    // scripts/recon/orders-board-snapshot-pg-check.sql (counts per status,
    // arrivals order/limit clamp, origin exclusion, empty-table shape, in a
    // rolled-back transaction) passed.
    //
    // S04 added 0234_product_identity.sql (additive, nullable identity_key /
    // kb_product_id columns on catalog_product_drafts, inventory_lots,
    // menu_items, product_enrichments and kb_products, plus drafts provenance
    // columns and partial non-unique indexes; no data rewritten). Verified in
    // the build sandbox against Postgres 15 bootstrapped exactly as CI does:
    // all 234 migrations executed via
    // scripts/compliance/verify-migrations-execute.ts, 0234 applied twice
    // cleanly, and the committed scenario script
    // scripts/recon/product-identity-pg-check.sql (column shapes, FK delete
    // rules, index predicates, catalog comments, identity lookups, the 0026
    // open-draft unique index still in force, and EXPLAIN using each new
    // index, in a rolled-back transaction) passed.
    //
    // S08 added 0235_attached_facts.sql (nullable jsonb attached_facts /
    // attached_facts_provenance on catalog_product_drafts, plus the
    // append-only product_fact_provenance table: source CHECK, identity /
    // field-key / 0..1 confidence CHECKs, idx_pfp_identity, UPDATE / DELETE /
    // TRUNCATE refused by trigger, RLS on with no policy, no foreign keys).
    // Verified in the build sandbox against Postgres 15 bootstrapped exactly
    // as CI does: all 235 migrations executed via
    // scripts/compliance/verify-migrations-execute.ts, 0235 applied twice
    // cleanly, the precheck refuses when 0234 is missing, and the committed
    // scenario script scripts/recon/attached-facts-pg-check.sql (every
    // allowed source accepted, 7 invalid sources + NULL rejected by
    // pfp_source_known, blank identity / bad field / 0-100 confidence
    // rejected by their named constraints, append-only refusals, draft
    // round-trip, history surviving a deleted draft, EXPLAIN using
    // idx_pfp_identity with no sort, in a rolled-back transaction) passed and
    // failed on each of 11 deliberate schema sabotages.
    //
    // S15 added 0236_publish_archive_rule.sql (create or replace of
    // publish_menu_version with ONE archival rule for both origins - every
    // staged version created before the published one is archived with
    // summary_json.archived_reason - plus a not-found guard, and
    // clean_slate_test_data restoring only a version that really was live;
    // both narrowed to service_role). Verified in the build sandbox against
    // Postgres 15 bootstrapped exactly as CI does: all 236 migrations executed
    // via scripts/compliance/verify-migrations-execute.ts, 0236 applied twice
    // cleanly, and the committed scenario script
    // scripts/recon/publish-archive-rule-pg-check.sql (mixed-origin sequence,
    // tie kept, unknown id raises P0002, clean-slate restore, grants, the
    // rollback file proving the old bug, re-apply twice, in a rolled-back
    // transaction) passed and failed on each of 12 deliberate sabotages.
    //
    // S30 added 0237_fact_review_for_versions.sql (pos_fact_reviews gains a
    // receiving scope: import_id nullable, manifest_id -> inbound_manifests
    // on delete cascade, draft_id -> catalog_product_drafts on delete set
    // null, flag_signature, CHECK exactly one of import_id / manifest_id, and
    // UNIQUE (manifest_id, source_item_id) for the decision upsert). Verified
    // in the build sandbox against Postgres 15: 0237 applied twice cleanly on
    // top of 0001-0236, and scripts/recon/fact-review-for-versions-pg-check.sql
    // (import rows unchanged, receiving rows accepted, both/neither scope
    // refused, duplicate refused, cascade + set null, rollback + re-apply, in
    // a rolled-back transaction) passed and failed on each of 3 deliberate
    // sabotages.
    //
    // D-81 added 0238_factory_reset_reaches_every_guard.sql (the factory
    // reset hatch reaches the three BEFORE DELETE guards 0209 missed -
    // gl_template_changes, gl_override_log, posted gl_opening_balances - and
    // lets gl_audit_events accept only the FK-driven SET NULL rewrite while a
    // reset is running). Verified in the build sandbox against Postgres 15:
    // 0238 applied twice cleanly on top of 0001-0237, and
    // scripts/recon/factory-reset-guards-pg-check.sql (real approve + post
    // through the app functions, every guard still refusing outside a reset,
    // gl_factory_reset succeeding and emptying every table, the rollback file
    // proving the old failure, re-apply twice, in a rolled-back transaction)
    // passed.
    // S32 (bible S32.2/S32.3) added 0239_intake_merge_decisions.sql: one new
    // table, the remembered "join card X" / "keep separate" answer per
    // product identity, RLS on with no policy (service role only), decided_by
    // -> staff_profiles on delete set null. Verified in the build sandbox
    // against Postgres 15: 0239 applied twice cleanly on top of 0001-0238;
    // the join-needs-a-target, separate-has-no-target, decision-word and
    // 2+-candidates checks each refused a bad row; the upsert on identity
    // replaced an answer; the rollback file dropped the table.
    // D-82 added 0240_factory_reset_scales.sql (gl_factory_reset empties the
    // 139 WIPE tables with one lock and one TRUNCATE after counting each, and
    // declares statement_timeout 55s / lock_timeout 20s, so the reset button
    // no longer dies on Supabase's 8 second limit). Verified in the build
    // sandbox against Postgres 15: 0240 applied twice cleanly on top of
    // 0001-0239; with 40000 orders and 2.4 million CCRS rows the 0209 reset
    // was canceled at 8.0 s and the 0240 reset finished in 0.39 s under the
    // same limit; scripts/recon/factory-reset-scales-pg-check.sql (refusals
    // before anything is emptied, preflight refusals by name, exact counts,
    // kept tables survive, cursor rewound, one audit row, guards still refuse
    // after, rollback brings the timeout back, re-apply twice) passed and
    // failed on each of 3 deliberate sabotages; the D-81 guards check still
    // passes.
    // R15a added 0241_inventory_lot_pos_potency.sql (six nullable pos_* potency
    // columns on inventory_lots + two guarded CHECK constraints: unit is % or
    // mg, values are >= 0; idempotent). This line was not bumped in R15a; R17
    // bumped it after verifying in the build sandbox against Postgres 15: 0241
    // applied twice cleanly in a rolled-back transaction, all six columns and
    // both constraints present after the second run. The owner applies it by
    // hand (docs/MIGRATIONS_TO_RUN.md).
    // R19 S13 added 0242_lookup_jobs.sql (lookup_jobs + lookup_job_items for
    // the "Look up all N products on this manifest" button; one active job per
    // manifest by a partial unique index; RLS on, no policy; idempotent).
    // Verified in the build sandbox on Postgres 15 with
    // scripts/recon/lookup-jobs-pg-check.sql: applied twice in a rolled-back
    // transaction, every constraint refused its bad row, and a non-unique
    // index mutant failed the check. The owner applies it by hand.
    // R24 S36 added 0243_master_suggestions_v2.sql (product_master_suggestions
    // .evidence_json + product_master_pair_decisions, one row per rejected
    // pair, key_a < key_b in byte order; RLS on, no policy; idempotent).
    // Verified in the build sandbox on Postgres 15 with
    // scripts/recon/master-suggestions-v2-pg-check.sql: applied twice in a
    // rolled-back transaction, reversed/self/duplicate pairs, a bad decision
    // and a null fingerprint were refused, the rollback removed both objects,
    // and with the ordering check removed on purpose the check failed
    // ("reversed pair was accepted"). The owner applies it by hand.
    // R25 A added 0244_intake_lot_received_date_strain_type_backfill.sql (data
    // only: received_on from the manifest accept instant, strain_type from the
    // approver's pick; fill-only, audited, Cultivera import excluded). The
    // tripwire FIRED and was HONOURED: 244 files, `grep -cvE '^[0-9]{4}_'`
    // returns 0, `sort -c` clean. Verified on Postgres 15 with
    // scripts/recon/intake-lot-facts-pg-check.sql (applied twice, every edge
    // case asserted, exact rollback) and 19 SQL mutants all killed by
    // scripts/r25/mutate_a_sql.py; all 244 migrations re-applied clean on a
    // fresh database. The owner applies it by hand.
    // R26 added 0245_manifest_invoice_number_detected.sql (two nullable text
    // columns on inbound_manifests: the invoice/order # found across ALL the
    // manifest's documents + its provenance; additive, idempotent, no
    // backfill). The tripwire FIRED and was HONOURED: 245 .sql files,
    // `grep -cvE '^[0-9]{4}_'` returns 0, `sort -c` clean. Verified on
    // Postgres 15: all 245 migrations applied in order on a fresh database
    // bootstrapped exactly as CI does, 0245 re-applied cleanly, and
    // scripts/recon/invoice-number-detected-pg-check.sql passed (applied
    // twice, nullable text + comments, no backfill, writer update, exact
    // rollback) with 6 deliberate SQL mutants all caught. The owner applies
    // it by hand.
    // S-10 (CCRS Bible v2) added 0246_ccrs_lot_external_id_passthrough.sql
    // (data only: restores the filed, dotted CCRS id on one-time Cultivera
    // import lots whose stored id is exactly 0034's sanitized form of
    // lot_code; operator-set ids never touched; idempotent). The tripwire
    // FIRED and was HONOURED: 246 .sql files, gapless. Verified by
    // scripts/recon/ccrs-lot-id-passthrough-pg-check.sql on Postgres (applied
    // twice, every edge case asserted) and by the CI migrations job. The
    // owner applies it by hand.
    // S-12a (CCRS Bible v2) added 0247_ccrs_ledger.sql (four new tables:
    // ccrs_files, ccrs_filed_entities, ccrs_file_rows, ccrs_file_issues; a
    // guard trigger that makes an uploaded file a permanent record and allows
    // only the legal state edges; staff-read/admin-write RLS; idempotent).
    // The tripwire FIRED and was HONOURED: 247 .sql files, gapless. Verified
    // by scripts/recon/ccrs-ledger-pg-check.sql on Postgres 15 (rollback for a
    // clean slate, applied twice, every edge asserted, refused rollback once
    // filed rows exist) and 26 SQL mutants all killed by
    // scripts/ccrs-bible/mutate_0247_sql.py. The owner applies it by hand.
    // S-12b (CCRS Bible v2) added 0248_ccrs_outbox.sql (stored file bytes,
    // GWP- product id assignment, the transactional emit, the seed finalize
    // and the per-batch ledger slice; service-role-only functions;
    // idempotent). The tripwire FIRED and was HONOURED: 248 .sql files,
    // gapless. Verified by scripts/recon/ccrs-outbox-pg-check.sql on
    // Postgres 15 (rollback for a clean slate, applied twice, every refusal
    // asserted, real rollback refusals + clean drop + re-apply) and the SQL
    // mutants in scripts/ccrs-bible/mutate_0248_sql.py all killed. The owner
    // applies it by hand.
    // S-12c (CCRS Bible v2) added 0249_ccrs_upload_lifecycle.sql (no new
    // tables or columns: ccrs_mark_uploaded, ccrs_record_outcome with the
    // internal ccrs_promote_rows, ccrs_abandon_file, ccrs_preprod_ledger_start
    // and ccrs_upload_group; service-role-only, search_path pinned, not
    // security definer; idempotent). The tripwire FIRED and was HONOURED: 249
    // .sql files, gapless. Verified by scripts/recon/ccrs-lifecycle-pg-check.sql
    // on Postgres 15 (rollback for a clean slate, applied twice, F1-F14 file
    // scenarios, rollback keeps every row, re-apply) and 63 SQL mutants all
    // killed by scripts/ccrs-bible/mutate_0249_sql.py. The owner applies it by
    // hand.
    // S-12d (CCRS Bible v2) added 0250_obligation_waivers.sql (one table,
    // obligation_waivers: a CCRS week or LIQ-1295 month checked off with a
    // written reason; never edited or deleted, undo once; one live per
    // period; RLS staff read / admin write; factory reset KEEP). The
    // tripwire FIRED and was HONOURED: 250 .sql files, gapless. Verified by
    // scripts/recon/obligation-waivers-pg-check.sql on Postgres 15 (rollback
    // for a clean slate, applied twice, every refusal asserted, RLS as real
    // roles, rollback refusal + clean drop + re-apply) and 30 SQL mutants all
    // killed by scripts/ccrs-bible/mutate_0250_sql.py. The owner applies it
    // by hand.
    // R27 (owner-reported) added 0251_wa_total_thc_cbd_repair.sql (no schema
    // change: lab_results total_thc_pct / total_cbd_pct set to the lab's own
    // reported potency_json "total-thc" / "total-cbd" - WAC 314-55-102 - only
    // where reported as a JSON number >= 0 and different; drafts and KB rows
    // copied from that lab follow only while still equal to the old value;
    // every change audited as migration:0251, exact rollback). 251 .sql
    // files, gapless. Verified by scripts/recon/wa-total-thc-repair-pg-check.sql
    // on Postgres 15 (applied twice, human edits kept, rollback, re-apply)
    // and 19 SQL mutants all killed by scripts/r27/mutate_0251_sql.py. The
    // owner applies it by hand.
    // R28 (owner-requested) added 0252_lab_coa_extract.sql (four lab_results
    // columns: wcia_json_url = the WCIA lab_result_link, coa_extract_json /
    // coa_extract_status / coa_extracted_at = the certificate JSON + PDF read
    // and cross-checked; four check constraints; a fill-only backfill of the
    // link from the stored transfers, matched by delivery AND lab id, https,
    // never a PDF, never ambiguous). 252 .sql files, gapless. Verified by
    // scripts/recon/lab-coa-extract-pg-check.sql on Postgres 15 (applied
    // twice, every refusal asserted, rollback, re-apply) and 21 SQL mutants
    // all killed by scripts/r28/mutate_0252_sql.py. The owner applies it by
    // hand.
    // R34 (owner-requested) added 0253_inventory_expiry_rules.sql (the
    // inventory_expiry_rules table - one rule per category or type, unique on
    // scope + key - plus inventory_lots.expires_on_rule_id / _rule_note and
    // the widened expires_on_source check that admits 'manifest' and
    // 'rule'). 253 .sql files, gapless. The owner applies it by hand.
    // R35 #6 (owner-requested) added 0254_menu_item_effects_aroma.sql (two
    // nullable text[] columns on menu_items - effects, aroma_notes - each
    // with one shape check: NULL or 1..8 entries, no NULL element; no
    // backfill in SQL). 254 .sql files, gapless. Verified by
    // scripts/recon/menu-effects-aroma-pg-check.sql on Postgres 15 and 10
    // SQL mutants all killed by scripts/r35/pg-mutants.sh. The owner applies
    // it by hand.
    // R36 #2 (owner-requested) added 0255_inbound_dedupe.sql (the
    // inbound_email_deliveries claim table keyed on the provider message id,
    // a unique dedupe_key on vendor_manifests, the 'dismissed' stage and the
    // dismiss_duplicate_manifest() function), and R36 #4 added
    // 0256_testing_labs.sql (testing_labs: 11 WSLCB labs + the Cultivera
    // platform row, coa_hosts[] allow-list with a DNS-name validator).
    // IT FIRED AGAIN AND WAS HONOURED, NOT SILENCED. Re-verified against the
    // directory first: 256 files; `ls [0-9]*.sql | grep -cvE '^[0-9]{4}_'`
    // returns 0; `ls [0-9]*.sql | sort -c` exits clean; no duplicate
    // prefix. Both applied on Postgres 15 by mut/pg_reset.sh (all 256 in
    // order), re-applied cleanly, scripts/r36/*.selftest.sql passed, and the
    // SQL mutants were all killed (dismiss 18/18, labs 32/32). The owner
    // applies them by hand.
    // R37 S5 (owner-requested) added 0257_delivery_brand.sql (two nullable
    // columns: vendors.default_brand_id - the brand remembered per vendor -
    // and inbound_manifests.brand_id - the brand chosen for one delivery;
    // both -> brands(id) on delete set null, indexed, no backfill). The
    // tripwire FIRED and was HONOURED: 257 .sql files, gapless. Applied on
    // Postgres 15 by mut/pg_reset.sh (all 257 in order) and re-applied
    // cleanly. The owner applies it by hand.
    // R39 S2 (owner-requested) added 0258_ach_authorizations.sql (seven
    // tables: ach_authorizations, ach_authorization_accounts, _documents,
    // _events, ach_verifications, ach_return_notices, payee_contacts; vendor
    // ach_needs_bank_info / ach_opted_out*; vendor_bank_details admits
    // revoked/archived; the private ach-docs bucket; explicit least-privilege
    // grants). The tripwire FIRED and was HONOURED: 258 .sql files, gapless.
    // All 258 applied on Postgres 15 by verify-migrations-execute.ts with the
    // CI bootstrap, 0258 re-applied cleanly, scripts/recon/ach-authorizations-
    // pg-check.sql passed, and 60/60 SQL mutants were killed by
    // scripts/r39/mutate-0258-sql.sh. The owner applies it by hand.
    // R39 S3 (owner-requested) added 0259_vendor_vault_change_control.sql
    // (vendor_bank_details gains hold/change/release/archive columns, four
    // shape checks and trg_vendor_bank_guard: new or changed banking lands on
    // hold with its author, release needs a callback method + note, solo
    // release needs a 20+ char reason, no deletes). The tripwire FIRED and
    // was HONOURED: 259 .sql files, gapless. Applied on Postgres 15 after
    // 0258, re-applied cleanly, scripts/recon/vendor-vault-0259-pg-check.sql
    // passed, 31/31 SQL mutants killed by scripts/r39/mutate-0259-sql.sh.
    // The owner applies it by hand.
    // R39 S5 (owner-requested) added 0260_ach_document_intake.sql (no new
    // tables: ach_intake_accept_employee + ach_intake_finish do the document
    // accept / reject in ONE transaction, service_role only, not security
    // definer). The tripwire FIRED and was HONOURED: 260 .sql files, gapless.
    // Applied on Postgres 15 after 0259, re-applied cleanly, scripts/recon/
    // ach-intake-0260-pg-check.sql passed, 29/29 SQL mutants killed by
    // scripts/r39/mutate-0260-sql.sh. The owner applies it by hand.
    // R39 S6 (owner-requested) added 0261_ach_esign.sql (ach_esign_sessions:
    // the in-person e-sign session with ID check, hashed one-time code,
    // E-SIGN consent evidence and a guard trigger; ach_esign_complete files
    // the record + certificate, the authorization and its accounts in ONE
    // transaction, service_role only, not security definer). The tripwire
    // FIRED and was HONOURED: 261 .sql files, gapless. Applied on Postgres 15
    // after 0260, re-applied cleanly, scripts/recon/ach-esign-0261-pg-check.sql
    // passed, 42/42 SQL mutants killed by scripts/r39/mutate-0261-sql.py.
    // The owner applies it by hand.
    // R39 S7 (owner-requested) added 0262_vendor_ach_esign.sql
    // (vendor_esign_invites: the remote vendor e-sign invite with a hashed
    // one-time link, hashed code, browser binding, E-SIGN consent evidence and
    // a guard trigger; vendor_esign_complete files the record, certificate and
    // bank proof, the signed authorization and the vault banking ON HOLD in ONE
    // transaction; vendor_esign_countersign / vendor_esign_reject close it;
    // service_role only, not security definer). The tripwire FIRED and was
    // HONOURED: 262 .sql files, gapless. Applied on Postgres 15 after 0261,
    // re-applied cleanly, scripts/recon/vendor-esign-0262-pg-check.sql passed,
    // 84/84 SQL mutants killed by scripts/r39/mutate-0262-sql.py. The owner
    // applies it by hand.
    // R39 S7 (owner-requested) added 0263_ach_operations.sql (no new tables:
    // returns / NOC notices gain their payee and hold record and become
    // never-deleted, final-once-resolved records; verifications become
    // never-deleted with guarded moves; ach_notice_log, ach_notice_resolve,
    // ach_auth_release_hold, ach_verification_start / _mark_sent / _finish,
    // ach_auth_set_legal_hold and ach_auth_review_done each write the event in
    // the same transaction; service_role only, not security definer). The
    // tripwire FIRED and was HONOURED: 263 .sql files, gapless. Applied on
    // Postgres 15 after 0262, re-applied cleanly, scripts/recon/ach-ops-0263-
    // pg-check.sql passed, 80/80 SQL mutants killed by scripts/r39/mutate-
    // 0263-sql.py. The owner applies it by hand.
    // R41 S5 (owner-requested, R41 Q9) added 0264_loyalty_consent_text.sql
    // (two nullable columns on loyalty_signups: consent_text and
    // consent_text_sha256 with a hex CHECK, so each signup records the exact
    // consent wording it agreed to; no new table, no function). The tripwire
    // FIRED and was HONOURED: 264 .sql files, gapless. NOT executed against a
    // Postgres in the build sandbox (no Postgres there); CI's migrations job
    // runs every file in order against a scratch database. The owner applies
    // it by hand.
    // R44 (owner-requested: "uploads bigger than 4.5 MB" + MP4 video banners)
    // added 0265_media_bucket_video_large_uploads.sql (no table, no function:
    // a guarded UPDATE setting storage.buckets.file_size_limit = 200 MB on the
    // media bucket, skipped when that column does not exist, as in the CI
    // bootstrap). The tripwire FIRED and was HONOURED: 265 .sql files,
    // gapless. NOT executed against a Postgres in the build sandbox; CI's
    // migrations job runs every file in order. The owner applies it by hand.
    // R45-S2 (owner-requested R45-R48 editor top-off) added
    // 0266_media_blur_placeholder.sql (one nullable column,
    // media_assets.blur_data_url, with a CHECK that it is a small raster data
    // URL; no table, no function). The tripwire FIRED and was HONOURED: 266
    // .sql files, gapless. NOT executed against a Postgres in the build
    // sandbox; CI's migrations job runs every file in order. The owner applies
    // it by hand.
    // R46 (owner-requested R45-R48 editor top-off) added
    // 0267_content_schedule_releases.sql (two new tables, content_releases
    // and content_schedule, staff-only RLS, guarded CHECKs, no function; both
    // KEEP in factory-reset-core). Scheduled publish/unpublish and releases for
    // the website editors, run by /api/cron/content-schedule. The tripwire
    // FIRED and was HONOURED: 267 .sql files, gapless. NOT executed against a
    // Postgres in the build sandbox; CI's migrations job runs every file in
    // order. The owner applies it by hand.
    // R47 (owner-requested "R47-S2 first" round) added
    // 0268_home_slide_advanced_click_events.sql (two nullable jsonb columns on
    // home_carousel_slides, advanced and draft_advanced, with object CHECKs;
    // one new table, website_click_events, staff-read RLS, no cookies / IPs,
    // KEEP in factory-reset-core; no function). The tripwire FIRED and was
    // HONOURED: 268 .sql files, gapless. NOT executed against a Postgres in
    // the build sandbox; CI's migrations job runs every file in order. The
    // owner applies it by hand.
    // R49-S5 added 0269_product_tags.sql (three new tables: tag_definitions
    // with the built-in "New" row, product_tag_assignments and
    // product_first_seen backfilled from published, non-test menu versions;
    // staff-read / admin-write RLS; all KEEP in factory-reset-core; no FK into
    // menu_versions / menu_items; no function). The tripwire FIRED and was
    // HONOURED: 269 .sql files, gapless. NOT executed against a Postgres in
    // the build sandbox; CI's migrations job runs every file in order. The
    // owner applies it by hand.
    // R50 A1 added 0270_intake_card_aliases.sql (one new table,
    // intake_card_aliases: the owner's remembered "this product is that live
    // card" answer; RLS on with no policy, service role only; KEEP in
    // factory-reset-core; no FK into menu tables; no function). The tripwire
    // FIRED and was HONOURED: 270 .sql files, gapless. NOT executed against a
    // Postgres in the build sandbox; CI's migrations job runs every file in
    // order. The owner applies it by hand.
    // R41 S0 added 0271_ach_owner_authority.sql (Michael's D-6 option B:
    // ach_actor_is_owner(); vendor_bank_guard() and ach_auth_release_hold()
    // replaced so only the owner releases; D-5 drop policies on is_admin();
    // three new append-only tables ach_change_requests,
    // ach_change_request_events, ach_owner_reviews that refuse DELETE; KEEP in
    // factory-reset-core). The tripwire FIRED and was HONOURED: 271 .sql
    // files, gapless. NOT executed against a Postgres in the build sandbox;
    // CI's migrations job runs every file in order. The owner applies it by
    // hand.
    // R41 S2 added 0272_ach_company_timberland_confirmed.sql (four add-only
    // stamp columns on ach_company_settings; one BEFORE UPDATE trigger that
    // clears the stamp when a Timberland-matched field changes and refuses a
    // stamp that does not name updated_by; no new table, so nothing for
    // factory-reset-core). The tripwire FIRED and was HONOURED: 272 .sql
    // files, gapless. Executed against a local Postgres 15 with 0001-0271
    // applied (scripts/recon/ach-timberland-confirm-0272-pg-check.sql passes,
    // re-run is clean, rollback then re-apply is clean); CI's migrations job
    // runs every file in order. The owner applies it by hand.
    // R41 S3 added 0273_ach_files.sql (one new table, ach_files: every
    // released ACH file with its encrypted bytes and fingerprint, kept
    // forever; one File ID Modifier per Pacific day; no second live file
    // with the same entries and effective date; owner-only release and
    // void; two server-only functions; KEEP in factory-reset-core). The
    // tripwire FIRED and was HONOURED: 273 .sql files, gapless. Executed
    // against a local Postgres 15 with 0001-0272 applied
    // (scripts/recon/ach-files-0273-pg-check.sql passes, re-run is clean,
    // rollback refuses with a row, rollback then re-apply is clean); CI's
    // migrations job runs every file in order. The owner applies it by hand.
    // R41 S6 added 0274_ach_file_bank_steps.sql (two server-only functions
    // that record the owner's upload and approval in the Timberland portal,
    // released -> uploaded -> bank_approved, each stamp set once by the
    // owner; the 0273 guard body replaced with every 0273 rule kept; no new
    // table, so nothing for factory-reset-core). The tripwire FIRED and was
    // HONOURED: 274 .sql files, gapless. Executed against a local Postgres
    // 15 with 0001-0273 applied (scripts/recon/ach-file-bank-steps-0274-pg-
    // check.sql passes, re-run is clean, the 0273 check still passes, the
    // rollback makes the 0274 check fail and re-apply is clean); CI's
    // migrations job runs every file in order. The owner applies it by hand.
    // R41 S7 added 0275_ach_prenote_timberland_wait.sql (one add-only BEFORE
    // UPDATE trigger on ach_verifications: a prenote marked sent must carry
    // eligible_on >= settlement + 8 calendar days, the floor of Timberland
    // agreement section 6 "6 banking days following the settlement date";
    // no new table, so nothing for factory-reset-core). The tripwire FIRED
    // and was HONOURED: 275 .sql files, gapless. Executed against a local
    // Postgres 15 with 0001-0274 applied (scripts/recon/ach-prenote-wait-
    // 0275-pg-check.sql passes, re-run is clean, the 0263/0271/0273/0274
    // checks still pass, the rollback makes the 0275 check fail and
    // re-apply is clean); CI's migrations job runs every file in order.
    // The owner applies it by hand.
    // R41 S9 added 0276_ach_file_funding_confirm.sql (one server-only
    // function, ach_file_confirm_funding: the owner records that at least the
    // file total was collected in the account, Timberland sections 14 and 16;
    // set once, released or uploaded only, never with a status change; the
    // 0274 guard body CUT by code with every 0273/0274 rule kept; no new
    // table, so nothing for factory-reset-core). The tripwire FIRED and was
    // HONOURED: 276 .sql files, gapless. Executed against a local Postgres
    // 15 with 0001-0275 applied (scripts/recon/ach-file-funding-0276-pg-
    // check.sql passes, re-run is clean, the 0273/0274 checks still pass,
    // the rollback makes the 0276 check fail while 0274 still passes, and
    // re-apply is clean); CI's migrations job runs every file in order.
    // The owner applies it by hand.
    // R41 S10 added 0277_ach_timberland_comms.sql (one new append-only table,
    // ach_timberland_comms: what Timberland told Greenway and when, owner-
    // stamped through ach_write_by_owner (0271), never updated or deleted,
    // 'done' closes one clock once; KEEP in factory-reset-core because the
    // database refuses DELETE). The tripwire FIRED and was HONOURED: 277 .sql
    // files, gapless. Executed against a local Postgres 15 with 0001-0276
    // applied (scripts/recon/ach-timberland-comms-0277-pg-check.sql passes,
    // re-run is clean, the 0276 check still passes, the rollback makes the
    // 0277 check fail and refuses once the log holds a row, re-apply is
    // clean); CI's migrations job runs every file in order. The owner applies
    // it by hand.
    // R41 S11 added 0278_ofac_screening.sql (three append-only tables,
    // ofac_screening_runs / ofac_screening_results / ofac_match_reviews, and
    // ofac_record_run, which writes a run and its results in one
    // transaction; reviews are owner-stamped through ach_write_by_owner
    // (0271) and once per result; nothing in the database reads them, so
    // screening never blocks a payment; KEEP in factory-reset-core because
    // the database refuses DELETE). The tripwire FIRED and was HONOURED: 278
    // .sql files, gapless. Executed against a local Postgres 15 with
    // 0001-0277 applied (scripts/recon/ofac-screening-0278-pg-check.sql
    // passes, re-run is clean, the rollback refuses once a record exists,
    // re-apply is clean); CI's migrations job runs every file in order. The
    // owner applies it by hand.
    // R51 added 0279_product_image_memory.sql (one add-only table,
    // product_image_memory: identity_key -> media_asset_id a person attached
    // on onboarding, unique per pair, FK to media_assets on delete cascade;
    // KEEP in factory-reset-core with the media it points at). The tripwire
    // FIRED and was HONOURED: 279 .sql files, gapless. CI's migrations job
    // runs every file in order; the owner applies it by hand.
    // R59-S4 added 0280_website_web_vitals.sql (one new table,
    // website_web_vitals: anonymous Core Web Vitals from real visits, staff-
    // read RLS, service-role insert from POST /api/vitals, no cookies / IPs;
    // KEEP in factory-reset-core like website_click_events). The tripwire
    // FIRED and was HONOURED: 280 .sql files, gapless. The owner applies it
    // by hand.
    // R71-S3 added 0281_merch_print_files_bucket.sql (no tables: one private
    // Storage bucket, merch-files, PNG-only / 50 MB where the storage schema
    // has those columns, staff-read + admin-delete policies; uploads happen
    // only through server-issued signed upload URLs). The tripwire FIRED and
    // was HONOURED: 281 .sql files, `grep -cvE '^[0-9]{4}_'` returns 0,
    // `sort -c` clean; CI's migrations job applied 0001-0281 and re-applied
    // 0281. The owner applies it by hand.
    // CCRS S-18a added 0282_ccrs_mail_messages.sql (one new table,
    // ccrs_mail_messages: each CCRS confirmation / error email read from the
    // submitting mailbox, stored once per Gmail id (the insert is the claim),
    // received fields immutable, new -> applied | dismissed once, DELETE
    // refused; staff-read / admin-write RLS; KEEP in factory-reset-core). The
    // tripwire FIRED and was HONOURED: 282 .sql files, gapless. Executed
    // against a local Postgres 15 with the CI bootstrap: 0001-0282 applied,
    // 0282 re-applied cleanly, scripts/recon/ccrs-mail-0282-pg-check.sql
    // passes (and fails when the DELETE or handled-once guard is removed),
    // rollback then re-apply is clean. The owner applies it by hand.
    // Round 5 / R5-1 added 0283_ccrs_sale_slice.sql (no tables: one stable,
    // read-only function ccrs_sale_slice(env, detail_ids) answering what the
    // ledger holds for the sale lines a batch would correct after customer
    // returns, plus whether a file naming each line is unanswered; service role
    // only). The tripwire FIRED and was HONOURED: 283 .sql files, gapless.
    // Executed against a local Postgres 15 with the CI bootstrap: 0001-0283
    // applied, scripts/recon/ccrs-sale-slice-0283-pg-check.sql passes (and
    // fails under each of 9 hand-made SQL mutations), rollback then re-apply is
    // clean. The owner applies it by hand.
    // Round 6 / R6-1 added 0284_ccrs_settle_uncertain.sql (no tables: three
    // service-role functions. ccrs_prove_by_reference(env) files an uncertain
    // lot named by a later accepted Sale/Adjustment row [G L1302-L1304];
    // ccrs_preprod_settle_duplicates(by) treats PREprod ids refused as
    // "Duplicate External Identifier" on Insert as on file [G L0246]
    // [EXAM L0518]; ccrs_close_settled_files closes reconciling files whose
    // uncertain rows are settled). The tripwire FIRED and was HONOURED: 284
    // .sql files, gapless. Executed against a local Postgres 15 with the CI
    // bootstrap: 0001-0284 applied, 0284 re-applied cleanly,
    // scripts/recon/ccrs-settle-0284-pg-check.sql passes and fails under each of
    // 15 SQL mutations (scripts/recon/sqlmut/0284.txt), rollback then re-apply
    // is clean. The owner applies it by hand.
    // Round 6 / R6-2 added 0285_ccrs_inventory_transfer.sql (no tables: two
    // inventory_lots columns holding the vendor's InventoryExternalIdentifier
    // and where it was read [FAQ L0058-L0059], a fill-only backfill for real
    // deliveries (Cultivera migration lots untouched), and one stable,
    // service-role function ccrs_transfer_slice(env, ids) so a transfer is
    // filed once [G L1190]). The tripwire FIRED and was HONOURED: 285 .sql
    // files, gapless. Executed against a local Postgres 15 with the CI
    // bootstrap: 0001-0285 applied, 0285 re-applied cleanly,
    // scripts/recon/ccrs-transfer-0285-pg-check.sql passes and fails under each
    // of 26 SQL mutations (scripts/recon/sqlmut/0285.txt), rollback then
    // re-apply is clean. The owner applies it by hand.
    // Round 6 / R6-3 added 0286_ccrs_inventory_last_told.sql (no tables: one
    // stable, read-only, service-role function ccrs_inventory_last_told(env,
    // ids) answering what CCRS last ACCEPTED for each lot, so an unchanged lot
    // is not re-sent [G L0525-L0527]). The tripwire FIRED and was HONOURED:
    // 286 .sql files, gapless. Executed against a local Postgres 15 with the
    // CI bootstrap: 0001-0286 applied, 0286 re-applied cleanly,
    // scripts/recon/ccrs-inventory-told-0286-pg-check.sql passes and fails
    // under each of 21 SQL mutations (scripts/recon/sqlmut/0286.txt), rollback
    // then re-apply is clean. The owner applies it by hand.
    // R41 S13 added 0287_ach_timberland_comms_notices.sql (no tables: the
    // ach_timberland_comms entry_type list gains noc_wrong, ofac_notice and
    // bank_report_received, and the 0277 guard is re-created with those three
    // on its 'done' close list, every other 0277 rule kept). The tripwire
    // FIRED and was HONOURED: 287 .sql files, gapless. Executed against a
    // local Postgres 15 with 0001-0286 applied: scripts/recon/ach-timberland-
    // comms-0287-pg-check.sql passes, the 0277 check still passes, the 0287
    // check fails under each of 14 SQL mutations (scripts/r41/mutate-0287-
    // sql.py), the rollback refuses while a new-type row exists and otherwise
    // restores the 0277 state, and re-apply is clean. The owner applies it by
    // hand.
    // R41 S14 added 0288_ach_annual_reviews.sql (one table, ach_annual_reviews:
    // the yearly Nacha Phase 2 fraud-procedure review, owner only, one per
    // year plus corrections, append-only, no backdating). The tripwire FIRED
    // and was HONOURED: 288 .sql files, gapless. Executed against a local
    // Postgres 15 with 0001-0287 applied: scripts/recon/ach-annual-reviews-
    // 0288-pg-check.sql passes and fails under each of 22 SQL mutations
    // (scripts/r41/mutate-0288-sql.py), the rollback refuses while a row
    // exists, and re-apply is clean. The owner applies it by hand.
    // R41 S16 added 0289_ach_bank_watch.sql (two tables: ach_bank_watch_rules,
    // the owner's known-payee list for the Plaid bank watch, retire-only; and
    // ach_bank_watch_reviews, append-only owner/admin notes on bank lines).
    // The tripwire FIRED and was HONOURED: 289 .sql files, gapless. Executed
    // against a local Postgres 15 with 0001-0288 applied: scripts/recon/ach-
    // bank-watch-0289-pg-check.sql passes and fails under each of 35 SQL
    // mutations (scripts/r41/mutate-0289-sql.py), the rollback refuses while a
    // row exists, and re-apply is clean. The owner applies it by hand.
    // R41 S17 added 0290_ach_notice_mail.sql (one table: ach_notice_mail, the
    // Fed ACH notice emails the optional hourly watch saved, encrypted at rest,
    // append-only; one new -> logged/not_a_notice move per row by the owner or
    // an active admin). The tripwire FIRED and was HONOURED: 290 .sql files,
    // gapless. Executed against a local Postgres 15 with 0001-0289 applied:
    // scripts/recon/ach-notice-mail-0290-pg-check.sql passes and fails under
    // each of 29 SQL mutations (scripts/r41/mutate-0290-sql.py), the rollback
    // refuses while a row exists, and re-apply is clean. The owner applies it
    // by hand.
    // R41 S18 added 0291_ach_control_records.sql (one table:
    // ach_control_records, the owner's append-only sign-offs: policy
    // adoption, the quarterly ACH access review and the yearly key checks).
    // The tripwire FIRED and was HONOURED: 291 .sql files, gapless. Executed
    // against a local Postgres 15 with 0001-0290 applied: scripts/recon/ach-
    // control-records-0291-pg-check.sql passes and fails under each of 27 SQL
    // mutations (scripts/r41/mutate-0291-sql.py), the rollback refuses while a
    // row exists, and re-apply is clean. The owner applies it by hand.
    // USAGE-6 added 0292_orders_updated_at_indexes.sql (no table: two btree
    // indexes on orders(updated_at desc) and leafly_orders(updated_at desc)
    // so the Orders board's 15-second snapshot reads max(updated_at) from an
    // index instead of scanning both tables, the Disk IO fix). The tripwire
    // FIRED and was HONOURED: 292 .sql files, gapless. Executed against a
    // local Postgres 15 with 0001-0291 applied: scripts/recon/orders-updated-
    // at-0292-pg-check.sql passes and fails when either index is dropped, the
    // rollback drops both, and re-apply is clean. The owner applies it by hand.
    // R74 S7 added 0293_cultivera_mail_docs.sql (one table:
    // cultivera_mail_docs, one row per vendor document the stephen@ mailbox
    // harvest kept -- attached JSON / CSV / PDF / spreadsheet or the WCIA
    // Transfer Data Link JSON -- with what the site's parsers read from it;
    // the insert on (mailbox, gmail_id, doc_index) is the claim, received
    // fields are immutable, rows are never deleted, factory reset KEEPS it).
    // The tripwire FIRED and was HONOURED: 293 .sql files, gapless. Executed
    // against a local Postgres 15 with 0001-0292 applied: scripts/recon/
    // cultivera-mail-docs-0293-pg-check.sql passes, and re-apply is clean.
    // The owner applies it by hand.
    // R74 S30 added 0294_inventory_lot_menu_variant.sql (no table: two
    // nullable columns on inventory_lots, menu_source_variant_id + _source,
    // the menu SIZE each lot sells as, so a multi-size Cultivera card prices
    // per lot; a pair CHECK (both or neither, source pos_import|owner) and a
    // partial index). The tripwire FIRED and was HONOURED: 294 .sql files,
    // gapless. Executed against a local Postgres 15 with 0001-0293 applied:
    // scripts/recon/inventory-lot-menu-variant-0294-pg-check.sql passes (it
    // caught a NULL-source hole in the first CHECK), the rollback drops it
    // all, and re-apply is clean. The owner applies it by hand.
    // R74 S34 added 0295_ai_batches.sql (one table: ai_batches, one row per
    // Gemini Batch API job of product lookups with its tokens, searches and
    // estimated cost; plus lookup_job_items.batch_id, on delete set null).
    // The tripwire FIRED and was HONOURED: 295 .sql files, gapless. Executed
    // against a local Postgres 15 with 0001-0294 applied: scripts/recon/
    // ai-batches-0295-pg-check.sql passes, the rollback drops it all (and
    // re-runs clean), and re-apply is clean. The owner applies it by hand.
    // R74 S37 added 0296_lookup_item_cost.sql (no table: one nullable
    // numeric column lookup_job_items.cost_cents + a non-negative CHECK, the
    // exact per-product lookup cost for the ledger). The tripwire FIRED and
    // was HONOURED: 296 .sql files, gapless. Executed against a local
    // Postgres 15 with 0001-0295 applied: scripts/recon/lookup-item-cost-
    // 0296-pg-check.sql passes, the rollback drops it (and re-runs clean),
    // and re-apply is clean. The owner applies it by hand.
    // R74 S39 added 0297_ccrs_held_sync.sql (one table: ccrs_held_sync, the
    // records a CCRS batch held back and still owes, per env and week, plus
    // ccrs_record_held() to upsert/resolve them in one transaction). The
    // tripwire FIRED and was HONOURED: 297 .sql files, gapless. Executed
    // against a local Postgres 15 with 0001-0296 applied: scripts/recon/
    // ccrs-held-sync-0297-pg-check.sql passes, the rollback drops it, and
    // re-apply is clean. The owner applies it by hand.
    // R74 S40 added 0298_ccrs_record_copies.sql (two tables: ccrs_record_copies,
    // the CCRS data copies uploaded on the CCRS Records page, and
    // ccrs_record_copy_stage, a merge plan staged before the guarded apply;
    // read RPCs for the ledger and sent rows; ccrs_apply_record_copy(); the
    // private ccrs-records bucket). The tripwire FIRED and was HONOURED: 298
    // .sql files, gapless. Executed against a local Postgres 15 with
    // 0001-0297 applied: scripts/recon/ccrs-record-copies-0298-pg-check.sql
    // passes, the rollback drops it, and re-apply is clean. The owner
    // applies it by hand.
    // R74 S41 added 0299_ai_batch_mission_control.sql (Batch Mission Control:
    // Google's view on ai_batches, the 'lost' state, the ai_batch_events
    // message log, the one-sender lease + budget RPCs). The tripwire FIRED
    // and was HONOURED: 299 .sql files, gapless. Its scenario check is
    // scripts/recon/ai-batch-mission-control-0299-pg-check.sql. The owner
    // applies it by hand.
    // Register slice added 0300_friends_family_discount.sql (owner applies by hand; idempotent).
    // Register slice added 0301_pos_cart_adjustments.sql (owner applies by hand; idempotent).
    // Register slice added 0302_employee_product_loans.sql (owner applies by hand; idempotent).
    // PERF2 (back-office speed) added 0303_back_office_hot_path_indexes.sql and
    // 0304_prune_archived_menu_snapshots.sql (owner applies by hand; both idempotent:
    // create index if not exists + analyze; create or replace function).
    // PERF2 round 4 added 0305_latest_menu_facts.sql (owner applies by hand;
    // idempotent: create or replace of a read-only function; the app falls back
    // to the old full walk while it is not applied).
    // Phase 0.3 (G-52) added 0306_payroll_roster_includes_new_hires.sql (owner
    // applies by hand; idempotent: create or replace view only; the app does not
    // read the view, so deploying first is harmless).
    // Fix Phase 1.5 (G-42) added 0309_vendor_return_staged.sql (owner applies
    // by hand after 0308; idempotent: add column if not exists, guarded
    // constraints, create or replace functions; the app refuses to log a new
    // vendor return until it is applied, never falling back to the old
    // reduce-at-logging path).
    // Fix Phase 1.6a (G-43) added 0310_destruction_record.sql (owner applies
    // by hand after 0309; idempotent: add column if not exists only; before it is
    // applied the app still requires witness and camera and keeps them in witnessed_by).
    // Fix Phase 1.6c (G-25): recall_events, recall_event_lots, recall_event_weekly
    // Fix Phase 1.7a (G-43 req 7): destruction_evidence (append-only, KEEP, no FK to the WIPE
    // destruction_events) and the PRIVATE destruction-evidence bucket. Applied by hand after 0311.
    // Fix Phase 2.1 (G-05 / F-01-4): customer_returns.refund_paid_from +
    // refund_drawer_session_id (which drawer or the safe paid the refund), and
    // drawer_sessions.cash_sales_minor / refunds_paid_minor (the system figure).
    // Fix Phase 2.2 (G-01, owner D2): second-person count at till close
    // drawer_sessions.second_counted_by / second_count_minor / second_counted_at
    // drawer_counts count_type gains 'second'
    // Fix Phase 2.3 (G-03, owner D7/D16/D21): over/short reason columns on
    // drawer_sessions and safe_counts (columns + length checks only).
    // Fix Phase 2.6 (G-04, F-03-9): deposit bag custody columns, append-only once sealed,
    // staff write policy dropped.
    // Fix Phase 2.7b (G-02, F-00-7, F-01-8): little_safe_exchanges (append-only, KEEP,
    // manager read only) + cash_denoms_total_minor(); safe_swaps.in_denoms / out_denoms.
    // Fix Phase 2.7c (G-11, owner D17): supply_runs (cash out with two PINs, settle with
    // receipt + change, no delete, cash-out fixed, settle once; KEEP, manager read only).
    // Fix Phase 3.1 (G-16, F-04-1, owner D29 / message 6): inventory_lots shipped_qty /
    // short_reason_code / short_reason / counted_by / counted_at ("18 of 20"; columns + checks only).
    // Fix Phase 3.2a (G-17, F-04-4, owner message 7): inbound_email_log provider 'gmail',
    // message_id / source_ref / ingest_source / retry_* / resolved_* (columns + checks only).
    // Fix Phase 3.3 (F-04-23, owner Fix 3.3 message): inbound_manifest_sibling() (read-only) and
    // dismiss_duplicate_manifest re-created with the same-transfer guard widened to a sibling.
    // Fix Phase 3.4 (F-04-24, owner Fix 3.4 message): inbound_manifests invoice_total_minor /
    // invoice_adjustments / invoice_adjustments_minor / invoice_adjustments_note /
    // invoice_manual_adjustments (columns + one check only; manual credits voided, never deleted).
    // Fix Phase 4 (G-29/G-30/G-32, owner D45): noncannabis_adjustments order_id / order_line_id /
    // unit_cost_minor_units, customer_returns.noncannabis_product_id, apply_noncannabis_delta,
    // record_noncannabis_invoice, record_noncannabis_return (columns + functions, no new tables).
    // Fix Phase 5 (G-53/G-54, owner D70/D71): employees_staff_id_unique (one sign-in, one
    // employee; partial unique index only, refuses to run over duplicate links).
    // CCRS slice C1 (D-3, examiner [EXAM2 L0058]): ccrs_transfer_last_told (one read-only
    // function, no tables): what CCRS last accepted per InventoryTransfer id.
    // Fix Phase 4.1-4.3 (G-36/G-35/G-33): one counter per audit, counts via RPC, books captured per lot at first count.
    // Fix Phase 4.4b (G-38, owner D57): daily checklists (checklist_tasks, checklist_runs, checklist_ticks; KEEP, no delete).
    // Fix Phase 4.4d (G-41, owner D58): year-end full count (4 columns + guard on inventory_audit_sessions; no new table).
    // Slice A-06 (owner OD-27, OD-40): medical endorsement switch (2 columns + check + owner-only write on medical_endorsement_config; no new table).
    // Slice R-RET (owner message 10): explicit service_role grants after Supabase's 2026-10-30
    // default-privilege change (grants + service_role default privileges only; no new table).
    // Slice G-71a (owner message 12): platform_health_runs (append-only log, service_role select/insert)
    // + platform_db_contract_check (read-only grant/reachability check of the code's DB contract).
    // Slice G-71c (owner message 12): platform_money_smoke_test (one function, no tables): a daily
    // sale / return / till run as service_role that always rolls back.
    // Slice G-71d (owner message 12): platform_error_events (append-only error log, service_role
    // select/insert): server errors from instrumentation onRequestError + database refusals of the server role.
    // Fix Phase 7.1 (G-50, owner D67): destruction hold default 72 -> 0 (legal minimum),
    // saved 72 -> 0, accurate 0042 column comments (no new objects, no grant changes).
    // Slice G-75 (owner message 17): customers.imported_created_at + tax_designations (Cultivera
    // Date Created / Tax Designations), pg_trgm search indexes, customer_search_fuzzy (service_role only).
    // Slice CVL (owner interrupt 2026-11-01): customer_cultivera_loyalty (Cultivera loyalty history, RLS on,
    // service_role select/insert/update, KEPT by the reset), loyalty_ledger.import_key + unique index,
    // apply_cultivera_loyalty (service_role only).
    // Slice CVB-3 (owner request 2026-11-01): cultivera_archive_runs / cultivera_archive_files (append-only
    // provenance for the private cultivera-archive bucket), cultivera_benchmark_days (Cultivera's daily figures,
    // cents), cultivera_payback_entries (append-only build-cost ledger); all service_role only, KEPT by the reset.
    // Slice CVB-8 (owner request 2026-11-02): cultivera_history_days (Cultivera completed-order sales per Pacific
    // day, cents, cross-checked against its daily report; report history only, never the books), RLS on,
    // service_role select/insert/update, KEPT by the reset; cvb_upsert_history_days (service_role only).
    // D161 (owner request 2026-11-04): pos_sale_events event_type CHECK widened to allow offline_auth (the audit of
    // every offline PIN use); rollback restores the 0301 list and refuses while offline_auth rows exist.
    // D170 O1 (owner request 2026-11-04): pos_sale_events event_type CHECK widened to allow till_action (drawer
    // count-in / drop / swap / pop / close done offline); rollback restores the 0339 list and refuses while rows exist.
    // D170 O2/O3 (owner request 2026-11-04): pos_sale_events event_type CHECK widened to allow reversal (a same-day
    // void or a return done offline from the iPad's own sale book); rollback restores the 0340 list and refuses while rows exist.
    // D177 S6 (owner request "far more professional label builder … enterprise grade"): label_templates (saved
    // Label Studio designs, archived never deleted, one live name + one default per kind) and label_print_log
    // (append-only print history), both service_role only, KEPT by the reset; label_template_set_default.
    // D180 S3 (owner "beating the fraud triangle"): drawer_sessions.reconciled_count_minor (books / deposit / EOD use
    // it), second_count_opened_at / second_count_flags / second_count_entered_by_login, a backfill that restores the
    // closer's own count from the 'close' row, and trigger drawer_sessions_counts_immutable (closer + second counts
    // write-once). Re-verified: 343 files, all zero-padded, `sort -c` clean.
    // PERF round P1/P2 (owner 2026-11-05 "I need my back office to be lightning fast"): product_latest_facts
    // (newest facts per product key, trigger-maintained, KEPT by the reset but emptied by its own TRUNCATE
    // trigger), latest_menu_facts reads it (SECURITY INVOKER), prune_menu_version_items (bounded, service_role
    // only). Re-verified: 344 files, all zero-padded, `sort -c` clean.
    // D193 DB health B (owner 2026-11-06 "I want a healthy db always"): platform_db_vitals (read-only vital
    // signs) and platform_db_heal_stuck (ends stuck APP sessions, changes no rows), both SECURITY DEFINER with a
    // pinned search_path, service_role only. No table. Re-verified: 345 files, all zero-padded, `sort -c` clean.
    // D198 S1 (owner "the ipad should only accept whole 20 dollar amounts ... matching is essential"):
    // drawer_drops.destination / twenties_count / atm_terminal_id / device_id / recorded_via, trigger
    // drawer_drops_money_immutable (a drop's money is write-once), atm_drop_reviews (owner's append-only
    // sign-off, service_role select/insert, KEPT by the reset). Re-verified: 346 files, `sort -c` clean.
    // D198e (owner "exclude 20s from the daily deposit for use in the atm"): deposit_bags.atm_pull_* (the $20s
    // taken out of the day's deposit for the ATM, who, witness, terminal, flags, reason, ATM balance seen),
    // trigger deposit_bags_atm_pull_immutable (write-once). No new table. Re-verified: 347 files, `sort -c` clean.
    // D211 (owner "clock out for lunch, or, for an other reason"): time_punches.break_reason / break_note
    // (lunch | other, note required for other), CHECKs and an open-break index. No new table.
    // Re-verified: 348 files, `sort -c` clean.
    // D217 (owner "should we require they enter the quantities of the bills taken? ... if it's enterprise grade
    // ... add the bill quantity"): drawer_drops.bills (a safe drop's bill count), drawer_drop_bills_total, CHECK
    // drawer_drops_bills_shape (bills = amount, safe only), bills added to the write-once money trigger. No new
    // table. Re-verified: 349 files, `sort -c` clean.
    // D220 S1 (owner "can you help me finish merging all the vendors"): vendors.merged_into_id / merged_at,
    // vendor_survivor_id, vendor_repoint_references (every vendor FK from the catalog; money tables reported, never
    // moved), merge_vendors_v2, trigger trg_vendor_follow_merge, sweep_merged_vendor_rows. No new table.
    // Re-verified: 350 files, `sort -c` clean.
    // D220 S3 (owner "tag and label and catalog everything so it is easy to match images to product cards"):
    // kb_crawl_campaigns, kb_crawl_sites, kb_crawl_pages, kb_crawl_images, vendor_website_candidates (service role
    // only, RLS on) + harvest tier caps 1..120. Re-verified: 351 files, `sort -c` clean.
    // D221 M1+M2 (owner "archive the duplicates ... a smarter, better way to utilize the one image for multiple
    // products"): media_assets provenance / AI / SEO / dedupe / search columns, media_canonicalize,
    // media_backfill_provenance, media_auto_publish, media_search, media_library_health, unique live content_hash,
    // new table media_ai_runs (service role only, RLS on). Re-verified: 352 files, `sort -c` clean.
    // D221 M3+M4 (owner "please work on the next two slices"): media_backfill_vendor_links (seller folder code,
    // seller tag, harvested title), media_vendor_tag, media_resolve_vendor follows merges, media_ai_runs lease /
    // follow_new / token columns, media_assets.reviewed_by / reviewed_at. No new table. Re-verified: 353 files,
    // `sort -c` clean.
    // D221 M5-M8 (owner "Please finish the last slices of work to be done now"): media_set_auto_publish (undo /
    // redo), media_auto_publish skips undone rows, media_similar, media_search_summary, health tiles, new tables
    // media_collections, media_collection_items, media_search_log (service role only, RLS on). Re-verified: 354
    // files, `sort -c` clean.
    // D224 (owner "one image per website category ... automatically shows on all cards in that category"): new
    // table menu_card_fallback_images (service role only, RLS on). Re-verified: 355 files, `sort -c` clean.
    // D225 (owner "add many fallback images to the categories"): menu_card_fallback_images gets an id primary key
    // and sort_order (many pictures per category). No new table. Re-verified: 356 files, `sort -c` clean.
    // D228 (owner "help me apply the success message so the system recognizes it"): ccrs_reopen_mail (a set-aside
    // email back to new, with a reason), ccrs_adopt_handmade_file, three reopen history columns on
    // ccrs_mail_messages. No new table. Re-verified: 357 files, `sort -c` clean.
    // D226 (owner "thousands of orders in history ... I'm sure we have not had that many online orders"):
    // 0358 orders_board_snapshot(p_source) counts online orders or register sales; 0359 relabels register sales
    // origin greenway -> register, new table orders_origin_backfill_0359 (service role only, RLS on, the exact
    // rollback list). Renumbered from 0357/0358 after D228 took 0357. Re-verified: 359 files, `sort -c` clean.
    // D232 M-4 (owner "Q2: yes, owner only and reason"): 0360 merch_designs, the server-saved Merch Studio
    // designs with the sample approval (service role only, RLS on), and merch-files accepts PNG/JPEG/WebP/SVG.
    // Re-verified: 360 files, `sort -c` clean.
    // D232 M-7 (owner "I want to build all things, serious to not serious"): 0361 merch_alerts, the
    // greenwaymerch.com owner-alerts inbox with Acknowledge (service role only, RLS on, no FK).
    // Re-verified: 361 files, `sort -c` clean.
    // D237 N-2 (owner "I approve all from serious to small along with your recommendations"): 0362
    // newsletter_send_recipients, the per-address queue for newsletter broadcasts in batches of 100 (service
    // role only, RLS on, no FK, emptied with newsletter_sends by a TRUNCATE trigger); newsletter_sends gets
    // claimed_at and the 'sending' status. Re-verified: 362 files, `sort -c` clean.
    // D237 N-3 (owner "I approve all from serious to small along with your recommendations"): 0363
    // newsletter_approvals, the Sunday approval per newsletter post (service role only, RLS on, FK only to
    // blog_posts), and content_schedule accepts target_kind 'blog_post'. Re-verified: 363 files, `sort -c` clean.
    // D242 (owner "please build the fetcher so it is respectful with its scraping"): 0364 budalerts_brand_links,
    // budalerts_brand_snapshots, budalerts_menu_items, budalerts_fetch_state (service role only, RLS on, FKs only to
    // vendors, media_assets and each other). Re-verified: 364 files, `sort -c` clean.
    // D244 R-4 (owner "please use your expert judgement to implement this properly, the right way, not the easy
    // way"): 0365 media_embeddings, the semantic photo search index (service role only, RLS on, FK only to
    // media_assets); pgvector column + HNSW only where the extension is available. Re-verified: 365 files.
    // D247 (owner "we have to speed it up so a button click does not hold us back"): 0366 media_search_fast,
    // same results (md5-identical on live queries) but an indexed candidate UNION instead of scoring every row;
    // one GIN trigram index on visible_text + ai_caption. Re-verified: 366 files.
    // D248 S4 (owner "I just want to take the hours worked and calculate all things employee payroll for me to
    // compare with sage"): 0367 payroll_sage_comparisons, the Sage amounts typed in per pay period (service role
    // only, RLS on, FK only to pay_periods). Re-verified: 367 files.
    // D250 S3 (owner "please get these records in the system along with the last set I uploaded earlier"): 0368
    // ccrs_delivery_loads + ccrs_delivery_stage + ccrs_apply_delivery, the guarded load of the examiner delivery on
    // top of the 9/18 seed (service role only, RLS on). Re-verified: 368 files.
    // D253 (owner "I will log in, and then you can upload the three batches, waiting for each email response
    // before uploading the next set"): 0369 ccrs_uploader_devices + ccrs_upload_runs + ccrs_upload_run_files, the
    // assisted CCRS uploader (service role only, RLS on; one active run, one file in flight). Re-verified: 369 files.
    // D263 S8 (owner "saved print designs ... a new DB table is fine"): 0370 print_designs, Print Studio pieces and
    // templates (service role only, RLS on, rev compare-and-set). Re-verified: 370 files.
    // OI-ACC S3: 0371 noncannabis_types, the shared Other Inventory type registry (service role only, RLS on,
    // archive never delete). Re-verified: 371 files.
    // D288 (owner "changing the label maker from the rollo to this new one, Brother QL-1110NWBC"): 0372
    // re-points equipment row PRN-LABEL-01 at the Brother (data-only UPDATE, idempotent). Re-verified: 372 files.
    // D289 (owner "I want to use the pi for this"): 0373 label_printer_settings + label_print_jobs, the Brother
    // direct-print queue the shop Pi polls (RLS on, staff read). Re-verified: 373 files.
    // COMP C1: 0374 sales_competitions.
    // DEDUPE V1: 0375 merge_brands + vendorless deliveries assigned + live duplicate vendors/brands combined.
    // DEDUPE V2: 0376 My Weed Bunny -> Pastime Brands, Pasttime -> Pastime (guarded merges).
    // BK1: 0382 opens 2026-2027 GL periods + the owner-approved POS-SALE template (sales/COGS post).
    expect(listed[listed.length - 1]).toBe("0406_shop_card_payments.sql"); // GW-053 shop card
    expect(listed[listed.length - 2]).toBe("0405_reconcile_by_month_end.sql"); // GW-039 statements
    expect(listed[listed.length - 3]).toBe("0404_sage_records.sql"); // I-02 Sage reports as rows
    expect(listed[listed.length - 4]).toBe("0403_year_end_step.sql"); // GW-134 start the 2027 books
    expect(listed[listed.length - 5]).toBe("0402_job_last_runs.sql"); // GW-116 job run times
    expect(listed[listed.length - 6]).toBe("0401_lunch_choices.sql"); // GW-155 lunch choices
    expect(listed[listed.length - 7]).toBe("0400_tip_switch.sql"); // GW-154 tip switch
    expect(listed[listed.length - 8]).toBe("0399_tax_records.sql"); // TAX-1 past tax returns
    expect(listed[listed.length - 9]).toBe("0398_dated_pay_rates.sql"); // GW-140 raises with a start day
    expect(listed[listed.length - 10]).toBe("0397_pay_extra_lines.sql"); // GW-102 bonuses and holiday pay
    expect(listed[listed.length - 11]).toBe("0396_pairs_and_card_matching.sql"); // GW-114 GW-113
    expect(listed[listed.length - 12]).toBe("0395_correct_after_reversal.sql"); // GW-109 GW-119
    expect(listed[listed.length - 13]).toBe("0394_write_locks.sql"); // GW-072 and its family
    expect(listed[listed.length - 14]).toBe("0393_entry_attachments.sql"); // GAPS-1 C: receipts kept with entries. 0392: security lockdown. BA-15: owner discards a DRAFT with a reason; posted entries still only reversed
    expect(listed[listed.length - 15]).toBe("0392_security_lockdown.sql"); // staff-readable employee data closed
    expect(listed[listed.length - 16]).toBe("0391_discard_draft.sql"); // BA-15
    expect(listed[listed.length - 17]).toBe("0390_payroll_rate_notices.sql"); // BA-13: ESD and L&I rate notices, one row per revision, never edited (service role only)
    expect(listed[listed.length - 18]).toBe("0389_shop_duties.sql"); // D-LIST-2 S5: My day shop duties, check-offs, supply requests (no deletes, RLS on)
    expect(listed[listed.length - 19]).toBe("0388_owner_master_pin.sql"); // Owner master PIN: owner may fill both seats of a two-person step
    expect(listed[listed.length - 20]).toBe("0387_pos_scan_events.sql"); // register-scan-fixes A: register scan log (append-only, 180-day prune)
    expect(listed[listed.length - 21]).toBe("0386_gl_atm_settle_template.sql"); // ATM-AP ATM-SETTLE template (owner: auto-post ATM activity). Was 0385 BK5 factory reset locked (owner, live trading)
    expect(listed[listed.length - 22]).toBe("0385_lock_factory_reset.sql"); // BK5 factory reset locked (owner, live trading)
    expect(listed[listed.length - 23]).toBe("0384_gl_cash_templates.sql"); // BK3 cash-event templates (A-03/C-01/C-02)
    expect(listed[listed.length - 24]).toBe("0383_gl_purchase_template.sql"); // BK2 PURCHASE template (three-way matched)
    expect(listed[listed.length - 25]).toBe("0382_gl_open_periods_and_pos_sale_template.sql");
    expect(listed[listed.length - 26]).toBe("0381_bo_tax_rates.sql"); // B&O retailing + service (ATM) rates on tax_settings
    expect(listed[listed.length - 27]).toBe("0380_payroll_sage_parity.sql"); // PS1 payroll/Sage parity
    expect(listed[listed.length - 28]).toBe("0379_wa_quarter_compare.sql"); // WA1 WA quarterly comparisons
    expect(listed[listed.length - 29]).toBe("0378_sage_agent.sql"); // A2 Sage agent devices + jobs
    expect(listed[listed.length - 30]).toBe("0377_sage_bridge.sql"); // SB1 Sage Bridge schema
    expect(listed[listed.length - 31]).toBe("0376_pastime_dedupe.sql");
    expect(listed[listed.length - 32]).toBe("0375_vendor_brand_dedupe.sql");
    expect(listed[listed.length - 33]).toBe("0374_sales_competitions.sql");
    expect(listed[listed.length - 34]).toBe("0373_label_direct_print.sql");
    expect(listed[listed.length - 35]).toBe("0372_brother_label_printer.sql");
    expect(listed[listed.length - 36]).toBe("0371_noncannabis_types.sql");
    expect(listed[listed.length - 37]).toMatch(/^0370_/);
    expect(listed[listed.length - 37]).toBe("0370_print_designs.sql");
    expect(listed[listed.length - 38]).toMatch(/^0369_/);
    expect(listed[listed.length - 38]).toBe("0369_ccrs_auto_upload.sql");
    expect(listed[listed.length - 39]).toMatch(/^0368_/);
    expect(listed[listed.length - 39]).toBe("0368_ccrs_delivery_loads.sql");
    expect(listed[listed.length - 40]).toMatch(/^0367_/);
    expect(listed[listed.length - 40]).toBe("0367_payroll_sage_compare.sql");
    expect(listed[listed.length - 41]).toMatch(/^0366_/);
    expect(listed[listed.length - 41]).toBe("0366_media_search_fast.sql");
    expect(listed[listed.length - 42]).toMatch(/^0365_/);
    expect(listed[listed.length - 42]).toBe("0365_media_embeddings.sql");
    expect(listed[listed.length - 43]).toMatch(/^0364_/);
    expect(listed[listed.length - 43]).toBe("0364_budalerts_menus.sql");
    expect(listed[listed.length - 44]).toMatch(/^0363_/);
    expect(listed[listed.length - 44]).toBe("0363_newsletter_approvals_blog_schedule.sql");
    expect(listed[listed.length - 45]).toMatch(/^0362_/);
    expect(listed[listed.length - 45]).toBe("0362_newsletter_send_recipients.sql");
    expect(listed[listed.length - 46]).toMatch(/^0361_/);
    expect(listed[listed.length - 46]).toBe("0361_merch_alerts.sql");
    expect(listed[listed.length - 47]).toMatch(/^0360_/);
    expect(listed[listed.length - 47]).toBe("0360_merch_designs.sql");
    expect(listed[listed.length - 48]).toMatch(/^0359_/);
    expect(listed[listed.length - 48]).toBe("0359_orders_register_origin_backfill.sql");
    expect(listed[listed.length - 49]).toMatch(/^0358_/);
    expect(listed[listed.length - 49]).toBe("0358_orders_board_snapshot_source.sql");
    expect(listed[listed.length - 50]).toMatch(/^0357_/);
    expect(listed[listed.length - 50]).toBe("0357_ccrs_adopt_and_reopen.sql");
    expect(listed[listed.length - 51]).toMatch(/^0356_/);
    expect(listed[listed.length - 51]).toBe("0356_menu_card_fallback_many.sql");
    expect(listed[listed.length - 52]).toMatch(/^0355_/);
    expect(listed[listed.length - 52]).toBe("0355_menu_card_fallback_images.sql");
    expect(listed[listed.length - 53]).toMatch(/^0354_/);
    expect(listed[listed.length - 53]).toBe("0354_media_library_m5_m8.sql");
    expect(listed[listed.length - 54]).toMatch(/^0353_/);
    expect(listed[listed.length - 54]).toBe("0353_media_library_m3_m4.sql");
    expect(listed[listed.length - 55]).toMatch(/^0352_/);
    expect(listed[listed.length - 55]).toBe("0352_media_library_v2.sql");
    expect(listed[listed.length - 56]).toMatch(/^0351_/);
    expect(listed[listed.length - 56]).toBe("0351_kb_crawl_campaigns.sql");
    expect(listed[listed.length - 57]).toMatch(/^0350_/);
    expect(listed[listed.length - 57]).toBe("0350_vendor_merge_v2.sql");
    expect(listed[listed.length - 58]).toMatch(/^0349_/);
    expect(listed[listed.length - 58]).toBe("0349_drawer_drop_bills.sql");
    expect(listed[listed.length - 59]).toMatch(/^0348_/);
    expect(listed[listed.length - 59]).toBe("0348_time_punch_breaks.sql");
    expect(listed[listed.length - 60]).toMatch(/^0347_/);
    expect(listed[listed.length - 60]).toBe("0347_deposit_bag_atm_pull.sql");
    expect(listed[listed.length - 61]).toMatch(/^0346_/);
    expect(listed[listed.length - 61]).toBe("0346_atm_cash_drops.sql");
    expect(listed[listed.length - 62]).toMatch(/^0345_/);
    expect(listed[listed.length - 62]).toBe("0345_db_vitals.sql");
    expect(listed[listed.length - 63]).toMatch(/^0344_/);
    expect(listed[listed.length - 63]).toBe("0344_menu_copy_retention.sql");
    expect(listed[listed.length - 64]).toMatch(/^0343_/);
    expect(listed[listed.length - 64]).toBe("0343_drawer_count_integrity.sql");
    expect(listed[listed.length - 65]).toMatch(/^0342_/);
    expect(listed[listed.length - 65]).toBe("0342_label_studio.sql");
    expect(listed[listed.length - 66]).toMatch(/^0341_/);
    expect(listed[listed.length - 66]).toBe("0341_pos_offline_reversal.sql");
    expect(listed[listed.length - 67]).toMatch(/^0340_/);
    expect(listed[listed.length - 67]).toBe("0340_pos_offline_till.sql");
    expect(listed[listed.length - 68]).toMatch(/^0339_/);
    expect(listed[listed.length - 68]).toBe("0339_pos_offline_auth.sql");
    expect(listed[listed.length - 69]).toMatch(/^0338_/);
    expect(listed[listed.length - 69]).toBe("0338_cultivera_history_days.sql");
    expect(listed[listed.length - 70]).toMatch(/^0337_/);
    expect(listed[listed.length - 70]).toBe("0337_cultivera_benchmark_archive.sql");
    expect(listed[listed.length - 71]).toMatch(/^0336_/);
    expect(listed[listed.length - 71]).toBe("0336_cultivera_loyalty_import.sql");
    expect(listed[listed.length - 72]).toMatch(/^0335_/);
    expect(listed[listed.length - 72]).toBe("0335_customer_search.sql");
    expect(listed[listed.length - 73]).toMatch(/^0334_/);
    expect(listed[listed.length - 73]).toBe("0334_destruction_hold_legal_minimum.sql");
    expect(listed[listed.length - 74]).toMatch(/^0333_/);
    expect(listed[listed.length - 74]).toBe("0333_platform_error_events.sql");
    expect(listed[listed.length - 75]).toMatch(/^0332_/);
    expect(listed[listed.length - 75]).toBe("0332_money_path_smoke_test.sql");
    expect(listed[listed.length - 76]).toMatch(/^0331_/);
    expect(listed[listed.length - 76]).toBe("0331_platform_health.sql");
    expect(listed[listed.length - 77]).toMatch(/^0330_/);
    expect(listed[listed.length - 77]).toBe("0330_service_role_grants.sql");
    expect(listed[listed.length - 78]).toMatch(/^0329_/);
    expect(listed[listed.length - 78]).toBe("0329_medical_endorsement_switch.sql");
    expect(listed[listed.length - 79]).toMatch(/^0328_/);
    expect(listed[listed.length - 79]).toBe("0328_full_count.sql");
    expect(listed[listed.length - 80]).toMatch(/^0327_/);
    expect(listed[listed.length - 80]).toBe("0327_daily_checklists.sql");
    expect(listed[listed.length - 81]).toMatch(/^0326_/);
    expect(listed[listed.length - 81]).toBe("0326_audit_count_integrity.sql");
    expect(listed[listed.length - 82]).toMatch(/^0325_/);
    expect(listed[listed.length - 82]).toBe("0325_ccrs_transfer_last_told.sql");
    expect(listed[listed.length - 83]).toMatch(/^0324_/);
    expect(listed[listed.length - 83]).toBe("0324_employee_sign_in_link_unique.sql");
    expect(listed[listed.length - 84]).toMatch(/^0323_/);
    expect(listed[listed.length - 84]).toBe("0323_noncannabis_register.sql");
    expect(listed[listed.length - 85]).toMatch(/^0322_/);
    expect(listed[listed.length - 85]).toBe("0322_invoice_adjustments.sql");
    expect(listed[listed.length - 86]).toMatch(/^0321_/);
    expect(listed[listed.length - 86]).toBe("0321_inbound_sibling_dismiss.sql");
    expect(listed[listed.length - 87]).toMatch(/^0320_/);
    expect(listed[listed.length - 87]).toBe("0320_inbound_email_reconcile.sql");
    expect(listed[listed.length - 88]).toMatch(/^0319_/);
    expect(listed[listed.length - 88]).toBe("0319_intake_counted_short.sql");
    expect(listed[listed.length - 89]).toMatch(/^0318_/);
    expect(listed[listed.length - 89]).toBe("0318_supply_runs.sql");
    expect(listed[listed.length - 90]).toMatch(/^0317_/);
    expect(listed[listed.length - 90]).toBe("0317_little_safe_exchanges.sql");
    expect(listed[listed.length - 91]).toMatch(/^0316_/);
    expect(listed[listed.length - 91]).toBe("0316_deposit_bag_custody.sql");
    expect(listed[listed.length - 92]).toMatch(/^0315_/);
    expect(listed[listed.length - 92]).toBe("0315_over_short_reasons.sql");
    expect(listed[listed.length - 93]).toMatch(/^0314_/);
    expect(listed[listed.length - 93]).toBe("0314_drawer_second_count.sql");
    expect(listed[listed.length - 94]).toMatch(/^0313_/);
    expect(listed[listed.length - 94]).toBe("0313_drawer_cash_refunds.sql");
    expect(listed[listed.length - 95]).toMatch(/^0312_/);
    expect(listed[listed.length - 95]).toBe("0312_destruction_evidence.sql");
    expect(listed[listed.length - 96]).toMatch(/^0311_/);
    expect(listed[listed.length - 96]).toBe("0311_recall_events.sql");
    expect(listed[listed.length - 97]).toMatch(/^0310_/);
    expect(listed[listed.length - 97]).toBe("0310_destruction_record.sql");
    expect(listed[listed.length - 98]).toMatch(/^0309_/);
    expect(listed[listed.length - 98]).toBe("0309_vendor_return_staged.sql");
    // Fix Phase 1.4 (G-44) added 0308_customer_return_held_stock.sql
    // Fix Phase 1.3 (G-28) added 0307_destruction_previous_lot_status.sql
    // (owner applies by hand; idempotent: add column if not exists + a guarded
    // check constraint; the app degrades safely before it is applied).
    expect(listed[listed.length - 99]).toMatch(/^0308_/);
    expect(listed[listed.length - 99]).toBe("0308_customer_return_held_stock.sql");
    expect(listed[listed.length - 100]).toMatch(/^0307_/);
    expect(listed[listed.length - 100]).toBe("0307_destruction_previous_lot_status.sql");
    expect(listed[listed.length - 101]).toMatch(/^0306_/);
    expect(listed[listed.length - 101]).toBe("0306_payroll_roster_includes_new_hires.sql");
    expect(listed[listed.length - 102]).toMatch(/^0305_/);
    expect(listed[listed.length - 102]).toBe("0305_latest_menu_facts.sql");
    expect(listed[listed.length - 103]).toMatch(/^0304_/);
    expect(listed[listed.length - 103]).toBe("0304_prune_archived_menu_snapshots.sql");
    expect(listed[listed.length - 104]).toMatch(/^0303_/);
    expect(listed[listed.length - 104]).toBe("0303_back_office_hot_path_indexes.sql");
    expect(listed[listed.length - 105]).toMatch(/^0302_/);
    expect(listed[listed.length - 105]).toBe("0302_employee_product_loans.sql");
    expect(listed[listed.length - 106]).toMatch(/^0301_/);
    expect(listed[listed.length - 106]).toBe("0301_pos_cart_adjustments.sql");
    expect(listed[listed.length - 107]).toMatch(/^0300_/);
    expect(listed[listed.length - 107]).toBe("0300_friends_family_discount.sql");
    expect(listed[listed.length - 108]).toMatch(/^0299_/);
    expect(listed[listed.length - 108]).toBe("0299_ai_batch_mission_control.sql");
    expect(listed[listed.length - 109]).toMatch(/^0298_/);
    expect(listed[listed.length - 109]).toBe("0298_ccrs_record_copies.sql");
    expect(listed[listed.length - 110]).toMatch(/^0297_/);
    expect(listed[listed.length - 110]).toBe("0297_ccrs_held_sync.sql");
    expect(listed[listed.length - 111]).toMatch(/^0296_/);
    expect(listed[listed.length - 111]).toBe("0296_lookup_item_cost.sql");
    expect(listed[listed.length - 112]).toMatch(/^0295_/);
    expect(listed[listed.length - 112]).toBe("0295_ai_batches.sql");
    expect(listed[listed.length - 113]).toMatch(/^0294_/);
    expect(listed[listed.length - 113]).toBe("0294_inventory_lot_menu_variant.sql");
    expect(listed[listed.length - 114]).toMatch(/^0293_/);
    expect(listed[listed.length - 114]).toBe("0293_cultivera_mail_docs.sql");
    expect(listed[listed.length - 115]).toMatch(/^0292_/);
    expect(listed[listed.length - 115]).toBe("0292_orders_updated_at_indexes.sql");
    expect(listed[listed.length - 116]).toMatch(/^0291_/);
    expect(listed[listed.length - 116]).toBe("0291_ach_control_records.sql");
    expect(listed[listed.length - 117]).toBe("0290_ach_notice_mail.sql");
    expect(listed[listed.length - 118]).toBe("0289_ach_bank_watch.sql");
    expect(listed[listed.length - 119]).toBe("0288_ach_annual_reviews.sql");
    expect(listed[listed.length - 120]).toMatch(/^0287_/);
    // Exact name, not just a prefix (S08 mutation M58: a loosened prefix
    // regex such as /^023[56]_/ still passed while the file was last).
    expect(listed[listed.length - 120]).toBe("0287_ach_timberland_comms_notices.sql");
    expect(listed[listed.length - 121]).toBe("0286_ccrs_inventory_last_told.sql");
    expect(listed[listed.length - 122]).toBe("0285_ccrs_inventory_transfer.sql");
    expect(listed[listed.length - 123]).toBe("0284_ccrs_settle_uncertain.sql");
    expect(listed[listed.length - 124]).toBe("0283_ccrs_sale_slice.sql");
    expect(listed[listed.length - 125]).toBe("0282_ccrs_mail_messages.sql");
    expect(listed[listed.length - 126]).toBe("0281_merch_print_files_bucket.sql");
    expect(listed[listed.length - 127]).toBe("0280_website_web_vitals.sql");
    expect(listed[listed.length - 128]).toBe("0279_product_image_memory.sql");
    expect(listed[listed.length - 129]).toBe("0278_ofac_screening.sql");
    expect(listed[listed.length - 130]).toBe("0277_ach_timberland_comms.sql");
    expect(listed[listed.length - 131]).toBe("0276_ach_file_funding_confirm.sql");
    expect(listed[listed.length - 132]).toBe("0275_ach_prenote_timberland_wait.sql");
    expect(listed[listed.length - 133]).toBe("0274_ach_file_bank_steps.sql");
    expect(listed[listed.length - 134]).toBe("0273_ach_files.sql");
    expect(listed[listed.length - 135]).toBe("0272_ach_company_timberland_confirmed.sql");
    expect(listed[listed.length - 136]).toBe("0271_ach_owner_authority.sql");
    expect(listed[listed.length - 137]).toBe("0270_intake_card_aliases.sql");
    expect(listed[listed.length - 138]).toBe("0269_product_tags.sql");
    expect(listed[listed.length - 139]).toBe("0268_home_slide_advanced_click_events.sql");
    expect(listed[listed.length - 140]).toBe("0267_content_schedule_releases.sql");
    expect(listed[listed.length - 141]).toBe("0266_media_blur_placeholder.sql");
    expect(listed[listed.length - 142]).toBe("0265_media_bucket_video_large_uploads.sql");
    expect(listed[listed.length - 143]).toBe("0264_loyalty_consent_text.sql");
    expect(listed[listed.length - 144]).toBe("0263_ach_operations.sql");
    expect(listed[listed.length - 145]).toBe("0262_vendor_ach_esign.sql");
    expect(listed[listed.length - 146]).toBe("0261_ach_esign.sql");
    expect(listed[listed.length - 147]).toBe("0260_ach_document_intake.sql");
    expect(listed[listed.length - 148]).toBe("0259_vendor_vault_change_control.sql");
    expect(listed[listed.length - 149]).toBe("0258_ach_authorizations.sql");
    expect(listed[listed.length - 150]).toBe("0257_delivery_brand.sql");
    expect(listed[listed.length - 151]).toBe("0256_testing_labs.sql");
    expect(listed[listed.length - 152]).toBe("0255_inbound_dedupe.sql");
    expect(listed[listed.length - 153]).toBe("0254_menu_item_effects_aroma.sql");
    expect(listed[listed.length - 154]).toBe("0253_inventory_expiry_rules.sql");
    expect(listed[listed.length - 155]).toBe("0252_lab_coa_extract.sql");
    expect(listed[listed.length - 156]).toBe("0251_wa_total_thc_cbd_repair.sql");
    expect(listed[listed.length - 157]).toBe("0250_obligation_waivers.sql");
    expect(listed[listed.length - 158]).toBe("0249_ccrs_upload_lifecycle.sql");
    expect(listed[listed.length - 159]).toBe("0248_ccrs_outbox.sql");
    expect(listed[listed.length - 160]).toBe("0247_ccrs_ledger.sql");
    expect(listed[listed.length - 161]).toBe("0246_ccrs_lot_external_id_passthrough.sql");
    expect(listed[listed.length - 162]).toBe("0245_manifest_invoice_number_detected.sql");
    expect(listed[listed.length - 163]).toBe("0244_intake_lot_received_date_strain_type_backfill.sql");
    expect(listed[listed.length - 164]).toBe("0243_master_suggestions_v2.sql");
    expect(listed[listed.length - 165]).toBe("0242_lookup_jobs.sql");
    expect(listed[listed.length - 166]).toBe("0241_inventory_lot_pos_potency.sql");
    expect(listed[listed.length - 167]).toBe("0240_factory_reset_scales.sql");
    expect(listed[listed.length - 168]).toBe("0239_intake_merge_decisions.sql");
    expect(listed[listed.length - 169]).toBe("0238_factory_reset_reaches_every_guard.sql");
    expect(listed[listed.length - 170]).toBe("0237_fact_review_for_versions.sql");

    // STRENGTHENED in 18-0: pinning only the last filename lets a slice bump
    // this line while leaving a hole earlier in the sequence. The numbers must
    // also be GAPLESS and start at 0001 — a skipped number means a migration
    // was written, referenced in code, and never committed, which presents at
    // runtime as the missing-column ladder swallowing an error exactly the way
    // 0216 did on order_lines.
    const asInts = listed.map((f) => Number(f.slice(0, 4)));
    expect(asInts[0]).toBe(1);
    for (let i = 1; i < asInts.length; i += 1) {
      expect(asInts[i]).toBe(asInts[i - 1] + 1);
    }

    // The duplicate-number check above, enforced rather than merely recorded:
    // two files numbered 0216 would still sort cleanly and still be padded, so
    // only this assertion can see it.
    const numbers = listed.map((f) => f.slice(0, 4));
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it("every filename is zero-padded, which is WHY a string sort is safe", () => {
    // If a file were ever named `195_x.sql` instead of `0195_x.sql`, a string
    // sort would put it before `0001`, and the whole ordering guarantee above
    // would be quietly wrong while still looking sorted.
    for (const f of migrationFilesInOrder(MIGRATIONS_DIR)) {
      expect(f).toMatch(/^\d{4}_/);
    }
  });
});

// ===========================================================================
describe("the error translator names the real cause, not the literal one", () => {
  it("recognises Michael's exact error", () => {
    const hint = explainRelationError('ERROR:  relation "a" does not exist');
    expect(hint).not.toBeNull();
    expect(hint).toContain("English word");
    expect(hint).toContain("Re-send the WHOLE file");
  });

  it("tells the reader the FILE is probably fine, because it was", () => {
    // This is the sentence that would have saved the afternoon. Postgres says
    // "relation a does not exist", which sends you hunting for a missing table.
    // The actual cause is prose reaching the parser.
    const hint = explainRelationError('relation "a" does not exist');
    expect(hint).toContain("migration file itself is probably fine");
    expect(hint?.toLowerCase()).toContain("transport");
  });

  it("fires for the other English words a lost comment marker can strand", () => {
    // 0195 has eight comment lines ending in a bare "a", plus others ending in
    // "the", "not", "is". Any of them can land in a table slot.
    for (const w of ["a", "an", "the", "it", "is", "this", "that", "not", "of", "to"]) {
      expect(explainRelationError(`relation "${w}" does not exist`), w).not.toBeNull();
    }
  });

  it("is case-insensitive about the word, since Postgres echoes what it got", () => {
    expect(explainRelationError('relation "A" does not exist')).not.toBeNull();
    expect(explainRelationError('RELATION "The" DOES NOT EXIST')).not.toBeNull();
  });

  // ---- the negative controls (rule 15a). A translator that fires on
  // everything is a translator that says nothing. -------------------------
  it("stays SILENT for a genuinely missing table, which is a real bug", () => {
    // This is the case where Postgres's own message is the right one and an
    // "it's probably your clipboard" hint would actively mislead.
    expect(explainRelationError('relation "employee_pay" does not exist')).toBeNull();
    expect(explainRelationError('relation "public.employees" does not exist')).toBeNull();
    expect(explainRelationError('relation "gl_payroll_labor_roles" does not exist')).toBeNull();
  });

  it("stays silent for errors that are not about relations at all", () => {
    expect(explainRelationError('syntax error at or near "the"')).toBeNull();
    expect(explainRelationError("permission denied for table employees")).toBeNull();
    expect(explainRelationError("")).toBeNull();
  });

  it("does not fire on a table whose name merely CONTAINS an English word", () => {
    // "a_ledger" contains "a"; "the_books" contains "the". Substring matching
    // here would produce a confident, wrong explanation.
    expect(explainRelationError('relation "a_ledger" does not exist')).toBeNull();
    expect(explainRelationError('relation "the_books" does not exist')).toBeNull();
    expect(explainRelationError('relation "data" does not exist')).toBeNull();
  });
});
