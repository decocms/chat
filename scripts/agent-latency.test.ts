// agent_latency (shared/agentLatency.ts): the actual Book over an in-memory SQLite (bun:sqlite) records one event for
// each message of a person and stage, the first time, and the report formats the D1 rows.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { agentKindOf } from "../shared/agentLatency";
import { formatLatency, quantile } from "./agent-latency-report";
mock.module("cloudflare:workers", () => ({
  DurableObject: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
  WorkerEntrypoint: class {},
  env: {},
}));
const { Book } = await import("../src/book");
const email = "member@example.test";
const other = "other@example.test";

type Event = { name: string; user: string | null; dims: Record<string, unknown> };

function fixture() {
  const db = new Database(":memory:");
  const cursor = (rows: Record<string, unknown>[], written: number) => ({
    toArray: () => rows,
    one: () => rows[0]!,
    rowsWritten: written,
    [Symbol.iterator]: () => rows[Symbol.iterator](),
  });
  const sql = {
    exec(query: string, ...params: (string | number | null)[]) {
      const text = query.trim();
      if (!params.length && /;\s*\S/.test(text)) {
        db.exec(text);
        return cursor([], 0);
      }
      const statement = db.query(text);
      if (statement.columnNames.length) return cursor(statement.all(...params) as Record<string, unknown>[], 0);
      return cursor([], statement.run(...params).changes);
    },
  };
  const events: Event[] = [];
  const prepare = (query: string) => {
    const bound = (...args: unknown[]) => ({
      run: async () => {
        if (query.includes("INSERT INTO events"))
          events.push({ name: args[0] as string, user: args[4] as string | null, dims: JSON.parse((args[5] as string) ?? "{}") });
        return { meta: { changes: 0 } };
      },
      first: async () => null,
      all: async () => ({ results: [] }),
    });
    return { bind: bound, ...bound() };
  };
  const ctx = {
    storage: { sql, getAlarm: async () => null, setAlarm: async () => {} },
    waitUntil: (p: unknown) => void Promise.resolve(p).catch(() => {}),
    getWebSockets: () => [],
    getTags: () => [email],
    blockConcurrencyWhile: (fn: () => unknown) => fn(),
  };
  const book = new Book(
    ctx as unknown as ConstructorParameters<typeof Book>[0],
    {
      DB: { prepare, batch: async () => [] },
      DOC_ROOMS: { idFromName: () => "doc", get: () => ({ setText: async () => {} }) },
    } as unknown as ConstructorParameters<typeof Book>[1],
  );
  book.set("book_id", "abcdef");
  book.wakeAt = async () => {};
  book.members = async () => [email, other];
  const age = (id: number, ms: number) => db.query(`UPDATE messages SET ts = ts - ? WHERE id = ?`).run(ms, id);
  const latency = () => events.filter((e) => e.name === "agent_latency");
  return { book, age, latency };
}

test("the first doing ack and the first reply of the person's agent each make one event; repeats make none", async () => {
  const f = fixture();
  const ask = f.book.addMessage("main", email, "melhora o card");
  f.age(ask.id, 5_000);
  f.book.agentAck("abcdef", "a1", email, "Claude Opus 5.5", ask.id);
  f.book.agentAck("abcdef", "a1", email, "Claude Opus 5.5", ask.id);
  await f.book.agentPost("abcdef", email, "Feito.", "main", [], "Claude Opus 5.5", false, false, ask.id);
  await f.book.agentPost("abcdef", email, "Mais um detalhe.", "main", [], "Claude Opus 5.5", false, false, ask.id);
  const rows = f.latency();
  expect(rows.map((r) => r.dims.stage)).toEqual(["ack", "reply"]);
  for (const r of rows) {
    expect(r.user).toBe(email);
    expect(r).toMatchObject({ dims: { book: "abcdef", kind: "claude", model: "Claude Opus 5.5" } });
    expect(r.dims.ms as number).toBeGreaterThanOrEqual(5_000);
    expect(r.dims.ms as number).toBeLessThan(60_000);
    expect(JSON.stringify(r.dims)).not.toContain("card");
  }
});

test("a done post closes the request it acked; a post in the thread made from it counts as the reply", async () => {
  const f = fixture();
  const a = f.book.addMessage("main", email, "pedido A");
  f.book.agentAck("abcdef", "a1", email, "GPT-5.5 Codex", a.id);
  await f.book.agentPost("abcdef", email, "Entreguei.", "main", [], "GPT-5.5 Codex", true);
  const b = f.book.addMessage("main", email, "pedido B");
  const epic = (await f.book.agentEpic("abcdef", email, "Pedido B", "", ["Fazer"], "Claude", b.id, "a2")) as { epic_id?: string };
  await f.book.agentPost("abcdef", email, "Plano: …", epic.epic_id ?? "", [], "Claude");
  const rows = f.latency().map((r) => `${r.dims.stage}:${r.dims.kind}`);
  expect(rows).toEqual(["ack:codex", "reply:codex", "ack:claude", "reply:claude"]);
});

test("other people's messages, the router's idle ack and old messages make no event", async () => {
  const f = fixture();
  const theirs = f.book.addMessage("main", other, "alguém sabe?");
  await f.book.agentPost("abcdef", email, "Eu sei.", "main", [], "Claude", false, false, theirs.id);
  const mine = f.book.addMessage("main", email, "oi");
  f.book.agentAck("abcdef", "a1", email, "roteador · Jev", mine.id, "idle");
  const old = f.book.addMessage("main", email, "de semana passada");
  f.age(old.id, 8 * 86_400_000);
  f.book.agentAck("abcdef", "a1", email, "Claude", old.id);
  expect(f.latency()).toEqual([]);
});

test("agentKindOf reads the kind from the model name", () => {
  expect(["Claude Opus 5.5", "GPT-5.5 Codex", "roteador · Jev", "Gemini 3", "", "agent"].map(agentKindOf)).toEqual([
    "claude",
    "codex",
    "router",
    "agy",
    "other",
    "other",
  ]);
});

test("the report prints median and p90 for each day and agent, in seconds", () => {
  expect(quantile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.5)).toBe(5.5);
  expect(quantile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.9)).toBeCloseTo(9.1);
  const out = formatLatency([
    { day: "2026-11-27", user: "ana@example.test", kind: "claude", model: "Claude Opus 5.5", stage: "ack", ms: 4_000 },
    { day: "2026-11-27", user: "ana@example.test", kind: "claude", model: "Claude Opus 5.5", stage: "ack", ms: 8_000 },
    { day: "2026-11-27", user: "ana@example.test", kind: "claude", model: "Claude Opus 5.5", stage: "reply", ms: 600_000 },
  ]);
  expect(out).toContain("2026-11-27");
  expect(out).toContain("Claude Opus 5.5 · ana");
  expect(out).not.toContain("@example.test");
  expect(out).toMatch(/\b2\s+6s\s+8s\s+1\s+10m\s+10m/);
  expect(formatLatency([])).toContain("No agent_latency events");
});
