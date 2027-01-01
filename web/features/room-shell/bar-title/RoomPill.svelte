<script lang="ts">
  import RoomAvatar from "../../rooms/RoomAvatar.svelte";
  import PlacePill from "../PlacePill.svelte";
  import type { RoomTint } from "../../home/api";
  /** The room's icon and name, in its color. */
  let {
    title,
    icon: url,
    tint,
    lang,
    unread,
  }: {
    title: string;
    icon: string | null;
    tint: RoomTint;
    lang: "pt" | "en";
    /** The room's main thread has something new, while another thread is open. */
    unread: boolean;
  } = $props();
  const guess = () => ({ icon: url });
</script>

<PlacePill
  {title}
  {tint}
  guess={guess()}
  data-main-unread={unread ? "" : undefined}
  >{#snippet icon()}<RoomAvatar
      {title}
      icon={url}
      {lang}
      size="xs"
      surface="background"
    />{/snippet}</PlacePill
>
