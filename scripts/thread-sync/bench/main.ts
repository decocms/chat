// The benchmark: the new core against a model of today (bench/today.ts), on the same accounts, sessions, seeds and
// simulated weather. Every time is simulated, except the "core CPU" line. Nothing here calls a server.
//   bun scripts/thread-sync/bench/main.ts            50, 500 and 5,000 threads; fast, slow, unstable; cold, warm, gap
//   bun scripts/thread-sync/bench/main.ts unstable   the unstable network in three modes, and what makes opens slow
//   bun scripts/thread-sync/bench/main.ts busy       the same, moving four times as fast while the background never ends
//   bun scripts/thread-sync/bench/main.ts walk       the same, opening the new threads from the top of the list down
//   bun scripts/thread-sync/bench/main.ts start      one click at the moment that the page starts, with a copy and without
//   bun scripts/thread-sync/bench/main.ts budgets    the device limit against the session's traffic limit
//   bun scripts/thread-sync/bench/main.ts versions   one version for each thread against one for the room
//   … --seeds <n> --opens <n> --from <seed> --shards <n>
import type { CandidateConfig } from "./candidate";
import { createCandidate, emptyCandidate } from "./candidate";
import { createAccount, ROW_BYTES } from "./data";
import { WEATHERS } from "./net";
import {
  createBackend,
  runJob,
  runSession,
  type Cache,
  type Job,
  type Session,
} from "./run";
import { createRng } from "../sim/rng";

const arg = (name: string, or: number) => {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? or : Number(process.argv[at + 1]);
};
const what = process.argv[2]?.startsWith("--")
  ? "all"
  : (process.argv[2] ?? "all");
const child = process.argv.indexOf("--child");
const shards = arg("shards", 2),
  from = arg("from", 1);
/** The three sessions on the unstable network. */
const hard = ["unstable", "busy", "walk"].includes(what);
const range = (n: number) => Array.from({ length: n }, (_, i) => from + i);

/** The candidate gives an open its own request (`sameWindow: "own"`, the default). */
const UNSTABLE: [string, CandidateConfig | null][] = [
  ["today", null],
  ["demand only", { background: false }],
  ["paused while opening", { whileOpening: "pause" }],
  ["candidate", {}],
  ["candidate, joins the background", { sameWindow: "join" }],
  ["candidate, asks for access (60 s)", { confirmMs: 60_000 }],
  ["candidate, aborts background", { whileOpening: "abort" }],
  ["candidate, 2nd try at 0.4 s", { hedgeMs: 400 }],
  ["candidate, 2nd try at 1 s", { hedgeMs: 1000 }],
  ["demand only + 2nd try", { background: false, hedgeMs: 1000 }],
];
/** With the confirmation of the preview: a saved copy waits for the list, and an open with nothing saved does not. */
const START: [string, CandidateConfig | null][] = [
  ["today", null],
  ["new, after the list", { confirmMs: 60_000, beforeList: false }],
  ["new", { confirmMs: 60_000 }],
  ["new, no confirmation", {}],
];
function jobs(): Job[] {
  if (what === "start")
    return range(arg("seeds", 60)).flatMap((seed) =>
      [50, 5000].flatMap((threads) =>
        (["fast", "slow", "unstable"] as const).flatMap((weather) =>
          (["cold", "warm"] as const).flatMap((cache) =>
            START.map(([name, config]) => ({
              threads,
              weather,
              cache,
              seed,
              opens: 40,
              start: true,
              config,
              name,
            })),
          ),
        ),
      ),
    );
  if (hard)
    return range(arg("seeds", 60)).flatMap((seed) =>
      UNSTABLE.map(([name, config]) => ({
        threads: 5000,
        weather: "unstable" as const,
        cache: "cold" as const,
        seed,
        opens: arg("opens", (what as string) === "walk" ? 15 : 40),
        // Fast moves, and more to read ahead than the session has time for: most of the opens meet the background.
        ...(what === "busy" ? { pace: 1500 } : {}),
        ...(what === "walk" ? { pace: 1500, walk: true } : {}),
        config:
          config && what !== "unstable"
            ? { storageBytes: 5e7, trafficBytes: 5e7, ...config }
            : config,
        name,
      })),
    );
  if (what === "budgets")
    return range(arg("seeds", 8)).flatMap((seed) =>
      [5e6, 50e6].flatMap((storageBytes) =>
        [1e6, 5e6, 20e6].map((trafficBytes) => ({
          threads: 5000,
          weather: "slow" as const,
          cache: "warm" as const,
          seed,
          opens: arg("opens", (what as string) === "walk" ? 15 : 40),
          config: { storageBytes, trafficBytes },
          name: `device ${storageBytes / 1e6} MB, session ${trafficBytes / 1e6} MB`,
        })),
      ),
    );
  const all: Job[] = [];
  for (const seed of range(arg("seeds", 8)))
    for (const threads of [50, 500, 5000])
      for (const weather of ["fast", "slow", "unstable"] as const)
        for (const cache of ["cold", "warm", "gap"] as const)
          for (const config of [null, {}])
            all.push({
              threads,
              weather,
              cache,
              seed,
              opens: arg("opens", (what as string) === "walk" ? 15 : 40),
              config,
              name: config ? "new" : "today",
            });
  return all;
}
/** The part of a session that the tables need. */
type Row = Omit<Job, "config" | "opens"> &
  Omit<Session, "coreMs"> & { cpu: number[] };
const run = (job: Job): Row => {
  const { coreMs, ...session } = runJob(job);
  const { config: _, ...rest } = job;
  const cpu = coreMs.sort((a, b) => a - b);
  return {
    ...rest,
    ...session,
    cpu: [0.5, 0.95, 0.999].map((p) => cpu[Math.floor(p * cpu.length)] ?? 0),
  };
};

if (what === "versions") versions();
else if (child >= 0) {
  const shard = Number(process.argv[child + 1]);
  process.stdout.write(
    JSON.stringify(
      jobs()
        .filter((_, i) => Math.floor(i / 2) % shards === shard)
        .map(run),
    ),
  );
} else {
  const started = performance.now();
  const parts = await Promise.all(
    range(shards).map(async (_, i) => {
      const p = Bun.spawn(
        [
          process.execPath,
          import.meta.path,
          what,
          ...process.argv.slice(2).filter((a) => a !== what),
          "--child",
          String(i),
        ],
        { stdout: "pipe", stderr: "inherit" },
      );
      const text = await new Response(p.stdout).text();
      if (await p.exited) throw new Error("A process of the benchmark failed.");
      return JSON.parse(text) as Row[];
    }),
  );
  // Each process had a part of the jobs: back to their order.
  const order = new Map(
    jobs().map((job, i) => [
      `${job.threads} ${job.weather} ${job.cache} ${job.name} ${job.seed}`,
      i,
    ]),
  );
  const at = (r: Row) =>
    order.get(`${r.threads} ${r.weather} ${r.cache} ${r.name} ${r.seed}`)!;
  const rows = parts.flat().sort((x, y) => at(x) - at(y));
  console.info(
    `SIMULATED. ${rows.length} sessions of ${what === "start" ? 1 : arg("opens", (what as string) === "walk" ? 15 : 40)} opens, seeds ${from} to ${Math.max(...rows.map((r) => r.seed))}, ${shards} processes, ${((performance.now() - started) / 1000).toFixed(1)} s\n`,
  );
  if (hard) unstable(rows);
  else if (what === "start")
    table(
      groups(rows, (r) => `${r.threads} ${r.weather} ${r.cache} ${r.name}`),
    );
  else if (what === "budgets") table(groups(rows, (r) => r.name));
  else {
    table(
      groups(rows, (r) => `${r.threads} ${r.weather} ${r.cache} ${r.name}`),
    );
    const mine = rows.filter((r) => r.name === "new");
    for (const threads of [50, 500, 5000]) {
      const some = mine.filter((r) => r.threads === threads);
      console.info(
        `core CPU for one input, ${threads} threads (real, this machine): p50 ${mean(some.map((r) => r.cpu[0]!)).toFixed(3)} ms, p95 ${mean(some.map((r) => r.cpu[1]!)).toFixed(3)} ms, p99.9 ${mean(some.map((r) => r.cpu[2]!)).toFixed(2)} ms`,
      );
    }
  }
}

function mean(all: number[]) {
  return all.reduce((a, b) => a + b, 0) / Math.max(1, all.length);
}
function quantile(all: number[], p: number) {
  const sorted = [...all].sort((a, b) => a - b);
  return (
    sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)] ?? NaN
  );
}
function groups(rows: Row[], key: (r: Row) => string) {
  const out = new Map<string, Row[]>();
  for (const row of rows)
    out.set(key(row), [...(out.get(key(row)) ?? []), row]);
  return out;
}
/** An open that the person left before it was on screen counts with the time that they waited: a lower bound. */
function firsts(rows: Row[]) {
  return rows.flatMap((r) => r.opens.map((o) => o.first ?? o.stayed));
}
function table(all: Map<string, Row[]>) {
  const lines = [
    [
      "",
      "first p50",
      "p95",
      "current p50",
      "p95",
      "left",
      "requests",
      "MB",
      "list MB",
      "never opened MB",
      "server rows",
      "saved MB",
    ],
  ];
  for (const [name, rows] of all) {
    const first = firsts(rows);
    const settled = rows.flatMap((r) =>
      r.opens.map((o) => o.settled ?? o.stayed),
    );
    const mb = (of: (r: Row) => number) =>
      (mean(rows.map(of)) / 1e6).toFixed(2);
    lines.push([
      name,
      quantile(first, 0.5).toFixed(0),
      quantile(first, 0.95).toFixed(0),
      quantile(settled, 0.5).toFixed(0),
      quantile(settled, 0.95).toFixed(0),
      String(
        rows.flatMap((r) => r.opens).filter((o) => o.first === null).length,
      ),
      mean(rows.map((r) => r.requests)).toFixed(0),
      mb((r) => r.bytes),
      mb((r) => r.listBytes),
      mb((r) => r.unseen),
      mean(rows.map((r) => r.rows)).toFixed(0),
      mb((r) => r.stored),
    ]);
  }
  print(lines);
}
function print(lines: string[][]) {
  const widths = lines[0]!.map((_, i) =>
    Math.max(...lines.map((l) => l[i]!.length)),
  );
  for (const line of lines)
    console.info(
      line
        .map((c, i) => (i ? c.padStart(widths[i]!) : c.padEnd(widths[i]!)))
        .join("  "),
    );
  console.info("");
}

/** What made an open slow: the longest part of its wait. */
function cause(o: Row["opens"][number]) {
  if (!o.flows.length)
    return o.joined ? "joined, never ended" : "waited, no answer";
  const parts = new Map<string, number>();
  const add = (k: string, ms: number) => parts.set(k, (parts.get(k) ?? 0) + ms);
  for (const f of o.flows) {
    const who = f.background ? "joined " : "own ";
    if (!f.ok) add(`${who}failed, then waited`, f.ms - f.startedBefore + 1000);
    else {
      add(`${who}stalled`, Math.max(0, f.lost.stall - f.startedBefore));
      add(`${who}in an outage`, f.lost.outage);
      add(`${who}shared the line`, f.lost.shared);
      add(
        `${who}plain transfer`,
        f.ms - f.lost.stall - f.lost.outage - f.lost.shared,
      );
    }
  }
  return [...parts].sort((a, b) => b[1] - a[1])[0]![0];
}
function unstable(rows: Row[]) {
  const modes = groups(rows, (r) => r.name);
  table(modes);
  // The sessions are the independent samples, so they are what is drawn again.
  const rng = createRng(1);
  const seeds = [...new Set(rows.map((r) => r.seed))];
  const byMode = new Map(
    [...modes].map(([k, v]) => [
      k,
      new Map(v.map((r) => [r.seed, firsts([r])])),
    ]),
  );
  const base = byMode.get("demand only")!;
  const lines = [
    [
      "",
      "p95 ms",
      "95% interval",
      "minus demand only",
      "95% interval",
      "opens over 1 s",
      "joined",
      "slow of the joined",
      "slow of the rest",
    ],
  ];
  for (const [name, bySeed] of byMode) {
    const p95: number[] = [],
      diff: number[] = [];
    for (let i = 0; i < 400; i++) {
      const draw = seeds.map(() => rng.pick(seeds));
      const a = quantile(
        draw.flatMap((s) => bySeed.get(s)!),
        0.95,
      );
      p95.push(a);
      diff.push(
        a -
          quantile(
            draw.flatMap((s) => base.get(s)!),
            0.95,
          ),
      );
    }
    const span = (v: number[]) =>
      `${quantile(v, 0.025).toFixed(0)} to ${quantile(v, 0.975).toFixed(0)}`;
    const opens = modes.get(name)!.flatMap((r) => r.opens);
    const slow = (o: (typeof opens)[number]) => (o.first ?? o.stayed) > 1000;
    const joined = opens.filter((o) => o.joined),
      rest = opens.filter((o) => !o.joined);
    const own = quantile([...bySeed.values()].flat(), 0.95);
    const share = (v: typeof opens) =>
      `${v.filter(slow).length}/${v.length} (${((100 * v.filter(slow).length) / Math.max(1, v.length)).toFixed(1)}%)`;
    lines.push([
      name,
      own.toFixed(0),
      span(p95),
      (own - quantile([...base.values()].flat(), 0.95)).toFixed(0),
      span(diff),
      String(opens.filter(slow).length),
      String(joined.length),
      share(joined),
      share(rest),
    ]);
  }
  print(lines);
  console.info("The longest part of the wait, in the opens over 1 s:");
  const causes = new Map<string, Map<string, number>>();
  for (const [name, list] of modes)
    for (const o of list.flatMap((r) => r.opens))
      if ((o.first ?? o.stayed) > 1000) {
        const c = cause(o);
        const of = causes.get(c) ?? new Map<string, number>();
        causes.set(c, of.set(name, (of.get(name) ?? 0) + 1));
      }
  const names = [...modes.keys()];
  print([
    ["", ...names.map((_, i) => `(${i + 1})`)],
    ...[...causes].map(([c, of]) => [
      c,
      ...names.map((n) => String(of.get(n) ?? 0)),
    ]),
  ]);
  console.info(names.map((n, i) => `(${i + 1}) ${n}`).join(", "));
}

/** 300 changes in one thread of a room of 500, in an account of 5,000, one every 30 s. All windows are saved first. */
function versions() {
  console.info(
    "SIMULATED. 300 changes in one thread of a room of 500 (an account of 5,000), one every 30 s, seed 1\n",
  );
  const lines = [
    [
      "",
      "windows read",
      "window MB",
      "list + notices MB",
      "requests",
      "server rows read",
      "version rows written",
    ],
  ];
  for (const kind of ["thread", "room"] as const)
    for (const deltas of [true, false]) {
      const account = createAccount(5000, 1);
      const backend = createBackend(account, kind, deltas);
      const db = emptyCandidate();
      const config = { storageBytes: 1e12, trafficBytes: 1e12 };
      const key = "r0/t7";
      const go = (events: Parameters<typeof runSession>[4]) =>
        runSession(account, backend, WEATHERS.fast, 1, events, 0, (world) =>
          createCandidate(world, db, config),
        );
      go({ events: [], end: 1_200_000 });
      if (db.windows.size !== 5000)
        throw new Error(`Only ${db.windows.size} windows were saved.`);
      const written = backend.server.cost.versionWrites;
      const events = Array.from({ length: 300 }, (_, i) => ({
        at: 5000 + i * 30_000,
        t: "change" as const,
        change: {
          t: "touch" as const,
          key,
          roll: (i % 100) / 100,
          text: "x".repeat(180),
        },
      }));
      const out = go({ events, end: 5000 + 301 * 30_000 });
      lines.push([
        `one version for each ${kind}${deltas ? "" : ", whole windows"}`,
        String(out.backgroundRequests),
        ((out.bytes - out.listBytes - out.noticeBytes) / 1e6).toFixed(2),
        ((out.listBytes + out.noticeBytes) / 1e6).toFixed(2),
        String(out.requests),
        String(out.rows),
        String(backend.server.cost.versionWrites - written),
      ]);
    }
  print(lines);
  console.info(
    `A row of the list is ${ROW_BYTES} bytes (assumption). Version rows: one counter for each change, in both.`,
  );
}
export type { Cache };
