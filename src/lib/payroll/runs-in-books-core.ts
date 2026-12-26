/**
 * src/lib/payroll/runs-in-books-core.ts   (GW-143)   PURE
 *
 * The one answer to "does this payroll count?". Every tax return, the
 * year-to-date totals and the payments page use it, so they cannot disagree.
 *
 * A run counts when it has an entry in the books and that entry was not
 * reversed. An entry still waiting for approval counts, because the next check
 * is worked out on top of it, but the screens say it is waiting.
 */
export type RunFact = {
  readonly id: string;
  readonly pay_date: string;
  readonly status: string;
  readonly label: string | null;
  readonly entry_count: number;
  readonly gl_journal_id: string | null;
};

export type LeftOutRun = { readonly id: string; readonly payDate: string; readonly label: string; readonly why: string };

export type SortedRuns = {
  /** Oldest payday first. */
  readonly counted: readonly RunFact[];
  /** Has people on it but is not in the books. Never silently dropped. */
  readonly leftOut: readonly LeftOutRun[];
  /** Counted, but the owner has not approved the entry yet. */
  readonly waiting: readonly LeftOutRun[];
  readonly voided: number;
};

export function sortRuns(runs: readonly RunFact[], entryStatus: ReadonlyMap<string, string>): SortedRuns {
  const counted: RunFact[] = [];
  const leftOut: LeftOutRun[] = [];
  const waiting: LeftOutRun[] = [];
  let voided = 0;
  const ordered = [...runs].sort((a, b) => a.pay_date.localeCompare(b.pay_date) || a.id.localeCompare(b.id));
  for (const r of ordered) {
    if (r.status === "void") {
      voided += 1;
      continue;
    }
    const note = (why: string): LeftOutRun => ({ id: r.id, payDate: r.pay_date, label: r.label?.trim() || `Payday ${r.pay_date}`, why });
    const entry = r.gl_journal_id === null ? null : (entryStatus.get(r.gl_journal_id) ?? null);
    if (entry !== null && entry !== "reversed") {
      counted.push(r);
      if (entry === "draft") waiting.push(note("its entry is waiting for your approval"));
      continue;
    }
    // A blank form with nobody on it is not a payroll.
    if (r.entry_count === 0 && r.status === "draft" && r.gl_journal_id === null) continue;
    leftOut.push(
      note(
        entry === "reversed"
          ? "its entry was reversed"
          : r.status === "draft"
            ? "it was saved but never posted to the books"
            : "its bank file was made but it was never posted to the books",
      ),
    );
  }
  return { counted, leftOut, waiting, voided };
}

export function __runRunsInBooksTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (name: string, cond: boolean) => {
    if (cond) passed += 1;
    else {
      failed += 1;
      console.error(`runs-in-books-core FAILED: ${name}`);
    }
  };
  const run = (id: string, over: Partial<RunFact> = {}): RunFact => ({ id, pay_date: "2027-01-08", status: "draft", label: null, entry_count: 3, gl_journal_id: null, ...over });
  const entries = new Map([["posted", "posted"], ["draft", "draft"], ["gone", "reversed"]]);
  const s = sortRuns(
    [
      run("late", { pay_date: "2027-01-22", gl_journal_id: "posted" }),
      run("wait", { gl_journal_id: "draft" }),
      run("undone", { gl_journal_id: "gone" }),
      run("saved"),
      run("sent", { status: "file_generated" }),
      run("blank", { entry_count: 0 }),
      run("void", { status: "void", gl_journal_id: "gone" }),
      run("lost", { gl_journal_id: "not-found" }),
    ],
    entries,
  );
  ok("counts posted and waiting, oldest first", s.counted.map((r) => r.id).join() === "wait,late");
  ok("waiting is named", s.waiting.length === 1 && s.waiting[0].id === "wait");
  ok("saved, reversed, sent and lost are left out by name", s.leftOut.map((r) => r.id).join() === "lost,saved,sent,undone");
  ok("each says why", s.leftOut.find((r) => r.id === "undone")?.why === "its entry was reversed" && (s.leftOut.find((r) => r.id === "sent")?.why ?? "").includes("bank file"));
  ok("void is counted as void only", s.voided === 1);
  ok("a blank form is ignored", !s.leftOut.some((r) => r.id === "blank"));
  ok("a run with no name uses its payday", s.waiting[0].label === "Payday 2027-01-08");
  // Post, reverse, post again: the run points at the new entry and counts once.
  const again = sortRuns([run("a", { gl_journal_id: "posted" })], entries);
  ok("posted again counts once", again.counted.length === 1 && again.leftOut.length === 0);
  return { passed, failed };
}
