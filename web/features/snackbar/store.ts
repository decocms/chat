import { computed, createCell, type Reading } from "../../lib/cell.svelte";
import { clientClock, type ClientClock } from "../../lib/client/clock";
import { pass, SLOT_STAYS_MS, type SlotResult } from "../composer/slotMachine";
import {
  failureSnack,
  noticeTone,
  SNACK_MS,
  snackRetries,
  type SnackKind,
  type SnackTone,
} from "./model";

/** A result of what the person did: one row of the composer's slot (composer/ComposerSlot.svelte). */
export type Snack = SlotResult & {
  kind: SnackKind;
  tone: SnackTone;
  /** Its own sentence (a `t()` key) in place of the kind's line: the failed action's, or a known reason's. */
  text?: string;
  /** "Tentar de novo": repeats the action. Absent: no button. */
  retry?: () => void;
  /** The button's own label (a `t()` key: "Desfazer", "Recarregar") in place of "Tentar de novo". */
  actionLabel?: string;
  /** It went without its button (its time ended, ✕, `dismiss`): "Feito" then sends what "Desfazer" held. */
  onend?: () => void;
};
/** A notice's button: its label (a `t()` key) and what it does. */
type SnackAction = { label: string; run: () => void };
const TICK_MS = 250;
type SnackClock = ClientClock & { now(): number };
/** The results, the newest first. The slot shows one at a time and says which one is on screen (`watch`). */
export function createSnackbar(
  clock: SnackClock = { ...clientClock, now: () => performance.now() },
) {
  const state = createCell<readonly Snack[]>([]);
  let timer: unknown,
    seen: number | null = null,
    held = () => false,
    at = 0,
    next = 0;
  const set = (value: readonly Snack[]) => {
    if (timer === undefined) at = clock.now();
    state.set(value);
    if (value.some((snack) => !snack.settled))
      timer ??= clock.schedule(tick, TICK_MS);
    else if (timer !== undefined) {
      clock.cancel(timer);
      timer = undefined;
    }
  };
  /** The time that went by, by the clock: a browser runs the timers of a tab in the background late. */
  function advance() {
    const now = clock.now(),
      { results, ended } = pass(state.peek(), now - at, seen, held());
    at = now;
    set(results);
    for (const snack of ended) snack.onend?.();
  }
  function tick() {
    timer = undefined;
    advance();
  }
  const drop = (gone: (snack: Snack) => boolean) => {
    const list = state.peek(),
      ended = list.filter(gone);
    if (!ended.length) return;
    set(list.filter((snack) => !gone(snack)));
    for (const snack of ended) snack.onend?.();
  };
  return {
    state: state as Reading<readonly Snack[]>,
    current: () => state.peek()[0] ?? null,
    /** `text`: its own sentence (a `t()` key) in place of the kind's line. `ms`: its own time (a notice's); null:
     *  until its caller takes it away. */
    show(
      kind: SnackKind,
      retry?: () => void,
      text?: string,
      options: {
        ms?: number | null;
        actionLabel?: string;
        tone?: SnackTone;
        onend?: () => void;
        /** An error of the composer's field itself (slotMachine.ts). */
        field?: boolean;
      } = {},
    ) {
      // The time until now is of those that are here, not of this one.
      if (timer !== undefined) advance();
      const ms = options.ms !== undefined ? options.ms : SNACK_MS[kind],
        button = !!retry && snackRetries(kind),
        tone = options.tone ?? (kind === "notice" ? "done" : "failed");
      const snack: Snack = {
        id: ++next,
        kind,
        tone,
        left: ms ?? SLOT_STAYS_MS,
        waits: button || tone === "failed",
        stays: ms === null,
        settled: false,
        ...(options.field ? { field: true } : {}),
        ...(text ? { text } : {}),
        ...(button ? { retry } : {}),
        ...(button && options.actionLabel
          ? { actionLabel: options.actionLabel }
          : {}),
        ...(options.onend ? { onend: options.onend } : {}),
      };
      // The same line twice is one line. A failure ends what said that it was done ("Thread deletada" that was not),
      // but not one whose action waits for its end ("Feito"): that would send it before its time.
      drop(
        (old) =>
          (old.kind === kind && old.text === snack.text) ||
          (tone === "failed" && old.tone === "done" && !old.onend),
      );
      set([snack, ...state.peek()]);
      return snack.id;
    },
    /** A failed background action (model.ts failureSnack): `action` is its line, "Não deu para <ação>.". "Tentar de
     *  novo" only when the reason is not known: a known refusal would come again. */
    fail(reason: unknown, action: string, retry?: () => void) {
      const f = failureSnack(reason, action);
      return this.show(f.kind, f.retries ? retry : undefined, f.text);
    },
    /** A line of the room ("Copiado"; "Thread deletada" with "Desfazer"; "O arquivo não fechou." with "Recarregar",
     *  `ms` null: until it is solved). `text` is a `t()` key or text already in the person's language. `tone`: its
     *  icon, when the text does not say it (model.ts noticeTone). */
    notice(
      text: string,
      ms: number | null = SNACK_MS.notice,
      action?: SnackAction,
      options: { tone?: SnackTone; onend?: () => void } = {},
    ) {
      return this.show("notice", action?.run, text, {
        ms,
        tone: options.tone ?? noticeTone(text, action?.label),
        ...(options.onend ? { onend: options.onend } : {}),
        ...(action ? { actionLabel: action.label } : {}),
      });
    },
    /** Takes the newest away (✕), or the one with this id, or those of this kind. */
    dismiss(which?: { id?: number; kind?: SnackKind }) {
      const id =
        which?.kind === undefined
          ? (which?.id ?? state.peek()[0]?.id)
          : which.id;
      drop(
        (snack) =>
          (id === undefined || snack.id === id) &&
          (which?.kind === undefined || snack.kind === which.kind),
      );
    },
    /** Its button (the newest one's without `id`): the line goes, then the action runs. */
    retry(id: number | undefined = state.peek()[0]?.id) {
      const list = state.peek(),
        run = list.find((snack) => snack.id === id)?.retry;
      set(list.filter((snack) => snack.id !== id));
      run?.();
    },
    /** The slot on screen shows this result (null: none). `hold`: a finger or the keyboard is on it now. Returns the
     *  stop, which does nothing once another slot watches. */
    watch(id: number | null, hold: () => boolean = () => false) {
      seen = id;
      held = hold;
      return () => {
        if (held === hold) seen = null;
      };
    },
  };
}
/** The app's results. An action anywhere calls `show`, `fail` or `notice`; the slot on screen draws them. */
export const snackbar = createSnackbar();
/** The slots on screen that can draw the results and the connection: a composer's, the call's stage. The newest one
 *  does. With none, the one at the foot of the app does (application/AppShell.svelte). */
const hosts = createCell<readonly number[]>([]);
export const slotHost = computed(() => hosts.current.at(-1) ?? null);
let hostId = 0;
/** A slot came on screen. Returns its id, and what to call when it goes. */
export function attachSlotHost() {
  const id = ++hostId;
  hosts.update((list) => [...list, id]);
  return {
    id,
    detach: () => hosts.update((list) => list.filter((one) => one !== id)),
  };
}
/** A failure that stays until it is solved (an `$effect` returns this): shown once, taken away by the cleanup. */
export function holdNotice(text: string, action: SnackAction) {
  const id = snackbar.notice(text, null, action, { tone: "failed" });
  return () => snackbar.dismiss({ id });
}
