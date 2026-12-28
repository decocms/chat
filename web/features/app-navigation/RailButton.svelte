<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLButtonAttributes } from "svelte/elements";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { IconName } from "../../lib/studio/icons";
  import Tooltip from "../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../lib/studio/TooltipTrigger.svelte";
  import { cn } from "../../lib/studio/utils";
  import RailPill from "./RailPill.svelte";
  /**
   * A rail action: a ghost round icon button, or (with `children`) a 36px
   * tile like a room's, such as the home mark. `current` draws the bar a
   * selected room gets. `badge` draws over the icon button, e.g. a dot.
   * `name`: the rail with names (railNames.ts): the whole row is the button, the tile or icon with this name beside it.
   */
  let {
    label,
    icon,
    hint,
    current = false,
    ref = $bindable(null),
    children,
    badge,
    name,
    muted = false,
    side = "right",
    pressed,
    ...rest
  }: Omit<HTMLButtonAttributes, "style" | "class" | "children"> & {
    label: string;
    icon?: IconName;
    /** Shown after the label in the tooltip, e.g. a keyboard shortcut. */
    hint?: string;
    current?: boolean;
    ref?: HTMLButtonElement | null;
    children?: Snippet;
    /** Drawn inside the button after the icon (positioned absolutely by the caller). */
    badge?: Snippet;
    /** The rail with names: the row's words (no tooltip when they are the label and there is no hint). */
    name?: string;
    /** The name in the muted colour (a block's title, as "Salas fixadas"). */
    muted?: boolean;
    /** Where the tooltip opens: right of the icons' column, above the named rail's foot row. */
    side?: "right" | "top";
    /** A switch (◧): its state, drawn as a pressed button. */
    pressed?: boolean;
  } = $props();
</script>

<Tooltip disabled={!!name && name === label && !hint}>
  <TooltipTrigger>
    {#snippet child({ props })}
      <button
        {...props}
        {...rest}
        bind:this={ref}
        type="button"
        aria-label={label}
        aria-current={current ? "page" : undefined}
        aria-pressed={pressed}
        class={cn(
          "relative flex shrink-0 cursor-pointer items-center border-0 bg-transparent p-0 text-sidebar-foreground outline-offset-2 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring motion-reduce:transition-none",
          name
            ? "h-9 w-full min-w-0 justify-start gap-2.5 rounded-xl pr-2 pl-2 text-left text-sm font-medium hover:bg-sidebar-accent"
            : [
                "justify-center",
                children
                  ? "size-9 rounded-xl"
                  : "size-8 rounded-full text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground",
              ],
          pressed && "bg-sidebar-accent text-sidebar-foreground",
        )}
      >
        {#if name}<span
            class={cn(
              "relative flex shrink-0 items-center justify-center",
              children ? "size-9 rounded-xl" : "size-8 text-muted-foreground",
            )}
            >{#if current}<RailPill state="selected" />{/if}{#if icon}<Icon
                {icon}
                class="size-4"
              />{/if}{@render children?.()}{@render badge?.()}</span
          ><span
            class={cn("min-w-0 truncate", muted && "text-muted-foreground")}
            >{name}</span
          >{:else}
          {#if current}<RailPill state="selected" />{/if}
          {#if icon}<Icon
              {icon}
              class="size-4"
            />{/if}{@render children?.()}{@render badge?.()}
        {/if}
      </button>
    {/snippet}
  </TooltipTrigger>
  <TooltipContent {side} sideOffset={8}
    >{hint ? `${label} (${hint})` : label}</TooltipContent
  >
</Tooltip>
