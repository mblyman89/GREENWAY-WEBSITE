/**
 * src/app/admin/books/sage/lists-section.tsx  (UX2)
 * "Fill Sage IDs from your Sage lists": preview of the newest uploaded Sage Employee List and
 * Vendor List, matched by name. Michael ticks rows and saves; nothing is written until then.
 */
import Link from "next/link";
import { previewSageList, vendorKindFor } from "@/lib/accounting/sage-lists";
import { applySageListAction, addGroup3PlusVendorsAction } from "./actions";

const box = "rounded-xl border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4";
const btn = "rounded bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-500";
const LABEL = { already: "Already linked", match: "Name match", conflict: "Has a different ID", new: "Not found here" } as const;

export async function SageListsSection() {
  const [emp, ven] = await Promise.all([previewSageList("employee"), previewSageList("vendor")]);
  return (
    <section className={`${box} space-y-4 text-sm`}>
      <div>
        <h2 className="font-bold">Fill in Sage IDs from your Sage lists (fastest setup)</h2>
        <p className="text-[var(--admin-text-muted)]">
          Instead of typing every Sage Employee ID and Vendor ID, export the lists from Sage and upload them on{" "}
          <Link className="underline" href="?tab=chart">tab 2</Link>:
        </p>
        <ul className="list-disc pl-5 text-[var(--admin-text-muted)]">
          <li><b>Employees:</b> Sage → File → Select Import/Export → Payroll → Employee List → Export. Fields: tick Employee ID, Employee Name and Inactive. Options: Include headings. Upload as “Sage Employee List”.</li>
          <li><b>Vendors:</b> Sage → File → Select Import/Export → Accounts Payable → Vendor List → Export. Fields: tick Vendor ID, Vendor Name and Inactive. Upload as “Sage Vendor List”.</li>
        </ul>
        <p className="text-[var(--admin-text-muted)]">
          The rows below are matched by name. Ticked rows are saved when you press the button. Nothing changes in Sage, and nothing is
          saved here until you press it. <b>Name match</b> rows are ticked for you. <b>Has a different ID</b> means the person or
          vendor already has another Sage ID; tick it only if the Sage one is right. <b>Not found here</b> employees are skipped
          (add people in Payroll setup). Vendors not found here are added as expense vendors, with their address, phone, e-mail and
          website from the list. IDs 03- and above become Business, 02- become Non-cannabis. 01- (cannabis) vendors are never auto-added; create those under Vendors first, then re-check.
        </p>
      </div>
      {ven ? (
        <form action={addGroup3PlusVendorsAction} className="rounded bg-sky-900/20 p-2">
          <button className={btn}>Add all 03-and-above vendors in one click</button>{" "}
          <span className="text-xs text-[var(--admin-text-muted)]">Adds every active 03-, 04-, 06-, 07-, 08-… vendor that isn&apos;t here yet (as Business) and links name matches. Re-running is safe.</span>
        </form>
      ) : null}
      <ListTable kind="employee" prev={emp} />
      <ListTable kind="vendor" prev={ven} />
    </section>
  );
}

function ListTable({ kind, prev }: { kind: "employee" | "vendor"; prev: Awaited<ReturnType<typeof previewSageList>> }) {
  const title = kind === "employee" ? "Employees" : "Vendors";
  if (!prev) return <p className="rounded bg-amber-900/30 p-2">{title}: no Sage {kind} list uploaded yet. Upload it on tab 2 (see above).</p>;
  const canApply = (st: string, inactive: boolean, id: string) =>
    st === "match" || st === "conflict" || (kind === "vendor" && st === "new" && !inactive && vendorKindFor(id) !== "cannabis");
  return (
    <form action={applySageListAction} className="space-y-2">
      <input type="hidden" name="kind" value={kind} />
      <h3 className="font-semibold">{title} from {prev.fileName} <span className="text-xs text-[var(--admin-text-muted)]">uploaded {prev.at.slice(0, 10)}</span></h3>
      {prev.warnings.length ? <p className="text-xs text-amber-300">{prev.warnings.slice(0, 3).join(" ")}</p> : null}
      <div className="max-h-80 overflow-auto">
        <table className="w-full text-xs">
          <thead><tr className="text-left text-[var(--admin-text-muted)]"><th></th><th className="pr-2">Sage ID</th><th className="pr-2">Name in Sage</th><th className="pr-2">Back office</th><th>Result</th></tr></thead>
          <tbody>
            {prev.proposals.map((p) => {
              const ok = canApply(p.status, p.sage.inactive, p.sage.id);
              return (
                <tr key={p.sage.id} className={`border-t border-[var(--admin-border)] ${p.sage.inactive ? "opacity-50" : ""}`}>
                  <td className="pr-2">{ok ? <input type="checkbox" name="pick" value={p.sage.id} defaultChecked={p.status === "match"} /> : null}</td>
                  <td className="pr-2 font-mono">{p.sage.id}</td>
                  <td className="pr-2">{p.sage.name}{p.sage.inactive ? " (inactive)" : ""}</td>
                  <td className="pr-2">{p.matchName ?? (kind === "vendor" && ok ? `will add as ${vendorKindFor(p.sage.id) === "business" ? "Business" : "Non-cannabis"}` : "—")}{p.status === "conflict" ? ` (now ${p.current})` : ""}</td>
                  <td>{LABEL[p.status]}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <button className={btn}>Save ticked {title.toLowerCase()}</button>
    </form>
  );
}
