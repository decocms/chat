<script lang="ts">
  import type { ChatBridge, ChatMessage } from "../../../app/chatTypes";
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { refusalText } from "../../snackbar/refusals";
  /** Unsent and failed: on the message's line, in place of "enviando…". */
  let {
    outgoing,
    vb,
    onretry,
    ondiscard,
  }: {
    outgoing: NonNullable<ChatMessage["outgoing"]>;
    vb: ChatBridge;
    onretry?: (clientId: string) => void;
    ondiscard?: (clientId: string) => void;
  } = $props();
  /** A known refusal (refusals.ts), the hint of "Não enviada"; never the server's text. */
  const refused = $derived(refusalText(outgoing.error));
  const retry = () => onretry?.(outgoing.clientId);
  const discard = () => ondiscard?.(outgoing.clientId);
</script>

<p
  data-outgoing-status="failed"
  role="alert"
  class="m-0 flex min-h-6 flex-wrap items-center gap-x-1 text-xs"
>
  <!-- The row stays "Não enviada" (the warnings standard); a known refusal's sentence is its hint (refusals.ts). -->
  <span
    class="flex items-center gap-1 text-destructive-text"
    title={refused ? vb.t(refused) : undefined}
    data-outgoing-reason={refused ? "known" : undefined}
    ><Icon icon="alert-circle" size={12} />{vb.t("Não enviada")}</span
  ><Button
    variant="link"
    size="sm"
    data-outgoing-retry
    class="h-auto px-1 text-xs"
    onclick={retry}>{vb.t("Tentar de novo")}</Button
  ><Button
    variant="link"
    size="sm"
    data-outgoing-discard
    class="h-auto px-1 text-xs text-muted-foreground"
    onclick={discard}>{vb.t("Apagar")}</Button
  >
</p>
