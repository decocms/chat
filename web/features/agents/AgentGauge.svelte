<script lang="ts">
  import { cn } from "../../lib/studio/utils";
  import { gaugeTone, type GaugeTone } from "./model";
  /** How much of its plan's week an agent used, in its row of "Seus agents": a ring with the percentage in it, grey
   *  while it is low, amber, then red near the end (Gimenes, thread 0d4fa0f9 msgs 11528, 11545; grey and not green:
   *  Viktor, thread b801d056 msg 11618). Its number is grey too (`quiet`) when the agent is off or its computer is
   *  offline. The same numbers as its card (usageMeters). */
  let {
    pct,
    quiet = false,
    label,
    class: className = "",
  }: { pct: number; quiet?: boolean; label: string; class?: string } = $props();
  const TONE: Record<GaugeTone, string> = {
    low: "text-muted-foreground",
    high: "text-warning",
    full: "text-destructive",
  };
  const shown = $derived(Math.round(pct));
</script>

<span
  role="img"
  aria-label={label}
  data-agent-gauge={quiet ? "quiet" : gaugeTone(pct)}
  class={cn("relative flex size-9 items-center justify-center", className)}
  ><svg
    aria-hidden="true"
    viewBox="0 0 36 36"
    class={cn(
      "absolute inset-0 size-full -rotate-90 fill-none stroke-[2.5]",
      quiet ? "text-muted-foreground" : TONE[gaugeTone(pct)],
    )}
    ><circle cx="18" cy="18" r="16" class="stroke-foreground/12" /><circle
      cx="18"
      cy="18"
      r="16"
      stroke="currentColor"
      stroke-linecap="round"
      pathLength="100"
      stroke-dasharray={`${shown} 100`}
      class={shown ? "" : "hidden"}
    /></svg
  ><span
    aria-hidden="true"
    class={cn(
      "text-[0.6875rem] leading-none font-semibold tabular-nums",
      quiet && "text-muted-foreground",
    )}>{shown}<span class="text-[0.5rem]">%</span></span
  ></span
>
