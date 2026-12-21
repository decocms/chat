<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import type { RequestRoomCommand } from "../../app/roomConnection";
  import type { Room } from "../../../shared/room";
  import { openNewThread } from "../app-navigation/newThreadLauncher";
  import Button from "../../lib/studio/Button.svelte";
  import { HOME_FAB, HOME_FAB_BUTTON, HOME_FAB_OVER_TABS } from "../home/shape";
  /**
   * The + of a room's top bar (version B; Gimenes, deco.chat df22340d msg 4765): "Nova thread" in this room. It opens
   * the app's one NewThreadLauncher with the room fixed (no room picker): the room's own commands make the thread
   * (`epic`, then `msg` in it; newThread.ts startThread) and it opens in the room. On a phone (`fab`) it is the phone
   * home's floating + (its shapes, home/shape.ts) over the foot bar (Gimenes, df22340d msg 5184).
   */
  let {
    room,
    title,
    known,
    request,
    onopen,
    t,
    fab = false,
  }: {
    room: string;
    title: string;
    /** The open room: the launcher's composer reads it (members, names) with no read of its own. */
    known?: Room;
    request: RequestRoomCommand;
    onopen: (thread: string) => void;
    t: (pt: string, vars?: Record<string, string | number>) => string;
    fab?: boolean;
  } = $props();
  const start = () =>
    openNewThread({ mode: "room", room, title, known, run: request, onopen });
</script>

{#if fab}<div data-room-fab class={[HOME_FAB, HOME_FAB_OVER_TABS]}>
    <Button
      aria-label={t("Nova thread")}
      aria-haspopup="dialog"
      data-room-new-thread-open
      class={HOME_FAB_BUTTON}
      onclick={start}><Icon icon="plus" class="size-6" /></Button
    >
  </div>{:else}<IconButton
    size="icon-xs"
    tooltipSide="bottom"
    label={t("Nova thread")}
    aria-haspopup="dialog"
    data-room-new-thread-open
    onclick={start}><Icon icon="plus" /></IconButton
  >{/if}
