<script lang="ts">
  import type { Decision, PanelProps } from "../../app/panels";
  import DecisionRow from "./DecisionRow.svelte";
  import { dayLabel, decisionDates } from "./look";
  import { decisionDays } from "./model";
  import type { createRemoval } from "./removal.svelte";

  /** The log's entries, newest first, under the day that they are from. */
  let {
    list,
    vb,
    removal,
    onjump,
  }: {
    list: readonly Decision[];
    vb: PanelProps["vb"];
    removal: ReturnType<typeof createRemoval>;
    onjump: PanelProps["onjump"];
  } = $props();
  const days = $derived(decisionDays(list));
  const dates = $derived(decisionDates(vb.locale));
  const view = $derived(removal.state.current);
</script>

<!-- One timeline: the line runs through every icon, from the first day to the last entry. -->
<!-- Rounded rows inside the pane's inset. Each row draws its piece of the line, reaching 4px past
     its edges to bridge the gap; the line sits above a hovered row's fill and under the icon nodes. -->
<ol data-decisions-timeline class="mt-2 mb-0 list-none p-0">
  {#each days as day, dayIndex (day.key)}
    <li data-decision-day={day.when}>
      <div
        class={[
          "relative grid grid-cols-[24px_1fr] gap-3 px-3.5 pb-3",
          dayIndex === 0 ? "pt-2" : "pt-6",
        ]}
      >
        <span
          aria-hidden="true"
          class={[
            "absolute left-[26px] z-[1] w-px -translate-x-1/2 bg-border",
            dayIndex === 0
              ? "top-[18px] -bottom-1.5"
              : "inset-y-0 -bottom-1.5",
          ]}
        ></span>
        <span
          aria-hidden="true"
          class="relative z-[2] mx-auto mt-1.5 size-2 rounded-full bg-border"
        ></span>
        <h3 class="m-0 text-sm leading-5 font-medium text-muted-foreground">
          {dayLabel(day, dates, vb.t)}
        </h3>
      </div>
      <ol class="m-0 flex list-none flex-col gap-3 p-0">
        {#each day.items as decision, index (decision.id)}
          <li>
            <DecisionRow
              {decision}
              last={dayIndex === days.length - 1 &&
                index === day.items.length - 1}
              {dates}
              pending={!!view.pending[decision.id]}
              issue={view.issues[decision.id]}
              {vb}
              {onjump}
              onremove={removal.ask}
            />
          </li>
        {/each}
      </ol>
    </li>
  {/each}
</ol>
