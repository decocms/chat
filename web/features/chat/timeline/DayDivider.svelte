<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import { dayLabel } from "../model";
  let {
    ts,
    now,
    vb,
  }: { ts: number; now: number; vb: Pick<ChatBridge, "t" | "locale"> } =
    $props();
  // The chat's clock can be a little late: right after midnight, a message that just came is newer than it.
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
