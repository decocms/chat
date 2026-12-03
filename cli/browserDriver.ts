// The agent browser itself (docs/agent-browser.md): one Chrome for Testing window, headed, on its own persistent
// profile (~/.deco-chat/browser-profile), launched by the hub with Playwright on the first preview_open. The person
// sees it and can use it; the agents of this computer drive it through the hub's preview_* tools (cli/browserTools.ts).
// Like T3 Code's remote mode: Playwright over CDP, ariaSnapshot({ mode: "ai" }) with refs, `aria-ref=<ref>` locators.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { BrowserContext, Locator, Page } from "playwright-core";
import { chromeInstalled, ensureChrome, loadPlaywright, type Progress } from "./browserInstall";
import type { ActInput, WaitInput } from "./browserTools";

/** Text of a snapshot beyond this is cut (T3 Code cuts near 20 KB). */
export const SNAPSHOT_MAX = 20_000;
/** A preview_evaluate value beyond this is cut. */
export const EVALUATE_MAX = 64 << 10;
/** How long preview_open waits for the first download before it answers "still downloading". */
const INSTALL_WAIT_MS = 90_000;
const ACT_TIMEOUT_MS = 10_000;

export type TabInfo = { tabId: string; url: string; title: string; current: boolean; room?: string };
export type BrowserState = {
  installed: boolean;
  installing: Progress | null;
  open: boolean;
  tabs: TabInfo[];
};

/** Schemes a tab may go to. Any site is allowed (owner, Dec 2026); javascript:, data:, chrome: and the like are not. */
const SCHEMES = new Set(["http:", "https:", "file:"]);
/** A URL an agent wrote, made whole: a bare host gets https://, a local one http://. An Error when it is not allowed. */
export function normalizeUrl(raw: string): string | Error {
  const s = raw.trim();
  if (!s) return new Error("url is empty");
  if (s === "about:blank") return s;
  const local = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?(?=[/?#]|$)/i.test(s);
  // "localhost:3000", "localhost:3000?x=1" and "example.com:8080/x" are a host and a port, not a scheme.
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[^:/\s]+:\d+(?=[/?#]|$)/.test(s);
  const withScheme = hasScheme ? s : `${local ? "http" : "https"}://${s}`;
  let u: URL;
  try {
    u = new URL(withScheme);
  } catch {
    return new Error(`not a URL: ${s}`);
  }
  if (!SCHEMES.has(u.protocol)) return new Error(`only http, https and file URLs (got ${u.protocol})`);
  return u.href;
}

/** A snapshot with the values of password fields masked: only a textbox line's value (`- textbox "Senha" [ref=e7]: x`)
 *  that is one of the secrets, never the same text elsewhere in the page or in a ref. */
export function maskPasswords(tree: string, secrets: string[]): string {
  if (!secrets.length) return tree;
  const set = new Set(secrets);
  return tree
    .split("\n")
    .map((line) => {
      const m = /^(\s*- textbox(?: "(?:[^"\\]|\\.)*")?(?: \[[^\]]*\])*): (.+)$/.exec(line);
      if (!m) return line;
      let value = m[2];
      if (value.startsWith('"'))
        try {
          value = JSON.parse(value) as string;
        } catch {}
      return set.has(value) ? `${m[1]}: ••••••` : line;
    })
    .join("\n");
}

/** `aria-ref=e12`, `e12` or `f1e3` → the bare ref. */
export const bareRef = (ref: string) => ref.trim().replace(/^aria-ref\s*=\s*/, "");

class ToolError extends Error {}
export const isToolError = (e: unknown): e is Error => e instanceof ToolError;

/** headless and profile are for scripts/agent-browser-smoke.ts: the hub always opens a window on ~/.deco-chat's profile. */
export function browserDriver(deps: { home: string; log?: (msg: string) => void; headless?: boolean; profile?: string }) {
  const log = deps.log ?? (() => {});
  const profile = deps.profile ?? join(deps.home, "browser-profile");
  const shots = join(deps.home, "shots");
  let context: BrowserContext | null = null;
  let launching: Promise<BrowserContext> | null = null;
  let install: Promise<string> | null = null;
  let installing: Progress | null = null;
  let installed = false;
  let seq = 0;
  const ids = new WeakMap<Page, string>();
  const pages = new Map<string, Page>();
  const rooms = new Map<string, string>();
  /** Each caller's (agent session's) current tab. */
  const current = new Map<string, string>();
  /** The refs of each page's last snapshot; a navigation of its main frame clears them. */
  const refs = new WeakMap<Page, Set<string>>();
  /** The tab of the newest call of any agent: the one the live view shows (cli/browserLive.ts). */
  let touched: string | null = null;

  const track = (page: Page): string => {
    let id = ids.get(page);
    if (id) return id;
    id = `t${++seq}`;
    ids.set(page, id);
    pages.set(id, page);
    const tid = id;
    page.on("close", () => {
      pages.delete(tid);
      rooms.delete(tid);
      for (const [caller, t] of current) if (t === tid) current.delete(caller);
    });
    page.on("framenavigated", (frame) => {
      if (frame === page.mainFrame()) refs.delete(page);
    });
    return id;
  };

  const chrome = () => {
    install ??= ensureChrome(deps.home, (p) => {
      installing = p.step === "done" ? null : p;
      if (p.step !== "browser") log(`browser install: ${p.step}`);
    }).then(
      (exe) => ((installed = true), (installing = null), exe),
      (e: unknown) => {
        install = null;
        installing = null;
        throw e;
      },
    );
    return install;
  };

  async function launch(): Promise<BrowserContext> {
    if (context) return context;
    launching ??= (async () => {
      const exe = await chrome();
      const pw = await loadPlaywright(deps.home);
      mkdirSync(profile, { recursive: true, mode: 0o700 });
      let ctx: BrowserContext;
      try {
        // Headed, the window's own size (viewport null), so the person can use it as a normal browser.
        ctx = await pw.chromium.launchPersistentContext(profile, { headless: !!deps.headless, executablePath: exe, viewport: null, args: ["--no-default-browser-check"] });
      } catch (e) {
        const msg = (e as Error).message ?? String(e);
        if (/ProcessSingleton|profile.*in use|SingletonLock/i.test(msg)) throw new ToolError(`the agent browser's profile is in use by another Chrome (${profile}): close that window and try again`);
        throw e;
      }
      ctx.on("page", (p) => void track(p));
      ctx.on("close", () => {
        if (context === ctx) context = null;
        pages.clear();
        current.clear();
        rooms.clear();
        log("browser closed");
      });
      for (const p of ctx.pages()) track(p);
      context = ctx;
      log("browser launched");
      return ctx;
    })().finally(() => {
      launching = null;
    });
    return launching;
  }

  /** The tab a call is about: the one it names, else the caller's current tab, else the newest open tab. */
  function tab(caller: string, tabId?: string): { id: string; page: Page } {
    if (!context) throw new ToolError("the browser is not open: call preview_open first");
    if (tabId) {
      const page = pages.get(tabId);
      if (!page) throw new ToolError(`no tab ${tabId}: see preview_status`);
      current.set(caller, tabId);
      touched = tabId;
      return { id: tabId, page };
    }
    const mine = current.get(caller);
    if (mine && pages.has(mine)) return ((touched = mine), { id: mine, page: pages.get(mine)! });
    const last = [...pages.keys()].pop();
    if (!last) throw new ToolError("no tab is open: call preview_open");
    current.set(caller, last);
    touched = last;
    return { id: last, page: pages.get(last)! };
  }

  const info = async (caller: string, id: string, page: Page): Promise<TabInfo> => ({
    tabId: id,
    url: page.url(),
    title: await page.title().catch(() => ""),
    current: current.get(caller) === id,
    ...(rooms.get(id) ? { room: rooms.get(id) } : {}),
  });

  async function goto(page: Page, url: string) {
    const to = normalizeUrl(url);
    if (to instanceof Error) throw new ToolError(to.message);
    try {
      await page.goto(to, { waitUntil: "domcontentloaded", timeout: 30_000 });
    } catch (e) {
      // The page stays where it got: the agent sees the error and the tab as it is.
      throw new ToolError(`navigation failed: ${String((e as Error).message ?? e).split("\n")[0]}`);
    }
  }

  function locator(page: Page, ref: string | undefined, selector?: string): Locator | null {
    if (ref !== undefined) {
      const r = bareRef(ref);
      if (!refs.get(page)?.has(r)) throw new ToolError(`ref ${r} is stale or unknown (refs die on navigation and on a new snapshot): take a new preview_snapshot`);
      return page.locator(`aria-ref=${r}`);
    }
    return selector ? page.locator(selector) : null;
  }

  /** The values of password fields, to mask in a snapshot (ariaSnapshot shows a textbox's value). */
  async function secrets(page: Page): Promise<string[]> {
    const all: string[] = [];
    for (const f of page.frames()) {
      const v = await f.evaluate(() => Array.from(document.querySelectorAll("input[type=password]"), (i) => (i as HTMLInputElement).value).filter(Boolean)).catch(() => [] as string[]);
      all.push(...v);
    }
    return all;
  }

  const shotFile = (id: string) => {
    mkdirSync(shots, { recursive: true, mode: 0o700 });
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..*/, "").replace("T", "-");
    return join(shots, `${stamp}-${id}-${Math.random().toString(16).slice(2, 6)}.png`);
  };

  return {
    isOpen: () => !!context,
    /** Tabs open now (0 when the person closed every window). */
    tabCount: () => pages.size,
    /** The tab the live view shows: the one of the newest call, else the newest open tab; null when none is open. */
    liveTab: (): { id: string; page: Page; room?: string } | null => {
      if (!context) return null;
      const id = touched && pages.has(touched) ? touched : [...pages.keys()].pop();
      return id ? { id, page: pages.get(id)!, ...(rooms.get(id) ? { room: rooms.get(id) } : {}) } : null;
    },
    /** opts.tabs false: no tab is read (a room without the permission gets no URL or title). */
    state: async (caller: string, opts: { tabs: boolean } = { tabs: true }): Promise<BrowserState> => {
      // On disk, not only this process's flag: a hub that restarted finds the browser that an earlier one installed.
      if (!installed && !install && chromeInstalled(deps.home)) installed = true;
      return {
        installed: installed || !!context,
        installing,
        open: !!context,
        tabs: context && opts.tabs ? await Promise.all([...pages].map(([id, p]) => info(caller, id, p))) : [],
      };
    },
    /** Launch if needed and open a tab (the browser's first empty tab, else a new one). `pending` when the first
     *  download takes longer than INSTALL_WAIT_MS: it goes on, and a later call finds it done. */
    async open(caller: string, room: string, url?: string): Promise<{ pending: Progress } | TabInfo> {
      if (!context && !installed) {
        const ready = chrome().then(() => true);
        const waited = await Promise.race([ready, new Promise<false>((r) => setTimeout(() => r(false), INSTALL_WAIT_MS).unref())]);
        if (!waited) return { pending: installing ?? { step: "browser" } };
      }
      const ctx = await launch();
      const blank = ctx.pages().find((p) => p.url() === "about:blank" && ![...current.values()].includes(ids.get(p) ?? ""));
      const page = blank ?? (await ctx.newPage());
      const id = track(page);
      rooms.set(id, room);
      current.set(caller, id);
      touched = id;
      if (url) await goto(page, url);
      await page.bringToFront().catch(() => {});
      return info(caller, id, page);
    },
    async navigate(caller: string, url: string, tabId?: string) {
      const { id, page } = tab(caller, tabId);
      await goto(page, url);
      return info(caller, id, page);
    },
    async snapshot(caller: string, opts: { tabId?: string; image?: boolean; save?: boolean }) {
      const { id, page } = tab(caller, opts.tabId);
      let tree = await page.ariaSnapshot({ mode: "ai", timeout: 15_000 });
      refs.set(page, new Set([...tree.matchAll(/\[ref=([a-z0-9]+)\]/g)].map((m) => m[1])));
      tree = maskPasswords(tree, await secrets(page));
      const truncated = tree.length > SNAPSHOT_MAX;
      const want = opts.image || opts.save;
      const png = want ? await page.screenshot({ type: "png", timeout: 15_000 }) : null;
      let screenshotPath: string | undefined;
      if (png && opts.save) {
        screenshotPath = shotFile(id);
        writeFileSync(screenshotPath, png, { mode: 0o600 });
      }
      return {
        tab: await info(caller, id, page),
        tree: truncated ? `${tree.slice(0, SNAPSHOT_MAX)}\n… (cut at ${SNAPSHOT_MAX} characters: use preview_evaluate to read more)` : tree,
        truncated,
        ...(screenshotPath ? { screenshotPath } : {}),
        image: opts.image && png ? png.toString("base64") : undefined,
      };
    },
    async act(caller: string, a: ActInput) {
      const { id, page } = tab(caller, a.tabId);
      const timeout = a.timeoutMs ?? ACT_TIMEOUT_MS;
      const at = a.x !== undefined && a.y !== undefined ? { x: a.x, y: a.y } : null;
      const loc = locator(page, a.ref);
      const target = () => {
        if (!loc) throw new ToolError(`${a.action} needs a ref from preview_snapshot (or x and y)`);
        return loc;
      };
      try {
        switch (a.action) {
          case "click":
            if (at && !loc) await page.mouse.click(at.x, at.y, { button: a.button, clickCount: a.clickCount });
            else await target().click({ button: a.button, clickCount: a.clickCount, timeout });
            break;
          case "hover":
            if (at && !loc) await page.mouse.move(at.x, at.y);
            else await target().hover({ timeout });
            break;
          case "type":
            if (a.text === undefined) throw new ToolError("type needs text");
            if (loc) {
              if (a.clear) await loc.fill("", { timeout });
              await loc.pressSequentially(a.text, { timeout });
            } else await page.keyboard.insertText(a.text);
            break;
          case "press":
            if (!a.key) throw new ToolError("press needs key, such as Enter");
            if (loc) await loc.press([...(a.modifiers ?? []), a.key].join("+"), { timeout });
            else await page.keyboard.press([...(a.modifiers ?? []), a.key].join("+"));
            break;
          case "select":
            if (!a.values?.length) throw new ToolError("select needs values");
            return { tab: await info(caller, id, page), selected: await target().selectOption(a.values, { timeout }) };
          case "scroll":
            if (loc) await loc.evaluate((el, [dx, dy]) => el.scrollBy(dx, dy), [a.deltaX ?? 0, a.deltaY ?? 0] as const);
            else await page.mouse.wheel(a.deltaX ?? 0, a.deltaY ?? 0);
            break;
        }
      } catch (e) {
        if (e instanceof ToolError) throw e;
        throw new ToolError(`${a.action} failed: ${String((e as Error).message ?? e).split("\n")[0]}`);
      }
      return { tab: await info(caller, id, page) };
    },
    async evaluate(caller: string, expression: string, tabId?: string) {
      const { id, page } = tab(caller, tabId);
      let value: unknown;
      try {
        value = await page.evaluate(expression);
      } catch (e) {
        throw new ToolError(`evaluate failed: ${String((e as Error).message ?? e).split("\n")[0]}`);
      }
      const json = JSON.stringify(value ?? null) ?? "null";
      return json.length > EVALUATE_MAX
        ? { tab: await info(caller, id, page), value: json.slice(0, EVALUATE_MAX), truncated: true }
        : { tab: await info(caller, id, page), value: JSON.parse(json) as unknown };
    },
    async screenshot(caller: string, opts: { tabId?: string; fullPage?: boolean }) {
      const { id, page } = tab(caller, opts.tabId);
      const path = shotFile(id);
      await page.screenshot({ path, type: "png", fullPage: !!opts.fullPage, timeout: 30_000 });
      return { tab: await info(caller, id, page), path };
    },
    async waitFor(caller: string, w: WaitInput) {
      const { id, page } = tab(caller, w.tabId);
      const timeout = w.timeoutMs ?? 15_000;
      const loc = locator(page, w.ref, w.selector);
      const end = Date.now() + timeout;
      for (;;) {
        const checks = await Promise.all([
          loc ? loc.count().then((n) => n > 0, () => false) : true,
          w.text === undefined ? true : page.evaluate((t) => (document.body?.innerText ?? "").includes(t), w.text).catch(() => false),
          w.urlIncludes === undefined ? true : page.url().includes(w.urlIncludes),
        ]);
        if (checks.every(Boolean)) return { tab: await info(caller, id, page) };
        if (Date.now() > end) throw new ToolError(`waited ${timeout} ms and not every condition held`);
        await new Promise((r) => setTimeout(r, 250));
      }
    },
    async close(caller: string, opts: { tabId?: string; all?: boolean }) {
      if (opts.all) {
        await context?.close().catch(() => {});
        context = null;
        return { closed: "browser" };
      }
      const { id, page } = tab(caller, opts.tabId);
      await page.close();
      return { closed: id };
    },
    async shutdown() {
      await context?.close().catch(() => {});
      context = null;
    },
  };
}
export type BrowserDriver = ReturnType<typeof browserDriver>;
