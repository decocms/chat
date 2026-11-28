// The old vibebook names that this CLI fell back to (shared/legacy.ts, CLI_FALLBACKS). The CLI sends them in
// x-deco-chat-legacy with its version in x-deco-chat-cli, so the Worker can count who still needs each fallback.
import { CLI_FALLBACKS } from "../shared/legacy";

export type Fallback = keyof typeof CLI_FALLBACKS;

/** True when `env` has a VIBEBOOK_<X> without its DECO_CHAT_<X> twin. Read it before the CLI copies the new names onto
 *  the old ones. A child of a new CLI gets both names, so it does not count. */
export const oldEnvNames = (env: Record<string, string | undefined>) =>
  Object.keys(env).some((k) => k.startsWith("VIBEBOOK_") && env[k] !== undefined && env[`DECO_CHAT_${k.slice(9)}`] === undefined);

/** The headers for one request: the version always, the fallbacks when there are some. ASCII only. */
export function legacyHeaders(version: string, used: ReadonlySet<Fallback>): Record<string, string> {
  const list = (Object.keys(CLI_FALLBACKS) as Fallback[]).filter((f) => used.has(f));
  return { "x-deco-chat-cli": version, ...(list.length ? { "x-deco-chat-legacy": list.join(",") } : {}) };
}
