import type { Message } from "../../../../shared/room";
import type { ChatBridge } from "../../../app/chatTypes";
import { isBot } from "../../chat/model";
import { quoteSnippet } from "../model";

type Names = Pick<ChatBridge, "t" | "name">;
/** Who wrote the message that you answer. */
export function replyAuthor(reply: Message, { t, name }: Names) {
  if (reply.author === "ai") return "chat";
  if (isBot(reply)) return reply.agent_name || t("Webhook");
  return reply.kind === "agent"
    ? t("{via} de {who}", { via: "Agent", who: name(reply.author) })
    : name(reply.author);
}
export const replyText = (reply: Message, t: Names["t"]) =>
  !reply.text && reply.poll ? t("votação") : quoteSnippet(reply);
/** The line under the box after something happened to the draft. */
export function noticeText(notice: string, t: Names["t"]) {
  if (notice === "sent") return t("Enviado");
  return notice === "poll-created"
    ? t("Votação criada")
    : t("Rascunho mantido");
}
