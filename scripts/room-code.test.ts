// The room's code as a part of its own (web/features/room-shell/code.ts, web/features/deferred-view/early.ts): when it
// is asked for before a room opens, and what a room shows while it is not here or did not load.
//   bun test scripts/room-code.test.ts
import { afterEach, beforeAll, beforeEach, expect, test } from "bun:test";
import { loadEarly, loadsEarly } from "../web/features/deferred-view/early";
import { lazyChunkFiles, roomChunkFiles } from "../web/build/lazyChunks";
import { createRoomCode } from "../web/features/room-shell/code";
import {
  preloadRoom,
  ROOM_CHUNKS_ID,
} from "../web/features/room-shell/preload";
import { svelteHtml } from "./svelte-html";

const settle = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};
const View = { name: "RoomScene" } as never;
const gone = () =>
  new TypeError("Failed to fetch dynamically imported module: /assets/a.js");

class FakeElement {
  constructor(readonly room: boolean) {}
}
function page({ idle = true } = {}) {
  const heard = new Map<string, (event: unknown) => void>(),
    frames: (() => void)[] = [],
    idles: (() => void)[] = [],
    timers: [() => void, number][] = [];
  const view = {
    document: {
      addEventListener: (name: string, run: never) => heard.set(name, run),
      removeEventListener: (name: string) => heard.delete(name),
    },
    requestAnimationFrame: (run: () => void) => frames.push(run),
    setTimeout: (run: () => void, ms: number) => timers.push([run, ms]),
    ...(idle
      ? { requestIdleCallback: (run: () => void) => idles.push(run) }
      : {}),
  };
  return {
    view: view as never,
    heard,
    frames,
    idles,
    timers,
    press: () => heard.get("pointerdown")?.({}),
    over: (room: boolean) =>
      heard.get("pointerover")?.({ target: new FakeElement(room) }),
  };
}
const leads = (target: unknown) => (target as FakeElement).room;
beforeEach(() => {
  Object.assign(globalThis, { Element: FakeElement });
});

test("the home asks for it in the first idle moment after a frame, one time", async () => {
  const { view, frames, idles, heard, press } = page();
  let loads = 0;
  loadEarly(async () => void loads++, leads, view);
  expect([loads, idles.length]).toEqual([0, 0]);
  frames[0]!();
  expect([loads, idles.length]).toEqual([0, 1]);
  idles[0]!();
  press();
  expect(loads).toBe(1);
  await settle();
  expect(heard.size).toBe(0);
});

test("with no idle callback (Safari), a moment after the first frame", () => {
  const { view, frames, timers } = page({ idle: false });
  let loads = 0;
  loadEarly(async () => void loads++, leads, view);
  frames[0]!();
  expect([loads, timers[0]![1]]).toEqual([0, 200]);
  timers[0]![0]();
  expect(loads).toBe(1);
});

test("a press, or the mouse on a room, asks at once; the mouse on something else does not", () => {
  const first = page();
  let loads = 0;
  loadEarly(async () => void loads++, leads, first.view);
  first.over(false);
  expect(loads).toBe(0);
  first.over(true);
  expect(loads).toBe(1);
  const second = page();
  loadEarly(async () => void loads++, leads, second.view);
  second.press();
  expect(loads).toBe(2);
});

test("the end of the app stops the waiting", () => {
  const { view, frames, idles, heard, press } = page();
  let loads = 0;
  const stop = loadEarly(async () => void loads++, leads, view);
  frames[0]!();
  stop();
  press();
  idles[0]!();
  expect([loads, heard.size]).toEqual([0, 0]);
});

test("loaded early, a room opens with its code: no loading state in between", async () => {
  const code = createRoomCode(() => true, { load: async () => View });
  await code.early();
  await settle();
  expect(code.scene.state.peek()).toEqual({ phase: "ready", component: View });
});

test("a page that opens with a room asks for the files of its code, without running them", () => {
  const links: unknown[] = [];
  preloadRoom({
    getElementById: (id: string) =>
      id === ROOM_CHUNKS_ID
        ? {
            textContent:
              '["/assets/room.js","/assets/chat.js","//x.test/a.js"]',
          }
        : null,
    createElement: () => ({}),
    head: { append: (link: unknown) => links.push(link) },
  } as never);
  expect(links).toEqual(
    ["/assets/room.js", "/assets/chat.js"].map((href) => ({
      rel: "modulepreload",
      crossOrigin: "",
      href,
    })),
  );
});

test("an early load that fails (offline, or an old file after a deploy) shows nothing and reloads nothing; the next press tries again", async () => {
  const { view, press } = page();
  let loads = 0,
    reloads = 0;
  const code = createRoomCode(() => true, {
    load: async () => {
      if (++loads === 1) throw gone();
      return View;
    },
    onStale: () => (reloads++, true),
  });
  loadEarly(code.early, leads, view);
  press();
  expect(loadsEarly()).toBe(true);
  await settle();
  expect(loadsEarly()).toBe(false);
  expect([code.scene.state.peek().phase, reloads]).toEqual(["idle", 0]);
  press();
  await settle();
  expect([code.scene.state.peek().phase, reloads]).toEqual(["ready", 0]);
});

test("a room that opens after a deploy, its old file gone, reloads the page; offline it says so, and can try again", async () => {
  let reloads = 0,
    online = true,
    works = false;
  const make = () =>
    createRoomCode(() => true, {
      load: async () => {
        if (!works) throw gone();
        return View;
      },
      // As reloadForNewBuild: never offline.
      onStale: () => online && !!++reloads,
    });
  const deployed = make();
  await deployed.scene.ensure();
  expect([deployed.scene.state.peek().phase, reloads]).toEqual(["loading", 1]);
  online = false;
  const offline = make();
  await offline.scene.ensure();
  expect([offline.scene.state.peek().phase, reloads]).toEqual(["error", 1]);
  works = true;
  await offline.scene.retry();
  expect(offline.scene.state.peek().phase).toBe("ready");
});

test("the room's file is in the list that every tab puts in the browser's cache, so a later deploy does not take it away", () => {
  const chunk = (
    fileName: string,
    facadeModuleId: string,
    imports: string[] = [],
    dynamicImports: string[] = [],
  ) => ({
    type: "chunk" as const,
    fileName,
    facadeModuleId: `/repo/web/${facadeModuleId}`,
    imports,
    dynamicImports,
  });
  // web/main.ts has the files of a room from a list, and the app has the import().
  const chunks = [
    chunk("main.js", "main.ts", [], ["mount.js"]),
    chunk("mount.js", "features/application/mount.ts", ["lib.js"], ["room.js"]),
    chunk("lib.js", "lib/lib.ts"),
    chunk("room.js", "features/room-shell/RoomScene.svelte", [
      "lib.js",
      "chat.js",
    ]),
    chunk("chat.js", "features/chat/chat.ts"),
  ];
  const bundle = {
    ...Object.fromEntries(chunks.map((one) => [one.fileName, one])),
    "doc.js": chunk("doc.js", "features/documents/Doc.svelte"),
  };
  expect(lazyChunkFiles(bundle, "main.js")).toEqual([
    "chat.js",
    "doc.js",
    "room.js",
  ]);
  // Only what a room adds to the start.
  expect(roomChunkFiles(bundle, "main.js")).toEqual(["chat.js", "room.js"]);
});

afterEach(() => void Reflect.deleteProperty(globalThis, "document"));
let draw: Awaited<ReturnType<typeof svelteHtml>>;
beforeAll(async () => {
  draw = await svelteHtml(["features/room-shell/RoomShell"]);
}, 60_000);
/** RoomShell with a room that is open, by what its code is. */
function shell(phase: "loading" | "error") {
  const cell = (current: unknown) => ({ current, peek: () => current });
  const route = {
    kind: "room",
    target: { roomId: "room", thread: "main" },
  };
  const services = {
    rootRoom: {
      state: cell({ phase: "open", roomId: "room", generation: 1 }),
      read: () => ({ generation: 1 }),
    },
    state: cell({ route, href: "https://deco.chat/b/room" }),
    personal: {
      state: cell({ me: null }),
      facts: cell(null),
      peek: () => null,
      sent() {},
    },
    roomScope: () => ({
      roomId: "room",
      account: "ana@example.test",
      identityRevision: 1,
      roomGeneration: 1,
    }),
    phoneBar: cell(false),
    pagePreview: cell(null),
    language: "pt",
    t: (text: string) => text,
    active: () => true,
    actions: {},
  };
  // The list's pill is kept by account, and the cookie names the account.
  Object.assign(globalThis, { document: { cookie: "" } });
  return draw("RoomShell", {
    presentation: { services },
    resources: { composer: { onsent: () => () => {} } },
    code: {
      state: cell({ phase, component: null }),
      ensure: async () => {},
      retry: async () => {},
    },
  });
}
test("while it loads, a room is the loading room, as while it connects", () => {
  const html = shell("loading");
  expect(html).toContain("data-room-skeleton");
  expect(html).not.toContain("Tentar de novo");
});
test("when it did not load, the room says it and gives both ways on", () => {
  const html = shell("error");
  expect(html).not.toContain("data-room-skeleton");
  for (const text of [
    "Não deu para carregar esta tela.",
    "Tentar de novo",
    "suas salas",
  ])
    expect(html).toContain(text);
});
