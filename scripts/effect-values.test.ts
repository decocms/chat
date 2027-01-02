// Effects that follow a value, not the object that holds it: the room is a new object at each of its events, and the
// account each time it is read. With the same value in it, a search or a field that you type in must not start again.
//   bun test scripts/effect-values.test.ts
import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compile, compileModule, parse } from "svelte/compiler";

const web = join(import.meta.dir, "../web");
const ts = new Bun.Transpiler({ loader: "ts", deadCodeElimination: false });
/** A component without its markup: its script runs as in the browser, and needs no page. */
function scriptOf(source: string, filename: string) {
  const { module, instance } = parse(source, { modern: true });
  const scripts = [module, instance].map((part) =>
    part ? source.slice(part.start, part.end) : "",
  );
  return compile(scripts.join("\n"), { filename, generate: "client" }).js.code;
}
type Running = { set(props: object): void; stop(): void };
const out = await mkdtemp(join(tmpdir(), "effect-values-"));
afterAll(() => rm(out, { recursive: true, force: true }));
/** Runs the script of `web/<path>`. `set` gives it new props, each one read again, as a parent's new object does. */
async function component(
  path: string,
): Promise<(props: object) => Running & { app: Record<string, unknown> }> {
  const file = join(web, path);
  const built = await Bun.build({
    entrypoints: ["@entry"],
    target: "browser",
    conditions: ["svelte", "browser"],
    outdir: await mkdtemp(join(out, "one-")),
    naming: "entry.mjs",
    plugins: [
      {
        name: "one component's script",
        setup(build) {
          build.onResolve({ filter: /^@entry$/ }, () => ({
            path: join(web, "entry.ts"),
            namespace: "entry",
          }));
          build.onLoad({ filter: /.*/, namespace: "entry" }, () => ({
            contents: `export { default } from ${JSON.stringify(file)};
              export { roomSearch } from "./features/chat/roomSearch";
              export { effect_root, flush, get, set, state } from "svelte/internal/client";`,
            resolveDir: web,
            loader: "ts",
          }));
          build.onLoad({ filter: /\.svelte$/ }, async (one) => ({
            contents:
              one.path === file
                ? scriptOf(await Bun.file(file).text(), file)
                : "export default () => {};",
            loader: "ts",
          }));
          build.onLoad({ filter: /\.svelte\.ts$/ }, async (one) => ({
            contents: compileModule(
              ts.transformSync(await Bun.file(one.path).text()),
              { filename: one.path, generate: "client" },
            ).js.code,
            loader: "js",
          }));
        },
      },
    ],
  });
  const app = await import(built.outputs[0]!.path);
  return (props) => {
    const now = app.state(props);
    const given = Object.defineProperties(
      {},
      Object.fromEntries(
        Object.keys(props).map((key) => [
          key,
          { enumerable: true, get: () => app.get(now)[key] },
        ]),
      ),
    );
    const stop = app.effect_root(() => app.default(null, given));
    app.flush();
    return {
      app,
      stop,
      set(next) {
        app.set(now, next);
        app.flush();
      },
    };
  };
}
/** Longer than the 300 ms that a search waits for the next letter. */
const searched = () => Bun.sleep(340);
const t = (text: string) => text;
const real = { fetch: globalThis.fetch, now: Date.now };
let asked: string[];
beforeEach(() => {
  asked = [];
});
afterEach(() => {
  globalThis.fetch = real.fetch;
  Date.now = real.now;
});

test("the search of a room does not start again at an event of the room", async () => {
  const draw = await component("features/chat/RoomSearch.svelte");
  const props = (roomId: string) => ({
    roomId,
    me: "ana@example.test",
    messages: [],
    epicTitle: () => null,
    vb: { t },
    onjump() {},
    async search({ text }: { text: string }) {
      asked.push(`${roomId}:${text}`);
      return { messages: [], more: false };
    },
  });
  const pane = draw(props("one"));
  const words = pane.app.roomSearch as { set(value: object): void };
  words.set({ room: "one", text: "plano", person: "" });
  pane.set(props("one"));
  await searched();
  pane.set(props("one"));
  await searched();
  expect(asked).toEqual(["one:plano"]);
  words.set({ room: "one", text: "planos", person: "" });
  pane.set(props("one"));
  await searched();
  expect(asked).toEqual(["one:plano", "one:planos"]);
  pane.stop();
});

test("the search of the sidebar does not start again at an event of the room", async () => {
  const draw = await component(
    "features/room-sidebar/InboxSearchResults.svelte",
  );
  const value = { text: "plano", person: "" };
  const props = (id: string) => ({
    value,
    room: { id, me: "ana@example.test", messages: [], epics: [], book: {} },
    vb: { t },
    onjump() {},
    async search({ text }: { text: string }) {
      asked.push(`${id}:${text}`);
      return { messages: [], more: false };
    },
  });
  const list = draw(props("one"));
  await searched();
  list.set(props("one"));
  await searched();
  expect(asked).toEqual(["one:plano"]);
  list.set(props("two"));
  await searched();
  expect(asked).toEqual(["one:plano", "two:plano"]);
  list.stop();
});

test("the @ that you type stays when the account is read again", async () => {
  let minutes = 0;
  Date.now = () => real.now() + minutes * 60_000;
  globalThis.fetch = (async (url: RequestInfo | URL) => {
    asked.push(new URL(String(url), "https://room.test").pathname);
    return new Response(null, { status: 404 });
  }) as typeof fetch;
  const draw = await component("features/profile/ProfileSettings.svelte");
  const fields = draw({ email: "ana@example.test", lang: "pt" });
  // The profile is asked for once more after a minute: that request is the one that writes over the field.
  minutes = 2;
  fields.set({ email: "ana@example.test", lang: "pt" });
  expect(asked).toEqual(["/auth/profile/ana@example.test"]);
  fields.set({ email: "bia@example.test", lang: "pt" });
  expect(asked).toHaveLength(2);
  fields.stop();
});
