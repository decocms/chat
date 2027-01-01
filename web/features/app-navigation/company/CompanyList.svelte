<script lang="ts">
  import { homeText, type HomeLanguage } from "../../home/copy";
  import CompanyListRow from "./CompanyListRow.svelte";
  import type { CompanyListState } from "./list.svelte";
  /** The rooms open to your company, the new ones first. */
  let {
    list,
    lang,
    canJoin,
  }: {
    list: CompanyListState;
    lang: HomeLanguage;
    canJoin: boolean;
  } = $props();
</script>

{#if list.rooms.length === 0}<p
    data-company-rooms-empty
    class="m-0 px-2 py-6 text-center text-sm text-muted-foreground"
  >
    {homeText(lang, "companyRoomsEmpty")}
  </p>{:else}<ul
    class="m-0 flex min-h-0 list-none flex-col gap-0.5 overflow-y-auto overscroll-contain p-0"
  >
    {#each list.rooms as room (room.id)}<CompanyListRow
        {room}
        isNew={list.isNew(room)}
        joining={list.busy === room.id}
        disabled={!!list.busy || !canJoin}
        failed={list.failed === room.id}
        {lang}
        onjoin={list.join}
      />{/each}
  </ul>{/if}
