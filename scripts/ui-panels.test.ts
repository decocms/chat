import { createRoomMutations } from "../web/features/room-sidebar/session";
import type { NoticeAction } from "../web/features/room-sidebar/threadActions";
import { createFileChipIndex } from "../web/features/rich-text/fileIndex";
import {
  createDocumentDrafts,
  createDocumentSession,
} from "../web/features/documents/session";
import type { DocumentProps } from "../web/features/documents/types";
import { afterEach, describe, expect, test } from "bun:test";
import { plugin } from "bun";
import type { Component, ComponentProps } from "svelte";
import { get, writable } from "svelte/store";
import { readFileSync } from "node:fs";
import { compile, compileModule } from "svelte/compiler";
import { Window as HappyDOMWindow } from "happy-dom";
import type { Room } from "../web/app/roomStore";
import type { AgentsResult } from "../shared/schemas";
import type { CallApi } from "../web/features/call/callApi";
import type { ChatProps } from "../web/app/chatTypes";
import type { CommandOutcome, RoomCommand } from "../shared/commands";
import type { PanelBridge, PanelProps } from "../web/app/panels";
import type { SidebarProps } from "../web/app/sidebar";
import {
  disposePinsSession,
  requestPinnedFiles,
  syncPinsSession,
} from "../web/features/pins/session";
import { createFilesSession } from "../web/features/files/session";
import type { FilesProps } from "../web/features/files/types";
import type { PeopleAction } from "../web/features/people/model";
import { createComposerDrafts } from "../web/features/composer/drafts";
import {
  loadEmojiCatalog,
  resetEmojiCatalog,
} from "../web/features/composer/emojiCatalog";
import { EMOJI } from "../shared/emoji";
import { editingMessage, startEditing } from "../web/features/chat/editing";
import { appFocusRequest } from "../web/features/room-layout/focus";

// Compile the real components, then run their DOM events with the browser Svelte
// runtime. Run with: bun test --conditions=browser scripts/ui-panels.test.ts
// Happy DOM implements the browser surface used by Svelte, but its declarations
// carry different Event/Element brands. Adapt once at the test environment boundary;
// component props, DOM queries and event calls below use standard browser types.
const window = new HappyDOMWindow({
  url: "http://localhost/",
}) as unknown as Window & typeof globalThis;
for (const key of [
  "window",
  "document",
  "navigator",
  "location",
  "Node",
  "Element",
  "HTMLElement",
  "HTMLInputElement",
  "HTMLButtonElement",
  "HTMLIFrameElement",
  "HTMLFormElement",
  "HTMLAnchorElement",
  "HTMLImageElement",
  "Image",
  "HTMLMediaElement",
  "Image",
  "HTMLSelectElement",
  "HTMLTextAreaElement",
  "SVGElement",
  "DocumentFragment",
  "Text",
  "Comment",
  "MutationObserver",
  "DOMRect",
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
  const value = key === "window" ? window : Reflect.get(window, key);
  Object.defineProperty(globalThis, key, {
    value:
      [
        "getComputedStyle",
        "requestAnimationFrame",
        "cancelAnimationFrame",
      ].includes(key) && typeof value === "function"
        ? value.bind(window)
        : value,
    configurable: true,
    writable: true,
  });
}
plugin({
  name: "svelte-panel-tests",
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
const { flushSync, tick, mount, unmount, createRawSnippet } =
  await import("svelte");
const { default: AccountPanel } =
  await import("../web/features/account/AccountPanel.svelte");
const { default: SuggestionPreviewHarness } =
  await import("./suggestion-preview-harness.svelte");
const { mountView, dismissDialogs } = await import("./ui-panel-mount");
const { default: People } =
  await import("../web/features/people/People.svelte");
const { default: PeopleView } = await import("./UiPanelView.svelte");
const vb: PanelBridge = {
  t: (s, vars) =>
    s.replace(/\{(\w+)\}/g, (_, key) => String(vars?.[key] ?? "")),
  ago: () => "agora",
  name: (email) => email,
  avatarVersion: () => undefined,
  locale: "en-US",
};
const fixture = (): Room => ({
  id: "r",
  me: "me@test",
  book: { title: "Room", owner: "me@test" },
  members: ["me@test", "you@test"],
  online: [],
  messages: [],
  typing: {},
  suggestions: [],
  epics: [
    {
      id: "e",
      title: "Epic",
      tasks: [
        {
          id: "t",
          title: "Original title",
          done: false,
          status: "todo",
          owner: "me@test",
        },
      ],
    },
  ],
});
const active: { destroy(): void }[] = [];
const originalFetch = globalThis.fetch;
const originalClipboardWrite = window.navigator.clipboard.writeText;
const peopleCleanups: (() => void)[] = [];
afterEach(() => {
  globalThis.fetch = originalFetch;
  window.navigator.clipboard.writeText = originalClipboardWrite;
  for (const destroy of peopleCleanups.splice(0)) destroy();
  for (const c of active.splice(0)) c.destroy();
  window.document.body.innerHTML = "";
  window.localStorage.clear();
});
async function expectInteractiveReady(target: HTMLElement) {
  for (let frame = 0; frame < 20; frame++) {
    if (
      target.querySelector('[data-interactive-state="ready"]') &&
      !target.querySelector(
        '[data-interactive-state]:not([data-interactive-state="ready"])',
      )
    )
      return;
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
    flushSync();
    await tick();
  }
  expect(
    target.querySelectorAll(
      '[data-interactive-state]:not([data-interactive-state="ready"])',
    ),
  ).toHaveLength(0);
  expect(
    target.querySelector('[data-interactive-state="ready"]') !== null,
  ).toBe(true);
}
// Poll actual DOM state and report identity as a boolean, avoiding huge DOM graphs.
async function expectFocusedAfterUpdates(expected: Element | null) {
  expect(expected instanceof HTMLElement).toBe(true);
  // ACK, canonical reconciliation and Svelte's scheduled focus settle separately.
  // Always cross a frame, including when checking that intervening focus stays put.
  for (let frame = 0; frame < 10; frame++) {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
    flushSync();
    await tick();
    if (document.activeElement === expected) break;
  }
  expect(document.activeElement === expected).toBe(true);
}
// Bits retains closed content until its exit-animation frame completes.
async function expectAlertDialogClosed() {
  for (let frame = 0; frame < 10; frame++) {
    if (!document.querySelector('[role="alertdialog"]')) break;
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
    flushSync();
    await tick();
  }
  expect(document.querySelector('[role="alertdialog"]') === null).toBe(true);
}

function render(
  kind: "tasks" | "files" | "reminders" | "decisions",
  room: Room,
  extra: Partial<PanelProps & FilesProps> = {},
) {
  const target = window.document.createElement("div");
  window.document.body.append(target);
  const events: RoomCommand[] = [];
  const filesSession = createFilesSession(room.id);
  const props = {
    room,
    thread: "e",
    vb,
    send: (event: RoomCommand) => {
      events.push(event);
      return true;
    },
    request: async (event: RoomCommand) => {
      events.push(event);
      return { ok: true } as const;
    },
    ...(kind === "files"
      ? {
          session: filesSession,
          onfolderchange: () => {},
          onopenfile: () => {},
        }
      : {}),
    ...extra,
  };
  const view = mountView(kind, target, props);
  active.push(view);
  flushSync();
  return {
    target,
    events,
    destroy() {
      active.splice(active.indexOf(view), 1);
      view.destroy();
    },
    update(next: Room, thread = props.thread) {
      view.update({ ...props, room: next, thread });
    },
  };
}
/** "Convidar pessoas" (or the People header's "+") opens the invite modal, portaled on document.body. */
function openInvite(target: ParentNode) {
  const toggle = target.querySelector<HTMLButtonElement>(
    "[data-invite-toggle]",
  );
  if (!toggle) return;
  toggle.click();
  flushSync();
}

function change(el: Element) {
  el.dispatchEvent(new window.Event("change", { bubbles: true }));
  flushSync();
}
const selectTrigger = "[data-slot=select-trigger]";
/** Opens a Studio Select from its trigger and picks one option, as a mouse does. */
function choose(trigger: Element, value: string) {
  trigger.dispatchEvent(
    new window.PointerEvent("pointerdown", {
      bubbles: true,
      cancelable: true,
      button: 0,
      pointerType: "mouse",
    }),
  );
  flushSync();
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
  const list = window.document.getElementById(
    trigger.getAttribute("aria-controls") ?? "",
  );
  const option = [
    ...(list?.querySelectorAll<HTMLElement>("[data-slot=select-item]") ?? []),
  ].find((item) => item.dataset.value === value);
  if (!option) throw new Error(`Missing select option: ${value}`);
  option.dispatchEvent(
    new window.PointerEvent("pointerup", {
      bubbles: true,
      cancelable: true,
      button: 0,
      pointerType: "mouse",
    }),
  );
  flushSync();
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
}
/** Opens a Studio dropdown from its trigger, as a mouse does, and returns its item named `name`. */
function menuItem(trigger: Element, name: string) {
  trigger.dispatchEvent(
    new window.PointerEvent("pointerdown", {
      bubbles: true,
      cancelable: true,
      button: 0,
      pointerType: "mouse",
    }),
  );
  flushSync();
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
  const item = [
    ...window.document.querySelectorAll<HTMLElement>("[role=menuitem]"),
  ].find((el) => el.textContent?.trim() === name);
  if (!item) throw new Error(`Missing menu item: ${name}`);
  return item;
}
/** The label a closed Studio Select shows for its committed value. */
const shown = (trigger: Element) =>
  trigger.querySelector("[data-slot=select-value]")?.textContent?.trim();

/** A field the person moved to (outside the threads list): a focus restore must not take it away. */
function otherField(target: HTMLElement) {
  const field = document.createElement("input");
  target.append(field);
  return field;
}

/** The chat's hover toolbar mounts on the first pointer in a message (web/features/chat/Message.svelte). */
/** One action of a hovered message: in its toolbar, or else in its ⋯ menu (opened here). */
async function messageAction(target: HTMLElement, id: number, attr: string) {
  const inBar = target.querySelector<HTMLElement>(
    `#m${id} [data-message-toolbar] [${attr}]`,
  );
  if (inBar) return inBar;
  await openMessageMenu(target, id);
  return document.querySelector<HTMLElement>(
    `[data-message-menu="${id}"] [${attr}]`,
  );
}
async function openMessageMenu(target: HTMLElement, id: number) {
  if (document.querySelector(`[data-message-menu="${id}"]`)) return;
  const more = target.querySelector<HTMLElement>(
    `#m${id} [data-more-actions="${id}"]`,
  );
  if (!more) return;
  more.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      button: 0,
      pointerType: "mouse",
    }),
  );
  flushSync();
  await tick();
  flushSync();
}
function hoverMessages(target: HTMLElement) {
  for (const row of target.querySelectorAll("[data-chat-message]"))
    row.dispatchEvent(new PointerEvent("pointerenter"));
  flushSync();
}

test("a copy across messages reads as WhatsApp's; inside one message's text the browser copies (Gimenes #3955)", async () => {
  const { selectedMessages, transcriptText } =
    await import("../web/features/chat/clipboard");
  const root = window.document.createElement("section");
  root.innerHTML =
    '<article data-chat-message="1"><div data-message-avatar>✻</div><div data-message-head>Ana</div><div data-rich-content><p id="a">first line</p></div></article>' +
    '<article data-chat-message="2"><div data-message-head>Bia</div><div data-rich-content><p id="b">second</p></div></article>';
  window.document.body.append(root);
  const range = (from: Node, to: Node) => {
    const r = window.document.createRange();
    r.setStart(from, 0);
    r.setEnd(to, 1);
    return r as unknown as Range;
  };
  const a = root.querySelector("#a")!.firstChild!;
  const b = root.querySelector("#b")!.firstChild!;
  const ids = (r: Range) =>
    selectedMessages(r, root as unknown as Element)?.map((m) => m.id) ?? null;
  expect(ids(range(a, a))).toBe(null);
  expect(ids(range(a, b))).toEqual(["1", "2"]);
  const head = root.querySelector("[data-message-head]")!.firstChild!;
  expect(ids(range(head, a))).toEqual(["1"]);
  expect(selectedMessages(range(head, a), root as unknown as Element)).toEqual([
    { id: "1", text: "f", whole: false, head: true },
  ]);
  expect(
    transcriptText([
      { when: "14:02, 23/11/2026", who: "Ana", text: "first line\nmore " },
      { when: "14:03, 23/11/2026", who: "Bia", text: "  " },
      { when: "14:04, 23/11/2026", who: "Claude de Bia", text: "second" },
    ]),
  ).toBe(
    "[14:02, 23/11/2026] Ana: first line\nmore\n[14:04, 23/11/2026] Claude de Bia: second",
  );
  root.remove();
});

describe("room panels", () => {
  test("tasks send canonical toggles, assignment and rename without flag text entering title", () => {
    const room = fixture();
    room.epics[0].tasks[0].flags = ["review note"];
    const { target, events } = render("tasks", room);
    const checkbox = target.querySelector<HTMLElement>("[role=checkbox]")!;
    expect(checkbox.getAttribute("aria-checked")).toBe("false");
    checkbox.dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    flushSync();
    expect(checkbox.getAttribute("aria-checked")).toBe("false");
    const owner = target.querySelector("[data-owner]")!;
    expect(shown(owner)).toBe("você");
    choose(owner, "you@test");
    target.querySelector<HTMLElement>("[data-task-title]")!.click();
    flushSync();
    const edit = target.querySelector<HTMLInputElement>("[data-task-edit]")!;
    expect(edit.value).toBe("Original title");
    edit.value = "New title";
    edit.dispatchEvent(new window.Event("input", { bubbles: true }));
    edit.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );
    flushSync();
    expect(events).toEqual([
      { t: "task.toggle", id: "t" },
      { t: "task.assign", id: "t", owner: "you@test" },
      { t: "task.rename", id: "t", title: "New title" },
    ]);
  }, 30_000);
  test("an epic's task list shows only once it has tasks, with no field to add one (Gimenes #3957, Gui #11950)", () => {
    const empty = fixture();
    empty.epics[0].tasks = [];
    expect(render("tasks", empty).target.querySelector("section")).toBe(null);
    const one = render("tasks", fixture()).target;
    expect(one.querySelector("form")).toBe(null);
    expect(
      one.querySelector("[data-task-progress]")?.getAttribute("aria-valuetext"),
    ).toBe("0/1");
  });
  test("active task edits stay in their room/thread scope", () => {
    const room = fixture();
    room.epics.push({
      id: "other",
      title: "Other epic",
      tasks: [
        { id: "other-task", title: "Other task", done: false, status: "todo" },
      ],
    });
    const { target, events, update } = render("tasks", room);
    target.querySelector<HTMLElement>("[data-task-title]")!.click();
    flushSync();
    update({ ...room });
    expect(target.querySelector("[data-task-edit]")).not.toBeNull();
    update(room, "other");
    expect(target.querySelector("[data-task-edit]")).toBeNull();
    expect(events).toEqual([]);
  }, 30_000);
  test("task commands retain edits and controls when disconnected", () => {
    const { target, events } = render("tasks", fixture(), {
      send: () => false,
    });
    const owner = target.querySelector("[data-owner]")!;
    choose(owner, "you@test");
    expect(shown(owner)).toBe("você");
    expect(target.querySelector('[role="alert"]')?.textContent).toContain(
      "Não deu pra enviar agora",
    );
    target.querySelector<HTMLElement>("[data-task-title]")!.click();
    flushSync();
    const edit = target.querySelector<HTMLInputElement>("[data-task-edit]")!;
    edit.value = "Keep this rename";
    edit.dispatchEvent(new window.Event("input", { bubbles: true }));
    edit.dispatchEvent(
      new window.KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      }),
    );
    flushSync();
    expect(
      target.querySelector<HTMLInputElement>("[data-task-edit]")?.value,
    ).toBe("Keep this rename");
    expect(events).toEqual([]);
  }, 30_000);
  test("task due dialog saves typed assignments and tears down before native modal handoff", async () => {
    const room = fixture();
    const { target, events, update } = render("tasks", room);
    target.querySelector<HTMLElement>("[data-due]")!.click();
    flushSync();
    await tick();
    const dialog = window.document.querySelector('[role="dialog"]')!;
    expect(dialog).not.toBeNull();
    const input = dialog.querySelector<HTMLInputElement>("input")!;
    input.value = "Friday";
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
    dialog
      .querySelector("form")!
      .dispatchEvent(
        new window.Event("submit", { bubbles: true, cancelable: true }),
      );
    flushSync();
    await tick();
    expect(events).toEqual([{ t: "task.assign", id: "t", due: "Friday" }]);
    expect(window.document.querySelector('[role="dialog"]')).toBeNull();
    room.epics[0].tasks[0].due = "Friday";
    update({ ...room });
    target.querySelector<HTMLElement>("[data-due]")!.click();
    flushSync();
    await tick();
    expect(
      window.document.querySelector<HTMLInputElement>('[role="dialog"] input')
        ?.value,
    ).toBe("Friday");
    dismissDialogs();
    await tick();
    expect(window.document.querySelector('[role="dialog"]')).toBeNull();
    target.querySelector<HTMLElement>("[data-due]")!.click();
    flushSync();
    await tick();
    update({ ...room, epics: [{ ...room.epics[0], tasks: [] }] });
    await tick();
    expect(window.document.querySelector('[role="dialog"]')).toBeNull();
    expect(events).toHaveLength(1);
  }, 30_000);
  test("files group versions in folders, filter and send pin events", () => {
    const room = fixture();
    room.files = [
      {
        id: "new",
        name: "docs/note.md",
        type: "text/markdown",
        author: "me@test",
        ts: 2,
        size: 40,
      },
      {
        id: "old",
        name: "docs/note.md",
        type: "text/markdown",
        author: "me@test",
        ts: 1,
        size: 20,
      },
      {
        id: "img",
        name: "photo.png",
        type: "image/png",
        author: "me@test",
        ts: 3,
        size: 100,
      },
    ];
    const { target, events } = render("files", room);
    target.querySelector<HTMLElement>("[data-fdir=docs]")!.click();
    flushSync();
    expect(target.querySelectorAll("[data-file-id]").length).toBe(1);
    expect(target.textContent).toContain("2 versões");
    target
      .querySelector<HTMLElement>('[data-file-id="new"] button[aria-pressed]')!
      .click();
    expect(events).toEqual([{ t: "pin.add", kind: "file", ref: "new" }]);
    target.querySelector<HTMLElement>("[data-fkind=img]")!.click();
    flushSync();
    expect(target.querySelectorAll("[data-file-id]").length).toBe(1);
    expect(
      target.querySelector("[data-file-id]")?.getAttribute("data-file-id"),
    ).toBe("img");
  }, 30_000);

  test("shared switch keeps default local updates and rejects them only in controlled mode", async () => {
    const Switch = (await import("../web/lib/studio/Switch.svelte")).default;
    for (const controlled of [false, true]) {
      const target = document.createElement("div");
      document.body.append(target);
      const desired: boolean[] = [];
      // Controlled callers bind a getter that keeps the canonical value and a setter that only asks for the change.
      const props = controlled
        ? {
            get checked() {
              return true;
            },
            set checked(value: boolean) {
              desired.push(value);
            },
          }
        : {
            checked: true,
            onCheckedChange: (value: boolean) => desired.push(value),
          };
      const instance = flushSync(() => mount(Switch, { target, props }));
      try {
        const control =
          target.querySelector<HTMLButtonElement>("[role=switch]")!;
        flushSync(() => control.click());
        expect(control.getAttribute("aria-checked")).toBe(String(controlled));
        expect(control.getAttribute("data-state")).toBe(
          controlled ? "checked" : "unchecked",
        );
        expect(desired).toEqual([false]);
      } finally {
        await unmount(instance);
        target.remove();
      }
    }
  }, 30_000);
  test("account row: you in the user center (or a phone's top bar) is a link to your settings page", async () => {
    const { default: AccountRow } =
      await import("../web/features/app-navigation/AccountRow.svelte");
    const me = {
      email: "ana@example.test",
      name: "Ana",
      avatar: null,
    } as unknown as import("../shared/schemas").MeResult;
    for (const row of [true, false]) {
      const target = document.createElement("div");
      document.body.append(target);
      const instance = flushSync(() =>
        mount(AccountRow, { target, props: { me, row, current: !row } }),
      );
      try {
        const link = target.querySelector<HTMLAnchorElement>(
          "a[data-account-row]",
        );
        expect(link?.getAttribute("href")).toBe("/settings");
        // The shell follows data-nav links in place (no reload).
        expect(link?.hasAttribute("data-nav")).toBe(true);
        expect(link?.getAttribute("aria-label")).toBe("Ana");
        expect(link?.getAttribute("aria-current")).toBe(row ? null : "page");
        expect(target.textContent?.includes("Ana")).toBe(row);
        expect(target.querySelector("[data-user-menu]")).toBeNull();
      } finally {
        await unmount(instance);
        target.remove();
      }
    }
  });
  test("one avatar language: people are round beam faces, agents square marks, rooms marble tiles", async () => {
    const { default: Avatar } =
      await import("../web/lib/components/Avatar.svelte");
    const { default: RoomTile } =
      await import("../web/features/home/RoomTile.svelte");
    const { beam, marble } = await import("../web/lib/components/boring");
    const classes = (el: Element | null | undefined) =>
      (el?.getAttribute("class") ?? "").split(/\s+/);
    const cases: [Component<any>, Record<string, unknown>][] = [
      [
        Avatar,
        {
          subject: { kind: "person", email: "ana@test.com" },
          size: "xs",
          "data-avatar": "person",
        },
      ],
      [
        Avatar,
        {
          subject: { kind: "person", email: "ana@test.com" },
          size: "2xs",
          "data-avatar": "person",
        },
      ],
      [
        Avatar,
        { subject: { kind: "agent", mark: "✻" }, size: "sm", tint: false },
      ],
      [
        Avatar,
        {
          subject: { kind: "agent", via: "codex" },
          size: "2xs",
          class: "text-success",
        },
      ],
      [
        Avatar,
        {
          subject: { kind: "agent", via: "gemini-3-pro" },
          size: "xs",
          tint: true,
        },
      ],
      [
        RoomTile,
        {
          room: {
            id: "r1",
            title: "Room",
            last_human_id: 0,
            last_agent_id: 0,
            read_id: 0,
          },
          lang: "en",
          now: 0,
          onnavigate: () => {},
        },
      ],
    ];
    const seen: Record<string, Element[]> = { person: [], agent: [] };
    let cover: Element | null = null;
    for (const [component, props] of cases) {
      const target = document.createElement("div");
      document.body.append(target);
      const instance = flushSync(() => mount(component, { target, props }));
      try {
        for (const el of target.querySelectorAll("[data-avatar]"))
          seen[el.getAttribute("data-avatar")!]!.push(
            el.cloneNode(true) as Element,
          );
        if (component === RoomTile)
          cover = target
            .querySelector("[data-room-cover]")
            ?.cloneNode(true) as Element;
      } finally {
        await unmount(instance);
        target.remove();
      }
    }
    expect(seen.person).toHaveLength(2);
    expect(seen.agent).toHaveLength(3);
    for (const person of seen.person) {
      expect(classes(person)).toContain("rounded-full");
      expect(person.getAttribute("aria-hidden")).toBe("true");
      // No picture: the face the email draws (whatever label is beside it), never initials.
      expect(person.querySelector("svg > rect")?.getAttribute("fill")).toBe(
        beam("ana@test.com").background,
      );
      expect(person.textContent?.trim()).toBe("");
    }
    expect(
      seen.person.map((el) => classes(el).filter((c) => /^size-/.test(c))),
    ).toEqual([["size-6"], ["size-4"]]);
    for (const agent of seen.agent) {
      expect(classes(agent)).not.toContain("rounded-full");
      expect(agent.getAttribute("aria-hidden")).toBe("true");
    }
    // The radius follows the box, so a 16px mark never gets the 32px radius.
    expect(
      seen.agent.map((agent) =>
        classes(agent).filter((c) => /^(size|rounded)-/.test(c)),
      ),
    ).toEqual([
      ["size-8", "rounded-[0.625rem]"],
      ["size-4", "rounded-sm"],
      ["size-6", "rounded-lg"],
    ]);
    expect(seen.agent.map((agent) => agent.textContent?.trim())).toEqual([
      "✻",
      "◎",
      "✦",
    ]);
    expect(classes(seen.agent[1])).toContain("text-success");
    // Every agent avatar paints its kind's tile by default (one map: Claude orange, Codex black/white); only a status
    // light that opts out (tint={false}) stays muted.
    expect(seen.agent[0]!.querySelector("[data-agent-tile]")).toBeNull();
    expect(seen.agent[0]!.getAttribute("data-agent-kind")).toBeNull();
    expect(seen.agent[1]!.getAttribute("data-agent-kind")).toBe("codex");
    expect(
      classes(seen.agent[1]!.querySelector('[data-agent-tile="codex"]')),
    ).toContain("bg-agent-codex");
    expect(
      classes(seen.agent[2]!.querySelector('[data-agent-tile="gemini"]')),
    ).toContain("bg-agent-gemini");
    // A room without an icon is the marble its title draws.
    expect(cover?.getAttribute("data-room-cover")).toBe("marble");
    expect(cover?.querySelector("svg > rect")?.getAttribute("fill")).toBe(
      marble("Room").background,
    );
  }, 30_000);
  test("a rail room is marked current by a bar on the rail's edge, never a ring, and explains itself in a tooltip", async () => {
    const RailRoom = (
      await import("../web/features/app-navigation/RailRoom.svelte")
    ).default;
    const summary = (extra: Record<string, unknown> = {}) =>
      ({
        id: "r1",
        title: "Room",
        last_human_id: 0,
        last_agent_id: 0,
        read_id: 0,
        ...extra,
      }) as never;
    const cases: [string, Record<string, unknown>, boolean][] = [
      ["idle", {}, false],
      ["human", { last_human_id: 5 }, false],
      ["agent", { last_agent_id: 5 }, false],
      ["selected", { last_human_id: 5 }, true],
    ];
    for (const [label, extra, selected] of cases) {
      const target = document.createElement("div");
      document.body.append(target);
      const instance = flushSync(() =>
        mount(RailRoom, {
          target,
          props: {
            room: summary(extra),
            lang: "en",
            now: 0,
            selected,
            onnavigate: () => {},
          },
        }),
      );
      try {
        const pill = target.querySelector("[data-rail-pill]");
        const pillClass = pill?.getAttribute("class")?.split(/\s+/) ?? [];
        if (label === "idle") expect(pill, label).toBeNull();
        else expect(pill?.getAttribute("data-rail-pill"), label).toBe(label);
        // The current room: the tall bar. New messages: a short mark in the same place, strong for people, muted for agents.
        if (selected) expect(pillClass, label).toContain("md:w-[3px]");
        if (label === "human") expect(pillClass).toContain("bg-foreground");
        if (label === "agent")
          expect(pillClass).toContain("bg-muted-foreground");
        if (label === "human" || label === "agent")
          expect(pillClass, label).toContain("md:h-2");
        const link = target.querySelector("a")!;
        // A styled tooltip (bits trigger), not the slow native title.
        expect(link.hasAttribute("title"), label).toBe(false);
        expect(link.getAttribute("data-state"), label).toBe("closed");
        expect(link.className, label).not.toMatch(/(^| )ring/);
        // In the rail, new messages are the edge mark only: no number and no dot on the avatar.
        expect(
          target.querySelector('[data-room-badge^="unread"]'),
          label,
        ).toBeNull();
      } finally {
        await unmount(instance);
        target.remove();
      }
    }
  }, 30_000);
  test("a DM row in the sidebar has no left new-messages dot (the rail's RailDm number says it); a room row keeps it, and both keep their red number (Gimenes)", async () => {
    const RoomLink = (
      await import("../web/features/app-navigation/RoomLink.svelte")
    ).default;
    const room = {
      id: "dm1",
      title: null,
      last_human_id: 5,
      last_agent_id: 0,
      read_id: 0,
    } as never;
    const dm = {
      email: "bia@test.com",
      name: "Bia",
      room,
      self: false,
    };
    for (const isDm of [true, false]) {
      const target = document.createElement("div");
      document.body.append(target);
      const instance = flushSync(() =>
        mount(RoomLink, {
          target,
          props: {
            room,
            dm: isDm ? dm : undefined,
            seen: 0,
            waiting: { count: 1, waits: [] },
            now: 0,
            lang: "en",
            onnavigate: () => {},
          },
        }),
      );
      try {
        const label = isDm ? "dm" : "room";
        expect(
          target.querySelector<HTMLElement>("[data-state-badge]")?.dataset
            .count,
          label,
        ).toBe("1");
        const dot = target.querySelector('[data-room-badge="unread-human"]');
        if (isDm) expect(dot, label).toBeNull();
        else expect(dot, label).not.toBeNull();
      } finally {
        await unmount(instance);
        target.remove();
      }
    }
  }, 30_000);
  test("a rail room without an icon draws the marble its title makes; with an icon it shows the icon", async () => {
    const RailRoom = (
      await import("../web/features/app-navigation/RailRoom.svelte")
    ).default;
    const { marble } = await import("../web/lib/components/boring");
    const cases = [
      { title: "Casa da Praia", icon: undefined, tint: "purple" },
      { title: "Design System", icon: undefined, tint: null },
      { title: "Casa da Praia", icon: 3, tint: "purple" },
    ];
    for (const { title, icon, tint } of cases) {
      const target = document.createElement("div");
      document.body.append(target);
      const instance = flushSync(() =>
        mount(RailRoom, {
          target,
          props: {
            room: {
              id: "r1",
              title,
              icon,
              tint,
              last_human_id: 0,
              last_agent_id: 0,
              read_id: 0,
            } as never,
            lang: "en",
            now: 0,
            onnavigate: () => {},
          },
        }),
      );
      try {
        const label = `${title} icon=${icon ?? "none"}`;
        const cover = target.querySelector<HTMLElement>("[data-room-cover]")!;
        if (icon) {
          expect(cover.getAttribute("data-room-cover"), label).toBe("icon");
          expect(cover.querySelector("svg rect"), label).toBeNull();
        } else {
          expect(cover.getAttribute("data-room-cover"), label).toBe("marble");
          expect(
            cover.querySelector("svg > rect")?.getAttribute("fill"),
            label,
          ).toBe(marble(title).background);
        }
        // The tint is the rail group's backdrop, never the tile.
        const link = target.querySelector<HTMLElement>("a")!;
        expect(link.getAttribute("data-room-tint"), label).toBe(tint ?? null);
        expect(link.className.split(/\s+/), label).not.toContain("room-tint");
      } finally {
        await unmount(instance);
        target.remove();
      }
    }
  }, 30_000);
  test("a home-grid room without an icon draws its marble and its badges keep their own background", async () => {
    const RoomTile = (await import("../web/features/home/RoomTile.svelte"))
      .default;
    const { marble } = await import("../web/lib/components/boring");
    const target = document.createElement("div");
    document.body.append(target);
    const instance = flushSync(() =>
      mount(RoomTile, {
        target,
        props: {
          room: {
            id: "r1",
            title: "Design System",
            tint: "purple",
            busy_until: 10,
            sandboxes_running: 1,
            last_human_id: 2,
            last_agent_id: 0,
            read_id: 0,
          } as never,
          waiting: {
            count: 1,
            waits: [{ ref: "umain", text: "", author: "" }],
          },
          lang: "en",
          now: 0,
          onnavigate: () => {},
        },
      }),
    );
    try {
      // Three signals: the one number (the conversations unread for you; a task in review lives in "Pra fazer"),
      // the new-messages dot, the ✻. The cloud is words only.
      expect(target.querySelector("[data-room-badge=cloud]")).toBeNull();
      expect(
        target.querySelector<HTMLElement>("[data-state-badge]")?.dataset.count,
      ).toBe("1");
      expect(
        target.querySelector('[data-room-badge="unread-human"]'),
      ).not.toBeNull();
      expect(target.querySelector("a")!.getAttribute("aria-label")).toContain(
        "cloud sandbox running",
      );
      const mark = target.querySelector<HTMLElement>("[data-room-cover]")!;
      expect(mark.getAttribute("data-room-cover")).toBe("marble");
      expect(mark.querySelector("svg > rect")?.getAttribute("fill")).toBe(
        marble("Design System").background,
      );
      // The tint colors only a room with an icon, never the marble.
      expect(mark.className.split(/\s+/)).not.toContain("bg-secondary");
      expect(target.querySelector("a")!.hasAttribute("data-room-tint")).toBe(
        false,
      );
      const badges = [
        ...target
          .querySelector("[data-room-avatar]")!
          .querySelectorAll<HTMLElement>("[role=img]"),
      ];
      expect(badges).toHaveLength(3);
      // On the page, the shared RoomAvatar rings its badges in the page colour, never the rail's.
      for (const badge of badges) {
        expect(badge.className, badge.textContent ?? "").toMatch(
          /(bg|ring)-background/,
        );
        expect(badge.className, badge.textContent ?? "").not.toContain(
          "sidebar",
        );
      }
    } finally {
      await unmount(instance);
      target.remove();
    }
  }, 30_000);
  test("decisions render escaped canonical rows in reverse order and preserve empty state", () => {
    const room = fixture();
    room.decisions = [
      {
        id: 7,
        kind: "decision",
        text: "<script>bad()</script>",
        who: "<who>",
        ts: 1,
      },
      { id: 8, kind: "approval", text: "approved", who: "you@test", ts: 2 },
    ];
    const { target, update } = render("decisions", room);
    expect(
      Array.from(target.querySelectorAll("[data-decision-id]"), (el) =>
        el.getAttribute("data-decision-id"),
      ),
    ).toEqual(["8", "7"]);
    expect(target.querySelector("script")).toBeNull();
    expect(target.textContent).toContain("<script>bad()</script>");
    expect(target.textContent).toContain("<who>");
    expect(target.textContent).toContain("aprovado");
    expect(target.textContent).toContain("decidido");
    expect(
      target.querySelectorAll("[data-decisions-timeline] [data-decision-day]"),
    ).toHaveLength(1);
    expect(target.querySelector("[data-decision-jump]")).toBeNull();
    update({ ...room, decisions: [] });
    expect(target.querySelector("[data-ddel]")).toBeNull();
    expect(target.textContent).toContain("Nenhuma decisão ainda");
  });
  test("a decision with its source message jumps to it", () => {
    const room = fixture();
    const now = Date.now();
    room.decisions = [
      {
        id: 7,
        kind: "decision",
        text: "old",
        who: "me@test",
        ts: now - 3 * 864e5,
      },
      {
        id: 8,
        kind: "approval",
        text: "new",
        who: "me@test",
        ts: now,
        msg: 42,
      },
    ];
    const jumps: number[] = [];
    const { target } = render("decisions", room, {
      onjump: (id) => jumps.push(id),
    });
    expect(
      Array.from(target.querySelectorAll("[data-decision-day]"), (el) =>
        el.getAttribute("data-decision-day"),
      ),
    ).toEqual(["today", "date"]);
    expect(target.textContent).toContain("Hoje");
    expect(target.querySelectorAll("[data-decision-jump]")).toHaveLength(1);
    target
      .querySelector<HTMLButtonElement>('[data-decision-jump="42"]')!
      .click();
    expect(jumps).toEqual([42]);
  });
  test("a decision with its person shows their avatar, the agent's mark and their name", () => {
    const room = fixture();
    room.decisions = [
      {
        id: 7,
        kind: "decision",
        text: "a",
        who: "me · via agent",
        ts: 1,
        email: "ana@test",
        via: "claude-opus-5-5",
      },
      { id: 8, kind: "decision", text: "b", who: "Old text", ts: 2 },
    ];
    const { target } = render("decisions", room);
    const withPerson = target.querySelector('[data-decision-id="7"]')!;
    expect(
      withPerson.querySelector("[data-decision-avatar] [data-avatar]"),
    ).not.toBeNull();
    expect(
      withPerson.querySelector("[data-decision-avatar] [data-agent-tile]"),
    ).not.toBeNull();
    expect(withPerson.textContent).toContain("ana@test · via agent");
    const legacy = target.querySelector('[data-decision-id="8"]')!;
    expect(legacy.querySelector("[data-decision-avatar]")).toBeNull();
    expect(legacy.textContent).toContain("Old text");
  });
  test("decision deletion requires confirmation, restores cancellation focus and waits for canonical removal", async () => {
    const room = fixture();
    room.decisions = [
      {
        id: 7,
        kind: "decision",
        text: "Keep this until canonical removal",
        who: "me@test",
        ts: 1,
      },
    ];
    let answer!: (value: { ok: true }) => void;
    const response = new Promise<{ ok: true }>((resolve) => {
      answer = resolve;
    });
    const events: RoomCommand[] = [];
    const { target, update } = render("decisions", room, {
      request: (command) => {
        events.push(command);
        return response;
      },
      send: () => {
        throw new Error("Decisions must use correlated request");
      },
    });
    const trigger = target.querySelector<HTMLButtonElement>("[data-ddel]")!;
    trigger.focus();
    trigger.click();
    flushSync();
    await tick();
    let dialog = document.querySelector<HTMLElement>('[role="alertdialog"]')!;
    const cancel = Array.from(
      dialog.querySelectorAll<HTMLButtonElement>("button"),
    ).find((b) => b.textContent?.includes("Cancelar"))!;
    expect(document.activeElement === cancel).toBe(true);
    expect(events).toEqual([]);
    cancel.click();
    flushSync();
    await tick();
    expect(document.activeElement === trigger).toBe(true);
    await expectAlertDialogClosed();
    trigger.click();
    flushSync();
    await tick();
    dialog = document.querySelector<HTMLElement>('[role="alertdialog"]')!;
    const confirm = Array.from(
      dialog.querySelectorAll<HTMLButtonElement>("button"),
    ).find((b) => b.textContent?.includes("Apagar registro"))!;
    confirm.click();
    flushSync();
    await tick();
    expect(events).toEqual([{ t: "decision.del", id: 7 }]);
    expect(trigger.disabled).toBe(true);
    expect(confirm.disabled).toBe(true);
    answer({ ok: true });
    await tick();
    flushSync();
    expect(target.querySelector("[data-decision-id]")).not.toBeNull();
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
    update({ ...room, decisions: [] });
    await tick();
    flushSync();
    await expectAlertDialogClosed();
    expect(document.activeElement).toBe(
      target.querySelector("[data-decisions-panel]"),
    );
  }, 30_000);
  test("decision failure remains visible for retry; canonical removal and room changes clear issues", async () => {
    const room = fixture();
    room.decisions = [
      { id: 7, kind: "decision", text: "record", who: "me@test", ts: 1 },
    ];
    let answer!: (value: { ok: false; error: string }) => void;
    const response = new Promise<{ ok: false; error: string }>((resolve) => {
      answer = resolve;
    });
    const { target, update } = render("decisions", room, {
      request: () => response,
    });
    target.querySelector<HTMLButtonElement>("[data-ddel]")!.click();
    flushSync();
    await tick();
    const confirm = Array.from(
      document
        .querySelector('[role="alertdialog"]')!
        .querySelectorAll<HTMLButtonElement>("button"),
    ).find((b) => b.textContent?.includes("Apagar registro"))!;
    confirm.click();
    flushSync();
    await tick();
    answer({ ok: false, error: "forbidden" });
    await tick();
    flushSync();
    expect(
      document.querySelector('[role="alertdialog"]')!.textContent,
    ).toContain("forbidden");
    expect(confirm.disabled).toBe(false);
    expect(target.querySelector("[data-decision-id]")).not.toBeNull();
    update({ ...room, decisions: [] });
    await tick();
    flushSync();
    await expectAlertDialogClosed();
    update({ ...room, id: "other-room" });
    await tick();
    flushSync();
    expect(target.textContent).not.toContain("forbidden");
    expect(
      target.querySelector<HTMLButtonElement>("[data-ddel]")!.disabled,
    ).toBe(false);
  }, 30_000);
  for (const transition of ["remote removal", "room switch"] as const) {
    test(`decision pending dialog closes on ${transition} and ignores late rejection`, async () => {
      const room = fixture();
      room.decisions = [
        { id: 7, kind: "decision", text: "record", who: "me@test", ts: 1 },
      ];
      let answer!: (value: { ok: false; error: string }) => void;
      const response = new Promise<{ ok: false; error: string }>((resolve) => {
        answer = resolve;
      });
      const { target, update } = render("decisions", room, {
        request: () => response,
      });
      target.querySelector<HTMLButtonElement>("[data-ddel]")!.click();
      flushSync();
      await tick();
      const confirm = Array.from(
        document
          .querySelector('[role="alertdialog"]')!
          .querySelectorAll<HTMLButtonElement>("button"),
      ).find((b) => b.textContent?.includes("Apagar registro"))!;
      confirm.click();
      flushSync();
      await tick();
      update(
        transition === "remote removal"
          ? { ...room, decisions: [] }
          : { ...room, id: "other" },
      );
      await tick();
      flushSync();
      await expectAlertDialogClosed();
      answer({ ok: false, error: "late failure" });
      await tick();
      flushSync();
      expect(target.textContent).not.toContain("late failure");
      if (transition === "room switch")
        expect(
          target.querySelector<HTMLButtonElement>("[data-ddel]")!.disabled,
        ).toBe(false);
    }, 30_000);
  }
  test("reminder disclosure and controlled switches wait for server acknowledgement", async () => {
    const room = fixture();
    room.reminders = [
      {
        id: "rem",
        name: "daily",
        text: "Every Monday at 9am UTC: report",
        owner: "me@test",
        enabled: true,
      },
    ];
    let answer!: (value: { ok: false; error: string }) => void;
    const pending = new Promise<{ ok: false; error: string }>((resolve) => {
      answer = resolve;
    });
    const { target, update } = render("reminders", room, {
      request: () => pending,
    });
    const disclosure =
      target.querySelector<HTMLButtonElement>("[data-rem-open]")!;
    expect(disclosure.tagName).toBe("BUTTON");
    expect(disclosure.type).toBe("button");
    expect(disclosure.getAttribute("aria-expanded")).toBe("false");
    disclosure.click();
    flushSync();
    expect(disclosure.getAttribute("aria-expanded")).toBe("true");
    expect(target.querySelector<HTMLPreElement>("pre")?.hidden).toBe(false);
    const enabled = target.querySelector<HTMLButtonElement>(
      "[data-rem-on][role=switch]",
    )!;
    expect(enabled.getAttribute("aria-checked")).toBe("true");
    enabled.click();
    flushSync();
    expect(enabled.getAttribute("aria-checked")).toBe("true");
    expect(enabled.disabled).toBe(true);
    answer({ ok: false, error: "offline" });
    await tick();
    flushSync();
    expect(enabled.getAttribute("aria-checked")).toBe("true");
    expect(enabled.disabled).toBe(false);
    expect(target.textContent).toContain("sem conexão");
    update({
      ...room,
      reminders: room.reminders.map((r) => ({ ...r, enabled: false })),
    });
    expect(enabled.getAttribute("aria-checked")).toBe("false");
  }, 30_000);
  test("reminder deletion requires its native alert dialog and restores focus after cancellation", async () => {
    const room = fixture();
    room.reminders = [
      {
        id: "rem",
        name: "daily",
        text: "Every Monday at 9am UTC: report",
        owner: "me@test",
        enabled: true,
      },
    ];
    const { target, events } = render("reminders", room);
    const trigger = target.querySelector<HTMLButtonElement>("[data-rem-del]")!;
    trigger.focus();
    trigger.click();
    flushSync();
    await tick();
    expect(events).toEqual([]);
    const dialog = document.querySelector<HTMLElement>('[role="alertdialog"]')!;
    expect(dialog).not.toBeNull();
    const cancel = Array.from(
      dialog.querySelectorAll<HTMLButtonElement>("button"),
    ).find((button) => button.textContent?.includes("Cancelar"))!;
    expect(document.activeElement === cancel).toBe(true);
    cancel.click();
    flushSync();
    await tick();
    expect(events).toEqual([]);
    await expectAlertDialogClosed();
    expect(document.activeElement === trigger).toBe(true);
    trigger.click();
    flushSync();
    await tick();
    const confirm = Array.from(
      document
        .querySelector('[role="alertdialog"]')!
        .querySelectorAll<HTMLButtonElement>("button"),
    ).find((button) => button.textContent?.includes("Apagar lembrete"))!;
    confirm.click();
    flushSync();
    await tick();
    expect(events).toEqual([{ t: "reminder.delete", id: "rem" }]);
  }, 30_000);
  test("late upload completion cannot close the draft in another room", async () => {
    let finish!: (response: Response) => void;
    const response = new Promise<Response>((resolve) => {
      finish = resolve;
    });
    globalThis.fetch = Object.assign(async () => response, {
      preconnect: originalFetch.preconnect,
    });
    const { target, update } = render("reminders", fixture());
    target.querySelector<HTMLElement>("#remNew")!.click();
    flushSync();
    for (const [selector, value] of [
      ["input[name=name]", "daily"],
      ["textarea", "Every Monday at 9am UTC: old"],
    ]) {
      const input = target.querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new window.Event("input", { bubbles: true }));
    }
    target
      .querySelector("form")!
      .dispatchEvent(
        new window.Event("submit", { bubbles: true, cancelable: true }),
      );
    flushSync();
    update({ ...fixture(), id: "other" });
    target.querySelector<HTMLElement>("#remNew")!.click();
    flushSync();
    const text = target.querySelector<HTMLTextAreaElement>("textarea")!;
    text.value = "new room draft";
    text.dispatchEvent(new window.Event("input", { bubbles: true }));
    finish(
      new Response(
        JSON.stringify({
          id: "file",
          name: "reminders/daily.md",
          type: "text/markdown",
          size: 12,
          author: "me@test",
          ts: 1,
          reminder: { ok: true },
        }),
        { status: 200 },
      ),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    flushSync();
    expect(target.querySelector<HTMLTextAreaElement>("textarea")?.value).toBe(
      "new room draft",
    );
  }, 30_000);
  test("files preserve exact viewer selection, pin ACK errors and disposed callbacks", async () => {
    const room = fixture();
    const file = {
      id: "v1",
      name: "docs/report.md",
      type: "text/markdown",
      author: "me@test",
      ts: 1,
      size: 20,
    };
    room.files = [file];
    room.filesAll = true;
    const opened: string[] = [];
    const session = createFilesSession(room.id);
    let rejectPin = true;
    let fileRequests = 0;
    const { target, update, destroy } = render("files", room, {
      session,
      onopenfile: (file) => opened.push(file.id),
      request: async () => {
        fileRequests++;
        return rejectPin ? { ok: false, error: "offline" } : { ok: true };
      },
    });
    target.querySelector<HTMLElement>('[data-fdir="docs"]')!.click();
    flushSync();
    const oldTile = target.querySelector<HTMLElement>(
      '[data-file-id="v1"] button',
    )!;
    oldTile.click();
    expect(opened).toEqual(["v1"]);
    target
      .querySelector<HTMLElement>('[data-file-id="v1"] button[aria-pressed]')!
      .click();
    await tick();
    flushSync();
    expect(target.querySelector('[role="alert"]')?.textContent).toContain(
      "offline",
    );
    expect(target.textContent).toContain("docs/");
    rejectPin = false;
    target
      .querySelector<HTMLElement>('[data-file-id="v1"] button[aria-pressed]')!
      .click();
    await tick();
    flushSync();
    expect(
      target.querySelector('[data-file-id] button[aria-pressed="true"]'),
    ).toBeNull();
    // Finish the first mutation while its control is still mounted and enabled.
    const pins = [{ id: "p", kind: "file" as const, ref: "v1" }];
    update({ ...room, pins });
    const oldPin = target.querySelector<HTMLButtonElement>(
      '[data-file-id="v1"] button[aria-pressed]',
    )!;
    expect(oldPin.disabled).toBe(false);
    const latest = { ...file, id: "v2", ts: 2 };
    update({
      ...room,
      files: [latest, file],
      pins,
    });
    expect(target.querySelector('[data-file-id="v2"]')).not.toBeNull();
    expect(oldTile.isConnected).toBe(false);
    expect(oldPin.isConnected).toBe(false);
    const beforeStaleRequests = fileRequests;
    oldTile.click();
    oldPin.click();
    await tick();
    flushSync();
    expect(opened).toEqual(["v1"]);
    expect(fileRequests).toBe(beforeStaleRequests);
    const latestTile = target.querySelector<HTMLElement>(
      '[data-file-id="v2"] button',
    )!;
    latestTile.click();
    expect(opened.at(-1)).toBe("v2");
    const beforeDestroy = [...opened];
    destroy();
    latestTile.click();
    expect(opened).toEqual(beforeDestroy);
  });
  test("reminders preserve draft across a server reminder update", () => {
    const room = fixture();
    room.reminders = [
      {
        id: "rem",
        name: "daily",
        text: "Every day at 9",
        owner: "me@test",
        enabled: true,
      },
    ];
    const { target, events, update } = render("reminders", room);
    target.querySelector<HTMLElement>("#remNew")!.click();
    flushSync();
    const text = target.querySelector<HTMLTextAreaElement>("textarea")!;
    text.value = "Every Monday at 10: report";
    text.dispatchEvent(new window.Event("input", { bubbles: true }));
    target.querySelector<HTMLButtonElement>("[data-rem-on]")!.click();
    flushSync();
    expect(events).toEqual([{ t: "reminder.enable", id: "rem", on: false }]);
    update({
      ...room,
      reminders: room.reminders?.map((r) => ({ ...r, enabled: false })),
    });
    expect(target.querySelector<HTMLTextAreaElement>("textarea")?.value).toBe(
      "Every Monday at 10: report",
    );
  }, 30_000);
  test("reminder upload displays typed schedule and HTTP errors without losing draft", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    let status = 200;
    globalThis.fetch = Object.assign(
      async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
        calls.push({ url: String(input), init });
        return new Response(
          JSON.stringify(
            status === 200
              ? {
                  id: "upload",
                  name: "reminders/daily.md",
                  type: "text/markdown",
                  size: 30,
                  author: "me@test",
                  ts: 1,
                  reminder: { ok: false, error: "Schedule needs a time" },
                }
              : { error: "Upload rejected" },
          ),
          { status },
        );
      },
      { preconnect: originalFetch.preconnect },
    );
    const { target } = render("reminders", fixture());
    target.querySelector<HTMLElement>("#remNew")!.click();
    flushSync();
    const name = target.querySelector<HTMLInputElement>("input[name=name]")!;
    name.value = "daily.md";
    name.dispatchEvent(new window.Event("input", { bubbles: true }));
    const text = target.querySelector<HTMLTextAreaElement>("textarea")!;
    text.value = "Every Monday: report";
    text.dispatchEvent(new window.Event("input", { bubbles: true }));
    target
      .querySelector("form")!
      .dispatchEvent(
        new window.Event("submit", { bubbles: true, cancelable: true }),
      );
    await new Promise((resolve) => setTimeout(resolve, 0));
    flushSync();
    expect(calls[0].url).toBe("/api/books/r/files");
    const sent = new Headers(calls[0].init?.headers);
    expect(sent.get("content-type")).toBe("text/markdown");
    expect(sent.get("x-filename")).toBe("reminders%2Fdaily.md");
    expect(target.querySelector("#remErr")?.textContent).toContain(
      "Schedule needs a time",
    );
    expect(
      target.querySelector<HTMLInputElement>("input[name=name]")?.readOnly,
    ).toBe(true);
    expect(target.querySelector<HTMLTextAreaElement>("textarea")?.value).toBe(
      "Every Monday: report",
    );
    status = 400;
    target
      .querySelector("form")!
      .dispatchEvent(
        new window.Event("submit", { bubbles: true, cancelable: true }),
      );
    await new Promise((resolve) => setTimeout(resolve, 0));
    flushSync();
    expect(target.querySelector("#remErr")?.textContent).toBe(
      "Upload rejected",
    );
    expect(target.querySelector<HTMLTextAreaElement>("textarea")?.value).toBe(
      "Every Monday: report",
    );
  }, 30_000);
});

describe("chat", () => {
  const message = (
    id: number,
    text: string,
  ): import("../web/app/chatTypes").ChatMessage => ({
    id,
    text,
    thread: "e",
    author: "you@test",
    kind: "agent",
    ts: id * 1000,
  });
  const bridge = (
    overrides: Partial<import("../web/app/chatTypes").ChatBridge> = {},
  ): import("../web/app/chatTypes").ChatBridge => ({
    t: vb.t,
    name: vb.name,
    avatarVersion: vb.avatarVersion,
    ago: vb.ago,
    hhmm: () => "09:00",
    waiting: () => false,
    ...overrides,
  });
  function renderChat(room: Room, extra: Partial<ChatProps> = {}) {
    const target = window.document.createElement("div");
    window.document.body.append(target);
    const props: ChatProps = {
      room,
      thread: "e",
      list: room.messages,
      more: false,
      replyCount: 0,
      vb: bridge(),
      actions: {
        request: async (): Promise<CommandOutcome> => ({ ok: true }),
        draftReply: () => {},
        reply: () => {},
        navigate: () => {},
        openFile: () => {},
      },
      onloadolder: () => {},
      ...extra,
    };
    const view = mountView("chat", target, props);
    active.push(view);
    return {
      target,
      update(next: Room, vb = props.vb, more: Partial<ChatProps> = {}) {
        view.update({ ...props, room: next, list: next.messages, vb, ...more });
      },
    };
  }
  test("CSS caps the message before observation and releases clipped media and keyboard focus after opening", async () => {
    const originalResizeObserver = globalThis.ResizeObserver;
    const originalMatchMedia = window.matchMedia;
    const originalCss = Object.getOwnPropertyDescriptor(window, "CSS");
    const originalIntersection = Object.getOwnPropertyDescriptor(
      globalThis,
      "IntersectionObserver",
    );
    let intrinsicSize = true;
    Object.defineProperty(window, "CSS", {
      configurable: true,
      value: { supports: () => intrinsicSize },
    });
    let reduce = false;
    window.matchMedia = (query) => {
      const list = originalMatchMedia.call(window, query);
      if (query.includes("prefers-reduced-motion"))
        Object.defineProperty(list, "matches", { value: reduce });
      return list;
    };
    const observations = new Map<Element, (blockSize: number) => void>();
    globalThis.ResizeObserver = class extends originalResizeObserver {
      constructor(private notify: ResizeObserverCallback) {
        super(notify);
      }
      override observe(target: Element) {
        observations.set(target, (blockSize) =>
          this.notify(
            [
              {
                target,
                contentRect: target.getBoundingClientRect(),
                borderBoxSize: [{ blockSize, inlineSize: 0 }],
                contentBoxSize: [],
                devicePixelContentBoxSize: [],
              },
            ],
            this,
          ),
        );
      }
      override unobserve(target: Element) {
        observations.delete(target);
      }
    };
    const intersections = new Map<Element, (ratio: number) => void>();
    Object.defineProperty(globalThis, "IntersectionObserver", {
      configurable: true,
      value: class {
        private targets = new Set<Element>();
        constructor(private notify: IntersectionObserverCallback) {}
        observe(target: Element) {
          this.targets.add(target);
          intersections.set(target, (ratio) =>
            this.notify(
              [
                {
                  target,
                  isIntersecting: ratio > 0,
                  intersectionRatio: ratio,
                } as IntersectionObserverEntry,
              ],
              this as unknown as IntersectionObserver,
            ),
          );
        }
        unobserve(target: Element) {
          this.targets.delete(target);
          intersections.delete(target);
        }
        disconnect() {
          for (const target of this.targets) this.unobserve(target);
        }
      },
    });
    try {
      const files = [
        {
          id: "photo",
          name: "photo.png",
          type: "image/png",
          author: "you@test",
          ts: 1,
          size: 10,
        },
        {
          id: "video",
          name: "clip.mp4",
          type: "video/mp4",
          author: "you@test",
          ts: 1,
          size: 10,
        },
        {
          id: "app",
          name: "apps/demo.html",
          type: "text/html",
          author: "you@test",
          ts: 1,
          size: 10,
        },
      ];
      const apps: string[] = [];
      const { target } = renderChat(
        {
          ...fixture(),
          messages: [
            {
              ...message(
                1,
                "Long message with a [visible link](https://example.test/).",
              ),
              files,
              reactions: { "👍": ["me@test"] },
            },
            message(2, "Short reply"),
          ],
        },
        {
          actions: {
            request: async () => ({ ok: true }),
            draftReply: () => {},
            reply: () => {},
            navigate: () => {},
            openFile: () => {},
            openApp: ({ tool }) => apps.push(tool),
          },
        },
      );
      flushSync();

      const row = target.querySelector<HTMLElement>("#m1")!;
      const fold = row.querySelector<HTMLElement>("[data-message-fold]")!;
      const body = fold.querySelector<HTMLElement>(
        "[data-message-fold-content]",
      )!;
      const image = body.querySelector<HTMLElement>("[data-message-image]")!;
      const video = body.querySelector<HTMLVideoElement>("video")!;
      const app = body.querySelector<HTMLButtonElement>(
        "[data-room-app-open]",
      )!;
      const short = target.querySelector<HTMLElement>(
        "#m2 [data-message-fold-content]",
      )!;
      const link = body.querySelector<HTMLElement>(
        'a[href="https://example.test/"]',
      )!;
      expect(fold.classList.contains("max-h-70.5")).toBe(true);
      expect(fold.classList.contains("overflow-clip")).toBe(true);
      expect(row.querySelector("[data-message-fold-toggle]")).toBeNull();

      let playing = false;
      const pauses: number[] = [];
      Object.defineProperty(video, "paused", { get: () => !playing });
      Object.defineProperty(video, "pause", {
        value: () => {
          pauses.push(video.currentTime);
          playing = false;
        },
      });
      for (const cap of target.querySelectorAll("[data-message-fold-limit]"))
        observations.get(cap)!(282);
      observations.get(body)!(310);
      observations.get(short)!(240);
      flushSync();
      intersections.get(link)!(1);
      intersections.get(image)!(0.5);
      intersections.get(video)!(0);
      intersections.get(app)!(0);
      expect(link.hasAttribute("inert")).toBe(false);

      const toggle = row.querySelector<HTMLButtonElement>(
        "[data-message-fold-toggle]",
      )!;
      expect(toggle.getAttribute("aria-expanded")).toBe("false");
      expect(target.querySelector("#m2 [data-message-fold-toggle]")).toBeNull();
      expect(image.hasAttribute("inert")).toBe(true);
      expect(app.hasAttribute("inert")).toBe(true);

      const selection = document.getSelection()!;
      const range = document.createRange();
      range.selectNodeContents(body.querySelector("[data-rich-content]")!);
      selection.addRange(range);
      body.click();
      flushSync();
      expect(toggle.getAttribute("aria-expanded")).toBe("false");
      selection.removeAllRanges();

      row.querySelector<HTMLElement>("[data-message-head] time")!.click();
      flushSync();
      expect(toggle.getAttribute("aria-expanded")).toBe("true");
      expect(image.hasAttribute("inert")).toBe(true);
      expect(app.hasAttribute("inert")).toBe(true);
      expect(fold.classList.contains("transition-[block-size]")).toBe(true);
      expect(fold.classList.contains("max-h-70.5")).toBe(false);
      const finish = () => {
        const complete = new Event("transitionend", { bubbles: true });
        Object.defineProperty(complete, "propertyName", { value: "height" });
        fold.dispatchEvent(complete);
        flushSync();
      };
      finish();
      expect(image.hasAttribute("inert")).toBe(false);
      expect(app.hasAttribute("inert")).toBe(false);
      expect(document.activeElement === body).toBe(false);
      app.click();
      flushSync();
      expect(apps).toEqual(["demo"]);
      expect(toggle.getAttribute("aria-expanded")).toBe("true");

      playing = true;
      video.currentTime = 12;
      toggle.click();
      flushSync();
      expect(app.hasAttribute("inert")).toBe(true);
      intersections.get(video)!(0.5);
      expect(pauses).toEqual([12]);
      expect(video.currentTime).toBe(12);
      finish();

      // A keyboard activation starts forward tab order inside the body after the controls are available.
      toggle.focus();
      toggle.click();
      flushSync();
      expect(document.activeElement === toggle).toBe(true);
      expect(app.hasAttribute("inert")).toBe(true);
      finish();
      await tick();
      expect(document.activeElement === body).toBe(true);
      expect(app.hasAttribute("inert")).toBe(false);

      toggle.click();
      flushSync();
      row.dispatchEvent(new CustomEvent("vb:message-unfold"));
      expect(toggle.getAttribute("aria-expanded")).toBe("true");
      expect(app.hasAttribute("inert")).toBe(false);
      reduce = true;
      toggle.click();
      flushSync();
      expect(fold.classList.contains("max-h-70.5")).toBe(true);
      expect(fold.classList.contains("transition-[block-size]")).toBe(false);
      reduce = false;
      intrinsicSize = false;
      toggle.click();
      flushSync();
      expect(fold.classList.contains("max-h-70.5")).toBe(false);
      expect(fold.classList.contains("transition-[block-size]")).toBe(false);
      expect(app.hasAttribute("inert")).toBe(false);
      observations.get(body)!(170);
      flushSync();
      expect(row.querySelector("[data-message-fold-toggle]")).toBeNull();
      expect(
        row.querySelector("[data-reaction-row]")?.previousElementSibling ===
          fold,
      ).toBe(true);
      expect(
        body.lastElementChild?.hasAttribute("data-message-attachments"),
      ).toBe(true);
    } finally {
      document.getSelection()?.removeAllRanges();
      if (originalCss) Object.defineProperty(window, "CSS", originalCss);
      else Reflect.deleteProperty(window, "CSS");
      window.matchMedia = originalMatchMedia;
      if (originalIntersection)
        Object.defineProperty(
          globalThis,
          "IntersectionObserver",
          originalIntersection,
        );
      else Reflect.deleteProperty(globalThis, "IntersectionObserver");
      globalThis.ResizeObserver = originalResizeObserver;
    }
  });
  // Pop-in (web/features/chat/arrivals.ts): a row appended after the first draw opens like a new row of the user
  // center; the first draw, history loaded above, a row drawn again and reduced motion do not.
  describe("pop-in of new rows", () => {
    const people = (ids: number[]): Room => ({
      ...fixture(),
      messages: ids.map((id) => ({
        ...message(id, `message ${id}`),
        author: "ana@test",
        kind: null,
      })),
    });
    const arriving = (target: HTMLElement) =>
      [
        ...target.querySelectorAll<HTMLElement>(
          "[data-chat-row].animate-row-arrive",
        ),
      ].map((row) => Number(row.dataset.chatRow));
    test("a row appended after mount arrives; the first rows and older rows do not", () => {
      const h = renderChat(people([10, 11, 12]));
      expect(h.target.querySelectorAll("[data-chat-row]").length).toBe(3);
      expect(arriving(h.target)).toEqual([]);
      // Older messages loaded above (scroll back): no motion.
      h.update(people([7, 8, 9, 10, 11, 12]));
      expect(arriving(h.target)).toEqual([]);
      // A new message at the end: it pops in, the others stay as they are.
      h.update(people([7, 8, 9, 10, 11, 12, 13]));
      expect(arriving(h.target)).toEqual([13]);
      const row = h.target.querySelector<HTMLElement>('[data-chat-row="13"]')!;
      expect(row.hasAttribute("data-chat-arrive")).toBe(true);
      expect(row.firstElementChild!.classList.contains("overflow-hidden")).toBe(
        true,
      );
      // An edit of an old message draws it again: still no motion on it.
      const edited = people([7, 8, 9, 10, 11, 12, 13]);
      edited.messages[0] = { ...edited.messages[0], text: "edited" };
      h.update(edited);
      expect(arriving(h.target)).toEqual([13]);
      // The motion ends: the row is a plain row again (no clip, no follow flag).
      row.dispatchEvent(new window.Event("animationend"));
      flushSync();
      expect(arriving(h.target)).toEqual([]);
      expect(row.hasAttribute("data-chat-arrive")).toBe(false);
      expect(row.firstElementChild!.classList.contains("overflow-hidden")).toBe(
        false,
      );
    });
    test("a catch-up of many rows at once and a switch of thread do not arrive", () => {
      const h = renderChat(people([1]));
      h.update(people([1, 2, 3, 4, 5]));
      expect(arriving(h.target)).toEqual([]);
      const other: Room = {
        ...people([1, 2, 3, 4, 5]),
        epics: [...fixture().epics, { id: "f", title: "Other", tasks: [] }],
      };
      const moved = {
        ...other,
        messages: other.messages.map((m) => ({ ...m, thread: "f" })),
      };
      h.update(moved, undefined, { thread: "f" });
      expect(h.target.querySelectorAll("[data-chat-row]").length).toBe(5);
      expect(arriving(h.target)).toEqual([]);
    });
    test("the copy from IndexedDB and the first live draw after it do not arrive", () => {
      const h = renderChat(people([1, 2]), { live: false });
      h.update(people([1, 2, 3]), undefined, { live: false });
      expect(arriving(h.target)).toEqual([]);
      // The live state brings the messages since the copy was saved: not a live append.
      h.update(people([1, 2, 3, 4]), undefined, { live: true });
      expect(arriving(h.target)).toEqual([]);
      h.update(people([1, 2, 3, 4, 5]), undefined, { live: true });
      expect(arriving(h.target)).toEqual([5]);
    });
    test("a new reaction's chip pops in; the chips there at first do not", () => {
      const room = people([1]);
      room.messages[0] = {
        ...room.messages[0],
        reactions: { "👍": ["you@test"] },
      };
      const h = renderChat(room);
      const chips = () =>
        [
          ...h.target.querySelectorAll<HTMLElement>(
            "[data-message-reactions] button[aria-pressed]",
          ),
        ].map((chip) => [
          chip.textContent!.trim().slice(0, 2),
          chip.classList.contains("animate-reaction-pop"),
        ]);
      expect(chips()).toEqual([["👍", false]]);
      h.update({
        ...room,
        messages: [
          {
            ...room.messages[0],
            reactions: { "👍": ["you@test"], "🎉": ["me@test"] },
          },
        ],
      });
      expect(chips()).toEqual([
        ["👍", false],
        ["🎉", true],
      ]);
      // The first reaction of a message that had none (its chip row mounts with it) pops in too.
      const two = people([1, 2]);
      two.messages[0] = {
        ...room.messages[0],
        reactions: { "👍": ["you@test"], "🎉": ["me@test"] },
      };
      h.update(two);
      h.update({
        ...two,
        messages: [
          {
            ...room.messages[0],
            reactions: { "👍": ["you@test"], "🎉": ["me@test"] },
          },
          { ...two.messages[1], reactions: { "👀": ["you@test"] } },
        ],
      });
      expect(
        h.target.querySelector(
          '[data-chat-message="2"] [data-reaction-arrive]',
        ) !== null,
      ).toBe(true);
    });
    test("reduced motion: nothing pops in", () => {
      const original = window.matchMedia;
      window.matchMedia = ((query: string) => {
        const list = original.call(window, query);
        Object.defineProperty(list, "matches", {
          value: query.includes("reduce"),
        });
        return list;
      }) as typeof window.matchMedia;
      try {
        const room = people([1]);
        const h = renderChat(room);
        h.update(people([1, 2]));
        expect(h.target.querySelectorAll("[data-chat-row]").length).toBe(2);
        expect(arriving(h.target)).toEqual([]);
        h.update({
          ...people([1, 2]),
          messages: people([1, 2]).messages.map((m) =>
            m.id === 2 ? { ...m, reactions: { "🎉": ["me@test"] } } : m,
          ),
        });
        // A new chip still comes in, as a 140 ms fade (CSS: motion-reduce:), not as a pop.
        const chip = h.target.querySelector<HTMLElement>(
          "[data-reaction-arrive]",
        )!;
        expect(
          chip.classList.contains("motion-reduce:animate-reaction-fade"),
        ).toBe(true);
      } finally {
        window.matchMedia = original;
      }
    });
    // Reactions "R2" (Gimenes): a new chip pops and its slot opens; a count that moves rolls, and up also bumps.
    describe("reaction chips that move", () => {
      const reacted = (reactions: Record<string, string[]>): Room => {
        const room = people([1]);
        room.messages[0] = { ...room.messages[0], reactions };
        return room;
      };
      const chip = (target: HTMLElement, emoji: string) =>
        [
          ...target.querySelectorAll<HTMLElement>(
            "[data-message-reactions] button[aria-pressed]",
          ),
        ].find((node) => node.textContent!.includes(emoji))!;
      // The classes of the number that comes in (not the old one that leaves).
      const incoming = (target: HTMLElement, emoji: string) => [
        ...chip(target, emoji).querySelector(
          "[data-reaction-number] > span:not([data-reaction-old])",
        )!.classList,
      ];
      const state = (target: HTMLElement, emoji: string) => {
        const node = chip(target, emoji);
        return {
          classes: [...node.classList].filter((name) =>
            name.includes("animate-"),
          ),
          emoji: [
            ...node.querySelector("[data-reaction-emoji]")!.classList,
          ].filter((name) => name.includes("animate-")),
          old: node.querySelector("[data-reaction-old]")?.textContent ?? null,
          number: node
            .querySelector("[data-reaction-number]")!
            .textContent!.replace(
              node.querySelector("[data-reaction-old]")?.textContent ?? "",
              "",
            ),
          slot: node
            .closest("[data-reaction-slot]")!
            .classList.contains("animate-reaction-slot"),
        };
      };
      test("the chips of the first draw and of the copy from IndexedDB do not move", () => {
        const h = renderChat(reacted({ "👍": ["ana@test", "bia@test"] }), {
          live: false,
        });
        h.update(
          reacted({ "👍": ["ana@test", "bia@test", "you@test"] }),
          undefined,
          {
            live: false,
          },
        );
        expect(state(h.target, "👍")).toEqual({
          classes: [],
          emoji: [],
          old: null,
          number: "3",
          slot: false,
        });
        // The first live state is a first draw too.
        h.update(reacted({ "👍": ["ana@test", "bia@test", "you@test"] }));
        expect(state(h.target, "👍").classes).toEqual([]);
        expect(h.target.querySelector("[data-reaction-count]")).toBeNull();
      });
      test("a new chip pops, its emoji wobbles, its count rolls in and its slot opens", () => {
        const h = renderChat(reacted({ "👍": ["ana@test"] }));
        h.update(reacted({ "👍": ["ana@test"], "🎉": ["bia@test"] }));
        expect(state(h.target, "🎉")).toEqual({
          classes: [
            "animate-reaction-pop",
            "motion-reduce:animate-reaction-fade",
          ],
          emoji: ["animate-reaction-wobble", "motion-reduce:animate-none"],
          old: null,
          number: "1",
          slot: true,
        });
        expect(
          chip(h.target, "🎉")
            .querySelector("[data-reaction-number] > span")!
            .classList.contains("animate-count-in-late"),
        ).toBe(true);
        expect(state(h.target, "👍").classes).toEqual([]);
      });
      test("a count that goes up bumps the chip and rolls the number up; down rolls it down, no bump", () => {
        const h = renderChat(reacted({ "👍": ["ana@test"] }));
        h.update(reacted({ "👍": ["ana@test", "bia@test"] }));
        let now = state(h.target, "👍");
        expect(now.classes).toEqual([
          "animate-reaction-bump",
          "motion-reduce:animate-none",
        ]);
        expect(now.emoji).toEqual([
          "animate-reaction-emoji-bump",
          "motion-reduce:animate-none",
        ]);
        expect([now.old, now.number, now.slot]).toEqual(["1", "2", false]);
        const old = chip(h.target, "👍").querySelector<HTMLElement>(
          "[data-reaction-old]",
        )!;
        expect([...old.classList]).toContain("animate-count-out-up");
        expect(incoming(h.target, "👍")).toEqual([
          "col-start-1",
          "row-start-1",
          "animate-count-in-up",
          "motion-reduce:animate-none",
        ]);
        // Reduced motion: the old number is hidden, the new one does not roll (it swaps).
        expect([...old.classList]).toContain("motion-reduce:hidden");
        expect(chip(h.target, "👍").getAttribute("data-reaction-count")).toBe(
          "up",
        );
        // The same rows again (a receipt, a typing line): nothing starts again.
        h.update(reacted({ "👍": ["ana@test", "bia@test"] }));
        expect(state(h.target, "👍").classes).toEqual([
          "animate-reaction-bump",
          "motion-reduce:animate-none",
        ]);
        // You +1: a second bump, under the other name of the keyframes, so it starts again.
        h.update(reacted({ "👍": ["ana@test", "bia@test", "you@test"] }));
        expect(state(h.target, "👍").classes).toEqual([
          "animate-reaction-bump-again",
          "motion-reduce:animate-none",
        ]);
        expect(state(h.target, "👍").old).toBe("2");
        // Down: the number rolls down, the chip does not bump.
        h.update(reacted({ "👍": ["ana@test", "bia@test"] }));
        now = state(h.target, "👍");
        expect(now.classes).toEqual([]);
        expect(now.emoji).toEqual([]);
        expect([now.old, now.number]).toEqual(["3", "2"]);
        expect(incoming(h.target, "👍")).toContain("animate-count-in-down");
        expect(incoming(h.target, "👍")).not.toContain("animate-count-in-up");
        expect(chip(h.target, "👍").getAttribute("data-reaction-count")).toBe(
          "down",
        );
        expect([
          ...chip(h.target, "👍").querySelector("[data-reaction-old]")!
            .classList,
        ]).toContain("animate-count-out-down");
        // After its roll the old number is gone, so the chip keeps the width of the number it shows.
        chip(h.target, "👍")
          .querySelector("[data-reaction-old]")!
          .dispatchEvent(new window.Event("animationend"));
        flushSync();
        expect(state(h.target, "👍").old).toBeNull();
        // A chip that left and comes back pops in again.
        h.update(reacted({}));
        h.update(reacted({ "👍": ["bia@test"] }));
        expect(state(h.target, "👍").classes).toEqual([
          "animate-reaction-pop",
          "motion-reduce:animate-reaction-fade",
        ]);
        expect(incoming(h.target, "👍")).toContain("animate-count-in-late");
      });
      test("the last reaction leaving rolls the number down to 0, then the chip folds away", () => {
        const h = renderChat(
          reacted({ "👍": ["ana@test"], "🎉": ["you@test", "bia@test"] }),
        );
        h.update(reacted({ "🎉": ["you@test", "bia@test"] }));
        // Still there, in its place (first), with 0 rolling in from above and 1 leaving below.
        const chips = () =>
          [
            ...h.target.querySelectorAll<HTMLElement>(
              "[data-message-reactions] button[aria-pressed]",
            ),
          ].map(
            (node) => node.querySelector("[data-reaction-emoji]")!.textContent,
          );
        expect(chips()).toEqual(["👍", "🎉"]);
        const now = state(h.target, "👍");
        expect([now.old, now.number, now.classes]).toEqual(["1", "0", []]);
        expect(incoming(h.target, "👍")).toContain("animate-count-in-down");
        const slot = chip(h.target, "👍").closest<HTMLElement>(
          "[data-reaction-slot]",
        )!;
        expect(slot.hasAttribute("data-reaction-leaving")).toBe(true);
        expect([...slot.classList]).toEqual(
          expect.arrayContaining([
            "animate-reaction-slot-close",
            "pointer-events-none",
            // Reduced motion: a short fade, so its animationend still removes the chip.
            "motion-reduce:animate-reaction-fade-out",
          ]),
        );
        expect([...slot.classList]).not.toContain("motion-reduce:hidden");
        // It reacts no more, also not from the keyboard.
        expect(chip(h.target, "👍").hasAttribute("disabled")).toBe(true);
        // The fold ends: the chip is gone.
        slot.dispatchEvent(new window.Event("animationend"));
        flushSync();
        expect(chips()).toEqual(["🎉"]);
        // The message's last reaction leaving: its whole row stays until the chip folds, then goes.
        h.update(reacted({}));
        expect(chips()).toEqual(["🎉"]);
        expect(h.target.querySelector("[data-reaction-row]")).not.toBeNull();
        chip(h.target, "🎉")
          .closest("[data-reaction-slot]")!
          .dispatchEvent(new window.Event("animationend"));
        flushSync();
        expect(h.target.querySelector("[data-message-reactions]")).toBeNull();
      });
      test("a new chip's slot clips it while it opens, so it does not paint over the 🙂 button", () => {
        const h = renderChat(reacted({ "👍": ["ana@test"] }));
        h.update(reacted({ "👍": ["ana@test"], "🎉": ["bia@test"] }));
        const slot = chip(h.target, "🎉").closest<HTMLElement>(
          "[data-reaction-slot]",
        )!;
        expect([...slot.classList]).toContain("overflow-x-clip");
        expect([...chip(h.target, "🎉").classList]).toContain("origin-left");
        slot.dispatchEvent(new window.Event("animationend"));
        flushSync();
        // Opened: it clips nothing (a focus ring stays whole).
        expect([...slot.classList]).not.toContain("overflow-x-clip");
        expect(
          [
            ...chip(h.target, "👍").closest("[data-reaction-slot]")!.classList,
          ].some((name) => name.includes("overflow")),
        ).toBe(false);
      });
    });
  });
  // The conversation sits at the foot of the chat (Gimenes, as in WhatsApp): with few messages the space is above it.
  test("the timeline is anchored at the bottom of the chat", () => {
    const h = renderChat({
      ...fixture(),
      messages: [{ ...message(1, "only one"), author: "ana@test", kind: null }],
    });
    const timeline = h.target.querySelector<HTMLElement>(
      "[data-chat-timeline]",
    )!;
    expect(timeline.classList.contains("mt-auto")).toBe(true);
    expect(timeline.classList.contains("shrink-0")).toBe(true);
  });
  describe("copy in the timeline", () => {
    const people = (): Room => ({
      ...fixture(),
      messages: [
        { ...message(1, "hello world"), author: "ana@test", kind: null },
        { ...message(2, "second message"), author: "bia@test", kind: null },
      ],
    });
    const textOf = (target: HTMLElement, id: number) =>
      target.querySelector(`[data-chat-message="${id}"] [data-rich-content]`)!;
    // The text node that holds a message's words.
    const wordsOf = (node: Node): Node =>
      node.nodeType === Node.TEXT_NODE && node.textContent?.trim()
        ? node
        : [...node.childNodes].map(wordsOf).find(Boolean)!;
    const select = (from: [Node, number], to: [Node, number]) => {
      const range = window.document.createRange();
      range.setStart(...from);
      range.setEnd(...to);
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
    };
    const copy = (on: Element) => {
      const event = new (
        window as unknown as { ClipboardEvent: typeof ClipboardEvent }
      ).ClipboardEvent("copy", {
        bubbles: true,
        cancelable: true,
        clipboardData: new (
          window as unknown as { DataTransfer: typeof DataTransfer }
        ).DataTransfer(),
      });
      on.dispatchEvent(event);
      return {
        text: event.clipboardData!.getData("text/plain"),
        native: !event.defaultPrevented,
      };
    };
    const line = (
      m: import("../web/app/chatTypes").ChatMessage,
      text: string,
    ) =>
      `[09:00, ${new Date(m.ts).toLocaleDateString(undefined)}] ${vb.name(m.author)}: ${text}`;
    afterEach(() => window.getSelection()?.removeAllRanges());

    test("a part of one message's text copies as the browser copies it", () => {
      const h = renderChat(people());
      flushSync();
      const text = textOf(h.target, 1);
      const words = wordsOf(text);
      select([words, 2], [words, 7]);
      expect(window.getSelection()!.toString()).toBe("llo w");
      expect(copy(text)).toEqual({ text: "", native: true });
    });

    test("a part of one message's text that ends past the text copies only that part, not the full message", () => {
      const h = renderChat(people());
      flushSync();
      const text = textOf(h.target, 1);
      const words = wordsOf(text);
      const body = h.target.querySelector(
        '[data-chat-message="1"] [data-message-body]',
      )!;
      select([words, 6], [body, body.childNodes.length]);
      expect(copy(text)).toEqual({ text: "world", native: false });
    });

    test("a selection across messages copies the selected part of each message, one line each", () => {
      const room = people();
      const h = renderChat(room);
      flushSync();
      const first = textOf(h.target, 1);
      const a = wordsOf(first);
      const b = wordsOf(textOf(h.target, 2));
      select([a, 6], [b, 6]);
      expect(copy(first)).toEqual({
        text: `${line(room.messages[0]!, "world")}\n${line(room.messages[1]!, "second")}`,
        native: false,
      });
      select([a, 0], [b, "second message".length]);
      expect(copy(first).text).toBe(
        `${line(room.messages[0]!, "hello world")}\n${line(room.messages[1]!, "second message")}`,
      );
    });

    test("a selection in a field (the edit box) copies as the browser copies it", () => {
      const h = renderChat(people());
      flushSync();
      const body = h.target.querySelector(
        '[data-chat-message="1"] [data-message-body]',
      )!;
      const field = window.document.createElement("textarea");
      field.value = "hello world";
      body.append(field);
      select(
        [body, body.childNodes.length - 1],
        [body, body.childNodes.length],
      );
      expect(copy(field)).toEqual({ text: "", native: true });
    });

    test("with no selection the copy is the browser's", () => {
      const h = renderChat(people());
      flushSync();
      const text = textOf(h.target, 1);
      const words = wordsOf(text);
      select([words, 3], [words, 3]);
      expect(copy(text)).toEqual({ text: "", native: true });
    });
  });
  test("production endcard shows requested corrections without rewriting verified or done state", async () => {
    const room = fixture();
    room.epics = [
      {
        id: "e",
        title: "Deployed",
        tasks: [],
        prod: { stage: "verified", at: 1000, note: "Verified deployment" },
      },
    ];
    room.messages = [
      { ...message(2, "please change it"), author: room.me, kind: null },
    ];
    const h = renderChat(room);
    flushSync();
    expect(
      h.target.querySelector("[data-chat-production]")?.textContent,
    ).toContain("🚀↻");
    expect(
      h.target.querySelector("[data-chat-production]")?.textContent,
    ).toContain("correções em andamento");
    expect(
      h.target.querySelector("[data-chat-production]")?.textContent,
    ).not.toContain("Verified deployment");
    const done = {
      ...room,
      epics: [{ ...room.epics[0]!, done: true }],
    };
    h.update(done);
    await tick();
    flushSync();
    expect(h.target.querySelector("[data-chat-end]")?.textContent).toContain(
      "Agent fez",
    );
    expect(
      h.target.querySelector("[data-chat-production]")?.textContent,
    ).toContain("✓✓");
    expect(
      h.target.querySelector("[data-chat-production]")?.textContent,
    ).toContain("Verified deployment");
    expect(
      h.target.querySelector("[data-chat-production]")?.textContent,
    ).not.toContain("correções em andamento");
  });
  test("the production endcard's × hides this deploy until a new one", async () => {
    globalThis.localStorage?.clear();
    const room = fixture();
    room.epics = [
      {
        id: "e",
        title: "Deployed",
        tasks: [],
        prod: { stage: "deployed", at: 1000 },
      },
    ];
    const h = renderChat(room);
    flushSync();
    const dismiss = h.target.querySelector<HTMLButtonElement>(
      "[data-chat-production-dismiss]",
    );
    expect(dismiss?.getAttribute("aria-label")).toBe("Dispensar");
    dismiss?.click();
    flushSync();
    expect(h.target.querySelector("[data-chat-production]")).toBeNull();
    h.update({ ...room, epics: [{ ...room.epics[0]! }] });
    await tick();
    flushSync();
    expect(h.target.querySelector("[data-chat-production]")).toBeNull();
    h.update({
      ...room,
      epics: [{ ...room.epics[0]!, prod: { stage: "deployed", at: 2000 } }],
    });
    await tick();
    flushSync();
    expect(h.target.querySelector("[data-chat-production]")).not.toBeNull();
    globalThis.localStorage?.clear();
  });
  test("older bare file chips request one canonical index and replace localized fallback with the exact escaped filename", async () => {
    const url = "https://deco-chat.test/api/books/abc123/files/aa11";
    const room: Room = {
      ...fixture(),
      id: "abc123",
      filesAll: false,
      files: [],
      messages: [message(91, url), message(92, url)],
    };
    const sent: RoomCommand[] = [],
      opened: string[] = [];
    const owner = createFileChipIndex(
      room.id,
      room.me,
      () => true,
      async (command) => {
        sent.push(command);
        return { ok: true };
      },
    );
    owner.sync(room);
    const actions: ChatProps["actions"] = {
      request: async () => ({ ok: true }),
      draftReply: () => {},
      reply: () => {},
      navigate: () => {},
      openFile: (file) => opened.push(file.id),
      ensureFileIndex: () => {
        void owner.load();
      },
    };
    const { target, update } = renderChat(room, {
      vb: bridge({
        pageUrl: "https://deco-chat.test/b/abc123",
        t: (text) => (text === "arquivo" ? "file" : text),
      }),
      actions,
    });
    await tick();
    flushSync();
    const chip = () =>
      target.querySelector<HTMLAnchorElement>('#m91 [data-rich-link="file"]')!;
    expect(chip().textContent).toContain("file");
    expect(chip().title).toBe("file");
    expect(sent).toEqual([{ t: "files.get" }]);
    const file = {
      id: "aa11",
      name: "<b>Older report</b>.md",
      type: "text/markdown",
      author: "you@test",
      ts: 1,
      size: 12,
    };
    const full = {
      ...room,
      filesAll: true,
      files: [{ ...file, id: "bb22", ts: 2 }, file],
    };
    owner.sync(full);
    update(full);
    await tick();
    flushSync();
    expect(chip().textContent).toContain(file.name);
    expect(chip().textContent).toContain("v1");
    expect(chip().querySelector("b")).toBeNull();
    expect(chip().getAttribute("href")).toBe("/api/books/abc123/files/aa11");
    chip().click();
    expect(opened).toEqual(["aa11"]);
    expect(sent).toHaveLength(1);
    owner.dispose();
  }, 30_000);
  test("fenced code is a keyboard focus target without changing its canonical text", () => {
    const code = "const wide = " + "x".repeat(240) + ";";
    const room = {
      ...fixture(),
      messages: [message(1, "```js\n" + code + "\n```")],
    };
    const { target } = renderChat(room);
    const pre = target.querySelector<HTMLPreElement>(
      "#m1 [data-rich-content] pre",
    );
    expect(pre).not.toBeNull();
    expect(pre!.tabIndex).toBe(0);
    expect(pre!.textContent?.trim()).toBe(code);
    pre!.focus();
    expect(document.activeElement).toBe(pre);
    expect(pre!.classList.contains("focus-visible:outline-ring")).toBe(true);
  });
  test("rich content preserves safe semantics and exact direct actions without HTML hooks", () => {
    const file = {
      id: "aa11",
      name: "report.html",
      type: "text/html",
      author: "you@test",
      size: 10,
      ts: 1,
    };
    const room = {
      ...fixture(),
      id: "abc123",
      files: [file],
      messages: [
        message(
          1,
          '<details open><summary>More</summary>\n\n**Body** @AI :fire: [message](#m12) [thread](#eabc) [file](/api/books/abc123/files/aa11) [external](https://example.test)\n\n</details>\n\n<div id="m99" class="vcard" data-cardbtn="evil" onclick="evil()"><b>safe</b></div><script>evil()</script>',
        ),
      ],
    };
    const navigated: number[] = [],
      threads: string[] = [],
      files: string[] = [];
    const { target } = renderChat(room, {
      vb: bridge({ pageUrl: "https://example.test/b/abc123" }),
      actions: {
        request: async (): Promise<CommandOutcome> => ({ ok: true }),
        draftReply: () => {},
        reply: () => {},
        navigate: (id) => navigated.push(id),
        openFile: (attachment) => files.push(attachment.id),
        navigateRich: (target) => threads.push(target.id || ""),
      },
    });
    const body = target.querySelector("#m1 [data-rich-content]")!;
    expect(body.querySelector("details[open] summary")?.textContent).toBe(
      "More",
    );
    expect(body.querySelector("strong")?.textContent).toBe("Body");
    expect(body.querySelector('[data-rich-mention="ai"]')?.textContent).toBe(
      "@AI",
    );
    expect(body.textContent).toContain("🔥");
    expect(
      body.querySelector("script,[onclick],[data-cardbtn],.vcard,#m99") ===
        null,
    ).toBe(true);
    body
      .querySelector<HTMLAnchorElement>('[data-rich-link="message"]')!
      .click();
    body.querySelector<HTMLAnchorElement>('[data-rich-link="thread"]')!.click();
    body.querySelector<HTMLAnchorElement>('[data-rich-link="file"]')!.click();
    expect(navigated).toEqual([12]);
    expect(threads).toEqual(["abc"]);
    expect(files).toEqual(["aa11"]);
    const external = body.querySelector<HTMLAnchorElement>(
      'a[href="https://example.test"]',
    )!;
    expect(external.target).toBe("_blank");
    expect(external.rel).toContain("noopener");
  }, 30_000);
  test("live cards expose four-series legend/axis/tooltips, Field delta and primary links", async () => {
    const card = {
      root: "c",
      elements: {
        c: { type: "Card", children: ["v", "fields", "actions"] },
        v: {
          type: "Chart",
          props: {
            title: "Live metrics",
            kind: "line",
            labels: ["A", "B", "C"],
            series: [
              { name: "Revenue", values: [0, 40, 80] },
              { name: "Cost", values: [-20, 10, 0] },
              { name: "<img src=x>", values: [5, 10, 20] },
              { name: "Fourth", values: [2, 1, 0] },
            ],
          },
        },
        fields: { type: "Fields", children: ["f"] },
        f: {
          type: "Field",
          props: {
            label: "Metric",
            value: "4",
            delta: "-3%",
            good: "down",
            trend: "Safe <b>trend</b>",
          },
        },
        actions: { type: "Actions", children: ["link"] },
        link: {
          type: "LinkButton",
          props: {
            label: "Primary external",
            url: "https://example.test/",
            style: "primary",
          },
        },
      },
    };
    const { target } = renderChat({
      ...fixture(),
      id: "abc123",
      messages: [{ ...message(331, "Live card"), card: JSON.stringify(card) }],
    });
    await expectInteractiveReady(target);
    expect(
      target.querySelectorAll("[data-card-chart-legend] > span"),
    ).toHaveLength(4);
    expect(
      [...target.querySelectorAll("[data-card-chart-axis] span")].map(
        (node) => node.textContent,
      ),
    ).toEqual(["80", "30", "-20"]);
    expect(target.querySelectorAll("[data-card-chart] polyline")).toHaveLength(
      4,
    );
    expect(
      target.querySelectorAll("[data-card-chart] rect title"),
    ).toHaveLength(3);
    expect(target.querySelector("[data-card-chart] img")).toBe(null);
    expect(target.textContent).toContain("Safe <b>trend</b>");
    expect(target.querySelector("dd")?.textContent).toContain("-3%");
    const link = target.querySelector<HTMLAnchorElement>(
      'a[href="https://example.test/"]',
    )!;
    expect(!!link).toBe(true);
    expect(link.classList.contains("bg-primary")).toBe(true);
    expect(link.rel).toBe("noopener noreferrer");
  });
  test("native card catalog keeps plain text, table expansion, owner-only replies and canonical answer state", async () => {
    const input = JSON.parse(
      readFileSync(
        new URL("./fixtures/card-wire.json", import.meta.url),
        "utf8",
      ),
    ).input;
    const q = {
      ...message(31, "Surrounding **message**"),
      author: fixture().me,
      card: JSON.stringify(input),
    };
    let room: Room = { ...fixture(), id: "abc123", messages: [q] };
    const sent: RoomCommand[] = [];
    let resolve!: (result: CommandOutcome) => void;
    const { target, update } = renderChat(room, {
      actions: {
        request: (command) => {
          sent.push(command);
          return new Promise((done) => (resolve = done));
        },
        draftReply: () => {},
        reply: () => {},
        navigate: () => {},
        openFile: () => {},
      },
    });
    await expectInteractiveReady(target);
    const card = target.querySelector("[data-card]")!;
    expect(card.textContent).toContain("historical alias");
    expect(card.querySelector("td")?.textContent).toBe("1");
    expect(card.querySelector("polyline") !== null).toBe(true);
    expect(card.querySelector("img")?.getAttribute("src")).toBe(
      "/api/books/abc123/files/aa11",
    );
    const tableTrigger = Array.from(card.querySelectorAll("button")).find(
      (button) => button.textContent?.includes("Abrir em tela cheia"),
    )!;
    tableTrigger.click();
    flushSync();
    await tick();
    expect(document.querySelector('[role="dialog"] table') !== null).toBe(true);
    document
      .querySelector<HTMLButtonElement>('[role="dialog"] [data-dialog-close]')!
      .click();
    flushSync();
    await tick();
    const button = card.querySelector<HTMLButtonElement>(
      '[data-card-answer="3"]',
    )!;
    button.click();
    button.click();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      t: "msg",
      thread: "e",
      reply_to: 31,
      text: "3",
    });
    resolve({ ok: true });
    await tick();
    flushSync();
    expect(
      target.querySelector('[data-card-answer="3"]')?.hasAttribute("disabled"),
    ).toBe(true);
    room = {
      ...room,
      messages: [
        q,
        { ...message(32, "3"), author: room.me, kind: null, reply_to: 31 },
      ],
    };
    update(room);
    expect(target.querySelector('[data-card-answer="3"]') === null).toBe(true);
    expect(target.querySelector('[data-card-picked="3"]') !== null).toBe(true);
    update({ ...room, messages: [{ ...q, card: "{invalid" }] });
    expect(target.querySelector("[data-card]") === null).toBe(true);
    expect(target.querySelector("[data-rich-content]")?.textContent).toBe(
      "Surrounding message",
    );
  }, 30_000);
  test("choices populate editable composer drafts with Other and never submit", async () => {
    const q = {
      ...message(41, "Question"),
      author: fixture().me,
      choices: JSON.stringify({ options: ["First", "Second"], multi: false }),
    };
    const room = { ...fixture(), messages: [q] };
    const drafts: { messageId: number; thread: string; text: string }[] = [],
      commands: RoomCommand[] = [];
    const { target, update } = renderChat(room, {
      actions: {
        request: async (command) => {
          commands.push(command);
          return { ok: true };
        },
        draftReply: (draft) => drafts.push(draft),
        reply: () => {},
        navigate: () => {},
        openFile: () => {},
      },
    });
    await expectInteractiveReady(target);
    const radios = target.querySelectorAll<HTMLButtonElement>(
      '[data-choices] [role="radio"]',
    );
    radios[0].click();
    flushSync();
    expect(drafts.at(-1)).toEqual({
      messageId: 41,
      thread: "e",
      text: "First",
    });
    radios[2].click();
    flushSync();
    expect(drafts.at(-1)?.text).toBe("");
    expect(commands).toHaveLength(0);
    const detached = radios[0];
    update({
      ...room,
      messages: [
        {
          ...q,
          choices: JSON.stringify({
            options: ["First", "Second"],
            closed: "terminal",
          }),
        },
      ],
    });
    detached.click();
    flushSync();
    expect(drafts).toHaveLength(2);
    expect(
      target.querySelector(
        '[data-choices] input, [data-choices] [role="radio"]',
      ) === null,
    ).toBe(true);
    expect(target.textContent).toContain("foi pro terminal");
    update({ ...room, me: "you@test", messages: [q] });
    expect(
      target.querySelector(
        '[data-choices] input, [data-choices] [role="radio"]',
      ) === null,
    ).toBe(true);
  }, 30_000);
  test("multi choices keep option order and Other clears draft without submitting", async () => {
    const q = {
        ...message(42, "Question"),
        author: fixture().me,
        choices: JSON.stringify({ options: ["First", "Second"], multi: true }),
      },
      drafts: string[] = [];
    const { target } = renderChat(
      { ...fixture(), messages: [q] },
      {
        actions: {
          request: async () => ({ ok: true }),
          draftReply: (draft) => drafts.push(draft.text),
          reply: () => {},
          navigate: () => {},
          openFile: () => {},
        },
      },
    );
    await expectInteractiveReady(target);
    const checks = target.querySelectorAll<HTMLButtonElement>(
      '[data-choices] [role="checkbox"]',
    );
    for (const index of [1, 0, 2]) {
      checks[index].click();
      flushSync();
    }
    expect(drafts).toEqual(["Second", "First · Second", ""]);
  }, 30_000);
  test("Aprovar and Negar answer in one click, and target removal suppresses late errors", async () => {
    const q = {
      ...message(51, "⏸ Seu Claude pede permissão"),
      author: fixture().me,
      choices: '{"options":["Aprovar","Negar"],"multi":false}',
    };
    const room = { ...fixture(), messages: [q] };
    const sent: RoomCommand[] = [];
    let resolve!: (result: CommandOutcome) => void;
    // A waiting permission is in the composer now (composer-ask-dom.test.ts); the thread body leaves it out. Its
    // buttons still show where a thread starts from it (the origin above the thread).
    const { target, update } = renderChat(room, {
      origin: q,
      list: [],
      actions: {
        request: (command) => {
          sent.push(command);
          return new Promise((done) => (resolve = done));
        },
        draftReply: () => {},
        reply: () => {},
        navigate: () => {},
        openFile: () => {},
      },
    });
    await expectInteractiveReady(target);
    // Gimenes #7427, #7430: no confirmation dialog for Aprovar or Negar.
    target
      .querySelector<HTMLButtonElement>('[data-permission-value="Aprovar"]')!
      .click();
    flushSync();
    await tick();
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    expect(sent[0]).toMatchObject({ t: "msg", text: "Aprovar", reply_to: 51 });
    update({ ...room, messages: [] }, undefined, { origin: null });
    resolve({ ok: false, error: "late permission failure" });
    await tick();
    flushSync();
    await expectAlertDialogClosed();
    expect(target.textContent).not.toContain("late permission failure");
  }, 30_000);
  test("Negar answers in one click too (Gimenes #7430)", async () => {
    const q = {
      ...message(52, "⏸ Seu Claude pede permissão"),
      author: fixture().me,
      choices: '{"options":["Aprovar","Negar"],"multi":false}',
    };
    const sent: RoomCommand[] = [];
    const { target } = renderChat(
      { ...fixture(), messages: [q] },
      {
        origin: q,
        list: [],
        actions: {
          request: async (command) => {
            sent.push(command);
            return { ok: true };
          },
          draftReply: () => {},
          reply: () => {},
          navigate: () => {},
          openFile: () => {},
        },
      },
    );
    await expectInteractiveReady(target);
    target
      .querySelector<HTMLButtonElement>('[data-permission-value="Negar"]')!
      .click();
    flushSync();
    await tick();
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    expect(sent[0]).toMatchObject({ t: "msg", text: "Negar", reply_to: 52 });
  }, 30_000);
  test("Aprovar sempre para <host> is one more option after Aprovar: it makes the rule, then approves", async () => {
    const q = {
      ...message(53, "⏸ Seu Claude pede permissão: **mcp__x__navigate**"),
      author: fixture().me,
      choices: JSON.stringify({
        options: ["Aprovar", "Negar"],
        multi: false,
        target: { tool: "mcp__x__navigate", hosts: ["studio.example.com"] },
      }),
    };
    const sent: RoomCommand[] = [];
    const { target } = renderChat(
      { ...fixture(), messages: [q] },
      {
        origin: q,
        list: [],
        actions: {
          request: async (command) => {
            sent.push(command);
            return { ok: true };
          },
          draftReply: () => {},
          reply: () => {},
          navigate: () => {},
          openFile: () => {},
        },
      },
    );
    await expectInteractiveReady(target);
    const pills = [
      ...target.querySelectorAll<HTMLButtonElement>("[data-permission] button"),
    ];
    expect(pills.map((b) => b.textContent?.trim())).toEqual([
      "Aprovar",
      "Aprovar sempre para studio.example.com",
      "Negar",
    ]);
    pills[1]!.click();
    flushSync();
    await tick();
    await tick();
    expect(sent[0]).toEqual({
      t: "approveRule.add",
      tool: "mcp__x__navigate",
      host: "studio.example.com",
    });
    expect(sent[1]).toMatchObject({ t: "msg", text: "Aprovar", reply_to: 53 });
  }, 30_000);
  test("poll votes retain canonical pressed state, report failure and gate closure by author", async () => {
    const q = { ...message(61, ""), poll: "p" };
    const poll = {
      id: "p",
      question: "Vote",
      options: ["First", "Second"],
      author: fixture().me,
      multi: true,
      closed: false,
      votes: [[], []],
    };
    const room = { ...fixture(), messages: [q], polls: { p: poll } };
    const sent: RoomCommand[] = [];
    let resolve!: (result: CommandOutcome) => void;
    const { target, update } = renderChat(room, {
      actions: {
        request: (command) => {
          sent.push(command);
          return new Promise((done) => (resolve = done));
        },
        draftReply: () => {},
        reply: () => {},
        navigate: () => {},
        openFile: () => {},
      },
    });
    await expectInteractiveReady(target);
    const stale = target.querySelector<HTMLButtonElement>('[data-vote="0"]')!;
    stale.click();
    expect(sent[0]).toEqual({ t: "vote", id: "p", opt: 0 });
    expect(stale.getAttribute("aria-pressed")).toBe("false");
    resolve({ ok: false, error: "server refused" });
    await tick();
    flushSync();
    expect(target.textContent).toContain("server refused");
    update({ ...room, polls: { p: { ...poll, votes: [[room.me], []] } } });
    expect(
      target.querySelector('[data-vote="0"]')?.getAttribute("aria-pressed"),
    ).toBe("true");
    expect(target.querySelector("[data-poll-close]") !== null).toBe(true);
    update({ ...room, me: "you@test" });
    expect(target.querySelector("[data-poll-close]") === null).toBe(true);
    const before = sent.length;
    stale.click();
    expect(sent).toHaveLength(before);
  }, 30_000);
  test("poll card fills each row to its share, marks mine, shows 3 voters then +X, and closure", async () => {
    const q = { ...message(62, ""), poll: "p" };
    const me = fixture().me;
    const poll = {
      id: "p",
      question: "Lunch?",
      options: ["Pizza", "Sushi", "Salad"],
      author: me,
      multi: false,
      closed: false,
      votes: [[me, "a@test", "b@test", "d@test"], ["c@test"], []],
    };
    const room = { ...fixture(), messages: [q], polls: { p: poll } };
    const { target, update } = renderChat(room, {
      actions: {
        request: async () => ({ ok: true }),
        draftReply: () => {},
        reply: () => {},
        navigate: () => {},
        openFile: () => {},
      },
    });
    await expectInteractiveReady(target);
    const card = target.querySelector<HTMLElement>('[data-poll="p"]')!;
    expect(card.querySelector("[data-poll-votes]")?.textContent).toBe(
      "5 votos",
    );
    expect(card.textContent).not.toContain("Escolha uma");
    const votes = Array.from(
      card.querySelectorAll<HTMLButtonElement>("[data-vote]"),
    );
    const rows = Array.from(
      card.querySelectorAll<HTMLElement>("[data-vote-row]"),
    );
    expect(votes.map((vote) => vote.getAttribute("aria-pressed"))).toEqual([
      "true",
      "false",
      "false",
    ]);
    expect(
      rows.map((row) =>
        row.querySelector("[data-vote-bar]")!.getAttribute("value"),
      ),
    ).toEqual(["80", "20", "0"]);
    // Voters always show: at most 3 faces, then a count; nobody, no faces.
    const voters = rows.map((row) => row.querySelector("[data-vote-voters]"));
    expect(
      voters.map((cell) => cell?.querySelectorAll("[data-avatar]").length ?? 0),
    ).toEqual([3, 1, 0]);
    expect(voters[0]?.querySelector("[data-vote-more]")?.textContent).toBe(
      "+1",
    );
    expect(voters[1]?.querySelector("[data-vote-more]") ?? null).toBe(null);
    expect(rows.map((row) => row.textContent?.trim().endsWith("%"))).toEqual([
      true,
      true,
      true,
    ]);
    expect(rows[0].className).toContain("bg-brand-purple/15");
    expect(card.querySelector("[data-poll-close]")?.textContent).toBe(
      "Encerrar votação",
    );
    update({ ...room, polls: { p: { ...poll, closed: true } } });
    flushSync();
    expect(card.querySelector("[data-poll-close]") === null).toBe(true);
    expect(card.textContent).toContain("Votação encerrada");
    expect(votes.every((vote) => vote.disabled)).toBe(true);
    // A closed poll still shows who voted.
    expect(
      Array.from(card.querySelectorAll("[data-vote-row]")).map(
        (row) =>
          row.querySelectorAll("[data-vote-voters] [data-avatar]").length,
      ),
    ).toEqual([3, 1, 0]);
  }, 30_000);
  test("dense supported card tables stay accessible through lazy full-data dialogs", async () => {
    const elements: Record<string, unknown> = {
      c: { type: "Card", children: ["a", "b", "c2"] },
    };
    for (const id of ["a", "b", "c2"])
      elements[id] = {
        type: "Table",
        props: {
          headers: [id],
          rows: Array.from({ length: 50 }, (_, row) =>
            Array.from({ length: 10 }, (_, col) => `${id}-${row}-${col}`),
          ),
        },
      };
    const { target } = renderChat({
      ...fixture(),
      messages: [
        {
          ...message(72, "Tables"),
          card: JSON.stringify({ root: "c", elements }),
        },
      ],
    });
    await expectInteractiveReady(target);
    expect(target.querySelectorAll("[data-card-table]")).toHaveLength(3);
    expect(
      target.querySelectorAll("[data-card-table] td").length,
    ).toBeLessThanOrEqual(1000);
    const tables = target.querySelectorAll("[data-card-table]");
    tables[2].querySelector<HTMLButtonElement>("button")!.click();
    flushSync();
    await tick();
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
      "c2-49-9",
    );
  }, 30_000);
  test("lost poll ACK disables repeat toggles until late canonical vote reconciles", async () => {
    const q = { ...message(81, ""), poll: "p" },
      poll = {
        id: "p",
        question: "Vote",
        options: ["First", "Second"],
        author: fixture().me,
        multi: false,
        closed: false,
        votes: [[], []],
      },
      room = { ...fixture(), messages: [q], polls: { p: poll } },
      sent: RoomCommand[] = [];
    let resolve!: (result: CommandOutcome) => void;
    const { target, update } = renderChat(room, {
      actions: {
        request: (command) => {
          sent.push(command);
          return new Promise((done) => (resolve = done));
        },
        draftReply: () => {},
        reply: () => {},
        navigate: () => {},
        openFile: () => {},
      },
    });
    await expectInteractiveReady(target);
    const vote = target.querySelector<HTMLButtonElement>('[data-vote="0"]')!;
    vote.click();
    resolve({ ok: false, error: "disconnected" });
    await tick();
    flushSync();
    expect(target.textContent).toContain("Ainda sem confirmação");
    expect(vote.disabled).toBe(true);
    vote.click();
    expect(sent).toHaveLength(1);
    update({ ...room, polls: { p: { ...poll, votes: [[room.me], []] } } });
    const current = target.querySelector<HTMLButtonElement>('[data-vote="0"]')!;
    expect(current.disabled).toBe(false);
    expect(current.getAttribute("aria-pressed")).toBe("true");
    expect(sent).toHaveLength(1);
  }, 30_000);
  test("streaming typing notes and repeated text updates retain message anchors", async () => {
    let room: Room = {
      ...fixture(),
      messages: [message(1, "")],
      typing: { "1": "smart" },
    };
    const { target, update } = renderChat(room, {
      vb: bridge({
        typingLabel: () => "com calma",
        typingNote: () => "<img src=x onerror=alert(1)> Working",
      }),
    });
    const row = target.querySelector("#m1")!;
    expect(row.querySelector("[data-message-typing]")?.textContent).toBe(
      "<img src=x onerror=alert(1)> Working…",
    );
    expect(row.querySelector("img")).toBeNull();
    for (const text of ["H", "Hello", "Hello **world**", "Final response"]) {
      room = { ...room, messages: [message(1, text)], typing: {} };
      update(room);
      expect(target.querySelector("#m1")).toBe(row);
      expect(row.querySelector("[data-rich-content]")?.textContent).toBe(
        text.replace(/\*\*/g, ""),
      );
      expect(row.querySelector("[data-message-typing]")).toBeNull();
    }
    update({ ...room, messages: [...room.messages, message(2, "next reply")] });
    expect(target.querySelectorAll("[data-chat-message]")).toHaveLength(2);
    // The hover toolbar mounts on the first pointer or focus in a message.
    expect(target.querySelectorAll("[data-reply]")).toHaveLength(0);
    expect(
      target.querySelectorAll("[data-message-toolbar-entry]"),
    ).toHaveLength(2);
    // Keyboard: the one tab stop opens the toolbar and moves focus to its first button.
    target
      .querySelector<HTMLButtonElement>("#m2 [data-message-toolbar-entry]")!
      .focus();
    await tick();
    flushSync();
    await tick();
    expect(
      document.activeElement?.closest("#m2 [data-message-toolbar]"),
    ).not.toBeNull();
    expect(target.querySelector("#m2 [data-message-toolbar-entry]")).toBeNull();
    // Shift+Tab from after the message lands on the toolbar's last button.
    const lastOfM2 = [
      ...target.querySelectorAll<HTMLElement>(
        "#m2 [data-message-toolbar] button",
      ),
    ].at(-1)!;
    const view = target.ownerDocument.defaultView as unknown as {
      FocusEvent: typeof FocusEvent;
    };
    target
      .querySelector<HTMLButtonElement>("#m1 [data-message-toolbar-entry]")!
      .dispatchEvent(new view.FocusEvent("focus", { relatedTarget: lastOfM2 }));
    await tick();
    flushSync();
    await tick();
    const m1Buttons = [
      ...target.querySelectorAll<HTMLElement>(
        "#m1 [data-message-toolbar] button",
      ),
    ];
    expect(m1Buttons.length).toBeGreaterThan(1);
    expect(document.activeElement).toBe(m1Buttons.at(-1)!);
    update({
      ...room,
      messages: [
        ...room.messages,
        message(2, "next reply"),
        message(3, "third"),
      ],
    });
    flushSync();
    // A screen reader's browse mode clicks without focus.
    target
      .querySelector<HTMLButtonElement>("#m3 [data-message-toolbar-entry]")!
      .click();
    await tick();
    flushSync();
    await tick();
    expect(
      document.activeElement?.closest("#m3 [data-message-toolbar]"),
    ).not.toBeNull();
    hoverMessages(target);
    expect(target.querySelectorAll('[data-reply="1"]')).toHaveLength(1);
  }, 30_000);
  test("empty failed initial history mounts the real older control and clicks explicit retry", async () => {
    const { createChatViewport } =
      await import("../web/features/chat-viewport/controller");
    const room = { ...fixture(), messages: [] };
    let queued = false;
    const sent: RoomCommand[] = [];
    const owner = createChatViewport({
      current: () => true,
      send: (command) => {
        sent.push(command);
        return queued;
      },
      render: () => {},
      selectThread: () => {},
      notice: () => {},
      schedule: () => 0,
      cancel: () => {},
    });
    try {
      owner.sync(room, "e", 1, true);
      owner.ensureFilled();
      const { target } = renderChat(room, {
        ...owner.selection(),
        onloadolder: () => owner.loadOlder(),
      });
      const button = target.querySelector<HTMLButtonElement>("#olderBtn");
      expect(button).not.toBeNull();
      expect(button?.disabled).toBe(false);
      owner.ensureFilled();
      expect(sent).toHaveLength(1);
      queued = true;
      button!.click();
      expect(sent).toEqual([
        { t: "older", thread: "e", before: 0 },
        { t: "older", thread: "e", before: 0 },
      ]);
    } finally {
      owner.dispose();
    }
  }, 30_000);
  test("the avatar column never makes a run's first message taller than its text", () => {
    // A person's photo sits in an inline card whose line box added a descender (45px): the first message then ended
    // 3px below its text, and its run's second message sat farther than the third (Valls). The column is capped at
    // the 40px avatar, for people, agents and the follow-ups' time.
    const { target } = renderChat({
      ...fixture(),
      messages: [
        { ...message(1, "First"), author: "ana@test", kind: null },
        { ...message(2, "Second"), author: "ana@test", kind: null },
        message(3, "An agent"),
      ],
    });
    const columns = target.querySelectorAll<HTMLElement>(
      "[data-message-avatar]",
    );
    expect(columns.length).toBe(3);
    for (const column of columns)
      expect(column.classList).toContain("max-h-10");
  });
  test("seen faces get a short line of their own under the message (no gutter); chips or a status keep the row", () => {
    const pass = (msg_id: number, email = "agent@test") => ({
      msg_id,
      email,
      who: "Codex",
      status: "idle" as const,
      ts: Date.now(),
    });
    // 1: faces only. 2: faces and a 👍. 3: faces and a "doing". 4: a person's message, five faces (three, then "+2").
    const { target } = renderChat({
      ...fixture(),
      messages: [
        message(1, "Faces only"),
        {
          ...message(2, "Faces and a chip"),
          author: "ana@test",
          reactions: { "👍": ["ana@test"] },
        },
        message(3, "Faces and a status"),
        {
          ...message(4, "A person, five faces"),
          author: "ana@test",
          kind: null,
        },
      ],
      acks: [
        pass(1),
        pass(2),
        pass(3),
        { ...pass(3, "c@test"), status: "doing" as const },
        ...["a", "b", "c", "d", "e"].map((who) => pass(4, `${who}@test`)),
      ],
    });
    // No gutter: every message's text has the full width.
    for (const id of [1, 2, 3, 4])
      expect(
        target.querySelector<HTMLElement>(`#m${id} [data-message-body]`)!
          .className,
      ).not.toContain(":pr-");
    const row = (id: number) =>
      target.querySelector<HTMLElement>(`[data-reaction-row="${id}"]`)!;
    for (const id of [1, 4]) {
      expect(row(id).hasAttribute("data-faces-only")).toBe(true);
      // The same 24px row as chips, under the text, right-aligned: it does not hang over the next message (Gimenes).
      expect(row(id).className).not.toContain("absolute");
      expect(row(id).classList).toContain("min-h-6");
      expect(row(id).classList).toContain("justify-end");
    }
    for (const id of [2, 3]) {
      expect(row(id).hasAttribute("data-faces-only")).toBe(false);
      expect(row(id).className).not.toContain("absolute");
    }
    // Three faces and "+2"; on a phone (the md:hidden stack), one face and "+4".
    const stacks = row(4).querySelectorAll(
      "[data-message-footer] .flex.items-end",
    );
    expect(stacks.length).toBe(2);
    expect(stacks[0].querySelectorAll("[data-avatar-stack-item]").length).toBe(
      3,
    );
    expect(
      stacks[0].querySelector("[data-avatar-stack-more]")?.textContent,
    ).toBe("+2");
    expect(stacks[1].classList.contains("md:hidden")).toBe(true);
    expect(stacks[1].querySelectorAll("[data-avatar-stack-item]").length).toBe(
      1,
    );
    expect(
      stacks[1].querySelector("[data-avatar-stack-more]")?.textContent,
    ).toBe("+4");
  });
  test("spacing comes from the layout: a group starts 24px down whatever sits under the message above, a run 6px", () => {
    // 1 and 2: one agent's run (2 has a reaction). 3: someone else, a new group right after a row. 4: a reply from
    // the same agent (its own group). 5: a new group after a message with nothing under it.
    const { target } = renderChat({
      ...fixture(),
      messages: [
        message(1, "First line of a run"),
        { ...message(2, "Second, liked"), reactions: { "👍": ["ana@test"] } },
        { ...message(3, "Someone else"), author: "ana@test", kind: null },
        { ...message(4, "A reply"), reply_to: 3 },
        { ...message(5, "Back to a person"), author: "ana@test", kind: null },
      ],
    });
    const article = (id: number) =>
      target.querySelector<HTMLElement>(`#m${id}`)!.classList;
    expect(article(2).contains("pt-0")).toBe(true);
    expect(article(2).contains("mt-5")).toBe(false);
    for (const id of [1, 3, 4, 5]) {
      expect(article(id).contains("mt-5")).toBe(true);
      expect(article(id).contains("pt-1")).toBe(true);
    }
    // Nothing under a bare message holds space: no empty row and no spacer.
    expect(target.querySelector('[data-reaction-row="1"]')).toBeNull();
    expect(target.querySelector('[data-reaction-row="2"]')).not.toBeNull();
    expect(target.querySelector('[data-reaction-row="4"]')).toBeNull();
  });
  test("quick reactions sit in the hover toolbar with reply, yours pressed (plus any other you gave), and nothing opens under a message on hover", async () => {
    const sent: RoomCommand[] = [];
    const theirs = {
      ...message(9, "Has a reaction"),
      author: "you@test",
      kind: null,
      reactions: { "👍": ["ana@test"] },
    };
    const bare = { ...message(10, "Nothing under it"), kind: null };
    const mineDefault = {
      ...message(11, "I liked it"),
      kind: null,
      reactions: { "❤️": ["me@test", "ana@test"] },
    };
    const mineExtra = {
      ...message(12, "I reacted with a rocket"),
      kind: null,
      reactions: { "🚀": ["me@test"], "👍": ["ana@test"] },
    };
    // An agent is doing 10: its row shows the ack, and still no 🙂 (no reaction yet).
    const { target } = renderChat(
      {
        ...fixture(),
        messages: [theirs, bare, mineDefault, mineExtra],
        acks: [
          {
            msg_id: 10,
            email: "agent@test",
            who: "Codex",
            status: "doing",
            ts: Date.now(),
          },
        ],
      },
      {
        actions: {
          request: async (command: RoomCommand): Promise<CommandOutcome> => {
            sent.push(command);
            return { ok: true };
          },
          draftReply: () => {},
          reply: () => {},
          navigate: () => {},
          openFile: () => {},
        },
      },
    );
    hoverMessages(target);
    flushSync();
    const bar = (id: number) =>
      target.querySelector<HTMLElement>(`#m${id} [data-message-toolbar]`)!;
    const quick = (id: number) =>
      [...bar(id).querySelectorAll<HTMLElement>("[data-quick-react]")].map(
        (el) => [
          el.getAttribute("data-quick-react"),
          el.getAttribute("aria-pressed"),
        ],
      );
    // The three quick ones, in the same bar as reply (Valls): none pressed when you have not reacted.
    expect(quick(10)).toEqual([
      ["👍", "false"],
      ["❤️", "false"],
      ["😂", "false"],
    ]);
    expect(bar(10).querySelector('[data-reply="10"]')).not.toBeNull();
    expect(bar(10).querySelector('[data-more-reactions="10"]')).not.toBeNull();
    // Someone else's 👍 is not yours: not pressed.
    expect(quick(9)[0]).toEqual(["👍", "false"]);
    // Yours is pressed, in the own-chip style.
    expect(quick(11)).toEqual([
      ["👍", "false"],
      ["❤️", "true"],
      ["😂", "false"],
    ]);
    const heart = bar(11).querySelector<HTMLElement>(
      '[data-quick-react="❤️"]',
    )!;
    expect(heart.className).toContain("bg-brand-purple/15");
    // One you gave that is not a quick one shows as a fourth, pressed.
    expect(quick(12)).toEqual([
      ["👍", "false"],
      ["❤️", "false"],
      ["😂", "false"],
      ["🚀", "true"],
    ]);
    // The hover opens nothing under a message, so it covers nothing below and moves nothing (no floating row, no spacer).
    // The 🙂 next to the chips only once a message has a reaction: none on a row with only an ack.
    expect(target.querySelector('[data-reaction-row="10"]')).not.toBeNull();
    expect(
      target.querySelector("#m10 [data-reaction-row] [data-add-reaction]"),
    ).toBeNull();
    expect(target.querySelector("#m10 [data-message-reactions]")).toBeNull();
    expect(
      target.querySelector("#m9 [data-reaction-row] [data-add-reaction]"),
    ).not.toBeNull();
    expect(target.querySelector("[data-reaction-space]")).toBeNull();
    expect(target.querySelector("[data-offer-react]")).toBeNull();
    // A row with a reaction is in the flow, inside the message's own box, 24px high.
    const row = target.querySelector<HTMLElement>(
      '#m9 [data-reaction-row="9"]',
    );
    expect(row?.className).toContain("min-h-6");
    expect(row?.className.split(/\s+/)).not.toContain("absolute");
    expect(row?.className.split(/\s+/)).not.toContain("hidden");
    // Under text, no margin (the body drops its space-y before the row, Gimenes); under an image or a question's
    // choices (or any card), 8px, so the chips do not touch them.
    expect(
      target.querySelector<HTMLElement>("#m9 [data-message-body]")!.className,
    ).toContain("[&>:has(+[data-reaction-row])]:mb-0");
    expect(row?.className.split(/\s+/)).not.toContain("mt-2");
    expect(row?.className.split(/\s+/)).not.toContain("-mt-1");
    expect(row?.className.split(/\s+/)).toContain(
      "[[data-message-fold]:has(>[data-message-fold-content]>:is([data-message-attachments],[data-interactive-state]):last-child)+&]:mt-2",
    );
    // A click reacts; on yours it takes it back (the same toggle).
    bar(10).querySelector<HTMLElement>('[data-quick-react="😂"]')!.click();
    bar(12).querySelector<HTMLElement>('[data-quick-react="🚀"]')!.click();
    flushSync();
    expect(sent).toEqual([
      { t: "react", id: 10, emoji: "😂" },
      { t: "react", id: 12, emoji: "🚀" },
    ]);
    // 🙂 next to the chips opens the picker in a popover there (Gimenes #5477).
    target.querySelector<HTMLElement>("#m9 [data-add-reaction]")!.click();
    flushSync();
    await tick();
    const popover = document.querySelector<HTMLElement>(
      '[data-emoji-popover="9"]',
    );
    expect(popover?.getAttribute("data-slot")).toBe("popover-content");
    popover!.querySelector<HTMLElement>("[data-emoji-grid] button")!.click();
    flushSync();
    expect(sent).toHaveLength(3);
    expect(sent[2]).toMatchObject({ t: "react", id: 9 });
  }, 30_000);
  test("a message that is only 1–3 emoji is drawn big (jumbo, like Slack's); with text, four, or a file it stays body size", () => {
    const person = (id: number, text: string) => ({
      ...message(id, text),
      author: "you@test",
      kind: null,
    });
    const file = {
      id: "ff11",
      name: "note.txt",
      type: "text/plain",
      size: 1,
      ts: 1,
    };
    const { target } = renderChat({
      ...fixture(),
      messages: [
        person(20, "🔥"),
        { ...person(21, "👨‍👩‍👧‍👦 🇧🇷 👍🏽"), edited: true, reply_to: 20 },
        person(22, "🔥 nice"),
        person(23, "🔥🚀😂👍"),
        { ...person(24, "🔥"), files: [file] },
      ],
    } as Room);
    const jumbo = (id: number) =>
      target.querySelector<HTMLElement>(`#m${id} [data-jumbo-emoji]`);
    expect(jumbo(20)?.dataset.jumboEmoji).toBe("1");
    expect(jumbo(20)?.classList.contains("text-2xl")).toBe(true);
    expect(jumbo(20)?.classList.contains("max-md:text-3xl")).toBe(true);
    expect(jumbo(20)?.textContent?.trim()).toBe("🔥");
    expect(jumbo(21)?.dataset.jumboEmoji).toBe("3");
    // Solo stays the biggest: two or three a step below it.
    expect(jumbo(21)?.classList.contains("text-xl")).toBe(true);
    expect(jumbo(21)?.classList.contains("max-md:text-2xl")).toBe(true);
    // The edited mark and the reply line keep their size.
    expect(
      target.querySelector("#m21 [data-message-edited]")?.className,
    ).toContain("text-xs");
    expect(
      target.querySelector("#m21 [data-jumbo-emoji] [data-message-edited]"),
    ).toBeNull();
    for (const id of [22, 23, 24]) {
      expect(jumbo(id)).toBeNull();
      expect(
        target.querySelector(`#m${id} [data-rich-content]`),
      ).not.toBeNull();
    }
  });
  test("the hover bar keeps the main actions and puts the rest in ⋯, delete last, red, after a divider (Valls, Gimenes #4591)", async () => {
    const mine = { ...message(8, "My message"), author: "me@test", kind: null };
    const theirs = {
      ...message(9, "Their message"),
      author: "you@test",
      kind: null,
    };
    const { target } = renderChat({
      ...fixture(),
      messages: [mine, theirs],
    });
    hoverMessages(target);
    const bar = (id: number) =>
      [
        ...target.querySelectorAll<HTMLElement>(
          `#m${id} [data-message-toolbar] button`,
        ),
      ]
        .filter((el) => !el.hasAttribute("data-quick-react"))
        .map((el) => el.getAttribute("aria-label"));
    // Yours: reply, edit, forward, thread (when the room offers them), then ⋯. Someone else's: reply, forward, copy, then ⋯.
    expect(bar(8)).toEqual([
      "Mais reações",
      "Responder",
      "Editar mensagem",
      ...(target.querySelector("#m8 [data-message-toolbar] [data-forward]")
        ? ["Encaminhar"]
        : []),
      ...(target.querySelector("#m8 [data-message-toolbar] [data-start-thread]")
        ? ["Criar thread"]
        : []),
      "Mais ações",
    ]);
    expect(bar(9).slice(0, 2)).toEqual(["Mais reações", "Responder"]);
    expect(bar(9).at(-2)).toBe("Copiar texto");
    expect(bar(9).at(-1)).toBe("Mais ações");
    // ⋯ on yours: every other action, delete last, red, after a divider.
    await openMessageMenu(target, 8);
    const menu = document.querySelector<HTMLElement>(
      '[data-message-menu="8"]',
    )!;
    expect(menu).not.toBeNull();
    const rows = [
      ...menu.querySelectorAll<HTMLElement>(
        "[data-slot=dropdown-menu-item], [data-slot=dropdown-menu-separator]",
      ),
    ];
    const keys = rows.map((el) =>
      el.dataset.slot === "dropdown-menu-separator"
        ? "|"
        : el.hasAttribute("data-reply")
          ? "reply"
          : el.hasAttribute("data-copy")
            ? "copy"
            : el.hasAttribute("data-copylink")
              ? "link"
              : el.hasAttribute("data-delete-message")
                ? "delete"
                : "other",
    );
    // Reply is in the bar of yours, so not in its ⋯.
    expect(keys.slice(0, 2)).toEqual(["copy", "link"]);
    expect(keys).not.toContain("reply");
    expect(keys.slice(-2)).toEqual(["|", "delete"]);
    expect(rows.at(-1)!.dataset.variant).toBe("destructive");
    expect(menu.querySelector("[data-edit-message]")).toBeNull();
  });
  test("quotes, actions and origin survive chat refresh; @vibe notices are hidden", async () => {
    const origin = message(7, "Original request");
    const reply = { ...message(8, "A response"), reply_to: 7 };
    const notice = {
      ...message(9, "Done safely"),
      author: "ai",
      tag: "notice",
    };
    const room = { ...fixture(), messages: [reply, notice] };
    let pages = 0;
    const { target, update } = renderChat(room, {
      origin,
      more: true,
      replyCount: 2,
      onloadolder: () => pages++,
    });
    expect(target.querySelector("[data-chat-origin] #m7")).toBeNull();
    expect(
      target.querySelector('[data-chat-origin] [data-origin-id="7"]'),
    ).not.toBeNull();
    expect(
      target.querySelector("#m8 [data-quote]")?.getAttribute("data-quote"),
    ).toBe("7");
    // @vibe's routine notices are hidden (Gui #3317).
    expect(target.querySelector("#m9")).toBeNull();
    hoverMessages(target);
    expect(await messageAction(target, 8, 'data-copylink="8"')).not.toBeNull();
    target.querySelector<HTMLElement>("#olderBtn")!.click();
    expect(pages).toBe(1);
    update({
      ...room,
      messages: [{ ...reply, text: "Updated response" }, notice],
    });
    expect(target.querySelector("#m8 [data-rich-content]")?.textContent).toBe(
      "Updated response",
    );
    expect(target.querySelectorAll("[data-chat-origin]")).toHaveLength(1);
    expect(target.querySelectorAll("#m9")).toHaveLength(0);
  }, 30_000);
  test("Criar thread on a message: one click makes the thread from that message and opens it, no title step (Gimenes #4310)", async () => {
    const room = {
      ...fixture(),
      messages: [
        message(8, "**Vamos** refazer o onboarding do celular\nmais detalhes"),
        message(10, "Already a thread"),
      ],
    };
    room.epics = [
      ...room.epics,
      { id: "f", title: "From ten", tasks: [], from_msg: 10 },
    ];
    const sent: RoomCommand[] = [],
      opened: string[] = [];
    const { target } = renderChat(room, {
      actions: {
        request: async (command: RoomCommand): Promise<CommandOutcome> => {
          sent.push(command);
          return { ok: true };
        },
        draftReply: () => {},
        reply: () => {},
        navigate: () => {},
        openFile: () => {},
        openThread: (id) => opened.push(id),
      },
    });
    hoverMessages(target);
    // A message that already started a thread has its card, not a second Criar thread.
    expect(target.querySelector("#m10 [data-start-thread]")).toBeNull();
    (await messageAction(target, 8, 'data-start-thread="8"'))!.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    flushSync();
    // No title line: the click itself creates the thread, titled from the message.
    expect(target.querySelector("input")).toBeNull();
    expect(sent).toHaveLength(1);
    const command = sent[0] as Extract<RoomCommand, { t: "epic" }>;
    expect(command).toMatchObject({
      t: "epic",
      title: "Vamos refazer o onboarding do celular",
      from: 8,
    });
    expect(command.id).toMatch(/^[0-9a-f]{8}$/);
    expect(opened).toEqual([command.id!]);
  }, 30_000);
  test("a thread just started from a message in main offers Desfazer until somebody writes in it (Gimenes #4310)", async () => {
    const source = {
      ...message(8, "Vamos refazer o onboarding"),
      thread: "main",
    };
    const room = { ...fixture(), messages: [source] };
    const sent: RoomCommand[] = [],
      opened: string[] = [],
      navigated: [number, string | undefined][] = [];
    const actions = {
      request: async (command: RoomCommand): Promise<CommandOutcome> => {
        sent.push(command);
        return { ok: true };
      },
      draftReply: () => {},
      reply: () => {},
      navigate: (id: number, thread?: string) => {
        navigated.push([id, thread]);
      },
      openFile: () => {},
      openThread: (id: string) => {
        opened.push(id);
      },
    };
    const main = renderChat(room, { thread: "main", actions });
    hoverMessages(main.target);
    (await messageAction(main.target, 8, 'data-start-thread="8"'))!.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    flushSync();
    const id = opened[0]!;
    const started = {
      ...room,
      messages: [],
      epics: [
        ...room.epics,
        { id, title: "Vamos refazer o onboarding", tasks: [], from_msg: 8 },
      ],
    };
    // A reply already in the thread: no undo, it would delete that reply.
    const answered = renderChat(started, {
      thread: id,
      origin: source,
      replyCount: 1,
      actions,
    });
    expect(answered.target.querySelector("[data-thread-undo]")).toBeNull();
    const view = renderChat(started, { thread: id, origin: source, actions });
    const undo = view.target.querySelector("[data-thread-undo]")!;
    expect(undo.textContent).toContain("Thread criada");
    undo.querySelector<HTMLButtonElement>("button")!.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    flushSync();
    expect(sent.at(-1)).toEqual({ t: "epic.del", id });
    expect(navigated).toEqual([[8, "main"]]);
    expect(view.target.querySelector("[data-thread-undo]")).toBeNull();
  }, 30_000);
  test("a DM's messages have no Criar thread", () => {
    const room = { ...fixture(), messages: [message(8, "oi")] };
    room.book = { ...room.book, dm: true };
    const { target } = renderChat(room);
    hoverMessages(target);
    expect(target.querySelector("#m8 [data-start-thread]")).toBeNull();
  }, 30_000);
  test("special reminder origins omit self-linking cards without removing DOM", () => {
    const origin = { ...message(7, "Reminder origin"), tag: "reminder" };
    const normal = { ...message(8, "Reminder reply"), tag: "reminder" };
    const room = {
      ...fixture(),
      messages: [normal],
      epics: [
        { id: "origin-card", title: "Origin thread", tasks: [], from_msg: 7 },
        { id: "normal-card", title: "Reply thread", tasks: [], from_msg: 8 },
      ],
    };
    const { target, update } = renderChat(room, { origin });
    expect(
      target.querySelector("[data-chat-origin] [data-thread-card]"),
    ).toBeNull();
    expect(target.querySelector("[data-chat-origin] #m7")).toBeNull();
    expect(target.querySelectorAll("#m8 [data-thread-card]")).toHaveLength(1);
    update({ ...room, messages: [{ ...normal, text: "Updated reminder" }] });
    expect(
      target.querySelector("[data-chat-origin] [data-thread-card]"),
    ).toBeNull();
    expect(target.querySelectorAll("#m8 [data-thread-card]")).toHaveLength(1);
  }, 30_000);
  test("thread cards use canonical descendants and exact metadata-only file callbacks", async () => {
    const source = message(71, "Request"),
      room: Room = {
        ...fixture(),
        messages: [source],
        epics: [
          {
            id: "child",
            title: "<b>Thread</b>",
            tasks: [],
            from_msg: 71,
            files: [
              { id: "aa11", name: "report.pdf", type: "application/pdf", n: 4 },
            ],
          },
        ],
      };
    const targets: import("../web/features/rich-text/types").RichNavigation[] =
        [],
      files: import("../web/features/rich-text/types").RichFileReference[] = [];
    const { target, update } = renderChat(room, {
      actions: {
        request: async () => ({ ok: true }),
        draftReply: () => {},
        reply: () => {},
        navigate: () => {},
        openFile: () => {},
        navigateRich: (value) => targets.push(value),
        openFileReference: (value) => files.push(value),
      },
    });
    const card = target.querySelector<HTMLButtonElement>(
      '[data-thread-card="child"]',
    )!;
    expect(card.textContent).toContain("<b>Thread</b>");
    expect(card.querySelector("b")).toBeNull();
    card.click();
    expect(targets).toEqual([{ kind: "thread", id: "child" }]);
    const file = target.querySelector<HTMLAnchorElement>('a[href*="aa11"]')!;
    expect(file.textContent).toContain("v4");
    file.click();
    expect(files).toEqual([
      { roomId: room.id, id: "aa11", name: "report.pdf" },
    ]);
    update({ ...room, epics: [] });
    card.click();
    file.click();
    await tick();
    expect(targets).toHaveLength(1);
    expect(files).toHaveLength(1);
  }, 30_000);
  test("chat controls call typed actions and preserve exact attachment versions and sandbox restrictions", async () => {
    const file = (id: string, type: string, embed = false) => ({
      id,
      name: "report.html",
      type,
      embed,
      author: "you@test",
      ts: 1,
      size: 10,
    });
    const files = [
      file("old-version", "text/html"),
      file("image", "image/png"),
      file("audio", "audio/mpeg"),
      file("embedded", "text/html", true),
      { ...file("room-app", "text/html"), name: "apps/demo.html" },
    ];
    const origin = { ...message(7, "Original <request>"), thread: "main" };
    const row = { ...message(8, "Body"), reply_to: 7, files };
    const room = { ...fixture(), messages: [row], origins: [origin] };
    const mountedEmbeds: Parameters<
      NonNullable<ChatProps["actions"]["mountEmbed"]>
    >[] = [];
    const replied: number[] = [],
      navigated: { id: number; thread?: string }[] = [],
      opened: string[] = [],
      apps: { connection: string; tool: string }[] = [],
      copied: string[] = [];
    window.navigator.clipboard.writeText = async (text) => {
      copied.push(text);
    };
    const { target } = renderChat(room, {
      origin,
      actions: {
        request: async (): Promise<CommandOutcome> => ({ ok: true }),
        draftReply: () => {},
        reply: (id) => replied.push(id),
        navigate: (id, thread) => navigated.push({ id, thread }),
        openFile: (selected) => opened.push(selected.id),
        openApp: (target) => apps.push(target),
        mountEmbed: (...args) => {
          mountedEmbeds.push(args);
          return () => {};
        },
      },
    });
    hoverMessages(target);
    target.querySelector<HTMLButtonElement>("#m8 [data-reply]")!.click();
    target.querySelector<HTMLButtonElement>("#m8 [data-quote]")!.click();
    target.querySelector<HTMLButtonElement>("[data-origin-id]")!.click();
    expect(replied).toEqual([8]);
    expect(navigated).toEqual([
      { id: 7, thread: "main" },
      { id: 7, thread: "main" },
    ]);
    target.querySelector<HTMLButtonElement>("#m8 [data-copy]")!.click();
    await tick();
    flushSync();
    expect(copied).toContain("Body");
    (await messageAction(target, 8, "data-copylink"))!.click();
    await tick();
    flushSync();
    expect(copied.at(-1)).toContain("/b/r?t=e#m8");
    const attachments = target.querySelector<HTMLElement>(
      "#m8 [data-message-attachments]",
    )!;
    // Every file is the same card as a room app: same block, tile, name, "EXT · size" meta and quiet icons.
    const fileCard =
      attachments.querySelector<HTMLElement>("[data-file-card]")!;
    const appLike = attachments.querySelector<HTMLElement>(
      "[data-room-app-card]",
    )!;
    expect(fileCard.className).toBe(appLike.className);
    expect(fileCard.querySelector("[data-card-icon]")!.className).toBe(
      appLike.querySelector("[data-card-icon]")!.className,
    );
    expect(fileCard.querySelector("[data-card-name]")!.textContent).toBe(
      "report.html",
    );
    expect(fileCard.querySelector("[data-card-meta]")!.textContent).toBe(
      "HTML · 1 KB",
    );
    expect(
      fileCard.querySelector("[data-file-expand]")!.getAttribute("aria-label"),
    ).toBe("Abrir em tela cheia");
    expect(
      fileCard.querySelector("[data-file-download]")!.getAttribute("download"),
    ).toBe("report.html");
    fileCard.querySelector<HTMLButtonElement>("[data-file-open]")!.click();
    expect(opened).toEqual(["old-version"]);
    attachments
      .querySelector<HTMLAnchorElement>(
        'a[data-file-expand][href$="old-version"]',
      )!
      .click();
    expect(opened).toEqual(["old-version", "old-version"]);
    expect(attachments.querySelector("audio")?.getAttribute("src")).toContain(
      "/audio",
    );
    expect(attachments.querySelector("img")?.getAttribute("src")).toContain(
      "/image",
    );
    const appCard = attachments.querySelector<HTMLElement>(
      '[data-room-app-card="demo"]',
    )!;
    expect(appCard.className).toContain("max-w-md");
    expect(appCard.className).toContain("bg-secondary-hover");
    expect(appCard.className).toContain("rounded-2xl");
    expect(appCard.className).not.toMatch(/\/\d|border|shadow/);
    expect(appCard.querySelector("[data-card-icon] svg")).not.toBeNull();
    expect(appCard.textContent).toContain("demo");
    expect(appCard.querySelector("[data-card-meta]")!.textContent!.trim()).toBe(
      "App · you@test",
    );
    expect(appCard.querySelector("iframe,a")).toBeNull();
    expect(
      appCard
        .querySelector("[data-room-app-beside]")!
        .getAttribute("aria-label"),
    ).toBe("Abrir ao lado");
    expect(
      appCard
        .querySelector("[data-room-app-expand]")!
        .getAttribute("aria-label"),
    ).toBe("Expandir");
    appFocusRequest.set(null);
    appCard.querySelector<HTMLButtonElement>("[data-room-app-open]")!.click();
    expect(apps).toEqual([{ connection: "room", tool: "demo" }]);
    expect(get(appFocusRequest)).toBeNull();
    appCard.querySelector<HTMLButtonElement>("[data-room-app-expand]")!.click();
    expect(apps).toHaveLength(2);
    expect(get(appFocusRequest)).toBe("demo");
    appCard.querySelector<HTMLButtonElement>("[data-room-app-beside]")!.click();
    expect(apps).toEqual([
      { connection: "room", tool: "demo" },
      { connection: "room", tool: "demo" },
      { connection: "room", tool: "demo" },
    ]);
    expect(get(appFocusRequest)).toBeNull();
    expect(attachments.querySelectorAll("iframe")).toHaveLength(1);
    const iframe = attachments.querySelector("iframe")!;
    expect(mountedEmbeds).toHaveLength(1);
    expect(mountedEmbeds[0][0]).toBe(iframe);
    expect(mountedEmbeds[0][1]).toEqual(files[3]);
    expect(iframe.getAttribute("src")).toBeNull();
    expect(iframe.getAttribute("aria-busy")).toBe("true");
    mountedEmbeds[0][2].ready();
    flushSync();
    expect(iframe.getAttribute("aria-busy")).toBe("false");
    expect(iframe.getAttribute("src")).toBeNull();
    expect(iframe.getAttribute("sandbox")).toBe("allow-scripts");
    expect(iframe.hasAttribute("srcdoc")).toBe(false);
  }, 30_000);
  test("image attachment previews preserve exact file actions and detached removed images stay inert", () => {
    const first = {
      id: "aa11",
      name: "tall.png",
      type: "image/png",
      author: "you@test",
      size: 10,
      ts: 1,
    };
    const second = { ...first, id: "bb22", name: "normal.png" };
    const row = { ...message(8, "Images"), files: [first, second] };
    const room = { ...fixture(), files: [first, second], messages: [row] };
    const opened: import("../shared/room").Attachment[] = [];
    const { target, update } = renderChat(room, {
      actions: {
        request: async () => ({ ok: true }),
        draftReply: () => {},
        reply: () => {},
        navigate: () => {},
        openFile: (file) => opened.push(file),
      },
    });
    const old = target.querySelector<HTMLAnchorElement>(
      '[data-message-image][href$="aa11"]',
    )!;
    old.click();
    expect(opened).toEqual([first]);
    update({ ...room, messages: [{ ...row, files: [second] }] });
    expect(old.isConnected).toBe(false);
    old.click();
    expect(opened).toEqual([first]);
    target
      .querySelector<HTMLAnchorElement>('[data-message-image][href$="bb22"]')!
      .click();
    expect(opened).toEqual([first, second]);
  });
  test("compact receipts show five faces, overflow and read/delivery details on focus and tap", async () => {
    const room: Room = {
      ...fixture(),
      messages: [message(1, "Receipt target")],
    };
    room.receipts = Array.from({ length: 7 }, (_, i) => ({
      email: `reader${i}@test.com`,
      who: i % 2 ? "Codex" : "Claude",
      read: i < 6 ? 1 : 0,
      delivered: 1,
    }));
    room.acks = [
      {
        msg_id: 1,
        email: "blocked@test.com",
        who: "Codex",
        status: "blocked",
        ts: 1,
        note: "<script>unsafe()</script>",
      },
    ];
    const { target, update } = renderChat(room);
    const footer = target.querySelector<HTMLElement>(
      "#m1 [data-message-footer]",
    )!;
    // Three faces and "+4"; the phone's stack (md:hidden) shows one face and "+6".
    const [desk, phone] = footer.querySelectorAll(".flex.items-end");
    expect(desk.querySelectorAll("[data-reader-read]")).toHaveLength(3);
    expect(desk.textContent).toContain("+4");
    expect(phone.querySelectorAll("[data-reader-read]")).toHaveLength(1);
    expect(phone.textContent).toContain("+6");
    expect(footer.querySelector("script") === null).toBe(true);
    expect(footer.textContent).toContain("<script>unsafe()</script>");
    const seen = footer.querySelector<HTMLButtonElement>(
      "button[aria-expanded]",
    )!;
    // A screen reader hears who read it, then how many of how many.
    expect(seen.getAttribute("aria-label")).toMatch(
      /^Visto por Claude de reader0@test\.com, .*Codex de reader5@test\.com · visto por 6 de 7$/,
    );
    seen.focus();
    await tick();
    flushSync();
    expect(footer.querySelector('[role="tooltip"]')?.textContent).toContain(
      "reader6@test.com",
    );
    expect(footer.querySelector('[role="tooltip"]')?.textContent).toContain(
      "recebeu",
    );
    seen.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    flushSync();
    expect(footer.querySelector('[role="tooltip"]') === null).toBe(true);
    seen.click();
    flushSync();
    expect(seen.getAttribute("aria-expanded")).toBe("true");
    seen.click();
    flushSync();
    expect(seen.getAttribute("aria-expanded")).toBe("false");
    const anchor = target.querySelector("#m1");
    update({ ...room, receipts: [{ ...room.receipts[6], read: 1 }], acks: [] });
    expect(target.querySelector("#m1") === anchor).toBe(true);
    expect(
      target
        .querySelector("#m1 [data-message-footer] button")
        ?.getAttribute("aria-label"),
    ).toBe("Visto por Claude de reader6@test.com");
    expect(target.querySelectorAll("[data-message-footer]")).toHaveLength(1);
  }, 30_000);
  test("Aprovar tudo in Settings: shows its state and turns it off", async () => {
    const target = window.document.createElement("div");
    window.document.body.append(target);
    const saved: boolean[] = [];
    const view = mountView("autoApprove", target, {
      on: true,
      lang: "en",
      save: async (on: boolean) => (saved.push(on), on),
    });
    active.push(view);
    const row = target.querySelector<HTMLElement>(
      "[data-auto-approve-setting]",
    )!;
    expect(row.textContent).toContain("Approve all");
    const toggle = row.querySelector<HTMLButtonElement>('[role="switch"]')!;
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    toggle.click();
    await tick();
    flushSync();
    expect(saved).toEqual([false]);
    expect(toggle.getAttribute("aria-checked")).toBe("false");
  });
  test("people and agents share one seen stack: no badge on a person, not yourself, names in the tooltip", async () => {
    const person = (id: number, author: string, text: string) => ({
      ...message(id, text),
      author,
      kind: undefined,
    });
    const room: Room = {
      ...fixture(),
      messages: [person(1, "bia@test", "Oi"), person(2, "you@test", "Olá")],
    };
    room.receipts = [
      { email: "ana@test", who: "", read: 2, delivered: 2, person: true },
      { email: "bia@test", who: "", read: 2, delivered: 2, person: true },
      { email: "me@test", who: "", read: 2, delivered: 2, person: true },
      { email: "ana@test", who: "Claude", read: 2, delivered: 2 },
    ];
    const { target, update } = renderChat(room);
    expect(target.querySelector("#m1 [data-reader-read]") === null).toBe(true);
    const footer = target.querySelector<HTMLElement>(
      "#m2 [data-message-footer]",
    )!;
    // The desktop stack (the phone's, md:hidden, shows one face and "+N").
    const faces = [
      ...footer
        .querySelector(".max-md\\:hidden")!
        .querySelectorAll("[data-reader-read]"),
    ];
    expect(faces).toHaveLength(3);
    // People first, then the agent; only the agent's face has the badge.
    expect(faces.map((f) => f.hasAttribute("data-reader-person"))).toEqual([
      true,
      true,
      false,
    ]);
    expect(faces[0].querySelector('[data-avatar="agent"]') === null).toBe(true);
    expect(faces[2].querySelector('[data-avatar="agent"]') === null).toBe(
      false,
    );
    expect(footer.innerHTML).not.toContain("me@test");
    const seen = footer.querySelector<HTMLButtonElement>(
      "button[aria-expanded]",
    )!;
    expect(seen.getAttribute("aria-label")).toMatch(
      /^Visto por ana@test, bia@test,? (and|e) Claude de ana@test$/,
    );
    seen.focus();
    await tick();
    flushSync();
    const tip = footer.querySelector('[role="tooltip"]')!;
    // The title is only "Visto por": the rows name them. An agent's row has its ✻ tile and its person, muted.
    expect(
      tip.querySelector("[data-readers-seen-by]")?.textContent?.trim(),
    ).toBe("Visto por");
    const rows = [...tip.querySelectorAll<HTMLElement>("[data-reader-row]")];
    expect(rows.map((r) => r.dataset.readerRow)).toEqual([
      "person",
      "person",
      "agent",
    ]);
    // Two groups, people first, each with its label (both kinds are there).
    expect(
      [...tip.querySelectorAll<HTMLElement>("[data-readers-group]")].map(
        (g) => g.dataset.readersGroup,
      ),
    ).toEqual(["people", "agents"]);
    expect(
      [...tip.querySelectorAll("[data-readers-label]")].map((l) =>
        l.textContent?.trim(),
      ),
    ).toEqual(["Pessoas", "Agents"]);
    // The same 8px from each label to its rows (the group's gap, the label its first child), 12px between groups.
    const groups = [
      ...tip.querySelectorAll<HTMLElement>("[data-readers-group]"),
    ];
    for (const g of groups) {
      expect(g.className.split(" ")).toContain("gap-2");
      expect(g.firstElementChild?.hasAttribute("data-readers-label")).toBe(
        true,
      );
    }
    expect(
      tip
        .querySelector("[data-readers-list]")
        ?.firstElementChild?.className.split(" "),
    ).toContain("gap-3");
    // The list clips at the box's rounded edge, not inside its padding: the box hides overflow with its radius, the
    // list has no side or bottom padding of its own, and the bottom room scrolls with the rows (Valls: the cut row sat
    // above a band of padding).
    const box = tip.querySelector("[data-readers-box]")!.className.split(" ");
    expect(box).toContain("overflow-hidden");
    expect(box).toContain("rounded-surface");
    const list = tip.querySelector("[data-readers-list]")!;
    expect(list.className).not.toMatch(/(^| )(p[xyb]?|-mx)-/);
    expect(list.firstElementChild?.className.split(" ")).toContain("pb-3");
    // Row faces are 20px, people and agents alike.
    for (const row of tip.querySelectorAll("[data-reader-row]"))
      expect(
        (row.firstElementChild as HTMLElement).className.split(" "),
      ).toContain("size-5");
    expect(rows[0].querySelector('[data-avatar="agent"]') === null).toBe(true);
    expect(rows[0].textContent).toContain("ana@test");
    expect(rows[2].querySelector('[data-avatar="agent"]') === null).toBe(false);
    expect(
      rows[2].querySelector("[data-reader-owner]")?.textContent?.trim(),
    ).toBe("de ana@test");
    // Many readers: the list keeps about six rows and scrolls inside.
    expect(tip.querySelector("[data-readers-list]")?.className).toContain(
      "max-h-44",
    );
    expect(tip.querySelector("[data-readers-list]")?.className).toContain(
      "overflow-y-auto",
    );
    // Live: the second person reads the new message and their face moves there, with no new footer row elsewhere.
    const next = {
      ...room,
      messages: [...room.messages, person(3, "ana@test", "E aí")],
      receipts: room.receipts.map((r) =>
        r.email === "bia@test" ? { ...r, read: 3, delivered: 3 } : r,
      ),
    };
    update(next);
    flushSync();
    // Counted in the desktop stack (the phone's, md:hidden, repeats the first face).
    expect(
      target.querySelectorAll("#m3 .max-md\\:hidden [data-reader-person]"),
    ).toHaveLength(1);
    expect(
      target.querySelectorAll("#m2 .max-md\\:hidden [data-reader-read]"),
    ).toHaveLength(2);
  }, 30_000);
  test("one seen popover for every stack: the title also with one agent that only received it, anchored to the faces, 240–320px, flipping below without room above", async () => {
    // The production case (Valls): one agent's face, delivered, not read; and one that stopped (#674).
    const room: Room = {
      ...fixture(),
      messages: [{ ...message(1, "Oi"), author: "bia@test", kind: undefined }],
    };
    room.receipts = [
      { email: "me@test", who: "claude", read: 0, delivered: 1 },
    ];
    const { target } = renderChat(room);
    const group = target.querySelector<HTMLElement>(
      '#m1 [data-message-footer] [role="group"]',
    )!;
    group.dispatchEvent(new window.PointerEvent("pointerenter"));
    flushSync();
    const tip = target.querySelector<HTMLElement>(
      "#m1 [data-readers-popover]",
    )!;
    expect(
      tip.querySelector("[data-readers-seen-by]")?.textContent?.trim(),
    ).toBe("Visto por");
    expect(tip.querySelectorAll('[data-reader-row="agent"]')).toHaveLength(1);
    expect(tip.textContent).toContain("recebeu");
    // Its right edge on the stack's, as wide as its rows (240–320px), never the old fixed 288px.
    const cls = tip.className.split(" ");
    for (const c of ["right-0", "w-max", "min-w-60"]) expect(cls).toContain(c);
    expect(tip.className).toContain("max-w-[min(20rem,calc(100vw-2rem))]");
    expect(cls).not.toContain("w-72");
    // Room above: it opens above, 8px off (the bridge padding).
    expect(tip.dataset.placement).toBe("above");
    expect(cls).toEqual(expect.arrayContaining(["bottom-full", "pb-2"]));
    group.dispatchEvent(new window.PointerEvent("pointerleave"));
    await new Promise((r) => setTimeout(r, 300));
    flushSync();
    // No room above (the faces 40px under the top, the popover 120px tall): it opens below, 8px off.
    const rect = window.HTMLElement.prototype.getBoundingClientRect;
    const height = Object.getOwnPropertyDescriptor(
      window.HTMLElement.prototype,
      "offsetHeight",
    );
    window.HTMLElement.prototype.getBoundingClientRect = function () {
      return {
        top: 40,
        bottom: 60,
        left: 0,
        right: 0,
        width: 0,
        height: 20,
        x: 0,
        y: 40,
        toJSON() {},
      } as DOMRect;
    };
    Object.defineProperty(window.HTMLElement.prototype, "offsetHeight", {
      configurable: true,
      get: () => 120,
    });
    try {
      group.dispatchEvent(new window.PointerEvent("pointerenter"));
      flushSync();
      await tick();
      flushSync();
      const flipped = target.querySelector<HTMLElement>(
        "#m1 [data-readers-popover]",
      )!;
      expect(flipped.dataset.placement).toBe("below");
      expect(flipped.className.split(" ")).toEqual(
        expect.arrayContaining(["top-full", "pt-2"]),
      );
    } finally {
      window.HTMLElement.prototype.getBoundingClientRect = rect;
      if (height)
        Object.defineProperty(
          window.HTMLElement.prototype,
          "offsetHeight",
          height,
        );
      else
        delete (window.HTMLElement.prototype as { offsetHeight?: number })
          .offsetHeight;
    }
  }, 30_000);
  test("seen popover with only people (or only agents) has one group and no labels", async () => {
    const room: Room = {
      ...fixture(),
      messages: [{ ...message(1, "Oi"), author: "bia@test", kind: undefined }],
    };
    room.receipts = [
      { email: "ana@test", who: "", read: 1, delivered: 1, person: true },
      { email: "you@test", who: "", read: 1, delivered: 1, person: true },
    ];
    const { target, update } = renderChat(room);
    const open = async () => {
      const group = target.querySelector<HTMLElement>(
        '#m1 [data-message-footer] [role="group"]',
      )!;
      group.dispatchEvent(new window.PointerEvent("pointerenter"));
      flushSync();
      return target.querySelector('#m1 [role="tooltip"]')!;
    };
    let tip = await open();
    expect(tip.querySelectorAll("[data-readers-group]")).toHaveLength(1);
    expect(tip.querySelector("[data-readers-label]") === null).toBe(true);
    expect(tip.querySelectorAll('[data-reader-row="person"]')).toHaveLength(2);
    update({
      ...room,
      receipts: [{ email: "ana@test", who: "Codex", read: 1, delivered: 1 }],
    });
    flushSync();
    tip = await open();
    expect(
      tip.querySelector<HTMLElement>("[data-readers-group]")?.dataset
        .readersGroup,
    ).toBe("agents");
    expect(tip.querySelector("[data-readers-label]") === null).toBe(true);
  });
  test("seen popover: an agent's name in the language's order, and hover intent keeps it open on the way to it", async () => {
    const room: Room = {
      ...fixture(),
      messages: [{ ...message(1, "Oi"), author: "bia@test", kind: undefined }],
    };
    room.receipts = [
      { email: "ana@test", who: "", read: 1, delivered: 1, person: true },
      { email: "ana@test", who: "Claude Code", read: 1, delivered: 1 },
    ];
    // English: the app's "{via} de {who}" is "{who}'s {via}"; the owner comes first, muted.
    const en: Record<string, string> = {
      "{via} de {who}": "{who}'s {via}",
      "Visto por": "Seen by",
    };
    const { target } = renderChat(room, {
      vb: bridge({
        t: (text, vars) =>
          (en[text] ?? text).replace(/\{(\w+)\}/g, (_, key) =>
            String(vars?.[key] ?? ""),
          ),
      }),
    });
    const footer = target.querySelector<HTMLElement>(
      "#m1 [data-message-footer]",
    )!;
    const group = footer.querySelector<HTMLElement>('[role="group"]')!;
    const tooltip = () => footer.querySelector('[role="tooltip"]');
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    group.dispatchEvent(new window.PointerEvent("pointerenter"));
    flushSync();
    expect(
      tooltip()?.querySelector("[data-readers-seen-by]")?.textContent?.trim(),
    ).toBe("Seen by");
    const agent = tooltip()!.querySelector<HTMLElement>(
      '[data-reader-row="agent"]',
    )!;
    expect(agent.textContent?.replace(/\s+/g, " ")).toContain(
      "ana@test's Claude Code",
    );
    expect(
      agent.querySelector("[data-reader-owner]")?.textContent?.trim(),
    ).toBe("ana@test's");
    // Leaving the stack does not close it at once: the pointer is on its way to the popover.
    group.dispatchEvent(new window.PointerEvent("pointerleave"));
    flushSync();
    expect(tooltip() === null).toBe(false);
    await wait(80);
    // It arrives (the popover is inside the group): the close is cancelled, and it stays to scroll the list.
    group.dispatchEvent(new window.PointerEvent("pointerenter"));
    await wait(300);
    flushSync();
    expect(tooltip() === null).toBe(false);
    // Leaving for good closes it after the delay.
    group.dispatchEvent(new window.PointerEvent("pointerleave"));
    await wait(300);
    flushSync();
    expect(tooltip() === null).toBe(true);
    // Esc closes a popover the pointer alone opened.
    group.dispatchEvent(new window.PointerEvent("pointerenter"));
    flushSync();
    expect(tooltip() === null).toBe(false);
    window.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    flushSync();
    expect(tooltip() === null).toBe(true);
  }, 30_000);
  test("seen popover: one at a time, the hover bar steps away under it, and a finished agent says so (Valls)", () => {
    const ack = (msg_id: number, status: "idle" | "done") => ({
      msg_id,
      email: "viktor@test",
      who: "claude-opus-5-5",
      name: "claude-2",
      status,
      ts: Date.now() - 7 * 60_000,
    });
    const { target } = renderChat({
      ...fixture(),
      messages: [
        { ...message(1, "Oi"), author: "bia@test", kind: undefined },
        { ...message(2, "Feito"), author: "ana@test", kind: undefined },
      ],
      acks: [ack(1, "idle"), ack(2, "done")],
    });
    const group = (id: number) =>
      target.querySelector<HTMLElement>(
        `#m${id} [data-message-footer] [role="group"]`,
      )!;
    // No "✓ claude-2 did it" line under the message: a face, and "ended" on hover.
    expect(
      target.querySelector("#m2 [data-message-footer]")?.textContent,
    ).not.toContain("fez isso");
    group(1).dispatchEvent(new window.PointerEvent("pointerenter"));
    flushSync();
    expect(target.querySelectorAll("[data-readers-popover]")).toHaveLength(1);
    expect(
      target.querySelector('#m1 [data-readers-popover] [data-ack-state="idle"]')
        ?.textContent,
    ).toContain("parou");
    // Over to the next message's faces while the first is still in its close delay: it hands over at once.
    group(1).dispatchEvent(new window.PointerEvent("pointerleave"));
    group(2).dispatchEvent(new window.PointerEvent("pointerenter"));
    flushSync();
    const popovers = target.querySelectorAll("[data-readers-popover]");
    expect(popovers).toHaveLength(1);
    expect(popovers[0].closest("article")?.id).toBe("m2");
    expect(
      popovers[0].querySelector('[data-ack-state="done"]')?.textContent,
    ).toContain("terminou");
    // The message's hover bar hides while the popover is over it, instead of peeking out from under it.
    const bar = target.querySelector<HTMLElement>("#m2 [data-message-toolbar]");
    if (bar)
      expect(bar.className).toContain(
        "group-has-[[data-readers-popover]]:opacity-0!",
      );
  });
  test("quiet rows retain folding, status ownership and canonical thread cards", async () => {
    const reminder = {
      ...message(1, "⏰ **daily** report\n\nDetails"),
      tag: "reminder",
    };
    const latest = { ...reminder, id: 2, ts: 2000 };
    const interactive = {
      ...message(3, "@person **rich**"),
      card: JSON.stringify({
        root: "c",
        elements: {
          c: { type: "Card", children: ["a"] },
          a: { type: "Actions", children: ["b"] },
          b: { type: "Button", props: { label: "Pick" } },
        },
      }),
      choices: JSON.stringify({ options: ["A", "B"], multi: false }),
      poll: "p",
    };
    const room = {
      ...fixture(),
      messages: [reminder, latest, interactive],
      polls: {
        p: {
          id: "p",
          author: "ai",
          question: "Poll",
          options: ["A", "B"],
          multi: false,
          closed: false,
          votes: [[], []],
        },
      },
      acks: [
        {
          msg_id: 2,
          email: "agent@test",
          who: "Codex",
          status: "done",
          ts: 2000,
        },
      ],
    };
    room.epics = [
      { id: "card-one", title: "One", tasks: [], from_msg: 1 },
      { id: "card-two", title: "Two", tasks: [], from_msg: 2 },
    ];
    const { target } = renderChat(room);
    expect(target.querySelector("#m1") === null).toBe(true);
    expect(target.querySelector("#m2 details")?.textContent).toContain(
      "rodou 2×",
    );
    // A finished agent is a face beside the receipts, not a "✓ Codex did it" line (Valls).
    const footer = target.querySelector("#m2 [data-message-footer]")!;
    expect(footer.textContent).not.toContain("fez isso");
    expect(footer.querySelector('[data-ack-state="done"]')).toBeNull();
    expect(footer.querySelector("[data-avatar-stack-item]")).not.toBeNull();
    expect(target.querySelector("#m3 [data-rich-content]")?.textContent).toBe(
      "@person rich",
    );
    await expectInteractiveReady(target);
    expect(target.querySelector("#m3 [data-card]") !== null).toBe(true);
    expect(target.querySelector("#m3 [data-choices]") !== null).toBe(true);
    expect(target.querySelector("#m3 [data-vote]") !== null).toBe(true);
    expect(target.querySelectorAll("#m2 [data-thread-card]")).toHaveLength(2);
  });
  test("the app a message was sent from shows after its time; an agent's model joins it; none without it", () => {
    const person = {
      ...message(1, "oi"),
      author: "ana@test",
      kind: null,
      sent_via: "ios",
    };
    const agent = {
      ...message(2, "feito"),
      via: "Claude Opus 5.5",
      agent_name: "claude-3",
      agent_kind: "claude",
      sent_via: "cli",
    };
    // An older agent message: its name above is the model, so the line does not say it again.
    const older = {
      ...message(3, "antigo"),
      author: "bia@test",
      via: "Claude Opus 5.5",
      sent_via: "mcp",
    };
    const plain = { ...message(4, "sem app"), author: "caio@test", kind: null };
    const unknown = {
      ...message(5, "outro app"),
      author: "dani@test",
      kind: null,
      sent_via: "fax",
    };
    const { target } = renderChat({
      ...fixture(),
      messages: [person, agent, older, plain, unknown],
    });
    const line = (id: number) =>
      target.querySelector(`#m${id} [data-sent-via]`)?.textContent ?? null;
    expect(line(1)).toBe("· via Decochat for iOS");
    expect(line(2)).toBe("· via Decochat CLI · Claude Opus 5.5");
    expect(line(3)).toBe("· via Decochat MCP");
    expect(line(4)).toBeNull();
    expect(line(5)).toBeNull();
  });
  test("an agent's message and its ack lines show the agent as the room's list does: its @name and its kind's mark (Gimenes #6546)", () => {
    // agent_kind wins over the model: a Claude agent that reported a GPT model is still Claude's mark.
    const stamped = {
      ...message(1, "done"),
      via: "gpt-5",
      agent_name: "claude-3",
      agent_kind: "claude",
    };
    // An older message has only the model: the mark comes from it.
    const older = { ...message(2, "old"), author: "bia@test", via: "gpt-5" };
    const request = {
      ...message(3, "please do it"),
      author: "ana@test",
      kind: null,
    };
    const { target } = renderChat({
      ...fixture(),
      messages: [stamped, older, request],
      acks: [
        {
          msg_id: 3,
          agent: "s_1",
          email: "you@test",
          who: "claude-opus-5-5",
          name: "reviewer",
          kind: "codex",
          status: "doing",
          ts: Date.now(),
        },
      ],
    });
    const tile = (id: number) =>
      target
        .querySelector(`#m${id} [data-message-avatar] [data-agent-tile]`)
        ?.getAttribute("data-agent-tile");
    expect(tile(1)).toBe("claude");
    expect(tile(2)).toBe("codex");
    expect(
      target.querySelector("#m1 [data-message-head]")?.textContent,
    ).toContain("claude-3");
    const doing = target.querySelector('#m3 [data-ack-state="doing"]')!;
    expect(doing.textContent).toContain("reviewer");
    expect(doing.textContent).not.toContain("Opus");
    expect(doing.querySelector("[data-ack-mark]")?.textContent).toBe("◎");
  });
  test("room replacement disposes action feedback and detached message handlers", async () => {
    let resolveCopy!: () => void;
    window.navigator.clipboard.writeText = () =>
      new Promise<void>((resolve) => {
        resolveCopy = resolve;
      });
    const room = {
      ...fixture(),
      messages: [message(1, "Old room [jump](#m7)")],
    };
    const replied: number[] = [];
    const navigated: number[] = [];
    const { target, update } = renderChat(room, {
      actions: {
        request: async (): Promise<CommandOutcome> => ({ ok: true }),
        draftReply: () => {},
        reply: (id) => replied.push(id),
        navigate: (id) => navigated.push(id),
        openFile: () => {},
      },
    });
    hoverMessages(target);
    const staleReply = target.querySelector<HTMLButtonElement>("[data-reply]")!;
    const staleRich = target.querySelector<HTMLAnchorElement>(
      '[data-rich-link="message"]',
    )!;
    target.querySelector<HTMLButtonElement>("[data-copy]")!.click();
    update({ ...room, id: "next", messages: [message(2, "Next room")] });
    staleReply.click();
    staleRich.click();
    resolveCopy();
    await tick();
    flushSync();
    expect(replied).toEqual([]);
    expect(navigated).toEqual([]);
    expect(target.textContent).not.toContain("Copiado");
    expect(target.querySelector("#m1") === null).toBe(true);
    expect(target.querySelector("#m2") !== null).toBe(true);
  }, 30_000);
  test("embeds own consent, bounded media geometry and cleanup while retaining the typed protocol integration", async () => {
    const embedded = {
      id: "embedded",
      name: "app.html",
      type: "text/html",
      embed: true,
      author: "you@test",
      ts: 1,
      size: 10,
    };
    const room = {
      ...fixture(),
      messages: [{ ...message(1, "App"), files: [embedded] }],
    };
    let controls: import("../web/app/chatTypes").ChatEmbedControls | undefined;
    let detached = 0;
    const mounted: string[] = [];
    const { target, update } = renderChat(room, {
      actions: {
        request: async (): Promise<CommandOutcome> => ({ ok: true }),
        draftReply: () => {},
        reply: () => {},
        navigate: () => {},
        openFile: () => {},
        mountEmbed: (frame, file, next) => {
          mounted.push(file.id);
          controls = next;
          expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
          return () => {
            detached++;
          };
        },
      },
    });
    const original = controls!;
    const frame = target.querySelector("iframe")!;
    expect(mounted).toEqual(["embedded"]);
    expect(frame.hasAttribute("src")).toBe(false);
    original.ready();
    flushSync();
    expect(frame.hasAttribute("src")).toBe(false);
    expect(frame.hasAttribute("srcdoc")).toBe(false);
    expect(frame.getAttribute("aria-busy")).toBe("false");
    original.resize(Number.POSITIVE_INFINITY);
    flushSync();
    expect(frame.getAttribute("height")).toBe("320");
    original.resize(1000);
    flushSync();
    expect(Number(frame.getAttribute("height"))).toBeLessThanOrEqual(420);
    expect(frame.hasAttribute("style")).toBe(false);
    const consent = original.ask(
      "post a message",
      "<script>hostile detail</script>",
    );
    flushSync();
    expect(target.querySelector("script") === null).toBe(true);
    expect(target.querySelector("q")?.textContent).toBe(
      "<script>hostile detail</script>",
    );
    const cancel = Array.from(
      target.querySelectorAll<HTMLButtonElement>('[role="group"] button'),
    ).find((button) => button.textContent?.includes("Cancelar"))!;
    cancel.click();
    await expect(consent).resolves.toBe(false);
    const firstQuestion = original.ask("A", "visible A"),
      secondQuestion = original.ask("B", "unseen B");
    flushSync();
    const oldAllow = Array.from(
      target.querySelectorAll<HTMLButtonElement>('[role="group"] button'),
    ).find((button) => button.textContent?.includes("Permitir"))!;
    oldAllow.click();
    oldAllow.click();
    await expect(firstQuestion).resolves.toBe(true);
    for (
      let frame = 0;
      frame < 10 && target.querySelector("q")?.textContent !== "unseen B";
      frame++
    ) {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
      flushSync();
      await tick();
    }
    expect(target.querySelector("q")?.textContent).toBe("unseen B");
    oldAllow.click();
    flushSync();
    expect(target.querySelector("q")?.textContent).toBe("unseen B");
    const nextCancel = Array.from(
      target.querySelectorAll<HTMLButtonElement>('[role="group"] button'),
    ).find((button) => button.textContent?.includes("Cancelar"))!;
    nextCancel.click();
    await expect(secondQuestion).resolves.toBe(false);
    const lateConsent = original.ask("write after switch", "old room");
    flushSync();
    update({ ...room, id: "next" });
    await expect(lateConsent).resolves.toBe(false);
    expect(detached).toBe(1);
    expect(target.textContent).not.toContain("old room");
    const current = target.querySelector("iframe")!;
    const before = current.getAttribute("height");
    original.resize(40);
    flushSync();
    expect(current.getAttribute("height")).toBe(before);
  }, 30_000);
  test("revoked embed retains only a hidden denial frame and reopens a fresh owned iframe", async () => {
    const embedded = {
      id: "document-file",
      name: "app.html",
      type: "text/html",
      embed: true,
      author: "you@test",
      ts: 1,
      size: 10,
    };
    const controls: import("../web/app/chatTypes").ChatEmbedControls[] = [];
    let detached = 0;
    const { target } = renderChat(
      { ...fixture(), messages: [{ ...message(1, "App"), files: [embedded] }] },
      {
        actions: {
          request: async (): Promise<CommandOutcome> => ({ ok: true }),
          draftReply: () => {},
          reply: () => {},
          navigate: () => {},
          openFile: () => {},
          mountEmbed: (_frame, _file, control) => {
            controls.push(control);
            return () => {
              detached++;
            };
          },
        },
      },
    );
    await tick();
    flushSync();
    expect(controls).toHaveLength(1);
    const original = controls[0],
      oldFrame = target.querySelector("iframe");
    if (!(oldFrame instanceof HTMLIFrameElement))
      throw Error("Expected real initial iframe");
    const asking = original.ask("write", "Old document consent");
    flushSync();
    original.revoked?.();
    original.fail?.();
    flushSync();
    await expect(asking).resolves.toBe(false);
    expect(oldFrame.isConnected).toBe(true);
    expect(oldFrame.hidden).toBe(true);
    const reopen = [
      ...target.querySelectorAll<HTMLButtonElement>("button"),
    ].find((button) => button.textContent?.includes("Abrir app de novo"));
    expect(reopen).toBeDefined();
    reopen!.click();
    // The old iframe is still connected before the keyed DOM flush. Its saved
    // callbacks must already be unable to corrupt the requested fresh grant.
    expect(oldFrame.isConnected).toBe(true);
    original.deny?.();
    original.fail?.();
    original.revoked?.();
    original.ready();
    original.resize(1000);
    const oldAsk = original.ask(
      "late old write",
      "Must not reopen old consent",
    );
    reopen!.click();
    expect(oldFrame.isConnected).toBe(true);
    flushSync();
    await tick();
    flushSync();
    await expect(oldAsk).resolves.toBe(false);
    const fresh = target.querySelector("iframe");
    expect(fresh).not.toBe(oldFrame);
    expect(oldFrame.isConnected).toBe(false);
    expect(controls).toHaveLength(2);
    expect(detached).toBe(1);
    original.deny?.();
    original.resize(1000);
    original.ready();
    flushSync();
    expect(target.querySelector("iframe")).toBe(fresh);
    expect(fresh?.getAttribute("src")).toBeNull();
    expect(fresh?.getAttribute("srcdoc")).toBeNull();
    expect(fresh?.getAttribute("height")).toBe("320");
    expect(fresh?.getAttribute("aria-busy")).toBe("true");
    expect(target.textContent).not.toContain("Old document consent");
    expect(target.textContent).not.toContain("Must not reopen old consent");
  }, 30_000);
  test("origin embeds retain their source thread in the explicit protocol integration", () => {
    const embedded = {
      id: "origin-file",
      name: "origin.html",
      type: "text/html",
      embed: true,
      author: "you@test",
      ts: 1,
      size: 10,
    };
    const threads: string[] = [];
    renderChat(
      { ...fixture(), messages: [message(8, "Epic reply")] },
      {
        origin: { ...message(7, "Origin"), thread: "main", files: [embedded] },
        actions: {
          request: async (): Promise<CommandOutcome> => ({ ok: true }),
          draftReply: () => {},
          reply: () => {},
          navigate: () => {},
          openFile: () => {},
          mountEmbed: (_frame, _file, controls) => {
            threads.push(controls.thread);
            return () => {};
          },
        },
      },
    );
    expect(threads).toEqual(["main"]);
  });
  test("multitouch cancels a locked swipe before it can reply or copy", () => {
    const replied: number[] = [];
    const { target } = renderChat(
      { ...fixture(), messages: [message(1, "Swipe target")] },
      {
        actions: {
          request: async (): Promise<CommandOutcome> => ({ ok: true }),
          draftReply: () => {},
          reply: (id) => replied.push(id),
          navigate: () => {},
          openFile: () => {},
        },
      },
    );
    const row = target.querySelector<HTMLElement>("#m1")!;
    const touch = (
      type: string,
      points: { clientX: number; clientY: number }[],
    ) => {
      const event = new window.Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, "touches", { value: points });
      row.dispatchEvent(event);
    };
    touch("touchstart", [{ clientX: 0, clientY: 0 }]);
    touch("touchmove", [{ clientX: 75, clientY: 1 }]);
    expect(row.getAttribute("data-swipe")).toBe("reply");
    touch("touchstart", [
      { clientX: 75, clientY: 1 },
      { clientX: 90, clientY: 5 },
    ]);
    touch("touchend", []);
    expect(replied).toEqual([]);
    expect(row.hasAttribute("data-swipe")).toBe(false);
    touch("touchstart", [{ clientX: 0, clientY: 0 }]);
    touch("touchmove", [{ clientX: 75, clientY: 1 }]);
    touch("touchmove", [
      { clientX: 75, clientY: 1 },
      { clientX: 90, clientY: 5 },
    ]);
    touch("touchend", []);
    expect(replied).toEqual([]);
    touch("touchstart", [{ clientX: 0, clientY: 0 }]);
    touch("touchmove", [{ clientX: 75, clientY: 1 }]);
    touch("touchend", []);
    expect(replied).toEqual([1]);
  });
  describe("inline message edit (like Discord)", () => {
    const own = (
      id: number,
      text: string,
    ): import("../web/app/chatTypes").ChatMessage => ({
      id,
      text,
      thread: "e",
      author: "me@test",
      kind: "user",
      ts: id * 1000,
    });
    function editable(requests: RoomCommand[] = []) {
      const room = {
        ...fixture(),
        messages: [own(1, "first"), message(2, "theirs"), own(3, "hello")],
      };
      const rendered = renderChat(room, {
        actions: {
          request: async (command): Promise<CommandOutcome> => {
            requests.push(command);
            return { ok: true };
          },
          draftReply: () => {},
          reply: () => {},
          navigate: () => {},
          openFile: () => {},
        },
      });
      return { ...rendered, room, requests };
    }
    const box = (target: HTMLElement, id = 3) =>
      target.querySelector<HTMLTextAreaElement>(
        `[data-message-editor="${id}"] textarea`,
      );
    function key(input: HTMLElement, key: string, shiftKey = false) {
      const event = new KeyboardEvent("keydown", {
        key,
        shiftKey,
        bubbles: true,
        cancelable: true,
      });
      input.dispatchEvent(event);
      flushSync();
      return event;
    }
    function type(input: HTMLTextAreaElement, value: string) {
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      flushSync();
    }
    afterEach(() => editingMessage.set(null));
    test("the pencil turns the text into a box in place: focused, caret at the end, no toolbar; Esc cancels", async () => {
      const { target, requests } = editable();
      hoverMessages(target);
      expect(target.querySelector('[data-edit-message="2"]')).toBeNull();
      target
        .querySelector<HTMLButtonElement>('[data-edit-message="3"]')!
        .click();
      flushSync();
      await tick();
      const input = box(target)!;
      expect(input.value).toBe("hello");
      expect(document.activeElement).toBe(input);
      expect(input.selectionStart).toBe(5);
      // Selected like on hover for as long as the box is open, mouse or not.
      const row = target.querySelector<HTMLElement>("#m3")!;
      expect(row.dataset.editing).toBe("true");
      expect(row.classList).toContain("bg-accent/55");
      expect(target.querySelector<HTMLElement>("#m1")!.classList).not.toContain(
        "bg-accent/55",
      );
      expect(target.querySelector("#m3 [data-message-toolbar]")).toBeNull();
      expect(target.querySelector('[data-reaction-row="3"]')).toBeNull();
      // The other messages keep their hover toolbar (the reactions live there now, not in an empty row).
      expect(target.querySelector("#m1 [data-message-toolbar]")).not.toBeNull();
      expect(target.querySelector("#m3 [data-message-head]")).not.toBeNull();
      expect(
        target.querySelector("[data-message-editor-hint]")?.textContent,
      ).toMatch(/esc para\s+cancelar\s+•\s+enter para\s+salvar/);
      // No dialog any more.
      expect(document.querySelector('[role="dialog"]')).toBeNull();
      type(input, "changed");
      expect(key(input, "Escape").defaultPrevented).toBe(true);
      expect(box(target)).toBeNull();
      expect(row.dataset.editing).toBeUndefined();
      expect(row.classList).not.toContain("bg-accent/55");
      expect(target.querySelector("#m3")?.textContent).toContain("hello");
      expect(requests).toEqual([]);
    });
    test("Enter saves with msg.edit; Shift+Enter is a new line; unchanged or empty text sends nothing", async () => {
      const { target, requests } = editable();
      startEditing("r", 3);
      flushSync();
      let input = box(target)!;
      // Shift+Enter is left to the browser: a new line, no save.
      expect(key(input, "Enter", true).defaultPrevented).toBe(false);
      expect(box(target)).not.toBeNull();
      // Empty: nothing happens (no delete, no request), the box stays.
      type(input, "   ");
      key(input, "Enter");
      expect(box(target)).not.toBeNull();
      // Unchanged: just closes.
      type(input, "hello");
      key(input, "Enter");
      expect(box(target)).toBeNull();
      expect(requests).toEqual([]);
      startEditing("r", 3);
      flushSync();
      input = box(target)!;
      type(input, "hello\nworld");
      key(input, "Enter");
      await tick();
      flushSync();
      expect(requests).toEqual([
        { t: "msg.edit", id: 3, text: "hello\nworld" } satisfies RoomCommand,
      ]);
      expect(box(target)).toBeNull();
    });
    test("the links under the box save and cancel; only one message edits at a time", async () => {
      const { target, requests } = editable();
      startEditing("r", 1);
      flushSync();
      expect(box(target, 1)).not.toBeNull();
      startEditing("r", 3);
      flushSync();
      expect(box(target, 1)).toBeNull();
      expect(target.querySelectorAll("[data-message-editor]")).toHaveLength(1);
      type(box(target)!, "saved by click");
      target
        .querySelector<HTMLButtonElement>("[data-message-editor-save]")!
        .click();
      await tick();
      flushSync();
      expect(requests).toEqual([
        { t: "msg.edit", id: 3, text: "saved by click" } satisfies RoomCommand,
      ]);
      expect(target.querySelector<HTMLElement>("#m3")!.classList).not.toContain(
        "bg-accent/55",
      );
      startEditing("r", 3);
      flushSync();
      target
        .querySelector<HTMLButtonElement>("[data-message-editor-cancel]")!
        .click();
      flushSync();
      expect(box(target)).toBeNull();
    });
  });
});

test("phone edge observes installed Back without consuming browser gestures or replying", async () => {
  const { swipeMessage } = await import("../web/features/chat/swipe");
  const { attachRoomEdgeBack } =
    await import("../web/features/room-shell/edgeBack");
  const width = Object.getOwnPropertyDescriptor(window, "innerWidth");
  Object.defineProperty(window, "innerWidth", {
    value: 390,
    configurable: true,
  });
  const root = window.document.createElement("div"),
    row = window.document.createElement("div");
  root.append(row);
  window.document.body.append(root);
  let installed = false,
    backs = 0,
    replies = 0;
  const stop = attachRoomEdgeBack(root, {
    mobile: () => true,
    standalone: () => installed,
    current: () => true,
    target: () => "main",
    back: () => {
      backs++;
    },
  });
  const swipe = swipeMessage(row, {
    reply: () => {
      replies++;
    },
  });
  function touch(
    type: string,
    points: { clientX: number; clientY: number }[],
    changed = points,
  ) {
    const event = new window.Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "touches", { value: points });
    Object.defineProperty(event, "changedTouches", { value: changed });
    row.dispatchEvent(event);
    return event.defaultPrevented;
  }
  try {
    for (const mode of [false, true]) {
      installed = mode;
      touch("touchstart", [{ clientX: 10, clientY: 0 }]);
      expect(touch("touchmove", [{ clientX: 90, clientY: 1 }])).toBe(false);
      touch("touchend", [], [{ clientX: 90, clientY: 1 }]);
    }
    expect(backs).toBe(1);
    expect(replies).toBe(0);
    touch("touchstart", [{ clientX: 40, clientY: 0 }]);
    touch("touchmove", [{ clientX: 120, clientY: 1 }]);
    touch("touchend", [], [{ clientX: 120, clientY: 1 }]);
    expect(replies).toBe(1);
    stop();
    touch("touchstart", [{ clientX: 10, clientY: 0 }]);
    touch("touchend", [], [{ clientX: 90, clientY: 1 }]);
    expect(backs).toBe(1);
  } finally {
    stop();
    swipe.destroy();
    if (width) Object.defineProperty(window, "innerWidth", width);
    else Reflect.deleteProperty(window, "innerWidth");
    root.remove();
  }
});

test("a message's touch: a right swipe replies, a left one does nothing, holding opens the sheet (Gimenes #4440)", async () => {
  const { swipeMessage, HOLD_MS } = await import("../web/features/chat/swipe");
  const row = window.document.createElement("div");
  window.document.body.append(row);
  let replies = 0,
    holds = 0;
  const swipe = swipeMessage(row, {
    reply: () => void replies++,
    hold: () => void holds++,
  });
  const touch = (
    type: string,
    points: { clientX: number; clientY: number }[],
  ) => {
    const event = new window.Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "touches", { value: points });
    row.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
  try {
    // Left: the message does not move and nothing happens (copy and link are in the sheet now).
    touch("touchstart", [{ clientX: 200, clientY: 0 }]);
    touch("touchmove", [{ clientX: 120, clientY: -1 }]);
    expect(row.hasAttribute("data-swipe")).toBe(false);
    touch("touchend", []);
    // Right, past the reply mark: one reply, and a long right swipe is still a reply (no thread).
    touch("touchstart", [{ clientX: 20, clientY: 0 }]);
    touch("touchmove", [{ clientX: 220, clientY: 1 }]);
    expect(row.dataset.swipe).toBe("reply");
    touch("touchend", []);
    expect(replies).toBe(1);
    // Holding still opens the sheet once; lifting the finger after it is not a tap or a reply.
    touch("touchstart", [{ clientX: 50, clientY: 10 }]);
    await wait(HOLD_MS + 50);
    expect(holds).toBe(1);
    expect(touch("touchend", [])).toBe(true);
    expect(replies).toBe(1);
    // Moving the finger before the time is a scroll or a swipe, not a hold.
    touch("touchstart", [{ clientX: 50, clientY: 10 }]);
    touch("touchmove", [{ clientX: 50, clientY: 40 }]);
    await wait(HOLD_MS + 50);
    touch("touchend", []);
    expect(holds).toBe(1);
  } finally {
    swipe.destroy();
    row.remove();
  }
});

test("a reply swipe clips the timeline only while it moves, resists past the mark and slides back (Gimenes #4533)", async () => {
  const { swipeMessage, swipeOffset } =
    await import("../web/features/chat/swipe");
  // The message follows the finger, then with resistance, and never past 96 px.
  expect(swipeOffset(40)).toBe(40);
  expect(swipeOffset(400)).toBe(96);
  expect(swipeOffset(100)).toBeLessThan(100);
  expect(swipeOffset(-20)).toBe(0);
  const timeline = window.document.createElement("section");
  timeline.setAttribute("data-chat-timeline", "");
  const row = window.document.createElement("div");
  timeline.append(row);
  window.document.body.append(timeline);
  const swipe = swipeMessage(row, { reply: () => {} });
  const touch = (
    type: string,
    points: { clientX: number; clientY: number }[],
  ) => {
    const event = new window.Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "touches", { value: points });
    row.dispatchEvent(event);
  };
  try {
    touch("touchstart", [{ clientX: 20, clientY: 0 }]);
    expect(timeline.classList.contains("overflow-x-clip")).toBe(false);
    touch("touchmove", [{ clientX: 60, clientY: 0 }]);
    // No horizontal scroll bar while the message is moved to the right.
    expect(timeline.classList.contains("overflow-x-clip")).toBe(true);
    expect(row.classList.contains("translate-x-10")).toBe(true);
    touch("touchend", []);
    // It slides back with a transition, then the clip goes away.
    expect(row.classList.contains("duration-200")).toBe(true);
    expect(row.className).not.toContain("translate-x-10");
    await new Promise((done) => setTimeout(done, 260));
    expect(row.classList.contains("duration-200")).toBe(false);
    expect(timeline.classList.contains("overflow-x-clip")).toBe(false);
  } finally {
    swipe.destroy();
    timeline.remove();
  }
});

test("fenced document cards reuse presentation read-only, including nested cards and malformed fallback", async () => {
  const card = {
    root: "c",
    elements: {
      c: {
        type: "Card",
        props: { title: "Document result" },
        children: ["text", "actions"],
      },
      text: {
        type: "Text",
        props: { content: "Safe <img src=x onerror=evil()>" },
      },
      actions: { type: "Actions", children: ["answer", "link"] },
      answer: { type: "Button", props: { label: "Do it", value: "write" } },
      link: { type: "LinkButton", props: { label: "Epic", url: "#eabcd" } },
    },
  };
  const raw = JSON.stringify(card),
    fence = "```card\n" + raw + "\n```";
  const room = {
    ...fixture(),
    epics: [
      ...fixture().epics,
      { id: "abcd", title: "Card destination", tasks: [] },
    ],
    doc:
      fence +
      "\n\n> " +
      fence.replaceAll("\n", "\n> ") +
      "\n\n```card\n{broken-json}\n```",
  };
  const commands: RoomCommand[] = [],
    navigated: unknown[] = [];
  const owner = createDocumentSession({
    drafts: createDocumentDrafts(),
    request: async (command) => {
      commands.push(command);
      return { ok: true };
    },
    name: () => "Member",
    color: () => "#123456",
  });
  owner.sync(room, "main", true, true, 1);
  const props: DocumentProps = {
    room,
    thread: "main",
    lang: "en",
    pane: "doc",
    send: () => true,
    taskProps: {
      room,
      thread: "main",
      vb,
      send: () => true,
      request: async (command) => {
        commands.push(command);
        return { ok: true };
      },
    },
    actions: {
      navigate() {},
      openFile() {},
      navigateRich: (target) => navigated.push(target),
    },
    onPane() {},
    onAuthorize() {},
  };
  const target = document.createElement("div");
  document.body.append(target);
  const view = mountView("document", target, { owner, props });
  active.push(view);
  try {
    for (let attempt = 0; attempt < 50; attempt++) {
      await tick();
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      flushSync();
      if (target.querySelectorAll("[data-card-readonly]").length === 2) break;
    }
    expect(target.querySelectorAll("[data-card-readonly]").length).toBe(2);
    expect(target.textContent).toContain("Document result");
    expect(target.textContent).toContain("Safe <img src=x onerror=evil()>");
    expect(target.querySelector("img,script,[data-card-answer]") === null).toBe(
      true,
    );
    expect(target.querySelector("pre code")?.textContent).toContain(
      "{broken-json}",
    );
    const link = [
      ...target.querySelectorAll<HTMLButtonElement>(
        "[data-card-readonly] button",
      ),
    ].find((button) => button.textContent?.includes("Epic"));
    expect(link !== undefined).toBe(true);
    link!.click();
    expect(navigated).toEqual([{ kind: "thread", id: "abcd" }]);
    for (const node of target.querySelectorAll<HTMLElement>(
      "[data-card-readonly] span",
    ))
      node.click();
    expect(commands.filter((command) => command.t === "msg")).toEqual([]);
    owner.sync({ ...room, members: [] }, "main", true, true, 1);
    expect(link!.isConnected).toBe(true);
    link!.click();
    expect(navigated).toHaveLength(1);
  } finally {
    owner.dispose();
    target.remove();
  }
}, 30_000);

test("document task slots dispose across suggestion scope and detached controls cannot write", async () => {
  const room = fixture();
  room.doc = "# Room document";
  room.docs = { e: "# Epic document\n\n## Tarefas\n" };
  const events: RoomCommand[] = [];
  const owner = createDocumentSession({
    drafts: createDocumentDrafts(),
    request: async () => ({ ok: true }),
    name: () => "Member",
    color: () => "#123456",
  });
  owner.sync(room, "e", true, true, 1);
  const props: DocumentProps = {
    room,
    thread: "e",
    lang: "en",
    pane: "doc",
    send: (command) => {
      // The version picker's read on mount (doc.versions) isn't one of the writes this test counts.
      if (command.t !== "doc.versions") events.push(command);
      return true;
    },
    taskProps: {
      room,
      thread: "e",
      vb,
      send: (command) => {
        events.push(command);
        return true;
      },
      request: async (command) => {
        events.push(command);
        return { ok: true };
      },
    },
    actions: { navigate: () => {}, openFile: () => {} },
    onPane: () => {},
    onAuthorize: () => {},
  };
  const target = document.createElement("div");
  document.body.append(target);
  const view = mountView("document", target, { owner, props });
  active.push(view);
  try {
    const original = target.querySelector<HTMLButtonElement>(
      '[data-document-tasks] [role="checkbox"]',
    );
    expect(original instanceof HTMLButtonElement).toBe(true);
    owner.sync(room, "pre:0", true, true, 1);
    view.update({ owner, props: { ...props, thread: "pre:0" } });
    await tick();
    flushSync();
    expect(target.querySelectorAll("[data-document-tasks]").length).toBe(0);
    original!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await tick();
    expect(events).toEqual([]);
    owner.sync(room, "e", true, true, 1);
    view.update({ owner, props });
    await tick();
    flushSync();
    const current = target.querySelector<HTMLButtonElement>(
      '[data-document-tasks] [role="checkbox"]',
    );
    expect(current instanceof HTMLButtonElement).toBe(true);
    expect(current === original).toBe(false);
    current!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await tick();
    expect(events).toEqual([
      { t: "task.toggle", id: "t" } satisfies RoomCommand,
    ]);
  } finally {
    owner.dispose();
  }
});

describe("stable sidebar integration", () => {
  function deferredOutcome() {
    let resolve!: (outcome: CommandOutcome) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<CommandOutcome>((done, fail) => {
      resolve = done;
      reject = fail;
    });
    return { promise, resolve, reject };
  }
  function sidebar(room: Room, extra: Partial<SidebarProps> = {}) {
    // The pinned items are the inbox's pin section: open it, as a person who uses them would.
    window.localStorage.setItem(`vb:inboxPins:${room.id}`, "1");
    const target = window.document.createElement("div");
    window.document.body.append(target);
    const events: RoomCommand[] = [];
    const outcomes: ReturnType<typeof deferredOutcome>[] = [];
    const opened: string[] = [];
    const props: SidebarProps = {
      room,
      thread: "e",
      pins: syncPinsSession(null, room),
      request: (command) => {
        events.push(command);
        const outcome = deferredOutcome();
        outcomes.push(outcome);
        return outcome.promise;
      },
      onopenpinfile: () => {},
      onopenpinapp: () => {},
      send: (command) => {
        events.push(command);
        return true;
      },
      onopen: (id) => {
        opened.push(id);
      },
      vb: {
        ...vb,
        epicBusy: () => null,
        waitsIn: () => [],
        needsYouIn: () => 0,
      },
      ...extra,
    };
    const view = mountView("sidebar", target, props);
    active.push(view);
    return {
      target,
      props,
      view,
      events,
      outcomes,
      async settle(index: number, outcome: CommandOutcome) {
        outcomes[index].resolve(outcome);
        await outcomes[index].promise;
        await tick();
        flushSync();
      },
      opened,
      destroy() {
        active.splice(active.indexOf(view), 1);
        view.destroy();
        target.remove();
      },
    };
  }
  /** Open a pin row's menu the way a right-click (or Shift+F10) does, and return its items. */
  async function pinMenu(
    rendered: ReturnType<typeof sidebar>,
    id: string,
    via: "pointer" | "keyboard" | "enter" = "pointer",
  ) {
    const trigger = rendered.target.querySelector<HTMLElement>(
      `[data-pin-id="${id}"] [data-context-menu-trigger]`,
    )!;
    expect(trigger).not.toBeNull();
    if (via !== "pointer") {
      trigger.focus();
      trigger.dispatchEvent(
        new window.KeyboardEvent("keydown", {
          key: via === "enter" ? "Enter" : "F10",
          shiftKey: via === "keyboard",
          bubbles: true,
          cancelable: true,
        }),
      );
    } else
      trigger.dispatchEvent(
        new window.MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          clientX: 20,
          clientY: 20,
        }),
      );
    for (let frame = 0; frame < 10; frame++) {
      await tick();
      flushSync();
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (window.document.querySelector(`[data-pin-menu="${id}"]`)) break;
    }
    const menu = window.document.querySelector<HTMLElement>(
      `[data-pin-menu="${id}"]`,
    )!;
    expect(menu).not.toBeNull();
    expect(menu.getAttribute("role")).toBe("menu");
    const items = [
      ...menu.querySelectorAll<HTMLElement>(
        "[role=menuitem], [role=separator]",
      ),
    ];
    return {
      trigger,
      menu,
      items,
      labels: items.map((item) =>
        item.getAttribute("role") === "separator"
          ? "---"
          : item.textContent!.trim(),
      ),
      item: (label: string) =>
        items.find((item) => item.textContent!.trim() === label)!,
    };
  }
  async function settleMenu() {
    for (let frame = 0; frame < 5; frame++) {
      await tick();
      flushSync();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }
  test("the pinned area has no label: a compact add row on top opens the pin dialog (Gimenes: B with C's copy)", async () => {
    const room = fixture();
    room.pins = [
      { id: "p", kind: "link", ref: "https://example.com/", title: "Example" },
    ];
    const rendered = sidebar(room);
    const pins = rendered.target.querySelector("[data-pins]")!;
    // People & agents moved to the pane beside the chat (like Discord's member list).
    expect(rendered.target.querySelector("[data-people-panel]")).toBe(null);
    expect(pins.querySelector("[data-section-header]")).toBe(null);
    expect(pins.getAttribute("aria-label")).toBe("Fixados");
    const add = pins.querySelector<HTMLButtonElement>(
      'button[aria-label="Fixar um link"]',
    )!;
    // The add row is the area's first thing, above the pins, with C's title and detail.
    expect(pins.firstElementChild).toBe(add);
    expect(add.textContent).toContain("Fixar um link");
    expect(add.textContent).toContain("Fica aqui no topo da sala");
    const cls = (el: Element | null) =>
      new Set((el?.getAttribute("class") ?? "").split(/\s+/));
    // A row (px-3, gap-2.5), its 24px dashed tile in the pin icon's column (w-8), so the titles line up.
    for (const c of ["px-3", "gap-2.5"]) expect(cls(add).has(c)).toBe(true);
    const tile = add.firstElementChild;
    for (const c of ["h-6", "w-8", "border-dashed"])
      expect(cls(tile).has(c)).toBe(true);
    add.click();
    await tick();
    flushSync();
    // The form is the app's Dialog (Gimenes #8699): modal, so the composer's paste guard leaves a paste in it.
    const dialog = window.document.querySelector('[role="dialog"]')!;
    expect(
      dialog.querySelector("[data-pin-form] input[name=url]"),
    ).not.toBeNull();
    expect(pins.querySelector("form")).toBe(null);
    rendered.destroy();
  });
  test("on a desktop the room's name is the main thread: no separate row, no message count, what waits on you (Gimenes #3989)", async () => {
    const room = fixture();
    const h = sidebar(room, {
      thread: "e",
      vb: {
        ...vb,
        epicBusy: () => null,
        waitsIn: (id: string) =>
          id === "main" ? [{ ref: "umain", text: "", author: "" }] : [],
        needsYouIn: (id: string) => (id === "main" ? 1 : 0),
        waitsInRoom: () => [],
      },
    });
    const name = h.target.querySelector<HTMLButtonElement>(
      "button[data-room-home]",
    )!;
    expect(name.textContent).toContain(room.book.title);
    expect(
      name.querySelector<HTMLElement>("[data-state-badge]")?.dataset.count,
    ).toBe("1");
    expect(name.getAttribute("aria-current")).toBeNull();
    // No row for the room in the thread list, on any screen; nothing in the sidebar opens a task board.
    expect(h.target.querySelector("button[data-room-title]")).toBeNull();
    expect(h.target.querySelector("[data-board-toggle]")).toBeNull();
    expect(h.target.textContent).not.toContain("Sala principal");
    name.click();
    expect(h.opened).toEqual(["main"]);
    h.view.update({ ...h.props, thread: "main" });
    await tick();
    flushSync();
    expect(name.getAttribute("aria-current")).toBe("page");
  });
  test("an unsent draft marks its thread's row and the room's name as it is typed, not the open thread, and leaves with the text", async () => {
    const room = fixture();
    const drafts = createComposerDrafts();
    const id = room.epics[0]!.id;
    const scope = { account: room.me, roomId: room.id, thread: id };
    const h = sidebar(room, { thread: "main", drafts });
    const settle = async () => {
      await tick();
      flushSync();
    };
    const row = () =>
      h.target.querySelector(`[data-inbox-row="${id}"] [data-inbox-draft]`);
    const main = () => h.target.querySelector("[data-main-draft]");
    expect(row()).toBeNull();
    drafts.entry(scope).edit("meio pensamento");
    drafts.entry({ ...scope, thread: "main" }).edit("na principal");
    await settle();
    expect(row()?.textContent?.replace(/\s+/g, " ").trim()).toBe(
      "Rascunho: meio pensamento",
    );
    // The main thread is open: its composer shows the draft, the room's name does not.
    expect(main()).toBeNull();
    h.view.update({ ...h.props, thread: id });
    await settle();
    expect(row()).toBeNull();
    expect(main()?.getAttribute("aria-label")).toBe("Rascunho não enviado");
    expect(main()?.closest("button[data-room-home]")).not.toBeNull();
    drafts.entry({ ...scope, thread: "main" }).edit("  ");
    await settle();
    expect(main()).toBeNull();
    h.destroy();
    drafts.dispose();
  });
  test("the threads list has no Nova thread and no title form: a thread starts from a message (Gimenes #4286)", () => {
    const rendered = sidebar(fixture());
    expect(rendered.target.querySelector("[data-new-epic]")).toBeNull();
    expect(rendered.target.querySelector("#newEpic")).toBeNull();
    expect(rendered.target.textContent).not.toContain("Nova thread");
    expect(rendered.events).toEqual([]);
    rendered.destroy();
  });
  const altDown = (element: Element) =>
    element.dispatchEvent(
      new window.KeyboardEvent("keydown", {
        key: "ArrowDown",
        altKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
  test("destroyed pin forms cannot act on the retained session after a sidebar remount", async () => {
    const room = fixture();
    const first = sidebar(room);
    first.target
      .querySelector<HTMLButtonElement>(
        '[data-pins] button[aria-label="Fixar um link"]',
      )!
      .click();
    await tick();
    flushSync();
    const oldInput = window.document.querySelector<HTMLInputElement>(
      "[data-pin-form] input[name=url]",
    )!;
    oldInput.value = "example.com";
    oldInput.dispatchEvent(new window.Event("input", { bubbles: true }));
    const oldForm =
      window.document.querySelector<HTMLFormElement>("[data-pin-form]")!;
    const session = first.props.pins;
    first.destroy();
    expect(session.active).toBe(true);
    const next = sidebar(room, { pins: session });
    oldInput.value = "stale.example";
    oldInput.dispatchEvent(new window.Event("input", { bubbles: true }));
    oldForm.dispatchEvent(
      new window.Event("submit", { bubbles: true, cancelable: true }),
    );
    flushSync();
    expect(first.events).toEqual([]);
    expect(next.events).toEqual([]);
    expect(
      window.document.querySelector<HTMLInputElement>(
        "[data-pin-form] input[name=url]",
      )?.value,
    ).toBe("example.com");
    window.document
      .querySelector<HTMLFormElement>("[data-pin-form]")!
      .dispatchEvent(
        new window.Event("submit", { bubbles: true, cancelable: true }),
      );
    expect(next.events).toEqual([
      { t: "pin.add", kind: "link", ref: "https://example.com/", title: "" },
    ]);
    disposePinsSession(session);
  }, 30_000);

  test("pins queue once, preserve an edited draft and follow canonical updates", async () => {
    const room = fixture();
    const rendered = sidebar(room);
    rendered.target
      .querySelector<HTMLButtonElement>(
        '[data-pins] button[aria-label="Fixar um link"]',
      )!
      .click();
    await tick();
    flushSync();
    const url = window.document.querySelector<HTMLInputElement>(
      "[data-pin-form] input[name=url]",
    )!;
    const title = window.document.querySelector<HTMLInputElement>(
      "[data-pin-form] input[name=title]",
    )!;
    url.value = "example.com";
    url.dispatchEvent(new window.Event("input", { bubbles: true }));
    title.value = "Example";
    title.dispatchEvent(new window.Event("input", { bubbles: true }));
    const form =
      window.document.querySelector<HTMLFormElement>("[data-pin-form]")!;
    form.dispatchEvent(
      new window.Event("submit", { bubbles: true, cancelable: true }),
    );
    form.dispatchEvent(
      new window.Event("submit", { bubbles: true, cancelable: true }),
    );
    flushSync();
    expect(rendered.events).toEqual([
      {
        t: "pin.add",
        kind: "link",
        ref: "https://example.com/",
        title: "Example",
      },
    ]);
    expect(rendered.target.querySelectorAll("[data-pin-id]")).toHaveLength(0);
    title.value = "Edited while waiting";
    title.dispatchEvent(new window.Event("input", { bubbles: true }));
    const next = {
      ...room,
      pins: [
        {
          id: "p",
          kind: "link",
          ref: "https://example.com/",
          title: "Example",
        },
      ],
    };
    syncPinsSession(rendered.props.pins, next);
    rendered.view.update({ ...rendered.props, room: next });
    expect(
      window.document.querySelector<HTMLInputElement>(
        "[data-pin-form] input[name=title]",
      )?.value,
    ).toBe("Edited while waiting");
    expect(rendered.target.querySelectorAll("[data-pin-id]")).toHaveLength(1);
    let menu = await pinMenu(rendered, "p");
    // The canonical row is not the correlated ACK.
    expect(menu.item("Desafixar").hasAttribute("data-disabled")).toBe(true);
    window.document.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await settleMenu();
    await rendered.settle(0, { ok: true });
    expect(title.value).toBe("Edited while waiting");
    menu = await pinMenu(rendered, "p");
    expect(menu.item("Desafixar").hasAttribute("data-disabled")).toBe(false);
    menu.item("Desafixar").click();
    await settleMenu();
    // A second unpin while the first is pending is refused.
    menu = await pinMenu(rendered, "p");
    expect(menu.item("Desafixar").hasAttribute("data-disabled")).toBe(true);
    menu.item("Desafixar").click();
    flushSync();
    expect(rendered.events.filter((event) => event.t === "pin.del")).toEqual([
      { t: "pin.del", id: "p" },
    ]);
    expect(rendered.target.querySelectorAll("[data-pin-id]")).toHaveLength(1);
    syncPinsSession(rendered.props.pins, { ...next, pins: [] });
    rendered.view.update({ ...rendered.props, room: { ...next, pins: [] } });
    expect(rendered.target.querySelectorAll("[data-pin-id]")).toHaveLength(0);
    expect(
      window.document.querySelector<HTMLButtonElement>(
        "[data-pin-form] button[type=submit]",
      )?.disabled,
    ).toBe(true);
    await rendered.settle(1, { ok: true });
    expect(
      window.document.querySelector<HTMLButtonElement>(
        "[data-pin-form] button[type=submit]",
      )?.disabled,
    ).toBe(false);
    disposePinsSession(rendered.props.pins);
  }, 30_000);

  async function fillPin(
    rendered: ReturnType<typeof sidebar>,
    url = "example.com",
    title = "Example",
  ) {
    rendered.target
      .querySelector<HTMLButtonElement>(
        '[data-pins] button[aria-label="Fixar um link"]',
      )!
      .click();
    await tick();
    flushSync();
    const input = window.document.querySelector<HTMLInputElement>(
      "[data-pin-form] input[name=url]",
    )!;
    const name = window.document.querySelector<HTMLInputElement>(
      "[data-pin-form] input[name=title]",
    )!;
    input.value = url;
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
    name.value = title;
    name.dispatchEvent(new window.Event("input", { bubbles: true }));
    const form =
      window.document.querySelector<HTMLFormElement>("[data-pin-form]")!;
    return {
      input,
      name,
      submit() {
        form.dispatchEvent(
          new window.Event("submit", { bubbles: true, cancelable: true }),
        );
        flushSync();
      },
    };
  }
  test("pin ACK success unlocks without optimistically inventing a canonical row", async () => {
    const room = fixture(),
      rendered = sidebar(room),
      form = await fillPin(rendered);
    form.submit();
    expect(rendered.events).toHaveLength(1);
    await rendered.settle(0, { ok: true });
    expect(window.document.querySelector("[data-pin-form]")).toBeNull();
    expect(rendered.target.querySelectorAll("[data-pin-id]")).toHaveLength(0);
    const next = {
      ...room,
      pins: [
        {
          id: "p",
          kind: "link",
          ref: "https://example.com/",
          title: "Example",
        },
      ],
    };
    syncPinsSession(rendered.props.pins, next);
    rendered.view.update({ ...rendered.props, room: next });
    expect(rendered.target.querySelectorAll("[data-pin-id]")).toHaveLength(1);
  }, 30_000);
  test("pin rejection, timeout and offline outcomes preserve the editable draft and permit only manual retries", async () => {
    const rendered = sidebar(fixture()),
      form = await fillPin(rendered);
    form.submit();
    await rendered.settle(0, { ok: false, error: "Pin rejected by server" });
    expect(
      rendered.target.querySelector("[role=alert]")?.textContent,
    ).toContain("Pin rejected by server");
    expect(form.input.value).toBe("example.com");
    expect(form.name.value).toBe("Example");
    form.submit();
    await rendered.settle(1, { ok: false, error: "timeout" });
    expect(
      rendered.target.querySelector("[role=alert]")?.textContent,
    ).toContain("Ainda não recebi confirmação");
    form.submit();
    await rendered.settle(2, { ok: false, error: "offline" });
    expect(
      rendered.target.querySelector("[role=alert]")?.textContent,
    ).toContain("Sem conexão");
    form.submit();
    rendered.outcomes[3].reject(Error("broken transport"));
    await tick();
    flushSync();
    expect(
      rendered.target.querySelector("[role=alert]")?.textContent,
    ).toContain("Não deu pra enviar agora");
    expect(form.input.value).toBe("example.com");
    expect(rendered.events).toHaveLength(4);
    expect(rendered.target.querySelectorAll("[data-pin-id]")).toHaveLength(0);
  }, 30_000);
  test("disposed pin form ACK cannot mutate a new room's pending form", async () => {
    const old = sidebar(fixture()),
      oldForm = await fillPin(old);
    oldForm.submit();
    disposePinsSession(old.props.pins);
    old.destroy();
    const next = sidebar({ ...fixture(), id: "new-room" }),
      current = await fillPin(next, "next.example.com", "Next");
    current.submit();
    await old.settle(0, { ok: true });
    expect(current.input.value).toBe("next.example.com");
    expect(current.name.value).toBe("Next");
    expect(
      window.document.querySelector<HTMLButtonElement>(
        "[data-pin-form] button[type=submit]",
      )?.disabled,
    ).toBe(true);
    await next.settle(0, { ok: true });
    expect(window.document.querySelector("[data-pin-form]")).toBeNull();
  }, 30_000);
  test("duplicate explicit pin submit reports a no-op without calling the Promise request", async () => {
    const room = {
      ...fixture(),
      pins: [
        {
          id: "p",
          kind: "link",
          ref: "https://example.com/",
          title: "Example",
        },
      ],
    };
    const rendered = sidebar(room),
      form = await fillPin(rendered);
    rendered.view.update({
      ...rendered.props,
      room: { ...room, pins: [...room.pins] },
    });
    expect(form.input.value).toBe("example.com");
    form.submit();
    await tick();
    flushSync();
    expect(rendered.events).toEqual([]);
    expect(
      rendered.target.querySelector("[data-pins] [role=status]")?.textContent,
    ).toContain("Este link já está nos fixados");
    expect(window.document.querySelector("[data-pin-form]")).toBeNull();
  }, 30_000);

  test("file/app pins open typed targets and disposed room actions stay inert", async () => {
    const file = {
      id: "f",
      name: "report.pdf",
      type: "application/pdf",
      size: 20,
      author: "me@test",
      ts: 1,
    };
    const room = {
      ...fixture(),
      files: [file],
      filesAll: true,
      pins: [
        { id: "file", kind: "file", ref: "f" },
        { id: "app", kind: "app", ref: "123456abcdef/chart", title: "Chart" },
        { id: "missing", kind: "file", ref: "gone", title: "Gone" },
      ],
    };
    const files: (typeof file)[] = [];
    const apps: { connectionId: string; tool: string }[] = [];
    const rendered = sidebar(room, {
      onopenpinfile: (file) => files.push(file),
      onopenpinapp: (app) => apps.push(app),
    });
    rendered.target
      .querySelector<HTMLButtonElement>("[data-pin-id=file] button")!
      .click();
    rendered.target
      .querySelector<HTMLButtonElement>("[data-pin-id=app] button")!
      .click();
    expect(files).toEqual([file]);
    expect(apps).toEqual([{ connectionId: "123456abcdef", tool: "chart" }]);
    expect(
      rendered.target.querySelector("[data-pin-id=missing]")?.textContent,
    ).toContain("Arquivo indisponível");
    expect(rendered.target.querySelector("[data-pin-id=missing] a")).toBeNull();
    // A menu opened while the session was live outlives it: its unpin must stay inert.
    const stale = await pinMenu(rendered, "missing");
    disposePinsSession(rendered.props.pins);
    await settleMenu();
    const staleUnpin = window.document.querySelector<HTMLElement>(
      "[data-pin-menu=missing] [data-pin-unpin]",
    );
    expect(staleUnpin).toBe(stale.item("Desafixar"));
    staleUnpin!.click();
    flushSync();
    window.document.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await settleMenu();
    expect(window.document.querySelector("[data-pin-menu=missing]")).toBeNull();
    rendered.target
      .querySelector<HTMLButtonElement>("[data-pin-id=file] button")!
      .click();
    rendered.target
      .querySelector<HTMLButtonElement>("[data-pin-id=app] button")!
      .click();
    // And a closed session opens no new menu.
    rendered.target
      .querySelector("[data-pin-id=missing] [data-context-menu-trigger]")!
      .dispatchEvent(
        new window.MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
        }),
      );
    await settleMenu();
    expect(window.document.querySelector("[data-pin-menu=missing]")).toBeNull();
    expect(files).toHaveLength(1);
    expect(apps).toHaveLength(1);
    expect(rendered.events).toEqual([]);
  }, 30_000);

  test("pinned rows show their kind and what a click does, with no hover unpin button", () => {
    const file = {
      id: "f",
      name: "roadmap.pdf",
      type: "application/pdf",
      size: 2_100_000,
      author: "me@test",
      ts: 1,
    };
    const room = {
      ...fixture(),
      files: [file],
      filesAll: true,
      pins: [
        { id: "site", kind: "link", ref: "https://chat.decocms.com/" },
        {
          id: "repo",
          kind: "link",
          ref: "https://github.com/decocms/chat",
          title: "Repo",
        },
        {
          id: "app",
          kind: "app",
          ref: "123456abcdef/router",
          title: "Roteador A/B",
        },
        { id: "doc", kind: "file", ref: "f" },
      ],
    };
    const open = writable<{ connection: string; tool: string } | null>(null);
    const apps: { connectionId: string; tool: string }[] = [];
    const rendered = sidebar(room, {
      activePinApp: open,
      onopenpinapp: (app) => apps.push(app),
    });
    const row = (id: string) =>
      rendered.target.querySelector<HTMLLIElement>(`[data-pin-id=${id}]`)!;

    // Pins are inbox rows (Gimenes #8691): the icon in the thread avatar's column and size, the text after the
    // same gap, and no side inset on the pinned block, so both lists share one left edge.
    const cls = (el: Element | null | undefined) =>
      new Set((el?.getAttribute("class") ?? "").split(/\s+/));
    const pinIcon = row("repo").querySelector("[data-pin-icon]")!;
    const pinRow = pinIcon.parentElement!;
    for (const c of ["size-8", "max-md:size-10"])
      expect(cls(pinIcon).has(c)).toBe(true);
    for (const c of ["px-3", "py-2.5", "gap-2.5", "max-md:py-3"])
      expect(cls(pinRow).has(c)).toBe(true);
    const box = rendered.target.querySelector("[data-inbox-pinned]")!;
    expect([...cls(box)].some((c) => /^(mx|px|pl|ml)-/.test(c))).toBe(false);
    // The add row is the pinned block's first thing: no pin renders above it.
    const section = box.querySelector("[data-pins]")!;
    expect(section.firstElementChild?.hasAttribute("data-pin-add")).toBe(true);
    expect(cls(box).has("[--sidebar-sticky-top:0px]")).toBe(true);
    const site = row("site");
    expect(site.dataset.pinKind).toBe("link");
    expect(site.dataset.pinOpens).toBe("tab");
    expect(
      site.querySelector("[data-pin-icon]")?.getAttribute("data-pin-icon"),
    ).toBe("globe");
    const link = site.querySelector("a")!;
    expect(link.getAttribute("href")).toBe("https://chat.decocms.com/");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.textContent).toContain("chat.decocms.com");
    expect(link.textContent).toContain("abre em nova aba");
    // Only local SVG; no favicon or other third-party request.
    expect(site.querySelector("img")).toBeNull();

    const repo = row("repo");
    expect(
      repo.querySelector("[data-pin-icon]")?.getAttribute("data-pin-icon"),
    ).toBe("github");
    expect(repo.textContent).toContain("github.com/decocms/chat");
    expect(repo.dataset.pinOpens).toBe("tab");

    const app = row("app");
    expect(app.dataset.pinKind).toBe("app");
    expect(app.dataset.pinOpens).toBe("inline");
    expect(app.querySelector("a")).toBeNull();
    // The app's tile is the marble its name draws, like a room's: no initials.
    expect(app.querySelector("[data-pin-icon=tile] svg")).not.toBeNull();
    expect(app.querySelector("[data-pin-icon=tile]")?.textContent?.trim()).toBe(
      "",
    );
    const appButton = app.querySelector<HTMLButtonElement>("button")!;
    expect(appButton.textContent).toContain("Roteador A/B");
    expect(appButton.textContent).toContain("App");
    expect(appButton.hasAttribute("aria-current")).toBe(false);
    expect(app.dataset.selected).toBeUndefined();
    appButton.click();
    expect(apps).toEqual([{ connectionId: "123456abcdef", tool: "router" }]);

    const doc = row("doc");
    expect(doc.dataset.pinKind).toBe("file");
    expect(doc.dataset.pinOpens).toBe("inline");
    expect(doc.querySelector("[data-pin-icon=file]")).not.toBeNull();
    expect(doc.textContent).toContain("PDF · 2.1 MB");

    // No row reserves room for a hover button any more: names use the full width.
    expect(
      rendered.target.querySelector(
        "[data-pins] li button[aria-label^=Desafixar]",
      ),
    ).toBeNull();
    for (const id of ["site", "repo", "app", "doc"]) {
      const label = row(id).querySelector<HTMLElement>("[data-pin-text]")!;
      expect(label.className.split(/\s+/)).not.toContain("pr-7");
      expect(row(id).querySelectorAll("button, a")).toHaveLength(1);
    }

    open.set({ connection: "123456abcdef", tool: "router" });
    flushSync();
    expect(app.dataset.selected).toBe("true");
    expect(app.className.split(/\s+/)).toContain("before:bg-sidebar-accent");
    expect(appButton.getAttribute("aria-current")).toBe("true");
    open.set({ connection: "room", tool: "router" });
    flushSync();
    expect(app.dataset.selected).toBeUndefined();
    open.set(null);
    flushSync();
    expect(app.className.split(/\s+/)).not.toContain(
      "before:bg-sidebar-accent",
    );
  }, 30_000);

  test("pin rows open a context menu per kind; Desafixar unpins, Copiar link copies, keyboard opens it", async () => {
    const file = {
      id: "f",
      name: "roadmap.pdf",
      type: "application/pdf",
      size: 2_100,
      author: "me@test",
      ts: 1,
    };
    const room = {
      ...fixture(),
      files: [file],
      filesAll: true,
      pins: [
        { id: "site", kind: "link", ref: "https://chat.decocms.com/docs" },
        { id: "app", kind: "app", ref: "123456abcdef/router", title: "Router" },
        { id: "doc", kind: "file", ref: "f" },
        { id: "gone", kind: "file", ref: "missing", title: "Gone" },
      ],
    };
    const files: (typeof file)[] = [];
    const apps: { connectionId: string; tool: string }[] = [];
    const rendered = sidebar(room, {
      onopenpinfile: (selected) => files.push(selected),
      onopenpinapp: (app) => apps.push(app),
    });
    const copied: string[] = [];
    window.navigator.clipboard.writeText = async (text) => {
      copied.push(text);
    };
    const opened: unknown[][] = [];
    const originalOpen = window.open;
    window.open = ((...args: unknown[]) => {
      opened.push(args);
      return null;
    }) as typeof window.open;
    try {
      let menu = await pinMenu(rendered, "site");
      expect(menu.labels).toEqual([
        "Abrir em nova aba",
        "Copiar link",
        "---",
        "Desafixar",
      ]);
      expect(menu.item("Desafixar").className.split(/\s+/)).toContain(
        "text-destructive",
      );
      menu.item("Copiar link").click();
      await settleMenu();
      expect(copied).toEqual(["https://chat.decocms.com/docs"]);
      expect(window.document.querySelector("[data-pin-menu=site]")).toBeNull();
      const copyNote = () =>
        rendered.target.querySelector<HTMLElement>("[data-pin-copy]");
      expect(copyNote()?.getAttribute("role")).toBe("status");
      expect(copyNote()?.textContent?.trim()).toBe("Link copiado");
      // A blocked clipboard says so instead of failing silently.
      const writeText = window.navigator.clipboard.writeText;
      const execCommand = window.document.execCommand;
      window.navigator.clipboard.writeText = async () => {
        throw new Error("blocked");
      };
      window.document.execCommand = () => false;
      try {
        menu = await pinMenu(rendered, "site");
        menu.item("Copiar link").click();
        await settleMenu();
        expect(copyNote()?.getAttribute("role")).toBe("alert");
        expect(copyNote()?.textContent?.trim()).toBe(
          "Não consegui copiar o link.",
        );
      } finally {
        window.navigator.clipboard.writeText = writeText;
        window.document.execCommand = execCommand;
      }
      // Every row points at its menu shortcut; the broken row is a menu button.
      const hint = rendered.target.querySelector<HTMLElement>(
        "[data-pins] .sr-only[id]",
      )!;
      expect(hint.textContent).toBe("Shift+F10 abre mais ações");
      for (const id of ["site", "app", "doc", "gone"])
        expect(
          rendered.target
            .querySelector(`[data-pin-id=${id}] [data-context-menu-trigger]`)!
            .getAttribute("aria-describedby"),
        ).toBe(hint.id);
      const goneRow = rendered.target.querySelector(
        "[data-pin-id=gone] [data-context-menu-trigger]",
      )!;
      expect(goneRow.getAttribute("role")).toBe("button");
      expect(goneRow.getAttribute("aria-haspopup")).toBe("menu");
      expect(
        rendered.target
          .querySelector("[data-pin-id=site] a")!
          .hasAttribute("title"),
      ).toBe(false);

      menu = await pinMenu(rendered, "site");
      menu.item("Abrir em nova aba").click();
      await settleMenu();
      expect(opened).toEqual([
        ["https://chat.decocms.com/docs", "_blank", "noopener,noreferrer"],
      ]);

      // No standalone URL exists for an app or a download URL for a file in the room data: those items are omitted.
      menu = await pinMenu(rendered, "app");
      expect(menu.labels).toEqual(["Abrir", "---", "Desafixar"]);
      menu.item("Abrir").click();
      await settleMenu();
      expect(apps).toEqual([{ connectionId: "123456abcdef", tool: "router" }]);

      menu = await pinMenu(rendered, "doc");
      expect(menu.labels).toEqual(["Abrir", "---", "Desafixar"]);
      menu.item("Abrir").click();
      await settleMenu();
      expect(files).toEqual([file]);

      menu = await pinMenu(rendered, "gone", "enter");
      expect(menu.labels).toEqual(["Desafixar"]);
      // The broken row is focusable, so the keyboard can reach its menu.
      expect(menu.trigger.tabIndex).toBe(0);
      window.document.dispatchEvent(
        new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
      await settleMenu();
      expect(window.document.querySelector("[data-pin-menu=gone]")).toBeNull();

      // A ~500ms touch long press opens the menu; the tap that ends it does not also open the pin.
      const docRow = rendered.target.querySelector<HTMLElement>(
        "[data-pin-id=doc] [data-context-menu-trigger]",
      )!;
      docRow.dispatchEvent(
        new window.PointerEvent("pointerdown", {
          bubbles: true,
          pointerType: "touch",
          clientX: 30,
          clientY: 30,
        }),
      );
      await new Promise((resolve) => setTimeout(resolve, 600));
      await settleMenu();
      expect(
        window.document.querySelector("[data-pin-menu=doc]"),
      ).not.toBeNull();
      docRow.dispatchEvent(
        new window.PointerEvent("pointerup", {
          bubbles: true,
          pointerType: "touch",
        }),
      );
      docRow.dispatchEvent(
        new window.MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          detail: 1,
        }),
      );
      expect(files).toEqual([file]);
      window.document.dispatchEvent(
        new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
      await settleMenu();
      // Moving the finger (a scroll) cancels the long press.
      docRow.dispatchEvent(
        new window.PointerEvent("pointerdown", {
          bubbles: true,
          pointerType: "touch",
          clientX: 30,
          clientY: 30,
        }),
      );
      docRow.dispatchEvent(
        new window.PointerEvent("pointermove", {
          bubbles: true,
          pointerType: "touch",
          clientX: 30,
          clientY: 60,
        }),
      );
      await new Promise((resolve) => setTimeout(resolve, 600));
      await settleMenu();
      expect(
        window.document.querySelector("[data-pin-menu=doc][data-state=open]"),
      ).toBeNull();

      // Shift+F10 on the focused row opens the same menu with its first item focused.
      menu = await pinMenu(rendered, "doc", "keyboard");
      expect(menu.labels).toEqual(["Abrir", "---", "Desafixar"]);
      expect(window.document.activeElement).toBe(menu.item("Abrir"));
      menu.item("Desafixar").click();
      await settleMenu();
      expect(rendered.events.filter((event) => event.t === "pin.del")).toEqual([
        { t: "pin.del", id: "doc" },
      ]);
      await rendered.settle(0, { ok: true });
      // The row goes once the room drops the pin; focus moves to the row that took its place, not to <body>.
      (window.document.activeElement as HTMLElement | null)?.blur();
      rendered.view.update({
        ...rendered.props,
        room: {
          ...room,
          pins: room.pins.filter((pin) => pin.id !== "doc"),
        },
      });
      await settleMenu();
      expect(rendered.target.querySelector("[data-pin-id=doc]")).toBeNull();
      expect(window.document.activeElement).toBe(
        rendered.target.querySelector(
          "[data-pin-id=gone] [data-context-menu-trigger]",
        ),
      );

      // The ContextMenu key works too.
      const site = rendered.target.querySelector<HTMLElement>(
        "[data-pin-id=site] a",
      )!;
      site.focus();
      site.dispatchEvent(
        new window.KeyboardEvent("keydown", {
          key: "ContextMenu",
          bubbles: true,
          cancelable: true,
        }),
      );
      await settleMenu();
      expect(
        window.document.querySelector("[data-pin-menu=site]"),
      ).not.toBeNull();
      window.document.dispatchEvent(
        new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
      await settleMenu();
      // A plain click still follows the link (not prevented) and opens no menu.
      const plain = new window.MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        detail: 1,
      });
      let followed = false;
      site.addEventListener(
        "click",
        (event) => {
          // The row's own handlers ran first; happy-dom must not navigate.
          followed = !event.defaultPrevented;
          event.preventDefault();
        },
        { once: true },
      );
      site.dispatchEvent(plain);
      expect(followed).toBe(true);
      expect(window.document.querySelector("[data-pin-menu=site]")).toBeNull();
      // A plain click on an app row opens it.
      rendered.target
        .querySelector<HTMLButtonElement>("[data-pin-id=app] button")!
        .click();
      expect(apps).toHaveLength(2);
      expect(window.document.querySelector("[data-pin-menu=app]")).toBeNull();
    } finally {
      window.open = originalOpen;
    }
    disposePinsSession(rendered.props.pins);
  }, 30_000);

  test("partial pinned-file metadata loads once and opens the current file after canonical resolution", () => {
    const newest = {
      id: "new",
      name: "new.txt",
      type: "text/plain",
      size: 5,
      author: "me@test",
      ts: 2,
    };
    const old = {
      ...newest,
      id: "old",
      name: "older-report.pdf",
      type: "application/pdf",
      ts: 1,
    };
    const room = {
      ...fixture(),
      files: [newest],
      filesAll: false,
      pins: [{ id: "p", kind: "file", ref: "old", title: "Older report" }],
    };
    const opened: (typeof old)[] = [];
    const rendered = sidebar(room, {
      onopenpinfile: (file) => opened.push(file),
    });
    expect(
      rendered.target.querySelector("[data-pin-id=p]")?.textContent,
    ).not.toContain("Arquivo indisponível");
    expect(rendered.target.querySelector("[data-pins]")).not.toBeNull();
    requestPinnedFiles(rendered.props.pins, room, rendered.props.send);
    flushSync();
    rendered.target
      .querySelector<HTMLButtonElement>("[data-pin-id=p] button")!
      .click();
    flushSync();
    requestPinnedFiles(rendered.props.pins, { ...room }, rendered.props.send);
    expect(rendered.events).toEqual([{ t: "files.get" }]);
    expect(opened).toEqual([]);
    const full = { ...room, files: [newest, old], filesAll: true };
    syncPinsSession(rendered.props.pins, full);
    rendered.view.update({ ...rendered.props, room: full });
    flushSync();
    expect(opened).toEqual([old]);
    rendered.view.update({ ...rendered.props, room: { ...full } });
    flushSync();
    expect(opened).toHaveLength(1);
    // Fresh socket snapshots return to a partial index. An explicit click must recover it.
    syncPinsSession(rendered.props.pins, room);
    rendered.view.update({ ...rendered.props, room });
    flushSync();
    rendered.target
      .querySelector<HTMLButtonElement>("[data-pin-id=p] button")!
      .click();
    flushSync();
    expect(rendered.events).toEqual([{ t: "files.get" }, { t: "files.get" }]);
    expect(opened).toHaveLength(1);
    const latest = { ...old, name: "latest-report.pdf" };
    const reloaded = { ...room, files: [newest, latest], filesAll: true };
    syncPinsSession(rendered.props.pins, reloaded);
    rendered.view.update({ ...rendered.props, room: reloaded });
    flushSync();
    expect(opened).toEqual([old, latest]);
    disposePinsSession(rendered.props.pins);
  }, 30_000);
  test("metadata received after room disposal does not open a formerly requested pin", () => {
    const file = {
      id: "old",
      name: "old.pdf",
      type: "application/pdf",
      size: 20,
      author: "me@test",
      ts: 1,
    };
    const room = {
      ...fixture(),
      files: [],
      filesAll: false,
      pins: [{ id: "p", kind: "file", ref: "old" }],
    };
    const opened: (typeof file)[] = [];
    const rendered = sidebar(room, {
      onopenpinfile: (file) => opened.push(file),
    });
    rendered.target
      .querySelector<HTMLButtonElement>("[data-pin-id=p] button")!
      .click();
    flushSync();
    expect(rendered.events).toEqual([{ t: "files.get" }]);
    disposePinsSession(rendered.props.pins);
    rendered.view.update({
      ...rendered.props,
      room: { ...room, files: [file], filesAll: true },
    });
    flushSync();
    expect(opened).toEqual([]);
  }, 30_000);
  /** Open a thread row's menu: a right-click on the row, or Shift+F10 on its focused button. */
  async function threadMenu(
    rendered: ReturnType<typeof sidebar>,
    id: string,
    via: "pointer" | "keyboard" = "pointer",
  ) {
    const row = rendered.target.querySelector<HTMLElement>(
      `[data-inbox-row="${id}"]`,
    )!;
    expect(row).not.toBeNull();
    if (via === "keyboard") {
      row.focus();
      row.dispatchEvent(
        new window.KeyboardEvent("keydown", {
          key: "F10",
          shiftKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
    } else
      row.dispatchEvent(
        new window.MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          clientX: 20,
          clientY: 20,
        }),
      );
    for (let frame = 0; frame < 10; frame++) {
      await settleMenu();
      if (window.document.querySelector(`[data-thread-menu="${id}"]`)) break;
    }
    const menu = window.document.querySelector<HTMLElement>(
      `[data-thread-menu="${id}"]`,
    )!;
    expect(menu).not.toBeNull();
    expect(menu.getAttribute("role")).toBe("menu");
    const items = [...menu.querySelectorAll<HTMLElement>("[role=menuitem]")];
    // An item's name, without its keys (DropdownMenuShortcut).
    const name = (item: HTMLElement) =>
      item
        .textContent!.replace(
          item.querySelector("[data-slot=dropdown-menu-shortcut]")
            ?.textContent ?? "",
          "",
        )
        .trim();
    return {
      row,
      labels: items.map(name),
      keys: items.map(
        (item) =>
          item.querySelector("[data-slot=dropdown-menu-shortcut]")
            ?.textContent ?? "",
      ),
      item: (label: string) => items.find((item) => name(item) === label)!,
    };
  }
  test("an inbox thread row's menu copies the thread's link and marks it done (via the status command), or reopens it", async () => {
    const room = { ...fixture(), at: 1 };
    room.epics.push({ id: "x", title: "Other", tasks: [] });
    const notices: string[] = [];
    const rendered = sidebar(room, {
      vb: {
        ...vb,
        epicBusy: () => null,
        waitsIn: () => [],
        needsYouIn: () => 0,
        notice: (text) => notices.push(text),
      },
    });
    const copied: string[] = [];
    window.navigator.clipboard.writeText = async (text) => {
      copied.push(text);
    };
    const execCommand = window.document.execCommand;
    window.document.execCommand = () => false;
    try {
      let menu = await threadMenu(rendered, "e");
      expect(menu.labels).toEqual([
        "Copiar link da thread",
        "Dispensar notificações",
        "Marcar como feita",
        "Webhooks",
      ]);
      // The status item shows ⌘⇧E (Ctrl+Shift+E off a Mac), the keys that do the same in the open thread.
      expect(menu.keys).toEqual(["", "", "Ctrl+Shift+E", ""]);
      // The menu's key, then the digit of a first row (Control+1, and Meta+1 on a Mac).
      expect(menu.row.getAttribute("aria-keyshortcuts")).toMatch(
        /^Shift\+F10( Meta\+1)? Control\+1$/,
      );
      menu.item("Copiar link da thread").click();
      await settleMenu();
      expect(copied).toEqual([`${window.location.origin}/b/r?t=e`]);
      expect(notices).toEqual(["Copiado"]);
      expect(window.document.querySelector("[data-thread-menu]")).toBeNull();
      // The menu did not open the thread.
      expect(rendered.opened).toEqual([]);
      // Shift+F10 on the focused row opens the same menu.
      menu = await threadMenu(rendered, "e", "keyboard");
      menu.item("Marcar como feita").click();
      await settleMenu();
      // Opened from the keyboard, the focus goes back to the row.
      expect(window.document.activeElement).toBe(menu.row);
      expect(rendered.events).toEqual([
        { t: "epic.status", id: "e", status: "done", via: "menu" },
      ]);
      // Drawn done at once (optimistic), before the room's copy: the Done chip is there.
      expect(
        rendered.target.querySelector("[data-inbox-chip=done]"),
      ).not.toBeNull();
      await rendered.settle(0, { ok: true });
      await settleMenu();
      expect(notices).toEqual(["Copiado", "Thread marcada como feita"]);
      const done = {
        ...room,
        epics: [
          // Done by its stored status alone (no `done` flag): the menu still reopens it.
          { ...room.epics[0], status: "done" as const },
          room.epics[1],
        ],
      };
      rendered.view.update({ ...rendered.props, room: done });
      await settleMenu();
      // A done thread's menu reopens it.
      menu = await threadMenu(rendered, "e");
      expect(menu.labels).toEqual([
        "Copiar link da thread",
        "Reabrir thread",
        "Webhooks",
      ]);
      menu.item("Reabrir thread").click();
      await settleMenu();
      expect(rendered.events.at(-1)).toEqual({
        t: "epic.status",
        id: "e",
        status: "doing",
        via: "menu",
      });
      // A refusal says so at the foot of the screen.
      await rendered.settle(1, { ok: false, error: "unknown epic" });
      await settleMenu();
      expect(notices.at(-1)).toBe(
        "Não deu pra reabrir a thread. Tente de novo.",
      );
      // A blocked clipboard says so too.
      window.navigator.clipboard.writeText = async () => {
        throw new Error("blocked");
      };
      menu = await threadMenu(rendered, "x");
      menu.item("Copiar link da thread").click();
      await settleMenu();
      expect(notices.at(-1)).toBe("Não consegui copiar o link.");
      // A 500 ms touch long press opens the menu too, and the finger's lift is not a tap on the row.
      const row = rendered.target.querySelector<HTMLElement>(
        '[data-inbox-row="x"]',
      )!;
      row.dispatchEvent(
        new window.PointerEvent("pointerdown", {
          bubbles: true,
          pointerType: "touch",
          clientX: 20,
          clientY: 20,
        }),
      );
      await new Promise((resolve) => setTimeout(resolve, 550));
      await settleMenu();
      expect(
        window.document.querySelector('[data-thread-menu="x"]'),
      ).not.toBeNull();
      row.dispatchEvent(
        new window.MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          detail: 1,
        }),
      );
      expect(rendered.opened).toEqual([]);
    } finally {
      window.document.execCommand = execCommand;
    }
    rendered.destroy();
  }, 30_000);
  test("Matar thread (shared/threadKill.ts): only for who can kill it; the row goes at once and Desfazer sends restore", async () => {
    const room = { ...fixture(), at: 1 };
    room.epics.push(
      { id: "k", title: "Errada", tasks: [], owner: "me@test" },
      { id: "o", title: "Dela", tasks: [], owner: "you@test" },
      {
        id: "c",
        title: "Feita por mim",
        tasks: [],
        owner: "you@test",
        can_kill: ["me@test", "you@test"],
      },
    );
    const notices: { text: string; action?: NoticeAction }[] = [];
    const rendered = sidebar(room, {
      vb: {
        ...vb,
        epicBusy: () => null,
        waitsIn: () => [],
        needsYouIn: () => 0,
        notice: (text, action) => notices.push({ text, action }),
      },
    });
    // Another person's thread: no item. One that I made (can_kill): the item.
    expect((await threadMenu(rendered, "o")).labels).not.toContain(
      "Matar thread",
    );
    window.document.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await settleMenu();
    expect((await threadMenu(rendered, "c")).labels.at(-1)).toBe(
      "Matar thread",
    );
    window.document.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await settleMenu();
    const menu = await threadMenu(rendered, "k");
    expect(menu.labels.at(-1)).toBe("Matar thread");
    menu.item("Matar thread").click();
    await settleMenu();
    expect(rendered.events).toEqual([{ t: "epic.kill", id: "k", via: "menu" }]);
    // Gone at once (optimistic: leaving, 200 ms), with no confirmation, and the notice offers Desfazer.
    expect(
      rendered.target.querySelector(
        '[data-inbox-wrap="k"]:not([data-leaving])',
      ),
    ).toBeNull();
    expect(notices.map((n) => [n.text, n.action?.label])).toEqual([
      ["Thread morta", "Desfazer"],
    ]);
    await rendered.settle(0, { ok: true });
    notices[0]!.action!.run();
    await settleMenu();
    expect(rendered.events.at(-1)).toEqual({ t: "epic.restore", id: "k" });
    await rendered.settle(1, { ok: true });
    await settleMenu();
    expect(notices.at(-1)?.text).toBe("Thread de volta");
    // The thread was not open: nothing navigated.
    expect(rendered.opened).toEqual([]);
    rendered.destroy();
  }, 30_000);
  test("the room's name on top has no menu (Gimenes 10178): a right-click, a long press or Shift+F10 open nothing", async () => {
    const rendered = sidebar(fixture(), {
      vb: {
        ...vb,
        epicBusy: () => null,
        waitsIn: () => [],
        needsYouIn: () => 0,
      },
    });
    const header =
      rendered.target.querySelector<HTMLElement>("[data-room-home]")!;
    expect(header.hasAttribute("aria-keyshortcuts")).toBe(false);
    header.dispatchEvent(
      new window.MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
        clientX: 20,
        clientY: 20,
      }),
    );
    header.focus();
    header.dispatchEvent(
      new window.KeyboardEvent("keydown", {
        key: "F10",
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    header.dispatchEvent(
      new window.PointerEvent("pointerdown", {
        bubbles: true,
        pointerType: "touch",
        clientX: 20,
        clientY: 20,
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 550));
    await settleMenu();
    expect(window.document.querySelector("[data-thread-menu]")).toBeNull();
    // Its buttons are right after it.
    expect(header.nextElementSibling?.hasAttribute("data-room-actions")).toBe(
      true,
    );
    rendered.destroy();
  }, 30_000);
});

describe("People interactions", () => {
  type PeopleProps = ComponentProps<typeof People>;
  const personRoom = (): Room => ({
    ...fixture(),
    me: "owner@test.com",
    book: { title: "People room", owner: "owner@test.com" },
    members: ["owner@test.com", "member@test.com", "pending@test.com"],
    online: ["member@test.com"],
    pending: ["pending@test.com"],
    requests: [
      { email: "ask@test.com", name: "<script>untrusted()</script>", ts: 1 },
    ],
  });
  function pendingPeopleRequest() {
    let resolve!: () => void;
    let reject!: (error: Error) => void;
    const promise = new Promise<void>((yes, no) => {
      resolve = yes;
      reject = no;
    });
    return { promise, resolve, reject };
  }
  function people(room: Room, extra: Partial<PeopleProps> = {}) {
    const target = document.createElement("div");
    document.body.append(target);
    const props: PeopleProps = {
      room,
      vb,
      friends: ["friend@test.com"],
      ...extra,
    };
    const values = writable<Record<string, unknown>>(props);
    // As in mountView, the prop bag is checked before this dynamic forwarding boundary.
    const component = People as unknown as Component<Record<string, unknown>>;
    const instance = flushSync(() =>
      mount(PeopleView, { target, props: { component, values } }),
    );
    let active = true;
    const destroy = () => {
      if (!active) return;
      active = false;
      flushSync(() => {
        void unmount(instance);
      });
      target.remove();
    };
    peopleCleanups.push(destroy);
    return {
      target,
      update(next: Room) {
        flushSync(() => values.set({ ...props, room: next }));
      },
      destroy,
    };
  }
  async function settlePeopleDialogClose() {
    // Bits keeps closed content through an exit animation frame; tick only drains Svelte work.
    for (
      let frame = 0;
      frame < 10 && document.querySelector('[role="alertdialog"]');
      frame++
    ) {
      await new Promise<void>((resolve) =>
        window.requestAnimationFrame(() => resolve()),
      );
      flushSync();
      await tick();
    }
    expect(document.querySelector('[role="alertdialog"]') === null).toBe(true);
  }
  function inviteDialog() {
    return document.querySelector<HTMLElement>("[data-invite-dialog]");
  }
  function inviteInput() {
    return document.querySelector<HTMLInputElement>("[data-invite-input]")!;
  }
  function typeInvite(text: string) {
    const input = inviteInput();
    input.value = text;
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
    flushSync();
    return input;
  }
  function keyInvite(key: string) {
    const event = new window.KeyboardEvent("keydown", {
      key,
      bubbles: true,
      cancelable: true,
    });
    inviteInput().dispatchEvent(event);
    flushSync();
    return event;
  }
  function chips() {
    return [
      ...document.querySelectorAll<HTMLElement>("[data-invite-chip]"),
    ].map((chip) => chip.dataset.inviteChip);
  }
  function sendButton() {
    return document.querySelector<HTMLButtonElement>("[data-invite-send]")!;
  }
  /** Open the modal, type each email (Enter makes a chip) and press Enviar. */
  async function submitPeopleInvite(target: HTMLElement, ...emails: string[]) {
    openInvite(target);
    await tick();
    for (const email of emails) {
      typeInvite(email);
      keyInvite("Enter");
    }
    sendButton().click();
    flushSync();
  }
  test("a joined person's name opens your DM with them; an invite waiting has no link", async () => {
    const opened: string[] = [];
    const rendered = people(personRoom(), {
      onopen: async (email: string) => {
        opened.push(email);
        return "dm";
      },
    });
    const link = rendered.target.querySelector<HTMLButtonElement>(
      '[data-open-dm="member@test.com"]',
    );
    expect(link).not.toBeNull();
    expect(
      rendered.target.querySelector('[data-open-dm="pending@test.com"]'),
    ).toBeNull();
    link!.click();
    link!.click(); // a double click opens it once
    await Promise.resolve();
    expect(opened).toEqual(["member@test.com"]);
  });
  test("owner and member see the authorized removal controls and plain-text access requests", () => {
    const room = personRoom();
    const rendered = people(room);
    expect(
      rendered.target.querySelector('[data-remove="owner@test.com"]') === null,
    ).toBe(true);
    expect(
      rendered.target.querySelector('[data-remove="member@test.com"]') !== null,
    ).toBe(true);
    expect(
      rendered.target.querySelector('[data-remove="pending@test.com"]') !==
        null,
    ).toBe(true);
    expect(rendered.target.querySelector("script") === null).toBe(true);
    expect(rendered.target.textContent).toContain(
      "<script>untrusted()</script>",
    );
    rendered.update({ ...room, me: "member@test.com" });
    expect(
      rendered.target.querySelector('[data-remove="owner@test.com"]') === null,
    ).toBe(true);
    expect(
      rendered.target.querySelector('[data-remove="member@test.com"]') === null,
    ).toBe(true);
    expect(
      rendered.target.querySelector('[data-remove="pending@test.com"]') !==
        null,
    ).toBe(true);
    expect(
      rendered.target.querySelector(
        '[data-ask="ask@test.com"][data-ok="1"]',
      ) !== null,
    ).toBe(true);
  });
  for (const action of ["remove", "deny"] as const) {
    test(`People ${action} confirms, restores cancel focus, and ignores late failure after canonical disappearance`, async () => {
      const room = personRoom();
      const reply = pendingPeopleRequest();
      const calls: { action: string; email: string }[] = [];
      const rendered = people(room, {
        request: (kind: PeopleAction, email: string) => {
          calls.push({ action: kind, email });
          return reply.promise;
        },
      });
      const email = action === "remove" ? "member@test.com" : "ask@test.com";
      const selector =
        action === "remove"
          ? `[data-remove="${email}"]`
          : `[data-ask="${email}"][data-ok=""]`;
      const trigger =
        rendered.target.querySelector<HTMLButtonElement>(selector)!;
      trigger.focus();
      trigger.click();
      flushSync();
      await tick();
      const cancel = document.querySelector<HTMLButtonElement>(
        "[data-alert-dialog-cancel]",
      )!;
      expect(document.activeElement === cancel).toBe(true);
      expect(calls).toEqual([]);
      cancel.click();
      flushSync();
      await tick();
      await settlePeopleDialogClose();
      expect(document.activeElement === trigger).toBe(true);
      expect(calls).toEqual([]);
      trigger.click();
      flushSync();
      await tick();
      document
        .querySelector<HTMLButtonElement>("[data-alert-dialog-action]")!
        .click();
      flushSync();
      await tick();
      expect(calls).toEqual([{ action, email }]);
      expect(trigger.disabled).toBe(true);
      expect(rendered.target.querySelector(selector) !== null).toBe(true);
      rendered.update(
        action === "remove"
          ? {
              ...room,
              members: room.members.filter((member) => member !== email),
            }
          : { ...room, requests: [] },
      );
      await tick();
      await settlePeopleDialogClose();
      expect(rendered.target.querySelector(selector) === null).toBe(true);
      expect(
        document.activeElement ===
          rendered.target.querySelector("[data-people-panel]"),
      ).toBe(true);
      reply.reject(new Error("obsolete request rejected"));
      await tick();
      flushSync();
      expect(rendered.target.textContent).not.toContain(
        "obsolete request rejected",
      );
      expect(rendered.target.querySelector('[role="alert"]') === null).toBe(
        true,
      );
    }, 30_000);
  }
  async function settle() {
    flushSync();
    await tick();
    flushSync();
  }
  test("Convidar pessoas opens a modal; each chip is one request; success closes it with a notice", async () => {
    const room = personRoom();
    const replies = [pendingPeopleRequest(), pendingPeopleRequest()];
    const calls: string[] = [];
    const notices: string[] = [];
    const rendered = people(room, {
      vb: { ...vb, notice: (text: string) => notices.push(text) },
      request: (action: PeopleAction, email: string) => {
        calls.push(`${action}:${email}`);
        return replies[calls.length - 1]!.promise;
      },
    });
    expect(rendered.target.querySelector("form")).toBeNull();
    openInvite(rendered.target);
    await settle();
    expect(inviteDialog() !== null).toBe(true);
    expect(inviteDialog()!.textContent).toContain("Convidar para #People room");
    expect(document.activeElement).toBe(inviteInput());
    expect(sendButton().disabled).toBe(true);
    typeInvite("NEW@TEST.COM");
    keyInvite("Enter");
    typeInvite("two@test.com");
    keyInvite("Enter");
    expect(chips()).toEqual(["new@test.com", "two@test.com"]);
    expect(sendButton().textContent).toContain("Enviar 2 convites");
    sendButton().click();
    await settle();
    expect(calls).toEqual(["invite:new@test.com", "invite:two@test.com"]);
    expect(sendButton().disabled).toBe(true);
    replies[0]!.resolve();
    replies[1]!.resolve();
    await settle();
    await settle();
    expect(notices).toEqual(["2 convites enviados"]);
    for (let frame = 0; frame < 10 && inviteDialog(); frame++) {
      await new Promise<void>((resolve) =>
        window.requestAnimationFrame(() => resolve()),
      );
      flushSync();
    }
    expect(inviteDialog()).toBeNull();
  });
  test("a pasted list becomes chips; an invalid email or a member blocks sending", async () => {
    const calls: string[] = [];
    const rendered = people(personRoom(), {
      request: async (action: PeopleAction, email: string) => {
        calls.push(`${action}:${email}`);
      },
    });
    openInvite(rendered.target);
    await settle();
    typeInvite("a@test.com, <b@test.com>; member@test.com not-an-email ");
    expect(chips()).toEqual([
      "a@test.com",
      "b@test.com",
      "member@test.com",
      "not-an-email",
    ]);
    expect(document.querySelectorAll("[data-invite-chip-issue]").length).toBe(
      2,
    );
    expect(document.querySelector("[data-invite-hint]")!.textContent).toContain(
      "2 itens com problema",
    );
    expect(sendButton().disabled).toBe(true);
    document
      .querySelector<HTMLButtonElement>(
        '[data-invite-chip="member@test.com"] button',
      )!
      .click();
    flushSync();
    keyInvite("Backspace"); // the empty field's Backspace removes the last chip
    expect(chips()).toEqual(["a@test.com", "b@test.com"]);
    expect(sendButton().disabled).toBe(false);
    expect(calls).toEqual([]);
  });
  test("a failed email stays as a chip with its error; the others go through", async () => {
    const calls: string[] = [];
    const notices: string[] = [];
    const rendered = people(personRoom(), {
      vb: { ...vb, notice: (text: string) => notices.push(text) },
      request: async (action: PeopleAction, email: string) => {
        calls.push(`${action}:${email}`);
        if (email === "bad@test.com") throw new Error("invitation rejected");
      },
    });
    await submitPeopleInvite(rendered.target, "ok@test.com", "bad@test.com");
    await settle();
    await settle();
    expect(calls).toEqual(["invite:ok@test.com", "invite:bad@test.com"]);
    expect(inviteDialog() !== null).toBe(true);
    expect(chips()).toEqual(["bad@test.com"]);
    const alert = document.querySelector("[data-invite-failures]")!;
    expect(alert.textContent).toContain("Não consegui enviar 1 convite.");
    expect(alert.textContent).toContain("bad@test.com: invitation rejected");
    expect(notices).toEqual(["Convite enviado para ok@test.com"]);
    expect(sendButton().textContent).toContain("Tentar de novo");
  });
  test("suggestions come from the people you share rooms with; members can't be picked", async () => {
    const rendered = people(personRoom(), {
      friends: ["friend@test.com", "member@test.com", "pending@test.com"],
    });
    openInvite(rendered.target);
    await settle();
    typeInvite("test");
    const options = [
      ...document.querySelectorAll<HTMLElement>("[data-invite-option]"),
    ];
    expect(options.map((option) => option.dataset.inviteOption)).toEqual([
      "friend@test.com",
      "member@test.com",
      "pending@test.com",
    ]);
    expect(options[1]!.textContent).toContain("já está na sala");
    expect(options[1]!.getAttribute("aria-disabled")).toBe("true");
    expect(options[2]!.textContent).toContain("já convidado");
    options[1]!.dispatchEvent(
      new window.MouseEvent("mousedown", { bubbles: true, cancelable: true }),
    );
    flushSync();
    expect(chips()).toEqual([]);
    keyInvite("Enter");
    expect(chips()).toEqual(["friend@test.com"]);
    typeInvite("stranger@else.org");
    expect(
      document.querySelector('[data-invite-option="stranger@else.org"]')!
        .textContent,
    ).toContain("Convidar stranger@else.org por email");
  });
  test("Escape closes the suggestions first, then the modal, and focus goes back to the button", async () => {
    const rendered = people(personRoom(), { friends: ["friend@test.com"] });
    const toggle = rendered.target.querySelector<HTMLButtonElement>(
      "[data-invite-toggle]",
    )!;
    toggle.focus();
    openInvite(rendered.target);
    await settle();
    typeInvite("friend");
    expect(document.querySelector("[data-invite-suggestions]") !== null).toBe(
      true,
    );
    keyInvite("Escape");
    await settle();
    expect(document.querySelector("[data-invite-suggestions]")).toBeNull();
    expect(inviteDialog() !== null).toBe(true);
    keyInvite("Escape");
    await settle();
    for (let frame = 0; frame < 10 && inviteDialog(); frame++) {
      await new Promise<void>((resolve) =>
        window.requestAnimationFrame(() => resolve()),
      );
      flushSync();
    }
    expect(inviteDialog()).toBeNull();
    expect(document.activeElement).toBe(toggle);
  });
  test("the modal lists the pending invites with copiar, reenviar and a confirmed cancel", async () => {
    const calls: string[] = [];
    const rendered = people(personRoom(), {
      request: async (action: PeopleAction, email: string) => {
        calls.push(`${action}:${email}`);
      },
    });
    openInvite(rendered.target);
    await settle();
    const row = document.querySelector<HTMLElement>(
      '[data-invite-row="pending@test.com"]',
    )!;
    expect(row.textContent).toContain("aguardando");
    row.querySelector<HTMLButtonElement>("[data-resend]")!.click();
    await settle();
    row.querySelector<HTMLButtonElement>("[data-remove]")!.click();
    flushSync();
    expect(calls).toEqual(["resend:pending@test.com"]);
    document
      .querySelector<HTMLButtonElement>(
        '[data-invite-cancel-confirm="pending@test.com"]',
      )!
      .click();
    await settle();
    expect(calls).toEqual([
      "resend:pending@test.com",
      "remove:pending@test.com",
    ]);
  });
  test("keyed room replacement disposes old invitations", async () => {
    const room = personRoom();
    const reply = pendingPeopleRequest();
    const calls: string[] = [];
    const rendered = people(room, {
      request: (action: PeopleAction, email: string) => {
        calls.push(`${action}:${email}`);
        return reply.promise;
      },
    });
    await submitPeopleInvite(rendered.target, "old@test.com");
    expect(calls).toEqual(["invite:old@test.com"]);
    rendered.update({
      ...room,
      id: "next",
      book: { ...room.book, title: "Next room" },
    });
    reply.resolve();
    await settle();
    expect(calls).toEqual(["invite:old@test.com"]);
    rendered.destroy();
  });
  test("copy on a pending person writes that person's invite message", async () => {
    const copied: string[] = [];
    window.navigator.clipboard.writeText = async (text) => {
      copied.push(text);
    };
    const rendered = people(personRoom());
    rendered.target
      .querySelector<HTMLButtonElement>('[data-copyinv="pending@test.com"]')!
      .click();
    await settle();
    expect(copied).toHaveLength(1);
    expect(copied[0]).toContain("pending@test.com");
    expect(copied[0]).toContain("/b/r");
    expect(
      rendered.target.querySelector('[data-invite-clipboard="copied"]') !==
        null,
    ).toBe(true);
  });
  test("people are listed flat, online first, each with a presence dot", () => {
    const rendered = people(personRoom());
    const rows = [
      ...rendered.target.querySelectorAll<HTMLElement>("[data-person]"),
    ];
    expect(rows.map((row) => row.dataset.person)).toEqual([
      "owner@test.com",
      "member@test.com",
      "pending@test.com",
    ]);
    expect(
      rows.map(
        (row) =>
          row.querySelector("[data-presence]")?.getAttribute("data-presence") ??
          null,
      ),
    ).toEqual(["online", "online", null]);
    expect(rows[2]!.textContent).toContain("aguardando");
    expect(
      rendered.target.querySelector("[data-people-panel]")?.textContent,
    ).toContain("Convidados");
  });
  test("an invite turned down reads recusou, with no resend and no remove", () => {
    const rendered = people({
      ...personRoom(),
      pending: [],
      declined: ["pending@test.com"],
    });
    const row = rendered.target.querySelector<HTMLElement>(
      '[data-person="pending@test.com"]',
    )!;
    expect(row.textContent).toContain("recusou");
    expect(row.querySelector("[data-resend]")).toBeNull();
    expect(row.querySelector("[data-remove]")).toBeNull();
  });
});

describe("composer ownership and interactions", () => {
  const chatBridge: import("../web/app/chatTypes").ChatBridge = {
    t: vb.t,
    name: vb.name,
    avatarVersion: vb.avatarVersion,
    ago: vb.ago,
    hhmm: () => "09:00",
    waiting: () => false,
    locale: "pt-BR",
  };
  const attachment = (id = "aa11"): import("../shared/room").Attachment => ({
    id,
    name: "note.txt",
    type: "text/plain",
    size: 1,
    author: "me@test",
    ts: 1,
  });
  function renderComposer(
    room: Room,
    extra: Partial<import("../web/features/composer/types").ComposerProps> = {},
  ) {
    const drafts = createComposerDrafts();
    peopleCleanups.push(() => drafts.dispose());
    const target = document.createElement("main"),
      slot = document.createElement("div");
    target.append(slot);
    document.body.append(target);
    const props: import("../web/features/composer/types").ComposerProps = {
      room,
      thread: "main",
      vb: chatBridge,
      drafts,
      request: async () => ({ ok: false, error: "offline" }),
      upload: async () => attachment(),
      navigate: () => {},
      ...extra,
    };
    const view = mountView("composer", slot, props);
    active.push(view);
    return {
      target,
      drafts,
      entry: drafts.entry({
        account: room.me,
        roomId: room.id,
        thread: props.thread,
      }),
      update(next: Room, thread = props.thread) {
        view.update({ ...props, room: next, thread });
      },
      destroy() {
        const at = active.indexOf(view);
        if (at >= 0) active.splice(at, 1);
        view.destroy();
      },
    };
  }
  function edit(target: Element, value: string) {
    const input = target.querySelector<HTMLTextAreaElement>("textarea")!;
    input.value = value;
    input.setSelectionRange(value.length, value.length);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
    return input;
  }
  async function dialogClosed() {
    for (
      let frame = 0;
      frame < 10 && document.querySelector('[role="dialog"]');
      frame++
    )
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
    flushSync();
    expect(document.querySelector('[role="dialog"]') === null).toBe(true);
  }
  test("ArrowUp in an empty composer edits your last message in this thread, in place; Esc gives focus back", async () => {
    const mine = (
      id: number,
      thread = "main",
    ): import("../web/app/chatTypes").ChatMessage => ({
      id,
      text: `mine ${id}`,
      thread,
      author: "me@test",
      kind: "user",
      ts: id * 1000,
    });
    const room: Room = {
      ...fixture(),
      messages: [
        mine(1),
        mine(2),
        { ...mine(3), author: "you@test" },
        mine(4, "e"),
      ],
    };
    const chatTarget = document.createElement("div");
    document.body.append(chatTarget);
    active.push(
      mountView("chat", chatTarget, {
        room,
        thread: "main",
        list: room.messages.filter((m) => m.thread === "main"),
        vb: chatBridge,
        actions: {
          request: async (): Promise<CommandOutcome> => ({ ok: true }),
          draftReply: () => {},
          reply: () => {},
          navigate: () => {},
          openFile: () => {},
        },
        onloadolder: () => {},
      }),
    );
    const { target } = renderComposer(room);
    const input = edit(target, "draft");
    input.focus();
    const arrow = () => {
      const event = new KeyboardEvent("keydown", {
        key: "ArrowUp",
        bubbles: true,
        cancelable: true,
      });
      input.dispatchEvent(event);
      flushSync();
      return event;
    };
    // Something typed: ArrowUp moves the caret as usual.
    expect(arrow().defaultPrevented).toBe(false);
    expect(get(editingMessage)).toBeNull();
    edit(target, "");
    input.focus();
    expect(arrow().defaultPrevented).toBe(true);
    expect(get(editingMessage)?.id).toBe(2);
    await tick();
    const box = chatTarget.querySelector<HTMLTextAreaElement>(
      '[data-message-editor="2"] textarea',
    )!;
    expect(box.value).toBe("mine 2");
    expect(document.activeElement).toBe(box);
    box.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
      }),
    );
    flushSync();
    expect(get(editingMessage)).toBeNull();
    expect(chatTarget.querySelector("[data-message-editor]")).toBeNull();
    expect(document.activeElement).toBe(input);
  });
  test("composer Enter empties the box as it sends; Shift/IME never submit", async () => {
    const room = fixture(),
      sent: RoomCommand[] = [];
    let resolve!: (outcome: CommandOutcome) => void;
    const { target, update } = renderComposer(room, {
      request: (command) => {
        sent.push(command);
        return new Promise((done) => (resolve = done));
      },
    });
    const input = edit(target, "keep until canonical");
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        isComposing: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(sent).toHaveLength(0);
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(sent[0]).toMatchObject({
      t: "msg",
      thread: "main",
      text: "keep until canonical",
    });
    // The box empties as the message leaves (Valls #4167), before the room confirms it.
    flushSync();
    expect(input.value).toBe("");
    resolve({ ok: true });
    await tick();
    flushSync();
    update({
      ...room,
      messages: [
        {
          id: 1,
          thread: "main",
          author: room.me,
          kind: null,
          text: "keep until canonical",
          ts: 1,
        },
      ],
    });
    expect(target.querySelector<HTMLTextAreaElement>("textarea")?.value).toBe(
      "",
    );
  }, 30_000);
  test("composer mention keyboard selection and emoji replace the saved selection without submitting", async () => {
    const room = { ...fixture(), names: { "you@test": "José Silva" } };
    const { target } = renderComposer(room);
    const input = edit(target, "@jo");
    expect(target.querySelector('[role="listbox"]')?.textContent).toContain(
      "@jose",
    );
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Tab",
        bubbles: true,
        cancelable: true,
      }),
    );
    await tick();
    flushSync();
    expect(input.value).toBe("@jose ");
    edit(target, "before selected after");
    input.setSelectionRange(7, 15);
    input.dispatchEvent(new Event("select", { bubbles: true }));
    target
      .querySelector<HTMLButtonElement>('button[aria-label="Emoji"]')!
      .click();
    flushSync();
    await tick();
    // A popover next to the 🙂 (Valls), not a centred dialog.
    const picker = document.querySelector<HTMLElement>("[data-emoji-picker]");
    expect(picker?.dataset.emojiPicker).toBe("popover");
    expect(picker?.dataset.slot).toBe("popover-content");
    const fire = picker!.querySelector<HTMLButtonElement>(
      'button[data-emoji="🔥"]',
    )!;
    expect(fire !== null).toBe(true);
    fire.click();
    await tick();
    flushSync();
    await dialogClosed();
    expect(input.value).toBe("before 🔥 after");
  }, 30_000);
  test("@ lists the room's people first; as you type, people of your company not in the room follow with Convidar, and the send brings them in (Bruna)", async () => {
    const room: Room = {
      ...fixture(),
      id: "abcdef123456",
      me: "me@acme.com.br",
      members: ["me@acme.com.br", "bruno@acme.com.br"],
      names: { "bruno@acme.com.br": "Bruno Alves" },
    };
    const commands: RoomCommand[] = [];
    const { target } = renderComposer(room, {
      colleagues: [
        { email: "bruno@acme.com.br", name: "Bruno Alves" },
        { email: "bruna@acme.com.br", name: "Bruna Lima" },
        { email: "carla@acme.com.br", name: "Carla Dias" },
      ],
      request: async (command) => {
        commands.push(command);
        return { ok: true };
      },
    });
    const rows = () =>
      [...target.querySelectorAll('[role="option"]')].map((row) => ({
        text: [...row.querySelectorAll("b, small, [data-mention-invite]")]
          .map((part) => part.textContent)
          .join(" "),
        invite: !!row.querySelector("[data-mention-invite]"),
      }));
    // "@" alone: only the room (its people, then @room); nobody from outside yet.
    let input = edit(target, "@");
    expect(rows().some((row) => row.invite)).toBe(false);
    expect(rows().map((row) => row.text)).toEqual([
      "Bruno Alves @bruno",
      "@room todos na sala",
    ]);
    // Typing: the member first, then the colleague who is not here, with the badge.
    input = edit(target, "@brun");
    expect(rows()).toEqual([
      { text: "Bruno Alves @bruno", invite: false },
      { text: "Bruna Lima @bruna Convidar", invite: true },
    ]);
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        cancelable: true,
      }),
    );
    flushSync();
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      }),
    );
    await tick();
    flushSync();
    expect(input.value).toBe("@bruna ");
    // The picked name is drawn as a mention, like a member's.
    expect(target.querySelector("[data-field-mention]")?.textContent).toBe(
      "@bruna",
    );
    input = edit(target, "@bruna pode olhar?");
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      }),
    );
    for (let i = 0; i < 4; i++) await tick();
    flushSync();
    expect(commands).toHaveLength(1);
    expect(commands[0]).toMatchObject({
      t: "msg",
      text: "@bruna pode olhar?",
      invite: ["bruna@acme.com.br"],
    });
  }, 30_000);
  test("@ never offers people from outside the room in a DM", () => {
    const room: Room = {
      ...fixture(),
      id: "dm0123456789abcdef0123",
      me: "me@acme.com.br",
      members: ["me@acme.com.br", "bruno@acme.com.br"],
    };
    const { target } = renderComposer(room, {
      colleagues: [{ email: "bruna@acme.com.br", name: "Bruna Lima" }],
    });
    edit(target, "@brun");
    expect(target.querySelector("[data-mention-invite]")).toBeNull();
    expect(target.querySelector('[role="listbox"]')?.textContent).not.toContain(
      "Bruna",
    );
  });
  test("the emoji picker is a popover anchored to its 🙂 on a desktop (focus in its search, Esc gives focus back) and a sheet on a phone (Valls)", async () => {
    const happy = (
      window as unknown as {
        happyDOM: {
          setViewport(size: { width: number; height: number }): void;
        };
      }
    ).happyDOM;
    const desk = renderComposer(fixture());
    const button = desk.target.querySelector<HTMLButtonElement>(
      "[data-composer-emoji]",
    )!;
    button.focus();
    button.click();
    flushSync();
    await tick();
    const popover = document.querySelector<HTMLElement>(
      '[data-emoji-picker="popover"]',
    )!;
    expect(popover.dataset.slot).toBe("popover-content");
    // Anchored to the button that opened it: the button controls it, and it opens above the composer.
    expect(button.getAttribute("aria-controls")).toBe(popover.id);
    expect(button.dataset.state).toBe("open");
    expect(popover.dataset.side).toBe("top");
    expect(document.querySelector('[data-emoji-picker="sheet"]')).toBeNull();
    for (let frame = 0; frame < 5; frame++)
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
    expect(document.activeElement?.getAttribute("aria-label")).toBe(
      "Buscar emoji…",
    );
    document.activeElement!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
      }),
    );
    flushSync();
    await dialogClosed();
    expect(document.activeElement).toBe(button);
    desk.target.remove();
    // A phone: the same picker in a sheet from the bottom.
    happy.setViewport({ width: 400, height: 800 });
    try {
      const phone = renderComposer(fixture());
      phone.target
        .querySelector<HTMLButtonElement>("[data-composer-emoji]")!
        .click();
      flushSync();
      await tick();
      const sheet = document.querySelector<HTMLElement>(
        '[data-emoji-picker="sheet"]',
      )!;
      expect(sheet.dataset.slot).toBe("drawer-content");
      expect(sheet.querySelector("[data-emoji-grid]")).not.toBeNull();
      expect(
        document.querySelector('[data-emoji-picker="popover"]'),
      ).toBeNull();
      phone.target.remove();
    } finally {
      happy.setViewport({ width: 1024, height: 768 });
    }
  }, 30_000);
  test("before the full list loads the picker shows the fixed :shortcode: set; then every emoji by category with a jump bar, a search in Portuguese and English (Enter picks the first) and your recent emojis first", async () => {
    resetEmojiCatalog();
    const room = fixture();
    let desk = renderComposer(room);
    const open = async () => {
      desk.target
        .querySelector<HTMLButtonElement>("[data-composer-emoji]")!
        .click();
      flushSync();
      await tick();
      // The last one: a picker that just closed may still be on its way out.
      return [
        ...document.querySelectorAll<HTMLElement>(
          '[data-emoji-picker="popover"]',
        ),
      ].at(-1)!;
    };
    let popover = await open();
    let grid = popover.querySelector<HTMLElement>("[data-emoji-grid]")!;
    // Still loading: the fixed set, flat, with no jump bar.
    expect(grid.hasAttribute("data-emoji-loaded")).toBe(false);
    expect(popover.querySelectorAll("[data-emoji]").length).toBe(
      new Set(Object.values(EMOJI)).size,
    );
    expect(popover.querySelector("[data-emoji-jump]")).toBeNull();
    expect(
      popover.querySelector('[data-emoji="🔥"]')?.getAttribute("aria-label"),
    ).toBe(":fire:");
    await loadEmojiCatalog();
    flushSync();
    expect(grid.hasAttribute("data-emoji-loaded")).toBe(true);
    const categories = () =>
      [...popover.querySelectorAll<HTMLElement>("[data-emoji-category]")].map(
        (section) => section.dataset.emojiCategory,
      );
    expect(categories()).toEqual([
      "smileys",
      "people",
      "nature",
      "food",
      "activities",
      "travel",
      "objects",
      "symbols",
      "flags",
    ]);
    expect(
      [...popover.querySelectorAll("[data-emoji-category] h3")].map((h) =>
        h.textContent?.trim(),
      ),
    ).toEqual([
      "Rostos e emoções",
      "Pessoas",
      "Animais e natureza",
      "Comida e bebida",
      "Atividades",
      "Viagens e lugares",
      "Objetos",
      "Símbolos",
      "Bandeiras",
    ]);
    expect(
      [...popover.querySelectorAll("[data-emoji-jump-to]")].map((b) =>
        b.getAttribute("aria-label"),
      ),
    ).toEqual([
      "Rostos e emoções",
      "Pessoas",
      "Animais e natureza",
      "Comida e bebida",
      "Atividades",
      "Viagens e lugares",
      "Objetos",
      "Símbolos",
      "Bandeiras",
    ]);
    expect(popover.querySelectorAll("[data-emoji]").length).toBeGreaterThan(
      1900,
    );
    // Rows of eight; a row off screen skips layout and paint.
    const row = grid.querySelector<HTMLElement>("[data-emoji-row]")!;
    expect(row.children).toHaveLength(8);
    expect(row.className).toContain("[content-visibility:auto]");
    const cat = popover.querySelector('[data-emoji="🐱"]')!;
    expect(cat.getAttribute("aria-label")).toBe("rosto de gato");
    expect(cat.getAttribute("title")).toContain("rosto de gato :");
    const search = popover.querySelector<HTMLInputElement>("input")!;
    const type = (value: string) => {
      search.value = value;
      search.dispatchEvent(new Event("input", { bubbles: true }));
      flushSync();
      return [...popover.querySelectorAll<HTMLElement>("[data-emoji]")].map(
        (cell) => cell.dataset.emoji,
      );
    };
    expect(type("gato")[0]).toBe("🐈");
    expect(popover.querySelector("[data-emoji-jump]")).toBeNull();
    expect(type("cachorro")[0]).toBe("🐕");
    expect(type("dog").slice(0, 2).sort()).toEqual(["🐕", "🐶"].sort());
    expect(type(":tada:")[0]).toBe("🎉");
    expect(type("zzzz-nada")).toEqual([]);
    expect(popover.textContent).toContain("Nenhum emoji encontrado");
    expect(type("coração")[0]).toBe("❤️");
    search.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      }),
    );
    await tick();
    flushSync();
    await dialogClosed();
    expect(desk.target.querySelector("textarea")!.value).toBe("❤️");
    // A new picker: the full list right away, Recentes first with the emoji you picked.
    desk.destroy();
    desk.target.remove();
    document.body.innerHTML = "";
    desk = renderComposer(room);
    popover = await open();
    grid = popover.querySelector<HTMLElement>("[data-emoji-grid]")!;
    expect(grid.hasAttribute("data-emoji-loaded")).toBe(true);
    expect(categories()[0]).toBe("recent");
    expect(
      popover.querySelector<HTMLElement>(
        '[data-emoji-category="recent"] [data-emoji]',
      )?.dataset.emoji,
    ).toBe("❤️");
    expect(
      popover
        .querySelector('[data-emoji-jump-to="recent"]')
        ?.getAttribute("aria-pressed"),
    ).toBe("true");
    // The arrows move between the emojis: right to the next, down a row.
    const cells = [...popover.querySelectorAll<HTMLElement>("[data-emoji]")];
    search.focus();
    popover.querySelector("input")!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(document.activeElement).toBe(cells[0]);
    cells[0].dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        cancelable: true,
      }),
    );
    // Recentes has one emoji: down goes to the first row of Rostos e emoções.
    expect((document.activeElement as HTMLElement).dataset.emoji).toBe("😀");
    document.activeElement!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        bubbles: true,
        cancelable: true,
      }),
    );
    expect((document.activeElement as HTMLElement).dataset.emoji).toBe("😃");
    // A recent emoji is kept per account.
    expect(
      JSON.parse(
        window.localStorage.getItem(`vb.emoji.recent.${room.me}`) ?? "[]",
      ),
    ).toEqual(["❤️"]);
  }, 30_000);
  test("# suggests rooms then this room's threads, filters as you type, inserts the link, and the sent link is the room's chip", async () => {
    const room: Room = { ...fixture(), id: "abcdef12" };
    const rooms = [
      { id: "abcdef12", title: "Room", icon: 0 },
      { id: "zzzzzz99", title: "Projeto Ágil", icon: 0 },
      { id: "yyyyyy77", title: "Vendas", icon: 0 },
    ];
    const { target, entry } = renderComposer(room, { rooms });
    const key = (input: HTMLTextAreaElement, name: string) => {
      input.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: name,
          bubbles: true,
          cancelable: true,
        }),
      );
      flushSync();
    };
    // "#" alone: every room, then this room's open threads.
    let input = edit(target, "#");
    const listbox = () => target.querySelector('[role="listbox"]');
    expect(listbox()?.getAttribute("aria-label")).toBe("Mencionar sala");
    expect(
      [...target.querySelectorAll("[data-room-pick]")].map((item) =>
        item.getAttribute("data-room-pick"),
      ),
    ).toEqual(["abcdef12", "zzzzzz99", "yyyyyy77", "abcdef12?t=e"]);
    // A thread row is its icon, the room (muted), a chevron and the title, the same size as a room row.
    expect(
      target.querySelector('[data-room-pick="abcdef12?t=e"]')?.textContent,
    ).toBe("RoomEpic");
    // Typing filters (accents folded); Esc closes.
    input = edit(target, "veja #agi");
    expect(listbox()?.textContent).toContain("Projeto Ágil");
    expect(listbox()?.textContent).not.toContain("Vendas");
    key(input, "Escape");
    expect(listbox()).toBeNull();
    // Arrows and Enter pick; the draft gets the room's plain link.
    input = edit(target, "veja #");
    key(input, "ArrowDown");
    key(input, "Enter");
    await tick();
    flushSync();
    expect(get(entry.state).text).toBe(`veja ${location.origin}/b/zzzzzz99 `);
    // A thread of this room links with ?t=.
    input = edit(target, "#epi");
    key(input, "Tab");
    await tick();
    flushSync();
    expect(get(entry.state).text).toBe(`${location.origin}/b/abcdef12?t=e `);
    // Sent, the links are the app link chips that a pasted URL already makes: the room's mark and name, the
    // thread, and "Sala privada" for a room you can't see.
    globalThis.fetch = (async (request: RequestInfo | URL) => {
      const url = String(request instanceof Request ? request.url : request);
      return Response.json(
        url.includes("zzzzzz99")
          ? {
              kind: "room",
              room: "zzzzzz99",
              title: "Projeto Ágil",
              icon: null,
            }
          : { kind: "private" },
      );
    }) as typeof fetch;
    const text = `veja ${location.origin}/b/zzzzzz99 e ${location.origin}/b/abcdef12?t=e e ${location.origin}/b/xxxxxx55`;
    const sent: Room = {
      ...room,
      messages: [{ id: 1, author: "you@test", text, thread: "main", ts: 1000 }],
    };
    const chatTarget = document.createElement("div");
    document.body.append(chatTarget);
    active.push(
      mountView("chat", chatTarget, {
        room: sent,
        thread: "main",
        list: sent.messages,
        vb: chatBridge,
        actions: {
          request: async (): Promise<CommandOutcome> => ({ ok: true }),
          draftReply: () => {},
          reply: () => {},
          navigate: () => {},
          openFile: () => {},
        },
        onloadolder: () => {},
      }),
    );
    for (
      let frame = 0;
      frame < 20 && !chatTarget.querySelector('[data-app-link="private"]');
      frame++
    ) {
      await new Promise((resolve) => setTimeout(resolve, 5));
      flushSync();
    }
    expect(
      chatTarget.querySelector('a[data-app-link="room"]')?.textContent,
    ).toContain("Projeto Ágil");
    expect(
      chatTarget.querySelector('a[data-app-link="thread"]')?.textContent,
    ).toContain("Epic");
    expect(
      chatTarget.querySelector('[data-app-link="private"]')?.textContent,
    ).toContain("Sala privada");
  }, 30_000);
  test("a picked room shows in the field as its chip, one unit: Backspace deletes it whole, copy keeps the link", async () => {
    const room: Room = { ...fixture(), id: "abcdef12" };
    const rooms = [
      { id: "abcdef12", title: "Room", icon: 0 },
      { id: "zzzzzz99", title: "Projeto Ágil", icon: 0 },
    ];
    const { target, entry } = renderComposer(room, { rooms });
    const key = (input: HTMLTextAreaElement, name: string) => {
      const event = new KeyboardEvent("keydown", {
        key: name,
        bubbles: true,
        cancelable: true,
      });
      input.dispatchEvent(event);
      flushSync();
      return event;
    };
    let input = edit(target, "veja #proj");
    key(input, "Enter");
    await tick();
    flushSync();
    const url = `${location.origin}/b/zzzzzz99`;
    // The draft keeps the link; the field shows the chip (the room's mark and name), not the URL.
    expect(get(entry.state).text).toBe(`veja ${url} `);
    expect(input.value).not.toContain("http");
    expect(input.value).toContain("Projeto\u00a0Ágil");
    const chip = target.querySelector<HTMLElement>('[data-field-chip="room"]')!;
    expect(chip.getAttribute("data-field-link")).toBe(url);
    expect(chip.textContent).toContain("Projeto\u00a0Ágil");
    expect(chip.querySelector("[data-room-mark]")).not.toBeNull();
    expect(chip.className).toContain("bg-brand-purple/15");
    expect(chip.className).toContain("text-brand-purple-text");
    // The textarea's own text is transparent: the mirror draws it, chip included.
    expect(input.className).toContain("text-transparent");
    // The caret can't sit inside the chip: a click in it goes to its end.
    const from = "veja ".length,
      to = input.value.length - 1;
    input.setSelectionRange(from + 3, from + 3);
    input.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    flushSync();
    expect(input.selectionStart).toBe(to);
    // Copy keeps the link.
    input.setSelectionRange(0, input.value.length);
    const copied = new Event("copy", {
      bubbles: true,
      cancelable: true,
    }) as ClipboardEvent;
    let clipboard = "";
    Object.defineProperty(copied, "clipboardData", {
      value: { setData: (_: string, text: string) => (clipboard = text) },
    });
    input.dispatchEvent(copied);
    expect(clipboard).toBe(`veja ${url} `);
    // Backspace right after the chip selects all of it, so the browser's delete removes it in one go.
    input.setSelectionRange(to, to);
    const back = key(input, "Backspace");
    expect(back.defaultPrevented).toBe(false);
    expect([input.selectionStart, input.selectionEnd]).toEqual([from, to]);
    input.value = input.value.slice(0, from) + input.value.slice(to);
    input.setSelectionRange(from, from);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
    expect(get(entry.state).text).toBe("veja  ");
    expect(target.querySelector("[data-field-chip]")).toBeNull();
    // A pasted link to one of your rooms (or a thread of this one) becomes its chip too.
    input = edit(target, `${location.origin}/b/abcdef12?t=e`);
    expect(get(entry.state).text).toBe(`${location.origin}/b/abcdef12?t=e`);
    expect(
      target.querySelector('[data-field-chip="thread"]')?.textContent,
    ).toContain("Room\u00a0›\u00a0Epic");
    expect(input.selectionStart).toBe(input.value.length);
  }, 30_000);
  test("a pasted link to anywhere in the app turns into the chat's chip in the field: another room's thread, a message, a room you can't see", async () => {
    const room: Room = { ...fixture(), id: "abcdef12" };
    const rooms = [{ id: "abcdef12", title: "Room", icon: 0 }];
    const asked: string[] = [];
    globalThis.fetch = (async (request: RequestInfo | URL) => {
      const url = String(request instanceof Request ? request.url : request);
      asked.push(url);
      if (url.includes("tttttt22"))
        return Response.json({
          kind: "thread",
          room: "tttttt22",
          thread: "x1",
          title: "Lançamento",
          owner: null,
          ownerName: null,
        });
      if (url.includes("mmmmmm11"))
        return Response.json({
          kind: "message",
          room: "mmmmmm11",
          id: 7,
          thread: "main",
          author: "ana@test",
          name: "Ana",
          avatar: null,
          threadTitle: null,
          roomTitle: "Vendas",
        });
      return Response.json({ kind: "private" });
    }) as typeof fetch;
    const { target, entry } = renderComposer(room, { rooms });
    const thread = `${location.origin}/b/tttttt22?t=x1`,
      message = `https://chat.decocms.com/b/mmmmmm11#m7`,
      locked = `${location.origin}/b/pppppp33`,
      other = "https://example.com/b/qqqqqq44";
    const text = `veja ${thread} e ${message} e ${locked} e ${other}`;
    const input = target.querySelector<HTMLTextAreaElement>("textarea")!;
    input.focus();
    edit(target, text);
    // Until the answers come, the field shows the plain links.
    expect(input.value).toContain(thread);
    for (
      let frame = 0;
      frame < 40 && target.querySelectorAll("[data-field-chip]").length < 3;
      frame++
    ) {
      await new Promise((resolve) => setTimeout(resolve, 5));
      flushSync();
    }
    // The draft keeps every link; the field draws the three app links as the chat's chips, the other link as text.
    expect(get(entry.state).text).toBe(text);
    const chip = (kind: string) =>
      target.querySelector<HTMLElement>(`[data-field-chip="${kind}"]`);
    expect(chip("thread")?.getAttribute("data-field-link")).toBe(thread);
    expect(chip("thread")?.textContent).toContain("Lançamento");
    expect(chip("message")?.getAttribute("data-field-link")).toBe(message);
    expect(chip("message")?.textContent).toContain("Ana\u00a0em\u00a0Vendas");
    expect(chip("private")?.getAttribute("data-field-link")).toBe(locked);
    expect(chip("private")?.textContent).toContain("Sala\u00a0privada");
    expect(chip("private")?.className).toContain("bg-secondary");
    expect(input.value).not.toContain("tttttt22");
    expect(input.value).not.toContain("mmmmmm11");
    expect(input.value).not.toContain("pppppp33");
    expect(input.value).toContain(other);
    expect(asked.some((url) => url.includes("qqqqqq44"))).toBe(false);
    // The swap keeps the caret where it was: after the last link, at the end.
    expect(input.selectionStart).toBe(input.value.length);
    // Editing around the chips keeps each one its own link, even two with the same words.
    const second = `${location.origin}/b/pppppp34`;
    input.value = input.value + " " + second + " ";
    input.setSelectionRange(input.value.length, input.value.length);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
    for (
      let frame = 0;
      frame < 40 &&
      target.querySelectorAll('[data-field-chip="private"]').length < 2;
      frame++
    ) {
      await new Promise((resolve) => setTimeout(resolve, 5));
      flushSync();
    }
    expect(target.querySelectorAll('[data-field-chip="private"]').length).toBe(
      2,
    );
    input.value = "oi " + input.value;
    input.setSelectionRange(3, 3);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
    expect(get(entry.state).text).toBe(`oi ${text} ${second} `);
  }, 30_000);
  test("an @mention in the field is drawn in the chat's mention purple", () => {
    const room = fixture();
    const { target } = renderComposer(room);
    const input = edit(target, "oi @you");
    const mark = target.querySelector<HTMLElement>("[data-field-mention]");
    expect(mark?.textContent).toBe("@you");
    expect(mark?.className).toContain("text-brand-purple-text");
    expect(input.className).toContain("text-transparent");
    // Plain text keeps the field's own color.
    edit(target, "oi");
    expect(target.querySelector("[data-field-mention]")).toBeNull();
    expect(input.className).not.toContain("text-transparent");
  });
  test("more menu keyboard focus and thread drafts stay scoped across remounts", async () => {
    const room = fixture();
    const { target, update } = renderComposer(room);
    edit(target, "main draft");
    const more = target.querySelector<HTMLButtonElement>(
      "[data-composer-more]",
    )!;
    more.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        cancelable: true,
      }),
    );
    flushSync();
    await tick();
    const items = target.querySelectorAll<HTMLButtonElement>(
      '[role="menu"] button',
    );
    // Attach, mention someone, mention a room and poll (no "O que precisa de mim aqui?", Gimenes #4155).
    expect(items.length).toBe(4);
    expect(document.activeElement === items[0]).toBe(true);
    items[0].dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(document.activeElement === items[1]).toBe(true);
    items[1].dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
      }),
    );
    flushSync();
    expect(target.querySelector('[role="menu"]') === null).toBe(true);
    update(room, "e");
    edit(target, "epic draft");
    update(room, "main");
    expect(target.querySelector<HTMLTextAreaElement>("textarea")?.value).toBe(
      "main draft",
    );
    update(room, "e");
    expect(target.querySelector<HTMLTextAreaElement>("textarea")?.value).toBe(
      "epic draft",
    );
  }, 30_000);
  test("attachment upload removal aborts and revokes preview; late completion cannot repopulate tray", async () => {
    const originalCreate = URL.createObjectURL,
      originalRevoke = URL.revokeObjectURL,
      revoked: string[] = [];
    URL.createObjectURL = () => "blob:composer-fixture";
    URL.revokeObjectURL = (url) => revoked.push(url);
    peopleCleanups.push(() => {
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
    });
    let resolve!: (meta: import("../shared/schemas").UploadFileResult) => void,
      signal: AbortSignal | undefined;
    const { target } = renderComposer(fixture(), {
      upload: (_input, owner) => {
        signal = owner;
        return new Promise((done) => (resolve = done));
      },
    });
    const transfer = new window.DataTransfer();
    transfer.items.add(
      new window.File([new Uint8Array([1])], "photo.png", {
        type: "image/png",
      }),
    );
    const input = target.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, "files", {
      configurable: true,
      value: transfer.files,
    });
    input.dispatchEvent(new Event("change", { bubbles: true }));
    flushSync();
    expect(
      target.querySelector('img[src="blob:composer-fixture"]') !== null,
    ).toBe(true);
    target
      .querySelector<HTMLButtonElement>('button[aria-label="Remover anexo"]')!
      .click();
    flushSync();
    expect(signal?.aborted).toBe(true);
    expect(revoked).toContain("blob:composer-fixture");
    resolve({ ...attachment(), name: "photo.png", type: "image/png" });
    await tick();
    flushSync();
    expect(target.querySelector("[data-composer-attachment]") === null).toBe(
      true,
    );
  }, 30_000);
  test("foreign modal paste never starts a hidden upload but composer paste still works", async () => {
    let uploads = 0;
    const { target } = renderComposer(fixture(), {
      upload: async () => {
        uploads++;
        return attachment();
      },
    });
    target.querySelector<HTMLButtonElement>("[data-composer-more]")!.click();
    flushSync();
    await tick();
    Array.from(
      target.querySelectorAll<HTMLButtonElement>('[role="menu"] button'),
    )
      .find((button) => button.textContent?.includes("Criar votação"))!
      .click();
    flushSync();
    await tick();
    const transfer = new window.DataTransfer();
    transfer.items.add(
      new window.File([new Uint8Array([1])], "note.txt", {
        type: "text/plain",
      }),
    );
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", { value: transfer });
    document
      .querySelector<HTMLButtonElement>('[role="dialog"] [data-dialog-close]')!
      .dispatchEvent(event);
    expect(uploads).toBe(0);
    document
      .querySelector<HTMLButtonElement>('[role="dialog"] [data-dialog-close]')!
      .click();
    await tick();
    flushSync();
    await dialogClosed();
    const paste = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(paste, "clipboardData", { value: transfer });
    target.querySelector<HTMLTextAreaElement>("textarea")!.dispatchEvent(paste);
    expect(uploads).toBe(1);
  }, 30_000);
  test("a DM on a computer: a file pasted while the app shell's DM list has the focus attaches (#866)", async () => {
    // Since #866 a DM's list is AppShell's (<aside data-home-dms>), beside the room layout and outside it. A click on
    // a DM row leaves the focus there; Cmd+V must still attach to the open DM's composer.
    let uploads = 0;
    const drafts = createComposerDrafts();
    peopleCleanups.push(() => drafts.dispose());
    const shell = document.createElement("div"),
      dms = document.createElement("aside"),
      row = document.createElement("button"),
      layout = document.createElement("div"),
      slot = document.createElement("div");
    dms.dataset.homeDms = "";
    row.type = "button";
    dms.append(row);
    layout.dataset.roomLayout = "";
    layout.append(slot);
    shell.append(dms, layout);
    document.body.append(shell);
    active.push(
      mountView("composer", slot, {
        room: fixture(),
        thread: "main",
        vb: chatBridge,
        drafts,
        request: async () => ({ ok: false, error: "offline" }),
        upload: async () => {
          uploads++;
          return attachment();
        },
        navigate: () => {},
      }),
    );
    flushSync();
    row.focus();
    const transfer = new window.DataTransfer();
    transfer.items.add(
      new window.File([new Uint8Array([1])], "image.png", {
        type: "image/png",
      }),
    );
    const paste = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(paste, "clipboardData", { value: transfer });
    row.dispatchEvent(paste);
    expect(paste.defaultPrevented).toBe(true);
    await tick();
    expect(uploads).toBe(1);
    shell.remove();
  }, 30_000);
  test("poll creation keeps form until ACK plus same-thread authoritative poll message", async () => {
    const room = fixture(),
      sent: RoomCommand[] = [];
    let resolve!: (outcome: CommandOutcome) => void;
    const { target, update } = renderComposer(room, {
      request: (command) => {
        sent.push(command);
        return new Promise((done) => (resolve = done));
      },
    });
    target.querySelector<HTMLButtonElement>("[data-composer-more]")!.click();
    flushSync();
    await tick();
    Array.from(
      target.querySelectorAll<HTMLButtonElement>('[role="menu"] button'),
    )
      .find((button) => button.textContent?.includes("Criar votação"))!
      .click();
    flushSync();
    await tick();
    const inputs = document.querySelectorAll<HTMLInputElement>(
      '[role="dialog"] input:not([type="checkbox"])',
    );
    for (const [index, value] of [
      [0, "Question"],
      [1, "First"],
      [2, "Second"],
    ] as const) {
      inputs[index].value = value;
      inputs[index].dispatchEvent(new Event("input", { bubbles: true }));
    }
    flushSync();
    Array.from(
      document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
    )
      .find((button) => button.textContent?.trim() === "Criar votação")!
      .click();
    expect(sent[0]).toMatchObject({
      t: "poll.create",
      thread: "main",
      question: "Question",
      options: ["First", "Second"],
    });
    resolve({ ok: true });
    await tick();
    flushSync();
    expect(
      document.querySelector<HTMLInputElement>('[role="dialog"] input')?.value,
    ).toBe("Question");
    update({
      ...room,
      messages: [
        { id: 1, thread: "main", author: room.me, text: "", ts: 1, poll: "p" },
      ],
      polls: {
        p: {
          id: "p",
          author: room.me,
          question: "Question",
          options: ["First", "Second"],
          multi: false,
          closed: false,
          votes: [[], []],
        },
      },
    });
    await tick();
    flushSync();
    await dialogClosed();
    expect(target.textContent).toContain("Votação criada");
  }, 30_000);
  test("poll dialog starts with 2 options, adds on Enter and removes down to 2", async () => {
    const { target } = renderComposer(fixture(), {
      request: async () => ({ ok: true }),
    });
    target.querySelector<HTMLButtonElement>("[data-composer-more]")!.click();
    flushSync();
    await tick();
    Array.from(
      target.querySelectorAll<HTMLButtonElement>('[role="menu"] button'),
    )
      .find((button) => button.textContent?.includes("Criar votação"))!
      .click();
    flushSync();
    await tick();
    const options = () =>
      Array.from(
        document.querySelectorAll<HTMLInputElement>(
          '[role="dialog"] [data-poll-option] input',
        ),
      );
    const removes = () =>
      Array.from(
        document.querySelectorAll<HTMLButtonElement>(
          '[role="dialog"] [data-poll-remove]',
        ),
      );
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
      "Opções",
    );
    expect(options()).toHaveLength(2);
    expect(removes().every((button) => button.disabled)).toBe(true);
    for (const [index, value] of ["First", "Second"].entries()) {
      options()[index].value = value;
      options()[index].dispatchEvent(new Event("input", { bubbles: true }));
    }
    flushSync();
    // Enter in the last option opens a new one and moves the cursor there.
    const enter = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    options()[1].dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(true);
    flushSync();
    await tick();
    expect(options()).toHaveLength(3);
    expect(document.activeElement).toBe(options()[2]);
    expect(removes().every((button) => !button.disabled)).toBe(true);
    options()[2].value = "Third";
    options()[2].dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
    // The ghost button adds one too.
    document
      .querySelector<HTMLButtonElement>('[role="dialog"] [data-poll-add]')!
      .click();
    flushSync();
    await tick();
    expect(options().map((input) => input.value)).toEqual([
      "First",
      "Second",
      "Third",
      "",
    ]);
    removes()[1].click();
    flushSync();
    expect(options().map((input) => input.value)).toEqual([
      "First",
      "Third",
      "",
    ]);
    removes()[2].click();
    flushSync();
    expect(options().map((input) => input.value)).toEqual(["First", "Third"]);
    expect(removes().every((button) => button.disabled)).toBe(true);
    removes()[0].click();
    flushSync();
    expect(options()).toHaveLength(2);
  }, 30_000);
  test("a send that failed on the connection leaves the box empty and free; nothing comes back to the box", async () => {
    const room = fixture(),
      sent: RoomCommand[] = [];
    let resolve!: (outcome: CommandOutcome) => void;
    const { target, update } = renderComposer(room, {
      request: (command) => {
        sent.push(command);
        return new Promise((done) => (resolve = done));
      },
    });
    edit(target, "same text");
    target.querySelector<HTMLButtonElement>("[data-composer-send]")!.click();
    flushSync();
    // Optimistic send: the box is empty at once and has no "pending" lock.
    expect(target.querySelector<HTMLTextAreaElement>("textarea")?.value).toBe(
      "",
    );
    expect(
      target
        .querySelector<HTMLButtonElement>("[data-composer-send]")
        ?.getAttribute("aria-busy"),
    ).toBeNull();
    resolve({ ok: false, error: "disconnected" });
    await tick();
    flushSync();
    // Another message of the same text (no client_id) is not this send: nothing comes back to the box.
    update({
      ...room,
      messages: [
        { id: 1, thread: "main", author: room.me, text: "same text", ts: 1 },
      ],
    });
    expect(target.querySelector<HTMLTextAreaElement>("textarea")?.value).toBe(
      "",
    );
    expect(target.textContent).not.toContain("Conferi a sala");
    expect(sent).toHaveLength(1);
  }, 30_000);

  test("ordinary media dictation refines only the current draft and Enter alone sends", async () => {
    let chunk: (data: Blob) => void = () => {},
      ended = () => {},
      reads = 0;
    let resolve: (text: string) => void = () => {};
    const commands: RoomCommand[] = [];
    const { target } = renderComposer(fixture(), {
      speechFactory: null,
      mediaFactory: async () => ({
        type: "audio/webm",
        start(c, e) {
          chunk = c;
          ended = e;
        },
        stop() {
          ended();
        },
        dispose() {},
      }),
      voice: {
        current: () => true,
        beforeLeave: () => () => {},
        transcribe: () => {
          reads++;
          return new Promise<string>((done) => {
            resolve = done;
          });
        },
      },
      request: async (command) => {
        commands.push(command);
        return { ok: false, error: "disconnected" };
      },
    });
    const mic = () =>
      target.querySelector<HTMLButtonElement>(
        'button[aria-label="Ditar mensagem"]',
      )!;
    edit(target, "base");
    mic().click();
    await tick();
    await tick();
    flushSync();
    expect(mic().getAttribute("aria-pressed")).toBe("true");
    chunk(new Blob([new Uint8Array(3000)]));
    mic().click();
    await tick();
    await tick();
    expect(reads).toBe(1);
    flushSync();
    expect(mic().getAttribute("aria-busy")).toBe("true");
    expect(mic().title).toBe("Toque pra ditar (ou segure espaço na caixa)");
    expect(commands).toHaveLength(0);
    resolve("corrected");
    await tick();
    await tick();
    flushSync();
    const input = target.querySelector<HTMLTextAreaElement>("textarea")!;
    expect(input.value).toBe("base corrected");
    expect(mic().getAttribute("aria-busy")).not.toBe("true");
    expect(commands).toHaveLength(0);
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      }),
    );
    await tick();
    expect(commands).toHaveLength(1);
    expect(commands[0]).toMatchObject({ t: "msg", text: "base corrected" });
  }, 30_000);

  test("Empty capture-only Enter during Whisper disables the composer and sends refined text once through its normal owner", async () => {
    let chunk: (data: Blob) => void = () => {},
      ended = () => {},
      resolve: (text: string) => void = () => {};
    const commands: RoomCommand[] = [];
    const { target } = renderComposer(fixture(), {
      speechFactory: null,
      mediaFactory: async () => ({
        type: "audio/webm",
        start(c, e) {
          chunk = c;
          ended = e;
        },
        stop() {
          ended();
        },
        dispose() {},
      }),
      voice: {
        current: () => true,
        beforeLeave: () => () => {},
        transcribe: () =>
          new Promise<string>((done) => {
            resolve = done;
          }),
      },
      request: async (command) => {
        commands.push(command);
        return { ok: false, error: "disconnected" };
      },
    });
    const input = edit(target, "");
    target
      .querySelector<HTMLButtonElement>('button[aria-label="Ditar mensagem"]')!
      .click();
    await tick();
    await tick();
    flushSync();
    chunk(new Blob([new Uint8Array(3000)]));
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      }),
    );
    await tick();
    await tick();
    flushSync();
    expect(input.disabled).toBe(true);
    expect(target.querySelector("[data-composer-transcribing]")).not.toBeNull();
    target
      .querySelector("form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    expect(commands).toHaveLength(0);
    resolve("refined");
    await tick();
    await tick();
    await tick();
    flushSync();
    expect(commands).toHaveLength(1);
    expect(commands[0]).toMatchObject({ t: "msg", text: "refined" });
  }, 30_000);

  test("mic capability projects interim text and cancels stale recognition across thread changes", async () => {
    const engines: import("../web/features/composer/speech").SpeechRecognizer[] =
      [];
    let starts = 0,
      aborts = 0;
    const factory: import("../web/features/composer/speech").SpeechFactory =
      () => {
        const rec: import("../web/features/composer/speech").SpeechRecognizer =
          {
            lang: "",
            continuous: false,
            interimResults: false,
            onresult: null,
            onerror: null,
            onend: null,
            start() {
              starts++;
            },
            stop() {
              this.onend?.({});
            },
            abort() {
              aborts++;
            },
          };
        engines.push(rec);
        return rec;
      };
    const room = fixture(),
      { target, update } = renderComposer(room, { speechFactory: factory });
    const input = edit(target, "base");
    input.focus();
    target
      .querySelector<HTMLButtonElement>('button[aria-label="Ditar mensagem"]')!
      .dispatchEvent(
        new PointerEvent("pointerdown", {
          pointerId: 1,
          bubbles: true,
          cancelable: true,
        }),
      );
    expect(starts).toBe(0);
    target
      .querySelector<HTMLButtonElement>('button[aria-label="Ditar mensagem"]')!
      .click();
    expect(starts).toBe(1);
    expect(engines[0].lang).toBe("pt-BR");
    engines[0].onresult?.({ results: [[{ transcript: "spoken" }]] });
    flushSync();
    expect(input.value).toBe("base spoken");
    const late = engines[0].onresult;
    update(room, "e");
    edit(target, "new thread");
    late?.({ results: [[{ transcript: "late old speech" }]] });
    flushSync();
    expect(target.querySelector<HTMLTextAreaElement>("textarea")?.value).toBe(
      "new thread",
    );
    expect(aborts).toBeGreaterThan(0);
    target
      .querySelector<HTMLButtonElement>('button[aria-label="Ditar mensagem"]')!
      .click();
    expect(starts).toBe(2);
    engines[1].onerror?.({ error: "not-allowed" });
    flushSync();
    expect(target.textContent).toContain(
      "O navegador não deixou usar o microfone.",
    );
  }, 30_000);

  test("dictation-ended focus respects a dialog opened before either pending focus tick", async () => {
    for (const afterFirstTick of [false, true]) {
      const rec: import("../web/features/composer/speech").SpeechRecognizer = {
        lang: "",
        continuous: false,
        interimResults: false,
        onresult: null,
        onerror: null,
        onend: null,
        start() {},
        stop() {},
        abort() {},
      };
      const { target } = renderComposer(fixture(), {
        speechFactory: () => rec,
      });
      const input = edit(target, "draft");
      await tick();
      flushSync();
      input.focus();
      target
        .querySelector<HTMLButtonElement>(
          'button[aria-label="Ditar mensagem"]',
        )!
        .click();
      expect(typeof rec.onend).toBe("function");
      rec.onend?.({});
      if (afterFirstTick) await tick();
      const dialog = document.createElement("dialog"),
        field = document.createElement("input");
      dialog.open = true;
      dialog.append(field);
      document.body.append(dialog);
      try {
        field.focus();
        expect(document.activeElement === field).toBe(true);
        await tick();
        flushSync();
        await tick();
        expect(document.activeElement === field).toBe(true);
      } finally {
        dialog.remove();
      }
    }
  });
  test("Send cancels dictation before dispatch and late recognition never restores the sent draft", async () => {
    const rec: import("../web/features/composer/speech").SpeechRecognizer = {
      lang: "",
      continuous: false,
      interimResults: false,
      onresult: null,
      onerror: null,
      onend: null,
      start() {},
      stop() {},
      abort() {},
    };
    const sent: RoomCommand[] = [],
      room = fixture(),
      { target, update } = renderComposer(room, {
        speechFactory: () => rec,
        request: async (command) => {
          sent.push(command);
          return { ok: true };
        },
      });
    const input = edit(target, "base");
    input.focus();
    target
      .querySelector<HTMLButtonElement>('button[aria-label="Ditar mensagem"]')!
      .click();
    rec.onresult?.({ results: [[{ transcript: "spoken" }]] });
    flushSync();
    const late = rec.onresult;
    input
      .closest("form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    for (let i = 0; i < 8; i++) await tick();
    expect(sent).toHaveLength(1);
    const command = sent[0];
    if (command.t !== "msg") throw Error("message expected");
    update({
      ...room,
      messages: [
        ...room.messages,
        {
          id: 99999,
          thread: "main",
          author: room.me,
          text: command.text || "",
          ts: 1,
        },
      ],
    });
    flushSync();
    expect(input.value).toBe("");
    late?.({ results: [[{ transcript: "late after Send" }]] });
    flushSync();
    expect(input.value).toBe("");
  }, 30000);
  test("Hold-Space starts only after threshold; contenteditable and unavailable capability remain ordinary", async () => {
    let starts = 0;
    const rec: import("../web/features/composer/speech").SpeechRecognizer = {
      lang: "",
      continuous: false,
      interimResults: false,
      onresult: null,
      onerror: null,
      onend: null,
      start() {
        starts++;
      },
      stop() {
        this.onend?.({});
      },
      abort() {},
    };
    const { target } = renderComposer(fixture(), { speechFactory: () => rec });
    const input = edit(target, "hold");
    input.focus();
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: " ",
        bubbles: true,
        cancelable: true,
      }),
    );
    input.dispatchEvent(
      new KeyboardEvent("keyup", { key: " ", bubbles: true }),
    );
    flushSync();
    expect(input.value).toBe("hold ");
    expect(starts).toBe(0);
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: " ",
        bubbles: true,
        cancelable: true,
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 370));
    expect(starts).toBe(1);
    input.dispatchEvent(
      new KeyboardEvent("keyup", { key: " ", bubbles: true }),
    );
    const foreign = document.createElement("div");
    foreign.contentEditable = "true";
    document.body.append(foreign);
    foreign.focus();
    const event = new KeyboardEvent("keydown", {
      key: " ",
      bubbles: true,
      cancelable: true,
    });
    foreign.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(starts).toBe(1);
    const unsupported = renderComposer(
      { ...fixture(), id: "unsupported" },
      { speechFactory: null },
    );
    expect(
      unsupported.target.querySelector(
        'button[aria-label="Ditar mensagem"]',
      ) === null,
    ).toBe(true);
  }, 30_000);
  test("deleted-thread recovery reviews original content, reports clipboard failure and discards only the local draft", async () => {
    const room = fixture(),
      sent: RoomCommand[] = [];
    const { target, drafts, update } = renderComposer(room, {
      request: async (command) => {
        sent.push(command);
        return { ok: true };
      },
    });
    const orphan = drafts.entry({
      account: room.me,
      roomId: room.id,
      thread: "deleted-original",
    });
    orphan.edit("Original private draft");
    flushSync();
    const review = [...target.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Revisar rascunho"),
    );
    expect(!!review).toBe(true);
    review!.click();
    flushSync();
    await tick();
    const dialog = document.querySelector('[role="dialog"]')!;
    expect(
      dialog.querySelector<HTMLTextAreaElement>("textarea")?.value,
    ).toContain("Original private draft");
    expect(
      dialog.querySelector<HTMLTextAreaElement>("textarea")?.readOnly,
    ).toBe(true);
    const original = navigator.clipboard.writeText;
    try {
      navigator.clipboard.writeText = async () => {
        throw new Error("denied");
      };
      [...dialog.querySelectorAll("button")]
        .find((button) => button.textContent?.trim() === "Copiar")!
        .click();
      await tick();
      expect(dialog.textContent).toContain("Não foi possível copiar");
    } finally {
      navigator.clipboard.writeText = original;
    }
    [...dialog.querySelectorAll("button")]
      .find((button) => button.textContent?.includes("Descartar rascunho"))!
      .click();
    flushSync();
    await dialogClosed();
    expect(drafts.orphans(room)).toHaveLength(0);
    expect(target.querySelector<HTMLTextAreaElement>("textarea")?.value).toBe(
      "",
    );
    expect(sent).toHaveLength(0);
    orphan.edit("detached discarded draft");
    update({ ...room, me: "other@test" });
    expect(target.textContent).not.toContain("Original private draft");
  }, 30_000);
  test("account reset clears drafts and detached form cannot send after disposal", async () => {
    const sent: RoomCommand[] = [];
    const { target, drafts, destroy, update } = renderComposer(fixture(), {
      request: async (command) => {
        sent.push(command);
        return { ok: true };
      },
    });
    edit(target, "private old account");
    const stale = target.querySelector("form")!;
    drafts.reset();
    update({ ...fixture(), me: "you@test" });
    expect(target.querySelector<HTMLTextAreaElement>("textarea")?.value).toBe(
      "",
    );
    destroy();
    stale.dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true }),
    );
    await tick();
    expect(sent).toHaveLength(0);
  }, 30_000);
});

describe("room sidebar header and suggestion ownership", () => {
  function deferredMutationOutcome() {
    let resolve!: (value: CommandOutcome) => void;
    const promise = new Promise<CommandOutcome>((done) => {
      resolve = done;
    });
    return { promise, resolve };
  }
  const bridge: SidebarProps["vb"] = {
    t: vb.t,
    name: vb.name,
    avatarVersion: vb.avatarVersion,
    ago: vb.ago,
    epicBusy: () => null,
    waitsIn: () => [],
    needsYouIn: () => 0,
  };
  async function closed(role: string) {
    for (
      let frame = 0;
      frame < 10 && document.querySelector(`[role="${role}"]`);
      frame++
    )
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
    flushSync();
    expect(document.querySelector(`[role="${role}"]`) === null).toBe(true);
  }
  type BarTitleProps = import("svelte").ComponentProps<
    typeof import("../web/features/room-shell/RoomBarTitle.svelte").default
  >;
  function barTitle(
    room: Room,
    extra: Partial<BarTitleProps> = {},
    request: (command: RoomCommand) => Promise<CommandOutcome> = async () => ({
      ok: true,
    }),
  ) {
    const owner = createRoomMutations(room.me, room.id);
    peopleCleanups.push(() => owner.dispose());
    owner.sync(room, request);
    const target = document.createElement("div");
    document.body.append(target);
    const props: BarTitleProps = {
      room,
      thread: "main",
      owner,
      vb: bridge,
      ...extra,
    };
    const view = mountView("roomBarTitle", target, props);
    active.push(view);
    return { target, view, props, owner };
  }
  test("bar status menu: sets the status, with no pin item or owner picker; a detached pill cannot write", async () => {
    const room = fixture(),
      commands: RoomCommand[] = [],
      request = async (command: RoomCommand): Promise<CommandOutcome> => {
        commands.push(command);
        return { ok: true };
      };
    const { target, view, props, owner } = barTitle(
      room,
      { thread: "e" },
      request,
    );
    const pill = target.querySelector<HTMLElement>("[data-epic-status]")!;
    expect(pill.getAttribute("data-epic-status")).toBe("todo");
    expect(pill.textContent?.trim()).toBe("A fazer");
    menuItem(pill, "Fazendo").click();
    await tick();
    expect(commands).toEqual([{ t: "epic.status", id: "e", status: "doing" }]);
    const next: Room = {
      ...room,
      epics: room.epics.map((epic) => ({ ...epic, status: "doing" as const })),
    };
    owner.sync(next, request);
    view.update({ ...props, room: next });
    await tick();
    flushSync();
    expect(
      target.querySelector("[data-epic-status]")?.textContent?.trim(),
    ).toBe("Fazendo");
    // The status menu has no pin item (removed, Gimenes #8654) and no owner picker (#3975).
    expect(window.document.querySelector("[data-epic-pin]")).toBeNull();
    expect(window.document.querySelector("[data-epic-owner-choice]")).toBe(
      null,
    );
    const stale = target.querySelector<HTMLElement>("[data-epic-status]")!;
    active.splice(active.indexOf(view), 1);
    view.destroy();
    stale.click();
    await tick();
    expect(commands).toHaveLength(1);
  }, 30_000);
  test("desktop bar title names the view, never the room again; a DM names the person; only an epic has actions", () => {
    const room = fixture();
    for (const [r, extra, title, actions] of [
      [room, {}, "Sala principal", false],
      [room, { thread: "e" }, "Epic", true],
      [room, { thread: "gone" }, "Sala principal", false],
      [
        { ...room, book: { ...room.book, dm: true } },
        {},
        room.book.title,
        false,
      ],
    ] as const) {
      const { target } = barTitle(r, extra);
      expect(
        target.querySelector("[data-thread-title]")?.textContent?.trim(),
      ).toBe(title);
      expect(!!target.querySelector("[data-epic-bar-actions]")).toBe(actions);
    }
    // The header's search stands in for "Sala principal" (Gimenes #3902); an epic keeps its title.
    expect(
      barTitle(room, { quietLabel: false }).target.querySelector(
        "[data-thread-title]",
      ),
    ).toBe(null);
    expect(
      barTitle(room, { thread: "e", quietLabel: false })
        .target.querySelector("[data-thread-title]")
        ?.textContent?.trim(),
    ).toBe("Epic");
    // In an epic: the status pill right after the title (Gimenes #3975). No ✎ and no 🗑.
    const { target } = barTitle(room, { thread: "e" });
    expect(
      [...target.querySelector("[data-epic-bar-actions]")!.children].map(
        (node) =>
          node.hasAttribute("data-epic-status")
            ? "status"
            : node.hasAttribute("data-epic-done")
              ? "done"
              : node.getAttribute("data-orientation"),
      ),
    ).toEqual(["status"]);
    expect(
      target.querySelector("[data-thread-title]")?.nextElementSibling,
    ).toBe(target.querySelector("[data-epic-bar-actions]"));
  });
  test("desktop thread bar: no separate Marcar feito button, only the status pill (Gimenes, thread 3fc92ba9)", () => {
    const { target } = barTitle(fixture(), { thread: "e" });
    expect(target.querySelector("[data-epic-done]")).toBeNull();
    expect(target.querySelector("[data-epic-status]")).not.toBeNull();
  });
  test("desktop thread bar: the status menu lists the 4 states (Gimenes #3989), Feito sends epic.status and the pill follows the server; detached pills cannot write", async () => {
    const room = fixture(),
      commands: RoomCommand[] = [],
      request = async (command: RoomCommand): Promise<CommandOutcome> => {
        commands.push(command);
        return { ok: true };
      };
    const { target, view, props, owner } = barTitle(
      room,
      { thread: "e" },
      request,
    );
    expect(target.querySelector("[data-thread-actions]")).toBeNull();
    const pill = target.querySelector<HTMLElement>("[data-epic-status]")!;
    expect(pill.textContent?.trim()).toBe("A fazer");
    const done = menuItem(pill, "Feito");
    expect(
      [
        ...document.querySelectorAll<HTMLElement>("[data-epic-status-choice]"),
      ].map((item) => item.textContent?.trim()),
    ).toEqual(["A fazer", "Fazendo", "Em revisão", "Feito"]);
    // The status menu only picks the status: no pin item (Gimenes #8654), no owner (#3975).
    expect(document.querySelector("[data-epic-pin]")).toBeNull();
    expect(document.querySelector("[data-epic-owner-choice]")).toBeNull();
    done.click();
    await tick();
    expect(commands.at(-1)).toEqual({
      t: "epic.status",
      id: "e",
      status: "done",
    });
    const doneRoom: Room = {
      ...room,
      epics: room.epics.map((epic) => ({
        ...epic,
        done: true,
        status: "done" as const,
      })),
    };
    owner.sync(doneRoom, request);
    view.update({ ...props, room: doneRoom });
    await tick();
    flushSync();
    expect(
      target.querySelector("[data-epic-status]")?.textContent?.trim(),
    ).toBe("Feito");
    expect(target.querySelector("[data-epic-done]")).toBeNull();
    // Without a chosen status a done thread with open tasks shows done too: there is no other closed state.
    const dropped: Room = {
      ...doneRoom,
      epics: doneRoom.epics.map((epic) => ({
        ...epic,
        status: null,
        tasks: [{ id: "t", title: "T", done: false, status: "todo" as const }],
      })),
    };
    owner.sync(dropped, request);
    view.update({ ...props, room: dropped });
    flushSync();
    expect(
      target
        .querySelector("[data-epic-status]")
        ?.getAttribute("data-epic-status"),
    ).toBe("done");
    commands.length = 0;
    const stale = target.querySelector<HTMLElement>("[data-epic-status]")!;
    active.splice(active.indexOf(view), 1);
    view.destroy();
    stale.click();
    await tick();
    expect(commands).toHaveLength(0);
  }, 30_000);
  test("suggestion accept sends displayed snapshot only, handles server refusal and stale room controls", async () => {
    const room: Room = {
        ...fixture(),
        suggestions: [
          { title: "<script>safe</script>", why: "Why", tasks: ["One"] },
        ],
      },
      owner = createRoomMutations(room.me, room.id),
      commands: RoomCommand[] = [],
      response = deferredMutationOutcome();
    peopleCleanups.push(() => owner.dispose());
    const request = (command: RoomCommand) => {
      commands.push(command);
      return response.promise;
    };
    owner.sync(room, request);
    const target = document.createElement("div");
    document.body.append(target);
    const props: import("../web/features/room-sidebar/types").SuggestionPreviewProps =
      {
        room,
        index: 0,
        owner,
        vb: {
          t: vb.t,
          name: vb.name,
          avatarVersion: vb.avatarVersion,
          ago: vb.ago,
          hhmm: () => "09:00",
          waiting: () => false,
        },
      };
    const view = mountView("suggestionPreview", target, props);
    active.push(view);
    expect(target.querySelector("script")).toBeNull();
    expect(target.textContent).toContain("<script>safe</script>");
    const accept = [...target.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Pedir pro meu agent"),
    )!;
    accept.click();
    accept.click();
    await tick();
    expect(commands).toEqual([
      { t: "suggestion", i: 0, accept: true, expected: room.suggestions[0] },
    ]);
    response.resolve({ ok: false, error: "suggestion changed" });
    await tick();
    await tick();
    flushSync();
    expect(target.querySelector("[role=alert]") !== null).toBe(true);
    const at = active.indexOf(view);
    active.splice(at, 1);
    view.destroy();
    accept.click();
    await tick();
    expect(commands).toHaveLength(1);
  }, 30_000);
  test("connected outgoing suggestion controls cannot accept an unseen replacement before DOM flush", async () => {
    const room: Room = {
      ...fixture(),
      suggestions: [{ title: "Visible A", why: "A", tasks: [] }],
    };
    const owner = createRoomMutations(room.me, room.id),
      commands: RoomCommand[] = [];
    const request = async (command: RoomCommand): Promise<CommandOutcome> => {
      commands.push(command);
      return { ok: false, error: "controlled refusal" };
    };
    owner.sync(room, request);
    peopleCleanups.push(() => owner.dispose());
    const values = writable<
      import("../web/features/room-sidebar/types").SuggestionPreviewProps
    >({
      room,
      index: 0,
      owner,
      vb: {
        t: vb.t,
        name: vb.name,
        avatarVersion: vb.avatarVersion,
        ago: vb.ago,
        hhmm: () => "09:00",
        waiting: () => false,
      },
    });
    const target = document.createElement("div");
    document.body.append(target);
    const component = flushSync(() =>
      mount(SuggestionPreviewHarness, { target, props: { values } }),
    );
    active.push({
      destroy: () =>
        flushSync(() => {
          void unmount(component);
        }),
    });
    const accept = () =>
      [...target.querySelectorAll<HTMLButtonElement>("button")].find((button) =>
        button.textContent?.includes("Pedir pro meu agent"),
      )!;
    const old = accept();
    expect(old !== undefined).toBe(true);
    const next: Room = {
      ...room,
      suggestions: [{ title: "Unseen B", why: "B", tasks: [] }],
    };
    owner.sync(next, request);
    values.update((props) => ({ ...props, room: next }));
    expect(old.isConnected).toBe(true);
    old.click();
    expect(commands).toEqual([]);
    flushSync();
    await tick();
    accept().click();
    await tick();
    expect(commands).toEqual([
      { t: "suggestion", i: 0, accept: true, expected: next.suggestions[0] },
    ]);
  });
});

describe("collapsed sidebar and typed presence", () => {
  test("the collapsed rail has no + for a new thread (Gimenes #4286); agent presence stays typed", async () => {
    const room = fixture(),
      target = document.createElement("div");
    document.body.append(target);
    let expanded = 0;
    const commands: RoomCommand[] = [];
    const props: SidebarProps = {
      room,
      thread: "main",
      collapsed: true,
      pins: syncPinsSession(null, room),
      request: async (command) => {
        commands.push(command);
        return { ok: false, error: "offline" };
      },
      send: () => false,
      onopen: () => {},
      onopenpinfile: () => {},
      onopenpinapp: () => {},
      ontogglerail: () => {
        expanded++;
      },
      vb: {
        t: vb.t,
        name: vb.name,
        avatarVersion: vb.avatarVersion,
        ago: vb.ago,
        epicBusy: () => null,
        waitsIn: () => [],
        needsYouIn: () => 0,
      },
      presence: {
        // Your rows under you are your agents in the room's list (shared/callable.ts).
        mine: [
          {
            id: "e1",
            name: "codex",
            kind: "codex",
            machine: "m1",
            machine_name: "Mac",
            managed: true,
            online: true,
            on: true,
            listening: true,
            process: "a1",
          },
        ],
        agents: [
          {
            id: "a1",
            name: "codex",
            agent: "e1",
            email: room.me,
            who: "Codex",
            repo: null,
            listening: true,
            all_rooms: true,
            seen_at: 1,
            context: { tokens: 90, window: 100, at: 1, limits: null },
          },
        ],
        sandboxes: [
          {
            id: "sandbox-one",
            email: room.me,
            name: null,
            state: "running",
            run_s: 1,
            rate: 1,
            disk_rate: 0,
            created_at: Date.now(),
            checked_at: Date.now(),
          },
        ],
      },
    };
    const view = mountView("sidebar", target, props);
    active.push(view);
    expect(target.querySelector('[aria-label="Nova thread"]')).toBeNull();
    expect(expanded).toBe(0);
    expect(commands).toEqual([]);
    view.update({ ...props, collapsed: false });
    await tick();
    flushSync();
    expect(target.querySelector("#newEpic")).toBeNull();
    expect(
      target.querySelector("[data-agent-presence]")?.textContent,
    ).toContain("90%");
    // Sandboxes are not people: the sidebar no longer lists them.
    expect(
      [...target.querySelectorAll("button")].some((button) =>
        button.textContent?.includes("sandbox"),
      ),
    ).toBe(false);
  }, 30_000);
});

describe("account", () => {
  const cleanup: (() => void)[] = [];
  afterEach(() => {
    for (const dispose of cleanup.splice(0)) dispose();
  });
  async function account(withFriend = false) {
    const { createAccountSession } =
      await import("../web/features/account/session");
    const { createDeviceLock } = await import("../web/features/account/device");
    const { createPersonalSession } =
      await import("../web/features/home/personal");
    const { homeApi, me, manualClock, deferred, settle } =
      await import("./home-fixtures");
    const time = manualClock(),
      pending = deferred<{ ok: true; name: string }>();
    let canonical = me(
      withFriend
        ? {
            friends: [
              {
                email: "same@test",
                name: "Same friend",
                avatar: null,
                joined: 1,
                shared: 1,
                dm: "dm00000000000000000000",
              },
            ],
          }
        : {},
    );
    const personal = createPersonalSession(
      homeApi({ me: async () => canonical }),
      { clock: time.clock },
    );
    await personal.refresh();
    const names: string[] = [],
      removals: string[] = [];
    const owner = createAccountSession(
      personal,
      {
        logins: async () => ({
          logins: [],
        }),
        name: async (name) => {
          names.push(name);
          return pending.promise;
        },
        avatar: async () => ({ ok: true, avatar: 1 }),
        connect: async () => ({ ok: true as const }),
        group: async () => ({ id: "group", invited: [] }),
        dismiss: async (email) => {
          removals.push(email);
          return { ok: true as const };
        },
        answerInvite: async () => ({ ok: true as const }),
        orgRooms: async () => ({ domain: null, rooms: [] }),
        seeOrgRooms: async () => ({ ok: true as const }),
        meApp: async () => ({ app: true }),
        joinOrg: async () => ({ ok: true as const, member: true as const }),
      },
      time.clock,
    );
    const device = createDeviceLock({
      storage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      credentials: null,
      random: (size) => new Uint8Array(size),
      clock: time.clock,
    });
    const target = document.createElement("div"),
      trigger = document.createElement("button");
    document.body.append(target, trigger);
    trigger.focus();
    const component = flushSync(() =>
      mount(AccountPanel, {
        target,
        props: {
          owner,
          device,
          lang: "en",
          theme: "auto",
          onTheme: () => {},
          onLanguage: () => {},
          onArchive: () => {},
          onLogout: () => {},
          notifications: createRawSnippet(() => ({
            render: () => "<span></span>",
          })),
          agentSettings: createRawSnippet(() => ({
            render: () => "<span></span>",
          })),
          cloud: createRawSnippet(() => ({
            render: () => "<span></span>",
          })),
        },
      }),
    );
    const view = {
      destroy: () =>
        flushSync(() => {
          void unmount(component);
        }),
    };
    active.push(view);
    cleanup.push(() => {
      owner.dispose();
      personal.dispose();
      device.dispose();
      trigger.remove();
    });
    owner.open();
    flushSync();
    await tick();
    await tick();
    return {
      owner,
      device,
      personal,
      pending,
      names,
      removals,
      time,
      trigger,
      me,
      settle,
      canonical: (value: ReturnType<typeof me>) => {
        canonical = value;
      },
    };
  }
  test("profile draft survives bounded uncertainty and explicit review; close fences detached submit", async () => {
    const h = await account();
    const input = document.querySelector<HTMLInputElement>("#account-name")!;
    input.value = "My new name";
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
    const form = input.closest("form")!;
    form.dispatchEvent(
      new window.Event("submit", { bubbles: true, cancelable: true }),
    );
    await h.settle();
    h.time.advance(20_000);
    flushSync();
    await tick();
    expect(input.value).toBe("My new name");
    expect(document.querySelector("[data-account]")?.textContent).toContain(
      "unconfirmed",
    );
    expect(h.names).toEqual(["My new name"]);
    h.owner.close();
    flushSync();
    await tick();
    form.dispatchEvent(
      new window.Event("submit", { bubbles: true, cancelable: true }),
    );
    await h.settle();
    expect(h.names).toHaveLength(1);
    h.owner.open();
    flushSync();
    await tick();
    expect(
      document.querySelector<HTMLInputElement>("#account-name")?.value,
    ).toBe("My new name");
  });
  test("account replacement synchronously removes private dialog and invalidates old results", async () => {
    const h = await account();
    const input = document.querySelector<HTMLInputElement>("#account-name")!;
    input.value = "Private A";
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
    input
      .closest("form")!
      .dispatchEvent(
        new window.Event("submit", { bubbles: true, cancelable: true }),
      );
    h.personal.acceptIdentity("b@test", false);
    flushSync();
    await tick();
    expect(document.querySelector("[data-account]")).toBeNull();
    h.pending.resolve({ ok: true, name: "Private A" });
    await h.settle();
    flushSync();
    expect(document.body.textContent).not.toContain("Private A");
  });
  test("Account leaves out the former read receipts and message source switches", async () => {
    await account();
    const panel = document.querySelector("[data-account]");
    expect(panel).not.toBeNull();
    expect(panel?.querySelector("[data-read-receipts-setting]")).toBeNull();
    expect(panel?.querySelector("[data-message-via-setting]")).toBeNull();
    expect(panel?.querySelector("[data-auto-approve-setting]")).not.toBeNull();
  });
  test("unsupported device lock is explicit, never invokes a prompt and has an accessible label", async () => {
    await account();
    const checkbox = document.querySelector<HTMLButtonElement>(
      '[data-account] [aria-labelledby="settings-lock"]',
    );
    expect(checkbox?.disabled).toBe(true);
    expect(checkbox?.closest("label")?.textContent).toContain(
      "Require Face ID",
    );
    expect(document.querySelector("[data-account]")?.textContent).toContain(
      "Unavailable in this browser",
    );
  });
  test("connected old account form is inert when account B reopens before a DOM flush", async () => {
    const h = await account();
    const input = document.querySelector<HTMLInputElement>("#account-name")!;
    input.value = "Private A draft";
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
    const oldForm = input.closest("form")!;
    h.personal.state.update((value) => ({
      ...value,
      me: h.me({ email: "b@test", name: "Account B" }),
      identityRevision: value.identityRevision + 1,
    }));
    h.owner.open();
    // Old DOM remains connected until Svelte flushes. Its captured open/account token must already be invalid.
    expect(oldForm.isConnected).toBe(true);
    oldForm.dispatchEvent(
      new window.Event("submit", { bubbles: true, cancelable: true }),
    );
    expect(h.names).toEqual([]);
    flushSync();
    await tick();
    expect(
      document.querySelector<HTMLInputElement>("#account-name")?.value,
    ).toBe("Account B");
    expect(document.body.textContent).not.toContain("Private A draft");
  });

  test("connected old account form is inert after same-account close and reopen before DOM flush", async () => {
    const h = await account();
    const input = document.querySelector<HTMLInputElement>("#account-name")!;
    input.value = "Retained local draft";
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
    const oldForm = input.closest("form")!;
    h.owner.close();
    h.owner.open();
    expect(oldForm.isConnected).toBe(true);
    oldForm.dispatchEvent(
      new window.Event("submit", { bubbles: true, cancelable: true }),
    );
    expect(h.names).toEqual([]);
    flushSync();
    await tick();
    const currentInput =
      document.querySelector<HTMLInputElement>("#account-name")!;
    expect(currentInput.value).toBe("Retained local draft");
    currentInput
      .closest("form")!
      .dispatchEvent(
        new window.Event("submit", { bubbles: true, cancelable: true }),
      );
    expect(h.names).toEqual(["Retained local draft"]);
  });
});

describe("agent settings and sandbox ownership", () => {
  test("every pencil opens the agent dialog: this computer's runner agent, a session opened by hand, another computer's agent; no folder under the rows; no rename in place", async () => {
    const { default: Harness } = await import("./agent-rows-harness.svelte");
    const here = "m_" + "a".repeat(32),
      other = "m_" + "b".repeat(32);
    const row = (
      id: string,
      name: string,
      machine: string,
      managed = true,
    ) => ({
      id,
      name,
      kind: "claude" as const,
      machine,
      machine_name: "Mac de teste",
      managed,
      online: true,
      on: true,
      listening: true,
      process: null,
    });
    const data = writable<AgentsResult>({
      claude_on: true,
      sandboxes: [],
      agents: [],
      machines: [],
      mine: [
        row("a_other", "longe", other),
        row("a_here", "perto", here),
        row("a_hand", "terminal", here, false),
      ],
    });
    const owner = {
      account: "me@test",
      roomId: "room1234",
      state: writable({ now: Date.now() }),
      current: () => true,
    };
    const edits: string[] = [];
    const target = window.document.createElement("div");
    window.document.body.append(target);
    const instance = flushSync(() =>
      mount(Harness, {
        target,
        props: {
          owner: owner as never,
          data,
          onedit: (id: string) => edits.push(id),
        },
      }),
    );
    try {
      // The folder is only in the dialog: nothing under the rows.
      expect(target.querySelector("[data-agent-folder]")).toBeNull();
      expect(target.querySelector("[data-folder-field]")).toBeNull();
      for (const [id, name] of [
        ["a_here", "perto"],
        ["a_hand", "terminal"],
        ["a_other", "longe"],
      ]) {
        const pencil = target.querySelector<HTMLButtonElement>(
          `[data-agent-edit="${id}"]`,
        )!;
        expect(pencil.getAttribute("aria-label")).toBe(`Editar agent @${name}`);
        pencil.click();
        flushSync();
      }
      expect(edits).toEqual(["a_here", "a_hand", "a_other"]);
      // No inline rename form, no name field in the list.
      expect(target.querySelector("form")).toBeNull();
      expect(target.querySelector("input")).toBeNull();
    } finally {
      unmount(instance);
      target.remove();
    }
  });
  test("trash: the removed agent's row says encerrando… until its runner reports it killed, then leaves; late and offline say so; a failed kill stays with its reason", async () => {
    const { default: Harness } = await import("./agent-rows-harness.svelte");
    const now = Date.now();
    const machine = "m_" + "a".repeat(32);
    const A = "a_" + "1".repeat(32),
      B = "a_" + "2".repeat(32),
      C = "a_" + "3".repeat(32);
    const row = (id: string, name: string) => ({
      id,
      name,
      kind: "claude" as const,
      machine,
      machine_name: "Mac de teste",
      managed: true,
      online: true,
      on: true,
      listening: true,
      process: null,
    });
    const removing = (
      id: string,
      name: string,
      o: { age?: number; online?: boolean } = {},
    ) => ({
      id,
      name,
      kind: "claude" as const,
      machine,
      machine_name: "Mac de teste",
      online: o.online ?? true,
      removed_at: now - (o.age ?? 0),
      server_now: now,
    });
    const base = {
      claude_on: true,
      sandboxes: [],
      agents: [],
      machines: [],
    };
    const data = writable<AgentsResult>({
      ...base,
      mine: [row(A, "reviewer")],
      removing: [],
    });
    const removed: string[] = [];
    const owner = {
      account: "me@test",
      state: writable({ now }),
      current: () => true,
      delivery: async () => {},
      renameAgent: async () => null,
      // As the room's session does: the row moves from mine to removing at once.
      removeAgent: async (id: string) => {
        removed.push(id);
        data.set({ ...base, mine: [], removing: [removing(A, "reviewer")] });
        return null;
      },
    };
    const target = window.document.createElement("div");
    window.document.body.append(target);
    const instance = flushSync(() =>
      mount(Harness, { target, props: { owner: owner as never, data } }),
    );
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    try {
      expect(target.querySelector(`[data-agent="${A}"]`)).not.toBeNull();
      expect(target.querySelector("[data-agent-closing]")).toBeNull();
      target
        .querySelector<HTMLButtonElement>(`[data-agent-remove="${A}"]`)!
        .click();
      await tick();
      flushSync();
      expect(removed).toEqual([A]);
      // Encerrando…: a spinner, its controls disabled, the row still there.
      const closing = target.querySelector(`[data-agent-closing="${A}"]`)!;
      expect(closing).not.toBeNull();
      expect(closing.getAttribute("aria-busy")).toBe("true");
      expect(
        closing.querySelector("[data-agent-closing-label]")!.textContent,
      ).toBe("encerrando…");
      expect(closing.querySelector("svg.animate-spin")).not.toBeNull();
      expect(
        closing.querySelector<HTMLButtonElement>(`[data-agent-remove="${A}"]`)!
          .disabled,
      ).toBe(true);
      expect(
        closing.querySelector<HTMLButtonElement>("[role=switch]")!.disabled,
      ).toBe(true);
      expect(closing.hasAttribute("data-leaving")).toBe(false);
      // The runner reported it killed: the server's list no longer has it, the row leaves with its motion.
      data.set({ ...base, mine: [], removing: [] });
      flushSync();
      const leaving = target.querySelector(`[data-agent-closing="${A}"]`)!;
      expect(leaving.getAttribute("data-leaving")).toBe("true");
      expect(leaving.className).toContain("grid-rows-[0fr]");
      await wait(260);
      flushSync();
      expect(target.querySelector(`[data-agent-closing="${A}"]`)).toBeNull();
      expect(target.querySelector("[data-agent-remove-notice]")).toBeNull();
      // No confirmation in 30 s (this one was removed 29.95 s ago): it leaves anyway, and says so.
      data.set({
        ...base,
        mine: [],
        removing: [removing(B, "late-one", { age: 29_950 })],
      });
      flushSync();
      expect(
        target.querySelector(`[data-agent-closing="${B}"]`),
      ).not.toBeNull();
      await wait(120);
      flushSync();
      expect(
        target
          .querySelector(`[data-agent-closing="${B}"]`)
          ?.getAttribute("data-leaving"),
      ).toBe("true");
      expect(
        target.querySelector("[data-agent-remove-notice]")!.textContent,
      ).toContain("@late-one saiu da lista, mas Mac de teste não confirmou");
      await wait(260);
      flushSync();
      expect(target.querySelector(`[data-agent-closing="${B}"]`)).toBeNull();
      // A later read that still lists it does not bring it back.
      data.set({
        ...base,
        mine: [],
        removing: [removing(B, "late-one", { age: 29_950 })],
      });
      flushSync();
      expect(target.querySelector(`[data-agent-closing="${B}"]`)).toBeNull();
      // Its machine is offline: no spinner that never ends; it leaves and says so.
      data.set({
        ...base,
        mine: [],
        removing: [removing(C, "far", { online: false })],
      });
      flushSync();
      expect(
        target
          .querySelector(`[data-agent-closing="${C}"]`)
          ?.getAttribute("data-leaving"),
      ).toBe("true");
      expect(
        target.querySelector("[data-agent-remove-notice]")!.textContent,
      ).toContain("Mac de teste está offline");
      await wait(260);
      flushSync();
      expect(target.querySelector(`[data-agent-closing="${C}"]`)).toBeNull();
      // Even SIGKILL left a pid (runner 1.10.12+): the row comes back (also after it left) as an error with the
      // runner's reason, no spinner, and it does not leave on the 30 s timeout.
      const reason = "pid 300 (claude) still running after SIGKILL";
      data.set({
        ...base,
        mine: [],
        removing: [
          { ...removing(B, "late-one", { age: 29_950 }), error: reason },
        ],
      });
      flushSync();
      const failed = target.querySelector(`[data-agent-closing="${B}"]`)!;
      expect(failed).not.toBeNull();
      expect(failed.getAttribute("data-agent-kill-failed")).toBe(B);
      expect(failed.getAttribute("aria-busy")).toBe("false");
      expect(
        failed.querySelector("[data-agent-closing-label]")!.textContent,
      ).toBe("não parou nem com kill -9");
      expect(failed.querySelector("svg.animate-spin")).toBeNull();
      expect(
        target.querySelector(`[data-agent-kill-error="${B}"]`)!.textContent,
      ).toContain(reason);
      await wait(120);
      flushSync();
      expect(
        target
          .querySelector(`[data-agent-closing="${B}"]`)
          ?.hasAttribute("data-leaving"),
      ).toBe(false);
      // The runner's retry killed it: the row leaves.
      data.set({ ...base, mine: [], removing: [] });
      flushSync();
      await wait(260);
      flushSync();
      expect(target.querySelector(`[data-agent-closing="${B}"]`)).toBeNull();
    } finally {
      await unmount(instance);
      target.remove();
    }
  });
  test("grant confirmation cancels on canonical removal and ignores a late revoke error", async () => {
    const { createAgentsApi } = await import("../web/features/agents/api");
    const { createAgentAccountSession } =
      await import("../web/features/agents/account");
    let grants = [
      {
        id: "grant-a",
        client: "<script>client</script>",
        connected_at: 1,
        used_at: null,
      },
    ];
    let reject!: (reason: Error) => void;
    const api = createAgentsApi(async (input) => {
      const url = String(input);
      if (url.endsWith("/revoke"))
        return new Promise<Response>((_resolve, no) => {
          reject = no;
        });
      return new Response(JSON.stringify({ agents: grants, last_used: null }), {
        headers: { "content-type": "application/json" },
      });
    });
    const owner = createAgentAccountSession("me@test", { api });
    await owner.refresh();
    const target = document.createElement("div");
    document.body.append(target);
    const view = mountView("agentSettings", target, {
      owner,
      origin: "https://chat.decocms.com",
      vb,
      lang: "en",
    });
    active.push(view);
    peopleCleanups.push(() => owner.dispose());
    flushSync();
    await tick();
    expect(target.querySelector("script") === null).toBe(true);
    expect(target.textContent).toContain("<script>client</script>");
    const remove = [
      ...target.querySelectorAll<HTMLButtonElement>("button"),
    ].find((button) => button.textContent?.includes("Remove selected"))!;
    remove.click();
    flushSync();
    await tick();
    const confirm = document.querySelector<HTMLButtonElement>(
      '[role="alertdialog"] button:last-child',
    )!;
    expect(!!confirm).toBe(true);
    confirm.click();
    await Promise.resolve();
    await Promise.resolve();
    flushSync();
    grants = [];
    await owner.refresh(true);
    flushSync();
    await tick();
    await expectAlertDialogClosed();
    reject(Error("late server failure"));
    await Promise.resolve();
    await Promise.resolve();
    flushSync();
    expect(target.querySelector('[role="alert"]') === null).toBe(true);
  }, 30_000);
  test("sandbox delete confirmation cannot target a same-ID replacement and password clears before reply", async () => {
    const { createAgentsApi } = await import("../web/features/agents/api");
    const { createSandboxCredentials } =
      await import("../web/features/sandboxes/credentials");
    const { createSandboxSession } =
      await import("../web/features/sandboxes/session");
    const { createTerminalSession } =
      await import("../web/features/sandboxes/terminalSession");
    const { default: SandboxPanel } =
      await import("../web/features/sandboxes/SandboxPanel.svelte");
    let cards = [
        {
          id: "a",
          vm_id: "old-vm",
          name: "<img src=x>",
          state: "running",
          ready: true,
          created_at: 1,
          rate: 0.13,
          cost: 0,
        },
      ],
      deletes = 0;
    let connected = true,
      resolveKey!: (value: Response) => void;
    const api = createAgentsApi(async (input, init) => {
      const method = init?.method || "GET",
        url = String(input);
      if (method === "DELETE") {
        deletes++;
        return new Response('{"ok":true}');
      }
      if (url.endsWith("/freestyle") && method === "POST")
        return new Promise<Response>((resolve) => {
          resolveKey = resolve;
        });
      return new Response(
        JSON.stringify({ connected, claude: true, sandboxes: cards }),
        { headers: { "content-type": "application/json" } },
      );
    });
    const credentials = createSandboxCredentials("me@test", api),
      owner = createSandboxSession("me@test", "r", api, credentials),
      terminal = createTerminalSession("me@test", "r", api, {
        origin: "http://localhost",
        current: () => true,
        canOpen: () => false,
      });
    await owner.refresh();
    const target = document.createElement("div");
    document.body.append(target);
    const instance = flushSync(() =>
      mount(SandboxPanel, {
        target,
        props: { owner, credentials, terminal, lang: "en" },
      }),
    );
    peopleCleanups.push(() => {
      flushSync(() => {
        void unmount(instance);
      });
      owner.dispose();
      credentials.dispose();
      terminal.dispose();
    });
    expect(target.querySelector("img") === null).toBe(true);
    const removeButtons = [
      ...target.querySelectorAll<HTMLButtonElement>("article button"),
    ];
    const removeButton = removeButtons.find(
      (button) => button.textContent?.trim() === "Remove",
    );
    expect(
      removeButton,
      JSON.stringify(removeButtons.map((button) => button.textContent)),
    ).toBeDefined();
    expect(removeButton?.disabled).toBe(false);
    removeButton!.click();
    flushSync();
    await tick();
    expect(document.querySelector('[role="alertdialog"]') !== null).toBe(true);
    cards = [{ ...cards[0]!, vm_id: "replacement-vm" }];
    await owner.refresh(true);
    flushSync();
    await tick();
    await expectAlertDialogClosed();
    expect(deletes).toBe(0);
    connected = false;
    await owner.refresh(true);
    flushSync();
    let password = target.querySelector<HTMLInputElement>(
      'input[aria-label="Freestyle key"]',
    )!;
    password.value = "unsent-secret";
    password.dispatchEvent(new Event("input", { bubbles: true }));
    owner.authorize(false);
    flushSync();
    owner.authorize(true);
    await owner.refresh(true);
    flushSync();
    password = target.querySelector<HTMLInputElement>(
      'input[aria-label="Freestyle key"]',
    )!;
    expect(password.value).toBe("");
    password.value = "secret-credential";
    password.dispatchEvent(new Event("input", { bubbles: true }));
    password.form!.dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true }),
    );
    flushSync();
    await Promise.resolve();
    await Promise.resolve();
    expect(password.value).toBe("");
    expect(target.textContent?.includes("secret-credential")).toBe(false);
    resolveKey(
      new Response('{"ok":true}', {
        headers: { "content-type": "application/json" },
      }),
    );
    await Promise.resolve();
  }, 30_000);
});

test("cloud agents keep their panel while the account store updates (no remount, no new read)", async () => {
  const { createAgentsApi } = await import("../web/features/agents/api");
  const { createAgentsService } =
    await import("../web/features/agents/service");
  const { default: CloudSettingsHarness } =
    await import("./cloud-settings-harness.svelte");
  const reads: string[] = [];
  const api = createAgentsApi(async (input) => {
    const url = new URL(String(input), "http://localhost");
    if (url.pathname.endsWith("/sandboxes")) reads.push(url.pathname);
    return Response.json(
      url.pathname === "/api/me"
        ? { email: "me@test" }
        : { connected: false, claude: false, sandboxes: [] },
    );
  });
  const agents = createAgentsService({ origin: "http://localhost", api });
  const rooms = () => [
    { id: "r1", title: "Room one" },
    { id: "r2", title: "Room two" },
  ];
  const view = writable({ account: "me@test", rooms: rooms(), revision: 0 });
  const target = document.createElement("div");
  document.body.append(target);
  const instance = flushSync(() =>
    mount(CloudSettingsHarness, { target, props: { view, agents } }),
  );
  try {
    await new Promise((resolve) => setTimeout(resolve, 0));
    flushSync();
    const panel = target.querySelector("[data-sandboxes]");
    const field = target.querySelector<HTMLInputElement>(
      'input[aria-label="Freestyle key"]',
    );
    expect(panel !== null && field !== null).toBe(true);
    field!.value = "typed-while-it-updates";
    field!.dispatchEvent(new Event("input", { bubbles: true }));
    // A /api/me refresh: the same account and rooms in a new store value, and the rooms sorted again after a
    // room was opened in another tab (the one opened last comes first).
    for (let revision = 1; revision <= 6; revision++) {
      view.set({
        account: "me@test",
        rooms: revision % 2 ? rooms().reverse() : rooms(),
        revision,
      });
      flushSync();
      await tick();
    }
    expect(target.querySelector("[data-sandboxes]") === panel).toBe(true);
    expect(
      target.querySelector<HTMLInputElement>(
        'input[aria-label="Freestyle key"]',
      )?.value,
    ).toBe("typed-while-it-updates");
    expect(reads).toEqual(["/api/books/r1/sandboxes"]);
  } finally {
    flushSync(() => {
      void unmount(instance);
    });
    target.remove();
  }
});

test("denied agent metadata can recover through explicit read-only retry", async () => {
  const { createAgentsApi } = await import("../web/features/agents/api"),
    { createAgentAccountSession } =
      await import("../web/features/agents/account"),
    { UNAUTHENTICATED } = await import("../shared/schemas");
  let denied = true;
  const api = createAgentsApi(
    async (input) =>
      new Response(
        JSON.stringify(
          denied
            ? UNAUTHENTICATED
            : new URL(String(input), "https://x.test").pathname === "/api/me"
              ? {
                  email: "me@test",
                  name: null,
                  avatar: null,
                  dm: "dm000000000000000000aa",
                  requests: [],
                  sent: [],
                  invites: [],
                  people: [],
                  books: [],
                  friends: [],
                  waits: [],
                  v: "fixture",
                }
              : {
                  agents: [
                    {
                      id: "recovered",
                      client: "Recovered agent",
                      connected_at: Date.now(),
                    },
                  ],
                  last_used: null,
                },
        ),
        {
          status: denied ? 401 : 200,
          headers: { "content-type": "application/json" },
        },
      ),
  );
  const owner = createAgentAccountSession("me@test", { api });
  await owner.refresh();
  expect(owner.current()).toBe(false);
  const target = document.createElement("div");
  document.body.append(target);
  const view = mountView("agentSettings", target, {
    owner,
    origin: "https://chat.decocms.com",
    vb,
    lang: "en",
  });
  active.push(view);
  peopleCleanups.push(() => owner.dispose());
  flushSync();
  await tick();
  await owner.refresh();
  flushSync();
  await tick();
  denied = false;
  const retryButtons = [
    ...target.querySelectorAll<HTMLButtonElement>("button"),
  ];
  const retryButton = retryButtons.find(
    (button) => button.textContent?.trim() === "Retry",
  );
  expect(
    retryButton,
    JSON.stringify(retryButtons.map((button) => button.textContent)),
  ).toBeDefined();
  expect(retryButton?.disabled).toBe(false);
  retryButton!.click();
  for (let frame = 0; frame < 10 && !owner.current(); frame++) {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
    flushSync();
    await tick();
  }
  expect(owner.current()).toBe(true);
  expect(target.textContent).toContain("Recovered agent");
}, 30_000);
test("Seus agents: the summary face and every row face (on, off, working, cloud) are one box (FOOT_FACE)", async () => {
  const { FOOT_FACE } = await import("../web/features/agents/footShape");
  const row = (id: string, kind: "claude" | "codex", on: boolean) => ({
    id,
    name: id,
    kind,
    machine: "m1",
    machine_name: "Mac",
    managed: false,
    online: true,
    on,
    listening: on,
    working: id === "a1",
  });
  const owner = {
    account: "me@test",
    roomId: "room1",
    current: () => true,
    state: writable({
      data: {
        claude_on: true,
        sandboxes: [],
        agents: [],
        machines: [],
        mine: [row("a1", "claude", true), row("a2", "codex", false)],
      },
      now: 0,
      askedAt: 0,
      hasAgent: true,
    }),
  } as unknown as ComponentProps<
    typeof import("../web/features/agents/AgentFoot.svelte").default
  >["owner"];
  const target = document.createElement("div");
  document.body.append(target);
  const view = mountView("agentFoot", target, {
    owner,
    lang: "en",
    origin: "https://chat.decocms.com",
    onopen: () => {},
  });
  active.push(view);
  flushSync();
  await tick();
  (target.querySelector("[data-agent-summary]") as HTMLElement).click();
  flushSync();
  await tick();
  const faces = [...target.querySelectorAll('[data-avatar="agent"]')];
  expect(faces.length).toBeGreaterThanOrEqual(3);
  for (const face of faces)
    for (const c of FOOT_FACE.split(" "))
      expect(face.classList.contains(c), face.outerHTML).toBe(true);
});
test("Seus agents with no agent yet: no accordion, one button (Conectar) that opens the wizard", async () => {
  const owner = {
    account: "me@test",
    roomId: "room1",
    current: () => true,
    state: writable({
      data: { sandboxes: [], agents: [], machines: [], mine: [] },
      now: 0,
      askedAt: 0,
      hasAgent: false,
    }),
  } as unknown as ComponentProps<
    typeof import("../web/features/agents/AgentFoot.svelte").default
  >["owner"];
  const target = document.createElement("div");
  document.body.append(target);
  const view = mountView("agentFoot", target, {
    owner,
    lang: "pt",
    origin: "https://chat.decocms.com",
    onopen: () => {},
  });
  active.push(view);
  flushSync();
  await tick();
  const foot = target.querySelector('[data-agent-foot="setup"]');
  expect(foot).not.toBeNull();
  expect(foot?.textContent).toContain("não conectado");
  // No accordion: no trigger, no panel, no second "Adicionar agent".
  expect(target.querySelector("[data-agent-summary]")).toBeNull();
  expect(target.querySelector("[data-agent-panel]")).toBeNull();
  expect(target.querySelector("[data-agent-new]")).toBeNull();
  expect(target.querySelector("[aria-expanded]")).toBeNull();
  const buttons = [...target.querySelectorAll("button")];
  expect(buttons.map((b) => b.textContent?.trim())).toEqual(["Conectar"]);
  expect(document.body.querySelector("[data-agent-wizard]")).toBeNull();
  buttons[0]!.click();
  flushSync();
  await tick();
  expect(document.body.querySelector("[data-agent-wizard]")).not.toBeNull();
});
test("Adicionar agent: usable computers first, disabled ones at the end, back and forth, then add", async () => {
  const machine = (
    id: string,
    name: string,
    online: boolean,
    kinds?: Record<string, string>,
  ) => ({
    id,
    name,
    kind: "herdr-app" as const,
    online,
    seen_at: 1,
    on: true,
    ...(kinds ? { kinds } : {}),
  });
  const calls: { machine: string; kind: string; name?: string }[] = [];
  const added: string[] = [];
  const owner = {
    account: "me@test",
    roomId: "room1",
    current: () => true,
    toggle: async () => {},
    addAgent: async (input: {
      machine: string;
      kind: string;
      name?: string;
    }) => {
      calls.push(input);
      return null;
    },
  } as unknown as ComponentProps<
    typeof import("../web/features/agents/AgentAddWizard.svelte").default
  >["owner"];
  const target = document.createElement("div");
  document.body.append(target);
  const view = mountView("agentWizard", target, {
    open: true,
    owner,
    lang: "en",
    origin: "https://chat.decocms.com",
    data: {
      sandboxes: [],
      agents: [],
      claude_on: true,
      machines: [
        machine("off", "dev-box", false, { codex: "0.68.2" }),
        machine("empty", "Mac Studio", true, {}),
        machine("mini", "Mac mini", true, { claude: "2.0.9" }),
        machine("old", "Old Mac", true),
      ],
      mine: [
        {
          id: "e1",
          name: "claude",
          kind: "claude",
          machine: "mini",
          machine_name: "Mac mini",
          managed: true,
          online: true,
          on: true,
          listening: true,
        },
      ],
    } as unknown as ComponentProps<
      typeof import("../web/features/agents/AgentAddWizard.svelte").default
    >["data"],
    onadded: (name: string) => added.push(name),
  });
  active.push(view);
  const settle = async () => {
    flushSync();
    await tick();
  };
  await settle();
  const $ = <T extends Element>(selector: string) =>
    document.body.querySelector<T>(selector);
  const order = [
    ...document.body.querySelectorAll("[data-agent-wizard-machine]"),
  ].map((el) => [
    el.getAttribute("data-agent-wizard-machine"),
    el.getAttribute("data-agent-wizard-machine-state"),
  ]);
  expect(order).toEqual([
    ["mini", "ready"],
    ["old", "ready"],
    ["off", "offline"],
    ["empty", "empty"],
  ]);
  // Step 1 has the three ways at once: no "Outras formas de conectar".
  expect(
    [...document.body.querySelectorAll("[data-agent-setup]")].map((el) =>
      el.getAttribute("data-agent-setup"),
    ),
  ).toEqual(["computer", "sandbox", "once"]);
  expect($("[data-agent-more]")).toBeNull();
  // Not installed: disabled. An older app (no kinds): Claude, with the note to update.
  expect(
    $<HTMLButtonElement>(
      '[data-agent-wizard-machine="mini"] [data-agent-wizard-kind="codex"]',
    )?.disabled,
  ).toBe(true);
  expect(
    $<HTMLButtonElement>(
      '[data-agent-wizard-machine="old"] [data-agent-wizard-kind="claude"]',
    )?.disabled,
  ).toBe(false);
  expect($('[data-agent-wizard-machine="old"]')?.textContent).toContain(
    "Update the deco.chat app",
  );
  expect(
    $('[data-agent-wizard-machine="off"] [data-agent-wizard-kind]'),
  ).toBeNull();
  expect($('[data-agent-wizard-machine="empty"]')?.textContent).toContain(
    "No agent found",
  );
  // Pick, name, back, pick again.
  $<HTMLButtonElement>(
    '[data-agent-wizard-machine="mini"] [data-agent-wizard-kind="claude"]',
  )!.click();
  await settle();
  expect($("[data-agent-add-name]")).not.toBeNull();
  expect($<HTMLInputElement>("[data-agent-add-name]")?.value).toBe("claude-2");
  $<HTMLButtonElement>("[data-agent-wizard-back]")!.click();
  await settle();
  expect($("[data-agent-add-name]")).toBeNull();
  $<HTMLButtonElement>(
    '[data-agent-wizard-machine="mini"] [data-agent-wizard-kind="claude"]',
  )!.click();
  await settle();
  $<HTMLFormElement>("[data-agent-add]")!.requestSubmit();
  for (let i = 0; i < 5 && !added.length; i++) await settle();
  expect(calls).toEqual([
    { machine: "mini", kind: "claude", name: "claude-2" },
  ]);
  expect(added).toEqual(["claude-2"]);
  // Added: where it opened, and the command to take it in a session already open.
  expect($('[data-agent-added="claude-2"]')).not.toBeNull();
  expect($("[data-agent-added]")?.textContent).toContain(
    "herdr-core terminal on Mac mini",
  );
  expect($("[data-agent-added-mac]")?.textContent).toContain("hc attach");
  expect($("[data-agent-added-take] code")?.textContent).toBe(
    "deco-chat listen --take @claude-2 --room room1",
  );
  expect($("[data-agent-added-take]")?.textContent).toContain(
    "loses the agent",
  );
  expect($("[data-agent-added-done]")).not.toBeNull();
}, 30_000);
test("Editar agent: the name and the repo folder of this computer's agent, the runner's refusal, then Religar nessa pasta", async () => {
  const here = "m_" + "a".repeat(32);
  const saves: [string, boolean][] = [];
  const renames: [string, string][] = [];
  const where = writable({
    where: {
      folder: "/home/Projects/minha-sala",
      home: "/home",
      how: "slug",
      suggestions: ["/home/Projects/meu-repo", "/home/conductor/x"],
      machine: here,
    },
  });
  const owner = {
    account: "me@test",
    roomId: "room1234",
    current: () => true,
    renameAgent: async (id: string, name: string) => {
      renames.push([id, name]);
      return null;
    },
    setAvatar: async () => null,
    runner: {
      state: where,
      saveFolder: async (_room: string, path: string, restart = false) => {
        saves.push([path, restart]);
        if (path.startsWith("/tmp")) return { ok: false, error: "outside" };
        where.set({
          where: {
            folder: "/home/Projects/meu-repo",
            home: "/home",
            how: "used",
            suggestions: [],
            machine: here,
          },
        });
        return {
          ok: true,
          folder: "/home/Projects/meu-repo",
          running: true,
          restarting: restart,
        };
      },
    },
  } as unknown as ComponentProps<
    typeof import("../web/features/agents/AgentAddWizard.svelte").default
  >["owner"];
  const target = document.createElement("div");
  document.body.append(target);
  const view = mountView("agentWizard", target, {
    open: true,
    owner,
    lang: "pt",
    origin: "https://chat.decocms.com",
    edit: "a_here",
    data: {
      sandboxes: [],
      agents: [],
      claude_on: true,
      machines: [
        {
          id: here,
          name: "Mac de teste",
          kind: "herdr-app",
          online: true,
          seen_at: 1,
          on: true,
          kinds: { claude: "2.0.9" },
        },
      ],
      mine: [
        {
          id: "a_here",
          name: "perto",
          kind: "claude",
          machine: here,
          machine_name: "Mac de teste",
          managed: true,
          online: true,
          on: true,
          listening: true,
        },
      ],
    } as unknown as ComponentProps<
      typeof import("../web/features/agents/AgentAddWizard.svelte").default
    >["data"],
  });
  active.push(view);
  const settle = async () => {
    flushSync();
    await tick();
  };
  await settle();
  const $ = <T extends Element>(selector: string) =>
    document.body.querySelector<T>(selector);
  // One step, no "Passo 1 de 2", no back: the name and the current folder, with the warning and the chips.
  expect($('[data-agent-edit-form="a_here"]')).not.toBeNull();
  expect($("[data-agent-wizard-step]")).toBeNull();
  expect($("[data-agent-wizard-back]")).toBeNull();
  const nameField = $<HTMLInputElement>("[data-agent-edit-name]")!;
  expect(nameField.value).toBe("perto");
  const folderField = $<HTMLInputElement>("[data-agent-add-folder] input")!;
  expect(folderField.value).toBe("~/Projects/minha-sala");
  expect($("[data-folder-warning]")).not.toBeNull();
  expect(
    document.body.querySelectorAll("[data-folder-suggestion]").length,
  ).toBe(2);
  // A folder the runner refuses: its error in place, and the name is not saved.
  folderField.value = "/tmp/fora";
  folderField.dispatchEvent(new window.Event("input", { bubbles: true }));
  nameField.value = "perto-2";
  nameField.dispatchEvent(new window.Event("input", { bubbles: true }));
  await settle();
  $<HTMLFormElement>("[data-agent-edit-form]")!.requestSubmit();
  for (let i = 0; i < 5 && !$("[data-folder-error]"); i++) await settle();
  expect($("[data-folder-error]")?.textContent).toContain(
    "dentro da sua pasta pessoal",
  );
  expect(renames).toEqual([]);
  // A chip fills the field; Salvar saves the folder, then the name. The agent runs in another folder: the dialog stays
  // with "Religar nessa pasta".
  $<HTMLButtonElement>("[data-folder-suggestion]")!.click();
  await settle();
  expect(folderField.value).toBe("~/Projects/meu-repo");
  expect($("[data-folder-error]")).toBeNull();
  $<HTMLFormElement>("[data-agent-edit-form]")!.requestSubmit();
  for (let i = 0; i < 5 && !$("[data-folder-restart]"); i++) await settle();
  expect(saves).toEqual([
    ["/tmp/fora", false],
    ["~/Projects/meu-repo", false],
  ]);
  expect(renames).toEqual([["a_here", "perto-2"]]);
  expect($("[data-folder-warning]")).toBeNull();
  const restart = $<HTMLButtonElement>("[data-folder-restart]")!;
  expect(restart.textContent).toContain("Religar nessa pasta");
  restart.click();
  // The restart closes the dialog (its content can stay in the DOM while it animates out).
  for (
    let i = 0;
    i < 5 &&
    $("[data-agent-edit-form]")
      ?.closest("[data-agent-wizard]")
      ?.getAttribute("data-state") === "open";
    i++
  )
    await settle();
  expect(saves.at(-1)).toEqual(["/home/Projects/meu-repo", true]);
  expect(
    $("[data-agent-edit-form]")
      ?.closest("[data-agent-wizard]")
      ?.getAttribute("data-state") ?? "closed",
  ).toBe("closed");
}, 30_000);
test("Editar agent for every agent: a session opened by hand here has the folder and a hint (no restart), another computer's agent has only its picture and name, and opening asks this computer's runner", async () => {
  const here = "m_" + "a".repeat(32),
    shared = "m_" + "c".repeat(32),
    other = "m_" + "b".repeat(32);
  const where = writable({
    where: {
      folder: "/home/Projects/minha-sala",
      home: "/home",
      how: "used",
      suggestions: [],
      machine: here,
    },
    // This computer as another person's account registered it first: the server's per-person id (runner.ts).
    machines: [here, shared],
  });
  const saves: [string, boolean][] = [];
  let asks = 0;
  const owner = {
    account: "me@test",
    roomId: "room1234",
    current: () => true,
    askRunner: () => asks++,
    renameAgent: async () => null,
    setAvatar: async () => null,
    runner: {
      state: where,
      saveFolder: async (_room: string, path: string, restart = false) => {
        saves.push([path, restart]);
        // The runner's own agent of the room runs here in another folder: `running`, but not this agent's.
        return {
          ok: true,
          folder: "/home/Projects/meu-repo",
          running: true,
          restarting: false,
        };
      },
    },
  } as unknown as ComponentProps<
    typeof import("../web/features/agents/AgentAddWizard.svelte").default
  >["owner"];
  const seat = (
    id: string,
    name: string,
    machine: string,
    managed: boolean,
  ) => ({
    id,
    name,
    kind: "claude",
    machine,
    machine_name: "Mac de teste",
    managed,
    online: true,
    on: true,
    listening: true,
  });
  const data = {
    sandboxes: [],
    agents: [],
    claude_on: true,
    machines: [],
    mine: [
      seat("a_hand", "terminal", here, false),
      seat("a_far", "longe", other, true),
      seat("a_shared", "dividido", shared, true),
    ],
  } as unknown as ComponentProps<
    typeof import("../web/features/agents/AgentAddWizard.svelte").default
  >["data"];
  const settle = async () => {
    flushSync();
    await tick();
  };
  const $ = <T extends Element>(selector: string) =>
    document.body.querySelector<T>(selector);
  const open = async (edit: string, lang: "pt" | "en" = "pt") => {
    const target = document.createElement("div");
    document.body.append(target);
    const view = mountView("agentWizard", target, {
      open: true,
      owner,
      lang,
      origin: "https://chat.decocms.com",
      edit,
      data,
    });
    active.push(view);
    await settle();
    expect($(`[data-agent-edit-form="${edit}"]`)).not.toBeNull();
    return view;
  };
  const close = async (view: { destroy(): void }) => {
    active.splice(active.indexOf(view), 1);
    view.destroy();
    document.body.innerHTML = "";
    await settle();
  };
  // A session opened by hand on this computer: picture, name and the folder, with the hint in place of the restart.
  const hand = await open("a_hand");
  expect(asks).toBe(1);
  expect($<HTMLInputElement>("[data-agent-edit-name]")!.value).toBe("terminal");
  expect($("[data-agent-picture]")).not.toBeNull();
  const folderField = $<HTMLInputElement>("[data-agent-add-folder] input")!;
  expect(folderField.value).toBe("~/Projects/minha-sala");
  expect($('[data-folder-hint="hand"]')?.textContent).toContain(
    "abriu este agent à mão",
  );
  folderField.value = "~/Projects/meu-repo";
  folderField.dispatchEvent(new window.Event("input", { bubbles: true }));
  await settle();
  $<HTMLFormElement>("[data-agent-edit-form]")!.requestSubmit();
  for (let i = 0; i < 5 && !saves.length; i++) await settle();
  await settle();
  expect(saves).toEqual([["~/Projects/meu-repo", false]]);
  expect($("[data-folder-restart]")).toBeNull();
  await close(hand);
  // Another computer's agent: picture and name, no folder, and the description says nothing of a folder.
  const far = await open("a_far", "en");
  expect(asks).toBe(2);
  expect($<HTMLInputElement>("[data-agent-edit-name]")!.value).toBe("longe");
  expect($("[data-agent-picture]")).not.toBeNull();
  expect($("[data-agent-add-folder]")).toBeNull();
  expect($("[data-agent-wizard]")?.textContent).toContain(
    "The name is its @ in every room.",
  );
  expect($("[data-agent-wizard]")?.textContent).not.toContain("folder");
  await close(far);
  // This computer under the per-person id the server gave it: the runner's folder shows, with its own hint.
  await open("a_shared");
  expect($("[data-agent-add-folder] input")).not.toBeNull();
  expect($('[data-folder-hint="runner"]')).not.toBeNull();
}, 30_000);
// Source-only MCP catalog ownership; real iframe/remote OAuth gates run separately.
describe("Apps catalog", () => {
  async function appsFixture(room: Room = fixture()) {
    const { createAppsSession } = await import("../web/features/apps/session");
    const { toolOutput } = await import("../web/features/apps/tools");
    const connection = {
      id: "abcdef123456",
      title: "<img src=x onerror=alert(1)>",
      host: "example.test",
      scope: "me" as const,
      owner: "me@test",
      mine: true,
      created_at: 1,
      auth: "identity" as const,
      signed_in: true,
      apps: [
        {
          tool: "screen",
          title: "Screen",
          description: "<script>untrusted</script>",
          screen: true,
        },
      ],
      tools: [],
      context: {},
    };
    let writes = 0,
      uiReads = 0,
      bridgeLoads = 0;
    const api: import("../web/features/apps/api").AppsApi = {
      file: () => Promise.reject(Error("no file")),
      identity: async () => ({ direct: false, why: "signed_in" }),
      list: async () => ({ connections: [connection] }),
      create: async () => {
        writes++;
        return {
          ok: true as const,
          connection: { ...connection, needs_sign_in: false },
        };
      },
      remove: async () => ({ ok: true as const }),
      refresh: async () => ({ ok: true as const, connection }),
      signout: async () => ({ ok: true as const }),
      ui: async () => {
        uiReads++;
        return { html: "<p>UI</p>", tool: { name: "screen" } };
      },
      call: async () => ({ result: toolOutput("result") }),
      context: async () => ({ ok: true as const }),
    };
    const canonical = room,
      owner = createAppsSession(api, {
        current: () => true,
        navigate: () => {},
      });
    owner.sync(canonical);
    owner.load();
    await Promise.resolve();
    await tick();
    flushSync();
    const target = document.createElement("div");
    document.body.append(target);
    const props = {
      owner,
      api,
      room: canonical,
      thread: "main",
      lang: "pt",
      current: () => true,
      checkAccess: () => {},
      request: async () => ({ ok: true as const }),
      t: (text: string) => text,
      name: (email: string) => email,
      ago: () => "now",
      openLink: () => {},
      metric: async () => ({}),
    };
    const view = mountView("apps", target, {
      props: {
        ...props,
        loadBridge: async () => {
          bridgeLoads++;
          throw new Error("Controlled bridge boundary");
        },
      },
    });
    active.push(view);
    peopleCleanups.push(() => owner.dispose());
    await tick();
    flushSync();
    return {
      owner,
      target,
      canonical,
      writes: () => writes,
      uiReads: () => uiReads,
      bridgeLoads: () => bridgeLoads,
    };
  }
  test("agent-triggered remote panel waits for reader Allow, fences stale connected grants and direct Open needs no second grant", async () => {
    const h = await appsFixture();
    const settle = async () => {
      for (let i = 0; i < 12; i++) {
        await Promise.resolve();
        await tick();
        flushSync();
      }
    };
    const button = (text: string) =>
      [...h.target.querySelectorAll<HTMLButtonElement>("button")].find(
        (b) => b.textContent?.trim() === text,
      )!;
    const target = { connection: "abcdef123456", tool: "screen" };
    h.owner.open(target, { requireOpeningConsent: true });
    await settle();
    expect(button("Permitir")).toBeDefined();
    expect(h.bridgeLoads()).toBe(0);
    expect(h.uiReads()).toBe(0);
    const old = button("Permitir");
    h.owner.open(target, { requireOpeningConsent: true });
    expect(old.isConnected).toBe(true);
    old.click();
    await settle();
    expect(h.bridgeLoads()).toBe(0);
    button("Cancelar").click();
    await settle();
    expect(h.bridgeLoads()).toBe(0);
    h.owner.reload();
    await settle();
    button("Permitir").click();
    await settle();
    expect(h.bridgeLoads()).toBe(1);
    h.owner.open(target);
    await settle();
    expect(h.bridgeLoads()).toBe(2);
    expect(button("Permitir")).toBeUndefined();
  });
  test("Expand opens the app in the file viewer's full-screen stage, its only frame, and close puts it back", async () => {
    const h = await appsFixture();
    const settle = async () => {
      for (let i = 0; i < 12; i++) {
        await Promise.resolve();
        await tick();
        flushSync();
      }
    };
    h.owner.open({ connection: "abcdef123456", tool: "screen" });
    await settle();
    const stage = () => document.querySelector<HTMLElement>("[data-app-stage]");
    expect(stage()).toBeNull();
    expect(h.target.querySelectorAll("iframe")).toHaveLength(1);
    h.target.querySelector<HTMLButtonElement>("[data-app-expand]")!.click();
    await settle();
    // The same StageDialog component an image, a PDF or an HTML file opens in: its surface, title bar and close.
    expect(stage()!.hasAttribute("data-stage")).toBe(true);
    expect(stage()!.className).toContain("bg-call-stage");
    expect(stage()!.className).toContain("h-dvh");
    expect(stage()!.textContent).toContain("Screen");
    expect(stage()!.querySelectorAll("iframe")).toHaveLength(1);
    expect(h.target.querySelector("iframe")).toBeNull();
    stage()!
      .querySelector<HTMLButtonElement>('button[aria-label="Fechar"]')!
      .click();
    await settle();
    expect(stage()).toBeNull();
    expect(h.target.querySelectorAll("iframe")).toHaveLength(1);
  }, 30_000);
  test("the chat card's Expand opens that room app in the stage, not another one", async () => {
    const h = await appsFixture({
      ...fixture(),
      id: "roomapps1",
      filesAll: true,
      files: [
        {
          id: "abc123",
          name: "apps/demo.html",
          type: "text/html",
          author: "you@test",
          ts: 1,
          size: 10,
        },
      ],
    });
    const settle = async () => {
      for (let i = 0; i < 12; i++) {
        await Promise.resolve();
        await tick();
        flushSync();
      }
    };
    const stage = () => document.querySelector<HTMLElement>("[data-app-stage]");
    appFocusRequest.set("other");
    h.owner.open({ connection: "room", tool: "demo" });
    await settle();
    expect(get(appFocusRequest)).toBeNull();
    expect(stage()).toBeNull();
    appFocusRequest.set("demo");
    h.owner.open({ connection: "room", tool: "demo" });
    await settle();
    expect(get(appFocusRequest)).toBeNull();
    expect(stage()!.textContent).toContain("demo");
    expect(
      stage()!.querySelector('a[download="demo.html"]')!.getAttribute("href"),
    ).toBe("/api/books/roomapps1/files/abc123");
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await settle();
    expect(stage()).toBeNull();
  }, 30_000);
  test("catalog text is escaped and form URL/scope drafts survive canonical catalog refresh", async () => {
    const h = await appsFixture();
    expect(h.target.textContent).toContain("<img src=x onerror=alert(1)>");
    expect(h.target.querySelector("img,script") === null).toBe(true);
    h.owner.form(true);
    await tick();
    flushSync();
    const input = h.target.querySelector<HTMLInputElement>(
      'input[placeholder="https://…/mcp"]',
    )!;
    input.value = "https://server.example.test/mcp";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    h.target
      .querySelector<HTMLButtonElement>('[role="radio"][data-value="room"]')!
      .click();
    flushSync();
    h.owner.load();
    await Promise.resolve();
    await tick();
    flushSync();
    expect(input.value).toBe("https://server.example.test/mcp");
    expect(get(h.owner.state).scope).toBe("room");
  }, 30_000);
  test("connected old app toolbar cannot reload or leave a replacement target before DOM flush", async () => {
    const h = await appsFixture();
    h.owner.open({ connection: "room", tool: "missing-a" });
    flushSync();
    await tick();
    const button = (label: string) =>
      [...h.target.querySelectorAll<HTMLButtonElement>("button")].find(
        (value) =>
          (value.textContent?.trim() || value.getAttribute("aria-label")) ===
          label,
      );
    const oldReload = button("Recarregar")!,
      oldBack = button("Voltar para os apps")!;
    expect(!!oldReload && !!oldBack).toBe(true);
    h.owner.open({ connection: "room", tool: "missing-b" });
    const before = get(h.owner.state);
    expect(oldReload.isConnected && oldBack.isConnected).toBe(true);
    oldReload.click();
    oldBack.click();
    expect(get(h.owner.state).target === before.target).toBe(true);
    expect(get(h.owner.state).frameRevision).toBe(before.frameRevision);
    flushSync();
    await tick();
    button("Recarregar")!.click();
    expect(get(h.owner.state).frameRevision).toBe(before.frameRevision + 1);
    flushSync();
    await tick();
    button("Voltar para os apps")!.click();
    expect(get(h.owner.state).target).toBeNull();
  }, 30_000);
  test("known membership loss immediately fences still-connected forms and removes private catalog on DOM update", async () => {
    const h = await appsFixture();
    h.owner.form(true);
    await tick();
    flushSync();
    const form = h.target.querySelector("form")!,
      input = form.querySelector("input")!;
    h.owner.sync({ ...h.canonical, members: [] });
    input.value = "https://stale.example.test/mcp";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    form.dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true }),
    );
    expect(h.writes()).toBe(0);
    expect(get(h.owner.state).url).toBe("");
    await tick();
    flushSync();
    expect(h.target.querySelector("[data-apps]") === null).toBe(true);
    expect(h.target.querySelector("[data-apps-denied]") !== null).toBe(true);
    expect(h.target.textContent).not.toContain("example.test");
  }, 30_000);
});

// Controlled bridge dependency only: real iframe/MessagePort privacy is covered by the browser suite.
/** A doc app's height select (Gui #3153): open it from the keyboard and pick the option with that label. */
async function pickSize(root: Element, label: string) {
  const trigger = root.querySelector<HTMLElement>("[data-select-trigger]")!;
  trigger.focus();
  trigger.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
  );
  await new Promise((done) => setTimeout(done, 50));
  const item = [
    ...document.querySelectorAll<HTMLElement>("[data-select-item]"),
  ].find((option) => option.textContent?.trim() === label)!;
  item.dispatchEvent(
    new PointerEvent("pointerup", { bubbles: true, pointerType: "mouse" }),
  );
  item.click();
  await new Promise((done) => setTimeout(done, 0));
}
test("document inline Apps keep independent consent and stable frames, and revoke removed-marker callbacks before flush", async () => {
  const { createAppsSession } = await import("../web/features/apps/session");
  const protocol = await import("../web/features/apps/bridge");
  const { toolOutput } = await import("../web/features/apps/tools");
  type Options = import("../web/features/apps/bridge").RoomAppBridgeOptions;
  const bridges: Options[] = [],
    calls: string[] = [],
    uiReads: string[] = [],
    bridgeLoads: string[] = [],
    writes: RoomCommand[] = [],
    puts: { connection: string; tool: string }[] = [];
  const connection: import("../shared/schemas").Connection = {
    id: "abcdef123456",
    title: "Controlled connection",
    host: "example.test",
    scope: "room",
    owner: "me@test",
    mine: true,
    created_at: 1,
    auth: "identity",
    signed_in: true,
    apps: [
      {
        tool: "screen",
        title: "Screen",
        description: "Controlled screen",
        screen: true,
      },
      {
        tool: "other",
        title: "Other",
        description: "Controlled other",
        screen: true,
      },
    ],
    tools: [
      {
        name: "screen",
        description: "Controlled mutating tool",
        read_only: false,
        app: true,
      },
      {
        name: "other",
        description: "Controlled mutating tool",
        read_only: false,
        app: true,
      },
    ],
    context: {},
  };
  const api: import("../web/features/apps/api").AppsApi = {
    file: () => Promise.reject(Error("no file")),
    identity: async () => ({ direct: false, why: "signed_in" }),
    list: async () => ({ connections: [connection] }),
    create: async () => ({
      ok: true,
      connection: { ...connection, needs_sign_in: false },
    }),
    remove: async () => ({ ok: true }),
    refresh: async () => ({ ok: true, connection }),
    signout: async () => ({ ok: true }),
    ui: async (_cid, tool) => {
      uiReads.push(tool);
      return {
        html: "<p>Controlled UI</p>",
        tool: { name: tool, annotations: { readOnlyHint: false } },
      };
    },
    call: async (_cid, tool) => {
      calls.push(tool);
      return { result: toolOutput("controlled result") };
    },
    context: async () => ({ ok: true }),
  };
  let canonical = {
    ...fixture(),
    doc: "[[app:abcdef123456/screen|m]]\n\n[[app:abcdef123456/other|m]]\n",
  };
  const timers = new Map<number, { callback: () => void; delay: number }>();
  let nextTimer = 0;
  const owner = createDocumentSession({
    drafts: createDocumentDrafts(),
    request: async (command) => {
      writes.push(command);
      return { ok: true };
    },
    schedule: (callback, delay) => {
      timers.set(++nextTimer, { callback, delay });
      return nextTimer;
    },
    cancel: (timer) => {
      if (typeof timer === "number") timers.delete(timer);
    },
    name: () => "Member",
    color: () => "#123456",
  });
  owner.sync(canonical, "main");
  const appsOwner = createAppsSession(api, {
    current: () => owner.authorized(),
    navigate() {},
  });
  appsOwner.sync(canonical);
  const appProps: import("../web/features/apps/types").AppsProps = {
    owner: appsOwner,
    api,
    room: canonical,
    request: async () => ({ ok: true }),
    current: () => owner.authorized(),
    checkAccess() {},
    name: (email) => email,
    ago: () => "now",
    t: (text) => text,
    lang: "pt",
    thread: "main",
    openLink() {},
    metric: async () => ({}),
    putInDocument: (target) => puts.push(target),
    loadBridge: async () => {
      bridgeLoads.push("load");
      return {
        appToolInfo: protocol.appToolInfo,
        remoteToolResult: protocol.remoteToolResult,
        createRoomAppBridge: (options) => {
          bridges.push(options);
          let active = true;
          return {
            ready: Promise.resolve(),
            active: () => active && options.current(),
            attest: async () => active && options.current(),
            loadHtml() {},
            loadFile() {},
            update() {},
            dispose() {
              active = false;
            },
          };
        },
      };
    },
  };
  const props: DocumentProps = {
    room: canonical,
    thread: "main",
    lang: "pt",
    pane: "doc",
    send: () => true,
    taskProps: {
      room: canonical,
      thread: "main",
      vb,
      send: () => true,
      request: async () => ({ ok: true }),
    },
    actions: { navigate() {}, openFile() {} },
    onPane() {},
    onAuthorize() {},
    apps: appProps,
  };
  const target = document.createElement("div");
  document.body.append(target);
  const view = mountView("document", target, { owner, props });
  active.push(view);
  peopleCleanups.push(() => {
    owner.dispose();
    appsOwner.dispose();
  });
  const settled = async () => {
    for (let i = 0; i < 30; i++) {
      await Promise.resolve();
      await tick();
      flushSync();
    }
  };
  const button = (root: ParentNode, label: string) =>
    [...root.querySelectorAll<HTMLButtonElement>("button")].find(
      (value) =>
        (value.textContent?.trim() || value.getAttribute("aria-label")) ===
        label,
    )!;
  await settled();
  const cards = [...target.querySelectorAll("[data-document-app]")];
  expect(cards).toHaveLength(2);
  expect(calls).toEqual([]);
  expect(uiReads).toEqual([]);
  expect(bridgeLoads).toEqual([]);
  expect(bridges).toEqual([]);
  button(cards[1]!, "Cancelar").click();
  await settled();
  expect(cards[1]!.textContent).toContain("App não aberto.");
  expect(calls).toEqual([]);
  button(cards[0]!, "Permitir").click();
  await settled();
  expect(calls).toEqual(["screen"]);
  expect(uiReads).toEqual(["screen"]);
  expect(bridges).toHaveLength(1);
  button(cards[1]!, "Reabrir").click();
  await settled();
  expect(calls).toEqual(["screen"]);
  expect(bridges).toHaveLength(1);
  button(cards[1]!, "Permitir").click();
  await settled();
  const frames = [...target.querySelectorAll("iframe")];
  expect(frames).toHaveLength(2);
  expect(bridges).toHaveLength(2);
  expect(calls.slice().sort()).toEqual(["other", "screen"]);
  const first = bridges.find((bridge) => bridge.frame === frames[0])!,
    second = bridges.find((bridge) => bridge.frame === frames[1])!;
  const askA = first.ask("write A", "independent A"),
    askB = second.ask("write B", "independent B");
  await settled();
  button(cards[0]!, "Permitir").click();
  button(cards[1]!, "Cancelar").click();
  await settled();
  await expect(askA).resolves.toBe(true);
  await expect(askB).resolves.toBe(false);
  canonical = { ...canonical, doc: "New prose\n\n" + canonical.doc };
  owner.sync(canonical, "main");
  view.update({
    owner,
    props: {
      ...props,
      room: canonical,
      apps: { ...appProps, room: canonical },
    },
  });
  await settled();
  expect([...target.querySelectorAll("iframe")]).toEqual(frames);
  expect(calls).toHaveLength(2);
  // The height is one select (Gui #3153): open it, pick one.
  await pickSize(target.querySelector("[data-document-app]")!, "Grande");
  expect(get(owner.state).text).toContain("screen|g");
  expect([...target.querySelectorAll("iframe")]).toEqual(frames);
  expect(calls).toHaveLength(2);
  for (const [id, timer] of [...timers])
    if (timer.delay === 400) {
      timers.delete(id);
      timer.callback();
    }
  await settled();
  expect(writes.filter((command) => command.t === "doc")).toHaveLength(1);
  canonical = { ...canonical, doc: get(owner.state).text };
  owner.sync(canonical, "main");
  await settled();
  // Reparenting is an explicit marker move. Subsequent nested prose/size edits must keep these grants.
  canonical = {
    ...canonical,
    doc: "> Quote\n>\n> [[app:abcdef123456/screen|g]]\n\n- Intro\n\n  [[app:abcdef123456/other|m]]\n\n- Next\n",
  };
  owner.sync(canonical, "main");
  view.update({
    owner,
    props: {
      ...props,
      room: canonical,
      apps: { ...appProps, room: canonical },
    },
  });
  await settled();
  const callsBeforeNestedGrant = calls.length;
  const nestedCards = [...target.querySelectorAll("[data-document-app]")];
  expect(bridges.filter((bridge) => bridge.current())).toHaveLength(0);
  expect(calls).toHaveLength(callsBeforeNestedGrant);
  for (const card of nestedCards) button(card, "Permitir").click();
  await settled();
  expect(calls).toHaveLength(callsBeforeNestedGrant + 2);
  const nestedFrames = [...target.querySelectorAll("iframe")],
    nestedCalls = calls.length;
  expect(nestedFrames).toHaveLength(2);
  expect(target.querySelector("blockquote [data-document-app]")).not.toBeNull();
  expect(target.querySelector("li [data-document-app]")).not.toBeNull();
  canonical = {
    ...canonical,
    doc: canonical.doc.replace("> Quote", "> New lead\n>\n> Quote"),
  };
  owner.sync(canonical, "main");
  view.update({
    owner,
    props: {
      ...props,
      room: canonical,
      apps: { ...appProps, room: canonical },
    },
  });
  await settled();
  expect([...target.querySelectorAll("iframe")]).toEqual(nestedFrames);
  expect(calls).toHaveLength(nestedCalls);
  await pickSize(
    target.querySelector("blockquote [data-document-app]")!,
    "Pequeno",
  );
  await settled();
  expect(get(owner.state).text).toContain("> [[app:abcdef123456/screen|p]]");
  expect([...target.querySelectorAll("iframe")]).toEqual(nestedFrames);
  expect(calls).toHaveLength(nestedCalls);
  for (const [id, timer] of [...timers])
    if (timer.delay === 400) {
      timers.delete(id);
      timer.callback();
    }
  await settled();
  canonical = { ...canonical, doc: get(owner.state).text };
  owner.sync(canonical, "main");
  await settled();
  const oldFrame = nestedFrames[0]!,
    old = bridges.find((bridge) => bridge.frame === oldFrame)!;
  canonical = { ...canonical, doc: "[[app:abcdef123456/other|m]]\n" };
  owner.sync(canonical, "main");
  expect(oldFrame.isConnected).toBe(true);
  expect(old.current()).toBe(false);
  const before = calls.length;
  await expect(old.ask("removed write", "must be refused")).resolves.toBe(
    false,
  );
  await expect(old.call("screen", {})).rejects.toThrow();
  expect(calls).toHaveLength(before);
  view.update({
    owner,
    props: {
      ...props,
      room: canonical,
      apps: { ...appProps, room: canonical },
    },
  });
  await settled();
  expect(oldFrame.isConnected).toBe(false);
  const staleAllow = button(
      target.querySelector("[data-document-app]")!,
      "Permitir",
    ),
    callsBeforeRemoval = calls.length;
  canonical = { ...canonical, doc: "" };
  owner.sync(canonical, "main");
  expect(staleAllow.isConnected).toBe(true);
  staleAllow.click();
  expect(calls).toHaveLength(callsBeforeRemoval);
  view.update({
    owner,
    props: {
      ...props,
      room: canonical,
      apps: { ...appProps, room: canonical },
    },
  });
  await settled();
  expect(target.querySelector("[data-document-app]")).toBeNull();
  // The Apps toolbar's existing immutable-target callback is exercised with the same real catalog owner.
  appsOwner.load();
  await settled();
  appsOwner.open({ connection: connection.id, tool: "screen" });
  const appsTarget = document.createElement("div");
  document.body.append(appsTarget);
  const appsView = mountView("apps", appsTarget, {
    props: { ...appProps, room: canonical },
  });
  active.push(appsView);
  await settled();
  button(appsTarget, "Pôr no doc").click();
  expect(puts).toEqual([{ connection: connection.id, tool: "screen" }]);
}, 30_000);

describe("People & agents presence", () => {
  type Agent = NonNullable<
    ComponentProps<
      typeof import("../web/features/room-sidebar/AgentPresenceRows.svelte").default
    >["presence"]
  >["agents"][number];
  const agent = (extra: Partial<Agent> = {}): Agent => ({
    email: "me@test",
    who: "claude-opus-5-5",
    repo: "deco-chat",
    listening: true,
    all_rooms: false,
    seen_at: 1,
    context: null,
    ...extra,
  });
  async function rows(
    agents: Agent[],
    extra: { surface?: "sidebar" | "background" } = {},
  ) {
    const { default: AgentPresenceRows } =
      await import("../web/features/room-sidebar/AgentPresenceRows.svelte");
    const target = document.createElement("div");
    document.body.append(target);
    const instance = flushSync(() =>
      mount(AgentPresenceRows, {
        target,
        props: {
          presence: { agents, sandboxes: [] },
          email: "me@test",
          t: vb.t,
          name: () => "Ana",
          ago: () => "5 min",
          locale: "en-US",
          ...extra,
        },
      }),
    );
    active.push({
      destroy: () =>
        flushSync(() => {
          void unmount(instance);
        }),
    });
    return target;
  }
  /** The open hover card / tooltip (bits portals it onto the body). */
  const floating = () =>
    document.body.querySelector<HTMLElement>(
      "[data-hover-card], [data-tooltip-content]",
    );
  async function hover(trigger: HTMLElement) {
    trigger.focus();
    await tick();
    flushSync();
    await new Promise((resolve) => setTimeout(resolve, 150));
    flushSync();
  }
  /** A finger tap: bits ignores touch focus, so only the tap toggle can open it. */
  async function tap(trigger: HTMLElement) {
    trigger.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, pointerType: "touch" }),
    );
    trigger.click();
    await settle();
  }
  /** Lets a closing card finish its exit before checking it is gone. */
  async function settle() {
    await tick();
    flushSync();
    await new Promise((resolve) => setTimeout(resolve, 150));
    flushSync();
  }

  test("provider detection picks the agent and tints the tile", async () => {
    const { agentProvider, agentMark, AGENT_TILES } =
      await import("../web/lib/components/agent");
    const table: [string | null, string, string][] = [
      ["Codex", "codex", "◎"],
      ["gpt-5.1-codex", "codex", "◎"],
      ["OpenAI agent", "codex", "◎"],
      ["o3", "codex", "◎"],
      ["gemini-3-pro", "gemini", "✦"],
      ["Antigravity", "gemini", "✦"],
      ["Cursor", "cursor", "▲"],
      ["GitHub Copilot", "copilot", "◉"],
      ["claude-opus-5-5", "claude", "✻"],
      ["solo3d", "claude", "✻"],
      [null, "claude", "✻"],
    ];
    for (const [via, provider, mark] of table) {
      expect(agentProvider(via), String(via)).toBe(provider as never);
      expect(agentMark(via), String(via)).toBe(mark);
    }
    const target = await rows([
      agent({ who: "Codex" }),
      agent({ who: "gemini-3-pro", repo: "other" }),
      agent({ who: "claude-sonnet-5-0", repo: "third" }),
    ]);
    const tiles = [...target.querySelectorAll("[data-agent-presence]")].map(
      (row) => [
        row.getAttribute("data-agent-provider"),
        row.querySelector("[data-avatar]")?.textContent?.trim(),
        row
          .querySelector("[data-agent-tile]")
          ?.className.includes(
            AGENT_TILES[
              row.getAttribute(
                "data-agent-provider",
              ) as keyof typeof AGENT_TILES
            ].split(" ")[0]!,
          ),
      ],
    );
    expect(tiles).toEqual([
      ["codex", "◎", true],
      ["gemini", "✦", true],
      ["claude", "✻", true],
    ]);
  });

  test("agent dot shows listening; the row has no native title or Contexto disclosure", async () => {
    const target = await rows([
      agent(),
      agent({ who: "Codex", listening: false, seen_at: 5 }),
    ]);
    const list = [...target.querySelectorAll("[data-agent-presence]")];
    expect(
      list.map((row) =>
        row.querySelector("[data-status-dot]")?.getAttribute("data-status-dot"),
      ),
    ).toEqual(["listening", "idle"]);
    expect(
      list[0]!.querySelector("[data-status-dot]")!.className.split(/\s+/),
    ).toContain("bg-brand");
    expect(
      list[1]!.querySelector("[data-status-dot]")!.className.split(/\s+/),
    ).toContain("bg-muted-foreground");
    expect(target.querySelector("[title]") === null).toBe(true);
    expect(target.querySelector("details") === null).toBe(true);
    expect(list[1]!.textContent).toContain("5 min");
  });

  test("context bar: width is the percent, green, yellow from 60%, red from 80%", async () => {
    const { contextTone, compactTokens } =
      await import("../web/features/room-sidebar/model");
    expect([0, 59, 60, 79, 80, 100].map(contextTone)).toEqual([
      "ok",
      "ok",
      "mid",
      "mid",
      "hot",
      "hot",
    ]);
    expect([999, 180_400, 1_000_000, 1_250_000].map(compactTokens)).toEqual([
      "1k",
      "180k",
      "1M",
      "1.3M",
    ]);
    const cases: [number, number, string][] = [
      [30_000, 100_000, "text-brand"],
      [60_000, 100_000, "text-warning"],
      [80_000, 100_000, "text-destructive"],
      [250_000, 200_000, "text-destructive"],
    ];
    for (const [tokens, window, color] of cases) {
      const target = await rows([
        agent({ context: { tokens, window, at: 1, limits: null } }),
      ]);
      const bar = target.querySelector<HTMLElement>(
        "[data-agent-presence] [data-context-bar]",
      )!;
      const percent = Math.min(100, Math.round((tokens / window) * 100));
      // The Studio bar: a native progress inside, painted in the bar's current color.
      expect(bar.querySelector("progress")?.getAttribute("value")).toBe(
        String(percent),
      );
      expect(bar.querySelector("progress")?.getAttribute("max")).toBe("100");
      expect(bar.className.split(/\s+/)).toContain(`[&_progress]:${color}`);
      expect(
        target.querySelector("[data-agent-presence]")?.textContent,
      ).toContain(`${percent}%`);
      target.remove();
    }
    const none = await rows([agent()]);
    expect(none.querySelector("[data-context-bar]") === null).toBe(true);
  });

  test("hover card: title, repo and state, then context and the limits not yet reset", async () => {
    const now = Date.now() / 1000;
    const target = await rows([
      agent({
        context: {
          tokens: 180_000,
          window: 200_000,
          at: 1,
          limits: {
            five_hour: { p: 42, r: Math.round(now + 3600) },
            seven_day: { p: 12, r: Math.round(now - 60) },
          },
        },
      }),
    ]);
    const row = target.querySelector<HTMLElement>("[data-agent-presence]")!;
    await hover(row);
    const card = floating();
    expect(card !== null).toBe(true);
    expect(card!.querySelector("[data-hover-title]")?.textContent?.trim()).toBe(
      "Claude Opus 5.5 · Ana",
    );
    expect(card!.textContent).toContain("deco-chat · ouvindo esta sala agora");
    expect(
      [...card!.querySelectorAll("[data-hover-section]")].map((section) =>
        section.getAttribute("data-hover-section"),
      ),
    ).toEqual(["context", "five_hour"]);
    const context = card!.querySelector('[data-hover-section="context"]')!;
    expect(context.textContent).toContain("Contexto");
    expect(context.textContent).toContain("90% · 180k/200k");
    expect(context.querySelector("progress")?.getAttribute("value")).toBe("90");
    expect(
      context.querySelector("[data-slot=progress]")?.className.split(/\s+/),
    ).toContain("[&_progress]:text-destructive");
    const session = card!.querySelector('[data-hover-section="five_hour"]')!;
    expect(session.textContent).toContain("Sessão de 5h");
    expect(session.textContent).toMatch(/42% · reseta \d{2}:\d{2}/);
  });

  test("hover card: a tap toggles it on touch, Escape closes it, all-rooms label", async () => {
    const target = await rows([agent({ all_rooms: true })]);
    const row = target.querySelector<HTMLElement>("[data-agent-presence]")!;
    await tap(row);
    expect(floating()?.textContent).toContain("ouvindo todas as salas agora");
    await tap(row);
    expect(document.body.querySelector("[data-hover-card]") === null).toBe(
      true,
    );
    // A fresh row: bits ignores focus right after a touch pointer.
    const keyboard = (await rows([agent()])).querySelector<HTMLElement>(
      "[data-agent-presence]",
    )!;
    await hover(keyboard);
    expect(floating() !== null).toBe(true);
    document.activeElement!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await settle();
    expect(document.body.querySelector("[data-hover-card]") === null).toBe(
      true,
    );
  });

  test("rows on the page background use its ring and hover tint", async () => {
    const sidebar = (await rows([agent()])).querySelector(
      "[data-agent-presence]",
    )!;
    expect(sidebar.className.split(/\s+/)).toContain("hover:bg-sidebar-accent");
    expect(
      sidebar.querySelector("[data-status-dot]")!.className.split(/\s+/),
    ).toContain("ring-sidebar");
    const pane = (
      await rows([agent()], { surface: "background" })
    ).querySelector("[data-agent-presence]")!;
    expect(pane.className.split(/\s+/)).toContain("hover:bg-accent");
    expect(pane.className.split(/\s+/)).not.toContain("bg-sidebar-accent");
    expect(
      pane.querySelector("[data-status-dot]")!.className.split(/\s+/),
    ).toContain("ring-background");
  });

  test("hover card without context shows only who, repo and state", async () => {
    const target = await rows([
      agent({ listening: false, seen_at: 5, repo: null, who: "Codex" }),
    ]);
    await hover(target.querySelector<HTMLElement>("[data-agent-presence]")!);
    const card = floating()!;
    expect(card.querySelector("[data-hover-title]")?.textContent?.trim()).toBe(
      "Codex · Ana",
    );
    expect(card.textContent).toContain("visto há 5 min");
    expect(card.querySelectorAll("[data-hover-section]")).toHaveLength(0);
  });

  test("weekly limit shows its weekday; limits without context are not shown", async () => {
    const { contextSections } =
      await import("../web/features/room-sidebar/model");
    const now = Date.UTC(2026, 10, 16, 12) / 1000;
    const sections = contextSections(
      {
        tokens: 10_000,
        window: 200_000,
        at: 1,
        limits: { seven_day: { p: 70, r: now + 86_400 } },
      },
      vb.t,
      "en-US",
      now * 1000,
    );
    expect(sections.map((section) => section.key)).toEqual([
      "context",
      "seven_day",
    ]);
    expect(sections[1]!.detail).toMatch(
      /^70% · reseta [A-Z][a-z]{2} \d{2}:\d{2}/,
    );
    expect(contextSections(null, vb.t, "en-US")).toEqual([]);
  });

  test("person rows: a status dot on the avatar with an Online/Offline tooltip, no pill", async () => {
    const room: Room = {
      ...fixture(),
      me: "me@test",
      members: ["me@test", "on@test", "off@test", "wait@test"],
      online: ["on@test"],
      pending: ["wait@test"],
    };
    const target = document.createElement("div");
    document.body.append(target);
    const values = writable<Record<string, unknown>>({ room, vb });
    const component = People as unknown as Component<Record<string, unknown>>;
    const instance = flushSync(() =>
      mount(PeopleView, { target, props: { component, values } }),
    );
    active.push({
      destroy: () =>
        flushSync(() => {
          void unmount(instance);
        }),
    });
    const dot = (email: string) =>
      target
        .querySelector(`[data-person="${email}"] [data-status-dot]`)
        ?.getAttribute("data-status-dot") ?? null;
    expect(["me@test", "on@test", "off@test", "wait@test"].map(dot)).toEqual([
      "online",
      "online",
      "offline",
      null,
    ]);
    expect(
      target.querySelector('[data-person="on@test"] [data-status-dot]')!
        .className,
    ).toContain("ring-sidebar");
    // No online/offline text pill any more.
    expect(
      [...target.querySelectorAll("[data-person]")].some((row) =>
        /\b(online|offline)\b/.test(row.textContent ?? ""),
      ),
    ).toBe(false);
    const face = target.querySelector<HTMLElement>(
      '[data-person="off@test"] [data-presence]',
    )!;
    expect(face.hasAttribute("title")).toBe(false);
    expect(face.getAttribute("aria-label")).toBe("off@test · Offline");
    await hover(face);
    expect(floating()?.textContent?.trim()).toBe("Offline");
    face.blur();
    const on = target.querySelector<HTMLElement>(
      '[data-person="on@test"] [data-presence]',
    )!;
    await hover(on);
    expect(
      [...document.body.querySelectorAll("[data-tooltip-content]")].some(
        (tip) => tip.textContent?.trim() === "Online",
      ),
    ).toBe(true);
  });

  test("person avatar tooltip also opens with a tap on touch screens", async () => {
    const room: Room = {
      ...fixture(),
      me: "me@test",
      members: ["me@test", "off@test"],
      online: [],
    };
    const target = document.createElement("div");
    document.body.append(target);
    const values = writable<Record<string, unknown>>({ room, vb });
    const component = People as unknown as Component<Record<string, unknown>>;
    const instance = flushSync(() =>
      mount(PeopleView, { target, props: { component, values } }),
    );
    active.push({
      destroy: () =>
        flushSync(() => {
          void unmount(instance);
        }),
    });
    const face = target.querySelector<HTMLElement>(
      '[data-person="off@test"] [data-presence]',
    )!;
    await tap(face);
    expect(floating()?.textContent?.trim()).toBe("Offline");
    await tap(face);
    expect(document.body.querySelector("[data-tooltip-content]") === null).toBe(
      true,
    );
  });
});

// Imported after the DOM above is in place, like the components at the top.
const { default: IncomingCall } =
  await import("../web/features/call/IncomingCall.svelte");
const { default: CallPanel } =
  await import("../web/features/call/CallPanel.svelte");
const { default: CallControls } =
  await import("../web/features/call/CallControls.svelte");
const { default: CallStage } =
  await import("../web/features/call/CallStage.svelte");
const { createCallHub, setCallChannel, releaseCallChannel } =
  await import("../web/features/call/hub");
type CallChannel = import("../web/features/call/hub").CallChannel;
const { incomingRing } = await import("../web/features/call/ring");
describe("the call is the app's (web/features/call/hub.ts)", () => {
  // The microphone never answers here: the call stays "joining", which is enough to be the live call.
  function fakeHub() {
    const opened: string[] = [],
      closed: string[] = [];
    const api = {
      join: async () => "s-1",
      leave: async () => {},
      decline: async () => {},
    } as unknown as CallApi;
    const hub = createCallHub({
      api,
      connect: (room) => ({
        start: () => opened.push(room),
        dispose: () => closed.push(room),
        send: () => true,
      }),
    });
    return { hub, opened, closed };
  }
  const media = window.navigator.mediaDevices;
  afterEach(() => {
    Object.defineProperty(window.navigator, "mediaDevices", {
      value: media,
      configurable: true,
    });
    incomingRing.set(null);
  });
  function noMicrophoneYet() {
    Object.defineProperty(window.navigator, "mediaDevices", {
      value: { getUserMedia: () => new Promise(() => {}) },
      configurable: true,
    });
  }

  // Viktor, 2026-11-25: "everybody joined every call and is stuck in calls". A room that hears its call is on
  // never joins: only a click does.
  const inTheCall = [
    { email: "ana@x.test", session: "s-ana", tracks: ["mic"] },
    { email: "bia@x.test", session: "s-bia", tracks: ["mic"] },
  ];
  test("opening a room with a call on does not join it, nor does visiting several rooms with calls", () => {
    noMicrophoneYet();
    const { hub, opened } = fakeHub();
    for (const room of ["room-a", "room-b", "room-c", "dm-ana-me"]) {
      // What RoomScene does when the room opens and on every word of the room after.
      const call = hub.session(room, { title: () => room });
      for (let i = 0; i < 3; i++) call.setPeers(inTheCall, "me@x.test");
      expect(get(call.state).phase).toBe("idle");
      expect(get(hub.live)).toBeNull();
      hub.release(room, call);
    }
    expect(opened).toEqual([]);
  });

  test("the live call follows its room over the data flow's channel, not /ws/:id?call=1 (#794)", () => {
    noMicrophoneYet();
    const asked: { room: string; inCall: boolean }[] = [],
      sent: string[] = [];
    let events: Parameters<CallChannel>[1] | null = null;
    const mine: CallChannel = (room, heard, inCall) => {
      events = heard;
      asked.push({ room, inCall: inCall() });
      return {
        start: () => {},
        dispose: () => {},
        send: (command) => (sent.push(command.t), true),
      };
    };
    setCallChannel(mine);
    const OldSocket = globalThis.WebSocket;
    const sockets: string[] = [];
    globalThis.WebSocket = class {
      constructor(url: string) {
        sockets.push(url);
      }
    } as unknown as typeof WebSocket;
    try {
      const hub = createCallHub({
        api: {
          join: async () => "s-1",
          leave: async () => {},
          decline: async () => {},
        } as unknown as CallApi,
      });
      hub.setMe("me@x.test");
      const call = hub.session("room-a");
      call.join();
      expect(asked).toEqual([{ room: "room-a", inCall: false }]);
      expect(sockets).toEqual([]);
      // The room's word on the call reaches the session through the channel.
      events!.onEvent({ t: "call", call: inTheCall });
      expect(get(call.state).others).toBe(2);
      call.leave();
    } finally {
      releaseCallChannel(mine);
      globalThis.WebSocket = OldSocket;
    }
  });

  test("only a click joins: the top bar's green phone joins the room's call that is on", async () => {
    noMicrophoneYet();
    const { hub, opened } = fakeHub();
    const call = hub.session("room-a", { title: () => "Sala A" });
    call.setPeers(inTheCall, "me@x.test");
    const target = document.createElement("div");
    document.body.append(target);
    let stage = 0;
    const instance = flushSync(() =>
      mount(CallControls, {
        target,
        props: {
          call,
          peers: inTheCall,
          name: (email: string) => email.split("@")[0]!,
          onopen: () => stage++,
          t: (text: string) => text,
        },
      }),
    );
    try {
      expect(get(call.state).phase).toBe("idle");
      target.querySelector<HTMLElement>("[data-call-start]")!.click();
      flushSync();
      expect(get(call.state).phase).toBe("joining");
      expect(get(hub.live)?.room).toBe("room-a");
      expect(opened).toEqual(["room-a"]);
      // In the call, the same phone opens the stage: no second join.
      target.querySelector<HTMLElement>("[data-call-start]")!.click();
      expect(stage).toBe(1);
    } finally {
      await unmount(instance);
      target.remove();
    }
  });

  test("right-click on a person's tile: Silenciar pra mim, in the stage's dark colors, marks the tile, and toggles back", async () => {
    const view = writable({
      phase: "in" as const,
      muted: false,
      sharing: false,
      screens: {},
      cams: {},
      camera: false,
      ownCam: null,
      watching: "",
      speaking: [] as string[],
      own: null,
      error: "" as const,
      limit: false,
      notice: "" as const,
      silenced: [] as string[],
    });
    const toggled: string[] = [];
    const call = {
      state: { subscribe: view.subscribe },
      toggleSilence(email: string) {
        toggled.push(email);
        view.update((v) => ({
          ...v,
          silenced: v.silenced.includes(email)
            ? v.silenced.filter((one) => one !== email)
            : [...v.silenced, email],
        }));
      },
    } as unknown as ComponentProps<typeof CallStage>["call"];
    const room = {
      me: "me@x.test",
      names: { "me@x.test": "Eu", "ana@x.test": "Ana" },
      call: [
        { email: "me@x.test", session: "s-me", tracks: ["mic"] },
        inTheCall[0]!,
      ],
      handles: {},
      book: { title: "Sala" },
    } as unknown as Room;
    let closed = 0;
    const target = document.createElement("div");
    document.body.append(target);
    const instance = flushSync(() =>
      mount(CallStage, {
        target,
        props: {
          room,
          call,
          send: () => true,
          open: () => {},
          avatar: () => null,
          fill: true,
          staged: true,
          chatHidden: false,
          onchat: () => {},
          onclose: () => closed++,
          t: (text: string, vars?: Record<string, string | number>) =>
            text.replace(/\{(\w+)\}/g, (_, key) => String(vars?.[key] ?? "")),
        },
      }),
    );
    const menuOf = async (label: string) => {
      const tile = [
        ...target.querySelectorAll<HTMLElement>("[data-call-tile]"),
      ].find((one) => one.getAttribute("aria-label")?.includes(label))!;
      tile.dispatchEvent(
        new window.MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          clientX: 10,
          clientY: 10,
        }),
      );
      flushSync();
      await new Promise((resolve) => setTimeout(resolve, 0));
      flushSync();
      return tile;
    };
    try {
      // My own tile has no menu: there is nothing to silence for me.
      await menuOf("Eu");
      expect(document.body.querySelector("[data-call-tile-menu]")).toBeNull();
      const ana = await menuOf("Ana");
      const menu = document.body.querySelector<HTMLElement>(
        "[data-call-tile-menu]",
      )!;
      expect(menu).not.toBeNull();
      // The stage's dark surface, not the app's light menu.
      expect(menu.className).toContain("dark");
      expect(menu.className).toContain("bg-call-stage");
      const item = menu.querySelector<HTMLElement>("[data-call-silence]")!;
      expect(item.textContent).toContain("Silenciar pra mim");
      // A speaker that goes quiet, not the microphone (which would mean muting her for everyone).
      expect(item.querySelector("use")?.getAttribute("href")).toContain(
        "volume-x",
      );
      item.click();
      flushSync();
      expect(toggled).toEqual(["ana@x.test"]);
      expect(ana.querySelector("[data-call-silenced]")).not.toBeNull();
      await menuOf("Ana");
      const again = document.body.querySelector<HTMLElement>(
        "[data-call-silence]",
      )!;
      expect(again.textContent).toContain("Ouvir de novo");
      again.click();
      flushSync();
      expect(ana.querySelector("[data-call-silenced]")).toBeNull();
      // The stage's way back to the chat: the call goes on.
      target.querySelector<HTMLElement>("[data-call-close]")!.click();
      expect(closed).toBe(1);
    } finally {
      await unmount(instance);
      target.remove();
    }
  });

  test("Atender from another room joins the DM's call, goes to the DM and clears the ring, in one click", async () => {
    noMicrophoneYet();
    const { hub, opened } = fakeHub();
    const went: string[] = [];
    const target = document.createElement("div");
    document.body.append(target);
    const instance = flushSync(() =>
      mount(IncomingCall, {
        target,
        props: {
          current: "otherroom1",
          navigate: (path: string) => went.push(path),
          chime: () => {},
          t: (text: string) => text,
          hub,
        },
      }),
    );
    try {
      flushSync(() =>
        incomingRing.set({
          book: "dm-ana-bia",
          from: "ana@x.test",
          name: "Ana",
          avatar: null,
          until: Date.now() + 30_000,
        }),
      );
      target.querySelector<HTMLElement>("[data-ring-answer]")!.click();
      flushSync();
      expect(went).toEqual(["/b/dm-ana-bia"]);
      expect(get(incomingRing)).toBeNull();
      expect(target.querySelector("[data-incoming-call]")).toBeNull();
      // The DM's view, when it mounts, gets the call that is on: it opens the stage (RoomScene: in the call).
      const live = get(hub.live);
      expect(live?.room).toBe("dm-ana-bia");
      expect(live?.title).toBe("Ana");
      expect(hub.session("dm-ana-bia")).toBe(live!.session);
      expect(get(live!.session.state).phase).toBe("joining");
      expect(opened).toEqual(["dm-ana-bia"]);
    } finally {
      await unmount(instance);
      target.remove();
    }
  });

  test("a DM's ring plays the chime also when that DM is the room open (no card, the chat shows the ring)", async () => {
    noMicrophoneYet();
    const { hub } = fakeHub();
    let chimes = 0;
    const target = document.createElement("div");
    document.body.append(target);
    const instance = flushSync(() =>
      mount(IncomingCall, {
        target,
        props: {
          current: "dm-ana-bia",
          navigate: () => {},
          chime: () => chimes++,
          t: (text: string) => text,
          hub,
        },
      }),
    );
    try {
      flushSync(() =>
        incomingRing.set({
          book: "dm-ana-bia",
          from: "ana@x.test",
          name: "Ana",
          avatar: null,
          until: Date.now() + 30_000,
        }),
      );
      expect(chimes).toBe(1);
      expect(target.querySelector("[data-incoming-call]")).toBeNull();
    } finally {
      incomingRing.set(null);
      await unmount(instance);
      target.remove();
    }
  });

  test("the call goes on when its room's view closes, its panel shows elsewhere, and only the hang-up ends it", async () => {
    noMicrophoneYet();
    const { hub, closed } = fakeHub();
    const call = hub.session("room-a", { title: () => "Sala A" });
    call.join();
    // Going to another room: the room's view lets go of its session, the call stays.
    hub.release("room-a", call);
    expect(get(hub.live)?.session).toBe(call);
    expect(hub.busyElsewhere("room-b")).toBe(true);
    // A room I only open (not in its call) is forgotten when its view closes.
    const other = hub.session("room-b");
    hub.release("room-b", other);
    expect(hub.session("room-b")).not.toBe(other);
    // The panel on another screen: the call's room and its controls.
    const target = document.createElement("div");
    document.body.append(target);
    let opened = 0;
    const instance = flushSync(() =>
      mount(CallPanel, {
        target,
        props: {
          call,
          title: get(hub.live)!.title,
          onopen: () => opened++,
          oncamera: () => {},
          t: (text: string) => text,
        },
      }),
    );
    try {
      expect(target.querySelector("[data-call-panel]")?.textContent).toContain(
        "Sala A",
      );
      target.querySelector<HTMLElement>("[data-call-panel-open]")!.click();
      expect(opened).toBe(1);
      target.querySelector<HTMLElement>("[data-call-panel-leave]")!.click();
      flushSync();
      expect(get(hub.live)).toBeNull();
      expect(closed).toEqual(["room-a"]);
      expect(target.querySelector("[data-call-panel]")).toBeNull();
      // Released and idle: the next view of the room gets a fresh session.
      expect(hub.session("room-a")).not.toBe(call);
    } finally {
      await unmount(instance);
      target.remove();
    }
  });
});

describe("Equipe (mock B v3): agent chip, agents card, remove, Conectar agent", () => {
  test("one row per person with one agent chip, no switch, the old closed section gone; the agents card; remove on hover; Conectar opens the modal", async () => {
    const { default: Harness } = await import("./team-pane-harness.svelte");
    const now = Date.now();
    const room: Room = {
      ...fixture(),
      online: ["you@test"],
      names: { "you@test": "Cecilia" },
      // A fresh "doing" ack of your @claude: it is working (amber).
      acks: [
        {
          msg_id: 1,
          email: "me@test",
          who: "claude-opus-5-5",
          status: "doing",
          ts: now,
          note: null,
          name: "claude",
          kind: "claude",
          agent_id: "a_claude",
        },
      ],
    };
    const process = (
      id: string,
      email: string,
      name: string,
      agent: string | null,
    ) => ({
      id,
      email,
      name,
      agent,
      who: "claude-opus-5-5",
      repo: null,
      listening: true,
      all_rooms: false,
      seen_at: now,
      context: { tokens: 36, window: 200, at: now, limits: null },
    });
    const row = (
      id: string,
      name: string,
      kind: "claude" | "codex",
      on: boolean,
    ) => ({
      id,
      name,
      kind,
      machine: "m1",
      machine_name: "Mac de teste",
      managed: true,
      online: true,
      on,
      listening: on,
      process: on ? "s1" : null,
    });
    const presence = {
      mine: [
        row("a_claude", "claude", "claude", true),
        row("a_codex", "codex", "codex", false),
      ],
      machines: [],
      agents: [
        process("s1", "me@test", "claude", "a_claude"),
        process("s2", "you@test", "claude", null),
      ],
      sandboxes: [],
    };
    const sidebar = {
      room,
      thread: "main",
      vb: { ...vb, name: (email: string) => email.split("@")[0]! },
      presence,
      locale: "en-US",
    } as unknown as SidebarProps;
    const deliveries: [unknown, boolean][] = [];
    const owner = {
      account: "me@test",
      roomId: "room1",
      current: () => true,
      delivery: async (target: unknown, on: boolean) => {
        deliveries.push([target, on]);
      },
      state: writable({
        data: {
          claude_on: true,
          sandboxes: [],
          agents: presence.agents,
          machines: [],
          mine: presence.mine,
        },
        now,
        askedAt: 0,
        hasAgent: true,
      }),
    } as unknown as ComponentProps<
      typeof import("../web/features/agents/AgentFoot.svelte").default
    >["owner"];
    const target = document.createElement("div");
    document.body.append(target);
    const instance = flushSync(() =>
      mount(Harness, { target, props: { sidebar, owner } }),
    );
    active.push({
      destroy: () =>
        flushSync(() => {
          void unmount(instance);
        }),
    });
    flushSync();
    await tick();
    // One chip per person: the lead agent (the most active), its dot, and "+N" for the others.
    const states = (email: string) =>
      [
        ...target.querySelectorAll(
          `[data-team-marks="${email}"] [data-team-chip]`,
        ),
      ].map((chip) => [
        chip.getAttribute("data-agent-provider"),
        chip.getAttribute("data-team-mark"),
        chip.getAttribute("data-team-chip-more"),
        chip.querySelectorAll("[data-team-mark-dot]").length,
      ]);
    // You first, "você", your chip like everyone's: claude working leads, +1 (codex off). Cecilia's claude listening.
    const people = [...target.querySelectorAll("[data-person]")].map((el) =>
      el.getAttribute("data-person"),
    );
    expect(people).toEqual(["me@test", "you@test"]);
    expect(
      target
        .querySelector('[data-person="me@test"] [data-person-you]')
        ?.textContent?.trim(),
    ).toBe("você");
    expect(states("me@test")).toEqual([["claude", "working", "1", 1]]);
    expect(
      target
        .querySelector('[data-person="me@test"] [data-team-chip]')
        ?.textContent?.trim(),
    ).toBe("✻+1");
    expect(states("you@test")).toEqual([["claude", "listening", null, 1]]);
    // Remove: a direct user-minus button with "Remove from room", its place kept on every row; never on your own.
    expect(
      target.querySelector('[data-person="me@test"] [data-remove]'),
    ).toBeNull();
    expect(
      target.querySelector('[data-person="me@test"] [data-remove-slot]'),
    ).not.toBeNull();
    const remove = target.querySelector<HTMLElement>(
      '[data-person="you@test"] [data-remove]',
    )!;
    expect(remove.getAttribute("aria-label")).toBe("Remover da sala");
    expect(remove.classList.contains("invisible")).toBe(true);
    expect(remove.querySelector("use")?.getAttribute("href")).toContain(
      "user-minus-01",
    );
    expect(target.querySelector("[data-person-menu]")).toBeNull();
    // No switch of an agent, no old rows with bars and @chips, no closed "Fila, setup e agents na nuvem".
    expect(
      target.querySelectorAll('[role="switch"]:not([data-people-access] *)')
        .length,
    ).toBe(0);
    expect(
      target.querySelector(
        "[data-agent-presence], [data-context-bar], [data-agent-role], [data-agent-name]",
      ),
    ).toBeNull();
    expect(
      target.querySelector(
        "[data-team-more], [data-agents], [data-agent-foot='team']",
      ),
    ).toBeNull();
    // The email waits for a hover.
    expect(
      target
        .querySelector('[data-person="you@test"] [data-person-email]')
        ?.classList.contains("hidden"),
    ).toBe(true);
    // Under your row, only "Conectar agent".
    const mine = target.querySelector("[data-team-mine]")!;
    expect(
      [...mine.querySelectorAll("button")].map((b) => b.textContent?.trim()),
    ).toEqual(["Connect agent"]);
    // The agents card of Cecilia: "Cecilia's agents · 1", the lead with @name, its client, status, model and context.
    const mark = target.querySelector<HTMLElement>(
      '[data-team-marks="you@test"] [data-team-chip]',
    )!;
    mark.focus();
    await tick();
    flushSync();
    await new Promise((resolve) => setTimeout(resolve, 200));
    flushSync();
    const card = document.body.querySelector<HTMLElement>("[data-hover-card]");
    expect(card).not.toBeNull();
    const text = card!.textContent ?? "";
    for (const part of [
      "Cecilia's agents",
      "@claude",
      "Claude Code",
      "listening",
      "Opus 5.5",
      "18%",
    ])
      expect(text, part).toContain(part);
    // Another person's agent has no plan usage (AgentCard's rule: your own agents only).
    expect(card!.querySelector("[data-agent-usage]")).toBeNull();
    mark.blur();
    flushSync();
    await new Promise((resolve) => setTimeout(resolve, 200));
    flushSync();
    // Your chip's card: the working claude leads, codex is compact; no "Doing now" box.
    const own = target.querySelector<HTMLElement>(
      '[data-team-marks="me@test"] [data-team-chip]',
    )!;
    own.focus();
    await tick();
    flushSync();
    await new Promise((resolve) => setTimeout(resolve, 200));
    flushSync();
    const ownCard = [
      ...document.body.querySelectorAll<HTMLElement>("[data-team-agents-card]"),
    ].at(-1)!;
    expect(
      ownCard.querySelector("[data-team-agent-lead] [data-team-agent-name]")
        ?.textContent,
    ).toBe("@claude");
    expect(
      [
        ...ownCard.querySelectorAll("[data-team-agent] [data-team-agent-name]"),
      ].map((el) => el.textContent),
    ).toEqual(["@codex"]);
    expect(ownCard.textContent).not.toContain("Doing now");
    expect(ownCard.querySelector("[data-agent-task]")).toBeNull();
    own.blur();
    // A click on your row opens your agents with their switches (mock v4): the same rows and switch as "Seus agents".
    expect(document.body.querySelector("[data-agent-mine]")).toBeNull();
    const self = target.querySelector<HTMLElement>('[data-person="me@test"]')!;
    expect(self.hasAttribute("data-self-row")).toBe(true);
    expect(
      target
        .querySelector('[data-person="you@test"]')!
        .hasAttribute("data-self-row"),
    ).toBe(false);
    expect(
      self.querySelector('[data-self-agents="hint"]')?.textContent?.trim(),
    ).toBe("Your agents");
    self.click();
    flushSync();
    await tick();
    const panel = document.body.querySelector<HTMLElement>("[data-agent-mine]");
    expect(panel).not.toBeNull();
    expect(panel!.querySelector("h3")?.textContent?.trim()).toBe("Your agents");
    expect(panel!.textContent).toContain("#Room · only changes here");
    const switches = [
      ...panel!.querySelectorAll<HTMLElement>('[role="switch"]'),
    ];
    expect(switches.length).toBe(2);
    switches[1]!.click();
    for (let i = 0; i < 5 && !deliveries.length; i++) {
      flushSync();
      await tick();
    }
    expect(deliveries).toEqual([[{ agent: "a_codex" }, true]]);
    // Its "Conectar agent" closes it and opens the existing modal (the same as the row under yours), with its three
    // ways and no "Outras formas".
    expect(document.body.querySelector("[data-agent-wizard]")).toBeNull();
    panel!.querySelector<HTMLButtonElement>("[data-agent-new]")!.click();
    flushSync();
    await tick();
    expect(document.body.querySelector("[data-agent-mine]")).toBeNull();
    const wizard = document.body.querySelector("[data-agent-wizard]");
    expect(wizard).not.toBeNull();
    expect(
      [...wizard!.querySelectorAll("[data-agent-setup]")].map((el) =>
        el.getAttribute("data-agent-setup"),
      ),
    ).toEqual(["computer", "sandbox", "once"]);
    expect(wizard!.querySelector("[data-agent-more]")).toBeNull();
    expect(
      wizard!.querySelector("[data-agent-windows]")?.getAttribute("href"),
    ).toBe("/download");
  });
  test("on a phone: ⋮ with the row's two actions in place of the remove button, and the chip opens the card as a sheet", async () => {
    const { default: Harness } = await import("./team-pane-harness.svelte");
    const now = Date.now();
    const room: Room = {
      ...fixture(),
      online: ["you@test"],
      names: { "you@test": "Cecilia" },
    };
    const agent = (id: string, name: string) => ({
      id,
      email: "you@test",
      name,
      agent: null,
      who: "claude-opus-5-5",
      repo: null,
      listening: true,
      all_rooms: false,
      seen_at: now,
      context: null,
    });
    const presence = {
      mine: [],
      machines: [],
      agents: [agent("s1", "claude"), agent("s2", "claude-2")],
      sandboxes: [],
    };
    const sidebar = {
      room,
      thread: "main",
      vb: { ...vb, name: (email: string) => email.split("@")[0]! },
      presence,
      locale: "en-US",
      appNavigation: { controller: { callbacks: { connect: async () => {} } } },
    } as unknown as SidebarProps;
    const owner = {
      account: "me@test",
      roomId: "room1",
      current: () => true,
      delivery: async () => {},
      state: writable({
        data: {
          claude_on: true,
          sandboxes: [],
          agents: [],
          machines: [],
          mine: [],
        },
        now,
        askedAt: 0,
        hasAgent: false,
      }),
    } as unknown as ComponentProps<
      typeof import("../web/features/agents/AgentFoot.svelte").default
    >["owner"];
    const target = document.createElement("div");
    document.body.append(target);
    const instance = flushSync(() =>
      mount(Harness, { target, props: { sidebar, owner, phone: true } }),
    );
    active.push({
      destroy: () =>
        flushSync(() => {
          void unmount(instance);
        }),
    });
    flushSync();
    await tick();
    expect(
      target.querySelector("[data-remove-slot], [data-remove]"),
    ).toBeNull();
    expect(
      target.querySelector('[data-person="me@test"] [data-person-menu]'),
    ).toBeNull();
    expect(
      target.querySelector('[data-person="you@test"] [data-person-menu]'),
    ).not.toBeNull();
    const chip = target.querySelector<HTMLElement>(
      '[data-team-marks="you@test"] [data-team-chip]',
    )!;
    expect(chip.getAttribute("data-team-chip-more")).toBe("1");
    chip.click();
    flushSync();
    await tick();
    const sheet = document.body.querySelector<HTMLElement>(
      '[data-team-agents-sheet="you@test"]',
    );
    expect(sheet).not.toBeNull();
    expect(sheet!.querySelector("h2")?.textContent).toContain(
      "Cecilia's agents",
    );
    expect(sheet!.querySelectorAll("[data-team-agent-name]").length).toBe(2);
  });
});
