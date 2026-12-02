import { CODEX_PLUGIN_LINE } from "./legacy";

/** The arguments that list only Codex's installed plugins, as JSON. Without `--json`, `codex plugin list` lists every
 *  plugin of every marketplace: 66 s and 3.4 MB on a machine with the official Claude marketplace, past the runner's
 *  60 s timeout and its output buffer (ETIMEDOUT, ENOBUFS). With `--json` (and no `--available`) it takes 0.5 s. */
export const CODEX_INSTALLED_ARGS = ["plugin", "list", "--json"];

/** Whether `codex plugin list --json` shows the deco-chat plugin (or its old name) installed. Throws on output that is
 *  not that JSON. */
export function codexHasDecoChat(json: string): boolean {
  const d = JSON.parse(json) as { installed?: { pluginId?: string; installed?: boolean }[] };
  if (!Array.isArray(d.installed)) throw new Error("no installed list");
  return d.installed.some((p) => p.installed !== false && CODEX_PLUGIN_LINE.test(`${p.pluginId ?? ""} installed`));
}
