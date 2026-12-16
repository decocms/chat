// Webhooks (web/features/hooks): a message from a webhook shows its own name, a "BOT" tag and a plain tile, never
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
import { isBot, isWebhook } from "../web/features/chat/model";
import { avatarProblem, createHooksApi } from "../web/features/hooks/api";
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
const { forgetPicture } = await import("../web/lib/components/Avatar.svelte");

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

test("a webhook message shows its name, the BOT tag and a plain tile", async () => {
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
    // The tag reads "BOT"; a screen reader and the tooltip get the full label.
    const mark = m.querySelector("[data-webhook-mark]")!;
    expect(mark.querySelector('[aria-hidden="true"]')?.textContent).toBe("BOT");
    expect(mark.querySelector(".sr-only")?.textContent).toBe(
      "Mensagem enviada por um bot",
    );
    expect(mark.getAttribute("title")).toBe("Mensagem enviada por um bot");
    expect(m.querySelector('[data-avatar="webhook"]')).not.toBeNull();
    expect(m.querySelector('[data-avatar="person"]')).toBeNull();
  }
  // A person's own agent keeps its look and gets no tag.
  const agent = row(h.target, 3);
  expect(agent.querySelector("[data-webhook-mark]")).toBeNull();
  expect(agent.querySelector("[data-message-author]")?.textContent).toBe(
    "claude de You",
  );
});

test("a channel bot shows just its name and the BOT tag, never the synthetic owner", async () => {
  const email = "bot-0123456789abcdef@channel.invalid";
  const h = render(
    room([
      {
        ...message(1, "oi do slack"),
        author: email,
        kind: "agent",
        agent_name: "teste-bot",
        agent_kind: "channel",
      },
    ]),
    vb("claude"),
  );
  await settle();
  const m = row(h.target, 1);
  expect(m.querySelector("[data-message-author]")?.textContent).toBe(
    "teste-bot",
  );
  expect(m.querySelector("[data-webhook-mark]")).not.toBeNull();
  expect(m.textContent).not.toContain(" de ");
  expect(m.innerHTML).not.toContain("channel.invalid");
});

test("the marker is the message's agent_kind", () => {
  expect(isWebhook({ agent_kind: "webhook" })).toBe(true);
  expect(isWebhook({ agent_kind: "claude" })).toBe(false);
  expect(isWebhook({})).toBe(false);
  // The generic "BOT" tag covers a webhook and a channel bot seat, not an agent.
  expect(isBot({ agent_kind: "webhook" })).toBe(true);
  expect(isBot({ agent_kind: "channel" })).toBe(true);
  expect(isBot({ agent_kind: "claude" })).toBe(false);
  expect(isBot({})).toBe(false);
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
    notify: "silent" as const,
    allowed_mentions: [] as string[],
    scope: "thread" as const,
    wake: false,
  },
];
async function hooksDialog(
  fake = fakeHooksFetch(seed),
  people: { email: string; name: string }[] = [],
  thread = "t",
) {
  const { mount } = await import("svelte");
  const { default: HooksDialog } =
    await import("../web/features/hooks/HooksDialog.svelte");
  const view = mount(HooksDialog, {
    target: document.body,
    props: {
      open: true,
      roomId: "r",
      thread,
      t: vb("claude").t,
      ago: () => "há 1 min",
      people,
      api: createHooksApi("r", thread, fake),
    },
  });
  active.push({ destroy: () => void unmount(view) });
  await settle();
  return document.body;
}
const q = (sel: string) => document.body.querySelector<HTMLElement>(sel)!;

const click = async (selector: string) => {
  q(selector).click();
  await settle();
};
const confirmWith = async (label: string) => {
  [...document.body.querySelectorAll("button")]
    .find(
      (b) => b.textContent?.trim() === label && b.closest("[role=alertdialog]"),
    )!
    .click();
  await settle();
};
URL.createObjectURL = () => "blob:test";
const chooseFile = async (selector: string, file: File) => {
  const input = q("[data-hook-file]") as HTMLInputElement;
  q(selector).click();
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  input.dispatchEvent(new window.Event("change", { bubbles: true }));
  await settle();
};
const png = (size = 10) =>
  new window.File([new Uint8Array(size)], "a.png", { type: "image/png" });

test("the dialog lists the thread's webhooks collapsed, with the default tile when there is no picture", async () => {
  await hooksDialog();
  expect(q("[data-hook=wh_1]").textContent).toContain("Financeiro");
  expect(q("[data-hook=wh_1]").textContent).toContain("nunca usado");
  expect(q("[data-hook=wh_1] [data-hook-face]")).not.toBeNull();
  expect(q("[data-hook=wh_1] [data-webhook-picture]")).toBeNull();
  expect(document.body.querySelector("[data-hook-card]")).toBeNull();
  // No upfront form: the name and the picture live in the card.
  expect(document.body.querySelector("#hook-name")).toBeNull();
});

test("an empty thread shows the empty state; New webhook makes one at once, named Webhook, with its card open", async () => {
  await hooksDialog(fakeHooksFetch([]));
  expect(q("[data-hooks]").textContent).toContain("Nenhum webhook ainda");
  await click("[data-hook-new]");
  expect(q("[data-hook]").textContent).toContain("Webhook");
  expect((q("[data-hook-name]") as HTMLInputElement).value).toBe("Webhook");
  // The card: URL with copy, the warning, the curl example, rotate and revoke.
  expect(q("[data-hook-url]").textContent).toMatch(
    /^https:\/\/chat\.example\.test\/hooks\/wh_1\//,
  );
  expect(q("[data-hook-copy]")).not.toBeNull();
  expect(q("[data-hooks-warning]").textContent).toContain("Qualquer pessoa");
  expect(q("[data-hook-curl]").textContent).toContain('"text"');
  expect(q("[data-hook-curl]").textContent).toContain("wh_1");
  expect(q("[data-hook-rotate]")).not.toBeNull();
  expect(q("[data-hook-revoke]")).not.toBeNull();
  // Helper text of the picture and of the name.
  expect(q("[data-hook-card]").textContent).toContain("até 256 KB");
  expect(q("[data-hook-card]").textContent).toContain(
    "Nome que aparece nas mensagens",
  );
});

test("a second New webhook is numbered", async () => {
  await hooksDialog(fakeHooksFetch([]));
  await click("[data-hook-new]");
  await click("[data-hook-new]");
  await click("[data-hook-new]");
  const names = [...document.body.querySelectorAll("[data-hook-toggle]")].map(
    (b) => b.textContent?.trim().split("nunca")[0].trim(),
  );
  expect(names).toEqual(["Webhook 3", "Webhook 2", "Webhook"]);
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
  await click("[data-hook-toggle=wh_1]");
  await click("[data-hook-revoke=wh_1]");
  expect(calls).not.toContain("DELETE /api/books/r/threads/t/hooks/wh_1");
  await confirmWith("Revogar");
  expect(calls).toContain("DELETE /api/books/r/threads/t/hooks/wh_1");
  expect(document.body.querySelector("[data-hook=wh_1]")).toBeNull();
});

test("rotate asks first and shows the new URL", async () => {
  await hooksDialog();
  await click("[data-hook-toggle=wh_1]");
  await click("[data-hook-rotate=wh_1]");
  await confirmWith("Girar");
  const next = q("[data-hook=wh_1] [data-hook-url]").textContent;
  expect(next).toMatch(/\/hooks\/wh_1\//);
  expect(next).not.toBe(url("wh_1"));
});

test("the name saves on blur; an image is set from the card and removed again", async () => {
  await hooksDialog();
  await click("[data-hook-toggle=wh_1]");
  const input = q("[data-hook-name=wh_1]") as HTMLInputElement;
  input.value = "Contas a pagar";
  input.dispatchEvent(new window.Event("input", { bubbles: true }));
  input.dispatchEvent(new window.Event("blur"));
  await settle();
  expect(q("[data-hook-toggle=wh_1]").textContent).toContain("Contas a pagar");
  expect(document.body.querySelector("[data-webhook-picture]")).toBeNull();
  expect(document.body.querySelector("[data-hook-image-remove]")).toBeNull();
  await chooseFile("[data-hook-image=wh_1]", png());
  expect(q("[data-webhook-picture]").getAttribute("src")).toContain(
    "/hook-avatar/wh_1",
  );
  await click("[data-hook-image-remove=wh_1]");
  expect(document.body.querySelector("[data-webhook-picture]")).toBeNull();
});

test("a picture over 256 KB or of another type is refused with a kind message, before the upload", async () => {
  const calls: string[] = [];
  const fake = fakeHooksFetch(seed);
  await hooksDialog(async (input, init) => {
    calls.push(init?.method ?? "GET");
    return fake(input, init);
  });
  await click("[data-hook-toggle=wh_1]");
  await chooseFile("[data-hook-image=wh_1]", png(256_001));
  expect(q("[data-hooks]").textContent).toContain("A imagem passa de 256 KB");
  await chooseFile(
    "[data-hook-image=wh_1]",
    new window.File(["x"], "a.gif", { type: "image/gif" }),
  );
  expect(q("[data-hooks]").textContent).toContain("PNG, JPEG ou WebP.");
  expect(calls).toEqual(["GET"]);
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

test("a channel bot message draws the bot's one picture from the bot id in its author, and keeps the tile on a 404", async () => {
  const h = render(
    room([
      {
        ...message(1, "oi"),
        kind: "agent",
        agent_name: "slack",
        agent_kind: "channel",
        author: "bot-0123456789abcdef@channel.invalid",
        agent_id: "a_chan",
      },
    ]),
    vb("claude"),
  );
  await settle();
  const img = row(h.target, 1).querySelector("[data-webhook-picture]")!;
  expect(img.getAttribute("src")).toBe(
    "/api/books/r/bot-avatar/0123456789abcdef",
  );
  img.dispatchEvent(new window.Event("error"));
  await settle();
  expect(row(h.target, 1).querySelector("[data-webhook-picture]")).toBeNull();
  expect(
    row(h.target, 1).querySelector('[data-avatar="webhook"]'),
  ).not.toBeNull();
});

test("avatarProblem: type, empty and size", () => {
  expect(avatarProblem({ type: "image/png", size: 10 })).toBeNull();
  expect(avatarProblem({ type: "image/png", size: 0 })).toBe("empty");
  expect(avatarProblem({ type: "image/png", size: 256_001 })).toBe("size");
  expect(avatarProblem({ type: "image/gif", size: 10 })).toBe("type");
});

test("an empty picture is refused before the upload, with its own message", async () => {
  const calls: string[] = [];
  const fake = fakeHooksFetch(seed);
  await hooksDialog(async (input, init) => {
    calls.push(init?.method ?? "GET");
    return fake(input, init);
  });
  await click("[data-hook-toggle=wh_1]");
  await chooseFile("[data-hook-image=wh_1]", png(0));
  expect(q("[data-hooks]").textContent).toContain("A imagem está vazia");
  expect(calls).toEqual(["GET"]);
});

test("a picture that 404ed is tried again once a picture is set (the chat's URL has no version)", async () => {
  const h = render(
    room([{ ...hook(1, "Loja", "oi"), agent_id: "a_late" }]),
    vb("claude"),
  );
  await settle();
  row(h.target, 1)
    .querySelector("[data-webhook-picture]")!
    .dispatchEvent(new window.Event("error"));
  await settle();
  expect(row(h.target, 1).querySelector("[data-webhook-picture]")).toBeNull();
  forgetPicture("/api/books/r/hook-avatar/a_late?v=2");
  await settle();
  expect(
    row(h.target, 1).querySelector("[data-webhook-picture]"),
  ).not.toBeNull();
});

test("the name field takes 40 characters, as the server does", async () => {
  await hooksDialog();
  await click("[data-hook-toggle=wh_1]");
  expect(q("[data-hook-name=wh_1]").getAttribute("maxlength")).toBe("40");
});

test("a second edit typed while the rename is pending is kept; a good save clears an old error", async () => {
  const fake = fakeHooksFetch(seed);
  let release: () => void = () => {};
  let fail = true;
  await hooksDialog(async (input, init) => {
    if (init?.method === "PATCH") {
      if (fail) {
        fail = false;
        return Response.json({ error: "boom" }, { status: 500 });
      }
      await new Promise<void>((resolve) => (release = resolve));
    }
    return fake(input, init);
  });
  await click("[data-hook-toggle=wh_1]");
  const type = (value: string) => {
    const input = q("[data-hook-name=wh_1]") as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
    return input;
  };
  // A failed save says so ...
  type("Um").dispatchEvent(new window.Event("blur"));
  await settle();
  expect(q("[data-hooks]").textContent).toContain("Não deu pra renomear");
  // ... the retry is pending; a second edit arrives before it answers.
  type("Dois").dispatchEvent(new window.Event("blur"));
  await settle();
  type("Dois e meio");
  release();
  await settle();
  expect((q("[data-hook-name=wh_1]") as HTMLInputElement).value).toBe(
    "Dois e meio",
  );
  expect(q("[data-hooks]").textContent).not.toContain("Não deu pra renomear");
});

test("the fake keeps hooks per thread and applies the server's name rule", async () => {
  const fake = fakeHooksFetch();
  const a = createHooksApi("r", "a", fake);
  const b = createHooksApi("r", "b", fake);
  const made = await a.create("  Loja   Centro ");
  expect(made.name).toBe("Loja Centro");
  expect(made.thread).toBe("a");
  expect(await b.list()).toEqual([]);
  await expect(b.revoke(made.id)).rejects.toThrow();
  await expect(a.create("chat")).rejects.toThrow();
  await expect(a.create("vibe")).rejects.toThrow();
  await expect(a.rename(made.id, "x".repeat(41))).rejects.toThrow();
});

test("Copiar URL copies from a field inside the open dialog (a modal traps focus) and says Copiado", async () => {
  let copied: { text: string; inDialog: boolean } | null = null;
  Object.defineProperty(document, "execCommand", {
    configurable: true,
    value: (command: string) => {
      const field = document.activeElement;
      if (command !== "copy" || !(field instanceof HTMLTextAreaElement))
        return false;
      copied = {
        text: field.value,
        inDialog: !!field.closest('[role="dialog"]'),
      };
      return true;
    },
  });
  await hooksDialog(fakeHooksFetch([]));
  await click("[data-hook-new]");
  await click("[data-hook-copy]");
  expect(copied!.inDialog).toBe(true);
  expect(copied!.text).toBe(q("[data-hook-url]").textContent ?? "");
  expect(q("[data-hook-copy]").getAttribute("aria-label")).toBe("Copiado");
});

test("the card shows the notify level (Silencioso by default) and the room's people; a checked person is saved as an allowed mention", async () => {
  const people = Array.from({ length: 11 }, (_, i) => ({
    email: `p${i}@example.test`,
    name: `Pessoa ${i}`,
  }));
  await hooksDialog(fakeHooksFetch(seed), people);
  await click("[data-hook-toggle=wh_1]");
  expect(q("[data-hook-notify=wh_1]").textContent).toContain("Silencioso");
  expect(q("[data-hook-mentions=wh_1]").textContent).toContain(
    "Quem o webhook pode mencionar",
  );
  expect(q("[data-hook-mentions=wh_1]").textContent).toContain("Pessoa 0");
  expect(q("[data-hook-mentions=wh_1]").textContent).toContain(
    "no máximo 3 por mensagem",
  );
  await click('[data-hook-mention="p0@example.test"]');
  expect(
    q('[data-hook-mention="p0@example.test"]').getAttribute("data-state"),
  ).toBe("checked");
  // Ten checked: the eleventh can not be checked.
  for (let i = 1; i < 10; i++)
    await click(`[data-hook-mention="p${i}@example.test"]`);
  expect(
    q('[data-hook-mention="p10@example.test"]').hasAttribute("disabled"),
  ).toBe(true);
  // Unchecking one saves the shorter list.
  await click('[data-hook-mention="p0@example.test"]');
  expect(
    q('[data-hook-mention="p0@example.test"]').getAttribute("data-state"),
  ).toBe("unchecked");
  expect(
    q('[data-hook-mention="p10@example.test"]').hasAttribute("disabled"),
  ).toBe(false);
});

test("a webhook set to push shows Push; the fake applies notify and allowed mentions as the server does", async () => {
  await hooksDialog(fakeHooksFetch([{ ...seed[0]!, notify: "push" }]));
  await click("[data-hook-toggle=wh_1]");
  expect(q("[data-hook-notify=wh_1]").textContent).toContain("Push");
  const api = createHooksApi("r", "t", fakeHooksFetch(seed));
  expect(await api.update("wh_1", { notify: "unread" })).toMatchObject({
    notify: "unread",
  });
  expect(
    await api.update("wh_1", { allowed_mentions: ["a@x.test", "a@x.test"] }),
  ).toMatchObject({ allowed_mentions: ["a@x.test"] });
});

test("only the main thread offers a thread webhook: it opens a thread per post, its curl sends a title, and its card has Acordar os agents", async () => {
  await hooksDialog(fakeHooksFetch([]));
  expect(document.body.querySelector("[data-hook-new-room]")).toBeNull();
  for (const view of active.splice(0)) view.destroy();
  document.body.innerHTML = "";
  await hooksDialog(fakeHooksFetch([]), [], "main");
  await click("[data-hook-new-room]");
  expect(q("[data-hook]").textContent).toContain("Abre uma thread por post");
  expect(q("[data-hook-curl]").textContent).toContain('"title"');
  expect(q("[data-hook-curl]").textContent).toContain('"key"');
  expect(q("[data-hook-wake]").getAttribute("data-state")).toBe("unchecked");
  await click("[data-hook-wake]");
  expect(q("[data-hook-wake]").getAttribute("data-state")).toBe("checked");
  // A plain webhook made next to it has no wake.
  await click("[data-hook-new]");
  expect(document.body.querySelectorAll("[data-hook-wake]").length).toBe(0);
});
