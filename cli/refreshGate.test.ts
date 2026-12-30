// The refresh gate (cli/refreshGate.ts): a refused refresh token is never posted again, a transient failure backs off
// with jitter, a new login or a success opens the gate. Incident of 2026-12-21: one machine posted a dead refresh token
// to /oauth/token about once a second for hours.
//   bun test cli/refreshGate.test.ts
import { describe, expect, test } from "bun:test";
import {
  afterRefresh,
  REFRESH_BACKOFF_MAX_MS,
  REFRESH_BACKOFF_MIN_MS,
  refreshAllowed,
  refreshBackoffLeft,
  refreshOutcome,
  tokenHash,
  type RefreshGate,
} from "./refreshGate";

const T0 = 1_000_000;

describe("refresh gate", () => {
  test("no state: the refresh goes", () => {
    expect(refreshAllowed(null, "rt1", T0)).toEqual({ go: true });
  });

  test("400 or 401 (invalid_grant): that token is refused for good, with no time limit", () => {
    expect(refreshOutcome(400)).toBe("refused");
    expect(refreshOutcome(401)).toBe("refused");
    const gate = afterRefresh(null, "rt1", "refused", T0);
    expect(refreshAllowed(gate, "rt1", T0 + 1)).toEqual({ go: false, why: "refused" });
    expect(refreshAllowed(gate, "rt1", T0 + 365 * 86_400_000)).toEqual({ go: false, why: "refused" });
    expect(refreshBackoffLeft(gate, T0)).toBe(0); // watch waits for a login, not a timer
  });

  test("a new login's token is not the refused one: it goes", () => {
    const gate = afterRefresh(null, "rt1", "refused", T0);
    expect(refreshAllowed(gate, "rt2", T0 + 1)).toEqual({ go: true });
  });

  test("the file never holds the token itself", () => {
    const gate = afterRefresh(null, "secret-refresh-token", "refused", T0) as RefreshGate;
    expect(JSON.stringify(gate)).not.toContain("secret-refresh-token");
    expect(gate.token).toBe(tokenHash("secret-refresh-token"));
  });

  test("5xx or no network: backs off, doubling, jittered x0.5-1.5, capped", () => {
    expect(refreshOutcome(502)).toBe("transient");
    expect(refreshOutcome(429)).toBe("transient");
    expect(refreshOutcome(200)).toBe("ok");
    let gate: RefreshGate | null = null;
    const waits: number[] = [];
    for (let i = 0; i < 12; i++) {
      gate = afterRefresh(gate, "rt1", "transient", T0, 0.5); // 0.5: no jitter
      waits.push((gate?.until ?? 0) - T0);
    }
    expect(waits.slice(0, 4)).toEqual([1, 2, 4, 8].map((k) => k * REFRESH_BACKOFF_MIN_MS));
    expect(Math.max(...waits)).toBe(REFRESH_BACKOFF_MAX_MS);
    const low = afterRefresh(null, "rt1", "transient", T0, 0) as RefreshGate;
    const high = afterRefresh(null, "rt1", "transient", T0, 0.999) as RefreshGate;
    expect(low.until).toBe(T0 + REFRESH_BACKOFF_MIN_MS * 0.5);
    expect(high.until! - T0).toBeGreaterThan(REFRESH_BACKOFF_MIN_MS * 1.49);
  });

  test("while it backs off, no process posts; after it, one try goes", () => {
    const gate = afterRefresh(null, "rt1", "transient", T0, 0.5);
    const until = T0 + REFRESH_BACKOFF_MIN_MS;
    expect(refreshAllowed(gate, "rt1", T0 + 1)).toEqual({ go: false, why: "wait", until });
    expect(refreshBackoffLeft(gate, T0 + 1)).toBe(REFRESH_BACKOFF_MIN_MS - 1);
    expect(refreshAllowed(gate, "rt1", until)).toEqual({ go: true });
    expect(refreshBackoffLeft(gate, until + 5)).toBe(0);
  });

  test("a success clears the state; a refusal after backoff is final", () => {
    const backing = afterRefresh(null, "rt1", "transient", T0, 0.5);
    expect(afterRefresh(backing, "rt1", "ok", T0)).toBeNull();
    const refused = afterRefresh(backing, "rt1", "refused", T0);
    expect(refreshAllowed(refused, "rt1", T0 + 10 * REFRESH_BACKOFF_MAX_MS)).toEqual({ go: false, why: "refused" });
  });
});
