// The phone's bottom bar without its markup (web/features/phone-bar): the turns of the bar and the composer. What is
// checked is the order: what a key or a finger closed, and where the focus and the next tap go.
//   bun test scripts/phone-bar-turns.test.ts
import { afterEach, beforeEach, expect, test } from "bun:test";
import { createCell } from "../web/lib/cell.svelte";
import { BarTurns } from "../web/features/phone-bar/barTurns.svelte";
import {
  BAR_GUARD_MS,
  pencilLook,
  unsentText,
} from "../web/features/phone-bar/model";

const { effect_root, flush } =
  (await import("svelte/internal/client")) as unknown as {
    effect_root(run: () => void): () => void;
    flush(): void;
  };
/** As a component that starts: what has effects is made in a root. */
function start<T>(make: () => T) {
  let made!: T;
  stops.push(
    effect_root(() => {
      made = make();
    }),
  );
  flush();
  return made;
}
let stops: (() => void)[] = [],
  log: string[] = [],
  now = 0,
  focused: unknown = null;
class FakeElement {
  constructor(
    readonly name: string,
    readonly inside: string[] = [],
  ) {}
  closest(selector: string) {
    return this.inside.some((one) => selector.includes(one)) ? this : null;
  }
  querySelector(selector: string) {
    return { focus: () => log.push(`focus ${selector}`) };
  }
}
const real = {
  now: performance.now,
  document: Object.getOwnPropertyDescriptor(globalThis, "document"),
  element: Object.getOwnPropertyDescriptor(globalThis, "Element"),
  fetch: globalThis.fetch,
};
const body = new FakeElement("body");
beforeEach(() => {
  now = 10_000;
  log = [];
  focused = body;
  performance.now = () => now;
  globalThis.fetch = (async () =>
    new Response("{}")) as unknown as typeof fetch;
  Object.defineProperty(globalThis, "Element", {
    configurable: true,
    value: FakeElement,
  });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      body,
      get activeElement() {
        return focused;
      },
    },
  });
});
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  performance.now = real.now;
  globalThis.fetch = real.fetch;
  for (const [key, was] of [
    ["document", real.document],
    ["Element", real.element],
  ] as const)
    if (was) Object.defineProperty(globalThis, key, was);
    else delete (globalThis as Record<string, unknown>)[key];
});
const turn = async () => {
  flush();
  await new Promise((done) => setTimeout(done, 1));
};
const keyOn = (key: string, target = body) =>
  ({ key, target }) as unknown as KeyboardEvent;

function bar() {
  const composing = createCell(true),
    searching = createCell(false);
  let current = true;
  const turns = start(
    () =>
      new BarTurns(
        () => composing.current,
        () => searching.current,
        () => current,
      ),
  );
  turns.root = new FakeElement("bar") as unknown as HTMLElement;
  return { composing, searching, turns, leave: () => (current = false) };
}
test("the tap that closed the composer does not press the bar that comes back", async () => {
  const { composing, leave, turns } = bar(),
    press = turns.press(() => log.push("press"));
  press();
  expect(log.splice(0)).toEqual(["press"]);
  expect(turns.returns).toBe(false);
  composing.set(false);
  await turn();
  expect(turns.returns).toBe(true);
  now += BAR_GUARD_MS - 1;
  press();
  expect(log).toEqual([]);
  now += 1;
  press();
  expect(log.splice(0)).toEqual(["press"]);
  leave();
  press();
  expect(log).toEqual([]);
});
test("closed with a key, the composer and the search leave the focus on what opens them", async () => {
  const { composing, searching, turns } = bar();
  turns.noteKey(keyOn("Escape"));
  composing.set(false);
  await turn();
  expect(log.splice(0)).toEqual(["focus [data-phone-bar-write]"]);
  // One key closes one thing.
  searching.set(true);
  await turn();
  searching.set(false);
  await turn();
  expect(log).toEqual([]);
  searching.set(true);
  await turn();
  turns.noteKey(
    keyOn("Enter", new FakeElement("arrow", ["[data-phone-bar-back]"])),
  );
  searching.set(false);
  await turn();
  expect(log).toEqual(["focus [data-phone-bar-place]"]);
});
test("closed with a finger, or with the focus somewhere else, the focus stays", async () => {
  const { composing, leave, turns } = bar();
  const close = async () => {
    composing.set(false);
    await turn();
    composing.set(true);
    await turn();
  };
  turns.noteKey(keyOn("Escape"));
  turns.notePointer();
  await close();
  turns.noteKey(keyOn("a"));
  await close();
  turns.noteKey(keyOn("Escape"));
  focused = new FakeElement("field");
  await close();
  expect(log).toEqual([]);
  focused = body;
  // The close button that only a screen reader finds: a pointer comes before its click.
  turns.notePointer();
  turns.noteClose({
    target: new FakeElement("close", ["[data-composer-close]"]),
  } as unknown as MouseEvent);
  await close();
  expect(log.splice(0)).toEqual(["focus [data-phone-bar-write]"]);
  turns.noteKey(keyOn("Escape"));
  leave();
  await close();
  expect(log).toEqual([]);
});

const t = (text: string) => text;
test("the pencil, and what is unsent", () => {
  const draft = { text: " um\n dois ", quotes: [], attachments: [] };
  expect(unsentText(undefined, true)).toBeNull();
  expect(unsentText(draft, false)).toBe("um dois");
  expect(unsentText({ ...draft, text: "" }, false)).toBeNull();
  expect(unsentText({ ...draft, text: "" }, true)).toBe("");
  expect(pencilLook(true, null, t)).toEqual({
    label: "Nova thread",
    draft: false,
  });
  expect(pencilLook(false, "", t)).toEqual({
    label: "Continuar o rascunho",
    draft: true,
  });
  expect(pencilLook(false, null, t).label).toBe("Escrever mensagem");
});
