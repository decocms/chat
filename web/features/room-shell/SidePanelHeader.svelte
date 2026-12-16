<script lang="ts">
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import DropdownMenu from "../../lib/studio/DropdownMenu.svelte";
  import DropdownMenuTrigger from "../../lib/studio/DropdownMenuTrigger.svelte";
  import DropdownMenuContent from "../../lib/studio/DropdownMenuContent.svelte";
  import DropdownMenuItem from "../../lib/studio/DropdownMenuItem.svelte";
  import { studioType } from "../../lib/components/type";
  import { paneFocus } from "../room-layout/focus";
  import type { SidePanelBar } from "./sidePanel";
  let {
    panel,
    t,
  }: {
    panel: SidePanelBar;
    t(text: string, vars?: Record<string, string | number>): string;
  } = $props();
</script>

<!-- Desktop, the panel open: the column's own header, as high as the room's top bar (Valls, mock 6-coluna-ref). At its
     left one chip for each open pane (a click shows it, × closes it) and "+" with the panes that are not open; at its
     right expand (the Doc's and the file's; Apps keep their own, it acts on the open app) and ◫, which closes the panel. -->
<div
  data-side-panel-header
  class="flex h-[52px] shrink-0 items-center gap-1 border-b border-border pr-3 pl-2"
>
  <div
    data-side-panel-tabs
    role="group"
    aria-label={t("Painel da sala")}
    class="flex min-w-0 shrink items-center gap-1 overflow-x-auto [scrollbar-width:none]"
  >
    {#each panel.chips as chip (chip.pane)}<span
        data-side-panel-chip={chip.pane}
        class={[
          "inline-flex h-8 shrink-0 items-center rounded-lg pr-0.5 text-sm font-medium transition-colors duration-150",
          chip.pane === panel.current
            ? "bg-accent text-foreground"
            : "text-muted-foreground hover:bg-accent hover:text-foreground",
        ].join(" ")}
        ><button
          type="button"
          data-room-pane-button={chip.pane}
          aria-pressed={chip.pane === panel.current}
          class="inline-flex h-full max-w-40 cursor-pointer items-center gap-1.5 rounded-lg border-0 bg-transparent pl-2.5 font-sans text-inherit outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onclick={(event) => {
            if (event.currentTarget.isConnected) panel.onpick(chip.pane);
          }}
          ><span class="truncate">{chip.label}</span>{#if chip.count}<span
              class="text-xs text-muted-foreground tabular-nums"
              >{chip.count}</span
            >{/if}</button
        ><IconButton
          label={t("Fechar {pane}", { pane: chip.label })}
          tooltipSide="bottom"
          size="icon-xs"
          data-side-panel-tab-close={chip.pane}
          class="text-muted-foreground hover:bg-background hover:text-foreground"
          onclick={(event) => {
            if (event.currentTarget.isConnected) panel.onclose(chip.pane);
          }}><Icon icon="x" size={14} /></IconButton
        ></span
      >{/each}
  </div>
  <DropdownMenu
    ><DropdownMenuTrigger
      >{#snippet child({ props })}<IconButton
          {...props}
          label={t("Adicionar aba")}
          tooltipSide="bottom"
          data-side-panel-add
          disabled={!panel.extra.length}
          size="icon"
          class="shrink-0 text-muted-foreground hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground"
          ><Icon icon="plus" size={18} /></IconButton
        >{/snippet}</DropdownMenuTrigger
    ><DropdownMenuContent
      align="end"
      sideOffset={6}
      data-side-panel-add-menu
      class={[studioType, "w-52"].join(" ")}
      >{#each panel.extra as item (item.pane)}<DropdownMenuItem
          data-side-panel-add-item={item.pane}
          onSelect={() => panel.onpick(item.pane)}
          ><Icon icon={item.icon} /><span class="min-w-0 flex-1 truncate"
            >{item.label}</span
          >{#if item.count}<span
              class="text-xs text-muted-foreground tabular-nums"
              >{item.count}</span
            >{/if}</DropdownMenuItem
        >{/each}</DropdownMenuContent
    ></DropdownMenu
  >
  <span class="min-w-0 flex-1"></span>
  {#if panel.current === "doc" || panel.current === "view"}<IconButton
      label={$paneFocus ? t("Sair da tela cheia") : t("Expandir")}
      tooltipSide="bottom"
      size="icon"
      data-document-expand
      aria-pressed={$paneFocus}
      class="shrink-0 text-muted-foreground hover:text-foreground"
      onclick={(event) => {
        if (event.currentTarget.isConnected) paneFocus.update((on) => !on);
      }}
      ><Icon
        icon={$paneFocus ? "minimize-01" : "expand-01"}
        size={18}
      /></IconButton
    >{/if}<IconButton
    label={t("Fechar painel")}
    tooltipSide="bottom"
    size="icon"
    data-room-panel-toggle
    aria-pressed="true"
    class="shrink-0 text-muted-foreground hover:text-foreground aria-pressed:bg-accent aria-pressed:text-foreground"
    onclick={(event) => {
      if (event.currentTarget.isConnected) panel.onclosepanel();
    }}><Icon icon="layout-right" size={18} /></IconButton
  >
</div>
