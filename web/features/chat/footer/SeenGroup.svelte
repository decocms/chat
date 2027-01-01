<script lang="ts">
  import type { Snippet } from "svelte";
  /** People or agents. Its label shows only when both groups are there: the same 8px to its first row in both (the gap); it stays at the top of the list while its group scrolls under it. */
  let {
    kind,
    title,
    children,
  }: { kind: "people" | "agents"; title: string | null; children: Snippet } =
    $props();
</script>

<div data-readers-group={kind} class="flex flex-col gap-2">
  {#if title}<p
      data-readers-label
      class="sticky top-0 z-10 -mx-3 m-0 bg-popover px-3 text-xs leading-4 text-muted-foreground"
    >
      {title}
    </p>{/if}{@render children()}
</div>
