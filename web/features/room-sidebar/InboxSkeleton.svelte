<script lang="ts">
  // The inbox while it loads (InboxList, and the room's skeleton RoomSkeleton): the real row's shape (InboxRow).
  // Same box, avatar, title with the time, the preview line and the faint progress bar, staggered widths, no dividers.
  import Skeleton from "../../lib/studio/Skeleton.svelte";
  import { cn } from "../../lib/studio/utils";
  let {
    rows = 7,
    chips,
  }: {
    rows?: number;
    /** Draw the chips too (the room's skeleton: the real chips are not there yet), with these labels. */
    chips?: readonly string[];
  } = $props();
  const TITLE = [
    "w-3/4",
    "w-1/2",
    "w-2/3",
    "w-3/5",
    "w-4/5",
    "w-2/5",
    "w-1/2",
    "w-3/4",
  ];
  const PREVIEW = [
    "w-11/12",
    "w-3/4",
    "w-4/5",
    "w-2/3",
    "w-5/6",
    "w-3/5",
    "w-3/4",
    "w-4/5",
  ];
</script>

{#if chips}<div class="flex gap-1.5 px-3 pb-2" aria-hidden="true">
    {#each chips as label, index (label)}<span
        class={cn(
          "flex h-[26px] items-center rounded-full border border-sidebar-border px-2 text-[11px] leading-none",
          index === 0
            ? "bg-foreground text-background"
            : "bg-muted text-foreground",
        )}
        >{label}<!-- Inline in the chip (a button holds no div): Skeleton's look on a span. --><span
          data-slot="skeleton"
          class="ml-1 inline-block h-2.5 w-3 animate-pulse rounded-md bg-secondary-hover align-middle motion-reduce:[animation-duration:0.01ms] motion-reduce:[animation-iteration-count:1]"
        ></span></span
      >{/each}
  </div>{/if}
{#each Array.from({ length: rows }, (_, index) => index) as index (index)}<div
    data-inbox-skeleton
    aria-hidden="true"
    class="flex min-w-0 gap-2.5 px-3 py-2.5 max-md:py-3"
  >
    <Skeleton class="size-8 shrink-0 rounded-full max-md:size-10" />
    <div class="flex min-w-0 flex-1 flex-col gap-0.5">
      <div class="flex h-5 items-center gap-1.5">
        <Skeleton class={cn("h-3", TITLE[index % TITLE.length])} />
        <Skeleton class="ml-auto h-2.5 w-7 shrink-0" />
      </div>
      <div class="flex h-4 items-center">
        <Skeleton class={cn("h-2.5", PREVIEW[index % PREVIEW.length])} />
      </div>
      <Skeleton class="mt-1 h-[2px] w-full rounded-full opacity-40" />
    </div>
  </div>{/each}
