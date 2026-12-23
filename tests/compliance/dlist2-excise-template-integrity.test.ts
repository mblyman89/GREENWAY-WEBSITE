/**
 * tests/compliance/dlist2-excise-template-integrity.test.ts  (D-LIST-2 S1b)
 *
 * Owner (verbatim): "the only thing not working correctly still is excise tax
 * form download. it does not give a broken page error anymore, but the
 * downloaded file is an .html file and it opens to a white page that looks
 * very broken ... which should be an excel file. please fix it for me."
 *
 * Root cause: commit 54fdff50d2 ("docs: PR number #1556 in the progress row")
 * ran a text find-and-replace over the whole tree and stamped "1556" into 18
 * BINARY files, including the official LIQ-1295 template. Two extra bytes
 * shifted every zip entry, ExcelJS refused it ("Corrupted zip ... unexpected
 * signature"), and the export route bounced back to the excise page, which
 * the browser saved as excise.html. The files were restored byte-for-byte
 * from that commit's parent.
 *
 * Pins: every .xlsx under src/ is a structurally valid zip (each central
 * directory entry points at a real local header), and the LIQ-1295 template
 * opens in ExcelJS with the cells the generator fills.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import ExcelJS from "exceljs";

const ROOT = process.cwd();
const TEMPLATE = join(ROOT, "src/lib/compliance/templates/LIQ-1295-template.xlsx");

function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.xlsx$/i.test(n)) out.push(p);
  }
  return out;
}

/** Problems with a zip's structure ([] = sound). Pure byte checks, no unzip. */
function zipProblems(buf: Buffer): string[] {
  const problems: string[] = [];
  if (buf.readUInt32LE(0) !== 0x04034b50) problems.push("does not start with a local file header");
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return [...problems, "no end-of-central-directory record"];
  const count = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (cdOffset + cdSize !== eocd) problems.push(`central directory ends at ${cdOffset + cdSize}, record at ${eocd}`);
  let p = cdOffset;
  for (let k = 0; k < count && p + 46 <= buf.length; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) {
      problems.push(`entry ${k}: bad central header`);
      break;
    }
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    if (local + 4 > buf.length || buf.readUInt32LE(local) !== 0x04034b50) problems.push(`${name}: local header not at ${local}`);
    p += 46 + nameLen + extraLen + commentLen;
  }
  return problems;
}

describe("D-LIST-2 S1b: the LIQ-1295 template is a real Excel file", () => {
  it("every .xlsx under src/ is a structurally valid zip (no text edits inside binaries)", () => {
    const files = walk(join(ROOT, "src"));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) expect(zipProblems(readFileSync(f)), f).toEqual([]);
  });

  it("the template opens in ExcelJS and has the cells the generator fills", async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(TEMPLATE);
    const ws = wb.getWorksheet("LIQ1295");
    expect(ws).toBeTruthy();
    expect(ws!.getCell("S22").formula).toBe("+S20+S21");
    ws!.getCell("S20").value = 1000;
    const out = Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer);
    expect(zipProblems(out)).toEqual([]);
  });
});
