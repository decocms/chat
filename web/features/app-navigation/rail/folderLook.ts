import { badge } from "../../../../shared/state/select";
import type { Facts } from "../../../../shared/state/types";
import { createApplicationCopy } from "../../application/copy";
import { homeText, type HomeLanguage } from "../../home/copy";
import type { RoomSummary } from "../../home/model";
import { folderLabel, folderSignals, type RailFolder } from "../railFolders";

/** The one name a folder shows: its own, else its first room's, else "Pasta". */
export const folderTitle = (
  folder: RailFolder,
  rooms: readonly RoomSummary[],
  lang: HomeLanguage,
) => folderLabel(folder, rooms) ?? createApplicationCopy(lang)("Pasta");

/** "1 sala", "3 salas". */
export const roomCount = (n: number, lang: HomeLanguage) =>
  createApplicationCopy(lang)(n === 1 ? "{n} sala" : "{n} salas", { n });

/** What a folder's tile says of its rooms: the red number, who is in a call, the mark on its edge, and the words of
 *  its tooltip. */
export function folderLook(folder: {
  rooms: readonly RoomSummary[];
  facts: Facts;
  open: boolean;
  /** The open room is in it. */
  selected?: boolean;
  lang: HomeLanguage;
}) {
  const { rooms, facts, open, selected, lang } = folder;
  const waiting = badge(facts, { rooms: rooms.map((room) => room.id) });
  const signals = folderSignals(rooms, facts, waiting);
  const call = signals.call.length
    ? homeText(lang, "inCall", { names: signals.call.join(", ") })
    : "";
  const news = signals.unread
    ? homeText(lang, signals.unread === "human" ? "newHuman" : "newAgent")
    : "";
  const mark = selected ? ("selected" as const) : (signals.unread ?? "idle");
  return {
    waiting,
    call,
    pill: open ? ("idle" as const) : mark,
    details: [
      roomCount(rooms.length, lang),
      call,
      waiting ? homeText(lang, "waiting", { n: waiting }) : news,
    ].filter(Boolean),
  };
}
