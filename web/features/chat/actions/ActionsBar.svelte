<script lang="ts">
  import { cn } from "../../../lib/studio/cn";
  import TooltipProvider from "../../../lib/studio/TooltipProvider.svelte";
  import type { ChatBridge, ChatMessage } from "../../../app/chatTypes";
  import ActionButton from "./ActionButton.svelte";
  import ActionsMenu from "./ActionsMenu.svelte";
  import BarReactions from "./BarReactions.svelte";
  import type { MessageActing } from "./controller.svelte";
  /** The hover toolbar: on the name row of a message that has one (the row is short), else just above the message, over
   *  the one before it, never over the text you point at. Only the main actions (Valls): on your message reply, edit,
   *  forward, thread; on someone else's reply, forward, copy. Every other action is in ⋯. */
  let {
    acting,
    message,
    canReact,
    me,
    vb,
  }: {
    acting: MessageActing;
    message: ChatMessage;
    canReact: boolean;
    me: string;
    vb: ChatBridge;
  } = $props();
  const held = () => acting.menuOpen || acting.picking;
</script>

<div
  data-message-toolbar
  class={cn(
    "flex items-center gap-0.5",
    "pointer-events-none absolute -top-3 right-3 z-10 in-data-continuous:-top-8 origin-top-right translate-y-0.5 scale-[.98] rounded-full bg-card p-1 opacity-0 shadow-[var(--vb-shadow-edge),0_2px_8px_rgb(0_0_0/0.06)] transition-[opacity,translate,scale] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover:pointer-events-auto group-hover:translate-y-0 group-hover:scale-100 group-hover:opacity-100 group-has-focus-visible:pointer-events-auto group-has-focus-visible:translate-y-0 group-has-focus-visible:scale-100 group-has-focus-visible:opacity-100 motion-reduce:transition-none pointer-coarse:hidden",
    held()
      ? "pointer-events-auto translate-y-0 scale-100 opacity-100"
      : // While the seen popover under the message is open, it is the one thing over the message: the bar steps away
        // instead of peeking out from under it (Valls). The same while chat's summary triages one row at a time
        // (SmartBrief): its keys and its card are the focus.
        "group-has-[[data-readers-popover]]:pointer-events-none! group-has-[[data-readers-popover]]:opacity-0! group-has-[[data-triage]]:pointer-events-none! group-has-[[data-triage]]:opacity-0!",
  )}
>
  <TooltipProvider>
    {#if canReact}<BarReactions {acting} {message} {me} {vb} />{/if}
    {#each acting.bar as action (action.key)}<ActionButton {action} />{/each}
    {#if acting.groups.length}<ActionsMenu
        {acting}
        messageId={message.id}
        {vb}
      />{/if}
  </TooltipProvider>
</div>
