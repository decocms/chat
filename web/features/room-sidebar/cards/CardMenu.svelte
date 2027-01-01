<script lang="ts">
  import type { Room } from "../../../../shared/room";
  import { canKillThread } from "../../../../shared/threadKill";
  import type { ChatActions, ChatBridge } from "../../../app/chatTypes";
  import type { MenuPoint } from "../../app-navigation/roomMenuTrigger";
  import { canRenameThread } from "../threadActions";
  import ThreadMenu from "../ThreadMenu.svelte";
  /** A card's menu: a right-click, a long press or Shift+F10 on the card, like a thread row in the sidebar. */
  let {
    epic,
    room,
    point,
    seenId,
    port,
    vb,
    onclose,
    onrename,
  }: {
    epic: Room["epics"][number];
    room: Room;
    point: MenuPoint;
    /** The thread's last message when the menu opened. */
    seenId: number;
    port: NonNullable<ChatActions["threadMenu"]>;
    vb: Pick<ChatBridge, "t">;
    onclose: () => void;
    /** Opens the rename dialog. */
    onrename: (epic: Room["epics"][number]) => void;
  } = $props();
  const canRename = () => port.rename && canRenameThread(room, epic.id);
  const canDismiss = () =>
    !epic.done &&
    room.members.includes(room.me) &&
    !room.dismissedThreads?.includes(epic.id);
  const copy = () => port.copy(epic.id);
  const rename = () => onrename(epic);
  const read = (value: boolean) => port.markRead?.(epic.id, value);
  const dismiss = () => port.dismiss(epic.id, seenId);
  const kill = () => port.kill(epic.id);
</script>

<ThreadMenu
  {epic}
  {point}
  t={vb.t}
  {onclose}
  oncopy={copy}
  onrename={canRename() ? rename : undefined}
  unread={port.unread?.(epic.id) ?? false}
  onread={port.markRead ? read : undefined}
  ondismiss={canDismiss() ? dismiss : undefined}
  onkill={canKillThread(epic, room.me) ? kill : undefined}
/>
