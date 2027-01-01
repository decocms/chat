<script lang="ts">
  import RoomAvatar from "../../rooms/RoomAvatar.svelte";
  import type { RowLook } from "./look";
  /** The tile of a row's room. */
  let {
    book,
    room,
    look,
    size = "2xs",
  }: {
    book: string;
    room: string;
    look: RowLook;
    size?: "2xs" | "xs";
  } = $props();
</script>

<RoomAvatar
  title={room}
  icon={look.icon(book)}
  lang={look.lang}
  {size}
  surface="background"
/>
