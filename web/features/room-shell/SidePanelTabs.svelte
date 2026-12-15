<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import DropdownMenu from "../../lib/studio/DropdownMenu.svelte";
  import DropdownMenuTrigger from "../../lib/studio/DropdownMenuTrigger.svelte";
  import DropdownMenuContent from "../../lib/studio/DropdownMenuContent.svelte";
  import DropdownMenuItem from "../../lib/studio/DropdownMenuItem.svelte";
  import { studioType } from "../../lib/components/type";
  import type { DocumentPane } from "../documents/types";
  import { TEAM_PANE, type SidePanelItem } from "./sidePanel";
  let {
    tabs,
    extra,
    current,
    t,
    onpick,
    onclose,
  }: {
    tabs: readonly SidePanelItem[];
    /** What the "+" lists: the items that are not a tab. */
    extra: readonly SidePanelItem[];
    current: DocumentPane;
    t(text: string, vars?: Record<string, string | number>): string;
    onpick(pane: DocumentPane): void;
    onclose(pane: DocumentPane): void;
  } = $props();
</script>

<!-- Desktop, a pane open: its tabs at the top of the panel. The pane you opened, Equipe always (Valls), then "+" with
     the other items. Each tab but Equipe has × on hover. -->
<div
  data-side-panel-tabs
  role="tablist"
  aria-label={t("Painel da sala")}
  class="flex h-11 shrink-0 items-center gap-1 overflow-x-auto border-b border-border px-2 [scrollbar-width:none]"
>
  {#each tabs as tab (tab.pane)}<span
      class="group/tab relative inline-flex shrink-0 items-center"
      ><Button
        variant="tab"
        size="sm"
        role="tab"
        data-room-pane-button={tab.pane}
        aria-selected={tab.pane === current}
        aria-pressed={tab.pane === current}
        class={[
          "max-w-44",
          tab.pane !== TEAM_PANE &&
            "group-hover/tab:pr-7 group-focus-within/tab:pr-7",
        ].join(" ")}
        onclick={(event) => {
          if (event.currentTarget.isConnected) onpick(tab.pane);
        }}
        ><Icon icon={tab.icon} /><span class="truncate">{tab.label}</span
        >{#if tab.count}<span class="text-xs text-muted-foreground tabular-nums"
            >{tab.count}</span
          >{/if}</Button
      >{#if tab.pane !== TEAM_PANE}<IconButton
          label={t("Fechar {pane}", { pane: tab.label })}
          tooltipSide="bottom"
          size="icon-xs"
          data-side-panel-tab-close={tab.pane}
          class="absolute right-0.5 size-5 text-muted-foreground opacity-0 group-focus-within/tab:opacity-100 group-hover/tab:opacity-100 hover:text-foreground"
          onclick={(event) => {
            if (event.currentTarget.isConnected) onclose(tab.pane);
          }}><Icon icon="x" size={12} /></IconButton
        >{/if}</span
    >{/each}<DropdownMenu
    ><DropdownMenuTrigger
      >{#snippet child({ props })}<IconButton
          {...props}
          label={t("Adicionar aba")}
          tooltipSide="bottom"
          data-side-panel-add
          disabled={!extra.length}
          size="icon-sm"
          class="shrink-0 text-muted-foreground hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground"
          ><Icon icon="plus" size={16} /></IconButton
        >{/snippet}</DropdownMenuTrigger
    ><DropdownMenuContent
      align="start"
      sideOffset={6}
      data-side-panel-add-menu
      class={[studioType, "w-52"].join(" ")}
      >{#each extra as item (item.pane)}<DropdownMenuItem
          data-side-panel-add-item={item.pane}
          onSelect={() => onpick(item.pane)}
          ><Icon icon={item.icon} /><span class="min-w-0 flex-1 truncate"
            >{item.label}</span
          >{#if item.count}<span
              class="text-xs text-muted-foreground tabular-nums"
              >{item.count}</span
            >{/if}</DropdownMenuItem
        >{/each}</DropdownMenuContent
    ></DropdownMenu
  >
</div>
