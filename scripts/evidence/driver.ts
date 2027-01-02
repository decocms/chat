// One scenario on one build: a browser of its own, a Worker of its own over a fresh copy of the seeded state, the same
// clock, language and random numbers. After each step it records what a person sees, hears and can do.
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  chromium,
  type Browser,
  type BrowserContext,
  type CDPSession,
  type Locator,
  type Page,
  type Request,
  type Route,
} from "@playwright/test";
import { person, type Who, PEOPLE } from "./people";
import type { World } from "./seed";
import { comparePixels } from "./image";
import { ORIGIN, sessionCookie, type EvidenceServer } from "./server";
import type { ScriptCoverage } from "./coverage";

export type Profile = {
  name: string;
  phone: boolean;
  dark: boolean;
  /** Light runs in Portuguese and dark in English, so both languages have evidence. */
  language: "pt" | "en";
};
export const PROFILES: readonly Profile[] = [
  { name: "desktop-light", phone: false, dark: false, language: "pt" },
  { name: "desktop-dark", phone: false, dark: true, language: "en" },
  { name: "phone-light", phone: true, dark: false, language: "pt" },
  { name: "phone-dark", phone: true, dark: true, language: "en" },
];

/** What one step left on the screen. */
export type StepRecord = {
  name: string;
  picture: Uint8Array | null;
  /** The accessible tree: a line for each role, name and state. */
  tree: string[];
  focus: string;
  /** What the scenario measured: a line for each position (`measure` of the step). */
  places: string[];
  /** Changes sent to the server: method, path, body. */
  writes: string[];
  /** Errors, warnings and failed requests. */
  console: string[];
  /** Sum of the layout-shift values during the step. */
  shift: number;
  /** The page did not come to rest in time. */
  restless: boolean;
  /** The step could not be done: why. */
  error?: string;
};
export type Recording = {
  steps: StepRecord[];
  /** Each different read of the server during the scenario. */
  reads: string[];
  coverage: ScriptCoverage[];
};

export type Scenario = {
  name: string;
  /** The folders of web/features (or lib/…) that this scenario proves, for the coverage map. */
  covers: string[];
  who?: Who;
  /** With a real session (true) or with nobody signed in (false). Without it, the local Worker's own sign-in
   *  (`dev_as`) is on: it has no end, and `t.as` needs it. */
  signedIn?: boolean;
  /** Only on this kind of device: the other one does not have the screen. */
  only?: "desktop" | "phone";
  /** Only in these profiles. Without it: in all. */
  profiles?: string[];
  /** Runs on the build's gallery files, with no Worker. */
  gallery?: boolean;
  /** In each run, also in one of only what the change touches. */
  common?: boolean;
  /** Worker variables, such as a flag. */
  variables?: Record<string, string>;
  /** With the app's animations. Only the state after them is recorded; without this, they do not run at all. */
  motion?: boolean;
  run(t: Driver): Promise<void>;
};

export type Driver = {
  page: Page;
  phone: boolean;
  dark: boolean;
  world: World;
  /** What another person does at the same time. */
  as: (who: Who) => ReturnType<typeof person>;
  /** The server's own answer to a request that the scenario holds. `route.fetch` does not know where the server is. */
  forward(route: Route): Promise<Response>;
  /** Opens an address of the app. It is a step. */
  open(path: string, name?: string): Promise<void>;
  /** Does something, waits until the page rests, and records it. */
  step(
    name: string,
    action: () => Promise<unknown>,
    options?: {
      mask?: Locator[];
      /** Records the pill with the day, which leaves 5 seconds after a scroll. The other steps wait for that. */
      dayPill?: boolean;
      /** The page reads its account again behind, as after a saved name: waits until that is over too. */
      behind?: boolean;
      /** Measures the page after it rests. Each line must be the same in the two builds. */
      measure?: () => Promise<string[]>;
    },
  ): Promise<void>;
  /** Keeps these requests without an answer, and the steps do not wait for them. What comes back lets them go on. */
  hold(address: string): Promise<() => Promise<void>>;
  /** Saves which code ran. Each step does it at its start; call it while a request holds a page that is about to leave. */
  keep(): Promise<void>;
  /** A tap on a phone, a click on a computer. */
  press(target: Locator): Promise<void>;
};

/** No change, request or frame for this long: the page rests. A new page and another person's action take longer,
 *  because the page and the server do more after the first answer (a read mark, a list that loads behind). */
const REST_MS = 400;
const LONG_REST_MS = 1500;
/** The server keeps the "seen" marks for 2 s and then sends them together (Book.pushReceiptsSoon). */
const OTHERS_REST_MS = 2500;
const REST_LIMIT_MS = 9000;
const ACTION_MS = 12_000;
/** Heartbeats and measurements (settings-usage: a section was on the screen for a second): their number depends on the
 *  time, not on what the person does. */
const NOT_COMPARED =
  /^\/api\/metrics\/|^\/api\/me\/settings-usage|^\/assets\/|^\/sw\.js/;
/** Room commands that only read. */
const COMMAND_READS = new Set(["doc.get", "schedule.list"]);
/** `POST /api/rpc` methods that only read. */
const RPC_READS = new Set([
  "messages.get",
  "messages.getMany",
  "messages.list",
  "events.since",
  "room.get",
  "room.agents",
  "room.here",
  "scheduled.unsent",
  "call.get",
]);

/** Ids of the seeded world keep a name, so a wrong room shows; any other id is new and different in each run. */
export function normalizer(world: World) {
  const names: [string, string][] = [];
  for (const [key, value] of Object.entries(world))
    if (typeof value === "string") names.push([value, `{${key}}`]);
    else
      for (const [name, id] of Object.entries(value))
        if (typeof id === "string") names.push([id, `{${key}.${name}}`]);
  return (text: string) => {
    let out = text;
    for (const [id, name] of names) out = out.replaceAll(id, name);
    return (
      out
        // The length of a recording.
        .replace(/valuemax=\d+\.\d+/g, "valuemax={fraction}")
        .replace(
          /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/g,
          "{id}",
        )
        .replace(/\b(?:dm|si|g_)?(?=[0-9a-f]*\d)[0-9a-f]{8,40}\b/g, "{id}")
        // An app's document claims its frame with a new number each time (web/app-document/host.ts).
        .replace(/\bnonce=[0-9a-f]{64}\b/g, "nonce={nonce}")
        .replace(/\b1[89]\d{11}\b/g, "{time}")
        .replace(/\/assets\/[\w.-]+/g, "/assets/{file}")
        .replace(/:\d+:\d+(?=\D|$)/g, "")
    );
  };
}

type AXValue = { type: string; value?: unknown };
type AXNode = {
  nodeId: string;
  ignored: boolean;
  role?: AXValue;
  name?: AXValue;
  description?: AXValue;
  value?: AXValue;
  properties?: { name: string; value: AXValue }[];
  childIds?: string[];
  parentId?: string;
};
const STATES = new Set([
  "autocomplete",
  "busy",
  "checked",
  "disabled",
  "expanded",
  "focusable",
  "hasPopup",
  "invalid",
  "level",
  "live",
  "modal",
  "multiselectable",
  "orientation",
  "pressed",
  "readonly",
  "required",
  "selected",
  "url",
  "valuemax",
  "valuemin",
  "valuetext",
]);
/** Wrappers with no meaning: a person with a screen reader does not meet them. */
const SILENT = new Set([
  "generic",
  "none",
  "InlineTextBox",
  "LineBreak",
  "LayoutTable",
  "LayoutTableRow",
  "LayoutTableCell",
]);

async function accessibleTree(
  cdp: CDPSession,
  clean: (text: string) => string,
): Promise<string[]> {
  const { nodes } = (await cdp.send("Accessibility.getFullAXTree")) as {
    nodes: AXNode[];
  };
  const byId = new Map(nodes.map((node) => [node.nodeId, node])),
    out: string[] = [];
  let text = "",
    textDepth = 0;
  const flush = (parentName: string) => {
    const said = text.replace(/\s+/g, " ").trim();
    text = "";
    if (said && said !== parentName)
      out.push(`${"  ".repeat(textDepth)}text ${JSON.stringify(clean(said))}`);
  };
  const visit = (node: AXNode, depth: number, parentName: string) => {
    const role = String(node.role?.value ?? "");
    const children = (node.childIds ?? []).flatMap((id) => byId.get(id) ?? []);
    if (role === "StaticText") {
      if (!text) textDepth = depth;
      text += ` ${String(node.name?.value ?? "")}`;
      return;
    }
    const states = (node.properties ?? [])
      .filter(
        ({ name, value }) =>
          STATES.has(name) &&
          value.value !== undefined &&
          value.value !== false &&
          value.value !== "false" &&
          value.value !== "off" &&
          value.value !== "",
      )
      .map(({ name, value }) => `${name}=${String(value.value)}`)
      .sort();
    const name = String(node.name?.value ?? "")
      .replace(/\s+/g, " ")
      .trim();
    if (
      node.ignored ||
      (SILENT.has(role) && !name && !states.some((s) => s !== "focusable=true"))
    ) {
      for (const child of children) visit(child, depth, parentName);
      return;
    }
    flush(parentName);
    const value = String(node.value?.value ?? ""),
      description = String(node.description?.value ?? "");
    out.push(
      clean(
        `${"  ".repeat(depth)}${role} ${JSON.stringify(name)}` +
          (value ? ` value=${JSON.stringify(value)}` : "") +
          (description ? ` description=${JSON.stringify(description)}` : "") +
          (states.length ? ` [${states.join(", ")}]` : ""),
      ).replaceAll(ORIGIN, ""),
    );
    for (const child of children) visit(child, depth + 1, name);
    flush(name);
  };
  const root = nodes.find((node) => !node.parentId);
  if (root) visit(root, 0, "");
  flush("");
  return out;
}

/** Runs in the page before any of its code. */
export function preparePage({
  offset,
  seed,
  scenario = "",
}: {
  /** From the real time to the run's. One number for all the pages of a scenario, as in the Worker: a page that
   *  counted from its own start would be behind what the server wrote before it. */
  offset: number;
  seed: number;
  /** Its name. A regression that is put in on purpose can be for one scenario only (regressions.ts). */
  scenario?: string;
}) {
  const RealDate = Date;
  class EvidenceDate extends RealDate {
    constructor(...args: [] | [number]) {
      if (args.length === 0) super(RealDate.now() + offset);
      else super(...args);
    }
    static override now() {
      return RealDate.now() + offset;
    }
  }
  window.Date = EvidenceDate as DateConstructor;
  let state = seed;
  Math.random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
  const evidence = { shift: 0, changed: performance.now(), scenario };
  Object.assign(window, { __evidence: evidence });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries())
      evidence.shift += (entry as unknown as { value: number }).value;
  }).observe({ type: "layout-shift", buffered: true });
  new MutationObserver(() => {
    evidence.changed = performance.now();
  }).observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  });
}

/** True when nothing moves, loads or changes. */
function pageRests({ quiet, dayPill }: { quiet: number; dayPill: boolean }) {
  const { changed } = (window as unknown as { __evidence: { changed: number } })
    .__evidence;
  return (
    document.readyState === "complete" &&
    performance.now() - changed > quiet &&
    document.fonts.status === "loaded" &&
    (dayPill || !document.querySelector("[data-day-pill-label][data-shown]")) &&
    [...document.images].every(
      (image) => image.complete || image.loading === "lazy",
    ) &&
    !document.getAnimations().some((animation) => {
      const end = animation.effect?.getComputedTiming().endTime;
      return (
        animation.playState === "running" &&
        typeof end === "number" &&
        end < 1e6
      );
    })
  );
}

/** Which element has the focus, by what a person knows of it. */
function describeFocus() {
  const node = document.activeElement;
  if (!node || node === document.body) return "none";
  const name =
    node.getAttribute("aria-label") ??
    (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement
      ? node.placeholder
      : (node.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 80));
  const hooks = [...node.attributes]
    .filter(
      ({ name: key }) =>
        key.startsWith("data-") && !/^data-(state|bits|melt|value)/.test(key),
    )
    .map(({ name: key, value }) => (value ? `${key}=${value}` : key))
    .sort();
  const range =
    node instanceof HTMLTextAreaElement ||
    (node instanceof HTMLInputElement && node.type === "text")
      ? ` caret=${node.selectionStart}-${node.selectionEnd}`
      : "";
  return `${node.tagName.toLowerCase()} ${JSON.stringify(name)} ${hooks.join(" ")}${range}${node.matches(":focus-visible") ? " visible" : ""}`;
}

function describeRequest(request: Request, clean: (text: string) => string) {
  const url = new URL(request.url());
  if (url.origin !== ORIGIN)
    return [{ write: false, text: `outside ${url.host}${url.pathname}` }];
  if (NOT_COMPARED.test(url.pathname)) return [];
  const path = clean(url.pathname + url.search),
    body = request.postData() ?? "";
  if (request.method() === "GET")
    return [{ write: false, text: `GET ${path}` }];
  if (url.pathname === "/api/rpc") {
    try {
      // Which calls share a request depends on the time, so each call counts alone.
      return (
        [JSON.parse(body)].flat() as {
          method: string;
          params?: { command?: { t?: string } };
        }[]
      ).map(({ method, params }) => {
        const command = params?.command?.t ?? "";
        return RPC_READS.has(method)
          ? { write: false, text: `rpc ${method}` }
          : command.startsWith("typing.") || COMMAND_READS.has(command)
            ? { write: false, text: `rpc ${command}` }
            : {
                write: true,
                text: `rpc ${method} ${clean(JSON.stringify(params))}`,
              };
      });
    } catch {
      // A body that is not JSON is compared as it is.
    }
  }
  const type = request.headers()["content-type"] ?? "";
  return [
    {
      write: true,
      text: `${request.method()} ${path} ${
        /json|text|urlencoded/.test(type)
          ? clean(body)
              // JSON-RPC ids count the calls of the tab, reads too.
              .replace(/"id":(?:\d+|"r-\d+")/, '"id":0')
          : `(${body.length ? type : "empty"})`
      }`,
    },
  ];
}

/** A browser for one build. Both builds have the same address in it. */
export function launchBrowser(port?: number) {
  // The runner has no display, and no part of the browser's own update or metrics service is wanted.
  return chromium.launch({
    args: [
      ...(port
        ? [`--host-resolver-rules=MAP 127.0.0.1:8797 127.0.0.1:${port}`]
        : []),
      "--disable-gpu",
      // Each frame is drawn whole and by one thread, so a rounded corner has the same pixels in each run.
      "--disable-partial-raster",
      "--num-raster-threads=1",
      "--disable-lcd-text",
      "--font-render-hinting=none",
      "--force-color-profile=srgb",
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  });
}

export async function openContext(
  browser: Browser,
  profile: Profile,
  who: Who,
  motion = false,
): Promise<BrowserContext> {
  const context = await browser.newContext({
    viewport: profile.phone
      ? { width: 390, height: 844 }
      : { width: 1280, height: 800 },
    isMobile: profile.phone,
    hasTouch: profile.phone,
    ...(profile.phone
      ? {
          userAgent:
            "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36",
        }
      : {}),
    locale: profile.language === "pt" ? "pt-BR" : "en-US",
    timezoneId: "America/Sao_Paulo",
    colorScheme: profile.dark ? "dark" : "light",
    reducedMotion: motion ? "no-preference" : "reduce",
    serviceWorkers: "block",
    permissions: ["clipboard-read", "clipboard-write", "microphone", "camera"],
  });
  context.setDefaultTimeout(ACTION_MS);
  await context.addCookies([
    { name: "vb_lang", value: profile.language, url: ORIGIN },
    {
      name: "dev_as",
      value: encodeURIComponent(PEOPLE[who]),
      url: ORIGIN,
    },
  ]);
  // Nothing leaves the machine; the look for a local agent runner is one of these requests.
  await context.route(
    (url) => url.origin !== ORIGIN,
    (route) => route.abort("blockedbyclient"),
  );
  return context;
}

export async function record(options: {
  scenario: Scenario;
  profile: Profile;
  /** Null for a gallery scenario. */
  server: EvidenceServer | null;
  build: string;
  world: World;
  at: number;
  withCoverage: boolean;
}): Promise<Recording> {
  const { scenario, profile, server, world, at } = options,
    clean = normalizer(world),
    steps: StepRecord[] = [],
    reads = new Set<string>();
  const browser = await launchBrowser(server?.port);
  let context: BrowserContext | undefined;
  const scripts: ScriptCoverage[] = [];
  try {
    context = await openContext(
      browser,
      profile,
      scenario.who ?? "ana",
      scenario.motion,
    );
    if (scenario.signedIn !== undefined)
      await context.clearCookies({ name: "dev_as" });
    if (scenario.signedIn)
      await context.addCookies([
        sessionCookie(PEOPLE[scenario.who ?? "ana"], at - 60_000),
      ]);
    const offset = at - Date.now();
    if (server) await server.clock(at);
    else
      await context.route(`${ORIGIN}/**`, async (route) => {
        const file = Bun.file(
          join(
            options.build,
            "gallery",
            decodeURIComponent(new URL(route.request().url()).pathname),
          ),
        );
        if (await file.exists())
          await route.fulfill({
            contentType: file.type,
            body: Buffer.from(await file.arrayBuffer()),
          });
        else await route.fulfill({ status: 404, body: "" });
      });
    await context.addInitScript(preparePage, {
      offset,
      seed: 7,
      scenario: scenario.name,
    });
    const page = await context.newPage();
    const waiting = new Set<Request>();
    const asked: [at: number, path: string][] = [];
    let lastRequest = 0,
      lastCode = 0,
      writes: string[] = [],
      messages: string[] = [];
    const isCode = (request: Request) =>
      new URL(request.url()).pathname.startsWith("/assets/");
    const seen = (request: Request) => {
      if (isCode(request)) lastCode = performance.now();
      else lastRequest = performance.now();
    };
    page.on("request", (request) => {
      if (
        request.url().startsWith("data:") ||
        request.url().startsWith("blob:")
      )
        return;
      waiting.add(request);
      seen(request);
      asked.push([performance.now(), clean(new URL(request.url()).pathname)]);
      for (const { write, text } of describeRequest(request, clean))
        if (write) writes.push(text);
        else reads.add(text);
    });
    const finished = (request: Request) => {
      // A data: or blob: address is not in the set.
      if (!waiting.delete(request)) return;
      seen(request);
    };
    page.on("requestfinished", finished);
    page.on("requestfailed", finished);
    page.on("response", (response) => {
      const url = new URL(response.url());
      if (response.status() >= 400 && url.origin === ORIGIN)
        messages.push(
          `HTTP ${response.status()} ${response.request().method()} ${clean(url.pathname)}`,
        );
    });
    page.on("console", (message) => {
      if (
        (message.type() === "error" || message.type() === "warning") &&
        // The responses above say this, with the method.
        !message.text().startsWith("Failed to load resource") &&
        // The software GPU of the runner speaks of its own speed.
        !message.text().includes("GL Driver Message")
      )
        messages.push(
          `${message.type()}: ${clean(message.text()).slice(0, 400)}`,
        );
    });
    page.on("pageerror", (error) =>
      messages.push(`uncaught: ${clean(`${error.name}: ${error.message}`)}`),
    );
    const cdp = await context.newCDPSession(page);
    if (options.withCoverage) {
      await cdp.send("Profiler.enable");
      await cdp.send("Profiler.startPreciseCoverage", {
        callCount: true,
        detailed: true,
      });
    }
    // V8 forgets the scripts of a page that is gone. So what ran is read before each step, before the scenario
    // opens a page and at the end. When the app opens a page on its own, what ran in that step before it is not known: Chromium
    // answers no question about the old page then. `t.keep` is for that.
    const collect = async () => {
      if (!options.withCoverage) return;
      const answer = await Promise.race([
        cdp.send("Profiler.takePreciseCoverage"),
        Bun.sleep(5000),
      ]);
      if (!answer) {
        console.warn(`${scenario.name}: what ran was not read in time`);
        return;
      }
      const { result } = answer;
      for (const { url, functions } of result)
        if (url.startsWith(`${ORIGIN}/assets/`))
          scripts.push({
            file: url.slice(ORIGIN.length + 1),
            ranges: functions.flatMap((fn) => fn.ranges),
          });
    };

    // A scenario can open or reload a page inside a step.
    for (const method of ["goto", "reload"] as const) {
      const go = page[method].bind(page) as (...args: unknown[]) => unknown;
      Object.assign(page, {
        [method]: async (...args: unknown[]) => {
          await collect();
          return go(...args);
        },
      });
    }

    let quiet = REST_MS;
    const rest = async (dayPill: boolean, behind: boolean) => {
      const until = performance.now() + REST_LIMIT_MS;
      while (performance.now() < until) {
        // The app gets its other code one file after the other, for many seconds after it opens, so a longer wait would
        // not end. A step with `behind` does not count it: nothing else may happen for OTHERS_REST_MS there. The other
        // steps do, because a page can still be empty while it waits for its code.
        const now = performance.now(),
          code = behind ? [...waiting].filter(isCode).length : 0;
        if (
          waiting.size === code &&
          now - (behind ? lastRequest : Math.max(lastRequest, lastCode)) >
            quiet &&
          (await page
            .evaluate(pageRests, { quiet, dayPill })
            .catch(() => false))
        )
          return false;
        await Bun.sleep(40);
      }
      const changed = await page
        .evaluate(
          () =>
            performance.now() -
            (window as unknown as { __evidence: { changed: number } })
              .__evidence.changed,
        )
        .catch(() => NaN);
      console.warn(
        `${scenario.name}, "${steps.at(-1)?.name}" did not rest. Last change ${Math.round(changed)} ms ago, ${waiting.size} open. Asked (ms ago): ${asked
          .filter(
            ([at, path]) =>
              at > until - REST_LIMIT_MS && !path.startsWith("/assets/"),
          )
          .map(([at, path]) => `${Math.round(performance.now() - at)} ${path}`)
          .join(", ")}`,
      );
      return true;
    };
    const step: Driver["step"] = async (name, action, extra) => {
      const entry: StepRecord = {
        name,
        picture: null,
        tree: [],
        focus: "",
        places: [],
        writes: [],
        console: [],
        shift: 0,
        restless: false,
      };
      steps.push(entry);
      writes = entry.writes;
      messages = entry.console;
      quiet = REST_MS;
      const address = page.url();
      await collect();
      const fails = (error: unknown) => {
        entry.error = clean(
          (error instanceof Error ? error.message : String(error))
            // Playwright's colors and its log of attempts, whose number depends on the time.
            .replace(/\u001b\[\d+m/g, "")
            .split("\nCall log:")[0]!,
        ).slice(0, 600);
      };
      try {
        await action();
        // Another place of the app loads its lists behind.
        if (server && page.url() !== address)
          quiet = Math.max(quiet, LONG_REST_MS);
        if (extra?.behind) quiet = Math.max(quiet, OTHERS_REST_MS);
      } catch (error) {
        fails(error);
      }
      // A read behind can start, and end, around the picture. So a step with `behind` is read two times, and both must
      // be the same. Not the others: a word such as "Copied" stays for a moment only.
      const look = async () => {
        entry.picture = await page.screenshot({
          animations: "disabled",
          caret: "hide",
          scale: "css",
          ...(extra?.mask ? { mask: extra.mask } : {}),
        });
        entry.tree = await accessibleTree(cdp, clean);
        return { tree: entry.tree.join("\n"), picture: entry.picture };
      };
      for (let take = 1; take <= 3; take++) {
        entry.restless = await rest(
          extra?.dayPill ?? false,
          extra?.behind ?? false,
        );
        const first = await look();
        if (!extra?.behind) break;
        const second = await look();
        if (
          first.tree === second.tree &&
          comparePixels(first.picture, second.picture) === null
        )
          break;
      }
      if (extra?.measure && !entry.error)
        try {
          entry.places = await extra.measure();
        } catch (error) {
          fails(error);
        }
      entry.focus = clean(await page.evaluate(describeFocus));
      entry.shift = await page.evaluate(() => {
        const evidence = (
          window as unknown as { __evidence: { shift: number } }
        ).__evidence;
        const { shift } = evidence;
        evidence.shift = 0;
        return Math.round(shift * 1000) / 1000;
      });
      entry.writes.sort();
      entry.console.sort();
      if (entry.error) throw new StepFailed(name);
    };
    const driver: Driver = {
      page,
      phone: profile.phone,
      dark: profile.dark,
      world,
      as: (who) => {
        if (!server) throw new Error("A gallery scenario has no people");
        quiet = OTHERS_REST_MS;
        return person(server.port, who);
      },
      forward: async (route) => {
        if (!server) throw new Error("A gallery scenario has no server");
        const request = route.request(),
          body = request.postDataBuffer();
        return fetch(
          request.url().replace(ORIGIN, `http://127.0.0.1:${server.port}`),
          {
            method: request.method(),
            headers: await request.allHeaders(),
            ...(body ? { body: new Uint8Array(body) } : {}),
          },
        );
      },
      step,
      keep: collect,
      hold: async (address) => {
        const held: Route[] = [];
        let open = false;
        // It stays on the page: without any route, Chromium answers what waits on its own.
        await page.route(address, (route) => {
          if (open) return route.fallback();
          held.push(route);
          finished(route.request());
        });
        return async () => {
          open = true;
          for (const route of held) {
            // Its page is gone.
            if (route.request().failure()) continue;
            waiting.add(route.request());
            await route.continue();
          }
        };
      },
      open: (path, name = `open ${clean(path)}`) =>
        step(name, async () => {
          if (server) quiet = LONG_REST_MS;
          await page.goto(ORIGIN + path);
        }),
      press: async (target) => {
        await (profile.phone ? target.tap() : target.click());
      },
    };
    try {
      await scenario.run(driver);
    } catch (error) {
      // The failed step says why. Anything else is a mistake of the scenario itself.
      if (!(error instanceof StepFailed)) {
        steps.push({
          name: "(the scenario's script)",
          picture: null,
          tree: [],
          focus: "",
          places: [],
          writes: [],
          console: [],
          shift: 0,
          restless: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    await collect();
  } finally {
    await context?.close().catch(() => {});
    await browser.close();
  }
  return { steps, reads: [...reads].sort(), coverage: scripts };
}

class StepFailed extends Error {}

/** Where a build has its files, checked early so a wrong folder does not look like a broken app. */
export function requireBuild(folder: string) {
  for (const file of [
    "build.json",
    "worker/worker.js",
    "dist/index.html",
    "stories.json",
  ])
    if (!existsSync(join(folder, file)))
      throw new Error(`${folder} is not a build of prepare.ts: no ${file}`);
}
