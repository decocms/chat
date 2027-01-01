<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import { cn } from "../../../lib/studio/cn";
  import { localTimes } from "../../chat/time";
  import RowCount from "./RowCount.svelte";
  import type { InboxRowProps } from "./types";
  /** The row's first line: the title, its pin, its count and its time. */
  let {
    title,
    pinned,
    count,
    countTitled,
    time,
    strong,
    muted,
  }: Pick<
    InboxRowProps,
    "title" | "pinned" | "count" | "time" | "strong" | "muted"
  > & { countTitled: boolean } = $props();
</script>

<span data-inbox-title-line class="flex h-5 min-w-0 items-center gap-1.5">
  <span
    class={cn(
      "min-w-0 flex-1 truncate text-[13px] leading-5",
      strong ? "font-semibold" : "font-medium",
      muted && "text-muted-foreground",
      pinned && "flex-none",
    )}>{localTimes(title)}</span
  >{#if pinned}<Icon
      icon="pin-02"
      size={12}
      aria-label={pinned}
      data-inbox-pinned
      class="shrink-0 text-muted-foreground"
    /><span class="flex-1"></span>{/if}
  {#if count}<RowCount {...count} titled={countTitled} />{/if}
  {#if time}<span
      class={cn(
        "shrink-0 text-[11px]",
        strong ? "text-foreground" : "text-muted-foreground",
      )}>{time}</span
    >{/if}
</span>
