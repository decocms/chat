// The call's own lines (a message by "ai" with tag recorder, shared/call.ts CALL_NOTE_TAG: the recording's summary,
// the recorder's notices, a transcript line whose speaker is not one person of the call) in the real Chat, compiled and
// run in Happy DOM: they show as the call's (a phone and "Call"), never with chat's name or cube. chat's own lines
// keep both.
// Run with: bun test --conditions=browser scripts/call-notes-dom.test.ts
import { afterEach, expect, test } from "bun:test";
import { plugin } from "bun";
import { readFileSync } from "node:fs";
import { compile, compileModule } from "svelte/compiler";
import { Window as HappyDOMWindow } from "happy-dom";
import type { Room } from "../web/app/roomStore";
import type { ChatBridge, ChatProps } from "../web/app/chatTypes";
import type { CommandOutcome } from "../shared/commands";
import type { Message } from "../shared/room";
import { agentUrl, personUrl } from "../shared/inline/urls";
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
const { flushSync, tick } = await import("svelte");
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

const ai = (
  id: number,
  text: string,
  extra: Partial<Message> = {},
): Message => ({
  ...message(id, text),
  author: "ai",
  ...extra,
});
const row = (target: HTMLElement, id: number) =>
  target.querySelector(`[data-chat-message='${id}']`)!;

test("the recording's summary and an unattributed transcript line show as the call's, not as chat", async () => {
  const h = render(
    room([
      message(1, "bom dia"),
      ai(
        2,
        "**Call gravada** · 3 min\n\nGravação: https://recording.example/r/1",
        {
          tag: "recorder",
        },
      ),
      ai(3, "**Somebody**: a line nobody in the call said", {
        tag: "recorder",
        kind: "transcript",
      }),
    ]),
    vb("claude"),
  );
  await settle();
  for (const id of [2, 3]) {
    const m = row(h.target, id);
    expect(m.querySelector("[data-message-author]")?.textContent).toBe("Call");
    expect(m.querySelector("[data-call-note-avatar]")).not.toBeNull();
    expect(m.querySelector('[data-avatar="chat"]')).toBeNull();
    expect(m.textContent).not.toContain("@chat");
  }
  expect(row(h.target, 2).textContent).toContain(
    "https://recording.example/r/1",
  );
  // Said aloud: still marked as the transcript.
  expect(
    row(h.target, 3).querySelector("[data-transcript-mark]"),
  ).not.toBeNull();
});

test("a reply to a call line quotes it as the call's", async () => {
  const h = render(
    room([
      ai(1, "Estamos gravando há 40 minutos.", { tag: "recorder" }),
      { ...message(2, "ok"), reply_to: 1 },
    ]),
    vb("claude"),
  );
  await settle();
  const quote = h.target
    .querySelector("[data-chat-message='2']")
    ?.closest("[data-chat-row]")
    ?.querySelector("button");
  expect(quote?.textContent).toContain("Call");
  expect(quote?.textContent).not.toContain("@Call");
  expect(quote?.querySelector("[data-call-note-avatar]")).not.toBeNull();
  expect(quote?.textContent).not.toContain("@chat");
  expect(quote?.querySelector('[data-avatar="chat"]')).toBeNull();
});

test("chat's own line keeps its name and app icon", async () => {
  const h = render(
    room([ai(1, "fulano pediu pra entrar nesta sala.")]),
    vb("claude"),
  );
  await settle();
  const m = row(h.target, 1);
  expect(m.querySelector("[data-message-author]")?.textContent).toBe("chat");
  expect(m.querySelector('[data-avatar="chat"]')).not.toBeNull();
  expect(m.querySelector("[data-call-note-avatar]")).toBeNull();
});

test("the system shows as chat and quotes it with one @", async () => {
  const h = render(
    room([
      ai(1, "fulano pediu pra entrar nesta sala."),
      { ...message(2, "ok"), reply_to: 1 },
    ]),
    vb("claude"),
  );
  await settle();
  expect(
    row(h.target, 1).querySelector("[data-message-author]")?.textContent,
  ).toBe("chat");
  const quote = h.target.querySelector('[data-quote="1"]');
  expect(quote?.textContent).toContain("@chat");
  expect(quote?.textContent).not.toContain("@@chat");
  expect(quote?.querySelector('[data-avatar="chat"]')).not.toBeNull();
});

// Valls (2026-12-17): a reply to an agent showed its person's face, so it read as a reply to the person.
test("a reply to an agent quotes the agent: its tile and its name, not its person's face", async () => {
  const fence =
    '```card\n{"type":"Card","title":"🚀 b82c8a2 · Inbox sem banner","props":{}}\n```';
  const h = render(
    room([
      {
        ...message(1, fence),
        kind: "agent",
        via: "claude",
        agent_name: "claude",
      },
      { ...message(2, "teste"), author: "me@test", reply_to: 1 },
    ]),
    vb("claude"),
  );
  await settle();
  const quote = h.target.querySelector('[data-quote="1"]')!;
  expect(quote.textContent).toContain("@claude de You");
  expect(quote.querySelector('[data-avatar="agent"]')).not.toBeNull();
  expect(quote.querySelector('[data-avatar="person"]')).toBeNull();
  expect(quote.querySelector("img")).toBeNull();
  // The card's title, not its JSON.
  expect(quote.textContent).toContain("🚀 b82c8a2 · Inbox sem banner");
  expect(quote.textContent).not.toContain('{"type"');
});
