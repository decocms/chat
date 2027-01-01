<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import type { FieldParts } from "./field.svelte";
  import { micButton, SEND_BUTTON, stopButton } from "./look";
  import type { ChatFieldProps } from "./types";
  /** The mic and send. Phones: they share one cell (#3821). While you dictate the mic is the stop button. */
  let {
    field,
    state,
    sendDisabled,
    t,
  }: Pick<ChatFieldProps, "state" | "sendDisabled" | "t"> & {
    field: FieldParts;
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
      class={stopButton(state.dictating)}
      disabled={field.off || state.refining}
      onpointerdown={field.keepFocus}
      onclick={field.dictation.stop}
      >{#if state.refining}<Spinner size="xs" />{:else}<Icon
          icon="stop-square"
          size={16}
        />{/if}</IconButton
    >{:else if field.recording.recorder}<IconButton
      bind:ref={field.recording.mic}
      size="icon"
      label={t("Gravar mensagem de voz")}
      data-voice-record
      class={micButton(field.settle.still)}
      disabled={field.off}
      onclick={field.recording.press}
      ><Icon icon="microphone-01" size={16} /></IconButton
    >{/if}
  <IconButton
    type="submit"
    variant="default"
    size="icon"
    label={t("Enviar")}
    data-composer-send
    class={SEND_BUTTON}
    disabled={field.off || sendDisabled}
    onmousedown={keepFocus}
    ontouchend={field.tapSend}><Icon icon="arrow-up" size={16} /></IconButton
  >
</div>
