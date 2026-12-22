<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { translateFailure } from "../snackbar/errors";
  import type { InteractiveState } from "./session";
  /**
   * The line under a card's or a permission's buttons (ds-aviso v4, warnings pass 2): "Enviando…" while the answer
   * goes, "Não enviada · Tentar de novo" when it did not (like a message's row, chat/Message.svelte). A known refusal
   * is "Não enviada" with its sentence as the hint (`title`) and no button: it would be refused again. "Muitas
   * tentativas." is its own sentence. Never the server's text (snackbar/errors.ts).
   */
  let {
    status,
    t,
    onretry,
  }: {
    status: InteractiveState;
    t: (text: string) => string;
    onretry: () => void;
  } = $props();
  const failure = $derived(
    status.phase === "error"
      ? translateFailure(status.error, "Resposta não enviada.")
      : null,
  );
</script>

{#if status.phase === "pending"}<p
    role="status"
    data-answer-status="pending"
    class="m-0 text-xs text-muted-foreground"
  >
    {t("Enviando…")}
  </p>
{:else if status.phase === "unconfirmed"}<p
    role="status"
    data-answer-status="unconfirmed"
    class="m-0 text-xs text-muted-foreground"
  >
    {t("Ainda sem confirmação. Confira a sala antes de enviar novamente.")}
  </p>
{:else if failure && !failure.rate}<p
    role="alert"
    data-answer-status="failed"
    class="m-0 flex min-h-6 flex-wrap items-center gap-x-1 text-xs"
  >
    <span
      class="flex items-center gap-1 text-destructive"
      title={failure.action ? undefined : t(failure.text)}
      data-answer-reason={failure.action ? undefined : "known"}
      ><Icon icon="alert-circle" size={12} />{t("Não enviada")}</span
    >{#if failure.action}<span aria-hidden="true" class="text-muted-foreground"
        >·</span
      ><Button
        variant="link"
        size="sm"
        data-answer-retry
        class="h-auto px-1 text-xs"
        onclick={() => onretry()}>{t("Tentar de novo")}</Button
      >{/if}
  </p>
{:else if failure}<p
    role="alert"
    data-answer-status="rate"
    class="m-0 text-xs text-muted-foreground"
  >
    {t(failure.text)}
  </p>{/if}
