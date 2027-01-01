import { cn } from "../../../lib/studio/cn";
import { commandItemVariants } from "../../../lib/studio/command";
import type { IconName } from "../../../lib/studio/icons";
import type { SearchRow } from "../searchRows";

/** A key in the hints of Cmd+K. */
export const KEY_CLASS =
  "inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-border bg-background px-1 font-sans text-[0.6875rem] font-medium text-muted-foreground";

/** The icon of a result that is not a room. */
export const rowIcon = (group: SearchRow["group"]): IconName => {
  if (group === "link") return "link-01";
  return group === "epics" ? "target-04" : "message-circle-01";
};

/** The query's words in bold inside a row's text. */
export function boldParts(value: string, query: string) {
  const q = query.trim();
  if (q.length < 2) return [{ text: value, hit: false }];
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return value
    .split(new RegExp(`(${escaped})`, "ig"))
    .filter(Boolean)
    .map((piece) => ({
      text: piece,
      hit: piece.toLowerCase() === q.toLowerCase(),
    }));
}

/** A result's link: the same row as in the command menu. */
export const RESULT_CLASS = cn(
  commandItemVariants({ size: "lg" }),
  "text-foreground no-underline",
);
