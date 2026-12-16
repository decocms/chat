// Optimistic send (web/features/composer/outbox.ts) and optimistic reactions (web/features/chat/optimisticReactions.ts)
// in the real Composer and Chat, compiled and run in Happy DOM. Only the room's command channel is a stub.
// Run with: bun test --conditions=browser scripts/optimistic-send-dom.test.ts
import { afterEach, describe, expect, test } from "bun:test";
import { plugin } from "bun";
import { readFileSync } from "node:fs";
import { compile, compileModule } from "svelte/compiler";
import { Window as HappyDOMWindow } from "happy-dom";
import { get, writable } from "svelte/store";
import type { Room } from "../web/app/roomStore";
import type { ChatBridge, ChatProps } from "../web/app/chatTypes";
import type { CommandOutcome, RoomCommand } from "../shared/commands";
import type { Message } from "../shared/room";
import type { ComposerProps } from "../web/features/composer/types";
import { createComposerDrafts } from "../web/features/composer/drafts";
import {
  storageOutbox,
  type OutboxItem,
} from "../web/features/composer/outbox";
import { optimisticReactions } from "../web/features/chat/optimisticReactions";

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
  name: "optimistic-send-components",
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
const { flushSync, mount, tick, unmount } = await import("svelte");
const { mountView } = await import("./ui-panel-mount");

/** The messages /api/me says wait on you (the orange row): vb.waiting reads them. */
const waitingOn = new Set<number>();
const vb: ChatBridge = {
  t: (s, vars) =>
    s.replace(/\{(\w+)\}/g, (_, key) => String(vars?.[key] ?? "")),
  name: (email) => email,
  avatarVersion: () => undefined,
  ago: () => "agora",
  hhmm: () => "15:36",
  waiting: (id) => waitingOn.has(id),
  locale: "pt-BR",
};
const said = (
  id: number,
  text: string,
  extra: Partial<Message> = {},
): Message => ({
  id,
  thread: "main",
  author: "me@test",
  ts: 1_000 + id,
  text,
  kind: null,
  ...extra,
});
const roomWith = (messages: Message[]): Room => ({
  id: "r",
  me: "me@test",
  book: { title: "Sala de teste", owner: "me@test" },
  members: ["me@test", "you@test"],
  online: [],
  messages,
  typing: {},
  suggestions: [],
  epics: [],
});
const active: { destroy(): void }[] = [];
afterEach(() => {
  for (const view of active.splice(0)) view.destroy();
  document.body.innerHTML = "";
  localStorage.clear();
  optimisticReactions.clear();
  waitingOn.clear();
});
async function settle() {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
    flushSync();
    await tick();
  }
}
type Respond = (command: RoomCommand) => Promise<CommandOutcome>;
/** The room's chat and its composer over one drafts bag, as RoomScene draws them; `respond` answers each command. */
function renderRoom(
  first: Room,
  respond: Respond = async () => ({ ok: true }),
  storage?: Storage,
) {
  const sent: RoomCommand[] = [];
  const drafts = createComposerDrafts(
    undefined,
    undefined,
    storage ? storageOutbox(storage) : undefined,
  );
  const scope = { account: "me@test", roomId: "r", thread: "main" };
  const entry = drafts.entry(scope);
  const request = (command: RoomCommand) => {
    sent.push(command);
    return respond(command);
  };
  const upload = async () => {
    throw new Error("no uploads here");
  };
  let room = first;
  const target = document.createElement("main"),
    chatSlot = document.createElement("div"),
    composerSlot = document.createElement("div");
  target.append(chatSlot, composerSlot);
  document.body.append(target);
  const chatProps = (): ChatProps => ({
    room,
    thread: "main",
    list: room.messages,
    more: false,
    replyCount: 0,
    vb,
    actions: {
      request,
      draftReply: () => {},
      reply: () => {},
      navigate: () => {},
      openFile: () => {},
    },
    onloadolder: () => {},
    outbox: {
      items: entry.outbox,
      retry: (id) => entry.retry(id),
      discard: (id) => entry.discard(id),
    },
  });
  const composerProps = (): ComposerProps => ({
    room,
    thread: "main",
    vb,
    drafts,
    request,
    upload,
    navigate: () => {},
    speechFactory: null,
    mediaFactory: null,
  });
  const chat = mountView("chat", chatSlot, chatProps());
  const composer = mountView("composer", composerSlot, composerProps());
  active.push(chat, composer);
  return {
    target,
    sent,
    entry,
    drafts,
    /** The room's next copy (an event over the socket). */
    update(next: Room) {
      room = next;
      chat.update(chatProps());
      composer.update(composerProps());
    },
    q: <E extends Element = HTMLElement>(selector: string) =>
      target.querySelector<E>(selector),
    rows: () => [...target.querySelectorAll<HTMLElement>("[data-chat-row]")],
    msgs: () => sent.flatMap((c) => (c.t === "msg" ? [c] : [])),
    dispose() {
      for (const view of [chat, composer]) {
        active.splice(active.indexOf(view), 1);
        view.destroy();
      }
      drafts.dispose();
    },
  };
}
async function typeAndSend(target: Element, text: string) {
  const field = target.querySelector<HTMLTextAreaElement>(
    "[data-composer] textarea",
  )!;
  field.value = text;
  field.dispatchEvent(new Event("input", { bubbles: true }));
  flushSync();
  await settle();
  target.querySelector<HTMLButtonElement>("[data-composer-send]")!.click();
  await settle();
}
function hold() {
  const replies: ((outcome: CommandOutcome) => void)[] = [];
  const respond: Respond = () =>
    new Promise<CommandOutcome>((resolve) => replies.push(resolve));
  return { replies, respond };
}

describe("optimistic send", () => {
  test("a sent message is in the thread at once, dimmed with enviando…, and the box is empty and free", async () => {
    const wait = hold();
    const h = renderRoom(roomWith([said(10, "antes")]), wait.respond);
    await settle();
    await typeAndSend(h.target, "oi pessoal");
    const row = h.q("[data-outgoing='sending']")!;
    expect(row).not.toBeNull();
    expect(row.textContent).toContain("oi pessoal");
    expect(h.q("[data-outgoing-status='sending']")?.textContent).toBe(
      "enviando…",
    );
    // It pops in as a new row (#754 "A").
    expect(
      row.closest("[data-chat-row]")?.hasAttribute("data-chat-arrive"),
    ).toBe(true);
    // No hover toolbar, no actions: it is not in the room yet.
    expect(row.querySelector("[data-message-toolbar-entry]")).toBeNull();
    expect(h.q<HTMLTextAreaElement>("[data-composer] textarea")?.value).toBe(
      "",
    );
    const send = h.q<HTMLButtonElement>("[data-composer-send]")!;
    expect(send.getAttribute("aria-busy")).toBeNull();
    // A second message goes while the first waits.
    await typeAndSend(h.target, "e mais isto");
    expect(h.msgs().map((c) => c.text)).toEqual(["oi pessoal", "e mais isto"]);
    expect(h.target.querySelectorAll("[data-outgoing='sending']")).toHaveLength(
      2,
    );
    // Only the last one says enviando… (they hang in the gap under the message).
    expect(
      h.target.querySelectorAll("[data-outgoing-status='sending']"),
    ).toHaveLength(1);
  });

  test("the room's copy takes the place of the unsent row: the same element, no second pop-in, no duplicate", async () => {
    const wait = hold();
    const h = renderRoom(roomWith([said(10, "antes")]), wait.respond);
    await settle();
    await typeAndSend(h.target, "oi pessoal");
    const row = h.q("[data-outgoing='sending']")!.closest("[data-chat-row]")!;
    const id = h.msgs()[0].client_id!;
    // The echo arrives before the room's answer.
    h.update(
      roomWith([said(10, "antes"), said(11, "oi pessoal", { client_id: id })]),
    );
    await settle();
    expect(h.rows()).toHaveLength(2);
    const now = h.q("[data-chat-message='11']")!.closest("[data-chat-row]");
    expect(now).toBe(row);
    expect(h.q("[data-outgoing]")).toBeNull();
    expect(h.q("[data-outgoing-status]")).toBeNull();
    // The late answer changes nothing.
    wait.replies[0]({ ok: true });
    await settle();
    expect(h.rows()).toHaveLength(2);
    expect(get(h.entry.outbox)).toEqual([]);
  });

  test("a mouse that came onto the row while it was sending gets the hover toolbar once the room's copy is in", async () => {
    const wait = hold();
    const h = renderRoom(roomWith([said(10, "antes")]), wait.respond);
    await settle();
    await typeAndSend(h.target, "oi pessoal");
    const row = h.q("[data-outgoing='sending']")!;
    // pointerenter does not bubble: the article itself gets it, once, as the mouse comes in.
    row.dispatchEvent(new PointerEvent("pointerenter"));
    await settle();
    expect(row.querySelector("[data-edit-message]")).toBeNull();
    const id = h.msgs()[0].client_id!;
    h.update(
      roomWith([said(10, "antes"), said(11, "oi pessoal", { client_id: id })]),
    );
    await settle();
    // The same element, the mouse never left it: no second pointerenter, and the bar is there with its edit action.
    expect(h.q("[data-chat-message='11']")).toBe(row);
    expect(row.querySelector("[data-edit-message]")).not.toBeNull();
  });

  test("over a doc, the line above the composer shows your message, your agent's reply, and a send that failed (Gui #11950)", async () => {
    const { default: FocusPeek } =
      await import("../web/features/room-shell/FocusPeek.svelte");
    const outbox = writable<OutboxItem[]>([]),
      later = Date.now() + 1_000;
    const line = (list: Message[]) => {
      const target = document.createElement("div");
      document.body.append(target);
      const view = mount(FocusPeek, {
        target,
        props: {
          room: roomWith(list),
          thread: "main",
          list,
          me: "me@test",
          vb,
          outbox,
          onopen: () => {},
        },
      });
      active.push({ destroy: () => void unmount(view) });
      flushSync();
      return () => target.querySelector("[data-focus-peek]")?.textContent;
    };
    expect(line([said(10, "antes")])()).toBeUndefined();
    const mine = line([said(11, "muda isso", { ts: later })]);
    expect(mine()).toContain("Você");
    const reply = line([
      said(12, "mudei", { ts: later, kind: "agent", agent_name: "claude" }),
    ]);
    expect(reply()).toContain("claude de me@test");
    expect(reply()).not.toContain("✓");
    outbox.set([
      {
        clientId: "c1",
        thread: "main",
        text: "não foi",
        files: [],
        ts: later,
        baseline: 12,
        status: "failed",
      },
    ]);
    flushSync();
    expect(reply()).toBe("Não enviadanão foi");
  });

  test("a failed send is Não enviada; Tentar de novo resends with the same client_id and the copy replaces it", async () => {
    const outcomes: CommandOutcome[] = [{ ok: false, error: "timeout" }];
    const wait = hold();
    const h = renderRoom(roomWith([said(10, "antes")]), (command) =>
      outcomes.length
        ? Promise.resolve(outcomes.shift()!)
        : wait.respond(command),
    );
    await settle();
    await typeAndSend(h.target, "vai de novo");
    const failed = h.q("[data-outgoing='failed']")!;
    expect(failed).not.toBeNull();
    expect(h.q("[data-outgoing-status='failed']")?.textContent).toContain(
      "Não enviada",
    );
    h.q<HTMLButtonElement>("[data-outgoing-retry]")!.click();
    await settle();
    expect(h.q("[data-outgoing='sending']")).not.toBeNull();
    const [first, second] = h.msgs();
    expect(second.client_id).toBe(first.client_id);
    wait.replies[0]({ ok: true });
    await settle();
    h.update(
      roomWith([
        said(10, "antes"),
        said(11, "vai de novo", { client_id: first.client_id }),
      ]),
    );
    await settle();
    expect(h.q("[data-outgoing]")).toBeNull();
    expect(h.target.querySelectorAll("[data-chat-message='11']")).toHaveLength(
      1,
    );
  });

  test("Apagar removes a failed message from the thread, and sends nothing", async () => {
    const h = renderRoom(roomWith([said(10, "antes")]), async () => ({
      ok: false,
      error: "offline",
    }));
    await settle();
    await typeAndSend(h.target, "esquece");
    expect(h.q("[data-outgoing='failed']")).not.toBeNull();
    h.q<HTMLButtonElement>("[data-outgoing-discard]")!.click();
    await settle();
    expect(h.q("[data-outgoing]")).toBeNull();
    expect(h.rows()).toHaveLength(1);
    expect(h.msgs()).toHaveLength(1);
  });

  test("after a reload the unsent messages are drawn again, without a pop-in, and the sending one goes once the room is live", async () => {
    const storage = localStorage;
    const wait = hold();
    const before = renderRoom(
      roomWith([said(10, "antes")]),
      wait.respond,
      storage,
    );
    await settle();
    await typeAndSend(before.target, "a caminho");
    const id = before.msgs()[0].client_id;
    before.dispose();
    document.body.innerHTML = "";
    const again = hold();
    const after = renderRoom(
      roomWith([said(10, "antes")]),
      again.respond,
      storage,
    );
    await settle();
    const row = after.q("[data-outgoing='sending']")!;
    expect(row.textContent).toContain("a caminho");
    expect(
      row.closest("[data-chat-row]")?.hasAttribute("data-chat-arrive"),
    ).toBe(false);
    expect(after.msgs()).toHaveLength(0);
    after.entry.sync(
      roomWith([said(10, "antes")]),
      (c) => {
        after.sent.push(c);
        return again.respond(c);
      },
      async () => {
        throw new Error("no uploads");
      },
      true,
    );
    expect(after.msgs().map((c) => c.client_id)).toEqual([id]);
    // The room's copy takes the restored row's place without a pop-in (the row was drawn before, without motion).
    const restored = row.closest("[data-chat-row]");
    after.update(
      roomWith([said(10, "antes"), said(11, "a caminho", { client_id: id })]),
    );
    await settle();
    const copy = after
      .q("[data-chat-message='11']")!
      .closest("[data-chat-row]")!;
    expect(copy).toBe(restored);
    expect(copy.hasAttribute("data-chat-arrive")).toBe(false);
  });

  test("a text the room refuses for good goes back to the box with its error, and leaves the thread", async () => {
    const h = renderRoom(roomWith([said(10, "antes")]), async () => ({
      ok: false,
      error: "blocked: a token",
    }));
    await settle();
    await typeAndSend(h.target, "meu token é abc");
    expect(h.q("[data-outgoing]")).toBeNull();
    expect(h.q<HTMLTextAreaElement>("[data-composer] textarea")?.value).toBe(
      "meu token é abc",
    );
    expect(h.q("[data-composer] [role='alert']")?.textContent).toContain(
      "a token",
    );
  });

  test("after an idempotency conflict, Tentar de novo sends under a new client_id", async () => {
    const outcomes: CommandOutcome[] = [
      { ok: false, error: "idempotency conflict" },
    ];
    const wait = hold();
    const h = renderRoom(roomWith([said(10, "antes")]), (command) =>
      outcomes.length
        ? Promise.resolve(outcomes.shift()!)
        : wait.respond(command),
    );
    await settle();
    await typeAndSend(h.target, "conflito");
    expect(h.q("[data-outgoing='failed']")).not.toBeNull();
    h.q<HTMLButtonElement>("[data-outgoing-retry]")!.click();
    await settle();
    const [first, second] = h.msgs();
    expect(second.client_id).not.toBe(first.client_id);
    h.update(
      roomWith([
        said(10, "antes"),
        said(11, "conflito", { client_id: second.client_id }),
      ]),
    );
    await settle();
    expect(h.q("[data-outgoing]")).toBeNull();
    expect(h.target.querySelectorAll("[data-chat-message='11']")).toHaveLength(
      1,
    );
  });
});

describe("optimistic reactions", () => {
  test("a click on a chip moves it at once (pop or roll), and a refusal rolls it back and shakes it", async () => {
    const wait = hold();
    const base = said(10, "antes", { reactions: { "👍": ["you@test"] } });
    const h = renderRoom(roomWith([base]), wait.respond);
    await settle();
    const chip = () =>
      h.q<HTMLButtonElement>("[data-message-reactions] button[aria-pressed]")!;
    chip().click();
    await settle();
    expect(h.sent).toEqual([{ t: "react", id: 10, emoji: "👍" }]);
    expect(chip().getAttribute("aria-pressed")).toBe("true");
    expect(chip().getAttribute("data-reaction-count")).toBe("up");
    expect(chip().textContent).toContain("2");
    wait.replies[0]({ ok: false, error: "nope" });
    await settle();
    expect(chip().getAttribute("aria-pressed")).toBe("false");
    expect(chip().getAttribute("data-reaction-count")).toBe("down");
    expect(chip().hasAttribute("data-reaction-failed")).toBe(true);
  });

  test("the room's event confirms a reaction without counting you twice", async () => {
    const wait = hold();
    const base = said(10, "antes", { reactions: { "👍": ["you@test"] } });
    const h = renderRoom(roomWith([base]), wait.respond);
    await settle();
    h.q<HTMLButtonElement>(
      "[data-message-reactions] button[aria-pressed]",
    )!.click();
    await settle();
    h.update(
      roomWith([{ ...base, reactions: { "👍": ["you@test", "me@test"] } }]),
    );
    wait.replies[0]({ ok: true });
    await settle();
    const chip = h.q("[data-message-reactions] button[aria-pressed]")!;
    expect(
      chip.querySelector("[data-reaction-number] span:last-child")?.textContent,
    ).toBe("2");
    expect(get(optimisticReactions).pending.size).toBe(0);
  });
});

describe("answered: the purple mention and the orange wait go by one rule", () => {
  const mention = (id: number, extra: Partial<Message> = {}) =>
    said(id, "@me olha isso", { author: "you@test", ...extra });
  const purple = (h: ReturnType<typeof renderRoom>, id: number) =>
    h.q(`[data-chat-message='${id}']`)!.hasAttribute("data-mentions-me");
  const orange = (h: ReturnType<typeof renderRoom>, id: number) =>
    h.q(`[data-chat-message='${id}']`)!.getAttribute("data-waiting") === "true";

  test("your reaction takes the purple off at once; a refused one puts it back", async () => {
    const wait = hold();
    const h = renderRoom(
      roomWith([mention(10, { reactions: { "👍": ["you@test"] } })]),
      wait.respond,
    );
    await settle();
    expect(purple(h, 10)).toBe(true);
    h.q<HTMLButtonElement>(
      "[data-message-reactions] button[aria-pressed]",
    )!.click();
    await settle();
    expect(purple(h, 10)).toBe(false);
    wait.replies[0]({ ok: false, error: "nope" });
    await settle();
    expect(purple(h, 10)).toBe(true);
  });

  test("your line in the thread takes off the purple and the orange above it at once, and they stay off with the room's copy", async () => {
    const wait = hold();
    waitingOn.add(11);
    const agentAsk = said(11, "@me posso publicar?", {
      author: "you@test",
      kind: "agent",
      agent_name: "claude",
    });
    const h = renderRoom(roomWith([mention(10), agentAsk]), wait.respond);
    await settle();
    expect(purple(h, 10)).toBe(true);
    expect(orange(h, 11)).toBe(true);
    await typeAndSend(h.target, "pode sim");
    // Still sending: both are answered already.
    expect(h.q("[data-outgoing='sending']")).not.toBeNull();
    expect(purple(h, 10)).toBe(false);
    expect(orange(h, 11)).toBe(false);
    // The room's copy (a reload, another device) has your line: still off, even before /api/me drops the wait.
    const id = h.msgs()[0].client_id!;
    h.update(
      roomWith([
        mention(10),
        agentAsk,
        said(12, "pode sim", { client_id: id }),
      ]),
    );
    wait.replies[0]({ ok: true });
    await settle();
    expect(purple(h, 10)).toBe(false);
    expect(orange(h, 11)).toBe(false);
  });

  test("a send that failed answers nothing; your agent's line and another thread's line neither", async () => {
    const h = renderRoom(
      roomWith([
        mention(10),
        said(11, "vou ver", { kind: "agent", agent_name: "claude" }),
        said(12, "noutra thread", { thread: "t1" }),
      ]),
      async () => ({ ok: false, error: "offline" }),
    );
    await settle();
    expect(purple(h, 10)).toBe(true);
    await typeAndSend(h.target, "oi");
    expect(h.q("[data-outgoing='failed']")).not.toBeNull();
    expect(purple(h, 10)).toBe(true);
  });
});
