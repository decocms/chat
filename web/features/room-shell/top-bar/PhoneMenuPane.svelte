<script lang="ts">
  import { cn } from "../../../lib/studio/cn";
  import DropdownMenuItem from "../../../lib/studio/DropdownMenuItem.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { launcherTint } from "../sidePanel";
  import type { PhonePane } from "./panes";

  const {
    item,
    tinted,
    open,
    onselect,
  }: {
    item: PhonePane & { count?: string };
    /** With the foot bar: the pane's colored tile, and its count. */
    tinted: boolean;
    open: boolean;
    onselect: () => void;
  } = $props();
</script>

<DropdownMenuItem
  data-phone-more-item={item.pane}
  aria-current={open ? "page" : undefined}
  class="aria-[current=page]:bg-accent"
  onSelect={onselect}
  >{#if tinted}<span
      class={cn(
        "flex size-6 shrink-0 items-center justify-center rounded-md",
        launcherTint(item.pane),
      )}><Icon icon={item.icon} size={14} /></span
    ><span class="min-w-0 flex-1 truncate">{item.label}</span
    >{#if item.count}<span class="text-xs text-muted-foreground tabular-nums"
        >{item.count}</span
      >{/if}{:else}<Icon icon={item.icon} />{item.label}{/if}</DropdownMenuItem
>
