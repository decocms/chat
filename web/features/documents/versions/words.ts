import type { Room } from "../../../../shared/room";
import type { DocVersion, DocVersionList } from "../versions";

type Named = Pick<Room, "names">;
/** Who wrote a version: people by name, and the app's own writers in words. */
export function writers(by: readonly string[], room: Named, en: boolean) {
  const own: Record<string, string> = {
    agent: "Claude",
    yjs: en ? "live editor" : "editor ao vivo",
    tasks: en ? "tasks" : "tarefas",
  };
  return by
    .map(
      (who) =>
        (Object.hasOwn(own, who) ? own[who] : room.names?.[who]) ??
        who.split("@")[0],
    )
    .join(", ");
}
export const versionTime = (ts: number, en: boolean) =>
  new Date(ts).toLocaleString(en ? "en-US" : "pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
/** The versions of `doc` ("" is the room's), the newest first. */
export const versionsOf = (list: DocVersionList | null, doc: string) =>
  list?.epic === doc ? list.versions : [];
/** The old version on screen, when it is of `doc`. */
export const openVersion = (open: DocVersion | null, doc: string) =>
  open?.epic === doc ? open : null;
/** "v3": the oldest is 1. */
export const versionNumber = (
  list: DocVersionList["versions"],
  open: DocVersion | null,
) => (open ? list.length - list.findIndex(({ id }) => id === open.id) : 0);
/** The live doc's value in the list; an old version has its id. */
export const LIVE = "live";
/** What the list offers: the live doc, then each version in a full line: "v3 · 31/12 10:20 · Bia". */
export const versionLines = (
  list: DocVersionList["versions"],
  room: Named,
  en: boolean,
  live: string,
) => [
  { value: LIVE, label: live },
  ...list.map(({ id, ts, by }, index) => ({
    value: String(id),
    label: `v${list.length - index} · ${versionTime(ts, en)} · ${writers(by, room, en)}`,
  })),
];
