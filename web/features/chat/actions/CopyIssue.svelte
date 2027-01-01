<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import type { ChatBridge } from "../../../app/chatTypes";
  import type { MessageCopy } from "./copy.svelte";
  /** Why nothing was copied, and the button for a browser that wants a new press. */
  let { copy, vb }: { copy: MessageCopy; vb: ChatBridge } = $props();
  const empty = () => copy.issue === "empty";
</script>

<span role="alert" class="text-xs text-destructive-text"
  >{vb.t(empty() ? "Nada para copiar." : "Toque para copiar.")}</span
>{#if !empty()}<Button variant="outline" size="sm" onclick={copy.retry}
    >{vb.t("Copiar")}</Button
  >{/if}
