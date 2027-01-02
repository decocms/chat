// The room's page (web/features/room-shell/scene): its right panel's tabs, and when the phone's pencil can write.
//   bun test scripts/room-scene.test.ts
import { beforeEach, expect, test } from "bun:test";
import type { DocumentPane } from "../web/features/documents/types";
import { panelTabs } from "../web/features/room-shell/panelTabs.svelte";
import type { RoomKind } from "../web/features/room-shell/scene/kind.svelte";
import type { OpenedRoom } from "../web/features/room-shell/scene/openRoom";
import { RoomPanel } from "../web/features/room-shell/scene/panel.svelte";
import type { SceneRead } from "../web/features/room-shell/scene/types";
import { attachScene } from "../web/features/room-shell/scene/scene.svelte";
import { RoomWriting } from "../web/features/room-shell/scene/writing.svelte";
import { createCell } from "../web/lib/cell.svelte";

// The browser build's, as the modules under test (scripts/svelte-modules.ts).
const { effect_root, flush } =
  (await import("svelte/internal/client")) as unknown as {
    effect_root(run: () => void): () => void;
    flush(): void;
  };
const ME = "ana@x.test";
const ROOM = {
  id: "aaaaaaaaaaaa",
  me: ME,
  members: [ME],
  epics: [{ id: "t1", tasks: [{ done: true }, {}] }],
  messages: [],
  book: { title: "Produto" },
};
type Layout = {
  pane: DocumentPane;
  documentVisible: boolean;
  mobile: boolean;
  sheet: "doc" | "side" | null;
  columnSliding: "close" | null;
};
/** A room's page with no screen: what its layout is asked for changes `layout`, as the layout's controller does. */
function page(start: Partial<Layout> = {}, kind: object = {}) {
  const layout = createCell<Layout>({
    pane: "doc",
    documentVisible: false,
    mobile: false,
    sheet: null,
    columnSliding: null,
    ...start,
  });
  const layer = createCell<string | null>(null);
  const change = (next: Partial<Layout>) =>
    layout.set({ ...layout.peek(), ...next });
  const closed: string[] = [];
  const view = {
    header: { room: ROOM, thread: "t1" },
    sidebar: { room: ROOM },
    toolbar: { counts: { reminders: 2 } },
    sideFile: { owner: { close: () => closed.push("file") } },
    composer: { room: ROOM, thread: "t1", hidden: false },
    chat: { room: ROOM, thread: "t1", actions: { forward: {} } },
    trigger: null,
  };
  const room = {
    current: () => true,
    services: { t: (text: string) => text },
    layout: {
      read: () => layout.peek(),
      toggleDocument: () =>
        change({ documentVisible: !layout.peek().documentVisible }),
      concealDocument: () => change({ documentVisible: false }),
      openLayer: (name: string) => layer.set(name),
      closeLayer: () => layer.set(null),
    },
    owner: {
      actions: {
        setPane: (pane: DocumentPane) =>
          change({ pane, documentVisible: true }),
      },
    },
  } as unknown as OpenedRoom;
  const read = {
    view,
    phoneBar: true,
    get layout() {
      return layout.current;
    },
    get layer() {
      return layer.current;
    },
  } as unknown as SceneRead;
  const place = {
    conversation: false,
    smart: false,
    channel: false,
    lang: "pt",
    threadBarSpace: false,
    ...kind,
  } as unknown as RoomKind;
  return { room, read, place, change, layer, closed };
}
const button = { closest: () => null } as unknown as HTMLElement;
const names = (tabs: readonly { pane: DocumentPane }[]) =>
  tabs.map((tab) => tab.pane);
/** Runs `check` with the panel of a page, its effects on. */
function withPanel(
  at: ReturnType<typeof page>,
  check: (panel: RoomPanel) => void,
) {
  let panel!: RoomPanel;
  const stop = effect_root(() => {
    panel = new RoomPanel(at.room, at.place, at.read);
  });
  flush();
  check(panel);
  stop();
}
beforeEach(() => {
  panelTabs.opened = [];
  panelTabs.launcher = false;
});

test("the card opens a pane with Equipe beside it, and the last tab's × closes the panel", () => {
  const at = page();
  withPanel(at, (panel) => {
    expect(panel.items.map(({ pane, count }) => [pane, count])).toEqual([
      ["doc", "1/2"],
      ["files", ""],
      ["apps", ""],
      ["reminders", "2"],
      ["people", ""],
    ]);
    panel.pickFromCard("files");
    flush();
    expect(names(panel.tabs)).toEqual(["files", "people"]);
    expect(panel.bar.current).toBe("files");
    // The tab beside it takes the place of the one that closed.
    panel.bar.onclose("files", button, "pointer");
    flush();
    expect(names(panel.tabs)).toEqual(["people"]);
    expect(at.read.layout.pane).toBe("people");
    panel.bar.onclose("people", button, "pointer");
    flush();
    expect(panel.shown).toBe(false);
  });
});

test("the panel's list opens with no tab, and a pick from it ends the list", () => {
  withPanel(page(), (panel) => {
    panel.openList();
    flush();
    expect([panel.launcher, panel.bar.current]).toEqual([true, null]);
    panel.pickFromLauncher("apps");
    flush();
    expect(panel.launcher).toBe(false);
    expect(names(panel.tabs)).toEqual(["apps", "people"]);
  });
});

test("the list stays drawn while its column closes, and its next opening starts from the pane", () => {
  const at = page();
  withPanel(at, (panel) => {
    panel.openList();
    flush();
    at.change({ documentVisible: false, columnSliding: "close" });
    flush();
    expect([panel.launcher, panelTabs.launcher]).toEqual([true, false]);
    at.change({ columnSliding: null });
    expect(panel.launcher).toBe(false);
  });
});

test("the side file's tab closes the file, and a search leaves no tab", () => {
  const at = page();
  Object.assign(at.read.view!.toolbar, { sideFileName: "plano.pdf" });
  withPanel(at, (panel) => {
    panel.pick("doc");
    panel.pick("view");
    flush();
    expect(names(panel.tabs)).toEqual(["doc", "view"]);
    panel.bar.onclose("view", button, "pointer");
    flush();
    expect(at.closed).toEqual(["file"]);
    at.change({ pane: "search" });
    flush();
    expect(panelTabs.opened).toEqual(["doc"]);
  });
});

test("a conversation has no Doc and no Equipe, and its column closes", () => {
  const at = page({ documentVisible: true }, { conversation: true });
  withPanel(at, (panel) => {
    flush();
    expect(names(panel.items)).toEqual(["files", "apps", "reminders"]);
    expect(at.read.layout.documentVisible).toBe(false);
  });
});

/** The composer of a phone with the one bar. */
function withWriting(
  check: (
    writing: RoomWriting,
    at: ReturnType<typeof page>,
    now: { forward: typeof picked; archive: { on: boolean } },
  ) => void,
  kind: object = {},
  sheet: "doc" | null = null,
) {
  const at = page({ mobile: true, sheet }, kind);
  const forward = createCell<typeof picked>(null),
    archived = createCell(false);
  const now = {
    get forward() {
      return forward.current;
    },
    set forward(next) {
      forward.set(next);
    },
    archive: {
      get on() {
        return archived.current;
      },
      set on(next) {
        archived.set(next);
      },
    },
  };
  // The blur of a closed composer asks the page for its focus.
  const page_ = globalThis as unknown as { document?: unknown };
  const had = page_.document;
  page_.document ??= { activeElement: null };
  const area = globalThis as unknown as { HTMLTextAreaElement?: unknown };
  const hadArea = area.HTMLTextAreaElement;
  area.HTMLTextAreaElement ??= class {};
  let writing!: RoomWriting;
  const stop = effect_root(() => {
    writing = new RoomWriting(
      at.room,
      at.place,
      now.archive as never,
      at.read,
      {
        get selection() {
          return forward.current as never;
        },
      },
    );
  });
  try {
    flush();
    check(writing, at, now);
  } finally {
    stop();
    page_.document = had;
    area.HTMLTextAreaElement = hadArea;
  }
}
let picked: { room: string; thread: string; ids: number[] } | null = null;

test("over a pane, what takes the composer's place closes it", () => {
  withWriting(
    (writing, at, now) => {
      expect([writing.bar, writing.writes, writing.composing]).toEqual([
        true,
        true,
        false,
      ]);
      writing.rest!.wake();
      flush();
      expect([writing.composing, writing.rest!.on]).toEqual([true, false]);
      now.forward = { room: ROOM.id, thread: "t1", ids: [4, 5] };
      flush();
      expect([writing.forwarding, writing.picked]).toEqual([true, 2]);
      expect([writing.writes, at.layer.peek()]).toEqual([false, null]);
      // Messages picked in another thread take nothing here.
      now.forward = { room: ROOM.id, thread: "t2", ids: [4] };
      flush();
      expect([writing.forwarding, writing.writes]).toEqual([false, true]);
      now.archive.on = true;
      flush();
      expect(writing.writes).toBe(false);
    },
    {},
    "doc",
  );
});

test("in a conversation the field is always there, with no layer of its own", () => {
  withWriting((writing, at, now) => {
    const rest = () => [writing.field, writing.rest!.on, writing.rest!.docked];
    expect([writing.talk, ...rest()]).toEqual([true, "docked", false, true]);
    writing.rest!.wake();
    flush();
    expect([at.layer.peek(), writing.composing]).toEqual([null, false]);
    // The composer that was open over the pane that closed.
    at.layer.set("compose");
    flush();
    expect(at.layer.peek()).toBeNull();
    // A dialog of it stays, until the field goes.
    at.layer.set("dialog");
    flush();
    expect(at.layer.peek()).toBe("dialog");
    now.archive.on = true;
    flush();
    expect([at.layer.peek(), ...rest()]).toEqual([null, null, true, false]);
  });
});

test("the channel has no pencil, and the smart Inbox's waits for its field", () => {
  withWriting((writing) => expect(writing.writes).toBe(false), {
    channel: true,
  });
  withWriting(
    (writing, at) => {
      Object.assign(at.read.view!, { trigger: {} });
      // The bar is there on the Inbox's main chat too.
      expect(writing.bar).toBe(true);
      writing.smartWrites = true;
      flush();
      expect(writing.writes).toBe(true);
    },
    { smart: true },
  );
});

/** The two cells of a phone's page, with the field in one of them, and what a finger does there. */
function cells() {
  class FakeElement extends EventTarget {
    dataset = {};
    closest = () => null;
    querySelectorAll = () => [];
    contains(node: unknown) {
      return node === this || (this === composer && node === field);
    }
  }
  class Field extends FakeElement {
    blurred = 0;
    blur() {
      this.blurred++;
      doc.activeElement = null;
    }
  }
  let time = 0;
  const win = Object.assign(new EventTarget(), {
    performance: { now: () => time },
    innerWidth: 390,
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    Element: FakeElement,
    HTMLTextAreaElement: Field,
    setTimeout,
    clearTimeout,
  });
  const doc = Object.assign(new EventTarget(), {
    defaultView: win,
    documentElement: { hasAttribute: () => false },
    activeElement: null as unknown,
    querySelectorAll: () => [],
    getSelection: () => null,
  });
  const composer = Object.assign(new FakeElement(), { ownerDocument: doc }),
    chat = new FakeElement(),
    field = new Field();
  return {
    doc,
    field,
    Field,
    both: { composer, chat } as never,
    focus(node: unknown) {
      doc.activeElement = node;
      composer.dispatchEvent(new Event("focusin"));
    },
    tapChat() {
      time += 1_000;
      const down = Object.assign(new Event("pointerdown"), { isPrimary: true });
      Object.defineProperty(down, "target", { value: chat });
      doc.dispatchEvent(down);
      chat.dispatchEvent(new Event("click"));
    },
  };
}
/** `withWriting` on a page that has the cells. */
function withCells(
  check: (
    screen: ReturnType<typeof cells>,
    ...of: Parameters<Parameters<typeof withWriting>[0]>
  ) => void,
  sheet: "doc" | null,
) {
  const screen = cells(),
    page_ = globalThis as unknown as Record<string, unknown>,
    { document: had, HTMLTextAreaElement: hadArea } = page_;
  page_.document = screen.doc;
  page_.HTMLTextAreaElement = screen.Field;
  try {
    withWriting(
      (writing, at, now) => {
        // The layout is up before the page's effects: here the field goes and comes back, with the cells there.
        const way = { edge: () => () => {} } as never;
        attachScene({ writing, way }, screen.both);
        now.archive.on = true;
        flush();
        now.archive.on = false;
        flush();
        check(screen, writing, at, now);
      },
      {},
      sheet,
    );
  } finally {
    page_.document = had;
    page_.HTMLTextAreaElement = hadArea;
  }
}

test("a tap on the conversation leaves its field, which stays", () => {
  withCells((screen, writing) => {
    expect(writing.field).toBe("docked");
    screen.focus(screen.field);
    screen.tapChat();
    expect([screen.field.blurred, writing.field]).toEqual([1, "docked"]);
  }, null);
});

test("a tap on the conversation closes the field that is open over a pane", () => {
  withCells((screen, writing, at) => {
    at.layer.set("compose");
    flush();
    expect(writing.field).toBe("open");
    screen.tapChat();
    flush();
    expect([at.layer.peek(), writing.field]).toEqual([null, null]);
  }, "doc");
});

test("a field that closes drops its focus, and no other one", () => {
  withCells((screen, writing, at) => {
    const close = (focused: unknown) => {
      at.layer.set("compose");
      flush();
      screen.focus(focused);
      at.layer.set(null);
      flush();
      expect(writing.field).toBeNull();
    };
    const other = new screen.Field();
    close(other);
    expect(other.blurred).toBe(0);
    close(screen.field);
    expect(screen.field.blurred).toBe(1);
  }, "doc");
});
