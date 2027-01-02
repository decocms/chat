<script lang="ts">
  import Avatar from "../../../lib/components/Avatar.svelte";
  import type { Translate } from "../../../lib/translate";
  import type { HomeLanguage } from "../../home/copy";
  import VibeCube from "../../home/VibeCube.svelte";
  import RoomAvatar from "../../rooms/RoomAvatar.svelte";
  import { MAP_LABEL } from "./look";
  import MapFace from "./MapFace.svelte";
  import type { mapRooms } from "./rooms";
  /** "Ir para": the Inbox and the other rooms, in one row that scrolls to the side. */
  let {
    t,
    lang,
    inbox,
    rooms,
    oninbox,
    onroom,
  }: {
    t: Translate;
    lang: HomeLanguage;
    /** What waits in the Inbox. */
    inbox: number;
    rooms: ReturnType<typeof mapRooms>;
    oninbox(): void;
    onroom(id: string): void;
  } = $props();
</script>

<div class="flex flex-col gap-1.5">
  <p class={MAP_LABEL}>{t("Ir para")}</p>
  <div
    data-phone-map-rooms
    class="-mx-3 flex gap-1 overflow-x-auto overscroll-x-contain px-3 pt-1.5 pb-1 [scrollbar-width:none]"
  >
    <MapFace {t} id="inbox" name={t("Inbox")} count={inbox} onpick={oninbox}
      ><VibeCube size="sm" /></MapFace
    >
    {#each rooms as room (room.id)}<MapFace
        {t}
        id={room.id}
        name={room.name}
        count={room.red}
        onpick={onroom}
        >{#if room.people}<Avatar
            subject={{ kind: "group", people: room.people, label: room.name }}
            size="base"
            surface="background"
          />{:else}<RoomAvatar
            size="base"
            title={room.name}
            icon={room.icon}
            person={room.person}
            {lang}
            surface="background"
          />{/if}</MapFace
      >{/each}
  </div>
</div>
