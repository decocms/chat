<script lang="ts">
  import { cn } from "../../../lib/studio/cn";
  import { studioType } from "../../../lib/components/type";
  import Button from "../../../lib/studio/Button.svelte";
  import DropdownMenu from "../../../lib/studio/DropdownMenu.svelte";
  import DropdownMenuContent from "../../../lib/studio/DropdownMenuContent.svelte";
  import DropdownMenuItem from "../../../lib/studio/DropdownMenuItem.svelte";
  import DropdownMenuTrigger from "../../../lib/studio/DropdownMenuTrigger.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import type { Translate } from "../../../lib/translate";
  import { HEADER_ICON_BUTTON } from "../shape";
  import type { SidePanelBar, SidePanelItem } from "../sidePanel";
  import { paneKind } from "./paneKind";
  import { onPress } from "./press";
  /** The tabs that do not fit, even narrow: a menu at the row's end (Valls, msg 224). */
  let {
    tabs,
    t,
    onpick,
    onclose,
  }: { tabs: readonly SidePanelItem[]; t: Translate } & Pick<
    SidePanelBar,
    "onpick" | "onclose"
  > = $props();
  const closeLabel = (tab: SidePanelItem) =>
    t("Fechar {pane}", { pane: tab.label });
  const pick = (tab: SidePanelItem) => () => onpick(tab.pane);
  /** The × is inside its row: what you do on it does not pick the row. */
  const stay = (event: Event) => event.stopPropagation();
  const close = (tab: SidePanelItem) => {
    const closeTab = onPress((from, by) => onclose(tab.pane, from, by));
    return (event: MouseEvent) => {
      event.stopPropagation();
      event.preventDefault();
      closeTab(event);
    };
  };
</script>

<DropdownMenu
  ><DropdownMenuTrigger
    >{#snippet child({ props })}<IconButton
        {...props}
        label={t("Mais abas")}
        tooltipSide="bottom"
        data-side-panel-overflow
        size={HEADER_ICON_BUTTON}
        class="shrink-0 text-muted-foreground hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground"
        ><Icon icon="chevron-down" size={18} /></IconButton
      >{/snippet}</DropdownMenuTrigger
  ><DropdownMenuContent
    align="end"
    sideOffset={6}
    data-side-panel-overflow-menu
    class={cn(studioType, "w-64")}
    >{#each tabs as tab (tab.pane)}<DropdownMenuItem
        data-side-panel-overflow-item={tab.pane}
        class="group/item gap-2.5 py-1.5"
        onSelect={pick(tab)}
        ><Icon icon={tab.icon} /><span class="flex min-w-0 flex-1 flex-col"
          ><span class="truncate">{tab.label}</span><span
            class="truncate text-xs text-muted-foreground"
            >{paneKind(tab.pane, t)}</span
          ></span
        ><Button
          variant="ghost"
          aria-label={closeLabel(tab)}
          size="icon-xs"
          data-side-panel-overflow-close={tab.pane}
          class="shrink-0 text-muted-foreground hover:bg-background hover:text-foreground"
          onpointerdown={stay}
          onpointerup={stay}
          onkeydown={stay}
          onclick={close(tab)}><Icon icon="x" size={14} /></Button
        ></DropdownMenuItem
      >{/each}</DropdownMenuContent
  ></DropdownMenu
>
