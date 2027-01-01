import type { MessageView } from "./message.svelte";

const MOVE =
  "transition-[color,background-color,padding-left] duration-150 motion-reduce:transition-none pointer-fine:hover:bg-accent/55";
// Spacing is the layout's, not the rows': a new group (avatar and name) always starts 24px (mt-5 + pt-1) below the
// previous message's last line, its text or choices, or the row of reaction chips under it. 24px, one line of text: the
// middle of the 8px a message with nothing under it had and the 36px one with the faces row had (Valls liked that one
// more). A follow-up in a run has no gap at all (pt-0): its first line comes one line height after the last line of the
// message before it, like a new line of the same message (Gimenes).
const COMPACT = `group relative rounded-control py-0.5 pr-3 font-sans text-xs text-muted-foreground max-md:text-sm ${MOVE}`;
const TEXT = `pr-3 pb-0 font-sans text-[0.875rem] text-foreground max-md:text-[1.0625rem] ${MOVE}`;
const FOLLOW_UP = `group relative rounded-control pt-0 ${TEXT}`;
const NEW_GROUP = `group relative mt-5 rounded-control pt-1 ${TEXT}`;
// A body that ends in a block (an agent's choices, a card, a poll) with no reaction row under it keeps 8px (pb-2) below
// the block. Without it the next follow-up's text touched the buttons, like one more line of them (Pamela, deco.chat
// acd72dc6). With a reaction row the row's own mt-2 is the gap. Text under text stays tight.
const BLOCK_END =
  "[&:not(:has([data-reaction-row])):has([data-message-fold-content]>[data-interactive-state]:last-child)]:pb-2";
// Unsent: the quote line and the row fade while it goes; the room's copy (the same row) fades them back in. Not its line
// (the faces of your run are on it), the swipe icon or the hover bar.
const FADE =
  "[&_:is([data-quote],[data-message-avatar],[data-message-body]>:not([data-reaction-row]))]:transition-opacity [&_:is([data-quote],[data-message-avatar],[data-message-body]>:not([data-reaction-row]))]:duration-200 motion-reduce:[&_:is([data-quote],[data-message-avatar],[data-message-body]>:not([data-reaction-row]))]:transition-none";
const FADED =
  "[&_:is([data-quote],[data-message-avatar],[data-message-body]>:not([data-reaction-row]))]:opacity-55";
const OPENS_FOLD =
  "[&:has([data-message-fold-toggle])_[data-message-head]]:cursor-pointer [&:has([data-message-fold-toggle])_[data-message-fold]]:cursor-pointer";
const FIRE =
  "after:pointer-events-none after:absolute after:inset-0 after:animate-pulse after:rounded-surface after:ring-2 after:ring-warning motion-reduce:after:animate-none";

/** The reply icon that a swipe brings. */
export const SWIPE =
  "pointer-events-none absolute top-1/2 right-[calc(100%+8px)] grid size-8 -translate-y-1/2 scale-50 place-items-center rounded-full bg-muted text-muted-foreground opacity-0 transition-[opacity,scale,background-color,color] duration-150 ease-out in-data-[swipe=reply]:scale-100 in-data-[swipe=reply]:text-foreground in-data-[swipe=reply]:opacity-100 in-data-[swipe=tracking]:scale-75 in-data-[swipe=tracking]:opacity-70 motion-reduce:transition-none";
/** The column at the right. The block above the row under the message keeps no bottom margin (space-y): the chips and the
 *  faces hug the text they belong to, and the gap comes after them (Gimenes). */
export const BODY =
  "min-w-0 flex-1 space-y-1 [&>:has(+[data-reaction-row])]:mb-0";

function shape({ compact, continuous }: MessageView) {
  if (compact) return COMPACT;
  return continuous ? FOLLOW_UP : NEW_GROUP;
}
/** The row of a message, by what it is now. One text: the same text again draws nothing. */
export function rowClass(view: MessageView, origin: boolean) {
  const { attention, toolbar } = view;
  return [
    shape(view),
    !view.compact && BLOCK_END,
    // The checkbox column: 32px more at the left while selection mode is on.
    view.selecting ? "pl-11 select-none" : "pl-3",
    view.pickable && "cursor-pointer",
    // A long press opens the actions sheet, so on a touch screen it does not also select text (the sheet copies).
    !origin &&
      !view.editing &&
      "pointer-coarse:select-none [-webkit-touch-callout:none]",
    view.waiting && "border-l-2 border-warning bg-warning/10",
    view.mentionsMe && "border-l-2 border-brand-purple bg-brand-purple/10",
    attention.asks && "animate-pulse motion-reduce:animate-none",
    (attention.flash || toolbar.sheet || view.picked) && "bg-accent",
    // While its text is a box, the message looks selected exactly like on hover, even with the mouse elsewhere.
    view.editing && "bg-accent/55",
    !view.selecting && OPENS_FOLD,
    FADE,
    view.outgoing?.status === "sending" && FADED,
    view.fireHot && FIRE,
  ]
    .filter(Boolean)
    .join(" ");
}
