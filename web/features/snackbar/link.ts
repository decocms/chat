import { createSubscriber } from "svelte/reactivity";
import type { Reading } from "../../lib/cell.svelte";
import {
  listenRealtime,
  realtimeOpened,
  realtimeState,
  reconnectRealtime,
} from "../home/realtimeState";
import {
  connectionDown,
  createConnectionStatus,
  type ConnectionPhase,
} from "./connection";

const status = createConnectionStatus({ reconnect: reconnectRealtime });
/** "Tentar de novo" of "Sem conexão": connects now. */
export const retryConnection = () => status.retry();
/** From the first slot that reads the connection to the last one that goes. */
const listen = createSubscriber(() => {
  const online = () =>
    typeof navigator === "undefined" || navigator.onLine !== false;
  const check = () =>
    status.update(
      connectionDown(realtimeState(), realtimeOpened(), online()),
      !online(),
    );
  const stopRealtime = listenRealtime(check);
  window.addEventListener("online", check);
  window.addEventListener("offline", check);
  check();
  return () => {
    window.removeEventListener("online", check);
    window.removeEventListener("offline", check);
    stopRealtime();
    status.dispose();
  };
});
/** The app's connection, for the composer's slot: the realtime socket and the browser's online state. */
export const connection: Reading<ConnectionPhase> = {
  get current() {
    listen();
    return status.state.current;
  },
  peek: status.state.peek,
};
