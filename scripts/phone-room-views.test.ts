// A phone's room changes its view (the foot bar) with one motion (web/features/room-layout/viewMotion.ts). A page that
// slides, and a gesture that the browser drew, change it at once.
import { describe, expect, test } from "bun:test";
import { createRoomLayout } from "../web/features/room-layout/controller";
import { LEAVING_MS } from "../web/features/room-layout/viewMotion";

function phone() {
  const entries: unknown[] = [null],
    timers: { run: () => void; ms: number }[] = [];
  const owner = createRoomLayout({
    scopeKey: "room",
    current: () => true,
    onDocumentClosed() {},
    browser: {
      href: () => "http://x/b/aaaaaaaaaaaa?t=t1",
      state: () => entries.at(-1),
      history: {
        pushState: (state: unknown) => void entries.push(state),
        replaceState: (state: unknown) =>
          void (entries[entries.length - 1] = state),
        back: () => void entries.pop(),
      },
      storage: null,
      schedule: (run, ms) => timers.push({ run, ms }),
      cancel() {},
      enqueue: (callback) => callback(),
    },
  });
  owner.startAsPhone();
  const view = () => {
    const { sheet, switched } = owner.read();
    return { sheet, switched };
  };
  return { owner, entries, timers, view };
}

describe("the views of a phone's room", () => {
  test("a tap on the foot bar is a switch, in and out", () => {
    const { owner, view } = phone();
    owner.openSheet("side");
    expect(view()).toEqual({ sheet: "side", switched: true });
    owner.closeSheet();
    expect(view()).toEqual({ sheet: null, switched: true });
  });
  test("Back is a switch, unless the browser already drew it", () => {
    for (const drawn of [false, true]) {
      const { owner, entries, view } = phone();
      owner.openSheet("side");
      entries.pop();
      expect(owner.consumePop(drawn)).toBe(true);
      expect(view()).toEqual({ sheet: null, switched: !drawn });
    }
  });
  test("a page change and a link to the list are not a switch", () => {
    const { owner, view } = phone();
    owner.showThreads();
    expect(view()).toEqual({ sheet: "side", switched: false });
    owner.openSheet("doc");
    owner.beforeNavigation();
    expect(view()).toEqual({ sheet: null, switched: false });
  });
  test("the main chat and its list, which are routes, are a switch", () => {
    const { owner, view } = phone();
    owner.switchView(() => {
      owner.beforeNavigation();
      owner.showThreads();
    });
    expect(view()).toEqual({ sheet: "side", switched: true });
  });
  test("a pane stays under the pane that takes its place, then goes", () => {
    const { owner, timers } = phone();
    owner.setPane("doc", { open: true });
    expect(owner.read().leavingPane).toBeNull();
    owner.setPane("files", { open: true });
    expect(owner.read()).toMatchObject({ pane: "files", leavingPane: "doc" });
    timers.find((one) => one.ms === LEAVING_MS)!.run();
    expect(owner.read().leavingPane).toBeNull();
  });
});
