// The old names (before the rename to deco.chat, Nov 2026) that the .mjs hooks still accept: the old command of the
// CLI, its old folder and its old environment variables. The .sh hooks have the same in legacy.sh. The final purge
// deletes both files (docs/workflow.md, "Old names").
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** The old command of the deco-chat CLI (the same CLI). */
export const OLD_CLI = "vibebook";

/** A `ps` line of a running listen of the CLI, by its new or its old command. */
export const LISTEN_PROCESS = /(vibebook|deco-chat).*listen|cli\.mjs.*listen/;

/** The CLI's folder: DECO_CHAT_HOME, else VIBEBOOK_HOME, else ~/.deco-chat, else the old ~/.vibebook. */
export const cliHome = (env = process.env) =>
  env.DECO_CHAT_HOME ||
  env.VIBEBOOK_HOME ||
  (existsSync(join(homedir(), ".deco-chat")) ? join(homedir(), ".deco-chat") : join(homedir(), ".vibebook"));
