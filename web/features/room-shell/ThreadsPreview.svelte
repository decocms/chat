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
  import Avatar from "../../lib/components/Avatar.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { rowAgo } from "../room-sidebar/inbox";
  /** A room's threads list as the phone's panel draws it first (RoomLayoutFrame, Sidebar), of a room that is on this
   *  phone: the picture that slides in while the room is still being built (services `pagePreview`). */
  let {
    room,
    services,
    drafts,
  }: {
    room: Room;
    services: BrowserApplicationServices;
    drafts?: ComposerDrafts;
  } = $props();
  /** The rows of the tallest phone. */
  const ROWS = 12;
  const personal = untrack(() => services.personal.state),
    facts = untrack(() => services.personal.facts);
  const me = $derived($personal.me ?? null);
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
    readPoint: () => readPoint($facts, room.id, "main"),
    needsYouIn: (thread) => badge($facts, { room: room.id, thread }),
    boldIn: (thread) => {
      const one = $facts.conversations.get(`${room.id}/${thread}`);
      return !!one && threadBold(one);
    },
    notificationLevel: () => me?.notification_level ?? "mentions",
  });
  const dismissed = $derived(
    new Set(
      [...$facts.conversations.values()]
        .filter((one) => one.room === room.id && one.dismissed)
        .map((one) => one.thread),
    ),
  );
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
        {#snippet mobileTitle()}<div
            class="flex items-center gap-3 px-3 pt-3 pb-1"
          >
            <Avatar
              subject={{ kind: "room", title: room.book.title }}
              size="lg"
            />
            <div class="min-w-0">
              <h2
                class="m-0 truncate text-2xl leading-8 font-semibold text-foreground"
              >
                {room.book.title}
              </h2>
              <p class="m-0 truncate text-sm text-muted-foreground">
                {vb.t(room.members.length === 1 ? "1 pessoa" : "{n} pessoas", {
                  n: room.members.length,
                })}
              </p>
            </div>
          </div>{/snippet}
        {#snippet mobileMain()}<div
            class="mx-2 mb-1 flex min-h-12 shrink-0 items-center gap-3 rounded-lg px-3 text-left text-foreground"
          >
            <span
              class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent"
              ><Icon icon="message-dots-square" size={18} /></span
            >
            <span class="min-w-0 flex-1 truncate font-medium"
              >{vb.t("Chat da sala")}</span
            >
            <Icon
              icon="pin-02"
              size={16}
              class="shrink-0 text-muted-foreground"
            />
          </div>{/snippet}
      </InboxList>
    </div>
  </div>
</div>
