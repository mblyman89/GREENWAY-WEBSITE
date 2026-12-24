import "server-only";

/**
 * src/lib/accounting/tax-rate-verification.ts   (BA-9)
 * Reads the stored rates (Settings -> Tax) and runs the pure check.
 */
import { getBoRates, getTaxSettings } from "@/lib/reports/tax";
import { pacificToday } from "@/lib/reports/timezone";
import { checkTaxRates, type TaxRateReport } from "./tax-rate-verification-core";

export async function loadTaxRateReport(): Promise<TaxRateReport | { error: string }> {
  try {
    const [s, bo] = await Promise.all([getTaxSettings(), getBoRates()]);
    return checkTaxRates(
      {
        excise: s.exciseRateBps,
        state_sales: s.stateSalesRateBps,
        local_sales: s.localSalesRateBps,
        bo_retailing: bo.rates.retailing,
        bo_service: bo.rates.service_and_other,
      },
      pacificToday(),
    );
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
