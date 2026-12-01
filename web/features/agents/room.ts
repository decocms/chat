import { agentIdentityRead } from "./authority";
import { get, writable } from "svelte/store";
import type { Room } from "../../../shared/room";
import type { AgentsResult } from "../../../shared/schemas";
import { agentStage, STAGE_PENDING } from "../../../shared/agentStage";
import type { RequestRoomCommand } from "../../app/roomConnection";
import type { FetchLike } from "../../app/transport";
import type { Wait } from "../home/model";
import { AgentsFailure, agentsUnauthenticated, type AgentsApi } from "./api";
import { createAgentLease, agentClock, type AgentClock } from "./lease";
import {
  AGENT_REQUEST_TIMEOUT,
  agentPresence,
  agentQueue,
  type AgentPhase,
} from "./model";
import { createLocalRunner } from "./runner";
import type { AgentAccountSession, AgentAccountState } from "./account";
export type RoomAgentState = {
  room: Room | null;
  thread: string;
  waits: readonly Wait[];
  data: AgentsResult | null;
  loading: boolean;
  readError: string;
  togglePhase: AgentPhase;
  toggleError: string;
  dismissPhase: AgentPhase;
  dismissError: string;
  dismissId: number | null;
  askedAt: number;
  now: number;
  hasAgent: boolean | null;
  startDismissed: boolean;
  welcome: boolean;
  setupFeedback: boolean;
  listeningFeedback: boolean;
  pane: boolean;
};
export function createRoomAgentSession(
  account: string,
  roomId: string,
  api: AgentsApi,
  accountOwner: AgentAccountSession,
  options: {
    origin: string;
    clock?: AgentClock;
    storage?: Pick<Storage, "getItem" | "setItem"> | null;
    runnerFetch?: FetchLike;
    allowMutation?: () => boolean;
    onData?: (data: AgentsResult | null) => void;
    onChanged?: () => void;
    onUnauthorized?: () => void;
  },
) {
  const clock = options.clock ?? agentClock,
    reader = createAgentLease(clock),
    toggleLease = createAgentLease(clock),
    runner = createLocalRunner({
      clock,
      fetcher: options.runnerFetch,
      relayFocus: async (id, signal) => {
        if (id !== roomId || !mutable()) throw new AgentsFailure("offline");
        try {
          return await api.focus(id, signal);
        } catch (error) {
          if (
            current() &&
            error instanceof AgentsFailure &&
            [401, 403].includes(error.status)
          ) {
            deny(agentsUnauthenticated(error));
            if (agentsUnauthenticated(error)) options.onUnauthorized?.();
          }
          throw error;
        }
      },
    });
  const stored = (key: string, value: string) => {
    try {
      return options.storage?.getItem(key) === value;
    } catch {
      return false;
    }
  };
  const state = writable<RoomAgentState>({
    room: null,
    thread: "main",
    waits: [],
    data: null,
    loading: false,
    readError: "",
    togglePhase: "idle",
    toggleError: "",
    dismissPhase: "idle",
    dismissError: "",
    dismissId: null,
    askedAt: 0,
    now: clock.now(),
    hasAgent: null,
    startDismissed: stored(`vb.start.${roomId}`, "off"),
    welcome: false,
    setupFeedback: false,
    listeningFeedback: false,
    pane: false,
  });
  let active = true,
    attached = false,
    visible = true,
    denied = false,
    identityRequired = false,
    member = false,
    request: RequestRoomCommand | undefined,
    readTicket = 0,
    toggleTicket = 0,
    dismissTicket = 0,
    readPromise: Promise<void> | null = null,
    pendingToggle: { wanted: boolean; ticket: number } | null = null,
    pendingDismiss: { id: number; ticket: number } | null = null,
    unsubscribeAccount: (() => void) | null = null;
  const timers = new Map<string, unknown>();
  function cancelTimer(name: string) {
    if (timers.has(name)) clock.cancel(timers.get(name));
    timers.delete(name);
  }
  const scoped = () => active && attached && member;
  const current = () => scoped() && !denied;
  const mutable = () => current() && (options.allowMutation?.() ?? true);
  /** One change to your agents, then the room's agents are read again. The error's status, or null. */
  async function agentCall(
    run: () => Promise<unknown>,
  ): Promise<number | null> {
    if (!mutable()) return 0;
    try {
      await run();
      options.onChanged?.();
      if (attached && current()) await refresh(true);
      return null;
    } catch (error) {
      if (agentsUnauthenticated(error)) {
        deny(true);
        options.onUnauthorized?.();
      }
      return error instanceof AgentsFailure ? error.status : 0;
    }
  }
  function feedback(
    kind: "setupFeedback" | "listeningFeedback",
    milliseconds: number,
  ) {
    cancelTimer(kind);
    state.update((value) => ({ ...value, [kind]: true }));
    timers.set(
      kind,
      clock.schedule(() => {
        timers.delete(kind);
        if (active) state.update((value) => ({ ...value, [kind]: false }));
      }, milliseconds),
    );
  }
  let openingRead = 0;
  /** Up to when after its switch an agent's stages are read again (they end in an error by then, and the server turns
   *  the switch off at that read, src/switchSettle.ts). */
  const STAGE_READS = 5 * 60_000;
  const openingAgent = (data: AgentsResult | null | undefined, now: number) =>
    (data?.mine ?? []).some((p) => {
      const s = agentStage(p, now).stage;
      return (
        STAGE_PENDING.includes(s) &&
        !!p.switched_at &&
        now - p.switched_at < STAGE_READS
      );
    });
  function tick() {
    cancelTimer("clock");
    if (!current() || !visible) return;
    state.update((value) => ({ ...value, now: clock.now() }));
    const value = get(state);
    void runner.probe(
      roomId,
      value.room?.book.title ?? "",
      value.pane && !!value.data?.claude_on,
    );
    // Turned on and not listening yet: read again every 30s for up to 10 min, ≤20 reads (Dex #7249). The push that says it
    // started listening can be missed (a socket that died quietly, a Claude that was listening in another room), and
    // the room then said "Abrindo seu Claude…" for minutes after it was there.
    const presence = agentPresence(value.data, account, clock.now());
    if (
      attached &&
      value.askedAt &&
      clock.now() - value.askedAt < 600_000 &&
      clock.now() - Math.max(openingRead, value.askedAt) >= 30_000 &&
      presence.on &&
      !presence.live &&
      !presence.around
    ) {
      openingRead = clock.now();
      void refresh();
    } else if (
      attached &&
      clock.now() - openingRead >= 10_000 &&
      (openingAgent(value.data, clock.now()) ||
        // Closing (not one whose kill failed: that one stays as it is until the runner's retry reports).
        !!value.data?.removing?.some((r) => !r.error))
    ) {
      // One of your agents in its opening stages (shared/agentStage.ts), or removed and not killed yet: read again every
      // 10 s, so a stage the push did not bring still shows. Only for the first STAGE_READS ms after its switch.
      openingRead = clock.now();
      void refresh();
    }
    timers.set("clock", clock.schedule(tick, 10_000));
  }
  function settleDismiss() {
    const op = pendingDismiss,
      room = get(state).room;
    if (
      !op ||
      !room ||
      agentQueue(room, clock.now()).some((item) => item.message.id === op.id)
    )
      return;
    pendingDismiss = null;
    cancelTimer("dismiss");
    state.update((value) => ({
      ...value,
      dismissId: null,
      dismissPhase: "idle",
      dismissError: "",
    }));
  }
  function refresh(force = false): Promise<void> {
    if (!scoped()) return Promise.resolve();
    if (readPromise && !force) return readPromise;
    if (force) {
      readTicket++;
      reader.cancel();
      readPromise = null;
    }
    const ticket = ++readTicket;
    state.update((value) => ({ ...value, loading: true, readError: "" }));
    const job = reader
      .run(
        (signal) =>
          agentIdentityRead(api, account, signal, identityRequired, () =>
            api.room(roomId, signal),
          ),
        AGENT_REQUEST_TIMEOUT,
      )
      .then(
        (data) => {
          if (!scoped() || ticket !== readTicket) return;
          denied = false;
          identityRequired = false;
          const previous = get(state),
            before = agentPresence(previous.data, account, clock.now()),
            after = agentPresence(data, account, clock.now());
          if (before.on && !before.around && after.around)
            feedback("listeningFeedback", 5000);
          state.update((value) => ({
            ...value,
            data,
            loading: false,
            readError: "",
          }));
          options.onData?.(data);
          void runner.probe(
            roomId,
            previous.room?.book.title ?? "",
            previous.pane && data.claude_on,
          );
        },
        (error: unknown) => {
          if (!scoped() || ticket !== readTicket) return;
          const refusal =
            error instanceof AgentsFailure && [401, 403].includes(error.status);
          if (refusal) {
            deny(agentsUnauthenticated(error));
            if (agentsUnauthenticated(error)) options.onUnauthorized?.();
          }
          state.update((value) => ({
            ...value,
            loading: false,
            readError: refusal ? "denied" : "read-failed",
          }));
        },
      )
      .finally(() => {
        if (ticket === readTicket) readPromise = null;
      });
    readPromise = job;
    return job;
  }
  const onAccount = (value: AgentAccountState) => {
    if (!active) return;
    const next = value.grants === null ? null : !!value.grants.agents.length,
      previous = get(state).hasAgent;
    if (previous === false && next === true && attached)
      feedback("setupFeedback", 6000);
    if (previous !== next)
      state.update((current) => ({ ...current, hasAgent: next }));
  };
  const unsubscribeSource = accountOwner.state.subscribe(onAccount);
  function deny(sessionLost = false) {
    denied = true;
    identityRequired ||= sessionLost;
    readTicket++;
    reader.cancel();
    readPromise = null;
    toggleTicket++;
    pendingToggle = null;
    toggleLease.cancel();
    dismissTicket++;
    pendingDismiss = null;
    for (const name of [
      "clock",
      "dismiss",
      "setupFeedback",
      "listeningFeedback",
    ])
      cancelTimer(name);
    runner.cancel();
    state.update((value) => ({
      ...value,
      room: null,
      waits: [],
      data: null,
      loading: false,
      readError: "denied",
      togglePhase: "idle",
      dismissPhase: "idle",
      dismissId: null,
      hasAgent: null,
      welcome: false,
      setupFeedback: false,
      listeningFeedback: false,
    }));
    options.onData?.(null);
  }
  return {
    account,
    roomId,
    state,
    runner,
    current,
    deny,
    refresh,
    sync(
      room: Room,
      thread: string,
      waits: readonly Wait[],
      pane: boolean,
      isVisible = true,
    ) {
      if (!active || room.id !== roomId || room.me !== account) return;
      const first = !attached,
        wasMember = member,
        before = get(state);
      attached = true;
      visible = isVisible;
      member = room.members.includes(account);
      if (
        before.room !== room ||
        before.thread !== thread ||
        before.waits !== waits ||
        before.pane !== pane
      )
        state.update((value) => ({
          ...value,
          room: denied || !member ? null : room,
          thread,
          waits: denied || !member ? [] : waits,
          pane,
        }));
      settleDismiss();
      if (first) {
        unsubscribeAccount?.();
        unsubscribeAccount = accountOwner.watch();
        void refresh();
        try {
          const key = `vb.welcomed.${account}`;
          if (
            room.book.owner &&
            room.book.owner !== account &&
            options.storage &&
            !options.storage.getItem(key)
          ) {
            options.storage.setItem(key, "1");
            state.update((value) => ({ ...value, welcome: true }));
          }
        } catch {
          /* The existing no-storage behavior skips guided onboarding. */
        }
      }
      if (!current()) {
        runner.cancel();
        cancelTimer("clock");
        if (!member && (!denied || before.room || before.data)) deny();
        else if (member && !wasMember && !first) void refresh(true);
        return;
      }
      if (visible) {
        if (!timers.has("clock")) tick();
      } else {
        cancelTimer("clock");
        runner.cancel();
      }
      if (pane && before.pane !== pane)
        void runner.probe(
          roomId,
          room.book.title,
          !!get(state).data?.claude_on,
        );
    },
    async toggle() {
      const before = get(state);
      if (!mutable() || !before.data || pendingToggle) return;
      const op = { wanted: !before.data.claude_on, ticket: ++toggleTicket };
      pendingToggle = op;
      state.update((value) => ({
        ...value,
        togglePhase: "pending",
        toggleError: "",
        ...(op.wanted ? { askedAt: clock.now() } : {}),
      }));
      try {
        const result = await toggleLease.run((signal) => {
          if (!current()) throw new AgentsFailure("offline");
          return api.toggle(roomId, op.wanted, signal);
        }, AGENT_REQUEST_TIMEOUT);
        if (!active || pendingToggle !== op || op.ticket !== toggleTicket)
          return;
        pendingToggle = null;
        // The toggle endpoint returns this authoritative member field after its UPDATE; the other agent rows are unchanged.
        state.update((value) => ({
          ...value,
          data: value.data
            ? { ...value.data, claude_on: result.claude_on }
            : null,
          togglePhase: "idle",
          toggleError: "",
        }));
        options.onChanged?.();
        if (attached) await refresh(true);
      } catch (error) {
        if (!active || pendingToggle !== op || op.ticket !== toggleTicket)
          return;
        if (agentsUnauthenticated(error)) {
          deny(true);
          options.onUnauthorized?.();
          return;
        }
        if (error instanceof AgentsFailure && error.status === 403) {
          deny();
          return;
        }
        const definite =
          error instanceof AgentsFailure &&
          ([400, 401, 403, 429].includes(error.status) ||
            error.message === "offline");
        if (definite) pendingToggle = null;
        state.update((value) => ({
          ...value,
          togglePhase: definite ? "error" : "unconfirmed",
          toggleError: definite ? "toggle-failed" : "unconfirmed",
        }));
        if (!definite && attached) await refresh(true);
      }
    },
    /**
     * A delivery switch (src/delivery.ts): one of your agents, a machine, a one-off agent, or everything of yours
     * here. Shown at once, then the room's agents are read again (an error reads them again too, which puts the
     * switch back).
     */
    async delivery(
      target: { machine: string } | { agent: string } | { all: true },
      on: boolean,
    ) {
      const before = get(state);
      if (!mutable() || !before.data) return;
      const hit = (id: string | undefined, key: "machine" | "agent") =>
        "all" in target ||
        (key in target && (target as Record<string, string>)[key] === id);
      state.update((value) =>
        value.data
          ? {
              ...value,
              data: {
                ...value.data,
                ...("all" in target ? { claude_on: on } : {}),
                // The rows are rebuilt from the switched lists below (shared/callable.ts), so the footer, list, count
                // and @ agree before the refetch.
                callable: undefined,
                machines: value.data.machines?.map((m) =>
                  hit(m.id, "machine") ? { ...m, on } : m,
                ),
                // Turned on: its opening stages start again here (shared/agentStage.ts), "Enviando…" until the
                // refetch brings the server's.
                mine: value.data.mine?.map((p) =>
                  hit(p.id, "agent") || hit(p.machine ?? undefined, "machine")
                    ? on
                      ? {
                          ...p,
                          on,
                          switched_at: Date.now(),
                          runner_at: null,
                          started_at: null,
                          server_now: undefined,
                          off_reason: undefined,
                        }
                      : { ...p, on }
                    : p,
                ),
                agents: value.data.agents.map((a) =>
                  a.id &&
                  (hit(a.id, "agent") ||
                    (a.machine && hit(a.machine, "machine")))
                    ? { ...a, delivery: on }
                    : a,
                ),
              },
            }
          : value,
      );
      try {
        await api.delivery(roomId, { on, ...target });
        options.onChanged?.();
      } catch (error) {
        if (agentsUnauthenticated(error)) {
          deny(true);
          options.onUnauthorized?.();
          return;
        }
      }
      if (attached && current()) await refresh(true);
    },
    /**
     * Your agents in this room (src/agentAdmin.ts): add one (on, for a machine), rename it, remove it. Every agent of
     * yours here can be renamed and removed: the runner's and the ones a session opened by hand. The room's agents are
     * read again after each. Returns the server's error status (400 bad name or kind, 404 not yours, 409 name taken),
     * or null when it worked.
     */
    async addAgent(input: {
      machine: string;
      kind: string;
      name?: string;
    }): Promise<number | null> {
      return agentCall(() => api.addAgent(roomId, input));
    },
    async renameAgent(id: string, name: string): Promise<number | null> {
      return agentCall(() => api.renameAgent(roomId, id, name));
    },
    /** "Aprovar tudo" off (or on) for one of your agents here: its badge goes at once, the server's read confirms. */
    async setAutoApprove(id: string, on: boolean): Promise<number | null> {
      state.update((value) =>
        value.data
          ? {
              ...value,
              data: {
                ...value.data,
                mine: value.data.mine?.map((x) =>
                  x.id === id ? { ...x, auto_approve: on } : x,
                ),
              },
            }
          : value,
      );
      return agentCall(() => api.autoApprove(roomId, id, on));
    },
    /** Removed: its row leaves "your agents" at once. A runner's agent on a machine that is online stays as "encerrando…"
     *  (`removing`) until its runner reports it killed (src/desiredState.ts); the server's read confirms either. */
    async removeAgent(id: string): Promise<number | null> {
      const at = clock.now();
      state.update((value) => {
        if (!value.data) return value;
        const p = value.data.mine?.find((x) => x.id === id);
        const removing = p?.managed
          ? [
              ...(value.data.removing ?? []).filter((x) => x.id !== id),
              {
                id,
                name: p.name,
                kind: p.kind,
                machine: p.machine,
                machine_name: p.machine_name,
                online: p.online,
                removed_at: at,
                server_now: at,
              },
            ]
          : value.data.removing;
        return {
          ...value,
          data: {
            ...value.data,
            callable: undefined,
            mine: value.data.mine?.filter((x) => x.id !== id),
            removing,
          },
        };
      });
      return agentCall(() => api.removeAgent(roomId, id));
    },
    reviewToggle() {
      if (!active || get(state).togglePhase !== "unconfirmed") return;
      toggleTicket++;
      pendingToggle = null;
      toggleLease.cancel();
      state.update((value) => ({
        ...value,
        togglePhase: "idle",
        toggleError: "",
      }));
    },
    async dismiss(id: number) {
      const room = get(state).room;
      if (
        !mutable() ||
        !room ||
        !request ||
        pendingDismiss ||
        !agentQueue(room, clock.now()).some((item) => item.message.id === id)
      )
        return;
      const op = { id, ticket: ++dismissTicket },
        send = request;
      pendingDismiss = op;
      state.update((value) => ({
        ...value,
        dismissId: id,
        dismissPhase: "pending",
        dismissError: "",
      }));
      try {
        const result = await Promise.resolve().then(() =>
          current()
            ? send({ t: "ack.dismiss", id })
            : { ok: false as const, error: "offline" },
        );
        if (!active || pendingDismiss !== op || op.ticket !== dismissTicket)
          return;
        if (!result.ok) {
          const definite =
            result.error === "offline" || result.error === "invalid command";
          if (definite) pendingDismiss = null;
          state.update((value) => ({
            ...value,
            dismissPhase: definite ? "error" : "unconfirmed",
            dismissError: definite ? "dismiss-failed" : "unconfirmed",
          }));
          return;
        }
        settleDismiss();
        if (pendingDismiss === op)
          timers.set(
            "dismiss",
            clock.schedule(() => {
              timers.delete("dismiss");
              if (active && pendingDismiss === op)
                state.update((value) => ({
                  ...value,
                  dismissPhase: "unconfirmed",
                  dismissError: "unconfirmed",
                }));
            }, 10_000),
          );
      } catch {
        if (active && pendingDismiss === op)
          state.update((value) => ({
            ...value,
            dismissPhase: "unconfirmed",
            dismissError: "unconfirmed",
          }));
      }
    },
    reviewDismiss() {
      if (!active || get(state).dismissPhase !== "unconfirmed") return;
      dismissTicket++;
      pendingDismiss = null;
      cancelTimer("dismiss");
      state.update((value) => ({
        ...value,
        dismissId: null,
        dismissPhase: "idle",
        dismissError: "",
      }));
    },
    setRequest(send: RequestRoomCommand) {
      if (active) request = send;
    },
    dismissBanner(_kind: "start") {
      if (!current()) return;
      const key = `vb.start.${roomId}`;
      try {
        options.storage?.setItem(key, "off");
      } catch {
        /* In-memory dismissal remains available. */
      }
      state.update((value) => ({
        ...value,
        startDismissed: true,
      }));
    },
    closeWelcome() {
      if (active) state.update((value) => ({ ...value, welcome: false }));
    },
    hasPending() {
      return !!pendingToggle || !!pendingDismiss;
    },
    detach() {
      attached = false;
      visible = false;
      request = undefined;
      readTicket++;
      reader.cancel();
      readPromise = null;
      runner.cancel();
      unsubscribeAccount?.();
      unsubscribeAccount = null;
      for (const name of ["clock", "setupFeedback", "listeningFeedback"])
        cancelTimer(name);
      state.update((value) => ({
        ...value,
        room: null,
        waits: [],
        pane: false,
        data: null,
        loading: false,
        setupFeedback: false,
        listeningFeedback: false,
        welcome: false,
      }));
    },
    dispose() {
      active = false;
      attached = false;
      request = undefined;
      readTicket++;
      toggleTicket++;
      dismissTicket++;
      reader.cancel();
      toggleLease.cancel();
      runner.dispose();
      unsubscribeAccount?.();
      unsubscribeSource();
      for (const timer of timers.values()) clock.cancel(timer);
      timers.clear();
      pendingToggle = null;
      pendingDismiss = null;
      state.update((value) => ({
        ...value,
        room: null,
        waits: [],
        data: null,
        loading: false,
        welcome: false,
        togglePhase: "idle",
        dismissPhase: "idle",
      }));
    },
  };
}
export type RoomAgentSession = ReturnType<typeof createRoomAgentSession>;
