<script lang="ts">
  // InboxList with its open thread and its room as state (scripts/sidebar-inbox-dom.test.ts): `expose` hands the test
  // a setter for the thread, `exposeRoom` one for the room.
  import { untrack, type ComponentProps } from "svelte";
  import InboxList from "../web/features/room-sidebar/InboxList.svelte";
  type Room = ComponentProps<typeof InboxList>["room"];
  let {
    room,
    vb,
    expose,
    exposeRoom,
  }: {
    room: Room;
    vb: ComponentProps<typeof InboxList>["vb"];
    expose: (open: (thread: string) => void) => void;
    exposeRoom?: (set: (room: Room) => void) => void;
  } = $props();
  let thread = $state("main");
  let current = $state(untrack(() => room));
  expose((next) => (thread = next));
  exposeRoom?.((next) => (current = next));
</script>

<InboxList room={current} {thread} {vb} onopen={() => {}} />
