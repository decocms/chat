<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Arrangement } from "./arrange";
  import { sideCardClass } from "./look";

  /** The card beside the chat, with every item of the panel. */
  const {
    now,
    moved,
    children,
  }: {
    now: Arrangement;
    /** The column has opened or shut once. */
    moved: boolean;
    children: Snippet | undefined;
  } = $props();
</script>

<!-- No pane open: the card with every item of the panel, inside the chat's surface. A narrow room keeps only the top
     bar's panel button. Once the column has shut it fades in (its content faded out). -->
<div
  data-room-side-card={now.carded ? "" : undefined}
  inert={!now.carded}
  class={sideCardClass(now, moved)}
>
  {#if now.carded}{@render children?.()}{/if}
</div>
