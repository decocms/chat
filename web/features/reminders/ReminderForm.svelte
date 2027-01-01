<script lang="ts">
  import type { PanelBridge } from "../../app/panels";
  import Button from "../../lib/studio/Button.svelte";
  import Card from "../../lib/studio/Card.svelte";
  import Input from "../../lib/studio/Input.svelte";
  import Label from "../../lib/studio/Label.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import Textarea from "../../lib/studio/Textarea.svelte";
  import type { ReminderDraft, RemindersSession } from "./session";
  import { issueText } from "./words";

  /** The form of a new reminder, or of the file of one. The panel saves it and moves the focus. */
  let {
    session,
    draft,
    vb,
    onsave,
    oncancel,
    textInput = $bindable(null),
  }: {
    session: RemindersSession;
    draft: ReminderDraft;
    vb: PanelBridge;
    onsave: () => void;
    oncancel: () => void;
    textInput?: HTMLTextAreaElement | null;
  } = $props();
  const ids = $props.id();
  const view = $derived(session.state.current);
  function submit(event: SubmitEvent) {
    event.preventDefault();
    onsave();
  }
  function editName(event: { currentTarget: HTMLInputElement }) {
    session.edit({ name: event.currentTarget.value });
  }
  function editText(event: { currentTarget: HTMLTextAreaElement }) {
    session.edit({ text: event.currentTarget.value });
  }
</script>

<Card>
  <form id="remForm" class="space-y-4" onsubmit={submit}>
    <div class="space-y-2">
      <Label for={`${ids}-name`}>{vb.t("Nome")}</Label><Input
        id={`${ids}-name`}
        name="name"
        maxlength={60}
        required
        readonly={draft.fixed}
        value={draft.name}
        oninput={editName}
        placeholder={vb.t("nome, ex.: relatorio-diario")}
      />
    </div>
    <div class="space-y-2">
      <Label for={`${ids}-text`}>{vb.t("Texto do lembrete")}</Label><Textarea
        id={`${ids}-text`}
        bind:ref={textInput}
        name="text"
        required
        value={draft.text}
        oninput={editText}
        placeholder={vb.t(
          "Diga quando e o quê. Ex.: Todo dia às 8h: puxe os números de ontem e poste aqui o que mudou.",
        )}
      />
    </div>
    {#if view.issue}<p
        id="remErr"
        role="alert"
        class="m-0 whitespace-pre-wrap text-sm text-destructive-text"
      >
        {issueText(vb.t, view.issue)}
      </p>{/if}
    <div class="flex flex-wrap justify-end gap-2">
      <Button id="remCancel" variant="outline" onclick={oncancel}
        >{vb.t("Cancelar")}</Button
      ><Button
        id="remSave"
        type="submit"
        disabled={view.saving}
        aria-busy={view.saving || undefined}
        >{#if view.saving}<Spinner size="2xs" />{/if}{vb.t("Salvar")}</Button
      >
    </div>
  </form>
</Card>
