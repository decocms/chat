<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import { roomMenuTrigger } from "../../app-navigation/roomMenuTrigger";
  import RoomAvatar from "../../rooms/RoomAvatar.svelte";
  import type { RoomBarTitleProps } from "../RoomBarTitle.svelte";
  import RoomCrumbLink from "../RoomCrumbLink.svelte";
  import RoomPill from "./RoomPill.svelte";
  import type { BarTitle } from "./title.svelte";
  /** The room's icon and name open the room, on its threads list, as a tap on a room does (Gimenes, msg 4096). The
   *  phone's top bar uses the same link on the room's icon (RoomCrumbLink). No red badge on it, in the room or the Inbox
   *  (Gimenes, 2026-12-18): the thread rows and the rail carry it. */
  let { title, bar }: { title: BarTitle; bar: RoomBarTitleProps } = $props();
  const book = $derived(bar.room.book);
  const icon = $derived(bar.roomIcon ?? null);
  const lang = $derived(bar.lang ?? "pt");
</script>

<span class="contents" data-room-bar-menu use:roomMenuTrigger={bar.onmenu}
  ><RoomCrumbLink
    roomId={bar.room.id}
    data-room-home
    data-inbox-crumb-link={bar.list ? "" : undefined}
    title={book.title}
    class={bar.list
      ? "flex min-w-0 max-w-56 shrink items-center rounded-md text-muted-foreground"
      : "flex min-w-0 max-w-56 shrink items-center rounded-[10px]"}
    onpointerenter={bar.threads?.enter}
    onpointerleave={bar.threads?.leave}
    >{#if !bar.list}<RoomPill
        title={book.title}
        {icon}
        tint={bar.roomTint ?? null}
        {lang}
        unread={title.mainUnread}
      />{:else}<RoomAvatar
        title={book.title}
        {icon}
        {lang}
        size="xs"
        surface="background"
      /><span
        data-inbox-crumb-room
        data-main-unread={title.mainUnread ? "" : undefined}
        class={["min-w-0 truncate px-1", title.mainUnread && "font-bold"]}
        >{book.title}</span
      >{/if}{#if bar.mainDraft}<span
        data-main-draft
        role="img"
        aria-label={bar.vb.t("Rascunho não enviado")}
        class="flex shrink-0 text-warning"
        ><Icon icon="pencil-01" size={14} /></span
      >{/if}</RoomCrumbLink
  ></span
><Icon icon="chevron-right" size={14} class="shrink-0 text-subtle-foreground" />
