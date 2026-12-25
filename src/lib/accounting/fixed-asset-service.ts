import "server-only";

/**
 * src/lib/accounting/fixed-asset-service.ts   (BK13, bible D-43)
 * Submits fixed-asset-journal-core plans as DRAFTS (rule 3). Idempotent by
 * sourceRef (fa-acq:<entity>:<TAG>, depr:<entity>:<TAG>:<year>).
 */

import { submitCompanyPlan } from "@/lib/accounting/related-company-service";
import { planAssetAcquisition, planDepreciation, type FaResult } from "@/lib/accounting/fixed-asset-journal-core";

export type FaServiceResult = { ok: boolean; message: string };

async function submit(planned: FaResult): Promise<FaServiceResult> {
  if (!planned.ok) return { ok: false, message: planned.message };
  return submitCompanyPlan(planned.plan);
}

export async function draftAssetAcquisition(input: Parameters<typeof planAssetAcquisition>[0]): Promise<FaServiceResult> {
  return submit(planAssetAcquisition(input));
}

export async function draftDepreciation(input: Parameters<typeof planDepreciation>[0]): Promise<FaServiceResult> {
  return submit(planDepreciation(input));
}
