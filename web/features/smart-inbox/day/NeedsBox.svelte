<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import { BOX_ROWS } from "../brief";
  import type { Dismissed } from "./dismissed.svelte";
  import DismissedOpener from "./DismissedOpener.svelte";
  import ListOpener from "./ListOpener.svelte";
  import { BOX, HEAD, LIST, type RowLook } from "./look";
  import MoreRows from "./MoreRows.svelte";
  import NeedRow from "./NeedRow.svelte";
  import type { BriefSummary } from "./summary.svelte";
  import type { Sweep } from "./sweep.svelte";
  /** "Precisa de você": three rows and "+N mais", then the ways in to the two lists of dismissed threads. */
  const props: {
    summary: BriefSummary;
    sweep: Sweep;
    dismissed: Dismissed;
    look: RowLook;
  } = $props();
  const summary = $derived(props.summary);
  const t = $derived(props.look.words.t);
  const needs = $derived(summary.groups.needs);
  const rows = () =>
    summary.more.needs ? needs : needs.slice(0, BOX_ROWS.needs);
  const sweepLabel = () => {
    const n = summary.sweep.length;
    return n === 1
      ? t("Dispensar 1 parada…")
      : t("Dispensar {n} paradas…", { n });
  };
</script>

{#if needs.length}<section
    data-brief-needs
    aria-label={t("Precisa de você")}
    class={BOX}
  >
    <h3 class={HEAD}>
      <Icon icon="alert-circle" size={14} />{t("Precisa de você")} · {summary
        .groups.total.needs}
    </h3>
    <ul class={LIST}>
      {#each rows() as need (need.key)}<NeedRow
          row={need}
          look={props.look}
          onconclude={summary.conclude}
          onsnooze={summary.snooze}
          ondismiss={summary.dismiss}
        />{/each}
      <MoreRows
        box="needs"
        {summary}
        hidden={needs.length - BOX_ROWS.needs}
        {t}
      />
      {#if summary.sweep.length && !props.sweep.open}<ListOpener
          icon="bell-off-01"
          data-brief-sweep-open=""
          onopen={props.sweep.show}>{sweepLabel()}</ListOpener
        >{/if}
      <DismissedOpener dismissed={props.dismissed} {t} />
    </ul>
  </section>{:else if props.dismissed.offered}<ul class="m-0 list-none p-0">
    <DismissedOpener dismissed={props.dismissed} {t} />
  </ul>{/if}
