// What the summary of the day (web/features/smart-inbox/day) does when its page gives it the same things again: the
// triage's minute goes on, and a tab where nothing happened does not save over another tab's work.
//   bun test scripts/brief-refresh.test.ts
import { expect, spyOn, test } from "bun:test";
import type { InboxBrief } from "../shared/inboxBrief";
import type { Message } from "../shared/room";
import { createCell } from "../web/lib/cell.svelte";
import { BriefDay } from "../web/features/smart-inbox/day/day.svelte";
import { BriefSource } from "../web/features/smart-inbox/day/source.svelte";
import type { BriefPort } from "../web/features/smart-inbox/day/summary.svelte";

// The browser build's, as the modules under test (scripts/svelte-modules.ts).
const { effect_root, flush } =
  (await import("svelte/internal/client")) as unknown as {
    effect_root(run: () => void): () => void;
    flush(): void;
  };
const row = (thread: string) => ({
  key: `r1/${thread}`,
  book: "r1",
  room: "Produto",
  thread,
  title: thread,
  text: "Pode seguir?",
  since: 1000,
  refs: ["m1"],
});
const built = (...threads: string[]) =>
  ({
    day: "2026-12-30",
    needs: threads.map(row),
    done: [],
    stuck: [],
    total: { needs: threads.length, done: 0, stuck: 0 },
  }) as unknown as InboxBrief;

test("a summary that is built again does not start the minute again", () => {
  const timers = spyOn(globalThis, "setInterval");
  const brief = createCell(built("t1"));
  const port = {
    refresh: async () => {},
    thread: async () => null,
    room: async () => null,
    peek: async () => null,
  } as unknown as BriefPort;
  let day!: BriefDay;
  const stop = effect_root(() => {
    day = new BriefDay(
      new BriefSource(
        {
          get brief() {
            return brief.current;
          },
          message: { id: 1 } as Message,
          roomId: "r1",
          port,
        },
        (text) => text,
      ),
    );
  });
  const minutes = () => timers.mock.calls.filter(([, ms]) => ms === 60_000);
  try {
    day.triage.start();
    flush();
    expect(minutes()).toHaveLength(1);
    brief.set(built("t1", "t2"));
    flush();
    expect(day.triage.items.map((item) => item.key)).toEqual([
      "r1/t1",
      "r1/t2",
    ]);
    expect(minutes()).toHaveLength(1);
  } finally {
    stop();
    timers.mockRestore();
  }
});

test("a page that gives its port again does not start the minute again", () => {
  const timers = spyOn(globalThis, "setInterval");
  const asked: string[] = [];
  const portOf = (name: string) =>
    ({
      refresh: async () => void asked.push(name),
      thread: async () => null,
      room: async () => null,
      peek: async () => null,
    }) as unknown as BriefPort;
  const port = createCell(portOf("first"));
  let day!: BriefDay;
  const stop = effect_root(() => {
    day = new BriefDay(
      new BriefSource(
        {
          brief: built("t1"),
          message: { id: 1 } as Message,
          roomId: "r1",
          get port() {
            return port.current;
          },
        },
        (text) => text,
      ),
    );
  });
  const minutes = () => timers.mock.calls.filter(([, ms]) => ms === 60_000);
  try {
    day.triage.start();
    flush();
    expect(minutes()).toHaveLength(1);
    // Each event of the room gives the page's objects again.
    port.set(portOf("second"));
    flush();
    port.set(portOf("third"));
    flush();
    expect(minutes()).toHaveLength(1);
    asked.length = 0;
    (minutes()[0]![0] as () => void)();
    expect(asked).toEqual(["third"]);
  } finally {
    stop();
    timers.mockRestore();
  }
});

test("a room event does not save an idle tab over what another tab did", () => {
  const kept = globalThis.localStorage;
  const disk = new Map<string, string>();
  globalThis.localStorage = {
    getItem: (key: string) => disk.get(key) ?? null,
    setItem: (key: string, value: string) => void disk.set(key, value),
  } as Storage;
  const message = createCell({ id: 7 } as Message);
  const brief = createCell(built("t1", "t2"));
  const stop = effect_root(() => {
    new BriefDay(
      new BriefSource(
        {
          get brief() {
            return brief.current;
          },
          get message() {
            return message.current;
          },
          roomId: "r1",
          port: {} as BriefPort,
        },
        (text) => text,
      ),
    );
  });
  try {
    flush();
    const other = JSON.stringify({
      id: "r1:7",
      gone: ["r1/t1"],
      receipts: [{ key: "r1/t1", title: "t1", did: "done", at: 1, refs: [] }],
    });
    disk.set("vb.smartBrief", other);
    // Each event of the room gives the page's objects again; the summary can come again too.
    message.set({ id: 7 } as Message);
    brief.set(built("t1", "t2"));
    flush();
    expect(disk.get("vb.smartBrief")).toBe(other);
  } finally {
    stop();
    globalThis.localStorage = kept;
  }
});
