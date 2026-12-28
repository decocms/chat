import { APP_MARKER } from "../../../shared/appMarker";
import { parseAppArgs } from "../../../shared/appArgs";
import type { DocumentAppMarker } from "../documents/appMarkers";

export type MessageAppPart = { text: string } | { marker: DocumentAppMarker };
/** At most this many apps of a chat open by themselves (the newest); the others wait for "Carregar app", so a
 *  thread with many apps does not open many frames and tool calls at once. */
export const LIVE_MESSAGE_APPS = 3;

/** A message's text cut around its apps: a doc marker alone on a line, outside a ``` fence. null: no app. */
export function messageAppParts(text: string): MessageAppPart[] | null {
  if (!text.includes("[[app:")) return null;
  const parts: MessageAppPart[] = [];
  let lines: string[] = [],
    fence = false,
    occurrence = 0;
  const flush = () => {
    if (lines.join("\n").trim()) parts.push({ text: lines.join("\n") });
    lines = [];
  };
  for (const line of text.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const found = fence ? null : APP_MARKER.exec(line.trim());
    const args =
      found && (found[3] === undefined ? {} : parseAppArgs(found[3]));
    if (!found || !args) {
      lines.push(line);
      continue;
    }
    flush();
    const size = found[4]?.toLowerCase();
    parts.push({
      marker: {
        connection: found[1]!,
        tool: found[2]!,
        ...(Object.keys(args).length ? { args } : {}),
        size: size === "p" || size === "g" ? size : "m",
        occurrence: occurrence++,
        // Only the doc's resize reads these spans; a message changes its size by an edit.
        start: 0,
        end: 0,
        paragraphStart: 0,
        paragraphEnd: 0,
        multiplicity: 0,
      },
    });
  }
  flush();
  return occurrence ? parts : null;
}

export const messageAppKey = (id: number, occurrence: number) =>
  `${id}:${occurrence}`;

/** The newest LIVE_MESSAGE_APPS apps of the rows (oldest first), as messageAppKey. */
export function liveMessageApps(
  rows: readonly { id: number; text?: string | null; deleted?: unknown }[],
): Set<string> {
  const live = new Set<string>();
  for (let i = rows.length - 1; i >= 0 && live.size < LIVE_MESSAGE_APPS; i--) {
    const row = rows[i]!;
    if (row.deleted || !row.text) continue;
    const apps = (messageAppParts(row.text) ?? []).flatMap((part) =>
      "marker" in part ? [part.marker.occurrence] : [],
    );
    for (let k = apps.length - 1; k >= 0 && live.size < LIVE_MESSAGE_APPS; k--)
      live.add(messageAppKey(row.id, apps[k]!));
  }
  return live;
}
