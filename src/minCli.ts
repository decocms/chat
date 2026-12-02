// The minimum CLI for the room tools (owner decision 5, Dec 2026): a deco-chat CLI older than this gets its room tools
// refused with "atualize: npm i -g @decocms/chat@latest", so a process that binds agents the old way stops instead of making new
// agents and names. Only the room tools: claude_rooms (the runner's check-in, which also updates the app), status and
// the tools of no room keep working, so the machine can still update itself.
//
// Only a CLI that says its version (x-deco-chat-cli, sent from 1.10.1) is checked. A client with no version (an MCP
// client, a CLI before 1.10.1) is not refused here.
// The floor is the worker var MIN_CLI_VERSION when set (raise it there once the new CLI is out), else MIN_CLI.

/** The default floor. */
export const MIN_CLI = "1.10.8";

/** x.y.z → numbers; anything else → null. */
const parts = (v: string | null | undefined) => {
  const m = v?.trim().match(/^(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
};

/** The floor in force: a valid MIN_CLI_VERSION, else MIN_CLI. */
export const minCli = (configured?: string | null) => (parts(configured) ? configured!.trim() : MIN_CLI);

/** True when a CLI of `version` is older than `min`. No version (or an odd one): false. */
export function cliTooOld(version: string | null | undefined, min: string): boolean {
  const a = parts(version),
    b = parts(min);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}

/** Tools that act in a room: every tool that takes room_id, and the listen. Not the runner's check-in. */
export function isRoomTool(name: string, props: Record<string, unknown> | undefined): boolean {
  if (name === "claude_rooms") return false;
  return name === "wait_for_messages" || !!props && "room_id" in props;
}

/** The refusal its Claude reads (Portuguese first: the owner's words). */
export const tooOldWords = (version: string, min: string) =>
  `atualize: npm i -g @decocms/chat@latest (this deco-chat CLI is ${version}; deco.chat's room tools need ${min} or newer. Update it with npm i -g @decocms/chat@latest or bunx @decocms/chat@latest, then start listen again.)`;
