<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/utils";
  import {
    createApplicationCopy,
    type ApplicationLanguage,
  } from "../application/copy";
  import {
    BADGE_ICON,
    badgeLabel,
    badgeTip,
    stateBadge,
    type BadgeCopy,
    type StateBadgeInput,
  } from "./badge";
  /**
   * The one state badge of the app (waits/badge.ts): a thread's row, a DM, a room's tile, a folder, the tray. One
   * pill with the glyph of the highest state (b › a › m › t › r › u › unread › news › e) and the number of actions
   * that wait on you when it is more than 1. Always red (Gimenes #8854); the tier only picks the pulse and the
   * label; news in a thread that is not for you is a small dot, no number; a hollow ring for a thread of yours
   * (orange once it stood still for 3 days). The glyph and the
   * label always say the state: colour is never the only sign. `tray`: 16px, on a tile (ringed in the surface colour,
   * no unread: the tile's own dot says it); `row`: 18px.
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
  const shown = $derived(
    size === "tray"
      ? {
          ...input,
          // A tile shows only what waits on you: no unread (its own dot says it), no ring for a thread of yours.
          waits: input.waits?.filter((wait) => !wait.ref.startsWith("e")),
          unread: null,
          news: false,
          own: false,
        }
      : input,
  );
  const model = $derived(stateBadge(shown));
  const label = $derived(badgeLabel(shown, t));
  const tip = $derived(badgeTip(shown, t).join("\n"));
  const PILL = {
    tray: "h-4 min-w-4 gap-px px-1 text-[10px]",
    row: "h-[18px] min-w-[18px] gap-0.5 px-1 text-[11px]",
  } as const;
  const TIER = {
    block: "bg-destructive text-destructive-foreground",
    // Every notification number is red, on the phone and the desktop (Gimenes #8854).
    you: "bg-destructive text-destructive-foreground",
    news: "bg-destructive text-destructive-foreground",
  } as const;
  const ring = $derived(
    size === "tray"
      ? surface === "sidebar"
        ? "ring-2 ring-sidebar"
        : "ring-2 ring-background"
      : "",
  );
</script>

{#if model?.kind === "wait" || model?.kind === "unread"}<span
    role="img"
    aria-label={label}
    title={(tooltip && tip) || undefined}
    data-state-badge={model.kind === "wait" ? (model.top ?? "wait") : "unread"}
    data-tier={model.tier}
    data-count={model.kind === "wait" ? model.count : undefined}
    class={cn(
      "inline-flex shrink-0 items-center justify-center rounded-full leading-none font-semibold tabular-nums",
      PILL[size],
      TIER[model.tier],
      ring,
      model.kind === "wait" && model.pulse && "motion-safe:animate-pulse",
      model.kind === "unread" && dotOnPhone && "max-md:hidden",
      className,
    )}
    >{#if model.kind === "wait"}{#if model.top && (size === "row" || model.count <= 1)}<Icon
          icon={BADGE_ICON[model.top]}
          size={size === "tray" ? 10 : 12}
          class="shrink-0"
        />{/if}{#if model.count > 1 || !model.top}{model.count > 99
          ? "99+"
          : model.count}{/if}{:else if model.n === "dot"}<span
        class="size-1.5 rounded-full bg-current"
      ></span>{:else}{model.n > 99 ? "99+" : model.n}{/if}</span
  >{#if model.kind === "unread" && dotOnPhone}<span
      role="img"
      aria-label={label}
      data-state-badge-phone="unread"
      class="size-2 shrink-0 rounded-full bg-muted-foreground md:hidden"
    ></span>{/if}{:else if model?.kind === "news"}<span
    role="img"
    aria-label={label}
    title={(tooltip && tip) || undefined}
    data-state-badge="news"
    class={cn(
      "inline-block size-2 shrink-0 rounded-full bg-muted-foreground",
      size === "row" && "m-[5px]",
      className,
    )}
  ></span>{:else if model?.kind === "own"}<span
    role="img"
    aria-label={label}
    title={(tooltip && tip) || undefined}
    data-state-badge="own"
    data-stale={model.stale || undefined}
    class={cn(
      "inline-block size-2 shrink-0 rounded-full border-2 bg-transparent",
      model.stale ? "border-warning" : "border-muted-foreground",
      size === "row" && "m-[5px]",
      className,
    )}
  ></span>{/if}
