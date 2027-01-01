<script lang="ts">
  import CommandGroup from "../../../lib/studio/CommandGroup.svelte";
  import type { ChatBridge } from "../../../app/chatTypes";
  import type { RoomSummary } from "../../home/model";
  import { RECENT_SLOTS } from "../newThreadLauncher";
  import type { RoomChoice } from "./choice.svelte";
  import RoomOption from "./RoomOption.svelte";
  /** A group of the picker: Recentes (with the keys of the first ones) or Outras salas. */
  let {
    heading,
    rooms,
    mod,
    choice,
    t,
    onpick,
  }: {
    heading: string;
    rooms: readonly RoomSummary[];
    /** ⌘ or Ctrl+, before the digit that picks each room; none = no keys. */
    mod?: string;
    choice: RoomChoice;
    t: ChatBridge["t"];
    onpick: (room: string, key: string) => void;
  } = $props();
  const keys = (index: number) =>
    mod && index < RECENT_SLOTS ? `${mod}${index + 1}` : "";
</script>

<CommandGroup {heading}>
  {#each rooms as room, index (room.id)}<RoomOption
      {room}
      initial={room.id === choice.initial}
      picked={room.id === choice.room}
      keys={keys(index)}
      {t}
      {onpick}
    />{/each}
</CommandGroup>
