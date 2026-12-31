import { iconTintHeader } from "../rooms/iconTint";
import { client, coded } from "../../lib/client/api";
import { createRoomApi, type FetchLike } from "../../app/transport";
import { mediaType } from "../composer/model";
import {
  AgentGrantsResult,
  ClaudeToggleResult,
  InboxResult,
  InboxThreadsResult,
  ArchivedResult,
  ErrorBody,
  MeResult,
  OkResult,
  RoomIconResult,
  SearchResult,
  SmartInboxResult,
  BriefRefreshResult,
  RoomSearchResult,
  StartRoomResult,
  TINTS,
  TriagePeekResult,
  TriageThreadResult,
  type RailItem,
} from "../../../shared/schemas";
export type RoomTint = (typeof TINTS)[number] | null;
export class HomeFailure extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
  }
}
type Answer = { ok: boolean; status: number; json(): Promise<unknown> };
async function read<T>(
  response: Answer,
  schema: { parse(value: unknown): T },
): Promise<T> {
  const value: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = ErrorBody.safeParse(value);
    throw coded(
      new HomeFailure(
        error.success ? error.data.error : `HTTP ${response.status}`,
        response.status,
      ),
      value,
      response.status,
    );
  }
  try {
    return schema.parse(value);
  } catch {
    throw new HomeFailure("invalid-response");
  }
}
export function createHomeApi(fetcher?: FetchLike) {
  const api = client("/", fetcher).api,
    room = api.books[":id"];
  const param = (id: string) => ({ id: encodeURIComponent(id) });
  return {
    inbox: (signal?: AbortSignal) =>
      api.inbox
        .$get({}, { init: { signal, cache: "no-store" } })
        .then((response) => read(response, InboxResult)),
    /** The Inbox's threads: every thread that is for you, across your rooms (src/forYou.ts). */
    inboxThreads: (
      signal?: AbortSignal,
      page?: { limit: number; cursor?: string | null; room?: string },
      /** "pins": the whole list, for a pinned room's hover list (counted as its use); "folder": the same, read ahead
       *  when the star opens the pinned rooms' folder (counted as an open). */
      via?: "pins" | "folder",
    ) =>
      api.inbox.threads
        .$get(
          {
            query: {
              limit: page ? String(page.limit) : undefined,
              cursor: page?.cursor ?? undefined,
              room: page?.room,
              via,
            },
          },
          { init: { signal, cache: "no-store" } },
        )
        .then((response) => read(response, InboxThreadsResult)),
    me: (signal?: AbortSignal) =>
      api.me
        .$get({ query: {} }, { init: { signal } })
        .then((response) => read(response, MeResult)),
    archived: (signal?: AbortSignal) =>
      api.archived
        .$get({}, { init: { signal } })
        .then((response) => read(response, ArchivedResult)),
    search: (q: string, signal?: AbortSignal) =>
      api.search
        .$get({ query: { q } }, { init: { signal } })
        .then((response) => read(response, SearchResult)),
    /** One room's search: by words, by a person (`person`, an email), or both; `before` asks for the next page. */
    roomSearch: (
      id: string,
      filter: { text: string; person: string; before?: number },
      signal?: AbortSignal,
    ) =>
      room.search
        .$get(
          {
            param: param(id),
            query: {
              ...(filter.text ? { q: filter.text } : {}),
              ...(filter.person ? { from: filter.person } : {}),
              ...(filter.before ? { before: String(filter.before) } : {}),
            },
          },
          { init: { signal } },
        )
        .then((response) => read(response, RoomSearchResult)),
    /** Your smart Inbox's room, made the first time (src/smartInbox.ts). */
    smartInbox: (signal?: AbortSignal) =>
      api["smart-inbox"]
        .$post({}, { init: { signal } })
        .then((response) => read(response, SmartInboxResult)),
    /** "Adiar" in your smart Inbox's summary (shared/inboxBrief.ts): the row is hidden there until `until`. */
    smartSnooze: (
      book_id: string,
      thread: string,
      until: number,
      signal?: AbortSignal,
      undo?: boolean,
    ) =>
      api["smart-inbox"].snooze
        .$post(
          { json: { book_id, thread, until, ...(undo ? { undo } : {}) } },
          { init: { signal } },
        )
        .then((response) => read(response, OkResult)),
    /** "Não fechar" on a "parece concluída" row of your smart Inbox's summary: not offered as done again until a
     *  newer line (POST /api/smart-inbox/keep). */
    smartKeep: (
      book_id: string,
      thread: string,
      signal?: AbortSignal,
      undo?: boolean,
    ) =>
      api["smart-inbox"].keep
        .$post(
          { json: { book_id, thread, ...(undo ? { undo } : {}) } },
          { init: { signal } },
        )
        .then((response) => read(response, OkResult)),
    /** The continuous triage: the summary of the day built again now (POST /api/smart-inbox/brief); the card changes
     *  in place, through the room. */
    smartBrief: (signal?: AbortSignal) =>
      api["smart-inbox"].brief
        .$post({}, { init: { signal } })
        .then((response) => read(response, BriefRefreshResult)),
    /** The triage's focus mode: the summary, last lines, pull requests and files of each row, in one request (POST
     *  /api/smart-inbox/triage). */
    smartTriage: (
      items: { book_id: string; thread: string }[],
      signal?: AbortSignal,
    ) =>
      api["smart-inbox"].triage
        .$post({ json: { items } }, { init: { signal } })
        .then((response) => read(response, TriagePeekResult)),
    /** The triage's preview of one row's thread: its newest messages, names and whether older ones exist (POST
     *  /api/smart-inbox/triage/thread). */
    smartTriageThread: (
      book_id: string,
      thread: string,
      signal?: AbortSignal,
    ) =>
      api["smart-inbox"].triage.thread
        .$post({ json: { book_id, thread } }, { init: { signal } })
        .then((response) => read(response, TriageThreadResult)),
    /** `org`: one of your deco organizations (DecoOrg.id); the room starts closed inside it. `priv`: a Sala privada
     *  (shared/privateRoom.ts). */
    startRoom: (
      text: string,
      signal?: AbortSignal,
      org?: string,
      priv?: boolean,
    ) =>
      api.books.start
        .$post(
          {
            json: {
              text,
              ...(org ? { org_id: org } : {}),
              ...(priv ? { private: true } : {}),
            },
          },
          { init: { signal } },
        )
        .then((response) => read(response, StartRoomResult)),
    /** One file into a room, as the room's composer uploads it (POST /api/books/:id/files). */
    upload: (id: string, file: File, signal?: AbortSignal) =>
      createRoomApi(id, (url, init) =>
        (fetcher ?? fetch)(url, { ...init, signal }),
      ).uploadFile({ name: file.name, type: mediaType(file.type), body: file }),
    /** scope "room": for everyone (shared/roomArchive.ts); none: only for you (a DM, a group, an old archive). */
    archive: (
      id: string,
      archived: boolean,
      signal?: AbortSignal,
      scope?: "room" | "me",
    ) =>
      room.archive
        .$post(
          { param: param(id), json: { archived, ...(scope ? { scope } : {}) } },
          { init: { signal } },
        )
        .then((response) => read(response, OkResult)),
    /** "Sair da sala": you take yourself out of the room (POST /api/books/:id/leave). */
    leave: (id: string, signal?: AbortSignal) =>
      room.leave
        .$post({ param: param(id) }, { init: { signal } })
        .then((response) => read(response, OkResult)),
    /** "Apagar sala": the owner deletes the room for everyone (DELETE /api/books/:id). */
    deleteRoom: (id: string, signal?: AbortSignal) =>
      room
        .$delete({ param: param(id) }, { init: { signal } })
        .then((response) => read(response, OkResult)),
    read: (id: string, signal?: AbortSignal) =>
      room.read
        .$post({ param: param(id) }, { init: { signal } })
        .then((response) => read(response, OkResult)),
    /** "Marcar como lida" / "Marcar como não lida" on one conversation, for you only (POST
     *  /api/books/:id/threads/:thread/read). */
    threadRead: (
      id: string,
      thread: string,
      unread: boolean,
      signal?: AbortSignal,
    ) =>
      room.threads[":thread"].read
        .$post(
          {
            param: { ...param(id), thread: encodeURIComponent(thread) },
            json: { read: !unread },
          },
          { init: { signal } },
        )
        .then((response) => read(response, OkResult)),
    order: (ids: string[], signal?: AbortSignal) =>
      api.rooms.order
        .$post({ json: { ids } }, { init: { signal } })
        .then((response) => read(response, OkResult)),
    /** Your whole rail with its folders (per person). */
    rail: (items: RailItem[], signal?: AbortSignal) =>
      api.rail
        .$post({ json: { items } }, { init: { signal } })
        .then((response) => read(response, OkResult)),
    /** A folder of yours: its name and color. */
    railFolder: (
      id: string,
      patch: { name: string | null; tint: RoomTint },
      signal?: AbortSignal,
    ) =>
      api.rail.folders[":id"]
        .$post({ param: param(id), json: patch }, { init: { signal } })
        .then((response) => read(response, OkResult)),
    /** The star on a room: in or out of your Favoritos (per person). */
    favorite: (id: string, favorite: boolean, signal?: AbortSignal) =>
      room.favorite
        .$post({ param: param(id), json: { favorite } }, { init: { signal } })
        .then((response) => read(response, OkResult)),
    /** "Ligar agent" from Cmd+K's "Outras salas" (the room header's switch, POST /claude): your agent on there. */
    agentOn: (id: string, signal?: AbortSignal) =>
      room.claude
        .$post({ param: param(id), json: { on: true } }, { init: { signal } })
        .then((response) => read(response, ClaudeToggleResult)),
    tint: (id: string, tint: RoomTint, signal?: AbortSignal) =>
      room.tint
        .$post({ param: param(id), json: { tint } }, { init: { signal } })
        .then((response) => read(response, OkResult)),
    // The icon's room color goes with it (rooms/iconTint.ts), so the server keeps it on the room (thread a2bc8406).
    icon: async (id: string, bytes: Blob | null, signal?: AbortSignal) =>
      room.icon
        .$post(
          {
            param: param(id),
            header: {
              "content-type": bytes ? "image/png" : "application/json",
              ...(await iconTintHeader(bytes)),
            },
          },
          { init: { signal, body: bytes ?? "{}" } },
        )
        .then((response) => read(response, RoomIconResult)),
    /** `thread`: the Inbox row is the whole thread; older asks and mentions of it go too (src/resolveWaits.ts). */
    resolve: (
      book_id: string,
      ref: string,
      signal?: AbortSignal,
      thread?: string,
    ) =>
      api.waits.resolve
        // keepalive: "✓ Feito" goes when the page goes away (composer/Composer.svelte).
        .$post(
          { json: { book_id, ref, thread } },
          { init: { signal, keepalive: true } },
        )
        .then((response) => read(response, OkResult)),
    /** "Marcar como feita" on an open thread of yours, from the Inbox. */
    threadDone: (book_id: string, epic: string, signal?: AbortSignal) =>
      room.threads[":epic"].done
        .$post(
          { param: { ...param(book_id), epic: encodeURIComponent(epic) } },
          { init: { signal } },
        )
        .then((response) => read(response, OkResult)),
    resolveMany: (
      items: { book_id: string; ref: string; thread?: string }[],
      signal?: AbortSignal,
    ) =>
      api.waits["resolve-many"]
        .$post({ json: { items } }, { init: { signal } })
        .then((response) => read(response, OkResult)),
    agents: (signal?: AbortSignal) =>
      api.agents
        .$get({}, { init: { signal } })
        .then((response) => read(response, AgentGrantsResult)),
  };
}
export type HomeApi = ReturnType<typeof createHomeApi>;
