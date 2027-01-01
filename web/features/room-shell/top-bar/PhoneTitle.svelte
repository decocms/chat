<script lang="ts">
  import { CHANNEL_NAME } from "../../../../shared/dm";
  import {
    roomMenuTrigger,
    type OpenRoomMenu,
  } from "../../app-navigation/roomMenuTrigger";
  import PhoneFace from "./PhoneFace.svelte";
  import PhonePlaceName from "./PhonePlaceName.svelte";
  import PhoneThreadName from "./PhoneThreadName.svelte";
  import type { HeaderPlace } from "./place.svelte";
  import type { HeaderSheet } from "./sheet.svelte";
  import type { RoomHeaderProps, Translate } from "./types";
  import { phoneSubtitle, phoneTitle } from "./words";

  const {
    place,
    sheet,
    header,
    agentsOnline,
    onmenu,
    services,
    lang,
    t,
  }: Pick<RoomHeaderProps, "header"> & {
    place: HeaderPlace;
    sheet: HeaderSheet;
    agentsOnline: number;
    onmenu: OpenRoomMenu | undefined;
    services: RoomHeaderProps["presentation"]["services"];
    lang: "pt" | "en";
    t: Translate;
  } = $props();
  const room = () => place.room.book.title;
  const subtitle = $derived(phoneSubtitle(place, agentsOnline, t));
  /** A room's thread, with nothing open over it. */
  const inThread = $derived(place.inThread && !sheet.title);
  const title = () =>
    sheet.title ?? (place.soloMain ? CHANNEL_NAME : phoneTitle(place, header));
</script>

<!-- Only the place you are in: a tap on the title opens nothing (Gimenes, df22340d msg 3135). The room's threads are
     the Threads button on the right (the room's main) and ← (a thread). In a thread the room's icon opens the room on
     its threads list (msgs 4039, 4096). -->
<div
  data-phone-title
  use:roomMenuTrigger={place.soloMain || sheet.title ? undefined : onmenu}
  class={[
    "min-w-0 flex-1 basis-0 items-center justify-start gap-2 px-1.5 py-1 text-left font-sans text-foreground md:hidden",
    sheet.searching ? "hidden" : "flex",
  ]}
>
  <PhoneFace
    {place}
    icon={header.roomIcon}
    linked={inThread}
    {services}
    {lang}
    {t}
  /><!-- Left, right after ← (Gimenes #3791). -->{#if inThread && place.mobile}<PhoneThreadName
      room={place.solo ? CHANNEL_NAME : room()}
      title={title()}
      progress={subtitle}
    />{:else}<PhonePlaceName
      title={title()}
      under={sheet.title ? room() : subtitle || undefined}
      crumb={inThread ? room() : undefined}
      sealed={place.soloMain && !sheet.title}
      privately={place.room.book.private ? t("Sala privada") : undefined}
    />{/if}
</div>
