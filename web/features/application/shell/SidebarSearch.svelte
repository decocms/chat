<script lang="ts">
  import { untrack, type ComponentProps } from "svelte";
  import InboxSearchResults from "../../room-sidebar/InboxSearchResults.svelte";
  import { searchName } from "./searchPeople";
  import type { Shell } from "./shell.svelte";
  type Results = ComponentProps<typeof InboxSearchResults>;
  const props: {
    shell: Shell;
    room: Results["room"];
    value: Results["value"];
  } = $props();
  const shell = untrack(() => props.shell);
  const words = {
    t: shell.services.t,
    name: searchName(shell),
    ago: shell.ago,
  };
  // Each keeps the room it was made for: a result of the room before opens nothing in the next one.
  const searchIn =
    (roomId: string): Results["search"] =>
    (filter, signal) =>
      shell.services.personal.api.roomSearch(roomId, filter, signal);
  const jumpIn =
    (roomId: string): Results["onjump"] =>
    (messageId, thread) => {
      if (shell.smartRoom.room?.id === roomId)
        shell.go({ roomId, thread, messageId });
    };
  const roomId = $derived(props.room.id);
  const search = $derived(searchIn(roomId)),
    onjump = $derived(jumpIn(roomId));
</script>

<InboxSearchResults
  value={props.value}
  room={props.room}
  vb={words}
  {search}
  {onjump}
/>
