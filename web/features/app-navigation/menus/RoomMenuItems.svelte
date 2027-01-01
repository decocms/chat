<script lang="ts">
  import { MediaQuery } from "svelte/reactivity";
  import { closedRoom } from "../../../../shared/dm";
  import { roomUnread } from "../../../../shared/state/select";
  import { MOBILE_QUERY } from "../../../lib/breakpoints";
  import DropdownMenuItem from "../../../lib/studio/DropdownMenuItem.svelte";
  import DropdownMenuSeparator from "../../../lib/studio/DropdownMenuSeparator.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { createApplicationCopy } from "../../application/copy";
  import { openBroadcastComposer } from "../../broadcasts/composer";
  import type { HomeLanguage } from "../../home/copy";
  import { isFavorite, type RoomSummary } from "../../home/model";
  import { copyThreadLink } from "../../room-sidebar/threadActions";
  import type { AppNavigationSession } from "../controller";
  import { ITEM } from "./look";
  import MoveToFolder from "./MoveToFolder.svelte";
  import ReorderMenu from "./ReorderMenu.svelte";
  import RoomMenuLeave from "./RoomMenuLeave.svelte";
  import { say } from "./say";
  /** The items of a room's menu, and the fewer that a DM has. */
  const props: {
    controller: AppNavigationSession;
    room: RoomSummary;
    lang: HomeLanguage;
    /** An item starts this action: say it if it does not go. */
    onaction: (key: string) => void;
    onhooks: (room: string) => void;
  } = $props();
  const {
    personal: { state: personal, facts },
    rooms: { state: mutations },
  } = $derived(props.controller);
  const t = $derived(createApplicationCopy(props.lang));
  // Phones show no star (docs/design.md, Favoritos). They have no room beside the menu either: a submenu opens under
  // its row.
  const phone = new MediaQuery(MOBILE_QUERY);
  const favorite = $derived(isFavorite(props.room));
  const moving = () => !!mutations.current.pending.rail;
  const markRead = () => {
    props.onaction(`read:${props.room.id}`);
    props.controller.markRead(props.room.id);
  };
  const markUnread = () => {
    props.onaction(`thread-read:${props.room.id}/main`);
    props.controller.markUnread(props.room.id);
  };
  const edit = () => props.controller.askRename(props.room.id);
  const moveStarts = () => props.onaction("rail");
  const star = () => props.controller.favorite(props.room.id, !favorite);
  const copyLink = () => void copyThreadLink(props.room.id, "main", say, t);
  const openHooks = () => props.onhooks(props.room.id);
  const broadcast = () => {
    const { id, title } = props.room;
    openBroadcastComposer({ id, title: title?.trim() || id });
  };
</script>

<!-- One read item, never a disabled one (Pamela, deco.chat thread 04b8d09e msg 6266): read, it marks the
     room's own conversation unread for you until you open it. -->
{#if roomUnread(facts.current, props.room.id)}<DropdownMenuItem
    class={ITEM}
    data-room-menu-read="read"
    onSelect={markRead}
    ><Icon icon="check-circle" />{t("Marcar como lida")}</DropdownMenuItem
  >{:else}<DropdownMenuItem
    class={ITEM}
    data-room-menu-read="unread"
    onSelect={markUnread}
    ><Icon icon="mail-01" />{t("Marcar como não lida")}</DropdownMenuItem
  >{/if}
{#if !props.room.dm}<DropdownMenuSeparator />
  {#if props.controller.callbacks.rename}<DropdownMenuItem
      class={ITEM}
      data-room-menu-edit
      onSelect={edit}
      ><Icon icon="pencil-01" />{t("Editar sala…")}</DropdownMenuItem
    >{/if}
  <MoveToFolder
    controller={props.controller}
    id={props.room.id}
    me={personal.current.me}
    lang={props.lang}
    moving={moving()}
    side={phone.current ? "bottom" : "right"}
    align={phone.current ? "end" : "start"}
    onmove={moveStarts}
  />
  <ReorderMenu
    controller={props.controller}
    id={props.room.id}
    lang={props.lang}
    moving={moving()}
    side={phone.current ? "bottom" : "right"}
    align={phone.current ? "end" : "start"}
    onmove={moveStarts}
    data-room-menu-reorder
  />{/if}
<DropdownMenuSeparator />
{#if !props.room.dm && !phone.current}<!-- The star of the main thread's top bar, from any thread (FavoriteStar). --><DropdownMenuItem
    class={ITEM}
    data-room-menu-favorite={favorite ? "off" : "on"}
    onSelect={star}
    ><Icon icon="star-01" fill={favorite ? "currentColor" : "none"} />{t(
      favorite ? "Tirar dos favoritos" : "Favoritar sala",
    )}</DropdownMenuItem
  >{/if}
<DropdownMenuItem class={ITEM} onSelect={copyLink}
  ><Icon icon="link-01" />{t(
    props.room.dm ? "Copiar link da conversa" : "Copiar link da sala",
  )}</DropdownMenuItem
>
{#if !props.room.dm}<DropdownMenuItem
    class={ITEM}
    data-room-menu-hooks
    onSelect={openHooks}><Icon icon="zap" />{t("Webhooks")}</DropdownMenuItem
  >{/if}
{#if !props.room.dm && !closedRoom(props.room.id)}<!-- "Novo comunicado" with this room's members (shared/broadcast.ts): each one gets it in their DM with you. --><DropdownMenuItem
    class={ITEM}
    data-room-menu-broadcast
    onSelect={broadcast}
    ><Icon icon="bell-01" />{t("Comunicado para a sala")}</DropdownMenuItem
  >{/if}
<RoomMenuLeave
  controller={props.controller}
  room={props.room}
  me={personal.current.me}
  lang={props.lang}
/>
