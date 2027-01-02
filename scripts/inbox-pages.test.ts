import { fakePersonal } from "./fake-personal";
import { createPageSearch } from "../web/features/application/pageSearch";
import { describe, expect, test } from "bun:test";
import { createCell, watch } from "../web/lib/cell.svelte";
import { createEvent } from "../web/lib/event";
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

const inRoom = (roomId: string, thread = "main") => ({
  kind: "room",
  target: { roomId, thread },
});

function setup(total: number, room?: string, opaque = false) {
  const route = createCell<{ route: object; navigationGeneration: number }>({
      route: { kind: "home" },
      navigationGeneration: 1,
    }),
    changed = createEvent<unknown>();
  let threads = Array.from({ length: total }, (_, at) => thread(at + 1));
  const reads: { limit: number; cursor?: string }[] = [];
  const me = { email: ME, waits: [] as unknown[] };
  const timers = new Set<{ run: () => void; ms: number; at: number }>();
  let now = 0,
    flying = 0,
    waiting = 0,
    late = false;
  const gone = new Map<string, InboxThread>();
  // A read can be late, or fail.
  let hold: (read: number) => Promise<void> = async () => {};
  let wait = 0;
  const account = fakePersonal(me, {
    api: {
      inboxThreads: async (
        _signal: AbortSignal,
        page: { limit: number; cursor?: string },
      ) => {
        reads.push(page);
        flying++;
        try {
          if (late) await new Promise((done) => setTimeout(done, 0));
          await hold(reads.length);
        } finally {
          flying--;
        }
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
  });
  const owner = createApplicationInbox(
    {
      active: () => true,
      state: route,
      changed,
      stateModule: { setThreads() {}, act: async () => ({ outcome: "ok" }) },
      personal: account.personal,
      actions: { sessionLost() {} },
      rootRoom: { published: createEvent() },
      roomScope: () => null,
      ownsRoom: () => true,
    } as unknown as Parameters<typeof createApplicationInbox>[0],
    {
      schedule: (run: () => void, ms: number) => {
        const timer = { run, ms, at: now + ms };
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
    view: () => owner.state.peek(),
    ids: () => owner.state.peek().threads.map((row) => row.thread),
    /** Another page opens. */
    go(to: object) {
      route.update((now) => ({
        route: to,
        navigationGeneration: now.navigationGeneration + 1,
      }));
      changed.tell(route.peek());
    },
    async more(long = true) {
      owner.loadMore(owner.state.peek().binding!, long);
      await rest();
    },
    /** Something waits on you in a thread: it has a new message, and /api/me's waits changed. */
    async wait(id: string) {
      wait++;
      threads = threads.map((row) =>
        row.thread === id ? { ...row, ts: 200_000 + wait } : row,
      );
      account.answer({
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
    /** The server's threads that are not in the list, and that no next page has. */
    hidden() {
      const { threads: rows, next } = owner.state.peek();
      const loaded = new Set(rows.map((row) => row.thread)),
        end = decodeCursor(next);
      return threads
        .filter(
          (row) =>
            !loaded.has(row.thread) &&
            !(
              end &&
              cursorAfter(
                { ts: row.ts, book: row.book_id, thread: row.thread },
                end,
              )
            ),
        )
        .map((row) => row.thread);
    },
    /** Threads that are yours now, with a new message each. */
    add(ids: string[]) {
      for (const id of ids)
        threads.push({ ...thread(0), thread: id, ts: 200_000 + ++wait });
    },
    hold(late: typeof hold) {
      hold = late;
    },
    /** Each read takes a moment, so others can come during it. */
    slow() {
      late = true;
    },
    /** Something waits on you, with no wait for what the list does. */
    poke(id: string) {
      wait++;
      threads = threads.map((row) =>
        row.thread === id ? { ...row, ts: 200_000 + wait } : row,
      );
      account.answer({
        ...me,
        waits: [{ book_id: "room", thread: id, ref: "u", ts: wait }],
      });
    },
    async settle() {
      for (let calm = 0; calm < 3; calm++) {
        await new Promise((done) => setTimeout(done, 0));
        if (flying > waiting) calm = -1;
      }
    },
    now: () => now,
    /** An answer that takes this long, on the test's clock. */
    async delay(ms: number) {
      waiting++;
      await new Promise<void>((run) => timers.add({ run, ms, at: now + ms }));
      waiting--;
    },
    /** This much time passes, with every timer that ends in it. */
    async pass(ms: number) {
      const until = now + ms;
      for (;;) {
        await this.settle();
        const due = [...timers]
          .filter((timer) => timer.at <= until)
          .sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        now = Math.max(now, due.at);
        timers.delete(due);
        due.run();
      }
      now = until;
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
    /** What the page draws from now on. */
    watch(look: (ids: string[]) => void) {
      return watch(
        () => owner.state.current,
        (value) => {
          if (value.binding) look(value.threads.map((row) => row.thread));
        },
      );
    },
    remove(id: string) {
      const row = threads.find((row) => row.thread === id);
      if (row) gone.set(id, row);
      threads = threads.filter((row) => row.thread !== id);
    },
    gone: () => [...gone.keys()],
    /** A done thread is open again: at its old place, with its old time. */
    reopen(id: string) {
      threads.push(gone.get(id)!);
      gone.delete(id);
    },
  };
}

/** The list's foot as ThreadInbox has it: in view while the pill shows few rows, it asks for the next page each time the
 *  list is at rest, and stops as pageSearch.ts says. */
function footOf(
  list: ReturnType<typeof setup>,
  shows: (id: string) => boolean,
) {
  const search = createPageSearch();
  let stopped = false;
  const look = () => {
    const view = list.view();
    if (!view.binding || view.phase !== "ready" || view.more || !view.next)
      return;
    if (view.moreFailed || stopped) return;
    const rows = view.threads.filter((row) => shows(row.thread)).length;
    if (rows > 15) return;
    const ask = search.next(rows, "unread");
    if (ask === "stop") stopped = true;
    else void list.owner.loadMore(view.binding, ask === "long");
  };
  const stop = watch(
    () => list.owner.state.current,
    () => queueMicrotask(look),
  );
  return {
    stop,
    /** "Mostrar mais". */
    goOn() {
      if (!stopped) return;
      stopped = false;
      search.goOn();
      look();
    },
  };
}

// As the room opens it (room-shell/scene/threads.svelte.ts): for its own page, whatever the thread.
test("a room's list while its second page loads: another thread keeps it, another room closes it", async () => {
  const list = setup(25, "room");
  const open = () =>
    list.owner.open(
      undefined,
      (to) => to.kind === "room" && to.target.roomId === "room",
    );
  list.go(inRoom("room"));
  open();
  await list.rest();
  let land = () => {};
  list.hold(() => new Promise((done) => (land = done)));
  await list.more(false);
  list.go(inRoom("room", "t3"));
  land();
  await list.rest();
  expect(list.ids()).toHaveLength(20);

  await list.more(false);
  expect(list.view().more).toBe(true);
  list.go(inRoom("other"));
  const closed = { binding: null, threads: [], next: null, more: false };
  expect(list.view()).toMatchObject(closed);
  land();
  await list.rest();
  expect(list.view()).toMatchObject(closed);

  // Back in the room: from its first page to the last one.
  list.hold(async () => {});
  list.go(inRoom("room"));
  open();
  await list.rest();
  expect(list.ids()).toHaveLength(10);
  await list.more(false);
  await list.more(false);
  expect(new Set(list.ids()).size).toBe(25);
  expect(list.view().next).toBeNull();
});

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
      // The open, the first page, and the row after it.
      expect(list.reads).toHaveLength(3);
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
          const lost = new Set(list.hidden());
          for (const id of had)
            if (still.has(id) && !now.has(id) && lost.has(id))
              problems.push(`${id} went away`);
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
          const lost = list.hidden();
          expect(
            before.filter((id) => !now.has(id) && lost.includes(id)),
          ).toEqual([]);
          expect(now.size).toBe(list.ids().length);
          expect(problems).toEqual([]);
          const times = list.view().threads.map((row) => row.ts);
          expect(times).toEqual([...times].sort((a, b) => b - a));
        }
        // Down the whole list, and a refresh; what it did not have goes.
        for (let turn = 0; turn < 2; turn++) {
          await list.wait("t1");
          for (let page = 0; page < 40 && list.view().next; page++)
            await list.more();
        }
        expect(problems).toEqual([]);
        stop();
        const truth = new Map(list.server().map((row) => [row.thread, row]));
        expect(
          new Map(list.view().threads.map((row) => [row.thread, row])),
        ).toEqual(truth);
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
    test("a next page asked for during a refresh waits for its end, and takes no row out", async () => {
      const list = setup(300, room);
      list.owner.open();
      await list.rest();
      for (let page = 0; page < 2; page++) await list.more();
      list.sink("t20", 100_000 - 105.5);
      list.remove("t30");
      list.reads.length = 0;
      let absent = false;
      list.watch((ids) => (absent ||= !ids.includes("t20")));
      let go = () => {};
      list.hold((read) =>
        read === 3 ? new Promise((done) => (go = done)) : Promise.resolve(),
      );
      await list.wait("t1");
      expect(list.reads).toHaveLength(3);
      await list.more();
      expect(list.reads).toHaveLength(3);
      expect(list.view().phase).toBe("loading");
      go();
      await list.rest();
      expect(list.view().phase).toBe("ready");
      expect(absent).toBe(false);
      expect(list.ids()).not.toContain("t30");
      expect(list.view().threads.find((row) => row.thread === "t20")!.ts).toBe(
        100_000 - 105.5,
      );
      const before = list.ids().length;
      await list.more(false);
      expect(list.ids()).toHaveLength(before + 10);
      expect(await list.quiet()).toBe(0);
    });
    test("a refresh asked for during a read runs once, after it", async () => {
      const list = setup(300, room);
      list.owner.open();
      await list.rest();
      let go = () => {};
      const stall = () =>
        list.hold(() => {
          list.hold(async () => {});
          return new Promise((done) => (go = done));
        });
      // During a next page: right after it. The page is not cancelled.
      stall();
      await list.more(false);
      await list.wait("t1");
      await list.wait("t2");
      expect(list.reads).toHaveLength(2);
      go();
      await list.rest();
      expect(list.ids()).toHaveLength(20);
      expect(list.ids().slice(0, 2)).toEqual(["t2", "t1"]);
      expect(list.reads).toHaveLength(3);
      // During a refresh: after the quiet time.
      stall();
      await list.wait("t3");
      await list.wait("t4");
      await list.wait("t5");
      go();
      await list.rest();
      expect(list.reads).toHaveLength(4);
      expect(await list.quiet()).toBe(1);
      expect(list.reads).toHaveLength(5);
      expect(list.ids()[0]).toBe("t5");
    });
    test("a page that failed stays failed through refreshes, until you ask again", async () => {
      const list = setup(300, room);
      const foot = footOf(list, () => true);
      let broken = true;
      list.hold(async () => {
        if (broken && list.reads.at(-1)!.cursor === list.view().next)
          throw Error("no network");
      });
      list.owner.open();
      await list.settle();
      expect(list.view().moreFailed).toBe(true);
      list.reads.length = 0;
      for (let second = 0; second < 18; second += 3) {
        list.poke(`t${(second % 10) + 1}`);
        await list.pass(3000);
        expect(list.view().moreFailed).toBe(true);
      }
      // One read for each refresh, none of the page that failed.
      expect(list.reads).toHaveLength(6);
      expect(list.reads.every((read) => !read.cursor)).toBe(true);
      broken = false;
      // A click during a refresh: the foot asks for the page when it ends.
      list.slow();
      list.poke("t2");
      list.owner.retry(list.view().binding!);
      await list.settle();
      expect(list.view().moreFailed).toBe(false);
      expect(list.reads.some((read) => read.cursor)).toBe(true);
      foot.stop();
    });
    for (const [had, came] of [
      [9, 11],
      [9, 230],
      [20, 25],
      [70, 60],
      [230, 200],
    ] as const)
      test(`${came} new threads on a list of ${had}: each one is there, or a next page has it`, async () => {
        const list = setup(had + came, room);
        const all = list.server().map((row) => row.thread);
        // The new ones are not yours yet.
        for (const id of all.slice(had)) list.remove(id);
        list.owner.open();
        await list.settle();
        while (list.view().next) await list.more();
        expect(list.ids()).toHaveLength(had);
        list.add(all.slice(had));
        list.poke("t1");
        await list.pass(10_000);
        for (let page = 0; page < 30 && list.view().next; page++)
          await list.more();
        expect(list.view().next).toBeNull();
        expect(new Set(list.ids())).toEqual(new Set(all));
      });
    test("a refresh that fails after its first page says so, and keeps the rows", async () => {
      const list = setup(300, room);
      list.owner.open();
      await list.rest();
      await list.more();
      await list.more();
      list.reads.length = 0;
      let broken = true;
      list.hold(async (read) => {
        if (broken && read > 1) throw Error("503");
      });
      await list.wait("t3");
      expect(list.view().phase).toBe("error");
      expect(list.ids()).toHaveLength(110);
      expect(list.ids()[0]).toBe("t3");
      await list.pass(60_000);
      expect(list.reads).toHaveLength(2);
      broken = false;
      list.owner.retry(list.view().binding!);
      await list.settle();
      expect(list.view().phase).toBe("ready");
      expect(list.view().error).toBeNull();
      expect(list.ids()).toHaveLength(110);
    });
    test("an old thread that opens again between the refresh's end and the old end is on a next page", async () => {
      const list = setup(401, room);
      list.remove("t216");
      list.owner.open();
      await list.rest();
      for (let page = 0; page < 5; page++) await list.more();
      expect(list.ids()).toHaveLength(260);
      // The same time as before: it does not go to the top.
      list.reopen("t216");
      await list.wait("t1");
      expect(list.ids()).toHaveLength(260);
      expect(list.hidden()).toEqual([]);
      while (list.view().next) await list.more();
      expect(list.ids()).toHaveLength(401);
      expect(new Set(list.ids()).size).toBe(401);
    });
    test("a thread done elsewhere, far down: it goes after its place was read again", async () => {
      const list = setup(400, room);
      list.owner.open();
      await list.rest();
      for (let page = 0; page < 6; page++) await list.more();
      list.remove("t240");
      await list.wait("t1");
      // The refresh did not read its place.
      expect(list.ids()).toContain("t240");
      await list.more();
      expect(list.ids()).toContain("t240");
      await list.wait("t1");
      expect(list.ids()).not.toContain("t240");
      expect(list.ids()).toContain("t310");
    });
    test("a thread you mark done here, far down, goes with the next refresh", async () => {
      const list = setup(400, room);
      list.owner.open();
      await list.rest();
      for (let page = 0; page < 6; page++) await list.more();
      expect(list.ids()).toContain("t240");
      list.remove("t240");
      list.owner.markDone(list.view().binding!, "room/t240");
      expect(await list.quiet()).toBe(1);
      // No page says that it is done, so the list must not keep it until its place is read again.
      expect(list.ids()).not.toContain("t240");
      expect(list.ids()).toContain("t239");
      expect(list.ids()).toContain("t310");
    });
    test("a slow refresh ends at 20 s for all its pages, and the rows stay", async () => {
      const list = setup(300, room);
      list.owner.open();
      await list.rest();
      for (let page = 0; page < 3; page++) await list.more();
      list.hold(() => list.delay(8000));
      list.poke("t3");
      await list.pass(19_000);
      expect(list.view().phase).toBe("loading");
      await list.pass(1000);
      expect(list.view().phase).toBe("error");
      expect(list.view().error).toBe("timeout");
      expect(list.ids()).toHaveLength(160);
      // The first pages' new data stays, and a late answer changes nothing.
      expect(list.ids()[0]).toBe("t3");
      await list.pass(60_000);
      expect(list.view().phase).toBe("error");
      expect(list.reads.filter((read) => !read.cursor)).toHaveLength(2);
    });
    test("a click during a refresh runs before the refresh that waits", async () => {
      const list = setup(300, room);
      list.owner.open();
      await list.rest();
      await list.more();
      list.hold(() => list.delay(5000));
      list.poke("t1");
      await list.pass(1000);
      list.poke("t2");
      const { next } = list.view();
      list.reads.length = 0;
      // More clicks are one request.
      for (let click = 0; click < 3; click++)
        void list.owner.loadMore(list.view().binding!, true);
      await list.pass(60_000);
      const asked = list.reads.map((read) => read.cursor);
      expect(asked.filter((cursor) => cursor === next)).toHaveLength(1);
      expect(asked.indexOf(next!)).toBeLessThan(asked.indexOf(undefined));
      expect(list.ids()[0]).toBe("t2");
      expect(list.ids()).toHaveLength(70);
    });
    test("a click during a refresh that fails is not lost", async () => {
      const list = setup(300, room);
      list.owner.open();
      await list.rest();
      list.hold(async () => {
        await list.delay(1000);
        throw Error("no network");
      });
      list.poke("t1");
      await list.pass(500);
      void list.owner.loadMore(list.view().binding!, true);
      await list.pass(10_000);
      expect(list.view().phase).toBe("error");
      expect(list.ids()).toHaveLength(10);
      list.hold(async () => {});
      list.owner.retry(list.view().binding!);
      await list.pass(10_000);
      expect(list.ids()).toHaveLength(20);
    });
    test("Tentar de novo of a refresh does not ask for the page that failed before", async () => {
      const list = setup(300, room);
      const foot = footOf(list, () => true);
      let broken: "pages" | "all" | "no" = "pages";
      list.hold(async () => {
        if (
          broken === "all" ||
          (broken === "pages" && list.reads.at(-1)!.cursor)
        )
          throw Error("no network");
      });
      list.owner.open();
      await list.settle();
      expect(list.view().moreFailed).toBe(true);
      broken = "all";
      list.poke("t1");
      await list.pass(5000);
      expect(list.view().phase).toBe("error");
      broken = "no";
      list.reads.length = 0;
      list.owner.retry(list.view().binding!);
      await list.pass(60_000);
      expect(list.view().phase).toBe("ready");
      expect(list.view().moreFailed).toBe(true);
      expect(list.reads).toHaveLength(1);
      expect(list.reads[0]!.cursor).toBeUndefined();
      // Its own click.
      list.owner.retry(list.view().binding!);
      await list.pass(60_000);
      expect(list.view().moreFailed).toBe(false);
      expect(list.reads[1]!.cursor).toBeDefined();
      foot.stop();
    });
    test("with the foot in view, failures, clicks and time: no row goes, the reads end, the button stays", async () => {
      let seed = 31;
      const random = (below: number) =>
        (seed = (seed * 48_271) % 2_147_483_647) % below;
      for (let run = 0; run < (room ? 2 : 5); run++) {
        const list = setup(150 + random(900), room);
        list.slow();
        const every = [1, 7, 60, 5000][random(4)]!;
        const foot = footOf(list, (id) => Number(id.slice(1)) % every === 0);
        let broken: "no" | "pages" | "all" = "no",
          clicked = false,
          had: string[] = [],
          lastFailed = false,
          failedAt: string | null = null,
          slow = 0,
          loadingFrom: number | null = null;
        list.hold(async () => {
          if (slow) await list.delay(1 + random(slow));
          lastFailed =
            broken === "all" ||
            (broken === "pages" && !!list.reads.at(-1)!.cursor);
          if (lastFailed) throw Error("no network");
        });
        const problems: string[] = [];
        const stop = watch(
          () => list.owner.state.current,
          (value) => {
            if (!value.binding) return;
            const ids = value.threads.map((row) => row.thread),
              now = new Set(ids),
              mine = new Set(list.server().map((row) => row.thread));
            if (now.size !== ids.length) problems.push("a row is there twice");
            const lost = new Set(list.hidden());
            for (const id of had)
              if (mine.has(id) && !now.has(id) && lost.has(id))
                problems.push(`${id} went away`);
            if (failedAt && value.next && !value.moreFailed && !clicked)
              problems.push("the button went away");
            failedAt = value.moreFailed ? value.next : null;
            if (value.phase !== "loading") loadingFrom = null;
            else loadingFrom ??= list.now();
            if (loadingFrom !== null && list.now() - loadingFrom > 20_000)
              problems.push("a refresh is longer than 20 s");
            clicked = false;
            had = ids;
          },
        );
        list.owner.open();
        await list.pass(60_000);
        for (let step = 0; step < 20; step++) {
          list.reads.length = 0;
          const some = () =>
            list.server()[random(list.server().length)]!.thread;
          const events = 1 + random(4);
          for (let event = 0; event < events; event++) {
            const kind = random(11);
            if (kind === 8) slow = [0, 4000, 19_900, 24_000][random(4)]!;
            else if (kind === 9) await list.pass(random(21_000));
            else if (kind === 10) {
              const back = list.gone();
              if (back.length) list.reopen(back[random(back.length)]!);
              list.poke(some());
            } else if (kind < 3) list.poke(some());
            else if (kind === 3) list.remove(some());
            else if (kind === 4)
              broken = (["no", "pages", "all"] as const)[random(3)]!;
            else if (kind === 5) list.owner.refreshSoon(list.view().binding!);
            else if (kind === 6) {
              const rows = list.view().threads;
              const from = rows[random(rows.length)]!,
                to = rows[random(rows.length)]!;
              if (from && to && from.ts > to.ts && to !== rows.at(-1))
                list.sink(from.thread, to.ts - 0.5);
            } else {
              clicked = true;
              if (list.view().moreFailed || list.view().phase === "error")
                list.owner.retry(list.view().binding!);
              else foot.goOn();
              clicked = false;
            }
            if (random(2)) await new Promise((done) => setTimeout(done, 0));
          }
          await list.pass(600_000);
          // Four reads for a refresh, and the pages up to the pause for each time the foot starts to look.
          expect(list.reads.length).toBeLessThanOrEqual(events * (2 * 4 + 12));
          // Then time alone reads nothing.
          list.reads.length = 0;
          await list.pass(60_000);
          expect(list.reads).toEqual([]);
          expect(problems).toEqual([]);
          expect(list.view().phase).not.toBe("loading");
          const view = list.view(),
            failed = view.phase === "error" || !!view.moreFailed;
          if (lastFailed) expect(failed).toBe(true);
          if (!failed) expect(list.hidden()).toEqual([]);
          expect(list.view().more).toBe(false);
        }
        // With a good network, the pages end at the server's list, whatever came before.
        broken = "no";
        slow = 0;
        const calm = async () => {
          list.poke(list.server()[0]!.thread);
          await list.pass(600_000);
        };
        await calm();
        if (list.view().moreFailed) {
          clicked = true;
          list.owner.retry(list.view().binding!);
          await list.pass(600_000);
        }
        for (let page = 0; page < 40 && list.view().next; page++)
          await list.more();
        await calm();
        for (let page = 0; page < 40 && list.view().next; page++)
          await list.more();
        expect(problems).toEqual([]);
        const byName = (a: InboxThread, b: InboxThread) =>
          a.thread < b.thread ? -1 : 1;
        expect([...list.view().threads].sort(byName)).toEqual(
          [...list.server()].sort(byName),
        );
        stop();
        foot.stop();
      }
    }, 60_000);
  });
