// The parts that the web app's state is made of (web/lib/cell.svelte.ts, web/lib/event.ts), outside components: what a
// session can count on in the tick of a change, and what waits for the flush.
import { describe, expect, test } from "bun:test";
import { computed, createCell, watch } from "../web/lib/cell.svelte";
import { createEvent } from "../web/lib/event";

const flush = async () => {
  for (let i = 0; i < 4; i++) await Promise.resolve();
};

describe("cell", () => {
  test("gives the value that its session wrote last", () => {
    const first = { open: false, count: 1 };
    const cell = createCell(first);
    expect(cell.current).toBe(first);
    cell.update((value) => ({ ...value, count: value.count + 1 }));
    expect(cell.current).toEqual({ open: false, count: 2 });
    expect(cell.peek()).toBe(cell.current);
    const last = { open: true, count: 9 };
    cell.set(last);
    expect(cell.peek()).toBe(last);
  });
  test("a write from inside a computed value is refused, and the value stays", () => {
    const cell = createCell(1);
    const bad = computed(() => (cell.set(2), cell.current));
    expect(() => bad.peek()).toThrow();
    expect(cell.peek()).toBe(1);
  });
  test("the same value again is no change; peek and update do not make the reader run again", async () => {
    const cell = createCell(1),
      seen: number[] = [];
    let runs = 0;
    const stop = watch(
      () => (runs++, cell.peek()),
      (value) => seen.push(value),
    );
    const stopCurrent = watch(
      () => cell.current,
      () => seen.push(-cell.peek()),
    );
    await flush();
    cell.update((n) => n);
    await flush();
    expect(seen).toEqual([1, -1]);
    cell.update((n) => n + 1);
    await flush();
    expect(runs).toBe(1);
    expect(seen).toEqual([1, -1, -2]);
    stop();
    stopCurrent();
  });
});

describe("computed", () => {
  test("a read right after a change has it, through every step", () => {
    const server = createCell(1);
    const drawn = computed(() => ({ n: server.current * 10 }));
    const view = computed(() => `${drawn.current.n}/${server.current}`);
    expect(view.peek()).toBe("10/1");
    server.set(2);
    // Never "10/2" or "20/1": the reader cannot see half of a change.
    expect(view.peek()).toBe("20/2");
  });
  test("is made once per change, and only when it is read; with no change it is the same object", () => {
    const server = createCell(1);
    let made = 0;
    const drawn = computed(() => (made++, { n: server.current }));
    expect(made).toBe(0);
    expect(drawn.peek()).toBe(drawn.peek());
    server.set(2);
    server.set(3);
    expect(made).toBe(1);
    expect(drawn.peek().n).toBe(3);
    expect(made).toBe(2);
  });
  test("a step that gives the same value stops the change there", () => {
    const server = createCell({ rooms: ["a"], at: 1 });
    const rooms = computed(() => server.current.rooms);
    let made = 0;
    const me = computed(() => (made++, { rooms: rooms.current }));
    const before = me.peek();
    server.update((value) => ({ ...value, at: 2 }));
    expect(me.peek()).toBe(before);
    expect(made).toBe(1);
  });
  test("goes on after the effect that was running when it was made is gone", async () => {
    const server = createCell(1);
    let drawn!: ReturnType<typeof computed<number>>;
    const stop = watch(
      () => 0,
      () => {
        drawn = computed(() => server.current);
      },
    );
    await flush();
    expect(drawn.peek()).toBe(1);
    stop();
    server.set(2);
    expect(drawn.peek()).toBe(2);
  });
});

describe("watch", () => {
  test("runs with the first value and then with the latest one, once per flush", async () => {
    const value = createCell(1),
      seen: number[] = [];
    const stop = watch(
      () => value.current,
      (now) => seen.push(now),
    );
    expect(seen).toEqual([]);
    await flush();
    value.set(2);
    value.set(3);
    expect(seen).toEqual([1]);
    await flush();
    expect(seen).toEqual([1, 3]);
    stop();
    value.set(4);
    await flush();
    expect(seen).toEqual([1, 3]);
  });
  test("what `run` reads or writes does not make it run again", async () => {
    const source = createCell(1),
      other = createCell(0);
    let runs = 0;
    const stop = watch(
      () => source.current,
      () => {
        runs++;
        other.update((n) => n + 1);
        void other.current;
      },
    );
    await flush();
    other.set(9);
    await flush();
    expect(runs).toBe(1);
    stop();
  });
  test("ended before its first flush, it never runs", async () => {
    let runs = 0;
    watch(
      () => 0,
      () => void runs++,
    )();
    await flush();
    expect(runs).toBe(0);
  });
});

describe("event", () => {
  test("is told at once, in the order of listening, and each time", () => {
    const event = createEvent<number>(),
      seen: string[] = [];
    event.tell(0);
    event.on((n) => seen.push(`a${n}`));
    event.on((n) => seen.push(`b${n}`));
    expect(seen).toEqual([]);
    event.tell(1);
    event.tell(1);
    expect(seen).toEqual(["a1", "b1", "a1", "b1"]);
  });
  test("told while telling: everyone hears the first before the second", () => {
    const event = createEvent<number>(),
      seen: string[] = [];
    event.on((n) => {
      seen.push(`a${n}`);
      if (n === 1) event.tell(2);
    });
    event.on((n) => seen.push(`b${n}`));
    event.tell(1);
    expect(seen).toEqual(["a1", "b1", "a2", "b2"]);
  });
  test("a listener that another one ends is not called; one that starts hears the next", () => {
    const event = createEvent<number>(),
      seen: string[] = [];
    let stop = () => {};
    event.on((n) => {
      stop();
      if (n === 1) event.on((next) => seen.push(`new${next}`));
    });
    stop = event.on((n) => seen.push(`ended${n}`));
    event.tell(1);
    expect(seen).toEqual([]);
    event.tell(2);
    expect(seen).toEqual(["new2"]);
  });
  test("one that throws does not stop the others, and the teller gets the error", () => {
    const event = createEvent<number>(),
      seen: number[] = [];
    event.on(() => {
      throw new Error("broken");
    });
    event.on((n) => seen.push(n));
    expect(() => event.tell(1)).toThrow("broken");
    expect(seen).toEqual([1]);
    expect(() => event.tell(2)).toThrow("broken");
    expect(seen).toEqual([1, 2]);
  });
});
