import type { IconName } from "../../lib/studio/icons";
import {
  errorText,
  isRateLimited,
  RATE_COPY,
  translateFailure,
} from "./errors";
/**
 * The warnings standard (approved by Pamela, deco.chat thread eaf90a50; ds-aviso v4): a background failure with no place
 * on screen is a snackbar at the foot of the room, one at a time, the newest in place of the one before. A failure
 * whose origin is on screen is a line next to it ("Não enviada · Tentar de novo" under a message, a card, a
 * permission). The connection is not a snackbar: it is the status chip (connection.ts, ConnectionChip.svelte).
 *
 * The person never sees the server's text (`e.message`, "429", "internal error"): each reason maps to one line of the
 * catalogue below, or to its own sentence when the room refused it for a known reason (refusals.ts: "Você só pode
 * apagar…"), and the reason itself goes to the console only.
 */
/** `notice`: a line of the room that is not a failure ("Copiado", "Thread deletada" with "Desfazer"), with its own time. */
export type SnackKind = "answer" | "rate" | "generic" | "notice";
/** The catalogue, as `t()` keys (application/copy.ts has the English). Same words on web, desktop, iOS and Android.
 *  `generic` and `notice` have no line of their own: each failure names its action ("Não deu para <ação>.",
 *  errors.ts), and each notice is its own sentence. */
export const SNACK_COPY: Readonly<
  Record<Exclude<SnackKind, "generic" | "notice">, string>
> = {
  answer: "Resposta não enviada.",
  rate: RATE_COPY,
};
/** The line a snackbar shows (a `t()` key): its own text, else its kind's. */
export const snackText = (snack: { kind: SnackKind; text?: string }) =>
  snack.text ??
  (snack.kind === "generic" || snack.kind === "notice"
    ? ""
    : SNACK_COPY[snack.kind]);
/** How long each one stays; a `notice` gives its own time (null: until it is solved). */
export const SNACK_MS: Readonly<Record<SnackKind, number | null>> = {
  answer: 8_000,
  rate: 4_000,
  generic: 8_000,
  notice: 2_500,
};
/** The connection chip comes only after this long without a connection: a short drop shows nothing. */
export const CONN_DELAY_MS = 2_000;
/** "Reconectando…" becomes "Sem conexão · Tentar de novo" after this long without a connection (at once from
 *  CONN_DELAY_MS when the browser says it is offline). */
export const CONN_OFFLINE_MS = 15_000;
/** "Conectado" stays this long, only after "Sem conexão" showed. */
export const CONN_BACK_MS = 2_000;
/** The snackbar's icon is always `info-circle` (ds-aviso v4). */
export const snackIcon = (_kind: SnackKind): IconName => "info-circle";
/** Only these can have a button: "Muitas tentativas." never has one. A `notice`'s button is its own ("Desfazer",
 *  "Recarregar"). */
export const snackRetries = (kind: SnackKind) =>
  kind === "answer" || kind === "generic" || kind === "notice";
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
