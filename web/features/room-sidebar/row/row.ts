import { localTimes } from "../../chat/time";
import { badgeTip } from "../../waits/badge";
import type { InboxRowProps } from "./types";

// The keyboard focus is an outline on the hover pill itself (the ::before, with its inset and radius), so it has
// the pill's size and round corners (Gimenes: a ring on the whole row was a bigger, square box).
export const ROW =
  "group/row relative flex w-full min-w-0 cursor-pointer gap-2.5 border-0 bg-transparent px-3 py-2.5 text-left font-sans text-sidebar-foreground no-underline outline-none before:pointer-events-none before:absolute before:inset-x-1 before:inset-y-0.5 before:rounded-lg before:content-[''] hover:before:bg-sidebar-accent/70 focus-visible:before:bg-sidebar-accent/70 focus-visible:before:outline-2 focus-visible:before:-outline-offset-2 focus-visible:before:outline-ring max-md:py-3";
/** The row you are in, or the one whose menu is open. */
export const ROW_ON = "before:bg-sidebar-accent hover:before:bg-sidebar-accent";

/** A time in the text ("… 17:30 UTC", a call thread's title) reads in this device's time zone. */
export const oneLine = (text: string) =>
  localTimes(text).replace(/\s+/g, " ").trim();

/** The `data-*` attributes that a list gives its row. */
export const dataAttributes = (props: object) =>
  Object.fromEntries(
    Object.keys(props)
      .filter((key) => key.startsWith("data-"))
      .map((key) => [key, (props as Record<string, unknown>)[key]]),
  );

/** One tooltip per row (Gimenes #8905): the badge's lines join the row's tooltip, and the badge drops its own. */
export function tipLines({
  tip,
  badge,
  count,
  shortcut,
  t,
}: Pick<InboxRowProps, "tip" | "badge" | "count" | "shortcut" | "t">) {
  if (!tip?.length) return [];
  const extra = [
    ...(badge ? badgeTip(badge, t) : []),
    ...(count ? [count.label] : []),
    ...(shortcut ? [shortcut.tip] : []),
  ].filter((line) => !tip.includes(line));
  return [...tip, ...extra];
}

/** A click that the browser handles itself (a new tab, a download). */
export const otherClick = (event: MouseEvent) =>
  event.button !== 0 ||
  event.metaKey ||
  event.ctrlKey ||
  event.shiftKey ||
  event.altKey;
