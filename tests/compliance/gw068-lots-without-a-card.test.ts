/**
 * GW-068 / GW-118: what we received and sold is reported, card or no card.
 *
 * Spec pins:
 *   [G L0579] "Invalid Product" and [G L0580-L0583] the Inventory row names a
 *     product "in the same format and spelling as previously submitted"
 *   [G L0551-L0554] "Strain is required"
 *   [G L1302-L1304] "Invalid InventoryExternalIdentifier ... ensure that you
 *     have already reported the inventory in an inventory.CSV"
 *   [G L1351] "UnitPrice is required"
 *   [FAQ L0041] weekly reports, due Sunday
 *
 * The REAL builders over the REAL postgrest-js client against FakePostgrest.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakePostgrest } from "./helpers/fake-postgrest";

const st = vi.hoisted(() => ({ db: null as unknown as import("./helpers/fake-postgrest").FakePostgrest }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", async (orig) => ({ ...((await orig()) as object), isSupabaseServiceConfigured: true }));
vi.mock("@/lib/supabase/admin", async () => {
  const { PostgrestClient } = await import("@supabase/postgrest-js");
  return {
    createSupabaseAdminClient: () => {
      const pg = new PostgrestClient("http://fake.supabase.local/rest/v1", { fetch: st.db.fetch as typeof fetch });
      return { from: (t: string) => pg.from(t), rpc: (fn: string, args: Record<string, unknown>) => pg.rpc(fn, args) };
    },
  };
});

const { buildCcrsBatch } = await import("@/lib/compliance/ccrs-batch");
const { readLateHeld, resolveLate } = await import("@/lib/compliance/ccrs-held-store");
const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
const { heldRecordsOf } = await import("@/lib/compliance/ccrs-held-back-core");
const { CCRS_COLUMNS } = await import("@/lib/compliance/ccrs-batch-core");

const FROM = "2026-11-15T08:00:00.000Z";
const TO = "2026-11-22T07:59:59.999Z";
const uuid = (n: number) => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;

const lot = (n: number, o: Record<string, unknown> = {}) => ({
  id: uuid(n),
  lot_code: `LOT-${n}`,
  pos_product_key: `KEY-${n}`,
  product_name: `Dark Chocolate Number ${n}`,
  ccrs_inventory_external_id: `LOT-${n}`,
  received_qty: 10,
  on_hand_qty: 8,
  unit_cost_minor_units: 500,
  unit_weight: 45,
  unit_weight_uom: "g",
  status: "active",
  created_at: "2026-11-02T20:00:00Z",
  received_on: "2026-11-02",
  is_sample: false,
  notes: null,
  manifest_id: null,
  strain_name: "Runtz",
  strain_type: "hybrid",
  inventory_type: "Solid Edible",
  category: "EndProduct",
  disposition: "accepted",
  ...o,
});
const order = (n: number, at: string) => ({ id: uuid(900 + n), order_number: `GW-T${n}`, status: "completed", placed_at: at, completed_at: at });
const line = (n: number, orderN: number, lotN: number, o: Record<string, unknown> = {}) => ({
  id: uuid(500 + n),
  order_id: uuid(900 + orderN),
  product_id: `KEY-${lotN}`,
  variant_id: null,
  quantity: 1,
  price_minor_units: 1463,
  regular_price_minor_units: 1463,
  ccrs_inventory_external_id: `LOT-${lotN}`,
  category: "Edibles",
  ...o,
});
const detail = (n: number, orderN: number) => `GW-T${orderN}-${uuid(500 + n).slice(0, 8)}`;
const owed = (week: string, id: string, type = "Sale") => ({
  id: st.db.nextId(), env: "prod", week_start: week, record_type: type, record_id: id, label: null, code: "E56_EVENT_ROW_LOT_HELD", reason: "x", first_held_at: week, resolved_at: null,
});

let held: Record<string, string> = {};
beforeEach(() => {
  held = {};
  st.db = new FakePostgrest();
  const T: Record<string, Record<string, unknown>[]> = {
    menu_versions: [{ id: "v1", status: "published", published_at: "2026-11-01T00:00:00Z" }],
    menu_items: [],
    menu_variants: [],
    inventory_lots: [lot(1)],
    orders: [order(1, "2026-11-17T20:00:00Z")],
    order_lines: [line(1, 1, 1)],
    medical_exempt_sales: [],
    ccrs_held_sync: [],
    inventory_adjustments: [],
    license_settings: [{ id: true, license_number: "413541", submitted_by: "Greenway" }],
  };
  for (const [k, v] of Object.entries(T)) st.db.tables.set(k, v);
  st.db.before = (req) => {
    // The fake ignores `or=`: answer the "completed in this range" read here.
    if (req.table === "orders" && req.url.searchParams.has("or")) {
      if (Number(req.url.searchParams.get("offset") ?? 0) > 0) return { status: 200, body: [] };
      return { status: 200, body: st.db.rows("orders").filter((o) => o.status === "completed" && String(o.completed_at) >= FROM && String(o.completed_at) <= TO) };
    }
    if (!req.url.pathname.includes("/rpc/")) return;
    const b = (req.body ?? {}) as Record<string, unknown>;
    if (req.table === "ccrs_ledger_slice") {
      return { status: 200, body: { env: b.p_env, loaded: true, last_stamp: null, entries: [["Area", "413541.AREA1", "Sales Floor", "seed", null]], product_ids: [1, 2, 3, 4].map((n) => [`KEY-${n}`, `GWP-00000${n}`]) } };
    }
    if (req.table === "ccrs_sale_slice") {
      return { status: 200, body: { env: b.p_env, entries: Object.entries(held).map(([id, state]) => [id, state, "1", false]) } };
    }
    return { status: 404, body: { code: "PGRST202", message: "Could not find the function", details: null, hint: null } };
  };
});

const build = () => buildCcrsBatch(FROM, TO, { env: "prod" });
const rowsOf = (b: Awaited<ReturnType<typeof build>>, type: string) =>
  (b.files.find((f) => f.type === type)?.csv ?? "").split("\r\n").filter(Boolean).slice(4).map((l) => l.split(","));
const saleIds = (b: Awaited<ReturnType<typeof build>>) => rowsOf(b, "Sale").map((r) => r[CCRS_COLUMNS.Sale.indexOf("SaleDetailExternalIdentifier")]);

describe("GW-068: a received lot with no shop card is reported", () => {
  it("sends Strain, Product, Inventory and Sale, each naming the one before", async () => {
    const b = await build();
    const [p] = rowsOf(b, "Product");
    const [i] = rowsOf(b, "Inventory");
    const [s] = rowsOf(b, "Sale");
    const P = CCRS_COLUMNS.Product;
    const I = CCRS_COLUMNS.Inventory;
    expect(rowsOf(b, "Strain").map((r) => r[1])).toEqual(["Runtz"]);
    expect(p[P.indexOf("InventoryType")]).toBe("Solid Edible");
    expect(i[I.indexOf("Product")]).toBe(p[P.indexOf("Name")]);
    expect(i[I.indexOf("Strain")]).toBe("Runtz");
    expect(s[CCRS_COLUMNS.Sale.indexOf("InventoryExternalIdentifier")]).toBe(i[I.indexOf("ExternalIdentifier")]);
  });

  it("a hidden card does not hide the lot from the state", async () => {
    st.db.rows("menu_items").push({ id: "m1", menu_version_id: "v1", source_item_id: "KEY-1", name: "x", hidden: true });
    expect(rowsOf(await build(), "Inventory")).toHaveLength(1);
  });

  it.each([
    ["refused at the dock", { disposition: "rejected_at_dock" }],
    ["never accepted", { disposition: null, received_on: null }],
    ["no LCB type", { inventory_type: null }],
  ])("%s: nothing is invented, and its sale stays owed", async (_n, over) => {
    st.db.tables.set("inventory_lots", [lot(1, over)]);
    const b = await build();
    expect(rowsOf(b, "Inventory")).toHaveLength(0);
    expect(heldRecordsOf(b.syncIssues).filter((h) => h.t === "Sale").map((h) => h.id)).toEqual([detail(1, 1)]);
  });

  it("a lot with no strain stays held (Strain is required)", async () => {
    st.db.tables.set("inventory_lots", [lot(1, { strain_name: null })]);
    const b = await build();
    expect(rowsOf(b, "Inventory")).toHaveLength(0);
    expect(b.syncIssues.some((s) => s.code === "E64_INVENTORY_NO_STRAIN")).toBe(true);
  });

  it("a failed lot read stops the filing instead of shrinking it", async () => {
    const prev = st.db.before!;
    st.db.before = (req) => (req.table === "inventory_lots" ? { status: 500, body: { code: "57014", message: "timeout", details: null, hint: null } } : prev(req));
    await expect(build()).rejects.toThrow(/inventory lots could not be read/);
  });
});

describe("GW-068: sales earlier weeks held go out with the next upload", () => {
  beforeEach(() => {
    st.db.rows("orders").push(order(2, "2026-11-04T20:00:00Z"));
    st.db.rows("order_lines").push(line(2, 2, 1), line(3, 2, 1));
    st.db.rows("ccrs_held_sync").push(owed("2026-11-01", detail(2, 2)));
  });

  it("only the owed line of the old order, under its real date, at that day's price", async () => {
    const b = await build();
    expect(saleIds(b).sort()).toEqual([detail(1, 1), detail(2, 2)].sort());
    const row = rowsOf(b, "Sale").find((r) => r.includes(detail(2, 2)))!;
    expect(row[CCRS_COLUMNS.Sale.indexOf("SaleDate")]).toBe("11/04/2026");
    expect(b.lateSettled).toEqual([detail(2, 2)]);
  });

  it("closing it touches earlier weeks only, and only what was sent", async () => {
    st.db.rows("ccrs_held_sync").push(owed("2026-11-15", detail(1, 1)), owed("2026-11-01", "GW-T9-00000009"));
    const admin = createSupabaseAdminClient();
    expect((await readLateHeld(admin, "prod", "2026-11-15")).ids).toEqual([detail(2, 2), "GW-T9-00000009"].sort());
    expect(await resolveLate(admin, "prod", "2026-11-15", [detail(2, 2), detail(1, 1)])).toEqual({ resolved: 1, error: null });
    expect(st.db.rows("ccrs_held_sync").filter((r) => r.resolved_at).map((r) => r.record_id)).toEqual([detail(2, 2)]);
  });

  it("one that still cannot go is not recorded again under this week", async () => {
    st.db.tables.set("inventory_lots", [lot(1, { strain_name: null })]);
    const b = await build();
    expect(b.lateSettled).toEqual([]);
    expect(heldRecordsOf(b.syncIssues).filter((h) => h.t === "Sale").map((h) => h.id)).toEqual([detail(1, 1)]);
  });

  it("a cancelled old order is not revived", async () => {
    st.db.rows("orders")[1].status = "voided";
    expect(saleIds(await build())).toEqual([detail(1, 1)]);
  });
});

describe("GW-118: a completed line that cannot be written is owed, never dropped", () => {
  it.each([
    ["no price", { price_minor_units: 0, regular_price_minor_units: 0 }, /no price/],
    ["no quantity", { quantity: 0 }, /quantity is 0/],
  ])("%s", async (_n, over, why) => {
    st.db.rows("order_lines").push(line(4, 1, 1, over));
    const b = await build();
    const h = heldRecordsOf(b.syncIssues).filter((x) => x.code === "E66_SALE_LINE_LEFT_OUT");
    expect(h.map((x) => x.id)).toEqual([detail(4, 1)]);
    expect(h[0].reason).toMatch(why);
    expect(saleIds(b)).toEqual([detail(1, 1)]);
  });
});
