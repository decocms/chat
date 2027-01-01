<script lang="ts">
  import { untrack } from "svelte";
  import { barStyle } from "../phone-bar/barStyle";
  import { paneFocus } from "./focus";
  import ComposerCell from "./frame/ComposerCell.svelte";
  import ComputerSide from "./frame/ComputerSide.svelte";
  import DocumentCell from "./frame/DocumentCell.svelte";
  import { RoomFrame } from "./frame/frame.svelte";
  import {
    attentionClass,
    chatClass,
    gridClass,
    headerClass,
    overlayClass,
    ROOM,
    stageClass,
  } from "./frame/look";
  import SideCard from "./frame/SideCard.svelte";
  import ThreadsPanel from "./frame/ThreadsPanel.svelte";
  import WidthSlider from "./frame/WidthSlider.svelte";
  import { threadsBox } from "./threadsBox";
  import type { RoomLayoutProps } from "./types";

  /** The room's cells: what each one holds comes from RoomScene, and how they stand from frame/arrange.ts. */
  const props: RoomLayoutProps = $props();
  const owner = untrack(() => props.controller),
    layout = owner.state;
  const view = $derived($layout);
  const frame = new RoomFrame(props, {
    get view() {
      return view;
    },
    get expanded() {
      return $paneFocus;
    },
    get listClosed() {
      return $threadsBox;
    },
  });
  const { cells, peek } = frame;
  const now = $derived(frame.now);
</script>

<svelte:window onkeydown={peek.keys} onpointerdown={peek.away} />

<div
  bind:this={cells.root}
  data-room-layout
  data-pane={view.pane}
  data-sheet={view.sheet ?? undefined}
  class={[ROOM, now.mobile ? "bg-background" : "bg-sidebar"]}
>
  <div
    bind:this={cells.viewport}
    class={gridClass(now, view.resizing)}
    use:barStyle={frame.foot}
  >
    {#if !now.mobile}<ComputerSide
        {now}
        {peek}
        label={props.labels.threads}
        noSidebar={props.noSidebar}
        sidebar={props.sidebar}
      />{:else if frame.threadsDrawn}<ThreadsPanel
        {now}
        label={props.labels.threads}
        children={props.sidebar}
      />{/if}
    <div bind:this={cells.header} data-room-header class={headerClass(now)}>
      {@render props.header()}
    </div>
    <!-- No strip under the bar in the sheet (Gimenes #6117): the ⋮ switches panes. The cell stays for the layout, empty. -->
    <div
      bind:this={cells.peek}
      inert={now.overlay || (now.mobile && view.sheet === "side")}
      data-room-peek
      class="hidden"
    >
      {@render props.peek()}
    </div>
    {#if now.staged}<div
        data-room-stage
        inert={now.overlay}
        class={stageClass(now)}
      >
        {@render props.stage?.()}
      </div>{/if}
    <div
      bind:this={cells.attention}
      bind:offsetHeight={frame.attentionHeight}
      inert={now.overlay || now.sheeted}
      data-room-attention
      class={attentionClass(now)}
    >
      {@render props.attention?.()}
    </div>
    <div
      bind:this={cells.chat}
      inert={now.overlay || now.sheeted}
      data-room-chat
      class={chatClass(now)}
    >
      {@render props.chat()}
    </div>
    <ComposerCell
      {now}
      bind:node={cells.composer}
      bind:height={frame.composerHeight}
      focusPeek={props.focusPeek}
      children={props.composer}
    />
    <div
      bind:this={cells.documentToolbar}
      inert={now.overlay}
      data-room-document-toolbar-cell
      class="hidden"
    >
      {@render props.documentToolbar()}
    </div>
    {#if now.carded || now.reserveCardWidth}<SideCard
        {now}
        moved={frame.columnMoved}
        children={props.idle}
      />{/if}
    <DocumentCell
      {now}
      {view}
      {cells}
      drawn={frame.documentDrawn}
      panelHeader={props.panelHeader}
      launcher={props.launcher}
      children={props.documentPane}
    />
    {#if now.tabs}<div
        bind:offsetHeight={frame.barHeight}
        data-room-tabbar
        class={[
          "pointer-events-none z-30 col-start-2 row-start-6 min-w-0 [:root[data-keyboard]_&]:hidden",
          now.composing && "hidden",
        ]}
      >
        {@render (props.phoneBar?.row ?? props.tabbar)?.()}
      </div>{/if}
    {#if now.overlay}<div
        data-room-inbox-surface
        inert={now.mobile && view.sheet === "side"}
        class={overlayClass(now)}
      >
        {@render props.overlay?.()}
      </div>{/if}
    <WidthSlider
      {now}
      {view}
      label={props.labels.documentWidth}
      bind={owner.bindWidthInput}
    />
  </div>
</div>
