<script lang="ts">
  import type { BriefRow } from "../brief";
  import { ACTIONS, type RowLook } from "./look";
  import RowButton from "./RowButton.svelte";
  import RowFace from "./RowFace.svelte";
  import RowAction from "./RowAction.svelte";
  /** A row of "Parecem concluídas": its title, why it looks done, and Concluir and "Não fechar". */
  const props: {
    row: Extract<BriefRow, { group: "done" }>;
    look: RowLook;
    onconclude: (row: BriefRow) => void;
    onkeep: (row: BriefRow) => void;
  } = $props();
  const row = $derived(props.row);
  const words = $derived(props.look.words);
</script>

<li
  data-brief-done-row={row.key}
  class="group flex min-w-0 items-center hover:bg-accent/40 has-focus-visible:bg-accent/40"
>
  <RowButton data-brief-row={row.key} {...props.look.press.on(row)}
    ><RowFace {row} look={props.look}
      ><span class="truncate text-xs text-muted-foreground"
        >{words.proof(row)}</span
      ></RowFace
    ></RowButton
  ><span class={ACTIONS}
    ><RowAction
      {row}
      label={words.t("Concluir (E)")}
      icon="check"
      good
      data-brief-done-conclude={row.key}
      run={props.onconclude}
    /><RowAction
      {row}
      label={words.t("Não fechar (M)")}
      icon="x"
      data-brief-done-keep={row.key}
      run={props.onkeep}
    /></span
  >
</li>
