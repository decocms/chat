<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Arrangement } from "./arrange";
  import { threadsBoxClass } from "./look";
  import type { ThreadsPeek } from "./peek.svelte";

  /** A computer's threads, beside the chat or over it. */
  const {
    now,
    peek,
    label,
    children,
  }: {
    now: Arrangement;
    peek: ThreadsPeek;
    label: string;
    children: Snippet;
  } = $props();
</script>

<!-- Closed (B), the bar stays mounted but not drawn, so its list, search and scroll are as you left them when it peeks:
     then it is over the chat, under the top bar, and leaving it closes it after a grace. -->
<aside
  bind:this={peek.box}
  data-room-sidebar
  data-threads-peek={now.peeking ? "" : undefined}
  aria-label={now.peeking ? label : undefined}
  class={threadsBoxClass(now)}
  onpointerenter={peek.over}
  onpointerleave={peek.out}
  onkeydown={peek.escape}
  onfocusout={peek.focusLeft}
>
  <div
    class="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain [scrollbar-gutter:stable]"
  >
    {@render children()}
  </div>
</aside>
