/**
 * src/lib/supabase/must-read.ts
 *
 * Clean-up round, owner: "check everything, verify and validate everything".
 *
 * `const { data } = await db.from(...)` throws the error away, so a database
 * that did not answer looks exactly like "there is nothing there": a bill that
 * looks unbooked, an exported line that looks open, a cost that looks missing.
 * In the books that is a wrong number, not a missing one.
 *
 * `mustRead("the bank accounts", await db.from(...))` returns the data, or stops
 * with a sentence a person can act on. A row that does not exist is still null:
 * only a FAILED read stops.
 *
 * PURE module: no supabase / "server-only" import.
 */
export class ReadFailed extends Error {
  constructor(what: string, reason: string) {
    super(`Could not read ${what} (${reason}). Nothing was changed. Try again in a minute.`);
    this.name = "ReadFailed";
  }
}

export function mustRead<T>(what: string, r: { data: T; error?: { message?: string } | null }): T {
  if (r.error) throw new ReadFailed(what, r.error.message || "no reason given");
  return r.data;
}

/** For functions that answer { ok: false, message }: turns a failed read into that answer. */
export async function orRefuse<T>(run: () => Promise<T>): Promise<T | { ok: false; message: string }> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof ReadFailed) return { ok: false, message: e.message };
    throw e;
  }
}
