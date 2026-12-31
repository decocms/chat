// The boxes of "Seus agents" (the list, and the smart Inbox's summary row), shared by AgentFoot and its loading
// skeleton (AgentFootSkeleton) so a real row lands on the skeleton's exact pixels: one place to change it. The two text
// lines are line boxes of their own height (the title's text-sm 20px, the status's text-xs 16px); a skeleton bar sits
// inside a box of that height.
export const FOOT_ROW =
  "flex min-h-12 min-w-0 items-center gap-2.5 px-2.5 py-2 font-sans text-foreground";
// Every agent face in "Your agents" (the summary, its skeleton, each row, a cloud tile, the add tile): one box, so the
// faces stack in one column of one size and a placeholder lands on the real face's pixels (Gimenes: the summary's
// 28px face sat over 32px row tiles). An agent's Avatar at size "sm" and AgentLogo "md" are this box.
export const FOOT_FACE = "size-8 shrink-0 rounded-lg";
export const FOOT_TEXT = "grid min-w-0 flex-1";
export const FOOT_TITLE = "h-5 truncate text-sm leading-5 font-medium";
export const FOOT_SUB = "h-4 truncate text-xs leading-4";
/** The title over the list. */
export const FOOT_HEAD =
  "m-0 flex h-7 items-center px-2.5 text-xs text-muted-foreground";

/** How many agents "Seus agents" showed in each room, for the skeleton of the next visit: as many rows, so the list
 *  does not change height when it lands. A room not seen yet: as the last one. */
const seen = new Map<string, number>();
let last = 1;
export const rowsSeen = (room: string) => seen.get(room) ?? last;
export function sawRows(room: string, rows: number) {
  seen.set(room, rows);
  last = rows;
}
