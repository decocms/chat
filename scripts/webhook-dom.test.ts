// Webhooks (web/features/hooks): a message from a webhook shows its own name, a "Webhook" badge and a plain tile, never
// the person-owned-agent look; the thread's Webhooks dialog lists, creates, rotates and revokes against a fake server.
// Run with: bun test --conditions=browser scripts/webhook-dom.test.ts
import { afterEach, expect, test } from "bun:test";
import { plugin } from "bun";
import { readFileSync } from "node:fs";
import { compile, compileModule } from "svelte/compiler";
import { Window as HappyDOMWindow } from "happy-dom";
import type { Room } from "../web/app/roomStore";
import type { ChatBridge, ChatProps } from "../web/app/chatTypes";
import type { CommandOutcome } from "../shared/commands";
import type { Message } from "../shared/room";
import { isWebhook } from "../web/features/chat/model";
import { createHooksApi } from "../web/features/hooks/api";
import { fakeHooksFetch } from "../web/features/hooks/fake";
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
  name: "call-notes-components",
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
const { flushSync, tick, unmount } = await import("svelte");
const { mountView } = await import("./ui-panel-mount");

const UID = "0123456789abcdef0123456789";
const AGENT = "a_00000000000000000000000000000001";
// The profile the card loads (GET /auth/profile/:who).
globalThis.fetch = (async () =>
  new Response(
    JSON.stringify({
      handle: "you",
      name: "You Person",
      avatar: null,
      public: false,
      self: false,
      since: 0,
      stats: { tokens: 0, messages: 0, deploys: 0, limitsHit: 0 },
      days: [],
      badges: [],
    }),
    { headers: { "content-type": "application/json" } },
  )) as unknown as typeof fetch;

const vb = (agentName: string): ChatBridge => ({
  t: (s, vars) =>
    s.replace(/\{(\w+)\}/g, (_, key) => String(vars?.[key] ?? "")),
  name: (email) => (email === "you@test" ? "You" : email),
  avatarVersion: () => undefined,
  ago: () => "agora",
  hhmm: () => "15:36",
  waiting: () => false,
  locale: "en-US",
  agentsById: {
    [AGENT]: { name: agentName, email: "you@test", full: `you-${agentName}` },
  },
});
const message = (id: number, text: string): Message => ({
  id,
  thread: "main",
  author: "you@test",
  ts: 1_000 + id,
  text,
});
const room = (messages: Message[]): Room => ({
  id: "r",
  me: "me@test",
  book: { title: "Sala", owner: "me@test" },
  members: ["me@test", "you@test"],
  names: { "you@test": "You" },
  handles: { "me@test": "me", "you@test": "you" },
  uids: { "you@test": UID },
  online: [],
  messages,
  typing: {},
  suggestions: [],
  epics: [],
});

const active: { destroy(): void }[] = [];
const dms: string[] = [];
const navigated: number[] = [];
afterEach(() => {
  for (const view of active.splice(0)) view.destroy();
  dms.length = 0;
  navigated.length = 0;
  document.body.innerHTML = "";
});
async function settle() {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
    flushSync();
    await tick();
  }
}
function render(r: Room, bridge: ChatBridge) {
  const target = document.createElement("div");
  document.body.append(target);
  const props: ChatProps = {
    room: r,
    thread: "main",
    list: r.messages,
    more: false,
    replyCount: 0,
    vb: bridge,
    actions: {
      request: async (): Promise<CommandOutcome> => ({ ok: true }),
      draftReply: () => {},
      reply: () => {},
      navigate: (id: number) => void navigated.push(id),
      openFile: () => {},
      openPerson: (email: string) => void dms.push(email),
    },
    onloadolder: () => {},
  };
  const view = mountView("chat", target, props);
  active.push(view);
  return {
    target,
    update: (bridgeNext: ChatBridge) =>
      view.update({ ...props, vb: bridgeNext }),
  };
}

const hook = (id: number, name: string, text: string): Message => ({
  ...message(id, text),
  kind: "agent",
  agent_name: name,
  agent_kind: "webhook",
});
const row = (target: HTMLElement, id: number) =>
  target.querySelector(`[data-chat-message='${id}']`)!;

test("a webhook message shows its name, the Webhook badge and a plain tile", async () => {
  const h = render(
    room([
      hook(1, "Financeiro", "Pagamento #4821 conciliado"),
      hook(2, "Bahia", "Caixa fechado"),
      { ...message(3, "obrigado"), kind: "agent", agent_name: "claude" },
    ]),
    vb("claude"),
  );
  await settle();
  for (const [id, name] of [
    [1, "Financeiro"],
    [2, "Bahia"],
  ] as const) {
    const m = row(h.target, id);
    // Its own name, not "<name> de You".
    expect(m.querySelector("[data-message-author]")?.textContent).toBe(name);
    expect(m.querySelector("[data-webhook-mark]")?.textContent).toBe("Webhook");
    expect(m.querySelector('[data-avatar="webhook"]')).not.toBeNull();
    expect(m.querySelector('[data-avatar="person"]')).toBeNull();
  }
  // A person's own agent keeps its look and gets no badge.
  const agent = row(h.target, 3);
  expect(agent.querySelector("[data-webhook-mark]")).toBeNull();
  expect(agent.querySelector("[data-message-author]")?.textContent).toBe(
    "claude de You",
  );
});

test("the marker is the message's agent_kind", () => {
  expect(isWebhook({ agent_kind: "webhook" })).toBe(true);
  expect(isWebhook({ agent_kind: "claude" })).toBe(false);
  expect(isWebhook({})).toBe(false);
});

const url = (id: string) => `https://chat.example.test/hooks/${id}/secret`;
const seed = [
  {
    id: "wh_1",
    name: "Financeiro",
    thread: "t",
    url: url("wh_1"),
    avatar_url: null,
    created_by: "me@test",
    created_at: 1_000,
    last_used_at: null,
  },
];
async function hooksDialog(fake = fakeHooksFetch(seed)) {
  const { mount } = await import("svelte");
  const { default: HooksDialog } =
    await import("../web/features/hooks/HooksDialog.svelte");
  const view = mount(HooksDialog, {
    target: document.body,
    props: {
      open: true,
      roomId: "r",
      thread: "t",
      t: vb("claude").t,
      ago: () => "há 1 min",
      api: createHooksApi("r", "t", fake),
    },
  });
  active.push({ destroy: () => void unmount(view) });
  await settle();
  return document.body;
}
const q = (sel: string) => document.body.querySelector<HTMLElement>(sel)!;

test("the dialog lists the thread's webhooks with a visible URL and the warning", async () => {
  await hooksDialog();
  expect(q("[data-hook=wh_1]").textContent).toContain("Financeiro");
  expect(q("[data-hook=wh_1]").textContent).toContain("nunca usado");
  expect(q("[data-hook=wh_1] [data-hook-url]").textContent).toBe(url("wh_1"));
  expect(q("[data-hooks-warning]").textContent).toContain("Qualquer pessoa");
  expect(q("[data-hook-copy=wh_1]")).not.toBeNull();
});

test("an empty thread shows the empty state; creating adds a webhook with its URL", async () => {
  await hooksDialog(fakeHooksFetch([]));
  expect(q("[data-hooks]").textContent).toContain("Nenhum webhook ainda");
  const input = q("#hook-name") as HTMLInputElement;
  input.value = "Bahia";
  input.dispatchEvent(new window.Event("input", { bubbles: true }));
  q("[data-hook-create]").dispatchEvent(
    new window.Event("submit", { bubbles: true, cancelable: true }),
  );
  await settle();
  expect(q("[data-hook]").textContent).toContain("Bahia");
  expect(q("[data-hook] [data-hook-url]").textContent).toMatch(
    /^https:\/\/chat\.example\.test\/hooks\/wh_1\//,
  );
});

test("revoke asks first and then removes the webhook", async () => {
  const calls: string[] = [];
  const fake = fakeHooksFetch(seed);
  await hooksDialog(async (input, init) => {
    calls.push(
      `${init?.method ?? "GET"} ${new URL(String(input), "http://x").pathname}`,
    );
    return fake(input, init);
  });
  q("[data-hook-revoke=wh_1]").click();
  await settle();
  expect(calls).not.toContain("DELETE /api/books/r/threads/t/hooks/wh_1");
  const confirm = [...document.body.querySelectorAll("button")].find(
    (b) =>
      b.textContent?.trim() === "Revogar" && b.closest("[role=alertdialog]"),
  )!;
  confirm.click();
  await settle();
  expect(calls).toContain("DELETE /api/books/r/threads/t/hooks/wh_1");
  expect(document.body.querySelector("[data-hook=wh_1]")).toBeNull();
});

test("rotate asks first and shows the new URL", async () => {
  await hooksDialog();
  q("[data-hook-rotate=wh_1]").click();
  await settle();
  const confirm = [...document.body.querySelectorAll("button")].find(
    (b) => b.textContent?.trim() === "Girar" && b.closest("[role=alertdialog]"),
  )!;
  confirm.click();
  await settle();
  const next = q("[data-hook=wh_1] [data-hook-url]").textContent;
  expect(next).toMatch(/\/hooks\/wh_1\//);
  expect(next).not.toBe(url("wh_1"));
});

URL.createObjectURL = () => "blob:test";
URL.revokeObjectURL = () => {};
const chooseFile = async (selector: string, file: File) => {
  const input = q("[data-hook-file]") as HTMLInputElement;
  q(selector).click();
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  input.dispatchEvent(new window.Event("change", { bubbles: true }));
  await settle();
};
const png = (size = 10) =>
  new window.File([new Uint8Array(size)], "a.png", { type: "image/png" });

test("rename saves the new name; an image is set from the row and removed again", async () => {
  await hooksDialog();
  q("[data-hook-rename=wh_1]").click();
  await settle();
  const input = q("[data-hook-rename-input]") as HTMLInputElement;
  input.value = "Contas a pagar";
  input.dispatchEvent(new window.Event("input", { bubbles: true }));
  input.form!.dispatchEvent(
    new window.Event("submit", { bubbles: true, cancelable: true }),
  );
  await settle();
  expect(q("[data-hook=wh_1]").textContent).toContain("Contas a pagar");
  expect(document.body.querySelector("[data-hook-avatar]")).toBeNull();
  await chooseFile("[data-hook-image=wh_1]", png());
  expect(q("[data-hook-avatar]").getAttribute("src")).toContain(
    "/hook-avatar/wh_1",
  );
  q("[data-hook-image-remove=wh_1]").click();
  await settle();
  expect(document.body.querySelector("[data-hook-avatar]")).toBeNull();
});

test("a picture over 256 KB or of another type is refused with a kind message, before the upload", async () => {
  const calls: string[] = [];
  const fake = fakeHooksFetch(seed);
  await hooksDialog(async (input, init) => {
    calls.push(init?.method ?? "GET");
    return fake(input, init);
  });
  await chooseFile("[data-hook-image=wh_1]", png(256_001));
  expect(q("[data-hooks]").textContent).toContain("256 KB");
  await chooseFile(
    "[data-hook-image=wh_1]",
    new window.File(["x"], "a.gif", { type: "image/gif" }),
  );
  expect(q("[data-hooks]").textContent).toContain("PNG, JPEG ou WebP");
  expect(calls).toEqual(["GET"]);
});

test("a picked image is sent after the webhook is made", async () => {
  await hooksDialog(fakeHooksFetch([]));
  const input = q("#hook-name") as HTMLInputElement;
  input.value = "Loja";
  input.dispatchEvent(new window.Event("input", { bubbles: true }));
  await chooseFile("[data-hook-pick]", png());
  q("[data-hook-create]").dispatchEvent(
    new window.Event("submit", { bubbles: true, cancelable: true }),
  );
  await settle();
  expect(q("[data-hook] [data-hook-avatar]")).not.toBeNull();
});

test("a webhook message draws the bot's picture from its id, and keeps the tile when there is none", async () => {
  const h = render(
    room([{ ...hook(1, "Financeiro", "oi"), agent_id: "a_bot" }]),
    vb("claude"),
  );
  await settle();
  const img = row(h.target, 1).querySelector("[data-webhook-picture]")!;
  expect(img.getAttribute("src")).toBe("/api/books/r/hook-avatar/a_bot");
  img.dispatchEvent(new window.Event("error"));
  await settle();
  expect(row(h.target, 1).querySelector("[data-webhook-picture]")).toBeNull();
  expect(
    row(h.target, 1).querySelector('[data-avatar="webhook"]'),
  ).not.toBeNull();
});
