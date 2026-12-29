// The stable codes of the server's refusals (warnings pass 2, deco.chat thread eaf90a50, proposta "códigos estáveis").
// An error answer keeps its old `error` text, so a client that reads only `error` keeps working. A client shows the
// catalogue's sentence for the `code` (web: features/snackbar/errors.ts), never the `error` text.
//
// Add a code only at the end. Do not rename or remove a code: the native apps match on them.
export const ERROR_CODES = [
  /** The text or file looks like a secret (src/secrets.ts findSecret). It was not sent or kept. */
  "secret",
  /** Too many tries in a short time (a rate limit, HTTP 429). */
  "rate_limited",
  /** Not signed in (HTTP 401). */
  "signed_out",
  /** No access to this room or thing (HTTP 403). */
  "forbidden",
  /** The thing does not exist (any more) (HTTP 404). */
  "not_found",
  /** An email address that is not valid. */
  "invalid_email",
  /** The invite was already answered or withdrawn. */
  "no_invite",
  /** An announcement: a domain that is not your company's. */
  "broadcast_bad_domain",
  /** An announcement: a room that you are not a member of. */
  "broadcast_bad_room",
  /** An announcement: nobody to send it to. */
  "broadcast_empty",
  /** An announcement: too many people. */
  "broadcast_over",
  /** An announcement: too many in 24 hours. */
  "broadcast_daily",
  /** An app (MCP connection): sign in on its server first. */
  "mcp_sign_in",
  /** An app (MCP connection): its server or its login failed. */
  "mcp_failed",
  /** A deco organization that Studio does not list for you, or Studio did not answer. */
  "org_unavailable",
  /** A key or token that does not have the right form. */
  "key_invalid",
  /** The provider refused the key or token. */
  "key_refused",
  /** An image that is not PNG, JPEG or WebP, is empty or is too big. */
  "image_invalid",
  /** A conversation that only receives messages (a channel). */
  "receive_only",
  /** A file that is empty or over the size limit. */
  "file_too_big",
  /** A Sala privada (shared/privateRoom.ts): only its owner invites people. */
  "private_owner_only",
  /** A Sala privada: the invite needs the room's name, typed by its owner. */
  "private_confirm",
  /** A Sala privada never opens to a company or an organization. */
  "private_room",
  /** A Sala privada's apps never get a public link (src/share.ts). */
  "private_share",
  /** An app (MCP connection): its server refused this person (HTTP 403 or JSON-RPC -32003). `error` is only the server's
   *  own message, plain text; a client shows it with whom to ask for access. */
  "mcp_refused",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

/** An Error that carries its stable code to the route that answers (src/rooms.ts storeFile → src/api.ts). */
export class CodedError extends Error {
  constructor(
    message: string,
    readonly code: ErrorCode,
  ) {
    super(message);
  }
}

/** The code that an HTTP status alone tells, for an error answer that has no code of its own. */
export function statusErrorCode(status: number): ErrorCode | undefined {
  switch (status) {
    case 401:
      return "signed_out";
    case 403:
      return "forbidden";
    case 404:
      return "not_found";
    case 429:
      return "rate_limited";
  }
  return undefined;
}

/** The code in an error answer (`{ error, code }`), a JSON-RPC error (`data.code`) or an Error with a `code`, if it
 *  is one of ours. */
export function errorCode(reason: unknown): ErrorCode | undefined {
  if (!reason || typeof reason !== "object") return undefined;
  const r = reason as { code?: unknown; data?: { code?: unknown } | null };
  const code =
    typeof r.code === "string"
      ? r.code
      : r.data && typeof r.data === "object"
        ? r.data.code
        : undefined;
  return typeof code === "string" &&
    (ERROR_CODES as readonly string[]).includes(code)
    ? (code as ErrorCode)
    : undefined;
}
