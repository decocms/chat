// The thread's new name in the top bar (web/features/room-shell/bar-title/rename.svelte.ts): an update of the room while
// you type keeps the field, your text and the focus; another thread, or the right to rename gone, closes the field.
//   bun test scripts/bar-title-rename.test.ts
import { expect, test } from "bun:test";
import { createCell } from "../web/lib/cell.svelte";
import { TitleRename } from "../web/features/room-shell/bar-title/rename.svelte";
import { BarTitle } from "../web/features/room-shell/bar-title/title.svelte";
import type { RoomBarTitleProps } from "../web/features/room-shell/RoomBarTitle.svelte";

// The browser build's, as the modules under test (scripts/svelte-modules.ts).
const { effect_root, flush } =
  (await import("svelte/internal/client")) as unknown as {
    effect_root(run: () => void): () => void;
    flush(): void;
  };
const ME = "ana@x.test";
const session = (thread: string, more: object = {}) => ({
  thread,
  room: {
    id: "r1",
    me: ME,
    members: [ME],
    messages: [],
    suggestions: [],
    book: { title: "Sala" },
    epics: ["t1", "t2"].map((id) => ({ id, title: `Nome ${id}`, owner: ME })),
    ...more,
  } as unknown as RoomBarTitleProps["room"],
});

/** The bar as the app gives it its props: each one is read from the whole session, which is new at each room event. */
async function typing(run: (bar: Bar) => void | Promise<void>) {
  const current = createCell(session("t1"));
  let rename!: TitleRename;
  const stop = effect_root(() => {
    const props = {
      get room() {
        return current.current.room;
      },
      get thread() {
        return current.current.thread;
      },
      owner: { drawn: (epic: unknown) => epic },
      vb: { t: (text: string) => text },
    } as unknown as RoomBarTitleProps;
    rename = new TitleRename(props, new BarTitle(props));
  });
  try {
    flush();
    const started = rename.start();
    flush();
    await started;
    expect(rename.editing).toBe(true);
    expect(rename.draft).toBe("Nome t1");
    rename.draft = "Nome nov";
    await run({
      rename,
      give(next) {
        current.set(next);
        flush();
      },
    });
  } finally {
    stop();
  }
}
type Bar = {
  rename: TitleRename;
  give(next: ReturnType<typeof session>): void;
};

test("a room event while you type keeps the field and the text", () =>
  typing(({ rename, give }) => {
    // The field is drawn while `editing` is true: one false takes it, its text and the focus away.
    for (const event of [{}, { messages: [{ id: 1 }] }, { online: [ME] }]) {
      give(session("t1", event));
      expect(rename.editing).toBe(true);
      expect(rename.draft).toBe("Nome nov");
    }
  }));

test("another thread closes the field", () =>
  typing(({ rename, give }) => {
    give(session("t2"));
    expect(rename.editing).toBe(false);
  }));

test("the right to rename gone closes the field", () =>
  typing(({ rename, give }) => {
    give(session("t1", { epics: [] }));
    expect(rename.editing).toBe(false);
  }));
