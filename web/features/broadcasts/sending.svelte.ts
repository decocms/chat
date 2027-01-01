import { untrack } from "svelte";
import { errorText } from "../snackbar/errors";
import type { BroadcastApi } from "./api";
import { BROADCAST_UNDO_MS } from "./composer";
import type { BroadcastDraft, BroadcastScreen } from "./draft.svelte";
import type { Copy } from "./model";
import type { BroadcastPreview } from "./preview.svelte";

/** "Enviar": 5 s of "Desfazer" (only the app knows about them), then one request. */
export function createBroadcastSending(
  screen: BroadcastScreen<{
    api: BroadcastApi;
    t: Copy;
    sent: (id: string) => void;
  }>,
  draft: BroadcastDraft,
  preview: BroadcastPreview,
) {
  let sendAt = $state.raw<number | null>(null);
  let now = $state.raw(Date.now());
  let sending = $state.raw(false);
  let error = $state.raw("");
  let undoTimer: ReturnType<typeof setTimeout> | undefined;
  let tick: ReturnType<typeof setInterval> | undefined;
  const ready = () => draft.written && preview.count > 0 && !preview.over;

  function stop() {
    clearTimeout(undoTimer);
    clearInterval(tick);
    sendAt = null;
  }
  async function send() {
    sending = true;
    try {
      const out = await screen.api.send(
        draft.message(),
        AbortSignal.timeout(20_000),
      );
      draft.reset();
      preview.clear();
      error = "";
      screen.sent(out.id);
    } catch (e) {
      // Never the server's text (snackbar/errors.ts): the code's sentence, else the action's.
      error = screen.t(errorText(e, "Comunicado não enviado."));
    } finally {
      sending = false;
    }
  }
  const waiting = () => sendAt !== null;
  // Closing the dialog during the 5 s is "Desfazer".
  $effect(() => {
    if (!screen.open && untrack(waiting)) stop();
  });
  $effect(() => stop);

  return {
    /** The 5 s of "Desfazer" run. */
    get waiting() {
      return waiting();
    },
    /** The seconds left of them. */
    get left() {
      return sendAt ? Math.max(1, Math.ceil((sendAt - now) / 1000)) : 0;
    },
    get sending() {
      return sending;
    },
    get error() {
      return error;
    },
    /** The draft does not change now: it is about to go, or going. */
    get locked() {
      return waiting() || sending;
    },
    get ready() {
      return ready();
    },
    /** "Enviar": 5 s of "Desfazer" first; only then the request. */
    start() {
      if (!ready() || waiting() || sending) return;
      error = "";
      now = Date.now();
      sendAt = now + BROADCAST_UNDO_MS;
      tick = setInterval(() => (now = Date.now()), 250);
      undoTimer = setTimeout(() => {
        stop();
        void send();
      }, BROADCAST_UNDO_MS);
    },
    stop,
  };
}

export type BroadcastSending = ReturnType<typeof createBroadcastSending>;
