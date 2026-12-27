<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import type { RequestRoomCommand } from "../../app/roomConnection";
  import type { Room } from "../../../shared/room";
  import { openNewThread } from "../app-navigation/newThreadLauncher";
  /**
   * The + of a room's top bar (version B; Gimenes, deco.chat df22340d msg 4765): "Nova thread" in this room. It opens
   * the app's one NewThreadLauncher with the room fixed (no room picker): the room's own commands make the thread
   * (`epic`, then `msg` in it; newThread.ts startThread) and it opens in the room. On a phone, the room header carries the action.
   */
  let {
    room,
    title,
    known,
    request,
    onopen,
    t,
    header = false,
  }: {
    room: string;
    title: string;
    /** The open room: the launcher's composer reads it (members, names) with no read of its own. */
    known?: Room;
    request: RequestRoomCommand;
    onopen: (thread: string) => void;
    t: (pt: string, vars?: Record<string, string | number>) => string;
    header?: boolean;
  } = $props();
  const start = () =>
    openNewThread({ mode: "room", room, title, known, run: request, onopen });
</script>

<IconButton
  size={header ? "icon" : "icon-xs"}
  tooltipSide="bottom"
  label={t("Nova thread")}
  aria-haspopup="dialog"
  data-room-new-thread-open
  class={header
    ? "shrink-0 rounded-full bg-primary text-primary-foreground hover:bg-primary/90 md:hidden"
    : undefined}
  onclick={start}
  ><Icon icon="plus" size={header ? 20 : undefined} /></IconButton
>
