<script lang="ts">
  import type { CardEl } from "../../../../shared/card";
  import type { ChatBridge } from "../../../app/chatTypes";
  import ChartLines from "./ChartLines.svelte";
  import { chartViewOf } from "../chartProjection";
  import ChartRows from "./ChartRows.svelte";

  /** A Chart of a card: its title, its series' names, then lines over an axis or a row of bars for each label. */
  let {
    chart,
    vb,
  }: {
    chart: Extract<CardEl, { type: "Chart" }>["props"];
    vb: Pick<ChatBridge, "t">;
  } = $props();
  const view = $derived(chartViewOf(chart));
</script>

<figure class="m-0 space-y-2">
  {#if chart.title}<figcaption class="whitespace-pre-wrap text-sm font-medium">
      {chart.title}
    </figcaption>{/if}
  {#if view.series.length > 1}<div
      data-card-chart-legend
      class="flex flex-wrap gap-x-3 gap-y-1 text-xs"
    >
      {#each view.series as series, index (index)}<span
          class="inline-flex items-center gap-1"
          ><svg
            viewBox="0 0 10 10"
            aria-hidden="true"
            class={["size-2.5", series.color]}
            ><rect width="10" height="10" fill="currentColor" /></svg
          >{series.name}</span
        >{/each}
    </div>{/if}
  {#if chart.kind === "line"}<ChartLines
      {view}
      label={chart.title || vb.t("Gráfico")}
    />{:else}<ChartRows {view} />{/if}
</figure>
