// Mentions as links (PR 1b) in the real Chat, compiled and run in Happy DOM: a link to an agent or a person is a
// chip under the current name (a rename shows; the stored label never does), and resting the mouse on an author name
// Run with: bun test --conditions=browser scripts/composer-ask-dom.test.ts
// shows the same card as a click on the avatar, after a delay, never on touch, closed by Escape.
// Run with: bun test --conditions=browser scripts/inline-links-dom.test.ts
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
  name: "inline-links-components",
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
const { HOVER_OPEN_MS } =
  await import("../web/features/profile/HoverCard.svelte");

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

test("a link to an agent is a chip under its current full form; after a rename, the new one; never the stored label", async () => {
  const text = `olha [@stale-label](${agentUrl(AGENT)}) e [@old](${personUrl(UID)})`;
  const h = render(room([message(1, text)]), vb("claude"));
  await settle();
  const chip = () =>
    h.target.querySelector("[data-chat-message='1'] [data-rich-agent-mention]");
  expect(chip()?.textContent?.trim()).toBe("@you-claude");
  const person = h.target.querySelector(
    "[data-chat-message='1'] [data-rich-mention]",
  );
  expect(person?.textContent?.trim()).toBe("@you");
  expect(h.target.textContent).not.toContain("stale-label");
  h.update(vb("revisor"));
  await settle();
  expect(chip()?.textContent?.trim()).toBe("@you-revisor");
});

test("a bare #m<id> is a message link with the message's author and text as its tooltip; a bare #<number> is text", async () => {
  const h = render(
    room([
      message(1, "the buttons above"),
      message(2, "see #m1, PR #1 and #m99"),
    ]),
    vb("claude"),
  );
  await settle();
  const links = [
    ...h.target.querySelectorAll<HTMLAnchorElement>(
      "[data-chat-message='2'] a[data-rich-link='message']",
    ),
  ];
  expect(links.map((a) => a.textContent?.trim())).toEqual(["#m1", "#m99"]);
  expect(links[0]!.getAttribute("title")).toBe("You: the buttons above");
  // Not in the loaded room: still a link, with no tooltip.
  expect(links[1]!.getAttribute("title")).toBeNull();
  expect(h.target.querySelectorAll("[data-chat-message='2'] a")).toHaveLength(
    2,
  );
  links[0]!.dispatchEvent(
    new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }),
  );
  expect(navigated).toEqual([1]);
});

test("an unknown id stays a plain link", async () => {
  const h = render(
    room([message(1, `[@ghost](${agentUrl("a_unknown")})`)]),
    vb("claude"),
  );
  await settle();
  expect(h.target.querySelector("[data-rich-agent-mention]")).toBeNull();
  expect(h.target.querySelector("[data-chat-message='1'] a")).not.toBeNull();
});

test("hovering an author name opens their card after a delay, with no layout change; touch never; Escape closes", async () => {
  const h = render(room([message(1, "oi")]), vb("claude"));
  await settle();
  const wrap = h.target
    .querySelector("[data-message-author]")!
    .closest("[data-hover-card='you@test']")!;
  expect(wrap.querySelector("[data-message-author]")?.textContent).toBe("You");
  // The wrapper is a bare inline span: no box of its own.
  expect(wrap.tagName).toBe("SPAN");
  expect(wrap.getAttribute("class")).toBe("cursor-pointer");
  const card = () => document.querySelector("[data-hover-card-content]");
  wrap.dispatchEvent(
    new PointerEvent("pointerenter", { pointerType: "touch" }),
  );
  await Bun.sleep(HOVER_OPEN_MS + 50);
  await settle();
  expect(card()).toBeNull();
  wrap.dispatchEvent(
    new PointerEvent("pointerenter", { pointerType: "mouse" }),
  );
  await settle();
  expect(card()).toBeNull(); // not at once
  await Bun.sleep(HOVER_OPEN_MS + 50);
  await settle();
  expect(card()).not.toBeNull();
  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
  await settle();
  await Bun.sleep(50);
  await settle();
  expect(card()).toBeNull();
});

// Gimenes #8901: an avatar, an author name and a mention chip do the same: the mouse resting opens the card, a click
// goes to the DM; a tap (touch) opens the card, whose button goes to the DM.
const pointer = (node: Element, type: string) =>
  node.dispatchEvent(
    new PointerEvent("pointerdown", { pointerType: type, bubbles: true }),
  );
const click = (node: Element) =>
  node.dispatchEvent(
    new MouseEvent("click", { bubbles: true, cancelable: true }),
  );

test("a click with the mouse on an avatar, a name or a mention goes to the DM, with no card", async () => {
  const text = `oi [@x](${personUrl(UID)}) e [@y](${agentUrl(AGENT)})`;
  const h = render(room([message(1, text)]), vb("claude"));
  await settle();
  const wraps = [
    h.target.querySelector("[data-message-avatar] [data-hover-card]")!,
    h.target
      .querySelector("[data-message-author]")!
      .closest("[data-hover-card]")!,
    h.target
      .querySelector("[data-rich-mention]")!
      .closest("[data-hover-card]")!,
    h.target
      .querySelector("[data-rich-agent-mention]")!
      .closest("[data-hover-card]")!,
  ];
  for (const w of wraps) {
    pointer(w, "mouse");
    click(w);
  }
  await settle();
  // The agent's DM is with its person.
  expect(dms).toEqual(["you@test", "you@test", "you@test", "you@test"]);
  expect(document.querySelector("[data-hover-card-content]")).toBeNull();
});

test("a tap (touch) on an avatar opens the card, and its button goes to the DM; Enter goes to the DM", async () => {
  const h = render(room([message(1, "oi")]), vb("claude"));
  await settle();
  const avatar = h.target.querySelector(
    "[data-message-avatar] [data-hover-card]",
  )!;
  expect(avatar.getAttribute("role")).toBe("button");
  pointer(avatar, "touch");
  click(avatar);
  await settle();
  expect(dms).toEqual([]);
  const button = document.querySelector<HTMLElement>("[data-hover-card-dm]");
  expect(button).not.toBeNull();
  button!.click();
  await settle();
  expect(dms).toEqual(["you@test"]);
  avatar.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
  );
  expect(dms).toEqual(["you@test", "you@test"]);
});
