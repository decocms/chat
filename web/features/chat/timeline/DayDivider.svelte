<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import { dayLabel } from "../model";
  let {
    ts,
    now,
    vb,
  }: { ts: number; now: number; vb: Pick<ChatBridge, "t" | "locale"> } =
    $props();
  // The server's clock can be ahead of this device's: a message is never of tomorrow.
  const label = () =>
    dayLabel(ts, Math.max(now, ts), vb.locale, (text) => vb.t(text));
</script>

<div
  data-day-divider
  role="separator"
  class="my-3 flex items-center gap-3 px-3 text-xs font-medium text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border"
>
  {label()}
</div>
