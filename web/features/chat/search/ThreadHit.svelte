<script lang="ts">
  import type { SearchThread, SearchWords } from "./hits";
  import MarkedText from "./MarkedText.svelte";
  /** A thread found by its title (a phone). A press opens it. */
  let {
    thread,
    query,
    vb,
    onopen,
  }: {
    thread: SearchThread;
    query: string;
    vb: Pick<SearchWords, "ago">;
    onopen?: (thread: string) => void;
  } = $props();
  const uid = $props.id();
  const open = () => onopen?.(thread.id);
</script>

<li>
  <button
    type="button"
    data-search-thread={thread.id}
    aria-labelledby="{uid}-title {uid}-when"
    class="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg border-0 bg-transparent px-2.5 py-2 text-left font-sans text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
    onclick={open}
    ><span id="{uid}-title" class="min-w-0 flex-1 truncate font-medium"
      ><MarkedText text={thread.title} {query} /></span
    ><span id="{uid}-when" class="shrink-0 text-xs text-muted-foreground"
      >{thread.at ? vb.ago(thread.at) : ""}</span
    ></button
  >
</li>
