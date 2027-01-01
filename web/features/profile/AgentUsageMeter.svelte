<script lang="ts">
  import { cn } from "../../lib/studio/cn";
  import type { UsageMeter } from "../agents/model";
  import AgentUsageBar from "./AgentUsageBar.svelte";
  import type { ProfileLang } from "./copy";
  import { usageLook, type UsageTone } from "./usageLook";
  import { meterLine, paceText } from "./usageWords";

  /** A meter in full: its name and reset, its percent, its bar and the projection sentence. */
  let {
    meter,
    lang,
    tone,
  }: { meter: UsageMeter; lang: ProfileLang; tone: UsageTone } = $props();
  const look = $derived(usageLook(tone));
</script>

<div data-agent-usage-meter={meter.key} class="flex flex-col">
  <span
    class={cn(
      "flex justify-between gap-2 truncate text-[0.6875rem]",
      look.line,
    )}
    ><span class="truncate">{meterLine(lang, meter)}</span><span
      class={cn("tabular-nums", look.strong)}>{meter.pct}%</span
    ></span
  >
  <AgentUsageBar {meter} {lang} {tone} class="mt-1" />
  {#if meter.pace}<span
      data-agent-usage-projection={meter.pace.state}
      class={cn(
        "mt-1 text-[0.6875rem]",
        meter.pace.state === "out" ? look.out : look.strong,
      )}>{paceText(lang, meter.key, meter.pace)}</span
    >{/if}
</div>
