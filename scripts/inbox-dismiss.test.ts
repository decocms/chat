// "Dispensar até precisar de você" in the smart Inbox (deco.chat thread 732daf8a, Dex: A + C, private per person; mock
// v5, Pamela m7690). A: the thread leaves your Inbox with no line in the room, and comes back when something needs you
// (a mention, your agent's ask, a task of yours in review or given to you, a reminder or a broadcast), with why. C:
// "Dispensar N paradas…" offers only "responder" or "revisar" rows that you read and left, that went on without you,
// or that the asker solved. The room's own code (src/book.ts) runs over a real SQLite; the brief's rule is pure.
//   bun test scripts/inbox-dismiss.test.ts
import { Database } from "bun:sqlite";
import { describe, expect, mock, test } from "bun:test";
import { classifyBrief, SWEEP_QUIET_MS, sweepWhy } from "../shared/inboxBrief";
import type { InboxThread, MeWait } from "../shared/schemas";
import type { z } from "zod/mini";

// The same stub as the other room tests (scripts/inbox-brief-open.test.ts): one module for every file of a `bun test` run.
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
  WorkflowEntrypoint: class {},
  env: {},
}));
const { Book } = await import("../src/book");

const ANA = "ana@example.test";
const BIA = "bia@example.test";
const ROOM = "b1e9be13fb69";
const NOW = Date.parse("2026-12-23T12:00:00-03:00");
const DAY = 864e5;

function room(tasks: { id: string; owner: string | null }[] = []) {
  const db = new Database(":memory:");
  db.run(`CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT)`);
  db.run(
    `CREATE TABLE messages (id INTEGER PRIMARY KEY, thread TEXT, author TEXT, kind TEXT, text TEXT, refs TEXT,
      private_to TEXT, deleted INTEGER, for_who TEXT, quiet_line INTEGER, tag TEXT, client_id TEXT)`,
  );
  db.run(
    `CREATE TABLE thread_dismissals (email TEXT, thread TEXT, marker INTEGER, dismissed INTEGER, synced INTEGER,
      revision INTEGER, back TEXT, back_at INTEGER, dismissed_at INTEGER, PRIMARY KEY (email, thread))`,
  );
  db.run(
    `CREATE TABLE thread_reads (email TEXT, thread TEXT, last_id INTEGER, PRIMARY KEY (email, thread))`,
  );
  for (const [id, author, text] of [
    [1, BIA, "Qual das duas?"],
    [2, BIA, "@ana olha aqui"],
  ] as const)
    db.run(
      `INSERT INTO messages (id, thread, author, text) VALUES (?, 't1', ?, ?)`,
      [id, author, text],
    );
  const said: string[] = [];
  const read: [string, string, number | undefined][] = [];
  const book = Object.create(Book.prototype) as InstanceType<typeof Book>;
  const none = (): void => {};
  const epics = () => [
    {
      id: "t1",
      title: "Copy do onboarding",
      done: false,
      tasks: tasks.map((t) => ({
        id: t.id,
        title: t.id,
        done: false,
        status: "todo" as const,
        owner: t.owner,
      })),
    },
  ];
  for (const [name, value] of Object.entries({
    sql: {
      exec(sql: string, ...args: (string | number | null)[]) {
        const rows = db.query(sql).all(...args) as Record<string, unknown>[];
        return {
          toArray: () => rows,
          one: () => rows[0],
          [Symbol.iterator]: () => rows[Symbol.iterator](),
        };
      },
    },
    env: { DB: { prepare: () => ({ bind: () => ({ run: async () => {} }) }) } },
    ctx: { waitUntil: (p: Promise<unknown>) => void p.catch(none) },
    en: false,
    members: async () => [ANA, BIA],
    names: async () => ({}),
    handles: async () => ({}),
    uids: async () => ({}),
    epics,
    vibeSay: (_kind: string, _thread: string, text: string) => {
      said.push(text);
      return { id: 99 };
    },
    readThread: (email: string, thread: string, upto?: number) =>
      void read.push([email, thread, upto]),
    threadFollowChanged: none,
    syncThreadDismissals: async () => {},
    wakeAt: async () => {},
  }))
    Object.defineProperty(book, name, { value, writable: true });
  const row = (email = ANA) =>
    db
      .query(
        `SELECT dismissed, back, coalesce(revision, marker) AS revision, dismissed_at FROM thread_dismissals
         WHERE email = ? AND thread = 't1'`,
      )
      .get(email) as {
      dismissed: number;
      back: string | null;
      revision: number;
      dismissed_at: number | null;
    } | null;
  // The private method, as the room command runs it (thread.dismiss with private: true).
  const dismiss = (quiet: boolean, client = "c1") =>
    (
      book as unknown as {
        dismissThread(
          email: string,
          thread: string,
          clientId: string,
          seenId?: number,
          quiet?: boolean,
        ): Promise<unknown>;
      }
    ).dismissThread(ANA, "t1", client, undefined, quiet);
  return { db, book, said, read, row, dismiss, epics };
}

describe("A: Dispensar until something needs you", () => {
  test("private: no line in the room, dismissed for you only, read up to what you saw", async () => {
    const r = room();
    const out = (await r.dismiss(true)) as { revision: number };
    expect(r.said).toEqual([]);
    expect(r.row()).toMatchObject({ dismissed: 1, back: null, revision: 2 });
    expect(out.revision).toBe(2);
    expect(r.row(BIA)).toBeNull();
    expect(r.read).toEqual([[ANA, "t1", 2]]);
  });
  test("private: the same client_id again changes nothing", async () => {
    const r = room();
    await r.dismiss(true);
    const again = (await r.dismiss(true)) as { revision: number };
    expect(again.revision).toBe(2);
    expect(r.said).toEqual([]);
  });
  test("the sidebar's dismissal still says it in the room", async () => {
    const r = room();
    await r.dismiss(false);
    expect(r.said.length).toBe(1);
    expect(r.said[0]).toContain("não acompanha mais esta thread");
  });
  test("your agent's new ask brings it back, with why", async () => {
    const r = room();
    await r.dismiss(true);
    expect(r.book.restoreForNeed(ANA, "t1", "agent", 3)).toBe(true);
    expect(r.row()).toMatchObject({ dismissed: 0, back: "agent", revision: 3 });
  });
  test("an ask from before the dismissal does not (the same ask written again)", async () => {
    const r = room();
    await r.dismiss(true);
    expect(r.book.restoreForNeed(ANA, "t1", "agent", 2)).toBe(false);
    expect(r.row()?.dismissed).toBe(1);
  });
  test("a task in review, a reminder and a broadcast bring it back; a room's main never is dismissed", async () => {
    for (const back of ["review", "reminder", "broadcast"] as const) {
      const r = room();
      await r.dismiss(true);
      expect(r.book.restoreForNeed(ANA, "t1", back)).toBe(true);
      expect(r.row()?.back).toBe(back);
    }
    const r = room();
    expect(r.book.restoreForNeed(ANA, "main", "agent")).toBe(false);
  });
  test("a thread you did not dismiss is not touched", () => {
    const r = room();
    expect(r.book.restoreForNeed(ANA, "t1", "review")).toBe(false);
    expect(r.row()).toBeNull();
  });
  test("dismissing again clears the old reason", async () => {
    const r = room();
    await r.dismiss(true);
    r.book.restoreForNeed(ANA, "t1", "agent", 3);
    await r.dismiss(true, "c2");
    expect(r.row()).toMatchObject({ dismissed: 1, back: null });
  });
  test("a task given to you brings it back; the first look at the board only writes the owners down", async () => {
    const tasks: { id: string; owner: string | null }[] = [
      { id: "k1", owner: ANA },
    ];
    const r = room(tasks);
    await r.dismiss(true);
    r.book.tasksGiven(r.epics() as never);
    expect(r.row()?.dismissed).toBe(1);
    // Someone else's task: nothing for Ana.
    tasks.push({ id: "k2", owner: BIA });
    r.book.tasksGiven(r.epics() as never);
    expect(r.row()?.dismissed).toBe(1);
    tasks.push({ id: "k3", owner: ANA });
    r.book.tasksGiven(r.epics() as never);
    expect(r.row()).toMatchObject({ dismissed: 0, back: "task" });
  });
});

type Wait = z.infer<typeof MeWait>;
const wait = (w: Partial<Wait> & Pick<Wait, "ref">): Wait => ({
  book_id: ROOM,
  room: "Produto",
  thread: "t1",
  topic: "Copy do onboarding",
  author: BIA,
  author_name: "Bia",
  text: "Qual das duas?",
  ts: NOW - 5 * DAY,
  ...w,
});
const thread = (t: Partial<InboxThread> = {}): InboxThread => ({
  book_id: ROOM,
  room: "Produto",
  thread: "t1",
  title: "Copy do onboarding",
  why: ["need"],
  creator: BIA,
  creator_agent: null,
  last: {
    id: 9,
    author: "davi@example.test",
    author_name: "Davi",
    kind: null,
    name: null,
    via: null,
    text: "Vamos de B.",
  },
  ts: NOW - 4 * DAY,
  done: false,
  status: "doing",
  tasks: { done: 0, total: 0 },
  read_id: 9,
  ...t,
});
const brief = (waits: Wait[], threads: InboxThread[] = [thread()]) =>
  classifyBrief({ me: ANA, name: "Ana", waits, threads, now: NOW });

// The way back (deco.chat thread 1bc9d93e): the triage's 5 s "Desfazer" and "Trazer de volta" in "N dispensadas".
describe("thread.undismiss", () => {
  const undismiss = (r: ReturnType<typeof room>, via: "undo" | "list") =>
    r.book.undismissThread(ANA, "t1", via);
  test("a private dismissal knows when it happened; the sidebar's does not", async () => {
    const r = room();
    await r.dismiss(true);
    expect(r.row()?.dismissed_at).toBeGreaterThan(0);
    const s = room();
    await s.dismiss(false);
    expect(s.row()?.dismissed_at).toBeNull();
  });
  test("undo: back in your Inbox as if never dismissed, no reason", async () => {
    const r = room();
    await r.dismiss(true);
    expect(undismiss(r, "undo")).toEqual({ ok: true });
    expect(r.row()).toMatchObject({
      dismissed: 0,
      back: null,
      revision: 3,
      dismissed_at: null,
    });
  });
  test("Trazer de volta: back, and the brief says you brought it back", async () => {
    const r = room();
    await r.dismiss(true);
    undismiss(r, "list");
    expect(r.row()).toMatchObject({ dismissed: 0, back: "restored" });
  });
  test("only a private dismissal that is still on; never a room's main", async () => {
    const r = room();
    expect(undismiss(r, "undo")).toMatchObject({ status: 404 });
    await r.dismiss(false);
    expect(undismiss(r, "undo")).toMatchObject({ status: 404 });
    expect(r.row()?.dismissed).toBe(1);
    const s = room();
    await s.dismiss(true);
    undismiss(s, "undo");
    expect(undismiss(s, "undo")).toMatchObject({ status: 404 });
    expect(s.book.undismissThread(ANA, "main", "list")).toMatchObject({
      status: 404,
    });
  });
  test("dismissed again after an undo: a private dismissal again", async () => {
    const r = room();
    await r.dismiss(true);
    undismiss(r, "undo");
    await r.dismiss(true, "c2");
    expect(r.row()).toMatchObject({ dismissed: 1, back: null });
    expect(r.row()?.dismissed_at).toBeGreaterThan(0);
  });
});

describe("the brief and a dismissed thread", () => {
  test("a dismissed thread is not in Precisa de você, whatever waits there", () => {
    const b = brief([
      wait({ ref: "m5", thread_dismissed: 1 }),
      wait({ ref: "t9", author: "", thread_dismissed: 1 }),
    ]);
    expect(b.needs).toEqual([]);
    expect(b.total.needs).toBe(0);
  });
  test("a thread that came back says why", () => {
    const b = brief([
      wait({
        ref: "a7",
        author: "",
        text: "⏸ Seu Claude pede permissão",
        ts: NOW - 3600e3,
        thread_back: "agent",
      }),
    ]);
    expect(b.needs[0]).toMatchObject({ verb: "approve", back: "agent" });
  });
  test("a thread you brought back says so", () => {
    const b = brief([wait({ ref: "m5", thread_back: "restored" })]);
    expect(b.needs[0]?.back).toBe("restored");
  });
  test("an unknown reason is left out", () => {
    const b = brief([wait({ ref: "m5", thread_back: "other" })]);
    expect(b.needs[0]?.back).toBeUndefined();
  });
});

describe("C: which rows Dispensar N paradas… offers", () => {
  test("the conversation went on without you", () => {
    expect(brief([wait({ ref: "m5" })]).sweep).toEqual([
      expect.objectContaining({ key: `${ROOM}/t1`, why: "moved" }),
    ]);
  });
  test("the person who asked solved it", () => {
    const b = brief(
      [wait({ ref: "m5" })],
      [
        thread({
          last: {
            id: 9,
            author: BIA,
            author_name: "Bia",
            kind: null,
            name: null,
            via: null,
            text: "Retro feita, obrigada!",
          },
        }),
      ],
    );
    expect(b.sweep?.[0]?.why).toBe("resolved");
  });
  test("you read it and moved on", () => {
    const b = brief(
      [wait({ ref: "t3", author: "", ts: NOW - 5 * DAY })],
      [thread({ ts: NOW - 6 * DAY, read_id: 9 })],
    );
    expect(b.needs[0]?.verb).toBe("review");
    expect(b.sweep?.[0]?.why).toBe("read");
  });
  test("decide, approve, do and confirm never", () => {
    for (const w of [
      wait({ ref: "a1", author: "", text: "❓ qual?" }),
      wait({ ref: "b1", author: "", text: "⏸ Seu agent espera" }),
      wait({ ref: "c1", text: "done|" }),
    ])
      expect(brief([w]).sweep).toEqual([]);
    // A reply row that also holds your agent's ask is "decidir": out.
    expect(
      brief([wait({ ref: "m5" }), wait({ ref: "a1", author: "", text: "?" })])
        .sweep,
    ).toEqual([]);
  });
  test("never an ask newer than the floor, a row that came back, a room's main or an unread one that went on", () => {
    expect(
      brief([wait({ ref: "m5", ts: NOW - SWEEP_QUIET_MS + 60e3 })]).sweep,
    ).toEqual([]);
    expect(brief([wait({ ref: "m5", thread_back: "mention" })]).sweep).toEqual(
      [],
    );
    expect(
      brief([wait({ ref: "m5", thread: "main" })], [thread({ thread: "main" })])
        .sweep,
    ).toEqual([]);
    // Unread for you (u) and newer lines: you never saw it go on.
    expect(
      brief([wait({ ref: "ut1", author: "" })], [thread({ read_id: 2 })]).sweep,
    ).toEqual([]);
  });
  test("an asker's line that says it is not solved yet is not solved", () => {
    expect(
      sweepWhy(
        { thread: "t1", verb: "reply", refs: ["ut1"] },
        thread({
          read_id: 2,
          last: {
            id: 9,
            author: BIA,
            author_name: "Bia",
            kind: null,
            name: null,
            via: null,
            text: "ainda não foi feito",
          },
        }),
        NOW - 5 * DAY,
        BIA,
        ANA,
        NOW,
      ),
    ).toBeNull();
  });
  test("rows past the card's 12 are offered too", () => {
    const waits = Array.from({ length: 16 }, (_, i) =>
      wait({ ref: `m${i}`, thread: `t${i}`, topic: `Thread ${i}` }),
    );
    const threads = waits.map((w) => thread({ thread: w.thread }));
    const b = brief(waits, threads);
    expect(b.needs.length).toBe(12);
    expect(b.sweep?.length).toBe(16);
  });
});
