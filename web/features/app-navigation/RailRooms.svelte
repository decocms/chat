<script lang="ts">
  import { MediaQuery } from "svelte/reactivity";
  import SortableList from "../../lib/components/SortableList.svelte";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import { cn } from "../../lib/studio/cn";
  import { homeText } from "../home/copy";
  import { createRail, type RailProps } from "./rail.svelte";
  import RailDropHint from "./RailDropHint.svelte";
  import RailOthers from "./RailOthers.svelte";
  import RailTile from "./RailTile.svelte";
  /** Your rooms and folders on a computer's rail, in your order. */
  const props: RailProps = $props();
  const phone = new MediaQuery(MOBILE_QUERY);
  const openFolders = $derived(props.controller.openFolders);
  const rail = createRail(() => props, {
    get openFolders() {
      return $openFolders;
    },
    get desktop() {
      return !phone.current;
    },
  });
  // The rail decides what a drag does (`manual`), so the list reports no move of its own.
  const nothing = () => {};
</script>

<div
  class={cn(
    "flex min-h-0 min-w-0 flex-1 flex-row items-center self-stretch overflow-x-auto max-md:hidden px-1 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:-mx-2 md:flex-col md:overflow-x-hidden md:overflow-y-auto md:px-2",
    rail.named && "md:items-stretch",
  )}
  role="list"
  aria-label={homeText(rail.lang, "home")}
  data-tour="rooms"
  {@attach rail.drag.list}
>
  <SortableList ids={rail.ids} onmove={nothing} manual={rail.drag.manual}>
    {#each rail.tiles as tile, index (tile.id)}<RailTile
        {rail}
        {tile}
        {index}
      />{/each}
  </SortableList>
  {#if rail.quiet.length}<RailOthers {rail} />{/if}
</div>
<RailDropHint drag={rail.drag} />
