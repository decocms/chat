// A message keeps its known source on every send path. The Book uses in-memory SQLite here.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { encodeCall } from "../shared/jsonRpc";
import type { RoomCommand } from "../shared/commands";
import {
  agentSentVia,
  humanSentVia,
  SENT_VIA,
  SENT_VIA_LABELS,
  sentViaOf,
  sentViaText,
} from "../shared/sentVia";
mock.module("cloudflare:workers", () => ({
  DurableObject: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
  WorkerEntrypoint: class {},
  env: {},
}));
const { Book } = await import("../src/book");
const email = "member@example.test",
  room = "abcdef";

function cursor(rows: Record<string, unknown>[], written: number) {
  return {
    toArray: () => rows,
    one: () => {
      if (!rows[0]) throw Error("no row");
      return rows[0];
    },
    rowsWritten: written,
    [Symbol.iterator]: () => rows[Symbol.iterator](),
  };
}
function fixture() {
  const db = new Database(":memory:");
  const sql = {
    exec(query: string, ...params: (string | number | null)[]) {
      const text = query.trim();
      if (!params.length && /;\s*\S/.test(text)) {
        db.exec(text);
        return cursor([], 0);
      }
      const statement = db.query(text);
      if (statement.columnNames.length)
        return cursor(statement.all(...params) as Record<string, unknown>[], 0);
      return cursor([], statement.run(...params).changes);
    },
  };
  const frames: string[] = [];
  const ws = { readyState: 1, send: (frame: string) => frames.push(frame) };
  let reads = 0;
  const statement = (query: string) => {
    const bound = () => ({
      run: async () => ({ meta: { changes: 0 } }),
      first: async () => {
        if (!query.includes("show_message_via")) return null;
        reads++;
        return { show_message_via: 0 };
      },
      all: async () => ({ results: [] }),
    });
    return { bind: bound, ...bound() };
  };
  const ctx = {
    storage: { sql, getAlarm: async () => null, setAlarm: async () => {} },
    waitUntil: (p: unknown) => void Promise.resolve(p).catch(() => {}),
    getWebSockets: () => [ws],
    getTags: () => [email],
    blockConcurrencyWhile: (fn: () => unknown) => fn(),
  };
  const book = new Book(
    ctx as unknown as ConstructorParameters<typeof Book>[0],
    { DB: { prepare: statement } } as unknown as ConstructorParameters<
      typeof Book
    >[1],
  );
  book.set("book_id", room);
  book.reopenIfDone = () => {};
  book.routerActions = async () => ({
    action: null,
    via: null,
    p: 0,
    cost: 0,
    asked: [],
    read: {},
  });
  book.wakeAt = async () => {};
  let rpc = 0;
  const send = async (
    command: Omit<Extract<RoomCommand, { t: "msg" }>, "t">,
  ) => {
    await book.webSocketMessage(
      ws as unknown as WebSocket,
      encodeCall({ t: "msg", ...command }, `r-${++rpc}`),
    );
  };
  const stored = () =>
    (
      db.query(`SELECT sent_via FROM messages ORDER BY id`).all() as {
        sent_via: string | null;
      }[]
    ).map((r) => r.sent_via);
  // What the room pushed: the `msg` events, as the tabs get them.
  const pushed = () =>
    frames
      .map(
        (frame) =>
          JSON.parse(frame) as {
            method?: string;
            params?: { m: { sent_via?: string } };
          },
      )
      .filter((frame) => frame.method === "msg")
      .map((frame) => frame.params?.m.sent_via);
  // What a room read gives (messages.getMany, the room's state): the stored projection.
  const read = () =>
    book
      .messageRows(db.query(`SELECT * FROM messages ORDER BY id`).all())
      .map((m) => m.sent_via);
  return { book, send, stored, pushed, read, reads: () => reads };
}
test("the msg command stores and projects the app without reading the legacy flag", async () => {
  const f = fixture();
  await f.send({ thread: "main", text: "oi", sent_via: "ios" });
  expect(f.stored()).toEqual(["ios"]);
  expect(f.pushed()).toEqual(["ios"]);
  expect(f.read()).toEqual(["ios"]);
  expect(f.reads()).toBe(0);
});

test("another value is dropped, the message still goes; Android Auto's via: car is android-auto", async () => {
  const f = fixture();
  await f.send({ thread: "main", text: "um", sent_via: "fax" });
  await f.send({ thread: "main", text: "dois", via: "car" });
  await f.send({ thread: "main", text: "três", via: "Claude Opus 5.5" });
  await f.send({ thread: "main", text: "quatro" });
  expect(f.stored()).toEqual([null, "android-auto", null, null]);
});

test("HTTP post stores the known app without reading the legacy flag", async () => {
  const f = fixture();
  await f.book.humanPost(room, email, "oi", "main", false, {
    sentVia: "pwa",
  });
  expect(f.stored()).toEqual(["pwa"]);
  expect(f.reads()).toBe(0);
});

test("an agent's post stores its source without reading the legacy flag", async () => {
  const f = fixture();
  await f.book.agentPost(
    room,
    email,
    "feito",
    "main",
    [],
    "Claude Opus 5.5",
    false,
    false,
    undefined,
    undefined,
    undefined,
    "agent-1",
    "agent-1:9b2f8c1e-0d5a-4c7b",
    "claude",
    "claude",
    false,
    false,
    undefined,
    "cli",
  );
  expect(f.stored()).toEqual(["cli"]);
  expect(f.reads()).toBe(0);
});

test("the values, the labels and the agent's app", () => {
  expect(SENT_VIA.every((v) => SENT_VIA_LABELS[v].startsWith("Decochat"))).toBe(
    true,
  );
  expect(sentViaOf("android-auto")).toBe("android-auto");
  expect(sentViaOf("car")).toBeNull();
  expect(sentViaOf(3)).toBeNull();
  expect(humanSentVia(undefined, "car")).toBe("android-auto");
  expect(humanSentVia("ios", "car")).toBe("ios");
  expect(agentSentVia({ sandbox: "sb-1", cli: "1.10.40" })).toBe("studio");
  expect(agentSentVia({ cli: "1.10.40" })).toBe("cli");
  expect(agentSentVia({})).toBe("mcp");
});

test("the words after via: the app, the model without a second deco.chat, nothing for an unknown app", () => {
  expect(sentViaText("ios")).toBe("Decochat for iOS");
  expect(sentViaText("cli", "Claude Opus 5.5")).toBe(
    "Decochat CLI · Claude Opus 5.5",
  );
  expect(sentViaText("cli", "deco-chat CLI")).toBe("Decochat CLI");
  expect(sentViaText("cli", "Antigravity · Gemini 3.8 Flash")).toBe(
    "Decochat CLI · Antigravity · Gemini 3.8 Flash",
  );
  expect(sentViaText("fax")).toBeNull();
  expect(sentViaText(undefined, "Claude")).toBeNull();
});
