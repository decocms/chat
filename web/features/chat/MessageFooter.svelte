<script lang="ts" module>
  import type { ChatActions, ChatBridge } from "../../app/chatTypes";
  import type { MessageFooter, MessageStatus } from "./model";
  type FooterProps = {
    footer: MessageFooter;
    vb: ChatBridge;
    /** "Pedir de novo": replies to the message with "@<agent> retoma isto?" (Message). Resolves false when it did not go. */
    onresume?: (status: MessageStatus) => Promise<boolean>;
    agentSwitch?: ChatActions["agentSwitch"];
    /** Opens the thread that an agent took a message to. */
    onopen?: (thread: string) => void;
    /** The faces (`agent|email`) that came after the first draw: they fade in. */
    fresh?: (face: string) => boolean;
  };
</script>

<script lang="ts">
  import { footerLines, statusKey } from "./footer/footer";
  import PausedLine from "./footer/PausedLine.svelte";
  import ResumeButton from "./footer/ResumeButton.svelte";
  import Seen from "./footer/Seen.svelte";
  import StoppedLine from "./footer/StoppedLine.svelte";
  import WorkingLine from "./footer/WorkingLine.svelte";
  /** Under a message: what the agents do with it, and who saw it. */
  const props: FooterProps = $props();
  const lines = $derived(footerLines(props.vb, props.footer));
  // One try at a time: the button waits for the room's answer; the room's copy of the reply then turns the line to
  // "está fazendo isso" (model.ts resumeStatuses).
  let asking = $state(false);
  async function resume(status: MessageStatus) {
    if (asking || !props.onresume) return;
    asking = true;
    try {
      await props.onresume(status);
    } finally {
      asking = false;
    }
  }
</script>

<div
  data-message-footer
  class={[
    "flex items-center justify-end gap-2 text-xs text-muted-foreground",
    // "Pedir de novo" is never cut: it may take a second line.
    lines.others.length > 0 && "flex-wrap",
  ]}
>
  {#if lines.work}<WorkingLine
      work={lines.work}
      vb={props.vb}
      onopen={props.onopen}
    />{/if}{#if lines.paused[0]}<PausedLine
      status={lines.paused[0]}
      count={lines.paused.length}
      vb={props.vb}
    />{/if}
  {#each lines.others as status (statusKey(status))}
    <StoppedLine {status} vb={props.vb} />
    {#if status.resume && props.onresume}<ResumeButton
        {status}
        {asking}
        vb={props.vb}
        agentSwitch={props.agentSwitch}
        {resume}
      />{/if}
  {/each}
  {#if lines.faces.length}<Seen
      footer={props.footer}
      faces={lines.faces}
      vb={props.vb}
      fresh={props.fresh}
    />{/if}
</div>
