// Channel bots (web/features/hooks/BotsSection): the room's people panel lists them with the BOT tag, "Adicionar bot"
// shows the token and the signing secret once with copy buttons, remove asks first, and a DM has no bots section.
// Run with: bun test --conditions=browser scripts/bots-dom.test.ts
import { afterEach, expect, test } from "bun:test";
import { plugin } from "bun";
import { readFileSync } from "node:fs";
import { compile, compileModule } from "svelte/compiler";
import { Window as HappyDOMWindow } from "happy-dom";
import {
  createBotsApi,
  botUrlProblem,
  listMyBots,
} from "../web/features/hooks/botsApi";
import { fakeBotsFetch } from "../web/features/hooks/botsFake";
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
const { flushSync, tick, unmount, mount } = await import("svelte");

const bot = (id: string, name: string) => ({
  id,
  agent_id: `a_${id}`,
  name,
  url: "https://bots.example.test/deco",
  created_by: "me@test",
  created_at: 1_000,
  status: "active" as const,
  avatar_url: null,
});
const t = (s: string, vars?: Record<string, string | number>) =>
  s.replace(/\{(\w+)\}/g, (_, key) => String(vars?.[key] ?? ""));
const copies: string[] = [];
document.execCommand = ((cmd: string) => {
  const field = document.activeElement;
  if (cmd === "copy" && field instanceof HTMLTextAreaElement)
    copies.push(field.value);
  return true;
}) as typeof document.execCommand;

const active: { destroy(): void }[] = [];
afterEach(() => {
  for (const view of active.splice(0)) view.destroy();
  copies.length = 0;
  document.body.innerHTML = "";
});
async function settle() {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
    flushSync();
    await tick();
  }
}
async function section(fake = fakeBotsFetch([bot("bot_1", "Slack")])) {
  const { default: BotsSection } =
    await import("../web/features/hooks/BotsSection.svelte");
  const view = mount(BotsSection, {
    target: document.body,
    props: {
      roomId: "r",
      t,
      api: createBotsApi("r", fake),
      myBots: () => listMyBots(fake),
    },
  });
  active.push({ destroy: () => void unmount(view) });
  await settle();
}
const q = (sel: string) => document.body.querySelector<HTMLElement>(sel)!;
const click = async (sel: string) => {
  q(sel).click();
  await settle();
};
const type = async (sel: string, value: string) => {
  const input = q(sel) as HTMLInputElement;
  input.value = value;
  input.dispatchEvent(new window.Event("input", { bubbles: true }));
  await settle();
};
const submit = async () => {
  q("[data-bot-submit]")
    .closest("form")!
    .dispatchEvent(
      new window.Event("submit", { bubbles: true, cancelable: true }),
    );
  await settle();
};

test("the room's bots are listed with the BOT tag and a remove button", async () => {
  await section();
  const row = q("[data-bot=bot_1]");
  expect(row.textContent).toContain("Slack");
  expect(row.querySelector("[data-webhook-mark]")).not.toBeNull();
  expect(q("[data-bot-remove=bot_1]")).not.toBeNull();
});

test("Adicionar bot validates name and URL (https, port 443) before any request", async () => {
  const calls: string[] = [];
  const fake = fakeBotsFetch([]);
  await section(async (input, init) => {
    calls.push(init?.method ?? "GET");
    return fake(input, init);
  });
  await click("[data-bot-add]");
  expect(document.body.textContent).toContain(
    "Este bot recebe o que for dirigido a ele nesta sala (só mensagens públicas).",
  );
  await submit();
  expect(q("[data-bot-dialog]").textContent).toContain("Dê um nome ao bot.");
  await type("[data-bot-name]", "Slack");
  for (const bad of ["http://a.test/x", "https://a.test:8443/x", "nope"]) {
    await type("[data-bot-url]", bad);
    await submit();
    expect(q("[data-bot-dialog]").textContent).toContain("porta 443");
  }
  expect(calls).toEqual(["GET"]);
  expect(botUrlProblem("https://a.test:443/x")).toBe(false);
  expect(botUrlProblem("https://a.test/x")).toBe(false);
  expect(botUrlProblem("https://a.test/events/{bot_id}")).toBe(false);
  expect(botUrlProblem("https://a.test/e?b={bot_id}&c={bot_id}")).toBe(false);
  expect(botUrlProblem("https://{bot_id}.a.test/x")).toBe(true);
  expect(botUrlProblem("https://a.test:{bot_id}/x")).toBe(true);
});

test("a new bot shows its token and signing secret once, with copy buttons, and then they are gone", async () => {
  await section(fakeBotsFetch([]));
  await click("[data-bot-add]");
  await type("[data-bot-name]", "Slack");
  await type("[data-bot-url]", "https://bots.example.test/deco");
  await submit();
  expect(q("[data-bot-secret=token]").textContent).toBe("tok_1");
  expect(q("[data-bot-secret=signing]").textContent).toBe("sig_1");
  expect(q("[data-bot-warning]").textContent).toContain("só desta vez");
  await click("[data-bot-copy=token]");
  await click("[data-bot-copy=signing]");
  expect(copies).toEqual(["tok_1", "sig_1"]);
  expect(q("[data-bot=bot_1]").textContent).toContain("Slack");
  await click("[data-bot-done]");
  await click("[data-bot-add]");
  expect(document.body.querySelector("[data-bot-secret]")).toBeNull();
  expect(document.body.textContent).not.toContain("tok_1");
});

const png = (size = 10) =>
  new window.File([new Uint8Array(size)], "a.png", { type: "image/png" });
const chooseFile = async (selector: string, file: File) => {
  const input = q("[data-bot-file]") as HTMLInputElement;
  q(selector).click();
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  input.dispatchEvent(new window.Event("change", { bubbles: true }));
  await settle();
};

test("a bot's picture is changed and removed from its row; no picture keeps the default tile", async () => {
  await section();
  const row = q("[data-bot=bot_1]");
  expect(row.querySelector("[data-hook-face]")).not.toBeNull();
  expect(row.querySelector("[data-webhook-picture]")).toBeNull();
  expect(row.querySelector("[data-bot-image-remove]")).toBeNull();
  await chooseFile("[data-bot-image=bot_1]", png());
  expect(
    q("[data-bot=bot_1] [data-webhook-picture]").getAttribute("src"),
  ).toContain("/bot-avatar/bot_1");
  await click("[data-bot-image-remove=bot_1]");
  expect(
    q("[data-bot=bot_1]").querySelector("[data-webhook-picture]"),
  ).toBeNull();
});

test("a picture over 256 KB, empty or of another type is refused kindly before any upload", async () => {
  const calls: string[] = [];
  const fake = fakeBotsFetch([bot("bot_1", "Slack")]);
  await section(async (input, init) => {
    calls.push(init?.method ?? "GET");
    return fake(input, init);
  });
  await chooseFile("[data-bot-image=bot_1]", png(256_001));
  expect(q("[data-bots]").textContent).toContain("A imagem passa de 256 KB");
  await chooseFile("[data-bot-image=bot_1]", png(0));
  expect(q("[data-bots]").textContent).toContain("A imagem está vazia");
  await chooseFile(
    "[data-bot-image=bot_1]",
    new window.File(["x"], "a.gif", { type: "image/gif" }),
  );
  expect(q("[data-bots]").textContent).toContain("PNG, JPEG ou WebP.");
  expect(calls).toEqual(["GET"]);
});

test("Adicionar bot takes an optional picture, sent after the install; without one nothing is uploaded", async () => {
  const calls: string[] = [];
  const fake = fakeBotsFetch([]);
  await section(async (input, init) => {
    calls.push(init?.method ?? "GET");
    return fake(input, init);
  });
  await click("[data-bot-add]");
  await type("[data-bot-name]", "Slack");
  await type("[data-bot-url]", "https://bots.example.test/deco");
  await chooseFile("[data-bot-pick]", png());
  expect(q("[data-bot-picked]").textContent).toBe("a.png");
  await submit();
  expect(calls).toEqual(["GET", "POST", "PUT"]);
  expect(q("[data-bot-secret=token]").textContent).toBe("tok_1");
  expect(
    q("[data-bot=bot_1] [data-webhook-picture]").getAttribute("src"),
  ).toContain("/bot-avatar/bot_1");
  await click("[data-bot-done]");
  await click("[data-bot-add]");
  expect(document.body.querySelector("[data-bot-picked]")).toBeNull();
  await type("[data-bot-name]", "Discord");
  await type("[data-bot-url]", "https://bots.example.test/d");
  await submit();
  expect(calls).toEqual(["GET", "POST", "PUT", "POST"]);
});

test("remove asks first and then drops the bot", async () => {
  const calls: string[] = [];
  const fake = fakeBotsFetch([bot("bot_1", "Slack")]);
  await section(async (input, init) => {
    calls.push(
      `${init?.method ?? "GET"} ${new URL(String(input), "http://x").pathname}`,
    );
    return fake(input, init);
  });
  await click("[data-bot-remove=bot_1]");
  expect(calls).not.toContain("DELETE /api/books/r/bots/bot_1");
  [...document.body.querySelectorAll("button")]
    .find(
      (b) =>
        b.textContent?.trim() === "Remover" && b.closest("[role=alertdialog]"),
    )!
    .click();
  await settle();
  expect(calls).toContain("DELETE /api/books/r/bots/bot_1");
  expect(document.body.querySelector("[data-bot=bot_1]")).toBeNull();
});

test("the people panel has the bots section in a room and none in a DM", async () => {
  const { default: PeoplePanel } =
    await import("../web/features/people/PeoplePanel.svelte");
  const base = {
    me: "me@test",
    members: ["me@test", "you@test"],
    invited: [],
    online: [],
    book: { title: "Sala", owner: "me@test" },
    names: {},
    avatars: {},
  };
  const vb = {
    t,
    name: (e: string) => e,
    ago: () => "agora",
    avatarVersion: () => undefined,
  };
  for (const [id, expected] of [
    ["r", true],
    ["dm0123456789abcdef0123", false],
  ] as const) {
    const view = mount(PeoplePanel, {
      target: document.body,
      props: { room: { id, ...base } as never, vb },
    });
    await settle();
    expect(document.body.querySelector("[data-bots]") !== null).toBe(expected);
    unmount(view);
    document.body.innerHTML = "";
  }
});

const mineBot = {
  id: "0123456789abcdef",
  name: "Deploy bot",
  avatar_url: null,
  rooms: [{ room: "other", title: "Outra sala", status: "active" as const }],
};

test("Adicionar bot existente: picks one of my bots, shows the privacy notice, installs it by from_room with no token and lists it", async () => {
  const calls: { method: string; body: string }[] = [];
  const fake = fakeBotsFetch([], [mineBot]);
  await section(async (input, init) => {
    calls.push({
      method: init?.method ?? "GET",
      body: String(init?.body ?? ""),
    });
    return fake(input, init);
  });
  await click("[data-bot-add]");
  await click("[data-bot-mode-existing]");
  expect(q("[data-bot-choice]").textContent).toContain("Outra sala");
  expect(q("[data-bot-privacy]").textContent).toContain("mensagens públicas");
  await submit();
  expect(q("[data-bot-dialog]").textContent).toContain("Escolha um bot.");
  await click(`[data-bot-choice="${mineBot.id}"]`);
  expect((q("[data-bot-name]") as HTMLInputElement).value).toBe("Deploy bot");
  await submit();
  expect(q(`[data-bot=${mineBot.id}]`).textContent).toContain("Deploy bot");
  const post = calls.find((c) => c.method === "POST")!;
  expect(JSON.parse(post.body)).toEqual({
    name: "Deploy bot",
    bot_id: mineBot.id,
    from_room: "other",
  });
});

test("Adicionar bot existente: 'Tenho o token' asks for id and token; a wrong one says so, a good one adds the bot", async () => {
  await section(fakeBotsFetch([], []));
  await click("[data-bot-add]");
  await click("[data-bot-mode-existing]");
  expect(q("[data-bot-none]")).not.toBeNull();
  await click("[data-bot-token-toggle]");
  await type("[data-bot-name]", "Slack");
  await submit();
  expect(q("[data-bot-dialog]").textContent).toContain(
    "Informe o id e o token",
  );
  await type("[data-bot-token-id]", "0123456789abcdef");
  await type("[data-bot-token]", "wrong");
  await submit();
  expect(q("[data-bot-dialog]").textContent).toContain(
    "confira o id e o token",
  );
  await type("[data-bot-token]", "good");
  await submit();
  expect(q("[data-bot=0123456789abcdef]")).not.toBeNull();
});

test("a bot already in this room is not offered again, and removing says that the last room deletes the bot", async () => {
  await section(
    fakeBotsFetch([{ ...bot(mineBot.id, "Deploy bot") }], [mineBot]),
  );
  await click("[data-bot-add]");
  await click("[data-bot-mode-existing]");
  expect(document.body.querySelector("[data-bot-choice]")).toBeNull();
});

test("removing a bot says that the last room deletes it", async () => {
  await section();
  await click("[data-bot-remove=bot_1]");
  expect(document.body.textContent).toContain(
    "Se esta for a última sala do bot, o bot é apagado e o token deixa de valer.",
  );
});
