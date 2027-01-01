<script lang="ts" module>
  const PILL = {
    tray: "h-4 min-w-4 gap-px px-1 text-[10px]",
    row: "h-[18px] min-w-[18px] gap-0.5 px-1 text-[11px]",
  } as const;
  /** A tray badge sits on an icon: it rings itself with the colour behind it. */
  const RING = {
    sidebar: "ring-2 ring-sidebar",
    background: "ring-2 ring-background",
  } as const;
</script>

<script lang="ts">
  import { cn } from "../../lib/studio/cn";
  import {
    createApplicationCopy,
    type ApplicationLanguage,
  } from "../application/copy";
  import {
    badgeLabel,
    badgeTip,
    stateBadge,
    type BadgeCopy,
    type StateBadgeInput,
  } from "./badge";
  /**
   * The one state badge of the app (waits/badge.ts): a thread's row, a DM, a room's tile, a folder, the tray. Three
   * states (Gimenes, 04/12: notification = unread): a red number of the conversations unread for you, bold (the row's
   * own text, not this badge), or nothing. Always red (Gimenes #8854); no glyph, ring or pulse. The label and the
   * tooltip say why the number is there. `tray`: 16px, ringed in the surface colour; `row`: 18px.
   * A thread's row with `input.level` (Gimenes, 2026-12-18) shows an @ in the same red badge for a mention, in place
   * of the number (an @mention or a reply to you: an m wait); else the number, at every level. The badge is in the mono font (CommitMono) and the @ is text in it,
   * so the @ has the size and baseline of the digits (Gimenes: the at-sign icon looked bigger than the number).
   */
  let {
    input,
    lang = "pt",
    t: copy,
    size = "row",
    surface = "sidebar",
    tooltip = true,
    class: className = "",
  }: {
    input: StateBadgeInput;
    lang?: ApplicationLanguage;
    /** The app's copy, when the caller has it (a room's `vb.t`); else made from `lang`. */
    t?: BadgeCopy;
    size?: "tray" | "row";
    /** The colour behind the badge, which a tray badge rings itself with. */
    surface?: "sidebar" | "background";
    /** Off where the parent row already shows these lines in its own tooltip (InboxRow, Gimenes #8905). */
    tooltip?: boolean;
    class?: string;
  } = $props();
  const t = $derived(copy ?? createApplicationCopy(lang));
  const model = $derived(stateBadge(input));
</script>

{#if model}<span
    role="img"
    aria-label={badgeLabel(input, t)}
    title={(tooltip && badgeTip(input, t).join("\n")) || undefined}
    data-state-badge={model.kind === "mention" ? "mention" : "unread"}
    data-count={model.kind === "wait" ? model.count : undefined}
    class={cn(
      "inline-flex shrink-0 items-center justify-center rounded-full bg-destructive leading-none font-mono font-semibold text-destructive-foreground tabular-nums",
      PILL[size],
      size === "tray" && RING[surface],
      className,
    )}
    >{#if model.kind === "mention"}@{:else}{model.count > 99
        ? "99+"
        : model.count}{/if}</span
  >{/if}
