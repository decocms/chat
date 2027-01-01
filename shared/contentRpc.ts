// The content API (POST /api/rpc): JSON-RPC 2.0 over HTTP for the ws-me data flow (docs/content-rpc.md).
// The method table below is the contract: the Worker validates params and the browser validates results with the
// same schemas, and the typed client takes its types from them. Browser-safe: zod/mini only.
import * as z from "zod/mini";
import { JSONRPC, RpcErrorCode } from "./jsonRpc";
import { AckSchema, MessageSchema } from "./room";
import { PersonEventSchemas } from "./person";
import { RoomCommandSchema } from "./commands";
import { ScheduledItemSchema } from "./schedule";

/** The most ids one messages.getMany takes, and the biggest page of messages.list. */
export const CONTENT_MAX_IDS = 100;
/** The most calls in one batch. */
export const CONTENT_MAX_BATCH = 20;

/** Application errors (-32000..-32099). Each one carries `data` with what the client needs to act. */
export const ContentErrorCode = {
  /** You are not a member of the room. data: { room } */
  FORBIDDEN: -32001,
  /** No such message for you (none, or another person's private one). data: { room, id } */
  NOT_FOUND: -32002,
  /** The cursor is not one this server made, or is for another thread. data: { cursor } */
  BAD_CURSOR: -32003,
  /** The room turned the command down (the same reasons as on the room socket). data: { room, command, code? } */
  REFUSED: RpcErrorCode.REFUSED,
} as const;

const room = z.string().check(z.regex(/^[a-z0-9]{6,40}$/));
const messageId = z.int().check(z.positive());
const thread = z.string().check(z.minLength(1), z.maxLength(64));

/** messages.list's cursor: opaque to the client (base64url of {v, t, id}). Pass back what the server gave. */
export function encodeCursor(threadId: string, id: number): string {
  const json = JSON.stringify({ v: 1, t: threadId, id });
  const b64 = btoa(String.fromCharCode(...new TextEncoder().encode(json)));
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
const CursorBody = z.object({
  v: z.literal(1),
  t: thread,
  id: z.int().check(z.nonnegative()),
});
export function decodeCursor(
  cursor: string,
): { thread: string; id: number } | null {
  try {
    if (!/^[A-Za-z0-9_-]{1,200}$/.test(cursor)) return null;
    const b64 = cursor.replace(/-/g, "+").replace(/_/g, "/");
    const json = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: false,
    }).decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
    const body = CursorBody.safeParse(JSON.parse(json));
    return body.success ? { thread: body.data.t, id: body.data.id } : null;
  } catch {
    return null;
  }
}

const RoomEventNotice = PersonEventSchemas.room;

export const ContentMethods = {
  /** One message by id. */
  "messages.get": {
    params: z.object({ room, id: messageId }),
    result: z.object({ item: MessageSchema, acks: z.array(AckSchema) }),
  },
  /** Several messages by id, in id order. `missing`: ids that are not there for you. */
  "messages.getMany": {
    params: z.object({
      room,
      ids: z
        .array(messageId)
        .check(z.minLength(1), z.maxLength(CONTENT_MAX_IDS)),
    }),
    result: z.object({
      items: z.array(MessageSchema),
      acks: z.array(AckSchema),
      missing: z.array(z.number()),
    }),
  },
  /** A page of a thread, always in id order. Without a cursor, "before" starts at the newest message and "after" at
   *  the oldest. nextCursor continues in the same direction (null when the page is empty and there was no cursor). */
  "messages.list": {
    params: z.object({
      room,
      thread: z._default(thread, "main"),
      cursor: z.optional(z.string().check(z.maxLength(200))),
      direction: z._default(z.enum(["before", "after"]), "before"),
      limit: z._default(
        z.int().check(z.positive(), z.lte(CONTENT_MAX_IDS)),
        50,
      ),
    }),
    result: z.object({
      items: z.array(MessageSchema),
      acks: z.array(AckSchema),
      nextCursor: z.nullable(z.string()),
      hasMore: z.boolean(),
    }),
  },
  /** Your room events after `seq` (the same ones /realtime sends). reset: the log no longer has them all; read your
   *  rooms again with messages.list, then go on from the returned seq. */
  "events.since": {
    params: z.object({ seq: z.int().check(z.nonnegative()) }),
    result: z.object({
      events: z.array(RoomEventNotice),
      seq: z.number(),
      reset: z.boolean(),
    }),
  },
  /** The room as you open it: the room socket's `state` event (the same as GET /api/books/:id/room). With resume
   *  (the room you have: newest message id, its clock, epics hash, change log rev) only what changed comes. */
  "room.get": {
    params: z.object({
      room,
      thread: z._default(thread, "main"),
      resume: z.optional(
        z.object({
          since: z.int().check(z.positive()),
          at: z.number().check(z.positive()),
          eh: z.optional(
            z.string().check(z.maxLength(64), z.regex(/^[\w-]*$/)),
          ),
          rev: z.int().check(z.nonnegative()),
        }),
      ),
    }),
    /** A `state` room event (shared/events.ts); the client checks it with isRoomEventValue and keeps it as sent. */
    result: z.unknown(),
  },
  /** The room's agents by id (room_agents and agent_names): each one's current name and owner, removed ones too
   *  (`gone`). What the CLI hub's local read_room names a mention link with, as the server's read_room does. */
  "room.agents": {
    params: z.object({ room }),
    result: z.object({
      agents: z.array(
        z.object({
          agent_id: z.string(),
          owner: z.string(),
          name: z.string(),
          gone: z.optional(z.boolean()),
        }),
      ),
    }),
  },
  /** One room command (shared/commands.ts), as the room socket runs it: messages (with reply_to, files, invites),
   *  edits, deletes, reactions, polls, doc, tasks, threads, files, the call. `events`: what the socket would have sent
   *  to your tab alone (files, doc, versions, history, a repeated send). A refusal is -32000 with the reason. */
  "room.command": {
    params: z.object({ room, command: RoomCommandSchema }),
    result: z.object({
      events: z.array(z.unknown()),
      dismiss_revision: z.optional(z.number()),
    }),
  },
  /** Your app shows this room (thread), or left it (here: false). Send it every 30 s while the room is open: the room
   *  counts you as online, reads what arrives in that thread for you, and sends you its live events over /realtime.
   *  peek: only a look (the Home's open Inbox item): the live events come, and you are not online and read nothing.
   *  reads (with peek): the look reads that thread, as a tab that shows it (the Inbox's open thread, src/forYou.ts):
   *  what is there and what arrives is read for you, and no push comes for it; you are still not online and the rest
   *  of the room stays unread.
   *  visible (default true): false while the tab is hidden or its window has no focus. You stay online and nothing is
   *  read for you; send room.here again with visible true when the room shows again, and the room is read then.
   *  covered (with visible false): the page shows, and another page of the room is over this thread (a phone's threads
   *  list over the main chat). Nothing is read, as above, but you did open the room (members.opened_at). */
  "room.here": {
    params: z.object({
      room,
      thread: z._default(thread, "main"),
      here: z._default(z.boolean(), true),
      peek: z.optional(z.boolean()),
      reads: z.optional(z.boolean()),
      visible: z.optional(z.boolean()),
      covered: z.optional(z.boolean()),
    }),
    result: z.object({ online: z.array(z.string()) }),
  },
  /** Your scheduled messages of this room that were not sent (shared/schedule.ts): your own text and why, nothing of the
   *  room. The one method that needs no membership: whoever lost the room reads here what they wrote. */
  "scheduled.unsent": {
    params: z.object({ room }),
    result: z.object({ items: z.array(ScheduledItemSchema) }),
  },
  /** The room's call now: the room socket's `call` event (who is in it, the ring, the call's thread). The app's call
   *  reads it to check that it missed no live `call` event. */
  "call.get": {
    params: z.object({ room }),
    /** A `call` room event (shared/events.ts); the client checks it with isRoomEventValue. */
    result: z.unknown(),
  },
} as const;
export type ContentMethod = keyof typeof ContentMethods;
export type ContentParams<M extends ContentMethod> = z.input<
  (typeof ContentMethods)[M]["params"]
>;
export type ContentParsedParams<M extends ContentMethod> = z.infer<
  (typeof ContentMethods)[M]["params"]
>;
export type ContentResult<M extends ContentMethod> = z.infer<
  (typeof ContentMethods)[M]["result"]
>;

export type ContentError = { code: number; message: string; data?: unknown };
export type ContentOutcome<M extends ContentMethod> =
  { ok: true; result: ContentResult<M> } | { ok: false; error: ContentError };

/** An application error a method throws; the endpoint sends it as the call's error. */
export class ContentRpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
    readonly data?: unknown,
  ) {
    super(message);
  }
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
type Call = {
  [M in ContentMethod]: { method: M; params: ContentParams<M> };
}[ContentMethod];
type Outcomes<C extends readonly Call[]> = {
  [K in keyof C]: C[K] extends { method: infer M extends ContentMethod }
    ? ContentOutcome<M>
    : never;
};

const transport = (error: string): ContentError => ({
  code: RpcErrorCode.INTERNAL,
  message: error,
});

/** The typed client: one call, or a batch (one HTTP request, outcomes in the order asked). Results are checked with
 *  the method's schema; a network failure or a bad answer is an INTERNAL error, never a throw. */
export function createContentRpcClient(fetcher: FetchLike, url = "/api/rpc") {
  let next = 0;
  async function batch<const C extends readonly Call[]>(
    calls: C,
  ): Promise<Outcomes<C>> {
    const ids = calls.map(() => ++next);
    const fail = (error: ContentError) =>
      calls.map(() => ({ ok: false as const, error })) as Outcomes<C>;
    let body: unknown;
    try {
      const response = await fetcher(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        cache: "no-store",
        body: JSON.stringify(
          calls.map((c, i) => ({
            jsonrpc: JSONRPC,
            id: ids[i],
            method: c.method,
            params: c.params,
          })),
        ),
      });
      if (!response.ok) return fail(transport(`http ${response.status}`));
      body = await response.json();
    } catch {
      return fail(transport("network"));
    }
    if (!Array.isArray(body)) return fail(transport("bad answer"));
    const byId = new Map<unknown, Record<string, unknown>>();
    for (const r of body)
      if (r && typeof r === "object")
        byId.set((r as { id?: unknown }).id, r as Record<string, unknown>);
    return calls.map((c, i) => {
      const r = byId.get(ids[i]);
      if (!r) return { ok: false, error: transport("no answer") };
      const error = r.error as ContentError | undefined;
      if (error && typeof error.code === "number")
        return {
          ok: false,
          error: {
            code: error.code,
            message: String(error.message),
            ...(error.data !== undefined ? { data: error.data } : {}),
          },
        };
      const result = ContentMethods[c.method].result.safeParse(r.result);
      return result.success
        ? { ok: true, result: result.data }
        : { ok: false, error: transport("bad result") };
    }) as Outcomes<C>;
  }
  return {
    batch,
    async call<M extends ContentMethod>(
      method: M,
      params: ContentParams<M>,
    ): Promise<ContentOutcome<M>> {
      const [outcome] = await batch([{ method, params } as Call]);
      return outcome as ContentOutcome<M>;
    },
  };
}
export type ContentRpcClient = ReturnType<typeof createContentRpcClient>;
