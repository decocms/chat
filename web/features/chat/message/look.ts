import type { ChatBridge, ChatMessage } from "../../../app/chatTypes";
import { isCallNote } from "../../../../shared/call";
import {
  CHANNEL_NAME,
  isChatChannelId,
  isChatNotice,
  isSmartInboxId,
} from "../../../../shared/dm";
import { sentViaText } from "../../../../shared/sentVia";
import {
  AGENT_NAMES,
  agentProvider,
  agentVia,
} from "../../../lib/components/agent";
import type { IconName } from "../../../lib/studio/icons";
import { jumboEmojiCount } from "../jumboEmoji";
import {
  isBot,
  messageAuthor,
  type MessageFooter,
  type messageKind,
} from "../model";

export type MessageKind = ReturnType<typeof messageKind>;
/** One line, cut with an ellipsis; the whole line opens it. Its icon is the row's mark, at the avatar's place. */
export const SUMMARY =
  "block cursor-pointer list-none truncate rounded-control leading-5 max-md:leading-6 [&::-webkit-details-marker]:hidden [&_b]:font-medium [&_b]:text-foreground pointer-fine:hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring";
export const NOTICE_ICON: Record<Exclude<MessageKind, "regular">, IconName> = {
  reminder: "bell-01",
  issue: "alert-triangle",
  deploy: "rocket-01",
  notice: "stars-01",
};
export const cardLang = (vb: ChatBridge): "en" | "pt" =>
  vb.locale?.startsWith("en") ? "en" : "pt";
/** chat's own lines in the chat channel carry the channel's name. */
export const authorName = (
  room: string,
  message: ChatMessage,
  vb: ChatBridge,
) =>
  message.author === "ai" && isChatChannelId(room)
    ? CHANNEL_NAME
    : messageAuthor(message, vb);
/** An agent's name has its provider's color; everyone else's the given one. */
export const nameColor = (message: ChatMessage, plain: string) =>
  message.kind === "agent"
    ? AGENT_NAMES[agentProvider(agentVia(message))]
    : plain;
/** Whose card a press on a bot's message opens: the bot's own (its name, its picture and, for a channel bot, who made
 *  it). */
export const cardBot = (
  room: string,
  message: ChatMessage,
  vb: ChatBridge,
) => ({
  name: authorName(room, message, vb),
  kind: agentVia(message),
});
/** And on an agent's: the agent's own (older messages, with no @name, their person's). */
export const cardAgent = (message: ChatMessage) =>
  message.kind === "agent" && message.agent_name
    ? { name: message.agent_name, kind: agentVia(message) }
    : undefined;
/** In the Inbox ("chat", the smart Inbox): chat's copy of a notice of the chat channel is an "Aviso oficial"; chat's
 *  other lines there (the summary of the day) are the person's own, "só você vê" (mock chat-inbox-v3). */
export function chatMark(room: string, message: ChatMessage) {
  if (!isSmartInboxId(room) || message.author !== "ai" || isCallNote(message))
    return null;
  return isChatNotice(message) ? "notice" : "private";
}
/** "· via Decochat for iOS" after the time, when the message has its app (its author showed it when it was sent: the
 *  setting now does not hide it). An agent's model joins it when the name above does not already show it. */
export function sentVia(message: ChatMessage, vb: ChatBridge) {
  const app = sentViaText(
    message.sent_via,
    message.kind === "agent" && message.agent_name ? message.via : null,
  );
  return app ? vb.t("via {app}", { app }) : null;
}
/** The time's tooltip beside a message that goes on: that column has no room for the app, so it is here. */
export const timeTip = (message: ChatMessage, vb: ChatBridge) =>
  [timestamp(message, vb), sentVia(message, vb)].filter(Boolean).join(" · ");
/** The run of notices that this message stands for, the oldest first. */
export const runOf = (message: ChatMessage): readonly ChatMessage[] =>
  message.group || [message];
export const timestamp = (message: ChatMessage, vb: ChatBridge) =>
  vb.dateTime?.(message.ts) ?? new Date(message.ts).toLocaleString();
export function dayText(ts: number, vb: ChatBridge) {
  const at = new Date(ts),
    time = vb.hhmm(ts);
  return at.toDateString() === new Date().toDateString()
    ? time
    : `${at.toLocaleDateString(vb.locale, { day: "numeric", month: "short" })} ${time}`;
}
/** Only emoji (1–3), nothing attached: drawn big, like Slack's and WhatsApp's. Sized from the first paint, so it never
 *  shifts: one emoji well above the body, two or three a step smaller (text-2xl/xl; phones, whose body is bigger, a
 *  step up). */
export const jumboOf = (message: ChatMessage) =>
  message.files?.length || message.card || message.choices || message.poll
    ? 0
    : jumboEmojiCount(message.text || "");
/** An agent's and chat's text is markdown; a person's is as they typed it. */
export const textMode = (message: ChatMessage): "markdown" | "human" =>
  message.author === "ai" || message.kind === "agent" ? "markdown" : "human";

const words = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
/** Only the root's title: the card itself is parsed (and checked) where it's drawn, in the deferred body. */
function cardTitle(card: string): string {
  try {
    const raw = JSON.parse(card) as {
      root?: unknown;
      elements?: Record<
        string,
        { props?: { title?: unknown } } | undefined
      > | null;
    } | null;
    const title =
      typeof raw?.root === "string"
        ? raw.elements?.[raw.root]?.props?.title
        : undefined;
    return typeof title === "string" ? title : "";
  } catch {
    return "";
  }
}
/** An agent's card usually comes with its title again as the message text (the fallback for notifications): when the
 *  text is one line whose words are all in the card's title, the card alone says it. */
export function echoesCard({ card, text }: ChatMessage) {
  if (!card || !text || text.includes("\n")) return false;
  const title = new Set(words(cardTitle(card))),
    said = words(text);
  return said.length > 0 && said.every((word) => title.has(word));
}

/** Only the faces of who saw it (and the agents that passed) under the message: no "doing / done" line. */
export const onlyFaces = (footer: MessageFooter | undefined) =>
  !!footer &&
  !footer.statuses.length &&
  footer.readers.length + footer.passed.length > 0;
/** Beside the chips and "enviando…" a line of work takes what is left: its text is cut, the row stays one line. */
export function footerPlace(footer: MessageFooter, unsent: boolean) {
  const { statuses } = footer;
  const works =
    statuses.length > 0 &&
    statuses.every(({ kind }) => kind === "doing" || kind === "blocked");
  if (works) return "min-w-24 flex-1";
  return unsent ? "" : "ml-auto";
}
