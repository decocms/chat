<script lang="ts">
  import { cn } from "../../lib/studio/utils";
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
   */
  let {
    input,
    lang = "pt",
    t: copy,
    size = "row",
    surface = "sidebar",
    dotOnPhone = false,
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
    /** The room's phone drawer (Gimenes #8556): unread is a dot there, not a number. */
    dotOnPhone?: boolean;
    /** Off where the parent row already shows these lines in its own tooltip (InboxRow, Gimenes #8905). */
    tooltip?: boolean;
    class?: string;
  } = $props();
  const t = $derived(copy ?? createApplicationCopy(lang));
  const model = $derived(stateBadge(input));
  const label = $derived(badgeLabel(input, t));
  const tip = $derived(badgeTip(input, t).join("\n"));
  const PILL = {
    tray: "h-4 min-w-4 gap-px px-1 text-[10px]",
    row: "h-[18px] min-w-[18px] gap-0.5 px-1 text-[11px]",
  } as const;
  const ring = $derived(
    size === "tray"
      ? surface === "sidebar"
        ? "ring-2 ring-sidebar"
        : "ring-2 ring-background"
      : "",
  );
</script>

{#if model}<span
    role="img"
    aria-label={label}
    title={(tooltip && tip) || undefined}
    data-state-badge="unread"
    data-count={model.count}
    class={cn(
      "inline-flex shrink-0 items-center justify-center rounded-full bg-destructive leading-none font-semibold text-destructive-foreground tabular-nums",
      PILL[size],
      ring,
      className,
    )}>{model.count > 99 ? "99+" : model.count}</span
  >{/if}
