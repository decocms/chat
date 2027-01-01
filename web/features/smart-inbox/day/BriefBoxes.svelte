<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import DismissedBox from "./DismissedBox.svelte";
  import DoneBox from "./DoneBox.svelte";
  import type { BriefDay } from "./day.svelte";
  import type { RowLook } from "./look";
  import NeedsBox from "./NeedsBox.svelte";
  import { rowKey } from "./rowKeys";
  import StuckBox from "./StuckBox.svelte";
  import SweepBox from "./SweepBox.svelte";
  /** What you did here, then every box at once, each one short. */
  let {
    day,
    look,
    handled,
  }: {
    day: BriefDay;
    look: RowLook;
    /** What you did with this summary, in words; "": nothing yet. */
    handled: string;
  } = $props();
  const summary = $derived(day.summary);
  const handledText = () =>
    look.words.t("Feito aqui: {list}", { list: handled });
  const onkey = (event: KeyboardEvent) => rowKey(event, summary);
</script>

{#if handled}<p
    data-brief-handled
    class="m-0 flex items-center gap-2 text-[13px] text-muted-foreground"
  >
    <Icon icon="check" size={14} class="shrink-0 text-success" />{handledText()}
  </p>{/if}

<!-- svelte-ignore a11y_no_static_element_interactions (the keys of its rows' buttons, which are focusable) -->
<div class="contents" onkeydown={onkey}>
  <NeedsBox {summary} sweep={day.sweep} dismissed={day.dismissed} {look} />
  {#if day.dismissed.shown}<DismissedBox
      dismissed={day.dismissed}
      {look}
    />{/if}
  {#if day.sweep.open && summary.sweep.length}<SweepBox
      rows={summary.sweep}
      sweep={day.sweep}
      {look}
    />{/if}
  {#if summary.groups.done.length}<DoneBox {summary} {look} />{/if}
  {#if summary.groups.stuck.length}<StuckBox
      {summary}
      reminder={day.reminder}
      {look}
    />{/if}
</div>
