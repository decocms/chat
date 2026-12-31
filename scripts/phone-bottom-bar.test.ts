// The phone's bottom bar (web/features/phone-bar): who has it, what its second line says, where its map goes, and the
// history of what it opens (the map, its actions, the composer).
import { describe, expect, test } from "bun:test";
import { get } from "svelte/store";
import { createHash } from "node:crypto";
import { meFlags, phoneBarOn } from "../src/flags";
import {
  rememberPhoneBar,
  rememberedPhoneBar,
} from "../web/features/phone-bar/flag";
import { barLine, draftText, mapPlaces } from "../web/features/phone-bar/model";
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
  test("the browser keeps the last answer; nothing kept, or no storage, is off", () => {
    const kept = new Map<string, string>();
    const storage = {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
    };
    expect(rememberedPhoneBar(storage)).toBe(false);
    rememberPhoneBar(storage, true);
    expect(rememberedPhoneBar(storage)).toBe(true);
    rememberPhoneBar(storage, false);
    expect(rememberedPhoneBar(storage)).toBe(false);
    expect(rememberedPhoneBar(null)).toBe(false);
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
    };
    expect(rememberedPhoneBar(blocked)).toBe(false);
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

describe("the map's places", () => {
  const panes = (conversation = false, solo = false) =>
    sidePanelItems({ conversation, solo, en: false, reminders: 2 });
  const ids = (list: readonly { id: string }[]) => list.map((one) => one.id);
  test("a room: the four main ones, then the rest", () => {
    const { main, rest } = mapPlaces({
      panes: panes(),
      threads: true,
      chat: "Chat da sala",
      thread: "main",
      here: "chat",
      en: false,
    });
    expect(ids(main)).toEqual(["threads", "chat", "doc", "people"]);
    expect(ids(rest)).toEqual(["files", "apps", "decisions", "reminders"]);
    expect(main.filter((one) => one.current).map((one) => one.id)).toEqual([
      "chat",
    ]);
    expect(rest.find((one) => one.id === "reminders")?.count).toBe("2");
  });
  test("in a thread the room's chat is not where you are; its Doc is", () => {
    const at = (here: "chat" | "doc") =>
      mapPlaces({
        panes: panes(),
        threads: true,
        chat: "Chat da sala",
        thread: "abc",
        here,
        en: false,
      })
        .main.filter((one) => one.current)
        .map((one) => one.id);
    expect(at("chat")).toEqual([]);
    expect(at("doc")).toEqual(["doc"]);
  });
  test("a DM or a group has no threads, Doc, Equipe or decisions", () => {
    const { main, rest } = mapPlaces({
      panes: panes(true),
      threads: false,
      chat: "Conversa",
      thread: "main",
      here: "chat",
      en: false,
    });
    expect(ids(main)).toEqual(["chat"]);
    expect(ids(rest)).toEqual(["files", "apps", "reminders"]);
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
    expect(get(layout.layer)).toBe("compose");
    expect(history.at()).toBe(1);
    // The app's mark stays: the bar's Back still knows the page before.
    expect(history.browser.state()).toMatchObject({ vbInApp: true, vbAt: 3 });
    history.back();
    expect(get(layout.layer)).toBeNull();
    expect(left).toEqual([]);
    expect(history.at()).toBe(0);
  });
  test("Back closes the actions, then the map", () => {
    const { history, layout, left } = phone();
    layout.openLayer("map");
    layout.openLayer("actions");
    expect(history.at()).toBe(2);
    history.back();
    expect(get(layout.layer)).toBe("map");
    history.back();
    expect(get(layout.layer)).toBeNull();
    expect(left).toEqual([]);
  });
  test("the actions only open over the map", () => {
    const { layout } = phone();
    layout.openLayer("actions");
    expect(get(layout.layer)).toBeNull();
  });
  test("closing takes every entry back before it goes on", () => {
    const { history, layout } = phone();
    layout.openLayer("map");
    layout.openLayer("actions");
    let went = 0;
    layout.closeLayer(() => went++);
    expect(get(layout.layer)).toBeNull();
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
    expect(get(layout.layer)).toBeNull();
    expect(left).toEqual([]);
  });
  test("the composer over a pane: Back closes it and keeps the pane", () => {
    const { history, layout } = phone();
    layout.setPane("doc", { open: true });
    layout.openLayer("compose");
    history.back();
    expect(get(layout.layer)).toBeNull();
    expect(layout.read().sheet).toBe("doc");
    history.back();
    expect(layout.read().sheet).toBeNull();
  });
  test("a composer that a closing pane opens keeps its own entry", () => {
    const { history, layout } = phone();
    layout.setPane("apps", { open: true });
    layout.closeSheet();
    layout.openLayer("compose");
    expect(get(layout.layer)).toBe("compose");
    history.settle();
    expect(get(layout.layer)).toBe("compose");
    expect(history.at()).toBe(1);
    history.back();
    expect(get(layout.layer)).toBeNull();
    expect(history.at()).toBe(0);
  });
  test("a pane that changes by itself does not close the composer", () => {
    const { layout } = phone();
    layout.openLayer("compose");
    layout.setPane("files");
    expect(get(layout.layer)).toBe("compose");
  });
  test("Forward does not open a closed layer again", () => {
    const { history, layout } = phone();
    layout.openLayer("map");
    history.back();
    history.forward();
    expect(get(layout.layer)).toBeNull();
    expect(history.browser.state()).not.toHaveProperty("vbPhoneLayer");
  });
  test("a reload keeps the layer; without the bar it goes", () => {
    const first = phone();
    first.layout.openLayer("compose");
    const again = first.make();
    expect(get(again.layer)).toBe("compose");
    first.history.back();
    expect(get(again.layer)).toBeNull();
    const off = createRoomLayout({
      scopeKey: "room",
      current: () => true,
      onDocumentClosed() {},
      browser: first.history.browser,
    });
    expect(get(off.layer)).toBeNull();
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
