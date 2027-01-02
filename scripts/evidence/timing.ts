// The work that the browser does for a few common actions, and what it keeps after them, on two builds.
//
//   bun scripts/evidence/timing.ts --base <build> --head <build> --state <state> --out <folder> --profile <name>
//
// It compares the main thread's busy time, not the clock on the wall, and takes the two builds in turns, so a slow
// machine is slow for both. It calls an action slower only when the two sets of samples do not overlap in their middle
// halves AND the difference is large enough for a person to care.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import type { CDPSession, Page } from "@playwright/test";
import {
  launchBrowser,
  openContext,
  preparePage,
  PROFILES,
  requireBuild,
} from "./driver";
import { NOW, type World } from "./seed";
import { ORIGIN, startServer } from "./server";

/** Throw-away (#1972 + #1982): open a thread and come back, in SESSIONS new pairs of browsers, ROUNDS pairs in each. */
const ROUNDS = 12,
  SESSIONS = 8;
/** The first rounds fill caches and compile code. */
const WARM = 3;
const SLOWER_RATIO = 1.25;
const SLOWER_MS = 8;

export type Timing = {
  profile: string;
  action: string;
  before: number[];
  after: number[];
  verdict: "same" | "slower" | "faster";
};
export type Growth = {
  profile: string;
  what: "nodes" | "listeners";
  before: number;
  after: number;
  verdict: "same" | "more";
};
export type TimingResult = { timings: Timing[]; growth: Growth[] };

const quantile = (values: number[], at: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.round((sorted.length - 1) * at)]!;
};

function judge(before: number[], after: number[]): Timing["verdict"] {
  const middle = [quantile(before, 0.5), quantile(after, 0.5)] as const,
    apart = (low: number[], high: number[]) =>
      quantile(low, 0.75) < quantile(high, 0.25),
    large = (low: number, high: number) =>
      high > low * SLOWER_RATIO && high - low > SLOWER_MS;
  if (apart(before, after) && large(middle[0], middle[1])) return "slower";
  if (apart(after, before) && large(middle[1], middle[0])) return "faster";
  return "same";
}

async function metrics(cdp: CDPSession) {
  const { metrics: list } = await cdp.send("Performance.getMetrics");
  return Object.fromEntries(list.map(({ name, value }) => [name, value]));
}

const go = (page: Page, path: string) =>
  page.evaluate((href) => {
    const link = document.createElement("a");
    link.href = href;
    link.dataset.nav = "";
    document.body.append(link);
    link.click();
    link.remove();
  }, path);
const shows = (page: Page, text: string) =>
  page
    .locator("[data-chat-message]")
    .filter({ hasText: text })
    .last()
    .waitFor();
const back = async (page: Page, world: World) => {
  await go(page, `/b/${world.site}`);
  await shows(page, "Votei. Quem falta?");
};

const { values } = parseArgs({
  options: {
    base: { type: "string" },
    head: { type: "string" },
    state: { type: "string" },
    out: { type: "string" },
    profile: { type: "string" },
  },
});
if (!values.base || !values.head || !values.state || !values.out)
  throw new Error("--base, --head, --state and --out are needed");
const out = resolve(values.out),
  state = resolve(values.state),
  profile = PROFILES.find(({ name }) => name === values.profile);
if (!profile) throw new Error(`No profile "${values.profile}"`);
const WHAT = [
  "TaskDuration",
  "ScriptDuration",
  "RecalcStyleDuration",
  "LayoutDuration",
] as const;
type One = { page: Page; world: World; port: number; round: number };
// Each way apart; the sum of the two ways of one round is made when the directions are pooled.
const actions: Record<string, (one: One) => Promise<void>> = {
  "open a thread": async ({ page, world }) => {
    await go(page, `/b/${world.site}?t=${world.threads.prices}`);
    await shows(page, "O preço anual está certo?");
  },
  "back from a thread": ({ page, world }) => back(page, world),
};
/** What the page holds for the messages on screen. */
const weigh = (page: Page) =>
  page.evaluate(() => {
    const rows = [...document.querySelectorAll("[data-chat-row]")];
    let elements = 0,
      nodes = 0;
    for (const row of rows) {
      elements += row.querySelectorAll("*").length + 1;
      const walk = document.createTreeWalker(row, NodeFilter.SHOW_ALL);
      while (walk.nextNode()) nodes++;
    }
    return { rows: rows.length, elements, nodes };
  });

const world = JSON.parse(
  await readFile(join(state, "world.json"), "utf8"),
) as World;

async function side(build: string) {
  requireBuild(build);
  const server = await startServer({ build, state }),
    browser = await launchBrowser(server.port),
    context = await openContext(browser, profile!, "ana");
  await server.clock(NOW);
  await context.addInitScript(preparePage, {
    offset: NOW - Date.now(),
    seed: 7,
  });
  const page = await context.newPage(),
    cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");
  await page.goto(`${ORIGIN}/b/${world.site}`);
  await page.locator("[data-chat-message]").first().waitFor();
  await page.waitForTimeout(3000);
  return {
    async spent(run: () => Promise<void>) {
      const before = await metrics(cdp);
      await run();
      await page.waitForTimeout(250);
      const after = await metrics(cdp);
      return WHAT.map(
        (what) =>
          Math.round(((after[what] ?? 0) - (before[what] ?? 0)) * 1e5) / 100,
      );
    },
    async heap() {
      await cdp.send("HeapProfiler.collectGarbage");
      await cdp.send("HeapProfiler.collectGarbage");
      const now = await metrics(cdp);
      return { heap: now.JSHeapUsedSize, listeners: now.JSEventListeners };
    },
    port: server.port,
    page,
    async stop() {
      await browser.close();
      await server.stop();
    },
  };
}

type Pair = {
  action: string;
  session: number;
  before: number[];
  after: number[];
};
const all: Pair[] = [],
  weights: unknown[] = [];
const builds = [resolve(values.base), resolve(values.head)];
for (let session = 0; session < SESSIONS; session++) {
  const sides = [] as unknown as [
    Awaited<ReturnType<typeof side>>,
    Awaited<ReturnType<typeof side>>,
  ];
  // The build that starts first changes too.
  for (const which of session % 2 ? [1, 0] : [0, 1])
    sides[which] = await side(builds[which]!);
  try {
    for (let round = 0; round < ROUNDS + WARM; round++)
      for (const [action, run] of Object.entries(actions)) {
        const got: number[][] = [[], []];
        for (const which of round % 2 ? [1, 0] : [0, 1]) {
          const one = sides[which]!;
          got[which] = await one.spent(() =>
            run({ page: one.page, world, port: one.port, round }),
          );
          if (round === WARM && action === "open a thread")
            weights.push({
              session,
              which: which ? "after" : "before",
              ...(await weigh(one.page)),
              ...(await one.heap()),
            });
        }
        if (round >= WARM)
          all.push({ action, session, before: got[0]!, after: got[1]! });
      }
  } finally {
    for (const one of sides) await one?.stop();
  }
}
const result: TimingResult = { timings: [], growth: [] },
  sums: Record<string, unknown> = {};
for (const action of Object.keys(actions)) {
  const pairs = all.filter((one) => one.action === action);
  WHAT.forEach((what, k) => {
    const d = pairs.map((p) => p.after[k]! - p.before[k]!),
      med = (v: number[]) => quantile(v, 0.5);
    let seed = 1;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const boot = Array.from({ length: 4000 }, () =>
      med(d.map(() => d[Math.floor(random() * d.length)]!)),
    );
    const spread = (v: number[]) =>
      [0.25, 0.5, 0.75].map((at) => quantile(v, at));
    sums[`${action} · ${what}`] = {
      before: spread(pairs.map((p) => p.before[k]!)),
      after: spread(pairs.map((p) => p.after[k]!)),
      middleDifference: med(d),
      interval95: [quantile(boot, 0.025), quantile(boot, 0.975)],
      slower: d.filter((v) => v > 0).length,
      pairs: d.length,
    };
  });
  const before = pairs.map((p) => p.before[0]!),
    after = pairs.map((p) => p.after[0]!);
  result.timings.push({
    profile: profile.name,
    action,
    before,
    after,
    verdict: judge(before, after),
  });
}
await mkdir(out, { recursive: true });
await writeFile(
  join(out, `timing-${profile.name}.json`),
  JSON.stringify({ ...result, sums, weights, all }, null, 1),
);
console.log(JSON.stringify({ profile: profile.name, sums, weights }, null, 1));
