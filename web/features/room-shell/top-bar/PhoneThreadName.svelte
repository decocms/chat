<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";

  /** A thread on a phone. */
  const {
    room,
    title,
    progress,
  }: { room: string; title: string; progress: string } = $props();
</script>

<!-- A thread (A, msg 2985): the room and the thread's progress on top, the thread's title in bold under it, full width. -->
<span data-phone-crumb class="flex min-w-0 flex-1 flex-col items-start"
  ><span
    data-phone-room
    class="flex max-w-full min-w-0 items-center gap-0.5 text-xs leading-4 font-medium text-muted-foreground"
    ><span class="min-w-0 shrink truncate">{room}</span>{#if progress}<Icon
        icon="chevron-right"
        size={12}
        class="shrink-0 text-subtle-foreground"
      /><span class="min-w-0 shrink-[2] truncate font-normal">{progress}</span
      >{/if}</span
  ><span
    class="flex max-w-full min-w-0 items-center gap-1 text-base leading-5 font-semibold"
    ><span data-phone-thread class="min-w-0 truncate">{title}</span></span
  ></span
>
