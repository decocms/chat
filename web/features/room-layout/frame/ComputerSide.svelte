<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Arrangement } from "./arrange";
  import { surfaceClass } from "./look";
  import type { ThreadsPeek } from "./peek.svelte";
  import ThreadsBox from "./ThreadsBox.svelte";

  /** What a computer has beside the chat and behind it. */
  const {
    now,
    peek,
    label,
    noSidebar,
    sidebar,
  }: {
    now: Arrangement;
    peek: ThreadsPeek;
    label: string;
    noSidebar: boolean | undefined;
    sidebar: Snippet;
  } = $props();
</script>

{#if noSidebar}<!-- Beside the app shell's list (the Inbox, a DM): the shell lays this room over the list's column too
       (AppShell `data-list-beside`), so the top bar runs over the list's box; this keeps the box's place (the shell's
       273 px column and an 8 px gap) free under the bar, while the box is open (`data-list-open`). -->
  <div
    aria-hidden="true"
    data-list-space
    class="col-start-1 row-start-2 row-end-6 hidden w-[281px] in-data-list-open:block"
  ></div>
{:else}<ThreadsBox {now} {peek} {label} children={sidebar} />{/if}
{#if now.closedBar && !now.peeking}<!-- B: the chat's left edge, 8 px, peeks too (the same wait, so the pointer on its
       way to the rail does not open it). -->
  <div
    aria-hidden="true"
    data-threads-edge
    class="z-20 col-start-2 row-start-2 row-end-6 mb-2 w-2 justify-self-start"
    onpointerenter={peek.overEdge}
    onpointerleave={peek.outEdge}
  ></div>{/if}
<div
  aria-hidden="true"
  data-room-surface="chat"
  class={surfaceClass(now, noSidebar)}
></div>
