<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import type { MessageFooter } from "../model";
  import { readerKey, readState, seenGroups } from "./footer";
  import type { SeenListState } from "./listOpen.svelte";
  import SeenAgents from "./SeenAgents.svelte";
  import SeenGroup from "./SeenGroup.svelte";
  import SeenRow from "./SeenRow.svelte";
  /** Who saw the message, over the faces. */
  let {
    id,
    list,
    footer,
    vb,
  }: {
    id: string;
    list: SeenListState;
    footer: MessageFooter;
    vb: ChatBridge;
  } = $props();
  const groups = $derived(seenGroups(footer));
  const agents = $derived(
    groups.agents.length + groups.doing.length + groups.passed.length,
  );
</script>

<div
  {id}
  data-readers-popover
  role="tooltip"
  data-placement={list.below ? "below" : "above"}
  {@attach list.place}
  class={[
    // Anchored to the faces: its right edge on the stack's, as wide as its rows need (240–320px, never wider
    // than the screen).
    "absolute right-0 z-20 w-max max-w-[min(20rem,calc(100vw-2rem))] min-w-60",
    list.below ? "top-full pt-2" : "bottom-full pb-2",
  ]}
>
  <!-- The wrapper's pb-2 (pt-2 below) is the 8px off the faces and the hover bridge over it. The box clips at its rounded edge: the
               list scrolls right to the box's bottom and sides, and its own bottom padding scrolls with it, so a cut
               row runs under the edge and the last row still has room under it. -->
  <div
    data-readers-box
    class="flex flex-col overflow-hidden rounded-surface border border-border bg-popover text-popover-foreground shadow-md"
  >
    <!-- Always the title, also when nobody has read it yet (only "recebeu", or agents that stopped). -->
    <p data-readers-seen-by class="m-0 px-3 pt-3 pb-2 font-medium">
      {vb.t("Visto por")}
    </p>
    <!-- About five and a half rows, then the whole list scrolls inside (the cut row shows there is more). Groups
               are 12px apart; in each, the label and the rows are 8px apart. -->
    <div data-readers-list class="max-h-44 overflow-y-auto overscroll-contain">
      <div class="flex flex-col gap-3 px-3 pb-3">
        {#if groups.people.length}<SeenGroup
            kind="people"
            title={agents ? vb.t("Pessoas") : null}
            >{#each groups.people as reader (readerKey(reader))}<SeenRow
                email={reader.receipt.email}
                {vb}>{readState(vb, reader)}</SeenRow
              >{/each}</SeenGroup
          >{/if}{#if agents}<SeenGroup
            kind="agents"
            title={groups.people.length ? vb.t("Agents") : null}
            ><SeenAgents {groups} {vb} /></SeenGroup
          >{/if}
      </div>
    </div>
  </div>
</div>
