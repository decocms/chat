<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import type { VoiceIssue } from "../voice/recorder";
  import ChatField from "./ChatField.svelte";
  import ComposerMenuItems from "./ComposerMenuItems.svelte";
  import ComposerSlot from "./ComposerSlot.svelte";
  import { hasContent, uploads } from "./form/draft";
  import DraftParts from "./form/DraftParts.svelte";
  import { sayVoiceIssue } from "./form/errors.svelte";
  import { FormParts } from "./form/form.svelte";
  import FormNotes from "./form/FormNotes.svelte";
  import { formClass } from "./form/look";
  import SuggestionList from "./form/SuggestionList.svelte";
  import WaitLine from "./form/WaitLine.svelte";
  import OrphanDrafts from "./OrphanDrafts.svelte";
  import PollCreateDialog from "./PollCreateDialog.svelte";
  import { COMPOSER_CLOSE } from "./shape";
  import type { ComposerProps } from "./types";
  import { typingLine } from "./typing";
  import TypingLine from "./TypingLine.svelte";
  /** The box of a thread, its draft and what you do with it (form/form.svelte.ts). It is made again for each thread. */
  const props: ComposerProps = $props();
  const uid = $props.id();
  const entry = props.drafts.entry({
    account: props.room.me,
    roomId: props.room.id,
    thread: props.thread,
  });
  const { state: draft, keptVoice, outbox: unsent } = entry;
  const form = new FormParts({
    props,
    entry,
    get draft() {
      return $draft;
    },
  });
  const { field, gate, suggest, voice } = form;
  const t: ComposerProps["vb"]["t"] = (text, vars) => props.vb.t(text, vars);
  const typing = () => typingLine(props.typing ?? [], props.vb.t);
  const sendsVoice = () =>
    !!props.onvoiceback && $unsent.some((item) => item.voice);
  const notice = () =>
    form.resting && form.draft.notice !== "sent" ? "" : form.draft.notice;
  let files = $state.raw<HTMLInputElement | null>(null);
  const pickFiles = () => files?.click();
  function addPicked(event: Event & { currentTarget: HTMLInputElement }) {
    if (!gate.open(event)) return;
    entry.addFiles([...(event.currentTarget.files || [])]);
    event.currentTarget.value = "";
  }
  const keepFocus = (event: Event) => event.preventDefault();
  const closeForm = () => props.rest?.close();
  const canSend = () => gate.open();
  const signPerson = () => form.sign("@");
  const signRoom = () => form.sign("#");
  const sayIssue = (issue: VoiceIssue) => sayVoiceIssue(issue, props.vb.t);
</script>

<section
  bind:this={gate.root}
  data-composer
  data-composer-rest={form.resting ? "" : undefined}
  hidden={props.hidden}
  class={formClass(props)}
>
  {#if props.rest && !props.rest.docked && !form.resting && !props.hidden}<IconButton
      label={t("Fechar a caixa de mensagem")}
      size="icon"
      data-composer-close
      class={COMPOSER_CLOSE}
      onpointerdown={keepFocus}
      onclick={closeForm}><Icon icon="chevron-down" size={22} /></IconButton
    >{/if}
  {#if form.drop.over}<div
      role="status"
      class="rounded-control border-2 border-dashed border-primary bg-primary/10 p-4 text-center"
    >
      {t("Anexar arquivo")}
    </div>{/if}
  {#if suggest.count}<SuggestionList
      {suggest}
      {uid}
      place={props.suggestions ?? "field"}
      vb={props.vb}
      room={props.room.id}
    />{:else if typing()}<TypingLine text={typing()} />{/if}
  {#if field.refining || field.waiting}<WaitLine
      data-composer-transcribing=""
      text={props.vb.locale?.startsWith("en")
        ? "Refining transcription…"
        : "Refinando transcrição…"}
    />{/if}
  {#if sendsVoice()}<WaitLine
      data-voice-sending
      text={t("Enviando mensagem de voz…")}
    />{/if}
  <ChatField
    bind:this={field.chat}
    resting={form.resting}
    settles={!!props.rest}
    dock={!!props.rest}
    onvoicestate={props.rest?.onvoice}
    account={props.room.me}
    bind:textarea={field.textarea}
    bind:caret={field.caret}
    bind:selectionEnd={field.selectionEnd}
    bind:dictating={field.dictating}
    bind:refining={field.refining}
    bind:waiting={field.waiting}
    bind:voiceIssue={field.voiceIssue}
    value={form.draft.text}
    revision={form.draft.revision}
    onedit={form.edit}
    oninputtext={suggest.typed}
    onblurfield={form.leave}
    onsubmit={form.send.now}
    onkeydown={form.keydown}
    mention={form.chips.mention}
    links={form.chips.links}
    t={props.vb.t}
    locale={props.vb.locale || "pt-BR"}
    id="input"
    label={t("Mensagem…")}
    placeholder={props.placeholder ?? t("Mensagem…")}
    disabled={!gate.allowed || props.hidden}
    enabled={canSend}
    ready={hasContent(form.draft)}
    sendDisabled={!hasContent(form.draft) || uploads(form.draft)}
    speechFactory={voice.speech}
    captureFactory={voice.capture}
    transcribe={voice.transcribe}
    recordFactory={voice.record}
    onvoice={voice.send}
    keptVoice={$keptVoice}
    onkeepvoice={voice.keep}
    onrecordissue={sayIssue}
    inputProps={{
      "aria-autocomplete": "list",
      "aria-controls": suggest.count ? `${uid}-mentions` : undefined,
      "aria-activedescendant": suggest.count
        ? `${uid}-mention-${suggest.selected}`
        : undefined,
      onfocus: suggest.stay,
    }}
  >
    {#snippet above()}
      <ComposerSlot
        t={props.vb.t}
        needs={props.needs}
        card={props.card}
        covered={props.covered}
      />
      <DraftParts
        {entry}
        draft={form.draft}
        room={props.room}
        vb={props.vb}
        answering={!!props.answering}
        resting={form.resting}
        allowed={gate.open}
      />
    {/snippet}
    {#snippet menu(close, _trigger, dictate)}<ComposerMenuItems
        t={props.vb.t}
        {close}
        allowed={gate.open}
        onattach={pickFiles}
        ondictate={dictate}
        onmention={signPerson}
        onroom={signRoom}
        onpoll={form.poll.show}
        schedule={form.send.menu}
      />{/snippet}
  </ChatField>
  {@render props.rest?.tabs?.()}
  <input
    bind:this={files}
    type="file"
    class="hidden"
    multiple
    hidden
    aria-label={t("Anexar arquivo")}
    onchange={addPicked}
  />
  <FormNotes
    asFile={form.send.asFile && !form.resting}
    notice={notice()}
    dictating={field.dictating}
    {t}
  />
  {#if !form.resting}<OrphanDrafts
      room={props.room}
      drafts={props.drafts}
      vb={props.vb}
    />{/if}
  <PollCreateDialog form={entry} t={props.vb.t} bind:open={form.poll.open} />
</section>
