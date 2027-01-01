<script lang="ts">
  import type { Room } from "../../../../shared/room";
  import type { ChatBridge } from "../../../app/chatTypes";
  import AttachmentCards from "../AttachmentCards.svelte";
  import type { ComposerEntry, ComposerState } from "../drafts";
  import { FilePreviews } from "./previews.svelte";
  import QuoteChip from "./QuoteChip.svelte";
  import ReplyQuote from "./ReplyQuote.svelte";
  /** What the draft has besides its text, over the field: the message it answers, the passages and the files. */
  const props: {
    entry: ComposerEntry;
    draft: ComposerState;
    room: Room;
    vb: ChatBridge;
    /** The slot's row says what the draft answers. */
    answering: boolean;
    resting: boolean;
    /** A press can act now. */
    allowed: (event: Event) => boolean;
  } = $props();
  const files = new FilePreviews({
    get roomId() {
      return props.room.id;
    },
    get attachments() {
      return props.draft.attachments;
    },
  });
  const dropReply = (event: Event) => {
    if (props.allowed(event)) props.entry.clearReply();
  };
  const removeQuote = (index: number, event: Event) => {
    if (props.allowed(event)) props.entry.removeQuote(index);
  };
  const removeFile = (id: number, event: Event) => {
    if (props.allowed(event)) props.entry.removeFile(id);
  };
  const retryFile = (id: number, event: Event) => {
    if (props.allowed(event)) props.entry.retryUpload(id);
  };
</script>

{#if !props.resting}{#if props.draft.replyId && !props.answering}<ReplyQuote
      replyId={props.draft.replyId}
      room={props.room}
      thread={props.entry.scope.thread}
      vb={props.vb}
      oncancel={dropReply}
    />{/if}
  {#if props.draft.quotes.length}<div
      data-composer-quotes
      class="flex flex-wrap gap-1.5 px-2 pt-2"
    >
      {#each props.draft.quotes as quote, index (quote.text)}<QuoteChip
          {quote}
          {index}
          t={props.vb.t}
          onremove={removeQuote}
        />{/each}
    </div>{/if}
  <AttachmentCards
    items={props.draft.attachments}
    preview={files.of}
    t={props.vb.t}
    onremove={removeFile}
    onretry={retryFile}
  />{/if}
