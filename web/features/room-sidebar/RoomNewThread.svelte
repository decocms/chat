<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import type { RequestRoomCommand } from "../../app/roomConnection";
  import { openNewThread } from "../app-navigation/newThreadLauncher";
  /**
   * The + of a room's top bar (version B; Gimenes, deco.chat df22340d msg 4765): "Nova thread" in this room. It opens
   * the app's one NewThreadLauncher with the room fixed (no room picker): the room's own commands make the thread
   * (`epic`, then `msg` in it; newThread.ts startThread) and it opens in the room.
   */
  let {
    room,
    title,
    request,
    onopen,
    t,
  }: {
    room: string;
    title: string;
    request: RequestRoomCommand;
    onopen: (thread: string) => void;
    t: (pt: string, vars?: Record<string, string | number>) => string;
  } = $props();
</script>

<IconButton
  size="icon-xs"
  tooltipSide="bottom"
  label={t("Nova thread")}
  aria-haspopup="dialog"
  data-room-new-thread-open
  onclick={() =>
    openNewThread({ mode: "room", room, title, run: request, onopen })}
  ><Icon icon="plus" /></IconButton
>
