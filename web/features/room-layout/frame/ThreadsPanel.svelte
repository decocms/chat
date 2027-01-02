<script lang="ts">
  import type { Snippet } from "svelte";
  import { PILL_CLEAR } from "../../phone-bar/look";
  import type { Arrangement } from "./arrange";
  import { threadsPanelClass } from "./look";

  /** A phone's threads, in the chat's place. */
  const {
    now,
    label,
    children,
  }: { now: Arrangement; label: string; children: Snippet } = $props();
  const shown = $derived(now.threadsShown);
</script>

<!-- Phones: the room's threads are a panel, as the doc and the other panes (Gimenes, df22340d msg 3364): it takes the
     chat's place under the top bar, the foot bar stays, and the top bar names it ("Threads", the room under it) with ←
     to close. The foot bar's Threads opens it. Closing it goes through the room's history, so Back closes it too. -->
<section
  data-room-sidebar={shown ? "" : undefined}
  data-room-threads-panel={shown ? "" : undefined}
  data-room-threads-kept={shown ? undefined : ""}
  inert={!shown}
  aria-label={label}
  class={threadsPanelClass(now)}
>
  <!-- The rows sit 16 px in from the edges, as the home's Threads list (HomePanel). -->
  <div
    class={[
      "flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-contain px-4",
      now.phoneBar && PILL_CLEAR,
    ]}
  >
    {@render children()}
  </div>
</section>
