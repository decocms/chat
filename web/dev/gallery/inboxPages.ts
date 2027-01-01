import { writable } from "svelte/store";
import type { InboxThread } from "../../../shared/schemas";
import {
  cursorAfter,
  decodeCursor,
  encodeCursor,
} from "../../../shared/inboxCursor";
import type { Epic, Message, Room } from "../../../shared/room";
import { createApplicationCopy } from "../../features/application/copy";
import {
  createApplicationInbox,
  INBOX_PAGE,
  type inboxFoot,
} from "../../features/application/inbox";
import type { ThreadInboxRow } from "../../features/application/threadInbox";
import { createCell } from "../../lib/cell.svelte";
import { createEvent } from "../../lib/event";

export const ME = "ana@example.test";

/** A slow, fake server of threads, the real owner of the Inbox over it, and the room that the threads are in. */
export function inboxPages(params: URLSearchParams) {
  const number = (key: string, or: number) => Number(params.get(key) ?? or);
  const total = number("total", 35);
  const delay = number("delay", 60);
  const fail = number("fail", 0);
  const failPages = params.get("fail") === "pages";
  const unread = params.get("unread") ?? "";
  const pins = Array.from(
    { length: number("pins", 0) },
    (_, at) => `Fixado ${at + 1}`,
  );
  const unreadAt = new Set(unread.split(",").filter(Boolean).map(Number));
  const t = createApplicationCopy("pt");
  const now = Date.now();
  const isUnread = (at: number) => unread === "all" || unreadAt.has(at);
  const threads = Array.from({ length: total }, (_, at): InboxThread => ({
    book_id: "fixture",
    room: "Site",
    thread: `t${at}`,
    title: `Thread ${at + 1}`,
    why: ["wrote"],
    creator: ME,
    creator_agent: null,
    last: {
      id: at + 1,
      author: ME,
      author_name: "Ana",
      kind: null,
      name: null,
      via: null,
      text: `Mensagem ${at + 1}`,
    },
    ts: now - (at + 1) * 60_000,
    done: false,
    status: "doing",
    tasks: { done: 0, total: 0 },
  }));
  /** The reads so far, and the ones without an answer yet. */
  const reads = createCell(0),
    flying = createCell(0);
  const read = async (
    _signal?: AbortSignal,
    page?: { limit: number; cursor?: string | null },
  ) => {
    const mine = reads.peek() + 1;
    reads.set(mine);
    flying.update((n) => n + 1);
    await new Promise((done) => setTimeout(done, delay));
    flying.update((n) => n - 1);
    if (mine === fail || (failPages && page?.cursor))
      throw Error("Controlled page failure");
    const place = (row: InboxThread) => ({
      ts: row.ts,
      book: row.book_id,
      thread: row.thread,
    });
    const after = decodeCursor(page?.cursor);
    const rest = [...threads]
      .sort((a, b) => b.ts - a.ts)
      .filter((row) => !after || cursorAfter(place(row), after));
    const limit = page?.limit ?? INBOX_PAGE;
    const rows = rest.slice(0, limit);
    return {
      threads: rows,
      next: rest.length > limit ? encodeCursor(place(rows.at(-1)!)) : null,
    };
  };
  const me = { email: ME, waits: [] as unknown[] };
  const person = { me, identityRevision: 1 };
  const answered = createEvent<unknown>(),
    never = createEvent<never>();
  function wait() {
    const ts = Date.now();
    threads[4] = { ...threads[4]!, ts };
    answered.tell({
      ...me,
      waits: [{ book_id: "fixture", thread: "t4", ref: "u", ts }],
    });
  }
  const owner = createApplicationInbox({
    active: () => true,
    state: writable({ route: { kind: "home" }, navigationGeneration: 1 }),
    stateModule: { setThreads() {} },
    personal: {
      state: { current: person, peek: () => person },
      server: { current: me, peek: () => me },
      answered,
      identified: never,
      followed: never,
      peek: () => me,
      invalidate() {},
      api: { inboxThreads: read },
    },
    actions: { sessionLost() {} },
    rootRoom: { published: createEvent() },
    roomScope: () => null,
    ownsRoom: () => true,
  } as unknown as Parameters<typeof createApplicationInbox>[0]);
  const rowsOf = (list: InboxThread[]) =>
    list.map((item): ThreadInboxRow => {
      const red = isUnread(Number(item.thread.slice(1)));
      return {
        key: `fixture/${item.thread}`,
        item,
        status: "doing",
        done: false,
        known: true,
        strong: red,
        badge: { waits: [], count: red ? 1 : 0, level: "mentions" },
        ask: null,
      };
    });
  const ago = (ts: number) => `${Math.round((now - ts) / 60_000)} min`;
  const room = {
    book: { title: "Projeto" },
    pins: pins.map((id) => ({ id })),
    id: "fixture",
    title: "Site",
    me: ME,
    at: 1,
    typing: {},
    unread: [],
    epics: threads.map(
      (one) =>
        ({
          id: one.thread,
          title: one.title,
          owner: "bruno@example.test",
          done: false,
          last: one.ts,
          tasks: [],
        }) as unknown as Epic,
    ),
    messages: threads.map(
      (one, at) =>
        ({
          id: at + 1,
          thread: one.thread,
          author: "bruno@example.test",
          text: `Mensagem ${at + 1}`,
          ts: one.ts,
        }) as Message,
    ),
  } as unknown as Room;
  const vb = {
    t,
    ago,
    name: (email: string) => email,
    avatarVersion: () => null,
    epicBusy: () => null,
    waitsIn: () => [],
    needsYouIn: () => 0,
    boldIn: () => false,
    notificationLevel: () => "mentions" as const,
  };
  return { owner, reads, flying, pins, rowsOf, room, vb, wait };
}

type Owner = ReturnType<typeof inboxPages>["owner"];
type View = Parameters<Parameters<Owner["state"]["subscribe"]>[0]>[0];
/** What the room's list reads of the Inbox's pages. */
export const forYou = (inbox: View, foot: ReturnType<typeof inboxFoot>) => ({
  ids: new Set(inbox.threads.map((row) => row.thread)),
  complete: false,
  previewLimit: INBOX_PAGE,
  loading: !inbox.loaded,
  paging: inbox.more,
  more: inbox.phase === "ready" && inbox.next ? foot.onmore : undefined,
  retry: foot.failed ? foot.onretry : undefined,
});
