/**
 * D290 - QR Label Studio. Wiring checks (the engines have their own
 * self-tests in run-pure-selftests): the page is gated, reachable from the
 * nav and Equipment, prints through the D289 path, and keeps everything in
 * the browser (no new table).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { __runQrArtTests, buildQrArt, DEFAULT_QR_ART, MODULE_SHAPES, sanitizeQrArt } from "@/lib/printing/qr-art-core";
import { __runQrLabelTests, renderDesign, starterDesign, STARTERS, expandBatch } from "@/lib/printing/qr-label-core";

const read = (p: string) => readFileSync(p, "utf8");

describe("D290 QR Label Studio", () => {
  it("engines pass their self-tests", () => {
    expect(__runQrArtTests().failed).toBe(0);
    expect(__runQrLabelTests().failed).toBe(0);
  });
  it("has the styles the owner asked for", () => {
    const ids = MODULE_SHAPES.map((m) => m.id);
    for (const s of ["dots", "star", "diamond", "leaf"] as const) expect(ids).toContain(s);
  });
  it("QR artwork has no background (transparent)", () => {
    const b = buildQrArt(sanitizeQrArt(DEFAULT_QR_ART));
    expect(b.ok).toBe(true);
    for (const id of STARTERS.map((s) => s.id)) {
      const d = starterDesign(id);
      const svg = renderDesign(d, expandBatch(d).labels[0], { print: true });
      expect(svg).not.toMatch(/<rect[^>]*width="100%"/);
    }
  });
  it("page is gated and linked", () => {
    expect(read("src/app/admin/labels/qr-studio/page.tsx")).toContain('requirePermission("inventory.manage")');
    expect(read("src/components/admin/admin-nav-data.ts")).toContain('href: "/admin/labels/qr-studio", permission: "inventory.manage"');
    expect(read("src/app/admin/equipment/page.tsx")).toContain('href="/admin/labels/qr-studio"');
  });
  it("prints through the D289 direct path and the browser dialog", () => {
    const s = read("src/components/admin/labels/qr-studio/QrStudio.tsx");
    expect(s).toContain("<DirectPrint");
    expect(s).toContain("halftone={d.halftone}");
    expect(s).toContain("window.print()");
    expect(s).not.toMatch(/\.from\("|\.rpc\("/);
  });
});
