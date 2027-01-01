<script lang="ts">
  import { cn } from "../../../lib/studio/cn";
  import { studioType } from "../../../lib/components/type";
  import DropdownMenu from "../../../lib/studio/DropdownMenu.svelte";
  import DropdownMenuContent from "../../../lib/studio/DropdownMenuContent.svelte";
  import DropdownMenuItem from "../../../lib/studio/DropdownMenuItem.svelte";
  import DropdownMenuTrigger from "../../../lib/studio/DropdownMenuTrigger.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import type { Translate } from "../../../lib/translate";
  import { HEADER_ICON_BUTTON } from "../shape";
  import type { SidePanelBar, SidePanelItem } from "../sidePanel";
  /** "+": the panes that are not open. */
  let {
    items,
    t,
    onpick,
  }: { items: readonly SidePanelItem[]; t: Translate } & Pick<
    SidePanelBar,
    "onpick"
  > = $props();
  const pick = (item: SidePanelItem) => () => onpick(item.pane);
</script>

<DropdownMenu
  ><DropdownMenuTrigger
    >{#snippet child({ props })}<IconButton
        {...props}
        label={t("Adicionar aba")}
        tooltipSide="bottom"
        data-side-panel-add
        disabled={!items.length}
        size={HEADER_ICON_BUTTON}
        class="shrink-0 text-muted-foreground hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground"
        ><Icon icon="plus" size={18} /></IconButton
      >{/snippet}</DropdownMenuTrigger
  ><DropdownMenuContent
    align="end"
    sideOffset={6}
    data-side-panel-add-menu
    class={cn(studioType, "w-52")}
    >{#each items as item (item.pane)}<DropdownMenuItem
        data-side-panel-add-item={item.pane}
        onSelect={pick(item)}
        ><Icon icon={item.icon} /><span class="min-w-0 flex-1 truncate"
          >{item.label}</span
        >{#if item.count}<span
            class="text-xs text-muted-foreground tabular-nums"
            >{item.count}</span
          >{/if}</DropdownMenuItem
      >{/each}</DropdownMenuContent
  ></DropdownMenu
>
