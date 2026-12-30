import type { ApplicationRoute } from "../app-navigation/router";
import { isSmartInboxId } from "../../../shared/dm";

/** How a navigation came: a link or a tap (`push`), the top bar's back with no page of the app before (`up`), a page in
 *  this one's place (`replace`), or the browser's Back and Forward. */
export type NavigationKind = "push" | "up" | "replace" | "back" | "forward";
/** What a phone draws for it: the new page comes in over the old one, the old one goes out, or neither. */
export type PageMotion = "in" | "out" | null;

/** The page a phone shows for a route. The tabs of the foot bar (the home's lists, the smart Inbox) are one page each
 *  at the same level: a move between them is a switch, not a step. Null: a page this model does not move (yet). */
export function phonePage(
  route: ApplicationRoute,
): { key: string; tab: boolean } | null {
  if (route.kind === "home") return { key: "home", tab: true };
  if (route.kind !== "room") return null;
  const { roomId, threads } = route.target;
  const thread = route.target.thread || "main";
  if (thread === "main" && isSmartInboxId(roomId))
    return { key: "inbox", tab: true };
  return {
    key: threads && thread === "main" ? `${roomId}?` : `${roomId}/${thread}`,
    tab: false,
  };
}

/** One rule for every navigation of a phone: a step forward comes in, a step back goes out. The same page (a message
 *  in it, a sheet), a page in another's place and two tabs do not slide. */
export function pageMotion(
  from: ApplicationRoute,
  to: ApplicationRoute,
  kind: NavigationKind,
): PageMotion {
  const before = phonePage(from),
    after = phonePage(to);
  if (!before || !after || before.key === after.key) return null;
  if (kind === "replace" || (before.tab && after.tab)) return null;
  return kind === "back" || kind === "up" ? "out" : "in";
}
