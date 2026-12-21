/** The realtime socket's state (connection.ts), read by the send metrics (composer/sendMetrics.ts) at each submit, and
 *  by the room's connection snackbar (snackbar/connection.ts). */
export type RealtimeState = "open" | "connecting" | "closed" | "unknown";
let state: RealtimeState = "unknown";
let opened = false;
const listeners = new Set<(state: RealtimeState) => void>();
let reconnect: (() => void) | null = null;
export function noteRealtime(next: RealtimeState) {
  if (next === state) return;
  state = next;
  if (next === "open") opened = true;
  for (const listener of [...listeners]) listener(next);
}
export const realtimeState = () => state;
/** The socket was open once in this page: before that, "connecting" is the first connect, not a drop. */
export const realtimeOpened = () => opened;
/** Calls back on each change of the state. Returns the stop. */
export function listenRealtime(listener: (state: RealtimeState) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
/** The app's "connect again now" (application/services.ts: the personal channel's restart). Returns the stop, which
 *  forgets it only while it is still the current one. */
export function setRealtimeReconnect(next: () => void) {
  reconnect = next;
  return () => {
    if (reconnect === next) reconnect = null;
  };
}
/** Connects the realtime socket again now, without the backoff wait ("Tentar de novo" of the connection snackbar). */
export function reconnectRealtime() {
  reconnect?.();
}
