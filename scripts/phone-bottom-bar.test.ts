// The phone's bottom bar (web/features/phone-bar): who has it, what its second line says, where its map goes, and the
// history of what it opens (the map, its actions, the composer).
import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import { createHash } from "node:crypto";
import { meFlags, phoneBarOn } from "../src/flags";
import { accountHint } from "../shared/accountHint";
import { createViewerHistory } from "../web/features/file-viewer/history";
import { barStyle } from "../web/features/phone-bar/barStyle";
import { createCell } from "../web/lib/cell.svelte";
import { deferPast } from "../web/features/phone-bar/deferPast";
import {
  forgetPhoneBar,
  rememberPhoneBar,
  rememberedPhoneBar,
} from "../web/features/phone-bar/flag";
import {
  barLine,
  draftText,
  failedFile,
  mapPlaces,
  placeLabel,
  topLine,
} from "../web/features/phone-bar/model";
import { fieldPlace } from "../web/features/phone-bar/layers";
import {
  createSheetBack,
  deferPastSheet,
  sheetPop,
} from "../web/features/phone-bar/sheetBack";
import { createRoomLayout } from "../web/features/room-layout/controller";
import type { RoomLayoutBrowser } from "../web/features/room-layout/types";
import { sidePanelItems } from "../web/features/room-shell/sidePanel";

const hash = (email: string) =>
  createHash("sha256").update(email).digest("hex");

describe("who has the bar", () => {
  const people = new Set([hash("ana@example.test")]);
  test("the people of the list, by the hash of their email", async () => {
    expect(await phoneBarOn({}, "ana@example.test", people)).toBe(true);
    expect(await phoneBarOn({}, " Ana@Example.test ", people)).toBe(true);
    expect(await phoneBarOn({}, "bia@example.test", people)).toBe(false);
    expect(await phoneBarOn({}, "", people)).toBe(false);
  });
  test("nobody else in the app's own list", async () => {
    expect(await phoneBarOn({}, "bia@example.test")).toBe(false);
    expect(await meFlags({}, "bia@example.test")).not.toHaveProperty(
      "phone_bar",
    );
  });
  test("local development's person", async () => {
    const env = { DEV_EMAIL: "Dev@example.test" };
    expect(await phoneBarOn(env, "dev@example.test")).toBe(true);
    expect(await meFlags(env, "dev@example.test")).toMatchObject({
      phone_bar: true,
    });
    expect(await phoneBarOn(env, "bia@example.test")).toBe(false);
  });
  test("the var: off, on, or its own list", async () => {
    const on = (value: string, email: string) =>
      phoneBarOn(
        { PHONE_BOTTOM_BAR: value, DEV_EMAIL: "ana@example.test" },
        email,
        people,
      );
    expect(await on("off", "ana@example.test")).toBe(false);
    expect(await on(" OFF ", "ana@example.test")).toBe(false);
    expect(await on("on", "bia@example.test")).toBe(true);
    expect(await on("bia@example.test", "bia@example.test")).toBe(true);
    expect(await on("bia@example.test", "ana@example.test")).toBe(false);
    expect(await on("yes", "ana@example.test")).toBe(false);
    expect(await on(" ", "ana@example.test")).toBe(true);
  });
  test("the browser keeps whose answer it was: nobody else starts with the bar", async () => {
    const kept = new Map<string, string>();
    const storage = {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
    };
    const ana = await accountHint("ana@example.test"),
      bia = await accountHint("bia@example.test");
    expect(rememberedPhoneBar(storage, ana)).toBe(false);
    await rememberPhoneBar(storage, "Ana@example.test");
    expect(rememberedPhoneBar(storage, ana)).toBe(true);
    expect(rememberedPhoneBar(storage, bia)).toBe(false);
    expect(rememberedPhoneBar(storage, null)).toBe(false);
    forgetPhoneBar(storage);
    expect(rememberedPhoneBar(storage, ana)).toBe(false);
    // A sign-out that comes before the hash is ready.
    await rememberPhoneBar(storage, "ana@example.test", () => false);
    expect(rememberedPhoneBar(storage, ana)).toBe(false);
    expect(rememberedPhoneBar(null, ana)).toBe(false);
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
    };
    expect(rememberedPhoneBar(blocked, ana)).toBe(false);
  });
});

const t = (text: string, vars: Record<string, string | number> = {}) =>
  text.replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key]));

describe("the second line", () => {
  test("waiting, then a draft, then where you are", () => {
    const normal = "3 online";
    expect(barLine({ waiting: true, draft: "oi", normal }, t)).toEqual({
      kind: "waiting",
      text: "Esperando você",
    });
    expect(barLine({ waiting: false, draft: "oi", normal }, t)).toEqual({
      kind: "draft",
      text: "Rascunho: oi",
    });
    expect(barLine({ waiting: false, draft: "", normal }, t).text).toBe(
      "Rascunho",
    );
    expect(barLine({ waiting: false, draft: null, normal }, t)).toEqual({
      kind: "normal",
      text: normal,
    });
  });
  test("a file of the draft that did not go says why, after what waits for you", () => {
    const failed = failedFile(
      [
        { name: "a.png", phase: "ready" },
        { name: "plan.pdf", phase: "error", error: "timeout" },
      ],
      t,
    );
    expect(failed).toBe("Arquivo não enviado. plan.pdf");
    expect(failedFile([{ name: "a.png", phase: "uploading" }], t)).toBeNull();
    const line = { failed, draft: "plan.pdf", normal: "3 online" };
    expect(barLine({ ...line, waiting: false }, t)).toEqual({
      kind: "failed",
      text: "Arquivo não enviado. plan.pdf",
    });
    expect(barLine({ ...line, waiting: true }, t).kind).toBe("waiting");
  });
  test("in a conversation: waiting, then done, then where you are; never the draft", () => {
    const line = { done: true, room: "Produto", normal: "Produto · 1 de 2" };
    expect(topLine({ ...line, waiting: true }, t).kind).toBe("waiting");
    expect(topLine({ ...line, waiting: false }, t)).toEqual({
      kind: "done",
      text: "Feito · Produto",
    });
    expect(topLine({ ...line, waiting: false, done: false }, t)).toEqual({
      kind: "normal",
      text: "Produto · 1 de 2",
    });
  });
  test("a draft is its text, a file, a passage or a recording", () => {
    const empty = { text: " \n", quotes: 0, attachments: [], voice: false };
    expect(draftText(empty)).toBeNull();
    expect(draftText({ ...empty, text: "oi\n tudo" })).toBe("oi tudo");
    expect(draftText({ ...empty, attachments: [{ name: "a.png" }] })).toBe(
      "a.png",
    );
    expect(draftText({ ...empty, voice: true })).toBe("");
    expect(draftText({ ...empty, quotes: 1 })).toBe("");
  });
});

test("the name that opens the drawer says where you are, its line, and what a tap does", () => {
  const t = (text: string) => text,
    label = (text: string, open = false) =>
      placeLabel("Doc", { kind: "normal", text }, open, t);
  expect(label("Sala")).toBe("Doc. Sala. Abrir ações");
  expect(label("", true)).toBe("Doc. Fechar ações");
});

describe("the field's place", () => {
  test("docked in a conversation, open over a pane with its layer, and nowhere when you cannot write", () => {
    expect(fieldPlace(true, true, null, null)).toBe("docked");
    expect(fieldPlace(true, true, null, "dialog")).toBe("docked");
    expect(fieldPlace(true, false, "doc", null)).toBeNull();
    expect(fieldPlace(true, false, "doc", "compose")).toBe("open");
    expect(fieldPlace(true, false, "doc", "dialog")).toBe("open");
    expect(fieldPlace(true, false, "side", "compose")).toBeNull();
    expect(fieldPlace(false, true, null, null)).toBeNull();
    expect(fieldPlace(false, false, "doc", "compose")).toBeNull();
  });
});

describe("the places in the drawer of each page", () => {
  const ids = (list: readonly { id: string }[]) => list.map((one) => one.id);
  const at = (
    more: Partial<Parameters<typeof mapPlaces>[0]> = {},
    conversation = false,
    solo = false,
  ) =>
    mapPlaces({
      panes: sidePanelItems({ conversation, solo, en: false, reminders: 2 }),
      threads: !conversation && !solo,
      chat: "Chat da sala",
      thread: "main",
      here: "chat",
      starts: !conversation && !solo,
      call: null,
      en: false,
      ...more,
    });
  test("the room's chat and its threads list: a new thread, the search, the Doc and the people", () => {
    for (const here of ["chat", "threads"] as const) {
      const { main, rest } = at({ here });
      expect(ids(main)).toEqual(["new", "search", "doc", "people"]);
      expect(ids(rest)).toEqual(["files", "apps", "decisions", "reminders"]);
      expect(rest.find((one) => one.id === "reminders")?.count).toBe("2");
    }
    // Who cannot write here starts no thread.
    expect(ids(at({ starts: false }).main)).toEqual([
      "search",
      "doc",
      "people",
    ]);
  });
  test("a thread: what it has, then the room's other places", () => {
    const { main, rest } = at({ thread: "abc" });
    expect(ids(main)).toEqual(["doc", "files", "apps", "search"]);
    expect(ids(rest)).toEqual(["people", "decisions", "reminders"]);
  });
  test("a pane: the bar has no tabs, so the lists are here, and it is where you are", () => {
    const { main, rest } = at({ thread: "abc", here: "doc" });
    expect(ids(main)).toEqual(["threads", "chat", "doc", "people"]);
    expect(ids(rest)).toEqual([
      "files",
      "apps",
      "decisions",
      "reminders",
      "search",
    ]);
    expect(ids(main.filter((one) => one.current))).toEqual(["doc"]);
  });
  test("a DM or a group: the call is large, and there is no list, Doc, Equipe or decisions", () => {
    const { main, rest } = at({ call: "Ligar para Bia" }, true);
    expect(ids(main)).toEqual(["search", "call", "files", "apps"]);
    expect(main[1]!.label).toBe("Ligar para Bia");
    expect(ids(rest)).toEqual(["reminders"]);
    // No call here: another place has the room, so the four are full.
    const quiet = at({ call: null }, true);
    expect(ids(quiet.main)).toEqual(["search", "reminders", "files", "apps"]);
    expect(quiet.rest).toEqual([]);
  });
  test("a thread with no threads list has the way back to its conversation", () => {
    const { main, rest } = mapPlaces({
      panes: [],
      threads: false,
      chat: "Conversa",
      thread: "t1",
      here: "chat",
      starts: false,
      call: null,
      en: false,
    });
    expect(ids([...main, ...rest])).toContain("chat");
  });
  test("every place of a room is in the drawer of each of its pages, or in the bar under it", () => {
    const all = new Set([
      ...sidePanelItems({
        conversation: false,
        solo: false,
        en: false,
        reminders: 2,
      }).map(({ pane }) => pane as string),
      "decisions",
      "search",
    ]);
    for (const more of [
      {},
      { here: "threads" },
      { thread: "abc" },
      { here: "files" },
      { here: "people", thread: "abc" },
    ] as const) {
      const { main, rest } = at(more),
        shown = ids([...main, ...rest]);
      expect(shown).toHaveLength(new Set(shown).size);
      expect([...all].filter((id) => !shown.includes(id))).toEqual([]);
    }
  });
});

/** A browser's history of one tab: Back answers later, as a real one. */
function tab(href: string) {
  const entries: { state: unknown; url: string }[] = [
    { state: { vbInApp: true, vbAt: 3 }, url: href },
  ];
  let at = 0,
    onpop = () => {};
  const waiting: (() => void)[] = [];
  const timers: (() => void)[] = [];
  const full = (url: string) => new URL(url, "http://x").href;
  const browser: RoomLayoutBrowser = {
    href: () => full(entries[at]!.url),
    state: () => entries[at]!.state,
    history: {
      pushState(state, _title, url) {
        entries.splice(at + 1);
        entries.push({ state, url: String(url) });
        at++;
      },
      replaceState(state, _title, url) {
        entries[at] = { state, url: String(url) };
      },
      back() {
        waiting.push(() => {
          if (at > 0) at--;
          onpop();
        });
      },
    },
    storage: null,
    schedule: (callback) => timers.push(callback),
    cancel(handle) {
      timers[Number(handle) - 1] = () => {};
    },
    enqueue: (callback) => callback(),
  };
  return {
    browser,
    entries,
    at: () => at,
    /** The system's Back. */
    back() {
      browser.history.back();
      this.settle();
    },
    forward() {
      at++;
      onpop();
    },
    settle() {
      while (waiting.length) waiting.shift()!();
    },
    listen: (callback: () => void) => (onpop = callback),
    timeout: () => timers.forEach((run) => run()),
  };
}
function phone(href = "/b/room", on = true) {
  const history = tab(href);
  const left: string[] = [];
  const make = () => {
    const layout = createRoomLayout({
      scopeKey: "room",
      current: () => true,
      onDocumentClosed() {},
      phoneBar: () => on,
      browser: history.browser,
    });
    layout.startAsPhone();
    history.listen(() => {
      if (!layout.consumePop()) left.push(history.browser.href());
    });
    return layout;
  };
  return { history, layout: make(), make, left };
}

describe("the history of what the bar opens", () => {
  test("Back closes the composer, then leaves the page", () => {
    const { history, layout, left } = phone();
    layout.openLayer("compose");
    expect(layout.layer.peek()).toBe("compose");
    expect(history.at()).toBe(1);
    // The app's mark stays: the bar's Back still knows the page before.
    expect(history.browser.state()).toMatchObject({ vbInApp: true, vbAt: 3 });
    history.back();
    expect(layout.layer.peek()).toBeNull();
    expect(left).toEqual([]);
    expect(history.at()).toBe(0);
  });
  test("Back closes the pins, then the map", () => {
    const { history, layout, left } = phone();
    layout.openLayer("map");
    layout.openLayer("pins");
    expect(history.at()).toBe(2);
    history.back();
    expect(layout.layer.peek()).toBe("map");
    history.back();
    expect(layout.layer.peek()).toBeNull();
    expect(left).toEqual([]);
  });
  test("the pins only open over the map", () => {
    const { layout } = phone();
    layout.openLayer("pins");
    expect(layout.layer.peek()).toBeNull();
  });
  test("closing takes every entry back before it goes on", () => {
    const { history, layout } = phone();
    layout.openLayer("map");
    layout.openLayer("pins");
    let went = 0;
    layout.closeLayer(() => went++);
    expect(layout.layer.peek()).toBeNull();
    expect(went).toBe(0);
    history.settle();
    expect(went).toBe(1);
    expect(history.at()).toBe(0);
  });
  test("a close with no answer from the browser still goes on, once", () => {
    const { history, layout } = phone();
    layout.openLayer("map");
    let went = 0;
    layout.closeLayer(() => went++);
    history.timeout();
    expect(went).toBe(1);
    history.settle();
    expect(went).toBe(1);
  });
  test("a second close does not lose what waits for the first", () => {
    const { history, layout } = phone();
    layout.openLayer("map");
    let went = 0;
    layout.closeLayer(() => went++);
    layout.closeLayer();
    history.settle();
    expect(went).toBe(1);
  });
  test("a navigation waits for the open layer, and leaves no entry of it behind", () => {
    const { history, layout } = phone();
    layout.openLayer("compose");
    let went = 0;
    expect(layout.deferNavigation(() => went++)).toBe(true);
    expect(went).toBe(0);
    history.settle();
    expect(went).toBe(1);
    expect(history.at()).toBe(0);
    expect(layout.deferNavigation(() => went++)).toBe(false);
  });
  test("a pane from the map: Back closes the pane, not to the map", () => {
    const { history, layout, left } = phone();
    layout.openLayer("map");
    layout.closeLayer(() => layout.setPane("doc", { open: true }));
    history.settle();
    expect(layout.read().sheet).toBe("doc");
    expect(history.at()).toBe(1);
    history.back();
    expect(layout.read().sheet).toBeNull();
    expect(layout.layer.peek()).toBeNull();
    expect(left).toEqual([]);
  });
  test("the composer over a pane: Back closes it and keeps the pane", () => {
    const { history, layout } = phone();
    layout.setPane("doc", { open: true });
    layout.openLayer("compose");
    history.back();
    expect(layout.layer.peek()).toBeNull();
    expect(layout.read().sheet).toBe("doc");
    history.back();
    expect(layout.read().sheet).toBeNull();
  });
  test("a composer that a closing pane opens keeps its own entry", () => {
    const { history, layout } = phone();
    layout.setPane("apps", { open: true });
    layout.closeSheet();
    layout.openLayer("compose");
    expect(layout.layer.peek()).toBe("compose");
    history.settle();
    expect(layout.layer.peek()).toBe("compose");
    expect(history.at()).toBe(1);
    history.back();
    expect(layout.layer.peek()).toBeNull();
    expect(history.at()).toBe(0);
  });
  test("a pane that changes by itself does not close the composer", () => {
    const { layout } = phone();
    layout.openLayer("compose");
    layout.setPane("files");
    expect(layout.layer.peek()).toBe("compose");
  });
  test("Forward does not open a closed layer again", () => {
    const { history, layout } = phone();
    layout.openLayer("map");
    history.back();
    history.forward();
    history.settle();
    expect(layout.layer.peek()).toBeNull();
    expect(history.at()).toBe(0);
    expect(history.browser.state()).not.toHaveProperty("vbPhoneLayer");
  });
  test("a reload keeps the layer; without the bar it goes", () => {
    const first = phone();
    first.layout.openLayer("compose");
    const again = first.make();
    expect(again.layer.peek()).toBe("compose");
    first.history.back();
    expect(again.layer.peek()).toBeNull();
    const off = createRoomLayout({
      scopeKey: "room",
      current: () => true,
      onDocumentClosed() {},
      browser: first.history.browser,
    });
    expect(off.layer.peek()).toBeNull();
  });
});

describe("a dialog of the composer", () => {
  test("in a conversation it is alone: Back closes it and stays on the page", () => {
    const { history, layout, left } = phone();
    layout.openLayer("dialog");
    expect(layout.layer.peek()).toBe("dialog");
    expect(history.at()).toBe(1);
    history.back();
    expect(layout.layer.peek()).toBeNull();
    expect(left).toEqual([]);
    // Over the map or its actions there is none.
    layout.openLayer("map");
    layout.openLayer("dialog");
    expect(layout.layer.peek()).toBe("map");
  });
  test("Back closes the dialog, then the composer", () => {
    const { history, layout, left } = phone();
    layout.openLayer("compose");
    layout.openLayer("dialog");
    expect(history.at()).toBe(2);
    history.back();
    expect(layout.layer.peek()).toBe("compose");
    history.back();
    expect(layout.layer.peek()).toBeNull();
    expect(left).toEqual([]);
  });
  test("one that opens as another closes waits for its entry to go", () => {
    const { history, layout } = phone();
    layout.openLayer("compose");
    layout.openLayer("dialog");
    layout.layerBack();
    layout.openLayer("dialog");
    history.settle();
    expect(layout.layer.peek()).toBe("dialog");
    expect(history.at()).toBe(2);
  });
});

describe("what goes somewhere else", () => {
  const withFile = () => {
    const value = phone("/b/aaaaaaaaaaaa"),
      { browser } = value.history;
    const open = createCell({ open: false });
    const viewer = createViewerHistory({
      href: browser.href,
      state: browser.state,
      history: browser.history,
      enqueue: (callback) => callback(),
      clock: { schedule: () => 0, cancel() {} },
      closed: () => open.set({ open: false }),
    });
    value.history.listen(() => {
      if (viewer.consumePop() === "none") value.layout.consumePop();
    });
    return {
      ...value,
      asks: {
        current: () => true,
        fileOpen: () => open.peek().open,
        layer: () => value.layout.layer.peek(),
      },
      viewer: {
        openFile() {
          viewer.open({ roomId: "aaaaaaaaaaaa", id: "0f" });
          open.set({ open: true });
        },
        closeUser() {
          open.set({ open: false });
          viewer.closeUser();
        },
        deferNavigation: viewer.deferNavigation,
      },
    };
  };
  test("from a file over the composer, no entry of either stays", () => {
    const { asks, history, layout, viewer } = withFile();
    layout.openLayer("compose");
    viewer.openFile();
    expect(history.at()).toBe(2);
    let went = 0;
    expect(deferPast(viewer, layout, asks, () => went++)).toBe(true);
    history.settle();
    expect(went).toBe(1);
    expect(layout.layer.peek()).toBeNull();
    expect(history.at()).toBe(0);
  });
  test("from a file over a message that you edit, no entry of either stays", () => {
    const { asks, history, layout, viewer } = withFile();
    const end = layout.openView(() => end());
    viewer.openFile();
    expect(history.at()).toBe(2);
    let went = 0;
    expect(deferPast(viewer, layout, asks, () => went++)).toBe(true);
    history.settle();
    expect(went).toBe(1);
    expect(layout.hasView()).toBe(false);
    expect(history.at()).toBe(0);
  });
  test("an answer keeps the open composer; anything else closes it first", () => {
    const { asks, history, layout, viewer } = withFile();
    layout.openLayer("compose");
    const reply = { ...asks, keepComposer: true };
    expect(deferPast(viewer, layout, reply, () => {})).toBe(false);
    expect(layout.layer.peek()).toBe("compose");
    expect(history.at()).toBe(1);
    expect(deferPast(viewer, layout, asks, () => {})).toBe(true);
    expect(layout.layer.peek()).toBeNull();
  });
});

describe("a reload with a pane over the threads list", () => {
  for (const on of [true, false])
    test(`the search closes to the list ${on ? "with" : "without"} the bar`, () => {
      const first = phone("/b/room?threads=1", on);
      first.layout.showThreads();
      first.layout.setPane("search", { open: true, toggle: true });
      const again = first.make();
      // The address opens its list again; the pane is over it.
      again.showThreads();
      expect(again.read()).toMatchObject({
        sheet: "doc",
        pane: "search",
        overThreads: true,
      });
      first.history.back();
      expect(again.read().sheet).toBe("side");
      expect(first.left).toEqual([]);
    });
});

describe("a pane over the threads list", () => {
  const open = (on: boolean) => {
    const value = phone("/b/room?threads=1", on);
    value.layout.showThreads();
    value.layout.setPane("doc", { open: true });
    return value;
  };
  test("with the bar, Back and the bar's Voltar come back to the list", () => {
    for (const close of ["back", "bar"] as const) {
      const { history, layout, left } = open(true);
      if (close === "back") history.back();
      else {
        layout.closeSheet();
        expect(layout.read().sheet).toBe("side");
        history.settle();
      }
      expect(layout.read().sheet).toBe("side");
      expect(left).toEqual([]);
      layout.beforeNavigation();
      expect(layout.read().sheet).toBeNull();
    }
  });
  test("without it, they close to the chat, as before", () => {
    const { history, layout } = open(false);
    history.back();
    expect(layout.read().sheet).toBeNull();
  });
});

describe("the room that the bar takes", () => {
  const frame = () => {
    const set: [string, string][] = [];
    const style = {
      setProperty: (name: string, value: string) =>
        void set.push([name, value]),
    };
    return { set, node: { style } as unknown as HTMLElement };
  };
  test("its height is on the room, and goes with the bar", () => {
    const { set, node } = frame();
    const bar = barStyle(node, 80);
    bar.update(148);
    bar.update(undefined);
    bar.update(undefined);
    expect(set).toEqual([
      ["--phone-bar", "80px"],
      ["--phone-bar", "148px"],
      ["--phone-bar", ""],
    ]);
  });
  test("a composer that closes leaves its height, for the way back to the bar", () => {
    const { set, node } = frame();
    const bar = barStyle(node, 80);
    bar.update(168);
    bar.update(80);
    expect(set).toEqual([
      ["--phone-bar", "80px"],
      ["--phone-bar", "168px"],
      ["--phone-bar-from", "168px"],
      ["--phone-bar", "80px"],
    ]);
  });
  test("the search has no bar, and the conversation behind keeps its room", () => {
    const { set, node } = frame();
    const bar = barStyle(node, 72);
    bar.update(0);
    bar.update(72);
    expect(set).toEqual([["--phone-bar", "72px"]]);
  });
  test("without the bar nothing is written", () => {
    const { set, node } = frame();
    barStyle(node, undefined).update(undefined);
    expect(set).toEqual([]);
  });
});

describe("the sheet of the home's bar", () => {
  /** A tab's history: Back comes later, as in a browser, and the app's one listener asks `sheetPop` first. */
  function tab(first: unknown = null) {
    const entries: { state: unknown; path: string }[] = [
      { state: "before", path: "/before" },
      { state: first, path: "/" },
    ];
    const pages: string[] = [];
    let at = 1,
      queued: number[] = [];
    const page = {
      location: {
        get pathname() {
          return entries[at]!.path;
        },
        search: "",
        hash: "",
      },
      history: {
        get state() {
          return entries[at]!.state;
        },
        pushState(state: unknown, _: string, path: string) {
          entries.splice(++at, Infinity, { state, path });
        },
        replaceState(state: unknown, _: string, path: string) {
          entries[at] = { state, path };
        },
        back: () => void queued.push(-1),
      },
    } as unknown as NonNullable<Parameters<typeof createSheetBack>[1]>;
    return {
      page,
      pages,
      at: () => at,
      depth: () => entries.length,
      go: (by: number) => void queued.push(by),
      /** The browser drops the steps that wait. */
      lose: () => void (queued = []),
      /** The browser makes the steps that wait. */
      settle() {
        while (queued.length) {
          at += queued.shift()!;
          if (!sheetPop()) pages.push(entries[at]!.path);
        }
      },
      /** The app's navigation (application/services.ts `navigate`). */
      navigate(path: string) {
        const push = () => page.history.pushState({}, "", path);
        if (!deferPastSheet(push)) push();
      },
    };
  }
  test("Back closes it, and the app sees no page change", () => {
    const { page, at, go, settle, pages } = tab();
    let open = true;
    const back = createSheetBack(() => back.sync((open = false)), page);
    back.sync(true);
    expect(at()).toBe(2);
    go(-1);
    settle();
    expect([open, at(), pages]).toEqual([false, 1, []]);
    // The next Back is the app's.
    go(-1);
    settle();
    expect([at(), pages]).toEqual([0, ["/before"]]);
    back.dispose();
    expect(sheetPop()).toBe(false);
  });
  test("closed by a dialog that it opens: its entry goes, and the app sees no page change", () => {
    const { page, at, settle, pages } = tab();
    const back = createSheetBack(() => {}, page);
    back.sync(true);
    back.sync(false);
    settle();
    expect([at(), pages]).toEqual([1, []]);
  });
  test("a page that it opens comes over the home, before or after the sheet closes", () => {
    for (const closesFirst of [false, true]) {
      const { page, at, depth, go, settle, navigate, pages } = tab();
      let open = true;
      const back = createSheetBack(() => back.sync((open = false)), page);
      back.sync(true);
      if (closesFirst) back.sync(false);
      navigate("/b/dm");
      if (!closesFirst) back.sync(false);
      settle();
      expect([at(), depth(), page.location.pathname]).toEqual([2, 3, "/b/dm"]);
      expect(pages).toEqual([]);
      go(-1);
      settle();
      expect([at(), pages]).toEqual([1, ["/"]]);
      go(1);
      settle();
      expect(pages).toEqual(["/", "/b/dm"]);
    }
  });
  test("Forward to the entry of a closed sheet goes back to the home", () => {
    const { page, at, go, settle, pages } = tab();
    const back = createSheetBack(() => {}, page);
    back.sync(true);
    back.sync(false);
    settle();
    go(1);
    settle();
    expect([at(), pages]).toEqual([1, []]);
  });
  test("a jump past the home is a page change", () => {
    const { page, go, settle, pages } = tab();
    const back = createSheetBack(() => back.sync(false), page);
    back.sync(true);
    go(-2);
    settle();
    expect(pages).toEqual(["/before"]);
  });
  describe("a Back that is late, or does not come", () => {
    beforeEach(() => void jest.useFakeTimers());
    afterEach(() => void jest.useRealTimers());
    test("late, with a page that waits: the page comes after it, and stays", () => {
      const { page, at, depth, settle, navigate, pages } = tab();
      const back = createSheetBack(() => back.sync(false), page);
      back.sync(true);
      navigate("/b/dm");
      jest.advanceTimersByTime(600);
      expect(page.location.pathname).toBe("/");
      settle();
      expect([at(), depth(), page.location.pathname]).toEqual([2, 3, "/b/dm"]);
      jest.advanceTimersByTime(10_000);
      expect([at(), page.location.pathname, pages]).toEqual([2, "/b/dm", []]);
    });
    test("late, with a dialog open and no page: the app never sees it", () => {
      const { page, at, settle, pages } = tab();
      const back = createSheetBack(() => {}, page);
      back.sync(true);
      back.sync(false);
      for (const wait of [600, 10_000]) {
        jest.advanceTimersByTime(wait);
        expect(page.history.state).toMatchObject({ vbPhoneSheet: true });
      }
      settle();
      expect([at(), pages]).toEqual([1, []]);
    });
    test("never: the page comes after the limit, the sheet closes, and the next pages do not wait", () => {
      const { page, at, lose, settle, navigate } = tab();
      let open = true;
      const back = createSheetBack(() => back.sync((open = false)), page);
      back.sync(true);
      navigate("/b/one");
      lose();
      jest.advanceTimersByTime(2900);
      expect([open, page.location.pathname]).toEqual([true, "/"]);
      jest.advanceTimersByTime(200);
      expect([open, at(), page.location.pathname]).toEqual([
        false,
        3,
        "/b/one",
      ]);
      navigate("/b/two");
      expect(page.location.pathname).toBe("/b/two");
      settle();
      // The entry that stayed is a plain one of the home.
      expect(sheetPop()).toBe(false);
    });
    test("the home goes while a page waits: the page still comes, once", () => {
      const { page, at, depth, settle, navigate } = tab();
      const back = createSheetBack(() => {}, page);
      back.sync(true);
      navigate("/b/dm");
      back.dispose();
      settle();
      expect([at(), depth(), page.location.pathname]).toEqual([2, 3, "/b/dm"]);
      expect(sheetPop()).toBe(false);
      navigate("/b/other");
      jest.advanceTimersByTime(10_000);
      expect(page.location.pathname).toBe("/b/other");
    });
  });
  test("a load on its entry goes to the page under it", () => {
    const { page, at, settle } = tab({ vbPhoneSheet: true });
    createSheetBack(() => {}, page);
    settle();
    expect(at()).toBe(0);
  });
});
