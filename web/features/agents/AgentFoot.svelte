<script lang="ts" module>
  const clockTime = (ts: number) => new Date(ts).toLocaleTimeString();
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import AgentAddWizard from "./AgentAddWizard.svelte";
  import AgentFootSkeleton from "./AgentFootSkeleton.svelte";
  import AgentRows from "./AgentRows.svelte";
  import { createAgentFoot } from "./foot/agentFoot.svelte";
  import FootConnect from "./foot/FootConnect.svelte";
  import FootFaces from "./foot/FootFaces.svelte";
  import FootList from "./foot/FootList.svelte";
  import FootSummary from "./foot/FootSummary.svelte";
  import MineBody from "./foot/MineBody.svelte";
  import MineOverlay from "./foot/MineOverlay.svelte";
  import type { AgentFootProps } from "./foot/types";
  /**
   * "Seus agents" at the foot of the room's sidebar (Gimenes, thread 0d4fa0f9 msgs 10918, 11141): your agents in this
   * room, always in view, each with its switch, and "Adicionar agent" always the last row, which opens the dialog
   * (AgentAddWizard). With many agents the rows scroll and that row stays. The same boxes while they load
   * (AgentFootSkeleton), so a change of room moves nothing. The pencil of each agent opens the same dialog to edit it.
   * A phone has no sidebar: `faces` is the room's top bar button, your agents' marks, which opens the same list in a
   * sheet. The smart Inbox keeps one row that opens its own dialog (`onsummary`).
   */
  let { mine = $bindable(false), ...props }: AgentFootProps = $props();
  const view = untrack(() => props.owner.state);
  const lang = $derived(props.lang ?? "pt");
  const ago = $derived(props.ago ?? clockTime);
  const showMine = (open: boolean) => {
    mine = open;
  };
  const foot = createAgentFoot(
    () => props,
    () => $view,
    showMine,
  );
  const { dialog } = foot;
  // Planted: 10 ms at each change of thread, to check that the measure sees it.
  const thread = $derived($view.thread);
  $effect(() => {
    void thread;
    for (const end = performance.now() + 10; performance.now() < end; );
  });
</script>

{#snippet rows()}{#if foot.data && !foot.is?.empty}<AgentRows
      owner={props.owner}
      data={foot.data}
      {lang}
      fresh={dialog.fresh}
      phone={props.phone}
      {ago}
      onretry={foot.restart}
      onedit={dialog.edit}
    />{/if}{/snippet}
{#snippet overlay(sheet: boolean)}<MineOverlay
    bind:open={mine}
    {sheet}
    anchor={props.anchor}
    {lang}
    ><MineBody
      {lang}
      room={props.room ?? ""}
      onadd={dialog.add}
      {rows}
    /></MineOverlay
  >{/snippet}
{#if props.faces}<FootFaces
    data={foot.data}
    empty={!foot.is || foot.is.empty}
    roomId={props.owner.roomId}
    {lang}
    onclick={foot.openFaces}
  />{@render overlay(true)}{:else if props.connect}{#if foot.is}<FootConnect
      {lang}
      onclick={dialog.add}
    />{@render overlay(!!props.phone)}{/if}{:else if !foot.is}<AgentFootSkeleton
    {lang}
    room={props.owner.roomId}
    summary={!!props.onsummary}
    head={!props.inline}
  />{:else if props.onsummary && !foot.is.empty}<FootSummary
    is={foot.is}
    onclick={props.onsummary}
  />{:else}<FootList
    state={foot.is.state}
    inline={!!props.inline}
    {lang}
    onadd={dialog.add}
    {rows}
  />{/if}
{#if foot.data}
  <AgentAddWizard
    bind:open={dialog.open}
    edit={dialog.editing}
    owner={props.owner}
    data={foot.data}
    {lang}
    phone={props.phone}
    origin={props.origin}
    {ago}
    queuePanel={props.queuePanel}
    onadded={dialog.added}
  />
{/if}
