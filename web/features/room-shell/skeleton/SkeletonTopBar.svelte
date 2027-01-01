<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import VibeCube from "../../home/VibeCube.svelte";
  import PlacePill from "../PlacePill.svelte";
  import { HEADER_CONTAINER, HEADER_TITLE_MIN } from "../shape";
  import SkeletonSlots from "./SkeletonSlots.svelte";
  import SkeletonTitle from "./SkeletonTitle.svelte";
  import type { RoomSkeletonView } from "./view.svelte";
  /** A computer's top bar, over the chat and the doc. */
  let { view }: { view: RoomSkeletonView } = $props();
</script>

<!-- `isolate` and `overflow-clip`: the place's glow (PlacePill) is behind the bar's content and ends with the bar. -->
<header
  data-room-skeleton-header
  aria-hidden="true"
  class={[
    HEADER_CONTAINER,
    "pointer-events-none isolate hidden min-w-0 items-center gap-1 overflow-clip border-b border-border pr-3 pl-5 md:col-start-1 md:col-end-3 md:row-start-1 md:flex",
  ]}
>
  <!-- The title in a box that may shrink under its minimum, as RoomHeader's: in a narrow bar the slots keep the bar's
       end and overlap the title, rather than running past the end (msg 3382). -->
  <div class="flex min-w-0 flex-1 basis-0 items-center gap-1">
    <!-- ◫, as RoomHeader draws it with the threads box closed, so the title does not move when the room lands. -->
    {#if view.listClosed}<span
        class="-ml-2 grid size-8 shrink-0 place-items-center text-muted-foreground"
        ><Icon icon="layout-left" size={18} /></span
      >{/if}
    <!-- ← →, as RoomHeader's HistoryButtons. -->
    <span
      class={[
        "flex shrink-0 text-muted-foreground",
        view.listClosed ? "" : "-ml-2",
      ].join(" ")}
      ><span class="grid size-8 place-items-center"
        ><Icon icon="arrow-left" size={18} /></span
      ><span class="grid size-8 place-items-center"
        ><Icon icon="arrow-right" size={18} /></span
      ></span
    >
    {#if view.half}<span class="ml-1 flex min-w-0 shrink-0 items-center gap-1.5"
        ><PlacePill title="Inbox" tint="purple" round
          >{#snippet icon()}<VibeCube size="xs" />{/snippet}</PlacePill
        ><Icon
          icon="chevron-right"
          size={14}
          class="shrink-0 text-subtle-foreground"
        /></span
      >{/if}
    <div
      data-header-title
      class={["flex flex-1 basis-0 items-center", HEADER_TITLE_MIN]}
    >
      <SkeletonTitle {view} />
    </div>
  </div>
  <SkeletonSlots {view} />
</header>
