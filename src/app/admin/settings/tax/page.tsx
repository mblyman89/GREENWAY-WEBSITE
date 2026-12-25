import { requirePermission } from "@/lib/auth/session";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Breadcrumbs, HelpPanel } from "@/components/admin/ux";
import { TaxSettingsForm } from "@/components/admin/settings/TaxSettingsForm";
import { DEFAULT_TAX_SETTINGS, getBoRates, getTaxSettings } from "@/lib/reports/tax";
import { currentSaleDay, salesTaxPercentText, salesTaxRatesOn, salesTaxStepDays } from "@/lib/tax/sales-tax-schedule-core";
import { BoRatesForm } from "@/components/admin/settings/BoRatesForm";
import { getTaxCategoryRules } from "@/lib/admin/settings-store";
import { loadTaxRateReport } from "@/lib/accounting/tax-rate-verification";
import { TaxRateCheckPanel } from "@/components/admin/settings/TaxRateCheckPanel";

export const dynamic = "force-dynamic";

export default async function TaxSettingsPage() {
  await requirePermission("settings.manage");
  const [settings, rules, bo, rateReport] = await Promise.all([
    getTaxSettings().catch(() => null),
    getTaxCategoryRules(),
    getBoRates(),
    loadTaxRateReport(),
  ]);

  // Spread: DEFAULT_TAX_SETTINGS reads today's rates through getters, and a
  // client component needs plain values.
  const resolved = { ...(settings ?? DEFAULT_TAX_SETTINGS) };
  const today = currentSaleDay();
  const nextSalesTax = salesTaxStepDays()
    .filter((d) => d > today)
    .map((d) => ({ day: d, text: salesTaxPercentText(salesTaxRatesOn(d).combinedBps) }))[0] ?? null;

  return (
    <div>
      <AdminPageHeader
        title="Tax settings"
        subtitle="Excise, sales and B&O tax rates, and which categories are cannabis."
        breadcrumbs={
          <Breadcrumbs items={[{ label: "Settings", href: "/admin/settings" }, { label: "Tax" }]} />
        }
        help={
          <HelpPanel
            id="tax-settings"
            title="How tax settings work"
            steps={[
              "Cannabis excise applies only to categories marked as cannabis below.",
              "Sales tax (state + local) applies to everything sold.",
              "Medical endorsement enables the medical exemption path.",
              "Excise and sales tax change by themselves on the day the law says. The register, receipts, books and reports all use the rate of the day of each sale. There is nothing to type.",
              "The B&O rates are the only rates you set here. Change them on the day they take effect, not before.",
              "Every day the system asks the WA Department of Revenue what the rate is at the store and raises a notice if it ever differs.",
            ]}
          >
            <p>Changes are recorded in the activity log.</p>
          </HelpPanel>
        }
      />
      <div className="px-5 py-6 sm:px-8">
        <div className="space-y-5">
          <TaxRateCheckPanel report={rateReport} />
          <TaxSettingsForm settings={resolved} rules={rules} nextSalesTax={nextSalesTax} />
          <BoRatesForm retailing={bo.rates.retailing} service={bo.rates.service_and_other} fromDefaults={bo.fromDefaults} />
        </div>
      </div>
    </div>
  );
}
