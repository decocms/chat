import { appOpenCardOf } from "../../../../shared/appCard";
import { formatAppArgs } from "../../../../shared/appArgs";
import type { Attachment, Message, Room } from "../../../../shared/room";
import { appRouteTarget, type AppTarget } from "../../apps/model";
import { roomAppTool } from "../../chat/attachments/files";
import { messageAppParts } from "../../chat/messageApps";
import { threadFiles } from "../../file-viewer/threadFiles";
import { resolvePin } from "../../pins/model";

/** One thing of the strip at the top of a phone's room: a file, or an app. */
export type StripItem =
  | {
      kind: "file";
      id: string;
      label: string;
      /** How many versions it has. */
      count: number;
      file: Attachment;
    }
  | {
      kind: "app";
      id: string;
      label: string;
      app: AppTarget;
      /** An app that the room pinned: you chose it here, so it opens without a question. */
      pinned?: boolean;
    };

/** At most this many: the row scrolls to the side. */
const MOST = 12;
const appKey = ({ connection, tool, args }: AppTarget) =>
  `${connection}/${tool}?${formatAppArgs(args)}`;
export const sameApp = (one: AppTarget, other: AppTarget | null) =>
  !!other && appKey(one) === appKey(other);

/** The apps of one message: its card, the apps in its text, and the room apps that came with it. */
function appsOf(message: Message): { app: AppTarget; label: string }[] {
  if (message.deleted) return [];
  const found: { app: AppTarget; label: string }[] = [],
    card = appOpenCardOf(message.card),
    target = card && appRouteTarget(card.url);
  if (card && target?.tool)
    found.push({
      app: { ...target, tool: target.tool },
      label: card.title,
    });
  for (const part of messageAppParts(message.text) ?? [])
    if ("marker" in part) {
      const { connection, tool, args } = part.marker;
      found.push({
        app: { connection, tool, ...(args && { args }) },
        label: tool,
      });
    }
  for (const file of message.files ?? []) {
    const tool = roomAppTool(file);
    if (tool) found.push({ app: { connection: "room", tool }, label: tool });
  }
  return found;
}

/** The files and the apps of a thread, or of a conversation (`main` of a DM or a group), the newest first. */
export function threadStrip(room: Room, thread: string): StripItem[] {
  const dated: { ts: number; item: StripItem }[] = threadFiles(
    room,
    thread,
    true,
  )
    .filter(({ file }) => !roomAppTool(file))
    .map(({ file, count }) => ({
      ts: file.ts,
      item: { kind: "file", id: file.id, label: file.name, count, file },
    }));
  const apps = new Map<string, { ts: number; item: StripItem }>();
  for (const message of [...(room.origins ?? []), ...room.messages]) {
    if (message.thread !== thread) continue;
    for (const { app, label } of appsOf(message)) {
      const id = appKey(app),
        was = apps.get(id);
      if (!was || was.ts <= message.ts)
        apps.set(id, {
          ts: message.ts,
          item: { kind: "app", id, label, app },
        });
    }
  }
  return [...dated, ...apps.values()]
    .sort((a, b) => b.ts - a.ts)
    .slice(0, MOST)
    .map(({ item }) => item);
}

/** The apps that the room pinned, in the room's order. Its other pins (links, files, live sites) are not apps. */
export function pinnedApps(
  room: Pick<Room, "pins" | "files" | "filesAll">,
): StripItem[] {
  return (room.pins ?? []).flatMap((pin): StripItem[] => {
    if (pin.kind !== "app") return [];
    const target = resolvePin(pin, room);
    if (target.kind !== "app") return [];
    const { connectionId, tool, args } = target.app;
    return [
      {
        kind: "app",
        id: pin.id,
        label: target.label,
        app: { connection: connectionId, tool, ...(args && { args }) },
        pinned: true,
      },
    ];
  });
}
