<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import Input from "../../lib/studio/Input.svelte";
  import Label from "../../lib/studio/Label.svelte";
  import type { PinDraft, PinsState } from "./session";
  import type { Translate } from "../../lib/translate";

  /** The link to pin and its name. The add button (PinAdd) keeps the draft, sends it and moves the focus. */
  let {
    view,
    fieldId,
    live,
    onedit,
    onsave,
    onclose,
    onescape,
    urlInput = $bindable(null),
    t,
  }: {
    view: PinsState;
    fieldId: string;
    live: boolean;
    onedit: (patch: Partial<PinDraft>) => void;
    onsave: () => void;
    onclose: () => void;
    onescape: (event: KeyboardEvent) => void;
    urlInput?: HTMLInputElement | null;
    t: Translate;
  } = $props();
  function submit(event: SubmitEvent) {
    event.preventDefault();
    onsave();
  }
  const editUrl = (event: { currentTarget: HTMLInputElement }) =>
    onedit({ url: event.currentTarget.value });
  const editTitle = (event: { currentTarget: HTMLInputElement }) =>
    onedit({ title: event.currentTarget.value });
</script>

<form
  class="space-y-3"
  data-pin-form
  onsubmit={submit}
  aria-label={t("Fixar um link")}
>
  <div class="space-y-1.5">
    <Label for={fieldId}>{t("Link pra fixar")}</Label>
    <Input
      id={fieldId}
      name="url"
      bind:ref={urlInput}
      value={view.draft.url}
      onkeydown={onescape}
      oninput={editUrl}
      required
      maxlength={2000}
      autocomplete="url"
      placeholder={t("Cole um link (site, repo, painel…)")}
      disabled={!live}
      aria-invalid={view.issue?.kind === "invalid-link" || undefined}
    />
  </div>
  <div class="space-y-1.5">
    <Label for={`${fieldId}-title`}>{t("Nome (opcional)")}</Label>
    <Input
      id={`${fieldId}-title`}
      name="title"
      value={view.draft.title}
      onkeydown={onescape}
      oninput={editTitle}
      maxlength={80}
      disabled={!live}
    />
  </div>
  <div class="flex flex-wrap justify-end gap-2">
    <Button
      variant="ghost"
      size="sm"
      disabled={!live}
      onclick={onclose}
      onkeydown={onescape}>{t("Cancelar")}</Button
    >
    <Button
      type="submit"
      size="sm"
      disabled={!live || !!view.pending}
      onkeydown={onescape}>{t("Fixar")}</Button
    >
  </div>
</form>
