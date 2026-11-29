// Use of the old vibebook names (the rename to deco.chat, Nov 2026). Each kind is one path that still accepts an old
// name. The Worker records one `legacy_use` event per kind, person and day (src/legacy.ts), so the owner can see when
// a path has no users and can go (scripts/legacy-report.ts).
// No zod here: the CLI imports this file (its body schema is LegacyBody in shared/schemas.ts).

/** The event name in D1 `events`. */
export const LEGACY_EVENT = "legacy_use";

/** Each kind and the path that it counts. */
export const LEGACY_KINDS = {
  header: "the CLI sent x-vibebook-* headers (CLI before 1.8.1)",
  cli_old:
    "a CLI older than LEGACY_CLI_MIN called the MCP (dim v: its major.minor, or pre-1.10.1)",
  cli_env: "the CLI read a VIBEBOOK_* variable that has no DECO_CHAT_* twin",
  cli_home: "the CLI uses ~/.vibebook (no ~/.deco-chat) or VIBEBOOK_HOME",
  cli_room_file:
    "the CLI found its room in a .vibebook file or a vibebook.dev/b/ link",
  plugin_alias:
    "the old vibebook Claude Code plugin (its stub) is installed beside the CLI",
  marketplace:
    "Claude Code has the deco-chat marketplace under its old name vibebook (deco-chat@vibebook)",
  ui_uri: "the admin MCP read a ui://vibebook/* resource",
  host: "a request reached the Worker on vibebook.dev",
  app_tool: "a room app or an embed called a vibebook_* room tool",
  app_key: "an MCP app sent the vibebook/compose or vibebook/reference key",
  embed_global: "an HTML embed read window.vibebook",
} as const;
export type LegacyKind = keyof typeof LEGACY_KINDS;

/** The kinds that only the browser sees: it reports them with POST /api/legacy. */
export const LEGACY_CLIENT_KINDS = [
  "app_tool",
  "app_key",
  "embed_global",
] as const;
export type LegacyClientKind = (typeof LEGACY_CLIENT_KINDS)[number];

/** The first CLI that sends its version (x-deco-chat-cli) and its fallbacks (x-deco-chat-legacy). */
export const LEGACY_CLI_MIN = "1.10.1";
/** The fallbacks that the CLI names in x-deco-chat-legacy (comma-separated), and their kinds. */
export const CLI_FALLBACKS = {
  env: "cli_env",
  home: "cli_home",
  room: "cli_room_file",
  plugin: "plugin_alias",
  marketplace: "marketplace",
} as const satisfies Record<string, LegacyKind>;

/** The domain of the test people before Nov 2026. Their rows stay in D1, so reports leave out both domains
 *  (shared/testPeople.ts). */
export const LEGACY_TEST_EMAIL_DOMAIN = "test.vibebook.dev";
