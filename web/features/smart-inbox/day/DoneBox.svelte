<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { BOX_ROWS } from "../brief";
  import DoneRow from "./DoneRow.svelte";
  import { BOX, LIST, type RowLook } from "./look";
  import MoreRows from "./MoreRows.svelte";
  import type { BriefSummary } from "./summary.svelte";
  /** "Parecem concluídas": two rows and "+N mais", with "Concluir todas". */
  let { summary, look }: { summary: BriefSummary; look: RowLook } = $props();
  const t = $derived(look.words.t);
  const done = $derived(summary.groups.done);
  const rows = () => (summary.more.done ? done : done.slice(0, BOX_ROWS.done));
</script>

<section data-brief-done aria-label={t("Parecem concluídas")} class={BOX}>
  <div
    class="flex min-h-9 items-center gap-2 border-b border-border py-1.5 pr-2 pl-3 text-[13px]"
  >
    <Icon icon="check" size={14} class="text-muted-foreground" /><span
      class="min-w-0 flex-1 truncate"
      >{t("Parecem concluídas")} · {summary.groups.total.done}</span
    ><Button
      variant="outline"
      size="xs"
      data-brief-conclude
      onclick={summary.concludeAll}>{t("Concluir todas")}</Button
    >
  </div>
  <ul class={LIST}>
    {#each rows() as row (row.key)}<DoneRow
        {row}
        {look}
        onconclude={summary.conclude}
        onkeep={summary.keep}
      />{/each}
    <MoreRows box="done" {summary} hidden={done.length - BOX_ROWS.done} {t} />
  </ul>
</section>
