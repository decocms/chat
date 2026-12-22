// One simulated session of a model. All times are simulated: network, storage and server times come from bench/net.ts.
import type { Key, ListRow } from "../core/types";
import type { Msg } from "../sim/server";
import {
  createCandidate,
  emptyCandidate,
  type CandidateConfig,
  type CandidateStore,
} from "./candidate";
import {
  createAbsence,
  createAccount,
  createSession,
  createStart,
  ME,
  serverFor,
  toChange,
  type Account,
  type Event,
} from "./data";
import {
  createClock,
  createNet,
  WEATHERS,
  type Clock,
  type Flow,
  type Net,
  type Weather,
} from "./net";
import { createToday, emptyToday, type TodayStore } from "./today";

export type Model = {
  start(): void;
  open(key: Key): void;
  /** rows: the rows that this one notice moves. */
  notice(id: number, key: Key, rows: readonly ListRow[]): void;
  noticeBytes: number;
  storedBytes(): number;
  /** The background is downloading this thread now. */
  coming(key: Key): boolean;
};
type Change = Extract<Event, { t: "change" }>["change"];

/** The server and what today's server keeps besides: a revision and a log for each room, and the account's log. */
export function createBackend(
  account: Account,
  versions: "thread" | "room" = "thread",
  deltas = true,
) {
  const server = serverFor(account, { versions, deltas });
  const owner = new Map<number, Key>();
  for (const [key, thread] of server.threads)
    for (const m of thread.messages) owner.set(m.id, key);
  const rooms = new Map<
    string,
    { rev: number; changes: { rev: number; id: number }[] }
  >();
  const all: { id: number; key: Key }[] = [];
  let tell: (id: number, key: Key, rows: ListRow[]) => void = () => {};
  let told: ListRow[] = [];
  server.onNotice((_, notice) => {
    if (notice.t === "row") told.push(notice.row);
  });
  const roomLog = (name: string) => {
    const log = rooms.get(name) ?? { rev: 1, changes: [] };
    rooms.set(name, log);
    return log;
  };
  return {
    server,
    roomLog,
    threadOf: (id: number) => owner.get(id)!,
    seq: () => all.length,
    changesAfter: (seq: number) => all.slice(seq),
    onChange(fn: typeof tell) {
      tell = fn;
    },
    apply(change: Change) {
      const real = toChange(server, change);
      told = [];
      const id = server.change(real);
      if (id === null) return;
      owner.set(id, real.key);
      const log = roomLog(real.key.slice(0, real.key.indexOf("/")));
      log.changes.push({ rev: ++log.rev, id });
      all.push({ id, key: real.key });
      tell(id, real.key, told);
    },
  };
}
export type Backend = ReturnType<typeof createBackend>;
export type Open = {
  key: Key;
  at: number;
  /** ms to the first right message, and to the whole current window. null: the person left before it. */
  first: number | null;
  settled: number | null;
  stayed: number;
  /** The background was downloading it at the time of the open. */
  joined: boolean;
  /** Its requests that ended before `first`. */
  flows: {
    background: boolean;
    ok: boolean;
    ms: number;
    startedBefore: number;
    lost: Flow["lost"];
  }[];
  requestsBefore: number;
};
function createLog() {
  const windows = new Map<Key, { ahead: number; asked: number }>();
  const of = (key: Key) => {
    const w = windows.get(key) ?? { ahead: 0, asked: 0 };
    windows.set(key, w);
    return w;
  };
  return {
    rows: 0,
    listBytes: 0,
    aborted: 0,
    spill: 0,
    backgroundRequests: 0,
    coreMs: [] as number[],
    windows,
    window(key: Key, bytes: number, ahead: boolean) {
      of(key)[ahead ? "ahead" : "asked"] += bytes;
    },
    list(this: { listBytes: number }, bytes: number) {
      this.listBytes += bytes;
    },
    backgroundAsked(this: { backgroundRequests: number }, _key: Key) {
      this.backgroundRequests++;
    },
  };
}
export type World = Pick<
  Backend,
  "server" | "roomLog" | "threadOf" | "seq" | "changesAfter"
> & {
  clock: Clock;
  net: Net;
  account: Account;
  log: ReturnType<typeof createLog>;
  now(): number;
  asked(key: Key): void;
  landed(key: Key | null, flow: Flow, ok: boolean, background: boolean): void;
  drawn(key: Key, messages: readonly Msg[], full: boolean): void;
};
const WINDOW = 60;
const sameMessage = (a: Msg, b: Msg) =>
  a.id === b.id &&
  a.text === b.text &&
  (a.edited ?? 0) === (b.edited ?? 0) &&
  JSON.stringify(a.reactions ?? null) === JSON.stringify(b.reactions ?? null);

export function runSession(
  account: Account,
  backend: Backend,
  weather: Weather,
  seed: number,
  script: { events: readonly Event[]; end: number },
  offset: number,
  make: (world: World) => Model,
) {
  const clock = createClock();
  const net = createNet(clock, weather, seed);
  net.outageAt(script.end);
  const log = createLog();
  const opens: Open[] = [];
  let current: Open | null = null,
    noticeBytes = 0;
  const world: World = {
    server: backend.server,
    roomLog: backend.roomLog,
    threadOf: backend.threadOf,
    seq: backend.seq,
    changesAfter: backend.changesAfter,
    clock,
    net,
    account,
    log,
    now: () => offset + clock.now(),
    asked: () => {},
    landed(key, flow, ok, background) {
      if (!current || current.key !== key || current.first !== null) return;
      current.flows.push({
        background,
        ok,
        ms: clock.now() - flow.startedAt,
        startedBefore: Math.max(0, current.at - flow.startedAt),
        lost: { ...flow.lost },
      });
    },
    drawn(key, messages) {
      if (!current || current.key !== key || current.settled !== null) return;
      const truth = backend.server.messages(key, ME).slice(-WINDOW);
      const byId = new Map(truth.map((m) => [m.id, m]));
      const right = messages.filter((m) => {
        const t = byId.get(m.id);
        return t && sameMessage(t, m);
      }).length;
      const ms = clock.now() - current.at;
      if (current.first === null && (right || !truth.length)) {
        current.first = ms;
        current.requestsBefore = net.totals().requests;
      }
      const shown = messages.slice(-WINDOW);
      if (right === truth.length && shown.length === truth.length)
        current.settled = ms;
    },
  };
  const model = make(world);
  backend.onChange((id, key, rows) => {
    noticeBytes += model.noticeBytes;
    const late = net.outageEnd(clock.now()) - clock.now() + weather.rttMs / 2;
    clock.after(late, () => model.notice(id, key, rows));
  });
  model.start();
  for (const event of script.events)
    clock.after(event.at, () => {
      if (event.t === "change") return backend.apply(event.change);
      if (current) current.stayed = clock.now() - current.at;
      current = {
        key: event.key,
        at: clock.now(),
        first: null,
        settled: null,
        stayed: 0,
        joined: model.coming(event.key),
        flows: [],
        requestsBefore: 0,
      };
      opens.push(current);
      model.open(event.key);
    });
  clock.runUntil(script.end);
  if (current) (current as Open).stayed = clock.now() - (current as Open).at;
  backend.onChange(() => {});
  const opened = new Set(opens.map((o) => o.key));
  let unseen = 0,
    ahead = 0;
  for (const [key, w] of log.windows) {
    ahead += w.ahead;
    if (!opened.has(key)) unseen += w.ahead + w.asked;
  }
  const totals = net.totals();
  return {
    opens,
    requests: totals.requests,
    bytes: totals.bytes + noticeBytes,
    noticeBytes,
    listBytes: log.listBytes,
    ahead,
    unseen,
    rows: log.rows,
    aborted: log.aborted,
    spill: log.spill,
    backgroundRequests: log.backgroundRequests,
    stored: model.storedBytes(),
    coreMs: log.coreMs,
  };
}
export type Session = ReturnType<typeof runSession>;

export type Cache = "cold" | "warm" | "gap";
export type Job = {
  threads: number;
  weather: Weather["name"];
  cache: Cache;
  seed: number;
  opens: number;
  /** null = today. */
  config: CandidateConfig | null;
  pace?: number;
  walk?: boolean;
  /** Only one click, right at the start. */
  start?: boolean;
  /** The name of the row in the table. */
  name: string;
};
/** cold: nothing saved. warm: the same person used the app before on the same network, and nothing changed since.
 *  gap: like warm, then two days away with 400 changes. */
export function runJob(job: Job): Session {
  const account = createAccount(job.threads, job.seed);
  const backend = createBackend(account);
  const weather = WEATHERS[job.weather];
  const today: TodayStore = emptyToday();
  const saved: CandidateStore = emptyCandidate();
  const make = (world: World) =>
    job.config
      ? createCandidate(world, saved, job.config)
      : createToday(world, today);
  let offset = 0;
  if (job.cache !== "cold") {
    const before = createSession(
      account,
      job.opens,
      job.seed + 500_000,
      job.pace,
      job.walk,
    );
    runSession(account, backend, weather, job.seed + 500_000, before, 0, make);
    offset = before.end + 3600_000;
    if (job.cache === "gap") {
      for (const change of createAbsence(account, 400, job.seed))
        backend.apply(change);
      offset = before.end + 48 * 3600_000;
    }
  }
  return runSession(
    account,
    backend,
    weather,
    job.seed,
    job.start
      ? createStart(account, job.seed)
      : createSession(account, job.opens, job.seed, job.pace, job.walk),
    offset,
    make,
  );
}
