/**
 * tests/compliance/register-scan-expiry.test.ts  (register-scan-fixes C)
 *
 * A WCIA coa_expire_date that is not after the COA release date or the
 * transfer date is NOT the product expiry: intake leaves it blank (the
 * owner's expiration rules fill it) and warns the reviewer; the nightly
 * expired-quarantine cron skips a "manifest" expiry that is on or before the
 * day the lot arrived.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseVendorJson } from "@/lib/inventory/intake-parser";
import { coaExpiryForIntake, isSuspiciousDocumentExpiry } from "@/lib/inventory/expiry-rules-core";

function wcia(release: string, expire: string, transferredAt = "2026-12-09T18:00:00Z") {
  return JSON.stringify({
    document_name: "WCIA Transfer Schema",
    document_schema_version: "2.1.0",
    transfer_id: "M07825653309",
    from_license_number: "412345",
    from_license_name: "Evergreen Herbal",
    transferred_at: transferredAt,
    inventory_transfer_items: [
      {
        product_name: "MAJOR Shot Raspberry CBN",
        inventory_id: "07825682919",
        qty: 24,
        line_price: 48,
        uom: "ea",
        lab_result_passed: true,
        lab_result_data: {
          lab_result_list: [{ coa_release_date: release, coa_expire_date: expire }],
        },
      },
    ],
  });
}

describe("register-scan-fixes C: false COA expiry dates at intake", () => {
  it("expire == release (the 16 Evergreen lots): blank expiry, warning on the line", () => {
    const r = parseVendorJson(wcia("2026-09-10", "2026-09-10"));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const line = r.manifest.lines[0];
    expect(line.expires_on).toBeNull();
    expect(line.warnings.some((w) => w.includes("not used as the product expiry"))).toBe(true);
    expect(line.lab?.coa_expire_date).toBe("2026-09-10"); // the COA record itself is untouched
  });

  it("expire before the transfer date: blank expiry", () => {
    const r = parseVendorJson(wcia("2026-03-01", "2026-11-01"));
    if (!r.ok) throw new Error("parse failed");
    expect(r.manifest.lines[0].expires_on).toBeNull();
  });

  it("a plausible future COA expiry is kept exactly as before", () => {
    const r = parseVendorJson(wcia("2026-09-10", "2027-09-10"));
    if (!r.ok) throw new Error("parse failed");
    expect(r.manifest.lines[0].expires_on).toBe("2027-09-10");
    expect(r.manifest.lines[0].warnings.some((w) => w.includes("product expiry"))).toBe(false);
  });

  it("pure rule mirrors", () => {
    expect(coaExpiryForIntake({ coaExpire: "2026-12-09", coaRelease: null, arrivedOn: "2026-12-09" }).expiresOn).toBeNull();
    expect(isSuspiciousDocumentExpiry({ expiresOn: "2026-11-01", expiresOnSource: "manifest", receivedOn: "2026-12-09" })).toBe(true);
    expect(isSuspiciousDocumentExpiry({ expiresOn: "2026-11-01", expiresOnSource: "rule", receivedOn: "2026-12-09" })).toBe(false);
  });

  it("the one-time data fix is a docs/sql dry run the owner runs (rule 19)", () => {
    const sql = readFileSync("docs/sql/expiry-false-coa-dates.sql", "utf8");
    expect(sql).toMatch(/dry run/i);
    expect(sql).toContain("inventory_lot.expired_quarantined");
    expect(sql).toMatch(/status\s*=\s*'quarantine'/);
  });
});
