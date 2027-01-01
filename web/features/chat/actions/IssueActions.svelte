<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import TooltipProvider from "../../../lib/studio/TooltipProvider.svelte";
  import type {
    ChatActions,
    ChatBridge,
    ChatMessage,
  } from "../../../app/chatTypes";
  import CopyIssue from "./CopyIssue.svelte";
  import { createMessageCopy } from "./copy.svelte";
  /** Reply and copy under one issue of a run: they stay in the flow, always shown. */
  const props: {
    message: ChatMessage;
    roomId: string;
    actions: ChatActions;
    vb: ChatBridge;
  } = $props();
  const copy = createMessageCopy(() => props);
  const copied = () => copy.copied === "text";
  const reply = () => props.actions.reply(props.message.id);
</script>

<div data-message-actions class="flex flex-wrap items-center gap-1">
  <div data-message-toolbar class="flex items-center gap-0.5">
    <TooltipProvider>
      <IconButton
        label={props.vb.t("Responder a esta mensagem")}
        data-reply={props.message.id}
        onclick={reply}><Icon icon="reverse-left" size={16} /></IconButton
      >
      <IconButton
        label={copied()
          ? props.vb.t("Copiado")
          : props.vb.t("Copiar o texto desta mensagem")}
        data-copy={props.message.id}
        onclick={copy.text}
        ><Icon icon={copied() ? "check" : "copy-01"} size={16} /></IconButton
      >
    </TooltipProvider>
  </div>
  {#if copied()}<span role="status" class="text-xs text-muted-foreground"
      >{props.vb.t("Copiado")}</span
    >{/if}
  {#if copy.issue}<div class="contents">
      <CopyIssue {copy} vb={props.vb} />
    </div>{/if}
</div>
