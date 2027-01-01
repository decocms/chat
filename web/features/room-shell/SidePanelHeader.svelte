<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import type { Translate } from "../../lib/translate";
  import type { DocumentPane } from "../documents/types";
  import { paneFocus } from "../room-layout/focus";
  import { HEADER_ICON_BUTTON } from "./shape";
  import PanelAdd from "./side-panel/PanelAdd.svelte";
  import PanelBack from "./side-panel/PanelBack.svelte";
  import PanelOverflow from "./side-panel/PanelOverflow.svelte";
  import PanelTab from "./side-panel/PanelTab.svelte";
  import { onPress, type PressWay } from "./side-panel/press";
  import { splitTabs, type SidePanelBar } from "./sidePanel";
  /**
   * Desktop, the panel open: the column's own header, as high as the room's top bar (Valls, mock 6-coluna-ref). At its
   * left one chip for each open pane (a click shows it, × closes it) and "+" with the panes that are not open; at its
   * right expand (the Doc's and the file's; Apps keep their own, it acts on the open app) and ◫, which closes the panel.
   */
  let { panel, t }: { panel: SidePanelBar; t: Translate } = $props();
  // The row's width (tabs, ⌄ and +): the tabs that do not fit at their narrowest go to the ⌄ menu.
  let rowWidth = $state.raw(0);
  const split = $derived(splitTabs(panel.chips, panel.current, rowWidth));
  const back = () => panel.back?.onback();
  const pick = (pane: DocumentPane) => panel.onpick(pane);
  const close = (pane: DocumentPane, from: HTMLElement, by: PressWay) =>
    panel.onclose(pane, from, by);
  const pickTab = (pane: DocumentPane) => () => pick(pane);
  const closeTab = (pane: DocumentPane) => (from: HTMLElement, by: PressWay) =>
    close(pane, from, by);
  const expand = onPress(() => paneFocus.toggle());
  const closePanel = onPress((from, by) => panel.onclosepanel(from, by));
</script>

<div
  data-side-panel-header
  class="flex h-room-header shrink-0 items-center gap-1 border-b border-border pr-3 pl-2"
>
  {#if paneFocus.current && panel.back}<PanelBack
      label={panel.back.label}
      {t}
      onback={back}
    />{/if}
  <div
    bind:clientWidth={rowWidth}
    class="flex min-w-0 flex-1 items-center gap-1"
  >
    <div
      data-side-panel-tabs
      role="group"
      aria-label={t("Painel da sala")}
      class="flex min-w-0 items-center gap-1 py-1"
    >
      {#each split.shown as tab (tab.pane)}<PanelTab
          {tab}
          active={tab.pane === panel.current}
          {t}
          onpick={pickTab(tab.pane)}
          onclose={closeTab(tab.pane)}
        />{/each}
    </div>
    {#if split.hidden.length}<PanelOverflow
        tabs={split.hidden}
        {t}
        onpick={pick}
        onclose={close}
      />{/if}
    <PanelAdd items={panel.extra} {t} onpick={pick} />
  </div>
  {#if panel.current === "doc" || panel.current === "view"}<IconButton
      label={paneFocus.current ? t("Sair da tela cheia") : t("Expandir")}
      tooltipSide="bottom"
      size={HEADER_ICON_BUTTON}
      data-document-expand
      aria-pressed={paneFocus.current}
      class="shrink-0 text-muted-foreground hover:text-foreground"
      onclick={expand}
      ><Icon
        icon={paneFocus.current ? "minimize-01" : "expand-01"}
        size={18}
      /></IconButton
    >{/if}<IconButton
    label={t("Fechar painel")}
    tooltipSide="bottom"
    size={HEADER_ICON_BUTTON}
    data-side-panel-close
    class="shrink-0 text-muted-foreground hover:text-foreground"
    onclick={closePanel}><Icon icon="x" size={16} /></IconButton
  >
</div>
