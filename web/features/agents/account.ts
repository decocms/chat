import { createAction } from "../optimistic";
import { agentIdentityRead } from "./authority";
import { get, writable } from "svelte/store";
import type { AgentGrantsResult } from "../../../shared/schemas";
import { createAgentsApi, agentsUnauthenticated, type AgentsApi } from "./api";
import {
  createAgentLease,
  agentClock,
  AgentLeaseFailure,
  type AgentClock,
} from "./lease";
import {
  AGENT_REQUEST_TIMEOUT,
  CONNECT_POLL,
  CONNECT_POLL_LIMIT,
  type AgentPhase,
} from "./model";
export type AgentAccountState = {
  grants: AgentGrantsResult | null;
  loading: boolean;
  readError: string;
  phase: AgentPhase;
  error: string;
};
const blank = (): AgentAccountState => ({
  grants: null,
  loading: false,
  readError: "",
  phase: "idle",
  error: "",
});
/** Account-owned, non-secret grant metadata. Component teardown never grants a late request a new identity. */
export function createAgentAccountSession(
  account: string,
  options: {
    api?: AgentsApi;
    clock?: AgentClock;
    onChanged?: () => void;
    onUnauthorized?: () => void;
    onIdentityProved?: () => void;
  } = {},
) {
  const api = options.api ?? createAgentsApi(),
    clock = options.clock ?? agentClock,
    state = writable<AgentAccountState>(blank()),
    reader = createAgentLease(clock),
    writer = createAgentLease(clock);
  let active = true,
    denied = false,
    identityRequired = false,
    watchers = 0,
    polls = 0,
    transientFailure = false,
    readTicket = 0,
    readPromise: Promise<void> | null = null,
    timer: unknown | null = null;
  /** The grants being revoked: they leave the canonical copy when it is done. */
  let revoking: string[] = [];
  const action = createAction(
    (phase) =>
      state.update((value) => ({
        ...value,
        phase,
        error:
          phase === "error"
            ? "revoke-failed"
            : phase === "unconfirmed"
              ? "unconfirmed"
              : "",
      })),
    clock,
  );
  const revoked = () => {
    const grants = get(state).grants;
    return (
      !!grants &&
      revoking.every((id) => !grants.agents.some((grant) => grant.id === id))
    );
  };
  const clearTimer = () => {
    if (timer !== null) clock.cancel(timer);
    timer = null;
  };
  const current = () => active && !denied;
  function deny() {
    denied = true;
    identityRequired = true;
    readTicket++;
    reader.cancel();
    readPromise = null;
    action.reset(null);
    writer.cancel();
    clearTimer();
    state.set({ ...blank(), readError: "read-failed" });
  }
  function settle() {
    // Current canonical absence is sufficient to stop a repeated revoke; it does not claim who removed the grants.
    if (action.busy() && revoked()) action.confirm();
  }
  function schedule() {
    clearTimer();
    const grants = get(state).grants;
    if (
      active &&
      watchers &&
      grants &&
      !grants.agents.length &&
      polls < CONNECT_POLL_LIMIT
    )
      timer = clock.schedule(() => {
        timer = null;
        polls++;
        void refresh();
      }, CONNECT_POLL);
  }
  function refresh(
    force = false,
    read?: (signal: AbortSignal) => Promise<AgentGrantsResult>,
  ): Promise<void> {
    if (!active) return Promise.resolve();
    if (readPromise && !force) return readPromise;
    if (force) {
      readTicket++;
      reader.cancel();
      readPromise = null;
    }
    clearTimer();
    transientFailure = false;
    const ticket = ++readTicket,
      provingIdentity = identityRequired;
    state.update((value) => ({ ...value, loading: true, readError: "" }));
    const job = reader
      .run(
        (signal) =>
          agentIdentityRead(api, account, signal, identityRequired, () =>
            read && !identityRequired ? read(signal) : api.grants(signal),
          ),
        AGENT_REQUEST_TIMEOUT,
      )
      .then(
        (grants) => {
          if (!active || ticket !== readTicket) return;
          if (provingIdentity) options.onIdentityProved?.();
          denied = false;
          identityRequired = false;
          state.update((value) => ({
            ...value,
            grants,
            loading: false,
            readError: "",
          }));
          settle();
          schedule();
        },
        (error: unknown) => {
          if (!active || ticket !== readTicket) return;
          transientFailure =
            error instanceof TypeError ||
            (error instanceof AgentLeaseFailure && error.code === "timeout");
          if (agentsUnauthenticated(error)) {
            deny();
            options.onUnauthorized?.();
          }
          state.update((value) => ({
            ...value,
            loading: false,
            readError:
              error instanceof AgentLeaseFailure && error.code === "cancelled"
                ? ""
                : "read-failed",
          }));
        },
      )
      .finally(() => {
        if (ticket === readTicket) readPromise = null;
      });
    readPromise = job;
    return job;
  }
  return {
    account,
    state,
    current,
    deny,
    refresh,
    // A visibility read can discover the first grant after polling stopped.
    // Capture the ticket before Home starts. Never resume polling or replace a newer read.
    onVisibleGrants() {
      const eligible = () => {
        const value = get(state);
        return (
          current() &&
          !identityRequired &&
          watchers > 0 &&
          !readPromise &&
          timer === null &&
          !action.busy() &&
          value.grants?.agents.length === 0 &&
          (transientFailure ||
            (!value.readError && polls >= CONNECT_POLL_LIMIT))
        );
      };
      if (!eligible()) return;
      const ticket = readTicket;
      return (grants: AgentGrantsResult) => {
        if (ticket !== readTicket || !grants.agents.length || !eligible())
          return;
        transientFailure = false;
        state.update((value) => ({ ...value, grants, readError: "" }));
      };
    },
    watch() {
      if (!active) return () => {};
      if (!watchers) polls = 0;
      watchers++;
      void refresh();
      let attached = true;
      return () => {
        if (!attached) return;
        attached = false;
        watchers = Math.max(0, watchers - 1);
        if (!watchers) {
          clearTimer();
          if (!action.busy()) {
            readTicket++;
            reader.cancel();
            readPromise = null;
            state.update((value) => ({ ...value, loading: false }));
          }
        }
      };
    },
    async revoke(ids: readonly string[]) {
      const grants = get(state).grants;
      if (!current() || action.busy() || !grants || !ids.length) return;
      const selected = [...new Set(ids)];
      if (
        !selected.every((id) => grants.agents.some((grant) => grant.id === id))
      )
        return;
      revoking = selected;
      const { outcome, error, own } = await action.run(() =>
        writer.run(
          (signal) => api.revoke(selected, signal),
          AGENT_REQUEST_TIMEOUT,
        ),
      );
      if (!active || !own) return;
      if (agentsUnauthenticated(error)) {
        deny();
        options.onUnauthorized?.();
        return;
      }
      if (outcome === "ok") options.onChanged?.();
      if (outcome !== "refused") await refresh(outcome === "ok");
      if (outcome === "ok" && action.busy())
        state.update((value) => ({
          ...value,
          phase: "unconfirmed",
          error: "canonical-unconfirmed",
        }));
    },
    review() {
      if (!active || get(state).phase !== "unconfirmed") return;
      writer.cancel();
      action.reset();
    },
    dispose() {
      active = false;
      watchers = 0;
      readTicket++;
      action.reset(null);
      clearTimer();
      reader.cancel();
      writer.cancel();
      readPromise = null;
      state.set(blank());
    },
  };
}
export type AgentAccountSession = ReturnType<typeof createAgentAccountSession>;
