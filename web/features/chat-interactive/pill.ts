import { buttonVariants, type ButtonVariants } from "../../lib/studio/button";
import { cn } from "../../lib/studio/cn";

/**
 * Every button inside a message is the same DS pill (Valls): a card's buttons and links, an agent's choices, a
 * permission's Aprovar/Negar. `buttonVariants` size sm (px-3, gap 6, text-sm 500, the 9999px button radius), 32 px
 * tall like the composer's controls; a long label grows it to two lines instead of widening the thread.
 */
export const PILL = "h-auto min-h-8 max-w-full py-1.5 text-left";

/** A card's button keeps its whole label: it wraps inside the pill, never past the card. */
export const CARD_WRAP = "whitespace-pre-wrap wrap-anywhere";
export const CARD_PILL = cn(PILL, CARD_WRAP);

/** A card's `style` (primary, danger) or none: the DS secondary is the outline pill. */
export type PillTone = "primary" | "danger" | "outline";

export function pillVariant(tone: PillTone): ButtonVariants["variant"] {
  switch (tone) {
    case "primary":
      return "default";
    case "danger":
      return "destructive";
    case "outline":
      return "outline";
    default: {
      const never: never = tone;
      return never;
    }
  }
}

/** A card's `style`, compared where it is read (a card's `props.style` is no CSSOM access, scripts/style-policy.ts). */
export const pillTone = (primary: boolean, danger: boolean): PillTone =>
  primary ? "primary" : danger ? "danger" : "outline";

export const pill = (tone: PillTone) =>
  cn(buttonVariants({ variant: pillVariant(tone), size: "sm" }), PILL);

/** The same pill when it is no longer a button (answered, or someone else's question): no hover, no press. The picked
 * one is filled with ✓, the others muted. */
export const quietPill = (picked: boolean) =>
  cn(
    pill(picked ? "primary" : "outline"),
    "cursor-default active:translate-y-0",
    picked
      ? "hover:bg-primary"
      : "text-muted-foreground hover:bg-card hover:text-muted-foreground",
  );
