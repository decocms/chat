<script lang="ts">
  import type { MeResult } from "../../../../shared/schemas";
  import { roomRow } from "../../../../shared/state/select";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { homeText } from "../copy";
  import RoomTile from "../RoomTile.svelte";
  import type { HomeBridge } from "../types";
  import { roomGrid } from "./words";
  /** Your rooms as a home screen of icons, on a phone. */
  let { home, me }: { home: HomeBridge; me: MeResult } = $props();
  const grid = $derived(roomGrid(me));
  const row = (roomId: string) => roomRow(home.personal.facts.current, roomId);
  const openSearch = () => home.onsearch();
</script>

{#if grid.rooms.length}<nav
    aria-label={homeText(home.lang, "allRooms")}
    data-home-rooms
    class="mt-6 grid w-full max-w-[400px] grid-cols-4 gap-x-2 gap-y-4 md:hidden"
  >
    {#each grid.rooms as room (room.id)}<RoomTile
        {room}
        lang={home.lang}
        size="xl"
        now={home.personal.state.current.now}
        news={row(room.id)?.news ?? null}
        waiting={row(room.id)?.red ?? 0}
        onnavigate={home.onnavigate}
        onmenu={home.onroommenu}
      />{/each}
    {#if grid.more}<button
        type="button"
        data-home-rooms-more
        class="flex min-w-0 cursor-pointer flex-col items-center gap-1.5 rounded-control border-0 bg-transparent p-1 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onclick={openSearch}
        ><span
          class="flex size-16 items-center justify-center rounded-[1.125rem] bg-muted text-muted-foreground"
          ><Icon icon="dots-grid" size={24} /></span
        ><span class="w-full truncate text-center text-xs leading-4"
          >{homeText(home.lang, "allRooms")}</span
        ></button
      >{/if}
  </nav>{/if}
