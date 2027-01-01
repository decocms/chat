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

/** Throw-away: one action, in SESSIONS new pairs of browsers, ROUNDS pairs in each. */
const ROUNDS = 20,
  SESSIONS = 4;
/** The first rounds fill caches and compile code. */
const WARM = 4;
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

async function kept(cdp: CDPSession) {
  await cdp.send("HeapProfiler.collectGarbage");
  await cdp.send("HeapProfiler.collectGarbage");
  const now = await metrics(cdp);
  return { nodes: now.Nodes ?? 0, listeners: now.JSEventListeners ?? 0 };
}

const actions: Record<string, (page: Page, world: World) => Promise<void>> = {
  "type 20 letters in the composer": async (page) => {
    const box = page.locator("[data-composer] textarea:visible").first();
    await box.focus();
    await page.keyboard.type("vinte letras aqui ok");
    await box.fill("");
  },
  "open a thread and come back": async (page, world) => {
    const go = (thread: string) =>
      page.evaluate((path) => {
        const link = document.createElement("a");
        link.href = path;
        link.dataset.nav = "";
        document.body.append(link);
        link.click();
        link.remove();
      }, `/b/${world.site}${thread}`);
    await go(`?t=${world.threads.prices}`);
    await page
      .locator("[data-chat-message]")
      .filter({ hasText: "O preço anual está certo?" })
      .first()
      .waitFor();
    await go("");
    await page
      .locator("[data-chat-message]")
      .filter({ hasText: "Votei. Quem falta?" })
      .first()
      .waitFor();
  },
  "open and close the search": async (page) => {
    await page.keyboard.press("ControlOrMeta+KeyK");
    await page.locator("[data-search]:visible").waitFor();
    await page.keyboard.press("Escape");
    await page.locator("[data-search]").waitFor({ state: "hidden" });
  },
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
const world = JSON.parse(
  await readFile(join(state, "world.json"), "utf8"),
) as World;

async function side(build: string) {
  requireBuild(build);
  const server = await startServer({ build, state }),
    browser = await launchBrowser(server.port),
    context = await openContext(browser, profile!, "ana");
  await server.clock(NOW);
  await context.addInitScript(preparePage, { offset: NOW - Date.now(), seed: 7 });
  const page = await context.newPage(),
    cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");
  await page.goto(`${ORIGIN}/b/${world.site}`);
  await page.locator("[data-chat-message]").first().waitFor();
  await page.waitForTimeout(3000);
  return {
    async busy(run: () => Promise<void>) {
      const before = (await metrics(cdp)).TaskDuration ?? 0;
      await run();
      await page.waitForTimeout(250);
      return (((await metrics(cdp)).TaskDuration ?? 0) - before) * 1000;
    },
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
    page,
    kept: () => kept(cdp),
    async stop() {
      await browser.close();
      await server.stop();
    },
  };
}

const WHAT = [
  "TaskDuration",
  "ScriptDuration",
  "RecalcStyleDuration",
  "LayoutDuration",
] as const;
const run = actions["open a thread and come back"]!;
const all: {
  session: number;
  round: number;
  first: string;
  before: number[];
  after: number[];
}[] = [];
for (let session = 0; session < SESSIONS; session++) {
  // The build that starts first changes too.
  const builds = [resolve(values.base), resolve(values.head)];
  const sides = [] as unknown as [
    Awaited<ReturnType<typeof side>>,
    Awaited<ReturnType<typeof side>>,
  ];
  for (const which of session % 2 ? [1, 0] : [0, 1])
    sides[which] = await side(builds[which]!);
  try {
    for (let round = 0; round < ROUNDS + WARM; round++) {
      const got: number[][] = [[], []];
      for (const which of round % 2 ? [1, 0] : [0, 1])
        got[which] = await sides[which]!.spent(() =>
          run(sides[which]!.page, world),
        );
      if (round >= WARM)
        all.push({
          session,
          round,
          first: round % 2 ? "after" : "before",
          before: got[0]!,
          after: got[1]!,
        });
    }
  } finally {
    for (const one of sides) await one?.stop();
  }
}
const sum: Record<string, unknown> = {};
WHAT.forEach((what, k) => {
  const d = all.map((p) => p.after[k]! - p.before[k]!),
    med = (v: number[]) => quantile(v, 0.5);
  let seed = 1;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const boot = Array.from({ length: 4000 }, () =>
    med(d.map(() => d[Math.floor(random() * d.length)]!)),
  );
  sum[what] = {
    before: med(all.map((p) => p.before[k]!)),
    after: med(all.map((p) => p.after[k]!)),
    middleDifference: med(d),
    interval95: [quantile(boot, 0.025), quantile(boot, 0.975)],
    slower: d.filter((v) => v > 0).length,
    pairs: d.length,
    bySession: Array.from({ length: SESSIONS }, (_, n) =>
      med(d.filter((_, i) => all[i]!.session === n)),
    ),
  };
});
console.log("SUMMARY " + profile.name + " " + JSON.stringify(sum));
const result: TimingResult = { timings: [], growth: [] };
await mkdir(out, { recursive: true });
await writeFile(
  join(out, `timing-${profile.name}.json`),
  JSON.stringify({ ...result, sum, all }, null, 1),
);
