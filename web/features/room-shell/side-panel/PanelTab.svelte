<script lang="ts" module>
  // As wide as its name, up to 10rem. The icon and name always start at the left padding; with room, the ×
  // has its slot on the right, beside the name (Valls, msgs 289, 398). Squeezed (`data-squeezed`: narrower
  // than its name needs, many tabs, msg 224), the right padding tightens and the × sits over the end of the
  // name, which fades out under it (msg 274). The open tab does not shrink; the others shrink or go to ⌄.
  const TAB = `group/chip relative flex max-w-40 min-w-0 items-center text-sm font-medium transition-colors duration-150 ${HEADER_PANEL_TAB}`;
  const OPEN =
    "shrink-0 border-border bg-card text-card-foreground data-squeezed:[--tab-hover-mask:linear-gradient(to_right,black_calc(100%-1.625rem),transparent_calc(100%-0.875rem))]";
  const OTHER =
    "shrink border-transparent text-muted-foreground hover:bg-accent hover:text-foreground data-squeezed:focus-within:[--tab-hover-mask:linear-gradient(to_right,black_calc(100%-1.625rem),transparent_calc(100%-0.875rem))] data-squeezed:hover:[--tab-hover-mask:linear-gradient(to_right,black_calc(100%-1.625rem),transparent_calc(100%-0.875rem))]";
  const BUTTON = `${HEADER_PANEL_TAB_CONTENT} flex h-full w-full min-w-0 cursor-pointer items-center rounded-lg border-0 bg-transparent font-sans text-inherit outline-none group-data-squeezed/chip:pr-2.5 focus-visible:ring-2 focus-visible:ring-ring`;
  const CLOSE = `${HEADER_PANEL_TAB_CLOSE} z-10 text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:opacity-100`;
  /** The × shows on the active tab, on hover and on keyboard focus (Valls); it stays in the tab order. */
  const CLOSE_OTHER =
    "pointer-events-none opacity-0 group-focus-within/chip:pointer-events-auto group-focus-within/chip:opacity-100 group-hover/chip:pointer-events-auto group-hover/chip:opacity-100";
</script>

<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import Tooltip from "../../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../../lib/studio/TooltipTrigger.svelte";
  import type { Translate } from "../../../lib/translate";
  import {
    HEADER_PANEL_TAB,
    HEADER_PANEL_TAB_CLOSE,
    HEADER_PANEL_TAB_CONTENT,
  } from "../shape";
  import { markOverflow, markSqueezed, type SidePanelItem } from "../sidePanel";
  import { paneKind } from "./paneKind";
  import { onPress, type PressWay } from "./press";
  /** One open pane of the column: a click shows it, × closes it. */
  let {
    tab,
    active,
    t,
    onpick,
    onclose,
  }: {
    tab: SidePanelItem;
    /** It is the pane on screen. */
    active: boolean;
    t: Translate;
    onpick(): void;
    onclose(from: HTMLElement, by: PressWay): void;
  } = $props();
  const fit = () => ({ label: `${tab.label}${tab.count ?? ""}`, active });
  const closeLabel = () => t("Fechar {pane}", { pane: tab.label });
  const pick = onPress(() => onpick());
  const close = onPress((from, by) => onclose(from, by));
</script>

<span
  data-side-panel-chip={tab.pane}
  data-active={active || undefined}
  use:markSqueezed={fit()}
  class={[TAB, active ? OPEN : OTHER].join(" ")}
  ><!-- The tooltip: only on a tab that is not open, after a short delay (Valls, msg 222); the shared provider hands it
       off at once between tabs. --><Tooltip
    delayDuration={400}
    disabled={active}
    ><TooltipTrigger
      >{#snippet child({ props })}<button
          {...props}
          type="button"
          data-room-pane-button={tab.pane}
          aria-pressed={active}
          class={BUTTON}
          onclick={pick}
          ><Icon
            icon={tab.icon}
            size={14}
            class={active ? "text-foreground" : "text-muted-foreground"}
          /><span
            data-side-panel-chip-title
            use:markOverflow={tab.label}
            class="min-w-0 flex-1 overflow-hidden text-left whitespace-nowrap [mask-image:var(--tab-hover-mask,var(--tab-overflow-mask,none))] data-overflow:[--tab-overflow-mask:linear-gradient(to_right,black_calc(100%-0.75rem),transparent)]"
            >{tab.label}{#if tab.count}<span
                class="ml-1 text-xs text-muted-foreground tabular-nums"
                >{tab.count}</span
              >{/if}</span
          ></button
        >{/snippet}</TooltipTrigger
    ><TooltipContent side="bottom" data-side-panel-chip-hint
      ><span class="block max-w-72 break-words">{tab.label}</span><span
        class="block opacity-70">{paneKind(tab.pane, t)}</span
      ></TooltipContent
    ></Tooltip
  ><IconButton
    label={closeLabel()}
    tooltipSide="bottom"
    size="icon-xs"
    data-side-panel-tab-close={tab.pane}
    class={[CLOSE, active ? "" : CLOSE_OTHER].join(" ")}
    onclick={close}><Icon icon="x" size={14} /></IconButton
  ></span
>
