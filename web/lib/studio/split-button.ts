import type { Snippet } from "svelte";
import type { ButtonVariants } from "./button";
import { cn } from "./cn";

export interface SplitButtonMenuItem {
  /** Stable identity for the item; also its each-block key. */
  key: string;
  label: string;
  onSelect: () => void;
  disabled?: boolean;
  tooltip?: string;
  /** Rendered before the label. */
  icon?: Snippet;
}

/** The look that the two halves share. */
export interface SplitButtonLook {
  variant?: ButtonVariants["variant"];
  size?: ButtonVariants["size"];
}

export interface SplitButtonPrimaryProps extends SplitButtonLook {
  label: string;
  onclick?: () => void;
  /** Disables the primary half ONLY, so a control whose main action is unavailable can still offer its menu. */
  disabled?: boolean;
  /** Shows a spinner in the primary half and swallows its clicks. */
  loading?: boolean;
  /** Tooltip on the primary half, shown even while it is disabled. */
  tooltip?: string;
  icon?: Snippet;
}

/** Inset, because panel headers clip an outset ring and it would overlap the other half. */
const INSET_FOCUS_RING =
  "focus-visible:not-forced-colors:outline-none focus-visible:forced-colors:outline-2 focus-visible:forced-colors:outline-offset-0 focus-visible:ring-0 focus-visible:border-border focus-visible:inset-ring-2 focus-visible:inset-ring-ring/50";

/** The `ring` token contrasts with the page, so a filled button rings in its own text colour instead. */
export const splitFocusRing = (variant: ButtonVariants["variant"]) =>
  cn(
    INSET_FOCUS_RING,
    variant === "default" && "focus-visible:inset-ring-current",
    // Studio's `shadow-edge` is a plain box-shadow that the ring replaces; here it is a Tailwind shadow that would sit beside it.
    (variant === "outline" || variant === "agent") &&
      "focus-visible:shadow-none",
  );
