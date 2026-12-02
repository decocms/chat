/** The environment of a CLI call that the runner makes for one of its agents (the room-question fallback: post,
 *  permission_wait, permission_close). The call must be the agent's own session: the CLI keys a session by
 *  CLAUDE_CODE_SESSION_ID for Claude Code and by CODEX_THREAD_ID for Codex (cli/deco-chat.ts agentId). With the agent's
 *  launch token, another session id binds the agent to a new session, and the server then evicts the agent's real one.
 *  A Codex got CLAUDE_CODE_SESSION_ID=<its thread> here, so the runner's question took @codex from that Codex
 *  (deco-chat-product, 02/12). The session variables of the runner's own environment (a Claude Code that started the
 *  app) are never passed on. */
export function agentCallEnv(
  base: Record<string, string | undefined>,
  a: { kind: "claude" | "codex"; session?: string | null; room: string; token: string },
): Record<string, string | undefined> {
  const env = { ...base };
  delete env.CLAUDE_CODE_SESSION_ID;
  delete env.CODEX_THREAD_ID;
  if (a.session) env[a.kind === "codex" ? "CODEX_THREAD_ID" : "CLAUDE_CODE_SESSION_ID"] = a.session;
  env.DECO_CHAT_ROOM = a.room;
  env.DECO_CHAT_AGENT_ID = a.token;
  return env;
}

/** A resumed Codex thread can belong to another Codex process. Until the server reports the new
 *  thread opened by the runner, room-question calls must wait instead of impersonating that old thread. */
export function agentCallSession(
  kind: "claude" | "codex",
  terminalSession: string | null | undefined,
  desiredSession: string | null | undefined,
  desiredSessionHeldElsewhere = false,
): string | undefined {
  if (kind === "codex" && desiredSessionHeldElsewhere) return undefined;
  // The server's session changes after /clear; the terminal's launch session does not.
  return desiredSession ?? terminalSession ?? undefined;
}
