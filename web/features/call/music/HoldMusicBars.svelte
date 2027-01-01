<script lang="ts">
  /** The level bars of the song that plays. */
  const BARS = [
    "[animation-delay:-0.1s]",
    "[animation-delay:-0.5s]",
    "[animation-delay:-0.3s]",
    "[animation-delay:-0.7s]",
  ];
</script>

<span
  aria-hidden="true"
  data-hold-music-bars
  class="flex h-4 shrink-0 items-end gap-[3px] px-1"
>
  {#each BARS as delay (delay)}<span
      class={[
        "h-full w-[3px] origin-bottom rounded-full bg-call-foreground",
        "animate-[vb-eq_0.9s_ease-in-out_infinite] motion-reduce:animate-none motion-reduce:scale-y-50",
        delay,
      ]}
    ></span>{/each}
</span>
