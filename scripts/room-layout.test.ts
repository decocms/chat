// Pure presentation/history ownership fixtures. No Worker, browser or CSS playback is represented.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  documentMaximum,
  documentWidth,
  documentProgress,
  storedDocumentWidth,
  preferredDocumentWidth,
  DOCUMENT_WIDTH_KEY,
  sheetEndpoint,
  sheetEasing,
  hasSheetSurface,
} from "../web/features/room-layout/model";
import { createRoomSheetHistory } from "../web/features/room-layout/history";
import {
  createRoomLayout,
  createRoomLayoutIntents,
} from "../web/features/room-layout/controller";
import type {
  RoomLayoutBrowser,
  RoomSheet,
} from "../web/features/room-layout/types";
import { auditPresentation, auditTailwind } from "./style-policy";
import { get } from "svelte/store";
import { docDecisionsOpen } from "../web/features/documents/decisionsInDoc";

function fixture() {
  const entries: { href: string; state: unknown }[] = [
    { href: "https://deco-chat.test/b/abcdef#emain", state: null },
  ];
  let index = 0,
    backs = 0,
    current = true,
    sheet: RoomSheet | null = null,
    warning = false,
    scheduled = 0;
  const timers = new Map<number, () => void>(),
    microtasks: (() => void)[] = [];
  const browser: RoomLayoutBrowser = {
    href: () => entries[index]!.href,
    state: () => entries[index]!.state,
    storage: null,
    history: {
      pushState(state, _title, url) {
        const href = new URL(String(url), entries[index]!.href).href;
        entries.splice(index + 1);
        entries.push({ state, href });
        index++;
      },
      replaceState(state, _title, url) {
        entries[index] = {
          state,
          href: new URL(String(url), entries[index]!.href).href,
        };
      },
      back() {
        backs++;
      },
    },
    schedule(callback) {
      const id = ++scheduled;
      timers.set(id, callback);
      return id;
    },
    cancel(handle) {
      if (typeof handle === "number") timers.delete(handle);
    },
    enqueue(callback) {
      microtasks.push(callback);
    },
  };
  const owner = createRoomSheetHistory({
    browser,
    current: () => current,
    changed: (value) => {
      sheet = value;
    },
    unconfirmed: (value) => {
      warning = value;
    },
  });
  return {
    owner,
    browser,
    entries,
    read: () => ({ index, backs, sheet, warning }),
    expire() {
      for (const [id, run] of [...timers]) {
        timers.delete(id);
        run();
      }
    },
    flush() {
      for (const run of microtasks.splice(0)) run();
    },
    back() {
      if (index > 0) index--;
      return owner.consumePop();
    },
    forward() {
      if (index + 1 < entries.length) index++;
      return owner.consumePop();
    },
    backForwardBeforeEvent() {
      if (index > 0) {
        index--;
        index++;
      }
      return owner.consumePop();
    },
    foreign() {
      entries[index] = {
        href: "https://deco-chat.test/b/ffffff",
        state: { another: true },
      };
    },
    deny() {
      current = false;
    },
  };
}

test("width reserves the real container/rail instead of the browser's unallocated width", () => {
  expect(documentMaximum(1440, false)).toBe(848);
  expect(documentMaximum(1440, true)).toBe(1052);
  expect(documentMaximum(1360, false)).toBe(768);
  expect(documentWidth(900, 1360, false)).toBe(768);
  expect(documentWidth(473, 901, false)).toBe(309);
  expect(documentWidth(473, 1440, false)).toBe(473);
  expect(storedDocumentWidth("473")).toBe(473);
  expect(storedDocumentWidth("0")).toBe(380);
  expect(storedDocumentWidth("bad")).toBe(380);
  expect(documentProgress(260, 1440, false)).toBe(0);
  expect(documentProgress(848, 1440, false)).toBe(1);
});
test("the room and its loading skeleton read one stored doc width", () => {
  const keys: string[] = [];
  const storage = (value: string | null) => ({
    getItem(key: string) {
      keys.push(key);
      return value;
    },
  });
  expect(preferredDocumentWidth(storage("520"))).toBe(520);
  expect(preferredDocumentWidth(storage(null))).toBe(380);
  expect(preferredDocumentWidth(null)).toBe(380);
  expect(
    preferredDocumentWidth({
      getItem() {
        throw Error("blocked");
      },
    }),
  ).toBe(380);
  expect(keys).toEqual([DOCUMENT_WIDTH_KEY, DOCUMENT_WIDTH_KEY]);
  expect(DOCUMENT_WIDTH_KEY).toBe("vb.docW");
});
test("measured fast-close threshold and release curve preserve actual endpoints", () => {
  expect(sheetEndpoint(1, 819, 679.8, 348)).toBe(0);
  expect(sheetEndpoint(0, 460, 529.6, 348)).toBe(0);
  expect(sheetEndpoint(0, 460, 600, 348)).toBe(1);
  expect(sheetEndpoint(1, 819, 814, 348)).toBe(1);
  expect(sheetEasing(0)).toBe(0);
  expect(sheetEasing(1)).toBe(1);
  let previous = 0;
  for (const x of [0.01, 0.05, 0.1, 0.2, 0.4, 0.6, 0.8, 0.99]) {
    const next = sheetEasing(x);
    expect(next).toBeGreaterThan(previous);
    expect(next).toBeLessThanOrEqual(1);
    previous = next;
  }
});
test("a closed document has no document-sheet surface to seek; the side sheet always has one", () => {
  expect(hasSheetSurface("doc", { documentVisible: true })).toBe(true);
  expect(hasSheetSurface("doc", { documentVisible: false })).toBe(false);
  expect(hasSheetSurface("side", { documentVisible: false })).toBe(true);
});
test("switching sheets uses one history entry; real Back and Forward close/restore it", () => {
  const f = fixture();
  f.owner.open("side");
  f.owner.open("doc");
  expect(f.entries).toHaveLength(2);
  expect(f.read().sheet).toBe("doc");
  expect(f.back()).toBe(true);
  expect(f.read().sheet).toBeNull();
  expect(f.forward()).toBe(true);
  expect(f.read().sheet).toBe("doc");
  f.owner.dispose();
});
test("close queues navigation until matching Back, and pending deadline is not completion", () => {
  const f = fixture();
  let navigation = 0;
  f.owner.open("doc");
  f.owner.close();
  expect(f.read().backs).toBe(1);
  expect(f.owner.deferNavigation(() => navigation++)).toBe(true);
  f.expire();
  f.flush();
  expect(f.read().warning).toBe(true);
  expect(navigation).toBe(0);
  expect(f.back()).toBe(true);
  expect(f.read().warning).toBe(false);
  expect(navigation).toBe(0);
  f.flush();
  expect(navigation).toBe(1);
  f.owner.dispose();
});
test("same-URL pop and Back→Forward before a delayed event do not confirm departure", () => {
  const f = fixture();
  let navigation = 0;
  f.owner.open("doc");
  f.owner.close();
  f.owner.deferNavigation(() => navigation++);
  expect(f.owner.consumePop()).toBe(true);
  f.flush();
  expect(navigation).toBe(0);
  expect(f.backForwardBeforeEvent()).toBe(true);
  f.expire();
  f.flush();
  expect(f.read().warning).toBe(true);
  expect(navigation).toBe(0);
  expect(f.back()).toBe(true);
  f.flush();
  expect(navigation).toBe(1);
  f.owner.dispose();
});
test("an explicit retry and late pop never replay an intent into a replaced owner", () => {
  const f = fixture();
  let navigation = 0;
  f.owner.open("side");
  f.owner.close();
  f.owner.deferNavigation(() => navigation++);
  f.expire();
  f.owner.retry();
  expect(f.read().backs).toBe(2);
  f.deny();
  expect(f.back()).toBe(false);
  f.flush();
  expect(navigation).toBe(0);
  f.owner.dispose();
});
test("a queued intent is obsolete after disposal and only the latest pending intent runs", () => {
  const first = fixture();
  let result = "none";
  first.owner.open("doc");
  first.owner.close();
  first.owner.deferNavigation(() => {
    result = "old";
  });
  first.owner.deferNavigation(() => {
    result = "latest";
  });
  first.back();
  first.flush();
  expect(result).toBe("latest");
  first.owner.dispose();
  const second = fixture();
  second.owner.open("doc");
  second.owner.close();
  second.owner.deferNavigation(() => {
    result = "disposed";
  });
  second.back();
  second.owner.dispose();
  second.flush();
  expect(result).toBe("latest");
});
test("taking a sheet entry asks the route owner to replace, never asynchronously backs", () => {
  const f = fixture();
  f.owner.open("doc");
  expect(f.owner.take()).toBe(true);
  expect(f.read().backs).toBe(0);
  expect(f.read().sheet).toBeNull();
  expect(f.browser.state()).toBeNull();
  f.browser.history.replaceState(null, "", "/b/abcdef#eabc123");
  expect(f.entries).toHaveLength(2);
  expect(f.owner.take()).toBe(false);
  f.owner.dispose();
});
test("foreign route/history state is not rewritten or consumed by old sheet cleanup", () => {
  const f = fixture();
  f.owner.open("doc");
  f.foreign();
  f.owner.beforeNavigation();
  expect(f.browser.state()).toEqual({ another: true });
  expect(f.owner.consumePop()).toBe(false);
  expect(f.read().backs).toBe(0);
  f.owner.dispose();
});
test("Viewer-held intent rechecks a later sheet Back before execution", () => {
  const f = fixture(),
    held: (() => void)[] = [];
  let executed = 0;
  const intents = createRoomLayoutIntents({
    current: () => true,
    deferSheet: f.owner.deferNavigation,
  });
  intents.setViewerGate({
    deferNavigation: (run) => {
      held.push(run);
      return true;
    },
  });
  f.owner.open("doc");
  intents.run(() => executed++);
  f.owner.close();
  held[0]!();
  f.flush();
  expect(executed).toBe(0);
  f.expire();
  expect(f.read().warning).toBe(true);
  expect(executed).toBe(0);
  expect(f.back()).toBe(true);
  f.flush();
  expect(executed).toBe(1);
  held[0]!();
  expect(executed).toBe(1);
  intents.dispose();
  f.owner.dispose();
});
test("latest Viewer intent and disposal fence late repeated callbacks", () => {
  const held: (() => void)[] = [];
  let result = "none";
  const intents = createRoomLayoutIntents({
    current: () => true,
    deferSheet: () => false,
  });
  intents.setViewerGate({
    deferNavigation: (run) => {
      held.push(run);
      return true;
    },
  });
  intents.run(() => {
    result = "old";
  });
  intents.run(() => {
    result = "latest";
  });
  held[0]!();
  expect(result).toBe("none");
  held[1]!();
  expect(result).toBe("latest");
  intents.run(() => {
    result = "disposed";
  });
  intents.dispose();
  held[2]!();
  expect(result).toBe("latest");
});
test("viewer-first deferral and exact gate cleanup cannot apply into a replaced scope", () => {
  const f = fixture();
  let current = true;
  const owner = createRoomLayout({
    scopeKey: "owned-account-room",
    current: () => current,
    browser: f.browser,
    onDocumentClosed() {},
  });
  const first: (() => void)[] = [],
    second: (() => void)[] = [];
  const stopOld = owner.setViewerGate({
    deferNavigation: (run) => {
      first.push(run);
      return true;
    },
  });
  owner.setViewerGate({
    deferNavigation: (run) => {
      second.push(run);
      return true;
    },
  });
  stopOld();
  const visible = owner.read().documentVisible;
  owner.toggleDocument();
  expect(first).toHaveLength(0);
  expect(second).toHaveLength(1);
  expect(owner.read().documentVisible).toBe(visible);
  current = false;
  second[0]!();
  expect(owner.read().documentVisible).toBe(visible);
  owner.dispose();
  expect(owner.read().active).toBe(false);
});
test("a DM or a group conversation never opens the room document column on its own; a late group closes it, not remembered (Thales, after #1098)", () => {
  const f = fixture();
  const hidden = createRoomLayout({
    scopeKey: "conversation",
    current: () => true,
    browser: f.browser,
    documentHidden: true,
    onDocumentClosed() {},
  });
  expect(hidden.read().documentVisible).toBe(false);
  hidden.revealDocument();
  expect(hidden.read().documentVisible).toBe(false);
  hidden.setPane("people");
  expect(hidden.read().documentVisible).toBe(false);
  hidden.dispose();
  // A group that /api/me listed after the layout started: the room's column was open, it closes.
  const late = createRoomLayout({
    scopeKey: "late-group",
    current: () => true,
    browser: f.browser,
    onDocumentClosed() {},
  });
  expect(late.read().documentVisible).toBe(true);
  late.concealDocument();
  expect(late.read().documentVisible).toBe(false);
  late.dispose();
  // Not remembered: the next room opens its column as before.
  const next = createRoomLayout({
    scopeKey: "next-room",
    current: () => true,
    browser: f.browser,
    onDocumentClosed() {},
  });
  expect(next.read().documentVisible).toBe(true);
  next.dispose();
});
test("production geometry stays in the sole stylesheet with no authored JS presentation", () => {
  for (const file of [
    "types.ts",
    "browser.ts",
    "controller.ts",
    "history.ts",
    "model.ts",
    "playback.ts",
    "geometry.ts",
    "RoomLayout.svelte",
    "RoomLayoutFrame.svelte",
  ]) {
    const path = `web/features/room-layout/${file}`,
      source = readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
    expect(auditPresentation(path, source)).toEqual([]);
    expect(source).not.toMatch(
      /\.animate\s*\(|setKeyframes\s*\(|new\s+(?:Animation|KeyframeEffect)|\.style\b|insertRule\s*\(/,
    );
  }
  expect(
    auditTailwind(
      "web/styles/tailwind.css",
      readFileSync(
        new URL("../web/styles/tailwind.css", import.meta.url),
        "utf8",
      ),
    ),
  ).toEqual([]);
});

test("reload adopts the inherited sheet entry once, rotates ownership and requires real Back before navigation", () => {
  const f = fixture();
  f.owner.open("doc");
  const inherited = f.browser.state();
  f.owner.dispose();
  let sheet: RoomSheet | null = null,
    navigation = 0;
  const readSheet = (): RoomSheet | null => sheet;
  const restored = createRoomSheetHistory({
    browser: f.browser,
    current: () => true,
    changed: (value) => {
      sheet = value;
    },
    unconfirmed() {},
  });
  expect(readSheet()).toBe("doc");
  expect(f.entries).toHaveLength(2);
  expect(f.browser.state()).not.toEqual(inherited);
  restored.open("side");
  expect(f.entries).toHaveLength(2);
  expect(readSheet()).toBe("side");
  restored.close();
  restored.deferNavigation(() => {
    navigation++;
  });
  expect(restored.consumePop()).toBe(true);
  f.flush();
  expect(navigation).toBe(0);
  f.back();
  expect(restored.consumePop()).toBe(true);
  f.flush();
  expect(navigation).toBe(1);
  expect(readSheet()).toBeNull();
  expect(f.browser.state()).toBeNull();
  f.forward();
  expect(restored.consumePop()).toBe(true);
  expect(readSheet()).toBe("side");
  restored.dispose();
});

test("an older sheet owner cannot erase a reload adopter and unrelated state survives owned marker removal", () => {
  const f = fixture();
  f.owner.open("side");
  const initial = f.browser.state();
  if (!initial || typeof initial !== "object")
    throw Error("Missing sheet state");
  f.browser.history.replaceState(
    { ...initial, unrelated: { preserved: true } },
    "",
    f.browser.href(),
  );
  const adopted = createRoomSheetHistory({
    browser: f.browser,
    current: () => true,
    changed() {},
    unconfirmed() {},
  });
  const claimed = f.browser.state();
  f.owner.beforeNavigation();
  expect(f.browser.state()).toEqual(claimed);
  f.owner.dispose();
  expect(f.browser.state()).toEqual(claimed);
  expect(adopted.take()).toBe(true);
  expect(f.browser.state()).toEqual({ unrelated: { preserved: true } });
  expect(f.read().backs).toBe(0);
  expect(f.entries).toHaveLength(2);
  adopted.dispose();
});

test("reload adoption never overwrites a newer token or URL written during current-owner validation", () => {
  for (const replaceURL of [false, true]) {
    const f = fixture();
    f.owner.open("doc");
    const original = f.browser.state();
    f.owner.dispose();
    let checked = false,
      changes = 0;
    const newer = {
      vbRoomSheet: { token: "newer-owner", sheet: "side" },
      keep: true,
    };
    const adopter = createRoomSheetHistory({
      browser: f.browser,
      current: () => {
        if (!checked) {
          checked = true;
          f.browser.history.replaceState(
            replaceURL ? original : newer,
            "",
            replaceURL ? "/b/ffffff" : f.browser.href(),
          );
        }
        return true;
      },
      changed() {
        changes++;
      },
      unconfirmed() {},
    });
    expect(changes).toBe(0);
    expect(f.browser.state()).toEqual(replaceURL ? original : newer);
    const before = f.browser.state();
    adopter.beforeNavigation();
    adopter.dispose();
    expect(f.browser.state()).toEqual(before);
  }
});

test("initially inactive reload owner only claims its unchanged captured entry on an explicit later open", () => {
  const f = fixture();
  f.owner.open("doc");
  const original = f.browser.state();
  f.owner.dispose();
  let current = false;
  const changes: (RoomSheet | null)[] = [];
  const adopter = createRoomSheetHistory({
    browser: f.browser,
    current: () => current,
    changed: (sheet) => changes.push(sheet),
    unconfirmed() {},
  });
  expect(f.browser.state()).toEqual(original);
  expect(changes).toEqual([]);
  current = true;
  adopter.open("side");
  expect(f.entries).toHaveLength(2);
  expect(changes).toEqual(["side"]);
  expect(f.browser.state()).not.toEqual(original);
  adopter.dispose();
});

test("a phone room's panes are the desktop bar's, in its order; a DM has no doc or Equipe; the agents are in Equipe; no search (Gimenes #4075, #4076)", async () => {
  const { phonePanes } = await import("../web/features/room-shell/panelViews");
  expect([...phonePanes(false)]).toEqual([
    "doc",
    "files",
    "apps",
    "reminders",
    "people",
  ]);
  expect([...phonePanes(true)]).toEqual(["files", "apps", "reminders"]);
});
test("Decisões is inside the Doc pane: asking for the decisions pane opens the Doc with the log shown; a new room starts on its doc (chat-desktop #156)", () => {
  const f = fixture();
  const owner = createRoomLayout({
    scopeKey: "decisions",
    current: () => true,
    browser: f.browser,
    onDocumentClosed() {},
  });
  docDecisionsOpen.set(false);
  owner.setPane("files");
  owner.setPane("decisions");
  expect(owner.read().pane).toBe("doc");
  expect(owner.read().documentVisible).toBe(true);
  expect(get(docDecisionsOpen)).toBe(true);
  owner.dispose();
  const next = createRoomLayout({
    scopeKey: "next-room",
    current: () => true,
    browser: f.browser,
    onDocumentClosed() {},
  });
  expect(get(docDecisionsOpen)).toBe(false);
  next.dispose();
});
