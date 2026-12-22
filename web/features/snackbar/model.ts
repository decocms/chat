import type { IconName } from "../../lib/studio/icons";
import {
  errorText,
  isRateLimited,
  RATE_COPY,
  translateFailure,
} from "./errors";
/**
 * The warnings standard (approved by Pamela, deco.chat thread eaf90a50): a general connection or background error is a
 * snackbar at the foot of the room, one at a time, the newest in place of the one before. A send error is not a
 * snackbar: it is the row "Não enviada · Tentar de novo · Apagar" under the message (chat/Message.svelte).
 *
 * The person never sees the server's text (`e.message`, "429", "internal error"): each reason maps to one line of the
 * catalogue below, or to its own sentence when the room refused it for a known reason (refusals.ts: "Você só pode
 * apagar…"), and the reason itself goes to the console only.
 */
/** `notice`: a line of the room that is not a failure ("Copiado", "Thread morta" with "Desfazer"), with its own time. */
export type SnackKind =
  "conn" | "back" | "answer" | "rate" | "generic" | "notice";
/** The catalogue, as `t()` keys (application/copy.ts has the English). Same words on web, desktop, iOS and Android.
 *  `generic` and `notice` have no line of their own: each failure names its action ("Não deu para <ação>.",
 *  errors.ts), and each notice is its own sentence. */
export const SNACK_COPY: Readonly<
  Record<Exclude<SnackKind, "generic" | "notice">, string>
> = {
  conn: "Sem conexão. Reconectando…",
  back: "Conectado.",
  answer: "Resposta não enviada.",
  rate: RATE_COPY,
};
/** The line a snackbar shows (a `t()` key): its own text, else its kind's. */
export const snackText = (snack: { kind: SnackKind; text?: string }) =>
  snack.text ??
  (snack.kind === "generic" || snack.kind === "notice"
    ? ""
    : SNACK_COPY[snack.kind]);
/** How long each one stays. `conn` stays until the connection is back (null); a `notice` gives its own time. */
export const SNACK_MS: Readonly<Record<SnackKind, number | null>> = {
  conn: null,
  back: 2_000,
  answer: 8_000,
  rate: 4_000,
  generic: 8_000,
  notice: 2_500,
};
/** The connection snackbar comes only after this long without a connection: a short drop shows nothing. */
export const CONN_DELAY_MS = 2_000;
/** Wi-Fi off for the connection, info for the rest. */
export const snackIcon = (kind: SnackKind): IconName =>
  kind === "conn" ? "wifi-off" : "info-circle";
/** Only these can have a button: "Conectado." and "Muitas tentativas." never have one. A `notice`'s button is its
 *  own ("Desfazer", "Recarregar"). */
export const snackRetries = (kind: SnackKind) =>
  kind === "conn" ||
  kind === "answer" ||
  kind === "generic" ||
  kind === "notice";
export { isRateLimited };
/** The snackbar for a failed background action (errors.ts): "too many" is `rate` (4 s, no button); a known reason
 *  is its own sentence, with no button (the room would refuse it again); else the action's line with "Tentar de
 *  novo". `action`: "Não deu para <ação>." (`answer` for an answer to a card or a permission). */
export function failureSnack(
  reason: unknown,
  action: string,
): { kind: SnackKind; text?: string; retries: boolean } {
  if (action === SNACK_COPY.answer) {
    const f = translateFailure(reason, action);
    return f.rate
      ? { kind: "rate", retries: false }
      : f.action
        ? { kind: "answer", retries: true }
        : { kind: "answer", text: f.text, retries: false };
  }
  const f = translateFailure(reason, action);
  return f.rate
    ? { kind: "rate", retries: false }
    : { kind: "generic", text: f.text, retries: f.action };
}
/** The text to show for a failure (a `t()` key): "too many", a known code or refusal's own sentence, else the action's
 *  line. Never the server's text. */
export const failureText = (reason: unknown, action: string): string =>
  errorText(reason, action);
