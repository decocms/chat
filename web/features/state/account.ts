import { issueOf } from "../snackbar/errors";
import { computed, createCell, type Reading } from "../../lib/cell.svelte";
import { createEvent, type Occurrence } from "../../lib/event";
import { keepEqual } from "../../lib/keep";
import type { AgentGrantsResult, MeResult } from "../../../shared/schemas";
import type { HomeApi } from "../home/api";
import { HomeFailure } from "../home/api";
import { authClock, createAuthOwner, type AuthClock } from "../auth/owner";
import type { PresenceUpdate } from "../home/connection";
import { optimisticWaits, type OptimisticWaits } from "../waits/optimistic";
import type { Conversation, Facts } from "../../../shared/state/types";
import {
  conversationKey,
  needsYouCounts,
  threadNeedsYou,
  withoutHidden,
  type NeedsYouCounts,
} from "../../../shared/state/facts";
import { CONFIRM_MS } from "../../../shared/sendMetrics";
const ENSURE_MAX_AGE = 60_000;
/** After an /api/me answer, "me" pokes wait this long before the next read (they only mark it due). A busy room pokes
 *  every person several times a second, and each read after a poke is a new uncached run of the server's `meFor` (D1
 *  incident of 2026-12-21): the tab read again as soon as the previous answer came. Now a burst of pokes is one read
 *  per ME_GAP_MS at most. An explicit refresh (start, back on screen, a reconnect) does not wait. */
export const ME_GAP_MS = 1_500;
/** The counts without the conversations that an intent read (red 0): their u wait may be outside the capped waits. */
function readCounts(
  counts: NeedsYouCounts,
  changed: ReadonlyMap<string, Conversation>,
): NeedsYouCounts {
  const out: NeedsYouCounts = {};
  for (const [room, threads] of Object.entries(counts))
    for (const [thread, n] of Object.entries(threads))
      if (changed.get(conversationKey(room, thread))?.red !== 0)
        (out[room] ??= {})[thread] = n;
  return out;
}
const fixed = <T>(value: T): Reading<T> => ({
  current: value,
  peek: () => value,
});
const NO_FACTS = fixed<Facts>({
  rooms: new Map(),
  folders: [],
  conversations: new Map(),
});
const NO_CHANGES: ReadonlyMap<string, Conversation> = new Map();
const NO_WAITS: MeResult["waits"] = [];
const NO_COUNTS: NeedsYouCounts = {};
/** /api/me's own counts (shared/state/facts.ts); an answer from before them: counted from its waits. */
const countsOf = (me: MeResult | null): NeedsYouCounts =>
  me ? (me.counts ?? needsYouCounts(me.waits)) : NO_COUNTS;
/** What finds the same thing in the next /api/me: a room or a folder by its id, a wait by its room and its ref. */
const partKey = (item: unknown) => {
  if (typeof item !== "object" || item === null) return undefined;
  const { id, book_id, ref } = item as Record<string, unknown>;
  return ref !== undefined
    ? `${String(book_id)}/${String(ref)}`
    : id !== undefined
      ? String(id)
      : undefined;
};
/** Who is signed in on this page. `revision` moves when another account takes the page, and at sign-out. */
export type PersonalIdentity = { account: string | null; revision: number };
export type PersonalInvalidation =
  { kind: "account" } | { kind: "agents"; book?: string };
/** Account cache survives page changes. Page activation owns drafts' async effects, never the canonical cache.
 *
 * What it knows is in cells: the server's copy (`server`) and its own state (`base`). What it shows (`state`, `me`) is
 * made from them, the waits overlay and the state module where it is read, so a change of any of them is in the next
 * read. Who must act when something happened hears it: `identified`, `answered`, `followed`. They, and every callback in
 * `options`, run when all of the above has the news. */
export function createPersonalSession(
  api: HomeApi,
  options: {
    clock?: AuthClock;
    onIdentityChange?: () => void;
    onUnauthorized?: () => void;
    onVersion?: (version: string) => void;
    /** What you resolved and the server did not confirm yet (waits/optimistic.ts). */
    waits?: OptimisticWaits;
    /** The conversations that the state module's intents changed (state/index.ts `changes`): what you read a moment
     *  ago. `me`'s waits and counts draw them. */
    changes?: Reading<ReadonlyMap<string, Conversation>>;
    /** The state module's facts as drawn (state/index.ts `drawn`): the views read every red number from them
     *  (shared/state/select.ts `badge`), through the session that they already hold. */
    facts?: Reading<Facts>;
    /** New activity in (room, thread) a moment ago: you sent a message there, or an alert said so. The state module
     *  draws it (intents.ts `sent`, `arrived`): the row goes to the top of every list at once. */
    activity?: (kind: "sent" | "arrived", room: string, thread: string) => void;
    /** The server's copy changed: an answer, the account's saved copy (`saved`), or none. The state module takes it
     *  here, before anyone else hears of it. */
    onServer?: (me: MeResult | null, saved: boolean) => void;
    /** Who of your DM contacts has the app open changed. */
    onPresence?: (online: Readonly<Record<string, boolean>>) => void;
    /** Each /api/me answer as it came (the account's saved copy, state/accountCache.ts). */
    onMe?: (me: MeResult) => void;
  } = {},
) {
  const clock = options.clock ?? authClock;
  const overlay = options.waits ?? optimisticWaits;
  let completeCounts = false;
  const facts = options.facts ?? NO_FACTS;
  /** /api/me as it came, before anything is drawn over it: the state module's copy (services.ts). */
  const server = createCell<MeResult | null>(null);
  /** A preference that you saved after that answer: drawn until the next one. */
  const saved = createCell<Pick<MeResult, "notification_level"> | null>(null);
  const base = createCell({
    agents: null as AgentGrantsResult | null,
    loading: false,
    error: "",
    updateAvailable: false,
    identityRevision: 0,
    /** `me` is the account's saved copy (seed), not an /api/me answer yet. */
    fromCopy: false,
    now: Date.now(),
    /** Your DM contacts who have the app open, by email (the person socket's {t:"presence"}). */
    online: {} as Record<string, boolean>,
  });
  const draft = createCell({
    create: "",
    unknown: null as null | { roomId: string; names: string[] },
  });
  /** What the intents changed; the same empty map while no intent draws. The module makes a new one at each event of the
   *  open room, and `me` must not be a new object for each: the room draws again with it. */
  const changed = computed(() => {
    const now = options.changes?.current;
    return now?.size ? now : NO_CHANGES;
  });
  /** The waits and the counts as drawn: without what you resolved or read a moment ago. */
  const attention = computed(() => {
    const all = server.current?.waits ?? NO_WAITS,
      now = changed.current;
    const shown = overlay.apply(all),
      kept = shown.filter(
        (wait) =>
          now
            .get(conversationKey(wait.book_id, wait.thread))
            ?.asks.includes(wait) ?? true,
      );
    // The server's own list while nothing of it is hidden.
    const waits = kept.length === shown.length ? shown : kept;
    const counts = withoutHidden(countsOf(server.current), all, waits);
    return {
      waits,
      counts: overlay.applyCounts(now.size ? readCounts(counts, now) : counts),
    };
  });
  /** The rooms as drawn (the state module's facts: a star, a rename, a drop on the rail a moment ago, the open room's
   *  newer title). The same array while no room in it changed, for the same reason as `changed`. */
  let lastBooks: MeResult["books"] = [];
  const books = computed(() => {
    const own = server.current?.books ?? [];
    if (!options.facts) return own;
    const { rooms } = facts.current;
    const drawn = own.map((book) => rooms.get(book.id) ?? book);
    const same = (list: MeResult["books"]) =>
      list.length === drawn.length &&
      list.every((book, index) => book === drawn[index]);
    return (lastBooks = same(own) ? own : same(lastBooks) ? lastBooks : drawn);
  });
  const folders = computed(() => {
    const own = server.current?.folders;
    if (!options.facts) return own;
    const { rooms, folders } = facts.current;
    return rooms.size && folders !== (own ?? []) ? folders : own;
  });
  const me = computed<MeResult | null>(() =>
    server.current
      ? {
          ...server.current,
          ...saved.current,
          ...attention.current,
          books: books.current,
          folders: folders.current,
        }
      : null,
  );
  const state = computed(() => ({ ...base.current, me: me.current }));
  /** Another person, or nobody, is signed in on this page. */
  const identified = createEvent<PersonalIdentity>();
  /** The server's copy changed: an answer, the saved copy, or none. `state` draws it already. */
  const answered = createEvent<MeResult | null>();
  /** You follow a thread of this room now, or do not any more: the server's lists of it changed. */
  const followed = createEvent<string>();
  let identity: string | null = null;
  /** `server` is the account's saved copy (seed), not an /api/me answer yet. */
  let copy = false;
  let active = true,
    inflight = false,
    dirty = false,
    epoch = 0,
    request = 0,
    controller: AbortController | null = null,
    deadline: unknown | null = null,
    refreshTimer: unknown | null = null,
    // ME_GAP_MS after the last answer: a poke marks the read due, and this timer runs it.
    cooling: unknown | null = null,
    clockTimer: unknown | null = null,
    // The person socket is open: it tells this session when /api/me changes, so a page change need not ask.
    pushed = false,
    // When the last /api/me answer came. A socket can look open after sleep or a network change and deliver
    // nothing until it closes, so ensure() still fetches when the answer is older than ENSURE_MAX_AGE.
    loadedAt = 0;
  overlay.source(() => server.peek()?.waits ?? NO_WAITS);
  const identityNow = (): PersonalIdentity => ({
    account: server.peek()?.email ?? null,
    revision: base.peek().identityRevision,
  });
  let told = identityNow();
  /** The session has it all: the state module takes the server's copy, then the others hear, in this order. */
  function tellServer() {
    options.onServer?.(server.peek(), copy);
    // Another account clears what the state module has, and presence can come before the first answer.
    options.onPresence?.(base.peek().online);
    const now = identityNow();
    if (now.account !== told.account || now.revision !== told.revision) {
      told = now;
      identified.tell(now);
    }
    answered.tell(server.peek());
  }
  function setOnline(online: Record<string, boolean>) {
    base.update((s) => ({ ...s, online }));
    options.onPresence?.(online);
  }
  const agentsOwner = createAuthOwner(clock);
  let agentsPromise: Promise<boolean> | undefined;
  let agentsInflight = false,
    agentsDirty = false,
    agentsEpoch = 0,
    agentsRequest = 0;
  let agentsTimer: unknown | null = null;
  /** The backstop of the conversations an alert drew (alerted): a read of /api/me without waiting for a poke. */
  let arrivedTimer: unknown | null = null;
  // Keep the deadline. Even after confirmation a local read can lose its poke.
  let singleAlert: {
    room: string;
    thread: string;
    readRevision: number;
    confirmed: boolean;
  } | null = null;
  const clear = (handle: unknown | null) => {
    if (handle !== null) clock.cancel(handle);
  };
  /** Nothing of the account that was here is left; then the others hear. */
  function forget(error: string) {
    server.set(null);
    saved.set(null);
    base.update((s) => ({
      ...s,
      identityRevision: s.identityRevision + 1,
      agents: null,
      loading: false,
      error,
    }));
    setOnline({});
    tellServer();
  }
  function acceptIdentity(email: string, fromRoom = true) {
    if (!active || identity === email) return false;
    const changed = identity !== null;
    identity = email;
    agentsOwner.cancel();
    agentsRequest++;
    agentsEpoch++;
    agentsInflight = agentsDirty = false;
    agentsPromise = undefined;
    clear(agentsTimer);
    agentsTimer = null;
    // The first authenticated room state also fences a Me request whose account
    // was unknown when it began. A later result may belong to a replaced cookie.
    if (changed || (fromRoom && inflight)) {
      epoch++;
      request++;
      inflight = false;
      dirty = false;
      controller?.abort();
      controller = null;
      clear(deadline);
      clear(refreshTimer);
      clear(cooling);
      deadline = refreshTimer = cooling = null;
    }
    if (changed) {
      singleAlert = null;
      draft.set({ create: "", unknown: null });
      completeCounts = false;
      overlay.clear();
      forget("");
      options.onIdentityChange?.();
    } else base.update((s) => ({ ...s, agents: null }));
    if (fromRoom) void refresh();
    return changed;
  }
  function tick() {
    clear(clockTimer);
    if (!active) return;
    base.update((s) => ({ ...s, now: Date.now() }));
    const now = Date.now(),
      next = Math.min(
        60_000,
        ...(me.peek()?.books ?? [])
          .map((room) => (room.busy_until ?? 0) - now)
          .filter((ms) => ms > 0),
      );
    clockTimer = clock.schedule(tick, Math.max(100, next));
  }
  function invalidated() {
    if (!active) return;
    epoch++;
    if (singleAlert?.confirmed) singleAlert = null;
    dirty = true;
    if (refreshTimer === null && cooling === null) scheduleRefresh(false);
  }
  function scheduleRefresh(recovering: boolean) {
    const handle = clock.schedule(() => {
      if (refreshTimer !== handle) return;
      refreshTimer = null;
      void readMe(recovering);
    }, 600);
    refreshTimer = handle;
  }
  function refresh() {
    return readMe(false);
  }
  async function readMe(recovering: boolean) {
    if (!active) return;
    if (inflight) return;
    clear(refreshTimer);
    refreshTimer = null;
    inflight = true;
    dirty = false;
    const ticket = ++request,
      started = epoch,
      mark = overlay.mark();
    controller = new AbortController();
    const signal = controller.signal;
    base.update((s) => ({
      ...s,
      loading: true,
      error: recovering ? "unconfirmed" : "",
    }));
    deadline = clock.schedule(() => {
      if (!active || ticket !== request) return;
      request++;
      inflight = false;
      controller?.abort();
      controller = null;
      deadline = null;
      // Give the aborted transport time to close before reading again. A manual retry can cancel this timer.
      if (dirty && server.peek()) {
        clear(refreshTimer);
        scheduleRefresh(true);
      }
      base.update((s) => ({ ...s, loading: false, error: "unconfirmed" }));
    }, 20_000);
    try {
      const next = await api.me(signal);
      if (!active || ticket !== request) return;
      if (started === epoch) {
        loadedAt = Date.now();
        acceptIdentity(next.email, false);
        // An unrelated poke can also remove the guess. Require a fresh positive count.
        if (
          singleAlert &&
          overlay.hasArmedArrival(singleAlert.room, singleAlert.thread) &&
          !next.cached &&
          next.counts?.[singleAlert.room]?.[singleAlert.thread] === 1
        )
          singleAlert.confirmed = true;
        else singleAlert = null;
        completeCounts = !!next.counts && !next.cached;
        overlay.settleArrived(countsOf(next));
        overlay.sync(mark);
        // What the answer did not change keeps its object, so what draws it does not run again. After the saved copy the
        // whole is always new: the same facts are the server's now.
        const was = server.peek(),
          kept = keepEqual(was, next, partKey);
        server.set(copy && kept === was ? { ...kept } : kept);
        copy = false;
        saved.set(null);
        base.update((s) => ({
          ...s,
          fromCopy: false,
          loading: false,
          error: "",
        }));
        tellServer();
        options.onVersion?.(next.v);
        options.onMe?.(next);
        tick();
      }
    } catch (error) {
      if (active && ticket === request) {
        base.update((s) => ({
          ...s,
          loading: false,
          error: issueOf(error, "network"),
        }));
        if (error instanceof HomeFailure && error.status === 401)
          options.onUnauthorized?.();
      }
    } finally {
      if (active && ticket === request) {
        clear(deadline);
        deadline = null;
        controller = null;
        inflight = false;
        // Not at once: the pokes that came during the read, and the ones in the next ME_GAP_MS, are one read.
        clear(cooling);
        cooling = clock.schedule(() => {
          cooling = null;
          if (active && !inflight && (dirty || started !== epoch))
            void readMe(recovering);
        }, ME_GAP_MS);
      }
    }
  }
  function readAgents(
    read: (signal: AbortSignal) => Promise<AgentGrantsResult> = api.agents,
    onFresh?: (agents: AgentGrantsResult) => void,
  ) {
    if (!active) return;
    if (agentsInflight) return agentsPromise;
    clear(agentsTimer);
    agentsTimer = null;
    agentsInflight = true;
    agentsDirty = false;
    const ticket = ++agentsRequest,
      started = agentsEpoch;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (!active || ticket !== agentsRequest) return;
      agentsInflight = false;
      if (agentsDirty || started !== agentsEpoch) void readAgents();
    };
    const job = agentsOwner.run(
      read,
      (agents) => {
        if (active && ticket === agentsRequest && started === agentsEpoch) {
          base.update((s) => ({ ...s, agents }));
          onFresh?.(agents);
        }
        finish();
      },
      finish,
    );
    agentsPromise = job;
    void job.finally(() => {
      if (ticket === agentsRequest) agentsPromise = undefined;
    });
    return job;
  }
  function refreshAgents(
    read?: (signal: AbortSignal) => Promise<AgentGrantsResult>,
    onFresh?: (agents: AgentGrantsResult) => void,
  ) {
    if (!active) return;
    agentsEpoch++;
    agentsDirty = true;
    clear(agentsTimer);
    agentsTimer = null;
    return readAgents(read, onFresh);
  }
  function dispose() {
    active = false;
    epoch++;
    request++;
    controller?.abort();
    clear(deadline);
    clear(refreshTimer);
    clear(cooling);
    clear(clockTimer);
    clear(agentsTimer);
    clear(arrivedTimer);
    agentsRequest++;
    agentsPromise = undefined;
    agentsOwner.dispose();
  }
  return {
    state,
    server: server as Reading<MeResult | null>,
    facts,
    draft: draft as Reading<ReturnType<typeof draft.peek>>,
    identity: identityNow,
    identified: identified as Occurrence<PersonalIdentity>,
    answered: answered as Occurrence<MeResult | null>,
    followed: followed as Occurrence<string>,
    api,
    refresh,
    /** Fetch /api/me unless the person socket will say that it changed and the data is recent. */
    ensure() {
      if (
        active &&
        !(pushed && server.peek() && Date.now() - loadedAt < ENSURE_MAX_AGE)
      )
        void refresh();
    },
    /** Called by the personal channel when its socket opens or closes. */
    setPushed(value: boolean) {
      pushed = active && value;
    },
    acceptIdentity,
    /** The account's saved copy of /api/me (state/accountCache.ts), drawn before the first answer: the lists, the
     *  rows and the badges show at once, and the answer replaces it. Only before any answer; an answer for another
     *  account replaces the identity and clears it (acceptIdentity). */
    /** `server` is the account's saved copy, not an /api/me answer yet. */
    fromCopy: () => copy,
    seed(value: MeResult) {
      if (
        !active ||
        loadedAt ||
        server.peek() ||
        (identity && identity !== value.email)
      )
        return false;
      identity = value.email;
      copy = true;
      completeCounts = false;
      server.set(value);
      base.update((s) => ({ ...s, fromCopy: true }));
      tellServer();
      tick();
      return true;
    },
    invalidate: invalidated,
    /** The next /api/me answer. After `ms` with none, the last one that came (null: none, or only the saved copy). */
    nextAnswer(ms: number) {
      return new Promise<MeResult | null>((found) => {
        const done = (me: MeResult | null) => {
          clear(late);
          stop();
          found(me);
        };
        const late = clock.schedule(
          () => done(copy ? null : server.peek()),
          ms,
        );
        // The saved copy (seed) is no answer.
        const stop = answered.on((me) => {
          if (me && !copy) done(me);
        });
      });
    },
    savedNotificationLevel(level: NonNullable<MeResult["notification_level"]>) {
      if (!active || !server.peek()) return;
      // Fence a /api/me request that started before this account preference was saved.
      invalidated();
      saved.set({ notification_level: level });
    },
    /** `me` as drawn. Its readers do not run again for the rest of `state` (a read that goes, the clock). */
    me,
    /** `me` as drawn, for code that only looks. */
    peek: me.peek,
    /** The room's follow changed (the data flow or the person socket says so). */
    follows(room: string) {
      if (active) followed.tell(room);
    },
    updateAvailable(value: boolean) {
      if (active) base.update((s) => ({ ...s, updateAvailable: value }));
    },
    /** You sent a message in (room, thread) (composer/drafts.ts `onsent`, when it shows in the thread, before the room
     *  answers): it goes to the top of the DM list and the Inbox at once, as an alert's does. No red number: it is
     *  yours. A send that fails keeps the place until the server's copies have newer activity, or CONFIRM_MS. */
    sent(room: string, thread: string) {
      if (active) options.activity?.("sent", room, thread);
    },
    /** An alert said the conversation (room, thread) is unread for you now (src/book.ts pingUnread): its red number
     *  shows at once, with the chime, not after the "me" poke, the debounce and /api/me. The next /api/me after a
     *  "me" poke replaces it; without a poke, a read after CONFIRM_MS does. */
    alerted(room: string, thread: string) {
      if (!active) return;
      // The same tick moves the conversation to the top: the DM list (rooms by updated_at) and the Inbox (threads by
      // ts) sort it as the newest now, not when /api/me and the Inbox's threads read it seconds later.
      options.activity?.("arrived", room, thread);
      singleAlert = null;
      if (threadNeedsYou(countsOf(server.peek()), room, thread)) return;
      const readRevision = overlay.readRevision();
      overlay.arrive(room, thread);
      if (arrivedTimer === null) {
        if (completeCounts)
          singleAlert = { room, thread, readRevision, confirmed: false };
        arrivedTimer = clock.schedule(() => {
          arrivedTimer = null;
          const confirmed =
            singleAlert?.confirmed &&
            singleAlert.readRevision === overlay.readRevision();
          singleAlert = null;
          if (confirmed) return;
          overlay.armArrived();
          invalidated();
        }, CONFIRM_MS);
      }
    },
    observe(event: PersonalInvalidation) {
      if (!active) return;
      if (event.kind === "account") {
        // The u row is written before the poke: the read it brings counts what arrived before it.
        overlay.armArrived();
        invalidated();
      } else {
        agentsEpoch++;
        agentsDirty = true;
        if (agentsTimer === null)
          agentsTimer = clock.schedule(() => {
            agentsTimer = null;
            void readAgents();
          }, 600);
      }
    },
    refreshAgents,
    loadAgents: readAgents,
    /** The person socket's presence: a full list replaces what was known, a change patches it. */
    presence(update: PresenceUpdate) {
      if (!active) return;
      const online = update.all ? {} : { ...base.peek().online };
      for (const person of update.people)
        if (person.online) online[person.email] = true;
        else delete online[person.email];
      setOnline(online);
    },
    editCreate(create: string) {
      if (active) draft.update((s) => ({ ...s, create }));
    },
    notice(roomId: string, names: string[]) {
      if (active) draft.update((s) => ({ ...s, unknown: { roomId, names } }));
    },
    clearNotice() {
      if (active) draft.update((s) => ({ ...s, unknown: null }));
    },
    start() {
      if (active) {
        tick();
        void refresh();
      }
    },
    /** A known global session refusal is terminal for this document's owner.
     * Clear canonical private data/drafts as well as fencing pending reads. */
    revoke() {
      if (!active) return;
      dispose();
      identity = null;
      draft.set({ create: "", unknown: null });
      forget("unauthorized");
      options.onIdentityChange?.();
    },
    dispose,
  };
}
export type PersonalSession = ReturnType<typeof createPersonalSession>;
