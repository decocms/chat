<script lang="ts">
  import type {
    ChatActions,
    ChatBridge,
    ChatMessage,
    ChatOutbox,
  } from "../../../app/chatTypes";
  import type { Room } from "../../../../shared/room";
  import { askDone } from "../../composer/asks";
  import AskLine from "../AskLine.svelte";
  import AskRun from "../AskRun.svelte";
  import CallLine from "../CallLine.svelte";
  import MessageRow from "./MessageRow.svelte";
  import MovedLine from "./MovedLine.svelte";
  import SystemRow from "./SystemRow.svelte";
  import type { ChatView } from "./view.svelte";
  /** A row is a message or one small line: answered questions, system lines, a call, a moved message's trace. */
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
  const answer = () => askDone(room, message, view.rows.replies);
  const done = $derived.by(answer);
</script>

{#if message.approvals}<AskRun
    rows={message.approvals}
    {room}
    replies={view.rows.replies}
    {vb}
  />{:else if message.system}<SystemRow
    id={message.id}
    lines={message.system}
    {view}
    {room}
    {vb}
    {actions}
  />{:else if done}<AskLine
    {message}
    {done}
    {vb}
  />{:else if message.tag === "call"}<CallLine
    {message}
    {room}
    {vb}
  />{:else if message.tag !== "presence"}<MessageRow
    {message}
    {rowKey}
    {before}
    {next}
    {view}
    {room}
    {vb}
    {actions}
    {outbox}
  />{:else if message.text}<MovedLine
    {message}
    onopen={actions.navigate}
    {vb}
  />{/if}
