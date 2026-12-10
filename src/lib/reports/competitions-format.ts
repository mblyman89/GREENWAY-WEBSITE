/** COMP C2 - cents to "$1,234.56" for the competition pages. */
export function formatMinor(cents: number): string {
  const v = (cents || 0) / 100;
  return v.toLocaleString("en-US", { style: "currency", currency: "USD" });
}
