<script lang="ts">
  import { untrack } from "svelte";
  import type { BrowserApplicationServices } from "../application/browser";
  import Chat from "../chat/Chat.svelte";
  import { PILL_CLEAR } from "../phone-bar/look";
  import type { KeptThread } from "./keptThread";
  import { CHAT_ACTIONS, chatBridge } from "./preview/bridge";
  import { KeptPlace } from "./preview/place.svelte";
  /** A thread of a room that is on this phone (keptThread.ts), in the picture that slides in. The room's own chat draws
   *  it at the place where the room will open, so nothing moves when the page takes its place. To look at only: it is
   *  inert, and it does not scroll, because the room would then open at another place. */
  let {
    kept: given,
    services,
    underBar = false,
  }: {
    kept: KeptThread;
    services: BrowserApplicationServices;
    /** The phone's bottom bar floats over its end (RoomSkeleton). */
    underBar?: boolean;
  } = $props();
  /** The picture goes while this chat is still drawn: until it is gone, it reads the last thread. */
  let last = untrack(() => given);
  const kept = $derived((last = given ?? last));
  const vb = $derived(chatBridge(services, () => kept.room));
  const place = new KeptPlace(
    () => kept,
    // The room's first frame draws at least these rows: none of them goes and comes back.
    (rows) => services.keptThread.show(kept, rows),
  );
  const none = () => {};
</script>

<!-- The chat's cell (RoomLayoutFrame, data-room-chat): the same column and gutters. -->
<div
  use:place.land
  inert
  data-kept-thread
  data-under-phone-bar={underBar ? "" : undefined}
  class={[
    "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden px-4",
    underBar && PILL_CLEAR,
  ]}
>
  <Chat
    room={kept.room}
    thread={kept.thread}
    list={place.rows}
    previous={kept.list[place.start - 1] ?? kept.previous}
    unread={kept.unread}
    more={kept.more || place.start > 0}
    origin={kept.origin}
    replyCount={kept.replyCount}
    {vb}
    actions={CHAT_ACTIONS}
    onloadolder={none}
    live={false}
    rum={false}
  />
</div>
