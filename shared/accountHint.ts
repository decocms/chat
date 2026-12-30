// Which account a page belongs to, for the app's saved account copy (web/features/state/accountCache.ts). The Worker
// sets it with the app's page (src/index.ts `shell`); the app reads it before /api/me answers and draws its saved copy
// only when the copy was saved under the same hint. A hash of the email, never the email: the cookie is not HttpOnly.
// Isomorphic: Web Crypto only.

/** The cookie's name. */
export const ACCOUNT_HINT_COOKIE = "vb_acct";

/** The hint for an account: the first 32 hex digits of SHA-256 of its email, lower-cased. */
export async function accountHint(email: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(email.trim().toLowerCase()),
  );
  return [...new Uint8Array(digest)]
    .slice(0, 16)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/** The hint in a `document.cookie` string, or null. */
export function readAccountHint(cookie: string): string | null {
  for (const part of cookie.split(";")) {
    const [name, value] = part.trim().split("=");
    if (name === ACCOUNT_HINT_COOKIE && value && /^[0-9a-f]{32}$/.test(value))
      return value;
  }
  return null;
}
