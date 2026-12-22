<script lang="ts">
  import type { CardEl } from "../../../shared/card";
  import { chartDelta, chartFormat } from "../../../shared/chartFormat";
  import Icon from "../../lib/studio/Icon.svelte";
  import CardSparkline from "./CardSparkline.svelte";
  // A number with its delta (green when the change is good) and an optional sparkline.
  let { stat }: { stat: Extract<CardEl, { type: "Stat" }>["props"] } = $props();
  const good = $derived(
    stat.delta === undefined || stat.delta === 0
      ? null
      : stat.delta > 0 !== (stat.good === "down"),
  );
</script>

<div
  data-card-stat
  class="flex min-w-0 flex-col gap-0.5 rounded-xl border border-border bg-card px-3 pt-2.5 pb-2"
>
  <span class="truncate text-xs text-muted-foreground">{stat.label}</span>
  <span class="text-[1.375rem] leading-7 font-semibold"
    >{stat.value === null
      ? "—"
      : chartFormat(stat.value, stat.format, stat.currency)}</span
  >
  {#if stat.delta !== undefined}<span
      class={[
        "inline-flex items-center gap-1 text-xs font-semibold",
        good === null
          ? "text-muted-foreground"
          : good
            ? "text-success"
            : "text-destructive-text",
      ]}
      >{#if stat.delta !== 0}<Icon
          icon={stat.delta > 0 ? "arrow-up" : "arrow-down"}
          size={12}
        />{/if}{chartDelta(stat.delta)}</span
    >{/if}
  {#if stat.deltaLabel}<span
      class="truncate text-[11.5px] text-muted-foreground"
      >{stat.deltaLabel}</span
    >{/if}
  {#if stat.trend.length > 1}<div class="pt-1">
      <CardSparkline values={stat.trend} />
    </div>{/if}
</div>
