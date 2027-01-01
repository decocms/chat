<script lang="ts">
  import type { Attachment } from "../../../shared/room";
  import type { ChatActions, ChatBridge } from "../../app/chatTypes";
  import Button from "../../lib/studio/Button.svelte";
  import type { AppQuestion } from "../apps/consent";
  import { openFileLink } from "./attachments/files";
  import EmbedFrame from "./embed/EmbedFrame.svelte";
  import { createEmbedFrame } from "./embed/frame.svelte";
  import type { SetQuestion } from "./embed/questions";
  type EmbedProps = {
    url: string;
    file: Attachment;
    messageThread: string;
    actions: ChatActions;
    /** What this app asks now: the message draws it. */
    setQuestion: SetQuestion;
    vb: ChatBridge;
  };
  let { url, file, messageThread, actions, setQuestion, vb }: EmbedProps =
    $props();
  const frame = createEmbedFrame(() => ({ file, messageThread, actions }));
  const question = frame.consent.question;
  /** The file is open beside the chat: the message keeps only its name and links. */
  const compact = $derived(actions.sideFileName === file.name);
  const stop = () => {
    frame.dispose();
    setQuestion(file.id, null);
  };
  $effect(() => stop);
  let box: HTMLElement;
  const app = () => box.querySelector("iframe");
  /** The person is in this app: it has the focus, and they did not scroll away from it since. */
  function here() {
    const framed = app();
    if (!framed || document.activeElement !== framed) return false;
    const at = framed.getBoundingClientRect(),
      chat = framed.closest("[data-room-chat]")?.getBoundingClientRect();
    return !chat || (at.bottom > chat.top && at.top < chat.bottom);
  }
  function choose(intent: AppQuestion, answer: boolean) {
    // The pressed button goes with the question: a focus that was on it goes back to the app.
    const inQuestion = !!document.activeElement?.closest("[data-app-question]");
    if (frame.consent.choose(intent, answer) && inQuestion)
      app()?.focus({ preventScroll: true });
  }
  $effect(() => {
    const { id, name } = file,
      open = compact ? null : $question;
    setQuestion(id, open && { fileId: id, name, question: open, choose, here });
  });
  function openBeside(event: MouseEvent & { currentTarget: HTMLElement }) {
    if (event.currentTarget.isConnected) actions.openSideFile?.(file);
  }
  const open = (event: MouseEvent) => openFileLink(event, file, actions);
</script>

<div bind:this={box} data-chat-embed class="w-full space-y-2">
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
    <!-- The message draws the question, under its fold. This is the word to a screen reader: the focus stays in the
         app. -->
    <p role="status" class="sr-only">
      {#if $question}{vb.t("Este app quer {what}, como você:", {
          what: $question.what,
        })}
        {$question.detail}{/if}
    </p>
  </div>
</div>
