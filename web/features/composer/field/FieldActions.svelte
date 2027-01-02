<script lang="ts">
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import type { FieldParts } from "./field.svelte";
  import FieldIcon from "./FieldIcon.svelte";
  import { micButton, sendButton, stopButton } from "./look";
  import type { ChatFieldProps } from "./types";
  /** The mic and send. Phones: they share one cell (#3821). While you dictate the mic is the stop button. */
  let {
    field,
    pill,
    state,
    sendDisabled,
    t,
  }: Pick<ChatFieldProps, "state" | "sendDisabled" | "t"> & {
    field: FieldParts;
    /** The field is in the phone's pill. */
    pill: boolean;
  } = $props();
  const keepFocus = (event: Event) => event.preventDefault();
</script>

<div
  class="flex items-end gap-0.5 max-md:grid max-md:gap-0 max-md:*:col-start-1 max-md:*:row-start-1"
>
  {#if state.dictating || state.refining}<IconButton
      size="icon"
      aria-busy={state.refining || undefined}
      label={t("Parar de ditar")}
      aria-pressed={state.dictating}
      data-composer-dictate-stop
      class={stopButton(state.dictating, pill)}
      disabled={field.off || state.refining}
      onpointerdown={field.keepFocus}
      onclick={field.dictation.stop}
      >{#if state.refining}<Spinner size="xs" />{:else}<FieldIcon
          icon="stop-square"
          {pill}
        />{/if}</IconButton
    >{:else if field.recording.recorder}<IconButton
      bind:ref={field.recording.mic}
      size="icon"
      label={t("Gravar mensagem de voz")}
      data-voice-record
      class={micButton(field.settle.still, pill)}
      disabled={field.off}
      onclick={field.recording.press}
      ><FieldIcon icon="microphone-01" {pill} /></IconButton
    >{/if}
  <IconButton
    type="submit"
    variant="default"
    size="icon"
    label={t("Enviar")}
    data-composer-send
    class={sendButton(pill, !field.recording.recorder)}
    disabled={field.off || sendDisabled}
    onmousedown={keepFocus}
    ontouchend={field.tapSend}><FieldIcon icon="arrow-up" {pill} /></IconButton
  >
</div>
