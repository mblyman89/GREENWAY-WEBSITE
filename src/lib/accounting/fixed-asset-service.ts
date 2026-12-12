import "server-only";

/**
 * src/lib/accounting/fixed-asset-service.ts   (BK13, bible D-43)
 * Submits fixed-asset-journal-core plans as DRAFTS (rule 3). Idempotent by
 * sourceRef (fa-acq:<entity>:<TAG>, depr:<entity>:<TAG>:<year>).
 */

import { submitJournal } from "@/lib/accounting/posting-service";
import { planAssetAcquisition, planDepreciation, type FaResult } from "@/lib/accounting/fixed-asset-journal-core";

export type FaServiceResult = { ok: boolean; message: string };

async function submit(planned: FaResult): Promise<FaServiceResult> {
  if (!planned.ok) return { ok: false, message: planned.message };
  const p = planned.plan;
  const r = await submitJournal({
    entityCode: p.entityCode,
    journalDate: p.journalDate,
    sourceKind: p.sourceKind,
    sourceRef: p.sourceRef,
    memo: p.memo,
    lines: p.lines,
  });
  if (!r.ok) return { ok: false, message: r.message };
  return { ok: true, message: `${p.memo}: ${r.outcome === "duplicate" ? "already in the books" : "drafted"}.` };
}

export async function draftAssetAcquisition(input: Parameters<typeof planAssetAcquisition>[0]): Promise<FaServiceResult> {
  return submit(planAssetAcquisition(input));
}

export async function draftDepreciation(input: Parameters<typeof planDepreciation>[0]): Promise<FaServiceResult> {
  return submit(planDepreciation(input));
}
