/**
 * bill-refusal-summary-core — books-overhaul.
 *
 * The vendor-bill refusal stored on manifest_events.note repeats a ~470-char
 * paragraph once per lot (a 37-lot delivery = 17,267 chars), which made
 * /admin/books/purchases 7,500 words long. This reduces a note to:
 *   code      — the BILL_* code
 *   headline  — one short sentence a person can act on
 *   lots      — how many lots it names
 *   noBillDue — true when the refusal is CORRECT (all free samples): nothing is
 *               owed, so the delivery is not a problem and is listed apart.
 * The full note stays in the database and behind a "full text" toggle.
 */

export type RefusalSummary = {
  code: string | null;
  headline: string;
  lots: number;
  categories: string[];
  noBillDue: boolean;
};

export function summariseBillRefusal(note: string | null | undefined): RefusalSummary {
  const raw = (note ?? "").trim();
  if (raw === "") return { code: null, headline: "No attempt recorded yet — press Retry bill.", lots: 0, categories: [], noBillDue: false };
  const m = /^([A-Z][A-Z0-9_]+):\s*/.exec(raw);
  const code = m ? m[1] : null;
  const body = m ? raw.slice(m[0].length) : raw;
  const countMatch = /(\d+)\s+lot\(s\)/.exec(body);
  const lots = countMatch ? Number(countMatch[1]) : 0;
  const cats = Array.from(new Set(Array.from(body.matchAll(/"([^"]{1,60})" is not a product category/g)).map((x) => x[1])));

  if (code === "BILL_NO_BILLABLE_LOTS") {
    return { code, headline: `No bill due — all ${lots || "the"} lot(s) are free trade samples (in inventory at $0).`, lots, categories: [], noBillDue: true };
  }
  if (code === "BILL_CATEGORY_REFUSED") {
    const what = cats.length > 0 ? cats.map((c) => `"${c}"`).join(", ") : "an unrecognised category";
    return {
      code,
      headline: `${lots} lot(s) refused: ${what} is not a product category the books recognise.`,
      lots,
      categories: cats,
      noBillDue: false,
    };
  }
  const first = body.split(/(?<=\.)\s/)[0] ?? body;
  return { code, headline: first.length > 220 ? `${first.slice(0, 217)}…` : first, lots, categories: cats, noBillDue: false };
}
