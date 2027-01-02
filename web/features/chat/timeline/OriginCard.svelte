<script lang="ts">
  import type {
    ChatActions,
    ChatBridge,
    ChatMessage,
  } from "../../../app/chatTypes";
  import type { Room } from "../../../../shared/room";
  import BroadcastCard from "../../broadcasts/BroadcastCard.svelte";
  import Message from "../Message.svelte";
  import OriginFoot from "./OriginFoot.svelte";
  /** The message that started the thread, over its replies. */
  let {
    origin,
    room,
    thread,
    replyCount,
    undoable,
    onundo,
    vb,
    actions,
  }: {
    origin: ChatMessage;
    room: Room;
    thread: string;
    replyCount: number;
    /** You started the thread a moment ago. */
    undoable: boolean;
    onundo: () => void;
    vb: ChatBridge;
    actions: ChatActions;
  } = $props();
</script>

<div
  data-chat-origin
  class="mx-3 mt-3 mb-4 rounded-surface border border-border bg-muted/30"
>
  <Message
    message={origin}
    origin
    typing={room.typing[origin.id]}
    {vb}
    {room}
    {actions}
  />
  <!-- A broadcast's thread (shared/broadcast.ts): what it asks of whom, and its recipient's Feito/Ciente. -->
  <BroadcastCard {room} {thread} {actions} {vb} />
  <OriginFoot
    {origin}
    {room}
    {replyCount}
    {undoable}
    {onundo}
    {vb}
    onopen={actions.navigate}
  />
</div>
