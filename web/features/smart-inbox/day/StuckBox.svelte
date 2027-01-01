<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import { BOX_ROWS } from "../brief";
  import { BOX, HEAD, LIST, type RowLook } from "./look";
  import MoreRows from "./MoreRows.svelte";
  import type { Reminder } from "./reminder.svelte";
  import StuckRow from "./StuckRow.svelte";
  import type { BriefSummary } from "./summary.svelte";
  /** "Paradas": two rows and "+N mais". */
  let {
    summary,
    reminder,
    look,
  }: { summary: BriefSummary; reminder: Reminder; look: RowLook } = $props();
  const t = $derived(look.words.t);
  const stuck = $derived(summary.groups.stuck);
  const rows = () =>
    summary.more.stuck ? stuck : stuck.slice(0, BOX_ROWS.stuck);
</script>

<section data-brief-stuck-box aria-label={t("Paradas")} class={BOX}>
  <h3 class={HEAD}>
    <Icon icon="clock" size={14} />{t("Paradas")} · {summary.groups.total.stuck}
  </h3>
  <ul class={LIST}>
    {#each rows() as row (row.key)}<StuckRow
        {row}
        {look}
        {reminder}
        onopen={summary.open}
      />{/each}
    <MoreRows
      box="stuck"
      {summary}
      hidden={stuck.length - BOX_ROWS.stuck}
      {t}
    />
  </ul>
</section>
