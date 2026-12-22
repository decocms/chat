// One random sequence: two people on the reference server, one browser (one saved copy) with up to three tabs, and a
// scheduler that decides what lands next. Every step is checked; at the end the network is healthy and the copy must
// be the server's. The checks do not trust the core: each message carries the person and the access it was read under.
import { createCore, DEFAULTS, type Core } from "../core/core";
import {
  roomOf,
  type Answer,
  type Call,
  type Config,
  type Effect,
  type Input,
  type Key,
  type Lane,
  type Notice,
  type PeerNote,
  type TxOp,
} from "../core/types";
import { createDb } from "../sim/db";
import { createRng } from "../sim/rng";
import { createServer, type Msg } from "../sim/server";

/** `reader` and `gen`: who read it, and in which of their accesses to the room (1, 2, … one more for each time they
 *  were let in). */
export type Read = Msg & { reader: string; gen: number };
type Sent = {
  id: number;
  lane: Lane;
  call: Call;
  answer?: Answer<Read>;
  /** Which request of the tab it is. */
  asked: number;
  /** A list's answer: the rooms that this person had lost, and which access ended. */
  absent?: Map<string, number>;
  person?: string;
};
type Tab = {
  core: Core<Read>;
  account: string | null;
  frozen: boolean;
  leader: boolean;
  notices: { notice: Notice; gen: number; for: string }[];
  http: Map<number, Sent>;
  txs: { id: number; op: TxOp<Read> }[];
  timers: { id: number; at: number }[];
  notes: PeerNote[];
  /** Room → the last access that this tab knows has ended. */
  lost: Map<string, number>;
  /** How many requests it made. */
  asked: number;
  /** Only an answer to a request after this one says that a room can be read. */
  floor: number;
  /** The rooms that such an answer named. */
  said: Set<string>;
  /** The server did not know who asked. */
  ended: boolean;
};
/** Bugs put in on purpose, to prove that the checks see them. */
export const MUTANTS = [
  "torn-write",
  "no-epoch",
  "no-version",
  "stale-list",
  "early-cursor",
  "no-retry",
  "no-confirm",
] as const;
export type Mutant = (typeof MUTANTS)[number];
export type Outcome = {
  seed: number;
  steps: number;
  failure?: {
    step: number;
    phase: "run" | "settle" | "end";
    what: string;
    trace: string[];
  };
  counts: Record<string, number>;
};
const PEOPLE = ["ana", "bia"];
class Broken extends Error {}

export function runSequence(
  seed: number,
  mutant?: Mutant,
  keepTrace = 60,
): Outcome {
  const rng = createRng(seed);
  const counts: Record<string, number> = {};
  const count = (what: string) => (counts[what] = (counts[what] ?? 0) + 1);
  const trace: string[] = [];
  let step = 0;
  const say = (line: string) => {
    trace.push(`${step}: ${line}`);
    if (trace.length > keepTrace) trace.shift();
  };
  const small = rng.chance(0.3);
  const config: Config<Read> = {
    ...DEFAULTS,
    window: 2 + rng.int(4),
    keep: 8 + rng.int(12),
    listPage: 2 + rng.int(4),
    whileOpening: rng.pick(["continue", "pause", "abort"] as const),
    sameWindow: rng.pick(["join", "own"] as const),
    hedgeMs: rng.pick([0, 0, 500]),
    abortOnLeave: rng.chance(0.5),
    confirmMs: rng.pick([null, 1e9, 500]),
    beforeList: rng.chance(0.75),
    storageBytes: small ? 400 + rng.int(600) : 1e9,
    trafficBytes: 1e9,
    size: (messages) => messages.reduce((n, m) => n + 40 + m.text.length, 0),
    snippet: (m) => m.text.slice(0, 120),
  };
  if (mutant === "no-confirm") config.confirmMs = 1e9;
  const server = createServer({
    people: PEOPLE,
    deltas: rng.chance(0.7),
  });
  const db = createDb<Read>(config);
  const tabs: Tab[] = [];
  let now = 0,
    healthy = false,
    phase: "run" | "settle" | "end" = "run",
    who = "ana";
  const gens = new Map<string, number>();
  const genOf = (person: string, room: string) =>
    gens.get(`${person}|${room}`) ?? 0;
  /** What the store knows has ended. */
  const storeLost = new Map<string, number>();
  const snapshots = new Map<string, readonly Msg[]>();
  /** Windows whose older part came from a newer version (scroll-back during a change). */
  const mixed = new Map<Key, number>();
  const fail = (what: string): never => {
    throw new Broken(what);
  };

  server.onNotice((person, notice) => {
    if (notice.t === "access" && notice.allowed)
      gens.set(`${person}|${notice.room}`, genOf(person, notice.room) + 1);
    const gen = notice.t === "access" ? genOf(person, notice.room) : 0;
    for (const tab of tabs)
      if (tab.account === person) {
        if (!healthy && rng.chance(0.25)) {
          count("notices lost");
          continue;
        }
        tab.notices.push({ notice, gen, for: person });
        if (!healthy && rng.chance(0.15)) {
          count("notices repeated");
          tab.notices.push({ notice, gen, for: person });
        }
      }
  });
  const snapshot = (key: Key) => {
    for (const p of PEOPLE)
      if (server.threads.has(key) && !server.threads.get(key)!.removed)
        snapshots.set(
          `${key}|${p}|${server.versionFor(key, p)}`,
          server.messages(key, p),
        );
  };
  const same = (a: Msg, b: Msg) =>
    a.id === b.id &&
    a.text === b.text &&
    a.edited === b.edited &&
    JSON.stringify(a.reactions) === JSON.stringify(b.reactions);
  /** `have` is the newest run of `all`. */
  const isTail = (have: readonly Msg[], all: readonly Msg[]) => {
    const tail = have.length ? all.slice(-have.length) : [];
    return (
      tail.length === have.length && have.every((m, i) => same(m, tail[i]!))
    );
  };

  // ---- the browser ----
  function newTab() {
    const tab: Tab = {
      core: createCore<Read>(
        mutant === "no-confirm" ? { ...config, confirmMs: null } : config,
      ),
      account: null,
      frozen: false,
      leader: false,
      notices: [],
      http: new Map(),
      txs: [],
      timers: [],
      notes: [],
      lost: new Map(),
      asked: 0,
      floor: 0,
      said: new Set(),
      ended: false,
    };
    tabs.push(tab);
    return tab;
  }
  const name = (tab: Tab) => `tab${tabs.indexOf(tab)}`;
  const unsaid = (tab: Tab) => {
    tab.floor = tab.asked;
    tab.said.clear();
  };
  function give(tab: Tab, input: Input<Read>) {
    const { account } = tab.core.inspect();
    if (
      input.t === "resume" ||
      (input.t === "login" && input.account !== account)
    ) {
      unsaid(tab);
      tab.ended = false;
    }
    for (const effect of tab.core.handle(input, now)) run(tab, effect);
    checkView(tab);
    const { requests } = tab.core.inspect();
    let background = 0;
    const demanded = new Set<string>();
    for (const r of requests.values()) {
      if (r.lane === "background") background++;
      if (r.lane === "demand" && r.call.t === "window") {
        if (demanded.has(r.call.key) && !config.hedgeMs)
          fail(`two demand requests for ${r.call.key} in one tab`);
        demanded.add(r.call.key);
      }
    }
    if (background > 1) fail("two background requests in one tab");
    if (background && !tab.leader && input.t === "leader") count("late leader");
  }
  function run(tab: Tab, effect: Effect<Read>) {
    if (effect.t === "http") {
      count(`http ${effect.lane}`);
      tab.http.set(effect.id, {
        id: effect.id,
        lane: effect.lane,
        call: effect.call,
        asked: ++tab.asked,
      });
    } else if (effect.t === "abort") tab.http.delete(effect.id);
    else if (effect.t === "tx") tab.txs.push({ id: effect.id, op: effect.op });
    else if (effect.t === "timer")
      tab.timers.push({ id: effect.id, at: now + effect.ms });
    else if (effect.t === "peer")
      for (const other of tabs)
        if (other !== tab && (healthy || !rng.chance(0.2)))
          other.notes.push(effect.note);
  }
  function checkRead(
    where: string,
    m: Read,
    account: string | null,
    lost: ReadonlyMap<string, number>,
    room: string,
  ) {
    if (m.reader !== account)
      fail(`${where}: content of ${m.reader} for ${account}`);
    if (m.private_to && m.private_to !== account)
      fail(`${where}: a private message of ${m.private_to} for ${account}`);
    if (m.gen <= (lost.get(room) ?? 0))
      fail(
        `${where}: content of an access to ${room} that is known to have ended`,
      );
  }
  function checkView(tab: Tab) {
    const view = tab.core.view();
    if (view.status !== "ready" || !view.key) return;
    if (tab.ended) fail(`${name(tab)} shows ${view.key} with no credential`);
    if (config.confirmMs !== null && !tab.said.has(roomOf(view.key)))
      fail(`${name(tab)} shows ${view.key}, which nothing confirmed`);
    const ids = view.messages.map((m) => m.id);
    if (ids.some((id, i) => i && id <= ids[i - 1]!))
      fail(`${name(tab)}: a message twice or out of order in ${view.key}`);
    for (const m of view.messages)
      checkRead(
        `${name(tab)} screen`,
        m,
        tab.account,
        tab.lost,
        roomOf(view.key),
      );
  }
  /** The server answers now; the answer lands later. */
  function answer(tab: Tab, sent: Sent) {
    const person = tab.account!;
    sent.person = person;
    const got = server.answer(person, sent.call);
    const tag = (m: Msg, key: Key): Read => ({
      ...m,
      reader: person,
      gen: genOf(person, roomOf(key)),
    });
    if (got.t === "list") {
      sent.absent = new Map();
      for (const room of ROOMS)
        if (!got.rooms.includes(room))
          sent.absent.set(room, genOf(person, room));
      sent.answer = got;
    } else if (got.t === "page")
      sent.answer = {
        ...got,
        messages: got.messages.map((m) => tag(m, got.key)),
      };
    else if (got.t === "window")
      sent.answer =
        got.kind === "delta"
          ? { ...got, changed: got.changed.map((m) => tag(m, got.key)) }
          : {
              ...got,
              messages: got.messages.map((m) => tag(m, got.key)),
              older: got.older && {
                ...got.older,
                changed: got.older.changed.map((m) => tag(m, got.key)),
              },
            };
    else sent.answer = got;
  }
  function land(tab: Tab, sent: Sent, answered: Answer<Read>) {
    tab.http.delete(sent.id);
    if (answered.t === "fail") {
      if (answered.reason === "credential") {
        count("credential ended");
        unsaid(tab);
        tab.ended = true;
      }
    } else if (answered.t === "list" && answered.reset) unsaid(tab);
    else if (sent.asked > tab.floor)
      for (const room of answered.t === "list"
        ? answered.rooms
        : [roomOf(answered.key)])
        tab.said.add(room);
    const before = tab.txs.length;
    give(tab, {
      t: "answer",
      id: sent.id,
      lane: sent.lane,
      answer: answered,
      bytes: 100,
    });
    if (sent.absent)
      for (const { op } of tab.txs.slice(before))
        if (op.op === "list") listOps.set(op, sent);
    if (answered.t === "fail" && answered.reason === "forbidden") count("403");
  }
  const listOps = new WeakMap<object, Sent>();
  function transact(tab: Tab, abort: boolean) {
    const { id, op: asked } = tab.txs.shift()!;
    if (abort) {
      count("writes aborted");
      return give(tab, { t: "tx", id, result: null });
    }
    let op = asked;
    const key = "key" in op ? op.key : null;
    const before = key ? db.windows.get(key) : undefined;
    const access = db.access();
    if (mutant === "no-epoch" && "grant" in op)
      op = {
        ...op,
        grant: {
          session: access.session,
          epoch: access.rooms[roomOf(op.key)] ?? op.grant.epoch,
        },
      };
    if (mutant === "no-version" && op.op === "window" && before)
      db.run({ op: "evict", session: access.session, keys: [op.key] });
    if (mutant === "stale-list" && op.op === "list")
      op = { ...op, rev: access.rev };
    if (mutant === "early-cursor" && op.op === "list" && !op.end)
      op = {
        ...op,
        end: {
          cursor: (listOps.get(asked)!.answer as { head: number }).head,
          whole: [],
          seen: new Set(),
        },
      };
    const result = db.run(op);
    if (op.op === "list" && result.status === "ok") {
      const sent = listOps.get(asked);
      for (const [room, gen] of sent?.absent ?? []) {
        storeLost.set(room, Math.max(gen, storeLost.get(room) ?? 0));
        if (sent!.person === tab.account)
          tab.lost.set(room, Math.max(gen, tab.lost.get(room) ?? 0));
      }
    }
    if (op.op === "revoke" && result.status === "ok") {
      const gen = tab.lost.get(op.room) ?? 0;
      storeLost.set(op.room, Math.max(gen, storeLost.get(op.room) ?? 0));
    }
    if (result.access.session !== access.session) {
      storeLost.clear();
      for (const t of tabs) if (t !== tab) count("other tab signed out");
    }
    if (key && (op.op === "window" || op.op === "page")) {
      const after = db.windows.get(key);
      if (before && after && after.version < before.version)
        fail(
          `saved version of ${key} went back: ${before.version} → ${after.version}`,
        );
      if (result.status === "denied") count("writes denied");
      if (after && result.status === "ok") {
        for (const m of after.messages)
          checkRead("store", m, db.access().account, storeLost, roomOf(key));
        if (op.op === "page") {
          if (op.answer.version > after.version)
            mixed.set(key, op.answer.version);
        } else if ((mixed.get(key) ?? 0) <= after.version) mixed.delete(key);
        const then = snapshots.get(
          `${key}|${db.access().account}|${after.version}`,
        );
        if (then && !mixed.has(key) && !isTail(after.messages, then))
          fail(
            `saved ${key} v${after.version} is not what the server had: ${ids(after.messages)} / ${ids(then)}`,
          );
      }
    }
    say(
      `  ${result.status} rooms ${JSON.stringify(result.access.rooms)} partial ${result.access.partial} rev ${result.access.rev} cursor ${result.access.cursor}`,
    );
    give(tab, { t: "tx", id, result });
  }
  const ids = (all: readonly Msg[]) =>
    all.map((m) => `${m.id}${m.edited ? `e${m.edited}` : ""}`).join(",");
  function login(tab: Tab) {
    if (tab.account !== who) tab.lost.clear();
    tab.account = who;
    tab.notices = tab.notices.filter((n) => n.for === who);
    give(tab, { t: "login", account: who });
  }
  /** The process stops: what was not committed is lost. A transaction may be half way. */
  function crash(tab: Tab) {
    count("crashes");
    if (tab.txs.length && mutant === "torn-write")
      db.tear(tab.txs[0]!.op, (n) => rng.int(n + 1));
    const at = tabs.indexOf(tab);
    tabs.splice(at, 1);
    const next = newTab();
    next.leader = tab.leader;
    login(next);
    give(next, { t: "leader", on: next.leader });
  }

  // ---- the start ----
  const ROOMS = ["r1", "r2", "r3"];
  const keys: Key[] = [];
  let texts = 0;
  const text = () => `t${++texts}`.padEnd(3 + rng.int(20), ".");
  for (const room of ROOMS) {
    for (const p of PEOPLE) if (rng.chance(0.85)) server.allow(room, p);
    for (const thread of ["main", "a", "b"].slice(0, 1 + rng.int(3))) {
      const key = server.makeThread(room, thread);
      keys.push(key);
      server.seed(
        key,
        Array.from({ length: rng.int(8) }, () => ({
          ts: 1,
          author: rng.pick(PEOPLE),
          text: text(),
        })),
      );
      snapshot(key);
    }
  }
  for (let i = 0, n = 1 + rng.int(3); i < n; i++) newTab();
  for (const tab of tabs) login(tab);
  tabs[0]!.leader = true;
  give(tabs[0]!, { t: "leader", on: true });

  // ---- what can happen ----
  function serverActs() {
    const key = rng.pick(keys);
    const list = server.threads.get(key)?.messages ?? [];
    const author = rng.pick(PEOPLE);
    const r = rng.next();
    const to = rng.chance(0.2) ? rng.pick(PEOPLE) : undefined;
    const target = list.length ? rng.pick(list) : undefined;
    const secret = r < 0.45 ? to : target?.private_to;
    const other = PEOPLE.find((p) => p !== secret)!;
    const before =
      secret && r < 0.8 ? JSON.stringify(seenBy(other, key)) : null;
    if (r < 0.45) {
      const n = rng.chance(0.1) ? 8 : 1;
      for (let i = 0; i < n; i++)
        server.change({
          t: "post",
          key,
          author,
          text: text(),
          ...(to ? { to } : {}),
        });
      say(`post ${key} ×${n}${to ? ` only ${to}` : ""}`);
    } else if (r < 0.6 && target) {
      server.change({ t: "edit", key, id: target.id, text: text() });
      say(`edit ${key} #${target.id}`);
    } else if (r < 0.68 && target) {
      server.change({ t: "react", key, id: target.id, by: author });
      say(`react ${key} #${target.id}`);
    } else if (r < 0.8 && target) {
      server.change({ t: "delete", key, id: target.id });
      say(`delete ${key} #${target.id}`);
    } else if (r < 0.88) {
      server.mark(key, author, {
        unread: rng.chance(0.5),
        waiting: rng.chance(0.3),
      });
      say(`mark ${key} ${author}`);
    } else if (r < 0.9) {
      server.removeThread(key);
      say(`remove ${key}`);
    } else if (r < 0.92 && keys.length < 14) {
      const made = server.makeThread(rng.pick(ROOMS), `n${keys.length}`);
      keys.push(made);
      say(`new ${made}`);
      snapshot(made);
    } else if (r < 0.925) {
      server.compact();
      say("compact");
    } else {
      const room = rng.pick(ROOMS);
      const had = server.members.get(room)?.has(who);
      if (had) server.deny(room, who);
      else server.allow(room, who);
      count(had ? "access lost" : "access back");
      say(`${had ? "deny" : "allow"} ${room} ${who}`);
    }
    if (before !== null) {
      count("private changes");
      if (JSON.stringify(seenBy(other, key)) !== before)
        fail(`${other} can see that something private happened in ${key}`);
    }
    snapshot(key);
  }
  /** Everything that a person can observe: their rows, their counter, and the notices sent to them. */
  function seenBy(person: string, key: Key) {
    const { rows, seq } = server.truth(person);
    return [
      [...rows.values()],
      seq,
      server.threads.has(key) && server.versionFor(key, person),
      tabs.map((t) => t.notices.filter((n) => n.for === person).length),
    ];
  }
  function personActs(tab: Tab) {
    const r = rng.next();
    if (r < 0.6) {
      const key = rng.pick(keys);
      count("opens");
      say(`${name(tab)} open ${key}`);
      give(tab, { t: "open", key });
    } else if (r < 0.75) {
      say(`${name(tab)} older`);
      give(tab, { t: "older" });
    } else if (r < 0.8) give(tab, { t: "close" });
    else if (r < 0.87) {
      count("logouts");
      say(`${name(tab)} logout`);
      tab.account = null;
      tab.lost.clear();
      tab.notices = [];
      give(tab, { t: "logout" });
      if (rng.chance(0.5)) who = PEOPLE.find((p) => p !== who)!;
    } else if (r < 0.93) {
      tab.leader = !tab.leader;
      give(tab, { t: "leader", on: tab.leader });
    } else if (tabs.length < 3) {
      const next = newTab();
      login(next);
    }
  }
  /** One thing that is waiting lands. false: nothing waits. */
  function deliver(tab: Tab): boolean {
    const choices: (() => void)[] = [];
    if (tab.notices.length)
      choices.push(() => {
        const [{ notice, gen }] = tab.notices.splice(
          rng.int(tab.notices.length),
          1,
        ) as [Tab["notices"][number]];
        say(
          `${name(tab)} notice ${notice.t === "row" ? `${notice.row.key} v${notice.row.version}` : `${notice.room} ${notice.allowed}`}`,
        );
        if (notice.t === "access" && !notice.allowed)
          tab.lost.set(
            notice.room,
            // A late notice about an older access also ends the one of now, but nothing new is known to have ended.
            Math.max(gen, tab.lost.get(notice.room) ?? 0),
          );
        give(tab, { t: "notice", notice });
      });
    if (tab.http.size)
      choices.push(() => {
        const sent = rng.pick([...tab.http.values()]);
        if (!sent.answer) {
          if (!healthy && rng.chance(0.12)) {
            count("requests failed");
            return land(tab, sent, {
              t: "fail",
              reason: rng.chance(0.1) ? "credential" : "network",
            });
          }
          answer(tab, sent);
          if (rng.chance(0.5)) return;
        }
        say(
          `${name(tab)} answer ${JSON.stringify(sent.call).slice(0, 90)} → ${sent.answer!.t}${"version" in sent.answer! ? ` v${sent.answer.version}` : ""}`,
        );
        land(tab, sent, sent.answer!);
      });
    if (tab.txs.length)
      choices.push(() => {
        const { op } = tab.txs[0]!;
        say(`${name(tab)} tx ${op.op}${"key" in op ? ` ${op.key}` : ""}`);
        transact(tab, !healthy && rng.chance(0.08));
      });
    if (tab.notes.length)
      choices.push(() => {
        const note = tab.notes.shift()!;
        say(`${name(tab)} note ${note.t}`);
        give(tab, { t: "peer", note });
        relogin(tab);
      });
    if (tab.timers.length)
      choices.push(() => {
        const at = rng.int(tab.timers.length);
        const [timer] = tab.timers.splice(at, 1) as [Tab["timers"][number]];
        now = Math.max(now, timer.at);
        say(`${name(tab)} timer`);
        if (mutant === "no-retry") return;
        give(tab, { t: "timer", id: timer.id });
      });
    if (!choices.length) return false;
    rng.pick(choices)();
    return true;
  }
  /** Another tab changed the account: this one finds out from the store, and the page signs in as the browser. */
  function relogin(tab: Tab) {
    if (tab.account && tab.core.inspect().account === null) tab.account = null;
  }

  try {
    const steps = 40 + rng.int(120);
    for (step = 0; step < steps; step++) {
      now += rng.int(40);
      const tab = rng.pick(tabs);
      const r = rng.next();
      if (r < 0.22) serverActs();
      else if (r < 0.32 && !tab.frozen) personActs(tab);
      else if (r < 0.335) {
        say(`${name(tab)} crash`);
        crash(tab);
      } else if (r < 0.36) {
        tab.frozen = !tab.frozen;
        say(`${name(tab)} ${tab.frozen ? "sleeps" : "wakes"}`);
        if (!tab.frozen) {
          count("wakes");
          give(tab, { t: "resume" });
        }
      } else if (!tab.frozen) {
        if (!tab.account && rng.chance(0.3)) login(tab);
        else deliver(tab);
      }
      if (tab.account && tab.core.inspect().account === null)
        tab.account = null;
    }
    // The network is healthy, every tab is awake, signed in and lists again. What was on its way still lands, late.
    phase = "settle";
    healthy = true;
    for (const tab of tabs) {
      tab.frozen = false;
      tab.leader = tab === tabs[0];
      give(tab, { t: "leader", on: tab.leader });
    }
    let quiet = false,
      rounds = 0;
    while (!quiet) {
      if (++rounds > 6) fail("the tabs never agree");
      for (const tab of tabs) {
        if (tab.core.inspect().account !== who) login(tab);
        give(tab, { t: "resume" });
      }
      for (let spins = 0; ; spins++) {
        if (spins > 30_000) fail("it never stops working");
        step++;
        const busy = tabs.filter(
          (t) =>
            t.http.size ||
            t.txs.length ||
            t.timers.length ||
            t.notices.length ||
            t.notes.length,
        );
        if (!busy.length) break;
        deliver(rng.pick(busy));
      }
      // A sign-out of one tab can end another one's session on the way.
      quiet = tabs.every((t) => t.core.inspect().account === who);
    }
    phase = "end";
    checkEnd();
  } catch (error) {
    if (!(error instanceof Broken) && !mutant)
      trace.push(String((error as Error).stack));
    return {
      seed,
      steps: step,
      counts,
      failure: {
        step,
        phase,
        what: error instanceof Error ? error.message : String(error),
        trace,
      },
    };
  }
  return { seed, steps: step, counts };

  function checkEnd() {
    const truth = server.truth(who);
    const live = [...truth.rows.values()].filter((r) => !r.removed);
    const access = db.access();
    if (access.account !== who) fail("the store belongs to another account");
    const rooms = Object.keys(access.rooms).sort().join();
    if (rooms !== [...truth.rooms].sort().join())
      fail(`rooms: ${rooms} / ${truth.rooms.join()}`);
    const compare = (where: string, rows: Iterable<unknown>) => {
      const mine = new Map(
        [...(rows as Iterable<(typeof live)[number]>)]
          .filter((r) => !r.removed)
          .map((r) => [r.key, r]),
      );
      for (const row of live) {
        const have = mine.get(row.key);
        if (!have) fail(`${where}: ${row.key} is not in the list`);
        for (const field of [
          "seq",
          "version",
          "activity",
          "unread",
          "waiting",
        ] as const)
          if (have![field] !== row[field])
            fail(
              `${where}: ${row.key} ${field} ${have![field]} / ${row[field]}`,
            );
        if (JSON.stringify(have!.snippet) !== JSON.stringify(row.snippet))
          fail(
            `${where}: ${row.key} snippet ${JSON.stringify(have!.snippet)} / ${JSON.stringify(row.snippet)}`,
          );
        mine.delete(row.key);
      }
      if (mine.size)
        fail(`${where}: ${[...mine.keys()].join()} should not be here`);
    };
    compare("store", db.rows.values());
    for (const tab of tabs) {
      compare(name(tab), tab.core.inspect().rows.values());
      if (!tab.core.inspect().idle)
        fail(`${name(tab)} still waits for something`);
      const view = tab.core.view();
      if (!view.key) continue;
      const row = live.find((r) => r.key === view.key);
      if (!row) {
        if (view.status !== "unavailable")
          fail(
            `${name(tab)} shows ${view.status} for ${view.key}, which is not there`,
          );
        continue;
      }
      if (view.status !== "ready" || view.version !== row.version)
        fail(
          `${name(tab)} shows ${view.key} ${view.status} v${view.version}, server v${row.version}`,
        );
      checkWindow(`${name(tab)} screen`, view.key, view.messages, view.more);
    }
    let bytes = 0;
    for (const [key, window] of db.windows) {
      const row = live.find((r) => r.key === key);
      if (!row) fail(`store: a copy of ${key}, which is not there`);
      if (window.version !== row!.version) {
        // Only what the budget keeps has to be current.
        if (!small)
          fail(`store: ${key} v${window.version}, server v${row!.version}`);
        count("kept behind by the budget");
      } else checkWindow("store", key, window.messages, window.more);
      bytes += window.bytes;
    }
    if (bytes !== access.bytes)
      fail(`store: ${bytes} bytes, counted ${access.bytes}`);
    if (!small)
      for (const row of live)
        if (!db.windows.has(row.key))
          fail(`store: ${row.key} was never downloaded`);
    if (small) {
      const open = tabs.map((t) => t.core.view().key);
      const extra = [...db.windows]
        .filter(([key]) => open.includes(key))
        .reduce((n, [, w]) => n + w.bytes, 0);
      if (bytes - extra > config.storageBytes)
        fail(`store: ${bytes} bytes over the budget of ${config.storageBytes}`);
    }
  }
  function checkWindow(
    where: string,
    key: Key,
    have: readonly Msg[],
    more: boolean,
  ) {
    const all = server.messages(key, who);
    if (!isTail(have, all))
      fail(`${where}: ${key} has ${ids(have)}, server ${ids(all)}`);
    if (have.length < Math.min(config.window, all.length))
      fail(`${where}: ${key} has only ${have.length} of ${all.length}`);
    // more=true can be out of date (somebody deleted the older ones): scroll-back then finds an empty page.
    if (!more && have.length < all.length)
      fail(
        `${where}: ${key} says more=${more} with ${have.length} of ${all.length}`,
      );
  }
}
