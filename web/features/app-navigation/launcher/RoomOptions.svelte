<script lang="ts">
  import CommandGroup from "../../../lib/studio/CommandGroup.svelte";
  import type { ChatBridge } from "../../../app/chatTypes";
  import type { RoomSummary } from "../../home/model";
  import { RECENT_SLOTS } from "../newThreadLauncher";
  import RoomOption from "./RoomOption.svelte";
  /** A group of the picker: Recentes (with the keys of the first ones) or Outras salas. */
  let {
    heading,
    rooms,
    mod,
    initial,
    picked,
    t,
    onpick,
  }: {
    heading: string;
    rooms: readonly RoomSummary[];
    /** ⌘ or Ctrl+, before the digit that picks each room; none = no keys. */
    mod?: string;
    /** The room that the launcher opened on, and the one picked now. */
    initial: string | null;
    picked: string | null;
    t: ChatBridge["t"];
    onpick: (room: string, key: string) => void;
  } = $props();
  const keys = (index: number) =>
    mod && index < RECENT_SLOTS ? `${mod}${index + 1}` : "";
</script>

<CommandGroup {heading}>
  {#each rooms as room, index (room.id)}<RoomOption
      {room}
      initial={room.id === initial}
      picked={room.id === picked}
      keys={keys(index)}
      {t}
      {onpick}
    />{/each}
</CommandGroup>
