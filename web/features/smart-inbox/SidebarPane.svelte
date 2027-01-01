<script lang="ts">
  import type { Snippet } from "svelte";
  /** The chosen list of the smart Inbox's sidebar, as it comes in. */
  let {
    dms,
    enter,
    pinned,
    list,
  }: {
    dms: boolean;
    enter: "left" | "right" | null;
    pinned: Snippet | undefined;
    list: Snippet;
  } = $props();
</script>

<div
  data-home-pane={dms ? "dms" : "all"}
  data-active
  data-enter={enter ?? undefined}
  class={[
    "flex min-h-0 flex-1 flex-col pt-3",
    // The list comes in from the side of the pill you went to, fading in (Gimenes #12852). No motion with
    // prefers-reduced-motion, nor on the first draw.
    enter &&
      "animate-in duration-200 ease-out [--tw-enter-opacity:0] motion-reduce:animate-none",
    enter === "right" && "[--tw-enter-translate-x:0.75rem]",
    enter === "left" && "[--tw-enter-translate-x:-0.75rem]",
  ]}
>
  {@render pinned?.()}{@render list()}
</div>
