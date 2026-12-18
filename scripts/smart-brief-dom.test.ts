// chat's summary of the day in the smart Inbox (web/features/smart-inbox/SmartBrief.svelte), compiled and run in Happy
// DOM with a fake port: its groups, "Parecem concluídas" one by one (✓ and x on each row, E, M, J and K on the focused
// row, its receipt in place with "Desfazer"), "Concluir todas (N)" with 5 s of "Desfazer" before the server,
// "Lembrar" only after a confirm, and "Triar agora" one row at a time with E, S, M, J, Enter and Esc, to "Tudo em dia".
// Run with: bun test --conditions=browser scripts/smart-brief-dom.test.ts
import { afterEach, expect, test } from "bun:test";
import { plugin } from "bun";
import { readFileSync } from "node:fs";
import { compile, compileModule } from "svelte/compiler";
import { Window as HappyDOMWindow } from "happy-dom";
import type { InboxBrief } from "../shared/inboxBrief";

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
  "HTMLProgressElement",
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
  name: "smart-brief-components",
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
const { default: SmartBrief } =
  await import("../web/features/smart-inbox/SmartBrief.svelte");

const NOW = Date.now();
const H = 3600e3;
const place = (thread: string, title: string, since = NOW - H) => ({
  key: `prod00000001/${thread}`,
  book: "prod00000001",
  room: "Produto",
  thread,
  title,
  since,
});
const BRIEF: InboxBrief = {
  v: 1,
  day: "2026-12-17",
  at: NOW,
  name: "Ana",
  needs: [
    {
      ...place("e1", "Plano Q1", NOW - 48 * H),
      verb: "decide",
      refs: ["a5"],
      msg: 5,
      line: "Qual canal?",
    },
    { ...place("e2", "Paridade"), verb: "review", refs: ["t7"], who: "Bia" },
  ],
  done: [
    { ...place("r1", "Review #1308"), proof: "delivered" },
    {
      ...place("r2", "Review #1291"),
      proof: "said",
      quote: "pronto pra fechar",
    },
  ],
  stuck: [
    {
      ...place("k1", "Webhook do PR feed", NOW - 50 * H),
      who: { email: "rafa@example.test", name: "Rafa", handle: "rafa" },
      line: "o token é por sala?",
    },
  ],
  total: { needs: 2, done: 2, stuck: 1 },
};

type Call = [string, ...unknown[]];
function fake() {
  const calls: Call[] = [];
  const port = {
    open: (row: unknown) => void calls.push(["open", row]),
    done: async (rows: unknown) => (calls.push(["done", rows]), true),
    snooze: async (row: unknown, until: number) => (
      calls.push(["snooze", row, until]),
      true
    ),
    remind: async (row: unknown, text: string) => (
      calls.push(["remind", row, text]),
      true
    ),
    keep: async (row: unknown) => (calls.push(["keep", row]), true),
  };
  return { calls, port };
}
const vb = {
  t: (text: string, vars?: Record<string, string | number>) =>
    text.replace(/\{(\w+)\}/g, (_, k: string) => String(vars?.[k] ?? "")),
  name: (email: string) => email,
  avatarVersion: () => null,
  ago: (ts: number) => `${Math.round((Date.now() - ts) / H)} h`,
  hhmm: () => "09:00",
  waiting: () => false,
  locale: "pt-BR",
};
let id = 100;
let app: ReturnType<typeof mount> | null = null;
function draw(brief = BRIEF, officialInboxChat = true, messageId = ++id) {
  const target = document.createElement("div");
  document.body.append(target);
  const f = fake();
  app = mount(SmartBrief, {
    target,
    props: {
      brief,
      message: {
        id: messageId,
        ts: Date.parse("2026-12-17T09:00:00"),
        author: "ai",
      } as never,
      roomId: "si" + "a".repeat(20),
      officialInboxChat,
      port: f.port,
      vb: vb as never,
    },
  });
  flushSync();
  return { target, messageId, ...f };
}
const q = (root: ParentNode, sel: string) =>
  root.querySelector(sel) as HTMLElement | null;
const key = (k: string) => {
  // From the page, as a browser sends it: the window sees it in capture, then when it bubbles.
  (document.activeElement ?? document.body).dispatchEvent(
    new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }),
  );
  flushSync();
};
afterEach(() => {
  if (app) unmount(app);
  app = null;
  document.body.innerHTML = "";
});

test("the groups: what needs you with what to do and since when, what looks done with its proof, and who a stuck thread waits on", async () => {
  const { target, calls } = draw();
  expect(q(target, "[data-brief-headline]")?.textContent).toContain(
    "2 precisam de você, 2 parecem concluídas e 1 está parada.",
  );
  const needs = [...target.querySelectorAll("[data-brief-need]")];
  expect(needs.map((n) => n.textContent?.replace(/\s+/g, " ").trim())).toEqual([
    "Plano Q1decidir · há 48 h",
    "Paridaderevisar · há 1 h",
  ]);
  // Each row that looks done: its title and why (mock chat-inbox-v3, item 2).
  const done = [...target.querySelectorAll("[data-brief-done-row]")];
  expect(done.map((n) => n.textContent?.replace(/\s+/g, " ").trim())).toEqual([
    "Review #1308entregue pelo agent · Produto",
    "Review #1291“pronto pra fechar” · Produto",
  ]);
  expect(q(target, "[data-brief-conclude]")?.textContent).toBe(
    "Concluir todas (2)",
  );
  expect(q(target, "[data-brief-done-keys]")?.textContent).toContain(
    "manter aberta",
  );
  expect(q(target, "[data-brief-stuck]")?.textContent).toContain("espera Rafa");
  // A row opens its thread, at its message.
  (q(needs[0]!, "button") as HTMLButtonElement).click();
  expect(calls).toEqual([
    ["open", { book: "prod00000001", thread: "e1", msg: 5 }],
  ]);
  expect(q(target, "[data-brief-triage]")?.textContent).toContain(
    "Triar agora",
  );
  // What looks done is in the triage too (mock chat-inbox-v3, item 3).
  expect(target.textContent).toContain("5 itens · uns 3 min");
});

test("Parecem concluídas one by one: a click opens the thread, ✓ folds the row into Concluída · Desfazer, x keeps it open", async () => {
  const { target, calls } = draw();
  q(target, "[data-brief-done-open='prod00000001/r1']")!.click();
  expect(calls).toEqual([["open", { book: "prod00000001", thread: "r1" }]]);
  calls.length = 0;
  q(target, "[data-brief-done-conclude='prod00000001/r1']")!.click();
  flushSync();
  const receipt = q(target, "[data-brief-done-receipt='prod00000001/r1']");
  expect(receipt?.textContent).toContain("Review #1308");
  expect(receipt?.textContent).toContain("Concluída");
  expect(receipt?.textContent).toContain("Desfazer");
  // In place: no second undo line under the summary, and the server hears nothing for 5 s.
  expect(q(target, "[data-brief-undo]")).toBeNull();
  expect(q(target, "[data-brief-conclude]")?.textContent).toBe(
    "Concluir todas (1)",
  );
  expect(calls).toEqual([]);
  q(receipt!, "[data-brief-undo-button]")!.click();
  flushSync();
  expect(q(target, "[data-brief-done-row='prod00000001/r1']")).not.toBeNull();
  // x ("Não fechar"): the row says so; the next action sends it.
  q(target, "[data-brief-done-keep='prod00000001/r2']")!.click();
  flushSync();
  expect(
    q(target, "[data-brief-done-receipt='prod00000001/r2']")?.textContent,
  ).toContain("Mantida aberta");
  q(target, "[data-brief-done-conclude='prod00000001/r1']")!.click();
  await tick();
  expect(calls).toEqual([
    [
      "keep",
      expect.objectContaining({
        book: "prod00000001",
        thread: "r2",
        since: BRIEF.done[1]!.since,
      }),
    ],
  ]);
});

test("keeping a thread open does not hide a later completion or request in the same summary", () => {
  const { target, messageId } = draw();
  const row = BRIEF.done[0]!;
  q(target, "[data-brief-done-keep='prod00000001/r1']")!.click();
  flushSync();
  unmount(app!);
  const olderSummary = draw(BRIEF, true, messageId);
  expect(
    q(olderSummary.target, "[data-brief-done-open='prod00000001/r1']"),
  ).toBeNull();
  unmount(app!);
  const updatedSummary = draw(
    {
      ...BRIEF,
      done: [{ ...row, since: row.since + 1 }, BRIEF.done[1]!],
    },
    true,
    messageId,
  );
  expect(
    q(updatedSummary.target, "[data-brief-done-open='prod00000001/r1']"),
  ).not.toBeNull();
  unmount(app!);
  const request = draw(
    {
      ...BRIEF,
      needs: [...BRIEF.needs, { ...row, verb: "decide", refs: ["a9"] }],
      done: [BRIEF.done[1]!],
    },
    true,
    messageId,
  );
  expect(
    q(request.target, "[data-brief-need='prod00000001/r1']"),
  ).not.toBeNull();
});

test("Parecem concluídas by keys: J and K move between the rows, E concludes and M keeps the focused one", async () => {
  // The sidebar list's keys (AppShell smartKeys) listen on the window: J and K on a row are not theirs.
  let sidebar = 0;
  const list = (event: KeyboardEvent) => {
    if (!event.defaultPrevented) sidebar++;
  };
  window.addEventListener("keydown", list);
  const { target, calls } = draw();
  const open = (k: string) =>
    q(target, `[data-brief-done-open='prod00000001/${k}']`)!;
  open("r1").focus();
  key("j");
  expect(document.activeElement).toBe(open("r2"));
  key("j");
  expect(document.activeElement).toBe(open("r2"));
  key("k");
  expect(document.activeElement).toBe(open("r1"));
  key("e");
  await tick();
  expect(
    q(target, "[data-brief-done-receipt='prod00000001/r1']")?.textContent,
  ).toContain("Concluída");
  expect(document.activeElement).toBe(open("r2"));
  key("m");
  await tick();
  // M sent E's conclude now; its own waits its 5 s.
  expect(calls).toEqual([
    ["done", [{ book: "prod00000001", thread: "r1", refs: [] }]],
  ]);
  expect(
    q(target, "[data-brief-done-receipt='prod00000001/r2']")?.textContent,
  ).toContain("Mantida aberta");
  expect(sidebar).toBe(0);
  window.removeEventListener("keydown", list);
});

test("Concluir N: the rows leave at once, Desfazer brings them back, and the server hears nothing for 5 s", async () => {
  const { target, calls } = draw();
  q(target, "[data-brief-conclude]")!.click();
  flushSync();
  expect(q(target, "[data-brief-done]")).toBeNull();
  expect(q(target, "[data-brief-undo]")?.textContent).toContain("2 concluídas");
  expect(calls).toEqual([]);
  q(target, "[data-brief-undo-button]")!.click();
  flushSync();
  expect(q(target, "[data-brief-done]")).not.toBeNull();
  expect(calls).toEqual([]);
});

test("Lembrar asks first, then posts the mention in that thread", async () => {
  const { target, calls } = draw();
  q(target, "[data-brief-remind]")!.click();
  flushSync();
  expect(q(target, "[data-brief-remind-confirm]")?.textContent).toContain(
    "@rafa consegue dar uma olhada aqui?",
  );
  expect(calls).toEqual([]);
  q(target, "[data-brief-remind-send]")!.click();
  await tick();
  await Promise.resolve();
  flushSync();
  expect(calls).toEqual([
    [
      "remind",
      expect.objectContaining({ book: "prod00000001", thread: "k1" }),
      "@rafa consegue dar uma olhada aqui?",
    ],
  ]);
  expect(q(target, "[data-brief-stuck]")).toBeNull();
});

test("Triar agora: one row at a time with its progress, E and S fold into receipts, J skips, then Tudo em dia", async () => {
  // The sidebar list's keys (AppShell smartKeys) listen on the window first: J in the triage is not theirs.
  let sidebar = 0;
  const list = (event: KeyboardEvent) => {
    if (event.key === "j" && !event.defaultPrevented) {
      event.preventDefault();
      sidebar++;
    }
  };
  window.addEventListener("keydown", list);
  const { target, calls } = draw();
  key("t");
  await tick();
  expect(q(target, "[data-triage]")?.dataset.triage).toBe("on");
  expect(q(target, "[data-brief-card]")?.dataset.briefCard).toBe(
    "prod00000001/e1",
  );
  expect(q(target, "[data-brief-progress]")?.textContent).toBe("1 de 5");
  key("e");
  expect(q(target, "[data-brief-receipts]")?.textContent).toContain("Plano Q1");
  expect(q(target, "[data-brief-progress]")?.textContent).toBe("2 de 5");
  key("s");
  expect(q(target, "[data-brief-progress]")?.textContent).toBe("3 de 5");
  // E's 5 s were cut short by S: E went to the server.
  expect(calls[0]).toEqual([
    "done",
    [{ book: "prod00000001", thread: "e1", refs: ["a5"] }],
  ]);
  // A row that looks done: E Concluir, M Manter aberta, Enter Abrir (no S, no R).
  const card = q(target, "[data-brief-card]")!;
  expect(card.dataset.briefCard).toBe("prod00000001/r1");
  expect(card.textContent).toContain("parece concluída");
  expect(
    [...card.querySelectorAll("[data-brief-key]")].map(
      (b) => (b as HTMLElement).dataset.briefKey,
    ),
  ).toEqual(["E", "M", "enter", "J", "esc"]);
  key("s");
  expect(q(target, "[data-brief-progress]")?.textContent).toBe("3 de 5");
  key("Enter");
  expect(calls.at(-1)).toEqual([
    "open",
    { book: "prod00000001", thread: "r1" },
  ]);
  key("m");
  expect(q(target, "[data-brief-progress]")?.textContent).toBe("4 de 5");
  expect(q(target, "[data-brief-receipts]")?.textContent).toContain(
    "mantida aberta",
  );
  key("j");
  key("j");
  expect(q(target, "[data-triage]")?.dataset.triage).toBe("end");
  expect(sidebar).toBe(0);
  window.removeEventListener("keydown", list);
  // One was skipped: not "Tudo em dia" yet.
  // One quiet line, as a receipt (Pamela): what was done, what is left, the next summary.
  expect(
    q(target, "[data-brief-end]")?.textContent?.replace(/\s+/g, " ").trim(),
  ).toBe(
    "Fim da triagem· 1 concluída, 1 adiada, 2 para depois · próximo resumo amanhãvoltar ao resumo",
  );
  expect(q(target, "[data-brief-end]")?.tagName).toBe("P");
  key("Escape");
  expect(q(target, "[data-triage]")).toBeNull();
  // The summary without what left: the stuck thread is still there.
  expect(q(target, "[data-brief-stuck]")).not.toBeNull();
  expect([...target.querySelectorAll("[data-brief-need]")]).toHaveLength(0);
});

test("a key while typing is not the summary's, and Tudo em dia when nothing is left", async () => {
  const { target } = draw({
    ...BRIEF,
    needs: [BRIEF.needs[0]!],
    done: [],
    stuck: [],
    total: { needs: 1, done: 0, stuck: 0 },
  });
  const input = document.createElement("textarea");
  document.body.append(input);
  input.dispatchEvent(
    new KeyboardEvent("keydown", { key: "t", bubbles: true }),
  );
  flushSync();
  expect(q(target, "[data-triage]")).toBeNull();
  key("t");
  await tick();
  key("e");
  expect(q(target, "[data-brief-end]")?.textContent).toContain("Tudo em dia");
  expect(q(target, "[data-brief-end]")?.textContent).toContain(
    "1 concluída · próximo resumo amanhã",
  );
});

test("the legacy Inbox keeps expandable proofs and bulk triage", () => {
  const { target } = draw(BRIEF, false);
  expect(q(target, "[data-brief-done-list]")).toBeNull();
  const proofs = q(target, "[data-brief-done-proofs]");
  expect(proofs).not.toBeNull();
  proofs?.click();
  flushSync();
  expect(q(target, "[data-brief-proofs]")?.textContent).toContain(
    BRIEF.done[0]!.title,
  );
  expect(q(target, "[data-brief-conclude]")?.textContent).toContain(
    "Concluir 2",
  );
});
