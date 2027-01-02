<script lang="ts">
  import { isCallNote } from "../../../../shared/call";
  import { isBot } from "../model";
  import AuthorCard from "./AuthorCard.svelte";
  import ChatMark from "./ChatMark.svelte";
  import HeadMarks from "./HeadMarks.svelte";
  import { authorName, chatMark, nameColor, sentVia, timestamp } from "./look";
  import type { MessageScene } from "./types";
  /** The author's name, what the message is, its time and the app that sent it. */
  let { message, room, actions, vb }: MessageScene = $props();
  const via = $derived(sentVia(message, vb));
  const color = () =>
    isBot(message) ? "text-foreground" : nameColor(message, "text-foreground");
</script>

{#snippet name()}<span
    data-message-author
    class={[
      // The name is as big as the message under it; only the weight differs.
      "text-[0.875rem] leading-5 font-semibold max-md:text-[1.0625rem] max-md:leading-6",
      color(),
    ]}>{authorName(room.id, message, vb)}</span
  >{/snippet}
<div
  data-message-head
  class="-mb-0.5 flex min-h-5 flex-wrap items-center gap-x-2 text-xs text-muted-foreground max-md:text-sm"
>
  {#if isCallNote(message)}{@render name()}{:else}<AuthorCard
      {message}
      {room}
      {actions}
      {vb}>{@render name()}</AuthorCard
    >{/if}<HeadMarks {message} {vb} /><time title={timestamp(message, vb)}
    >{vb.hhmm(message.ts)}</time
  ><ChatMark
    mark={chatMark(room.id, message)}
    {vb}
  />{#if via}<!-- Next to the time, and cut when that line is too short (whole in its tooltip). On a phone it is its own line under
         the name, without the dot: next to the time, an agent's app and model did not fit at 390 px and wrapped with the
         dot first. --><span
      data-sent-via
      title={via}
      class="-ml-1 min-w-0 grow basis-0 truncate select-none max-md:ml-0 max-md:basis-full"
      ><span class="max-md:hidden">·</span> {via}</span
    >{/if}
</div>
