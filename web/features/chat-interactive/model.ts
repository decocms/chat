import { appOpenCardOf } from "../../../shared/appCard";
import { trackOf } from "../../../shared/broadcast";
import { cardOf, type Card } from "../../../shared/card";
import { documentCardSpec } from "../../../shared/cardFence";
import { briefOf } from "../../../shared/inboxBrief";
import type { Attachment, Message, Poll, Room } from "../../../shared/room";
import { appRouteTarget } from "../apps/model";
export { choicesOf, answerOf, canAnswer, type Choices } from "./eligibility";
export function cardView(raw: Message["card"], roomId: string): Card | null {
  if (!raw || raw.length > 1_000_000) return null;
  try {
    return cardOf(raw, roomId);
  } catch {
    return null;
  }
}
/** A doc's ```card fence (shared/cardFence.ts documentCardSpec). Null: not a card, the code stays. */
export function documentCardView(source: string, roomId: string): Card | null {
  const spec = documentCardSpec(source);
  return spec ? cardView(JSON.stringify(spec), roomId) : null;
}
/** A card's children: its content, and the button rows that go in a footer of their own. */
export function cardParts(card: Card, children: readonly string[]) {
  const isActions = (id: string) => card.elements[id]?.type === "Actions";
  return {
    content: children.filter((id) => !isActions(id)),
    actions: children.filter(isActions),
  };
}
export { permissionAsk } from "../chat/privacy";
export function pollView(poll: Poll, me: string) {
  const counts = poll.options.map((_, index) => poll.votes[index]?.length || 0),
    sum = counts.reduce((a, b) => a + b, 0),
    max = Math.max(...counts, 0);
  return {
    voters: new Set(poll.votes.flat()).size,
    rows: poll.options.map((label, index) => ({
      label,
      index,
      count: counts[index],
      percent: sum ? Math.round((100 * counts[index]) / sum) : 0,
      mine: !!poll.votes[index]?.includes(me),
      winner: poll.closed && counts[index] > 0 && counts[index] === max,
      voters: poll.votes[index] || [],
    })),
  };
}
export type PollRow = ReturnType<typeof pollView>["rows"][number];
/** A person with two votes counts twice. */
export const countVotes = (view: ReturnType<typeof pollView>) =>
  view.rows.reduce((sum, row) => sum + row.count, 0);
export const canClosePoll = (room: Room, poll: Poll) =>
  room.members.includes(room.me) &&
  !poll.closed &&
  (poll.author === room.me || poll.author === "ai");
export const pollIdentity = (poll: Poll) =>
  JSON.stringify([
    poll.id,
    poll.author,
    poll.question,
    poll.options,
    poll.multi,
  ]);
const CARD_INLINE_BUDGET = 2000;
/** All supported tables/charts remain available in the native dialog; only bounded data surfaces render inline. */
export function inlineCardNodes(card: Card): ReadonlySet<string> {
  let remaining = CARD_INLINE_BUDGET;
  const inline = new Set<string>();
  for (const [id, node] of Object.entries(card.elements)) {
    if (node.type !== "Table" && node.type !== "Chart") continue;
    const cost =
      node.type === "Table"
        ? node.props.rows.reduce((sum, row) => sum + row.length * 2 + 2, 0) +
          node.props.headers.length * 2 +
          4
        : "series" in node.props
          ? node.props.labels.length * (node.props.series.length * 8 + 8) +
            node.props.series.length * 4 +
            8
          : node.props.data.length * 8 + 8;
    if (cost <= remaining) {
      inline.add(id);
      remaining -= cost;
    }
  }
  return inline;
}

/** The two cards of your smart Inbox that have a view of their own; the card is for the other clients. `brief`: chat's
 *  summary of the day (SmartBrief). `track`: a broadcast's tracking (BroadcastTracker). */
export function inboxCard(raw: Message["card"], fromInbox: boolean) {
  const brief = fromInbox ? briefOf(raw) : null;
  return { brief, track: fromInbox && !brief ? trackOf(raw) : null };
}

/** The newest room file with this app. */
const appFile = (room: Room, tool: string) =>
  (room.files || [])
    .filter((file) => file.name === `apps/${tool}.html`)
    .reduce<Attachment | undefined>(
      (newest, file) => (!newest || file.ts > newest.ts ? file : newest),
      undefined,
    );

/** app_open's card, drawn as the app's card, the same as an uploaded room app (shared/appCard.ts). */
export function openedApp(
  room: Room,
  message: Message,
  name: (email: string) => string,
) {
  const spec = appOpenCardOf(message.card);
  const target = spec ? appRouteTarget(spec.url) : null;
  if (!spec || target?.tool === undefined) return null;
  const { connection, tool, args } = target;
  const file = connection === "room" ? appFile(room, tool) : undefined;
  return {
    target: { connection, tool, ...(args ? { args } : {}) },
    name: spec.title,
    // Who uploaded it (a room app, as on the upload's card), or the connection it comes from.
    who:
      connection === "room"
        ? name(file?.author ?? message.author)
        : spec.meta.split(" · ")[0]!,
    fileId: file?.id,
  };
}
