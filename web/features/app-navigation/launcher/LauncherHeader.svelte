<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { ChatBridge } from "../../../app/chatTypes";
  import { KBD_CLASS } from "../shortcut";
  import type { RoomChoice } from "./choice.svelte";
  import RoomMark from "./RoomMark.svelte";
  import RoomPicker from "./RoomPicker.svelte";
  /** "Nova thread em <sala>": the room's name from a room's +, or the picker from the Inbox. */
  let {
    choice,
    shortcut,
    mod,
    t,
    onpick,
    onclosed,
  }: {
    choice: RoomChoice;
    /** The keys that open Nova thread; none on a phone. */
    shortcut?: string;
    mod: string;
    t: ChatBridge["t"];
    onpick: (room: string, key: string) => void;
    onclosed: () => void;
  } = $props();
  const fixedRoom = () =>
    choice.rooms.find((one) => one.id === choice.room) ?? null;
  const nowIn = () => t("Agora em {room}", { room: choice.title });
</script>

<div
  class="flex min-h-9 min-w-0 items-center gap-2 px-2 pb-1 font-sans text-sm text-muted-foreground"
>
  {#if choice.fixed}<span
      class="flex min-w-0 items-center gap-2 font-medium text-foreground"
      data-new-thread-fixed={choice.fixed.room}
      ><span class="shrink-0">{t("Nova thread em")}</span><RoomMark
        room={fixedRoom()}
        title={choice.title}
        size="2xs"
      /><span class="truncate">{choice.title}</span></span
    >{:else}<span class="shrink-0 font-medium text-foreground"
      >{t("Nova thread")}</span
    >{#if shortcut}<kbd class={KBD_CLASS}>{shortcut}</kbd>{/if}<span
      class="flex-1"
    ></span>{#if choice.switched}<span
        role="status"
        data-new-thread-switched
        class="hidden items-center gap-1.5 rounded-full bg-brand-purple/15 px-2 py-0.5 text-xs font-medium text-brand-purple-text md:flex"
        ><Icon icon="check" size={12} />{nowIn()}{#if choice.switched.key}<kbd
            class={KBD_CLASS}>{choice.switched.key}</kbd
          >{/if}</span
      >{/if}<span class="shrink-0">{t("em")}</span><RoomPicker
      {choice}
      {mod}
      {t}
      {onpick}
      {onclosed}
    />{/if}
</div>
