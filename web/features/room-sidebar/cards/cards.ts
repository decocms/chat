import type { Room } from "../../../../shared/room";
import type { ChatBridge, ChatMessage } from "../../../app/chatTypes";
import { broadcastCardState, dueLabel } from "../../broadcasts/model";
import { followsThread } from "../inbox";
import { messageCount, treeFiles } from "../model";

type Epic = Room["epics"][number];
export type ThreadCardModel = {
  epic: Epic;
  /** Who it shows. A broadcast's thread has no owner: its sender. */
  face: Epic["owner"];
  files: ReturnType<typeof treeFiles>;
  last: ChatMessage | undefined;
  /** Its replies. */
  count: number;
  /** "N novas": only on a thread you follow (or where you were mentioned), the number of its unread line. */
  news: number;
};

const NONE: ThreadCardModel[] = [];
/** The threads that started from this message. Nearly every message has none: the same empty list, so a room event
 *  draws nothing for it. */
export const threadCards = (
  room: Room,
  messageId: number,
  unreadIn: ChatBridge["unreadIn"],
): ThreadCardModel[] => {
  const epics = room.epics.filter((epic) => epic.from_msg === messageId);
  if (!epics.length) return NONE;
  return epics.map((epic) => ({
    epic,
    face: epic.broadcast?.sender ?? epic.owner,
    files: treeFiles(room, epic.id),
    last: room.messages.filter((message) => message.thread === epic.id).at(-1),
    count: messageCount(room, epic.id),
    news: unreadIn && followsThread(room, epic) ? unreadIn(epic.id) : 0,
  }));
};

export type BroadcastCard = NonNullable<ReturnType<typeof broadcastCardState>>;
/** A broadcast's thread as its card shows it: done once the room says so, or at once after its recipient's click
 *  here (`drawnDone`, until the room's copy confirms it). */
export function broadcastCard(epic: Epic, me: string, drawnDone: boolean) {
  const card = broadcastCardState(epic, me);
  return card && !card.done && drawnDone ? { ...card, done: true } : card;
}

function broadcastState(card: BroadcastCard) {
  const ack = card.mode === "ack";
  if (card.done) return ack ? "ciente" : "feito";
  if (!card.mine) return "pendente";
  return ack ? "confirme que leu" : "marque quando terminar";
}
/** A broadcast's thread (shared/broadcast.ts) says so on its card, with its due day and whether it is done: in a
 *  DM, this card under its first line is the way into the thread (a DM's sidebar lists no threads). */
export function broadcastLine(card: BroadcastCard, vb: ChatBridge) {
  const lang = vb.locale?.startsWith("en") ? "en" : "pt";
  const due =
    card.due && vb.t("prazo {date}", { date: dueLabel(card.due, lang) });
  return [vb.t("Comunicado"), due, vb.t(broadcastState(card))]
    .filter(Boolean)
    .join(" · ");
}

function lastText(last: ChatMessage, vb: ChatBridge) {
  const ago = vb.ago(last.ts),
    now = vb.t("agora");
  return ago === now ? now : vb.t("última há {ago}", { ago });
}
/** "✓ concluído · 1/3 tarefas · 4 respostas · última há 2 h". A broadcast's thread says neither done nor tasks here. */
export function threadLine(
  { epic, count, last }: Pick<ThreadCardModel, "epic" | "count" | "last">,
  vb: ChatBridge,
) {
  const own = !epic.broadcast;
  const done = epic.tasks.filter((task) => task.status === "done").length;
  return [
    own && epic.done && `✓ ${vb.t("concluído")}`,
    own &&
      epic.tasks.length &&
      vb.t("{d}/{n} tarefas", { d: done, n: epic.tasks.length }),
    count === 1 ? vb.t("1 resposta") : vb.t("{n} respostas", { n: count }),
    last && lastText(last, vb),
  ]
    .filter(Boolean)
    .join(" · ");
}
export const newsText = (news: number, vb: ChatBridge) =>
  news === 1 ? vb.t("1 nova") : vb.t("{n} novas", { n: news });
