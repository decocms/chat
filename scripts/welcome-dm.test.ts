// What you write in your DM with @chat goes to your Inbox (web/features/welcome/conversation/dmSend.ts). It is never
// lost: a refused message, or one with no answer, waits in the DM and in this browser, for your account only. The
// Inbox is the real one here: the app's client, the Worker's route (src/api.ts) and the room's own code and SQLite
// (src/book.ts), so "one message" is counted in the room's table.
//   bun test scripts/welcome-dm.test.ts
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { Hono } from "hono";
import { get } from "svelte/store";
import type { Room } from "../shared/room";
import type { FetchLike } from "../web/app/transport";
import { createRoomApi } from "../web/app/transport";
import { createComposerDrafts } from "../web/features/composer/drafts";
import { storageDrafts } from "../web/features/composer/draftStore";
import { storageOutbox } from "../web/features/composer/outbox";
import {
  createDmSend,
  DM_ROOM,
} from "../web/features/welcome/conversation/dmSend";
import { createWelcomeSession } from "../web/features/welcome/session";

mock.module("cloudflare:workers", () => ({
  DurableObject: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
}));
const { Book } = await import("../src/book");
const { api } = await import("../src/api");

const ANA = "ana@x.test",
  BIA = "bia@x.test",
  INBOX = "si0123456789abcdef0123";

/** The room's SQLite (ctx.storage.sql) over bun:sqlite. */
function sqlStorage(db: Database) {
  return {
    exec(query: string, ...binds: unknown[]) {
      const many = query.split(";").filter((q) => q.trim()).length > 1;
      let rows: Record<string, unknown>[] = [];
      if (many && !binds.length) db.run(query);
      else {
        const stmt = db.query(query);
        if (stmt.columnNames.length)
          rows = stmt.all(...(binds as never[])) as Record<string, unknown>[];
        else db.run(query, binds as never[]);
      }
      return {
        toArray: () => rows,
        one: () => {
          if (!rows[0]) throw new Error("no row");
          return rows[0];
        },
        [Symbol.iterator]: () => rows[Symbol.iterator](),
      };
    },
    databaseSize: 0,
  };
}
const nothing = () => {
  const stmt = {
    bind: () => stmt,
    first: async () => null,
    all: async () => ({ results: [] }),
    run: async () => ({ meta: { changes: 0 } }),
    raw: async () => [],
  };
  return stmt;
};
type Mode = "ok" | "refused" | "lost answer" | "down";
/** Ana's Inbox behind the Worker's route. `mode`: what the next posts meet on their way. */
function server() {
  const kv = new Map<string, unknown>();
  const room = new Book(
    {
      storage: {
        sql: sqlStorage(new Database(":memory:")),
        kv: {
          get: (key: string) => kv.get(key),
          put: (key: string, value: unknown) => void kv.set(key, value),
          delete: (key: string) => kv.delete(key),
        },
        setAlarm: async () => {},
        getAlarm: async () => null,
      },
      waitUntil: (work: Promise<unknown>) => void work.catch(() => {}),
      getWebSockets: () => [],
      blockConcurrencyWhile: (work: () => Promise<unknown>) => work(),
    } as never,
    { DB: { prepare: nothing, batch: async () => [] } } as never,
  );
  room.bind(INBOX);
  let account = ANA;
  const state = { mode: "ok" as Mode, posts: [] as string[] };
  const app = new Hono<{ Variables: { email: string; svc: never } }>()
    .use(async (c, next) => {
      c.set("svc", {
        isMember: async (id: string) => id === INBOX && account === ANA,
        humanPost: (
          id: string,
          text: string,
          thread: string,
          clientId: string | undefined,
          extra: object,
        ) =>
          room.humanPost(id, account, text, thread, false, {
            clientId,
            ...extra,
          }),
        track: () => {},
      } as never);
      await next();
    })
    .route("/", api as never);
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(
      new URL(String(input), "http://app.test"),
      init,
    );
    const sent = (await request.clone().json()) as { client_id?: string };
    state.posts.push(sent.client_id ?? "none");
    if (state.mode === "down") throw new TypeError("Failed to fetch");
    if (state.mode === "refused")
      return Response.json(
        { ok: false, error: "rate limited" },
        { status: 429 },
      );
    const answer = await app.fetch(request);
    if (state.mode === "lost answer") throw new TypeError("Failed to fetch");
    return answer;
  }) as FetchLike;
  return Object.assign(state, {
    fetcher,
    signIn: (email: string) => (account = email),
    stored: () =>
      room.sql
        .exec(
          `SELECT author, text, client_id FROM messages WHERE author = ? ORDER BY id`,
          ANA,
        )
        .toArray() as { text: string; client_id: string }[],
  });
}
type Server = ReturnType<typeof server>;

/** The browser's storage: all that a reload keeps. */
function memory() {
  const kept = new Map<string, string>();
  return {
    get length() {
      return kept.size;
    },
    key: (index: number) => [...kept.keys()][index] ?? null,
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
    clear: () => kept.clear(),
  } as Storage;
}
const dmOf = (account: string) =>
  ({
    id: DM_ROOM,
    me: account,
    members: [account],
    messages: [],
    epics: [],
    book: { title: "@chat", owner: account },
  }) as unknown as Room;
/** One life of the page. A reload is another one over the same storage; the clock runs only when a test says so. */
function page(storage: Storage, inbox: Server, account = ANA) {
  const timers: (() => void)[] = [];
  const clock = {
    now: () => Date.now(),
    schedule: (run: () => void) => timers.push(run),
    cancel: (id: unknown) => void (timers[(id as number) - 1] = () => {}),
  };
  const drafts = createComposerDrafts(
    clock,
    storageDrafts(storage),
    storageOutbox(storage),
  );
  const session = createWelcomeSession(
    account,
    null,
    false,
    undefined,
    { smartInbox: async () => ({ id: INBOX }) } as never,
    (room, text, clientId) =>
      createRoomApi(room, inbox.fetcher).postMessage({
        text,
        client_id: clientId,
      }),
  );
  const closed: string[] = [];
  const open = () => {
    const dm = createDmSend({
      drafts,
      room: () => dmOf(account),
      toInbox: session.toInbox,
      onaccepted: () => closed.push("closed"),
      noUpload: async () => {
        throw new Error("no upload");
      },
    });
    return { dm, close: dm.open() };
  };
  const { dm, close } = open();
  const entry = drafts.entry({ account, roomId: DM_ROOM, thread: "main" });
  return {
    dm,
    open,
    /** You leave the DM; the page stays. */
    close,
    closed,
    drafts,
    unsent: () => get(dm.outbox.items),
    /** Every wait of the page ends: the 16 s for a room's copy too. */
    later: () => timers.splice(0).forEach((run) => run()),
    write(text: string) {
      entry.edit(text);
      return entry.submit();
    },
  };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

test("a message that the Inbox takes leaves the DM at once, and the DM closes", async () => {
  const inbox = server(),
    storage = memory(),
    here = page(storage, inbox);
  await here.write("oi");
  expect(here.closed).toEqual(["closed"]);
  expect(here.unsent()).toEqual([]);
  expect(storage.length).toBe(0);
  here.later();
  await settle();
  expect(here.unsent()).toEqual([]);
  expect(inbox.stored().map((m) => m.text)).toEqual(["oi"]);
});

test("a slow answer: the message is on its way, never 'Não enviada', also when you left the DM", async () => {
  const inbox = server(),
    storage = memory(),
    here = page(storage, inbox);
  const sending = here.write("devagar");
  expect(here.unsent()[0]?.status).toBe("sending");
  here.later();
  expect(here.unsent()[0]?.status).toBe("sending");
  // You leave the DM and open it again before the answer: no second post.
  here.close();
  const again = here.open();
  again.close();
  await sending;
  // You left: the Inbox does not open over what you do now.
  expect(here.closed).toEqual([]);
  here.later();
  expect(here.unsent()).toEqual([]);
  expect(inbox.posts).toHaveLength(1);
  expect(inbox.stored()).toHaveLength(1);
});

test("a refused message stays, also after a reload, and 'Tentar de novo' sends it under the same id", async () => {
  const inbox = server(),
    storage = memory(),
    before = page(storage, inbox);
  inbox.mode = "refused";
  await before.write("não perca isto");
  expect(before.closed).toEqual([]);
  expect(before.unsent()).toMatchObject([
    { text: "não perca isto", status: "failed", error: "rate limited" },
  ]);
  const after = page(storage, inbox);
  await settle();
  // Refused is refused: it does not go again by itself.
  expect(inbox.posts).toHaveLength(1);
  expect(after.unsent()).toMatchObject([
    { text: "não perca isto", status: "failed" },
  ]);
  inbox.mode = "ok";
  after.dm.outbox.retry(after.unsent()[0]!.clientId);
  await settle();
  expect(after.unsent()).toEqual([]);
  expect(after.closed).toEqual(["closed"]);
  expect(new Set(inbox.posts).size).toBe(1);
  expect(inbox.stored()).toMatchObject([
    { text: "não perca isto", client_id: inbox.posts[0]! },
  ]);
});

test("the Inbox took it and the answer was lost: after a reload it goes once more, and the Inbox keeps one", async () => {
  const inbox = server(),
    storage = memory(),
    before = page(storage, inbox);
  inbox.mode = "lost answer";
  await before.write("uma vez só");
  expect(inbox.stored()).toHaveLength(1);
  expect(before.unsent()).toMatchObject([
    { status: "failed", error: "disconnected" },
  ]);
  inbox.mode = "ok";
  const after = page(storage, inbox);
  await settle();
  expect(inbox.posts).toHaveLength(2);
  expect(inbox.posts[1]).toBe(inbox.posts[0]!);
  expect(inbox.stored()).toHaveLength(1);
  expect(after.unsent()).toEqual([]);
  expect(after.closed).toEqual(["closed"]);
});

test("no connection: one automatic try, then it waits for you", async () => {
  const inbox = server(),
    storage = memory();
  inbox.mode = "down";
  await page(storage, inbox).write("sem rede");
  page(storage, inbox);
  await settle();
  const third = page(storage, inbox);
  await settle();
  expect(inbox.posts).toHaveLength(2);
  expect(third.unsent()).toMatchObject([
    { text: "sem rede", status: "failed" },
  ]);
  third.dm.outbox.discard(third.unsent()[0]!.clientId);
  expect(storage.length).toBe(0);
});

test("what you wrote is your account's: another one in this browser does not see it or send it", async () => {
  const inbox = server(),
    storage = memory();
  inbox.mode = "down";
  await page(storage, inbox).write("só da Ana");
  inbox.mode = "ok";
  inbox.signIn(BIA);
  const bia = page(storage, inbox, BIA);
  await settle();
  expect(bia.unsent()).toEqual([]);
  expect(inbox.posts).toHaveLength(1);
  inbox.signIn(ANA);
  const ana = page(storage, inbox);
  await settle();
  expect(ana.unsent()).toEqual([]);
  expect(inbox.stored()).toMatchObject([{ text: "só da Ana" }]);
});

test("the account changes in an open page: the message on its way is not shown or sent for the next one", async () => {
  const inbox = server(),
    storage = memory(),
    here = page(storage, inbox);
  inbox.mode = "down";
  const sending = here.write("só da Ana");
  // Application.svelte: another identity resets the drafts.
  here.drafts.reset();
  await sending;
  const bia = here.drafts.entry({
    account: BIA,
    roomId: DM_ROOM,
    thread: "main",
  });
  expect(get(bia.outbox)).toEqual([]);
  expect(here.closed).toEqual([]);
});

test("sign-out removes what waited", async () => {
  const inbox = server(),
    storage = memory();
  inbox.mode = "down";
  const here = page(storage, inbox);
  await here.write("só da Ana");
  // services.ts, the sign-out's `success`.
  storageDrafts(storage).clear();
  storageOutbox(storage).clear();
  inbox.mode = "ok";
  const again = page(storage, inbox);
  await settle();
  expect(storage.length).toBe(0);
  expect(again.unsent()).toEqual([]);
  expect(inbox.posts).toHaveLength(1);
  expect(inbox.stored()).toEqual([]);
});
