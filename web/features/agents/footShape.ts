// The "Your agents" summary row's box, shared by AgentFoot and its loading skeleton (AgentFootSkeleton) so the real
// row lands on the skeleton's exact pixels: one place to change it. Its two text lines are line boxes of their own
// height (the title's text-sm 20px, the status's text-xs 16px); a skeleton bar sits inside a box of that height.
export const FOOT_ROW =
  "flex min-h-12 min-w-0 items-center gap-2.5 px-2.5 py-2 font-sans text-foreground";
export const FOOT_TEXT = "grid min-w-0 flex-1";
export const FOOT_TITLE = "h-5 truncate text-sm leading-5 font-medium";
export const FOOT_SUB = "h-4 truncate text-xs leading-4";
