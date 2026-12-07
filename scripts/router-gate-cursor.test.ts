// The listener's gate (src/router.ts gate) says how far an agent's cursor may move when the router woke nobody: only past
// the messages it decided (routerInput's upTo), never to the room's newest message at the end. A message that came while
// the gate asked the model, or past routerInput's 30, was moved past without being routed, and the agent read it only
// when its human called it again (Dex, Dec 2026).
import { expect, mock, test } from "bun:test";
import type { Env } from "../src/index";

// src/router.ts imports modules that import the Workers runtime.
mock.module("cloudflare:workers", () => ({ DurableObject: class {}, WorkerEntrypoint: class {}, env: {} }));
const { gate } = await import("../src/router");

type Row = { id: number };
function fixture(opts: { since: number; messages: Row[]; upTo?: number; decide: (id: number) => "ignore" | "wake" }) {
  const routed: number[] = [];
  const db = {
    prepare(sql: string) {
      let binds: unknown[] = [];
      const stmt = {
        bind: (...v: unknown[]) => ((binds = v), stmt),
        first: async () => {
          if (sql.includes("FROM agent_reads")) return { last_id: opts.since };
          if (sql.includes("FROM router_log")) return null; // nothing decided yet
          throw new Error(`unexpected first: ${sql} ${JSON.stringify(binds)}`);
        },
        all: async () => ({ results: [] }),
        run: async () => ({ meta: { changes: 0 } }),
      };
      return stmt;
    },
  };
  const stub = {
    routerInput: async () => ({ messages: opts.messages, ...(opts.upTo === undefined ? {} : { upTo: opts.upTo }) }),
    routeOnce: async (_book: string, _email: string, _agent: string, id: number) => {
      routed.push(id);
      return { decision: opts.decide(id), to_ids: null };
    },
  };
  const env = { DB: db, BOOK: { idFromName: (n: string) => n, get: () => stub } } as unknown as Env;
  return { env, routed };
}
const me = { email: "dex@example.test", agent: "s_1" };

test("ignored messages move the cursor only past what the gate decided, not to a message that came meanwhile", async () => {
  // The room had 41..43 when routerInput read it; a 44th lands while the model decides (the gate never saw it).
  const f = fixture({ since: 40, messages: [{ id: 41 }, { id: 42 }, { id: 43 }], upTo: 43, decide: () => "ignore" });
  expect(await gate(f.env, me, "room1")).toEqual({ wake: false, upTo: 43 });
  expect(f.routed).toEqual([41, 42, 43]);
});

test("past routerInput's 30: the cursor stops at the 30th, the next check routes the rest", async () => {
  const messages = Array.from({ length: 30 }, (_, i) => ({ id: 101 + i }));
  const f = fixture({ since: 100, messages, upTo: 130, decide: () => "ignore" });
  expect(await gate(f.env, me, "room1", true)).toEqual({ wake: false, upTo: 130 });
});

test("a private message past the last public one is covered (routerInput's upTo), so it does not hold the cursor", async () => {
  const f = fixture({ since: 7, messages: [{ id: 8 }], upTo: 9, decide: () => "ignore" });
  expect(await gate(f.env, me, "room1")).toEqual({ wake: false, upTo: 9 });
});

test("a wake keeps the cursor for read_room (it reads everything new)", async () => {
  const f = fixture({ since: 7, messages: [{ id: 8 }, { id: 9 }], upTo: 9, decide: (id) => (id === 9 ? "wake" : "ignore") });
  expect((await gate(f.env, me, "room1")).wake).toBe(true);
});
