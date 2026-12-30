// The room's presence lines (messages with tag "presence", by @vibe, quiet): who joined the room, whose agent
// started or stopped listening, and who archived or restored the room. One line per event. Browser-safe: no Worker types.

export type PresenceEvent =
  /** `by`: who invited them (src/rooms.ts answerInvite), when known. */
  | { t: "join"; email: string; by?: string }
  | { t: "listen"; email: string; agent: string; on: boolean }
  /** A member archived the room for everyone (on), or restored it (src/rooms.ts archiveRoom). */
  | { t: "archive"; email: string; on: boolean };

/** A listener that exits says so at once (the CLI hub's listeners-stopped), also when its Claude only woke up to read
 *  the room and listens again a moment later. So a stop waits OFF_GRACE: a start of the same agent in that time
 *  cancels it, and the room sees nothing. */
export const OFF_GRACE = 5 * 60_000;
/** A listener's call after a gap of LISTEN_FRESH (src/person.ts markListening) is a start for the room's Pessoas, but
 *  most such gaps are a Claude that left listen to work on a message (15-30 min) and listens again: its Claude still
 *  lives, so the hub sends no stop. The chat's "started listening" line is only for an agent that was gone: it never
 *  listened in the room, its stop was seen (the hub's stop deletes the heartbeat row, so `previous` is null; a stop
 *  still in its OFF_GRACE cancels the start, deferOff), or it has not listened for GONE_AFTER (its machine died
 *  without a stop). */
export const GONE_AFTER = 2 * 3600_000;
/** Whether a listen whose previous heartbeat in the room was at `previous` (null: none) posts the start line. */
export const startLine = (previous: number | null, now: number) =>
  previous === null || now - previous >= GONE_AFTER;
export type PendingOffs = Record<
  string,
  { email: string; agent: string; at: number }
>;
const offKey = (email: string, agent: string) => `${email}\n${agent}`;

/** Route one event through the pending stops: post = the event to show now, or null. */
export function deferOff(
  pending: PendingOffs,
  event: PresenceEvent,
  now: number,
): { pending: PendingOffs; post: PresenceEvent | null } {
  if (event.t !== "listen") return { pending, post: event };
  const key = offKey(event.email, event.agent);
  const next = { ...pending };
  if (!event.on) {
    next[key] = { email: event.email, agent: event.agent, at: now };
    return { pending: next, post: null };
  }
  if (next[key]) {
    delete next[key];
    return { pending: next, post: null };
  }
  return { pending: next, post: event };
}

/** The stops whose grace ran out (to show now), the ones still waiting, and when the next one is due. */
export function dueOffs(
  pending: PendingOffs,
  now: number,
): { due: PresenceEvent[]; pending: PendingOffs; next: number | null } {
  const due: PresenceEvent[] = [];
  const rest: PendingOffs = {};
  let next: number | null = null;
  for (const [key, off] of Object.entries(pending))
    if (now - off.at >= OFF_GRACE)
      due.push({ t: "listen", email: off.email, agent: off.agent, on: false });
    else {
      rest[key] = off;
      next = Math.min(next ?? Infinity, off.at + OFF_GRACE);
    }
  return { due, pending: rest, next };
}

/** The line's text, in the room's language. The agent's @ is the full-width ＠, so that the line mentions no agent
 *  (src/book.ts readRoom mentions_you). */
export function presenceText(
  event: PresenceEvent,
  name: (email: string) => string,
  en: boolean,
): string {
  const who = name(event.email);
  if (event.t === "join" && event.by)
    return en
      ? `${who} joined the room, invited by ${name(event.by)}.`
      : `${who} entrou na sala a convite de ${name(event.by)}.`;
  if (event.t === "join")
    return en ? `${who} joined the room.` : `${who} entrou na sala.`;
  if (event.t === "archive")
    return en
      ? `${who} ${event.on ? "archived" : "restored"} the room.`
      : `${who} ${event.on ? "arquivou" : "restaurou"} a sala.`;
  const agent = `＠${event.agent}`;
  return en
    ? `${who}'s ${agent} ${event.on ? "started" : "stopped"} listening.`
    : `${agent} de ${who} ${event.on ? "começou a" : "parou de"} ouvir.`;
}

/** The line in the origin thread when an agent moved a message out of it (Book move_message, Gui: a move is never
 *  silent). A presence line: same tag, same small system row; its reply_to is the moved message, so the app links it.
 *  `to` is the target thread's title, or null for the main room. */
export function moveText(
  who: string,
  agent: string,
  to: string | null,
  en: boolean,
): string {
  const a = `＠${agent}`;
  return en
    ? `${who}'s ${a} moved a message to ${to === null ? "the main room" : `“${to}”`}.`
    : `${a} de ${who} moveu uma mensagem para ${to === null ? "a sala principal" : `“${to}”`}.`;
}
