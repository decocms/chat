// The Person DO's /ws-me notices, sent as JSON-RPC notifications. Browser-safe; the literal msg:1 is a flag,
// not a message ID. Keep this independent of room/Worker implementations.
import * as z from "zod/mini";
import { decodeCall } from "./jsonRpc";
export const PersonEventSchemas = {
  me: z.object({
    t: z.literal("me"),
    book: z.optional(z.string()),
    msg: z.optional(z.literal(1)),
    /** A new message's poke only: the person's agents (`a_…` ids) it is for (src/router-rule.ts wakeTo); [] = none
     *  of them. The CLI hub wakes only those listeners; without `to`, all of them. The app ignores it. */
    to: z.optional(z.array(z.string())),
    /** A new message whose wake set the person's router still decides (src/book.ts pokeMessage): its id. A hub wakes
     *  `now` (the @mentioned agents) at once and holds its other listeners of the room for {t:"wake", of: hold}, or
     *  wakes all after its deadline. An older hub ignores hold and now: it wakes all. */
    hold: z.optional(z.number()),
    now: z.optional(z.array(z.string())),
  }),
  /** The wake set of message `of` after the router (router ∪ mentions, src/router-rule.ts wakeSet), for the CLI hubs
   *  only. Without `to`: wake all (the router failed). */
  wake: z.object({
    t: z.literal("wake"),
    book: z.string(),
    of: z.number(),
    to: z.optional(z.array(z.string())),
  }),
  agents: z.object({ t: z.literal("agents"), book: z.string() }),
  focus: z.object({ t: z.literal("focus"), book: z.string() }),
  /** Something in a room you do not have open is for you (a DM, a mention, your agent asks): the app plays the
   *  chime, the same one a message in the open room plays. Sent with the web push (src/book.ts notify). `thread` and
   *  `msg`: the message, so a native app can open it. `unread: 1`: the conversation became unread for you
   *  (src/book.ts pingUnread); the app draws its red number at once, before /api/me counts it. */
  alert: z.object({
    t: z.literal("alert"),
    book: z.string(),
    thread: z.optional(z.string()),
    msg: z.optional(z.number()),
    unread: z.optional(z.literal(1)),
  }),
  /** A DM's call rings you (src/book.ts ringStart): `from` calls until `until`. Without `from`, it stopped ringing
   *  (declined, answered, hung up, or the time ran out). */
  ring: z.object({
    t: z.literal("ring"),
    book: z.string(),
    from: z.optional(z.string()),
    until: z.optional(z.number()),
    /** The caller's name and picture version, for the notice. */
    name: z.optional(z.string()),
    avatar: z.optional(z.nullable(z.number())),
  }),
  /** A room changed (the ws-me data flow, docs/content-rpc.md). new / edit / delete: these messages (text,
   *  reactions, choices, card, thread, deleted); the app reads them with messages.getMany. state: something that is
   *  not a message (`what`: the room event's kind, e.g. epicsPatch, files, members, doc, poll); the app reads the
   *  room with room.get. Content-free. seq: this person's event number (src/person.ts), for /realtime?since=. */
  room: z.object({
    t: z.literal("room"),
    book: z.string(),
    ids: z.array(z.number()),
    kind: z.enum(["new", "edit", "delete", "state"]),
    what: z.optional(z.string()),
    seq: z.optional(z.number()),
  }),
  /** /realtime?since=<seq> asked for events older than the log keeps: read the rooms again, then go on from seq. */
  resync: z.object({ t: z.literal("resync"), seq: z.number() }),
  /** The first event of a /realtime socket opened without since: where this person's log is now. */
  seq: z.object({ t: z.literal("seq"), seq: z.number() }),
  /** A room event, as the room socket sends it, for an app that has the room open over HTTP (room.here): typing,
   *  streaming, online, the call, and the room's changes that are not messages. Not logged, no seq. */
  live: z.object({
    t: z.literal("live"),
    book: z.string(),
    event: z.unknown(),
  }),
  /** A machine's desired agents (src/desiredState.ts), for its CLI hub only: the full list, each time. */
  desired: z.object({
    t: z.literal("desired"),
    machine: z.string(),
    agents: z.array(z.unknown()),
    /** The removed agents whose process tree the runner kills at once (src/desiredState.ts killFor). */
    kill: z.optional(z.array(z.unknown())),
    at: z.number(),
  }),
  /** Who of your DM contacts has the app open (src/person.ts). `all: 1` is the full list a new socket gets first:
   *  it replaces what the app knew. Without it, only the people listed changed. */
  presence: z.object({
    t: z.literal("presence"),
    people: z.array(z.object({ email: z.string(), online: z.boolean() })),
    all: z.optional(z.literal(1)),
  }),
};
export const PersonEventSchema = z.discriminatedUnion("t", [
  PersonEventSchemas.me,
  PersonEventSchemas.agents,
  PersonEventSchemas.focus,
  PersonEventSchemas.alert,
  PersonEventSchemas.presence,
  PersonEventSchemas.ring,
  PersonEventSchemas.desired,
  PersonEventSchemas.wake,
  PersonEventSchemas.room,
  PersonEventSchemas.resync,
  PersonEventSchemas.seq,
  PersonEventSchemas.live,
]);
export type PersonEvent = z.infer<typeof PersonEventSchema>;
/** Accept raw WebSocket event.data only: a JSON-RPC notification, method = t (shared/jsonRpc.ts). Binary, non-JSON
 *  and unknown notices are ignored. */
export function parsePersonEvent(data: unknown): PersonEvent | null {
  if (typeof data !== "string") return null;
  const call = decodeCall(data);
  if (!call.ok || call.id !== undefined) return null;
  const parsed = PersonEventSchema.safeParse(call.message);
  return parsed.success ? parsed.data : null;
}

/** The close code of an app socket whose browser session ended (src/person.ts closes it, the app checks /api/me). */
export const SESSION_ENDED = 4401;
/** The app socket's tag for when its browser session ends (ms): `until:<ms>` (src/person.ts). */
export const UNTIL_TAG = "until:";
/** The session end that a socket's tags carry, or null (no tag: a native app's grant, or a socket from an older deploy). */
export const socketUntil = (tags: readonly string[]) => {
  const until = Number(
    tags.find((t) => t.startsWith(UNTIL_TAG))?.slice(UNTIL_TAG.length),
  );
  return Number.isFinite(until) && until > 0 ? until : null;
};
