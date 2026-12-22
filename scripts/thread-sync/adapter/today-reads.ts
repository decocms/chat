// What the app of today reads, as far as three read methods can do it. `preview/today.ts` is the browser's side.
//
// The same as the app (web/features/root-room/session.ts, web/features/ws-me-dataflow/dataflow.ts): an open is one
// request for the room, with the newest 60 messages of the open thread and the newest 5 of the others; older
// messages come in pages of 100; a notice reads its messages by id.
// Not the same: the app's room.get also has the members, the doc, the tasks and every open thread of the room, and a
// return to a saved room gets only what changed. Here only the chosen threads come, and each open reads the 60 again.
import {
  CONTENT_MAX_IDS,
  createContentRpcClient,
} from "../../../shared/contentRpc";
import type { Message } from "../../../shared/room";
import { keyOf, roomOf, type Key } from "../core/types";
import {
  checkRooms,
  whyFailed,
  type Failed,
  type Link,
  type ReadOnlyFetch,
} from "./read-only";

export type TodayCall =
  /** Which rooms can be read now, and what changed after `since` (null: only where the log is). */
  | { t: "changes"; since: number | null }
  | { t: "room"; key: Key }
  | { t: "older"; key: Key; before: number; cursor?: string }
  | { t: "ids"; room: string; ids: number[] };
export type Part = { messages: Message[]; more: boolean; cursor?: string };
export type TodayAnswer =
  | { t: "fail"; reason: Failed }
  | {
      t: "changes";
      rooms: string[];
      seq: number;
      reset: boolean;
      changed: { room: string; ids: number[] }[];
    }
  | { t: "room"; threads: Record<Key, Part> }
  | ({ t: "older" } & Part)
  | { t: "ids"; messages: Message[]; missing: number[] };

export const TODAY_WINDOW = 60,
  TODAY_OTHERS = 5,
  TODAY_PAGE = 100;

/** Room id → the name that the page has for it. */
export const aliasesOf = (links: readonly Link[]) =>
  new Map(
    [...new Set(links.map((l) => l.room))].map((room, i) => [
      room,
      `c${i + 1}`,
    ]),
  );

export function createTodaySource(
  upstream: ReadOnlyFetch,
  links: readonly Link[],
) {
  const client = createContentRpcClient(upstream.fetch, upstream.url);
  const alias = aliasesOf(links);
  const real = new Map([...alias].map(([room, name]) => [name, room]));
  const threads = new Map(
    links.map((link) => [keyOf(alias.get(link.room)!, link.thread), link]),
  );
  const list = (link: Link, limit: number, cursor?: string) => ({
    method: "messages.list" as const,
    params: { ...link, limit, ...(cursor ? { cursor } : {}) },
  });
  return async (call: TodayCall): Promise<TodayAnswer> => {
    const no = (reason: Failed) => ({ t: "fail" as const, reason });
    if (call.t === "changes") {
      const got = await checkRooms(client, [...alias.keys()], call.since ?? 0);
      if (got.t === "fail") return got;
      const { events, mine } = got;
      const changed = new Map<string, Set<number>>();
      if (call.since !== null && !events.reset)
        for (const e of events.events)
          if (e.kind !== "state" && mine.has(e.book)) {
            const ids = changed.get(e.book) ?? new Set();
            changed.set(e.book, ids);
            for (const id of e.ids) ids.add(id);
          }
      return {
        t: "changes",
        rooms: [...mine].map((room) => alias.get(room)!),
        seq: events.seq,
        reset: call.since !== null && events.reset,
        changed: [...changed].map(([room, ids]) => ({
          room: alias.get(room)!,
          ids: [...ids],
        })),
      };
    }
    if (call.t === "ids") {
      const room = real.get(call.room);
      if (!room) return no("forbidden");
      const messages: Message[] = [],
        missing: number[] = [];
      for (let i = 0; i < call.ids.length; i += CONTENT_MAX_IDS) {
        const got = await client.call("messages.getMany", {
          room,
          ids: call.ids.slice(i, i + CONTENT_MAX_IDS),
        });
        if (!got.ok) return no(whyFailed(got.error));
        messages.push(...got.result.items);
        missing.push(...got.result.missing);
      }
      return { t: "ids", messages, missing };
    }
    const link = threads.get(call.key);
    if (!link) return no("forbidden");
    if (call.t === "older") {
      const got = await client.call(
        "messages.list",
        list(link, TODAY_PAGE, call.cursor).params,
      );
      if (!got.ok) return no(whyFailed(got.error));
      return {
        t: "older",
        messages: got.result.items.filter((m) => m.id < call.before),
        more: got.result.hasMore,
        ...(got.result.nextCursor ? { cursor: got.result.nextCursor } : {}),
      };
    }
    // A batch has at most 20 calls: the open thread is the first one.
    const keys = [
      call.key,
      ...[...threads.keys()].filter(
        (k) => k !== call.key && roomOf(k) === roomOf(call.key),
      ),
    ].slice(0, 20);
    const got = await client.batch(
      keys.map((key, i) =>
        list(threads.get(key)!, i ? TODAY_OTHERS : TODAY_WINDOW),
      ),
    );
    const parts: Record<Key, Part> = {};
    for (const [i, one] of got.entries()) {
      if (!one.ok) return no(whyFailed(one.error));
      parts[keys[i]!] = {
        messages: one.result.items,
        more: one.result.hasMore,
        ...(one.result.nextCursor ? { cursor: one.result.nextCursor } : {}),
      };
    }
    return { t: "room", threads: parts };
  };
}
export type TodaySource = ReturnType<typeof createTodaySource>;
