// Use of the old vibebook names (the rename to deco.chat, Nov 2026). Each kind is one path that still accepts an old
// name. The Worker records one `legacy_use` event per kind, person and day (src/legacy.ts), so the owner can see when
// a path has no users and can go (scripts/legacy-report.ts). The route_* kinds are not old names: they count the
// deprecated routes (docs/content-rpc.md, "The old routes") and stay until those routes go.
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
  route_ws_room:
    "the deprecated room socket /ws/:id was opened (dim v: room, call, peek, cli <major.minor>, or cli old; dim client: LEGACY_CLIENTS)",
  route_ws_me:
    "the deprecated /ws-me (the old name of /realtime) was opened (dim v: none, cli <major.minor>, or cli old; dim client: LEGACY_CLIENTS)",
} as const;
export type LegacyKind = keyof typeof LEGACY_KINDS;

/** The dim `client` of the route_* kinds: who opened the route, from its User-Agent (src/legacy.ts legacyClient).
 *  Rows before Dec 2026 have no client, and their v says "web room", "web call", "web peek" or "web" for any client. */
export const LEGACY_CLIENTS = [
  "web",
  "ios",
  "android",
  "desktop",
  "cli",
  "other",
] as const;
export type LegacyClient = (typeof LEGACY_CLIENTS)[number];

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

// ---- the old names themselves ----
// Every old name that code outside the legacy modules still needs is a constant here or in the legacy module of its
// side (src/legacy.ts, cli/legacy.ts, web/features/apps/legacy.ts, claude-plugin/hooks/legacy.sh and legacy.mjs,
// herdr-plugin/legacy.sh). `bun scripts/check-legacy-names.ts` fails on the old name anywhere else
// (scripts/data/legacy-names-allowlist.json). The final purge deletes these modules (docs/workflow.md, "Old names").

/** The old product name, also the old command, plugin and marketplace name. */
export const OLD_NAME = "vibebook";
/** The old command of the CLI (the same CLI, the `bin` alias in cli/package.json). */
export const OLD_CLI = OLD_NAME;
/** The old site. */
export const OLD_HOST = "vibebook.dev";
export const OLD_ORIGIN = `https://${OLD_HOST}`;
/** The old npm package of the CLI. */
export const OLD_NPM_PACKAGE = OLD_HOST;
/** The old file that links a folder to a room (`room_id=<id>`), and the old CLI folder (~/.vibebook). */
export const OLD_ROOM_FILE = ".vibebook";
export const OLD_HOME_DIR = ".vibebook";
/** The prefix of the old environment variables (VIBEBOOK_<X>; the new one is DECO_CHAT_<X>). */
export const OLD_ENV_PREFIX = "VIBEBOOK_";
/** The prefix of the old CLI headers (x-vibebook-<name>; the new one is x-deco-chat-<name>). */
export const OLD_HEADER_PREFIX = "x-vibebook-";
/** The old name of the identity header (X-Deco-Chat-Identity). The browser's direct MCP calls still send only it. */
export const OLD_IDENTITY_HEADER = `${OLD_HEADER_PREFIX}identity`;
/** The same header as the docs and the tool texts write it. */
export const OLD_IDENTITY_HEADER_NAME = "X-Vibebook-Identity";
/** The old prefix of the room tools in an app or an embed (vibebook_<x> runs deco_chat_<x>). */
export const OLD_TOOL_PREFIX = "vibebook_";
/** The old prefix of the admin MCP's app resources (ui://vibebook/* reads ui://deco-chat/*). */
export const OLD_UI_PREFIX = "ui://vibebook/";
/** The old `_meta` keys of an MCP app's ui/message. */
export const OLD_APP_COMPOSE = "vibebook/compose";
export const OLD_APP_REFERENCE = "vibebook/reference";
/** The old global of an HTML embed (window.vibebook is window.decoChat). */
export const OLD_EMBED_GLOBAL = OLD_NAME;
/** The old plugin (now a stub that installs deco-chat) and the old marketplace name. */
export const OLD_PLUGIN = OLD_NAME;
export const OLD_MARKETPLACE = OLD_NAME;
/** The folder of the stub plugin in this repo. */
export const LEGACY_PLUGIN_DIR = "claude-plugin-legacy";
/** The name that the browser and the admin MCP give as their MCP client and server name. MCP servers and apps can
 *  see it, so it stays until a change of it is deliberate. */
export const LEGACY_MCP_NAME = OLD_NAME;
/** The postMessage channel of the app document (shared/appDocumentProtocol.ts). An open page and an app document of
 *  another release must still agree. */
export const LEGACY_APP_DOCUMENT_CHANNEL = "vibebook.app-document.v1";
/** The Web Lock that guards the push endpoint (web/features/notifications/api.ts). Tabs of two releases share it. */
export const LEGACY_PUSH_LOCK = "vibebook.push.endpoint";
