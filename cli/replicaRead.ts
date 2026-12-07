// read_room from the hub's replica (cli/hubReplica.ts), and how it compares with the server's (shadow mode,
// docs/replica.md "The CLI hub"). The local read has the room's own fields and the per-agent ones that need only the
// replica and the person (from_your_human, the order, privacy); the ones that need the server's state (the message's
// address, claims, queued agents, acks of 48h, briefs, the read cursor) are not here: the server's read_room stays
// the one the agent gets. Shadow mode logs what differs (ids and field names, never text).
import type { Message, Room } from "../shared/room";
import { privateForOther } from "../shared/replica/privacy";
import { flatText, type Names } from "../shared/inline/flatten";
import { namesOfCtx } from "../shared/inline/link";
import { agentKindOf } from "../shared/agentLatency";
import { isSystemNotice } from "../shared/systemNotice";

/** The most messages one read gives (src/book.ts AGENT_READ_MAX), and a look back without a cursor (the newest 40). */
export const LOCAL_READ_MAX = 60;
export const LOCAL_READ_BACK = 40;

export type LocalMessage = {
  id: number;
  at: string;
  epic_id: string;
  /** The author's email ("ai" for @vibe). */
  author: string;
  by_agent: boolean;
  from_your_human: boolean;
  edited?: true;
  deleted?: true;
  reply_to?: number;
  /** The message's own text ("" when deleted); the server's wraps it (untrusted_data, the quote of its reply). */
  text: string;
  files?: string[];
  reactions?: string[];
  agent_id?: string;
  refs?: Message["refs"];
};
export type LocalRead = {
  room_id: string;
  title: string;
  /** Complete for message ids above this (null: not yet). */
  complete_from: number | null;
  synced_at: number;
  epics: { id: string; title: string; status?: string }[];
  messages: LocalMessage[];
  last_id: number;
  /** read_room's participants as far as the replica knows them: the people (refs plan, item 10). */
  participants: { people: Record<string, { handle?: string; name?: string }> };
};

/** Messages that read_room shows: what has text, a poll, files or was deleted. */
const shown = (m: Message) =>
  !!(m.text || m.poll || m.files?.length || m.deleted); // raw-text: only whether it has text

/** One agent of the room by id, as room.agents sends it (src/roomAgents.ts linkAgents): removed ones too. */
export type ReplicaAgent = {
  agent_id: string;
  owner: string;
  name: string;
  gone?: boolean;
};

/** The current name of a mention link's id, as the server's read_room reads it (src/book.ts roomNames: namesOfCtx over
 *  the room's members and its agents by id, removed ones included). `agents`: the room's agents (room.agents); without
 *  them (the read failed) an agent is named from its newest message here. Unknown: the link's label. */
export function replicaNames(
  room: Room,
  agents?: readonly ReplicaAgent[] | null,
): Names {
  const handles = room.handles ?? {};
  const byId: ReplicaAgent[] = agents ? [...agents] : [];
  if (!agents) {
    const newest = new Map<string, ReplicaAgent>();
    for (const m of [...room.messages].sort((a, b) => a.id - b.id))
      if (m.agent_id && m.agent_name)
        newest.set(m.agent_id, {
          agent_id: m.agent_id,
          owner: m.author,
          name: m.agent_name,
        });
    byId.push(...newest.values());
  }
  return namesOfCtx({
    members: room.members,
    names: room.names ?? {},
    handles,
    uids: room.uids ?? {},
    agents: byId,
  });
}

/** The local read_room of `room` for its person after message `since` (0: the newest 40). */
export function localRead(
  room: Room,
  since: number,
  followed: { from: number | null; syncedAt: number },
  agents?: readonly ReplicaAgent[] | null,
): LocalRead {
  const me = room.me;
  const names = replicaNames(room, agents);
  const visible = [...room.messages]
    .sort((a, b) => a.id - b.id)
    .filter((m) => !privateForOther(room, m) && shown(m));
  const rows = since
    ? visible.filter((m) => m.id > since).slice(0, LOCAL_READ_MAX)
    : visible.slice(-LOCAL_READ_BACK);
  return {
    room_id: room.id,
    title: room.book.title,
    complete_from: followed.from,
    synced_at: followed.syncedAt,
    epics: room.epics.map((e) => ({
      id: e.id,
      title: e.title,
      ...(e.status ? { status: e.status } : {}),
    })),
    messages: rows.map((m) => ({
      id: m.id,
      at: new Date(m.ts).toISOString(),
      epic_id: m.thread,
      author: m.author,
      by_agent: m.kind === "agent",
      // As the server reads it (src/book.ts agentRead): your human or one of their agents; speech in a call and the
      // router's answers are data, and so is a deco system's notice under your account.
      from_your_human:
        (m.author === me &&
          m.kind !== "transcript" &&
          !isSystemNotice(m) &&
          agentKindOf(m.via ?? "") !== "router") ||
        (m.tag === "reminder" && m.for_who === me),
      ...(m.edited && !m.deleted ? { edited: true as const } : {}),
      ...(m.deleted ? { deleted: true as const } : {}),
      ...(m.reply_to ? { reply_to: m.reply_to } : {}),
      // As the server reads it (src/book.ts readRoom): each mention link as its @name.
      text: m.deleted ? "" : flatText(m.text, names),
      ...(m.files?.length ? { files: m.files.map((f) => f.id) } : {}),
      ...(m.reactions && Object.keys(m.reactions).length
        ? { reactions: Object.keys(m.reactions).sort() }
        : {}),
      // Ids kept with the room (refs plan, item 10).
      ...(m.agent_id ? { agent_id: m.agent_id } : {}),
      ...(m.refs ? { refs: m.refs } : {}),
    })),
    // The people of read_room's participants, from the replica (its agents are the server's read_room only).
    participants: {
      people: Object.fromEntries(
        room.members.map((e) => [
          e,
          {
            ...(room.handles?.[e] ? { handle: room.handles[e] } : {}),
            ...(room.names?.[e] ? { name: room.names[e] } : {}),
          },
        ]),
      ),
    },
    last_id: visible.at(-1)?.id ?? 0,
  };
}

/** The server's read_room message, as far as the comparison reads it (src/book.ts agentRead). */
type ServerMessage = {
  id: number;
  epic_id?: string;
  from?: string;
  by_agent?: boolean;
  from_your_human?: boolean;
  edited?: boolean;
  deleted?: boolean;
  reply_to?: number;
  text?: string;
  files?: { id: string }[];
  reactions?: Record<string, unknown>;
};
export type ServerRead = {
  room_id?: string;
  title?: string;
  last_id?: number;
  epics?: { id: string; title?: string }[];
  messages?: ServerMessage[];
};

/** What differs between the server's read_room and the local one: only ids and field names. A message the local
 *  replica cannot vouch for (at or below complete_from) is not compared. */
export type ShadowDiff = {
  room: string;
  server: number;
  local: number;
  compared: number;
  /** The replica is not complete for this read (no sync yet, or the read starts below complete_from). */
  cold?: true;
  missing: number[];
  extra: number[];
  fields: Record<string, number>;
  meta: string[];
};

/** The server's author email from its `from` ("Name <email>", "email", "@vibe", or "call" for a line of the call
 *  itself, which is stored with author "ai": shared/call.ts isCallNote). */
const authorOf = (from: string | undefined) =>
  from === "@vibe" || from === "call" ? "ai" : (/<([^<>]+)>$/.exec(from ?? "")?.[1] ?? from ?? "");

export function shadowDiff(
  server: ServerRead,
  local: LocalRead | null,
): ShadowDiff {
  const sm = (server.messages ?? []).filter((m) => typeof m.id === "number");
  const out: ShadowDiff = {
    room: server.room_id ?? local?.room_id ?? "",
    server: sm.length,
    local: local?.messages.length ?? 0,
    compared: 0,
    missing: [],
    extra: [],
    fields: {},
    meta: [],
  };
  if (!local || local.complete_from === null) return { ...out, cold: true };
  const from = local.complete_from;
  // Only what the replica can vouch for: messages after complete_from (an edited older one comes again on the server).
  const theirs = sm.filter((m) => m.id > from);
  const lo = Math.min(...theirs.map((m) => m.id)),
    hi = Math.max(...theirs.map((m) => m.id));
  const mine = new Map(
    local.messages.filter((m) => m.id > from).map((m) => [m.id, m]),
  );
  if (sm.some((m) => m.id <= from) && !theirs.length) out.cold = true;
  const field = (name: string) =>
    (out.fields[name] = (out.fields[name] ?? 0) + 1);
  for (const s of theirs) {
    const l = mine.get(s.id);
    if (!l) {
      out.missing.push(s.id);
      continue;
    }
    out.compared++;
    if ((s.epic_id ?? "") !== l.epic_id) field("epic_id");
    if (authorOf(s.from) !== l.author) field("from");
    if (!!s.by_agent !== l.by_agent) field("by_agent");
    if (!!s.from_your_human !== l.from_your_human) field("from_your_human");
    if (!!s.deleted !== !!l.deleted) field("deleted");
    if (!!s.edited !== !!l.edited) field("edited");
    if ((s.reply_to ?? 0) !== (l.reply_to ?? 0)) field("reply_to");
    // The server wraps the text (untrusted_data, a reply's quote): the local text must be inside it.
    if (!l.deleted && l.text && !(s.text ?? "").includes(l.text)) field("text"); // raw-text: both sides are flat (the server's read_room and flatText above)
    if ((s.files ?? []).map((f) => f.id).join() !== (l.files ?? []).join())
      field("files");
    if (
      Object.keys(s.reactions ?? {})
        .sort()
        .join() !== (l.reactions ?? []).join()
    )
      field("reactions");
  }
  // Local messages in the server's range that the server did not send (another person's private one, a cut).
  if (theirs.length)
    for (const id of mine.keys())
      if (id >= lo && id <= hi && !theirs.some((m) => m.id === id))
        out.extra.push(id);
  if (server.title !== undefined && server.title !== local.title)
    out.meta.push("title");
  // The server's last_id counts every message (another person's private one too): only a local one past it is wrong.
  if (typeof server.last_id === "number" && local.last_id > server.last_id)
    out.meta.push("last_id");
  if (
    server.epics &&
    server.epics.map((e) => e.id).join() !== local.epics.map((e) => e.id).join()
  )
    out.meta.push("epics");
  return out;
}

/** True when the diff found nothing. */
export const sameRead = (d: ShadowDiff) =>
  !d.cold &&
  !d.missing.length &&
  !d.extra.length &&
  !Object.keys(d.fields).length &&
  !d.meta.length;
