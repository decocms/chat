<script lang="ts">
  import { cn } from "../../../lib/studio/cn";
  import type { InboxRow } from "../inbox";
  import MarkedWords from "./MarkedWords.svelte";
  /** A thread found by its title. */
  let {
    row,
    selected,
    query,
    when,
    onopen,
  }: {
    row: InboxRow;
    /** The open thread. */
    selected: boolean;
    query: string;
    when: string;
    onopen: () => void;
  } = $props();
  const uid = $props.id();
</script>

<button
  type="button"
  data-inbox-hit-thread={row.epic.id}
  aria-labelledby="{uid}-title {uid}-when"
  aria-current={selected ? "page" : undefined}
  class={cn(
    "relative flex w-full min-w-0 cursor-pointer items-center gap-2.5 border-0 bg-transparent px-3 py-2 text-left font-sans text-[13px] text-sidebar-foreground outline-none before:pointer-events-none before:absolute before:inset-x-1 before:inset-y-0.5 before:rounded-lg before:content-[''] hover:before:bg-sidebar-accent/70",
    selected && "before:bg-sidebar-accent",
  )}
  onclick={onopen}
  ><span id="{uid}-title" class="relative min-w-0 flex-1 truncate font-medium"
    ><MarkedWords text={row.epic.title} {query} /></span
  ><span
    id="{uid}-when"
    class="relative shrink-0 text-[11px] text-muted-foreground">{when}</span
  ></button
>
