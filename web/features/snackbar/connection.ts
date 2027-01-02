import { createCell, type Reading } from "../../lib/cell.svelte";
import { clientClock, type ClientClock } from "../../lib/client/clock";
import { CONN_BACK_MS, CONN_DELAY_MS, CONN_OFFLINE_MS } from "./model";

/**
 * The connection, as the composer's slot shows it:
 * - "Reconectando…" after CONN_DELAY_MS without a connection (a shorter drop shows nothing);
 * - "Sem conexão · Tentar de novo" after CONN_OFFLINE_MS, or from CONN_DELAY_MS on when the browser is offline;
 * - "Conectado" for CONN_BACK_MS when the connection is back, only if "Sem conexão" showed; else it just goes.
 * `update(down, offline)` is called with each change of the connection (link.ts: the realtime socket and the
 * browser's online state). "Tentar de novo" connects now and goes back to "Reconectando…".
 */
export type ConnectionPhase = "hidden" | "reconnecting" | "offline" | "back";
export function createConnectionStatus(options: {
  reconnect: () => void;
  clock?: ClientClock;
}) {
  const clock = options.clock ?? clientClock;
  const state = createCell<ConnectionPhase>("hidden");
  let down = false,
    offline = false,
    timer: unknown;
  const stopTimer = () => {
    if (timer !== undefined) clock.cancel(timer);
    timer = undefined;
  };
  const after = (ms: number, run: () => void) => {
    stopTimer();
    timer = clock.schedule(() => {
      timer = undefined;
      run();
    }, ms);
  };
  /** Down for CONN_DELAY_MS: "Reconectando…", or "Sem conexão" when the browser is offline. */
  const reconnecting = () => {
    if (!down) return;
    if (offline) return state.set("offline");
    state.set("reconnecting");
    after(CONN_OFFLINE_MS - CONN_DELAY_MS, () => {
      if (down) state.set("offline");
    });
  };
  return {
    state: state as Reading<ConnectionPhase>,
    update(nextDown: boolean, browserOffline = false) {
      const wasDown = down;
      down = nextDown;
      offline = nextDown && browserOffline;
      if (down && !wasDown) {
        after(CONN_DELAY_MS, reconnecting);
        return;
      }
      if (down) {
        // Still down: the browser went offline while "Reconectando…" showed.
        if (offline && state.peek() === "reconnecting") {
          stopTimer();
          state.set("offline");
        }
        return;
      }
      if (!wasDown) return;
      stopTimer();
      if (state.peek() === "offline") {
        state.set("back");
        after(CONN_BACK_MS, () => state.set("hidden"));
      } else state.set("hidden");
    },
    /** "Tentar de novo": connects now; the slot says "Reconectando…" again while it tries. */
    retry() {
      options.reconnect();
      if (!down || offline) return;
      state.set("reconnecting");
      after(CONN_OFFLINE_MS - CONN_DELAY_MS, () => {
        if (down) state.set("offline");
      });
    },
    /** Nobody listens to the connection now. It can start again. */
    dispose() {
      stopTimer();
      down = offline = false;
      state.set("hidden");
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
