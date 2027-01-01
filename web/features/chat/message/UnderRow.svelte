<script lang="ts">
  import MessageFooter from "../MessageFooter.svelte";
  import MessageReactions from "../MessageReactions.svelte";
  import { footerPlace, onlyFaces } from "./look";
  import type { MessageView } from "./message.svelte";
  import SendFailed from "./SendFailed.svelte";
  import type { MessageProps } from "./types";
  /** One bar under the message (Gui #2761): reactions on the left, acks and seen on the right. When there is something
   *  in it (chips or acks) and, also empty, where presenceLine.ts keeps its place, so nothing moves when a face or a
   *  status comes: the quick reactions are in the hover toolbar, with reply (Valls), so a hover adds nothing under a
   *  message and covers nothing below it. Under text, no margin: the line's own 4px leading is the whole gap, so the
   *  chips hug their message and the gap to the next one comes after them (Gimenes). Under an image or a question's
   *  choices (or any card), 8px (mt-2), so the chips do not touch them. Not selectable: copying a conversation takes the
   *  messages, not ✓ ⏳ ✻ and the reaction chips (Gimenes #3622). */
  const { view, ...props }: MessageProps & { view: MessageView } = $props();
  const facesOnly = () => !view.reacted && onlyFaces(props.footer);
  const outgoing = () => view.outgoing;
  const sending = () => outgoing()?.status === "sending" && !props.quiet;
  const openThread = (thread: string) =>
    props.actions.navigateRich?.({ kind: "thread", id: thread });
</script>

<div
  data-reaction-row={props.message.id}
  data-faces-only={facesOnly() || undefined}
  class={[
    "flex min-h-6 flex-wrap items-center justify-between gap-x-3 select-none",
    // A media block at the end of a body sits inside the fold wrapper.
    "[[data-message-fold]:has(>[data-message-fold-content]>:is([data-message-attachments],[data-interactive-state]):last-child)+&]:mt-2",
    // Right under a thread card it keeps a gap instead of pulling up into it (Gimenes #5477).
    "[[data-thread-card]+&]:mt-1.5",
    // Faces only: the same 24px row, the faces right-aligned on the same middle line as chips would be.
    facesOnly() && "justify-end",
  ]}
>
  {#if outgoing()?.status === "failed"}<SendFailed
      outgoing={outgoing()!}
      vb={props.vb}
      onretry={props.onretry}
      ondiscard={props.ondiscard}
    />{/if}
  <!-- The chips and their 🙂 only once there is a reaction: a row with only acks or "seen" offers none (the hover
         bar's 🙂 reacts first). -->
  {#if view.reactable && view.reacted && !outgoing()}<MessageReactions
      message={props.message}
      roomId={props.room.id}
      me={props.room.me}
      motions={props.chipMotion}
      left={view.left}
      onleft={view.leave}
      actions={props.actions}
      vb={props.vb}
    />{/if}
  {#if sending()}<!-- "enviando…" is on the line, so the room's copy (the same row) moves nothing when it takes its
           place. -->
    <span
      data-outgoing-status="sending"
      role="status"
      class="pointer-events-none ml-auto text-xs text-muted-foreground"
      >{props.vb.t("enviando…")}</span
    >{/if}
  {#if props.footer}<div class={footerPlace(props.footer, !!outgoing())}>
      <MessageFooter
        footer={props.footer}
        vb={props.vb}
        fresh={props.fresh}
        onopen={openThread}
        onresume={view.askAgain}
        agentSwitch={props.actions.agentSwitch}
      />
    </div>{/if}
</div>
