"use server";

/** BK13 (D-43): capitalise an asset, book a year's depreciation. Owner-only, audited, drafts only. */

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireBooksAccess } from "@/lib/accounting/books-access";
import { recordAudit } from "@/lib/auth/audit";
import { dollarsToCents } from "@/lib/atm/atm-core";
import { draftAssetAcquisition, draftDepreciation } from "@/lib/accounting/fixed-asset-service";
import type { EntityCode } from "@/lib/accounting/posting-core";

const BASE = "/admin/books/fixed-assets";
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const cents = (fd: FormData, k: string) => dollarsToCents(str(fd, k)) ?? -1;

function back(ok: boolean, message: string): never {
  redirect(`${BASE}?${ok ? "ok" : "error"}=${encodeURIComponent(message)}`);
}

export async function draftAcquisitionAction(fd: FormData) {
  const session = await requireBooksAccess();
  const input = {
    entityCode: str(fd, "entity") as EntityCode,
    assetTag: str(fd, "asset_tag"),
    description: str(fd, "description"),
    propertyClass: str(fd, "property_class"),
    costCents: cents(fd, "cost"),
    acquiredOn: str(fd, "acquired_on"),
    paidFrom: (str(fd, "paid_from") === "payable" ? "payable" : "bank") as "bank" | "payable",
  };
  const r = await draftAssetAcquisition(input);
  await recordAudit({ actorId: session.userId, actorEmail: null, action: "books.fixed_asset.acquire", entityType: "gl_journals", entityId: `fa-acq:${input.entityCode}:${input.assetTag}`, after: { ok: r.ok, message: r.message, ...input } });
  revalidatePath(BASE);
  back(r.ok, r.message);
}

export async function draftDepreciationAction(fd: FormData) {
  const session = await requireBooksAccess();
  const own = str(fd, "owner_amount");
  const input = {
    entityCode: str(fd, "entity") as EntityCode,
    assetTag: str(fd, "asset_tag"),
    description: str(fd, "description"),
    propertyClass: str(fd, "property_class"),
    basisCents: cents(fd, "basis"),
    placedInServiceYear: Number(str(fd, "pis_year")),
    placedInServiceMonth: Number(str(fd, "pis_month")),
    taxYear: Number(str(fd, "tax_year")),
    ownerAmountCents: own ? (dollarsToCents(own) ?? -1) : null,
  };
  const r = await draftDepreciation(input);
  await recordAudit({ actorId: session.userId, actorEmail: null, action: "books.fixed_asset.depreciate", entityType: "gl_journals", entityId: `depr:${input.entityCode}:${input.assetTag}:${input.taxYear}`, after: { ok: r.ok, message: r.message, ...input } });
  revalidatePath(BASE);
  back(r.ok, r.message);
}
