<script lang="ts">
  import Progress from "../../lib/studio/Progress.svelte";
  import { cn } from "../../lib/studio/cn";
  import type { UsageMeter } from "../agents/model";
  import type { ProfileLang } from "./copy";
  import { usageLook, type UsageTone } from "./usageLook";
  import { barLabel, paceTitle } from "./usageWords";

  /** A meter's bar with the pace tick (how much of the window has passed). */
  let {
    meter,
    lang,
    tone,
    class: className,
  }: {
    meter: UsageMeter;
    lang: ProfileLang;
    tone: UsageTone;
    class: string;
  } = $props();
  const look = $derived(usageLook(tone));
</script>

<div class={cn("relative", className)} title={paceTitle(lang, meter)}>
  <Progress
    value={meter.pct}
    tone="brand"
    aria-label={barLabel(lang, meter)}
    class={look.track}
  />
  {#if meter.pace}<svg
      data-agent-usage-pace
      aria-hidden="true"
      class={cn("absolute inset-x-0 h-1.5 w-full overflow-visible", look.tick)}
      ><rect x={`${meter.pace.pace}%`} width="2" height="6" rx="1"></rect></svg
    >{/if}
</div>
