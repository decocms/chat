import { computed, createCell } from "../../lib/cell.svelte";
import type {
  LoginsResult,
  MeResult,
  NotificationLevel,
} from "../../../shared/schemas";
import type { PersonalSession } from "../home/personal";
import { createAuthOwner, authClock, type AuthClock } from "../auth/owner";
import { AccountFailure, type AccountApi } from "./api";
export type AccountBinding = {
  account: string;
  revision: number;
  generation: number;
};
export type AccountState = {
  binding: AccountBinding | null;
  open: boolean;
  presentation: "page" | "inline";
  me: MeResult | null;
  phase: "idle" | "pending" | "confirming" | "unconfirmed" | "error";
  error: string;
  notificationLevelPending?: NotificationLevel;
  notificationLevelError?: boolean;
  logins: LoginsResult | null;
  loginsLoading: boolean;
  loginsError: string;
};
type Change =
  { kind: "name"; name: string } | { kind: "avatar"; avatar: number };
const CLOSED: Omit<AccountState, "me"> & {
  /** Whose page it is, also after it closed (its last picture slides out). */
  owner: string;
} = {
  owner: "",
  binding: null,
  open: false,
  presentation: "page",
  phase: "idle",
  error: "",
  logins: null,
  loginsLoading: false,
  loginsError: "",
};
export function createAccountSession(
  personal: PersonalSession,
  api: AccountApi,
  clock: AuthClock = authClock,
) {
  const own = createCell(CLOSED);
  /** `me` is the personal session's, as it is now, while it is the account of this page. */
  const state = computed<AccountState>(() => {
    const { owner, ...view } = own.current,
      { me } = personal.state.current;
    return { ...view, me: owner && me?.email === owner ? me : null };
  });
  const reads = createAuthOwner(clock),
    writes = createAuthOwner(clock),
    preferences = createAuthOwner(clock);
  let active = true,
    account = "",
    identity = personal.state.peek().identityRevision,
    sequence = 0,
    pageEpoch = 0,
    timer: unknown | null = null;
  let operation: { ticket: number; ack: boolean; change?: Change } | null =
    null;
  let notificationWrite: NotificationLevel | undefined;
  const cancel = () => {
    sequence++;
    writes.cancel();
    if (timer !== null) clock.cancel(timer);
    timer = null;
    operation = null;
  };
  const owns = (ticket: number) =>
    active &&
    state.peek().binding !== null &&
    ticket === sequence &&
    personal.state.peek().identityRevision === identity &&
    personal.peek()?.email === account;
  function matches(change: Change, me: MeResult) {
    if (change.kind === "name") return me.name === change.name;
    return me.avatar === change.avatar;
  }
  function settle() {
    const current = operation,
      me = state.peek().me;
    if (
      !current?.ack ||
      !current.change ||
      !me ||
      !owns(current.ticket) ||
      !matches(current.change, me)
    )
      return;
    cancel();
    own.update((s) => ({ ...s, phase: "idle", error: "" }));
  }
  /** The account that this page was opened for left. */
  const stopIdentity = personal.identified.on((now) => {
    if (!active) return;
    if (now.revision === identity && (!account || now.account === account))
      return;
    pageEpoch++;
    cancel();
    reads.cancel();
    preferences.cancel();
    notificationWrite = undefined;
    account = "";
    identity = now.revision;
    own.set(CLOSED);
  });
  const stopAnswers = personal.answered.on(() => {
    if (active) settle();
  });
  function logins() {
    if (!active || !state.peek().open) return;
    reads.cancel();
    const page = pageEpoch;
    const current = () =>
      active &&
      state.peek().open &&
      pageEpoch === page &&
      personal.state.peek().identityRevision === identity &&
      personal.peek()?.email === account;
    own.update((s) => ({ ...s, loginsLoading: true, loginsError: "" }));
    void reads.run(
      (signal) => api.logins(signal),
      (value) => {
        if (current())
          own.update((s) => ({ ...s, logins: value, loginsLoading: false }));
      },
      (error) => {
        if (current())
          own.update((s) => ({
            ...s,
            loginsLoading: false,
            loginsError: error instanceof Error ? error.message : "failed",
          }));
      },
    );
  }
  function change<T>(
    run: (signal: AbortSignal, current: () => boolean) => Promise<T>,
    canonical: (value: T) => Change,
  ) {
    if (
      !active ||
      !state.peek().binding ||
      operation ||
      !account ||
      personal.peek()?.email !== account
    )
      return;
    const ticket = ++sequence;
    operation = { ticket, ack: false };
    own.update((s) => ({ ...s, phase: "pending", error: "" }));
    void writes.run(
      (signal) => run(signal, () => owns(ticket)),
      (value) => {
        if (!owns(ticket) || !operation) return;
        operation.ack = true;
        operation.change = canonical(value);
        own.update((s) => ({ ...s, phase: "confirming", error: "" }));
        settle();
        if (!operation) return;
        timer = clock.schedule(() => {
          if (owns(ticket))
            own.update((s) => ({
              ...s,
              phase: "unconfirmed",
              error: "unconfirmed",
            }));
        }, 10_000);
        personal.invalidate();
        void personal.refresh();
      },
      (error) => {
        if (!owns(ticket)) return;
        sequence++;
        const rejected =
          error instanceof AccountFailure &&
          [400, 401, 403, 413, 415, 429].includes(error.status);
        if (rejected) operation = null;
        own.update((s) => ({
          ...s,
          phase: rejected ? "error" : "unconfirmed",
          error: error instanceof Error ? error.message : "failed",
        }));
        if (error instanceof AccountFailure && error.status === 401) {
          personal.invalidate();
          void personal.refresh();
        }
      },
    );
  }
  function activate(presentation: "page" | "inline") {
    if (!active) return;
    const me = personal.peek();
    if (!me) return;
    pageEpoch++;
    cancel();
    reads.cancel();
    account = me.email;
    identity = personal.state.peek().identityRevision;
    own.set({
      binding: { account, revision: identity, generation: pageEpoch },
      open: presentation === "page",
      presentation,
      owner: account,
      phase: "idle",
      notificationLevelPending: notificationWrite,
      error: "",
      logins: null,
      loginsLoading: false,
      loginsError: "",
    });
    if (presentation === "page") logins();
    return state.peek().binding;
  }
  return {
    state,
    /** The settings page is showing (AppShell opens it on /settings, closes it when you leave). */
    open() {
      activate("page");
    },
    openInline() {
      if (state.peek().open) return null;
      return activate("inline") ?? null;
    },
    close(expected?: AccountBinding) {
      if (expected && state.peek().binding !== expected) return;
      pageEpoch++;
      cancel();
      reads.cancel();
      own.update((s) => ({
        ...s,
        binding: null,
        open: false,
        presentation: "page",
        logins: null,
        loginsLoading: false,
      }));
    },
    owns: (binding: AccountBinding) =>
      active &&
      state.peek().binding !== null &&
      state.peek().binding === binding &&
      binding.account === account &&
      binding.revision === identity &&
      binding.generation === pageEpoch &&
      personal.state.peek().identityRevision === identity &&
      personal.peek()?.email === account,
    current: () =>
      active &&
      state.peek().binding !== null &&
      personal.state.peek().identityRevision === identity &&
      personal.peek()?.email === account,
    setNotificationLevel(binding: AccountBinding, level: NotificationLevel) {
      const sameAccount = () =>
        active &&
        personal.state.peek().identityRevision === binding.revision &&
        personal.peek()?.email === binding.account;
      if (
        !sameAccount() ||
        state.peek().binding !== binding ||
        notificationWrite ||
        personal.peek()?.notification_level === level
      )
        return;
      // Keep the write owned by the account when it closes and reopens Settings.
      notificationWrite = level;
      own.update((s) => ({
        ...s,
        notificationLevelPending: level,
        notificationLevelError: false,
      }));
      void preferences.run(
        (signal) => api.notificationLevel(level, signal),
        (result) => {
          if (!sameAccount()) return;
          notificationWrite = undefined;
          personal.savedNotificationLevel(result.level);
          own.update((s) => ({
            ...s,
            notificationLevelPending: undefined,
          }));
        },
        (error) => {
          if (!sameAccount()) return;
          notificationWrite = undefined;
          own.update((s) => ({
            ...s,
            notificationLevelPending: undefined,
            notificationLevelError: true,
          }));
          if (error instanceof AccountFailure && error.status === 401)
            personal.invalidate();
        },
      );
    },
    rename: (name: string) =>
      change(
        (signal) => api.name(name, signal),
        (value) => ({ kind: "name", name: value.name }),
      ),
    photo: (convert: (current: () => boolean) => Promise<Blob>) =>
      change(
        async (signal, current) => {
          const blob = await convert(current);
          if (!current() || signal.aborted) throw Error("cancelled");
          return api.avatar(blob, signal);
        },
        (value) => ({ kind: "avatar", avatar: value.avatar }),
      ),
    refresh() {
      if (!active || !state.peek().binding) return;
      personal.invalidate();
      void personal.refresh();
      if (!state.peek().loginsLoading) logins();
    },
    logins,
    review() {
      if (state.peek().phase !== "unconfirmed") return;
      cancel();
      own.update((s) => ({ ...s, phase: "idle", error: "" }));
    },
    dispose() {
      active = false;
      cancel();
      reads.dispose();
      writes.dispose();
      preferences.dispose();
      stopIdentity();
      stopAnswers();
      account = "";
      own.set(CLOSED);
    },
  };
}
export type AccountSession = ReturnType<typeof createAccountSession>;
