/** GW-143. Owner only. Undo a payroll nobody was paid from. */
export function VoidPayrollCard({ action }: { action: (formData: FormData) => Promise<void> }) {
  return (
    <details className="rounded-[var(--admin-radius)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4 text-sm">
      <summary className="cursor-pointer font-semibold text-[var(--admin-text)]">Void this payroll</summary>
      <p className="mt-3 text-[var(--admin-text-muted)]">
        Use this when the payroll is wrong and nobody was paid from it. It takes it out of the books and the tax returns,
        cancels a bank file that was not sent, and opens its sick days and staff tabs again. Then you can post it again
        corrected. The old one stays on the record.
      </p>
      <form action={action} className="mt-4 space-y-3">
        <label className="block">
          <span className="font-medium text-[var(--admin-text)]">What was wrong with it?</span>
          <input
            name="reason"
            required
            minLength={10}
            maxLength={300}
            className="mt-1 w-full rounded-[var(--admin-radius-sm)] border border-[var(--admin-border)] bg-[var(--admin-surface-2)] px-3 py-2 text-[var(--admin-text)]"
          />
        </label>
        <label className="flex items-start gap-2 text-[var(--admin-text)]">
          <input type="checkbox" name="nobody_paid" required className="mt-1" />
          Nobody was paid from this payroll. No check was handed out and no bank file was sent.
        </label>
        <button type="submit" className="rounded-[var(--admin-radius-sm)] border border-[var(--admin-danger)] px-4 py-2 font-semibold text-[var(--admin-danger)]">
          Void this payroll
        </button>
      </form>
    </details>
  );
}
