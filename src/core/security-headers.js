/**
 * Shared security headers and Content-Security-Policy for both hosts.
 *
 * The page is one self-contained file with inline script and style (ADR 0002),
 * so 'unsafe-inline' is unavoidable for scripts and styles. What the policy
 * still buys, as defence in depth behind the escaping fixes:
 *   connect-src 'self'       the page may only talk to its own /proxy, so an
 *                            injected script cannot send in-memory tokens away
 *   frame-ancestors 'none'   no clickjacking by framing the tester
 *   base-uri, form-action    no rebasing relative URLs or posting forms away
 *   font-src 'none'          no external font origins (ADR 0008)
 */
export function contentSecurityPolicy(scriptHash) {
  const hashes = Array.isArray(scriptHash) ? scriptHash : (scriptHash ? [scriptHash] : []);
  const scriptSrc = hashes.length
    ? "script-src 'self' " + hashes.map((h) => "'sha256-" + h + "'").join(' ')
    : "script-src 'self' 'unsafe-inline'";
  return [
    "default-src 'none'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'none'",
    "img-src 'self' data:",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

export const CONTENT_SECURITY_POLICY = contentSecurityPolicy();

/** Security headers sent on every response by both the Node host and Worker */
export function baseHeaders(extra) {
  return Object.assign({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Cache-Control': 'no-store',
  }, extra || {});
}
