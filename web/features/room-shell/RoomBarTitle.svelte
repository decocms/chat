<script lang="ts" module>
  import type { Room } from "../../../shared/room";
  import type { SidebarBridge } from "../../app/sidebar";
  import type { OpenRoomMenu } from "../app-navigation/roomMenuTrigger";
  import type { ApplicationRoomList } from "../application/shellTypes";
  import type { RoomTint } from "../home/api";
  import type { RoomMutations } from "../room-sidebar/session";
  export type RoomBarTitleProps = {
    room: Room;
    thread: string;
    owner: RoomMutations;
    vb: SidebarBridge;
    /** The main thread has an unsent draft while a different thread is open. */
    mainDraft?: boolean;
    /** Beside the Home's list (no room sidebar names the room): the room's name (a link to the room) before the title,
     *  and the title is a link to the thread in its room, without the list (Gimenes #12194). */
    list?: ApplicationRoomList;
    roomIcon?: string | null;
    /** The room's known color (the member's pick, else its icon's); null: the pill works it out (PlacePill). */
    roomTint?: RoomTint;
    lang?: "pt" | "en";
    /** The threads bar closed (B, RoomHeader): the room's name shows it over the chat when the pointer rests on it. A
     *  click still opens the room. */
    threads?: {
      enter(event: PointerEvent): void;
      leave(event: PointerEvent): void;
    };
    /** A right-click, a long press or Shift+F10 on the room's name opens the room's menu, the rail's RoomMenu
     *  (Pamela, mock 4, deco.chat room b1e9be13fb69, thread 13af137f, msg 10221): "Editar sala…" is there. */
    onmenu?: OpenRoomMenu;
  };
</script>

<script lang="ts">
  import Badge from "../../lib/studio/Badge.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { roomMenuTrigger } from "../app-navigation/roomMenuTrigger";
  import { targetHref } from "../home/model";
  import MutationStatus from "../room-sidebar/MutationStatus.svelte";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import StateBadge from "../waits/StateBadge.svelte";
  import { TitleRename } from "./bar-title/rename.svelte";
  import RoomPill from "./bar-title/RoomPill.svelte";
  import { BarTitle } from "./bar-title/title.svelte";
  import TitleCrumb from "./bar-title/TitleCrumb.svelte";
  import TitleFace from "./bar-title/TitleFace.svelte";
  import TitleField from "./bar-title/TitleField.svelte";
  import TitleText from "./bar-title/TitleText.svelte";
  /**
   * The desktop top bar names the room, then the thread when one is open.
   * The room's name links back to the main thread. The thread's status is
   * the first of the bar's buttons on the right (RoomHeader, Gimenes msg 3102).
   * Beside the Home's list a click on the title opens the thread in its room,
   * and only the pencil right after it renames. In the room a click on the
   * title renames it, as the pencil does (Gimenes #12231). The pencil shows on
   * hover or keyboard focus, and its space is always kept, so nothing moves.
   * Enter or a click away saves, Esc puts the old title back. A device with no
   * hover has no pencil; it renames from ⋮ (RoomHeader).
   */
  const props: RoomBarTitleProps = $props();
  const title = new BarTitle(props);
  const rename = new TitleRename(props, title);
  const t = (text: string) => props.vb.t(text);
  const icon = $derived(props.roomIcon ?? null);
  const lang = $derived(props.lang ?? "pt");
  const threadHref = () =>
    props.list && title.crumb
      ? targetHref({ roomId: props.room.id, thread: props.thread })
      : undefined;
  const openRoom = () => props.list?.onroom();
  const waiting = () => ({
    waits: props.vb.waitsIn("main"),
    count: props.vb.needsYouIn("main"),
  });
</script>

<div
  data-room-bar-title
  class="@container flex min-w-0 flex-1 items-center gap-1 font-sans text-sm text-foreground"
>
  {#if title.crumb}<TitleCrumb {title} bar={props} />{/if}
  <h2
    data-thread-title
    data-room-bar-menu={title.isRoom && props.onmenu ? "" : undefined}
    use:roomMenuTrigger={title.isRoom ? props.onmenu : undefined}
    title={title.text}
    onpointerenter={title.isRoom ? props.threads?.enter : undefined}
    onpointerleave={title.isRoom ? props.threads?.leave : undefined}
    class="m-0 flex min-w-0 items-center gap-2 text-sm font-medium"
  >
    {#if title.isRoom && !props.list}<!-- The room's main: its name once, the pill (thread a2bc8406). --><RoomPill
        title={props.room.book.title}
        {icon}
        tint={props.roomTint ?? null}
        {lang}
        unread={title.mainUnread}
      />{:else if title.isRoom}<RoomAvatar
        title={props.room.book.title}
        {icon}
        {lang}
        size="xs"
        surface="background"
      />{:else if title.group || title.person}<!-- A thread's title has no face: the bar names the place, the row shows who
        opened it (thread a2bc8406). --><TitleFace
        person={title.person || undefined}
        room={props.room}
        vb={props.vb}
      />{/if}{#if rename.editing}<TitleField
        {rename}
        {t}
      />{:else if !title.isRoom || props.list}<TitleText
        {title}
        {rename}
        href={threadHref()}
        {t}
        onroom={openRoom}
      />{/if}
  </h2>
  {#if props.room.book.private}<!-- A Sala privada (shared/privateRoom.ts): said beside its name, in the room and its threads. --><Badge
      variant="muted"
      data-private-room-badge
      title={t("Fora da busca e dos outros agents. Só o dono convida.")}
      ><Icon icon="lock-01" />{t("Sala privada")}</Badge
    >{/if}
  {#if title.isRoom}<StateBadge input={waiting()} t={props.vb.t} />{/if}
  {#if title.suggestion}<span
      class="min-w-0 shrink-[2] truncate text-xs text-muted-foreground"
      >✦ {t("sugestão do chat")}</span
    >{/if}
  <MutationStatus owner={props.owner} t={props.vb.t} />
</div>
