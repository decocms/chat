import type { Translate } from "../../../lib/translate";
import { HooksFailure } from "../api";

/** A bot in more than one room: only its creator (or the token) may change its picture (403). */
export const lockedText = (reason: unknown, t: Translate) =>
  reason instanceof HooksFailure && reason.status === 403
    ? t(
        "Este bot está em mais de uma sala: só quem o criou pode trocar a imagem.",
      )
    : null;

/** A 409 handle_taken: the bot's @ is someone's (a person, another bot, an agent here) or deco.chat's. */
export function takenText(reason: unknown, t: Translate) {
  const taken = reason instanceof HooksFailure ? reason.taken : undefined;
  if (!taken) return null;
  const handle = taken.handle ?? "";
  if (taken.taken_by === "reserved")
    return t("@{handle} é reservado pelo deco.chat.", { handle });
  return taken.suggestion
    ? t("@{handle} já está em uso. Que tal @{suggestion}?", {
        handle,
        suggestion: taken.suggestion,
      })
    : t("@{handle} já está em uso.", { handle });
}
