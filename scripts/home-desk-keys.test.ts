// Esc on the desktop Home (HomeDesk.svelte), with a thread open beside the Inbox's list: it leaves the full screen
// first, and only then closes the thread. The script runs with fake services and hears real key presses.
//   bun test scripts/home-desk-keys.test.ts
import { afterEach, beforeAll, beforeEach, expect, test } from "bun:test";
import { component } from "./component-script";

const beside = {
  kind: "room",
  target: { roomId: "one", thread: "t1", inbox: true },
};
let draw: Awaited<ReturnType<typeof component>>;
let heard: Set<(event: object) => void>;
let went: unknown[];
let desk: { stop(): void };
let owned: boolean;
let before: [string, PropertyDescriptor | undefined][];

beforeAll(async () => {
  draw = await component(
    "features/application/HomeDesk.svelte",
    `export { createCell } from "./lib/cell.svelte";
     export { paneFocus } from "./features/room-layout/focus";`,
  );
}, 120_000);
/** Full screen: the value that the component's own copy of the app holds. */
const expanded = () => (draw.app.paneFocus as { peek(): boolean }).peek();
const expand = (on: boolean) =>
  (draw.app.paneFocus as { set(on: boolean): void }).set(on);

function open(route: object) {
  const createCell = draw.app.createCell as <T>(value: T) => object;
  desk = draw({
    binding: {},
    owner: { state: createCell({ threads: [] }), owns: () => owned },
    services: {
      state: createCell({ route }),
      personal: { state: createCell({ me: null }), facts: createCell({}) },
      actions: { navigate: (to: unknown) => went.push(to) },
      t: (text: string) => text,
    },
  });
}
function press(key: string, more: object = {}) {
  const event = {
    key,
    target: null,
    defaultPrevented: false,
    preventDefault() {
      event.defaultPrevented = true;
    },
    ...more,
  };
  for (const hear of heard) hear.call(window, event);
  return event;
}

beforeEach(() => {
  heard = new Set();
  went = [];
  owned = true;
  before = [];
  const page = {
    window: {
      addEventListener: (kind: string, hear: (event: object) => void) =>
        kind === "keydown" && heard.add(hear),
      removeEventListener: (_: string, hear: (event: object) => void) =>
        heard.delete(hear),
    },
    document: { body: {} },
    HTMLElement: class {},
  };
  for (const [key, value] of Object.entries(page)) {
    before.push([key, Object.getOwnPropertyDescriptor(globalThis, key)]);
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value,
    });
  }
});
afterEach(() => {
  desk.stop();
  expect(heard.size).toBe(0);
  expand(false);
  for (const [key, was] of before)
    if (was) Object.defineProperty(globalThis, key, was);
    else delete (globalThis as Record<string, unknown>)[key];
});

test("Esc leaves the full screen and keeps the thread; the next Esc closes the thread", () => {
  open(beside);
  expand(true);
  expect(press("Escape").defaultPrevented).toBe(true);
  expect(expanded()).toBe(false);
  expect(went).toEqual([]);
  expect(press("Escape").defaultPrevented).toBe(true);
  expect(went).toEqual(["/?inbox"]);
});

test("Esc reads the full screen of now: opened again, it leaves it again", () => {
  open(beside);
  for (let turn = 0; turn < 2; turn++) {
    expand(true);
    press("Escape");
    expect(expanded()).toBe(false);
  }
  expect(went).toEqual([]);
});

test("Esc with nothing open is left to the page", () => {
  open({ kind: "home", inbox: true });
  expect(press("Escape").defaultPrevented).toBe(false);
  expect(went).toEqual([]);
});

test("Esc that something else took, or with a modifier, or for a list that ended, does nothing", () => {
  open(beside);
  expand(true);
  press("Escape", { defaultPrevented: true });
  press("Escape", { metaKey: true });
  owned = false;
  press("Escape");
  expect(expanded()).toBe(true);
  expect(went).toEqual([]);
});
