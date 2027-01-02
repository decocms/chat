<script lang="ts">
  import type {
    ChatActions,
    ChatBridge,
    ChatMessage,
  } from "../../../app/chatTypes";
  import MovedLink from "./MovedLink.svelte";
  import { isoTime } from "./time";
  /** A moved message's trace (shared/presenceLine.ts moveText): reply_to is the message, so it keeps its own line with
   *  its link. */
  let {
    message,
    onopen,
    vb,
  }: {
    message: ChatMessage;
    onopen: ChatActions["navigate"];
    vb: ChatBridge;
  } = $props();
</script>

<p
  id={`m${message.id}`}
  data-chat-message={message.id}
  data-presence-line
  data-system-row
  class="m-0 mt-3 px-3 py-1 text-center font-sans text-xs text-muted-foreground [[data-chat-row]:has(>*>[data-system-row])+[data-chat-row]>*>&:first-child]:mt-0"
>
  {message.text}{#if message.reply_to}<MovedLink
      id={message.reply_to}
      thread={message.reply_thread}
      {onopen}
      {vb}
    />{/if}
  <time datetime={isoTime(message.ts)}>{vb.hhmm(message.ts)}</time>
</p>
