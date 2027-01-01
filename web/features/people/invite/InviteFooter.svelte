<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import type { Invite } from "./invite.svelte";
  import { selectedText, sendText } from "./words";

  /** How many people, and "Enviar convites" (or a Sala privada's "Confirmar convite"). */
  let { invite }: { invite: Invite } = $props();
  const t = $derived(invite.t);
</script>

<div
  class="mt-3 flex items-center gap-2 border-t border-border px-5 pt-3.5 pb-4.5"
>
  <span class="min-w-0 flex-1 truncate text-xs text-muted-foreground"
    >{selectedText(invite.ready.length, t)}</span
  >
  <Button variant="ghost" disabled={invite.sending} onclick={invite.back}
    >{invite.reviewing ? t("Voltar") : t("Cancelar")}</Button
  >
  <Button
    data-invite-send
    disabled={!invite.canSend}
    aria-busy={invite.sending || undefined}
    onclick={invite.send}
    >{#if invite.sending}<Spinner size="xs" />{t("Enviando…")}{:else}{sendText(
        invite,
        t,
      )}{/if}</Button
  >
</div>
