// Whether a CLI process may spend the session's refresh token on POST /oauth/token, kept in one file for every process
// of the machine (~/.deco-chat/refresh-gate.json). Before, each process that found the access token expired asked
// again: a refresh token that deco.chat had refused (400 invalid_grant) was posted by every call, hook, hub request and
// runner start, about once a second for hours (2026-12-21, `Bun/1.4.4` from one machine). Now:
// - refused (400/401): that refresh token is never posted again; the CLI says "run deco-chat login" and exits
//   NEEDS_LOGIN at once. `deco-chat login` writes a new token, which the gate does not know, so it goes.
// - transient (5xx, no network): the next try waits, 5 s doubling to 10 min, jittered (x0.5-1.5) so the machines
//   behind one outage do not all come back in the same second. A success clears it.
import { createHash } from "node:crypto";

export type RefreshGate = {
  /** The refresh token this state is about (a hash: the file never holds the token). */
  token: string;
  /** deco.chat refused it: only a new login helps. */
  refused?: number;
  /** Transient failures in a row, and no new try before `until` (ms). */
  failures?: number;
  until?: number;
};

export const REFRESH_BACKOFF_MIN_MS = 5_000;
export const REFRESH_BACKOFF_MAX_MS = 10 * 60_000;

export const tokenHash = (refreshToken: string) =>
  createHash("sha256").update(refreshToken).digest("hex").slice(0, 32);

/** Before a refresh: "go", "refused" (this token was refused: log in) or "wait" (backing off until `until`). */
export function refreshAllowed(
  gate: RefreshGate | null,
  refreshToken: string,
  now: number,
): { go: true } | { go: false; why: "refused" } | { go: false; why: "wait"; until: number } {
  if (!gate || gate.token !== tokenHash(refreshToken)) return { go: true };
  if (gate.refused) return { go: false, why: "refused" };
  if (gate.until && now < gate.until) return { go: false, why: "wait", until: gate.until };
  return { go: true };
}

/** After a refresh: the new state (null: nothing to keep, the file goes). `random` in [0, 1). */
export function afterRefresh(
  gate: RefreshGate | null,
  refreshToken: string,
  outcome: "ok" | "refused" | "transient",
  now: number,
  random: number = Math.random(),
): RefreshGate | null {
  if (outcome === "ok") return null;
  const token = tokenHash(refreshToken);
  if (outcome === "refused") return { token, refused: now };
  const failures = (gate?.token === token ? (gate.failures ?? 0) : 0) + 1;
  const base = Math.min(REFRESH_BACKOFF_MIN_MS * 2 ** (failures - 1), REFRESH_BACKOFF_MAX_MS);
  return { token, failures, until: now + Math.round(base * (0.5 + random)) };
}

/** What a refresh's HTTP status means: 400/401 (invalid_grant, a revoked or used token) only a login fixes. */
export const refreshOutcome = (status: number): "ok" | "refused" | "transient" =>
  status === 400 || status === 401 ? "refused" : status >= 200 && status < 300 ? "ok" : "transient";

/** How long a refresh still backs off (ms, 0: it may go now). `deco-chat watch` waits this before it starts the runner
 *  again after an exit 75, so a runner that cannot refresh is not started every second. */
export const refreshBackoffLeft = (gate: RefreshGate | null, now: number) =>
  gate?.until && !gate.refused ? Math.max(0, gate.until - now) : 0;
