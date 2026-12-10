// The accounts the agent CLIs on this computer are logged in with, for the runner's usage report
// (shared/subscriptionUsage.ts): Claude Code's in ~/.claude.json (`oauthAccount`), Codex's in ~/.codex/auth.json (the
// payload of its `id_token`). Only the email, plan and org leave this file: never a token. A missing or broken file is
// no account. ~/.claude.json can be large and the runner asks often, so each file is parsed again only when it changes.
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  claudeAccountFromConfig,
  codexAccountFromAuth,
  type UsageAccount,
} from "../shared/subscriptionUsage";

/** Where each client keeps its login: Claude Code's config follows CLAUDE_CONFIG_DIR, Codex's follows CODEX_HOME. */
export const accountFiles = (
  home: string,
  env: Record<string, string | undefined> = process.env,
) => ({
  claude: join(env.CLAUDE_CONFIG_DIR || home, ".claude.json"),
  codex: join(env.CODEX_HOME || join(home, ".codex"), "auth.json"),
});

export type FileAccount = { account: UsageAccount; at: number };
const cache = new Map<
  string,
  { stamp: string; value: FileAccount | undefined }
>();
/** The account in one file and the file's change time (epoch ms), read again only when its size or time changed. */
function fromFile(
  file: string,
  parse: (json: unknown) => UsageAccount | undefined,
): FileAccount | undefined {
  let stamp: string, at: number;
  try {
    const st = statSync(file);
    if (!st.isFile() || st.size > 64 << 20) return;
    at = Math.round(st.mtimeMs) || 1;
    stamp = `${st.size}:${st.mtimeMs}`;
  } catch {
    cache.delete(file);
    return;
  }
  const hit = cache.get(file);
  if (hit && hit.stamp === stamp) return hit.value;
  let value: FileAccount | undefined;
  try {
    const account = parse(JSON.parse(readFileSync(file, "utf8")));
    value = account ? { account, at } : undefined;
  } catch {
    value = undefined;
  }
  cache.set(file, { stamp, value });
  return value;
}

/** The account of each client on this computer, when it is logged in. */
export function localAccounts(
  home: string,
  env: Record<string, string | undefined> = process.env,
): { claude?: FileAccount; codex?: FileAccount } {
  const f = accountFiles(home, env);
  const claude = fromFile(f.claude, claudeAccountFromConfig);
  const codex = fromFile(f.codex, codexAccountFromAuth);
  return { ...(claude ? { claude } : {}), ...(codex ? { codex } : {}) };
}
