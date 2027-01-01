<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import InlineFailure from "../../../lib/components/InlineFailure.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import { failureText } from "../../snackbar/model";
  import type { Voting } from "./voting.svelte";

  /** Under the options: the poll's end, and how the last vote went. */
  let {
    closed,
    voting,
    t,
  }: { closed: boolean; voting: Voting; t: ChatBridge["t"] } = $props();
</script>

{#if closed}<p class="m-0 text-xs text-muted-foreground">
    {t("Votação encerrada")}
  </p>{:else if voting.canClose}<Button
    size="xs"
    variant="ghost"
    class="-ml-2 self-start text-muted-foreground"
    data-poll-close
    disabled={voting.waiting}
    onclick={voting.ask}>{t("Encerrar votação")}</Button
  >{/if}
{#if voting.status.phase === "error"}<InlineFailure
    text={t(failureText(voting.status.error, "Não deu para registrar o voto."))}
  />{:else if voting.status.phase !== "idle"}<p
    role="status"
    class="m-0 text-xs text-muted-foreground"
  >
    {voting.status.phase === "pending"
      ? t("Enviando…")
      : t("Ainda sem confirmação.")}
  </p>{/if}
