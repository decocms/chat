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
};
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
    /** `text`: its own sentence (a `t()` key) in place of the kind's line. */
    show(kind: SnackKind, retry?: () => void, text?: string) {
      const snack: Snack = {
        id: ++next,
        kind,
        ...(text ? { text } : {}),
        ...(retry && snackRetries(kind) ? { retry } : {}),
      };
      set(snack);
      const ms = SNACK_MS[kind];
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
/** The app's one snackbar (RoomSnackbar.svelte shows it). A failed background action anywhere calls `show`. */
export const snackbar = createSnackbar();
