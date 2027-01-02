import { createCell } from "../../lib/cell.svelte";
import { issueOf } from "../snackbar/errors";
import type {
  AccessContext,
  ConsentContext,
  LoginContext,
} from "../../../shared/schemas";
import { AuthFailure, type AuthApi } from "./api";
import { authClock, createAuthOwner, type AuthClock } from "./owner";
import { consentReturn } from "./navigation";
const errorText = (error: unknown) => issueOf(error, "network");
export type LoginView = {
  context: LoginContext | null;
  loading: boolean;
  error: string;
};
export type AccessView = {
  context: AccessContext | null;
  loading: boolean;
  busy: boolean;
  error: string;
  signedOut: boolean;
  declined: boolean;
};
export type ConsentView = {
  context: ConsentContext | null;
  loading: boolean;
  error: string;
  returnTo: string | null;
  signedOut: boolean;
};
export function createLoginSession(
  api: AuthApi,
  search: string,
  clock: AuthClock = authClock,
) {
  const state = createCell<LoginView>({
    context: null,
    loading: false,
    error: "",
  });
  const owner = createAuthOwner(clock);
  return {
    state,
    load() {
      if (!owner.active() || state.peek().loading) return;
      state.update((s) => ({ ...s, loading: true, error: "" }));
      return owner.run(
        (signal) => api.login(search, signal),
        (context) =>
          state.update((s) => ({
            ...s,
            context,
            loading: false,
            error: context.error ?? "",
          })),
        (error) =>
          state.update((s) => ({
            ...s,
            loading: false,
            error: errorText(error),
          })),
      );
    },
    dispose() {
      owner.dispose();
    },
  };
}
export function createAccessSession(
  api: AuthApi,
  id: string,
  auto: boolean,
  navigate: (url: string) => void,
  clock: AuthClock = authClock,
  continuation?: string,
) {
  const state = createCell<AccessView>({
    context: null,
    loading: false,
    busy: false,
    error: "",
    signedOut: false,
    declined: false,
  });
  const owner = createAuthOwner(clock);
  let active = true,
    autoUsed = false,
    poll: unknown | null = null;
  const stopPoll = () => {
    if (poll !== null) clock.cancel(poll);
    poll = null;
  };
  const target =
    continuation && /^#f[0-9a-f]{1,64}$/.test(continuation)
      ? `/b/${encodeURIComponent(id)}${continuation}`
      : `/b/${encodeURIComponent(id)}`;
  const fail = (error: unknown) => {
    const signedOut = error instanceof AuthFailure && error.status === 401;
    state.update((s) => ({
      ...s,
      loading: false,
      busy: false,
      error: errorText(error),
      signedOut,
    }));
    if (!signedOut && state.peek().context?.state === "asked") schedule();
  };
  const schedule = () => {
    stopPoll();
    if (active)
      poll = clock.schedule(() => {
        poll = null;
        void load();
      }, 15_000);
  };
  function ask() {
    if (
      !active ||
      state.peek().loading ||
      state.peek().busy ||
      state.peek().context?.state !== "ask"
    )
      return;
    state.update((s) => ({ ...s, busy: true, error: "" }));
    return owner.run(
      (signal) => api.ask(id, signal),
      () => {
        navigate(target);
      },
      fail,
    );
  }
  /** Your answer to the room's invite: yes joins and opens it, no closes the invite. */
  function answer(yes: boolean) {
    if (
      !active ||
      state.peek().loading ||
      state.peek().busy ||
      state.peek().context?.state !== "invited"
    )
      return;
    state.update((s) => ({ ...s, busy: true, error: "" }));
    return owner.run(
      (signal) => api.answerInvite(id, yes, signal),
      () => {
        if (yes) navigate(target);
        else state.update((s) => ({ ...s, busy: false, declined: true }));
      },
      fail,
    );
  }
  function load() {
    if (!active || state.peek().loading || state.peek().busy) return;
    stopPoll();
    state.update((s) => ({ ...s, loading: true, error: "" }));
    return owner.run(
      (signal) => api.access(id, signal),
      (context) => {
        state.update((s) => ({
          ...s,
          context,
          loading: false,
          signedOut: context.state === "out",
        }));
        if (context.state === "member") navigate(target);
        else if (context.state === "asked") schedule();
        else if (context.state === "ask" && auto && !autoUsed) {
          autoUsed = true;
          void ask();
        }
      },
      fail,
    );
  }
  return {
    state,
    load,
    ask,
    answer,
    dispose() {
      active = false;
      stopPoll();
      owner.dispose();
    },
  };
}
export function createConsentSession(
  api: AuthApi,
  search: string,
  clock: AuthClock = authClock,
  initialFailure = false,
) {
  const state = createCell<ConsentView>({
    context: null,
    loading: false,
    error: initialFailure ? "consent-failed" : "",
    returnTo: null,
    signedOut: false,
  });
  const owner = createAuthOwner(clock);
  return {
    state,
    load() {
      if (!owner.active() || state.peek().loading) return;
      state.update((s) => ({
        ...s,
        loading: true,
        error: "",
        returnTo: null,
        signedOut: false,
      }));
      return owner.run(
        (signal) => api.consent(search, signal),
        (context) =>
          state.update((s) => ({
            ...s,
            context,
            loading: false,
            signedOut: false,
          })),
        (error) =>
          state.update((s) => ({
            ...s,
            loading: false,
            error: errorText(error),
            signedOut: error instanceof AuthFailure && error.status === 401,
            returnTo:
              error instanceof AuthFailure
                ? consentReturn(error.returnTo)
                : null,
          })),
      );
    },
    dispose() {
      owner.dispose();
    },
  };
}
