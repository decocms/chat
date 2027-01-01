<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import { paneIcons, paneLabel } from "../../documents/paneIcons";
  import { roomDocumentWidth } from "../../room-layout/preview";
  import {
    HEADER_PANEL_TAB,
    HEADER_PANEL_TAB_CLOSE,
    HEADER_PANEL_TAB_CONTENT,
  } from "../shape";
  import BarSlot from "./BarSlot.svelte";
  import SkeletonLine from "./SkeletonLine.svelte";
  import type { RoomSkeletonView } from "./view.svelte";
  /** The open panel has its own header, in the same column as the pane. */
  let { view }: { view: RoomSkeletonView } = $props();
  const pane = $derived(view.documentPane);
</script>

<section
  data-room-skeleton-document
  aria-hidden="true"
  use:roomDocumentWidth={pane}
  class={[
    "pointer-events-none hidden min-h-0 flex-col",
    view.threadsOpen
      ? "animate-room-document-width"
      : "animate-room-document-width-closed",
    "border-l border-border md:col-start-3 md:row-span-2 md:row-start-1 md:flex",
  ]}
>
  <div
    class="flex h-room-header shrink-0 items-center gap-1 border-b border-border pr-3 pl-2"
  >
    <span
      class={[
        HEADER_PANEL_TAB,
        HEADER_PANEL_TAB_CONTENT,
        "relative flex shrink-0 items-center border-border bg-card text-sm font-medium text-card-foreground",
      ]}
      ><Icon icon={paneIcons[pane]} size={14} />{paneLabel(
        pane,
        view.lang === "en",
      )}<span
        class={[
          HEADER_PANEL_TAB_CLOSE,
          "grid place-items-center text-muted-foreground",
        ]}><Icon icon="x" size={14} /></span
      ></span
    >
    <BarSlot icon="plus" />
    <span class="flex-1"></span>
    {#if pane === "doc"}<BarSlot icon="expand-01" />{/if}
    <BarSlot icon="layout-right" />
  </div>
  <div class="flex flex-col gap-3 px-4 pt-4">
    <SkeletonLine width="w-2/5" height="h-4" />
    <SkeletonLine width="w-full" />
    <SkeletonLine width="w-3/5" />
  </div>
</section>
