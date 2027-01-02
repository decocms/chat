import { cn } from "../../../lib/studio/cn";
import type { FieldToken } from "../fieldTokens";
import {
  COMPOSER_BOX,
  COMPOSER_PILL_CONTROL,
  COMPOSER_PILL_ROW,
  COMPOSER_ROW,
} from "../shape";
import type { ChatFieldProps } from "./types";

export const FIELD_BOX = [
  COMPOSER_BOX,
  "group flex flex-col font-sans text-sm text-foreground transition-shadow duration-150 ease-[var(--vb-ease-out-cubic)] focus-within:shadow-[inset_0_0_0_1px_var(--vb-input)]",
];

/** The highlight layer and the textarea share these classes (type, padding), so the mirror's text wraps exactly where
 *  the field's does. */
const FIELD_TYPE =
  "px-1.5 py-1.5 text-[15px] pointer-coarse:text-[16px] leading-5 max-md:text-[17px] max-md:pointer-coarse:text-[17px] max-md:leading-6 [scrollbar-gutter:stable]";
/** Icons inside the field: ghost, with a hover one step darker than the field (muted = accent in light). */
const FIELD_ICON =
  "text-muted-foreground hover:bg-secondary-hover hover:text-foreground";
/** The mic, stop and send: one comes in the place of the other. */
const SWAPS =
  "transition-[opacity,scale,visibility] duration-150 ease-[var(--vb-ease-out-cubic)]";
/** An agent, a person, a room: the chat's purple. */
export const MENTION =
  "rounded-sm bg-brand-purple/15 text-brand-purple-text ring-2 ring-brand-purple/15 [-webkit-text-stroke:0.3px_currentColor]";

/** `pill`, here and below: the field is in the phone's pill. */
export const moreButton = (pill: boolean) =>
  cn(
    FIELD_ICON,
    pill && COMPOSER_PILL_CONTROL,
    "aria-expanded:bg-secondary-hover aria-expanded:text-foreground",
  );
export const MORE_MENU =
  "absolute bottom-full left-0 z-20 mb-2 grid min-w-56 origin-bottom-left rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-md transition-[opacity,scale] duration-150 ease-[var(--vb-ease-out-cubic)] starting:scale-95 starting:opacity-0 [&>[role=menuitem]]:h-auto [&>[role=menuitem]]:rounded-lg [&>[role=menuitem]]:px-2 [&>[role=menuitem]]:py-1.5 [&>[role=menuitem]]:font-normal [&>[role=menuitem]]:active:translate-y-0 [&>[role=menuitem]_small]:text-muted-foreground [&>[role=menuitem]_svg]:text-muted-foreground max-md:[&>[role=menuitem]]:min-h-11 max-md:[&>[role=menuitem]]:text-base";
/** `alone`: no mic shares its cell. In the pill an empty field has no send then, and no gap where it was. */
export const sendButton = (pill: boolean, alone: boolean) =>
  cn(
    SWAPS,
    pill && COMPOSER_PILL_CONTROL,
    "rounded-full max-md:group-data-[swap=false]:invisible max-md:group-data-[swap=false]:scale-75 max-md:group-data-[swap=false]:opacity-0",
    pill && alone && "max-md:group-data-[swap=false]:hidden",
  );
export const emojiButton = (dictating: boolean, pill: boolean) =>
  cn(
    FIELD_ICON,
    pill && COMPOSER_PILL_CONTROL,
    "data-[state=open]:bg-accent data-[state=open]:text-foreground",
    dictating && "hidden",
  );
export const stopButton = (dictating: boolean, pill: boolean) =>
  cn(
    SWAPS,
    pill && COMPOSER_PILL_CONTROL,
    dictating
      ? "bg-destructive text-destructive-foreground hover:bg-destructive/85 hover:text-destructive-foreground"
      : FIELD_ICON,
  );
/** `still`: it takes no press for a moment (settle.svelte.ts). */
export const micButton = (still: boolean, pill: boolean) =>
  cn(
    SWAPS,
    pill && COMPOSER_PILL_CONTROL,
    FIELD_ICON,
    still && "pointer-events-none",
    "touch-none [-webkit-touch-callout:none] select-none max-md:group-data-[swap=true]:invisible max-md:group-data-[swap=true]:scale-75 max-md:group-data-[swap=true]:opacity-0",
  );
export const mirrorClass = (styled: boolean) =>
  cn(
    "pointer-events-none absolute inset-0 overflow-hidden break-words whitespace-pre-wrap",
    styled ? "text-foreground" : "text-transparent",
    FIELD_TYPE,
  );
export const textClass = (styled: boolean) =>
  cn(
    "relative block max-h-40 min-h-8 min-w-0 flex-1 resize-none rounded-lg bg-transparent break-words shadow-none [field-sizing:content] hover:bg-transparent focus-visible:outline-none md:max-h-64",
    styled && "text-transparent caret-foreground transition-none",
    FIELD_TYPE,
  );
export const chipClass = (kind: FieldToken["kind"]) =>
  cn(
    "relative rounded-md ring-3",
    kind === "private"
      ? "bg-secondary text-muted-foreground ring-secondary"
      : "bg-brand-purple/15 text-brand-purple-text ring-brand-purple/15",
  );
/** The row of controls. `covered`: a voice message is over it (VoiceBar). */
export const rowClass = (
  { resting, settles }: Pick<ChatFieldProps, "resting" | "settles">,
  covered: boolean,
) => [
  "relative flex items-end gap-0.5",
  covered && "[&>:not([data-voice-bar])]:invisible",
  resting && "hidden",
  settles ? COMPOSER_PILL_ROW : COMPOSER_ROW,
];
