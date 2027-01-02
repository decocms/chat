<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import { RESUME_TRIES, type MessageStatus } from "../model";
  import { onText, stoppedText, waitingText } from "./footer";
  /** An agent that waits for somebody, or that stopped. */
  let { status, vb }: { status: MessageStatus; vb: ChatBridge } = $props();
  const waiting = $derived(waitingText(vb, status));
</script>

<span
  data-ack-state={status.kind}
  class={status.kind === "waiting"
    ? "min-w-0 truncate"
    : "whitespace-pre-wrap break-words"}
  title={status.kind === "waiting" ? waiting : undefined}
>
  {#if status.kind === "waiting"}⏳ {waiting}
  {:else}– {stoppedText(vb, status)}{/if}{onText(vb, status)}
  {#if status.resume && status.resume.tries >= RESUME_TRIES}
    · <span data-resume-unanswered>{vb.t("sem resposta")}</span
    >{:else if status.kind !== "waiting"}
    · <time title={vb.dateTime?.(status.ack.ts)}>{vb.ago(status.ack.ts)}</time
    >{/if}
</span>
