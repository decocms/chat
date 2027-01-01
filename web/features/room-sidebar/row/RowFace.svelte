<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn } from "../../../lib/studio/cn";
  /** The row's picture, and the row's keys on its corner. */
  let {
    avatar,
    done,
    hint,
  }: { avatar: Snippet; done: boolean; hint: string | undefined } = $props();
</script>

<span class="relative z-[1] shrink-0"
  ><!-- A done thread: the avatar of its opener at 45% (room f94aedb83899). Only the avatar, not the key hint. --><span
    data-inbox-avatar
    class={cn("block", done && "opacity-45")}>{@render avatar()}</span
  >{#if hint}<!-- The row's keys, only while the pointer is on the row. On the avatar's corner and out of the flow: the row does not move, and the title line keeps its time and the preview line its badge. --><kbd
      data-inbox-digit
      aria-hidden="true"
      class="pointer-events-none absolute -top-1.5 -left-2 inline-flex h-4 items-center justify-center rounded-sm border border-border bg-background px-1 font-sans text-[10px] leading-none font-medium whitespace-nowrap text-muted-foreground opacity-0 group-hover/row:opacity-100 max-md:hidden"
      >{hint}</kbd
    >{/if}</span
>
