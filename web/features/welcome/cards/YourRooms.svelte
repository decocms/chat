<script lang="ts">
  import type { MeData } from "../../../../shared/schemas";
  import YourRoom from "./YourRoom.svelte";
  /** Your rooms, each with its last line: a look inside before you open it. */
  let {
    rooms,
    disabled,
    quiet,
    onland,
  }: {
    rooms: readonly MeData["books"][number][];
    /** You chose one already. */
    disabled: boolean;
    /** What a room with no message says. */
    quiet: string;
    onland: (room: { id: string; title: string }) => void;
  } = $props();
</script>

<ul class="m-0 -ml-2 flex max-w-xl list-none flex-col p-0" data-welcome-rooms>
  {#each rooms as room (room.id)}<YourRoom
      {room}
      {disabled}
      {quiet}
      {onland}
    />{/each}
</ul>
