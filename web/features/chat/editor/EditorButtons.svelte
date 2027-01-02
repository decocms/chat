<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import Button from "../../../lib/studio/Button.svelte";
  /** Under the box on a phone, which has no Esc: two buttons that a finger hits. */
  let {
    t,
    busy,
    oncancel,
    onsave,
  }: {
    t: ChatBridge["t"];
    busy: boolean;
    oncancel: () => void;
    onsave: () => void;
  } = $props();
</script>

<div data-message-editor-buttons class="flex justify-end gap-2 pt-1">
  <Button
    variant="ghost"
    data-message-editor-cancel
    class="h-touch px-4"
    onclick={oncancel}>{t("Cancelar")}</Button
  >
  <Button
    data-message-editor-save
    disabled={busy}
    aria-busy={busy || undefined}
    class="h-touch px-4"
    onclick={onsave}>{t("Salvar")}</Button
  >
</div>
