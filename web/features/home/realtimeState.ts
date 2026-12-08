/** The realtime socket's state (connection.ts), read by the send metrics (composer/sendMetrics.ts) at each submit. */
export type RealtimeState = "open" | "connecting" | "closed" | "unknown";
let state: RealtimeState = "unknown";
export function noteRealtime(next: RealtimeState) {
  state = next;
}
export const realtimeState = () => state;
