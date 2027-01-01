import type { BriefWords } from "./words";
import type { RowPress } from "./press.svelte";

/** A row of a box: one button over its width. */
export const ROW =
  "flex min-h-11 w-full min-w-0 cursor-pointer items-center gap-2.5 py-2 pl-3 text-left text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring";
export const BOX =
  "overflow-hidden rounded-surface border border-border bg-card text-sm";
export const HEAD =
  "m-0 flex min-h-9 items-center gap-1.5 border-b border-border px-3 py-1.5 text-xs font-normal text-muted-foreground";
export const LIST = "m-0 flex list-none flex-col divide-y divide-border p-0";
/** A line of a list that opens more of it. */
export const MORE =
  "flex w-full cursor-pointer items-center gap-2 px-3 py-2.5 text-left text-[13px] text-muted-foreground hover:bg-accent/40 hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring";
/** A row's actions on a computer: with the pointer or the focus on it. */
export const ACTIONS =
  "flex shrink-0 items-center gap-0.5 pr-2 pl-1 max-md:hidden md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100";
export const LINK =
  "cursor-pointer underline underline-offset-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring";

/** What every row of the summary shares. */
export type RowLook = {
  readonly words: BriefWords;
  readonly lang: "pt" | "en";
  /** A computer, not a phone. */
  readonly wide: boolean;
  icon(book: string): string | null;
  /** A tap opens the row; on a phone a long press opens its actions. */
  readonly press: RowPress;
};
