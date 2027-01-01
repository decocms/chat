<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import type { BroadcastDraft } from "./draft.svelte";
  import type { Copy } from "./model";
  import type { BroadcastSending } from "./sending.svelte";
  import { countdownText, sendText } from "./words";

  /** "Voltar" and "Enviar", or the 5 s of "Desfazer" after it. */
  let {
    draft,
    sending,
    count,
    t,
  }: {
    draft: BroadcastDraft;
    sending: BroadcastSending;
    count: number;
    t: Copy;
  } = $props();
</script>

{#if sending.error}<p
    role="alert"
    class="m-0 text-xs text-destructive-text"
    data-broadcast-error
  >
    {sending.error}
  </p>{/if}
<div
  class="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3"
>
  {#if sending.waiting}<span
      role="status"
      data-broadcast-undo
      class="mr-auto text-sm text-foreground"
      >{countdownText(count, sending.left, t)}</span
    ><Button variant="outline" onclick={sending.stop}>{t("Desfazer")}</Button
    >{:else}<Button
      variant="ghost"
      disabled={sending.sending}
      onclick={draft.choosePeople}
      ><Icon icon="arrow-left" />{t("Voltar")}</Button
    ><Button
      data-broadcast-send
      disabled={!sending.ready || sending.sending}
      aria-busy={sending.sending || undefined}
      onclick={sending.start}
      >{#if sending.sending}<Spinner class="size-4" />{/if}{sendText(
        count,
        t,
      )}</Button
    >{/if}
</div>
