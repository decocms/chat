import { nudgeNextAt, type BroadcastTrack } from "../../../shared/broadcast";
import { errorText } from "../snackbar/errors";
import type { BroadcastApi } from "./api";
import type { Copy } from "./model";

/** "Lembrar pendentes" and "Encerrar" of one tracking card, on the card and in "Ver todos". */
export function createTracking(
  track: () => BroadcastTrack,
  api: BroadcastApi,
  t: Copy,
) {
  // "Lembrar pendentes": the server says when it works again (429 next_at); the card's nudged_at says it too.
  let now = $state.raw(Date.now());
  let nudgeBusy = $state.raw(false);
  let nudgeAt = $state.raw<number | null>(null);
  let nudged = $state.raw<number | null>(null);
  let error = $state.raw("");
  const nextAt = $derived(
    Math.max(nudgeAt ?? 0, nudgeNextAt(track().nudged_at, now) ?? 0) || null,
  );
  $effect(() => {
    if (!nextAt) return;
    const timer = setTimeout(
      () => (now = Date.now()),
      Math.min(60_000, Math.max(1000, nextAt - Date.now())),
    );
    return () => clearTimeout(timer);
  });
  /** Never the server's text (snackbar/errors.ts): the code's sentence, else the action's. */
  const failure = (e: unknown, action: string) => t(errorText(e, action));

  // "Encerrar": a confirm first (the pending people lose the wait; their threads stay).
  let closing = $state.raw(false);
  let closeBusy = $state.raw(false);
  let closeError = $state.raw("");

  return {
    /** When "Lembrar pendentes" works again; null: now. */
    get nextAt() {
      return nextAt;
    },
    get nudgeBusy() {
      return nudgeBusy;
    },
    /** A reminder went from this card, since it is on screen. */
    get sent() {
      return nudged !== null;
    },
    get error() {
      return error;
    },
    get closing() {
      return closing;
    },
    get closeBusy() {
      return closeBusy;
    },
    get closeError() {
      return closeError;
    },
    async nudge(pending: number) {
      if (nudgeBusy || track().closed_at || nextAt || !pending) return;
      nudgeBusy = true;
      error = "";
      try {
        const out = await api.nudge(track().id, AbortSignal.timeout(15_000));
        if ("too_soon" in out) nudgeAt = out.too_soon || null;
        else {
          nudged = out.nudged;
          nudgeAt = out.next_at;
        }
        now = Date.now();
      } catch (e) {
        error = failure(e, "Não deu para lembrar quem falta.");
      } finally {
        nudgeBusy = false;
      }
    },
    askClose() {
      closing = true;
    },
    cancelClose() {
      closing = false;
    },
    async close() {
      if (closeBusy) return;
      closeBusy = true;
      closeError = "";
      try {
        await api.close(track().id, AbortSignal.timeout(15_000));
        closing = false;
      } catch (e) {
        closeError = failure(e, "Não deu para encerrar o comunicado.");
      } finally {
        closeBusy = false;
      }
    },
  };
}

export type Tracking = ReturnType<typeof createTracking>;
