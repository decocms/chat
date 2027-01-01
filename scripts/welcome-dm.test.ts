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
import { createHomeApi } from "../web/features/home/api";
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
  INBOX = "si0123456789abcdef0123",
  BIAS = "si3210fedcba9876543210";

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
function inboxRoom(id: string) {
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
  room.bind(id);
  return room;
}
/** The two Inboxes behind the Worker's routes. `signIn`: the cookie that the next requests carry. `mode`: what the next
 *  posts meet on their way. */
function server() {
  const rooms = { [INBOX]: inboxRoom(INBOX), [BIAS]: inboxRoom(BIAS) };
  const inboxOf = (email: string) => (email === ANA ? INBOX : BIAS);
  let account = ANA;
  const state = { mode: "ok" as Mode, posts: [] as string[] };
  const app = new Hono<{ Variables: { email: string; svc: never } }>()
    .use(async (c, next) => {
      c.set("email", account);
      c.set("svc", {
        sameOrigin: true,
        openSmartInbox: async () => inboxOf(account),
        isMember: async (id: string) => id === inboxOf(account),
        humanPost: (
          id: string,
          text: string,
          thread: string,
          clientId: string | undefined,
          extra: object,
        ) =>
          rooms[id]!.humanPost(id, account, text, thread, false, {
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
    if (request.url.endsWith("/api/smart-inbox")) return app.fetch(request);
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
    stored: (email = ANA) =>
      rooms[inboxOf(email)]!.sql.exec(
        `SELECT author, text, client_id FROM messages WHERE author = ? ORDER BY id`,
        email,
      ).toArray() as { text: string; client_id: string }[],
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
    createHomeApi(inbox.fetcher),
    (room, text, clientId) =>
      createRoomApi(room, inbox.fetcher).postMessage({
        text,
        client_id: clientId,
      }),
  );
  const closed: string[] = [];
  const open = (who = account) => {
    const dm = createDmSend({
      drafts,
      room: () => dmOf(who),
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

test("you leave the DM and come back before the answer: the message leaves and the DM closes, once", async () => {
  const inbox = server(),
    storage = memory(),
    here = page(storage, inbox);
  const sending = here.write("volto já");
  here.close();
  const again = here.open();
  // The first visit's end again, late: it does not take the second one off the screen.
  here.close();
  await sending;
  expect(here.closed).toEqual(["closed"]);
  expect(get(again.dm.outbox.items)).toEqual([]);
  expect(inbox.posts).toHaveLength(1);
  expect(inbox.stored()).toHaveLength(1);
});

test("somebody else's DM is on screen when the answer comes: it stays open", async () => {
  const inbox = server(),
    here = page(memory(), inbox);
  const sending = here.write("só da Ana");
  here.close();
  here.open(BIA);
  await sending;
  expect(inbox.stored()).toHaveLength(1);
  expect(here.closed).toEqual([]);
});

/** Another tab signs in as Bia; this page is still Ana's. `known`: this page had asked for Ana's Inbox before. */
for (const known of [false, true])
  test(`another tab signs in as Bia (Ana's Inbox ${known ? "" : "not "}known): Ana's message goes to no one, by itself or by hand`, async () => {
    const inbox = server(),
      storage = memory();
    inbox.mode = "down";
    const before = page(storage, inbox);
    await before.write("só da Ana");
    expect(before.unsent()).toMatchObject([{ error: "disconnected" }]);
    inbox.mode = "ok";
    inbox.signIn(BIA);
    // The page that knows the Inbox opens the DM again; the one that does not is a reload.
    const here = known ? before : page(storage, inbox);
    if (known) {
      here.close();
      here.open();
    }
    await settle();
    expect(here.unsent()).toMatchObject([
      { text: "só da Ana", status: "failed" },
    ]);
    here.dm.outbox.retry(here.unsent()[0]!.clientId);
    await settle();
    await here.write("outra da Ana");
    expect(here.unsent()).toHaveLength(2);
    expect(here.closed).toEqual([]);
    expect(inbox.stored(ANA)).toEqual([]);
    expect(inbox.stored(BIA)).toEqual([]);
    // Ana signs in again: nothing was lost.
    inbox.signIn(ANA);
    for (const { clientId } of here.unsent()) {
      here.dm.outbox.retry(clientId);
      await settle();
    }
    expect(here.unsent()).toEqual([]);
    expect(inbox.stored(ANA).map((m) => m.text)).toEqual([
      "só da Ana",
      "outra da Ana",
    ]);
    expect(inbox.stored(BIA)).toEqual([]);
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
