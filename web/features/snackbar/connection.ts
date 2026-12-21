import { clientClock, type ClientClock } from "../../lib/client/clock";
import { CONN_DELAY_MS } from "./model";
import type { Snackbar } from "./store";

/**
 * The connection snackbar: "Sem conexão. Reconectando…" after CONN_DELAY_MS without a connection, until it is back,
 * then "Conectado." for 2 s. A drop shorter than CONN_DELAY_MS shows nothing. Its "Tentar de novo" connects again now.
 * `update(down)` is called with each change of the connection (RoomSnackbar.svelte: the realtime socket and the
 * browser's online state).
 */
export function createConnectionNotice(options: {
  snackbar: Snackbar;
  reconnect: () => void;
  clock?: ClientClock;
}) {
  const clock = options.clock ?? clientClock;
  let down = false,
    timer: unknown,
    shown: number | null = null;
  const stopTimer = () => {
    if (timer !== undefined) clock.cancel(timer);
    timer = undefined;
  };
  // "Tentar de novo" connects now; the line stays while the connection is still down.
  const show = () => {
    shown = options.snackbar.show("conn", () => {
      options.reconnect();
      if (down) show();
    });
  };
  return {
    update(next: boolean) {
      if (next === down) return;
      down = next;
      if (down) {
        stopTimer();
        timer = clock.schedule(() => {
          timer = undefined;
          if (down) show();
        }, CONN_DELAY_MS);
        return;
      }
      stopTimer();
      // "Conectado." only after "Sem conexão.": a drop nobody saw needs no "back". It takes the place of the
      // connection's line even when the person closed it; another snackbar shown since then stays.
      const was = shown;
      shown = null;
      if (was === null) return;
      const current = options.snackbar.current();
      if (!current || current.id === was) options.snackbar.show("back");
    },
    dispose() {
      stopTimer();
      if (shown !== null) options.snackbar.dismiss({ id: shown });
      shown = null;
    },
  };
}
/** The connection is down: the browser is offline, or the realtime socket that was open is not open now. Before the
 *  socket opened the first time ("unknown", the first "connecting") nothing is down. */
export function connectionDown(
  realtime: "open" | "connecting" | "closed" | "unknown",
  everOpen: boolean,
  browserOnline: boolean,
) {
  return !browserOnline || (everOpen && realtime !== "open");
}
