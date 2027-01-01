<script lang="ts">
  import type { ComponentProps } from "svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import type { BriefRow } from "../brief";
  /** One of a row's actions on a computer. */
  let {
    row,
    label,
    icon,
    good = false,
    run,
    ...data
  }: {
    row: BriefRow;
    label: string;
    icon: ComponentProps<typeof Icon>["icon"];
    /** Concluir is green; the others are quiet. */
    good?: boolean;
    run: (row: BriefRow) => void;
    [data: `data-${string}`]: string;
  } = $props();
  const act = () => run(row);
</script>

<IconButton
  {label}
  tooltipSide="top"
  {...data}
  class={good ? "text-success hover:text-success" : "text-muted-foreground"}
  onclick={act}><Icon {icon} size={16} /></IconButton
>
