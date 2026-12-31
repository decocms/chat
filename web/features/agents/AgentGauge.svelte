<script lang="ts">
  import { cn } from "../../lib/studio/utils";
  import { gaugeTone, type GaugeTone } from "./model";
  /** How much of its plan's week an agent used, in its row of "Seus agents": a small thick ring, lime while it is low,
   *  amber, then red near the end; the number is in the row's title and in its card (Gimenes, thread 0d4fa0f9 msgs
   *  11657, 11660). Grey (`quiet`) when the agent is off or its computer is offline. The same numbers as its card
   *  (usageMeters). */
  let {
    pct,
    quiet = false,
    label,
    class: className = "",
  }: { pct: number; quiet?: boolean; label: string; class?: string } = $props();
  const TONE: Record<GaugeTone, string> = {
    low: "text-brand",
    high: "text-warning",
    full: "text-destructive",
  };
  const shown = $derived(Math.round(pct));
</script>

<svg
  role="img"
  aria-label={label}
  data-agent-gauge={quiet ? "quiet" : gaugeTone(pct)}
  viewBox="0 0 24 24"
  class={cn(
    "size-6 -rotate-90 fill-none stroke-5",
    quiet ? "text-muted-foreground" : TONE[gaugeTone(pct)],
    className,
  )}
  ><circle cx="12" cy="12" r="9.5" class="stroke-foreground/12" /><circle
    cx="12"
    cy="12"
    r="9.5"
    stroke="currentColor"
    stroke-linecap="round"
    pathLength="100"
    stroke-dasharray={`${shown} 100`}
    class={shown ? "" : "hidden"}
  /></svg
>
