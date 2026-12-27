// Which agent session runs this CLI: Claude Code, Codex or OpenCode. Each one puts its session id in the environment of
// the commands that it runs, and a command inherits the variables of every client above it. With more than one id:
// - Claude Code comes before Codex: a Claude started from a Codex shell inherits CODEX_THREAD_ID.
// - With OpenCode's id there too, the nearest client above this process decides. The environment cannot say it: OpenCode
//   2 runs commands in a background service, so a service that a Claude started (or an OpenCode opened from a Claude)
//   has both ids, and so has a Claude opened from an OpenCode shell. When no client is found, Claude Code comes first.
import { createHash } from "node:crypto";

export type ClientKind = "claude" | "codex" | "opencode";
export type ClientSession = { kind: ClientKind; id: string };

/** The variable that holds each client's session id. */
export const SESSION_ENV = {
  claude: "CLAUDE_CODE_SESSION_ID",
  codex: "CODEX_THREAD_ID",
  opencode: "OPENCODE_SESSION_ID",
} as const satisfies Record<ClientKind, string>;
/** The OpenCode session that the runner's launch token (DECO_CHAT_AGENT_ID) is for. A subagent, and a session that runs
 *  after a restart of the service, get the service's environment, which can hold the token of another agent. */
export const TOKEN_SESSION_ENV = "DECO_CHAT_AGENT_SESSION";

const VALID: Record<ClientKind, RegExp> = {
  claude: /^.+$/s,
  codex: /^[\w-]{8,80}$/,
  opencode: /^ses[\w-]{5,77}$/,
};

/** The session that runs this process, or undefined in a plain terminal. `nearest`: the nearest client above it
 *  (cli/clientPid.ts), asked only when the environment is not enough. */
export function clientSession(
  env: Record<string, string | undefined>,
  nearest: () => ClientKind | undefined,
): ClientSession | undefined {
  const found = (Object.keys(SESSION_ENV) as ClientKind[]).flatMap((kind) => {
    const id = env[SESSION_ENV[kind]];
    return id && VALID[kind].test(id) ? [{ kind, id }] : [];
  });
  if (found.length < 2 || found.at(-1)!.kind !== "opencode") return found[0];
  const kind = nearest();
  return found.find((s) => s.kind === kind) ?? found[0];
}

/** The agent id of a session: `s_` and 32 hex of the hash that the server checks (src/roomAgents.ts verifiedSession). */
export const sessionAgent = (id: string, kind: ClientKind = "claude") =>
  `s_${createHash("sha256")
    .update(`${kind === "claude" ? "claude-code" : kind}:${id}`)
    .digest("hex")
    .slice(0, 32)}`;

/** The session as the CLI sends it (x-deco-chat-session). */
export const sessionHeader = (s: ClientSession) =>
  s.kind === "opencode" ? `opencode:${s.id}` : s.id;
