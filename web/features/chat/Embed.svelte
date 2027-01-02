<script lang="ts">
  import type { Attachment } from "../../../shared/room";
  import type { ChatActions, ChatBridge } from "../../app/chatTypes";
  import Button from "../../lib/studio/Button.svelte";
  import type { AppQuestion } from "../apps/consent";
  import { openFileLink } from "./attachments/files";
  import EmbedFrame from "./embed/EmbedFrame.svelte";
  import EmbedQuestion from "./embed/EmbedQuestion.svelte";
  import { createEmbedFrame } from "./embed/frame.svelte";
  type EmbedProps = {
    url: string;
    file: Attachment;
    messageThread: string;
    actions: ChatActions;
    vb: ChatBridge;
  };
  let { url, file, messageThread, actions, vb }: EmbedProps = $props();
  const frame = createEmbedFrame(() => ({ file, messageThread, actions }));
  const question = frame.consent.question;
  /** The file is open beside the chat: the message keeps only its name and links. */
  const compact = $derived(actions.sideFileName === file.name);
  const stop = () => frame.dispose();
  $effect(() => stop);
  const choose = (intent: AppQuestion, answer: boolean) =>
    void frame.consent.choose(intent, answer);
  function openBeside(event: MouseEvent & { currentTarget: HTMLElement }) {
    if (event.currentTarget.isConnected) actions.openSideFile?.(file);
  }
  const open = (event: MouseEvent) => openFileLink(event, file, actions);
</script>

<div data-chat-embed class="w-full space-y-2">
  {#if actions.openSideFile}<header class="flex items-center gap-2 text-sm">
      <b class="min-w-0 flex-1 truncate">{file.name}</b>
      {#if compact}<span class="text-xs text-primary"
          >{vb.t("aberto ao lado")}</span
        >{:else}<Button variant="ghost" onclick={openBeside}
          >{vb.t("Abrir")}</Button
        >{/if}
    </header>{/if}
  <div hidden={compact} class={compact ? "hidden" : "space-y-2"}>
    <EmbedFrame
      {frame}
      title={file.name}
      canRetry={!!actions.mountEmbed}
      {vb}
    />
  </div>
  <a
    href={url}
    onclick={open}
    class="inline-flex items-center gap-1 rounded-control text-xs text-foreground underline decoration-current/35 underline-offset-4 hover:decoration-current focus-visible:outline-2 focus-visible:outline-ring"
    >{vb.t("Abrir em tela cheia")} ↗</a
  >
  {#if frame.clipped}<p class="m-0 text-xs text-muted-foreground">
      {file.name}
    </p>{/if}
  <div hidden={compact} class={compact ? "hidden" : undefined}>
    {#if question.current}{#key question.current}<EmbedQuestion
          question={question.current}
          {choose}
          {vb}
        />{/key}{/if}
  </div>
</div>
