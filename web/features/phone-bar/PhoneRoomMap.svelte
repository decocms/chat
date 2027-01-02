<script module lang="ts">
  const SCROLLER =
      "gap-4 overflow-y-auto px-3 pb-3 font-sans text-sm text-foreground",
    // The bar at its foot.
    SURFACE = "pb-15",
    // More of it is under the foot: it fades there, so the cut does not look like the end.
    SCROLLER_MORE = `${SCROLLER} mask-b-from-[calc(100%-4rem)] mask-b-to-100%`;
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import Drawer from "../../lib/studio/Drawer.svelte";
  import DrawerContent from "../../lib/studio/DrawerContent.svelte";
  import ThreadRenameDialog from "../room-sidebar/ThreadRenameDialog.svelte";
  import { PILL_GROW } from "./look";
  import { MapLevel } from "./map/level.svelte";
  import MapPage from "./map/MapPage.svelte";
  import MapPins from "./map/MapPins.svelte";
  import { MapThread } from "./map/thread.svelte";
  import type { PhoneRoomMapProps } from "./map/types";
  import { focusButton, focusLost } from "./rowFocus";

  /**
   * The drawer of the phone's bar in a room: what belongs to the page that it opens over comes first (the status of a
   * thread, the filters of the threads list), then its places and what you do there, then the other rooms. The room's pins
   * are one level in. Each level is a layer of the room's history (layers.ts), so the system's Back closes it. The bar
   * stays at its foot.
   */
  const props: PhoneRoomMapProps = $props();
  const { layer, t } = untrack(() => ({
    layer: props.layout.layer,
    t: props.at.t,
  }));
  const level = new MapLevel(
    () => props.layout,
    () => layer.current,
  );
  const thread = new MapThread(props);
  /** The name that opened it can be gone: a pane has its own, in the bar. */
  function focusName(event: Event) {
    const inMap = document.activeElement?.closest("[data-phone-map]");
    if (!props.current() || !(inMap || focusLost())) return;
    event.preventDefault();
    focusButton("[data-phone-bar-place]");
  }
</script>

<Drawer open={level.open} onOpenChange={level.asked}
  ><DrawerContent
    side="bottom"
    grow={PILL_GROW}
    foot={props.foot}
    surfaceClass={SURFACE}
    closeLabel={t("Fechar")}
    data-phone-map={level.shown}
    onCloseAutoFocus={focusName}
    class={level.more ? SCROLLER_MORE : SCROLLER}
  >
    <div class="contents" onclickcapture={level.guard}>
      {#if level.shown === "map"}
        <MapPage {props} {level} {thread} />
      {:else}<MapPins {t} onback={level.back}
          >{@render props.pinned?.()}</MapPins
        >{/if}
      <span use:level.end aria-hidden="true" class="-mt-4 h-0 shrink-0"></span>
    </div></DrawerContent
  ></Drawer
>
{#if thread.renamable}<ThreadRenameDialog
    bind:open={thread.renaming}
    title={thread.title}
    {t}
    onsave={thread.rename}
  />{/if}
