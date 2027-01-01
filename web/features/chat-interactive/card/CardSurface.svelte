<script lang="ts">
  import CardChart from "../CardChart.svelte";
  import CardTable from "../CardTable.svelte";
  import type { CardNodeProps } from "./types";

  /** A table or a chart, which opens in full screen; a big one shows only there. */
  let { id, element, body }: CardNodeProps<"Table"> | CardNodeProps<"Chart"> =
    $props();
  const root = $derived(body.card.elements[body.card.root]);
  const title = () =>
    (root.type === "Card" && root.props.title) || body.t("Tabela");
  const expand = (open: boolean) => body.expand(id, open);
</script>

{#if element.type === "Table"}<CardTable
    headers={element.props.headers}
    rows={element.props.rows}
    title={title()}
    vb={body.vb}
    inline={body.isInline(id)}
    open={body.isExpanded(id)}
    onOpenChange={expand}
  />{:else}<CardChart
    chart={element.props}
    vb={body.vb}
    inline={body.isInline(id)}
    open={body.isExpanded(id)}
    onOpenChange={expand}
  />{/if}
