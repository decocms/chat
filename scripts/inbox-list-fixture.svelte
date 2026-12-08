<script lang="ts">
  // InboxList with its open thread as state (scripts/sidebar-inbox-dom.test.ts): `expose` hands the test a setter.
  import type { ComponentProps } from "svelte";
  import InboxList from "../web/features/room-sidebar/InboxList.svelte";
  let {
    room,
    vb,
    expose,
  }: {
    room: ComponentProps<typeof InboxList>["room"];
    vb: ComponentProps<typeof InboxList>["vb"];
    expose: (open: (thread: string) => void) => void;
  } = $props();
  let thread = $state("main");
  expose((next) => (thread = next));
</script>

<InboxList {room} {thread} {vb} onopen={() => {}} />
