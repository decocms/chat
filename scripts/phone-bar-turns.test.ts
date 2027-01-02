// The phone's bottom bar without its markup (web/features/phone-bar): the turns of the bar and the composer, and the
// map's levels, its travels, and what it does to a thread. What is checked is the order: what closes first, what waits.
//   bun test scripts/phone-bar-turns.test.ts
import { afterEach, beforeEach, expect, test } from "bun:test";
import type { ApplicationRoute } from "../web/features/app-navigation/router";
import { docDecisionsOpen } from "../web/features/documents/decisionsInDoc";
import { createCell } from "../web/lib/cell.svelte";
import { BarTurns } from "../web/features/phone-bar/barTurns.svelte";
import type { PhoneLayer } from "../web/features/phone-bar/layers";
import { MapLevel } from "../web/features/phone-bar/map/level.svelte";
import { callLabel } from "../web/features/phone-bar/map/places";
import { MapThread } from "../web/features/phone-bar/map/thread.svelte";
import { MapTravel } from "../web/features/phone-bar/map/travel";
import type { PhoneRoomMapProps } from "../web/features/phone-bar/map/types";
import { RowGuard } from "../web/features/phone-bar/rowGuard.svelte";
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
  isConnected = true;
  constructor(
    readonly name: string,
    readonly inside: string[] = [],
  ) {}
  closest(selector: string) {
    return this.inside.some((one) => selector.includes(one)) ? this : null;
  }
  checkVisibility() {
    return true;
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
      querySelectorAll: (selector: string) => [
        {
          checkVisibility: () => true,
          closest: () => null,
          focus: ({ focusVisible }: { focusVisible?: boolean }) =>
            log.push(
              `focus ${selector}${focusVisible === false ? " quiet" : ""}`,
            ),
        },
      ],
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
    here = createCell("doc");
  let current = true;
  const turns = start(
    () =>
      new BarTurns(
        () => here.current,
        () => composing.current,
        () => current,
      ),
  );
  return { composing, here, turns, leave: () => (current = false) };
}
test("the second tap of a finger does not press the bar that comes to the same place", async () => {
  const page = createCell("files"),
    layout = createCell({});
  let current = true;
  const guard = start(
      () =>
        new RowGuard(
          () => (layout.current, page.current),
          () => current,
        ),
    ),
    press = guard.press(() => log.push("press"));
  // The page that opens takes a press at once.
  press();
  expect(log.splice(0)).toEqual(["press"]);
  page.set("chat");
  await turn();
  now += BAR_GUARD_MS - 1;
  press();
  expect(log).toEqual([]);
  // A pull is no tap.
  guard.pull(() => log.push("pull"))();
  expect(log.splice(0)).toEqual(["pull"]);
  now += 1;
  press();
  expect(log.splice(0)).toEqual(["press"]);
  // The layout says something else, and the same row is there.
  layout.set({});
  await turn();
  press();
  expect(log.splice(0)).toEqual(["press"]);
  current = false;
  press();
  expect(log).toEqual([]);
});
test("a closed composer leaves the focus on the pencil only after a key", async () => {
  const { composing, leave, turns } = bar();
  const close = async () => {
    composing.set(false);
    await turn();
    composing.set(true);
    await turn();
  };
  expect(turns.returns).toBe(false);
  turns.noteKey(keyOn("Escape"));
  await close();
  expect(turns.returns).toBe(true);
  expect(log.splice(0)).toEqual(["focus [data-phone-bar-write]"]);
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
test("the search leaves the focus on the name, with a ring only after a key; a page keeps the button that had it", async () => {
  const { composing, here, turns } = bar();
  composing.set(false);
  await turn();
  log.splice(0);
  const search = async () => {
    here.set("search");
    await turn();
  };
  await search();
  here.set("chat");
  await turn();
  expect(log.splice(0)).toEqual(["focus [data-phone-bar-place] quiet"]);
  await search();
  turns.noteKey(
    keyOn("Enter", new FakeElement("arrow", ["[data-phone-back]"])),
  );
  here.set("chat");
  await turn();
  expect(log.splice(0)).toEqual(["focus [data-phone-bar-place]"]);
  focused = new FakeElement("back", ["[data-phone-bar-back]"]);
  here.set("doc");
  flush();
  focused = body;
  await turn();
  expect(log.splice(0)).toEqual(["focus [data-phone-bar-back]"]);
  here.set("chat");
  await turn();
  expect(log).toEqual([]);
  // The field's pill took its row away before the bar that comes: the focus was on the name there.
  const name = new FakeElement("name", ["[data-phone-bar-place]"]);
  turns.noteFocus({ target: name } as unknown as FocusEvent);
  name.isConnected = false;
  here.set("doc");
  await turn();
  expect(log.splice(0)).toEqual(["focus [data-phone-bar-place]"]);
  // Something else has it: it stays there.
  focused = new FakeElement("field");
  here.set("chat");
  await turn();
  expect(log).toEqual([]);
});

/** A room's map: each call goes to the log, in order. */
function map(
  options: {
    here?: string;
    sheet?: string | null;
    thread?: string;
    threads?: boolean;
    waits?: boolean;
    epic?: object;
  } = {},
) {
  const layer = createCell<PhoneLayer | null>("map");
  const epic = createCell<object | undefined>(options.epic);
  const thread = createCell(options.thread ?? "main");
  const say =
    (name: string) =>
    (...given: unknown[]) =>
      void log.push([name, ...given].join(" "));
  let current = true;
  const props = {
    presentation: {
      services: {
        actions: {
          navigate: (to: object) => log.push(`go ${JSON.stringify(to)}`),
        },
      },
      oninbox: say("inbox"),
    },
    layout: {
      read: () => ({ sheet: options.sheet ?? null }),
      closeSheet: say("close the sheet"),
      closeLayer(then?: () => void) {
        log.push("close the map");
        then?.();
      },
      layerBack: say("back"),
      openLayer: say("open"),
      deferNavigation(then: () => void) {
        log.push("wait");
        if (!options.waits) return false;
        later = then;
        return true;
      },
    },
    at: {
      here: options.here ?? "chat",
      get epic() {
        return epic.current;
      },
    },
    header: {
      room: { id: "room", me: "ana", members: ["ana"], epics: [{ id: "t1" }] },
      get thread() {
        return thread.current;
      },
      onopenside: (open = true) => log.push(`threads ${open}`),
      owner: {
        drawn: (one: object) => one,
        edit: async (command: object) => log.push(JSON.stringify(command)),
      },
      vb: { t: (text: string) => text },
    },
    current: () => current,
    back: say("leave"),
    onPane: say("pane"),
    onagents: say("agents"),
    onnewthread: say("a new thread"),
    onstartcall: say("call"),
  } as unknown as PhoneRoomMapProps;
  let later = () => {};
  const route = {
    kind: "room",
    target: { roomId: "room", threads: options.threads },
  } as unknown as ApplicationRoute;
  return {
    props,
    layer,
    epic,
    thread,
    travel: new MapTravel(props, props.at, () => route),
    arrive: () => later(),
    leave: () => (current = false),
  };
}
test("the map closes before it goes, and a pane closes before another page comes", () => {
  const plain = map();
  plain.travel.room("other");
  expect(log.splice(0)).toEqual(["close the map", 'go {"roomId":"other"}']);
  const over = map({ sheet: "doc", here: "doc", waits: true });
  over.travel.room("other");
  expect(log.splice(0)).toEqual(["close the map", "close the sheet", "wait"]);
  over.arrive();
  expect(log.splice(0)).toEqual(['go {"roomId":"other"}']);
  over.leave();
  over.travel.room("other");
  over.travel.inbox();
  over.travel.agents();
  expect(log).toEqual([]);
});
test("the places of the room", () => {
  const visit = (
    place: Parameters<MapTravel["place"]>[0],
    options: Parameters<typeof map>[0],
  ) => {
    map(options).travel.place(place);
    return log.splice(0).slice(1);
  };
  expect(visit("threads", { here: "threads" })).toEqual([]);
  expect(visit("threads", {})).toEqual(["threads true"]);
  expect(visit("threads", { here: "doc" })).toEqual(["threads true"]);
  // The room's own page is its threads list: a pane over it closes to it.
  expect(visit("threads", { here: "doc", threads: true })).toEqual([
    "close the sheet",
  ]);
  expect(visit("chat", {})).toEqual([]);
  expect(visit("chat", { here: "doc" })).toEqual(["close the sheet"]);
  expect(visit("chat", { here: "threads", threads: true })).toEqual([
    "threads false",
  ]);
  expect(visit("chat", { thread: "t1" })).toEqual([
    'go {"roomId":"room","thread":"main"}',
  ]);
  expect(visit("doc", { here: "doc" })).toEqual([]);
  expect(visit("search", {})).toEqual(["pane search"]);
  expect(visit("new", {})).toEqual(["a new thread"]);
  expect(visit("files", { here: "doc" })).toEqual(["pane files"]);
  docDecisionsOpen.set(true);
  expect(visit("doc", { here: "decisions" })).toEqual(["pane doc"]);
  expect(docDecisionsOpen.peek()).toBe(false);
});
test("a call starts in the press itself, before the drawer closes", () => {
  const here = map();
  here.travel.place("call");
  expect(log.splice(0)).toEqual(["call", "close the map"]);
  here.leave();
  here.travel.place("call");
  expect(log).toEqual([]);
});
test("a level stays drawn while the map closes, and the tap that opened it presses nothing under it", () => {
  const { layer, props } = map();
  const level = start(
    () =>
      new MapLevel(
        () => props.layout,
        () => layer.current,
      ),
  );
  const tap = (detail = 1) => {
    let stopped = false;
    level.guard({
      detail,
      preventDefault() {},
      stopPropagation: () => (stopped = true),
    } as unknown as MouseEvent);
    return stopped;
  };
  expect([level.open, level.shown, tap(), tap(0)]).toEqual([
    true,
    "map",
    true,
    false,
  ]);
  now += BAR_GUARD_MS;
  expect(tap()).toBe(false);
  layer.set("pins");
  flush();
  expect([level.open, level.shown, tap()]).toEqual([true, "pins", true]);
  level.asked(true);
  expect(log).toEqual([]);
  level.asked(false);
  expect(log).toEqual(["close the map"]);
  layer.set(null);
  flush();
  expect([level.open, level.shown]).toEqual([false, "pins"]);
  level.asked(false);
  expect(log).toHaveLength(1);
  layer.set("compose");
  flush();
  expect([level.open, level.shown]).toEqual([false, "pins"]);
});
test("a rename is for the thread that it opened on", async () => {
  const { epic, props, thread } = map({
    thread: "t1",
    epic: { id: "t1", title: "Um" },
  });
  const open = start(() => new MapThread(props));
  expect(open.renamable).toBe(true);
  open.openRename();
  flush();
  expect([open.renaming, open.title]).toEqual([true, "Um"]);
  // The same thread, said again.
  epic.set({ id: "t1", title: "Um" });
  flush();
  expect(open.renaming).toBe(true);
  open.rename("Dois");
  await turn();
  expect(log).toEqual(['{"t":"epic.rename","id":"t1","title":"Dois"}']);
  thread.set("t2");
  flush();
  expect(open.renaming).toBe(false);
  open.rename("Tarde");
  await turn();
  expect(log).toHaveLength(1);
});

const t = (text: string, vars?: Record<string, string | number>) =>
  text.replace("{name}", String(vars?.name));
test("the pencil, what is unsent, and who a call is for", () => {
  const draft = { text: " um\n dois ", quotes: [], attachments: [] };
  expect(unsentText(undefined, true)).toBeNull();
  expect(unsentText(draft, false)).toBe("um dois");
  expect(unsentText({ ...draft, text: "" }, false)).toBeNull();
  expect(unsentText({ ...draft, text: "" }, true)).toBe("");
  expect(pencilLook("", t)).toEqual({
    label: "Continuar o rascunho",
    draft: true,
  });
  expect(pencilLook(null, t).label).toBe("Escrever mensagem");
  const room = (more: object) =>
    ({
      id: "dd1",
      me: "ana@x",
      members: ["ana@x", "bia@x"],
      book: {},
      ...more,
    }) as unknown as Parameters<typeof callLabel>[0];
  expect(callLabel(room({}), t)).toBe("Iniciar chamada");
  expect(callLabel(room({ book: { dm: 1 } }), t)).toBe("Ligar para bia");
  expect(
    callLabel(room({ book: { dm: 1 }, names: { "bia@x": "Bia Lima" } }), t),
  ).toBe("Ligar para Bia");
});
