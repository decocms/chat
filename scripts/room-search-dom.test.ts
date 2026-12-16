// The room's search pane (web/features/chat/RoomSearch.svelte) when a search finds nothing: the line names the words
// of the search that came back empty, or says "nesta sala" for a person alone. The server is a fake.
// Run with: bun test --conditions=browser scripts/room-search-dom.test.ts
import { afterEach, expect, test } from "bun:test";
import { plugin } from "bun";
import { readFileSync } from "node:fs";
import { compile, compileModule } from "svelte/compiler";
import { Window } from "happy-dom";
import type { RoomSearchResult } from "../shared/schemas";
import { createApplicationCopy } from "../web/features/application/copy";
import {
  NO_SEARCH,
  roomSearch,
  type SearchFilter,
} from "../web/features/chat/roomSearch";

const environment = new Window({ url: "https://deco-chat.test/b/aaaaaa" });
for (const name of [
  "window",
  "document",
  "navigator",
  "location",
  "Node",
  "Element",
  "HTMLElement",
  "HTMLInputElement",
  "HTMLButtonElement",
  "SVGElement",
  "DocumentFragment",
  "Text",
  "Comment",
  "MutationObserver",
  "ResizeObserver",
  "Event",
  "MouseEvent",
  "PointerEvent",
  "KeyboardEvent",
  "CustomEvent",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "localStorage",
]) {
  const value =
    name === "window" ? environment : Reflect.get(environment, name);
  Object.defineProperty(globalThis, name, {
    value:
      typeof value === "function" &&
      [
        "getComputedStyle",
        "requestAnimationFrame",
        "cancelAnimationFrame",
      ].includes(name)
        ? value.bind(environment)
        : value,
    configurable: true,
    writable: true,
  });
}
plugin({
  name: "room-search-components",
  setup(build) {
    build.onLoad({ filter: /\.svelte\.js$/ }, (args) => ({
      contents: compileModule(readFileSync(args.path, "utf8"), {
        filename: args.path,
        generate: "client",
      }).js.code,
      loader: "js",
    }));
    build.onLoad({ filter: /\.svelte$/ }, (args) => ({
      contents: compile(readFileSync(args.path, "utf8"), {
        filename: args.path,
        generate: "client",
        css: "injected",
      }).js.code,
      loader: "js",
    }));
  },
});
const { mount, unmount, flushSync, tick } = await import("svelte");
const { default: RoomSearch } =
  await import("../web/features/chat/RoomSearch.svelte");

const room = "aaaaaa";
const ana = "ana@example.test";
const bruno = "bruno@example.test";
const NOTHING: RoomSearchResult = { messages: [], more: false };

const instances: ReturnType<typeof mount>[] = [];
afterEach(() => {
  for (const instance of instances.splice(0))
    flushSync(() => {
      void unmount(instance);
    });
  document.body.replaceChildren();
  roomSearch.set({ room: "", ...NO_SEARCH });
});
async function settle() {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
    flushSync();
    await tick();
  }
}
/** Past the pane's 300 ms wait, so the search goes to the server. */
async function sent() {
  await settle();
  await Bun.sleep(350);
  await settle();
}

/** The pane in `language`. Each server call waits until the test answers it with `answer`. */
function render(language: "pt" | "en") {
  const asked: SearchFilter[] = [];
  const waiting: ((result: RoomSearchResult) => void)[] = [];
  const target = document.createElement("div");
  document.body.append(target);
  instances.push(
    mount(RoomSearch, {
      target,
      props: {
        roomId: room,
        messages: [],
        members: [ana, bruno],
        me: ana,
        placeholder: "Buscar",
        epicTitle: () => null,
        vb: {
          t: createApplicationCopy(language),
          name: (email: string) => email,
          ago: () => "",
          avatarVersion: () => null,
        },
        search: (filter: SearchFilter) => {
          asked.push({ text: filter.text, person: filter.person });
          return new Promise<RoomSearchResult>((resolve) =>
            waiting.push(resolve),
          );
        },
        onjump: () => {},
      },
    }),
  );
  flushSync();
  return {
    asked,
    async search(text: string, person = "") {
      roomSearch.set({ room, text, person });
      await sent();
    },
    async answer(result = NOTHING) {
      const resolve = waiting.shift();
      if (!resolve) throw new Error("no search is waiting for an answer");
      resolve(result);
      await settle();
    },
    /** The line under the count when nothing is found, or null. */
    empty() {
      const row = target.querySelector<HTMLElement>(
        "[data-room-search] ol > li:not(:has([data-search-hit]))",
      );
      return row ? row.textContent!.trim() : null;
    },
  };
}

test("an empty search by words names its words, trimmed, in Portuguese and English", async () => {
  for (const [language, line] of [
    ["pt", "Nada encontrado para “boleto”"],
    ["en", "Nothing found for “boleto”"],
  ] as const) {
    const pane = render(language);
    await pane.search("  boleto  ");
    expect(pane.asked).toEqual([{ text: "boleto", person: "" }]);
    await pane.answer();
    expect(pane.empty()).toBe(line);
    flushSync(() => void unmount(instances.pop()!));
    document.body.replaceChildren();
  }
});

test("words and a person name the words; a person alone says nothing was found in this room", async () => {
  const pane = render("pt");
  await pane.search("boleto", bruno);
  await pane.answer();
  expect(pane.empty()).toBe("Nada encontrado para “boleto”");
  await pane.search("", bruno);
  await pane.answer();
  expect(pane.empty()).toBe("Nada encontrado nesta sala");

  const english = render("en");
  await english.search("", bruno);
  await english.answer();
  expect(english.empty()).toBe("Nothing found in this room");
});

test("the searched words show as typed: no second placeholder, no formatting, no HTML", async () => {
  const typed = `%s {q} {n} $& <b>negrito</b> “aspas” "retas"`;
  const pane = render("pt");
  await pane.search(typed);
  await pane.answer();
  expect(pane.empty()).toBe(`Nada encontrado para “${typed}”`);
  expect(document.querySelector("[data-room-search] ol > li b")).toBeNull();
});

test("while the next search waits for the server, the line never shows the new words", async () => {
  const pane = render("pt");
  await pane.search("boleto");
  await pane.answer();
  expect(pane.empty()).toBe("Nada encontrado para “boleto”");
  await pane.search("contrato");
  expect(pane.empty() ?? "").not.toContain("contrato");
  await pane.answer();
  expect(pane.empty()).toBe("Nada encontrado para “contrato”");
});

test("a long term wraps on two lines at most, then an ellipsis", async () => {
  const pane = render("pt");
  await pane.search("a".repeat(400));
  await pane.answer();
  const row = document.querySelector<HTMLElement>("[data-room-search] ol > li");
  const text = row?.querySelector(".line-clamp-2") ?? null;
  expect(text?.classList.contains("break-words")).toBe(true);
  expect(text?.textContent).toBe(`Nada encontrado para “${"a".repeat(400)}”`);
});
