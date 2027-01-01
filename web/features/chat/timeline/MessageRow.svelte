<script lang="ts">
  import type {
    ChatActions,
    ChatBridge,
    ChatMessage,
    ChatOutbox,
  } from "../../../app/chatTypes";
  import type { Room } from "../../../../shared/room";
  import Message from "../Message.svelte";
  import { followed } from "./rows";
  import type { ChatView } from "./view.svelte";
  /** A message in the timeline: what the rows around it and the agents make of it. */
  let {
    message,
    rowKey,
    before,
    next,
    view,
    room,
    vb,
    actions,
    outbox,
  }: {
    message: ChatMessage;
    rowKey: string | number;
    before: ChatMessage | undefined;
    next: ChatMessage | undefined;
    view: ChatView;
    room: Room;
    vb: ChatBridge;
    actions: ChatActions;
    outbox: ChatOutbox | undefined;
  } = $props();
  const fresh = (face: string) => view.presence.isFresh(rowKey, face);
  const sending = (row: ChatMessage | undefined) =>
    row?.outgoing?.status === "sending";
  // Of your messages on their way, only the last one says so.
  const quiet = () => sending(message) && sending(next);
  const previous = () => followed(room, before, message, view.rows.replies);
</script>

<Message
  {message}
  previous={previous()}
  typing={room.typing[message.id]}
  {vb}
  {room}
  {actions}
  footer={view.presence.footers.get(message.id)}
  line={view.presence.hasLine(rowKey)}
  {fresh}
  onpick={view.forwarding.pick}
  chipMotion={view.rows.chips.get(message.id)}
  quiet={quiet()}
  answered={view.rows.answered.has(message.id)}
  liveApps={view.rows.liveApps}
  onretry={outbox?.retry}
  ondiscard={outbox?.discard}
/>
