<script lang="ts">
  import type { Decision, PanelProps } from "../../app/panels";
  import ConfirmDialog from "../../lib/components/ConfirmDialog.svelte";
  import PaneEmpty from "../../lib/components/PaneEmpty.svelte";
  import PaneHeader from "../../lib/components/PaneHeader.svelte";
  import { paneIcons } from "../documents/paneIcons";
  import DecisionRow from "./DecisionRow.svelte";
  import { dayLabel, decisionDates, issueText } from "./look";
  import { decisionDays } from "./model";
  import { createRemoval } from "./removal.svelte";
  let {
    room,
    vb,
    request,
    ask,
    onjump,
  }: Pick<PanelProps, "room" | "vb" | "request" | "ask" | "onjump"> = $props();
  const NONE: Decision[] = [];
  const list = $derived(room.decisions || NONE);
  const days = $derived(decisionDays(list));
  const dates = $derived(decisionDates(vb.locale));
  const removal = createRemoval(() => ({ room, request, list }));
  const view = $derived(removal.state.current);
  let panelRoot = $state.raw<HTMLElement | null>(null);
</script>

<section
  bind:this={panelRoot}
  tabindex="-1"
  data-decisions-panel
  class="p-4 font-sans text-sm text-foreground"
>
  <PaneHeader title={vb.t("Decisões")} count={list.length} />
  {#if days.length}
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
  {:else}
    <PaneEmpty
      icon={paneIcons.decisions}
      title={vb.t("Nenhuma decisão ainda")}
      description={vb.t(
        "O que a sala decide e cada aprovação, com quem decidiu e quando, pra ninguém precisar caçar no chat.",
      )}
      ask={vb.t(
        "Lê a conversa desta sala e registra as decisões que a gente já tomou.",
      )}
      askLabel={vb.t("Peça pro seu Claude")}
      onask={ask}
    />
  {/if}
</section>
<ConfirmDialog
  bind:open={removal.open}
  title={vb.t("Apagar esse registro?")}
  description={removal.decision?.text}
  confirmLabel={vb.t("Apagar registro")}
  cancelLabel={vb.t("Cancelar")}
  busy={!!(removal.decision && view.pending[removal.decision.id])}
  error={removal.decision
    ? issueText(view.issues[removal.decision.id], vb.t)
    : ""}
  onconfirm={removal.confirm}
  returnFocus={() => removal.trigger ?? panelRoot}
/>
