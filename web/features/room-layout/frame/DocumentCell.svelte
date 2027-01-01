<script lang="ts">
  import type { RoomLayoutProps, RoomLayoutState } from "../types";
  import type { Arrangement } from "./arrange";
  import type { FrameCells } from "./cells.svelte";
  import { documentClass } from "./look";

  /** The open pane: a computer's column, a phone's sheet. */
  const {
    now,
    view,
    cells,
    drawn,
    panelHeader,
    launcher,
    children,
  }: {
    now: Arrangement;
    view: RoomLayoutState;
    cells: FrameCells;
    /** The pane's content is built. */
    drawn: boolean;
    panelHeader: RoomLayoutProps["panelHeader"];
    launcher: RoomLayoutProps["launcher"];
    children: RoomLayoutProps["document"];
  } = $props();
  const column = $derived(!now.mobile && now.columnShown);
</script>

<section
  bind:this={cells.document}
  inert={now.overlay || !now.docLive || view.columnSliding === "close"}
  data-room-document
  data-column-sliding={view.columnSliding ?? undefined}
  class={documentClass(now, view)}
>
  <!-- The column's content, at the column's width. -->
  <div
    bind:this={cells.documentContent}
    data-room-document-content
    class="flex min-h-0 w-full shrink-0 flex-1 flex-col"
  >
    {#if column}{@render panelHeader?.()}{/if}
    {#if launcher && column}<div
        class="flex min-h-0 flex-1 flex-col overflow-auto overscroll-contain"
      >
        {@render launcher()}
      </div>{/if}
    <!-- The pane stays mounted under the launcher, so its state is kept for the next pick. -->
    <div
      class={[
        "min-h-0 flex-1 flex-col overflow-auto overscroll-contain",
        launcher && column ? "hidden" : "flex",
      ]}
    >
      {#if drawn}{@render children()}{/if}
    </div>
  </div>
</section>
