<script lang="ts">
  import { untrack } from "svelte";
  import type { ChatBridge } from "../../app/chatTypes";
  import Button from "../../lib/studio/Button.svelte";
  import Textarea from "../../lib/studio/Textarea.svelte";

  /** The text of one scheduled message in a field, with the focus at its end. */
  let {
    shown,
    busy,
    t,
    onsave,
    oncancel,
  }: {
    /** The text as people read it. */
    shown: string;
    busy: boolean;
    t: ChatBridge["t"];
    onsave: (text: string) => void;
    oncancel: () => void;
  } = $props();
  let field = $state.raw<HTMLTextAreaElement | null>(null);
  let text = $state.raw(untrack(() => shown));
  const focusEnd = () => {
    field?.focus();
    field?.setSelectionRange(text.length, text.length);
  };
  $effect(() => untrack(focusEnd));
  const save = () => {
    if (/\S/.test(text)) onsave(text);
  };
  const saveOnModEnter = (event: KeyboardEvent) => {
    if (
      event.key === "Enter" &&
      (event.metaKey || event.ctrlKey) &&
      !event.isComposing
    ) {
      event.preventDefault();
      save();
    }
  };
</script>

<Textarea
  bind:ref={field}
  bind:value={text}
  rows={2}
  aria-label={t("Texto da mensagem")}
  class="max-md:text-base max-md:leading-6 max-h-60"
  onkeydown={saveOnModEnter}
/>
<div class="mt-2.5 flex items-center gap-1">
  <Button data-scheduled-save disabled={!/\S/.test(text) || busy} onclick={save}
    >{t("Salvar")}</Button
  ><Button variant="ghost" onclick={oncancel}>{t("Cancelar")}</Button>
</div>
