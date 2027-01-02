// The app's connection, for the composer's slot (web/features/snackbar/link.ts): when it listens, and what it keeps.
//   bun test scripts/connection-link.test.ts
import { expect, mock, spyOn, test } from "bun:test";
import {
  noteRealtime,
  setRealtimeReconnect,
} from "../web/features/home/realtimeState";
import {
  CONN_BACK_MS,
  CONN_DELAY_MS,
  CONN_OFFLINE_MS,
} from "../web/features/snackbar/model";
import { clientClock } from "../web/lib/client/clock";
import { watch } from "../web/lib/cell.svelte";

// `bun test` takes the server's build of "svelte/reactivity", where a subscriber never starts.
const { createSubscriber } =
  await import("../node_modules/svelte/src/reactivity/create-subscriber.js");
const server = await import("svelte/reactivity");
await mock.module("svelte/reactivity", () => ({ ...server, createSubscriber }));
const { connection, retryConnection } =
  await import("../web/features/snackbar/link");
const { flush } = (await import("svelte/internal/client")) as unknown as {
  flush(): void;
};
const turn = () => new Promise<void>((done) => queueMicrotask(done));

test("it listens from the first reader to the last one, and starts again clean", async () => {
  const had = globalThis.window,
    page = new EventTarget();
  globalThis.window = page as unknown as typeof window;
  const added = spyOn(page, "addEventListener"),
    removed = spyOn(page, "removeEventListener");
  const timers = new Map<number, { run: () => void; ms: number }>();
  let next = 0,
    tries = 0;
  const schedule = spyOn(clientClock, "schedule").mockImplementation(
      (run, ms) => {
        timers.set(++next, { run, ms });
        return next;
      },
    ),
    cancel = spyOn(clientClock, "cancel").mockImplementation((timer) => {
      timers.delete(timer as number);
    });
  /** The one timer that waits: how long it is, and then it ends. */
  const end = () => {
    const [[id, { run, ms }]] = [...timers];
    timers.delete(id);
    run();
    flush();
    return ms;
  };
  const stopReconnect = setRealtimeReconnect(() => tries++);
  const seen: string[] = [];
  const read = (name: string) =>
    watch(
      () => connection.current,
      (phase) => seen.push(`${name} ${phase}`),
    );
  try {
    noteRealtime("open");
    expect(connection.peek()).toBe("hidden");
    expect(added).not.toHaveBeenCalled();

    const first = read("a"),
      second = read("b");
    flush();
    expect(added.mock.calls.map(([name]) => name)).toEqual([
      "online",
      "offline",
    ]);

    noteRealtime("closed");
    expect(end()).toBe(CONN_DELAY_MS);
    // One reader goes: the other one still hears the connection.
    first();
    await turn();
    expect(removed).not.toHaveBeenCalled();
    expect(end()).toBe(CONN_OFFLINE_MS - CONN_DELAY_MS);
    retryConnection();
    flush();
    expect(tries).toBe(1);
    end();
    noteRealtime("open");
    flush();
    expect(end()).toBe(CONN_BACK_MS);
    expect(seen).toEqual([
      "a hidden",
      "b hidden",
      "a reconnecting",
      "b reconnecting",
      "b offline",
      "b reconnecting",
      "b offline",
      "b back",
      "b hidden",
    ]);

    // The last one goes while the connection is down.
    noteRealtime("closed");
    end();
    expect(connection.peek()).toBe("reconnecting");
    second();
    await turn();
    expect(removed).toHaveBeenCalledTimes(2);
    expect(timers.size).toBe(0);
    expect(connection.peek()).toBe("hidden");

    // Still down when a slot reads it again: it waits from the start.
    const third = read("c");
    flush();
    expect(connection.peek()).toBe("hidden");
    expect(end()).toBe(CONN_DELAY_MS);
    expect(connection.peek()).toBe("reconnecting");
    third();
    await turn();
  } finally {
    stopReconnect();
    schedule.mockRestore();
    cancel.mockRestore();
    globalThis.window = had;
  }
});
