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

function setup(total: number, room?: string) {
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
            const from = page.cursor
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
                  ? encodeCursor({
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
      await list.wait("t1");
      await list.wait("t1");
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
  });
