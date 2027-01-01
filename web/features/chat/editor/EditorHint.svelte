<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  /** "esc para cancelar • enter para salvar": the two keys, as buttons too. */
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

<p
  data-message-editor-hint
  class="m-0 text-xs text-muted-foreground select-none"
>
  {t("esc para")}
  <button
    type="button"
    data-message-editor-cancel
    class="cursor-pointer border-0 bg-transparent p-0 font-sans text-xs text-link hover:underline focus-visible:outline-2 focus-visible:outline-ring"
    onclick={oncancel}>{t("cancelar")}</button
  >
  •
  {t("enter para")}
  <button
    type="button"
    data-message-editor-save
    disabled={busy}
    class="cursor-pointer border-0 bg-transparent p-0 font-sans text-xs text-link hover:underline focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-default"
    onclick={onsave}>{t("salvar")}</button
  >
</p>
