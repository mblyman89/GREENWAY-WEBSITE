/**
 * GW-111: the price estimator must not treat unread settings as "medically endorsed".
 * GW-125: every key column of integration_credentials is encrypted, or named here as not secret.
 */
import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ row: null as Record<string, unknown> | null }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseServiceConfigured: true }));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ abortSignal: () => ({ maybeSingle: async () => ({ data: db.row, error: null }) }) }) }),
      upsert: (row: Record<string, unknown>) => ({
        abortSignal: async () => {
          db.row = row;
          return { error: null };
        },
      }),
    }),
  }),
}));
const endorsement = vi.hoisted(() => vi.fn());
vi.mock("@/lib/loyalty/loyalty-store", () => ({ getConfig: async () => ({ pointsPerDollar: 1 }) }));
vi.mock("@/lib/medical/store", () => ({ getEndorsementConfig: endorsement }));
vi.mock("@/lib/medical/sale-store", () => ({ getMedicalRegistryForKeys: async () => new Map() }));

import { EMPTY_CREDENTIALS_ROW } from "../../src/lib/integrations/integration-credentials-core";
import { getIntegrationCredentialsRow, updateIntegrationCredentials } from "../../src/lib/integrations/integration-credentials-store";

describe("GW-125: integration keys are encrypted at rest", () => {
  const before = process.env.DATA_ENCRYPTION_KEY;
  beforeEach(() => {
    process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
    db.row = null;
  });
  afterEach(() => {
    if (before === undefined) delete process.env.DATA_ENCRYPTION_KEY;
    else process.env.DATA_ENCRYPTION_KEY = before;
  });

  /** Ids, addresses and switches. A new column must be added here or encrypted. */
  const NOT_SECRET = [
    "leafly_environment", "leafly_client_id", "weedmaps_environment", "weedmaps_menu_id", "weedmaps_client_id",
    "weedmaps_token_url", "weedmaps_scope", "flux_endpoint", "flux_base_url",
  ];

  it("a plain value already in the row reads back, and one save encrypts every secret column", async () => {
    const plain = Object.fromEntries(Object.keys(EMPTY_CREDENTIALS_ROW).map((k) => [k, `plain-${k}`]));
    db.row = plain;
    expect((await getIntegrationCredentialsRow()).leafly_hmac_key).toBe("plain-leafly_hmac_key");
    expect(await updateIntegrationCredentials({})).toEqual({ ok: true });
    for (const k of Object.keys(EMPTY_CREDENTIALS_ROW)) {
      const stored = String((db.row as Record<string, unknown>)[k]);
      if (NOT_SECRET.includes(k)) expect(stored, k).not.toMatch(/^encv1:/);
      else expect(stored, k).toMatch(/^encv1:/);
    }
    expect((await getIntegrationCredentialsRow()).leafly_hmac_key).toBe("plain-leafly_hmac_key");
  });
});

describe("GW-111: the estimator fails closed on medical pricing", () => {
  it("settings that cannot be read are not an endorsement", async () => {
    endorsement.mockRejectedValue(new Error("down"));
    const { POST } = await import("../../src/app/api/estimator/route");
    const r = await POST(new Request("http://x/api/estimator", { method: "POST", body: "{}" }));
    const body = await r.json();
    expect(body.fallback).toBe(true);
    expect(body.context.medical).toEqual({ endorsed: false, exciseActive: false });
  });
});
