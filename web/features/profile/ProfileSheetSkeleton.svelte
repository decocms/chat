<script lang="ts">
  import { SHEET_HEIGHT, SHEET_SIDES } from "./sheet";

  /** A person's card in the phone's drawer while their profile loads: the same height and places as ProfileCard. */
</script>

<div
  data-card-skeleton
  class={[
    "flex w-full shrink-0 animate-pulse flex-col gap-4 pb-2 motion-reduce:animate-none",
    SHEET_HEIGHT,
    SHEET_SIDES,
  ]}
>
  <div class="flex flex-col items-center gap-2 pt-2">
    <span class="size-20 rounded-full bg-holo-line"></span>
    <span class="mt-2 h-3 w-24 rounded bg-holo-line"></span>
    <span class="h-5 w-40 rounded bg-holo-line"></span>
    <span class="h-3 w-20 rounded bg-holo-line"></span>
  </div>
  <div class="mt-auto grid grid-cols-2 gap-1.5">
    {#each { length: 4 } as _, index (index)}<span
        class="h-14 rounded-lg bg-holo-line"
      ></span>{/each}
  </div>
  <span class="mx-auto mt-3 h-4 w-20 rounded bg-holo-line"></span>
</div>
