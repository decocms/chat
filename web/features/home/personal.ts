import { get, writable } from "svelte/store";
import type { AgentGrantsResult, MeResult } from "../../../shared/schemas";
import type { HomeApi } from "./api";
import { HomeFailure } from "./api";
import { authClock, createAuthOwner, type AuthClock } from "../auth/owner";
import type { PresenceUpdate } from "./connection";
import { optimisticWaits, type OptimisticWaits } from "../waits/optimistic";
import {
  needsYouCounts,
  threadNeedsYou,
  withoutHidden,
  type NeedsYouCounts,
} from "../../../shared/needsYou";
import { CONFIRM_MS } from "../../../shared/sendMetrics";
const ENSURE_MAX_AGE = 60_000;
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
  } = {},
) {
  const clock = options.clock ?? authClock;
  const overlay = options.waits ?? optimisticWaits;
  /** /api/me's own waits; `state.me.waits` is them without the ones you resolved a moment ago. */
  let serverWaits: MeResult["waits"] = [];
  /** /api/me's own counts (shared/needsYou.ts); a cache from before them: counted from its waits. */
  let serverCounts: NeedsYouCounts = {};
  /** The waits and the counts as drawn: without what you resolved a moment ago. */
  const drawn = () => {
    const waits = overlay.apply(serverWaits);
    return {
      waits,
      counts: overlay.applyCounts(
        withoutHidden(serverCounts, serverWaits, waits),
      ),
    };
  };
  const state = writable({
    me: null as MeResult | null,
    agents: null as AgentGrantsResult | null,
    loading: false,
    error: "",
    updateAvailable: false,
    identityRevision: 0,
    now: Date.now(),
    seen: {} as Record<string, number>,
    /** Your DM contacts who have the app open, by email (the person socket's {t:"presence"}). */
    online: {} as Record<string, boolean>,
  });
  const draft = writable({
    ask: "",
    create: "",
    unknown: null as null | { roomId: string; names: string[] },
  });
  let identity: string | null = null;
  let active = true,
    inflight = false,
    dirty = false,
    epoch = 0,
    request = 0,
    controller: AbortController | null = null,
    deadline: unknown | null = null,
    refreshTimer: unknown | null = null,
    clockTimer: unknown | null = null,
    // The person socket is open: it tells this session when /api/me changes, so a page change need not ask.
    pushed = false,
    // When the last /api/me answer came. A socket can look open after sleep or a network change and deliver
    // nothing until it closes, so ensure() still fetches when the answer is older than ENSURE_MAX_AGE.
    loadedAt = 0;
  overlay.source(() => serverWaits);
  const stopOverlay = overlay.subscribe(() => {
    if (active && get(state).me)
      state.update((s) => (s.me ? { ...s, me: { ...s.me, ...drawn() } } : s));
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
      deadline = refreshTimer = null;
    }
    if (changed) {
      draft.set({ ask: "", create: "", unknown: null });
      serverWaits = [];
      serverCounts = {};
      overlay.clear();
      state.update((s) => ({
        ...s,
        me: null,
        identityRevision: s.identityRevision + 1,
        seen: {},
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
    dirty = true;
    if (refreshTimer === null)
      refreshTimer = clock.schedule(() => {
        refreshTimer = null;
        void refresh();
      }, 600);
  }
  async function refresh() {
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
    state.update((s) => ({ ...s, loading: true, error: "" }));
    deadline = clock.schedule(() => {
      if (!active || ticket !== request) return;
      request++;
      inflight = false;
      controller?.abort();
      controller = null;
      deadline = null;
      state.update((s) => ({ ...s, loading: false, error: "unconfirmed" }));
    }, 20_000);
    try {
      const me = await api.me(signal);
      if (!active || ticket !== request) return;
      if (started === epoch) {
        loadedAt = Date.now();
        acceptIdentity(me.email, false);
        serverWaits = me.waits;
        serverCounts = me.counts ?? needsYouCounts(me.waits);
        overlay.settleArrived(serverCounts);
        overlay.sync(mark);
        state.update((s) => ({
          ...s,
          me: { ...me, ...drawn() },
          loading: false,
          error: "",
        }));
        options.onVersion?.(me.v);
        tick();
      }
    } catch (error) {
      if (active && ticket === request) {
        state.update((s) => ({
          ...s,
          loading: false,
          error: error instanceof Error ? error.message : "network",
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
        if (dirty || started !== epoch) void refresh();
      }
    }
  }
  function readAgents() {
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
      (signal) => api.agents(signal),
      (agents) => {
        if (active && ticket === agentsRequest && started === agentsEpoch)
          state.update((s) => ({ ...s, agents }));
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
  function refreshAgents() {
    if (!active) return;
    agentsEpoch++;
    agentsDirty = true;
    clear(agentsTimer);
    agentsTimer = null;
    return readAgents();
  }
  function dispose() {
    active = false;
    stopOverlay();
    epoch++;
    request++;
    controller?.abort();
    clear(deadline);
    clear(refreshTimer);
    clear(clockTimer);
    clear(agentsTimer);
    clear(arrivedTimer);
    agentsRequest++;
    agentsPromise = undefined;
    agentsOwner.dispose();
  }
  return {
    state,
    draft,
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
    invalidate: invalidated,
    peek: () => get(state).me,
    updateAvailable(value: boolean) {
      if (active) state.update((s) => ({ ...s, updateAvailable: value }));
    },
    /** An alert said the conversation (room, thread) is unread for you now (src/book.ts pingUnread): its red number
     *  shows at once, with the chime, not after the "me" poke, the debounce and /api/me. The next /api/me after a
     *  "me" poke replaces it; without a poke, a read after CONFIRM_MS does. */
    alerted(room: string, thread: string) {
      if (!active || threadNeedsYou(serverCounts, room, thread)) return;
      overlay.arrive(room, thread);
      if (arrivedTimer === null)
        arrivedTimer = clock.schedule(() => {
          arrivedTimer = null;
          overlay.armArrived();
          invalidated();
        }, CONFIRM_MS);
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
    roomMeta(
      roomId: string,
      patch: Partial<
        Pick<MeResult["books"][number], "title" | "folder" | "summary">
      >,
    ) {
      if (!active) return;
      const me = get(state).me,
        room = me?.books.find((value) => value.id === roomId);
      if (
        !me ||
        !room ||
        ((patch.title === undefined || patch.title === room.title) &&
          (patch.folder === undefined || patch.folder === room.folder) &&
          (patch.summary === undefined || patch.summary === room.summary))
      )
        return;
      epoch++;
      state.update((s) => ({
        ...s,
        me: s.me
          ? {
              ...s.me,
              books: s.me.books.map((value) =>
                value.id === roomId
                  ? {
                      ...value,
                      ...(patch.title !== undefined
                        ? { title: patch.title }
                        : {}),
                      ...(patch.folder !== undefined
                        ? { folder: patch.folder }
                        : {}),
                      ...(patch.summary !== undefined
                        ? { summary: patch.summary }
                        : {}),
                    }
                  : value,
              ),
            }
          : null,
      }));
    },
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
    seen(roomId: string, upto: number) {
      if (active && Number.isSafeInteger(upto) && upto >= 0)
        state.update((s) => ({
          ...s,
          seen: { ...s.seen, [roomId]: Math.max(s.seen[roomId] ?? 0, upto) },
        }));
    },
    /** Rolls back an optimistic `seen(roomId, upto)` (a refused mark-as-read): back to `before`, unless the room was
     *  read further since. */
    unsee(roomId: string, upto: number, before: number | undefined) {
      if (!active) return;
      state.update((s) => {
        if (s.seen[roomId] !== upto) return s;
        const seen = { ...s.seen };
        if (before === undefined) delete seen[roomId];
        else seen[roomId] = before;
        return { ...s, seen };
      });
    },
    editAsk(ask: string) {
      if (active) draft.update((s) => ({ ...s, ask }));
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
      draft.set({ ask: "", create: "", unknown: null });
      state.update((value) => ({
        ...value,
        me: null,
        agents: null,
        seen: {},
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
