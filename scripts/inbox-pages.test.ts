import { describe, expect, test } from "bun:test";
import { get, writable } from "svelte/store";
import { cursorAfter, decodeCursor, encodeCursor } from "../shared/inboxCursor";
import type { InboxThread } from "../shared/schemas";
import {
  createApplicationInbox,
  THREADS_AGAIN_MS,
} from "../web/features/application/inbox";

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
  const timers = new Set<{ run: () => void; ms: number }>();
  // A read can be late, or fail.
  let hold: (read: number) => Promise<void> = async () => {};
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
            await hold(reads.length);
            const place = (row: InboxThread) => ({
              ts: row.ts,
              book: row.book_id,
              thread: row.thread,
            });
            const after = decodeCursor(page.cursor);
            const sorted = [...threads].sort((a, b) =>
              cursorAfter(place(a), place(b)) ? 1 : -1,
            );
            const from = page.cursor?.startsWith("at-")
              ? Number(page.cursor.slice(3))
              : page.cursor
                ? sorted.findIndex((row) => cursorAfter(place(row), after!))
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
    {
      schedule: (run: () => void, ms: number) => {
        const timer = { run, ms };
        timers.add(timer);
        return timer;
      },
      cancel: (timer: unknown) => void timers.delete(timer as never),
    } as never,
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
    hold(late: typeof hold) {
      hold = late;
    },
    /** The quiet time passes: a refresh that waits for it runs. Says how many did. */
    async quiet() {
      const due = [...timers].filter((timer) => timer.ms === THREADS_AGAIN_MS);
      for (const timer of due) {
        timers.delete(timer);
        timer.run();
      }
      await rest();
      return due.length;
    },
    /** Each state that the list publishes from now on. */
    watch(look: (ids: string[]) => void) {
      return owner.state.subscribe((value) => {
        if (value.binding) look(value.threads.map((row) => row.thread));
      });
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
      // The pages reached, one after the other.
      expect(list.reads).toHaveLength(3);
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
        // In every state that the list publishes, not only at rest.
        let had: string[] = [];
        const problems: string[] = [];
        const stop = list.watch((ids) => {
          const now = new Set(ids),
            still = mine();
          if (now.size !== ids.length) problems.push("a row is there twice");
          for (const id of had)
            if (still.has(id) && !now.has(id)) problems.push(`${id} went away`);
          had = ids;
        });
        for (let step = 0; step < 25; step++) {
          const before = list.ids().filter((id) => mine().has(id));
          const some = () =>
            list.server()[random(list.server().length)]!.thread;
          const kind = random(6);
          if (kind === 0) await list.more(random(2) === 0);
          else if (kind === 1) list.remove(some());
          else if (kind === 2)
            list.bump(Array.from({ length: random(60) }, some));
          else if (kind === 3) {
            // Down the list, to a place that it reached.
            const rows = list.view().threads;
            const to = rows[random(rows.length)]!,
              from = rows[random(rows.length)]!;
            if (
              from.ts > to.ts &&
              to !== rows.at(-1) &&
              mine().has(from.thread)
            )
              list.sink(from.thread, to.ts - 0.5);
            await list.wait(some());
          } else await list.wait(some());
          const now = new Set(list.ids());
          expect(before.filter((id) => mine().has(id) && !now.has(id))).toEqual(
            [],
          );
          expect(now.size).toBe(list.ids().length);
          expect(problems).toEqual([]);
          const times = list.view().threads.map((row) => row.ts);
          expect(times).toEqual([...times].sort((a, b) => b - a));
        }
        for (let turn = 0; turn < 30; turn++) await list.wait("t1");
        expect(problems).toEqual([]);
        stop();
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
    for (const fails of [false, true])
      test(`a row that moved to a later page stays while that page is ${fails ? "late, and fails" : "late"}`, async () => {
        const list = setup(300, room);
        list.owner.open();
        await list.rest();
        for (let page = 0; page < 3; page++) await list.more();
        expect(list.ids()).toHaveLength(160);
        list.sink("t20", 100_000 - 120.5);
        list.remove("t30");
        list.reads.length = 0;
        const states: { count: number; gone: boolean }[] = [];
        list.watch((ids) =>
          states.push({
            count: ids.filter((id) => id === "t20").length,
            gone: !ids.includes("t30"),
          }),
        );
        let go = () => {};
        list.hold((read) =>
          read === 3
            ? new Promise((done, fail) => {
                go = () => (fails ? fail(Error("late")) : done());
              })
            : Promise.resolve(),
        );
        await list.wait("t1");
        expect(list.reads).toHaveLength(3);
        // The first pages' new data shows; nothing went yet.
        expect(list.ids()[0]).toBe("t1");
        expect(states.every((state) => state.count === 1 && !state.gone)).toBe(
          true,
        );
        go();
        await list.rest();
        expect(states.every((state) => state.count === 1)).toBe(true);
        expect(list.ids().includes("t30")).toBe(fails);
        expect(
          list.view().threads.find((row) => row.thread === "t20")!.ts,
        ).toBe(fails ? 99_980 : 100_000 - 120.5);
      });
    for (const next of ["loads", "fails", "is a new refresh"] as const)
      test(`a cancelled refresh takes no row out and runs again: the next page ${next}`, async () => {
        const list = setup(300, room);
        list.owner.open();
        await list.rest();
        for (let page = 0; page < 2; page++) await list.more();
        list.sink("t20", 100_000 - 105.5);
        list.remove("t30");
        list.reads.length = 0;
        let absent = false;
        list.watch((ids) => (absent ||= !ids.includes("t20")));
        // The third page, which has t20, never comes.
        list.hold((read) =>
          read === 3
            ? new Promise(() => {})
            : read === 4 && next === "fails"
              ? Promise.reject(Error("no network"))
              : Promise.resolve(),
        );
        await list.wait("t1");
        expect(list.reads).toHaveLength(3);
        if (next === "is a new refresh") await list.wait("t2");
        else {
          await list.more();
          expect(list.ids()).toContain("t20");
          expect(list.ids()).toContain("t30");
          expect(await list.quiet()).toBe(1);
        }
        expect(absent).toBe(false);
        expect(list.ids()).not.toContain("t30");
        expect(
          list.view().threads.find((row) => row.thread === "t20")!.ts,
        ).toBe(100_000 - 105.5);
        // It ran once.
        expect(await list.quiet()).toBe(0);
      });
    test("a refresh that waits does not cancel the next page on its way", async () => {
      const list = setup(300, room);
      list.owner.open();
      await list.rest();
      list.owner.refreshSoon(list.view().binding!);
      let go = () => {};
      list.hold(() => new Promise((done) => (go = done)));
      await list.more();
      expect(await list.quiet()).toBe(1);
      expect(list.view().more).toBe(true);
      list.hold(async () => {});
      go();
      await list.rest();
      expect(list.ids()).toHaveLength(60);
      expect(await list.quiet()).toBe(1);
      expect(list.reads).toHaveLength(4);
    });
  });
