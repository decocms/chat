<script lang="ts" module>
  import type { Snippet } from "svelte";
  import type { BrowserApplicationServices } from "../application/browser";
  import { PILL_FOOT, PILL_SOLID } from "../phone-bar/look";
  import type { KeptThread as KeptThreadData } from "./keptThread";
  export type RoomSkeletonProps = {
    /** The room's threads list (ThreadsPreview), in the place of the chat and the composer: the phone's panel. It gets whether the
     *  phone's bottom bar floats over its end. */
    panel?: Snippet<[underBar: boolean]>;
    roomId: string | null;
    /** Drawn beside the Home's list (`?inbox=1`): no room sidebar and no doc, as a DM's. */
    beside?: boolean;
    /** The thread the URL opens (?t=): on a phone, main reads the room's name at once. */
    thread?: string;
    /** The thread of a room that is on this phone (keptThread.ts): the picture that slides in. */
    kept?: KeptThreadData;
    services: BrowserApplicationServices;
    onhome(event: MouseEvent): void;
  };
  /** Under the field of a conversation, as RoomLayoutFrame's composer cell. */
  const PHONE_FOOT = `${PILL_FOOT} ${PILL_SOLID} md:pb-0 md:before:hidden`;
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import { barStyle } from "../phone-bar/barStyle";
  import PhoneRoomTabs from "../phone-bar/PhoneRoomTabs.svelte";
  import { threadsBox } from "../room-layout/threadsBox";
  import KeptThread from "./KeptThread.svelte";
  import { ROOM_LAYOUT_CONTAINER } from "./shape";
  import SkeletonDocument from "./skeleton/SkeletonDocument.svelte";
  import SkeletonFoot from "./skeleton/SkeletonFoot.svelte";
  import SkeletonList from "./skeleton/SkeletonList.svelte";
  import SkeletonMessages from "./skeleton/SkeletonMessages.svelte";
  import SkeletonPhoneBar from "./skeleton/SkeletonPhoneBar.svelte";
  import SkeletonPhoneHeader from "./skeleton/SkeletonPhoneHeader.svelte";
  import SkeletonPhoneTop from "./skeleton/SkeletonPhoneTop.svelte";
  import SkeletonTopBar from "./skeleton/SkeletonTopBar.svelte";
  import { RoomSkeletonView } from "./skeleton/view.svelte";
  /** A room that is still connecting, drawn in the room's own frame (the cells of
   * RoomLayoutFrame: sidebar, chat with its header and composer, the doc on the
   * right) with the name and icon the home already knows, so nothing moves when
   * the state lands. On a phone it is RoomHeader's one row (back, the room's
   * icon, the title over its subtitle, the search and ⋮) and the composer alone at the bottom. */
  const props: RoomSkeletonProps = $props();
  const phoneBar = untrack(() => props.services.phoneBar);
  const view = new RoomSkeletonView({
    props,
    get phoneBar() {
      return phoneBar.current;
    },
    get listClosed() {
      return threadsBox.current;
    },
  });
  let cardHeight = $state.raw(0),
    barHeight = $state.raw(0);
</script>

<div
  data-room-skeleton
  class={[
    "grid h-full min-h-0 w-full min-w-0 grid-cols-[minmax(0,1fr)] overflow-hidden bg-background font-sans text-sm text-foreground [container-type:inline-size] md:bg-sidebar",
    ROOM_LAYOUT_CONTAINER,
  ]}
>
  <!-- Desktop: the room's one frame (RoomLayoutFrame): sidebar, one top bar over
       chat and doc, hairlines between. Phones: just the chat column below. -->
  <div
    class={[
      "contents md:grid md:min-h-0 md:grid-cols-[auto_minmax(0,1fr)_auto] md:grid-rows-[var(--spacing-room-header)_minmax(0,1fr)] md:overflow-hidden md:bg-background",
      // The frame's inset is a margin, not the root's padding: the root is the room layout's container, as wide as
      // RoomLayoutFrame's, so `@6xl/room-layout` and the doc column's `cqw` match the room's (msg 3382).
      "md:my-2 md:mr-2",
      !view.half && "md:ml-px",
      // A DM: the app shell draws the DM list and the frame around it (AppShell); this is its right half.
      view.half
        ? "md:rounded-r-surface md:in-data-list-beside:ml-px md:in-data-list-beside:rounded-surface"
        : "md:rounded-surface md:shadow-edge",
    ]}
  >
    <!-- A DM's list is AppShell's, drawn beside this already (the same instance as on the Inbox): its box keeps its place
         under the top bar, as in RoomLayoutFrame (`data-list-space`). -->
    {#if view.half}<div
        aria-hidden="true"
        class="hidden w-[280px] md:col-start-1 md:row-start-2 md:in-data-list-open:block"
      ></div>{/if}
    {#if !view.half && view.threadsOpen && !view.picture}<SkeletonList
        {view}
        roomId={props.roomId}
      />{/if}

    {#if !view.picture}<SkeletonTopBar {view} />{/if}

    <main
      class={[
        "flex min-h-0 min-w-0 flex-col bg-background md:col-start-2 md:row-start-2",
        // The chat goes on behind the bar, as in RoomLayoutFrame.
        view.barOn &&
          "max-md:*:data-under-phone-bar:mb-[calc(var(--phone-bar)*-1)]",
      ]}
      use:barStyle={view.barOn ? cardHeight + barHeight : undefined}
    >
      {#if view.barOn}<div
          class="relative z-20 shrink-0 bg-background pt-[env(safe-area-inset-top)] md:hidden"
        >
          {#if !props.panel || view.roomTabs}<SkeletonPhoneTop
              {view}
              kept={props.kept}
              onhome={props.onhome}
              threadsPage={!!props.panel}
            />{/if}
        </div>{/if}
      <SkeletonPhoneHeader
        {view}
        kept={props.kept}
        panel={!!props.panel}
        onhome={props.onhome}
      />

      {#if props.panel}{@render props.panel(
          view.barOn,
        )}{:else if props.kept}<KeptThread
          kept={props.kept}
          services={props.services}
          underBar={view.barOn}
        />{:else}<SkeletonMessages {view} />{/if}

      <!-- The composer, alone at the bottom on phones: it carries the home-bar inset. -->
      <div
        aria-hidden="true"
        bind:offsetHeight={cardHeight}
        class={[
          "shrink-0",
          view.barOn && ["max-md:z-10", !props.panel && PHONE_FOOT],
          // The foot bar's place carries the home-bar inset (RoomLayoutFrame's composer cell with tabs).
          !view.phoneFoot &&
            !view.barOn &&
            "max-md:pb-[env(safe-area-inset-bottom)]",
        ]}
      >
        <SkeletonFoot {view} panel={!!props.panel} />
      </div>
      {#if view.barOn && props.panel}<div
          bind:offsetHeight={barHeight}
          class="z-10 shrink-0 md:hidden"
        >
          {#if view.roomTabs}<PhoneRoomTabs
              t={view.t}
              active="threads"
            />{:else}<SkeletonPhoneBar
              {view}
              kept={props.kept}
              panel
              onhome={props.onhome}
            />{/if}
        </div>{/if}
    </main>

    {#if view.documentOpen && !view.picture}<SkeletonDocument {view} />{/if}
  </div>
</div>
