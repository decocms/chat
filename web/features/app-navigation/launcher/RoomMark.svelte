<script lang="ts">
  import Avatar from "../../../lib/components/Avatar.svelte";
  import { roomIcon, type RoomSummary } from "../../home/model";
  /** A room's picture in Nova thread. */
  let {
    room,
    title,
    size,
  }: {
    room: RoomSummary | null;
    title: string;
    size: "2xs" | "xs";
  } = $props();
</script>

<Avatar
  subject={{
    kind: "room",
    title,
    picture: room ? roomIcon(room) : undefined,
  }}
  {size}
/>
