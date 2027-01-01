import type { MeResult } from "../../../../shared/schemas";
import { homeText, type HomeLanguage } from "../copy";
import {
  claudeWait,
  orderedRooms,
  roomsOnly,
  waitKind,
  type Wait,
  type WaitKind,
} from "../model";

/** One sentence on what waits on you. */
export const headline = (waits: number, lang: HomeLanguage) =>
  waits === 0
    ? homeText(lang, "deskNone")
    : waits === 1
      ? homeText(lang, "deskOne")
      : homeText(lang, "deskMany", { n: waits });
/** Who waits on you: your Claude, chat, or a person. */
export const waitFrom = (wait: Wait, lang: HomeLanguage) =>
  claudeWait(wait)
    ? homeText(lang, "yourClaude")
    : wait.author === "ai"
      ? "chat"
      : wait.author_name || wait.author.split("@")[0] || "";
const LABELS = {
  claude: "filterClaude",
  asks: "filterAsks",
  reviews: "filterReviews",
} as const;
const KINDS: readonly WaitKind[] = ["claude", "asks", "reviews"];
/** The filters over the cards, each with its count; a filter with nothing in it hides. */
export function deskFilters(waits: readonly Wait[], lang: HomeLanguage) {
  const all: { kind: "all" | WaitKind; label: string; count: number } = {
    kind: "all",
    label: homeText(lang, "filterAll"),
    count: waits.length,
  };
  return [
    all,
    ...KINDS.map((kind) => ({
      kind,
      label: homeText(lang, LABELS[kind]),
      count: waits.filter((wait) => waitKind(wait) === kind).length,
    })).filter((option) => option.count),
  ];
}
/** On a phone, your rooms as a home screen of icons under the greeting: one tap to any of them, in the rail's order so
 *  they stay where your thumb expects. Two rows at most; past that the last icon opens search, which lists all. */
const GRID = 8;
export function roomGrid(me: MeResult) {
  const rooms = orderedRooms(roomsOnly(me.books)),
    more = rooms.length > GRID;
  return { rooms: more ? rooms.slice(0, GRID - 1) : rooms, more };
}
