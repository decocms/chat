// The environment of the runner's calls for an agent (cli/agentEnv.ts): the agent's own session, never another one.
import { expect, test } from "bun:test";
import { agentCallEnv, agentCallSession, claudeSettings } from "../cli/agentEnv";

const token = "a_00000000000000000000000000000000:11111111111111111111111111111111";

test("a Codex call is its thread, not a Claude Code session (deco-chat-product, 02/12)", () => {
  const env = agentCallEnv({ PATH: "/bin" }, { kind: "codex", session: "01a234bc-2891-7bb2-b6e7-90c886497d19", room: "f94aedb83899", token });
  expect(env.CODEX_THREAD_ID).toBe("01a234bc-2891-7bb2-b6e7-90c886497d19");
  expect(env.CLAUDE_CODE_SESSION_ID).toBeUndefined();
  expect(env.DECO_CHAT_AGENT_ID).toBe(token);
  expect(env.DECO_CHAT_ROOM).toBe("f94aedb83899");
  expect(env.PATH).toBe("/bin");
});

test("a Claude call is its session", () => {
  const env = agentCallEnv({}, { kind: "claude", session: "0d66e626-313f-415e-b705-11566d1ba08c", room: "r", token });
  expect(env.CLAUDE_CODE_SESSION_ID).toBe("0d66e626-313f-415e-b705-11566d1ba08c");
  expect(env.CODEX_THREAD_ID).toBeUndefined();
});

test("the session variables of the runner's own environment are not passed on", () => {
  const base = { CLAUDE_CODE_SESSION_ID: "runner-parent-session", CODEX_THREAD_ID: "runner-parent-thread" };
  const env = agentCallEnv(base, { kind: "codex", session: null, room: "r", token });
  expect(env.CLAUDE_CODE_SESSION_ID).toBeUndefined();
  expect(env.CODEX_THREAD_ID).toBeUndefined();
});

test("a fresh Codex waits for its new thread instead of using a conflicting old thread", () => {
  const old = "01a234bc-2891-7bb2-b6e7-90c886497d19";
  expect(agentCallSession("codex", undefined, old, true)).toBeUndefined();
  expect(agentCallSession("codex", undefined, "01b234bc-2891-7bb2-b6e7-90c886497d19", false))
    .toBe("01b234bc-2891-7bb2-b6e7-90c886497d19");
  expect(agentCallSession("codex", "01c234bc-2891-7bb2-b6e7-90c886497d19", old, true))
    .toBeUndefined();
});

test("room calls follow the server's current session after /clear", () => {
  const launched = "01a234bc-2891-7bb2-b6e7-90c886497d19";
  const current = "01b234bc-2891-7bb2-b6e7-90c886497d19";
  expect(agentCallSession("claude", launched, current)).toBe(current);
  expect(agentCallSession("codex", launched, current)).toBe(current);
  expect(agentCallSession("claude", launched, undefined)).toBe(launched);
});

test("room calls wait rather than use the runner identity when no agent session is known", () => {
  expect(agentCallSession("claude", undefined, undefined)).toBeUndefined();
  expect(agentCallSession("codex", undefined, undefined)).toBeUndefined();
});

test("the agent's Claude gets its launch token and room in its settings env (Windows has no other way)", () => {
  const s = JSON.parse(claudeSettings({ DECO_CHAT_ROOM: "3b397ec35510", DECO_CHAT_AGENT_ID: token }));
  expect(s.env).toEqual({ DECO_CHAT_ROOM: "3b397ec35510", DECO_CHAT_AGENT_ID: token });
  expect(s.permissions).toEqual({ disableAutoMode: "disable" });
  expect(JSON.parse(claudeSettings({}))).toEqual({ permissions: { disableAutoMode: "disable" } });
});
