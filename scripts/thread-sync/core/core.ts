// The one loop: pick the most important thread that is behind, download its recent messages, save them, and the screen
// changes by itself. A pure state machine for one tab: `handle(input, now)` returns the effects to run. The caller
// owns the network, the database, the timers, the leader election and the messages between tabs.
import { newerRow, withSnippet } from "./saved";
import { rank, tierOf, type Ranked } from "./priority";
import {
  roomOf,
  type Access,
  type Answer,
  type Call,
  type Config,
  type Effect,
  type Grant,
  type Input,
  type Key,
  type ListRow,
  type TxOp,
  type TxResult,
  type View,
  type WindowAnswer,
} from "./types";

export const DEFAULTS = {
  window: 60,
  keep: 400,
  listPage: 200,
  background: true,
  whileOpening: "continue",
  sameWindow: "own",
  hedgeMs: 0,
  abortOnLeave: true,
  storageBytes: 50_000_000,
  confirmMs: null,
  beforeList: true,
  trafficBytes: 5_000_000,
  retryMs: 1000,
  retryMaxMs: 30_000,
} as const satisfies Omit<Config<never>, "size" | "snippet">;

type Row = ListRow & {
  /** The saved version. 0 = never downloaded. */
  have: number;
  bytes: number;
  /** The last known size, also after the window was evicted. */
  estimate: number;
  /** The version being written now. */
  writing: number;
  fails: number;
  notBefore: number;
};
type Request = {
  call: Call;
  lane: "demand" | "background" | "list";
  epoch: number;
  rev: number;
  at: number;
  pass?: Pass;
};
/** One reading of the list, from its newest row down to `after`. */
type Pass = {
  after: number;
  before: number | null;
  head: number | null;
  /** It completes the reading before it. */
  goesOn?: boolean;
  whole: string[];
  /** The rooms whose rows this reading has from the start. */
  mine: string[];
  /** The access to the rooms when its first page was written. */
  epochs?: Record<string, number>;
  /** The threads that its pages had. */
  seen: Set<Key>;
};
/** The messages of a room that the store does not know yet, asked at the open. Nothing of the room is saved here, so
 *  there is nothing to hide: the server decides if this person can read them. They are written only when a list lets
 *  the room in, and only if no other list was written since they were asked: it could have said that you lost it. */
type Direct<M> = {
  key: Key;
  /** Its request. */
  id: number;
  lists: number;
  /** The access that the list gave. null: no list yet. */
  epoch: number | null;
  answer: WindowAnswer<M> | null;
};
/** The epoch of a request for a room that the store does not know. */
const NOT_LISTED = -1;
type Pending<M> =
  | { t: "open-session"; account: string }
  | { t: "load" }
  | { t: "wipe"; session: number }
  | { t: "read"; key: Key }
  | {
      t: "save";
      key: Key;
      version: number;
      shown: {
        version: number;
        messages: M[];
        more: boolean;
        cursor?: string;
      } | null;
      grant: Grant;
      answer: WindowAnswer<M>;
      /** The seq of the row that went with it. 0 = this tab had none. */
      sent?: number;
    }
  | { t: "page"; key: Key; partial: boolean }
  | {
      t: "list";
      pass: Pass;
      rows: ListRow[];
      next: number | null;
      head: number;
      /** The reading is complete, and its cursor is written. */
      ended: boolean;
    }
  | { t: "revoke"; room: string; op: TxOp<M> }
  | { t: "remove"; key: Key; op: TxOp<M> }
  | { t: "evict" };

export function createCore<M extends { id: number }>(config: Config<M>) {
  let out: Effect<M>[] = [];
  let ids = 0,
    clock = 0;
  let access: Access | null = null;
  let account: string | null = null;
  let leader = false;
  let rows = new Map<Key, Row>();
  const requests = new Map<number, Request>();
  const pending = new Map<number, Pending<M>>();
  /** Rooms that this tab knows it lost and whose removal is not written yet. */
  const revoking = new Set<string>();
  /** Told before the saved copy opened. */
  const early = new Set<string>();
  let open: Key | null = null;
  let view: View<M> = blank(null, "none");
  let wantsOlder = false;
  /** Answers that the store refused because its list does not have the thread (yet). They are saved when a newer row
   *  of it comes. */
  const held = new Map<Key, Extract<Pending<M>, { t: "save" }>>();
  /** For the open thread, once for each open: it stays here after a no. */
  let direct: Direct<M> | null = null;
  /** The open thread is on screen from an answer that could not be written: it is asked again, to be saved. */
  let unwritten = false;
  /** This tab's own rows are complete up to this seq. Another tab can move the saved cursor past it. */
  let covered = 0,
    wantsLoad = false;
  let wantsList = false,
    /** Asked again while a reading was on its way: it may have been answered before this. */
    listAgain = false,
    listFails = 0,
    listNotBefore = 0,
    pass: Pass | null = null;
  let wake: { id: number; at: number } | null = null;
  const hedges = new Map<number, Key>();
  let spent = 0,
    average = 10_000,
    saveFails = 0,
    savesNotBefore = 0,
    backgroundFails = 0,
    backgroundNotBefore = 0;
  const counters = { joined: 0, hedged: 0, denied: 0, stale: 0 };

  /** The newest request that named the room as yours, and when it was asked. */
  const confirmed = new Map<string, { id: number; at: number }>();
  /** Only a request after this one confirms: the others were asked before the sign-in, the wake-up or the reset. */
  let confirmFrom = 0,
    trouble: "offline" | "credential" | null = null,
    drawn: View<M> | null = null;

  function blank(key: Key | null, status: View<M>["status"]): View<M> {
    return { key, status, version: 0, messages: [], more: false };
  }
  function show(next: View<M>) {
    view = next;
  }
  /** What the screen gets: `view`, or why it cannot be shown now. */
  function screen(): View<M> {
    if (!view.key || view.status === "none" || view.status === "unavailable")
      return view;
    if (trouble === "credential") return blank(view.key, "credential");
    if (
      view.status === "ready" &&
      (config.confirmMs === null ||
        (confirmed.get(roomOf(view.key))?.id ?? -1) >= confirmFrom)
    )
      return view;
    return blank(view.key, trouble === "offline" ? "offline" : "loading");
  }
  function draw() {
    const next = screen();
    const same =
      drawn &&
      (next.status === "ready"
        ? next === drawn
        : next.key === drawn.key && next.status === drawn.status);
    if (same) return;
    drawn = next;
    out.push({ t: "view", view: next });
  }
  /** What was confirmed until now does not count any more. */
  function confirmAgain() {
    confirmFrom = ids + 1;
  }
  function confirm(id: number, room: string, at: number) {
    if (id >= (confirmed.get(room)?.id ?? -1)) confirmed.set(room, { id, at });
  }
  /** The server does not know who asks. Nothing more goes out until a new sign-in or a wake-up. */
  function credentialEnded() {
    trouble = "credential";
    confirmAgain();
    abort(() => true);
    dropDirect();
    dropPass();
    wantsList = true;
  }
  const backoff = (fails: number) =>
    Math.min(config.retryMaxMs, config.retryMs * 2 ** Math.min(fails, 10));
  function timer(ms: number) {
    const id = ++ids;
    out.push({ t: "timer", id, ms });
    return id;
  }
  function wakeAt(at: number) {
    if (wake && wake.at <= at) return;
    wake = { id: timer(Math.max(0, at - clock)), at };
  }
  const epochOf = (key: Key) =>
    access && !revoking.has(roomOf(key))
      ? access.rooms[roomOf(key)]
      : undefined;
  function tx(what: Pending<M>, op: TxOp<M>) {
    const id = ++ids;
    pending.set(id, what);
    out.push({ t: "tx", id, op });
  }
  function http(call: Call, lane: Request["lane"], more?: Pass) {
    const id = ++ids;
    requests.set(id, {
      call,
      lane,
      epoch: call.t === "list" ? 0 : (epochOf(call.key) ?? NOT_LISTED),
      rev: access!.rev,
      at: clock,
      ...(more ? { pass: more } : {}),
    });
    out.push({ t: "http", id, lane, call });
    return id;
  }
  function abort(test: (request: Request) => boolean) {
    for (const [id, request] of requests)
      if (test(request)) {
        requests.delete(id);
        out.push({ t: "abort", id });
      }
  }
  const asking = (key: Key, lane?: Request["lane"]) =>
    [...requests.values()].some(
      (r) =>
        r.call.t === "window" &&
        r.call.key === key &&
        (!lane || r.lane === lane),
    );

  function newRow(row: ListRow): Row {
    return {
      ...row,
      have: 0,
      bytes: 0,
      estimate: 0,
      writing: 0,
      fails: 0,
      notBefore: 0,
    };
  }
  function putRow(next: ListRow) {
    const old = rows.get(next.key);
    const row = newerRow(old, next);
    if (!row) return;
    rows.set(next.key, old ? { ...old, ...row } : newRow(row));
    if (row.removed) forget(next.key);
  }
  /** The thread does not exist: nothing of it stays on screen or here. The row stays, so an older notice is old. */
  function forget(key: Key) {
    const row = rows.get(key);
    if (row) row.have = row.bytes = row.writing = 0;
    abort((r) => r.call.t !== "list" && r.call.key === key);
    if (open === key) show(blank(key, "unavailable"));
  }
  function loseRoom(room: string) {
    for (const key of [...rows.keys()])
      if (roomOf(key) === room) rows.delete(key);
    abort((r) => r.call.t !== "list" && roomOf(r.call.key) === room);
    if (direct && roomOf(direct.key) === room) direct.answer = null;
    if (open && roomOf(open) === room) show(blank(open, "unavailable"));
  }
  function revoke(room: string) {
    if (!access) return void early.add(room);
    if (revoking.has(room)) return;
    revoking.add(room);
    loseRoom(room);
    // Not known here: another tab may have saved it, so the store has to check.
    const epoch = access.rooms[room] ?? null;
    const op: TxOp<M> = { op: "revoke", session: access.session, room, epoch };
    tx({ t: "revoke", room, op }, op);
  }
  /** What the store says now. Rooms that went away, or came back with a new epoch, take their content with them. */
  function adopt(
    next: Access,
    /** This tab read the rows of this room itself. */
    mine: (room: string) => boolean = () => false,
  ) {
    const was = access;
    if (was && next.session !== was.session) return void signedOut();
    // Transactions of one tab run in order, so a result is never older than the one before it.
    access = next;
    if (was)
      for (const room of Object.keys(was.rooms))
        if (next.rooms[room] !== was.rooms[room]) {
          loseRoom(room);
          if (next.rooms[room] !== undefined && open && roomOf(open) === room)
            show(blank(open, "loading"));
        }
    // Another tab let this room in, or finished its list: its rows are in the store, not here.
    if (was)
      for (const room of Object.keys(next.rooms))
        if (
          (next.rooms[room] !== was.rooms[room] ||
            was.partial.includes(room)) &&
          !next.partial.includes(room) &&
          !mine(room)
        )
          wantsLoad = true;
    // The thread on screen waited for this access.
    if (
      open &&
      view.status === "unavailable" &&
      epochOf(open) !== undefined &&
      !rows.get(open)?.removed
    )
      show(blank(open, "loading"));
  }
  function signedOut() {
    abort(() => true);
    direct = null;
    unwritten = false;
    for (const [id, what] of pending)
      if (what.t !== "wipe" && what.t !== "open-session") pending.delete(id);
    access = account = null;
    rows = new Map();
    revoking.clear();
    held.clear();
    early.clear();
    pass = null;
    covered = 0;
    wantsList = listAgain = wantsLoad = false;
    listFails = listNotBefore = saveFails = savesNotBefore = 0;
    trouble = null;
    confirmed.clear();
    confirmAgain();
    backgroundFails = backgroundNotBefore = 0;
    hedges.clear();
    wake = null;
    if (view.status !== "none" || open) show(blank(null, "none"));
    open = null;
  }

  // ---- the list ----
  const list = () => {
    if (pass) listAgain = true;
    wantsList = true;
  };
  function listMore() {
    if (!access || !wantsList || trouble === "credential") return;
    if (listNotBefore > clock) return wakeAt(listNotBefore);
    // The list goes on after its first page only when no open waits, if the background gives way to opens.
    if (pass?.before && config.whileOpening !== "continue" && lanes("demand"))
      return;
    if ([...requests.values()].some((r) => r.lane === "list")) return;
    if ([...pending.values()].some((p) => p.t === "list")) return;
    if (!pass) listAgain = false;
    pass ??= {
      after: covered,
      before: null,
      head: null,
      whole: covered ? [...access.partial] : [],
      mine: [],
      seen: new Set(),
    };
    http(
      {
        t: "list",
        after: pass.after,
        before: pass.before,
        whole: pass.whole,
        limit: config.listPage,
      },
      "list",
      pass,
    );
  }
  /** A reading stopped in the middle. Another tab may have finished the rooms that it was listing. */
  function dropPass() {
    if (pass?.whole.length) wantsLoad = true;
    pass = null;
  }
  /** The network failed: the same page again, later. A list of 5,000 threads does not start over. */
  function listFailed() {
    listNotBefore = clock + backoff(listFails++);
    wakeAt(listNotBefore);
  }
  function listed(request: Request, answer: Answer<M>) {
    if (answer.t !== "list") return listFailed();
    if (request.pass !== pass || !pass || !access) return;
    if (answer.reset) {
      confirmAgain();
      dropDirect();
      pass = {
        after: 0,
        before: null,
        head: null,
        whole: [],
        mine: [],
        seen: new Set(),
      };
      return;
    }
    listFails = 0;
    const first = pass.head === null;
    pass.head ??= answer.head;
    if (first && !pass.goesOn)
      pass.mine = pass.after === 0 ? answer.rooms : pass.whole;
    // A room that was away for one of the pages, or whose access is not the one of the first page, can miss rows.
    const { epochs } = pass;
    pass.mine = pass.mine.filter(
      (room) =>
        answer.rooms.includes(room) &&
        (!epochs || epochs[room] === access?.rooms[room]),
    );
    for (const row of answer.rows) pass.seen.add(row.key);
    // A row of these rooms that no page had is of a thread that went away, or it moved up on the way, over the head
    // of the first page. While that can be, the reading is not complete: it goes on from that head, and writes no
    // cursor yet.
    const goesOn = pass.mine.length > 0 && answer.head > pass.head;
    const end =
      answer.next === null && !goesOn
        ? { cursor: pass.head, whole: pass.mine, seen: pass.seen }
        : null;
    tx(
      {
        t: "list",
        pass,
        rows: answer.rows,
        next: answer.next,
        head: answer.head,
        ended: end !== null,
      },
      {
        op: "list",
        session: access.session,
        rev: request.rev,
        rooms: answer.rooms,
        rows: answer.rows,
        covers: first && pass.after === 0,
        end,
      },
    );
  }
  /** The rows of the rooms that this reading had whole, and that no page had. */
  const unseen = ({ seen, head, mine }: Pass) =>
    [...rows.values()]
      .filter(
        (r) =>
          r.seq > 0 &&
          r.seq <= head! &&
          !seen.has(r.key) &&
          mine.includes(roomOf(r.key)),
      )
      .map((r) => r.key);
  function listSaved(
    what: Extract<Pending<M>, { t: "list" }>,
    result: TxResult<M> | null,
  ) {
    if (!result) {
      dropPass();
      return listFailed();
    }
    const partial = access?.partial ?? [];
    const had = access?.rooms ?? {};
    adopt(
      result.access,
      (room) =>
        result.status === "ok" &&
        what.pass.mine.includes(room) &&
        // Partial before and not now, in the middle of this reading: another tab finished it first.
        (what.next === null || !partial.includes(room)),
    );
    if (!access) return;
    // The list is written, and the room is not in it.
    if (result.status === "ok" && direct && epochOf(direct.key) === undefined) {
      stopDirect();
      direct.answer = null;
      if (open === direct.key && view.status === "ready")
        show(blank(open, "loading"));
    }
    if (result.status !== "ok") {
      // The access changed while the page came: ask again, it may name a room that you lost.
      counters.denied++;
      dropPass();
      return;
    }
    for (const row of what.rows) {
      const room = roomOf(row.key);
      if (epochOf(row.key) === undefined) continue;
      // Read before the thread went, and landed after a newer reading.
      if (
        !rows.has(row.key) &&
        row.seq <= covered &&
        had[room] === access.rooms[room] &&
        !partial.includes(room) &&
        !access.partial.includes(room)
      )
        continue;
      putRow(row);
    }
    if (what.ended)
      for (const key of unseen(what.pass)) {
        forget(key);
        rows.delete(key);
      }
    what.pass.epochs ??= access.rooms;
    if (pass !== what.pass) return;
    if (what.ended) covered = Math.max(covered, pass.head!);
    if (what.next !== null) pass.before = what.next;
    else if (what.head > pass.head!)
      // Rows that moved up while the pages came have a seq over the first page's head: one more, short reading.
      pass = {
        after: pass.head!,
        before: null,
        head: null,
        whole: [],
        mine: what.ended ? [] : pass.mine,
        seen: what.ended ? new Set() : pass.seen,
        ...(what.ended ? {} : { goesOn: true, epochs: pass.epochs }),
      };
    else {
      pass = null;
      // A room that came in the middle still needs its rows.
      wantsList = listAgain || access.partial.length > 0;
      if (open && view.status === "loading" && epochOf(open) === undefined)
        show(blank(open, "unavailable"));
    }
  }

  // ---- windows ----
  const behind = (row: Row) => {
    if (row.removed) return false;
    // The open thread is on screen even when it is not saved. It is downloaded again to be saved when the store can
    // take it: the list has its row, and writes do not fail all the time.
    const unsaved =
      !row.have &&
      (wantsOlder || (row.seq > 0 && saveFails < 5)) &&
      !held.has(row.key);
    const shown =
      open === row.key && view.status === "ready" && !unsaved && !unwritten
        ? view.version
        : 0;
    const have = Math.max(row.have, row.writing, shown);
    return have === 0 || row.version > have;
  };
  const behindKey = (key: Key) => {
    const row = rows.get(key);
    return !row || behind(row);
  };
  function ask(row: Row, lane: "demand" | "background") {
    return http(
      { t: "window", key: row.key, since: row.have, limit: config.window },
      lane,
    );
  }
  /** A link to a thread that the list never had leaves nothing behind. */
  function leave() {
    if (open && rows.get(open)?.seq === 0) rows.delete(open);
  }
  function demand() {
    if (!open || !access || trouble === "credential") return;
    if (epochOf(open) === undefined) {
      // A link to a room that is not in the list (yet). The server can say by itself that you may read it.
      if (
        config.beforeList &&
        !direct &&
        view.status === "loading" &&
        !revoking.has(roomOf(open))
      )
        direct = {
          key: open,
          id: http(
            { t: "window", key: open, since: 0, limit: config.window },
            "demand",
          ),
          lists: access.lists,
          epoch: null,
          answer: null,
        };
      return;
    }
    let row = rows.get(open);
    if (!row) {
      row = newRow(unlisted(open));
      rows.set(open, row);
    }
    if (row.removed) {
      if (view.status !== "unavailable") show(blank(open, "unavailable"));
      return;
    }
    if (behind(row) && !asking(open, "demand")) {
      const coming = asking(open);
      if (row.notBefore > clock) wakeAt(row.notBefore);
      else if (coming && config.sameWindow === "join") {
        if (!hedges.size && config.hedgeMs) hedge(open);
      } else {
        ask(row, "demand");
        if (config.hedgeMs) hedge(open);
      }
    }
    if (
      wantsOlder &&
      view.status === "ready" &&
      ![...requests.values()].some((r) => r.call.t === "page") &&
      ![...pending.values()].some((p) => p.t === "page")
    ) {
      const before = view.messages[0]?.id;
      if (!view.more || before === undefined) wantsOlder = false;
      else if (row.notBefore > clock) wakeAt(row.notBefore);
      else
        http(
          {
            t: "page",
            key: open,
            before,
            ...(view.cursor ? { cursor: view.cursor } : {}),
            limit: config.window,
          },
          "demand",
        );
    }
  }
  function stopDirect() {
    const id = direct?.id;
    for (const asked of requests.keys())
      if (asked === id) {
        requests.delete(asked);
        out.push({ t: "abort", id: asked });
      }
  }
  /** What it has does not count any more. The open can ask again. */
  function dropDirect() {
    if (!direct) return;
    stopDirect();
    if (
      open === direct.key &&
      epochOf(open) === undefined &&
      view.status === "ready"
    )
      show(blank(open, "loading"));
    direct = null;
  }
  function directAnswered(id: number, answer: Answer<M>) {
    if (direct?.id !== id) return;
    const { key } = direct;
    if (answer.t === "window" && answer.kind === "whole") {
      direct.answer = answer;
      if (
        open === key &&
        epochOf(key) === undefined &&
        view.status === "loading"
      )
        show({ key, status: "ready", ...shownOf(answer)! });
    } else if (epochOf(key) !== undefined)
      // The list came first: the thread is asked again as any other.
      direct = null;
    else if (answer.t === "fail" && answer.reason === "forbidden") {
      revoke(roomOf(key));
      list();
    }
  }
  /** A list let the room in: from here on the answer is as any other. */
  function admit() {
    if (!direct || !access) return;
    const { key, answer } = direct;
    const epoch = epochOf(key);
    if (epoch === undefined) return;
    direct.epoch ??= access.lists === direct.lists + 1 ? epoch : NOT_LISTED;
    if (direct.epoch !== epoch) {
      stopDirect();
      unwritten = open === key && view.status === "ready";
      direct = null;
      return;
    }
    if (!answer) {
      // After a no there is no request, and an open asks as always.
      if (!requests.has(direct.id)) direct = null;
      return;
    }
    direct = null;
    let row = rows.get(key);
    if (!row) {
      if (open !== key) return;
      row = newRow(unlisted(key));
      rows.set(key, row);
    }
    if (row.removed || answer.version < row.version) return;
    windowCame(row, answer, epoch);
  }
  const unlisted = (key: Key): ListRow => ({
    key,
    seq: 0,
    version: 0,
    activity: 0,
    unread: false,
    waiting: false,
    snippet: null,
  });
  function hedge(key: Key) {
    hedges.set(timer(config.hedgeMs), key);
  }
  const lanes = (lane: Request["lane"]) =>
    [...requests.values()].filter((r) => r.lane === lane).length;
  /** An open waits for the network: its own request, or the background one that it joined. */
  const opening = () => lanes("demand") > 0 || (open !== null && asking(open));
  function background() {
    if (!access || !leader || !config.background) return;
    if (trouble === "credential") return;
    if (lanes("background")) return;
    if (savesNotBefore > clock) return wakeAt(savesNotBefore);
    if (backgroundNotBefore > clock) return wakeAt(backgroundNotBefore);
    if (config.whileOpening !== "continue" && opening()) return;
    if (spent >= config.trafficBytes) return;
    let best: Row | null = null,
      soonest = Infinity;
    for (const row of rows.values()) {
      if (row.key === open || row.writing || !behind(row)) continue;
      if (row.notBefore > clock) {
        soonest = Math.min(soonest, row.notBefore);
        continue;
      }
      if (best && rank(best, row) <= 0) continue;
      best = row;
    }
    if (best && fits(best)) ask(best, "background");
    else if (soonest < Infinity) wakeAt(soonest);
  }
  /** There is space, or enough of it is used by less important threads. So the background never downloads what the
   *  next eviction would throw away. */
  function fits(row: Row) {
    let free =
      config.storageBytes -
      access!.bytes -
      ((row.estimate || average) - row.bytes);
    if (free >= 0) return true;
    for (const other of rows.values())
      if (other.bytes && other.key !== open && rank(row, other) < 0) {
        free += other.bytes;
        if (free >= 0) return true;
      }
    return false;
  }
  function evict() {
    if (!access || access.bytes <= config.storageBytes) return;
    if ([...pending.values()].some((p) => p.t === "evict")) return;
    const kept = [...rows.values()]
      .filter((r) => r.bytes && r.key !== open)
      .sort(rank);
    let over = access.bytes - config.storageBytes;
    const keys: Key[] = [];
    while (over > 0 && kept.length) {
      const row = kept.pop()!;
      over -= row.bytes;
      row.have = row.bytes = 0;
      keys.push(row.key);
    }
    if (keys.length)
      tx({ t: "evict" }, { op: "evict", session: access.session, keys });
  }
  function windowAnswered(id: number, request: Request, answer: Answer<M>) {
    const call = request.call;
    if (call.t === "list") return;
    const key = call.key,
      row = rows.get(key);
    if (request.epoch === NOT_LISTED) return directAnswered(id, answer);
    // The access changed since the request: whatever it says is about another access.
    if (epochOf(key) !== request.epoch) return;
    if (answer.t === "fail") {
      if (answer.reason === "forbidden") {
        revoke(roomOf(key));
        return list();
      }
      if (answer.reason === "gone") {
        if (!row) return;
        row.removed = true;
        forget(key);
        const op: TxOp<M> = {
          op: "remove",
          key,
          grant: { session: access!.session, epoch: request.epoch },
          seq: row.seq,
        };
        return tx({ t: "remove", key, op }, op);
      }
      if (request.lane === "background")
        // The network failed, not this thread: no other thread goes out in its place.
        backgroundNotBefore = clock + backoff(backgroundFails++);
      else if (row) row.notBefore = clock + backoff(row.fails++);
      return;
    }
    if (request.lane === "background") backgroundFails = 0;
    if (!row || row.removed) return;
    const grant = { session: access!.session, epoch: request.epoch };
    if (answer.t === "page") {
      if (answer.version > row.version) row.version = answer.version;
      return tx(
        {
          t: "page",
          key,
          partial: !!answer.partial && !answer.messages.length,
        },
        { op: "page", key, grant, answer },
      );
    }
    if (answer.t !== "window") return;
    // The first answer wins; the other request for the same window has nothing to add.
    abort((r) => r.call.t === "window" && r.call.key === key);
    if (answer.version < row.version) {
      // The answer is older than the notice: it is saved as what it is, and the newer version stays missing.
      counters.stale++;
      row.notBefore = clock + backoff(row.fails++);
    } else row.fails = row.notBefore = 0;
    windowCame(row, answer, request.epoch);
  }
  const shownOf = (answer: WindowAnswer<M>) =>
    answer.kind === "whole"
      ? {
          version: answer.version,
          messages: answer.messages,
          more: answer.more,
          ...(answer.cursor ? { cursor: answer.cursor } : {}),
        }
      : null;
  function windowCame(row: Row, answer: WindowAnswer<M>, epoch: number) {
    if (row.key === open) unwritten = false;
    row.version = Math.max(row.version, answer.version);
    save(row, {
      t: "save",
      key: row.key,
      version: answer.version,
      grant: { session: access!.session, epoch },
      answer,
      shown: shownOf(answer),
    });
  }
  function save(row: Row, what: Extract<Pending<M>, { t: "save" }>) {
    const { key, grant, answer } = what;
    row.writing = Math.max(row.writing, what.version);
    tx(
      { ...what, sent: row.seq },
      {
        op: "window",
        key,
        grant,
        answer,
        row: row.seq ? pick(row) : null,
      },
    );
  }
  function saveHeld() {
    for (const [key, what] of held) {
      const row = rows.get(key);
      if (row && row.seq <= (what.sent ?? 0)) continue;
      held.delete(key);
      if (row && !row.removed && epochOf(key) === what.grant.epoch)
        save(row, what);
    }
  }
  /** The answer could not be saved: the open thread is drawn from it. */
  function showAnswer({ key, shown }: Extract<Pending<M>, { t: "save" }>) {
    const row = rows.get(key);
    if (
      open === key &&
      row &&
      !row.removed &&
      shown &&
      epochOf(key) !== undefined &&
      shown.version > view.version
    )
      show({ key, status: "ready", ...shown });
  }
  function saved(
    what: Extract<Pending<M>, { t: "save" | "page" | "read" }>,
    result: TxResult<M> | null,
  ) {
    const key = what.key;
    if (!result) {
      const row = rows.get(key);
      if (what.t === "save") {
        // Nothing was written, so the version is still missing. The open thread is drawn from the answer.
        if (row) {
          if (row.writing === what.version) row.writing = 0;
          row.notBefore = clock + backoff(row.fails++);
        }
        savesNotBefore = clock + backoff(saveFails++);
        wakeAt(savesNotBefore);
        showAnswer(what);
      } else if (row) {
        // Not readable: as if it were not saved.
        if (what.t === "read") row.have = row.bytes = 0;
        else row.notBefore = clock + backoff(row.fails++);
      }
      return;
    }
    adopt(result.access);
    if (!access) return;
    const row = rows.get(key);
    if (what.t === "save") {
      saveFails = savesNotBefore = 0;
      if (row && row.writing === what.version) row.writing = 0;
    }
    if (result.status === "denied") {
      counters.denied++;
      return list();
    }
    if (!row || row.removed || epochOf(key) === undefined) return;
    if (result.status === "gone") {
      row.removed = true;
      return forget(key);
    }
    if (result.status === "unlisted") {
      row.have = row.bytes = 0;
      row.notBefore = clock + backoff(row.fails++);
      if (what.t !== "save") return;
      showAnswer(what);
      // The store does not have the row that this tab knew: the thread went away, or it moved while a list was read.
      if (what.sent) wantsLoad = true;
      held.set(key, what);
      return list();
    }
    const window = result.window ?? null;
    row.have = window?.version ?? 0;
    row.bytes = window?.bytes ?? 0;
    if (window) {
      row.estimate = window.bytes;
      average = average * 0.9 + window.bytes * 0.1;
      if (window.version >= row.version)
        Object.assign(row, withSnippet(row, window, config));
      if (open === key && window.version >= view.version)
        show({
          key,
          status: "ready",
          version: window.version,
          messages: window.messages,
          more: window.more,
          ...(window.cursor ? { cursor: window.cursor } : {}),
          ...(what.t === "page" && what.partial ? { partial: true } : {}),
        });
    }
    if (what.t === "page" && result.status === "ok") wantsOlder = false;
    if (what.t !== "read" && result.status === "ok" && window)
      out.push({
        t: "peer",
        note: {
          t: "saved",
          session: access.session,
          key,
          version: window.version,
          bytes: window.bytes,
        },
      });
  }
  function readOpen() {
    if (!open || !access || epochOf(open) === undefined) return;
    if ([...pending.values()].some((p) => p.t === "read" && p.key === open))
      return;
    tx(
      { t: "read", key: open },
      { op: "read", session: access.session, key: open },
    );
  }
  /** What the store has, whole: at the start, when the tab wakes up, and when another tab changed the access. */
  function loaded(result: TxResult<M>) {
    if (result.status !== "ok") {
      signedOut();
      return;
    }
    wantsLoad = false;
    adopt(result.access, () => true);
    // The rows are the store's again: a thread that is still here can be saved now.
    for (const what of held.values()) what.sent = 0;
    if (!access) return;
    covered = Math.max(covered, access.cursor);
    // The tab that let the room in may stop before it lists it.
    if (access.partial.length) list();
    const before = rows;
    rows = new Map();
    for (const row of result.rows ?? [])
      if (epochOf(row.key) !== undefined) rows.set(row.key, newRow(row));
    for (const [key, old] of before) {
      if (epochOf(key) === undefined) continue;
      const row = rows.get(key);
      // The store's list is complete up to the cursor: under it, what the store says wins, also "no such thread".
      const listed =
        old.seq > 0 &&
        old.seq <= access.cursor &&
        !access.partial.includes(roomOf(key));
      if (!row && listed) {
        if (open === key) show(blank(key, "loading"));
        continue;
      }
      const best = row && (listed || row.seq > old.seq) ? row : old;
      // This tab may know a newer version than the row that was saved.
      const newest = row && row.version >= old.version ? row : old;
      rows.set(key, {
        ...old,
        ...pick(best),
        ...(best.removed
          ? {}
          : { version: newest.version, snippet: newest.snippet }),
        have: 0,
        bytes: 0,
      });
    }
    for (const { key, version, bytes } of result.index ?? []) {
      const row = rows.get(key);
      if (row) {
        row.have = version;
        row.bytes = row.estimate = bytes;
      }
    }
    if (open && view.status !== "ready") readOpen();
  }
  const pick = (row: ListRow): ListRow => ({
    key: row.key,
    seq: row.seq,
    version: row.version,
    activity: row.activity,
    unread: row.unread,
    waiting: row.waiting,
    snippet: row.snippet,
    ...(row.removed ? { removed: true } : {}),
  });

  function step(input: Input<M>) {
    switch (input.t) {
      case "login":
        if (account === input.account) return;
        if (account) signedOut();
        account = input.account;
        spent = 0;
        tx(
          { t: "open-session", account },
          { op: "boot", account: input.account },
        );
        return;
      case "logout": {
        const session = access?.session;
        signedOut();
        if (session !== undefined)
          tx({ t: "wipe", session }, { op: "wipe", session });
        return;
      }
      case "leader":
        leader = input.on;
        return;
      case "open": {
        if (open === input.key) return;
        const left = open;
        unwritten = false;
        leave();
        stopDirect();
        direct = null;
        open = input.key;
        wantsOlder = false;
        hedges.clear();
        if (left && config.abortOnLeave)
          abort(
            (r) =>
              r.lane === "demand" && r.call.t !== "list" && r.call.key === left,
          );
        // From here on an open waits. Only what it needs stays on the network.
        if (config.whileOpening === "abort" && behindKey(open))
          abort(
            (r) =>
              r.lane === "background" &&
              r.call.t === "window" &&
              r.call.key !== open,
          );
        const row = rows.get(open);
        show(blank(open, row?.removed ? "unavailable" : "loading"));
        if (!row) list();
        if (row) row.notBefore = 0;
        if (config.confirmMs !== null) {
          const last = confirmed.get(roomOf(open));
          if (!last || last.id < confirmFrom) list();
          else if (clock - last.at > config.confirmMs) {
            confirmed.delete(roomOf(open));
            list();
          }
        }
        if (asking(open)) counters.joined++;
        readOpen();
        return;
      }
      case "close":
        if (open && config.abortOnLeave) abort((r) => r.lane === "demand");
        leave();
        stopDirect();
        direct = null;
        unwritten = false;
        open = null;
        wantsOlder = false;
        show(blank(null, "none"));
        return;
      case "older":
        wantsOlder = true;
        return;
      case "resume":
        if (!access) return;
        // The copy may belong to an access that ended while this tab slept: hide it until the store says.
        if (open) show(blank(open, "loading"));
        stopDirect();
        direct = null;
        unwritten = false;
        tx({ t: "load" }, { op: "load", session: access.session });
        trouble = null;
        confirmAgain();
        pass = null;
        abort((r) => r.lane === "list");
        listNotBefore = 0;
        return list();
      case "notice": {
        const notice = input.notice;
        if (!access) {
          if (notice.t === "access" && !notice.allowed) early.add(notice.room);
          return;
        }
        if (notice.t === "access") {
          // A loss counts at once. A gain is only a hint: the list decides.
          if (!notice.allowed) revoke(notice.room);
          return list();
        }
        const { row } = notice;
        if (epochOf(row.key) === undefined) return list();
        if (
          !rows.has(row.key) &&
          row.seq <= covered &&
          !access.partial.includes(roomOf(row.key))
        )
          // A late notice about a thread that the list, read after it, does not have.
          return;
        const had = rows.get(row.key)?.removed;
        putRow(row);
        const now = rows.get(row.key)!;
        if (now.removed && !had) {
          const op: TxOp<M> = {
            op: "remove",
            key: row.key,
            grant: { session: access.session, epoch: epochOf(row.key)! },
            seq: now.seq,
          };
          tx({ t: "remove", key: row.key, op }, op);
        }
        return;
      }
      case "answer": {
        const request = requests.get(input.id);
        // An aborted request has a cost too (its answer comes with no messages).
        if (input.lane === "background") spent += input.bytes;
        if (!request || !access) return;
        requests.delete(input.id);
        const { answer } = input;
        if (answer.t === "fail") {
          if (answer.reason === "credential") return credentialEnded();
          if (answer.reason === "network") trouble = "offline";
        } else {
          trouble = null;
          for (const room of answer.t === "list"
            ? answer.rooms
            : [roomOf(answer.key)])
            confirm(input.id, room, request.at);
        }
        if (request.call.t === "list") listed(request, input.answer);
        else windowAnswered(input.id, request, input.answer);
        return;
      }
      case "tx": {
        const what = pending.get(input.id);
        if (!what) return;
        pending.delete(input.id);
        const result = input.result;
        switch (what.t) {
          case "open-session":
            if (account !== what.account || access) {
              // Signed out before the copy opened: it still has to go.
              if (!account && result)
                tx(
                  { t: "wipe", session: result.access.session },
                  { op: "wipe", session: result.access.session },
                );
              return;
            }
            if (!result) return tx(what, { op: "boot", account: what.account });
            access = result.access;
            loaded(result);
            for (const room of early) revoke(room);
            early.clear();
            return list();
          case "wipe":
            // The copy must go: try again until it is written.
            if (!result) {
              // Another sign-in clears it by itself.
              if (!account) tx(what, { op: "wipe", session: what.session });
            } else out.push({ t: "peer", note: { t: "access" } });
            return;
          case "load":
            if (!access) return;
            if (!result)
              return tx(what, { op: "load", session: access.session });
            return loaded(result);
          case "list": {
            const rev = access?.rev;
            listSaved(what, result);
            if (access && access.rev !== rev)
              out.push({ t: "peer", note: { t: "access" } });
            return;
          }
          case "revoke":
          case "remove":
            if (!result) return tx(what, what.op);
            if (what.t === "revoke") revoking.delete(what.room);
            else if (access)
              out.push({
                t: "peer",
                note: { t: "gone", session: access.session, key: what.key },
              });
            adopt(result.access);
            if (what.t === "revoke") {
              // Another tab has it again, under a newer access: its rows are in the store.
              if (access && what.room in access.rooms) wantsLoad = true;
              out.push({ t: "peer", note: { t: "access" } });
            }
            return;
          case "evict":
            if (result) adopt(result.access);
            else if (access)
              // Not written: learn again what is saved.
              tx({ t: "load" }, { op: "load", session: access.session });
            return;
          default:
            return saved(what, result);
        }
      }
      case "timer": {
        if (wake?.id === input.id) wake = null;
        const key = hedges.get(input.id);
        if (key === undefined) return;
        hedges.delete(input.id);
        const row = rows.get(key);
        if (key === open && row && behind(row) && asking(key)) {
          counters.hedged++;
          ask(row, "demand");
        }
        return;
      }
      case "peer": {
        const { note } = input;
        if (!access) return;
        if (note.t === "access")
          return tx({ t: "load" }, { op: "load", session: access.session });
        const row = rows.get(note.key);
        if (note.t === "gone") {
          if (note.session === access.session && row) {
            row.removed = true;
            forget(note.key);
          }
          return;
        }
        if (note.session !== access.session || !row || row.removed) return;
        if (note.version > row.have) {
          access = {
            ...access,
            bytes: access.bytes + note.bytes - row.bytes,
          };
          row.have = note.version;
          row.bytes = row.estimate = note.bytes;
        }
        if (open === note.key && note.version >= view.version) readOpen();
        return;
      }
    }
  }
  return {
    handle(input: Input<M>, now: number): Effect<M>[] {
      out = [];
      clock = Math.max(clock, now);
      step(input);
      admit();
      saveHeld();
      if (wantsLoad && access) {
        wantsLoad = false;
        tx({ t: "load" }, { op: "load", session: access.session });
      }
      listMore();
      demand();
      background();
      evict();
      draw();
      return out;
    },
    view: () => screen(),
    /** The server said, since the last wake-up, that you can read the room. */
    confirmed: (room: string) => (confirmed.get(room)?.id ?? -1) >= confirmFrom,
    /** For tests and measures: never for the screen. */
    inspect: () => ({
      access,
      account,
      rows: rows as ReadonlyMap<Key, Row>,
      open,
      requests: requests as ReadonlyMap<number, Request>,
      pending: pending as ReadonlyMap<number, Pending<M>>,
      spent,
      counters,
      idle: !requests.size && !pending.size && !wake && !(access && wantsList),
    }),
    tier: (key: Key) => {
      const row = rows.get(key) as Ranked | undefined;
      return row ? tierOf(row) : 0;
    },
  };
}
export type Core<M extends { id: number }> = ReturnType<typeof createCore<M>>;
