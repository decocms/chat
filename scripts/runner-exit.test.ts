// A refused login stops the runner instead of starting it again every second (cli/runnerExit.ts, Gui's Mac 2026-12-08).
import { expect, test } from "bun:test";
import { hubProxy } from "../cli/hubProxy";
import {
  hubErrorExit,
  NEEDS_LOGIN,
  RUNNER_UPDATED,
  runnerRestart,
} from "../cli/runnerExit";

test("a refused login exits NEEDS_LOGIN, not RUNNER_UPDATED, and watch waits for a new login", async () => {
  // The hub's session() throws die's error: "Could not refresh the session", code NEEDS_LOGIN.
  const proxy = hubProxy({
    session: async () => {
      throw Object.assign(new Error("Could not refresh the session."), {
        code: NEEDS_LOGIN,
      });
    },
    machine: () => ({}),
    fetch: async () => {
      throw new Error("no call to deco.chat");
    },
  });
  const a = await proxy.mcp(
    JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call" }),
    {},
  );
  expect(a.error).toBe("login");
  const code = hubErrorExit(a.error as string);
  expect(code).toBe(NEEDS_LOGIN);
  expect(code).not.toBe(RUNNER_UPDATED);
  expect(runnerRestart(code)).toBe("login");
  // Other permanent errors are not an update either; an update still starts at once.
  expect(hubErrorExit("fatal")).not.toBe(RUNNER_UPDATED);
  expect(runnerRestart(hubErrorExit("fatal"))).toBe("later");
  expect(runnerRestart(RUNNER_UPDATED)).toBe("now");
  expect(runnerRestart(null)).toBe("later");
});
