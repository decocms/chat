import { readable } from "svelte/store";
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

let retry = () => {};
/** "Tentar de novo" of "Sem conexão": connects now. */
export const retryConnection = () => retry();
/** The app's connection, for the composer's slot: the realtime socket and the browser's online state. */
export const connection = readable<ConnectionPhase>("hidden", (set) => {
  const status = createConnectionStatus({ reconnect: reconnectRealtime });
  retry = () => status.retry();
  const online = () =>
    typeof navigator === "undefined" || navigator.onLine !== false;
  const check = () =>
    status.update(
      connectionDown(realtimeState(), realtimeOpened(), online()),
      !online(),
    );
  const stopState = status.state.subscribe(set),
    stopRealtime = listenRealtime(check);
  window.addEventListener("online", check);
  window.addEventListener("offline", check);
  check();
  return () => {
    retry = () => {};
    window.removeEventListener("online", check);
    window.removeEventListener("offline", check);
    stopRealtime();
    status.dispose();
    stopState();
  };
});
