<script lang="ts">
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import DropdownMenu from "../../lib/studio/DropdownMenu.svelte";
  import DropdownMenuTrigger from "../../lib/studio/DropdownMenuTrigger.svelte";
  import DropdownMenuContent from "../../lib/studio/DropdownMenuContent.svelte";
  import DropdownMenuItem from "../../lib/studio/DropdownMenuItem.svelte";
  import { studioType } from "../../lib/components/type";
  import Tooltip from "../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../lib/studio/TooltipTrigger.svelte";
  import type { DocumentPane } from "../documents/types";
  import { paneFocus } from "../room-layout/focus";
  import {
    HEADER_BUTTON,
    HEADER_ICON_BUTTON,
    HEADER_PANEL_TAB,
    HEADER_PANEL_TAB_CLOSE,
    HEADER_PANEL_TAB_CONTENT,
  } from "./shape";
  import {
    markOverflow,
    markSqueezed,
    splitTabs,
    type SidePanelBar,
  } from "./sidePanel";
  let {
    panel,
    t,
  }: {
    panel: SidePanelBar;
    t(text: string, vars?: Record<string, string | number>): string;
  } = $props();
  // The row's width (tabs, ⌄ and +): the tabs that do not fit at their narrowest go to the ⌄ menu.
  let rowWidth = $state(0);
  const split = $derived(splitTabs(panel.chips, panel.current, rowWidth));
  // How a × or ✕ was pressed: a click with no pointer (Enter, Space) has detail 0.
  function closedBy(event: MouseEvent): "keyboard" | "mouse" | "pointer" {
    if (event.detail === 0) return "keyboard";
    return (event as MouseEvent & { pointerType?: string }).pointerType ===
      "mouse"
      ? "mouse"
      : "pointer";
  }
  /** The tab's tooltip: its full title, then what it is. */
  function kind(pane: DocumentPane): string {
    switch (pane) {
      case "doc":
        return t("Documento da sala");
      case "canvas":
        return t("Canvas do documento");
      case "files":
        return t("Arquivos da sala");
      case "apps":
        return t("Apps da sala");
      case "decisions":
        return t("Decisões da sala");
      case "reminders":
        return t("Lembretes da sala");
      case "people":
        return t("Pessoas e agents da sala");
      case "search":
        return t("Busca na sala");
      case "view":
        return t("Arquivo ao lado do chat");
      default: {
        const unknown: never = pane;
        return unknown;
      }
    }
  }
</script>

<!-- Desktop, the panel open: the column's own header, as high as the room's top bar (Valls, mock 6-coluna-ref). At its
     left one chip for each open pane (a click shows it, × closes it) and "+" with the panes that are not open; at its
     right expand (the Doc's and the file's; Apps keep their own, it acts on the open app) and ◫, which closes the panel. -->
<div
  data-side-panel-header
  class="flex h-room-header shrink-0 items-center gap-1 border-b border-border pr-3 pl-2"
>
  {#if $paneFocus && panel.back}<!-- Full screen: the chat it came from, then ›, then the tabs (Valls). A click on it leaves
       full screen, back to the chat; expand's ⤡ at the right still does the same. --><Tooltip
      ><TooltipTrigger
        >{#snippet child({ props })}<Button
            {...props}
            variant="ghost"
            size={HEADER_BUTTON}
            data-side-panel-back
            aria-label={`${t("Voltar para o chat")}: ${panel.back?.label ?? ""}`}
            class="max-w-60 min-w-0 shrink gap-1.5 px-2 font-normal text-muted-foreground hover:text-foreground"
            onclick={(event: MouseEvent) => {
              if ((event.currentTarget as HTMLElement).isConnected)
                panel.back?.onback();
            }}
            ><Icon icon="message-circle-01" size={16} /><span
              class="min-w-0 truncate">{panel.back?.label}</span
            ></Button
          >{/snippet}</TooltipTrigger
      ><TooltipContent side="bottom">{t("Voltar para o chat")}</TooltipContent
      ></Tooltip
    ><Icon
      icon="chevron-right"
      size={16}
      class="shrink-0 text-muted-foreground"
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
      {#each split.shown as chip (chip.pane)}{@const active =
          chip.pane === panel.current}<span
          data-side-panel-chip={chip.pane}
          data-active={active || undefined}
          use:markSqueezed={{
            label: `${chip.label}${chip.count ?? ""}`,
            active,
          }}
          class={[
            // As wide as its name, up to 10rem. The icon and name always start at the left padding; with room, the ×
            // has its slot on the right, beside the name (Valls, msgs 289, 398). Squeezed (`data-squeezed`: narrower
            // than its name needs, many tabs, msg 224), the right padding tightens and the × sits over the end of the
            // name, which fades out under it (msg 274). The open tab does not shrink; the others shrink or go to ⌄.
            "group/chip relative flex max-w-40 min-w-0 items-center text-sm font-medium transition-colors duration-150",
            HEADER_PANEL_TAB,
            active
              ? "shrink-0 border-border bg-card text-card-foreground data-squeezed:[--tab-hover-mask:linear-gradient(to_right,black_calc(100%-1.625rem),transparent_calc(100%-0.875rem))]"
              : "shrink border-transparent text-muted-foreground hover:bg-accent hover:text-foreground data-squeezed:focus-within:[--tab-hover-mask:linear-gradient(to_right,black_calc(100%-1.625rem),transparent_calc(100%-0.875rem))] data-squeezed:hover:[--tab-hover-mask:linear-gradient(to_right,black_calc(100%-1.625rem),transparent_calc(100%-0.875rem))]",
          ].join(" ")}
          ><!-- The tooltip: only on a tab that is not open, after a short delay (Valls, msg 222); the shared provider
               hands it off at once between tabs. --><Tooltip
            delayDuration={400}
            disabled={active}
            ><TooltipTrigger
              >{#snippet child({ props })}<button
                  {...props}
                  type="button"
                  data-room-pane-button={chip.pane}
                  aria-pressed={active}
                  class={[
                    HEADER_PANEL_TAB_CONTENT,
                    "flex h-full w-full min-w-0 cursor-pointer items-center rounded-lg border-0 bg-transparent font-sans text-inherit outline-none group-data-squeezed/chip:pr-2.5 focus-visible:ring-2 focus-visible:ring-ring",
                  ].join(" ")}
                  onclick={(event) => {
                    if (event.currentTarget.isConnected)
                      panel.onpick(chip.pane);
                  }}
                  ><Icon
                    icon={chip.icon}
                    size={14}
                    class={active ? "text-foreground" : "text-muted-foreground"}
                  /><span
                    data-side-panel-chip-title
                    use:markOverflow={chip.label}
                    class="min-w-0 flex-1 overflow-hidden text-left whitespace-nowrap [mask-image:var(--tab-hover-mask,var(--tab-overflow-mask,none))] data-overflow:[--tab-overflow-mask:linear-gradient(to_right,black_calc(100%-0.75rem),transparent)]"
                    >{chip.label}{#if chip.count}<span
                        class="ml-1 text-xs text-muted-foreground tabular-nums"
                        >{chip.count}</span
                      >{/if}</span
                  ></button
                >{/snippet}</TooltipTrigger
            ><TooltipContent side="bottom" data-side-panel-chip-hint
              ><span class="block max-w-72 break-words">{chip.label}</span><span
                class="block opacity-70">{kind(chip.pane)}</span
              ></TooltipContent
            ></Tooltip
          ><!-- The × shows on the active tab, on hover and on keyboard focus (Valls); it stays in the tab order. --><IconButton
            label={t("Fechar {pane}", { pane: chip.label })}
            tooltipSide="bottom"
            size="icon-xs"
            data-side-panel-tab-close={chip.pane}
            class={[
              HEADER_PANEL_TAB_CLOSE,
              "z-10 text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:opacity-100",
              active
                ? ""
                : "pointer-events-none opacity-0 group-focus-within/chip:pointer-events-auto group-focus-within/chip:opacity-100 group-hover/chip:pointer-events-auto group-hover/chip:opacity-100",
            ].join(" ")}
            onclick={(event) => {
              if (event.currentTarget.isConnected)
                panel.onclose(chip.pane, event.currentTarget, closedBy(event));
            }}><Icon icon="x" size={14} /></IconButton
          ></span
        >{/each}
    </div>
    {#if split.hidden.length}<!-- The tabs that do not fit, even narrow: a menu at the row's end (Valls, msg 224). --><DropdownMenu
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
          class={[studioType, "w-64"].join(" ")}
          >{#each split.hidden as item (item.pane)}<DropdownMenuItem
              data-side-panel-overflow-item={item.pane}
              class="group/item gap-2.5 py-1.5"
              onSelect={() => panel.onpick(item.pane)}
              ><Icon icon={item.icon} /><span
                class="flex min-w-0 flex-1 flex-col"
                ><span class="truncate">{item.label}</span><span
                  class="truncate text-xs text-muted-foreground"
                  >{kind(item.pane)}</span
                ></span
              ><Button
                variant="ghost"
                aria-label={t("Fechar {pane}", { pane: item.label })}
                size="icon-xs"
                data-side-panel-overflow-close={item.pane}
                class="shrink-0 text-muted-foreground hover:bg-background hover:text-foreground"
                onpointerdown={(event) => event.stopPropagation()}
                onpointerup={(event) => event.stopPropagation()}
                onkeydown={(event) => event.stopPropagation()}
                onclick={(event) => {
                  event.stopPropagation();
                  event.preventDefault();
                  if (event.currentTarget.isConnected)
                    panel.onclose(
                      item.pane,
                      event.currentTarget,
                      closedBy(event),
                    );
                }}><Icon icon="x" size={14} /></Button
              ></DropdownMenuItem
            >{/each}</DropdownMenuContent
        ></DropdownMenu
      >{/if}
    <DropdownMenu
      ><DropdownMenuTrigger
        >{#snippet child({ props })}<IconButton
            {...props}
            label={t("Adicionar aba")}
            tooltipSide="bottom"
            data-side-panel-add
            disabled={!panel.extra.length}
            size={HEADER_ICON_BUTTON}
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
  </div>
  {#if panel.current === "doc" || panel.current === "view"}<IconButton
      label={$paneFocus ? t("Sair da tela cheia") : t("Expandir")}
      tooltipSide="bottom"
      size={HEADER_ICON_BUTTON}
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
    size={HEADER_ICON_BUTTON}
    data-side-panel-close
    class="shrink-0 text-muted-foreground hover:text-foreground"
    onclick={(event) => {
      if (event.currentTarget.isConnected)
        panel.onclosepanel(event.currentTarget, closedBy(event));
    }}><Icon icon="x" size={16} /></IconButton
  >
</div>
