<script lang="ts">
  import type { Snippet } from "svelte";
  /** The place under the slot's row, where a request opens. It scrolls when the request is high. */
  const props: { children: Snippet } = $props();
</script>

<div
  data-slot-card
  class="grid min-h-0 grid-rows-[1fr] transition-[grid-template-rows] duration-180 ease-(--vb-ease-out-cubic) motion-reduce:transition-none starting:grid-rows-[0fr]"
>
  <div class="min-h-0 overflow-hidden">
    <div class="max-h-[60dvh] overflow-y-auto px-3 pb-3 md:px-2 md:pb-2">
      {@render props.children()}
    </div>
  </div>
</div>
