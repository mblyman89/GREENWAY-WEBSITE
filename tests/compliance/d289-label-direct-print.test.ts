/**
 * D289 - direct Brother printing through the shop Pi. The Pi downloads its
 * files from public/label-printer/, so those copies must match pi-agent/.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");

describe("D289 label printer agent", () => {
  it("public copies match pi-agent sources", () => {
    expect(read("public/label-printer/greenway_label_printer.py")).toBe(read("pi-agent/greenway_label_printer.py"));
    expect(read("public/label-printer/install-label-printer.sh")).toBe(read("pi-agent/install-label-printer.sh"));
  });
  it("installer downloads the agent path the site serves", () => {
    expect(read("pi-agent/install-label-printer.sh")).toContain("$SITE/label-printer/greenway_label_printer.py");
  });
  it("route fails closed and checks the token in constant time", () => {
    const r = read("src/app/api/label-printer/route.ts");
    expect(r).toContain("shouldRefuseWhenSecretMissing");
    expect(r).toContain("timingSafeEqualStr");
  });
});
