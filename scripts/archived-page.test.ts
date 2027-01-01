// The archived rooms page (web/features/home/ArchivedPanel.svelte) while your account changes under it: it reads its
// list again at each change that the app draws, also one that only this device made, and says so. Offline, that read
// fails and the page says that too. This file passed as it is on the page with Svelte stores (09952df7b6): it runs the
// real component's script and mount, without a page.
import { plugin } from "bun";
import { afterEach, expect, test } from "bun:test";
import { dirname, resolve } from "node:path";
import { get } from "svelte/store";
import type { ArchivedResult, MeResult } from "../shared/schemas";
import type { HomeApi } from "../web/features/home/api";
import { HomeFailure } from "../web/features/home/api";
import type { createArchivedSession } from "../web/features/home/session";
import { createState } from "../web/features/state";
import { createPersonalSession } from "../web/features/state/account";
import * as intents from "../web/features/state/intents";
import { createOptimisticWaits } from "../web/features/waits/optimistic";

type Page = {
  session?: ReturnType<typeof createArchivedSession>;
  mounts: (() => () => void)[];
};
const held = globalThis as unknown as { archivedPage: Page };

const PAGE = resolve(
  import.meta.dir,
  "../web/features/home/ArchivedPanel.svelte",
);
const COMPILED: string = "archived-page";
// Names of its own (`archived-…`): the plugins of all the test files are in one process.
plugin({
  name: "archived page",
  setup(build) {
    build.module("archived-page", async () => {
      const { compile } = await import("svelte/compiler");
      const { code } = compile(await Bun.file(PAGE).text(), {
        filename: PAGE,
        generate: "server",
      }).js;
      return {
        // The mount and the session are for the test: a server render has no mount, and ends at once. What the page
        // draws with is not read here.
        contents: code
          .replace(/from (["'])svelte\1/, 'from "archived-svelte"')
          .replace(/from (["'])\.\/session\1/, 'from "archived-session"')
          .replace(/from (["'])\.[^"']*\.svelte\1/g, (all) =>
            all.includes("cell.svelte") ? all : 'from "archived-part"',
          )
          .replace(/from (["'])\.\//g, `from $1${dirname(PAGE)}/`)
          .replace(/from (["'])\.\.\//g, `from $1${dirname(PAGE)}/../`),
        loader: "ts",
      };
    });
    build.module("archived-svelte", () => ({
      contents: `export const onMount = (run) => void globalThis.archivedPage.mounts.push(run);
export const onDestroy = () => {};
export const untrack = (run) => run();`,
      loader: "js",
    }));
    build.module("archived-session", () => ({
      contents: `import { createArchivedSession as make } from "${dirname(PAGE)}/session.ts";
export const createArchivedSession = (...all) => (globalThis.archivedPage.session = make(...all));`,
      loader: "js",
    }));
    build.module("archived-part", () => ({
      contents: "export default () => {};",
      loader: "js",
    }));
  },
});

const ROOM = "aaaaaaaaaaaa",
  OTHER = "bbbbbbbbbbbb";
const book = (id: string) => ({
  id,
  title: id,
  read_id: 0,
  last_human_id: 5,
  last_agent_id: 0,
  updated_at: 10,
});
const account = (ids: string[], email = "ana@x.test") =>
  ({
    email,
    name: "Ana",
    books: ids.map(book),
    folders: [],
    waits: [
      { book_id: ROOM, book_title: "", thread: "t1", ref: "m7", text: "?" },
    ],
    counts: { [ROOM]: { t1: 1 } },
    v: "test",
  }) as unknown as MeResult;
const archived = (...ids: string[]) =>
  ({
    books: ids.map((id) => ({ id, title: id, archived_at: 1 })),
    org: [],
    rooms: [],
    domain: null,
  }) as unknown as ArchivedResult;
const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
};

let end = () => {};
afterEach(() => end());

/** The page open, with its first list. `answer` is what the server says then. */
async function page() {
  let me = account([ROOM, OTHER]),
    list = archived(),
    offline = false;
  const seen: string[] = [];
  const say = async <T>(value: () => T) => {
    await Promise.resolve();
    if (offline) throw new HomeFailure(0, "failed");
    return value();
  };
  const never = { schedule: () => 0, cancel() {} };
  const waits = createOptimisticWaits(never);
  const state = createState({ clock: never, waits, reread() {} });
  const personal = createPersonalSession(
    {
      me: () => say(() => me),
      agents: async () => ({ agents: [] }),
      archived: () => say(() => list),
      archive: (id: string) =>
        say(() => {
          list = archived(
            ...list.books.map((r) => r.id).filter((r) => r !== id),
          );
          me = account([...me.books.map((room) => room.id), id]);
        }),
    } as unknown as HomeApi,
    {
      clock: never,
      waits,
      changes: state.changes,
      facts: state.drawn,
      onServer: state.setMe,
    },
  );
  // The session with stores had no `onServer`: services.ts subscribed the state module to its server copy.
  const server = personal.server as unknown as {
    subscribe?(run: (me: MeResult | null) => void): () => void;
  };
  const link = server.subscribe?.((value) => state.setMe(value));
  await personal.refresh();
  await settle();
  held.archivedPage = { mounts: [] };
  const { render } = await import("svelte/server");
  const { default: Panel } = await import(COMPILED);
  void render(Panel as never, {
    props: {
      personal,
      lang: "en",
      ago: () => "now",
      onnavigate() {},
      onhome() {},
    } as never,
  }).body;
  const session = held.archivedPage.session!;
  const stopView = session.state.subscribe((view) => {
    const now = view.loading
      ? "refreshing"
      : view.error
        ? "error"
        : `list ${view.books.map((room) => room.id).join()}`;
    if (now !== seen.at(-1)) seen.push(now);
  });
  const unmount = held.archivedPage.mounts[0]!();
  await settle();
  end = () => {
    unmount();
    stopView();
    link?.();
    personal.dispose();
    state.dispose();
    end = () => {};
  };
  seen.length = 0;
  return {
    personal,
    state,
    waits,
    session,
    seen,
    offline: () => (offline = true),
    /** Another page or device archives a room, or the rail does here. */
    archive(id: string) {
      me = account(me.books.map((room) => room.id).filter((r) => r !== id));
      list = archived(id, ...list.books.map((room) => room.id));
    },
  };
}

test("a room that you archive comes into the list with the account's answer", async () => {
  const app = await page();
  app.archive(OTHER);
  await app.personal.refresh();
  await settle();
  expect(app.seen).toEqual(["refreshing", `list ${OTHER}`]);
});

test("a room that you restore leaves the list", async () => {
  const app = await page();
  app.archive(OTHER);
  await app.personal.refresh();
  await settle();
  app.seen.length = 0;
  void app.session.restore(OTHER);
  await settle();
  expect(app.seen.at(-1)).toBe("list ");
  expect(get(app.session.state).pending).toBeNull();
});

test("a change that only this device made reads the list again: a star", async () => {
  const app = await page();
  app.archive(OTHER);
  app.state.hold(intents.star(ROOM, 1));
  await settle();
  expect(app.seen).toEqual(["refreshing", `list ${OTHER}`]);
});

test("the same for what you answered (the waits overlay)", async () => {
  const app = await page();
  app.archive(OTHER);
  app.waits.hide((wait) => wait.ref === "m7");
  await settle();
  expect(app.seen).toEqual(["refreshing", `list ${OTHER}`]);
});

test("offline: a change on this device ends in the page's error", async () => {
  const app = await page();
  app.offline();
  app.state.hold(intents.star(ROOM, 1));
  await settle();
  expect(app.seen).toEqual(["refreshing", "error"]);
});

test("offline: a restore that does not go keeps the room, with the error", async () => {
  const app = await page();
  app.archive(OTHER);
  await app.personal.refresh();
  await settle();
  app.seen.length = 0;
  app.offline();
  void app.session.restore(OTHER);
  await settle();
  expect(app.seen.at(-1)).toBe("error");
  expect(get(app.session.state).books.map((room) => room.id)).toEqual([OTHER]);
});

test("the clock and who is online do not read it again", async () => {
  const app = await page();
  app.personal.presence({
    people: [{ email: "bruno@x.test", online: true }],
  } as never);
  await settle();
  expect(app.seen).toEqual([]);
});
