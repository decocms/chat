// The update hint (Nov 2026): a CLI or a Claude Code plugin older than this release gets one short `update` field in the
// answers that a Claude reads at the start of a session and on each wake. The server says it because an old CLI gets no
// new client code: every CLI prints those answers as they are (`deco-chat call read_room`), so the field reaches its
// Claude. The latest version is the one that ships with this Worker (shared/release.ts), so any later gap works too.
import { OLD_MARKETPLACE } from "../shared/legacy";
import { RELEASE } from "../shared/release";
import { cliClient, older } from "./legacy";

export type UpdateHint = {
  latest: string;
  cli?: string;
  plugin?: string;
  tell_your_human: string;
};

/** The tools whose answer carries the hint. */
export const UPDATE_HINT_TOOLS: ReadonlySet<string> = new Set(["read_room", "inbox", "pending"]);

/** The first CLI that sends x-deco-chat-plugin. From it on, the old plugin's flag with no plugin version means that the
 *  deco-chat plugin is not installed. */
export const PLUGIN_HEADER_MIN = "1.10.3";

const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;

/** The header a CLI sends when it is the deco.chat app's own copy (a compiled binary inside the app, cli/deco-chat.ts
 *  APP_HEADER, from 1.10.60): its value is the app's version, or "1" when the CLI cannot tell it. */
export const APP_HEADER = "x-deco-chat-app";

/** True when the request comes from the CLI inside the deco.chat app. That CLI updates only with the app (Dec 2026:
 *  decocms/chat-desktop releases the app, with the newest CLI from npm inside), so its "latest" is the CLI of the
 *  newest app release, not this release. */
export const runsInApp = (headers: Headers) => headers.has(APP_HEADER);

/** The hint for one agent MCP request, or null: no CLI header (a direct MCP client), or nothing is behind `latest`.
 *  `appCli`: for the app's own CLI (`runsInApp`), the CLI version inside the newest app release (/api/tray/latest's
 *  `cli`); null or undefined when it is unknown, and then the app's CLI is never told to update (an app with a newer
 *  CLI may not exist yet). A CLI without the app header (npm, bun, install.sh, an app before 1.10.60) is compared with
 *  `latest`, as before. */
export function updateHint(headers: Headers, latest: string = RELEASE, appCli?: string | null): UpdateHint | null {
  const cli = cliClient(headers);
  if (!cli) return null;
  const inApp = runsInApp(headers);
  const appLatest = appCli?.match(VERSION)?.[0] ?? null;
  const cliOld = inApp ? !!(appLatest && (!cli.version || older(cli.version, appLatest))) : !cli.version || older(cli.version, latest);
  const pluginVersion = headers.get("x-deco-chat-plugin")?.match(VERSION)?.[0] ?? null;
  const pluginMissing = !pluginVersion && !!cli.version && !older(cli.version, PLUGIN_HEADER_MIN) && cli.said.has("plugin");
  const pluginOld = pluginVersion ? older(pluginVersion, latest) : pluginMissing;
  if (!cliOld && !pluginOld) return null;
  const yours = cli.version ?? (cli.oldHeaders ? "older than 1.8.1" : "older than 1.10.1");
  // Claude Code keeps the marketplace's old name on a machine that added
  // it before Nov 2026, and the CLI says so.
  const market = cli.said.has("marketplace") ? OLD_MARKETPLACE : "deco-chat";
  const steps: string[] = [];
  if (cliOld)
    steps.push(
      inApp
        ? "the deco.chat app's update (its menu: \"Instalar atualização\"; it brings the new CLI)"
        : "`npm i -g @decocms/chat@latest` (or `bunx @decocms/chat@latest`; with the deco.chat app on macOS, its menu's update)",
    );
  if (pluginOld)
    steps.push(
      `\`claude plugin marketplace update ${market} && claude plugin ${pluginMissing ? "install" : "update"} deco-chat@${market}\``,
    );
  const has = [cliOld && `${inApp ? "app's " : ""}CLI ${yours}`, pluginOld && `Claude Code plugin ${pluginVersion ?? "not installed"}`]
    .filter(Boolean)
    .join(" and ");
  // An app CLI behind, and the plugin current: the news is the app's CLI, not this release.
  const shown = inApp && cliOld && !pluginOld ? appLatest! : latest;
  const out = inApp && cliOld && !pluginOld ? `a deco.chat app with CLI ${shown} is out` : `deco.chat ${shown} is out`;
  return {
    latest: shown,
    ...(cliOld ? { cli: yours } : {}),
    ...(pluginOld ? { plugin: pluginVersion ?? "not installed" } : {}),
    tell_your_human: `${out}; this machine has the deco.chat ${has}. Tell your human once in this session, not on every read, and run nothing outside deco.chat without their yes. To update: ${steps.join(", then ")}. Then start listen again.`,
  };
}
