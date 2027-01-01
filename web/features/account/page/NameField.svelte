<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Input from "../../../lib/studio/Input.svelte";
  import Label from "../../../lib/studio/Label.svelte";
  import { ROW } from "./look";
  import type { NameDraft } from "./nameDraft.svelte";
  import { say, type SettingsLanguage } from "./say";
  let {
    draft,
    busy,
    lang,
    onsave,
  }: {
    draft: NameDraft;
    busy: boolean;
    lang: SettingsLanguage;
    onsave: () => void;
  } = $props();
  const write = (event: Event & { currentTarget: HTMLInputElement }) =>
    draft.write(event.currentTarget.value);
  function save(event: SubmitEvent) {
    event.preventDefault();
    onsave();
  }
</script>

<form class={ROW} onsubmit={save}>
  <Label for="account-name" class="font-normal"
    >{say(lang, "Seu nome", "Your name")}</Label
  >
  <div class="flex w-full gap-2 md:w-auto">
    <!-- Not a login field: password managers stay out of it. -->
    <Input
      id="account-name"
      value={draft.name}
      oninput={write}
      required
      maxlength={60}
      autocomplete="off"
      data-1p-ignore
      data-bwignore
      data-lpignore="true"
      data-form-type="other"
      disabled={busy}
      class="h-9 min-w-0 flex-1 md:w-56"
    /><Button
      type="submit"
      size="sm"
      class="h-9"
      disabled={busy || !draft.changed}>{say(lang, "Salvar", "Save")}</Button
    >
  </div>
</form>
