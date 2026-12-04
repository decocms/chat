// The room's presence line (a message with tag "presence", by @vibe, quiet): who joined the room, and whose agent
// started or stopped listening. Events close together fold into one line, so joins and on/off flaps do not fill
// the chat. Browser-safe: no Worker types.

/** Events within this time of the line's last event, while the line is still the last message in main, fold into it. */
export const PRESENCE_WINDOW = 5 * 60_000;

export type PresenceEvent =
  | { t: "join"; email: string }
  | { t: "listen"; email: string; agent: string; on: boolean };

/** The events of one line. An agent keeps the state from before the line (from) and the state now (to): an agent
 *  that went back to where it was (on, off, on) is not in the text. */
export type PresenceGroup = {
  last: number;
  joins: string[];
  agents: { email: string; agent: string; from: boolean; to: boolean }[];
};

export function foldPresence(
  group: PresenceGroup | null,
  event: PresenceEvent,
  now: number,
): PresenceGroup {
  const next: PresenceGroup = {
    last: now,
    joins: [...(group?.joins ?? [])],
    agents: (group?.agents ?? []).map((a) => ({ ...a })),
  };
  if (event.t === "join") {
    if (!next.joins.includes(event.email)) next.joins.push(event.email);
    return next;
  }
  const known = next.agents.find(
    (a) => a.email === event.email && a.agent === event.agent,
  );
  if (known) known.to = event.on;
  else
    next.agents.push({
      email: event.email,
      agent: event.agent,
      from: !event.on,
      to: event.on,
    });
  return next;
}

/** A listener that exits says so at once (the CLI hub's listeners-stopped), also when its Claude only woke up to read
 *  the room and listens again a moment later. So a stop waits OFF_GRACE: a start of the same agent in that time
 *  cancels it, and the room sees nothing. */
export const OFF_GRACE = PRESENCE_WINDOW;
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

/** Fold into the current line, or start a new one: only while the line is the last message in main and its last
 *  event is recent. */
export const continuesLine = (
  line: { id: number; last: number } | null,
  lastMainId: number | null,
  now: number,
) => !!line && line.id === lastMainId && now - line.last <= PRESENCE_WINDOW;

const list = (names: string[], en: boolean) =>
  names.length < 2
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} ${en ? "and" : "e"} ${names.at(-1)}`;

/** The line's text, in the room's language. Empty: nothing changed (each agent is back where it was). The agent's
 *  @ is the full-width ＠, so that the line mentions no agent (src/book.ts readRoom mentions_you). */
export function presenceText(
  group: PresenceGroup,
  name: (email: string) => string,
  en: boolean,
): string {
  const parts: string[] = [];
  if (group.joins.length) {
    const who = list(group.joins.map(name), en);
    parts.push(
      en
        ? `${who} joined the room.`
        : `${who} ${group.joins.length > 1 ? "entraram" : "entrou"} na sala.`,
    );
  }
  for (const a of group.agents) {
    if (a.from === a.to) continue;
    const agent = `＠${a.agent}`;
    parts.push(
      en
        ? `${name(a.email)}'s ${agent} ${a.to ? "started" : "stopped"} listening.`
        : `${agent} de ${name(a.email)} ${a.to ? "começou a" : "parou de"} ouvir.`,
    );
  }
  return parts.join(" ");
}
