<script lang="ts">
  import type { MeData } from "../../../../shared/schemas";
  import type { ApplicationLanguage } from "../../application/copy";
  import type { Company } from "../conversation/company.svelte";
  import { welcomeText } from "../copy";
  import { roomCards } from "../model";
  import RoomPick from "./RoomPick.svelte";
  /** Or one of your rooms, one tap: the welcome ends there the same way. Yours, and the company's you joined here. */
  let {
    lang,
    books,
    company,
    disabled,
    onland,
  }: {
    lang: ApplicationLanguage;
    books: MeData["books"];
    company: Company;
    disabled: boolean;
    onland: (room: { id: string; title: string }) => void;
  } = $props();
  function choices() {
    const rooms = roomCards(books);
    return [
      ...rooms,
      ...(company.open ?? []).filter(
        (r) =>
          company.joined.includes(r.id) && !rooms.some((o) => o.id === r.id),
      ),
    ];
  }
  const picks = $derived(choices());
</script>

{#if picks.length}<div class="flex max-w-xl flex-col gap-2 pt-3">
    <p class="m-0 text-xs text-muted-foreground">
      {welcomeText(lang, "pickOne")}
    </p>
    <div class="flex flex-wrap gap-2" data-welcome-picks>
      {#each picks as room (room.id)}<RoomPick
          {room}
          {disabled}
          {onland}
        />{/each}
    </div>
  </div>{/if}
