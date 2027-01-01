<script lang="ts">
  import { untrack } from "svelte";
  import type { Room } from "../../../shared/room";
  import { badge, readPoint, threadBold } from "../../../shared/state/select";
  import type { SidebarBridge } from "../../app/sidebar";
  import type { BrowserApplicationServices } from "../application/browser";
  import type { ComposerDrafts } from "../composer/drafts";
  import { INBOX_PAGE } from "../application/inbox";
  import { roomAvatarVersion, roomName } from "../room-scope/model";
  import InboxList from "../room-sidebar/InboxList.svelte";
  import RoomNewThread from "../room-sidebar/RoomNewThread.svelte";
  import PinnedItems from "../pins/PinnedItems.svelte";
  import { createPinsSession } from "../pins/session";
  import { rowAgo } from "../room-sidebar/inbox";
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
  /** The rows of the tallest phone. */
  const ROWS = 12;
  const personal = untrack(() => services.personal.state),
    facts = untrack(() => services.personal.facts);
  const me = $derived(personal.current.me ?? null);
  const none = () => {};
  const vb: SidebarBridge = $derived({
    t: services.t,
    ago: (ts) => rowAgo(ts, Date.now(), services.t("agora")),
    name: (email) => roomName(room, me, email),
    avatarVersion: (email) => roomAvatarVersion(room, me, email),
    epicBusy: () => null,
    waitsIn: (thread) =>
      (me?.waits ?? []).filter(
        (wait) => wait.book_id === room.id && wait.thread === thread,
      ),
    readPoint: () => readPoint(facts.current, room.id, "main"),
    needsYouIn: (thread) => badge(facts.current, { room: room.id, thread }),
    boldIn: (thread) => {
      const one = facts.current.conversations.get(`${room.id}/${thread}`);
      return !!one && threadBold(one);
    },
    notificationLevel: () => me?.notification_level ?? "mentions",
  });
  const dismissed = $derived(
    new Set(
      [...facts.current.conversations.values()]
        .filter((one) => one.room === room.id && one.dismissed)
        .map((one) => one.thread),
    ),
  );
  // The Fixados block on top, as the room's list draws it (Sidebar's `pinned`), so the picture is the page.
  const pins = $derived(createPinsSession(room.id));
  // As the room's list is before its first read (RoomScene).
  const scopedForYou = $derived({
    ids: new Set<string>(),
    complete: false,
    previewLimit: INBOX_PAGE,
    loading: true,
    paging: false,
    dismissed,
  });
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
            send={() => false}
            request={() =>
              Promise.resolve({ ok: false, error: "disconnected" })}
            onopenfile={none}
            onopenapp={none}
            t={vb.t}
          />{/snippet}
        {#snippet action(fab = false)}<RoomNewThread
            {fab}
            room={room.id}
            title={room.book.title}
            request={() =>
              Promise.resolve({ ok: false, error: "disconnected" })}
            onopen={none}
            t={vb.t}
          />{/snippet}
      </InboxList>
    </div>
  </div>
</div>
