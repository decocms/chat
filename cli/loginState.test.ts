import { expect, test } from "bun:test";
import { loginState } from "./loginState";

const NOW = 1_000_000_000;
const HOUR = 3_600_000;
test("one rule for status and doctor", () => {
  const live = { refresh_token: "r", expires_at: NOW + HOUR };
  expect(loginState(null, false, NOW)).toBe("none");
  expect(loginState(null, true, NOW)).toBe("none");
  expect(loginState(live, false, NOW)).toBe("ok");
  expect(loginState(live, true, NOW)).toBe("refused");
  // Expired, but it renews by itself.
  expect(loginState({ refresh_token: "r", expires_at: 1 }, false, NOW)).toBe("ok");
  expect(loginState({ expires_at: 1 }, false, NOW)).toBe("expired");
  expect(loginState({ expires_at: NOW + HOUR }, false, NOW)).toBe("ok");
  expect(loginState({ refresh_token: "r", expires_at: 1 }, true, NOW)).toBe("refused");
});
