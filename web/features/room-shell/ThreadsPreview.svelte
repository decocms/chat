<script lang="ts" module>
  /** The rows of the tallest phone. */
  const ROWS = 12;
  const none = () => {};
  const refused = () => false;
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import type { Room } from "../../../shared/room";
  import type { BrowserApplicationServices } from "../application/browser";
  import type { ComposerDrafts } from "../composer/drafts";
  import { PillsPlace, setPillsPlace } from "../list-pills/place.svelte";
  import { createPinsSession } from "../pins/session";
  import PinnedItems from "../pins/PinnedItems.svelte";
  import InboxList from "../room-sidebar/InboxList.svelte";
  import RoomNewThread from "../room-sidebar/RoomNewThread.svelte";
  import { firstScope, listBridge, notConnected } from "./preview/bridge";
  /** A room's threads list as the phone's panel draws it first (RoomLayoutFrame, Sidebar), of a room that is on this
   *  phone: the picture that slides in while the room is still being built (services `pagePreview`). */
  let {
    room,
    services,
    drafts,
    underBar = false,
  }: {
    room: Room;
    services: BrowserApplicationServices;
    drafts?: ComposerDrafts;
    /** The phone's bottom bar floats over its end (RoomSkeleton). */
    underBar?: boolean;
  } = $props();
  const facts = untrack(() => services.personal.facts);
  const vb = $derived(listBridge(services, () => room));
  const scopedForYou = $derived(firstScope(facts.current, room.id));
  // The Fixados block on top, as the room's list draws it (Sidebar's `pinned`), so the picture is the page.
  const pins = $derived(createPinsSession(room.id));
  setPillsPlace(new PillsPlace(() => underBar));
</script>

<!-- The panel's own classes (RoomLayoutFrame: its box, and the 16px of a phone's fields). -->
<div
  data-under-phone-bar={underBar ? "" : undefined}
  class="flex min-h-0 flex-1 flex-col overflow-hidden px-4 max-md:bg-background [&_input]:text-[16px]"
>
  <div class="flex h-full flex-col overflow-hidden p-2 text-sm leading-5">
    <div class="flex min-h-0 shrink flex-col gap-3">
      <InboxList
        {room}
        {scopedForYou}
        drafts={drafts?.unsent(room.me, room.id)}
        sending={drafts?.sending(room.me, room.id)}
        thread="main"
        {vb}
        lang={services.language === "en" ? "en" : "pt"}
        onopen={none}
        most={ROWS}
      >
        {#snippet pinned()}<PinnedItems
            {room}
            session={pins}
            send={refused}
            request={notConnected}
            onopenfile={none}
            onopenapp={none}
            t={vb.t}
          />{/snippet}
        {#snippet action(fab = false)}<RoomNewThread
            {fab}
            room={room.id}
            title={room.book.title}
            request={notConnected}
            onopen={none}
            t={vb.t}
          />{/snippet}
      </InboxList>
    </div>
  </div>
</div>
