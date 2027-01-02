<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import type { MessageStatus } from "../model";
  import { pausedText } from "./footer";
  /** Another person's agent that stopped (stopped.ts); more are a number. Yours is in the composer's slot. One line,
   *  cut with "…". A phone has room for the words only in two short lines: both fit in the line's 24 px. */
  let {
    status,
    count,
    vb,
  }: { status: MessageStatus; count: number; vb: ChatBridge } = $props();
  const says = $derived(pausedText(vb, status));
</script>

<span
  data-ack-state="blocked"
  data-agent-notice="paused"
  class="flex min-w-0 items-center gap-2"
  ><span
    class="min-w-0 max-md:line-clamp-2 max-md:text-[11px] max-md:leading-3 md:truncate"
    title={says}>⏸ {says}</span
  >{#if count > 1}<span class="shrink-0">+{count - 1}</span>{/if}</span
>
