import { requirePermission } from "@/lib/auth/session";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Breadcrumbs, HelpPanel } from "@/components/admin/ux";
import { TaxSettingsForm } from "@/components/admin/settings/TaxSettingsForm";
import { getBoRates, getTaxSettings } from "@/lib/reports/tax";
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

  const resolved =
    settings ?? {
      exciseRateBps: 3700,
      stateSalesRateBps: 650,
      localSalesRateBps: 280,
      medicalEndorsement: false,
      taxBaseMode: "tax_inclusive" as const, // GW-010: matches DEFAULT_TAX_SETTINGS (line prices ARE inclusive)
    };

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
              "These rates drive the POS tax engine and every tax report.",
              "The rate check compares each rate to the RCW / WA DOR source and warns before a scheduled change. Change a rate on the day it takes effect, not before.",
            ]}
          >
            <p>Enter rates as percentages (e.g. 37 for 37%). Changes are recorded in the activity log.</p>
          </HelpPanel>
        }
      />
      <div className="px-5 py-6 sm:px-8">
        <div className="space-y-5">
          <TaxRateCheckPanel report={rateReport} />
          <TaxSettingsForm settings={resolved} rules={rules} />
          <BoRatesForm retailing={bo.rates.retailing} service={bo.rates.service_and_other} fromDefaults={bo.fromDefaults} />
        </div>
      </div>
    </div>
  );
}
