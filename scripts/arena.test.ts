// The model arena (src/arena.ts): Thompson sampling, the update, retire-worst, the sampling gate and the budget, and one
// shadow trial over bun:sqlite with the challenger and the judge faked (no network).
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  ARENA_SCHEMA,
  arenaConfig,
  arenaTrial,
  empty,
  MAX_TRIALS_PER_DAY,
  pBest,
  pickNew,
  posteriorMean,
  retireWorst,
  routerPrompt,
  sampled,
  thompson,
  underBudget,
  update,
  WRITE_ONLY,
  type Stats,
} from "../src/arena";
import type { StoreDb } from "../src/aiSpendStore";

/** A seeded rng (mulberry32), so the draws are the same on every run. */
const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const played = (reward: number, n = 50): Stats => {
  let s = empty("x");
  for (let i = 0; i < n; i++) s = update(s, reward, 0.001, 1000);
  return s;
};

test("update and posterior", () => {
  const s = played(0.9);
  expect(s.n).toBe(50);
  expect(s.wins).toBe(50);
  expect(s.cost).toBeCloseTo(0.05);
  expect(posteriorMean(s)).toBeCloseTo(46 / 52);
  expect(played(0.1).wins).toBe(0);
  expect(posteriorMean(empty("new"))).toBe(0.5);
});

test("thompson picks the better arm, and a uniform prior is a coin", () => {
  const rng = seeded(7);
  const st = { good: played(0.9), bad: played(0.1) };
  const picks = Array.from({ length: 200 }, () =>
    thompson(st, ["good", "bad"], rng),
  );
  expect(picks.filter((p) => p === "good").length).toBeGreaterThan(190);
  const coin = Array.from({ length: 400 }, () =>
    thompson({}, ["a", "b"], rng),
  ).filter((p) => p === "a").length;
  expect(coin).toBeGreaterThan(150);
  expect(coin).toBeLessThan(250);
  expect(thompson(st, [], rng)).toBeNull();
  const p = pBest(st, ["good", "bad"], 2000, rng);
  expect(p.good).toBeGreaterThan(0.95);
});

test("retireWorst: only over MAX_ACTIVE, only ripe losers, never the leader", () => {
  const st: Record<string, Stats> = {
    a: played(0.9),
    b: played(0.1),
    c: played(0.3),
    d: played(0.4, 10), // not ripe
    e: empty("e"),
  };
  expect(retireWorst(st, ["a", "b", "c", "d"])).toBeNull(); // 4 = MAX_ACTIVE
  expect(retireWorst(st, ["a", "b", "c", "d", "e"])).toBe("b");
  expect(retireWorst(st, ["a", "d", "e", "x", "y"])).toBeNull(); // nobody ripe and losing
  // everyone loses: the leader (c, 0.3) stays, the worst (b) goes
  expect(retireWorst(st, ["b", "c", "d", "e", "x"])).toBe("b");
  // the only ripe loser is the leader (0.45 against unripe 0.42s): it stays
  const young = played(0.4, 10);
  const onlyLeaderRipe = {
    c: played(0.45),
    d: young,
    e: young,
    x: young,
    y: young,
  };
  expect(retireWorst(onlyLeaderRipe, ["c", "d", "e", "x", "y"])).toBeNull();
});

test("config and the sampling gate: off by default", () => {
  const base = { MODEL_FAST: "anthropic/claude-haiku-5.5" };
  expect(sampled(arenaConfig(base), 0)).toBe(false);
  expect(
    sampled(arenaConfig({ ...base, MODEL_FAST_CHALLENGERS: "x/a" }), 0),
  ).toBe(false); // no rate
  const c = arenaConfig({
    ...base,
    MODEL_FAST_CHALLENGERS: " x/a, anthropic/claude-haiku-5.5 ,x/a,,x/b",
    ARENA_SAMPLE_RATE: "0.05",
  });
  expect(c.challengers).toEqual(["x/a", "x/b"]); // baseline and repeats out
  expect(c.budget).toBe(0.05);
  expect(sampled(c, 0.049)).toBe(true);
  expect(sampled(c, 0.05)).toBe(false);
  expect(
    sampled({ ...c, budget: 0 }, 0), // budget 0 = off
  ).toBe(false);
  expect(sampled({ ...c, baseline: "off" }, 0)).toBe(false);
  expect(arenaConfig({ ...base, ARENA_SAMPLE_RATE: "7" }).rate).toBe(1);
  expect(arenaConfig({ ...base, ARENA_SAMPLE_RATE: "nope" }).rate).toBe(0);
  expect(underBudget(null, c)).toBe(true);
  expect(underBudget({ trials: 3, failures: 0, cost: 0.05 }, c)).toBe(false);
  expect(
    underBudget({ trials: MAX_TRIALS_PER_DAY - 1, failures: 1, cost: 0 }, c),
  ).toBe(false);
});

test("pickNew: new, paid, text, not dearer than the baseline", () => {
  const now = 1_000_000_000_000,
    s = now / 1000;
  const text = { input_modalities: ["text"], output_modalities: ["text"] };
  const m = (id: string, created: number, pin: string, pout: string) => ({
    id,
    created,
    pricing: { prompt: pin, completion: pout },
    architecture: text,
  });
  const models = [
    m("base/haiku", s - 900 * 86400, "0.000001", "0.000005"),
    m("x/new", s - 86400, "0.0000001", "0.0000004"),
    m("x/dear", s, "0.000002", "0.000005"),
    m("x/old", s - 90 * 86400, "0.0000001", "0.0000004"),
    m("x/new:free", s, "0", "0"),
  ];
  expect(
    pickNew(models, new Set(), "base/haiku", now).map((x) => x.id),
  ).toEqual(["x/new"]);
  expect(pickNew(models, new Set(["x/new"]), "base/haiku", now)).toEqual([]);
});

test("the copied router prompt is still the router's", () => {
  const router = readFileSync(`${import.meta.dir}/../src/router.ts`, "utf8");
  const arena = readFileSync(`${import.meta.dir}/../src/arena.ts`, "utf8");
  expect(router).toContain(`\\n${WRITE_ONLY.slice(1)}`); // the source has the two characters \\ and n
  const line = (src: string) =>
    src
      .split("\n")
      .find((l) => l.includes("${memory}\\n\\nThread: ${m.topic}"))
      ?.replace(/^.*?=>\s*/, "")
      .trim();
  expect(line(arena)).toBeTruthy();
  expect(line(arena)).toBe(line(router));
  expect(
    routerPrompt("MEM", { topic: "t", from: "Ana", text: "oi?" }),
  ).toContain("NEW MESSAGE from Ana:\noi?");
});

function d1(db: Database): StoreDb {
  const prepare = (sql: string) => ({
    bind: (...values: unknown[]) => {
      const args = values as (string | number | null)[];
      return {
        sql,
        args,
        all: async <T>() => ({ results: db.query(sql).all(...args) as T[] }),
        first: async <T>() => (db.query(sql).get(...args) as T | null) ?? null,
        run: async () => ({
          meta: { changes: db.query(sql).run(...args).changes },
        }),
      };
    },
  });
  return {
    prepare,
    batch: async (statements) => {
      const all = statements as unknown as {
        sql: string;
        args: (string | number | null)[];
      }[];
      db.transaction(() => {
        for (const s of all) db.query(s.sql).run(...s.args);
      })();
      return [];
    },
  };
}

test("a shadow trial: judged once, counted, budget holds, failures cached", async () => {
  const sql = new Database(":memory:");
  for (const s of ARENA_SCHEMA) sql.run(s);
  const db = d1(sql);
  const env = {
    MODEL_FAST: "base/haiku",
    MODEL_FAST_CHALLENGERS: "x/a",
    ARENA_SAMPLE_RATE: "1",
    ARENA_DAILY_BUDGET_USD: "0.01",
    OPENROUTER_API_KEY: "test",
  };
  const input = {
    key: "b:1:e",
    system: "s",
    prompt: "p",
    baseline: "short",
    baselineCost: 0.0002,
    baselineMs: 900,
  };
  const now = Date.UTC(2027, 0, 2, 12);
  let judged = 0;
  const judge = async (_e: unknown, state: Record<string, string>) => {
    judged++;
    // the judge always prefers the longer answer: the challenger wins wherever it sits
    return {
      answers: {
        better: {
          noul: state.answer_A!.length > state.answer_B!.length ? 0.8 : 0.2,
        },
      },
      cost: 0.00002,
    };
  };
  const deps = {
    now,
    rng: seeded(1),
    write: async () => ({ reply: "a longer challenger reply", cost: 0.004 }),
    judge,
  };
  expect(await arenaTrial(env, db, input, deps)).toBe("judged");
  expect(await arenaTrial(env, db, input, deps)).toBe("seen"); // the same answer is tried once
  const arms = Object.fromEntries(
    (sql.query(`SELECT * FROM arena_arms`).all() as Stats[]).map((s) => [
      s.arm,
      s,
    ]),
  );
  expect(arms["x/a"]!.n).toBe(1);
  expect(arms["x/a"]!.reward).toBeCloseTo(0.8);
  expect(arms["x/a"]!.wins).toBe(1);
  expect(arms["base/haiku"]!.reward).toBeCloseTo(0.2);
  expect(arms["base/haiku"]!.cost).toBeCloseTo(0.0002);
  const trial = sql.query(`SELECT * FROM arena_trials`).get() as Record<
    string,
    number
  >;
  expect(trial.challenger_len).toBeGreaterThan(trial.baseline_len!);
  expect(await arenaTrial(env, db, { ...input, key: "b:2:e" }, deps)).toBe(
    "judged",
  );
  expect(await arenaTrial(env, db, { ...input, key: "b:3:e" }, deps)).toBe(
    "judged",
  );
  // 3 × US$ 0.00402 > US$ 0.01: the day's budget stops the next one before any call
  expect(await arenaTrial(env, db, { ...input, key: "b:4:e" }, deps)).toBe(
    "budget",
  );
  expect(judged).toBe(3);
  // the next day: a challenger that fails is counted and sits out (no arm left = no call)
  const fail = {
    ...deps,
    now: now + 86_400_000,
    write: async () => {
      throw new Error("upstream 503");
    },
  };
  expect(await arenaTrial(env, db, { ...input, key: "b:5:e" }, fail)).toBe(
    "challenger-failed",
  );
  expect(await arenaTrial(env, db, { ...input, key: "b:6:e" }, fail)).toBe(
    "no-arm",
  );
  const day = sql
    .query(`SELECT * FROM arena_days ORDER BY day`)
    .all() as Record<string, number>[];
  expect(day.map((x) => [x.trials, x.failures])).toEqual([
    [3, 0],
    [0, 1],
  ]);
  // a judge that fails: counted as a failure, no reward
  const badJudge = {
    ...deps,
    now: now + 2 * 86_400_000,
    judge: async () => null,
  };
  expect(await arenaTrial(env, db, { ...input, key: "b:7:e" }, badJudge)).toBe(
    "judge-failed",
  );
});
