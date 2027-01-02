/** With the phone's bottom bar (flag `phone_bar`), Back closes what a view opened over the room (a message's sheet, a
 *  question, the emoji, the + menu, a message that you edit, "Encaminhar") before it leaves: web/features/phone-bar
 *  layers.ts `openView`. */
import { describe, expect, test } from "bun:test";
import { deferPast } from "../web/features/phone-bar/deferPast";
import { createRoomLayout } from "../web/features/room-layout/controller";
import type {
  RoomLayoutBrowser,
  RoomLayoutController,
} from "../web/features/room-layout/types";
import { keepEdit, takeEdit } from "../web/features/chat/editing";
import { startDrawerMotion } from "../web/lib/studio/drawer";

/** A browser's history of one tab: Back answers later, and what waits for the end of the task runs in `settle`. */
function tab() {
  const entries: unknown[] = [{ vbInApp: true }, { vbInApp: true }];
  let at = 1,
    onpop = () => {};
  const later: (() => void)[] = [],
    soon: (() => void)[] = [];
  const browser: RoomLayoutBrowser = {
    href: () => "http://x/b/room",
    state: () => entries[at],
    history: {
      pushState(state) {
        entries.splice(at + 1);
        entries.push(state);
        at++;
      },
      replaceState(state) {
        entries[at] = state;
      },
      back() {
        later.push(() => {
          if (at > 0) at--;
          onpop();
        });
      },
    },
    storage: null,
    schedule: () => 0,
    cancel() {},
    enqueue: (callback) => void soon.push(callback),
  };
  const settle = () => {
    for (;;) {
      const next = soon.shift() ?? later.shift();
      if (!next) return;
      next();
    }
  };
  return {
    browser,
    forward() {
      if (at < entries.length - 1) at++;
      onpop();
      settle();
    },
    /** Entries over the room's own. */
    over: () => at - 1,
    settle,
    back() {
      browser.history.back();
      settle();
    },
    listen: (callback: () => void) => (onpop = callback),
  };
}
function phone({ on = true, mobile = true } = {}) {
  const history = tab();
  let left = 0;
  const make = () => {
    const layout = createRoomLayout({
      scopeKey: "room",
      current: () => true,
      onDocumentClosed() {},
      phoneBar: () => on,
      browser: history.browser,
    });
    if (mobile) layout.startAsPhone();
    history.listen(() => {
      if (!layout.consumePop()) left++;
    });
    return layout;
  };
  const layout = make();
  const closed: string[] = [];
  /** A view that closes as a component does: its `close` ends it. */
  const view = (name: string, room = layout) => {
    const end = room.openView(() => {
      closed.push(name);
      end();
    });
    return end;
  };
  return { history, layout, make, view, closed, left: () => left };
}

describe("Back with a view open", () => {
  test("closes the view and stays in the conversation; the next one leaves", () => {
    const { history, view, closed, left } = phone();
    view("sheet");
    history.settle();
    expect(history.over()).toBe(1);
    history.back();
    expect(closed).toEqual(["sheet"]);
    expect(history.over()).toBe(0);
    expect(left()).toBe(0);
    history.back();
    expect(left()).toBe(1);
  });
  test("closes the one on top first", () => {
    const { history, view, closed, left } = phone();
    view("selection");
    history.settle();
    view("picker");
    history.settle();
    expect(history.over()).toBe(2);
    history.back();
    expect(closed).toEqual(["picker"]);
    history.back();
    expect(closed).toEqual(["picker", "selection"]);
    expect([history.over(), left()]).toEqual([0, 0]);
  });
  test("Forward after it opens nothing, and the next Back leaves", () => {
    const { history, view, closed, left } = phone();
    view("selection");
    history.settle();
    view("picker");
    history.settle();
    history.back();
    history.back();
    for (const _ of [1, 2]) {
      history.forward();
      expect(history.over()).toBe(0);
    }
    // What opens after that has its entry.
    view("sheet");
    history.settle();
    history.back();
    expect(closed).toEqual(["picker", "selection", "sheet"]);
    expect([history.over(), left()]).toEqual([0, 0]);
    history.back();
    expect(left()).toBe(1);
  });
  test("a view that closes by itself takes its entry with it", () => {
    const { history, view, closed, left } = phone();
    const end = view("menu");
    history.settle();
    end();
    history.settle();
    expect(closed).toEqual([]);
    expect([history.over(), left()]).toEqual([0, 0]);
  });
  test("the question that opens from the sheet takes the sheet's entry", () => {
    const { history, view, closed } = phone();
    const end = view("sheet");
    history.settle();
    end();
    view("question");
    history.settle();
    expect(history.over()).toBe(1);
    history.back();
    expect(closed).toEqual(["question"]);
    expect(history.over()).toBe(0);
  });
  test("a view that opens while the entry of another one goes gets its own", () => {
    const { history, view, closed } = phone();
    const end = view("menu");
    history.settle();
    end();
    // The browser is on its way back.
    history.browser.enqueue(() => view("emoji"));
    history.settle();
    expect(history.over()).toBe(1);
    history.back();
    expect(closed).toEqual(["emoji"]);
  });
  test("after a reload the entry goes, and nothing opens", () => {
    const { history, view, make } = phone();
    view("sheet");
    history.settle();
    const again = make();
    history.settle();
    expect(history.over()).toBe(0);
    expect(again.hasView()).toBe(false);
  });
  test("without the flag, or on a computer, the history does not change", () => {
    for (const where of [{ on: false }, { mobile: false }]) {
      const { history, layout, view, closed, left } = phone(where);
      view("sheet");
      history.settle();
      expect(history.over()).toBe(0);
      expect(layout.hasView()).toBe(false);
      history.back();
      expect(closed).toEqual([]);
      expect(left()).toBe(1);
    }
  });
});

describe("a view and the layers of the bar", () => {
  test("over the composer: Back closes the view, and the composer stays", () => {
    const { history, layout, view, closed } = phone();
    layout.openLayer("compose");
    view("menu");
    history.settle();
    // What is drawn asks for the layer, and it is still the composer.
    expect(layout.layer.peek()).toBe("compose");
    expect(history.over()).toBe(2);
    history.back();
    expect(closed).toEqual(["menu"]);
    expect(layout.layer.peek()).toBe("compose");
    history.back();
    expect(layout.layer.peek()).toBeNull();
    expect(history.over()).toBe(0);
  });
  test("under the map: Back closes the map, and the message that you edit stays", () => {
    const { history, layout, view, closed } = phone();
    view("editor");
    history.settle();
    layout.openLayer("map");
    layout.openLayer("actions");
    expect(layout.layer.peek()).toBe("actions");
    layout.closeLayer();
    history.settle();
    expect(layout.layer.peek()).toBeNull();
    expect(closed).toEqual([]);
    expect(history.over()).toBe(1);
    history.back();
    expect(closed).toEqual(["editor"]);
  });
  test("a view that ends under the map leaves no entry when the map closes", () => {
    const { history, layout, view, left } = phone();
    const end = view("editor");
    history.settle();
    layout.openLayer("map");
    end();
    history.settle();
    expect(layout.layer.peek()).toBe("map");
    history.back();
    expect(layout.layer.peek()).toBeNull();
    expect([history.over(), left()]).toEqual([0, 0]);
  });
  test("a dialog of the composer that opens from the + menu", () => {
    const { history, layout, view, closed, left } = phone();
    const end = view("menu");
    history.settle();
    end();
    layout.openLayer("dialog");
    history.settle();
    expect(layout.layer.peek()).toBe("dialog");
    expect(history.over()).toBe(1);
    history.back();
    expect(layout.layer.peek()).toBeNull();
    expect(closed).toEqual([]);
    expect([history.over(), left()]).toEqual([0, 0]);
  });
});

describe("what goes somewhere else", () => {
  const viewer = {
    closeUser() {},
    deferNavigation: () => false,
  };
  const asks = (layout: RoomLayoutController) => ({
    current: () => true,
    fileOpen: () => false,
    layer: () => layout.layer.peek(),
  });
  test("another page waits until the views and their entries are gone", () => {
    const { history, layout, view, closed } = phone();
    view("selection");
    view("picker");
    history.settle();
    let over = -1;
    const waits = deferPast(viewer, layout, asks(layout), () => {
      over = history.over();
    });
    expect(waits).toBe(true);
    history.settle();
    expect(over).toBe(0);
    expect(closed).toEqual(["picker", "selection"]);
  });
  for (const composer of ["docked", "open over a pane"] as const)
    test(`Responder in the sheet, the composer ${composer}: the answer goes in the tap, and only the sheet's entry goes`, () => {
      const { history, layout, view } = phone();
      if (composer !== "docked") layout.openLayer("compose");
      const layer = layout.layer.peek(),
        under = history.over();
      const end = view("sheet");
      history.settle();
      expect(history.over()).toBe(under + 1);
      const seen: string[] = [];
      const back = history.browser.history.back;
      history.browser.history.back = () => {
        seen.push("back");
        back();
      };
      const answer = () => {
        seen.push("answer");
        // The composer did not close for it.
        expect(layout.layer.peek()).toBe(layer);
      };
      // As the row does: the sheet closes, and the answer runs in the same tap (room-scope/controller.ts `reply`).
      end();
      if (
        !deferPast(
          viewer,
          layout,
          { ...asks(layout), keepComposer: true },
          answer,
        )
      )
        answer();
      expect(seen).toEqual(["answer"]);
      history.settle();
      expect(seen).toEqual(["answer", "back"]);
      expect(layout.layer.peek()).toBe(layer);
      expect(history.over()).toBe(under);
    });
});

/** The drawer's own engine, with a panel 400px tall and no frames between the start and the end of a slide. */
function drawer(onclose: () => void) {
  const win = Object.assign(new EventTarget(), {
    performance: { now: () => 0 },
    matchMedia: () =>
      Object.assign(new EventTarget(), { matches: true as boolean }),
    requestAnimationFrame: () => 0,
    cancelAnimationFrame() {},
  });
  const part = () =>
    Object.assign(new EventTarget(), {
      ownerDocument: { defaultView: win },
      getBoundingClientRect: () => ({ height: 400, width: 390 }),
      getAnimations: () => [],
      querySelectorAll: () => [],
    }) as unknown as HTMLElement;
  const surface = part();
  const engine = startDrawerMotion({
    side: () => "bottom",
    panel: part(),
    scrim: part(),
    surface,
    request: (open) => {
      if (!open) onclose();
    },
    presented() {},
  });
  engine.sync(true);
  const touch = (type: string, y: number, at: number) => {
    const event = new Event(type);
    for (const [key, value] of Object.entries({
      pointerId: 1,
      pointerType: "touch",
      isPrimary: true,
      button: 0,
      clientX: 100,
      clientY: y,
      timeStamp: at,
    }))
      Object.defineProperty(event, key, { value });
    return event;
  };
  return {
    sync: (open: boolean) => engine.sync(open),
    /** A finger goes `down` px in `ms`. */
    pull(down: number, ms: number) {
      // The engine asks if the touch began in an element that is scrolled: here it did not.
      const had = Reflect.get(globalThis, "Element");
      Reflect.set(globalThis, "Element", had ?? class {});
      surface.dispatchEvent(touch("pointerdown", 500, 0));
      if (had === undefined) Reflect.deleteProperty(globalThis, "Element");
      win.dispatchEvent(touch("pointermove", 500 + down, ms));
      win.dispatchEvent(touch("pointerup", 500 + down, ms));
    },
  };
}

describe("a message's sheet that a finger closes (#1956)", () => {
  const sheet = () => {
    const value = phone();
    let closes = 0;
    const end = value.view("sheet");
    const panel = drawer(() => {
      closes++;
      panel.sync(false);
      end();
    });
    value.history.settle();
    return { ...value, ...panel, closes: () => closes };
  };
  test("a flick takes its entry with it, and the next Back leaves the conversation once", () => {
    const { history, pull, closes, closed, left } = sheet();
    expect(history.over()).toBe(1);
    // Under a quarter of the panel: only its speed closes it.
    pull(60, 60);
    expect(closes()).toBe(1);
    history.settle();
    expect([history.over(), left()]).toEqual([0, 0]);
    history.back();
    expect(left()).toBe(1);
    expect(closed).toEqual([]);
  });
  test("a slow short pull keeps the sheet, and Back closes it", () => {
    const { history, pull, closes, closed, left } = sheet();
    pull(60, 600);
    history.settle();
    expect([closes(), history.over()]).toEqual([0, 1]);
    history.back();
    expect(closed).toEqual(["sheet"]);
    expect([history.over(), left()]).toEqual([0, 0]);
  });
});

describe("the words of a message that Back left while you edited it", () => {
  const edited = { room: "r", id: 7, me: "ana@example.test" };
  test("come back once", () => {
    keepEdit(edited, "Oi", "Oi, tudo bem?");
    expect(takeEdit({ ...edited, id: 8 }, "Oi")).toBeNull();
    expect(takeEdit({ ...edited, me: "bia@example.test" }, "Oi")).toBeNull();
    expect(takeEdit(edited, "Oi")).toBe("Oi, tudo bem?");
    expect(takeEdit(edited, "Oi")).toBeNull();
  });
  test("are old when the message changed, and nothing stays of a text that did not", () => {
    keepEdit(edited, "Oi", "Oi, tudo bem?");
    expect(takeEdit(edited, "Olá")).toBeNull();
    keepEdit(edited, "Oi", "Oi");
    keepEdit(edited, "Oi", "  ");
    expect(takeEdit(edited, "Oi")).toBeNull();
  });
});
