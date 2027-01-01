<script lang="ts">
  import CommandItem from "../../../lib/studio/CommandItem.svelte";
  import CommandShortcut from "../../../lib/studio/CommandShortcut.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { ChatBridge } from "../../../app/chatTypes";
  import type { RoomSummary } from "../../home/model";
  import RoomMark from "./RoomMark.svelte";
  /** A room that the thread can go to. */
  let {
    room,
    initial,
    picked,
    keys,
    t,
    onpick,
  }: {
    room: RoomSummary;
    /** The launcher opened on it. */
    initial: boolean;
    picked: boolean;
    /** The keys that pick it (⌘1…⌘9, the recent ones). */
    keys: string;
    t: ChatBridge["t"];
    onpick: (room: string, key: string) => void;
  } = $props();
  const pick = () => onpick(room.id, "");
</script>

<CommandItem
  size="lg"
  value={`${room.title ?? ""} ${room.id}`}
  data-new-thread-room-option={room.id}
  onSelect={pick}
  ><RoomMark {room} title={room.title ?? ""} size="xs" /><span
    class="min-w-0 flex-1 truncate">{room.title}</span
  >{#if initial}<span class="text-xs text-muted-foreground">{t("atual")}</span
    >{/if}{#if picked}<Icon
      icon="check"
      size={14}
    />{/if}{#if keys}<CommandShortcut>{keys}</CommandShortcut>{/if}</CommandItem
>
