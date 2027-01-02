<script lang="ts">
  import type { SidebarProps } from "../../../app/sidebar";
  import RoomIconHint from "../../rooms/RoomIconHint.svelte";
  import type { Scene } from "./scene.svelte";

  /** Asks for an icon for a room that you made and that has none, as your list knows the room. */
  const {
    scene,
    title,
    navigation,
  }: {
    scene: Scene;
    title: string;
    navigation: NonNullable<SidebarProps["appNavigation"]>;
  } = $props();
  const { id } = $derived(scene.room);
  const me = $derived(scene.kind.me);
  const room = $derived(me?.books.find((book) => book.id === id));
  const ask = () => navigation.controller.askIcon(id);
</script>

<RoomIconHint
  {room}
  {title}
  tint={room?.tint}
  me={me?.email}
  lang={scene.kind.lang}
  onopen={ask}
/>
