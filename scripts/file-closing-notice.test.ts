// "O arquivo não fechou." with "Recarregar" (catalogue C22): the browser did not confirm the Back that closes a file. The
// notice is made once for each failure, while the room and the file's state go on changing under it, and it goes when
// the close is confirmed. Here with the room's own part, which speaks while the viewer's code is not there; the viewer
// (FileViewer.svelte) holds its notice the same way, and scripts/composer-slot-browser.ts has that one on screen.
import { afterEach, expect, test } from "bun:test";
import type { Room } from "../shared/room";
import { createFileViewer } from "../web/features/file-viewer/session";
import { ViewerWait } from "../web/features/room-shell/scene/viewer.svelte";
import { snackbar } from "../web/features/snackbar/store";

const { effect_root, flush } =
  (await import("svelte/internal/client")) as unknown as {
    effect_root(run: () => void): () => void;
    flush(): void;
  };
const ME = "ana@example.test",
  PAGE = "https://deco.chat/b/room01";
const file = {
  id: "a1",
  name: "a.md",
  type: "text/markdown",
  size: 3,
  ts: 1,
  author: ME,
};
const room = (messages: object[] = []) =>
  ({
    id: "room01",
    me: ME,
    members: [ME],
    messages,
    epics: [],
    files: [file],
    filesAll: true,
    pins: [],
  }) as unknown as Room;

let end = () => {};
afterEach(() => end());

/** A room with one file, in a browser whose Back does nothing until `back` is called. */
function page() {
  let href = PAGE,
    state: unknown = null,
    entries: { href: string; state: unknown }[] = [];
  const timers = new Map<number, { run: () => void; ms: number }>();
  let id = 0;
  const go = (next: unknown, url: string) => {
    state = next;
    href = new URL(url, href).href;
  };
  const viewer = createFileViewer({
    href: () => href,
    state: () => state,
    history: {
      pushState(next: unknown, _title: string, url: string) {
        entries.push({ href, state });
        go(next, url);
      },
      replaceState: (next: unknown, _title: string, url: string) =>
        go(next, url),
      back() {},
    },
    clock: {
      schedule: (run, ms) => (timers.set(++id, { run, ms }), id),
      cancel: (handle) => void timers.delete(handle as number),
    },
    api: {
      probe: () => new Promise(() => {}),
      text: () => new Promise(() => {}),
    } as never,
  });
  const request = async () => ({ ok: true });
  const sync = (messages?: object[]) => {
    viewer.sync(room(messages), request as never);
    flush();
  };
  sync();
  const stop = effect_root(() => {
    new ViewerWait(
      {
        services: { language: "pt", actions: { reload() {} } },
        current: () => true,
        views: { viewer: { ensure: async () => {} } },
      } as never,
      {
        get file() {
          return viewer.state.current;
        },
        module: { component: null, phase: "loading" } as never,
      },
    );
  });
  flush();
  end = () => {
    stop();
    viewer.dispose();
    for (const snack of snackbar.state.peek()) snackbar.dismiss(snack);
  };
  return {
    sync,
    viewer,
    /** The file opens, and its close is not confirmed in time. */
    fails() {
      viewer.open({ roomId: "room01", id: "a1" });
      flush();
      viewer.closeUser();
      flush();
      const late = [...timers].find(([, timer]) => timer.ms === 1500)!;
      timers.delete(late[0]);
      late[1].run();
      flush();
    },
    /** The browser goes back after all. */
    back() {
      ({ href, state } = entries.pop()!);
      viewer.popOutcome();
      flush();
    },
    /** The notices that are there: which one, and what it says. */
    notices: () => snackbar.state.peek().map(({ id, text }) => ({ id, text })),
  };
}

test("the notice is made once, also when the room changes under it", () => {
  const { fails, sync, notices } = page();
  fails();
  const first = notices();
  expect(first).toEqual([
    { id: expect.any(Number), text: "O arquivo não fechou." },
  ]);
  for (let id = 1; id < 4; id++) {
    sync([{ id, thread: "main", author: ME, ts: id, text: "oi" }]);
    expect(notices()).toEqual(first);
  }
});

test("it goes when the close is confirmed, and a second failure says it again", () => {
  const { fails, back, sync, notices } = page();
  fails();
  const [first] = notices();
  back();
  expect(notices()).toEqual([]);
  sync([{ id: 1, thread: "main", author: ME, ts: 1, text: "oi" }]);
  expect(notices()).toEqual([]);
  fails();
  const again = notices();
  expect(again).toHaveLength(1);
  expect(again[0]!.id).not.toBe(first!.id);
});
