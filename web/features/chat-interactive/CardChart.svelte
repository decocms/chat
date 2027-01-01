<script lang="ts" module>
  import { buttonVariants } from "../../lib/studio/button";

  const TRIGGER = buttonVariants({ variant: "outline", size: "sm" });
</script>

<script lang="ts">
  import type { CardEl } from "../../../shared/card";
  import type { ChatBridge } from "../../app/chatTypes";
  import ChartFigure from "./chart/ChartFigure.svelte";
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import DialogHeader from "../../lib/studio/DialogHeader.svelte";
  import DialogTitle from "../../lib/studio/DialogTitle.svelte";
  import DialogTrigger from "../../lib/studio/DialogTrigger.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  let {
    chart,
    vb,
    inline = true,
    open = false,
    onOpenChange,
  }: {
    chart: Extract<CardEl, { type: "Chart" }>["props"];
    vb: Pick<ChatBridge, "t">;
    inline?: boolean;
    open?: boolean;
    onOpenChange: (open: boolean) => void;
  } = $props();
</script>

<div data-card-chart class="space-y-2">
  {#if inline}<ChartFigure {chart} {vb} />{:else}<Dialog {open} {onOpenChange}>
      <DialogTrigger class={TRIGGER}
        ><Icon icon="bar-chart-square-02" size={16} />{chart.title ||
          vb.t("Gráfico")} ·
        {vb.t("Abrir em tela cheia")}</DialogTrigger
      >
      <DialogContent
        class="inset-2 top-2 left-2 flex w-auto max-w-none translate-x-0 translate-y-0 flex-col overflow-auto font-sans text-sm text-foreground md:max-w-none"
        closeLabel={vb.t("Fechar")}
        preventScroll={false}
        preventBodyPointerEvents={false}
        preventOverflowTextSelection={false}
      >
        <DialogHeader>
          <DialogTitle class="pr-8 font-sans"
            >{chart.title || vb.t("Gráfico")}</DialogTitle
          >
        </DialogHeader>
        <ChartFigure {chart} {vb} />
      </DialogContent>
    </Dialog>{/if}
</div>
