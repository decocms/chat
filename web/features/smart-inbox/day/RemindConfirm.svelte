<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import type { Translate } from "../../../lib/translate";
  /** The line that "Lembrar" sends, before it goes. */
  let {
    text,
    sending,
    t,
    oncancel,
    onsend,
  }: {
    text: string;
    sending: boolean;
    t: Translate;
    oncancel: () => void;
    onsend: () => void;
  } = $props();
</script>

<div
  data-brief-remind-confirm
  class="flex flex-wrap items-center gap-2 border-t border-border bg-muted/40 px-3 py-2"
>
  <span class="min-w-0 flex-1 text-muted-foreground"
    >{t("Enviar na thread:")}
    <span class="text-foreground">{text}</span></span
  ><Button
    data-brief-remind-cancel
    variant="ghost"
    size="sm"
    disabled={sending}
    onclick={oncancel}>{t("Cancelar")}</Button
  ><Button size="sm" disabled={sending} data-brief-remind-send onclick={onsend}
    >{t("Enviar")}</Button
  >
</div>
