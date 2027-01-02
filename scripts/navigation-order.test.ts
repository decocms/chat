// The app bar's sessions (web/features/app-navigation: controller, search, presentation; home/session.ts): what each
// one says at the moment that it calls somebody, and which dialog opening is on screen after each step. The same
// steps, in the same order, passed on Svelte stores.
//   bun test scripts/navigation-order.test.ts
import { expect, test } from "bun:test";
import { fakePersonal } from "./fake-personal";
import { createAppNavigationSession } from "../web/features/app-navigation/controller";
import { createNavigationPresentation } from "../web/features/app-navigation/presentation";
import { createCell } from "../web/lib/cell.svelte";

const settle = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};
const A = "aaaaaaaaaaaa",
  B = "bbbbbbbbbbbb";
const ana = {
  email: "ana@deco.cx",
  books: [
    { id: A, title: "Aurora" },
    { id: B, title: "Boreal" },
  ],
  folders: [],
};
const button = (name: string) =>
  ({ name, isConnected: true }) as unknown as HTMLElement;

function app() {
  const log: unknown[] = [];
  const draft = createCell({ create: "", unknown: null });
  const { personal, answer } = fakePersonal(ana, {
    draft,
    editCreate: (create: string) => draft.update((now) => ({ ...now, create })),
    notice() {},
    api: {
      startRoom: async () => {
        log.push(["startRoom", nav.creator.state.peek().busy]);
        return { id: B, unknown: [] };
      },
    },
  });
  /** The rooms session: who waits for an action of a kind to end goes on when none is pending. */
  let free = () => {};
  const pending = {
    busy: false,
    end() {
      pending.busy = false;
      free();
    },
  };
  const nav = createAppNavigationSession(
    personal,
    {
      settled: () =>
        pending.busy
          ? new Promise<void>((go) => (free = go))
          : Promise.resolve(),
      drawRail: () => ({ settle: (how: string) => log.push(["drawn", how]) }),
      rail: async () => (log.push(["rail"]), true),
      folder: async (_: string, patch: { name: string }) =>
        log.push(["folder", patch.name]),
      archive: async (id: string) => log.push(["archive", id]),
    } as never,
    {
      navigate: (target) =>
        log.push([
          "navigate",
          target.roomId,
          nav.search.state.peek().open,
          nav.creator.state.peek().open,
        ]),
      home() {},
      archived() {},
      orgRooms: async () =>
        ({
          rooms: [{ id: "c1", new: true, opened_at: 7 }, { id: "c2" }],
        }) as never,
      seeOrgRooms: async (until) => void log.push(["seen", until]),
      joinOrg: async (room) => void log.push(["join", room]),
      meApp: async () => ({ app: true, desktop: false }) as never,
    },
    { schedule: () => 1, cancel() {} } as never,
  );
  const shown = createNavigationPresentation(nav, async () => "code");
  return { nav, shown, personal, answer, pending, log };
}
const openings = (shown: ReturnType<typeof app>["shown"]) =>
  Object.values(shown.bindings.peek())
    .filter((intent) => intent !== null)
    .sort((a, b) => a.revision - b.revision)
    .map((intent) => [
      intent.kind,
      intent.revision,
      intent.roomId,
      (intent.trigger as unknown as { name: string } | null)?.name ?? null,
    ]);

test("the openings: who each one is for, in the order in which they opened, and only the new one owns", async () => {
  const { nav, shown } = app();
  nav.syncPath(`https://x.test/r/${A}`);
  expect(openings(shown)).toEqual([]);
  nav.openSearch(button("search"));
  const search = shown.bindings.peek().search!;
  expect(openings(shown)).toEqual([["search", 1, null, "search"]]);
  expect([shown.owns(search), shown.state.peek() === search]).toEqual([
    true,
    true,
  ]);
  await settle();
  expect(shown.module.state.peek().phase).toBe("ready");

  // Words typed are the same opening.
  nav.search.edit("au");
  expect(shown.bindings.peek().search).toBe(search);

  nav.toggleSearch();
  expect(openings(shown)).toEqual([]);
  expect(shown.owns(search)).toBe(false);
  expect(shown.returnFocus(search, null)).toBe(search.trigger);

  nav.openCreate(button("plus"));
  const create = shown.bindings.peek().create!;
  // An opening after it: the old one returns no focus.
  expect(shown.returnFocus(search, null)).toBe(null);
  nav.askArchive(B);
  const archive = shown.bindings.peek().archive!;
  expect(openings(shown)).toEqual([
    ["create", 2, null, "plus"],
    ["archive", 3, B, "plus"],
  ]);
  expect(shown.state.peek()).toBe(archive);
  // Under another one, it returns no focus either.
  expect(shown.returnFocus(create, null)).toBe(null);
  shown.close(archive);
  expect(shown.state.peek()).toBe(create);
  // Another room of the same kind is another opening.
  nav.askDelete(A);
  await settle();
  nav.askDelete(B);
  expect(openings(shown)).toEqual([
    ["create", 2, null, "plus"],
    ["delete", 5, B, "plus"],
  ]);
  // Another page closes all of them.
  nav.syncPath(`https://x.test/r/${B}`);
  expect([openings(shown), shown.state.peek()]).toEqual([[], null]);
  expect(shown.owns(create)).toBe(false);
  nav.openCreate();
  shown.dispose();
  expect([openings(shown), shown.state.peek()]).toEqual([[], null]);
});

test("search in the page and the welcome's new room open no dialog", () => {
  const { nav, shown } = app();
  nav.search.open(true);
  nav.creator.openInline();
  expect(openings(shown)).toEqual([]);
});

test("a new room: it is busy when it is asked, and closed when the app opens it", async () => {
  const { nav, shown, log } = app();
  nav.openCreate();
  const binding = nav.creator.state.peek().binding!;
  nav.creator.edit("Nova", binding);
  await nav.creator.submit(binding);
  expect(log).toEqual([
    ["startRoom", true],
    ["navigate", B, false, false],
  ]);
  expect(openings(shown)).toEqual([]);
});

test("a result of the search: the dialog is closed when the app goes there", async () => {
  const { nav, log } = app();
  nav.openSearch();
  nav.search.activateTarget({ roomId: B });
  expect(log).toEqual([["navigate", B, false, false]]);
});

test("a folder waits for the rail's change before it, and its name field is open at once", async () => {
  const { nav, pending, log } = app();
  pending.busy = true;
  nav.newFolder(A);
  expect(nav.state.peek().folderName?.made).toBe(true);
  await settle();
  expect(log).toEqual([]);
  pending.end();
  await settle();
  expect(log).toEqual([["rail"], ["drawn", "ok"], ["folder", "Aurora"]]);
});

test("the company's rooms: what the list showed is told as seen, then it is not new, and a joined one leaves", async () => {
  const { nav, log } = app();
  nav.openCompany();
  await settle();
  const list = () => nav.company.peek().map((room) => [room.id, !!room.new]);
  expect([log, list()]).toEqual([
    [["seen", 7]],
    [
      ["c1", true],
      ["c2", false],
    ],
  ]);
  nav.closeCompany();
  expect(list()).toEqual([
    ["c1", false],
    ["c2", false],
  ]);
  await nav.joinCompany("c1");
  expect(list()).toEqual([["c2", false]]);
  expect([nav.appInstalled.peek(), nav.desktopApp.peek()]).toEqual([
    true,
    false,
  ]);
});
