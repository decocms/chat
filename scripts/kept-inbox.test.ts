// The Inbox's list that a phone keeps under the page it opened: a read again keeps the pages you
// scrolled to, and takes out a thread that is gone (web/features/application/inbox.ts).
import { describe, expect, test } from "bun:test";
import { get } from "svelte/store";
import { createCell } from "../web/lib/cell.svelte";
import { createEvent } from "../web/lib/event";
import { decodeCursor, encodeCursor } from "../shared/inboxCursor";
import type { InboxThread } from "../shared/schemas";
import { fakePersonal } from "./fake-personal";
import { createApplicationInbox } from "../web/features/application/inbox";

const ME = "ana@example.com";
/** The cursor after the row at this place, as the server writes it. */
const after = (total: number, at: number) =>
  encodeCursor({ ts: total - at + 1, book: "r", thread: `t${at - 1}` });
function inbox(total: number) {
  let rows = Array.from(
    { length: total },
    (_, at) => ({ book_id: "r", thread: `t${at}`, ts: total - at }) as never,
  ) as InboxThread[];
  const reads: { limit: number; cursor?: string | null }[] = [],
    timers: { run: () => void; ms: number }[] = [];
  const me = { email: ME, waits: [] };
  const account = fakePersonal(me, {
    api: {
      inboxThreads: async (
        _signal: AbortSignal,
        page: { limit: number; cursor?: string | null },
      ) => {
        reads.push(page);
        const place = decodeCursor(page.cursor);
        const rest = rows.filter((row) => !place || row.ts < place.ts);
        const threads = rest.slice(0, page.limit),
          last = threads.at(-1)!;
        return {
          threads,
          next:
            rest.length > page.limit
              ? encodeCursor({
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
      state: createCell({ route: { kind: "home" }, navigationGeneration: 1 }),
      changed: createEvent(),
      stateModule: { setThreads() {} },
      personal: account.personal,
      actions: { sessionLost() {} },
      rootRoom: { published: createEvent() },
      roomScope: () => null,
      ownsRoom: () => true,
    } as unknown as Parameters<typeof createApplicationInbox>[0],
    {
      schedule: (run: () => void, ms: number) => timers.push({ run, ms }),
      cancel() {},
    } as never,
  );
  const settle = () => new Promise((done) => setTimeout(done, 0));
  return {
    owner,
    reads,
    timers,
    remove: (thread: string) =>
      void (rows = rows.filter((row) => row.thread !== thread)),
    shown: () => get(owner.state).threads.map((row) => row.thread),
    binding: () => get(owner.state).binding!,
    settle,
    async scroll(pages: number) {
      owner.open();
      await settle();
      for (let page = 0; page < pages; page++) {
        await owner.loadMore(get(owner.state).binding!);
        await settle();
      }
    },
  };
}

describe("the kept Inbox list", () => {
  test("a read again keeps the 90 rows you scrolled to, without the one that is gone", async () => {
    const list = inbox(120);
    await list.scroll(8);
    expect(list.shown()).toHaveLength(90);
    list.remove("t70");
    list.reads.length = 0;
    await list.owner.refresh(list.binding());
    expect(list.reads.map((read) => read.cursor)).toEqual([
      undefined,
      after(120, 50),
    ]);
    expect(list.shown()).not.toContain("t70");
    expect(list.shown()).toContain("t89");
    expect(new Set(list.shown()).size).toBe(list.shown().length);
    // The next page follows the last row.
    expect(get(list.owner.state).next).toBe(after(120, 91));
  });
  test("once read, it stays read while it reads again", async () => {
    const list = inbox(0);
    const read = () => get(list.owner.state).read;
    list.owner.open();
    expect(read()).toBe(false);
    await list.settle();
    expect(read()).toBe(true);
    const again = list.owner.refresh(list.binding());
    expect(get(list.owner.state).phase).toBe("loading");
    expect(read()).toBe(true);
    await again;
  });
  test("a very long list reads at most four pages", async () => {
    const list = inbox(400);
    await list.scroll(24);
    expect(list.shown()).toHaveLength(250);
    list.reads.length = 0;
    await list.owner.refresh(list.binding());
    expect(list.reads).toHaveLength(4);
  });
  test("a very long list keeps the rows after the pages it reads", async () => {
    const list = inbox(400);
    await list.scroll(24);
    await list.owner.refresh(list.binding());
    expect(list.shown()).toHaveLength(250);
  });
  test("back at the list, the read waits for the time it is given", async () => {
    const list = inbox(20);
    await list.scroll(0);
    list.reads.length = 0;
    list.owner.refreshSoon(list.binding(), 500);
    expect(list.reads).toHaveLength(0);
    const timer = list.timers.at(-1)!;
    expect(timer.ms).toBe(500);
    timer.run();
    await list.settle();
    expect(list.reads).toHaveLength(1);
  });
});
