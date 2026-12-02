/** Delay after a Codex wake has already been queued but the no-socket MCP fallback still sees it unread. */
export function codexWakeFallbackDelay(key: string, sent: string, sentAt: number, now: number): number {
  return key === sent && now - sentAt <= 10 * 60_000 ? 60_000 : 2_000;
}
