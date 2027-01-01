// The boxes of "Seus agents" and the smart Inbox summary. The summary skeleton uses the same face and text boxes.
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
