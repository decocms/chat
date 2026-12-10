<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  // "Ana está digitando…" over the top row of the composer (its parent is `relative`), out of the layout, so the chat
  // does not move when it shows or goes.
  let { text }: { text: string } = $props();
</script>

<p
  role="status"
  data-typing-indicator
  class="pointer-events-none absolute bottom-full left-3 z-10 m-0 flex max-w-[calc(100%-1.5rem)] items-center gap-1.5 rounded-full bg-background px-2 py-0.5 text-xs text-muted-foreground md:left-2"
>
  <Icon icon="dots-horizontal" size={12} class="shrink-0" /><span
    class="truncate">{text}</span
  >
</p>
