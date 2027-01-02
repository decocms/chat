// The drawer of the phone's bar on the home (web/features/home/phone/homeLevel.svelte.ts) and the search that the bar
// opens (web/features/home/search/searchPlace.svelte.ts), with a browser's history of one tab.
import { afterEach, beforeEach, expect, test } from "bun:test";
import type { SearchSession } from "../web/features/app-navigation/search";
import { HomeLevel } from "../web/features/home/phone/homeLevel.svelte";
import {
  createHomeSearch,
  leaveHomeSearch,
  openHomeSearch,
} from "../web/features/home/search/searchPlace.svelte";
import { createPinOpening } from "../web/features/pins/opening.svelte";
import { PhonePlace } from "../web/features/phone-bar/place.svelte";
import { RowWords } from "../web/features/phone-bar/rowWords.svelte";
import { sheetPop } from "../web/features/phone-bar/sheetBack";
import { BAR_GUARD_MS } from "../web/features/phone-bar/model";

const { effect_root, flush, proxy } =
  (await import("svelte/internal/client")) as unknown as {
    effect_root(run: () => void): () => void;
    flush(): void;
    proxy<T>(value: T): T;
  };
const NAMES = [
  "window",
  "history",
  "location",
  "document",
  "scrollY",
  "performance",
  "addEventListener",
  "removeEventListener",
  "scrollTo",
] as const;
const real = NAMES.map(
  (name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const,
);
const put = (name: (typeof NAMES)[number], value: unknown) =>
  Object.defineProperty(globalThis, name, {
    configurable: true,
    writable: true,
    value,
  });
let entries: unknown[] = [],
  at = 0,
  now = 10_000,
  field: { focus(): void } | null = null,
  log: string[] = [],
  stop = () => {};
beforeEach(() => {
  entries = [{}];
  at = 0;
  now = 10_000;
  log = [];
  field = { focus: () => log.push("focus") };
  const history = {
    get state() {
      return entries[at];
    },
    pushState(state: unknown) {
      entries = [...entries.slice(0, at + 1), state];
      at++;
    },
    replaceState(state: unknown) {
      entries[at] = state;
    },
    // The browser says it later: `pop`.
    back: () => log.push("back"),
  };
  const location = { pathname: "/", search: "", hash: "" };
  put("history", history);
  put("location", location);
  put("window", { history, location });
  put("scrollY", 240);
  put("addEventListener", () => {});
  put("removeEventListener", () => {});
  put("scrollTo", () => {});
  put("performance", { now: () => now });
  put("document", { querySelector: () => field });
});
afterEach(() => {
  stop();
  stop = () => {};
  for (const [name, was] of real)
    if (was) Object.defineProperty(globalThis, name, was);
    else delete (globalThis as Record<string, unknown>)[name];
});
const pop = () => {
  at--;
  const mine = sheetPop();
  flush();
  return mine;
};

function drawer() {
  const page = proxy({ open: false }),
    message = proxy({
      open: false,
      close() {
        message.open = false;
      },
    });
  let level!: HomeLevel;
  stop = effect_root(() => {
    level = new HomeLevel(
      page,
      message as unknown as ConstructorParameters<typeof HomeLevel>[1],
    );
  });
  flush();
  return { page, level, message };
}
test("the two levels of the drawer have one entry, and Back closes them", () => {
  const { level, page } = drawer();
  expect([level.open, at]).toEqual([false, 0]);
  page.open = true;
  flush();
  expect([level.open, level.shown, at]).toEqual([true, "page", 1]);
  level.start();
  flush();
  expect([level.open, level.shown, at]).toEqual([true, "new", 1]);
  level.back();
  flush();
  expect([level.open, level.shown, at]).toEqual([true, "page", 1]);
  level.start();
  flush();
  // The system's Back: the app does nothing else with it.
  expect(pop()).toBe(true);
  expect([level.open, at]).toEqual([false, 0]);
  // It stays drawn as it was while it slides shut.
  expect(level.shown).toBe("new");
  expect(log).toEqual([]);
});
test("what a row opens comes after the drawer closed, and the drawer takes its entry with it", () => {
  const { level, page } = drawer();
  page.open = true;
  flush();
  level.leave(() => log.push(level.open ? "over the drawer" : "opened"));
  flush();
  expect(log).toEqual(["opened", "back"]);
  expect(pop()).toBe(true);
  expect([level.open, at]).toEqual([false, 0]);
});
test("a second tap of the finger that opened it presses nothing, and a key does", () => {
  const { level, page } = drawer();
  const click = (detail: number) => {
    let stopped = false;
    level.guard({
      detail,
      preventDefault() {},
      stopPropagation: () => (stopped = true),
    } as unknown as MouseEvent);
    return stopped;
  };
  page.open = true;
  flush();
  expect([click(1), click(0)]).toEqual([true, false]);
  now += BAR_GUARD_MS;
  expect(click(1)).toBe(false);
});

const session = () => {
  const state = { open: false, inline: false };
  return {
    state: { peek: () => state },
    open(inline: boolean) {
      Object.assign(state, { open: true, inline });
      log.push("open");
    },
    close() {
      state.open = false;
      log.push("close");
    },
  } as unknown as SearchSession;
};
test("the bar opens the search with its entry and the focus at once, and Back leaves it", () => {
  const search = session(),
    dialog = () => log.push("dialog");
  openHomeSearch(search, dialog);
  expect(log.splice(0)).toEqual(["open", "focus"]);
  expect(entries).toEqual([
    { vbHomeScroll: 240 },
    expect.objectContaining({ vbHomeSearch: "" }),
  ]);
  // Once more: the field has the focus, and there is no second entry.
  openHomeSearch(search, dialog);
  expect(log.splice(0)).toEqual(["focus"]);
  expect(entries).toHaveLength(2);
  leaveHomeSearch(search);
  expect(log.splice(0)).toEqual(["back"]);
  at--;
  leaveHomeSearch(search);
  expect(log.splice(0)).toEqual(["close"]);
  leaveHomeSearch(search);
  expect(log).toEqual([]);
});
test("a home with no list has no field: the search is its dialog", () => {
  field = null;
  openHomeSearch(session(), () => log.push("dialog"));
  expect(log).toEqual(["dialog"]);
  expect(entries).toHaveLength(1);
});
test("without words the search that the bar opened stays, with its entry", () => {
  const search = session();
  openHomeSearch(search, () => {});
  const now = { open: true, inline: true, query: "" };
  Object.assign(search, { edit: (words: string) => (now.query = words) });
  let place!: ReturnType<typeof createHomeSearch>;
  stop = effect_root(() => {
    place = createHomeSearch(
      () => ({ search }),
      () => now,
    );
  });
  flush();
  log = [];
  place.edit("lan");
  place.edit("");
  expect(now.query).toBe("");
  expect(log).toEqual([]);
  expect(entries).toEqual([
    { vbHomeScroll: 240 },
    expect.objectContaining({ vbHomeSearch: "" }),
  ]);
});
test("a live pin of the drawer opens in its owner's window, and elsewhere in the list's", () => {
  const room = {
    id: "r",
    pins: [
      { id: "p", kind: "live", ref: "https://example.test/previa", title: "P" },
    ],
  };
  const opening = (more: object) => {
    let made!: ReturnType<typeof createPinOpening>;
    stop();
    stop = effect_root(() => {
      made = createPinOpening(
        () =>
          ({ room, session: {}, ...more }) as unknown as ReturnType<
            Parameters<typeof createPinOpening>[0]
          >,
        () => true,
      );
    });
    flush();
    made.activate("p");
    return made;
  };
  const owned = opening({ onopenlive: (id: string) => log.push(id) });
  expect([owned.liveTarget, log]).toEqual([null, ["p"]]);
  expect(opening({}).liveTarget?.href).toBe("https://example.test/previa");
});
test("another list picked from a search with no words does not change a later Back", async () => {
  const win = new EventTarget(),
    scrolls: (number | undefined)[] = [],
    state = proxy({ open: false, inline: false, query: "" });
  const names = [
      "addEventListener",
      "removeEventListener",
      "scrollTo",
    ] as const,
    was = names.map((name) =>
      Object.getOwnPropertyDescriptor(globalThis, name),
    );
  const search = {
    state: { peek: () => state },
    open: (inline: boolean) =>
      Object.assign(state, { open: true, inline, query: "" }),
    close: () => Object.assign(state, { open: false, inline: false }),
    edit: (words: string) => (state.query = words),
    reopen: () => false,
  } as unknown as SearchSession;
  const set = (name: string, value: unknown) =>
    Object.defineProperty(globalThis, name, {
      configurable: true,
      writable: true,
      value,
    });
  set("addEventListener", win.addEventListener.bind(win));
  set("removeEventListener", win.removeEventListener.bind(win));
  set("scrollTo", ({ top }: ScrollToOptions) => scrolls.push(top));
  try {
    let place!: ReturnType<typeof createHomeSearch>;
    stop = effect_root(() => {
      place = createHomeSearch(
        () => ({ search }),
        () => state,
      );
    });
    flush();
    const back = async () => {
      at--;
      win.dispatchEvent(new Event("popstate"));
      await new Promise((done) => setTimeout(done, 5));
    };
    openHomeSearch(search, () => {});
    leaveHomeSearch(search, true);
    await back();
    openHomeSearch(search, () => {});
    place.edit("lanc");
    scrolls.length = 0;
    await back();
    expect(scrolls).toEqual([240]);
  } finally {
    stop();
    stop = () => {};
    names.forEach((name, index) => {
      const old = was[index];
      if (old) Object.defineProperty(globalThis, name, old);
      else delete (globalThis as Record<string, unknown>)[name];
    });
  }
});
test("over the threads list the bar names its filter, also with a draft in the room's chat", () => {
  const me = "ana@example.test",
    room = {
      id: "r",
      me,
      members: [me],
      online: [],
      epics: [],
      messages: [],
      book: { title: "Produto" },
    },
    draft = { text: "oi", quotes: [], attachments: [] },
    props = {
      presentation: {
        services: { t: (text: string) => text, language: "pt" },
      },
      header: { room, thread: "main", owner: {} },
      layout: {},
      panes: [],
      solo: false,
      agentsOnline: 0,
      filter: "Não lidas",
      composer: {
        room,
        thread: "main",
        drafts: { entry: () => ({ state: { current: draft } }) },
      },
      writes: true,
      recording: false,
      waits: false,
    } as unknown as ConstructorParameters<typeof PhonePlace>[0] &
      ConstructorParameters<typeof RowWords>[0];
  const line = (sheet: string, pane: string) => {
    let said: unknown;
    effect_root(() => {
      const at = new PhonePlace(
        props,
        () =>
          ({ sheet, pane }) as unknown as ReturnType<
            ConstructorParameters<typeof PhonePlace>[1]
          >,
        () => false,
      );
      said = new RowWords(props, at).line;
    })();
    return said;
  };
  expect(line("side", "doc")).toEqual({ kind: "normal", text: "Não lidas" });
  expect(line("doc", "doc")).toMatchObject({ kind: "draft" });
});
