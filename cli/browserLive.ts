// The live view of the agent browser (docs/agent-browser.md, "Live view"): the deco.chat Mac app shows, in a pane beside
// the chat, the tab that an agent of this computer drives. Two routes of the hub, with the hub's own rules (the token of
// hub.json, no Origin, loopback Host: cli/hubAuth.ts). Nothing of it goes to deco.chat.
// - GET /browser/live/state: JSON. Is the browser open, is an agent driving it now, which tab (url, title), for which
//   room and agent, which tool, how long ago.
// - GET /browser/live: multipart/x-mixed-replace (MJPEG) of that tab. CDP Page.startScreencast on the tab, JPEG, at most
//   LIVE_FPS frames a second (the ack of a frame waits, so Chrome sends no more than that). Chrome sends a frame only
//   when the page changes. The screencast runs only while a viewer is connected, and follows the agent to another tab.
import type { CDPSession, Page } from "playwright-core";
import type { IncomingMessage, ServerResponse } from "node:http";

/** Frames a second, at most. A page that does not change sends none. */
export const LIVE_FPS = 8;
/** The JPEG quality and the largest frame (CSS px of the tab, scaled down by Chrome). */
export const LIVE_QUALITY = 60;
export const LIVE_MAX_W = 1280;
export const LIVE_MAX_H = 1600;
/** An agent called a preview_* tool less than this ago: "agent controlando". */
export const ACTIVE_MS = 30_000;
/** At most this many live streams at a time (one app window needs one). */
export const MAX_VIEWERS = 4;
/** How often a running screencast checks that the agent is still on the same tab. */
const FOLLOW_MS = 500;

/** The newest preview_* call: who made it, for which room, and how many run now. */
export type Activity = { tool: string; room?: string; agent?: string; at: number };
export function browserActivity(now: () => number = Date.now) {
  let last: Activity | null = null;
  let busy = 0;
  return {
    /** A call starts (after its permission): returns its end. */
    begin(tool: string, room?: string, agent?: string): () => void {
      busy++;
      const mine: Activity = { tool, at: now(), ...(room ? { room } : {}), ...(agent ? { agent } : {}) };
      last = mine;
      let ended = false;
      return () => {
        if (ended) return;
        ended = true;
        busy--;
        // Only this call's own record: an older call that ends after a newer one began leaves the newer one's time.
        mine.at = now();
      };
    },
    get: () => ({ last, busy }),
  };
}
export type BrowserActivity = ReturnType<typeof browserActivity>;

/** The agent id of x-deco-chat-agent (`a_<32 hex>:<nonce>`), without its nonce: the nonce binds the agent and stays here. */
export function agentOf(header: unknown): string | undefined {
  return typeof header === "string" ? /^(a_[a-f0-9]{32}):[a-f0-9]{32}$/.exec(header)?.[1] : undefined;
}

export type LiveTab = { id: string; page: Pick<Page, "url" | "title" | "context">; room?: string };
export type LiveState = {
  ok: true;
  open: boolean;
  /** An agent is driving it: the browser is open, and a call runs now or ended less than ACTIVE_MS ago. */
  active: boolean;
  busy: boolean;
  tab: { tabId: string; url: string; title: string } | null;
  room: string | null;
  agent: string | null;
  tool: string | null;
  /** ms since the newest call ended (or started, while it runs); null before the first call. */
  idle_ms: number | null;
  viewers: number;
  fps: number;
};

type Viewer = (jpeg: Buffer) => void;
type Cdp = Pick<CDPSession, "send" | "on" | "detach">;

export function browserLive(deps: {
  driver: { isOpen: () => boolean; liveTab: () => LiveTab | null };
  activity: BrowserActivity;
  now?: () => number;
  fps?: number;
  /** Tests: a CDP session without Playwright. */
  cdp?: (page: LiveTab["page"]) => Promise<Cdp>;
}) {
  const now = deps.now ?? Date.now;
  const interval = 1000 / (deps.fps ?? LIVE_FPS);
  const viewers = new Set<Viewer>();
  /** The running screencast: its tab, its session; stopped = it is going away. */
  let cast: { tabId: string; page: LiveTab["page"]; cdp: Cdp; stopped: boolean } | null = null;
  /** The newest frame: a new viewer gets it at once (a still page sends no new one). */
  let latest: Buffer | null = null;
  let follow: ReturnType<typeof setInterval> | null = null;
  let queue: Promise<void> = Promise.resolve();
  const openCdp = deps.cdp ?? ((page: LiveTab["page"]) => page.context().newCDPSession(page as Page) as Promise<Cdp>);

  async function stop() {
    const c = cast;
    cast = null;
    if (!c) return;
    c.stopped = true;
    await c.cdp.send("Page.stopScreencast").catch(() => {});
    await c.cdp.detach().catch(() => {});
  }

  async function start(tab: LiveTab) {
    const cdp = await openCdp(tab.page);
    const c = { tabId: tab.id, page: tab.page, cdp, stopped: false };
    cast = c;
    cdp.on("Page.screencastFrame", (f: { data: string; sessionId: number }) => {
      if (c.stopped) return;
      const jpeg = Buffer.from(f.data, "base64");
      latest = jpeg;
      for (const v of viewers) v(jpeg);
      // The ack lets Chrome send the next frame: holding it for one interval caps the frame rate at the source.
      setTimeout(() => void (c.stopped ? null : cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {})), interval).unref?.();
    });
    await cdp.send("Page.startScreencast", { format: "jpeg", quality: LIVE_QUALITY, maxWidth: LIVE_MAX_W, maxHeight: LIVE_MAX_H, everyNthFrame: 1 });
  }

  /** The screencast as it should be: on the agent's tab while a viewer is connected, else none. One change at a time. */
  function sync(): Promise<void> {
    queue = queue.then(async () => {
      const tab = viewers.size ? deps.driver.liveTab() : null;
      if (cast && (!tab || tab.id !== cast.tabId || tab.page !== cast.page)) await stop();
      if (!tab) {
        if (!viewers.size) latest = null;
        return;
      }
      if (!cast) {
        latest = null;
        await start(tab).catch(() => stop());
      }
    });
    return queue;
  }

  function watch(v: Viewer): () => void {
    viewers.add(v);
    if (latest) v(latest);
    follow ??= setInterval(() => void sync(), FOLLOW_MS);
    follow.unref?.();
    void sync();
    return () => {
      if (!viewers.delete(v)) return;
      if (!viewers.size && follow) {
        clearInterval(follow);
        follow = null;
      }
      void sync();
    };
  }

  async function state(): Promise<LiveState> {
    const { last, busy } = deps.activity.get();
    const open = deps.driver.isOpen();
    const tab = open ? deps.driver.liveTab() : null;
    const idle = last ? Math.max(0, now() - last.at) : null;
    return {
      ok: true,
      open,
      active: open && (busy > 0 || (idle !== null && idle < ACTIVE_MS)),
      busy: busy > 0,
      tab: tab ? { tabId: tab.id, url: tab.page.url(), title: await tab.page.title().catch(() => "") } : null,
      room: last?.room ?? tab?.room ?? null,
      agent: last?.agent ?? null,
      tool: last?.tool ?? null,
      idle_ms: idle,
      viewers: viewers.size,
      fps: deps.fps ?? LIVE_FPS,
    };
  }

  /** The hub's two routes; false for any other path. The caller checked the token (hubRequestOk) first. */
  function route(path: string, req: IncomingMessage, res: ServerResponse): boolean {
    if (path === "/browser/live/state") {
      if (req.method !== "GET") return (res.writeHead(405).end(), true);
      void state().then(
        (s) => {
          res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
          res.end(JSON.stringify(s));
        },
        (e: unknown) => {
          res.writeHead(500, { "content-type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: String(e) }));
        },
      );
      return true;
    }
    if (path !== "/browser/live") return false;
    if (req.method !== "GET") return (res.writeHead(405).end(), true);
    if (viewers.size >= MAX_VIEWERS) {
      res.writeHead(429, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: `at most ${MAX_VIEWERS} live views at a time` }));
      return true;
    }
    res.writeHead(200, { "content-type": "multipart/x-mixed-replace; boundary=frame", "cache-control": "no-store", connection: "close" });
    res.flushHeaders(); // the viewer sees the stream open before the first frame (a still page may send none for a while)
    // A slow reader gets the newest frame when its socket drains, never a queue of old ones.
    let waiting: Buffer | null = null;
    const write = (jpeg: Buffer) => {
      if (res.writableNeedDrain) {
        waiting = jpeg;
        return;
      }
      res.write(`--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ${jpeg.length}\r\n\r\n`);
      res.write(jpeg);
      res.write("\r\n");
    };
    res.on("drain", () => {
      const w = waiting;
      waiting = null;
      if (w) write(w);
    });
    const unwatch = watch(write);
    // Node fires both when the viewer goes away; Bun (the compiled CLI) fires only the request's.
    req.on("close", unwatch);
    res.on("close", unwatch);
    return true;
  }

  return { state, route, watch, viewers: () => viewers.size, shutdown: () => ((viewers.clear(), follow && clearInterval(follow), (follow = null)), stop()) };
}
export type BrowserLive = ReturnType<typeof browserLive>;
