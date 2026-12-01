// "Aprovar tudo" in the app (src/autoApprove.ts): the user center's ask row offers Aprovar, Negar and Aprovar tudo for
// a permission (no "Detalhes"), only Responder for a question; "Seus agents" shows "aprovando tudo" on an agent with
// it on, and that badge turns it off. Real components compiled and run in Happy DOM; the network is a stub.
// Run with: bun test --conditions=browser scripts/approve-all-dom.test.ts
import { afterEach, expect, test } from "bun:test";
import { plugin } from "bun";
import { readFileSync } from "node:fs";
import { writable } from "svelte/store";
import { compile, compileModule } from "svelte/compiler";
import { Window as HappyDOMWindow } from "happy-dom";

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
  "HTMLButtonElement",
  "HTMLMediaElement",
  "HTMLInputElement",
  "SVGElement",
  "DocumentFragment",
  "Text",
  "Comment",
  "MutationObserver",
  "Event",
  "MouseEvent",
  "KeyboardEvent",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
]) {
  const value = key === "window" ? window : Reflect.get(window, key);
  Object.defineProperty(globalThis, key, {
    value:
      typeof value === "function" &&
      [
        "getComputedStyle",
        "requestAnimationFrame",
        "cancelAnimationFrame",
      ].includes(key)
        ? value.bind(window)
        : value,
    configurable: true,
    writable: true,
  });
}
plugin({
  name: "approve-all-components",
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
const AskRow = (await import("../web/features/user-center/AskRow.svelte"))
  .default;
const AgentRows = (await import("../web/features/agents/AgentRows.svelte"))
  .default;

const mounted: Record<string, unknown>[] = [];
afterEach(() => {
  for (const m of mounted.splice(0)) flushSync(() => void unmount(m));
  document.body.innerHTML = "";
});
async function settle() {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
    flushSync();
    await tick();
  }
}
const wait = (ref: string, text: string, options: string[]) => ({
  book_id: "r1",
  room: "Loja",
  ref,
  thread: "main",
  topic: "",
  author: "",
  author_name: "",
  text,
  ts: 1,
  about: JSON.stringify({ options, multi: false }),
});
const buttons = (el: Element) =>
  [...el.querySelectorAll("button")].map((b) => b.textContent?.trim());

test("a permission gets Aprovar, Negar and Aprovar tudo, which turns it on for the ask's agent; a question only Responder", async () => {
  const sent: { url: string; body: unknown }[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    sent.push({
      url: String(input),
      body: JSON.parse(String(init?.body ?? "null")),
    });
    return new Response(
      JSON.stringify({ ok: true, agent: "a_1", approved: 1 }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;
  try {
    let answered = 0;
    const target = document.createElement("div");
    document.body.append(target);
    mounted.push(
      mount(AskRow, {
        target,
        props: {
          waits: [
            wait("a7", "⏸ Seu Claude pede permissão: **Bash**\n`ls`", [
              "Aprovar",
              "Negar",
            ]),
          ],
          lang: "pt",
          onopen: () => {},
          onanswered: () => void answered++,
        },
      }),
    );
    await settle();
    expect(buttons(target)).toEqual(["Aprovar", "Negar", "Aprovar tudo"]);
    expect(target.textContent).not.toContain("Detalhes");
    (
      target.querySelector("[data-ask-approve-all]") as HTMLButtonElement
    ).click();
    await settle();
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toEndWith("/api/books/r1/auto-approve");
    expect(sent[0].body).toEqual({ on: true, message: 7 });
    expect(answered).toBe(1);

    const other = document.createElement("div");
    document.body.append(other);
    mounted.push(
      mount(AskRow, {
        target: other,
        props: {
          waits: [wait("a8", "❓ Seu Claude pergunta: qual?", ["A", "B"])],
          lang: "pt",
          onopen: () => {},
          onanswered: () => {},
        },
      }),
    );
    await settle();
    expect(buttons(other)).toEqual(["Responder"]);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("Seus agents: an agent with it on says aprovando tudo, and the badge turns it off", async () => {
  const calls: [string, boolean][] = [];
  const row = (id: string, name: string, auto: boolean) => ({
    id,
    name,
    kind: "claude" as const,
    machine: null,
    machine_name: null,
    managed: true,
    online: true,
    on: true,
    listening: true,
    ...(auto ? { auto_approve: true } : {}),
  });
  const owner = {
    account: "me@test",
    state: writable({ now: 0 }),
    current: () => true,
    setAutoApprove: async (id: string, on: boolean) => {
      calls.push([id, on]);
      return null;
    },
  };
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(
    mount(AgentRows, {
      target,
      props: {
        owner: owner as never,
        lang: "pt",
        data: {
          claude_on: true,
          sandboxes: [],
          agents: [],
          machines: [],
          mine: [row("a_1", "claude", true), row("a_2", "claude-2", false)],
        } as never,
      },
    }),
  );
  await settle();
  const badge = target.querySelector(
    '[data-agent-auto-approve="a_1"]',
  ) as HTMLButtonElement;
  expect(badge?.textContent?.trim()).toBe("aprovando tudo");
  expect(badge.getAttribute("aria-label")).toContain(
    "Parar de aprovar tudo de @claude",
  );
  expect(target.querySelector('[data-agent-auto-approve="a_2"]')).toBeNull();
  badge.click();
  await settle();
  expect(calls).toEqual([["a_1", false]]);
});
