<script lang="ts">
  import { isCallNote } from "../../../../shared/call";
  import { messageById } from "../../../../shared/replica/privacy";
  import { quoteSnippet } from "../model";
  import { authorName, nameColor } from "./look";
  import QuoteFace from "./QuoteFace.svelte";
  import type { MessageScene } from "./types";
  /** The message it answers, one line above the header (like Discord): a spine from the avatar curls up into a small
   *  picture, the author and the start of their message; a click jumps there. */
  let {
    replyTo,
    message,
    room,
    actions,
    vb,
  }: MessageScene & { replyTo: number } = $props();
  const uid = $props.id();
  const quote = $derived(messageById(room, replyTo));
  const jump = () =>
    actions.navigate(replyTo, quote?.thread ?? message.reply_thread);
</script>

<button
  type="button"
  aria-labelledby="{uid}-who {uid}-what"
  data-quote={replyTo}
  title={vb.t("Ver a mensagem respondida")}
  class="group/quote relative mb-1 flex h-[22px] w-full min-w-0 cursor-pointer items-center gap-1 border-0 bg-transparent p-0 pl-14 text-left font-sans text-sm leading-[18px] text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
  onclick={jump}
>
  <span
    aria-hidden="true"
    class="pointer-events-none absolute top-1/2 -bottom-1 left-[19px] w-[29px] rounded-tl-md border-t-2 border-l-2 border-solid border-r-0 border-b-0 border-muted-foreground/35"
  ></span>
  {#if quote}<QuoteFace {quote} roomId={room.id} {vb} /><span
      id="{uid}-who"
      class={["shrink-0 font-medium", nameColor(quote, "text-foreground/80")]}
      >{isCallNote(quote) ? "" : "@"}{authorName(room.id, quote, vb)}</span
    ><span
      id="{uid}-what"
      class="min-w-0 truncate group-hover/quote:text-foreground"
      >{quoteSnippet(quote, vb, vb.t("votação"))}</span
    >{:else}<span id="{uid}-what" class="truncate italic"
      >{vb.t("mensagem anterior")}</span
    >{/if}
</button>
