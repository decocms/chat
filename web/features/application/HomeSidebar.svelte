<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn } from "../../lib/studio/utils";
  /**
   * The home's sidebar on a computer (Gimenes, Inbox v3): one sidebar, two lists side by side on a track. "dms" (the
   * rail's cube, `/`, a DM) shows the DM list; "inbox" (its Inbox row, `/?inbox`, a thread the Inbox opened) slides
   * the track over to the Inbox's list. Same width, one scroll each, the user center pinned under both (AppShell).
   * The list out of view is inert: no focus, no j/k, no screen reader.
   */
  let {
    mode,
    dms,
    threads,
  }: {
    mode: "dms" | "inbox";
    /** The DM list (DmNav). */
    dms: Snippet;
    /** The Inbox's list (InboxNav). */
    threads: Snippet;
  } = $props();
</script>

<!-- Out to the aside's edges (its p-2), so the track clips at the sidebar's border and the headers' hairline runs
     edge to edge; each pane puts the padding back. -->
<div
  data-home-sidebar={mode}
  class="-mx-2 -mt-2 flex min-h-0 flex-1 overflow-hidden"
>
  <div
    class={cn(
      "flex min-h-0 w-[200%] shrink-0 transition-transform duration-300 ease-out motion-reduce:transition-none",
      mode === "inbox" && "-translate-x-1/2",
    )}
  >
    <div
      data-home-pane="dms"
      data-active={mode === "dms" || undefined}
      inert={mode !== "dms"}
      class={cn(
        "flex min-h-0 w-1/2 flex-col px-2 pt-2 transition-opacity duration-300 motion-reduce:transition-none",
        mode !== "dms" && "opacity-0",
      )}
    >
      {@render dms()}
    </div>
    <div
      data-home-pane="inbox"
      data-active={mode === "inbox" || undefined}
      inert={mode !== "inbox"}
      class={cn(
        "flex min-h-0 w-1/2 flex-col px-2 pt-2 transition-opacity duration-300 motion-reduce:transition-none",
        mode !== "inbox" && "opacity-0",
      )}
    >
      {@render threads()}
    </div>
  </div>
</div>
