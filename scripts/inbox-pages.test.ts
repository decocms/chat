import { describe, expect, test } from "bun:test";
import { get, writable } from "svelte/store";
import { encodeCursor } from "../shared/inboxCursor";
import type { InboxThread } from "../shared/schemas";
import { createApplicationInbox } from "../web/features/application/inbox";

// The Inbox's pages over a fake server that answers as src/rooms.ts inboxThreadsPage: a refresh keeps what the list
// already reached.
const ME = "ana@example.test";
const thread = (at: number, book = "room"): InboxThread =>
  ({ book_id: book, thread: `t${at}`, ts: 100_000 - at }) as InboxThread;

function setup(total: number, room?: string, opaque = false) {
  let threads = Array.from({ length: total }, (_, at) => thread(at + 1));
  const reads: { limit: number; cursor?: string }[] = [];
  const me = { email: ME, waits: [] as unknown[] };
  const server = writable(me);
  let wait = 0;
  const owner = createApplicationInbox(
    {
      active: () => true,
      state: writable({ route: { kind: "home" }, navigationGeneration: 1 }),
      stateModule: { setThreads() {} },
      personal: {
        state: writable({ me, identityRevision: 1 }),
        server,
        followingProjected: writable(null),
        peek: () => me,
        invalidate() {},
        api: {
          inboxThreads: async (
            _signal: AbortSignal,
            page: { limit: number; cursor?: string },
          ) => {
            reads.push(page);
            const sorted = [...threads].sort((a, b) => b.ts - a.ts);
            const from = page.cursor?.startsWith("at-")
              ? Number(page.cursor.slice(3))
              : page.cursor
                ? sorted.findIndex(
                    (row) => row.ts < JSON.parse(atob(page.cursor!))[0],
                  )
                : 0;
            const rows = from < 0 ? [] : sorted.slice(from, from + page.limit);
            const last = rows.at(-1);
            return {
              threads: rows,
              next:
                last && rows.length === page.limit
                  ? opaque
                    ? `at-${from + rows.length}`
                    : encodeCursor({
                        ts: last.ts,
                        book: last.book_id,
                        thread: last.thread,
                      })
                  : null,
            };
          },
        },
      },
      actions: { sessionLost() {} },
      rootRoom: { state: writable(null) },
      roomScope: () => null,
      ownsRoom: () => true,
    } as unknown as Parameters<typeof createApplicationInbox>[0],
    undefined,
    room,
  );
  const rest = () => new Promise((done) => setTimeout(done, 5));
  return {
    owner,
    reads,
    rest,
    view: () => get(owner.state),
    ids: () => get(owner.state).threads.map((row) => row.thread),
    async more(long = true) {
      owner.loadMore(get(owner.state).binding!, long);
      await rest();
    },
    /** Something waits on you in a thread: it has a new message, and /api/me's waits changed. */
    async wait(id: string) {
      wait++;
      threads = threads.map((row) =>
        row.thread === id ? { ...row, ts: 200_000 + wait } : row,
      );
      server.set({
        ...me,
        waits: [{ book_id: "room", thread: id, ref: "u", ts: wait }],
      });
      await rest();
    },
    /** Threads that got a new message while no refresh ran (a tab asleep), oldest first. */
    bump(ids: string[]) {
      for (const id of ids) {
        wait++;
        threads = threads.map((row) =>
          row.thread === id ? { ...row, ts: 200_000 + wait } : row,
        );
      }
    },
    /** Its last message was deleted: it goes down the list. */
    sink(id: string, ts: number) {
      threads = threads.map((row) =>
        row.thread === id ? { ...row, ts } : row,
      );
    },
    server: () => threads,
    remove(id: string) {
      threads = threads.filter((row) => row.thread !== id);
    },
  };
}

for (const room of [undefined, "room"])
  describe(room ? "a room's Pra você" : "the Inbox", () => {
    test("a refresh keeps the pages already reached, and where they end", async () => {
      const list = setup(300, room);
      list.owner.open();
      await list.rest();
      await list.more();
      await list.more();
      expect(list.ids()).toHaveLength(110);
      const { next } = list.view();
      list.reads.length = 0;
      await list.wait("t3");
      expect(list.ids()).toContain("t85");
      expect(new Set(list.ids()).size).toBe(110);
      expect(list.ids()).toHaveLength(110);
      expect(list.ids()[0]).toBe("t3");
      expect(list.view().next).toBe(next);
      // The first page and one page of the rest, whatever the length.
      expect(list.reads).toHaveLength(2);
      // The next page goes on from there.
      await list.more();
      expect(list.ids()).toHaveLength(160);
      expect(new Set(list.ids()).size).toBe(160);
    });
    test("a new row on top does not push out the last one", async () => {
      const list = setup(30, room);
      list.owner.open();
      await list.rest();
      await list.wait("t25");
      expect(list.ids().sort()).toEqual(
        [...Array.from({ length: 10 }, (_, at) => `t${at + 1}`), "t25"].sort(),
      );
      expect(list.reads).toHaveLength(2);
    });
    test("a list read to its end stays at its end", async () => {
      const list = setup(70, room);
      list.owner.open();
      await list.rest();
      await list.more();
      await list.more();
      expect(list.view().next).toBeNull();
      await list.wait("t2");
      expect(list.ids()).toHaveLength(70);
      expect(list.view().next).toBeNull();
    });
    test("a thread that left the list goes: at once on the first page, in turn after it", async () => {
      const list = setup(300, room);
      list.owner.open();
      await list.rest();
      await list.more();
      await list.more();
      await list.more();
      expect(list.ids()).toHaveLength(160);
      list.remove("t20");
      list.remove("t140");
      await list.wait("t1");
      expect(list.ids()).not.toContain("t20");
      expect(list.ids()).toContain("t85");
      for (let turn = 0; turn < 3; turn++) await list.wait("t1");
      expect(list.ids()).not.toContain("t140");
      expect(list.ids()).toContain("t85");
      expect(list.ids()).toContain("t159");
    });
    test("a refresh during the check of the rest starts again, with no pile of reads", async () => {
      const list = setup(300, room);
      list.owner.open();
      await list.rest();
      await list.more();
      await list.more();
      list.reads.length = 0;
      await Promise.all([list.wait("t1"), list.wait("t2"), list.wait("t3")]);
      expect(list.ids()).toHaveLength(110);
      expect(list.reads.length).toBeLessThanOrEqual(4);
    });
    test("a thread found again at another place has its new data, and stays", async () => {
      const list = setup(300, room);
      list.owner.open();
      await list.rest();
      for (let page = 0; page < 3; page++) await list.more();
      // t140, then 60 others: it is now after the first long page, far from its old place.
      list.bump([
        "t140",
        ...Array.from({ length: 60 }, (_, at) => `t${at + 1}`),
      ]);
      for (let turn = 0; turn < 8; turn++) {
        await list.wait("t1");
        expect(list.ids()).toContain("t140");
      }
      expect(list.view().threads.find((row) => row.thread === "t140")).toEqual(
        list.server().find((row) => row.thread === "t140")!,
      );
    });
    test("a next page gives a row that the list has its new data", async () => {
      const list = setup(300, room);
      list.owner.open();
      await list.rest();
      list.sink("t5", 99_985.5);
      await list.more();
      expect(list.view().threads.find((row) => row.thread === "t5")?.ts).toBe(
        99_985.5,
      );
      expect(new Set(list.ids()).size).toBe(list.ids().length);
    });
    test("any order of changes: no row that is still yours goes, and the list becomes the server's", async () => {
      let seed = 7;
      const random = (below: number) =>
        (seed = (seed * 48_271) % 2_147_483_647) % below;
      for (let run = 0; run < 12; run++) {
        const list = setup(120 + random(200), room);
        list.owner.open();
        await list.rest();
        const mine = () => new Set(list.server().map((row) => row.thread));
        for (let step = 0; step < 25; step++) {
          const before = list.ids().filter((id) => mine().has(id));
          const some = () =>
            list.server()[random(list.server().length)]!.thread;
          const kind = random(5);
          if (kind === 0) await list.more(random(2) === 0);
          else if (kind === 1) list.remove(some());
          else if (kind === 2)
            list.bump(Array.from({ length: random(60) }, some));
          else await list.wait(some());
          const now = new Set(list.ids());
          expect(before.filter((id) => mine().has(id) && !now.has(id))).toEqual(
            [],
          );
          expect(now.size).toBe(list.ids().length);
          const times = list.view().threads.map((row) => row.ts);
          expect(times).toEqual([...times].sort((a, b) => b - a));
        }
        for (let turn = 0; turn < 20; turn++) await list.wait("t1");
        const truth = new Map(list.server().map((row) => [row.thread, row]));
        for (const row of list.view().threads)
          expect(row).toEqual(truth.get(row.thread)!);
      }
    }, 30_000);
    test("a cursor that the web cannot read is still the next page", async () => {
      const list = setup(30, room, true);
      list.owner.open();
      await list.rest();
      await list.more(false);
      expect(list.ids()).toHaveLength(20);
      await list.wait("t1");
      expect(list.view().next).toBe("at-20");
      await list.more(false);
      await list.more(false);
      expect(list.ids()).toHaveLength(30);
      expect(list.view().next).toBeNull();
    });
  });
