/**
 * GW-124. One rule for "send the person to this address after sign-in".
 *
 * Browsers read "/\evil.com" and "/<tab>/evil.com" the same as "//evil.com",
 * so looking for two slashes is not enough. The address is built the way a
 * browser builds it, and refused when it leaves our own site.
 */
export function sameSitePath(raw: string | null | undefined, fallback: string): string {
  if (!raw || !raw.startsWith("/") || /[\\\u0000-\u001f]/.test(raw)) return fallback;
  const home = "https://same-site.invalid";
  try {
    const url = new URL(raw, home);
    if (url.origin !== home) return fallback;
    const path = url.pathname + url.search + url.hash;
    // "/.//evil.com" tidies up to "//evil.com", so the tidied path is checked too.
    return path.startsWith("//") ? fallback : path;
  } catch {
    return fallback;
  }
}

export function __runSameSitePathTests(): { passed: number; failed: number } {
  const t: [string | null, string][] = [
    ["/admin/books?x=1#a", "/admin/books?x=1#a"], [null, "/f"], ["", "/f"], ["admin", "/f"], ["https://evil.com", "/f"], ["//evil.com", "/f"],
    ["/\\evil.com", "/f"], ["/\t/evil.com", "/f"], ["/\n/evil.com", "/f"], ["/.//evil.com", "/f"], ["/a/..//evil.com", "/f"], ["/%5Cevil.com", "/%5Cevil.com"],
  ];
  let passed = 0;
  let failed = 0;
  for (const [raw, want] of t) {
    if (sameSitePath(raw, "/f") === want) passed += 1;
    else { failed += 1; console.error("same-site-path-core FAIL:", JSON.stringify(raw)); }
  }
  return { passed, failed };
}
