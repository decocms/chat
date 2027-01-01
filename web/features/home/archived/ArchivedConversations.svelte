<script lang="ts">
  import Heading from "../../../lib/ui/Heading.svelte";
  import ArchivedCard from "./ArchivedCard.svelte";
  import { homeText, type HomeLanguage } from "../copy";
  import type { ArchivedRoom, RoomTarget } from "../model";
  /** Archived DMs (src/dm.ts) and group conversations, under their own heading. */
  let {
    rooms,
    pending,
    lang,
    ago,
    onnavigate,
    onrestore,
  }: {
    rooms: readonly ArchivedRoom[];
    /** The room whose restore waits for the server. */
    pending: string | null;
    lang: HomeLanguage;
    ago: (time: number) => string;
    onnavigate: (target: RoomTarget) => void;
    onrestore: (roomId: string) => void;
  } = $props();
</script>

<section data-archived-dms class="space-y-3">
  <Heading level={2} class="m-0 text-lg font-semibold"
    >{homeText(lang, "dmConversations")}</Heading
  >
  <div class="grid gap-4 md:grid-cols-2">
    {#each rooms as room (room.id)}<ArchivedCard
        {room}
        {pending}
        {lang}
        {ago}
        {onnavigate}
        {onrestore}
      />{/each}
  </div>
</section>
