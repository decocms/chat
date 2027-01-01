<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn } from "../../../lib/studio/cn";
  /** One row's place in the Inbox's list: on its way out it collapses and fades (leaving.svelte.ts). */
  let {
    key,
    leaving,
    closing,
    children,
  }: {
    key: string;
    leaving: boolean;
    closing: boolean;
    children: Snippet;
  } = $props();
</script>

<div
  data-thread-inbox-wrap={key}
  data-leaving={leaving || undefined}
  class={cn(
    "grid grid-cols-[minmax(0,1fr)] transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
    closing
      ? "pointer-events-none grid-rows-[0fr] opacity-0"
      : "grid-rows-[1fr] opacity-100",
  )}
>
  <div class="min-h-0 overflow-hidden">{@render children()}</div>
</div>
