// "The composer becomes the request" (web/features/composer/ComposerAsk.svelte): the real Composer and Chat, compiled
// and run in Happy DOM. Only the room's command channel is a stub, so the test reads what each answer sends.
// Run with: bun test --conditions=browser scripts/composer-ask-dom.test.ts
import { afterEach, describe, expect, test } from "bun:test";
import { plugin } from "bun";
import { readFileSync } from "node:fs";
import { compile, compileModule } from "svelte/compiler";
import { Window as HappyDOMWindow } from "happy-dom";
import type { Room } from "../web/app/roomStore";
import type { ChatBridge, ChatProps } from "../web/app/chatTypes";
import type { CommandOutcome, RoomCommand } from "../shared/commands";
import type { Message } from "../shared/room";
import type { ComposerProps } from "../web/features/composer/types";
import { createComposerDrafts } from "../web/features/composer/drafts";
import { get } from "svelte/store";
import {
  answerText,
  askDone,
  askView,
  composerAsks,
  offersMarkDone,
  pendingAgentQuestion,
  threadLaunched,
  threadBody,
} from "../web/features/composer/asks";
import { createApplicationCopy } from "../web/features/application/copy";
import {
  permissionInput,
  permissionParts,
} from "../web/features/chat-interactive/permissionInput";
import { askLine } from "../web/features/user-center/asks";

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
  name: "composer-ask-components",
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

const vb: ChatBridge = {
  t: (s, vars) =>
    s.replace(/\{(\w+)\}/g, (_, key) => String(vars?.[key] ?? "")),
  name: (email) => email,
  avatarVersion: () => undefined,
  ago: () => "agora",
  hhmm: () => "15:36",
  waiting: () => false,
  locale: "pt-BR",
};
const PERMISSION =
  "⏸ Seu Claude pede permissão: **Bash** · Publica o tema\n`shopify theme push --live`\n\nSó vale a resposta da sua conta logada aqui.";
const QUESTION =
  "❓ Seu Claude pergunta · **Código**\nQual vai ser o código do cupom?";
const ask = (
  id: number,
  text: string,
  options: string[],
  extra: { multi?: boolean; closed?: boolean } = {},
): Message => ({
  id,
  thread: "main",
  author: "me@test",
  ts: 1_000 + id,
  text,
  kind: "agent",
  choices: JSON.stringify({ options, ...extra }),
});
const reply = (id: number, to: number, text: string): Message => ({
  id,
  thread: "main",
  author: "me@test",
  ts: 2_000 + id,
  text,
  kind: null,
  reply_to: to,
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
const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const view of active.splice(0)) view.destroy();
  for (const clean of cleanups.splice(0)) clean();
  document.body.innerHTML = "";
  localStorage.clear();
});
async function settle() {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
    flushSync();
    await tick();
  }
}
function press(
  key: string,
  on?: Element | null,
  extra: KeyboardEventInit = {},
) {
  const target = on ?? document.activeElement ?? document.body;
  target.dispatchEvent(
    new KeyboardEvent("keydown", {
      key,
      bubbles: true,
      cancelable: true,
      ...extra,
    }),
  );
  flushSync();
}
function renderComposer(
  room: Room,
  respond: () => Promise<CommandOutcome> = async () => ({ ok: true }),
  thread = "main",
  extra: Partial<ComposerProps> = {},
) {
  const sent: RoomCommand[] = [];
  const drafts = createComposerDrafts();
  cleanups.push(() => drafts.dispose());
  const target = document.createElement("main"),
    slot = document.createElement("div");
  target.append(slot);
  document.body.append(target);
  const props: ComposerProps = {
    room,
    thread,
    vb,
    drafts,
    request: async (command: RoomCommand): Promise<CommandOutcome> => {
      sent.push(command);
      return respond();
    },
    upload: async () => {
      throw new Error("no uploads here");
    },
    navigate: () => {},
    speechFactory: null,
    mediaFactory: null,
    ...extra,
  };
  const view = mountView("composer", slot, props);
  active.push(view);
  return {
    target,
    sent,
    drafts,
    update(next: Room) {
      view.update({ ...props, room: next });
    },
    q: <E extends Element = HTMLElement>(selector: string) =>
      target.querySelector<E>(selector),
    texts: () =>
      sent.map((command) =>
        command.t === "msg" ? [command.reply_to, command.text] : [],
      ),
  };
}
const composerHidden = (target: Element) =>
  target.querySelector<HTMLElement>("[data-composer]")?.hidden ?? true;
/** The request on screen: mounted and not handed over to the composer. */
const askShown = (target: Element) => {
  const ask = target.querySelector<HTMLElement>("[data-composer-ask]");
  return !!ask && !ask.hidden;
};
/** Types in the real composer and sends with its button. */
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

describe("the model", () => {
  test("a question of your Claude that waits is the composer's; others' and answered ones are not", () => {
    const room = roomWith([
      ask(1, PERMISSION, ["Aprovar", "Negar"]),
      ask(2, QUESTION, ["BLACK15", "LOJA15"]),
      reply(3, 2, "BLACK15"),
      ask(4, QUESTION, ["A", "B"], { closed: true }),
      { ...ask(5, QUESTION, ["A", "B"]), author: "you@test" },
      { ...ask(6, "Uma escolha comum", ["A", "B"]) },
    ]);
    expect(composerAsks(room, "main").map((m) => m.id)).toEqual([1]);
    expect(threadBody(room, room.messages).map((m) => m.id)).toEqual([
      2, 4, 5, 6,
    ]);
    expect(askDone(room, room.messages[1]!)).toMatchObject({
      state: "answered",
      label: "BLACK15",
    });
    expect(askDone(room, room.messages[3]!)?.state).toBe("terminal");
    expect(askDone(room, room.messages[4]!)).toBeNull();
    expect(askView(room.messages[0]!)).toEqual({
      kind: "permission",
      header: "Bash",
      body: "Publica o tema\n\n`shopify theme push --live`",
    });
    expect(
      answerText(
        { options: ["A", "B", "C"], multi: true, closed: false },
        [2, 0],
        "D",
      ),
    ).toBe("A · C · D");
  });

  test("any answer to a permission that the hook does not read as an approval is a deny; a typed reason shows", () => {
    const room = roomWith([
      ask(1, PERMISSION, ["Aprovar", "Negar"]),
      reply(2, 1, "Negar: num tema de preview"),
      ask(3, PERMISSION, ["Aprovar", "Negar"]),
      reply(4, 3, "talvez depois"),
      ask(5, PERMISSION, ["Aprovar", "Negar"]),
      reply(6, 5, "ok"),
      ask(7, PERMISSION, ["Aprovar", "Negar"]),
      reply(8, 7, "Negar"),
    ]);
    const at = (id: number) => room.messages.find((m) => m.id === id)!;
    expect(askDone(room, at(1))).toMatchObject({
      state: "denied",
      label: "num tema de preview",
    });
    expect(askDone(room, at(3))).toMatchObject({
      state: "denied",
      label: "talvez depois",
    });
    expect(askDone(room, at(5))?.state).toBe("approved");
    expect(askDone(room, at(7))).toMatchObject({ state: "denied", label: "" });
  });

  test("only the answer that the compact line says leaves the body; a second reply to the question stays", () => {
    const room = roomWith([
      ask(1, QUESTION, ["BLACK15", "LOJA15"]),
      reply(2, 1, "BLACK15"),
      reply(3, 1, "e põe no banner também"),
    ]);
    expect(threadBody(room, room.messages).map((m) => m.id)).toEqual([1, 3]);
  });
});

describe("a permission's input", () => {
  const permission = (tool: string, input: string) =>
    `⏸ Seu Claude pede permissão: **${tool}**\n\`${input}\`\n\nSó vale a resposta da sua conta logada aqui.`;
  test("the helper: empty is none, Bash is a command, an object is fields, one field is its value", () => {
    for (const empty of ["{}", "[]", "null", '""', " ", "{ }"])
      expect(permissionInput(empty, "mcp__x__tabs_create")).toEqual({
        kind: "none",
      });
    expect(permissionInput("ls -la: x", "Bash")).toEqual({
      kind: "code",
      text: "ls -la: x",
    });
    expect(permissionInput('{"url":"https://a.test"}')).toEqual({
      kind: "code",
      text: "https://a.test",
    });
    expect(
      permissionInput('{"tabId":3,"url":"https://a.test","tags":["a","b"]}'),
    ).toEqual({
      kind: "fields",
      fields: [
        { key: "tabId", value: "3" },
        { key: "url", value: "https://a.test" },
        { key: "tags", value: "a, b" },
      ],
    });
    expect(permissionInput("action: navigate · url: https://a.test")).toEqual({
      kind: "fields",
      fields: [
        { key: "action", value: "navigate" },
        { key: "url", value: "https://a.test" },
      ],
    });
    expect(permissionParts("Abre uma aba\n\n`{}`", "mcp__x")).toEqual({
      about: "Abre uma aba",
      input: { kind: "none" },
    });
    expect(
      askLine({
        text: permission("mcp__claude-in-chrome__tabs_create_mcp", "{}"),
      } as Parameters<typeof askLine>[0]),
    ).toBe("pede permissão: mcp__claude-in-chrome__tabs_create_mcp");
  });

  test("a tool with no arguments shows no input box", async () => {
    const h = renderComposer(
      roomWith([
        ask(10, permission("mcp__claude-in-chrome__tabs_create_mcp", "{}"), [
          "Aprovar",
          "Negar",
        ]),
      ]),
    );
    await settle();
    expect(h.q("[data-ask]")?.textContent).toContain(
      "mcp__claude-in-chrome__tabs_create_mcp",
    );
    expect(h.q("[data-ask-body]")).toBeNull();
    expect(h.q("[data-ask-input]")).toBeNull();
    expect(h.q("[data-ask]")?.textContent).not.toContain("{}");
  });

  test("Bash shows its command as code, under what it does", async () => {
    const h = renderComposer(
      roomWith([ask(10, PERMISSION, ["Aprovar", "Negar"])]),
    );
    await settle();
    expect(h.q("[data-ask-body]")?.textContent).toContain("Publica o tema");
    const code = h.q("[data-ask-input='code']");
    expect(code?.tagName).toBe("PRE");
    expect(code?.textContent).toBe("shopify theme push --live");
  });

  test("an object shows as key: value rows; a long value is cut, with all of it on click and in its tooltip", async () => {
    const long = "x".repeat(300);
    const h = renderComposer(
      roomWith([
        ask(
          10,
          permission("mcp__x__fill", JSON.stringify({ tabId: 3, value: long })),
          ["Aprovar", "Negar"],
        ),
      ]),
    );
    await settle();
    const list = h.q("[data-ask-input='fields']")!;
    expect(
      [...list.querySelectorAll("dt")].map((el) => el.textContent),
    ).toEqual(["tabId", "value"]);
    expect(list.textContent).not.toContain("{");
    const toggle = h.q<HTMLButtonElement>("[data-ask-field-toggle]")!;
    expect(toggle.title).toBe(long);
    expect(toggle.textContent).toBe(`${long.slice(0, 119)}…`);
    toggle.click();
    await settle();
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(toggle.textContent).toBe(long);
  });

  test("in English, Aprovar and Negar read Approve and Deny; the answer the hook reads stays Aprovar", async () => {
    const t = vb.t;
    vb.t = createApplicationCopy("en");
    try {
      const h = renderComposer(
        roomWith([ask(10, PERMISSION, ["Aprovar", "Negar"])]),
      );
      await settle();
      const options = [...h.target.querySelectorAll("[data-ask-option]")].map(
        (el) => el.textContent?.trim(),
      );
      expect(options).toEqual(["1Approve", "2Deny", "3Something else…"]);
      press("1", document.body);
      await settle();
      expect(h.texts()).toEqual([[10, "Aprovar"]]);
    } finally {
      vb.t = t;
    }
  });
});

describe("the composer becomes the request", () => {
  test("a waiting permission takes the composer's place; 1 answers it at once and the composer comes back", async () => {
    const asked = roomWith([ask(10, PERMISSION, ["Aprovar", "Negar"])]);
    const h = renderComposer(asked);
    await settle();
    expect(h.q("[data-composer-ask]")).not.toBeNull();
    expect(composerHidden(h.target)).toBe(true);
    expect(h.q("[data-ask]")?.textContent).toContain(
      "Seu Claude pede permissão",
    );
    const options = [...h.target.querySelectorAll("[data-ask-option]")].map(
      (el) => el.textContent?.trim(),
    );
    expect(options).toEqual(["1Aprovar", "2Negar", "3Outra coisa…"]);
    press("1", document.body);
    await settle();
    expect(h.texts()).toEqual([[10, "Aprovar"]]);
    expect(h.sent[0]).toMatchObject({ t: "msg", thread: "main", files: [] });
    // It leaves at once; the room then confirms with the answer.
    expect(h.q("[data-composer-ask]")).toBeNull();
    expect(composerHidden(h.target)).toBe(false);
    h.update(roomWith([...asked.messages, reply(11, 10, "Aprovar")]));
    await settle();
    expect(h.q("[data-composer-ask]")).toBeNull();
    expect(h.q("[data-ask-pill]")).toBeNull();
  });

  test("arrows move the focus and Enter picks the focused option", async () => {
    const h = renderComposer(
      roomWith([ask(10, PERMISSION, ["Aprovar", "Negar"])]),
    );
    await settle();
    const first = h.q("[data-ask-option='0']")!;
    first.focus();
    press("ArrowDown");
    await settle();
    expect(document.activeElement?.getAttribute("data-ask-option")).toBe("1");
    press("ArrowDown");
    press("ArrowUp");
    await settle();
    press("Enter");
    await settle();
    expect(h.texts()).toEqual([[10, "Negar"]]);
  });

  test("Outra coisa… is an option like the others: it hands over to the composer, whose text answers the question", async () => {
    const asked = roomWith([ask(10, QUESTION, ["BLACK15", "LOJA15"])]);
    const h = renderComposer(asked);
    await settle();
    // No separate "Conversar" control: the last row is the way to the composer.
    expect(h.q("[data-ask-chat]")).toBeNull();
    expect(h.q("[data-ask-option='2']")?.textContent?.trim()).toBe(
      "3Outra coisa…",
    );
    expect(h.q("[data-ask-option='2']")?.className).toBe(
      h.q("[data-ask-option='1']")?.className,
    );
    press("3", document.body);
    await settle();
    expect(askShown(h.target)).toBe(false);
    expect(composerHidden(h.target)).toBe(false);
    expect(h.q("[data-composer-reply]")).not.toBeNull();
    expect(h.q("[data-ask-pill]")?.textContent).toContain("voltar pro pedido");
    // Digits are typing now, not answers.
    press("1", document.body);
    await settle();
    expect(h.sent).toHaveLength(0);
    await typeAndSend(h.target, "CIRCULEI15");
    expect(h.texts()).toEqual([[10, "CIRCULEI15"]]);
  });

  test("Esc in the options is Outra coisa…; Esc in the composer (or the pill) goes back to the request", async () => {
    const h = renderComposer(
      roomWith([ask(10, PERMISSION, ["Aprovar", "Negar"])]),
    );
    await settle();
    press("Escape", document.body);
    await settle();
    expect(askShown(h.target)).toBe(false);
    expect(composerHidden(h.target)).toBe(false);
    expect(h.q("[data-ask-pill]")?.textContent).toContain(
      "Seu Claude pede permissão · Bash",
    );
    expect(h.q("[data-ask-deny-hint]")).not.toBeNull();
    const field = h.q<HTMLTextAreaElement>("[data-composer] textarea")!;
    press("Escape", field);
    await settle();
    expect(askShown(h.target)).toBe(true);
    expect(composerHidden(h.target)).toBe(true);
    press("3", document.body);
    await settle();
    h.q<HTMLElement>("[data-ask-pill]")!.click();
    await settle();
    expect(askShown(h.target)).toBe(true);
    expect(h.q("[data-composer-reply]")).toBeNull();
    expect(h.sent).toHaveLength(0);
  });

  test("a typed answer to a permission goes as a deny, so a text that starts with ok is never an approval", async () => {
    const h = renderComposer(
      roomWith([ask(10, PERMISSION, ["Aprovar", "Negar"])]),
    );
    await settle();
    press("3", document.body);
    await settle();
    await typeAndSend(h.target, "ok, mas num tema de preview");
    expect(h.texts()).toEqual([[10, "Negar: ok, mas num tema de preview"]]);
  });

  test("a failed answer waits in the thread as Não enviada and keeps its question away; Apagar brings it back", async () => {
    for (const respond of [
      async (): Promise<CommandOutcome> => ({ ok: false, error: "offline" }),
      async (): Promise<CommandOutcome> => {
        throw new Error("network");
      },
    ]) {
      const h = renderComposer(
        roomWith([ask(10, QUESTION, ["BLACK15", "LOJA15"])]),
        respond,
      );
      await settle();
      press("3", document.body);
      await settle();
      await typeAndSend(h.target, "CIRCULEI15");
      expect(h.sent).toHaveLength(1);
      // The box is free for the next message; the answer is in the thread (the outbox), not back in the box.
      expect(askShown(h.target)).toBe(false);
      expect(composerHidden(h.target)).toBe(false);
      expect(h.q("[data-composer-reply]")).toBeNull();
      expect(h.q<HTMLTextAreaElement>("[data-composer] textarea")?.value).toBe(
        "",
      );
      const entry = h.drafts.entry({
        account: "me@test",
        roomId: "r",
        thread: "main",
      });
      const [item] = get(entry.outbox);
      expect(item).toMatchObject({ status: "failed", replyId: 10 });
      entry.discard(item.clientId);
      await settle();
      expect(askShown(h.target)).toBe(true);
      for (const view of active.splice(0)) view.destroy();
      document.body.innerHTML = "";
    }
  });

  test("an answer the room refuses for good comes back to the box with its reply and error; Esc goes back to the request", async () => {
    const h = renderComposer(
      roomWith([ask(10, QUESTION, ["BLACK15", "LOJA15"])]),
      async () => ({ ok: false, error: "blocked: a token" }),
    );
    await settle();
    press("3", document.body);
    await settle();
    await typeAndSend(h.target, "CIRCULEI15");
    expect(askShown(h.target)).toBe(false);
    expect(composerHidden(h.target)).toBe(false);
    expect(h.q("[data-composer-reply]")).not.toBeNull();
    expect(h.q<HTMLTextAreaElement>("[data-composer] textarea")?.value).toBe(
      "CIRCULEI15",
    );
    expect(h.q("[data-composer] [role='alert']")?.textContent).toContain(
      "a token",
    );
    press("Escape", h.q("[data-composer] textarea"));
    await settle();
    expect(askShown(h.target)).toBe(true);
  });

  test("Outra coisa… is an action after the radiogroup, not one of its radios", async () => {
    const h = renderComposer(
      roomWith([ask(10, QUESTION, ["BLACK15", "LOJA15"])]),
    );
    await settle();
    const group = h.q("[role='radiogroup']")!;
    expect(group.querySelectorAll("[data-ask-option]")).toHaveLength(2);
    const other = h.q("[data-ask-option='2']")!;
    expect(group.contains(other)).toBe(false);
    // Right after the options, in the same column.
    expect(group.nextElementSibling).toBe(other);
    expect(other.parentElement).toBe(group.parentElement);
    expect(other.getAttribute("role")).toBeNull();
  });

  test("in a slider, the composer answers one question and the request comes back with the next", async () => {
    const both = roomWith([
      ask(10, QUESTION, ["BLACK15", "LOJA15"]),
      ask(12, PERMISSION, ["Aprovar", "Negar"]),
    ]);
    const h = renderComposer(both);
    await settle();
    press("3", document.body);
    await settle();
    await typeAndSend(h.target, "CIRCULEI15");
    expect(h.texts()).toEqual([[10, "CIRCULEI15"]]);
    // The room confirms the answer.
    const sent = h.sent[0] as Extract<RoomCommand, { t: "msg" }>;
    h.update(
      roomWith([
        ...both.messages,
        { ...reply(13, 10, "CIRCULEI15"), client_id: sent.client_id },
      ]),
    );
    await settle();
    expect(askShown(h.target)).toBe(true);
    expect(h.q("[data-ask]")?.getAttribute("data-ask")).toBe("12");
  });

  test("a multi-select toggles with its numbers and sends the picked options together", async () => {
    const h = renderComposer(
      roomWith([ask(10, QUESTION, ["Site", "App", "Loja"], { multi: true })]),
    );
    await settle();
    press("1", document.body);
    press("3", document.body);
    press("1", document.body);
    press("2", document.body);
    await settle();
    expect(
      [
        ...h.target.querySelectorAll("[data-ask-option][aria-checked='true']"),
      ].map((el) => el.getAttribute("data-ask-option")),
    ).toEqual(["1", "2"]);
    expect(h.sent).toHaveLength(0);
    h.q("[data-ask-confirm]")!.click();
    await settle();
    expect(h.texts()).toEqual([[10, "App · Loja"]]);
  });

  test("several questions are a slider: ←/→ move, an answer goes to the next, Revisar shows all, Enviar tudo sends them", async () => {
    const h = renderComposer(
      roomWith([
        ask(10, QUESTION, ["BLACK15", "LOJA15"]),
        ask(12, PERMISSION, ["Aprovar", "Negar"]),
      ]),
    );
    await settle();
    const tabs = () =>
      [...h.target.querySelectorAll("[data-ask-tab]")].map((el) => [
        el.getAttribute("data-ask-tab"),
        el.getAttribute("aria-selected"),
      ]);
    expect(tabs()).toEqual([
      ["10", "true"],
      ["12", "false"],
      ["review", "false"],
    ]);
    press("ArrowRight", document.body);
    await settle();
    expect(h.q("[data-ask]")?.getAttribute("data-ask")).toBe("12");
    press("ArrowLeft", document.body);
    await settle();
    expect(h.q("[data-ask]")?.getAttribute("data-ask")).toBe("10");
    press("2", document.body);
    await settle();
    // Kept, not sent: the slider goes to the next question.
    expect(h.sent).toHaveLength(0);
    expect(h.q("[data-ask]")?.getAttribute("data-ask")).toBe("12");
    press("1", document.body);
    await settle();
    expect(h.q("[data-ask-review]")).not.toBeNull();
    const review = [...h.target.querySelectorAll("[data-ask-review-item]")].map(
      (el) => el.textContent?.trim(),
    );
    expect(review).toEqual(["CódigoLOJA15", "BashAprovar"]);
    // Back to one from Revisar, change it, and Revisar again.
    h.q<HTMLElement>("[data-ask-review-item='10']")!.click();
    await settle();
    press("1", document.body);
    await settle();
    expect(h.q("[data-ask-review]")).not.toBeNull();
    h.q<HTMLButtonElement>("[data-ask-send-all]")!.click();
    await settle();
    expect(h.texts()).toEqual([
      [10, "BLACK15"],
      [12, "Aprovar"],
    ]);
    expect(h.q("[data-composer-ask]")).toBeNull();
  });

  test("Esc while the answers go out does not leave the request halfway", async () => {
    let release = () => {};
    const h = renderComposer(
      roomWith([
        ask(10, QUESTION, ["BLACK15", "LOJA15"]),
        ask(12, PERMISSION, ["Aprovar", "Negar"]),
      ]),
      () =>
        new Promise<CommandOutcome>((resolve) => {
          release = () => resolve({ ok: true });
        }),
    );
    await settle();
    press("1", document.body);
    await settle();
    press("1", document.body);
    await settle();
    h.q<HTMLButtonElement>("[data-ask-send-all]")!.click();
    await settle();
    press("Escape", document.body);
    await settle();
    expect(h.q("[data-composer-ask]")).not.toBeNull();
    for (let i = 0; i < 2; i++) {
      release();
      await settle();
    }
    expect(h.texts()).toEqual([
      [10, "BLACK15"],
      [12, "Aprovar"],
    ]);
  });

  test("a question answered elsewhere leaves the slider", async () => {
    const both = roomWith([
      ask(10, QUESTION, ["BLACK15", "LOJA15"]),
      ask(12, PERMISSION, ["Aprovar", "Negar"]),
    ]);
    const h = renderComposer(both);
    await settle();
    h.update(roomWith([...both.messages, reply(13, 12, "Aprovar")]));
    await settle();
    expect(h.q("[data-ask-tabs]")).toBeNull();
    expect(h.q("[data-ask]")?.getAttribute("data-ask")).toBe("10");
  });
});

describe("the thread body", () => {
  function renderChat(room: Room) {
    const target = document.createElement("div");
    document.body.append(target);
    const props: ChatProps = {
      room,
      thread: "main",
      list: room.messages,
      more: false,
      replyCount: 0,
      vb,
      actions: {
        request: async (): Promise<CommandOutcome> => ({ ok: true }),
        draftReply: () => {},
        reply: () => {},
        navigate: () => {},
        openFile: () => {},
      },
      onloadolder: () => {},
    };
    const view = mountView("chat", target, props);
    active.push(view);
    return {
      target,
      update(next: Room) {
        view.update({ ...props, room: next, list: next.messages });
      },
    };
  }
  test("a waiting question is in the composer, not in the thread; once answered it is one compact line", async () => {
    const asked = roomWith([
      { ...reply(1, 0, "Publica o tema"), reply_to: null },
      ask(10, PERMISSION, ["Aprovar", "Negar"]),
      ask(12, QUESTION, ["BLACK15", "LOJA15"]),
    ]);
    const h = renderChat(asked);
    await settle();
    expect(h.target.querySelector("[data-chat-message='1']")).not.toBeNull();
    expect(h.target.querySelector("[data-chat-message='10']")).toBeNull();
    expect(h.target.querySelector("[data-chat-message='12']")).toBeNull();
    expect(h.target.querySelector("[data-permission]")).toBeNull();
    expect(h.target.querySelector("[data-choices]")).toBeNull();
    h.update(
      roomWith([
        ...asked.messages,
        reply(13, 10, "Aprovar"),
        reply(14, 12, "LOJA15"),
      ]),
    );
    await settle();
    const lines = [...h.target.querySelectorAll("[data-ask-line]")].map(
      (el) => [el.getAttribute("data-ask-line"), el.textContent?.trim()],
    );
    expect(lines).toEqual([
      ["approved", "Aprovado·Bash·15:36"],
      ["answered", "LOJA15·Código·15:36"],
    ]);
    // The answers themselves are said by the lines.
    expect(h.target.querySelector("[data-chat-message='13']")).toBeNull();
    expect(h.target.querySelector("[data-chat-message='14']")).toBeNull();
    // No "só você vê" badge: the line is only yours anyway.
    expect(h.target.textContent).not.toContain("só você");
  });

  test("approved permissions of one agent in a row are one static line", async () => {
    const tool = (name: string) =>
      `⏸ Seu Claude pede permissão: **mcp__claude-in-chrome__${name}** · clica\n\nSó vale a resposta da sua conta logada aqui.`;
    const run = (id: number, name: string): Message[] => [
      ask(id, tool(name), ["Aprovar", "Negar"]),
      reply(id + 1, id, "Aprovar"),
    ];
    const h = renderChat(
      roomWith([
        ...run(10, "computer"),
        ...run(12, "computer"),
        ...run(14, "javascript_tool"),
        ...run(16, "navigate"),
        ask(18, tool("computer"), ["Aprovar", "Negar"]),
        reply(19, 18, "Negar: não"),
      ]),
    );
    await settle();
    const lines = () =>
      [...h.target.querySelectorAll("[data-ask-line]")].map((el) =>
        el.textContent?.replace(/\s+/g, " ").trim(),
      );
    expect(h.target.querySelectorAll("[data-ask-run]")).toHaveLength(1);
    expect(lines()).toEqual([
      // "+1" on a computer, "+2" on a phone (it shows only the first tool): CSS shows one of them.
      "Aprovado 4·computer×2·javascript_tool·+1+2claude-in-chrome·15:36",
      "Negado: não·mcp__claude-in-chrome__computer·15:36",
    ]);
    // Static (owner, Dec 2026): no control opens it, and the approvals' own lines are not drawn.
    const line = h.target.querySelector("[data-ask-run]")!;
    expect(
      line.querySelector("button, [aria-expanded], [role=button]"),
    ).toBeNull();
    expect(line.querySelector("[data-ask-run-lines]")).toBeNull();
    expect(line.id).toBe("m10");
    for (const id of [12, 14, 16])
      expect(h.target.querySelector(`#m${id}`)).toBeNull();
  });
});

describe("the composer asks to mark a delivered thread done", () => {
  // Each test has its own thread: "Ainda não" is kept for the tab's session.
  /** An agent's launch post (`done: true, shipped: true`) in the thread. */
  const launch = (
    id: number,
    thread: string,
    author = "me@test",
    agent_name = "claude",
  ): Message => ({
    id,
    thread,
    author,
    ts: 500 + id,
    text: "Lançado.",
    kind: "agent",
    tag: "done",
    shipped: true,
    agent_name,
  });
  const post = (
    id: number,
    thread: string,
    author: string,
    agent?: string,
  ): Message => ({
    id,
    thread,
    author,
    ts: 500 + id,
    text: "Mais uma coisa",
    kind: agent ? "agent" : null,
    ...(agent ? { agent_name: agent } : {}),
  });
  // By default the thread's last post is an agent's delivery: the request opens expanded.
  const delivered = (
    thread: string,
    extra: { done?: boolean; open?: boolean; messages?: Message[] } = {},
  ): Room => ({
    ...roomWith(extra.messages ?? [launch(1, thread)]),
    epics: [
      {
        id: thread,
        title: "Cupom de Black Friday",
        done: extra.done ?? false,
        tasks: [
          {
            id: `${thread}-a`,
            title: "Criar o cupom",
            done: true,
            status: "done",
          },
          {
            id: `${thread}-b`,
            title: "Mostrar o banner",
            done: !extra.open,
            status: extra.open ? "doing" : "done",
          },
        ],
      },
    ],
  });

  test("a delivered open thread shows the request; Enter marks it done with the status pill's command", async () => {
    const h = renderComposer(delivered("t-enter"), undefined, "t-enter");
    await settle();
    expect(h.q("[data-ask-mark-done]")).not.toBeNull();
    expect(composerHidden(h.target)).toBe(true);
    expect(h.q("[data-composer-ask]")?.textContent).toContain(
      "Isso foi entregue. Marcar a thread como feita?",
    );
    const options = [...h.target.querySelectorAll("[data-ask-option]")].map(
      (el) => el.textContent?.trim(),
    );
    expect(options).toEqual(["1Marcar feito", "2Ainda não", "3Outra coisa…"]);
    // The old ghost hint ("Marcar como concluída (Tab)") is gone.
    expect(
      h.q<HTMLTextAreaElement>("[data-composer] textarea")?.placeholder,
    ).toBe("Mensagem…");
    h.q("[data-ask-option='0']")!.focus();
    press("Enter");
    await settle();
    expect(h.sent).toEqual([
      { t: "epic.status", id: "t-enter", status: "done" },
    ]);
    expect(h.q("[data-composer-ask]")).toBeNull();
    expect(composerHidden(h.target)).toBe(false);
    // The room confirms: the thread is done, nothing asks again.
    h.update(delivered("t-enter", { done: true }));
    await settle();
    expect(h.q("[data-composer-ask]")).toBeNull();
    expect(h.q("[data-ask-pill]")).toBeNull();
  });

  test("Ainda não dismisses it for the thread, also after the composer mounts again", async () => {
    const h = renderComposer(delivered("t-later"), undefined, "t-later");
    await settle();
    press("2", document.body);
    await settle();
    expect(h.sent).toHaveLength(0);
    expect(h.q("[data-composer-ask]")).toBeNull();
    expect(h.q("[data-ask-pill]")).toBeNull();
    expect(composerHidden(h.target)).toBe(false);
    const again = renderComposer(delivered("t-later"), undefined, "t-later");
    await settle();
    expect(again.q("[data-composer-ask]")).toBeNull();
    // Another delivered thread still asks.
    const other = renderComposer(delivered("t-other"), undefined, "t-other");
    await settle();
    expect(other.q("[data-ask-mark-done]")).not.toBeNull();
  });

  test("Esc gives the composer back with a pill that opens the request again", async () => {
    const h = renderComposer(delivered("t-esc"), undefined, "t-esc");
    await settle();
    press("Escape", document.body);
    await settle();
    expect(askShown(h.target)).toBe(false);
    expect(composerHidden(h.target)).toBe(false);
    expect(h.q("[data-ask-pill]")?.textContent).toContain("Isso foi entregue");
    expect(h.sent).toHaveLength(0);
    h.q("[data-ask-pill]")!.click();
    await settle();
    expect(h.q("[data-ask-mark-done]")).not.toBeNull();
  });

  test("not on a done thread, an open one, the main thread, or while your Claude's question waits", async () => {
    expect(offersMarkDone(delivered("t-x"), "t-x")).toBe(true);
    expect(offersMarkDone(delivered("t-x", { done: true }), "t-x")).toBe(false);
    expect(offersMarkDone(delivered("t-x", { open: true }), "t-x")).toBe(false);
    expect(offersMarkDone(delivered("t-x"), "main")).toBe(false);
    expect(
      offersMarkDone({ ...delivered("t-x"), members: ["you@test"] }, "t-x"),
    ).toBe(false);
    const done = renderComposer(
      delivered("t-done", { done: true }),
      undefined,
      "t-done",
    );
    await settle();
    expect(done.q("[data-composer-ask]")).toBeNull();
    expect(composerHidden(done.target)).toBe(false);
    // A question of your Claude goes first; the mark-done request waits until it is answered.
    const question = {
      ...ask(20, QUESTION, ["BLACK15", "LOJA15"]),
      thread: "t-wait",
    };
    const room = delivered("t-wait", {
      messages: [launch(1, "t-wait"), question],
    });
    const h = renderComposer(room, undefined, "t-wait");
    await settle();
    expect(h.q("[data-ask='20']")).not.toBeNull();
    expect(h.q("[data-ask-mark-done]")).toBeNull();
    press("1", document.body);
    await settle();
    expect(h.texts()).toEqual([[20, "BLACK15"]]);
    // The room takes the answer and the agent delivers again: the request opens.
    h.update(
      delivered("t-wait", {
        messages: [
          launch(1, "t-wait"),
          question,
          { ...reply(21, 20, "BLACK15"), thread: "t-wait" },
          launch(22, "t-wait"),
        ],
      }),
    );
    await settle();
    expect(h.q("[data-ask-mark-done]")).not.toBeNull();
    expect(askShown(h.target)).toBe(true);
  });

  test("expanded only while the delivery is the last post; a post by anyone else collapses it, the next delivery opens it again", () => {
    const at = (messages: Message[]) =>
      threadLaunched(delivered("t-l", { messages }), "t-l");
    expect(at([launch(1, "t-l")])).toBe(true);
    // The same agent posting again without done undoes it too ("Fazendo: …" after a partial result, thread 8a75ea69).
    expect(at([launch(1, "t-l"), post(2, "t-l", "me@test", "claude")])).toBe(
      false,
    );
    // A delivery with done: true but not shipped (an opened PR, an answer, a partial result) does not open it.
    expect(
      at([{ ...launch(1, "t-l"), shipped: undefined, text: "PR aberto." }]),
    ).toBe(false);
    // An open task blocks it: a delivery does not finish a thread whose task list says otherwise.
    expect(threadLaunched(delivered("t-l", { open: true }), "t-l")).toBe(false);
    // Its own human, another person, another agent (even of the same account) undo it.
    expect(at([launch(1, "t-l"), post(2, "t-l", "me@test")])).toBe(false);
    expect(at([launch(1, "t-l"), post(2, "t-l", "you@test")])).toBe(false);
    expect(at([launch(1, "t-l"), post(2, "t-l", "you@test", "codex")])).toBe(
      false,
    );
    expect(at([launch(1, "t-l"), post(2, "t-l", "me@test", "claude-2")])).toBe(
      false,
    );
    // The next delivery arms it again, whoever posts it.
    expect(
      at([
        launch(1, "t-l"),
        post(2, "t-l", "you@test"),
        launch(3, "t-l", "you@test", "codex"),
      ]),
    ).toBe(true);
    // Posts in other threads do not count; no delivery is no confidence.
    expect(at([launch(1, "t-l"), post(2, "main", "you@test")])).toBe(true);
    expect(at([post(1, "t-l", "you@test")])).toBe(false);
    expect(threadLaunched(delivered("t-l", { done: true }), "t-l")).toBe(false);
    expect(threadLaunched(delivered("t-l"), "main")).toBe(false);
  });

  test("without that confidence the request starts collapsed as the pill; the pill opens it", async () => {
    const room = delivered("t-fold", {
      messages: [launch(1, "t-fold"), post(2, "t-fold", "you@test")],
    });
    const h = renderComposer(room, undefined, "t-fold");
    await settle();
    expect(askShown(h.target)).toBe(false);
    expect(composerHidden(h.target)).toBe(false);
    expect(h.q("[data-ask-pill]")?.textContent).toContain("Isso foi entregue");
    h.q("[data-ask-pill]")!.click();
    await settle();
    expect(askShown(h.target)).toBe(true);
    expect(h.q("[data-ask-mark-done]")).not.toBeNull();
    // A new delivery in a collapsed thread opens it expanded.
    const other = renderComposer(
      delivered("t-fold2", {
        messages: [launch(1, "t-fold2"), post(2, "t-fold2", "you@test")],
      }),
      undefined,
      "t-fold2",
    );
    await settle();
    expect(askShown(other.target)).toBe(false);
    other.update(
      delivered("t-fold2", {
        messages: [
          launch(1, "t-fold2"),
          post(2, "t-fold2", "you@test"),
          launch(3, "t-fold2"),
        ],
      }),
    );
    await settle();
    expect(askShown(other.target)).toBe(true);
    // And a later post collapses it back.
    other.update(
      delivered("t-fold2", {
        messages: [
          launch(1, "t-fold2"),
          post(2, "t-fold2", "you@test"),
          launch(3, "t-fold2"),
          post(4, "t-fold2", "you@test"),
        ],
      }),
    );
    await settle();
    expect(askShown(other.target)).toBe(false);
    expect(other.q("[data-ask-pill]")).not.toBeNull();
  });

  test("an agent's question with options that waits hides it: the normal composer shows (thread 44d5661f)", async () => {
    const question: Message = {
      ...launch(2, "t-q", "you@test", "codex"),
      tag: null,
      text: "Qual cor do banner?",
      choices: JSON.stringify({ options: ["Azul", "Verde"] }),
    };
    const room = delivered("t-q", { messages: [launch(1, "t-q"), question] });
    expect(pendingAgentQuestion(room, "t-q")).toBe(true);
    expect(threadLaunched(room, "t-q")).toBe(false);
    const h = renderComposer(room, undefined, "t-q");
    await settle();
    expect(h.q("[data-composer-ask]")).toBeNull();
    expect(h.q("[data-ask-pill]")).toBeNull();
    expect(composerHidden(h.target)).toBe(false);
    // Answered by its human, then delivered: the request comes back expanded.
    const answered = delivered("t-q", {
      messages: [
        launch(1, "t-q"),
        question,
        { ...post(3, "t-q", "you@test"), reply_to: 2 },
        launch(4, "t-q", "you@test", "codex"),
      ],
    });
    expect(pendingAgentQuestion(answered, "t-q")).toBe(false);
    h.update(answered);
    await settle();
    expect(askShown(h.target)).toBe(true);
    // A closed question does not wait either.
    const closed = delivered("t-q", {
      messages: [
        {
          ...question,
          choices: JSON.stringify({ options: ["Azul"], closed: true }),
        },
        launch(4, "t-q", "you@test", "codex"),
      ],
    });
    expect(pendingAgentQuestion(closed, "t-q")).toBe(false);
  });

  test("a public question with choices that waits keeps the normal composer; only its person's answer brings the request back", async () => {
    // An agent's public message with choices (not a private ask of your Claude), as the owner's @bugmac posted.
    const question: Message = {
      ...ask(30, "Edito no Studio e publico?", [
        "Sim, edita no Studio e publica",
        "Não, eu faço no Studio",
      ]),
      thread: "t-public",
    };
    const room = delivered("t-public", {
      messages: [launch(1, "t-public"), question],
    });
    expect(pendingAgentQuestion(room, "t-public")).toBe(true);
    const h = renderComposer(room, undefined, "t-public");
    await settle();
    expect(h.q("[data-composer-ask]")).toBeNull();
    expect(h.q("[data-ask-pill]")).toBeNull();
    expect(composerHidden(h.target)).toBe(false);
    // Someone else's reply does not answer it (only its person does, as in ChoicesView).
    const other: Message = {
      ...reply(31, 30, "Sim, edita no Studio e publica"),
      author: "you@test",
      thread: "t-public",
    };
    h.update(
      delivered("t-public", {
        messages: [launch(1, "t-public"), question, other],
      }),
    );
    await settle();
    expect(h.q("[data-composer-ask]")).toBeNull();
    expect(h.q("[data-ask-pill]")).toBeNull();
    expect(composerHidden(h.target)).toBe(false);
    // Its answer arrives: nothing waits, so the request is back, collapsed as the pill (the answer is the last post).
    const answer = {
      ...reply(32, 30, "Não, eu faço no Studio"),
      thread: "t-public",
    };
    h.update(
      delivered("t-public", {
        messages: [launch(1, "t-public"), question, other, answer],
      }),
    );
    await settle();
    expect(h.q("[data-ask-pill]")?.textContent).toContain("Isso foi entregue");
    h.q("[data-ask-pill]")!.click();
    await settle();
    expect(h.q("[data-ask-mark-done]")).not.toBeNull();
  });
});

describe("the thread's waits on you in the same bar (waits/doneAction.ts)", () => {
  const wait = (ref: string, text = "") => ({
    ref,
    thread: "main",
    text,
    author: "you@test",
    ts: 1,
  });
  const ask = (id: number): Message => ({
    id,
    thread: "main",
    author: "you@test",
    ts: 1_000 + id,
    text: "@me topa a versão 2?",
    kind: null,
  });
  test("a message for you starts as the pill; the bar offers Responder and ✓ Feito, which waits for Desfazer", async () => {
    const resolved: string[] = [];
    const h = renderComposer(roomWith([ask(7)]), undefined, "main", {
      waits: [wait("m7", "@me topa a versão 2?")],
      resolveWait: async (ref) => {
        resolved.push(ref);
        return true;
      },
    });
    await settle();
    expect(askShown(h.target)).toBe(false);
    expect(composerHidden(h.target)).toBe(false);
    expect(h.q("[data-ask-pill]")?.textContent).toContain(
      "Uma mensagem pra você",
    );
    h.q("[data-ask-pill]")!.click();
    await settle();
    expect(h.q("[data-ask-wait]")?.dataset.askWait).toBe("m7");
    expect(
      [...h.target.querySelectorAll("[data-ask-option]")].map((el) =>
        el.textContent?.trim(),
      ),
    ).toEqual(["1Responder", "2Feito"]);
    press("2", document.body);
    await settle();
    expect(h.q("[data-ask-wait]")).toBeNull();
    expect(h.q("[data-done-undo]")).not.toBeNull();
    expect(resolved).toEqual([]);
    h.q("[data-done-undo-button]")!.click();
    await settle();
    expect(h.q("[data-done-undo]")).toBeNull();
    expect(h.q("[data-ask-pill]")).not.toBeNull();
    expect(resolved).toEqual([]);
  });
  test("Responder replies to the message in the composer", async () => {
    const h = renderComposer(roomWith([ask(7)]), undefined, "main", {
      waits: [wait("m7")],
    });
    await settle();
    h.q("[data-ask-pill]")!.click();
    await settle();
    press("1", document.body);
    await settle();
    expect(askShown(h.target)).toBe(false);
    expect(
      get(
        h.drafts.entry({ account: "me@test", roomId: "r", thread: "main" })
          .state,
      ).replyId,
    ).toBe(7);
  });
  test("a task in review: Aprovar sends the task's status; Ciente resolves an answer at once", async () => {
    const resolved: string[] = [];
    const h = renderComposer(roomWith([]), undefined, "main", {
      waits: [wait("tk1", "Landing nova"), wait("r9", "Achei 4 concorrentes")],
      resolveWait: async (ref) => {
        resolved.push(ref);
        return true;
      },
    });
    await settle();
    h.q("[data-ask-pill]")!.click();
    await settle();
    expect(h.q("[data-ask-wait]")?.dataset.askWait).toBe("tk1");
    press("1", document.body);
    await settle();
    expect(h.sent).toEqual([{ t: "task.status", id: "k1", status: "done" }]);
    expect(h.q("[data-ask-wait]")?.dataset.askWait).toBe("r9");
    press("1", document.body);
    await settle();
    expect(resolved).toEqual(["r9"]);
    expect(h.q("[data-composer-ask]")).toBeNull();
  });
});
