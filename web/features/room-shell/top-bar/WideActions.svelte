<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import RoomActions from "../../room-sidebar/RoomActions.svelte";
  import { HEADER_ICON_BUTTON, HEADER_PANEL_TOGGLE_CARD } from "../shape";
  import CallButton from "./CallButton.svelte";
  import { WIDE_ICON } from "./look";
  import type { HeaderPlace } from "./place.svelte";
  import { pressed } from "./pressed";
  import TabletMenu from "./TabletMenu.svelte";
  import type { HeaderThread } from "./thread.svelte";
  import type { RoomHeaderProps, Translate } from "./types";
  import { callLabel } from "./words";

  const {
    bar,
    place,
    thread,
    panelShut,
    togglePanel,
    t,
  }: {
    bar: RoomHeaderProps;
    place: HeaderPlace;
    thread: HeaderThread;
    /** The panel is shut, and has items. */
    panelShut: boolean;
    togglePanel: () => void;
    t: Translate;
  } = $props();
  const invite = (event: Event) => {
    if (pressed(event, bar.current))
      bar.oninvite?.(event.currentTarget as HTMLElement);
  };
  const openPanel = (event: Event) => {
    if (!pressed(event, bar.current)) return;
    if (bar.onopenlist) bar.onopenlist();
    else togglePanel();
  };
</script>

<!-- Desktop: no pane buttons in the bar. The panel's items are on the card beside the chat (no pane open) or in the
     panel's tabs; the bar keeps the invite, the call and one button for the panel. -->
<div data-header-more class="hidden shrink-0 items-center gap-1 md:flex">
  {#if !place.conversation && !place.solo}<RoomActions
      roomId={place.room.id}
      thread={place.thread}
      vb={bar.header.vb}
      appNavigation={bar.list ? undefined : bar.appNavigation}
      current={bar.current}
    />{/if}
  {#if bar.oninvite && !place.conversation}<IconButton
      label={t("Convidar pessoas")}
      tooltipSide="bottom"
      data-room-invite-button
      aria-haspopup="dialog"
      size={HEADER_ICON_BUTTON}
      class={WIDE_ICON}
      onclick={invite}><Icon icon="user-plus-01" size={18} /></IconButton
    >{/if}{#if bar.onstartcall}<CallButton
      label={callLabel(place, t)}
      onstart={bar.onstartcall}
      onplain={bar.onstartcallplain}
      current={bar.current}
      {t}
    />{/if}{#if panelShut}<!-- The panel shut where the card beside the chat does not show (a narrow room, a call beside
       the chat): ◫ opens the panel on its list of items, no menu (Gimenes msg 3032). --><IconButton
      label={t("Painel")}
      tooltipSide="bottom"
      data-room-panel-toggle
      size={HEADER_ICON_BUTTON}
      class={bar.cardOpens
        ? [WIDE_ICON, HEADER_PANEL_TOGGLE_CARD].join(" ")
        : WIDE_ICON}
      onclick={openPanel}><Icon icon="layout-right" size={18} /></IconButton
    >{/if}{#if place.renamable}<TabletMenu {thread} {t} />{/if}
</div>
