<script lang="ts">
  import { roomIconUrl } from "../../../../shared/avatar";
  import Avatar from "../../../lib/components/Avatar.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { RoomPick } from "../model";
  /** A room, or a thread after the name of its room. */
  let { place }: { place: RoomPick } = $props();
</script>

<span
  aria-hidden="true"
  class="flex size-4 shrink-0 items-center justify-center"
  >{#if place.kind === "room"}<Avatar
      subject={{
        kind: "room",
        title: place.title,
        picture: roomIconUrl(place.id, place.icon),
      }}
      size="2xs"
    />{:else}<Icon
      icon="message-circle-01"
      size={16}
      class="text-muted-foreground"
    />{/if}</span
>{#if place.kind === "thread"}<span
    class="min-w-12 shrink-[999] truncate font-medium text-muted-foreground"
    >{place.room}</span
  ><Icon
    icon="chevron-right"
    size={14}
    class="-mx-0.5 shrink-0 text-muted-foreground"
  />{/if}<span class="min-w-0 truncate font-medium">{place.title}</span>
