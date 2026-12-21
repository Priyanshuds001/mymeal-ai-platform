/**
 * AC-NAT-08: the sign-in token a phone app sends with a request to the server (`Authorization: Bearer <token>`).
 * Returns the token, or null when the header is missing or is not exactly one plain token. The server still checks the token with Supabase.
 */
export function bearerToken(header: string | null | undefined): string | null {
  if (!header) return null;
  const m = /^Bearer ([A-Za-z0-9._~+/=-]+)$/i.exec(header.trim());
  if (!m) return null;
  return m[1].length <= 4096 ? m[1] : null;
}
