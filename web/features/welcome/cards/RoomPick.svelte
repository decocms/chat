<script lang="ts">
  import { roomIconUrl } from "../../../../shared/avatar";
  import Avatar from "../../../lib/components/Avatar.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  let {
    room,
    disabled,
    onland,
  }: {
    room: { id: string; title?: string | null; icon?: string | null };
    disabled: boolean;
    onland: (room: { id: string; title: string }) => void;
  } = $props();
  const pick = () => onland({ id: room.id, title: room.title ?? "" });
</script>

<Button variant="outline" size="sm" {disabled} onclick={pick}
  ><Avatar
    subject={{
      kind: "room",
      title: room.title ?? "",
      picture: roomIconUrl(room.id, room.icon),
    }}
    size="2xs"
  />{room.title}</Button
>
