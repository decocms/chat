// The triage reads the summary of the day again each minute while it is open (web/features/smart-inbox/day).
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
