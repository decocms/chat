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
import { person } from "./people";
import { NOW, type World } from "./seed";
import { ORIGIN, startServer } from "./server";

const ROUNDS = 14;
/** The first rounds fill caches and compile code. */
const WARM = 2;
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

const ROWS = 60;
/** A thread of many messages: short ones, and long ones that fold. One of them is the viewer's own. */
async function fill(port: number, world: World) {
  const thread = world.threads.old,
    long = Array.from({ length: 30 }, (_, line) => `Linha ${line + 1}.`).join(
      "\n\n",
    );
  for (let n = 1; n < ROWS; n++)
    await person(port, n % 2 ? "bruno" : "clara").say(
      world.site,
      n % 5 ? `Mensagem **${n}** com \`texto\`.` : `Mensagem ${n}\n\n${long}`,
      { thread },
    );
  await person(port, "ana").say(world.site, "A última é minha.", { thread });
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
const long = async (page: Page, world: World) => {
  await go(page, `/b/${world.site}?t=${world.threads.old}`);
  await shows(page, "A última é minha.");
};
const back = async (page: Page, world: World) => {
  await go(page, `/b/${world.site}`);
  await shows(page, "Votei. Quem falta?");
};

const actions: Record<string, (page: Page, world: World) => Promise<void>> = {
  "open a thread of 60 messages and come back": async (page, world) => {
    await long(page, world);
    await back(page, world);
  },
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
  "in 60 messages: type 20 letters, open and fold a long one": async (
    page,
    world,
  ) => {
    await long(page, world);
    await actions["type 20 letters in the composer"]!(page, world);
    const fold = page.locator("[data-message-fold-toggle]:visible").last();
    await fold.scrollIntoViewIfNeeded();
    for (const open of [true, false]) {
      await fold.click();
      await page
        .locator(`[data-message-fold-toggle][aria-expanded=${open}]:visible`)
        .last()
        .waitFor();
    }
    await back(page, world);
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
  await fill(server.port, world);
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
    async busy(run: () => Promise<void>) {
      const before = (await metrics(cdp)).TaskDuration ?? 0;
      await run();
      await page.waitForTimeout(250);
      return (((await metrics(cdp)).TaskDuration ?? 0) - before) * 1000;
    },
    page,
    kept: () => kept(cdp),
    async stop() {
      await browser.close();
      await server.stop();
    },
  };
}

const sides = [
  await side(resolve(values.base)),
  await side(resolve(values.head)),
] as const;
const result: TimingResult = { timings: [], growth: [] };
try {
  const samples = Object.keys(actions).map(() => [[], []] as number[][]);
  const start: Awaited<ReturnType<typeof kept>>[] = [];
  for (let round = 0; round < ROUNDS + WARM; round++) {
    if (round === WARM) for (const one of sides) start.push(await one.kept());
    for (const [index, action] of Object.values(actions).entries())
      // The order changes each round: the second place is not always the same build.
      for (const which of round % 2 ? [1, 0] : [0, 1]) {
        const one = sides[which]!,
          spent = await one.busy(() => action(one.page, world));
        if (round >= WARM)
          samples[index]![which]!.push(Math.round(spent * 10) / 10);
      }
  }
  Object.keys(actions).forEach((action, index) => {
    const [before, after] = samples[index]! as [number[], number[]];
    result.timings.push({
      profile: profile.name,
      action,
      before,
      after,
      verdict: judge(before, after),
    });
  });
  const end = [await sides[0].kept(), await sides[1].kept()];
  for (const what of ["nodes", "listeners"] as const) {
    const before = end[0]![what] - start[0]![what],
      after = end[1]![what] - start[1]![what];
    result.growth.push({
      profile: profile.name,
      what,
      before,
      after,
      // At least two more for each round: something is left behind each time.
      verdict: after - Math.max(0, before) > ROUNDS * 2 ? "more" : "same",
    });
  }
} finally {
  for (const one of sides) await one.stop();
}
await mkdir(out, { recursive: true });
await writeFile(
  join(out, `timing-${profile.name}.json`),
  JSON.stringify(result, null, 1),
);
for (const { action, verdict, before, after } of result.timings)
  console.log(
    `${verdict} · ${action}: ${quantile(before, 0.5)} ms, ${quantile(after, 0.5)} ms`,
  );
for (const { what, verdict, before, after } of result.growth)
  console.log(`${verdict} · ${what} left behind: ${before}, ${after}`);
