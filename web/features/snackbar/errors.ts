import {
  errorCode,
  statusErrorCode,
  type ErrorCode,
} from "../../../shared/errorCodes";
import { refusalText } from "./refusals";
import { createLogger, type LogDetails } from "../../lib/logger";

const log = createLogger("failure");
/**
 * The app's one error translator (warnings pass 2, deco.chat thread eaf90a50). A failure becomes one sentence of the
 * catalogue (chat-ux `guia-texto-de-erro.md`), as a `t()` key (application/copy.ts has the English):
 *
 * 1. the server's stable code (shared/errorCodes.ts: `{ error, code }`, `data.code`, an Error's `code`, the status);
 * 2. "too many tries" in the old texts (a server without codes);
 * 3. a known refusal of the room (refusals.ts);
 * 4. else the action that failed, "Não deu para <ação>.", that the caller knows.
 *
 * The server's or the exception's own text is never shown. Its text does not go to the console either: a refusal can
 * name people ("owner must be a member email: …"). The console gets what `failureDetails` keeps.
 */
export const RATE_COPY = "Muitas tentativas. Aguarde um pouco.";
/** The sentence for each code that says more than the action. A code that is not here falls to the action. */
export const CODE_COPY: Readonly<Partial<Record<ErrorCode, string>>> = {
  secret: "Segredos não entram na sala.",
  rate_limited: RATE_COPY,
  signed_out: "Sua sessão terminou. Entre de novo.",
  forbidden: "Você não tem acesso a esta sala.",
  invalid_email: "Email inválido.",
  no_invite: "Este convite não existe mais.",
  broadcast_bad_domain: "Use só domínios da sua empresa.",
  broadcast_bad_room: "Use só salas de que você é membro.",
  broadcast_empty: "Ninguém para receber.",
  broadcast_over: "Pessoas demais para um comunicado.",
  broadcast_daily: "Comunicados demais em 24 horas.",
  mcp_sign_in: "Entre no app primeiro.",
  org_unavailable: "Não deu para abrir essa organização.",
  key_invalid: "Chave inválida.",
  key_refused: "Chave recusada.",
  image_invalid: "Use uma imagem PNG, JPEG ou WebP.",
  receive_only: "Esta conversa só recebe mensagens.",
  file_too_big: "Arquivo grande demais.",
  private_owner_only: "Só o dono convida pessoas para uma sala privada.",
  private_confirm: "Digite o nome da sala para confirmar o convite.",
  private_room: "Uma sala privada nunca abre para a empresa ou a organização.",
  private_share: "Um app de sala privada nunca ganha link público.",
};
const RATE_TEXT =
  /\b429\b|rate[ -]?limit|too many (requests|calls|tries|uploads|links)|muit[oa]s (chamadas|tentativas|pedidos|uploads|links)/i;
const field = (reason: unknown, key: string): unknown =>
  reason && typeof reason === "object"
    ? (reason as Record<string, unknown>)[key]
    : undefined;
const asCode = (text: string): ErrorCode | undefined =>
  errorCode({ code: text });
/** A failure as a short issue for a session's state: its stable code when it has one ("rate_limited"), else its
 *  message (or `fallback`). The view turns it into a sentence with errorText. */
export function issueOf(error: unknown, fallback: string): string {
  const code = failureCode(error);
  if (code) return code;
  return error instanceof Error ? error.message : fallback;
}
/** The stable code of a failure: its own, else its HTTP status's. */
export function failureCode(reason: unknown): ErrorCode | undefined {
  if (typeof reason === "string") return asCode(reason);
  const own = errorCode(reason) ?? errorCode(field(reason, "error"));
  if (own) return own;
  const status = field(reason, "status");
  return typeof status === "number" ? statusErrorCode(status) : undefined;
}
/** Errors that the browser makes: their text has no words of the server or of a person. A SyntaxError is not one: for
 *  a bad JSON it quotes the text that it read. */
const BROWSER_ERRORS = [TypeError, RangeError, ReferenceError, DOMException];
/** What a log can say of a failure: its code and status, and the browser's own error with its stack. */
export function failureDetails(reason: unknown): LogDetails {
  const status = field(reason, "status");
  return {
    code: failureCode(reason) ?? "none",
    ...(typeof status === "number" ? { status } : {}),
    ...(reason instanceof Error
      ? BROWSER_ERRORS.some((kind) => reason instanceof kind)
        ? { error: reason }
        : { kind: reason.name }
      : {}),
  };
}
/** The server said "too many": the code, an HTTP 429, or one of the old texts ("rate limited", "Muitas tentativas"). */
export function isRateLimited(reason: unknown): boolean {
  if (failureCode(reason) === "rate_limited") return true;
  if (typeof reason === "string") return RATE_TEXT.test(reason);
  const message = field(reason, "message"),
    error = field(reason, "error");
  return (
    (typeof message === "string" && RATE_TEXT.test(message)) ||
    (typeof error === "string" && RATE_TEXT.test(error))
  );
}
/** What the translator found: the sentence (a `t()` key) and whether it is the action's own failure (which a
 *  "Tentar de novo" can repeat) or a reason the server would give again (no button). */
export type Failure = {
  text: string;
  /** The action's own line: the reason is not known, so repeating it can work. */
  action: boolean;
  rate: boolean;
};
export function translateFailure(reason: unknown, action: string): Failure {
  const code = failureCode(reason);
  const known = code ? CODE_COPY[code] : undefined;
  if (known) return { text: known, action: false, rate: known === RATE_COPY };
  if (isRateLimited(reason))
    return { text: RATE_COPY, action: false, rate: true };
  const refusal = refusalText(reason);
  if (refusal) return { text: refusal, action: false, rate: false };
  if (reason !== undefined && reason !== null && reason !== "")
    log.info("failure with no known reason", {
      action,
      ...failureDetails(reason),
    });
  return { text: action, action: true, rate: false };
}
/** The sentence for a failure (a `t()` key): never the server's text. `action`: "Não deu para <ação>." */
export const errorText = (reason: unknown, action: string): string =>
  translateFailure(reason, action).text;
