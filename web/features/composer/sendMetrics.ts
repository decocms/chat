import { client } from "../../lib/client/api";
import { clientClock, type ClientClock } from "../../lib/client/clock";
import { SEND_REPORT_MAX, type SendRecord } from "../../../shared/schemas";
import { CONFIRM_MS } from "../../../shared/sendMetrics";
import { trackUse } from "../analytics/client";
import { realtimeState } from "../home/realtimeState";
/**
 * Each message send, phase by phase, as this browser saw it: submit, the command's start and answer (ok, refused, or
 * lost with its reason and HTTP status), the room's copy (or `unconfirmed` at CONFIRM_MS), the retry clicks and the
 * end. A send can fail before it reaches the Worker or the Book, so the server cannot count these failures.
 *
 * - The records stay in localStorage until the server took them (a reload, a crash or a dead network keeps them).
 * - A record goes to the server when the send is over, when its command waits CONFIRM_MS without an answer, or when
 *   the page is hidden (navigator.sendBeacon). Each copy has a higher `v`; the reports keep the newest.
 * - It has its own small endpoint (POST /api/metrics/sends), so a broken send path does not take its own numbers
 *   with it. No message text. shared/sendMetrics.ts reads the records.
 */
type RealtimeState = SendRecord["ws"];

type Store = Pick<Storage, "getItem" | "setItem">;
type Entry = {
  r: SendRecord;
  /** When the first command left and when it answered (this browser's clock). */
  rpcAt?: number;
  answerAt?: number;
  /** A change the server does not have yet; `ready`: the record may go now. `done`: the send is over. */
  dirty: boolean;
  ready: boolean;
  done: boolean;
};
export type SendEnvironment = {
  now(): number;
  clock: ClientClock;
  storage: Store | null;
  context(): { ws: RealtimeState; online: boolean; hidden: boolean };
  /** POST the records; true = the server took them. */
  post(sends: SendRecord[]): Promise<boolean>;
  /** navigator.sendBeacon; true = the browser queued it. */
  beacon(sends: SendRecord[]): boolean;
};
export type SendRecorder = {
  /** A command for this send leaves (the first one, a retry, or the automatic retry after a reload). */
  request(sid: string, book: string, at: number): void;
  /** Its answer, as `attempt` classified it, with the reason of a failure. */
  answer(sid: string, outcome: "ok" | "refused" | "lost", error?: string): void;
  /** The room's copy arrived. */
  confirmed(sid: string): void;
  /** The composer gave up: "unconfirmed" (no copy in CONFIRM_MS) or the command's error. */
  failed(sid: string, error: string): void;
  /** A click on "Tentar de novo"; `next`: the new client_id after an idempotency conflict. */
  click(sid: string, next?: string): void;
  discard(sid: string): void;
  /** The page is hidden or goes away: send all records with the beacon. */
  hide(): void;
  flush(): Promise<void>;
};
export const noSendRecorder: SendRecorder = {
  request() {},
  answer() {},
  confirmed() {},
  failed() {},
  click() {},
  discard() {},
  hide() {},
  flush: async () => {},
};
const KEY = "vb:sends";
/** The most records kept on the device: the oldest go first. */
export const MAX_SEND_RECORDS = 200;
/** A finished send's record goes this long after the end (a few more may end meanwhile). */
const SOON_MS = 3000;
const AGAIN_MS = 30_000;
const KEEP_MS = 86_400_000;
const clampMs = (n: number) => Math.min(86_400_000, Math.max(0, Math.round(n)));

export function createSendRecorder(env: SendEnvironment): SendRecorder {
  const entries = new Map<string, Entry>();
  let timer: unknown,
    timerAt = Infinity,
    flushing = false;
  // Records of an earlier page: what was not over may go now (that page may never finish them).
  try {
    const raw: unknown = JSON.parse(env.storage?.getItem(KEY) || "[]");
    if (Array.isArray(raw))
      for (const item of raw) {
        const e = item as [string, Entry];
        if (typeof e?.[0] === "string" && e[1]?.r?.sid) {
          if (!e[1].done) e[1].ready = true;
          entries.set(e[0], e[1]);
        }
      }
  } catch {}
  function save() {
    // A failed send stays (a click may retry it) until it is a day old and the server has it.
    const old = env.now() - KEEP_MS;
    for (const [key, e] of entries)
      if (!e.dirty && e.r.at < old) entries.delete(key);
    if (entries.size > MAX_SEND_RECORDS) {
      const old = [...entries].sort(
        (a, b) =>
          Number(b[1].done) - Number(a[1].done) || a[1].r.at - b[1].r.at,
      );
      for (const [key] of old.slice(0, entries.size - MAX_SEND_RECORDS))
        entries.delete(key);
    }
    try {
      env.storage?.setItem(KEY, JSON.stringify([...entries]));
    } catch {}
  }
  function soon(ms: number) {
    const at = env.now() + ms;
    if (timer !== undefined && timerAt <= at) return;
    if (timer !== undefined) env.clock.cancel(timer);
    timerAt = at;
    timer = env.clock.schedule(() => {
      timer = undefined;
      timerAt = Infinity;
      void recorder.flush();
    }, ms);
  }
  function change(e: Entry, ready = e.ready) {
    e.r = { ...e.r, v: Math.min(1000, e.r.v + 1) };
    e.dirty = true;
    e.ready = ready;
    save();
    if (e.ready) soon(SOON_MS);
  }
  const due = () =>
    [...entries.values()]
      .filter((e) => e.dirty && e.ready)
      .slice(0, SEND_REPORT_MAX);
  /** The server took these copies: a copy changed since stays dirty; a confirmed or removed send goes. */
  function taken(sent: SendRecord[]) {
    for (const r of sent)
      for (const [key, e] of entries)
        if (e.r.sid === r.sid && e.r.v === r.v) {
          e.dirty = false;
          if (e.r.outcome === "confirmed" || e.r.outcome === "discarded")
            entries.delete(key);
        }
    save();
  }
  const recorder: SendRecorder = {
    request(sid, book, at) {
      const now = env.now();
      let e = entries.get(sid);
      if (!e) {
        const ctx = env.context();
        e = {
          r: {
            sid,
            v: 0,
            book: book.slice(0, 64),
            at,
            ws: ctx.ws,
            online: ctx.online,
            hidden: ctx.hidden,
            rpc: "pending",
            outcome: "pending",
            attempts: 0,
            clicks: 0,
          },
          dirty: true,
          ready: false,
          done: false,
        };
        entries.set(sid, e);
      }
      const first = e.r.attempts === 0;
      e.r = {
        ...e.r,
        attempts: Math.min(1000, e.r.attempts + 1),
        ...(first ? { start_ms: clampMs(now - at) } : {}),
        ...(e.r.outcome === "confirmed" ? {} : { outcome: "pending" as const }),
      };
      if (e.r.outcome === "pending") e.done = false;
      if (first) {
        e.rpcAt = now;
        const entry = e;
        // A command that does not answer in CONFIRM_MS is already trouble: its record goes without the end.
        env.clock.schedule(() => {
          if (entries.get(sid) !== entry || entry.r.rpc !== "pending") return;
          entry.r = {
            ...entry.r,
            rpc_ms: clampMs(env.now() - (entry.rpcAt ?? now)),
          };
          change(entry, true);
        }, CONFIRM_MS);
      }
      change(e);
    },
    answer(sid, outcome, error) {
      const e = entries.get(sid);
      if (!e || e.r.rpc !== "pending" || e.rpcAt === undefined) return;
      const now = env.now();
      e.answerAt = now;
      const status = /^http (\d{3})$/.exec(error ?? "")?.[1];
      e.r = {
        ...e.r,
        rpc: outcome,
        rpc_ms: clampMs(now - e.rpcAt),
        ...(outcome !== "ok" && error ? { err: error.slice(0, 80) } : {}),
        ...(status ? { status: Number(status) } : {}),
        // The copy came before the answer.
        ...(e.r.confirm_ms !== undefined ? { copy_ms: 0 } : {}),
      };
      change(e);
    },
    confirmed(sid) {
      const e = entries.get(sid);
      if (!e || e.r.outcome === "confirmed") return;
      const now = env.now();
      e.r = {
        ...e.r,
        outcome: "confirmed",
        confirm_ms: clampMs(now - e.r.at),
        ...(e.answerAt !== undefined
          ? { copy_ms: clampMs(now - e.answerAt) }
          : {}),
      };
      e.done = true;
      change(e, true);
      trackUse("message_sent");
    },
    failed(sid, error) {
      const e = entries.get(sid);
      if (!e || e.r.outcome === "confirmed") return;
      e.r = {
        ...e.r,
        outcome: error === "unconfirmed" ? "unconfirmed" : "failed",
        ...(e.r.err || error === "unconfirmed"
          ? {}
          : { err: error.slice(0, 80) }),
      };
      e.done = true;
      change(e, true);
    },
    click(sid, next) {
      const e = entries.get(sid);
      if (!e) return;
      // A new client_id is the same send: the record keeps its sid under the new key.
      if (next && next !== sid) {
        entries.delete(sid);
        entries.set(next, e);
      }
      e.r = { ...e.r, clicks: Math.min(1000, e.r.clicks + 1) };
      change(e);
    },
    discard(sid) {
      const e = entries.get(sid);
      if (!e || e.r.outcome === "confirmed") return;
      e.r = { ...e.r, outcome: "discarded" };
      e.done = true;
      change(e, true);
    },
    hide() {
      for (const e of entries.values())
        if (!e.done && (!e.ready || !e.r.bg)) {
          e.r = { ...e.r, bg: true, v: Math.min(1000, e.r.v + 1) };
          e.dirty = e.ready = true;
        }
      const sends = due().map((e) => e.r);
      let queued = false;
      if (sends.length)
        try {
          queued = env.beacon(sends);
        } catch {}
      if (queued) taken(sends);
      else save();
    },
    async flush() {
      if (flushing) return;
      const sends = due().map((e) => e.r);
      if (!sends.length) return;
      flushing = true;
      let ok = false;
      try {
        ok = await env.post(sends);
      } catch {}
      flushing = false;
      if (ok) taken(sends);
      if (due().length) soon(ok ? SOON_MS : AGAIN_MS);
    },
  };
  if (due().length) soon(SOON_MS);
  return recorder;
}

/** The app's recorder: localStorage, the typed client, the beacon on pagehide and when the page is hidden. */
export function browserSendRecorder(win: Window = window): SendRecorder {
  let storage: Store | null = null;
  try {
    storage = win.localStorage;
  } catch {}
  const api = client(win.location.origin);
  const recorder = createSendRecorder({
    now: () => Date.now(),
    clock: clientClock,
    storage,
    context: () => ({
      ws: realtimeState(),
      online: win.navigator.onLine !== false,
      hidden: win.document.visibilityState === "hidden",
    }),
    async post(sends) {
      const res = await api.api.metrics.sends.$post({ json: { sends } });
      return res.ok;
    },
    beacon: (sends) =>
      typeof win.navigator.sendBeacon === "function" &&
      // text/plain: a JSON Blob type is not CORS-safelisted, and some browsers refuse it in a beacon.
      win.navigator.sendBeacon(
        api.api.metrics.sends.$url().toString(),
        JSON.stringify({ sends }),
      ),
  });
  win.addEventListener("pagehide", () => recorder.hide());
  win.document.addEventListener("visibilitychange", () => {
    if (win.document.visibilityState === "hidden") recorder.hide();
  });
  return recorder;
}
let appRecorder: SendRecorder | undefined;
/** One recorder for the document (its listeners stay for the page); none outside a browser. */
export function appSendRecorder(): SendRecorder {
  if (typeof window === "undefined" || typeof document === "undefined")
    return noSendRecorder;
  return (appRecorder ??= browserSendRecorder(window));
}
