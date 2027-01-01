<script lang="ts">
  import Tooltip from "../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../lib/studio/TooltipTrigger.svelte";
  import { cn } from "../../lib/studio/cn";
  import RailButtonFace from "./RailButtonFace.svelte";
  import type { RailButtonProps } from "./railTypes";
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
  }: RailButtonProps = $props();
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
        <RailButtonFace {icon} {current} {children} {badge} {name} {muted} />
      </button>
    {/snippet}
  </TooltipTrigger>
  <TooltipContent {side} sideOffset={8}
    >{hint ? `${label} (${hint})` : label}</TooltipContent
  >
</Tooltip>
