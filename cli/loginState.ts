// What this computer's saved login is worth, for `deco-chat status` and `deco-chat doctor`: one rule, so the two never
// disagree. Local files only: it makes no request.

export type LoginState = "none" | "ok" | "expired" | "refused";

/** `refused`: deco.chat refused the saved login (~/.deco-chat/needs-login.json is there). */
export function loginState(
  session: { refresh_token?: string; expires_at: number } | null,
  refused: boolean,
  now: number,
): LoginState {
  if (!session) return "none";
  if (refused) return "refused";
  return session.refresh_token || now < session.expires_at - 60_000 ? "ok" : "expired";
}
