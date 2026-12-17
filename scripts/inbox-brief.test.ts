// chat's summary of the day in the smart Inbox (shared/inboxBrief.ts): which thread goes in which group, and only with
// a proof the server has; the text, and the native card that carries it. Pure: no room, no D1.
import { expect, test } from "bun:test";
import {
  briefCardSpec,
  briefDay,
  briefOf,
  briefText,
  classifyBrief,
  fitBrief,
  saidDone,
  STUCK_MS,
  type InboxBrief,
} from "../shared/inboxBrief";
import { cardOf } from "../shared/card";
import type { InboxThread } from "../shared/schemas";

const ME = "ana@example.test",
  BIA = "bia@example.test";
const NOW = Date.parse("2026-12-17T12:00:00Z");
const H = 3600e3;

const wait = (over: Record<string, unknown>) => ({
  book_id: "prod00000001",
  room: "Produto",
  ref: "m1",
  thread: "e1",
  topic: "Pix parcelado",
  author: BIA,
  author_name: "Bia Lima",
  text: "Pix parcelado entra?",
  ts: NOW - H,
  about: null,
  via: null,
  ...over,
});
const thread = (over: Partial<InboxThread>): InboxThread => ({
  book_id: "prod00000001",
  room: "Produto",
  thread: "e9",
  title: "Webhook do PR feed",
  why: ["wrote"],
  creator: ME,
  creator_agent: null,
  last: {
    id: 1,
    author: BIA,
    author_name: "Bia Lima",
    kind: null,
    name: null,
    via: null,
    text: "seguindo",
  },
  ts: NOW - H,
  done: false,
  status: "doing",
  tasks: { done: 0, total: 0 },
  ...over,
});
const classify = (input: {
  waits?: ReturnType<typeof wait>[];
  threads?: InboxThread[];
  snoozed?: Record<string, number>;
  kept?: Record<string, number>;
}) =>
  classifyBrief({
    me: ME,
    name: "Ana Souza",
    waits: input.waits ?? [],
    threads: input.threads ?? [],
    now: NOW,
    snoozed: input.snoozed,
    kept: input.kept,
  });

test("needs: one row per conversation, its most urgent verb (decide, approve, review, reply), the oldest first", () => {
  const brief = classify({
    waits: [
      wait({ ref: "m1", thread: "e1", ts: NOW - 2 * H }),
      wait({ ref: "u-e1", thread: "e1", ts: NOW - H, text: "news" }),
      wait({
        ref: "a5",
        thread: "e2",
        topic: "Plano Q1",
        author: ME,
        text: "❓ Seu Claude pergunta: qual canal?",
        ts: NOW - 48 * H,
      }),
      wait({
        ref: "b6",
        thread: "e3",
        topic: "Deploy",
        author: ME,
        text: "⏸ Seu Claude pede permissão: rodar migração",
      }),
      wait({ ref: "t7", thread: "e4", topic: "Paridade", ts: NOW - 6 * H }),
    ],
  });
  expect(brief.needs.map((n) => [n.title, n.verb])).toEqual([
    ["Plano Q1", "decide"],
    ["Deploy", "approve"],
    ["Paridade", "review"],
    ["Pix parcelado", "reply"],
  ]);
  const pix = brief.needs.at(-1)!;
  expect(pix.refs.sort()).toEqual(["m1", "u-e1"]);
  expect(pix.since).toBe(NOW - 2 * H);
  expect(pix.who).toBe("Bia");
  expect(pix.msg).toBe(1);
  // Your own agent's question has no "who"; its line loses the opener.
  expect(brief.needs[0]!.who).toBeUndefined();
  expect(brief.needs[0]!.line).toBe("Seu Claude pergunta: qual canal?");
  expect(brief.total.needs).toBe(4);
});

test("DMs, the chat channel and the smart Inbox itself are never in it", () => {
  const brief = classify({
    waits: [
      wait({ book_id: "dm" + "a".repeat(20), thread: "main" }),
      wait({ book_id: "ch" + "a".repeat(20), thread: "main" }),
      wait({ book_id: "si" + "a".repeat(20), thread: "main" }),
    ],
  });
  expect(brief.needs).toEqual([]);
});

test("looks done only with a proof: in review (a delivery or all tasks done), or its last line says so", () => {
  const brief = classify({
    threads: [
      thread({
        thread: "r1",
        status: "review",
        last: { ...thread({}).last!, author: ME, kind: "agent" },
      }),
      thread({ thread: "r2", status: "review", tasks: { done: 3, total: 3 } }),
      thread({
        thread: "s1",
        last: { ...thread({}).last!, text: "PR mergeado, pronto pra fechar" },
      }),
      thread({
        thread: "s2",
        last: { ...thread({}).last!, text: "ainda não foi mergeado" },
      }),
      thread({ thread: "o1" }),
      // A done one is never there.
      thread({ thread: "x1", status: "review", done: true }),
    ],
  });
  expect(brief.done.map((d) => [d.thread, d.proof])).toEqual([
    ["r1", "delivered"],
    ["r2", "tasks"],
    ["s1", "said"],
  ]);
  expect(brief.done[2]!.quote).toBe("PR mergeado, pronto pra fechar");
  expect(saidDone("Pode fechar")).toBe("Pode fechar");
  expect(saidDone("ready to merge")).toBe("ready to merge");
  expect(saidDone("not merged yet")).toBeNull();
  expect(saidDone("vou fechar amanhã")).toBeNull();
});

test("stuck: you wrote last (not your agent), 2 days or more ago; a need wins over the other groups", () => {
  const mine = { ...thread({}).last!, author: ME, text: "o token é por sala?" };
  const brief = classify({
    waits: [wait({ ref: "m3", thread: "n1" })],
    threads: [
      thread({ thread: "k1", last: mine, ts: NOW - STUCK_MS - H }),
      thread({ thread: "k2", last: mine, ts: NOW - STUCK_MS + H }),
      thread({
        thread: "k3",
        last: { ...mine, kind: "agent" },
        ts: NOW - 5 * STUCK_MS,
      }),
      thread({ thread: "n1", last: mine, ts: NOW - 5 * STUCK_MS }),
    ],
  });
  expect(brief.stuck.map((s) => s.thread)).toEqual(["k1"]);
  expect(brief.stuck[0]!.line).toBe("o token é por sala?");
  expect(brief.needs.map((n) => n.thread)).toEqual(["n1"]);
});

test("Adiar hides a row until its time", () => {
  const input = {
    waits: [wait({ ref: "m1", thread: "e1" })],
    threads: [thread({ thread: "r1", status: "review" })],
  };
  const later = classify({
    ...input,
    snoozed: { "prod00000001/e1": NOW + H, "prod00000001/r1": NOW - 1 },
  });
  expect(later.needs).toEqual([]);
  expect(later.done.map((d) => d.thread)).toEqual(["r1"]);
});

test("Não fechar keeps a thread out of Parecem concluídas until a newer line, and it can still be stuck", () => {
  const mine = { ...thread({}).last!, author: ME, text: "pronto pra fechar" };
  const threads = [
    thread({ thread: "r1", status: "review", ts: NOW - H }),
    thread({ thread: "s1", last: mine, ts: NOW - STUCK_MS - H }),
    thread({ thread: "r2", status: "review", ts: NOW - H }),
  ];
  const kept = {
    "prod00000001/r1": NOW - 2 * H, // before its last line: offered again
    "prod00000001/s1": NOW,
    "prod00000001/r2": NOW - H,
  };
  const brief = classify({ threads, kept });
  expect(brief.done.map((d) => d.thread)).toEqual(["r1"]);
  // Kept open, and your own line is the last one for 2 days: it is stuck now (with a person to wait on, later).
  expect(brief.stuck.map((s) => s.thread)).toEqual(["s1"]);
  expect(
    classify({ threads })
      .done.map((d) => d.thread)
      .sort(),
  ).toEqual(["r1", "r2", "s1"]);
});

test("the text: a greeting by São Paulo's hour, the counts, in pt and en", () => {
  const brief = classify({
    waits: [wait({}), wait({ ref: "m2", thread: "e2" })],
    threads: [thread({ thread: "r1", status: "review" })],
  });
  // 12:00 UTC is 9h in São Paulo.
  expect(briefText(brief, false)).toBe(
    "Bom dia, Ana. **2 precisam de você** e 1 parece concluída.",
  );
  expect(briefText(brief, true)).toBe(
    "Good morning, Ana. **2 need you** and 1 looks done.",
  );
  const none = classify({});
  expect(briefText(none, false, NOW + 9 * H)).toBe(
    "Boa noite, Ana. Nada esperando você agora.",
  );
  expect(briefDay(Date.parse("2026-12-17T02:00:00Z"))).toBe("2026-12-16");
});

test("the card: a valid native card for the other clients, with the brief in its state", () => {
  const brief = classify({
    waits: [wait({})],
    threads: [thread({ thread: "r1", status: "review" })],
  });
  const card = cardOf(
    briefCardSpec(brief, "https://chat.example", false),
    "si" + "a".repeat(20),
  );
  const json = JSON.stringify(card);
  expect(json).toContain("https://chat.example/b/prod00000001?t=e1");
  expect(briefOf(json)?.needs).toEqual(brief.needs);
  expect(briefOf(JSON.stringify({ root: "c", elements: {} }))).toBeNull();
  expect(briefOf(null)).toBeNull();
});

test("a big brief fits a card's state", () => {
  const many: InboxBrief = classify({
    threads: Array.from({ length: 300 }, (_, i) =>
      thread({
        thread: `r${i}`,
        title: "x".repeat(80),
        room: "y".repeat(60),
        status: "review",
      }),
    ),
  });
  expect(many.total.done).toBe(300);
  expect(many.done).toHaveLength(40);
  const fit = fitBrief(many, 5000);
  expect(JSON.stringify(fit).length).toBeLessThanOrEqual(5000);
  expect(fit.total.done).toBe(300);
  expect(() =>
    cardOf(briefCardSpec(many, "https://chat.example", true), "room"),
  ).not.toThrow();
});
