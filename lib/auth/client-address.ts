/**
 * The caller's address, for rate limits. The host's own header comes first: a caller can write anything into X-Forwarded-For, and a limit
 * keyed on it is dodged by changing it on every try.
 */
export const clientAddress = (headers: { get(name: string): string | null }): string =>
  (headers.get("x-nf-client-connection-ip") ?? headers.get("x-forwarded-for")?.split(",")[0])?.trim().slice(0, 64) || "local";
