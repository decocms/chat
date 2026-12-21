import type { IconName } from "../../lib/studio/icons";
import { refusalText } from "./refusals";
/**
 * The warnings standard (approved by Pamela, deco.chat thread eaf90a50): a general connection or background error is a
 * snackbar at the foot of the room, one at a time, the newest in place of the one before. A send error is not a
 * snackbar: it is the row "Não enviada · Tentar de novo · Apagar" under the message (chat/Message.svelte).
 *
 * The person never sees the server's text (`e.message`, "429", "internal error"): each reason maps to one line of the
 * catalogue below, or to its own sentence when the room refused it for a known reason (refusals.ts: "Você só pode
 * apagar…"), and the reason itself goes to the console only.
 */
export type SnackKind = "conn" | "back" | "answer" | "rate" | "generic";
/** The catalogue, as `t()` keys (application/copy.ts has the English). Same words on web, desktop, iOS and Android. */
export const SNACK_COPY: Readonly<Record<SnackKind, string>> = {
  conn: "Sem conexão. Reconectando…",
  back: "Conectado.",
  answer: "Resposta não enviada.",
  rate: "Muitas tentativas. Aguarde um pouco.",
  generic: "Não deu certo.",
};
/** How long each one stays. `conn` stays until the connection is back (null). */
export const SNACK_MS: Readonly<Record<SnackKind, number | null>> = {
  conn: null,
  back: 2_000,
  answer: 8_000,
  rate: 4_000,
  generic: 8_000,
};
/** The connection snackbar comes only after this long without a connection: a short drop shows nothing. */
export const CONN_DELAY_MS = 2_000;
/** Wi-Fi off for the connection, info for the rest. */
export const snackIcon = (kind: SnackKind): IconName =>
  kind === "conn" ? "wifi-off" : "info-circle";
/** Only these can have "Tentar de novo": "Conectado." and "Muitas tentativas." never have a button. */
export const snackRetries = (kind: SnackKind) =>
  kind === "conn" || kind === "answer" || kind === "generic";
const RATE_TEXT =
  /\b429\b|rate[ -]?limit|too many (requests|calls|tries)|muitas (chamadas|tentativas)/i;
/** The server said "too many" (HTTP 429, "rate limited", "muitas chamadas no último minuto"): a status, an Error, an
 *  outcome `{ error }` or the text itself. */
export function isRateLimited(reason: unknown): boolean {
  if (typeof reason === "string") return RATE_TEXT.test(reason);
  if (!reason || typeof reason !== "object") return false;
  const { status, message, error } = reason as {
    status?: unknown;
    message?: unknown;
    error?: unknown;
  };
  if (status === 429) return true;
  return (
    (typeof message === "string" && RATE_TEXT.test(message)) ||
    (typeof error === "string" && RATE_TEXT.test(error))
  );
}
/** The one snackbar for a failed background action: "too many" is `rate`, any other reason is the action's own line
 *  (`answer` for an answer to a card or a permission, else `generic`). */
export function failureSnack(
  reason: unknown,
  action: "answer" | "generic" = "generic",
): SnackKind {
  return isRateLimited(reason) ? "rate" : action;
}
/** The text to show for a failure (a `t()` key): "too many", a known refusal's own sentence, else "Não deu certo."
 *  (or the action's line). Never the server's text. */
export function failureText(
  reason: unknown,
  action: "answer" | "generic" = "generic",
): string {
  if (isRateLimited(reason)) return SNACK_COPY.rate;
  return refusalText(reason) ?? SNACK_COPY[action];
}
