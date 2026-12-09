// The permission card of the user center (web/features/user-center/AskRow.svelte), compiled and run in Happy DOM.
// Only fetch is a stub, so the test reads each answer that the card sends to the room.
// Run with: bun test --conditions=browser scripts/permission-card-dom.test.ts
import { afterEach, expect, test } from "bun:test";
import { plugin } from "bun";
import { readFileSync } from "node:fs";
import { compile, compileModule } from "svelte/compiler";
import { Window as HappyDOMWindow } from "happy-dom";
import type { z } from "zod";
import type { MeWait } from "../shared/schemas";
import type { RoomTarget } from "../web/features/home/model";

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
  "HTMLInputElement",
  "HTMLMediaElement",
  "HTMLAnchorElement",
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
      ["getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame"].includes(key)
        ? value.bind(window)
        : value,
    configurable: true,
    writable: true,
  });
}
plugin({
  name: "permission-card-components",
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
const { default: AskRow } = await import("../web/features/user-center/AskRow.svelte");

type Wait = z.infer<typeof MeWait>;
const CHOICES = JSON.stringify({ options: ["Aprovar", "Negar"], multi: false });
const COMMAND =
  "bun run db:migrate --env staging && bun scripts/report.ts --out reports/weekly-summary.md --format markdown --include-charts --since 2026-12-01";
const permission = (id: number, text: string, room = "room01"): Wait => ({
  book_id: room,
  room: "Example Agent",
  ref: `a${id}`,
  thread: "main",
  topic: "",
  author: "",
  author_name: "",
  text,
  ts: id,
  about: CHOICES,
});
const BASH = permission(
  3,
  `⏸ Seu Claude pede permissão: **Bash** · Roda as migrações no banco de teste e gera o relatório da semana \`${COMMAND}\``,
);
const MCP = permission(
  4,
  "⏸ Seu Claude pede permissão: **mcp__example__create_issue** `title: Revisar o checkout · labels: bug, checkout`",
);

const sent: { room: string; text?: string; reply_to?: number }[] = [];
let refuse = new Set<string>();
const realFetch = globalThis.fetch;
globalThis.fetch = (async (_url: string, init?: RequestInit) => {
  const [call] = JSON.parse(String(init?.body)) as {
    id: number;
    params: { room: string; command: { text?: string; reply_to?: number } };
  }[];
  sent.push({ room: call!.params.room, ...call!.params.command });
  return new Response(
    JSON.stringify([
      refuse.has(call!.params.room)
        ? { jsonrpc: "2.0", id: call!.id, error: { code: -32000, message: "no" } }
        : { jsonrpc: "2.0", id: call!.id, result: { events: [] } },
    ]),
  );
}) as typeof fetch;

const views: ReturnType<typeof mount>[] = [];
afterEach(() => {
  for (const view of views.splice(0)) unmount(view);
  document.body.innerHTML = "";
  sent.length = 0;
  refuse = new Set();
});
process.on("exit", () => {
  globalThis.fetch = realFetch;
});
async function settle() {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
    flushSync();
    await tick();
  }
}
function render(waits: Wait[], lang: "pt" | "en" = "pt") {
  const opened: RoomTarget[] = [];
  let answered = 0;
  const target = document.createElement("div");
  document.body.append(target);
  views.push(
    mount(AskRow, {
      target,
      props: {
        waits,
        lang,
        onopen: (place: RoomTarget) => opened.push(place),
        onanswered: () => answered++,
      },
    }),
  );
  flushSync();
  return { target, opened, answered: () => answered };
}
const button = (root: Element, name: string) => {
  const found = [...root.querySelectorAll("button")].find(
    (node) => (node.getAttribute("aria-label") ?? node.textContent ?? "").trim() === name,
  );
  if (!found) throw new Error(`no button "${name}"`);
  return found as HTMLButtonElement;
};

test("the card names the tool, says what it does, and opens the whole command on a click", async () => {
  const { target } = render([BASH]);
  const card = target.querySelector("[data-agent-ask='a3']")!;
  expect(card.querySelector("[data-agent-ask-request]")?.textContent).toContain("Bash");
  expect(card.querySelector("[data-agent-ask-about]")?.textContent).toBe(
    "Roda as migrações no banco de teste e gera o relatório da semana",
  );
  const toggle = card.querySelector("[data-agent-ask-input-toggle]") as HTMLButtonElement;
  // Closed: one line, with the whole command in its tooltip.
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(toggle.getAttribute("title")).toBe(COMMAND);
  expect(card.querySelector("[data-agent-ask-input]")).toBeNull();
  toggle.click();
  await settle();
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  const input = card.querySelector("[data-agent-ask-input]")!;
  expect(toggle.getAttribute("aria-controls")).toBe(input.id);
  expect(input.textContent?.trim()).toBe(COMMAND);
  expect(input.className).toContain("max-h-40");
  expect(input.className).toContain("overflow-y-auto");
  // Aprovar and Negar both name the request for a screen reader.
  const summary = card.querySelector("p[id$='-summary']")!;
  expect(button(card, "Aprovar").getAttribute("aria-describedby")).toBe(summary.id);
  expect(button(card, "Negar").getAttribute("aria-describedby")).toBe(summary.id);
});

test("Negar answers Negar to the request (permission_wait reads a deny); Ver na sala opens the message", async () => {
  const { target, opened, answered } = render([BASH]);
  const card = target.querySelector("[data-agent-ask='a3']")!;
  // One request: no bulk button.
  expect(card.querySelector("[data-agent-ask-all]")).toBeNull();
  button(card, "Ver o pedido na sala Example Agent").click();
  expect(opened).toEqual([{ roomId: "room01", thread: "main", messageId: 3 }]);
  button(card, "Negar").click();
  await settle();
  expect(sent).toMatchObject([{ room: "room01", text: "Negar", reply_to: 3 }]);
  expect(answered()).toBe(1);
});

test("Aprovar os 2 pedidos lists both first; Cancelar sends nothing, the second click approves each", async () => {
  const { target, answered } = render([MCP, BASH]);
  // The oldest shows; the bulk button counts the permissions.
  const card = target.querySelector("[data-agent-ask='a3']")!;
  button(card, "Aprovar os 2 pedidos").click();
  await settle();
  const confirm = card.querySelector("[data-agent-ask-confirm]")!;
  expect(confirm.textContent).toContain("Aprovar estes 2 pedidos?");
  const items = [...confirm.querySelectorAll("li")].map((li) => li.textContent?.replace(/\s+/g, " ").trim());
  expect(items[0]).toContain("Bash");
  expect(items[1]).toContain("create_issue");
  expect(document.activeElement).toBe(button(confirm, "Aprovar os 2"));
  button(confirm, "Cancelar").click();
  await settle();
  expect(card.querySelector("[data-agent-ask-confirm]")).toBeNull();
  expect(sent).toEqual([]);
  button(card, "Aprovar os 2 pedidos").click();
  await settle();
  button(card.querySelector("[data-agent-ask-confirm]")!, "Aprovar os 2").click();
  await settle();
  expect(sent).toMatchObject([
    { text: "Aprovar", reply_to: 3 },
    { text: "Aprovar", reply_to: 4 },
  ]);
  expect(answered()).toBe(1);
});

test("a plan only opens in its room; English copy", () => {
  const plan = { ...permission(5, "⏸ Seu Claude quer seguir com este plano: "), room: "Example Agent" };
  const { target } = render([plan, BASH], "en");
  const card = target.querySelector("[data-agent-ask]")!;
  expect(card.getAttribute("data-agent-ask")).toBe("a3");
  expect(card.textContent).toContain("2 agents need you");
  expect(button(card, "Approve")).toBeTruthy();
  expect(button(card, "Deny")).toBeTruthy();
  // The plan is not in the bulk approval: with one permission, there is none.
  expect(card.querySelector("[data-agent-ask-all]")).toBeNull();
  const only = render([plan], "en").target.querySelector("[data-agent-ask='a5']")!;
  expect(only.querySelector("[data-agent-ask-approve]")).toBeNull();
  expect(button(only, "Reply")).toBeTruthy();
  expect(only.textContent).toContain("Read it in the room before you approve.");
});
