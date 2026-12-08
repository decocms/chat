/** Brief wakes are consumed by the server once, so each response is a new event. */
export function codexNewsKey(
  rooms: readonly { room_id: string; brief?: boolean; last_id?: number; new_messages?: number }[],
  briefEventId: () => string,
): string {
  return JSON.stringify(rooms.map((room) =>
    room.brief ? [room.room_id, "brief", briefEventId()] : [room.room_id, room.last_id ?? room.new_messages],
  ));
}

/** Delay after a Codex wake has already been queued but the no-socket MCP fallback still sees it unread. */
export function codexWakeFallbackDelay(key: string, sent: string, sentAt: number, now: number): number {
  return key === sent && now - sentAt <= 10 * 60_000 ? 60_000 : 2_000;
}

/** A failed queue attempt owns the current notice until it can be delivered.
 * Polling first would replace it, and the server already consumed one-shot wakes. */
export async function deliverCodexWake(
  retryPending: boolean,
  poll: () => Promise<boolean>,
  deliver: () => Promise<boolean>,
): Promise<boolean> {
  return (retryPending || await poll()) && await deliver();
}

/** The pid that the hub watches for this listen's session (src/agentPresence.ts). A Claude's listen gives its Claude.
 * The detached Codex listener gives the Codex pid that the foreground listen found (--codex-pid): a listener that
 * dies or is replaced does not end the session, only the end of the Codex does. Without a valid pid (an older hub
 * that does not pass it, or no Codex ancestor), it gives its own pid. */
export function listenerPresencePid(
  wake: boolean,
  codexPid: string | undefined,
  self: number,
  claude: () => number,
): number {
  if (!wake) return claude();
  const pid = Number(codexPid);
  return Number.isSafeInteger(pid) && pid > 1 ? pid : self;
}
