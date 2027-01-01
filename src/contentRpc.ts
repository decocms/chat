// POST /api/rpc: the content API's JSON-RPC 2.0 endpoint (shared/contentRpc.ts is the method table; docs/content-rpc.md).
// Pure: the Worker gives it the signed-in person's ports. The reads (messages.*, events.since, room.get, room.agents) are safe to
// retry; room.command is as safe as the same command on the room socket (a message send carries its client_id).
import { JSONRPC, RpcErrorCode, RpcId } from "../shared/jsonRpc";
import type { ErrorCode } from "../shared/errorCodes";
import {
  CONTENT_MAX_BATCH,
  ContentErrorCode,
  ContentMethods,
  ContentRpcError,
  decodeCursor,
  encodeCursor,
  type ContentMethod,
  type ContentParsedParams,
  type ContentResult,
  type ContentError,
} from "../shared/contentRpc";
import type { Message, Ack } from "../shared/room";
import type { PersonEvent } from "../shared/person";
import type { RoomCommand } from "../shared/commands";
import type { ScheduledItem } from "../shared/schedule";

export type ContentPorts = {
  isMember(room: string): Promise<boolean>;
  /** Book.messagesByIds: the messages you may see, ≤100. */
  byIds(room: string, ids: number[]): Promise<{ messages: Message[]; acks: Ack[]; missing: number[] }>;
  /** Book.messagesPage: id order; `more` = more on the far side. */
  page(room: string, q: { thread: string; before?: number; after?: number; limit: number }): Promise<{ messages: Message[]; acks: Ack[]; more: boolean }>;
  /** The Person DO's room event log after seq. */
  eventsSince(seq: number): Promise<{ events: Extract<PersonEvent, { t: "room" }>[]; seq: number; reset: boolean }>;
  /** Book.roomState: the room's `state` event (resume = the room the app has). */
  roomState(room: string, q: { t: string; since?: number; at?: number; eh?: string; rev?: number; ed: "1"; fp: "1" }): Promise<unknown>;
  /** src/roomAgents.ts linkAgents: the room's agents by id, removed ones too. */
  agents(room: string): Promise<{ agent_id: string; owner: string; name: string; gone?: boolean }[]>;
  /** Book.httpCommand: one room command, as the socket runs it. */
  command(
    room: string,
    command: RoomCommand,
  ): Promise<
    | { ok: true; events: unknown[]; dismiss_revision?: number }
    | { ok: false; error: string; status?: number; code?: ErrorCode }
  >;
  /** Book.roomHere: the app shows the room (or left it). peek: only a look from the Home. */
  here(room: string, thread: string, here: boolean, peek: boolean, reads?: boolean, visible?: boolean, covered?: boolean): Promise<{ online: string[] }>;
  /** Book.callState: the room's `call` event. */
  call(room: string): Promise<unknown>;
  /** Book.scheduledUnsent: the caller's own, of a room that exists. No membership (shared/contentRpc.ts). */
  unsent(room: string): Promise<ScheduledItem[]>;
  /** Not a member: your DM, opened for the first time, or a room open to your company (src/rooms.ts openRoom, as
   *  /ws/:id). Only for room.get, and only for the app (a CLI hub's grant has none). True when you are a member now. */
  openRoom?(room: string): Promise<boolean>;
};

type Handlers = { [M in ContentMethod]: (p: ContentParsedParams<M>, ports: ContentPorts) => Promise<ContentResult<M>> };
const forbidden = (room: string) => new ContentRpcError(ContentErrorCode.FORBIDDEN, "not a member of this room", { room });

const handlers: Handlers = {
  async "messages.get"(p, ports) {
    if (!(await ports.isMember(p.room))) throw forbidden(p.room);
    const got = await ports.byIds(p.room, [p.id]);
    const item = got.messages[0];
    if (!item) throw new ContentRpcError(ContentErrorCode.NOT_FOUND, "no such message", { room: p.room, id: p.id });
    return { item, acks: got.acks };
  },
  async "messages.getMany"(p, ports) {
    if (!(await ports.isMember(p.room))) throw forbidden(p.room);
    const got = await ports.byIds(p.room, p.ids);
    return { items: got.messages, acks: got.acks, missing: got.missing };
  },
  async "messages.list"(p, ports) {
    const at = p.cursor === undefined ? null : decodeCursor(p.cursor);
    if (p.cursor !== undefined && (!at || at.thread !== p.thread))
      throw new ContentRpcError(ContentErrorCode.BAD_CURSOR, "invalid cursor for this thread", { cursor: p.cursor });
    if (!(await ports.isMember(p.room))) throw forbidden(p.room);
    const after = p.direction === "after";
    const page = await ports.page(p.room, {
      thread: p.thread,
      limit: p.limit,
      ...(after ? { after: at?.id ?? 0 } : at ? { before: at.id } : {}),
    });
    // The next page goes on from the far end of this one; an empty page keeps the cursor it was asked with.
    const edge = after ? page.messages.at(-1) : page.messages[0];
    return {
      items: page.messages,
      acks: page.acks,
      // "after" with nothing yet: the tail (id 0), so the client can poll for what comes. "before" past the start: null.
      nextCursor: edge ? encodeCursor(p.thread, edge.id) : (p.cursor ?? (after ? encodeCursor(p.thread, 0) : null)),
      hasMore: page.more,
    };
  },
  async "events.since"(p, ports) {
    return ports.eventsSince(p.seq);
  },
  async "room.get"(p, ports) {
    if (!(await ports.isMember(p.room)) && !(await ports.openRoom?.(p.room))) throw forbidden(p.room);
    // ed/fp: this client merges epics and files patches by id (Book.epicsDelta, Book.filesSince).
    return ports.roomState(p.room, { t: p.thread, ed: "1", fp: "1", ...(p.resume ?? {}) });
  },
  async "room.agents"(p, ports) {
    if (!(await ports.isMember(p.room))) throw forbidden(p.room);
    return { agents: await ports.agents(p.room) };
  },
  async "room.command"(p, ports) {
    if (!(await ports.isMember(p.room))) throw forbidden(p.room);
    const out = await ports.command(p.room, p.command);
    if (!out.ok)
      throw new ContentRpcError(
        out.status === 403
          ? ContentErrorCode.FORBIDDEN
          : out.status === 404
            ? ContentErrorCode.NOT_FOUND
            : ContentErrorCode.REFUSED,
        out.error,
        {
          room: p.room,
          command: p.command.t,
          // The stable reason (shared/errorCodes.ts), for the client's text.
          ...(out.code ? { code: out.code } : {}),
        },
      );
    return {
      events: out.events,
      ...(out.dismiss_revision !== undefined
        ? { dismiss_revision: out.dismiss_revision }
        : {}),
    };
  },
  async "room.here"(p, ports) {
    if (!(await ports.isMember(p.room))) throw forbidden(p.room);
    return ports.here(p.room, p.thread, p.here, p.peek ?? false, (p.peek && p.reads) ?? false, p.visible ?? true, p.covered ?? false);
  },
  async "scheduled.unsent"(p, ports) {
    return { items: await ports.unsent(p.room) };
  },
  async "call.get"(p, ports) {
    if (!(await ports.isMember(p.room))) throw forbidden(p.room);
    return ports.call(p.room);
  },
};

const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
/** The methods that change something: they run when sent as a notification too. */
const ACTS = new Set<ContentMethod>(["room.command", "room.here"]);
/** The reads: all a CLI hub's grant may call (src/index.ts, docs/content-rpc.md "Who may call"). Never room.here
 *  (a hub is not presence) nor room.command. */
export const CONTENT_READS: ReadonlySet<ContentMethod> = new Set<ContentMethod>(["messages.get", "messages.getMany", "messages.list", "events.since", "room.get", "room.agents"]);
type Response = { jsonrpc: typeof JSONRPC; id: RpcId | null; result?: unknown; error?: ContentError };
const fail = (id: RpcId | null, code: number, message: string, data?: unknown): Response => ({ jsonrpc: JSONRPC, id, error: { code, message, ...(data !== undefined ? { data } : {}) } });

async function one(call: unknown, ports: ContentPorts, onError: (e: unknown) => void, only?: ReadonlySet<ContentMethod>): Promise<Response | null> {
  // An id is read even from a malformed call, so it still gets its error back (spec §5: null when it can't be read).
  const rawId = record(call) && "id" in call ? call.id : undefined;
  const idOk = rawId === undefined || RpcId.safeParse(rawId).success;
  const id = idOk && rawId !== undefined ? (rawId as RpcId) : null;
  if (!record(call) || call.jsonrpc !== JSONRPC || typeof call.method !== "string" || !idOk || (call.params !== undefined && !record(call.params) && !Array.isArray(call.params)))
    return fail(id, RpcErrorCode.INVALID_REQUEST, "invalid request");
  const notification = rawId === undefined;
  const method = call.method as ContentMethod;
  if (!Object.hasOwn(ContentMethods, method)) return notification ? null : fail(id, RpcErrorCode.METHOD_NOT_FOUND, "method not found", { method: call.method });
  // A caller limited to some methods (a CLI hub's grant: the reads): the others do not run, notifications included.
  if (only && !only.has(method)) return notification ? null : fail(id, RpcErrorCode.METHOD_NOT_FOUND, "method not allowed for this token", { method: call.method });
  // By name only: the params are an object.
  const parsed = ContentMethods[method].params.safeParse(call.params ?? {});
  if (!parsed.success)
    return notification ? null : fail(id, RpcErrorCode.INVALID_PARAMS, "invalid params", { issues: parsed.error.issues.map((i) => ({ path: i.path.map(String), message: i.message })) });
  // A read sent as a notification has no one to answer: it is not run. room.command and room.here are.
  if (notification && !ACTS.has(method)) return null;
  try {
    const result = await (handlers[method] as (p: unknown, ports: ContentPorts) => Promise<unknown>)(parsed.data, ports);
    return notification ? null : { jsonrpc: JSONRPC, id, result };
  } catch (e) {
    if (e instanceof ContentRpcError) return notification ? null : fail(id, e.code, e.message, e.data);
    onError(e);
    return notification ? null : fail(id, RpcErrorCode.INTERNAL, "internal error");
  }
}

/** The body in, the body out (null = nothing to send: only notifications). The calls of a batch run in parallel. */
/** only: the methods this caller may run (a CLI hub's grant: CONTENT_READS); none = all. */
export async function handleContentRpc(raw: string, ports: ContentPorts, onError: (e: unknown) => void = () => {}, only?: ReadonlySet<ContentMethod>): Promise<string | null> {
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return JSON.stringify(fail(null, RpcErrorCode.PARSE, "parse error"));
  }
  // One membership read per room per request, however many calls name it.
  const members = new Map<string, Promise<boolean>>();
  const cached: ContentPorts = { ...ports, isMember: (room) => members.get(room) ?? (members.set(room, ports.isMember(room)), members.get(room)!) };
  if (!Array.isArray(body)) {
    const out = await one(body, cached, onError, only);
    return out ? JSON.stringify(out) : null;
  }
  if (!body.length) return JSON.stringify(fail(null, RpcErrorCode.INVALID_REQUEST, "empty batch"));
  if (body.length > CONTENT_MAX_BATCH) return JSON.stringify(fail(null, RpcErrorCode.INVALID_REQUEST, "batch too large", { max: CONTENT_MAX_BATCH }));
  const out = (await Promise.all(body.map((call) => one(call, cached, onError, only)))).filter((r): r is Response => r !== null);
  return out.length ? JSON.stringify(out) : null;
}
