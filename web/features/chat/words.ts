import type { ChatBridge } from "../../app/chatTypes";

type Words = Pick<ChatBridge, "t">;

/** The ↓ button over the composer: how many messages came below since you left the newest one. */
export const latestLabel = (vb: Words, count: number) =>
  count === 1
    ? vb.t("1 mensagem nova. Ir para a mais recente")
    : count
      ? vb.t("{n} mensagens novas. Ir para a mais recente", { n: count })
      : vb.t("Ir para a mensagem mais recente");

/** The @ button over it. */
export const mentionsLabel = (vb: Words, mentions: number) =>
  mentions === 1
    ? vb.t("1 menção a você. Ir para ela")
    : vb.t("{n} menções a você. Ir para a próxima", { n: mentions });

/** The line over the first unread message. */
export const unreadLabel = (vb: Words, count: number) =>
  count === 1
    ? vb.t("1 mensagem não lida")
    : vb.t("{n} mensagens não lidas", { n: count });
