// The model arena, in shadow (Gui, Jan 2027). For a sample of the router's quick answers (MODEL_FAST writes them, src/router.ts
// haiku), a challenger model writes the same answer in the background. Jev judges the pair with the A/B order drawn at random,
// and D1 keeps a Beta posterior per model (Thompson sampling picks the next challenger). A challenger's answer is never shown
// and never posted. The arena only recommends: a human changes MODEL_FAST in wrangler.jsonc.
// Port of smart-inbox/bandit/bandit.py (81 trials, Dec 2026). Off unless MODEL_FAST_CHALLENGERS and ARENA_SAMPLE_RATE are set.
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { generateText, Output } from "ai";
import { z } from "zod";
import type { StoreDb } from "./aiSpendStore";
import { decide } from "./jev";
import { caughtMessage, providerCost } from "./providerMetadata";
import type { Env } from "./index";

/** At most this many judged trials a day, whatever the budget. */
export const MAX_TRIALS_PER_DAY = 300;
/** Default ARENA_DAILY_BUDGET_USD: challenger + judge spend a day. */
export const DEFAULT_BUDGET = 0.05;
/** More active challengers than this: the worst ripe one retires (retireWorst). */
export const MAX_ACTIVE = 4;
export const MIN_TRIALS_TO_RETIRE = 30;
/** A challenger whose last call failed sits out this long (a short negative cache: no retry storm on a broken model). */
export const ERROR_COOLDOWN = 15 * 60_000;
/** The recommendation needs this many trials and this posterior mean. */
export const RECOMMEND_TRIALS = 60;
export const RECOMMEND_MEAN = 0.55;

export const ARENA_SCHEMA = [
  // One row per model (challengers and the baseline). reward = sum of P(this model's answer is better); ms = sum of latency.
  `CREATE TABLE IF NOT EXISTS arena_arms (arm TEXT PRIMARY KEY, n INTEGER NOT NULL DEFAULT 0, reward REAL NOT NULL DEFAULT 0,
    wins INTEGER NOT NULL DEFAULT 0, cost REAL NOT NULL DEFAULT 0, ms INTEGER NOT NULL DEFAULT 0, errors INTEGER NOT NULL DEFAULT 0,
    error_at INTEGER, retired INTEGER NOT NULL DEFAULT 0)`,
  // The day's spend (UTC day): the budget reads it before each trial.
  `CREATE TABLE IF NOT EXISTS arena_days (day TEXT PRIMARY KEY, trials INTEGER NOT NULL DEFAULT 0, failures INTEGER NOT NULL DEFAULT 0,
    cost REAL NOT NULL DEFAULT 0)`,
  // One row per sampled answer (book:msg), so an answer is tried once. No text: lengths only, for the length bias.
  `CREATE TABLE IF NOT EXISTS arena_trials (key TEXT PRIMARY KEY, day TEXT, ts INTEGER, arm TEXT, baseline TEXT, reward REAL,
    challenger_is_a INTEGER, challenger_len INTEGER, baseline_len INTEGER)`,
];

type ArenaEnv = Pick<
  Env,
  | "MODEL_FAST"
  | "MODEL_FAST_CHALLENGERS"
  | "ARENA_SAMPLE_RATE"
  | "ARENA_DAILY_BUDGET_USD"
>;
export type ArenaConfig = {
  baseline: string;
  challengers: string[];
  rate: number;
  budget: number;
};

export function arenaConfig(env: ArenaEnv): ArenaConfig {
  const baseline = env.MODEL_FAST ?? "";
  const rate = Number(env.ARENA_SAMPLE_RATE);
  const budget = Number(env.ARENA_DAILY_BUDGET_USD ?? DEFAULT_BUDGET);
  return {
    baseline,
    challengers: [
      ...new Set(
        (env.MODEL_FAST_CHALLENGERS ?? "")
          .split(",")
          .map((m) => m.trim())
          .filter((m) => m && m !== baseline),
      ),
    ],
    rate: Number.isFinite(rate) ? Math.min(Math.max(rate, 0), 1) : 0,
    budget: Number.isFinite(budget) ? Math.max(budget, 0) : 0,
  };
}

/** The sampling gate: sync and free, so an answer that is not sampled costs nothing. */
export const sampled = (c: ArenaConfig, r = Math.random()) =>
  c.rate > 0 &&
  c.budget > 0 &&
  c.challengers.length > 0 &&
  !!c.baseline &&
  c.baseline !== "off" &&
  r < c.rate;

type Day = { trials: number; failures: number; cost: number };
/** Failures count toward the cap too: a broken upstream must not be tried 1,000 times a day. */
export const underBudget = (day: Day | null, c: ArenaConfig) =>
  !day ||
  (day.cost < c.budget && day.trials + day.failures < MAX_TRIALS_PER_DAY);

export type Stats = {
  arm: string;
  n: number;
  reward: number;
  wins: number;
  cost: number;
  ms: number;
  errors: number;
  error_at: number | null;
  retired: number;
};
export const empty = (arm: string): Stats => ({
  arm,
  n: 0,
  reward: 0,
  wins: 0,
  cost: 0,
  ms: 0,
  errors: 0,
  error_at: null,
  retired: 0,
});
export const posteriorMean = (s: Pick<Stats, "n" | "reward">) =>
  (1 + s.reward) / (2 + s.n);

/** The SQL twin of the pure update below: increments, so two trials at once lose nothing. */
const UPSERT = `INSERT INTO arena_arms (arm, n, reward, wins, cost, ms) VALUES (?, 1, ?, ?, ?, ?)
  ON CONFLICT (arm) DO UPDATE SET n = n + 1, reward = reward + excluded.reward, wins = wins + excluded.wins,
  cost = cost + excluded.cost, ms = ms + excluded.ms`;
export function update(
  s: Stats,
  reward: number,
  cost: number,
  ms: number,
): Stats {
  return {
    ...s,
    n: s.n + 1,
    reward: s.reward + reward,
    wins: s.wins + (reward > 0.5 ? 1 : 0),
    cost: s.cost + cost,
    ms: s.ms + ms,
  };
}

// Beta draws: Gamma by Marsaglia-Tsang (shape >= 1 here: both Beta parameters are 1 + something >= 0).
function gamma(shape: number, rng: () => number): number {
  const d = shape - 1 / 3,
    c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x: number, v: number;
    do {
      x = Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = 1 - rng();
    if (Math.log(u) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v;
  }
}
export const beta = (a: number, b: number, rng: () => number) => {
  const x = gamma(a, rng);
  return x / (x + gamma(b, rng));
};
const draw = (s: Stats, rng: () => number) =>
  beta(1 + s.reward, 1 + s.n - s.reward, rng);

/** Thompson sampling: theta ~ Beta(1 + reward, 1 + n - reward) for each arm, the highest draw wins. */
export function thompson(
  stats: Record<string, Stats>,
  arms: string[],
  rng: () => number = Math.random,
): string | null {
  let best: string | null = null,
    top = -1;
  for (const a of arms) {
    const t = draw(stats[a] ?? empty(a), rng);
    if (t > top) ((top = t), (best = a));
  }
  return best;
}

/** How often each arm has the highest draw (Monte Carlo): the "P(best)" column of the admin view. */
export function pBest(
  stats: Record<string, Stats>,
  arms: string[],
  draws = 4000,
  rng: () => number = Math.random,
): Record<string, number> {
  const wins = Object.fromEntries(arms.map((a) => [a, 0]));
  for (let i = 0; i < draws; i++) {
    const a = thompson(stats, arms, rng);
    if (a) wins[a]!++;
  }
  return Object.fromEntries(arms.map((a) => [a, wins[a]! / draws]));
}

/** With more than MAX_ACTIVE active challengers: the one with the worst posterior among those with MIN_TRIALS_TO_RETIRE+
 *  trials that do not beat the baseline (mean < 0.5). Never the leader (the best posterior), never one still winning. */
export function retireWorst(
  stats: Record<string, Stats>,
  active: string[],
): string | null {
  if (active.length <= MAX_ACTIVE) return null;
  const mean = (a: string) => posteriorMean(stats[a] ?? empty(a));
  const leader = active.reduce((x, y) => (mean(y) > mean(x) ? y : x));
  const ripe = active.filter(
    (a) =>
      a !== leader &&
      (stats[a]?.n ?? 0) >= MIN_TRIALS_TO_RETIRE &&
      mean(a) < 0.5,
  );
  return ripe.length
    ? ripe.reduce((x, y) => (mean(y) < mean(x) ? y : x))
    : null;
}

/** Challengers Thompson may pick now: configured, not retired, not in their error cooldown. */
export const activeArms = (
  c: ArenaConfig,
  stats: Record<string, Stats>,
  now: number,
) =>
  c.challengers.filter(
    (a) =>
      !stats[a]?.retired &&
      !(stats[a]?.error_at && now - stats[a].error_at! < ERROR_COOLDOWN),
  );

type Model = {
  id: string;
  created?: number;
  pricing?: { prompt?: string; completion?: string };
  architecture?: { input_modalities?: string[]; output_modalities?: string[] };
};
/** OpenRouter models to add to the arena (port of bandit.py pick_new): text in and out, paid, created in the last `days`
 *  days, not dearer than the baseline, not already known. Newest first. Only a suggestion: a human adds them. */
export function pickNew(
  models: Model[],
  known: Set<string>,
  baseline: string,
  now: number,
  days = 45,
) {
  const price = (m: Model) => [
    Number(m.pricing?.prompt) * 1e6,
    Number(m.pricing?.completion) * 1e6,
  ];
  const base = models.find((m) => m.id === baseline);
  const [maxIn, maxOut] = base ? price(base) : [Infinity, Infinity];
  return models
    .filter((m) => {
      const [pin, pout] = price(m);
      return (
        !known.has(m.id) &&
        m.id !== baseline &&
        !m.id.includes(":") &&
        !m.id.startsWith("~") &&
        !!m.architecture?.input_modalities?.includes("text") &&
        m.architecture?.output_modalities?.join() === "text" &&
        now - (m.created ?? 0) * 1000 <= days * 86_400_000 &&
        pin! > 0 &&
        pin! <= maxIn! &&
        pout! > 0 &&
        pout! <= maxOut!
      );
    })
    .sort((a, b) => (b.created ?? 0) - (a.created ?? 0))
    .slice(0, 10)
    .map((m) => ({
      id: m.id,
      created: m.created ?? 0,
      in: price(m)[0]!,
      out: price(m)[1]!,
    }));
}

// The router's write-only call (src/router.ts haiku with writeOnly), copied so the router files do not change (AGENTS.md
// rule 15). scripts/arena.test.ts fails when router.ts changes them.
export const WRITE_ONLY = `\nAnother model already judged this message answerable from the memory. Write the reply with its source; if the memory doesn't have the facts, say "wake".`;
type Msg = {
  topic: string;
  epic_doc?: string | null;
  recent?: string | null;
  from: string;
  agent?: boolean;
  text: string;
};
export const routerPrompt = (memory: string, m: Msg) =>
  `${memory}\n\nThread: ${m.topic}${m.epic_doc ? `\nThis epic's doc (start):\n${m.epic_doc}` : ""}\n\nRecent in this thread:\n${m.recent || "(none)"}\n\nNEW MESSAGE from ${m.from}${m.agent ? " (someone's Claude)" : ""}:\n${m.text}`; // raw-text: the router's message comes flat from Book.routerInput

// The judge's question. "Length is not quality": in the bandit, Jev preferred the longer answer (27 of 33 wins).
export const QUESTION =
  "Is answer A a better reply than answer B to the NEW MESSAGE: more faithful to the room memory (no fact that is not in it) and more useful to the person who asked? Length is not quality: when both give the same facts, prefer the shorter one.";

const day = (now: number) => new Date(now).toISOString().slice(0, 10);
const readArms = async (db: StoreDb) =>
  Object.fromEntries(
    (
      await db.prepare(`SELECT * FROM arena_arms`).bind().all<Stats>()
    ).results.map((s) => [s.arm, s]),
  );
const spend = (db: StoreDb, d: string, f: Partial<Day>) =>
  db
    .prepare(
      `INSERT INTO arena_days (day, trials, failures, cost) VALUES (?, ?, ?, ?) ON CONFLICT (day) DO UPDATE SET
      trials = trials + excluded.trials, failures = failures + excluded.failures, cost = cost + excluded.cost`,
    )
    .bind(d, f.trials ?? 0, f.failures ?? 0, f.cost ?? 0);

export type TrialInput = {
  /** book:msg of the answer: tried once. */
  key: string;
  system: string;
  prompt: string;
  /** The answer MODEL_FAST wrote (the one that was posted), and its router_log cost and ms (these include Jev's decision). */
  baseline: string;
  baselineCost: number;
  baselineMs: number;
};
export type TrialDeps = {
  rng?: () => number;
  now?: number;
  write?: (
    model: string,
    system: string,
    prompt: string,
  ) => Promise<{ reply: string; cost: number }>;
  judge?: typeof decide;
  /** Each trial's spend (challenger + judge), for the AI spend report's "arena" cost event. */
  spent?: (model: string, cost: number) => void;
};

/** The challenger writes the answer like the router does (same schema, reasoning off, one try, 15 s). Empty reply when it
 *  says "wake" or gives no source. Traffic tagged x-title "deco.chat arena". */
async function write(
  env: Pick<Env, "OPENROUTER_API_KEY">,
  model: string,
  system: string,
  prompt: string,
) {
  const { output, usage } = await generateText({
    model: createOpenRouter({
      apiKey: env.OPENROUTER_API_KEY,
      headers: { "x-title": "deco.chat arena" },
    })(model, { reasoning: { enabled: false, effort: "none" } }),
    temperature: 0,
    maxOutputTokens: 600,
    maxRetries: 0,
    abortSignal: AbortSignal.timeout(15_000),
    output: Output.object({
      schema: z.object({
        action: z.enum(["ignore", "answer", "wake"]),
        reply: z.string(),
        source: z.string(),
        why: z.string(),
      }),
    }),
    system,
    prompt,
  });
  const ok =
    output.action === "answer" && output.reply.trim() && output.source.trim();
  return { reply: ok ? output.reply.trim() : "", cost: providerCost(usage) };
}

/** One shadow trial. Never throws; every outcome is counted in arena_days (trials, failures, cost). Returns what happened,
 *  for the tests and the log. */
export async function arenaTrial(
  env: ArenaEnv &
    Pick<
      Env,
      "OPENROUTER_API_KEY" | "MODEL_JUDGE" | "DEV_EMAIL" | "DECISION_API"
    >,
  db: StoreDb,
  input: TrialInput,
  deps: TrialDeps = {},
): Promise<string> {
  const c = arenaConfig(env),
    rng = deps.rng ?? Math.random,
    now = deps.now ?? Date.now(),
    d = day(now);
  try {
    const today = await db
      .prepare(`SELECT trials, failures, cost FROM arena_days WHERE day = ?`)
      .bind(d)
      .first<Day>();
    if (!underBudget(today, c)) return "budget";
    const stats = await readArms(db);
    const arm = thompson(stats, activeArms(c, stats, now), rng);
    if (!arm) return "no-arm";
    const claim = await db
      .prepare(
        `INSERT INTO arena_trials (key, day, ts, arm, baseline) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
      )
      .bind(input.key, d, now, arm, c.baseline)
      .run();
    if (!claim.meta.changes) return "seen";
    const t0 = Date.now();
    let reply = "",
      cost = 0;
    try {
      ({ reply, cost } = await (
        deps.write ?? ((m, s, p) => write(env, m, s, p))
      )(arm, input.system, input.prompt));
    } catch (e) {
      console.error(
        "arena challenger failed",
        arm,
        caughtMessage(e).slice(0, 200),
      );
    }
    const ms = Date.now() - t0;
    if (!reply) {
      await db.batch([
        db
          .prepare(
            `INSERT INTO arena_arms (arm, errors, error_at) VALUES (?, 1, ?) ON CONFLICT (arm) DO UPDATE SET errors = errors + 1, error_at = excluded.error_at`,
          )
          .bind(arm, now),
        spend(db, d, { failures: 1, cost }),
      ]);
      deps.spent?.(arm, cost);
      return "challenger-failed";
    }
    const flip = rng() < 0.5; // the challenger as A or B: against position bias
    const verdict = await (deps.judge ?? decide)(
      env,
      {
        context: input.prompt.slice(-12_000),
        answer_A: flip ? reply : input.baseline,
        answer_B: flip ? input.baseline : reply,
      },
      { better: { type: "noul", instructions: QUESTION } },
      10_000,
    );
    const p = verdict?.answers.better?.noul;
    if (typeof p !== "number") {
      await spend(db, d, {
        failures: 1,
        cost: cost + (verdict?.cost ?? 0),
      }).run();
      deps.spent?.(arm, cost + (verdict?.cost ?? 0));
      return "judge-failed";
    }
    const r = flip ? p : 1 - p;
    await db.batch([
      db.prepare(UPSERT).bind(arm, r, r > 0.5 ? 1 : 0, cost, ms),
      db
        .prepare(UPSERT)
        .bind(
          c.baseline,
          1 - r,
          r < 0.5 ? 1 : 0,
          input.baselineCost,
          input.baselineMs,
        ),
      db
        .prepare(
          `UPDATE arena_trials SET reward = ?, challenger_is_a = ?, challenger_len = ?, baseline_len = ? WHERE key = ?`,
        )
        .bind(r, flip ? 1 : 0, reply.length, input.baseline.length, input.key),
      spend(db, d, { trials: 1, cost: cost + verdict!.cost }),
    ]);
    deps.spent?.(arm, cost + verdict!.cost);
    const after = await readArms(db);
    const gone = retireWorst(after, activeArms(c, after, Infinity));
    if (gone)
      await db
        .prepare(`UPDATE arena_arms SET retired = 1 WHERE arm = ?`)
        .bind(gone)
        .run();
    return "judged";
  } catch (e) {
    console.error("arena failed", caughtMessage(e).slice(0, 200));
    return "error";
  }
}

/** The admin view (MCP tool arena_overview, mcp-app/app.ts): config, today's spend, the scoreboard with the posterior
 *  and P(best), the length bias, a recommendation, and new cheap models to try (null when OpenRouter did not answer). */
export async function arenaOverview(
  env: ArenaEnv & Pick<Env, "DB">,
  models: () => Promise<Model[]> = async () => {
    const res = await fetch("https://openrouter.ai/api/v1/models", {
      headers: { "x-title": "deco.chat arena" },
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) throw new Error(`models ${res.status}`);
    return ((await res.json()) as { data: Model[] }).data;
  },
) {
  const db: StoreDb = env.DB;
  const c = arenaConfig(env),
    now = Date.now();
  const [stats, today, bias, list] = await Promise.all([
    readArms(db),
    db
      .prepare(`SELECT trials, failures, cost FROM arena_days WHERE day = ?`)
      .bind(day(now))
      .first<Day>(),
    db
      .prepare(
        `SELECT reward > 0.5 AS won, COUNT(*) AS n, SUM(challenger_len > baseline_len) AS longer FROM arena_trials
         WHERE day >= ? AND reward IS NOT NULL GROUP BY won`,
      )
      .bind(day(now - 30 * 86_400_000))
      .all<{ won: number; n: number; longer: number }>(),
    models().catch((e) => {
      console.error("arena models failed", caughtMessage(e).slice(0, 200));
      return null;
    }),
  ]);
  const arms = [
    ...new Set([c.baseline, ...c.challengers, ...Object.keys(stats)]),
  ].filter(Boolean);
  const best = pBest(
    stats,
    arms.filter((a) => !stats[a]?.retired),
  );
  const rows = arms
    .map((a) => {
      const s = stats[a] ?? empty(a);
      return {
        arm: a,
        role:
          a === c.baseline
            ? "baseline"
            : s.retired
              ? "retired"
              : c.challengers.includes(a)
                ? "challenger"
                : "off",
        trials: s.n,
        wins: s.wins,
        winRate: s.n ? s.wins / s.n : null,
        posterior: posteriorMean(s),
        pBest: best[a] ?? 0,
        costPerCall: s.n ? s.cost / s.n : null,
        msPerCall: s.n ? s.ms / s.n : null,
        errors: s.errors,
      };
    })
    .sort((x, y) => y.posterior - x.posterior);
  const lead = rows.find(
    (r) =>
      r.role === "challenger" &&
      r.trials >= RECOMMEND_TRIALS &&
      r.posterior >= RECOMMEND_MEAN,
  );
  const w = bias.results.find((b) => b.won),
    l = bias.results.find((b) => !b.won);
  return {
    config: c,
    on: c.rate > 0 && c.budget > 0 && c.challengers.length > 0,
    today: today ?? { trials: 0, failures: 0, cost: 0 },
    arms: rows,
    lengthBias: {
      wins: w?.n ?? 0,
      winsLonger: w?.longer ?? 0,
      losses: l?.n ?? 0,
      lossesLonger: l?.longer ?? 0,
    },
    recommendation: lead
      ? `${lead.arm}: posterior ${lead.posterior.toFixed(2)} after ${lead.trials} trials. To switch, a human sets MODEL_FAST in wrangler.jsonc.`
      : null,
    candidates: list && pickNew(list, new Set(arms), c.baseline, now),
  };
}
export type ArenaOverview = Awaited<ReturnType<typeof arenaOverview>>;
