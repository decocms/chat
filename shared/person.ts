// The Person DO's /ws-me notices, sent as JSON-RPC notifications. Browser-safe; the literal msg:1 is a flag,
// not a message ID. Keep this independent of room/Worker implementations.
import * as z from "zod/mini";
import { decodeCall } from "./jsonRpc";
export const PersonEventSchemas = {
  me: z.object({
    t: z.literal("me"),
    book: z.optional(z.string()),
    msg: z.optional(z.literal(1)),
  }),
  agents: z.object({ t: z.literal("agents"), book: z.string() }),
  focus: z.object({ t: z.literal("focus"), book: z.string() }),
  /** Something in a room you do not have open is for you (a DM, a mention, your agent asks): the app plays the
   *  chime, the same one a message in the open room plays. Sent with the web push (src/book.ts notify). `thread` and
   *  `msg`: the message, so a native app can open it. */
  alert: z.object({
    t: z.literal("alert"),
    book: z.string(),
    thread: z.optional(z.string()),
    msg: z.optional(z.number()),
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
  /** Messages of a room changed (the ws-me data flow, web/features/ws-me-dataflow): new, edited (text, reactions,
   *  choices, card, thread) or deleted. Content-free: the app reads them with GET /api/books/:id/messages?ids=.
   *  seq: this person's event number (src/person.ts), for /ws-me?since=<seq> catch-up. */
  room: z.object({
    t: z.literal("room"),
    book: z.string(),
    ids: z.array(z.number()),
    kind: z.enum(["new", "edit", "delete"]),
    seq: z.optional(z.number()),
  }),
  /** /ws-me?since=<seq> asked for events older than the log keeps: read the rooms again over HTTP, then go on from seq. */
  resync: z.object({ t: z.literal("resync"), seq: z.number() }),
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
  PersonEventSchemas.room,
  PersonEventSchemas.resync,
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
