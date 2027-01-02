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
import { PEOPLE, person } from "./people";
import { NOW, type World } from "./seed";
import { ORIGIN, startServer } from "./server";

/** Throw-away: the chat's actions, in SESSIONS new pairs of browsers, ROUNDS pairs in each. */
const ROUNDS = 12,
  SESSIONS = 4;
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
/** One frame of the page after each step, so each step draws. */
const scroll = (page: Page) =>
  page.evaluate(async () => {
    const box = document.querySelector<HTMLElement>("[data-room-chat]")!;
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    const end = box.scrollHeight - box.clientHeight;
    for (const way of [-1, 1])
      for (let step = 0; step < 25; step++) {
        const part = way < 0 ? 1 - step / 25 : step / 25;
        box.scrollTop = Math.round(end * (0.25 + 0.75 * part));
        await frame();
      }
    box.scrollTop = box.scrollHeight;
    await frame();
  });
/** Two times, two people start to type in the thread on screen, then they stop (a start soon after a stop of the same person is
 *  dropped, root-room/typers.ts TYPING_QUIET_MS): each one draws the room again, and changes nothing of the 60 messages
 *  (only the line over the composer). The room sends its events every 150 ms (DATAFLOW_FLUSH_MS): they are further
 *  apart, so each one draws. */
const APART = 250,
  TYPISTS = ["bruno", "clara"] as const,
  EVENTS = 4 * TYPISTS.length,
  PAUSE = 1700,
  QUIET_MS = EVENTS * APART + PAUSE;
type Typist = (typeof TYPISTS)[number];
const sockets = new Map<string, Promise<WebSocket>>();
const openSocket = (port: number, room: string, who: Typist) =>
  new Promise<WebSocket>((done, fail) => {
    const socket = new WebSocket(`ws://127.0.0.1:${port}/ws/${room}`, {
      headers: {
        cookie: `dev_as=${encodeURIComponent(PEOPLE[who])}`,
        origin: ORIGIN,
      },
    } as unknown as string[]);
    socket.onopen = () => done(socket);
    socket.onerror = () => fail(new Error(`${who} has no socket`));
  });
/** Counts in `window.name` how many times the line "digitando" changes, for the next quiet events. */
const countTyping = (page: Page) =>
  page.evaluate((ms) => {
    const line = () =>
      document.querySelector("[data-typing-indicator]")?.textContent ?? "";
    let count = 0,
      before = line();
    window.name = "0";
    const watch = new MutationObserver(() => {
      if (line() === before) return;
      before = line();
      window.name = String(++count);
    });
    watch.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    setTimeout(() => watch.disconnect(), ms);
  }, QUIET_MS + 350);
async function quiet(port: number, world: World) {
  for (const method of [
    "typing.start",
    "typing.end",
    "",
    "typing.start",
    "typing.end",
  ]) {
    if (!method) {
      await new Promise((done) => setTimeout(done, PAUSE));
      continue;
    }
    for (const who of TYPISTS) {
      const key = `${port} ${who}`;
      if (!sockets.has(key))
        sockets.set(key, openSocket(port, world.site, who));
      (await sockets.get(key)!).send(
        JSON.stringify({
          jsonrpc: "2.0",
          id: "quiet",
          method,
          params: { thread: world.threads.old },
        }),
      );
      await new Promise((done) => setTimeout(done, APART));
    }
  }
}
const actions: Record<string, (one: One) => Promise<void>> = {
  "open a thread of 60 messages": ({ page, world }) => long(page, world),
  "a new message comes": async ({ page, world, port, round }) => {
    const text = `Chegou ${round}.`;
    await person(port, "bruno").say(world.site, text, {
      thread: world.threads.old,
    });
    await shows(page, text);
  },
  "scroll up and down": ({ page }) => scroll(page),
  "8 quiet room events": async ({ page, world, port, round }) => {
    // In the first rounds, which are not measured: the events do reach the page, one by one.
    if (round < WARM) await countTyping(page);
    await quiet(port, world);
    if (round >= WARM) return;
    await page.waitForTimeout(400);
    const seen = await page.evaluate(() => Number(window.name));
    if (seen < EVENTS - 1)
      throw new Error(`Only ${seen} of ${EVENTS} events were drawn`);
  },
  // What the page spends with nothing to do for as long as the quiet events take.
  "nothing, as long": ({ page }) => page.waitForTimeout(QUIET_MS),
  "go back to the room": ({ page, world }) => back(page, world),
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
          if (round === WARM && action === "open a thread of 60 messages")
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
    for (const one of sides) {
      for (const who of TYPISTS) {
        const key = `${one?.port} ${who}`;
        (await sockets.get(key))?.close();
        sockets.delete(key);
      }
      await one?.stop();
    }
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
