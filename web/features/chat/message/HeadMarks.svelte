<script lang="ts">
  import Badge from "../../../lib/studio/Badge.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { ChatBridge, ChatMessage } from "../../../app/chatTypes";
  import BotTag from "../../hooks/BotTag.svelte";
  import { isBot } from "../model";
  /** What the message is, by the author's name. No "agent" pill: the agent's name and color already say it
   *  (Gimenes #4264). */
  let { message, vb }: { message: ChatMessage; vb: ChatBridge } = $props();
</script>

{#if isBot(message)}<BotTag
    label={vb.t("Mensagem enviada por um bot")}
  />{/if}{#if message.tag === "done"}<Badge
    size="sm"
    class="select-none"
    variant="success">{vb.t("entregue")}</Badge
  >{/if}{#if message.kind === "transcript"}<!-- Said aloud in the call (the live transcript), not typed. --><Badge
    size="sm"
    class="select-none"
    variant="muted"
    data-transcript-mark
    ><Icon icon="microphone-01" size={12} />{vb.t("transcrição")}</Badge
  >{/if}
