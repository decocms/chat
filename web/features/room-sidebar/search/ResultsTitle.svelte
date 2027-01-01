<script lang="ts">
  /** A group of results, and how many it has. */
  let { title, count }: { title: string; count: number } = $props();
</script>

<div
  class="flex items-center px-3 pt-2 pb-0.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase"
>
  {title}<span class="ml-auto font-normal normal-case">{count}</span>
</div>
