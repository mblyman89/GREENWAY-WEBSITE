import "server-only";
import { headers } from "next/headers";
import { listStateFromUrl } from "@/lib/catalog/onboarding-list-core";

/**
 * The onboarding list state (tab, vendor, search, page, page size, expand-all)
 * of the page a form was posted from, so a row save returns to the SAME list.
 * Any failure = {} (the plain list), never an error.
 */
export async function onboardingListStateFromReferer(): Promise<Record<string, string>> {
  try {
    return listStateFromUrl((await headers()).get("referer"));
  } catch {
    return {};
  }
}
