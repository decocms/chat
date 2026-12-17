// Source component tests only: no Worker, browser process, database or OAuth grant is fabricated here.
import { afterEach, expect, test } from "bun:test";
import { plugin } from "bun";
import { readFileSync } from "node:fs";
import { compile, compileModule } from "svelte/compiler";
import { Window } from "happy-dom";
import { get } from "svelte/store";
import type { Room, Attachment } from "../shared/room";
import { createSideFileSession } from "../web/features/file-viewer/side";
import { createFileViewer } from "../web/features/file-viewer/session";
const environment = new Window({
  url: "https://deco-chat.test/b/aaaaaa",
});
// One environment boundary: Svelte sees the same Happy DOM constructors as the mounted DOM nodes.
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
  "HTMLFormElement",
  "HTMLAnchorElement",
  "HTMLMediaElement",
  "HTMLSelectElement",
  "HTMLTextAreaElement",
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
  "FormData",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "sessionStorage",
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
  name: "file-viewer-components",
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
const { default: FileViewer } =
  await import("../web/features/file-viewer/FileViewer.svelte");
const { default: SideFilePanel } =
  await import("../web/features/file-viewer/SideFilePanel.svelte");
const file = (id: string, ts = 1): Attachment => ({
  id,
  name: "report.md",
  type: "text/markdown",
  size: 2,
  ts,
  author: "a",
});
const room = (files: Attachment[]): Room => ({
  id: "aaaaaa",
  me: "a",
  members: ["a"],
  book: { title: "Room", owner: "a" },
  messages: [],
  epics: [],
  online: [],
  suggestions: [],
  typing: {},
  files,
  filesAll: true,
});
const instances: ReturnType<typeof mount>[] = [];
const owners: ReturnType<typeof createFileViewer>[] = [];
afterEach(() => {
  for (const owner of owners.splice(0)) owner.dispose();
  for (const instance of instances.splice(0))
    flushSync(() => {
      void unmount(instance);
    });
  document.body.replaceChildren();
  window.history.replaceState(null, "", "/b/aaaaaa");
});
async function settle() {
  for (let i = 0; i < 8; i++) {
    await Promise.resolve();
    flushSync();
    await tick();
  }
  flushSync();
}
async function render(csv?: string) {
  const owner = createFileViewer({
    href: () => location.href,
    state: () => window.history.state,
    history: window.history,
    api: {
      probe: async () => ({ type: "text/plain", size: 2 }),
      text: async (target) => ({
        metadata: { type: "text/plain" },
        text: csv ?? (target.id === "aa" ? "old preview" : "new preview"),
        truncated: false,
      }),
    },
  });
  owners.push(owner);
  const files = [file("aa"), file("bb", 2)];
  if (csv !== undefined)
    for (const file of files) {
      file.name = "report.csv";
      file.type = "text/csv";
    }
  owner.sync(room(files), async () => ({ ok: true }));
  const target = document.createElement("div");
  document.body.append(target);
  instances.push(
    flushSync(() =>
      mount(FileViewer, {
        target,
        props: {
          controller: owner,
          lang: "en",
          actions: { navigate: () => {}, openFile: () => {} },
        },
      }),
    ),
  );
  owner.open({ roomId: "aaaaaa", id: "aa" });
  await settle();
  return owner;
}
/** Opens a Studio Select from its trigger and picks one option, as a mouse does. */
function choose(trigger: Element, value: string) {
  trigger.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      cancelable: true,
      button: 0,
      pointerType: "mouse",
    }),
  );
  flushSync();
  const list = document.getElementById(
    trigger.getAttribute("aria-controls") ?? "",
  );
  const option = [
    ...(list?.querySelectorAll<HTMLElement>("[data-slot=select-item]") ?? []),
  ].find((item) => item.dataset.value === value);
  if (!option) throw new Error(`Missing select option: ${value}`);
  option.dispatchEvent(
    new PointerEvent("pointerup", {
      bubbles: true,
      cancelable: true,
      button: 0,
      pointerType: "mouse",
    }),
  );
  flushSync();
}
test("viewer renders safe Markdown, changes exact version and disconnects old controls", async () => {
  const owner = await render();
  const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
  expect(dialog.textContent).toContain("old preview");
  const oldSelect = dialog.querySelector<HTMLElement>(
    "[data-file-version-target]",
  )!;
  choose(oldSelect, "bb");
  await settle();
  expect(dialog.textContent).toContain("new preview");
  expect(
    document.querySelector("[data-file-id]")?.getAttribute("data-file-id"),
  ).toBe("bb");
  owner.closeNavigation();
  await settle();
  expect(oldSelect.isConnected).toBe(false);
  oldSelect.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      cancelable: true,
      button: 0,
      pointerType: "mouse",
    }),
  );
  await settle();
  // The closed dialog keeps the file while it animates out (Gimenes #5629), then goes.
  for (let i = 0; i < 60 && document.querySelector("[data-file-viewer]"); i++)
    await new Promise((done) => setTimeout(done, 50));
  expect(document.querySelector("[data-file-viewer]")).toBeNull();
});
test("component-only unmount closes the owner and invalidates late media callbacks", async () => {
  const owner = await render();
  const ticket = get(owner.state).content!.operation;
  const instance = instances.pop()!;
  flushSync(() => {
    void unmount(instance);
  });
  await settle();
  owner.mediaError(ticket);
  expect(get(owner.state).open).toBe(false);
  expect(get(owner.state).error).toBe("");
});

test("CSV pagination bounds active cells and reports omitted parsed columns with original link", async () => {
  const csv = Array.from({ length: 45 }, (_, row) =>
    Array.from({ length: 60 }, (_, column) => `${row}:${column}`).join(","),
  ).join("\n");
  await render(csv);
  expect(
    document.querySelectorAll("[data-file-viewer] th, [data-file-viewer] td")
      .length,
  ).toBe(1000);
  expect(document.querySelector("[data-file-viewer]")?.textContent).toContain(
    "Preview shortened",
  );
  const next = [...document.querySelectorAll("[data-file-viewer] button")].find(
    (button) => button.textContent?.trim() === "Next rows",
  );
  expect(next).toBeInstanceOf(HTMLButtonElement);
  if (!(next instanceof HTMLButtonElement))
    throw new Error("CSV next-page control is missing");
  next.click();
  await settle();
  expect(document.querySelector("[data-file-viewer] th")?.textContent).toBe(
    "0:0",
  );
  expect(document.querySelector("[data-file-viewer] td")?.textContent).toBe(
    "20:0",
  );
  expect(
    document.querySelectorAll("[data-file-viewer] th, [data-file-viewer] td")
      .length,
  ).toBe(1000);
  expect(
    // "Open in a new tab" sits in the title bar now, next to the version picker.
    document.querySelector('[role="dialog"] a[target="_blank"]'),
  ).not.toBeNull();
});

test("beside-chat pane follows versions and keeps a picked version; Expand replaces the fullscreen dialog", async () => {
  const owner = createFileViewer({
    href: () => location.href,
    state: () => window.history.state,
    history: window.history,
    embedded: true,
    api: {
      probe: async () => ({ type: "text/plain", size: 2 }),
      text: async (target) => ({
        metadata: { type: "text/plain" },
        text: "version " + target.id,
        truncated: false,
      }),
    },
  });
  owners.push(owner);
  const side = createSideFileSession(owner, {
    current: () => true,
    changed() {},
  });
  const request: import("../web/app/roomConnection").RequestRoomCommand =
    async () => ({ ok: true });
  side.sync(room([file("aa")]), request);
  side.open(file("aa"));
  const target = document.createElement("div");
  document.body.append(target);
  const full: string[] = [];
  const before = window.history.length;
  instances.push(
    flushSync(() =>
      mount(SideFilePanel, {
        target,
        props: {
          owner: side,
          lang: "en",
          current: () => true,
          actions: { navigate() {}, openFile() {} },
          fullscreen: (id: string) => full.push(id),
          close: () => side.close(),
        },
      }),
    ),
  );
  await settle();
  expect(target.textContent).toContain("version aa");
  expect(target.querySelector("[role=dialog]")).toBeNull();
  // Beside the chat, Expand (the pane takes the room) replaces the fullscreen dialog.
  expect(target.querySelector("[data-file-expand]") !== null).toBe(true);
  side.sync(room([file("bb", 2), file("aa")]), request);
  await settle();
  expect(target.textContent).toContain("version bb");
  expect(full).toEqual([]);
  choose(target.querySelector("[data-file-version-target]")!, "aa");
  await settle();
  side.sync(room([file("cc", 3), file("bb", 2), file("aa")]), request);
  await settle();
  expect(target.textContent).toContain("version aa");
  expect(side.target()?.follow).toBe(false);
  expect(window.history.length).toBe(before);
  const close = [...target.querySelectorAll("button")].find(
    (button) => button.getAttribute("aria-label") === "Close",
  )!;
  close.click();
  await settle();
  expect(target.querySelector("[data-side-file]")).toBeNull();
  side.dispose();
});

/** Mounts the beside-chat pane on one file, with a fake read API that counts the text reads. */
async function renderSide(attachment: Attachment, body: string) {
  const reads: string[] = [];
  const owner = createFileViewer({
    href: () => location.href,
    state: () => window.history.state,
    history: window.history,
    embedded: true,
    api: {
      probe: async () => ({ type: attachment.type, size: attachment.size }),
      text: async (target) => {
        reads.push(target.id);
        return {
          metadata: { type: attachment.type },
          text: body,
          truncated: false,
        };
      },
    },
  });
  owners.push(owner);
  // Happy DOM has no server to load a frame from, and reports each frame as a media error.
  owner.mediaError = () => {};
  const side = createSideFileSession(owner, {
    current: () => true,
    changed() {},
  });
  side.sync(room([attachment]), async () => ({ ok: true }));
  side.open(attachment);
  const target = document.createElement("div");
  document.body.append(target);
  instances.push(
    flushSync(() =>
      mount(SideFilePanel, {
        target,
        props: {
          owner: side,
          lang: "pt",
          current: () => true,
          actions: { navigate() {}, openFile() {} },
          fullscreen() {},
          close: () => side.close(),
        },
      }),
    ),
  );
  await settle();
  return { target, reads, side };
}
function pick(target: Element, label: string) {
  const item = [
    ...target.querySelectorAll<HTMLButtonElement>(
      "[data-file-source-toggle] [data-slot=toggle-group-item]",
    ),
  ].find((button) => button.textContent?.trim() === label);
  if (!item) throw new Error(`Missing toggle option: ${label}`);
  item.click();
  flushSync();
}

test("HTML opens drawn in a sandboxed frame that fills the pane, with no Renderizado | Código toggle", async () => {
  const { sourceMode } = await import("../web/features/file-viewer/sourceMode");
  // Even with Código as the last choice, HTML is never shown as source.
  sourceMode.set("code");
  const page = "<!doctype html><h1>Oi</h1>";
  const { target, reads, side } = await renderSide(
    { ...file("aa"), name: "page.html", type: "text/html", size: page.length },
    page,
  );
  const frame = target.querySelector("iframe")!;
  expect(frame).not.toBeNull();
  // allow-scripts alone: never with allow-same-origin, so the page cannot reach the app's session.
  expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
  expect(frame.className).toContain("flex-1");
  expect(target.querySelector("[data-file-source-toggle]")).toBeNull();
  expect(target.querySelector("[data-file-source]")).toBeNull();
  expect(reads).toEqual([]);
  side.dispose();
  sourceMode.set("rendered");
});

test("Markdown opens formatted; the last choice (Código) holds for the next file and the session", async () => {
  const { sourceMode } = await import("../web/features/file-viewer/sourceMode");
  sourceMode.set("rendered");
  const text = "# Título\n\n**forte**";
  // The switch sends the `file_source_mode` event: the room and the mode, never the text.
  const sent: { url: string; body: unknown }[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    sent.push({ url: String(input), body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify({ ok: true }), {
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  const first = await renderSide(file("aa"), text);
  expect(first.target.querySelector("h1")?.textContent).toContain("Título");
  expect(first.target.querySelector("[data-file-source]")).toBeNull();
  expect(first.reads).toEqual(["aa"]);
  pick(first.target, "Código");
  await settle();
  expect(first.target.querySelector("[data-file-source]")?.textContent).toBe(
    text,
  );
  expect(first.target.querySelector("h1")).toBeNull();
  // Código reuses the text already read: no second read.
  expect(first.reads).toEqual(["aa"]);
  // A click on the chosen option changes nothing and sends no second event.
  pick(first.target, "Código");
  await settle();
  globalThis.fetch = realFetch;
  expect(sent).toEqual([
    {
      url: expect.stringContaining("/api/books/aaaaaa/file-source"),
      body: { mode: "code" },
    },
  ]);
  expect(sessionStorage.getItem("deco-chat:file-source-mode")).toBe("code");
  first.side.dispose();
  const second = await renderSide(file("bb"), text);
  expect(second.target.querySelector("[data-file-source]")).not.toBeNull();
  second.side.dispose();
  sourceMode.set("rendered");
});

test("other files get no Renderizado | Código toggle", async () => {
  const { target, side } = await renderSide(
    { ...file("aa"), name: "notes.txt", type: "text/plain" },
    "plain",
  );
  expect(target.querySelector("[data-file-source-toggle]")).toBeNull();
  expect(target.textContent).toContain("plain");
  side.dispose();
});

test("every kind of file opens in the one full-screen StageDialog; frames fill it, text sits on its own panel", async () => {
  const files: Attachment[] = [
    { ...file("ab"), name: "shot.png", type: "image/png" },
    { ...file("cd"), name: "doc.pdf", type: "application/pdf" },
    { ...file("ef"), name: "page.html", type: "text/html" },
    { ...file("a1"), name: "notes.md", type: "text/markdown" },
    { ...file("a2"), name: "notes.txt", type: "text/plain" },
    { ...file("a3"), name: "table.csv", type: "text/csv" },
    { ...file("a4"), name: "voice.mp3", type: "audio/mpeg" },
    { ...file("a5"), name: "archive.zip", type: "application/zip" },
  ];
  const framed = ["ab", "cd", "ef"];
  const owner = createFileViewer({
    href: () => location.href,
    state: () => window.history.state,
    history: window.history,
    api: {
      probe: async (target) => ({
        type: files.find((file) => file.id === target.id)!.type,
        size: 2,
      }),
      text: async (target) => ({
        metadata: { type: files.find((file) => file.id === target.id)!.type },
        text: target.id === "a3" ? "a,b\n1,2" : "# Body " + target.id,
        truncated: false,
      }),
    },
  });
  owners.push(owner);
  // Happy DOM has no server to load media from, and reports each as a media error.
  owner.mediaError = () => {};
  owner.sync(room(files), async () => ({ ok: true }));
  const target = document.createElement("div");
  document.body.append(target);
  instances.push(
    flushSync(() =>
      mount(FileViewer, {
        target,
        props: {
          controller: owner,
          lang: "en",
          actions: { navigate: () => {}, openFile: () => {} },
        },
      }),
    ),
  );
  const surfaces: string[] = [];
  for (const { id } of files) {
    owner.open({ roomId: "aaaaaa", id });
    await settle();
    const dialog = document.querySelector<HTMLElement>(
      '[role="dialog"][data-stage]',
    );
    // The same StageDialog: the solid dark stage, never the translucent glass dialog.
    expect(dialog).not.toBeNull();
    expect(dialog!.hasAttribute("data-file-stage")).toBe(true);
    expect(dialog!.className).toContain("bg-call-stage");
    expect(dialog!.className).not.toContain("bg-glass");
    surfaces.push(dialog!.className);
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    expect(
      dialog!.querySelector("[data-file-viewer]")!.getAttribute("data-file-id"),
    ).toBe(id);
    // Light content (text, Markdown, CSV, audio, a download) keeps its own readable surface on the dark stage.
    const panel = dialog!.querySelector<HTMLElement>("[data-file-viewer]")!;
    expect(panel.className.includes("bg-background")).toBe(
      !framed.includes(id),
    );
    expect(panel.className.includes("text-foreground")).toBe(
      !framed.includes(id),
    );
    if (id === "ef") {
      const frame = dialog!.querySelector("iframe")!;
      expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
      expect(frame.className).toContain("flex-1");
      expect(frame.className).not.toContain("70dvh");
    }
    if (id === "a1")
      expect(dialog!.querySelector("h1")?.textContent).toContain("Body a1");
    if (id === "a3") expect(dialog!.querySelectorAll("td")).toHaveLength(2);
    if (id === "a4") expect(dialog!.querySelector("audio")).not.toBeNull();
    if (id === "a5") expect(dialog!.textContent).toContain("Download");
  }
  expect(new Set(surfaces).size).toBe(1);
});
