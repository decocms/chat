import { issueOf } from "../snackbar/errors";
import { get, readable, writable, type Readable } from "svelte/store";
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
const NO_FACTS: Readable<Facts> = readable({
  rooms: new Map(),
  folders: [],
  conversations: new Map(),
});
export type PersonalInvalidation =
  { kind: "account" } | { kind: "agents"; book?: string };
/** Account cache survives page changes. Page activation owns drafts' async effects, never the canonical cache. */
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
    changes?: Readable<ReadonlyMap<string, Conversation>>;
    /** The state module's facts as drawn (state/index.ts `drawn`): the views read every red number from them
     *  (shared/state/select.ts `badge`), through the session that they already hold. */
    facts?: Readable<Facts>;
    /** New activity in (room, thread) a moment ago: you sent a message there, or an alert said so. The state module
     *  draws it (intents.ts `sent`, `arrived`): the row goes to the top of every list at once. */
    activity?: (kind: "sent" | "arrived", room: string, thread: string) => void;
    /** Each /api/me answer as it came (the account's saved copy, state/accountCache.ts). */
    onMe?: (me: MeResult) => void;
  } = {},
) {
  const clock = options.clock ?? authClock;
  const overlay = options.waits ?? optimisticWaits;
  /** /api/me's own waits; `state.me.waits` is them without the ones you resolved a moment ago. */
  let serverWaits: MeResult["waits"] = [];
  /** /api/me's own counts (shared/state/facts.ts); a cache from before them: counted from its waits. */
  let serverCounts: NeedsYouCounts = {};
  let completeCounts = false;
  const changes: Readable<ReadonlyMap<string, Conversation>> =
    options.changes ?? readable(new Map());
  const facts = options.facts ?? NO_FACTS;
  /** The rooms and the rail's folders as drawn (the state module's facts: a star, a rename, a drop on the rail a moment
   *  ago, the open room's newer title). The same arrays when nothing is drawn over them. */
  const drawnRooms = (me: MeResult) => {
    if (!options.facts) return { books: me.books, folders: me.folders };
    const value = get(facts);
    let changed = false;
    const books = me.books.map((book) => {
      const now = value.rooms.get(book.id);
      if (!now || now === book) return book;
      changed = true;
      return now;
    });
    const folders =
      value.rooms.size && value.folders !== (me.folders ?? [])
        ? value.folders
        : me.folders;
    return { books: changed ? books : me.books, folders };
  };
  /** The waits and the counts as drawn: without what you resolved or read a moment ago. */
  const drawn = () => {
    const changed = get(changes);
    const waits = overlay
      .apply(serverWaits)
      .filter(
        (wait) =>
          changed
            .get(conversationKey(wait.book_id, wait.thread))
            ?.asks.includes(wait) ?? true,
      );
    const counts = withoutHidden(serverCounts, serverWaits, waits);
    return {
      waits,
      counts: overlay.applyCounts(
        changed.size ? readCounts(counts, changed) : counts,
      ),
    };
  };
  /** /api/me as it came, before anything is drawn over it: the state module's copy (services.ts). */
  const server = writable<MeResult | null>(null);
  const state = writable({
    me: null as MeResult | null,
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
  const followingProjected = writable<{ book: string } | null>(null);
  const draft = writable({
    create: "",
    unknown: null as null | { roomId: string; names: string[] },
  });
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
  overlay.source(() => serverWaits);
  const redraw = () => {
    if (!active) return;
    state.update((s) => ({
      ...s,
      me: s.me ? { ...s.me, ...drawn() } : s.me,
    }));
  };
  const stopOverlay = overlay.subscribe(redraw);
  // The rooms as drawn (a star, a rename, a drop on the rail): redrawn when the facts' rooms change.
  const stopRooms = facts.subscribe(() => {
    const me = get(state).me;
    if (!active || !me) return;
    const { books, folders } = drawnRooms(me);
    if (books !== me.books || folders !== me.folders)
      state.update((s) =>
        s.me ? { ...s, me: { ...s.me, books, folders } } : s,
      );
  });
  // Nothing to draw before or after (a /api/me read with no intent): the read itself draws.
  let drewChanges = false;
  const stopChanges = changes.subscribe((changed) => {
    if (!changed.size && !drewChanges) return;
    drewChanges = changed.size > 0;
    redraw();
  });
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
      followingProjected.set(null);
      serverWaits = [];
      serverCounts = {};
      completeCounts = false;
      overlay.clear();
      server.set(null);
      state.update((s) => ({
        ...s,
        me: null,
        identityRevision: s.identityRevision + 1,
        online: {},
        agents: null,
        loading: false,
        error: "",
      }));
      options.onIdentityChange?.();
    } else state.update((s) => ({ ...s, agents: null }));
    if (fromRoom) void refresh();
    return changed;
  }
  function tick() {
    clear(clockTimer);
    if (!active) return;
    state.update((s) => ({ ...s, now: Date.now() }));
    const now = Date.now(),
      next = Math.min(
        60_000,
        ...(get(state).me?.books ?? [])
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
    state.update((s) => ({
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
      if (dirty && get(state).me) {
        clear(refreshTimer);
        scheduleRefresh(true);
      }
      state.update((s) => ({ ...s, loading: false, error: "unconfirmed" }));
    }, 20_000);
    try {
      const me = await api.me(signal);
      if (!active || ticket !== request) return;
      if (started === epoch) {
        loadedAt = Date.now();
        acceptIdentity(me.email, false);
        // An unrelated poke can also remove the guess. Require a fresh positive count.
        if (
          singleAlert &&
          overlay.hasArmedArrival(singleAlert.room, singleAlert.thread) &&
          !me.cached &&
          me.counts?.[singleAlert.room]?.[singleAlert.thread] === 1
        )
          singleAlert.confirmed = true;
        else singleAlert = null;
        serverWaits = me.waits;
        completeCounts = !!me.counts && !me.cached;
        serverCounts = me.counts ?? needsYouCounts(me.waits);
        overlay.settleArrived(serverCounts);
        overlay.sync(mark);
        copy = false;
        server.set(me);
        state.update((s) => ({
          ...s,
          me: { ...me, ...drawn(), ...drawnRooms(me) },
          fromCopy: false,
          loading: false,
          error: "",
        }));
        options.onVersion?.(me.v);
        options.onMe?.(me);
        tick();
      }
    } catch (error) {
      if (active && ticket === request) {
        state.update((s) => ({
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
        if (active && ticket === agentsRequest && started === agentsEpoch)
          state.update((s) => ({ ...s, agents }));
        // A store subscriber can invalidate the read during the update.
        if (active && ticket === agentsRequest && started === agentsEpoch)
          onFresh?.(agents);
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
    followingProjected.set(null);
    stopOverlay();
    stopRooms();
    stopChanges();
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
    server: { subscribe: server.subscribe } as Readable<MeResult | null>,
    facts,
    draft,
    followingProjected,
    api,
    refresh,
    /** Fetch /api/me unless the person socket will say that it changed and the data is recent. */
    ensure() {
      if (
        active &&
        !(pushed && get(state).me && Date.now() - loadedAt < ENSURE_MAX_AGE)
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
    seed(me: MeResult) {
      if (
        !active ||
        loadedAt ||
        get(state).me ||
        (identity && identity !== me.email)
      )
        return false;
      identity = me.email;
      copy = true;
      serverWaits = me.waits;
      completeCounts = false;
      serverCounts = me.counts ?? needsYouCounts(me.waits);
      server.set(me);
      state.update((s) => ({
        ...s,
        me: { ...me, ...drawn(), ...drawnRooms(me) },
        fromCopy: true,
      }));
      tick();
      return true;
    },
    invalidate: invalidated,
    /** The next /api/me answer. After `ms` with none, the last one that came (null: none, or only the saved copy). */
    nextAnswer(ms: number) {
      return new Promise<MeResult | null>((found) => {
        let first = true;
        const done = (me: MeResult | null) => {
          clear(late);
          stop();
          found(me);
        };
        const late = clock.schedule(() => done(copy ? null : get(server)), ms);
        const stop = server.subscribe((me) => {
          // The store gives its value now, before any answer; the saved copy (seed) is none.
          if (!first && me && !copy) done(me);
          first = false;
        });
      });
    },
    savedNotificationLevel(level: NonNullable<MeResult["notification_level"]>) {
      if (!active || !get(state).me) return;
      // Fence a /api/me request that started before this account preference was saved.
      invalidated();
      state.update((s) => ({
        ...s,
        me: s.me
          ? {
              ...s.me,
              notification_level: level,
            }
          : null,
      }));
    },
    peek: () => get(state).me,
    updateAvailable(value: boolean) {
      if (active) state.update((s) => ({ ...s, updateAvailable: value }));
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
      if (threadNeedsYou(serverCounts, room, thread)) return;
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
      state.update((s) => {
        const online = update.all ? {} : { ...s.online };
        for (const person of update.people)
          if (person.online) online[person.email] = true;
          else delete online[person.email];
        return { ...s, online };
      });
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
      server.set(null);
      state.update((value) => ({
        ...value,
        me: null,
        agents: null,
        online: {},
        loading: false,
        error: "unauthorized",
        identityRevision: value.identityRevision + 1,
      }));
      options.onIdentityChange?.();
    },
    dispose,
  };
}
export type PersonalSession = ReturnType<typeof createPersonalSession>;
