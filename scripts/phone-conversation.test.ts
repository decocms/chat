/** What a conversation draws on a phone with the bottom bar (flag `phone_bar`), and that nothing changes without it:
 *  the end of a done thread, the buttons of a message's editor, and the rows of the @ list. */
import { plugin } from "bun";
import { beforeAll, describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import type { Component } from "svelte";
import { compile } from "svelte/compiler";
import type { ThreadHeaderProps } from "../web/features/room-sidebar/types";

const web = resolve(import.meta.dir, "../web");
const HOLDER = `<script>
  import { providePhoneBar } from "${web}/features/phone-bar/here";
  const { on, of: Of, given } = $props();
  providePhoneBar(() => on);
</script><Of {...given} />`;
const server = (source: string, filename: string) =>
  compile(source, { filename, generate: "server" }).js.code;
plugin({
  name: "phone conversation",
  setup(build) {
    build.onLoad({ filter: /\.svelte$/ }, async ({ path }) => ({
      contents: server(await Bun.file(path).text(), path),
      loader: "ts",
    }));
    build.module("phone-holder", () => ({
      contents: server(HOLDER, `${web}/Holder.svelte`),
      loader: "ts",
    }));
    build.onResolve({ filter: /icons\.svg\?no-inline$/ }, () => ({
      path: "icons.svg",
      namespace: "sprite",
    }));
    build.onLoad({ filter: /.*/, namespace: "sprite" }, () => ({
      contents: 'export default "/icons.svg"',
      loader: "js",
    }));
  },
});
let draw: (of: string, given: object, on: boolean) => Promise<string>;
beforeAll(async () => {
  const { render } = await import("svelte/server");
  const holder = "phone-holder";
  const { default: Holder } = (await import(holder)) as {
    default: Component<Record<string, unknown>>;
  };
  // Loaded here, where a slow computer has the time: a case has five seconds.
  for (const path of [
    "chat/timeline/DoneCard.svelte",
    "chat/editor/EditorHint.svelte",
    "composer/MentionOptions.svelte",
    "phone-bar/place.svelte",
    "phone-bar/PhoneGrip.svelte",
  ])
    await import(`${web}/features/${path}`);
  draw = async (path, given, on) => {
    const { default: of } = (await import(`${web}/features/${path}`)) as {
      default: Component;
    };
    return render(Holder, { props: { on, of, given } }).body;
  };
}, 180_000);
const t = (text: string) => text;
const vb = { t, name: () => "Bia Ramos", avatarVersion: () => null };
const words = (html: string) =>
  html
    .replace(/<!--.*?-->/gs, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const epic = (more: object = {}) => ({
  id: "a",
  title: "Lançamento",
  tasks: [],
  done: true,
  status: "done",
  ...more,
});

describe("the end of a done thread", () => {
  const card = (value: object, on: boolean) =>
    draw("chat/timeline/DoneCard.svelte", { epic: value, vb }, on).then(words);
  test("nobody knows who marked it: it says only Feito", async () => {
    const text = await card(epic(), true);
    expect(text).toStartWith("Feito ");
    expect(text).not.toContain("Agent");
  });
  test("without the flag it stays as it was", async () => {
    expect(await card(epic(), false)).toStartWith("✓ Agent fez ");
  });
  test("a broadcast still names its recipient", async () => {
    const value = epic({
      broadcast: { mode: "done", sender: "ana@example.test" },
      tasks: [{ id: 1, text: "Ler", done: true, owner: "bia@example.test" }],
    });
    for (const on of [true, false])
      expect(await card(value, on)).toContain("{who} fez isso");
  });
});

describe("the buttons of a message's editor", () => {
  const editor = (on: boolean) =>
    draw(
      "chat/editor/EditorHint.svelte",
      { t, busy: false, oncancel() {}, onsave() {} },
      on,
    );
  test("on a phone: two buttons of 44 px, and no word about Esc or Enter", async () => {
    const html = await editor(true);
    expect(html).toContain("data-message-editor-buttons");
    expect(html.match(/h-touch/g)).toHaveLength(2);
    expect(html).not.toContain("esc para");
  });
  test("without the flag: the line with the two keys", async () => {
    const html = await editor(false);
    expect(html).toContain("esc para");
    expect(html).not.toContain("data-message-editor-buttons");
  });
});

describe("the rows of the @ list", () => {
  const row = (email: string, handle: string) => ({
    email,
    handle,
    label: handle,
    agent: false,
  });
  const list = async (on: boolean, rows = 2) =>
    [
      ...(
        await draw(
          "composer/MentionOptions.svelte",
          {
            items: [row("bia@example.test", "bia"), row("", "room")].slice(
              2 - rows,
            ),
            selected: 0,
            idPrefix: "m",
            vb,
            onchoose() {},
          },
          on,
        )
      ).matchAll(/<button[^>]*class="([^"]*)"/g),
    ].map((found) => found[1]!.split(" "));
  test("on a phone each is 44 px, and @room stands apart", async () => {
    const [person, room] = await list(true);
    expect(person).toContain("min-h-touch");
    expect(room).toContain("min-h-touch");
    expect(person).not.toContain("mt-2");
    expect(room).toContain("mt-2");
    // Alone in the list it has nothing to stand apart from.
    expect((await list(true, 1))[0]).not.toContain("mt-2");
  });
  test("without the flag they stay as they were", async () => {
    for (const one of await list(false)) {
      expect(one).toContain("min-h-8");
      expect(one).not.toContain("min-h-touch");
      expect(one).not.toContain("mt-2");
    }
  });
});

test("the row at the top and the map say Feito at once, before the room answers", async () => {
  const { PhonePlace } = await import("../web/features/phone-bar/place.svelte");
  const open = { ...epic(), done: false, status: "doing" };
  const at = (drawn: object) =>
    new PhonePlace(
      {
        presentation: { services: { t, language: "pt" } },
        header: {
          thread: "a",
          room: { id: "r", epics: [open], book: { title: "Produto" } },
          owner: {
            drawn: () => drawn,
          } as unknown as ThreadHeaderProps["owner"],
        },
        panes: [],
        solo: false,
        agentsOnline: 0,
      } as unknown as ConstructorParameters<typeof PhonePlace>[0],
      () =>
        ({ sheet: null, pane: "doc" }) as unknown as ReturnType<
          ConstructorParameters<typeof PhonePlace>[1]
        >,
      () => false,
    );
  const done = at({ ...open, status: "done" });
  expect(done.topLine(false)).toEqual({
    kind: "done",
    text: "Feito · Produto",
  });
  expect(done.mapLine).toBe("Feito");
  expect(at(open).topLine(false).kind).toBe("normal");
  expect(at(open).mapLine).not.toBe("Feito");
});

test("the bar's handle has a name only where nothing else opens the drawer", async () => {
  const room = await draw("phone-bar/PhoneGrip.svelte", {}, true);
  expect(room).toContain('aria-hidden="true"');
  expect(room).toContain('tabindex="-1"');
  const home = await draw(
    "phone-bar/PhoneGrip.svelte",
    { label: "Abrir ações", expanded: true },
    true,
  );
  expect(home).toContain('aria-label="Abrir ações"');
  expect(home).toContain('aria-expanded="true"');
  expect(home).toContain('tabindex="0"');
  expect(home).not.toContain("aria-hidden");
});
