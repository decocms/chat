<script lang="ts">
  /** How long the recording is, with the red dot. */
  let { time }: { time: string } = $props();
</script>

<span
  role="timer"
  data-voice-clock
  class="flex shrink-0 items-center gap-1.5 text-sm text-muted-foreground tabular-nums max-md:text-[15px]"
  ><span
    class="size-2 animate-pulse rounded-full bg-destructive motion-reduce:animate-none"
  ></span>{time}</span
>
