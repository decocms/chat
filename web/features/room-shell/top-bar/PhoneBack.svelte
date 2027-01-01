<script lang="ts">
  import { tick } from "svelte";
  import Count from "../../../lib/components/Count.svelte";
  import Snapshot from "../../../lib/components/Snapshot.svelte";
  import { cn } from "../../../lib/studio/cn";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import { PHONE_BUTTON } from "./look";
  import type { HeaderNotices } from "./notices.svelte";
  import type { HeaderPlace } from "./place.svelte";
  import { pressed } from "./pressed";
  import type { HeaderSheet } from "./sheet.svelte";
  import type { RoomHeaderProps, Translate } from "./types";

  /** A phone's ←: it closes what is open over the chat, or leaves the thread or the room. */
  const {
    bar,
    place,
    sheet,
    notices,
    t,
  }: {
    bar: RoomHeaderProps;
    place: HeaderPlace;
    sheet: HeaderSheet;
    notices: HeaderNotices;
    t: Translate;
  } = $props();
  const counted = $derived(notices.count > 0 && !sheet.searching);
  function label(from: string) {
    const does = sheet.searching
      ? t("Fechar busca")
      : sheet.closes
        ? t("Voltar para o chat")
        : from === "main"
          ? t("Suas salas")
          : t("Voltar para os threads da sala");
    return counted ? `${does} · ${notices.label}` : does;
  }
  const leave = (from: string) => (event: Event) => {
    if (!pressed(event, bar.current)) return;
    // The threads list is the room's page on a phone: ← leaves the room, as Back does (Gui, a7a426c0).
    if (!sheet.closes) return bar.back(from);
    const { searching } = sheet;
    bar.layout.closeSheet();
    // This button is now the room's ←: the focus goes back to what opened the search.
    if (searching)
      void tick().then(() =>
        sheet.searchButton?.focus({ preventScroll: true }),
      );
  };
</script>

{#key place.thread}<Snapshot value={place.thread}
    >{#snippet children(from)}<IconButton
        label={label(from)}
        tooltipSide="bottom"
        data-phone-back
        size="icon"
        class={cn(PHONE_BUTTON, bar.bare && "hidden")}
        onclick={leave(from)}
        ><Icon
          icon="arrow-left"
          size={place.mobile ? 20 : 18}
        />{#if counted}<Count
            value={notices.count}
            label={notices.label}
            class="pointer-events-none absolute -top-0.5 -right-1 ring-2 ring-background"
          />{/if}</IconButton
      >{/snippet}</Snapshot
  >{/key}
