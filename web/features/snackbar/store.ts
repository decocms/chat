import { readonly, writable } from "svelte/store";
import { clientClock, type ClientClock } from "../../lib/client/clock";
import { failureSnack, SNACK_MS, snackRetries, type SnackKind } from "./model";

export type Snack = {
  /** A new number for each one shown: the view keys on it. */
  id: number;
  kind: SnackKind;
  /** Its own sentence (a `t()` key) in place of the kind's line: the failed action's, or a known reason's. */
  text?: string;
  /** "Tentar de novo": repeats the action. Absent: no button. */
  retry?: () => void;
  /** The button's own label (a `t()` key: "Desfazer", "Recarregar") in place of "Tentar de novo". */
  actionLabel?: string;
};
/** A notice's button: its label (a `t()` key) and what it does. */
export type SnackAction = { label: string; run: () => void };
/** One snackbar at a time: `show` puts the newest in place of the one before, with its own timer. */
export function createSnackbar(clock: ClientClock = clientClock) {
  const state = writable<Snack | null>(null);
  let current: Snack | null = null,
    timer: unknown,
    next = 0;
  const set = (value: Snack | null) => {
    if (timer !== undefined) clock.cancel(timer);
    timer = undefined;
    current = value;
    state.set(value);
  };
  return {
    state: readonly(state),
    current: () => current,
    /** `text`: its own sentence (a `t()` key) in place of the kind's line. `ms`: its own time (a notice's). */
    show(
      kind: SnackKind,
      retry?: () => void,
      text?: string,
      options: { ms?: number | null; actionLabel?: string } = {},
    ) {
      const snack: Snack = {
        id: ++next,
        kind,
        ...(text ? { text } : {}),
        ...(retry && snackRetries(kind) ? { retry } : {}),
        ...(retry && options.actionLabel
          ? { actionLabel: options.actionLabel }
          : {}),
      };
      set(snack);
      const ms = options.ms !== undefined ? options.ms : SNACK_MS[kind];
      if (ms !== null)
        timer = clock.schedule(() => {
          if (current === snack) set(null);
        }, ms);
      return snack.id;
    },
    /** A failed background action (model.ts failureSnack): `action` is its line, "Não deu para <ação>.". "Tentar de
     *  novo" only when the reason is not known: a known refusal would come again. */
    fail(reason: unknown, action: string, retry?: () => void) {
      const f = failureSnack(reason, action);
      return this.show(f.kind, f.retries ? retry : undefined, f.text);
    },
    /** A line of the room that is not a failure ("Copiado"; "Thread deletada" with "Desfazer"; "O arquivo não fechou." with
     *  "Recarregar", `ms` null: until it is solved). `text` is a `t()` key or text already in the person's language. */
    notice(
      text: string,
      ms: number | null = SNACK_MS.notice,
      action?: SnackAction,
    ) {
      return this.show("notice", action?.run, text, {
        ms,
        ...(action ? { actionLabel: action.label } : {}),
      });
    },
    /** Takes it away (✕), or only the one with this id / kind when given. */
    dismiss(which?: { id?: number; kind?: SnackKind }) {
      if (!current) return;
      if (which?.id !== undefined && current.id !== which.id) return;
      if (which?.kind !== undefined && current.kind !== which.kind) return;
      set(null);
    },
    /** "Tentar de novo": the snackbar goes, then the action runs again. */
    retry() {
      const run = current?.retry;
      set(null);
      run?.();
    },
  };
}
export type Snackbar = ReturnType<typeof createSnackbar>;
/** The app's one snackbar (RoomSnackbar.svelte shows it in a room, AppSnackbar.svelte elsewhere). A failed background
 *  action anywhere calls `show`. */
export const snackbar = createSnackbar();
/** How many RoomSnackbars are on screen: with none, AppSnackbar draws the snackbar (one place at a time). */
const hostCount = writable(0);
export const snackbarHosts = readonly(hostCount);
/** A RoomSnackbar on screen (its `onMount`): returns its cleanup. */
export function attachSnackbarHost() {
  hostCount.update((n) => n + 1);
  return () => hostCount.update((n) => n - 1);
}
/** A notice that stays until it is solved (an `$effect` returns this): shown once, taken away by the cleanup. */
export function holdNotice(text: string, action: SnackAction) {
  const id = snackbar.notice(text, null, action);
  return () => snackbar.dismiss({ id });
}
