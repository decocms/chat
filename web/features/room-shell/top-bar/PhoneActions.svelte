<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import { searchPlaceholder } from "../../chat/roomSearch";
  import type { DocumentPane } from "../../documents/types";
  import { PHONE_BUTTON, PHONE_PANE } from "./look";
  import { phonePanes } from "./panes";
  import PhoneMenu from "./PhoneMenu.svelte";
  import type { HeaderPlace } from "./place.svelte";
  import { pressed } from "./pressed";
  import type { HeaderSheet } from "./sheet.svelte";
  import type { HeaderThread } from "./thread.svelte";
  import type { RoomHeaderProps, Translate } from "./types";

  /** A phone's buttons, at the right of the title. */
  const {
    bar,
    place,
    sheet,
    thread,
    en,
    t,
  }: {
    bar: RoomHeaderProps;
    place: HeaderPlace;
    sheet: HeaderSheet;
    thread: HeaderThread;
    en: boolean;
    t: Translate;
  } = $props();
  const panes = $derived(phonePanes(place, en));
  const open = (pane: DocumentPane) => (event: Event) => {
    if (pressed(event, bar.current)) bar.onPane?.(pane);
  };
</script>

<!-- In a thread the top bar keeps only ← and the title (A, msg 2985): "Seus agents" stays on the room's or the Inbox's main. -->
<!-- Phone: the room's threads are ⋮ › Threads (Gimenes, df22340d msgs 3279, 3283): no Threads button here. -->
{#if !place.footBar || place.main}{@render bar.agents?.()}{/if}
{#if !place.footBar}{#each panes.bar as item (item.pane)}<IconButton
      label={item.label}
      tooltipSide="bottom"
      data-room-pane-button={item.pane}
      aria-pressed={sheet.pane === item.pane}
      size="icon"
      class={PHONE_PANE}
      onclick={open(item.pane)}><Icon icon={item.icon} size={20} /></IconButton
    >{/each}{/if}
<!-- Phone: the one search, of thread titles and messages; this bar turns into its field. In a thread it is here too,
     before ⋮, not in the foot bar (Gimenes, df22340d msg 3279). -->
<IconButton
  bind:ref={sheet.searchButton}
  label={searchPlaceholder(place.room.book, t)}
  tooltipSide="bottom"
  data-phone-search
  size="icon"
  class={PHONE_BUTTON}
  onclick={open("search")}><Icon icon="search-md" size={20} /></IconButton
>
<PhoneMenu {bar} {place} {thread} menu={panes.menu} open={sheet.pane} {t} />
