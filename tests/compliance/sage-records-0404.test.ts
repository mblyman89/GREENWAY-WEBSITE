/** 0404 (bible 15 I-02): the owner's Sage reports become rows, whole or not at all. */
import { describe, it, expect, vi, beforeEach } from "vitest";
const st = vi.hoisted(() => ({
  upload: { file_name: "TB.CSV", storage_path: "x/TB.CSV", report_kind: "trial_balance" } as Record<string, unknown> | null,
  text: "" as string | Uint8Array,
  rpc: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseServiceConfigured: true }));
vi.mock("@/lib/ai/provider", () => ({ generate: vi.fn(), isAiConfigured: false, aiModelId: () => "" }));
vi.mock("@/lib/inventory/pdf-extract", () => ({ extractPdfText: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    from: () => ({ select: () => ({
      eq: () => ({ maybeSingle: async () => ({ data: st.upload, error: null }) }),
      order: () => ({ range: async () => ({ data: [{ id: "u1" }], error: null }) }),
    }) }),
    storage: { from: () => ({ download: async () => ({ data: new Blob([st.text as BlobPart]), error: null }) }) },
    rpc: st.rpc,
  }),
}));
import { loadSageUploadRecords, loadAllSageRecords } from "@/lib/accounting/sage-records";
import { __runSageRecordsCoreTests } from "@/lib/accounting/sage-records-core";
import { uploadText } from "@/lib/accounting/sage-helper";

const TB = "Account ID,Account Description,Current Bal\n1-A,CASH,5.00\n2-A,AP,-5.00\n,Total:,0.00";
beforeEach(() => { st.text = TB; st.rpc.mockReset(); st.rpc.mockImplementation(async (_n: string, a: { p_rows: unknown[] }) => ({ data: a.p_rows.length, error: null })); });

describe("0404 Sage reports as rows", () => {
  it("the core self-tests pass", () => expect(__runSageRecordsCoreTests()).toBe(10));
  it("hands the whole report to the one door in one call, with the tie-out", async () => {
    const r = await loadSageUploadRecords("u1");
    expect(r).toMatchObject({ ok: true, lines: 3 });
    expect(st.rpc).toHaveBeenCalledTimes(1);
    expect(st.rpc).toHaveBeenCalledWith("sage_records_replace", expect.objectContaining({ p_upload: "u1", p_tie_ok: true }));
  });
  it("a refusal, or a short count, is never called loaded", async () => {
    st.rpc.mockResolvedValueOnce({ data: null, error: { message: "no" } });
    expect((await loadAllSageRecords()).problems).toEqual(["TB.CSV: no"]);
    st.rpc.mockResolvedValueOnce({ data: 2, error: null });
    expect((await loadAllSageRecords()).loaded).toBe(0);
  });
  it("reads Sage's own Windows-1252 files and real UTF-8 alike", () => {
    expect(uploadText("a.csv", Buffer.from([0x41, 0xae]))).toBe("A\u00ae");
    expect(uploadText("a.csv", Buffer.from("A\u00ae", "utf8"))).toBe("A\u00ae");
  });
});
