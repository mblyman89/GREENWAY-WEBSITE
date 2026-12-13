"use client";

/** Print the current report. The browser's own print dialog also offers "Save as PDF". */
export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-white/80 hover:bg-white/5"
    >
      Print / Save PDF
    </button>
  );
}
