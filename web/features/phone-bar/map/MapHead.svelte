<script lang="ts">
  import { CHANNEL_NAME } from "../../../../shared/dm";
  import type { Room } from "../../../../shared/room";
  import Avatar from "../../../lib/components/Avatar.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import SheetTitle from "../../../lib/studio/SheetTitle.svelte";
  import type { Translate } from "../../../lib/translate";
  import type { MeResult } from "../../../../shared/schemas";
  import type { HomeLanguage } from "../../home/copy";
  import { isGroupBook } from "../../room-scope/groupBook";
  import RoomAvatar from "../../rooms/RoomAvatar.svelte";
  import { groupFaces, peerFace } from "./rooms";
  /** The room of the map: its picture, its name and its line, and ⋯ for what you do here. */
  const props: {
    t: Translate;
    lang: HomeLanguage;
    room: Room;
    me: MeResult | null;
    /** The smart Inbox. */
    solo: boolean;
    icon?: string;
    title: string;
    subtitle: string;
    /** What ⋯ opens: its name. Without it the open thread's row has those actions. */
    actions?: string;
    onactions(): void;
  } = $props();
  const group = () => !props.room.book.dm && isGroupBook(props.room.book);
  const faces = $derived(groupFaces(props.room, props.me));
  const peer = $derived(peerFace(props.room, props.me));
</script>

<div class="flex min-w-0 items-center gap-3">
  {#if group()}<Avatar
      subject={{ kind: "group", people: faces, label: props.title }}
      size="sm"
      surface="background"
    />{:else if props.solo}<RoomAvatar
      title={CHANNEL_NAME}
      icon={null}
      person={{ email: "ai" }}
      lang={props.lang}
      surface="background"
    />{:else}<RoomAvatar
      title={props.room.book.title}
      icon={props.icon}
      person={peer}
      lang={props.lang}
      surface="background"
    />{/if}
  <div class="min-w-0 flex-1">
    <SheetTitle
      class="flex min-w-0 items-center gap-1 text-base leading-5 font-semibold"
      ><span class="line-clamp-2 min-w-0 break-words">{props.title}</span
      >{#if props.room.book.private}<Icon
          icon="lock-01"
          size={14}
          role="img"
          aria-hidden="false"
          aria-label={props.t("Sala privada")}
          class="size-3.5 shrink-0 text-muted-foreground"
        />{/if}</SheetTitle
    >{#if props.subtitle}<p
        class="m-0 truncate text-xs leading-4 text-muted-foreground"
      >
        {props.subtitle}
      </p>{/if}
  </div>
  {#if props.actions}<IconButton
      label={props.actions}
      size="icon"
      data-phone-map-more
      class="size-11 shrink-0 rounded-full"
      onclick={props.onactions}
      ><Icon icon="dots-horizontal" size={20} /></IconButton
    >{/if}
</div>
