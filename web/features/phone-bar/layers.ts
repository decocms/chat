import type { RoomLayoutBrowser, RoomSheet } from "../room-layout/types";

/** What the phone's bottom bar opens over a room: the map, its actions (over the map), the composer over a pane, and a
 *  dialog of the composer (a poll, a time to send): over that composer, or alone in a conversation, where the field is
 *  always open and has no entry. */
export type PhoneLayer = "map" | "actions" | "compose" | "dialog";
/** Where the field is on screen: always at the foot of a conversation, and open over a pane when its layer is. */
export function fieldPlace(
  writes: boolean,
  talk: boolean,
  sheet: RoomSheet | null,
  layer: PhoneLayer | null,
): "docked" | "open" | null {
  if (!writes) return null;
  if (talk) return "docked";
  return sheet === "doc" && (layer === "compose" || layer === "dialog")
    ? "open"
    : null;
}
/** What opens over another layer, not in its place. */
const OVER: Partial<Record<PhoneLayer, PhoneLayer>> = {
  actions: "map",
  dialog: "compose",
};
/** A view that the chat or the composer opens by itself: a message's sheet, a question, the emoji, the + menu, a message
 *  that you edit, "Encaminhar". It has an entry, over whatever is open, and the layers under it stay as they are. */
const VIEW = "view";
type Item = PhoneLayer | typeof VIEW;
type Entry = { token: string; stack: readonly Item[] };
const isBase = (item: Item): item is PhoneLayer => item !== VIEW;
const viewsOf = (entry: Entry | null) =>
  entry?.stack.filter((item) => item === VIEW).length ?? 0;

const MARK = "vbPhoneLayer";
const isLayer = (value: unknown): value is Item =>
  value === VIEW ||
  value === "map" ||
  value === "actions" ||
  value === "compose" ||
  value === "dialog";
const fields = (state: unknown): Record<string, unknown> =>
  state && typeof state === "object" && !Array.isArray(state)
    ? { ...state }
    : {};
function marker(state: unknown): Entry | null {
  const value = fields(state)[MARK];
  if (!value || typeof value !== "object") return null;
  const { token, stack } = value as Record<string, unknown>;
  return typeof token === "string" &&
    Array.isArray(stack) &&
    stack.length > 0 &&
    stack.every(isLayer)
    ? { token, stack }
    : null;
}

/** How long a close waits for the browser's popstate before it goes on without it. */
const POP_MS = 1_500;

/**
 * The history of those layers: one entry each, at the page's own address, so the system's Back closes the map, its
 * actions and the composer before it leaves the page. An entry copies the fields of the one under it (the room's sheet,
 * the app's mark: navigation/back.ts), as a room sheet's does (room-layout/history.ts).
 *
 * Whatever goes somewhere else while a layer is open waits for the layer's own entry to go (`defer`), so no entry of a
 * closed layer stays between two pages.
 *
 * The views (`VIEW`) open and close by themselves, so their entries follow them (`fit`): one entry for each open view. A
 * view that opens as another one closes takes its entry.
 */
export function createPhoneLayers(options: {
  browser: RoomLayoutBrowser;
  current(): boolean;
  /** The bar is on: a reload with a layer open opens it again. */
  enabled(): boolean;
  /** A view that opens now gets an entry. */
  takesViews(): boolean;
  /** The room's sheet is closing: its Back goes first. */
  deferSheet(callback: () => void): boolean;
  changed(layer: PhoneLayer | null): void;
}) {
  const { browser } = options;
  let active = true,
    entry: Entry | null = null,
    url = "",
    /** The layer is drawn, and its entry waits for the closing sheet's Back. */
    unwritten = false,
    pending: { depth: number; then?: () => void; view?: boolean } | null = null,
    timer: unknown = null,
    fitting = false;
  /** The open views, the one on top last. */
  const open: { close(): void }[] = [];
  const here = () => {
    const at = new URL(browser.href());
    return at.pathname + at.search + at.hash;
  };
  const layer = () => entry?.stack.filter(isBase).at(-1) ?? null;
  const tell = () => options.changed(layer());
  /** This page's address and entry are the open layer's. */
  const owned = () =>
    !!entry &&
    here() === url &&
    marker(browser.state())?.token === entry.token &&
    marker(browser.state())?.stack.length === entry.stack.length;
  const strip = () => {
    const state = fields(browser.state());
    if (!(MARK in state)) return;
    delete state[MARK];
    browser.history.replaceState(
      Object.keys(state).length ? state : null,
      "",
      here(),
    );
  };
  const push = () => {
    if (!entry) return;
    browser.history.pushState(
      {
        ...fields(browser.state()),
        [MARK]: { token: entry.token, stack: [...entry.stack] },
      },
      "",
      url,
    );
  };
  const settle = () => {
    if (timer !== null) browser.cancel(timer);
    timer = null;
    const then = pending?.then;
    pending = null;
    if (then)
      browser.enqueue(() => {
        if (active && options.current()) then();
      });
    fitSoon();
  };
  /** The entry has `next` now. The views whose entry went with it close. */
  const cut = (next: Entry | null) => {
    const before = viewsOf(entry);
    entry = next;
    tell();
    const left = viewsOf(next);
    if (left < before) while (open.length > left) open.pop()!.close();
  };
  const wait = () => {
    if (timer !== null) browser.cancel(timer);
    timer = browser.schedule(() => {
      timer = null;
      if (!active || !pending) return;
      strip();
      cut(null);
      settle();
    }, POP_MS);
  };
  const under = (depth: number): Entry | null =>
    entry && depth
      ? { token: entry.token, stack: entry.stack.slice(0, depth) }
      : null;
  /** Closes down to `depth` layers, then runs `then`. `view`: only views that closed by themselves. */
  function closeTo(depth: number, then?: () => void, view?: boolean) {
    if (!active) return;
    if (pending) {
      pending = {
        depth: Math.min(pending.depth, depth),
        then: then ?? pending.then,
      };
      if (entry && entry.stack.length > pending.depth)
        cut(under(pending.depth));
      return;
    }
    if (!entry || entry.stack.length <= depth) {
      then?.();
      return;
    }
    const mine = owned();
    cut(under(depth));
    if (!mine) {
      then?.();
      return;
    }
    pending = { depth, then, view };
    wait();
    browser.history.back();
  }
  /** How many entries are under the first layer that is not a view: all of them, when there is none. */
  const belowLayers = () => {
    const first = entry?.stack.findIndex(isBase) ?? 0;
    return first < 0 ? entry!.stack.length : first;
  };
  /** One entry for each open view. What is not on top waits for what is over it. */
  function fit(): void {
    if (!active || pending || unwritten || !options.current()) return;
    const have = viewsOf(entry);
    if (open.length > have) {
      if (!options.takesViews()) return;
      put(VIEW);
      fit();
      return;
    }
    if (!entry || !owned()) return;
    let depth = entry.stack.length;
    const keep = depth - (have - open.length);
    while (depth > keep && entry.stack[depth - 1] === VIEW) depth--;
    if (depth === entry.stack.length) return;
    closeTo(depth, undefined, true);
  }
  /** After the views that open and close together. */
  function fitSoon() {
    if (fitting) return;
    fitting = true;
    browser.enqueue(() => {
      fitting = false;
      fit();
    });
  }
  function openLayer(next: PhoneLayer): void {
    if (!active || !options.current()) return;
    fit();
    if (pending) {
      // A dialog that opens as another one closes waits for that one's entry to go, and any layer for a view's.
      if (next === "dialog" || pending.view)
        pending.then ??= () => openLayer(next);
      return;
    }
    if (layer() === next) return;
    // The actions open over the map, and a dialog over the composer; anything else takes the place of what is open.
    const on = OVER[next],
      top = layer();
    if (on ? top !== on && !(next === "dialog" && !top) : top) {
      if (!on) closeTo(belowLayers(), () => openLayer(next));
      return;
    }
    put(next);
  }
  /** A new entry on top. */
  function put(next: Item) {
    const before = entry;
    entry = {
      token: before?.token ?? `layer-${crypto.randomUUID()}`,
      stack: [...(before?.stack ?? []), next],
    };
    const mine = entry;
    // Drawn at once (the composer takes the focus in the same tap); its entry waits for a sheet that is closing.
    const write = () => {
      if (!active || entry !== mine) return;
      unwritten = false;
      url = here();
      push();
      fitSoon();
    };
    unwritten = true;
    if (!options.deferSheet(write)) write();
    tell();
  }

  const kept = marker(browser.state());
  if (kept) {
    if (options.enabled()) {
      entry = kept;
      url = here();
      // A reload keeps the entry of a view, not the view.
      fitSoon();
    } else strip();
  }
  return {
    layer,
    open: openLayer,
    /** A view has the top of the page, or is under a layer: it has an entry. */
    hasView: () => viewsOf(entry) > 0,
    /** A view is open until what this returns is called. Back calls its `close`. */
    openView(close: () => void) {
      const view = { close };
      open.push(view);
      fitSoon();
      return () => {
        const at = open.indexOf(view);
        if (at < 0) return;
        open.splice(at, 1);
        fitSoon();
      };
    },
    /** Every layer closes, then `then` runs. The views under the layers stay. */
    close: (then?: () => void) => closeTo(belowLayers(), then),
    /** One layer closes: the actions go back to the map, a dialog to the composer. */
    back: () => closeTo(Math.max(0, (entry?.stack.length ?? 0) - 1)),
    /** True: `callback` runs once the open layers are gone. */
    defer(callback: () => void) {
      if (!active || (!entry && !pending)) return false;
      if (!pending && !owned()) {
        cut(null);
        return false;
      }
      closeTo(0, callback);
      return true;
    },
    /**
     * A Back or Forward. "mine": a layer's, and nothing else moved. "closed": it left the layers, and what is under them
     * (a sheet) may have moved too. "none": not a layer's.
     */
    consumePop(): "mine" | "closed" | "none" {
      if (!active) return "none";
      // The closing sheet's own Back: the layer that waits for it stays.
      if (entry && unwritten) return "none";
      const incoming = marker(browser.state());
      const depth =
        incoming && here() === url
          ? incoming.stack.length
          : here() === url
            ? 0
            : -1;
      if (pending) {
        if (depth > pending.depth) {
          wait();
          browser.history.back();
          return "mine";
        }
        settle();
        return depth >= 0 ? "mine" : "none";
      }
      if (!entry) {
        if (!incoming) return "none";
        // Forward, to the entry of something that closed: nothing opens, and the page goes back under it.
        url = here();
        pending = { depth: 0, view: true };
        wait();
        browser.history.back();
        return "mine";
      }
      if (depth > 0 && incoming?.token === entry.token) {
        cut(incoming);
        fitSoon();
        return "mine";
      }
      cut(null);
      return depth < 0 ? "none" : "closed";
    },
    /** The page changes without `defer`: the layer's entry stays as a plain one of the page. */
    beforeNavigation() {
      if (!active) return;
      const open = !!entry;
      if (open && owned()) strip();
      entry = null;
      if (timer !== null) browser.cancel(timer);
      timer = null;
      pending = null;
      if (open) tell();
    },
    dispose() {
      active = false;
      if (timer !== null) browser.cancel(timer);
      timer = null;
      entry = pending = null;
    },
  };
}
